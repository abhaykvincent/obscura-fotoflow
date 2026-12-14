import { getDownloadURL, ref } from 'firebase/storage';
import { resolveUploadedFileUrl } from './uploadOperations';

jest.mock('firebase/storage', () => ({
  getDownloadURL: jest.fn(),
  ref: jest.fn((storage, path) => ({ storage, path })),
  uploadBytesResumable: jest.fn(),
  uploadBytes: jest.fn(),
  getStorage: jest.fn(),
  connectStorageEmulator: jest.fn(),
}));
jest.mock('../firebase/app', () => ({ db: {}, storage: { name: 'default' }, app: {} }));
jest.mock('../firebase/functions/firestore', () => ({
  addUploadedFilesToFirestore: jest.fn(),
  addUploadCompletionEventToFirestore: jest.fn(),
  createProjectPhoto: jest.fn(),
  addPhotoToCollection: jest.fn(),
}));
jest.mock('browser-image-compression', () => jest.fn());
jest.mock('../analytics/utils', () => ({ trackEvent: jest.fn() }));
jest.mock('../app/slices/alertSlice', () => ({ showAlert: jest.fn() }));
jest.mock('../app/slices/projectsSlice', () => ({ fetchProjects: jest.fn() }));
jest.mock('../app/slices/uploadSlice', () => ({
  startUploadSession: jest.fn(),
  setUploadStatus: jest.fn(),
  setFileProcessing: jest.fn(),
  setFileMetadata: jest.fn(),
  initFileDerivatives: jest.fn(),
  updateDerivativeProgress: jest.fn(),
  setDerivativeVerified: jest.fn(),
  setFileVerifying: jest.fn(),
  setFileCompleted: jest.fn(),
  setFileFailed: jest.fn(),
  retryDerivative: jest.fn(),
  UPLOAD_DERIVATIVE_STATES: { UPLOADING: 'uploading', COMPLETED: 'completed', FAILED: 'failed', PENDING: 'pending' },
  UPLOAD_SESSION_STATUS: { OPEN: 'open', COMPLETED: 'completed', FAILED: 'failed' },
  PROCESSING_STEPS: { EXIF: 'exif', DIMENSIONS: 'dimensions', COMPRESSION: 'compression', DONE: 'done' },
}));

describe('resolveUploadedFileUrl', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('uses the active Storage instance in emulator mode (no CDN)', async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'development',
      REACT_APP_EMULATOR_HOST: '127.0.0.1',
      REACT_APP_EMULATOR_PORT: '9199',
    };
    const storage = { name: 'emulator-storage' };
    const storagePath = 'web/domain/project/photo-1.jpg';
    getDownloadURL.mockResolvedValue(
      'http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/web%2Fdomain%2Fproject%2Fphoto-1.jpg?alt=media&token=abc'
    );

    const url = await resolveUploadedFileUrl(storage, storagePath);

    expect(ref).toHaveBeenCalledWith(storage, storagePath);
    expect(getDownloadURL).toHaveBeenCalledTimes(1);
    expect(url).toContain('http://127.0.0.1:9199/');
    expect(url).not.toContain('cdn.fotoflow.co');
  });

  test('resolves thumbnail storage paths through the active Storage instance in emulator mode', async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'development',
      REACT_APP_EMULATOR_HOST: '127.0.0.1',
      REACT_APP_EMULATOR_PORT: '9199',
    };
    const storage = { name: 'emulator-storage' };
    getDownloadURL.mockResolvedValue(
      'http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/thumb%2Fdomain%2Fproject%2Fphoto-1.webp?alt=media&token=abc'
    );

    const url = await resolveUploadedFileUrl(storage, 'thumb/domain/project/photo-1.webp');

    expect(ref).toHaveBeenCalledWith(storage, 'thumb/domain/project/photo-1.webp');
    expect(url).toContain('/thumb%2F');
    expect(url).not.toContain('cdn.fotoflow.co');
  });

  test('resolves cover storage paths through the active Storage instance in emulator mode', async () => {
    process.env = {
      ...originalEnv,
      NODE_ENV: 'development',
      REACT_APP_EMULATOR_HOST: '127.0.0.1',
      REACT_APP_EMULATOR_PORT: '9199',
    };
    const storage = { name: 'emulator-storage' };
    getDownloadURL.mockResolvedValue(
      'http://127.0.0.1:9199/v0/b/fotoflow-studio.firebasestorage.app/o/covers%2Fdomain%2Fproject%2Fcover.jpg?alt=media&token=abc'
    );

    const url = await resolveUploadedFileUrl(storage, 'covers/domain/project/cover.jpg');

    expect(ref).toHaveBeenCalledWith(storage, 'covers/domain/project/cover.jpg');
    expect(url).toContain('/covers%2F');
    expect(url).not.toContain('cdn.fotoflow.co');
  });

  test('returns canonical CDN URL in production mode', async () => {
    process.env = { ...originalEnv, NODE_ENV: 'production' };
    delete process.env.REACT_APP_EMULATOR_HOST;
    delete process.env.REACT_APP_EMULATOR_PORT;
    const storage = { name: 'prod-storage' };
    const storagePath = 'web/domain/project/photo-1.jpg';

    const url = await resolveUploadedFileUrl(storage, storagePath);

    expect(getDownloadURL).not.toHaveBeenCalled();
    expect(url).toBe('https://cdn.fotoflow.co/web/domain/project/photo-1.jpg');
  });
});
