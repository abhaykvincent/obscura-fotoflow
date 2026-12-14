import { normalizeGalleryImage } from './smartGalleryFirestore';

jest.mock('../app', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(),
    getDoc: jest.fn(),
    updateDoc: jest.fn(),
    Timestamp: class Timestamp {},
}));

describe('normalizeGalleryImage', () => {
    it('preserves stored dimensions so the public grid can skip image probing', () => {
        const normalized = normalizeGalleryImage({
            photoId: 'photo-1',
            name: 'IMG_0001.jpg',
            url: 'https://cdn.fotoflow.co/web/studio/project/photo-1.jpg',
            thumbUrl: 'https://cdn.fotoflow.co/thumb/studio/project/photo-1.webp',
            dimensions: { width: 4032, height: 3024 },
        });

        expect(normalized).toEqual({
            photoId: 'photo-1',
            name: 'IMG_0001.jpg',
            url: 'https://cdn.fotoflow.co/web/studio/project/photo-1.jpg',
            thumbUrl: 'https://cdn.fotoflow.co/thumb/studio/project/photo-1.webp',
            dimensions: { width: 4032, height: 3024 },
        });
    });

    it('ignores missing or partial dimensions', () => {
        expect(normalizeGalleryImage({ url: 'a.jpg' }).dimensions).toBeUndefined();
        expect(normalizeGalleryImage({ url: 'a.jpg', dimensions: { width: 0, height: 0 } }).dimensions).toBeUndefined();
        expect(normalizeGalleryImage({ url: 'a.jpg', dimensions: { width: 100 } }).dimensions).toBeUndefined();
    });

    it('normalizes legacy uploadedFiles entries using url as identity', () => {
        const normalized = normalizeGalleryImage({
            name: 'legacy.jpg',
            url: 'https://cdn.fotoflow.co/web/studio/project/legacy.jpg',
            thumbUrl: 'https://cdn.fotoflow.co/thumb/studio/project/legacy.webp',
            dimensions: { width: 1200, height: 800 },
        });

        expect(normalized).toEqual({
            photoId: 'https://cdn.fotoflow.co/web/studio/project/legacy.jpg',
            name: 'legacy.jpg',
            url: 'https://cdn.fotoflow.co/web/studio/project/legacy.jpg',
            thumbUrl: 'https://cdn.fotoflow.co/thumb/studio/project/legacy.webp',
            dimensions: { width: 1200, height: 800 },
        });
    });
});
