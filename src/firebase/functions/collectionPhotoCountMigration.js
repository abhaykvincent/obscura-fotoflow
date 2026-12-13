import { db } from '../app';
import { collection, doc, getDocs, writeBatch } from 'firebase/firestore';

/**
 * Collection photoCount recount — platform-wide migration (all studios).
 *
 * Schema change: a collection's photo count used to live on the embedded
 * collections[] entry in the project document (`collections[].photoCount` /
 * legacy `collections[].filesCount`). It now lives on the collection
 * document itself: studios/{domain}/projects/{projectId}/collections/{collectionId}.photoCount
 *
 * Real count source of truth:
 *  1. New schema — collection document exists: count its unique photoIds[].
 *  2. Old schema — no usable photoIds[]: the embedded collection's filesCount
 *     in the project document.
 *
 * Collections with neither source are skipped (no source of truth to recount
 * from) and reported, never guessed. Writes only happen when the stored
 * photoCount differs from the real count, so re-running is idempotent.
 */

const toCount = (value) => {
    const count = Number(value);
    return Number.isFinite(count) && count >= 0 ? count : null;
};

/**
 * Resolve the real photo count for one collection.
 *
 * @returns {{count: number, source: 'photoIds'|'filesCount', schema: 'new'|'old'}|null}
 */
export const resolveRealPhotoCount = ({ embeddedCollection, collectionDoc } = {}) => {
    if (collectionDoc && Array.isArray(collectionDoc.photoIds)) {
        const uniqueIds = [...new Set(collectionDoc.photoIds.filter(Boolean))];
        return { count: uniqueIds.length, source: 'photoIds', schema: 'new' };
    }

    const filesCount = toCount(embeddedCollection?.filesCount);
    if (filesCount !== null) {
        return { count: filesCount, source: 'filesCount', schema: 'old' };
    }

    return null;
};

/**
 * Build the per-collection plan rows for one project (pure — unit tested).
 * Unions the embedded collections[] ids with the collections sub-collection
 * doc ids so neither schema is missed.
 */
export const buildCollectionPhotoCountRows = (domain, projectId, projectData = {}, collectionDocsById = {}) => {
    const embeddedById = new Map(
        (Array.isArray(projectData.collections) ? projectData.collections : [])
            .filter((entry) => entry?.id)
            .map((entry) => [entry.id, entry])
    );
    const collectionIds = new Set([...embeddedById.keys(), ...Object.keys(collectionDocsById)]);

    return [...collectionIds].map((collectionId) => {
        const embeddedCollection = embeddedById.get(collectionId) || null;
        const collectionDoc = collectionDocsById[collectionId] || null;
        const resolved = resolveRealPhotoCount({ embeddedCollection, collectionDoc });
        const currentPhotoCount = toCount(collectionDoc?.photoCount ?? embeddedCollection?.photoCount);

        let result = 'skipped';
        if (resolved && currentPhotoCount !== resolved.count) result = 'pending';
        if (resolved && currentPhotoCount === resolved.count) result = 'already-correct';

        return {
            domain,
            projectId,
            projectName: projectData.name || projectId,
            collectionId,
            collectionName: collectionDoc?.name || embeddedCollection?.name || collectionId,
            hasCollectionDoc: Boolean(collectionDoc),
            schema: resolved?.schema || 'unknown',
            source: resolved?.source || 'none',
            currentPhotoCount,
            realPhotoCount: resolved?.count ?? null,
            needsUpdate: result === 'pending',
            result,
        };
    });
};

const emptySummary = () => ({
    studiosScanned: 0,
    projectsScanned: 0,
    collectionsScanned: 0,
    newSchema: 0,
    oldSchema: 0,
    pending: 0,
    alreadyCorrect: 0,
    skipped: 0,
    updated: 0,
    failed: 0,
});

const summarizeRows = (summary, rows) => {
    rows.forEach((row) => {
        summary.collectionsScanned += 1;
        if (row.schema === 'new') summary.newSchema += 1;
        if (row.schema === 'old') summary.oldSchema += 1;
        if (row.result === 'pending') summary.pending += 1;
        if (row.result === 'already-correct') summary.alreadyCorrect += 1;
        if (row.result === 'skipped') summary.skipped += 1;
    });
    return summary;
};

/** Dry run: walk every studio/project/collection and report what would change. */
export const scanCollectionPhotoCountMigration = async ({ onProgress } = {}) => {
    const summary = emptySummary();
    const rows = [];

    const studiosSnap = await getDocs(collection(db, 'studios'));

    for (const studioDoc of studiosSnap.docs) {
        summary.studiosScanned += 1;
        const domain = studioDoc.id;

        const projectsSnap = await getDocs(collection(db, 'studios', domain, 'projects'));

        for (const projectDoc of projectsSnap.docs) {
            summary.projectsScanned += 1;

            const collectionsSnap = await getDocs(
                collection(db, 'studios', domain, 'projects', projectDoc.id, 'collections')
            );
            const collectionDocsById = Object.fromEntries(
                collectionsSnap.docs.map((snap) => [snap.id, snap.data()])
            );

            const projectRows = buildCollectionPhotoCountRows(
                domain,
                projectDoc.id,
                projectDoc.data(),
                collectionDocsById
            );
            summarizeRows(summary, projectRows);
            rows.push(...projectRows);

            onProgress?.({ phase: 'scan', ...summary });
        }

        onProgress?.({ phase: 'scan', ...summary });
    }

    return { rows, summary };
};

/**
 * Run the migration: recount every collection and write photoCount onto its
 * collection document (creating a minimal doc for old-schema collections that
 * only exist embedded in the project document). Batched (400/op) and
 * idempotent — rows already correct are not rewritten.
 */
export const runCollectionPhotoCountMigration = async ({ onProgress } = {}) => {
    const { rows, summary } = await scanCollectionPhotoCountMigration({ onProgress });
    const pendingRows = rows.filter((row) => row.needsUpdate);

    let batch = writeBatch(db);
    let batchRows = [];

    const flushBatch = async () => {
        if (batchRows.length === 0) return;
        try {
            await batch.commit();
            batchRows.forEach((row) => { row.result = 'updated'; });
            summary.updated += batchRows.length;
        } catch (error) {
            batchRows.forEach((row) => { row.result = 'failed'; row.error = error.message; });
            summary.failed += batchRows.length;
        }
        batch = writeBatch(db);
        batchRows = [];
        onProgress?.({ phase: 'run', ...summary });
    };

    for (const row of pendingRows) {
        const collectionRef = doc(db, 'studios', row.domain, 'projects', row.projectId, 'collections', row.collectionId);
        if (row.hasCollectionDoc) {
            batch.update(collectionRef, { photoCount: row.realPhotoCount });
        } else {
            batch.set(collectionRef, { id: row.collectionId, name: row.collectionName, photoCount: row.realPhotoCount }, { merge: true });
        }
        batchRows.push(row);
        if (batchRows.length >= 400) await flushBatch();
    }
    await flushBatch();

    onProgress?.({ phase: 'run', ...summary });
    return { rows, summary };
};
