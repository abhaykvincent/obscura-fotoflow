import { db } from '../app';
import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore';

/**
 * Collection photoCount recount — platform-wide migration (all studios).
 *
 * Schema change: a collection's photo count used to live on the embedded
 * collections[] entry in the project document (`collections[].photoCount` /
 * legacy `collections[].filesCount`). It now lives on the collection
 * document itself: studios/{domain}/projects/{projectId}/collections/{collectionId}.photoCount
 *
 * Real count source of truth (mirrors buildCollectionPhotoRefs in
 * file-firestore.js, which is what the gallery actually displays):
 *  1. New schema — collection document with photoIds[]: unique photoIds.
 *  2. Hybrid — old-schema project with recent new-schema uploads: legacy
 *     uploadedFiles[] entries NOT already represented in photoIds[] (matched
 *     on photoId/fileId/id/url) are added to the unique photoIds count.
 *     Counting photoIds alone would undercount these collections.
 *  3. Old schema — no photoIds/uploadedFiles arrays anywhere: the embedded
 *     collection's filesCount in the project document.
 *
 * Collections with neither source are skipped (no source of truth to recount
 * from) and reported, never guessed. The real count is written to BOTH
 * fields — embedded collections[].filesCount on the project document and
 * photoCount on the collection document — and only where they differ, so
 * re-running is idempotent.
 */

const toCount = (value) => {
    const count = Number(value);
    return Number.isFinite(count) && count >= 0 ? count : null;
};

/**
 * Count the union of canonical photoIds[] and legacy uploadedFiles[] entries
 * not already represented by a canonical photoId — identical semantics to
 * buildCollectionPhotoRefs (file-firestore.js) so the migrated count matches
 * the total the gallery displays.
 */
export const countCollectionPhotoRefs = (mergedCollection = {}) => {
    const photoIds = Array.isArray(mergedCollection.photoIds) ? mergedCollection.photoIds : [];
    const canonicalIds = [...new Set(photoIds.filter(Boolean))];
    const canonicalIdSet = new Set(canonicalIds);

    const legacyCount = (mergedCollection.uploadedFiles || []).filter((file) => {
        const tokens = [file?.photoId, file?.fileId, file?.id, file?.url].filter(Boolean);
        return tokens.length === 0 || !tokens.some((token) => canonicalIdSet.has(token));
    }).length;

    return { canonicalCount: canonicalIds.length, legacyCount, total: canonicalIds.length + legacyCount };
};

/**
 * Resolve the real photo count for one collection, on the merged
 * embedded+subcollection view (same spread fetchProject uses).
 *
 * @returns {{count: number, source: string, schema: 'new'|'hybrid'|'old'}|null}
 */
export const resolveRealPhotoCount = ({ embeddedCollection, collectionDoc } = {}) => {
    const merged = { ...(embeddedCollection || {}), ...(collectionDoc || {}) };

    if (Array.isArray(merged.photoIds) || Array.isArray(merged.uploadedFiles)) {
        const { canonicalCount, legacyCount, total } = countCollectionPhotoRefs(merged);
        const source = canonicalCount > 0 && legacyCount > 0
            ? 'photoIds+uploadedFiles'
            : canonicalCount > 0 ? 'photoIds' : 'uploadedFiles';
        const schema = canonicalCount > 0 && legacyCount > 0 ? 'hybrid' : canonicalCount > 0 ? 'new' : 'old';
        return { count: total, source, schema };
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
        const currentPhotoCount = toCount(collectionDoc?.photoCount);
        const currentFilesCount = toCount(embeddedCollection?.filesCount);

        // Both fields must hold the real count. A missing subcollection doc
        // counts as drift (run creates it); a collection that only exists in
        // the subcollection has no embedded entry to sync.
        const needsSubcollectionUpdate = Boolean(resolved) && currentPhotoCount !== resolved.count;
        const needsEmbeddedUpdate = Boolean(resolved) && Boolean(embeddedCollection) && currentFilesCount !== resolved.count;
        const needsUpdate = needsSubcollectionUpdate || needsEmbeddedUpdate;

        let result = 'skipped';
        if (needsUpdate) result = 'pending';
        if (resolved && !needsUpdate) result = 'already-correct';

        return {
            domain,
            projectId,
            projectName: projectData.name || projectId,
            collectionId,
            collectionName: collectionDoc?.name || embeddedCollection?.name || collectionId,
            hasCollectionDoc: Boolean(collectionDoc),
            hasEmbeddedCollection: Boolean(embeddedCollection),
            schema: resolved?.schema || 'unknown',
            source: resolved?.source || 'none',
            currentPhotoCount,
            currentFilesCount,
            realPhotoCount: resolved?.count ?? null,
            needsSubcollectionUpdate,
            needsEmbeddedUpdate,
            needsUpdate,
            result,
        };
    });
};

const emptySummary = () => ({
    studiosScanned: 0,
    projectsScanned: 0,
    collectionsScanned: 0,
    newSchema: 0,
    hybridSchema: 0,
    oldSchema: 0,
    pending: 0,
    alreadyCorrect: 0,
    skipped: 0,
    updated: 0,
    embeddedUpdated: 0,
    subcollectionUpdated: 0,
    failed: 0,
});

const summarizeRows = (summary, rows) => {
    rows.forEach((row) => {
        summary.collectionsScanned += 1;
        if (row.schema === 'new') summary.newSchema += 1;
        if (row.schema === 'hybrid') summary.hybridSchema += 1;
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
 * Run the migration: recount every collection and write the real count to
 * BOTH fields — photoCount on its collection document (creating a minimal
 * doc for old-schema collections that only exist embedded) and filesCount
 * on its embedded collections[] entry in the project document.
 *
 * Writes are grouped per project (one batch: the project doc + its
 * collection docs) and idempotent — rows already correct in both fields
 * are not rewritten. The project doc is re-read at write time so the
 * embedded-array update never clobbers fresher embedded fields.
 */
export const runCollectionPhotoCountMigration = async ({ onProgress } = {}) => {
    const { rows, summary } = await scanCollectionPhotoCountMigration({ onProgress });
    const pendingRows = rows.filter((row) => row.needsUpdate);

    const rowsByProject = new Map();
    pendingRows.forEach((row) => {
        const key = `${row.domain}/${row.projectId}`;
        if (!rowsByProject.has(key)) rowsByProject.set(key, []);
        rowsByProject.get(key).push(row);
    });

    for (const [key, projectRows] of rowsByProject) {
        const [domain, projectId] = [projectRows[0].domain, projectRows[0].projectId];
        const projectRef = doc(db, 'studios', domain, 'projects', projectId);

        let embeddedSynced = 0;
        try {
            const batch = writeBatch(db);

            // Sync embedded collections[].filesCount on the project document.
            if (projectRows.some((row) => row.needsEmbeddedUpdate)) {
                const projectSnap = await getDoc(projectRef);
                if (!projectSnap.exists()) throw new Error(`Project not found: ${key}`);
                const realById = new Map(projectRows.map((row) => [row.collectionId, row.realPhotoCount]));
                const embedded = Array.isArray(projectSnap.data().collections) ? projectSnap.data().collections : [];
                const updatedEmbedded = embedded.map((entry) => {
                    if (!realById.has(entry.id)) return entry;
                    embeddedSynced += 1;
                    return { ...entry, filesCount: realById.get(entry.id) };
                });
                if (embeddedSynced > 0) batch.update(projectRef, { collections: updatedEmbedded });
            }

            // Sync photoCount on each collection subcollection document.
            projectRows.filter((row) => row.needsSubcollectionUpdate).forEach((row) => {
                const collectionRef = doc(db, 'studios', domain, 'projects', projectId, 'collections', row.collectionId);
                if (row.hasCollectionDoc) {
                    batch.update(collectionRef, { photoCount: row.realPhotoCount });
                } else {
                    batch.set(collectionRef, { id: row.collectionId, name: row.collectionName, photoCount: row.realPhotoCount }, { merge: true });
                }
            });

            await batch.commit();
            projectRows.forEach((row) => { row.result = 'updated'; });
            summary.updated += projectRows.length;
            summary.embeddedUpdated += embeddedSynced;
            summary.subcollectionUpdated += projectRows.filter((row) => row.needsSubcollectionUpdate).length;
        } catch (error) {
            projectRows.forEach((row) => { row.result = 'failed'; row.error = error.message; });
            summary.failed += projectRows.length;
        }

        onProgress?.({ phase: 'run', ...summary });
    }

    onProgress?.({ phase: 'run', ...summary });
    return { rows, summary };
};
