import { mergeCollectionPhotos, resolveSyncedPhotoCountAfterUpload } from './file-firestore';

describe('file-firestore - Collection photo union read', () => {
    const canonicalPhoto = (overrides = {}) => ({
        id: 'session_123_file_0_abc123',
        photoId: 'session_123_file_0_abc123',
        name: 'IM_00005.jpg',
        url: 'https://cdn.fotoflow.co/web/monalisa/proj-1/session_123_file_0_abc123.jpg',
        thumbUrl: 'https://cdn.fotoflow.co/thumb/monalisa/proj-1/session_123_file_0_abc123.webp',
        ...overrides,
    });

    const legacyPhoto = (overrides = {}) => ({
        name: 'IMG_0001.jpg',
        fileId: 'legacy_file_1',
        url: 'https://cdn.fotoflow.co/web/monalisa/proj-1/coll-1/IMG_0001.jpg',
        thumbUrl: 'https://cdn.fotoflow.co/thumb/monalisa/proj-1/coll-1/IMG_0001.webp',
        ...overrides,
    });

    describe('mergeCollectionPhotos', () => {
        it('regression: keeps legacy photos when new Project Photos exist (mixed project)', () => {
            const merged = mergeCollectionPhotos([canonicalPhoto()], [legacyPhoto()]);

            expect(merged).toHaveLength(2);
            expect(merged.map((p) => p.name)).toContain('IM_00005.jpg');
            expect(merged.map((p) => p.name)).toContain('IMG_0001.jpg');
        });

        it('returns legacy photos when no Project Photos exist yet', () => {
            const merged = mergeCollectionPhotos([], [legacyPhoto()]);
            expect(merged).toHaveLength(1);
            expect(merged[0].fileId).toBe('legacy_file_1');
        });

        it('returns Project Photos when no legacy uploadedFiles exist', () => {
            const merged = mergeCollectionPhotos([canonicalPhoto()], []);
            expect(merged).toHaveLength(1);
            expect(merged[0].photoId).toBe('session_123_file_0_abc123');
        });

        it('dedupes a legacy entry by fileId when already migrated to a Project Photo', () => {
            const legacy = legacyPhoto({ fileId: 'session_123_file_0_abc123' });
            const merged = mergeCollectionPhotos([canonicalPhoto()], [legacy]);

            expect(merged).toHaveLength(1);
            expect(merged[0].photoId).toBe('session_123_file_0_abc123');
        });

        it('dedupes a legacy entry by url when already migrated to a Project Photo', () => {
            const canonical = canonicalPhoto({
                url: 'https://cdn.fotoflow.co/web/monalisa/proj-1/legacy.jpg',
                thumbUrl: '',
            });
            const legacy = legacyPhoto({
                fileId: undefined,
                url: 'https://cdn.fotoflow.co/web/monalisa/proj-1/legacy.jpg',
            });
            const merged = mergeCollectionPhotos([canonical], [legacy]);

            expect(merged).toHaveLength(1);
        });

        it('keeps different photos that share an original filename', () => {
            const canonical = canonicalPhoto({ name: 'IMG_0001.jpg' });
            const legacy = legacyPhoto({ name: 'IMG_0001.jpg', fileId: 'legacy_file_1' });
            const merged = mergeCollectionPhotos([canonical], [legacy]);

            expect(merged).toHaveLength(2);
        });

        it('sorts the union by name', () => {
            const merged = mergeCollectionPhotos(
                [canonicalPhoto({ name: 'C.jpg' })],
                [
                    legacyPhoto({ name: 'A.jpg', fileId: 'legacy_file_1' }),
                    legacyPhoto({
                        name: 'B.jpg',
                        fileId: 'legacy_file_2',
                        url: 'https://cdn.fotoflow.co/web/monalisa/proj-1/coll-1/B.jpg',
                    }),
                ]
            );

            expect(merged.map((p) => p.name)).toEqual(['A.jpg', 'B.jpg', 'C.jpg']);
        });

        it('handles missing/empty inputs', () => {
            expect(mergeCollectionPhotos()).toEqual([]);
            expect(mergeCollectionPhotos(undefined, [legacyPhoto()])).toHaveLength(1);
        });
    });

    describe('resolveSyncedPhotoCountAfterUpload', () => {
        const ids = (n, prefix = 'photo') => Array.from({ length: n }, (_, i) => `${prefix}-${i}`);
        const batchOf = (n, prefix = 'new') => ids(n, prefix).map((photoId) => ({
            photoId,
            fileId: photoId,
            url: `https://cdn/${photoId}.jpg`,
        }));

        it('regression: handleUpload batch already linked via addPhotoToCollection counts once (100 + 5 = 105, newlyAdded 0)', () => {
            // State as seen by addUploadedFilesToFirestore: addPhotoToCollection
            // has already arrayUnion-ed the 5 new ids and incremented photoCount.
            const merged = { photoIds: [...ids(100), ...ids(5, 'new')], photoCount: 105 };
            const batch = batchOf(5);
            expect(resolveSyncedPhotoCountAfterUpload(merged, 100, batch))
                .toEqual({ syncedCount: 105, newlyAddedCount: 0 });
        });

        it('dummy/legacy batch not yet represented counts in this step (100 + 5, newlyAdded 5)', () => {
            const merged = { photoIds: ids(100), photoCount: 100 };
            expect(resolveSyncedPhotoCountAfterUpload(merged, 100, batchOf(5)))
                .toEqual({ syncedCount: 105, newlyAddedCount: 5 });
        });

        it('scalar-old collection (photoIds created by this batch) keeps embedded filesCount as base', () => {
            const merged = { photoIds: ids(5, 'new'), photoCount: 105 };
            expect(resolveSyncedPhotoCountAfterUpload(merged, 100, batchOf(5)))
                .toEqual({ syncedCount: 105, newlyAddedCount: 0 });
        });

        it('no arrays anywhere: embedded filesCount + batch', () => {
            expect(resolveSyncedPhotoCountAfterUpload({}, 100, batchOf(5)))
                .toEqual({ syncedCount: 105, newlyAddedCount: 5 });
        });

        it('hybrid: legacy uploadedFiles not represented in photoIds are included', () => {
            const merged = {
                photoIds: ids(5, 'new'),
                uploadedFiles: ids(100, 'legacy').map((id) => ({ id, url: `https://cdn/${id}.jpg` })),
            };
            expect(resolveSyncedPhotoCountAfterUpload(merged, 100, batchOf(5)))
                .toEqual({ syncedCount: 105, newlyAddedCount: 0 });
        });

        it('brand-new collection: first batch of 5 lands at 5, not the duplicate batch entry', () => {
            const batch = batchOf(5);
            expect(resolveSyncedPhotoCountAfterUpload({ photoIds: [] }, undefined, batch))
                .toEqual({ syncedCount: 5, newlyAddedCount: 5 });
            expect(resolveSyncedPhotoCountAfterUpload({ photoIds: ids(5, 'new') }, undefined, [...batch, ...batch]))
                .toEqual({ syncedCount: 5, newlyAddedCount: 0 });
        });

        it('empty batch leaves the count unchanged', () => {
            expect(resolveSyncedPhotoCountAfterUpload({ photoIds: ids(100) }, 100, []))
                .toEqual({ syncedCount: 100, newlyAddedCount: 0 });
        });
    });
});
