import {
    uploadBytesResumable,
    ref,
    uploadBytes,
    getStorage,
    getDownloadURL,
    connectStorageEmulator,
} from "firebase/storage";
import { getCdnUrl } from "./cdnUrl";
import { db, storage as defaultStorage, app } from '../firebase/app';
import {
    isStorageEmulatorConfigured,
    getStorageEmulatorHost,
    getStorageEmulatorPort,
} from './storageEmulator';
import { delay } from "./generalUtils";
import { showAlert } from "../app/slices/alertSlice";
import {
    startUploadSession,
    setUploadStatus,
    setFileProcessing,
    setFileMetadata,
    initFileDerivatives,
    updateDerivativeProgress,
    setDerivativeVerified,
    setFileVerifying,
    setFileCompleted,
    setFileFailed,
    retryDerivative,
    UPLOAD_DERIVATIVE_STATES,
    UPLOAD_SESSION_STATUS,
    PROCESSING_STEPS,
} from "../app/slices/uploadSlice";
import { trackEvent } from "../analytics/utils";
import {
    addUploadedFilesToFirestore,
    addUploadCompletionEventToFirestore,
    createProjectPhoto,
    addPhotoToCollection,
} from "../firebase/functions/firestore";
import { fetchProjects } from "../app/slices/projectsSlice";

import imageCompression from 'browser-image-compression';
import { extractExifData } from "./fileUtils";
import { doc, updateDoc, getDoc } from "firebase/firestore";
import {
    getWebStoragePath,
    getThumbStoragePath,
} from "./photoStorage";

const storageInstances = {};

const metadata = {
    cacheControl: 'public, max-age=41536000', // Cache for 1 year
};

/**
 * Generates collision-proof upload IDs
 */
export const generateUploadId = (sessionId, file, index) => {
    const randomSuffix = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    return `${sessionId || 'session'}_file_${index}_${randomSuffix}`;
};

export const getStorageForDomain = async (domain, bucketUrl) => {
    if (storageInstances[domain]) {
        return storageInstances[domain];
    }
    let finalBucketUrl = bucketUrl;

    if (!finalBucketUrl) {
        const studioRef = doc(db, "studios", domain);
        const studioSnap = await getDoc(studioRef);

        if (studioSnap.exists()) {
            const studioData = studioSnap.data();
            if (studioData.bucketUrl) {
                finalBucketUrl = studioData.bucketUrl;
            }
        }
    }

    if (finalBucketUrl) {
        const newStorage = getStorage(app, finalBucketUrl);

        if (isStorageEmulatorConfigured()) {
            connectStorageEmulator(newStorage, getStorageEmulatorHost(), getStorageEmulatorPort());
        }

        storageInstances[domain] = newStorage;
        return newStorage;
    }

    return defaultStorage;
};

/**
 * Worker Pool to manage concurrent uploads and compressions.
 */
export class UploadWorkerPool {
    constructor(concurrency = 4) {
        this.concurrency = concurrency;
        this.queue = [];
        this.activeCount = 0;
    }

    enqueue(task) {
        return new Promise((resolve, reject) => {
            this.queue.push({ task, resolve, reject });
            this.next();
        });
    }

    async next() {
        if (this.activeCount >= this.concurrency || this.queue.length === 0) {
            return;
        }

        this.activeCount++;
        const { task, resolve, reject } = this.queue.shift();

        try {
            const result = await task();
            resolve(result);
        } catch (error) {
            reject(error);
        } finally {
            this.activeCount--;
            this.next();
        }
    }
}

/**
 * Extracts image dimensions asynchronously
 */
export const getImageDimensions = (file) => {
    return new Promise((resolve) => {
        if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
            resolve({ width: 0, height: 0 });
            return;
        }
        const img = new Image();
        img.onload = () => {
            resolve({ width: img.naturalWidth, height: img.naturalHeight });
            URL.revokeObjectURL(img.src);
        };
        img.onerror = () => {
            resolve({ width: 0, height: 0 });
            URL.revokeObjectURL(img.src);
        };
        img.src = URL.createObjectURL(file);
    });
};

/**
 * Resolves a URL for an uploaded storage object.
 * - Emulator mode: resolves through the active Firebase Storage instance so images stay local.
 * - Production: returns the canonical CDN URL.
 */
export const resolveUploadedFileUrl = async (storage, storagePath) => {
    if (isStorageEmulatorConfigured()) {
        return getDownloadURL(ref(storage, storagePath));
    }
    return getCdnUrl(storagePath);
};

/**
 * Derivative Upload Worker (FF-UPLOAD-05, FF-UPLOAD-14, FF-UPLOAD-15)
 * 
 * Uploads a single derivative (web or thumb), updates only its derivative facts in Redux,
 * handles exponential backoff retries, performs verification, and returns the result.
 * Does NOT independently decide parent file completion.
 */
export const uploadDerivativeWorker = async ({
    storage,
    derivativeType,
    domain,
    projectId,
    photoId,
    file,
    fileName,
    dispatch,
    fileId,
    maxRetries = 5,
    initialRetryDelay = 1000,
}) => {
    let retries = 0;

    dispatch(updateDerivativeProgress({
        fileId,
        derivativeType,
        bytesTransferred: 0,
        totalBytes: file.size,
        status: UPLOAD_DERIVATIVE_STATES.UPLOADING,
    }));

    const executeUpload = () => {
        return new Promise((resolve, reject) => {
            // Project-owned storage path: {web|thumb}/{domain}/{projectId}/{photoId}.{ext}
            // collectionId is NOT part of the canonical Photo Asset storage path.
            const storagePath = derivativeType === 'thumb'
                ? getThumbStoragePath(domain, projectId, photoId, fileName)
                : getWebStoragePath(domain, projectId, photoId, fileName);
            const storageRef = ref(storage, storagePath);
            const uploadMetadata = {
                ...metadata,
                contentType: file.type || (derivativeType === 'thumb' ? 'image/webp' : 'image/jpeg'),
            };

            const uploadTask = uploadBytesResumable(storageRef, file, uploadMetadata);

            uploadTask.on(
                'state_changed',
                (snapshot) => {
                    dispatch(updateDerivativeProgress({
                        fileId,
                        derivativeType,
                        bytesTransferred: snapshot.bytesTransferred,
                        totalBytes: snapshot.totalBytes,
                        status: UPLOAD_DERIVATIVE_STATES.UPLOADING,
                    }));
                },
                (error) => {
                    console.error(`Error uploading ${fileName} (${derivativeType}):`, error);
                    handleRetry(error);
                },
                async () => {
                    try {
                        // Verification Phase (FF-UPLOAD-15)
                        // Emulator mode resolves through the active Storage instance; production uses CDN.
                        const url = await resolveUploadedFileUrl(storage, storagePath);
                        if (!url) {
                            throw new Error(`Verification failed: URL empty for ${derivativeType}`);
                        }

                        dispatch(setDerivativeVerified({
                            fileId,
                            derivativeType,
                            url,
                        }));

                        resolve({
                            derivativeType,
                            url,
                            storagePath,
                            totalBytes: uploadTask.snapshot.totalBytes,
                            fileName,
                        });
                    } catch (verifyError) {
                        handleRetry(verifyError);
                    }
                }
            );

            const handleRetry = async (error) => {
                if (retries < maxRetries) {
                    retries++;
                    const delayMs = initialRetryDelay * Math.pow(2, retries);
                    console.log(`Retrying ${fileName} (${derivativeType}) in ${delayMs}ms... (Attempt ${retries}/${maxRetries})`);
                    
                    dispatch(retryDerivative({ fileId, derivativeType }));
                    await delay(delayMs);
                    executeUpload().then(resolve).catch(reject);
                } else {
                    dispatch(updateDerivativeProgress({
                        fileId,
                        derivativeType,
                        status: UPLOAD_DERIVATIVE_STATES.FAILED,
                    }));
                    reject(error);
                }
            };
        });
    };

    return executeUpload();
};

/**
 * Backward compatibility wrapper for uploadFile
 */
export const uploadFile = async (
    storage,
    type,
    domain,
    id,
    photoId,
    file,
    dispatch,
    fileId,
    dateTimeOriginal,
    dimensions
) => {
    const result = await uploadDerivativeWorker({
        storage,
        derivativeType: type,
        domain,
        projectId: id,
        photoId,
        file,
        fileName: file.name,
        dispatch,
        fileId,
    });

    return {
        name: file.name,
        lastModified: file.lastModified,
        dateTimeOriginal,
        url: result.url,
        storagePath: result.storagePath,
        fileId,
        photoId,
        dimensions,
        type,
    };
};

/**
 * Phase 3 & 4: Process file (EXIF, Dimensions, Compression) with discrete processing stages
 */
export const processFileArtifacts = async (fileObj, dispatch) => {
    const { id: fileId, rawFile, name } = fileObj;

    // Step 1: EXIF Extraction
    dispatch(setFileProcessing({
        fileId,
        step: PROCESSING_STEPS.EXIF,
        progress: 25,
    }));

    let dateTimeOriginal;
    try {
        const exifData = await extractExifData(rawFile);
        if (exifData?.DateTimeOriginal?.value) {
            const rawDate = Array.isArray(exifData.DateTimeOriginal.value)
                ? exifData.DateTimeOriginal.value[0]
                : exifData.DateTimeOriginal.value;
            if (typeof rawDate === 'string') {
                const formattedDateString = rawDate.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
                const parsedDate = new Date(formattedDateString);
                if (!isNaN(parsedDate.getTime())) {
                    dateTimeOriginal = parsedDate.toISOString();
                }
            }
        }
    } catch (e) {
        console.warn(`Could not extract EXIF for ${name}:`, e);
    }

    if (!dateTimeOriginal) {
        dateTimeOriginal = new Date(rawFile.lastModified || Date.now()).toISOString();
    }

    // Step 2: Dimensions Extraction
    dispatch(setFileProcessing({
        fileId,
        step: PROCESSING_STEPS.DIMENSIONS,
        progress: 50,
    }));

    let dimensions = { width: 0, height: 0 };
    try {
        dimensions = await getImageDimensions(rawFile);
    } catch (e) {
        console.warn(`Could not read dimensions for ${name}:`, e);
    }

    dispatch(setFileMetadata({
        fileId,
        metadata: { dateTimeOriginal, dimensions },
    }));

    // Step 3: Compression
    dispatch(setFileProcessing({
        fileId,
        step: PROCESSING_STEPS.COMPRESSION,
        progress: 75,
    }));

    const compressedWeb = await imageCompression(rawFile, {
        maxWidthOrHeight: 4096,
        maxSizeMB: 4,
        useWebWorker: true,
    });

    const compressedThumb = await imageCompression(rawFile, {
        maxWidthOrHeight: 1024,
        maxSizeMB: 0.1,
        fileType: 'image/webp',
        initialQuality: 0.7,
        useWebWorker: true,
    });

    const webFile = new File([compressedWeb], name, { type: compressedWeb.type || 'image/jpeg' });
    const thumbFile = new File([compressedThumb], name, { type: compressedThumb.type || 'image/webp' });

    dispatch(setFileProcessing({
        fileId,
        step: PROCESSING_STEPS.DONE,
        progress: 100,
    }));

    dispatch(initFileDerivatives({
        fileId,
        derivatives: {
            web: { totalBytes: webFile.size, status: UPLOAD_DERIVATIVE_STATES.PENDING },
            thumb: { totalBytes: thumbFile.size, status: UPLOAD_DERIVATIVE_STATES.PENDING },
        },
    }));

    return {
        fileId,
        name,
        rawFile,
        webFile,
        thumbFile,
        dateTimeOriginal,
        dimensions,
    };
};

/**
 * Persist uploaded photos and their optional collection relationships.
 * A photo is successful only after every required persistence step succeeds.
 */
export const persistUploadedPhotos = async (
    files,
    {
        domain,
        projectId,
        collectionId,
        createPhoto = createProjectPhoto,
        addToCollection = addPhotoToCollection,
    }
) => {
    const persistedPhotos = [];
    const failedPhotos = [];

    for (const file of files) {
        try {
            await createPhoto(domain, projectId, {
                photoId: file.photoId,
                name: file.name,
                originalSize: file.originalSize,
                lastModified: file.lastModified,
                dateTimeOriginal: file.dateTimeOriginal,
                dimensions: file.dimensions,
                urls: { web: file.url, thumb: file.thumbUrl },
                storage: {
                    webPath: file.storage.webPath,
                    thumbPath: file.storage.thumbPath,
                },
                status: 'active',
                collectionId,
            });

            if (collectionId) {
                await addToCollection(domain, projectId, collectionId, {
                    photoId: file.photoId,
                    name: file.name,
                    originalSize: file.originalSize,
                    lastModified: file.lastModified,
                    dateTimeOriginal: file.dateTimeOriginal,
                    dimensions: file.dimensions,
                    urls: { web: file.url, thumb: file.thumbUrl },
                    storage: file.storage,
                    status: 'active',
                });
            }

            persistedPhotos.push(file);
        } catch (error) {
            console.error(`Failed to persist Project Photo ${file.photoId}:`, error);
            failedPhotos.push({
                ...file,
                persistenceError: error?.message || 'Photo persistence failed',
            });
        }
    }

    return { persistedPhotos, failedPhotos };
};

/**
 * Main Upload Pipeline Entry Point
 *
 * Target flow (Project-Owned Photo Assets):
 *   Process file → Generate photoId → Upload project-owned derivatives →
 *   Persist Project Photo → Create Collection → Photo relationship →
 *   Update counters/events → Refresh application state
 *
 * Collection is NO LONGER the physical owner of uploaded Photos.
 * The upload-generated fileId is the canonical photoId.
 *
 * @param {Object} options
 *   {string} domain - studio domain
 *   {File[]} files - files to upload
 *   {string} id - projectId
 *   {string} collectionId - target Collection (for relationship only, not storage path)
 *   {number} importFileSize
 *   {Function} dispatch - redux dispatch
 *   {string} collectionName
 *   {string} sectionId - smart gallery section
 *   {string} bucketUrl
 *   {number} concurrency
 */
export const handleUpload = async ({
    domain,
    files,
    id,
    collectionId,
    importFileSize,
    dispatch,
    collectionName,
    sectionId,
    bucketUrl,
    concurrency = 4,
}) => {
    console.log(`Starting upload pipeline for ${files.length} files to bucket: ${bucketUrl || 'default'}`);
    const sessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    // 1. Initialize Canonical Session State with Collision-Proof IDs (FF-UPLOAD-13)
    // fileId is the canonical photoId - no second identity system.
    const initialFiles = files.map((file, index) => {
        const fileId = generateUploadId(sessionId, file, index);
        return {
            id: fileId,
            name: file.name,
            size: file.size,
            originalSize: file.size,
            rawFile: file,
        };
    });

    // Mark the session as open before any async work so the navigation guard
    // engages immediately when the user starts an upload.
    dispatch(startUploadSession({
        sessionId,
        files: initialFiles.map(({ rawFile, ...rest }) => rest),
    }));
    dispatch(setUploadStatus(UPLOAD_SESSION_STATUS.OPEN));

    const storage = await getStorageForDomain(domain, bucketUrl);

    const pool = new UploadWorkerPool(concurrency);

    // 2. Process and Upload Each File Deterministically
    const uploadTasks = initialFiles.map((fileObj) => pool.enqueue(async () => {
        try {
            // Stage A: Processing (EXIF, Dimensions, Compression)
            const processed = await processFileArtifacts(fileObj, dispatch);

            // Stage B: Parallel Derivative Uploads (FF-UPLOAD-05)
            // Project-owned paths: web/{domain}/{projectId}/{photoId}.{ext}
            const [webResult, thumbResult] = await Promise.all([
                uploadDerivativeWorker({
                    storage,
                    derivativeType: 'web',
                    domain,
                    projectId: id,
                    photoId: fileObj.id,
                    file: processed.webFile,
                    fileName: fileObj.name,
                    dispatch,
                    fileId: fileObj.id,
                }),
                uploadDerivativeWorker({
                    storage,
                    derivativeType: 'thumb',
                    domain,
                    projectId: id,
                    photoId: fileObj.id,
                    file: processed.thumbFile,
                    fileName: fileObj.name,
                    dispatch,
                    fileId: fileObj.id,
                }),
            ]);

            // Stage C: Deterministic File Completion & Verification (FF-UPLOAD-06, FF-UPLOAD-15)
            dispatch(setFileVerifying({ fileId: fileObj.id }));

            if (!webResult?.url || !thumbResult?.url) {
                throw new Error(`Incomplete derivatives for ${fileObj.name}`);
            }

            dispatch(setFileCompleted({
                fileId: fileObj.id,
                urls: {
                    web: webResult.url,
                    thumb: thumbResult.url,
                },
            }));

            return {
                name: fileObj.name,
                lastModified: fileObj.rawFile.lastModified,
                dateTimeOriginal: processed.dateTimeOriginal,
                dimensions: processed.dimensions,
                url: webResult.url,
                thumbUrl: thumbResult.url,
                thumbAvailable: true,
                fileId: fileObj.id,
                photoId: fileObj.id,
                storage: {
                    webPath: webResult.storagePath,
                    thumbPath: thumbResult.storagePath,
                },
                originalSize: fileObj.originalSize,
            };
        } catch (error) {
            console.error(`Failed to complete upload for ${fileObj.name}:`, error);
            dispatch(setFileFailed({
                fileId: fileObj.id,
                error: error.message || 'Upload failed',
            }));
            return null;
        }
    }));

    const results = await Promise.allSettled(uploadTasks);

    const finalUploadedFiles = results
        .filter((r) => r.status === 'fulfilled' && r.value !== null)
        .map((r) => r.value);
    const failedPhotos = results
        .map((result, index) => ({ result, file: initialFiles[index] }))
        .filter(({ result }) => result.status === 'rejected' || result.value === null)
        .map(({ result, file }) => ({
            photoId: file.id,
            fileId: file.id,
            name: file.name,
            error: result.status === 'rejected'
                ? result.reason?.message || 'Upload failed'
                : 'Upload failed',
        }));

    let persistedPhotos = [];
    let pin = null;

    if (finalUploadedFiles.length > 0) {
        const persistenceResult = await persistUploadedPhotos(finalUploadedFiles, {
            domain,
            projectId: id,
            collectionId,
        });
        persistedPhotos = persistenceResult.persistedPhotos;
        failedPhotos.push(...persistenceResult.failedPhotos);

        // Only fully persisted photos may affect project/collection metadata or completion events.
        if (persistedPhotos.length > 0) {
            try {
                const persistedImportFileSize = persistedPhotos.reduce(
                    (total, photo) => total + (photo.originalSize || 0),
                    0
                );
                const metadataResult = await addUploadedFilesToFirestore(
                    domain,
                    id,
                    collectionId,
                    persistedImportFileSize,
                    persistedPhotos,
                    sectionId
                );
                pin = metadataResult?.pin ?? null;

                await addUploadCompletionEventToFirestore(
                    domain,
                    id,
                    collectionId,
                    persistedPhotos,
                    persistedImportFileSize,
                    collectionName
                );

                trackEvent('gallery_uploaded', {
                    domain,
                    size: persistedImportFileSize,
                    files: persistedPhotos.length,
                });

                dispatch(fetchProjects({ currentDomain: domain }));
            } catch (error) {
                console.error('Firestore batch metadata update failed:', error);
                dispatch(setUploadStatus(UPLOAD_SESSION_STATUS.FAILED));
                showAlert('error', 'Upload record failed to save.');
                return {
                    uploadedFiles: persistedPhotos,
                    failedPhotos,
                    error: error.message || 'Upload record failed to save',
                    pin,
                };
            }
        }
    }

    const successCount = persistedPhotos.length;
    const failureCount = initialFiles.length - successCount;

    if (successCount === initialFiles.length && initialFiles.length > 0) {
        dispatch(setUploadStatus(UPLOAD_SESSION_STATUS.COMPLETED));
        showAlert('success', 'All files uploaded successfully!');
        return { uploadedFiles: persistedPhotos, failedPhotos: [], pin, error: null };
    }

    dispatch(setUploadStatus(UPLOAD_SESSION_STATUS.FAILED));
    if (successCount > 0) {
        showAlert('error', `${successCount} files uploaded; ${failureCount} failed. Check the list.`);
        return {
            uploadedFiles: persistedPhotos,
            failedPhotos,
            pin,
            error: 'Partial failure',
        };
    }

    showAlert('error', 'No files were uploaded successfully.');
    return {
        uploadedFiles: [],
        failedPhotos,
        pin: null,
        error: 'All files failed',
    };
};

/**
 * Upload Cover Photo
 */
export const uploadCover = async (file, project) => {
    const storage = await getStorageForDomain(project.domain);
    const storagePath = `covers/${project.domain}/${project.id}/${file.name}`;
    const storageRef = ref(storage, storagePath);

    const uploadMetadata = {
        ...metadata,
        contentType: file.type || 'image/jpeg',
    };

    await uploadBytes(storageRef, file, uploadMetadata);
    const newCoverUrl = await resolveUploadedFileUrl(storage, storagePath);

    const projectDocRef = doc(db, "studios", project.domain, "projects", project.id);
    await updateDoc(projectDocRef, { projectCover: newCoverUrl });

    return newCoverUrl;
};

/**
 * Upload Studio Logo
 */
export const uploadStudioLogo = async (file, studioDomain) => {
    const storage = await getStorageForDomain(studioDomain);
    const storagePath = `branding/${studioDomain}/logo/${file.name}`;
    const storageRef = ref(storage, storagePath);

    const uploadMetadata = {
        ...metadata,
        contentType: file.type || 'image/jpeg',
    };

    await uploadBytes(storageRef, file, uploadMetadata);
    const newLogoUrl = await resolveUploadedFileUrl(storage, storagePath);

    const studioDocRef = doc(db, "studios", studioDomain);
    await updateDoc(studioDocRef, { studioLogo: newLogoUrl });

    return newLogoUrl;
};
