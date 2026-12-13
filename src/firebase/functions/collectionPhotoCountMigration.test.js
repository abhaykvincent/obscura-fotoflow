/* eslint-disable import/first */
jest.mock('../app', () => ({ db: {} }));

import { resolveRealPhotoCount, buildCollectionPhotoCountRows } from './collectionPhotoCountMigration';

describe('resolveRealPhotoCount', () => {
    it('new schema: counts unique photoIds on the collection document', () => {
        expect(resolveRealPhotoCount({
            embeddedCollection: { filesCount: 99 },
            collectionDoc: { photoIds: ['p1', 'p2', 'p2', ''] },
        })).toEqual({ count: 2, source: 'photoIds', schema: 'new' });
    });

    it('new schema: empty photoIds is a real count of 0, not a fallback', () => {
        expect(resolveRealPhotoCount({
            embeddedCollection: { filesCount: 99 },
            collectionDoc: { photoIds: [] },
        })).toEqual({ count: 0, source: 'photoIds', schema: 'new' });
    });

    it('old schema: falls back to embedded filesCount when there is no collection doc', () => {
        expect(resolveRealPhotoCount({
            embeddedCollection: { filesCount: 42 },
            collectionDoc: null,
        })).toEqual({ count: 42, source: 'filesCount', schema: 'old' });
    });

    it('old schema: falls back to filesCount when the collection doc has no photoIds', () => {
        expect(resolveRealPhotoCount({
            embeddedCollection: { filesCount: 7 },
            collectionDoc: { photoCount: 3 },
        })).toEqual({ count: 7, source: 'filesCount', schema: 'old' });
    });

    it('returns null when neither source exists', () => {
        expect(resolveRealPhotoCount({ embeddedCollection: { photoCount: 5 }, collectionDoc: null })).toBeNull();
        expect(resolveRealPhotoCount({})).toBeNull();
    });
});

describe('buildCollectionPhotoCountRows', () => {
    it('unions embedded and sub-collection ids, marking only drifted counts pending', () => {
        const rows = buildCollectionPhotoCountRows('studio-a', 'proj-1', {
            name: 'Wedding',
            collections: [
                { id: 'c-old', name: 'Legacy', filesCount: 12 },
                { id: 'c-both', name: 'Both', filesCount: 50 },
            ],
        }, {
            'c-both': { name: 'Both', photoIds: ['p1', 'p2', 'p3'], photoCount: 3 },
            'c-new': { name: 'New Only', photoIds: ['p1'], photoCount: 9 },
        });

        expect(rows).toHaveLength(3);
        expect(rows.find((r) => r.collectionId === 'c-old')).toMatchObject({
            schema: 'old', source: 'filesCount', realPhotoCount: 12, currentPhotoCount: null, currentFilesCount: 12,
            needsSubcollectionUpdate: true, needsEmbeddedUpdate: false, needsUpdate: true, hasCollectionDoc: false,
        });
        // Subcollection photoCount is correct but embedded filesCount drifted -> still pending (both fields must sync)
        expect(rows.find((r) => r.collectionId === 'c-both')).toMatchObject({
            schema: 'new', source: 'photoIds', realPhotoCount: 3, currentPhotoCount: 3, currentFilesCount: 50,
            needsSubcollectionUpdate: false, needsEmbeddedUpdate: true, result: 'pending', needsUpdate: true,
        });
        expect(rows.find((r) => r.collectionId === 'c-new')).toMatchObject({
            schema: 'new', realPhotoCount: 1, currentPhotoCount: 9, currentFilesCount: null,
            needsSubcollectionUpdate: true, needsEmbeddedUpdate: false, needsUpdate: true, hasCollectionDoc: true,
        });
    });

    it('marks already-correct only when BOTH fields match the real count', () => {
        const rows = buildCollectionPhotoCountRows('studio-a', 'proj-1', {
            collections: [{ id: 'c1', name: 'Synced', filesCount: 2 }],
        }, {
            c1: { name: 'Synced', photoIds: ['p1', 'p2'], photoCount: 2 },
        });

        expect(rows[0]).toMatchObject({ result: 'already-correct', needsUpdate: false });
    });
});
