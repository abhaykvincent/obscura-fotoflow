import { 
  getPhotoDeliveryUrl, 
  getImageUrlByQuality, 
  getThumbnailUrl, 
  getOriginalUrl,
  getCoverUrl,
  getWebUrl,
  getThumbnailUrl1,
  getPhotoThumbnailUrl,
  getCollectionCoverThumbnailUrl,
  getProjectCoverThumbnailUrl,
  getProjectCoverSource,
} from './urlUtils';

describe('urlUtils - Image Delivery Gateway', () => {
  const CDN_DOMAIN = 'https://cdn.fotoflow.co';
  const SAMPLE_FIREBASE_URL = 'https://firebasestorage.googleapis.com/v0/b/fotoflow-studio.firebasestorage.app/o/web%2Fmonalisa%2Fabigail-%26-amigail-q2qSQ%2Fbirthday-B0VMK%2FIM_00014.jpg?alt=media&token=12345';
  const SAMPLE_COVERS_FIREBASE_URL = 'https://firebasestorage.googleapis.com/v0/b/fotoflow-studio.firebasestorage.app/o/covers%2Fmonalisa%2Fproject-123%2Fcover.jpg?alt=media&token=67890';
  const SAMPLE_EMULATOR_URL = 'http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/web%2Fmonalisa%2Fabigail-%26-amigail-q2qSQ%2Fbirthday-B0VMK%2FIM_00014.jpg?alt=media';
  const SAMPLE_GCS_URL = 'https://storage.googleapis.com/fotoflow-studio.firebasestorage.app/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg';
  const SAMPLE_CDN_URL = `${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`;
  const SAMPLE_OLD_CDN_URL = '/cdn-gallery/fotoflow-studio.firebasestorage.app/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg';

  describe('getPhotoDeliveryUrl and getImageUrlByQuality', () => {
    it('returns empty string for null, undefined, or empty inputs', () => {
      expect(getPhotoDeliveryUrl(null)).toBe('');
      expect(getPhotoDeliveryUrl(undefined)).toBe('');
      expect(getPhotoDeliveryUrl('')).toBe('');
      expect(getImageUrlByQuality(null)).toBe('');
    });

    it('transforms Firebase Storage URL to Cloudflare CDN web URL by default', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_FIREBASE_URL);
      expect(result).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('transforms Firebase Storage URL to thumb quality with WebP extension', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_FIREBASE_URL, 'thumb');
      expect(result).toBe(`${CDN_DOMAIN}/thumb/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.webp`);
    });

    it('transforms Firebase Storage URL to original quality', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_FIREBASE_URL, 'original');
      expect(result).toBe(`${CDN_DOMAIN}/original/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('transforms Firebase Storage URL to covers quality without altering path', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_COVERS_FIREBASE_URL, 'covers');
      expect(result).toBe(`${CDN_DOMAIN}/covers/monalisa/project-123/cover.jpg`);
    });

    it('transforms Firebase Storage web URL to covers quality preserving web path', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_FIREBASE_URL, 'covers');
      expect(result).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('transforms studio cover path with getCoverUrl preserving original path', () => {
      const studioCoverUrl = 'https://firebasestorage.googleapis.com/v0/b/fotoflow-studio.firebasestorage.app/o/studios%2Fmonalisa%2Fprojects%2F123%2Fcover.jpg?alt=media';
      expect(getCoverUrl(studioCoverUrl)).toBe(`${CDN_DOMAIN}/studios/monalisa/projects/123/cover.jpg`);
    });

    it('transforms Storage Emulator URL correctly preserving emulator host and swapping quality', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_EMULATOR_URL, 'thumb');
      expect(result).toBe('http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/thumb%2Fmonalisa%2Fabigail-%26-amigail-q2qSQ%2Fbirthday-B0VMK%2FIM_00014.webp?alt=media');
    });

    it('transforms Storage Emulator URL to original quality', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_EMULATOR_URL, 'original');
      expect(result).toBe('http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/original%2Fmonalisa%2Fabigail-%26-amigail-q2qSQ%2Fbirthday-B0VMK%2FIM_00014.jpg?alt=media');
    });

    it('transforms Storage Emulator URL to covers quality preserving underlying path', () => {
      const emulatorCoverUrl = 'http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/covers%2Fmonalisa%2Fproject-123%2Fcover.jpg?alt=media';
      const result = getPhotoDeliveryUrl(emulatorCoverUrl, 'covers');
      expect(result).toBe('http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/covers%2Fmonalisa%2Fproject-123%2Fcover.jpg?alt=media');
    });

    it('handles Storage Emulator URLs with localhost or custom port and appends alt=media if missing', () => {
      const localhostEmulatorUrl = 'http://localhost:9199/v0/b/fotoflow-studio.firebasestorage.app/o/web%2Fmonalisa%2Fphoto.jpg';
      const result = getPhotoDeliveryUrl(localhostEmulatorUrl, 'thumb');
      expect(result).toBe('http://localhost:9199/v0/b/fotoflow-studio.firebasestorage.app/o/thumb%2Fmonalisa%2Fphoto.webp?alt=media');
    });

    it('transforms GCS URL correctly', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_GCS_URL, 'web');
      expect(result).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('swaps quality to WebP thumb when URL is already a Cloudflare CDN web URL', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_CDN_URL, 'thumb');
      expect(result).toBe(`${CDN_DOMAIN}/thumb/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.webp`);
    });

    it('transforms old /cdn-gallery/ path to Cloudflare CDN URL', () => {
      const result = getPhotoDeliveryUrl(SAMPLE_OLD_CDN_URL, 'web');
      expect(result).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('preserves external non-storage URLs', () => {
      const externalUrl = 'https://img.icons8.com/?size=100&id=UVEiJZnIRQiE&format=png';
      expect(getPhotoDeliveryUrl(externalUrl, 'thumb')).toBe(externalUrl);

      const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA';
      expect(getPhotoDeliveryUrl(dataUrl, 'web')).toBe(dataUrl);

      const blobUrl = 'blob:http://localhost:3000/1234-5678';
      expect(getPhotoDeliveryUrl(blobUrl, 'thumb')).toBe(blobUrl);
    });
  });

  describe('Convenience helper functions', () => {
    it('getThumbnailUrl returns thumb quality with WebP extension', () => {
      expect(getThumbnailUrl(SAMPLE_FIREBASE_URL)).toBe(`${CDN_DOMAIN}/thumb/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.webp`);
    });

    it('getOriginalUrl returns original quality', () => {
      expect(getOriginalUrl(SAMPLE_FIREBASE_URL)).toBe(`${CDN_DOMAIN}/original/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('getCoverUrl returns cdn url preserving the underlying path', () => {
      expect(getCoverUrl(SAMPLE_FIREBASE_URL)).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
      expect(getCoverUrl(SAMPLE_COVERS_FIREBASE_URL)).toBe(`${CDN_DOMAIN}/covers/monalisa/project-123/cover.jpg`);
    });

    it('getWebUrl returns web quality', () => {
      expect(getWebUrl(SAMPLE_FIREBASE_URL)).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });

    it('getThumbnailUrl1 is backward-compatible with getThumbnailUrl', () => {
      expect(getThumbnailUrl1(SAMPLE_FIREBASE_URL)).toBe(`${CDN_DOMAIN}/thumb/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.webp`);
    });

    it('maps an existing WebP thumbnail back to JPG for web quality', () => {
      const webpThumbUrl = `${CDN_DOMAIN}/thumb/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.webp`;
      expect(getWebUrl(webpThumbUrl)).toBe(`${CDN_DOMAIN}/web/monalisa/abigail-&-amigail-q2qSQ/birthday-B0VMK/IM_00014.jpg`);
    });
  });

  describe('photo and cover thumbnails', () => {
    const legacyWeb = `${CDN_DOMAIN}/web/monalisa/proj/coll/IMG_0001.jpg`;
    const legacyThumb = `${CDN_DOMAIN}/thumb/monalisa/proj/coll/IMG_0001.jpg`;
    const canonicalThumb = `${CDN_DOMAIN}/thumb/monalisa/proj/photo-1.webp`;

    it('uses the document thumb for canonical Project Photos', () => {
      expect(getPhotoThumbnailUrl({ urls: { thumb: canonicalThumb, web: legacyWeb } })).toBe(canonicalThumb);
    });

    it('uses the legacy JPG thumbUrl without converting it to WebP', () => {
      expect(getPhotoThumbnailUrl({ url: legacyWeb, thumbUrl: legacyThumb })).toBe(legacyThumb);
    });

    it('resolves a legacy collection cover from uploadedFiles thumbUrl', () => {
      const collection = {
        galleryCover: legacyWeb,
        uploadedFiles: [{ url: legacyWeb, thumbUrl: legacyThumb }],
      };
      expect(getCollectionCoverThumbnailUrl(collection)).toBe(legacyThumb);
    });

    it('keeps the JPG format for legacy covers without a matching photo', () => {
      const collection = { galleryCover: legacyWeb, uploadedFiles: [] };
      expect(getCollectionCoverThumbnailUrl(collection)).toBe(legacyWeb);
    });

    it('derives WebP thumbs for project-owned collections', () => {
      const collection = { galleryCover: legacyWeb, photoIds: ['photo-1'] };
      expect(getCollectionCoverThumbnailUrl(collection)).toBe(
        `${CDN_DOMAIN}/thumb/monalisa/proj/coll/IMG_0001.webp`
      );
    });

    it('resolves a legacy project cover from its collections', () => {
      const project = {
        projectCover: legacyWeb,
        collections: [{ uploadedFiles: [{ url: legacyWeb, thumbUrl: legacyThumb }] }],
      };
      expect(getProjectCoverThumbnailUrl(project)).toBe(legacyThumb);
    });

    it('falls back to the first collection gallery cover when projectCover is missing', () => {
      const project = {
        projectCover: '',
        collections: [{ galleryCover: legacyWeb }],
      };
      expect(getProjectCoverSource(project)).toBe(legacyWeb);
      expect(getProjectCoverThumbnailUrl(project)).toBe(legacyWeb);
    });

    it('prefers projectCover over the first collection gallery cover', () => {
      const project = {
        projectCover: legacyThumb,
        collections: [{ galleryCover: legacyWeb }],
      };
      expect(getProjectCoverSource(project)).toBe(legacyThumb);
    });

    it('returns an empty cover when neither source is available', () => {
      expect(getProjectCoverSource({ projectCover: '', collections: [] })).toBe('');
      expect(getProjectCoverSource(null)).toBe('');
    });
  });
});
