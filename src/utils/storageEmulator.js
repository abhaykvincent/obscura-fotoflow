/**
 * Explicit Storage Emulator configuration.
 *
 * Single source of truth for whether the Firebase Storage Emulator is active.
 * Used by both Firebase initialization and URL resolution so emulator uploads
 * never produce CDN URLs.
 */

const getHost = () => process.env.REACT_APP_EMULATOR_HOST || '';

const getPort = () => {
  const raw = process.env.REACT_APP_EMULATOR_PORT;
  if (!raw) return NaN;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : NaN;
};

export const isStorageEmulatorConfigured = () => {
  const host = getHost();
  const port = getPort();
  return Boolean(
    process.env.NODE_ENV === 'development' &&
    host &&
    Number.isFinite(port) &&
    port > 0
  );
};

export const getStorageEmulatorHost = () => getHost();

export const getStorageEmulatorPort = () => getPort();

export const getDefaultStorageBucket = () =>
  process.env.REACT_APP_FIREBASE_STORAGE_BUCKET || 'fotoflow-studio.firebasestorage.app';

/**
 * Builds a Firebase Storage Emulator download URL for a storage object path.
 * Uses the emulator's HTTP download endpoint (the same shape the SDK returns).
 */
export const buildEmulatorStorageUrl = (storagePath, bucket = getDefaultStorageBucket()) => {
  if (!storagePath) return '';
  const host = getHost();
  const port = getPort();
  const cleanPath = String(storagePath).replace(/^\/+/, '');
  const encodedPath = encodeURIComponent(cleanPath);
  return `http://${host}:${port}/v0/b/${bucket}/o/${encodedPath}?alt=media`;
};
