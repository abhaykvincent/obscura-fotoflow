import { db } from "../app";
import { doc, collection, getDocs, getDoc, setDoc, updateDoc, arrayUnion, arrayRemove, runTransaction } from "firebase/firestore";
import { deleteProjectFromStorage } from "../../utils/storageOperations";
import { generateRandomString } from "../../utils/stringUtils";
import { isProduction, trackEvent } from "../../analytics/utils";
import { bytesToMB, toByteSize } from "../../utils/storageUnits";
import {
    buildStudioStorageUpdate,
    buildStudioStorageFieldUpdate,
    STORAGE_ACCOUNTING_OPERATIONS,
} from "./storageAccounting";

// Projects //
export const fetchProjectsFromFirestore = async (domain) => {
    try{
        let color = domain === '' ? 'gray' : '#0099ff';
        const studioDocRef = doc(db, 'studios', domain);
        const projectsCollectionRef = collection(studioDocRef, 'projects');
        let  querySnapshot 

        try {
        querySnapshot = await getDocs(projectsCollectionRef)
        }
        catch (error) {
            let color = 'red';
            console.error(`%cError fetching projects from ${domain ? domain : 'undefined'}:`, `color: ${color};`, error);
            return []; // Return an empty array or handle the error appropriately
        }
        
        const projectsData = querySnapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
        }));
        color='#54a134';
        console.log(`%cFetched all ${projectsData.length} Projects from ${domain ? domain : 'undefined'}`, `color: ${color}; `);

        return projectsData;
    }
    catch (error) {
        let color = 'red';
        console.error(`%cError fetching projects from ${domain ? domain : 'undefined'}:`, `color: ${color};`, error);
        return []; // Return an empty array or handle the error appropriately
    }
};
export const fetchProject = async (domain, projectId) => {
    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDoc = doc(projectsCollectionRef, projectId);
    const [projectSnapshot, collectionsSnapshot] = await Promise.all([
        getDoc(projectDoc),
        getDocs(collection(projectDoc, 'collections')),
    ]);

    const projectData = projectSnapshot.data();

    if (!isProduction) {
        let color = projectData ? '#21ade4ff' : 'gray';
        console.log(`%c 🔥 Project`, `color: ${color};`, projectData);
    }

    if (!projectData) {
        return projectData;
    }

    const collectionDocsById = new Map();
    collectionsSnapshot.docs.forEach((d) => {
        collectionDocsById.set(d.id, d.data());
    });

    projectData.collections = (projectData.collections || []).map((coll) => {
        const subCollectionId = coll.id;
        const collectionData = collectionDocsById.get(subCollectionId);

        if (collectionData) {
            // Sort files by file name
            if (collectionData.uploadedFiles && Array.isArray(collectionData.uploadedFiles)) {
                collectionData.uploadedFiles.sort((a, b) => a.name.localeCompare(b.name));
            }

            return { ...coll, ...collectionData, id: coll.id };
        }
        throw new Error('Collection does not exist.');
    });

    return projectData;
};

// Project Operations
export const addProjectToStudio = async (domain, project) => {
    console.log("kjvhewfgshjcehjjbfckj efsbvchfsb vn sfbnv vbnf vfbn ")
    // if wedding type and merge name, and name2 and name 
    if (project.type === 'Wedding' && project.name2 && project.name) {
        project.name = `${project.name} & ${project.name2}`;
    }
    const id = project.type !== 'Portfolio'?`${project.name.toLowerCase().replace(/\s/g, '-')}-${generateRandomString(5)}`:'portfolio';
    const projectData = {
      id,
      ...project,
      projectValidityMonths: project.projectValidityMonths || '6',
      fileRetentionYears: project.fileRetentionYears || '1',
      storage: {
        status: 'active',
        storageHistory: [{
          status: 'active',
          dateMoved: Date.now()
        }]
      }
    };
  
    try {
      const studioDocRef = doc(db, 'studios', domain);
      const projectsCollectionRef = collection(studioDocRef, 'projects');
      await setDoc(doc(projectsCollectionRef, id), projectData);
      console.log("Project added successfully 🎉");
      return projectData;
    } catch (error) {
      console.error('Error adding project:', error.message);
      throw error;
    }
};
export const deleteProjectFromFirestore = async (domain, bucketUrl, projectId) => {
    if (!domain || !projectId) {
        throw new Error('Domain and Project ID are required for deletion.');
    }
    let color = domain === '' ? 'gray' : '#0099ff';
    console.log(`%cDeleting Project ${projectId} from ${domain ? domain : 'undefined'}`, `color: ${color};`);

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        // Atomic delete + studio decrement. The project document is the
        // idempotency guard: once deleted, a retry cannot decrement again.
        await runTransaction(db, async (transaction) => {
            const projectSnapshot = await transaction.get(projectDocRef);
            if (!projectSnapshot.exists()) {
                throw new Error('Project does not exist.');
            }

            const projectData = projectSnapshot.data();
            const isArchived = projectData.storage?.status === 'archive';
            const totalBytes = toByteSize(projectData.totalFileSize, 'project.totalFileSize');

            transaction.delete(projectDocRef);

            // Archived projects were already removed from hot storage usage.
            if (!isArchived && totalBytes > 0) {
                transaction.set(
                    studioDocRef,
                    buildStudioStorageUpdate(totalBytes, {
                        operation: STORAGE_ACCOUNTING_OPERATIONS.PROJECT_DELETE,
                        direction: 'decrement',
                        domain,
                        projectId,
                        idempotency: 'deleted',
                    }),
                    { merge: true }
                );
            }
        });

        color = '#54a134';
        console.log(`%cProject ${projectId} deleted successfully from ${domain}`, `color: ${color};`);
        deleteProjectFromStorage(domain,bucketUrl, projectId); // Assuming you also pass the domain to this function
    } 
    catch (error) {
        color = 'red';
        console.error(`%cError deleting project ${projectId} from ${domain}: ${error.message}`, `color: ${color};`);
        throw error;
    }
};
export const updateProjectNameInFirestore = async (domain, projectId, newName) => {
    try {
      const projectDocRef = doc(db, 'studios', domain, 'projects', projectId);
      await updateDoc(projectDocRef, { name: newName });
      console.log('Project name updated successfully 🎉');
    } catch (error) {
      console.error('Error updating project name:', error.message);
      throw error;
    }
  };
export const updateProjectStatusInFirestore = async (domain, projectId, status) => {
    if (!domain || !projectId || !status) {
        throw new Error('Domain, Project ID, and status are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        const projectSnapshot = await getDoc(projectDocRef);

        if (projectSnapshot.exists()) {
            const previousStatus = projectSnapshot.data()?.status || 'unknown';
            await updateDoc(projectDocRef, { status });
            if (previousStatus !== status) {
                trackEvent('project_status_changed', {
                    from_status: previousStatus,
                    to_status: status,
                });
                if (previousStatus === 'draft' && status === 'active') {
                    trackEvent('booking_confirmed', { lead_to_confirm_bucket: 'confirmed' });
                }
            }
            if (status === 'completed') {
                trackEvent('delivery_completed', { delivery_method: 'gallery' });
            }
            if (status === 'selected') {
                trackEvent('selection_completed');
            }
            let statusColor = status === 'active' ? '#54a134' : status === 'selected' ? '#b55ee4ff' : status === 'deleted' ? 'red' : 'gray'
            console.log(`%cProject status - Updated to "${status}"  %c${projectId}.`, `color: #54a134;`, `color: ${statusColor}; font-weight: bold;`);
        } else {
            console.log(`%cProject ${projectId} does not exist.`, 'color: red;');
            throw new Error('Project does not exist.');
        }
    } catch (error) {
        console.error(`%cError updating project status for project: ${projectId} - ${error.message}`, 'color: red;');
        throw error;
    }
};
export const updateProjectLastOpenedInFirestore = async (domain, projectId) => {
    if (!domain || !projectId) {
        throw new Error('Domain and Project ID are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        const projectSnapshot = await getDoc(projectDocRef);

        if (projectSnapshot.exists()) {
            // Update the lastOpened field to the current time
            await updateDoc(projectDocRef, { lastOpened: new Date().getTime() });
            console.log(`%c👆🏽Last Opened - Updated! ${projectId} `, `color: #54a134;`);
        } else {
            console.log(`%cProject ${projectId} does not exist.`, 'color: red;');
            throw new Error('Project does not exist.');
        }
    } catch (error) {
        console.error(`%cError updating lastOpened for project: ${projectId} - ${error.message}`, 'color: red;');
        throw error;
    }
};

export const updateProjectSelectedImageIdsInFirestore = async (domain, projectId, selectedImageIds) => {
    if (!domain || !projectId || !selectedImageIds) {
        throw new Error('Domain, Project ID, and selectedImageIds are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        await updateDoc(projectDocRef, { selectedImageIds });
        console.log(`%c✅ Selections Synced! ${projectId}`, `color: #54a134;`);
    } catch (error) {
        console.error(`%cError updating selectedImageIds for project: ${projectId} - ${error.message}`, 'color: red;');
        throw error;
    }
};

/**
 * Incremental update for selections using arrayUnion and arrayRemove.
 * This ensures concurrency is handled and no selections are lost if multiple users/tabs are active.
 */
export const updateProjectSelectionsIncremental = async (domain, projectId, toAdd = [], toRemove = []) => {
    if (!domain || !projectId) {
        throw new Error('Domain and Project ID are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        if (toAdd.length > 0) {
            await updateDoc(projectDocRef, {
                selectedImageIds: arrayUnion(...toAdd)
            });
        }
        if (toRemove.length > 0) {
            await updateDoc(projectDocRef, {
                selectedImageIds: arrayRemove(...toRemove)
            });
        }
        console.log(`%c✅ Selections Incremental Sync Completed! ${projectId}`, `color: #54a134;`);
    } catch (error) {
        console.error(`%cError performing incremental update for project: ${projectId} - ${error.message}`, 'color: red;');
        throw error;
    }
};

export const updateProjectLastProgressInFirestore = async (domain, projectId, lastProgress) => {
    if (!domain || !projectId || !lastProgress) {
        throw new Error('Domain, Project ID, and lastProgress are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        await updateDoc(projectDocRef, { lastProgress });
        console.log(`%c📍 Progress Saved: Collection ${lastProgress.collectionId}, Page ${lastProgress.page}`, `color: #21ade4ff;`);
    } catch (error) {
        console.error(`%cError updating lastProgress for project: ${projectId} - ${error.message}`, 'color: red;');
        throw error;
    }
};

export const updateProjectStorageToArchive = async (domain, projectId) => {
    if (!domain || !projectId) {
        throw new Error('Domain and Project ID are required for archiving.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectDocRef = doc(db, 'studios', domain, 'projects', projectId);

    try {
        let didArchive = false;
        await runTransaction(db, async (transaction) => {
            const projectSnapshot = await transaction.get(projectDocRef);
            if (!projectSnapshot.exists()) {
                throw new Error('Project does not exist.');
            }

            const projectData = projectSnapshot.data();
            if (projectData.storage?.status === 'archive') {
                console.log(`Project ${projectId} is already archived.`);
                return;
            }

            // Read and validate the studio in the same transaction so the status
            // transition and accounting delta commit atomically. Never let an
            // increment transform initialize missing/corrupt usage to a negative value.
            const totalBytes = toByteSize(projectData.totalFileSize, 'project.totalFileSize');
            const studioSnapshot = await transaction.get(studioDocRef);

            if (totalBytes > 0) {
                if (!studioSnapshot.exists()) {
                    throw new Error(
                        `Cannot archive project ${projectId}: studio storage usage is missing. Reconcile studio storage before retrying.`
                    );
                }

                const usedMB = studioSnapshot.data()?.usage?.storage?.used;
                const requiredMB = bytesToMB(totalBytes, 'project.totalFileSize');
                if (typeof usedMB !== 'number' || !Number.isFinite(usedMB) || usedMB < 0) {
                    throw new Error(
                        `Cannot archive project ${projectId}: studio usage.storage.used is missing or invalid. Reconcile studio storage before retrying.`
                    );
                }
                if (usedMB < requiredMB) {
                    throw new Error(
                        `Cannot archive project ${projectId}: studio storage usage (${usedMB} MB) is lower than the project size (${requiredMB} MB). Reconcile studio storage before retrying.`
                    );
                }
            }

            const retentionYears = parseInt(projectData.fileRetentionYears || '1', 10);
            const storageExpiryDate = new Date(projectData.createdAt);
            storageExpiryDate.setMonth(storageExpiryDate.getMonth() + (retentionYears * 12));
            storageExpiryDate.setDate(storageExpiryDate.getDate() + 30);

            const historyEntry = { status: 'archive', dateMoved: Date.now() };
            transaction.update(projectDocRef, {
                status: 'archive',
                storage: {
                    ...projectData.storage,
                    status: 'archive',
                    expiryDate: storageExpiryDate.getTime(),
                    storageHistory: arrayUnion(historyEntry),
                },
            });

            if (totalBytes > 0) {
                transaction.update(studioDocRef, buildStudioStorageFieldUpdate(totalBytes, {
                    operation: STORAGE_ACCOUNTING_OPERATIONS.PROJECT_ARCHIVE,
                    direction: 'decrement',
                    domain,
                    projectId,
                    idempotency: 'archived',
                }));
            }
            didArchive = true;
        });
        if (didArchive) trackEvent('project_archived', { age_bucket: 'unknown' });
        console.log(`Project ${projectId} storage status updated to archive.`);
    } catch (error) {
        console.error(`Error updating project storage for ${projectId}: ${error.message}`);
        throw error;
    }
};

export const restoreProjectFromArchive = async (domain, projectId) => {
    if (!domain || !projectId) {
        throw new Error('Domain and Project ID are required for restoration.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectDocRef = doc(db, 'studios', domain, 'projects', projectId);

    try {
        let didRestore = false;
        await runTransaction(db, async (transaction) => {
            const projectSnapshot = await transaction.get(projectDocRef);
            if (!projectSnapshot.exists()) {
                throw new Error('Project does not exist.');
            }

            const projectData = projectSnapshot.data();
            if (projectData.storage?.status !== 'archive') {
                console.log(`Project ${projectId} is not archived.`);
                return;
            }

            await transaction.get(studioDocRef);
            const now = Date.now();
            const historyEntry = { status: 'active', dateMoved: now };

            transaction.update(projectDocRef, {
                status: 'active',
                storage: {
                    ...projectData.storage,
                    status: 'active',
                    lastRestoredAt: now,
                    storageHistory: arrayUnion(historyEntry),
                },
            });

            const totalBytes = toByteSize(projectData.totalFileSize, 'project.totalFileSize');
            if (totalBytes > 0) {
                transaction.update(studioDocRef, buildStudioStorageFieldUpdate(totalBytes, {
                    operation: STORAGE_ACCOUNTING_OPERATIONS.PROJECT_RESTORE,
                    direction: 'increment',
                    domain,
                    projectId,
                    idempotency: 'restored',
                }));
            }
            didRestore = true;
        });
        if (didRestore) trackEvent('project_restored', { age_bucket: 'unknown' });
        console.log(`Project ${projectId} storage status restored to active.`);
    } catch (error) {
        console.error(`Error restoring project storage for ${projectId}: ${error.message}`);
        throw error;
    }
};

export const migrateProjectsValidityFields = async () => {
    try {
        const studiosCollectionRef = collection(db, 'studios');
        const studiosSnapshot = await getDocs(studiosCollectionRef);
        let totalUpdated = 0;

        for (const studioDoc of studiosSnapshot.docs) {
            const domain = studioDoc.id;
            const projectsCollectionRef = collection(db, 'studios', domain, 'projects');
            const projectsSnapshot = await getDocs(projectsCollectionRef);

            for (const projectDoc of projectsSnapshot.docs) {
                const projectData = projectDoc.data();
                const updates = {};

                // Migration logic:
                // If fileRetentionYears is missing, it's an old project.
                // Old projectValidityMonths (1, 2, 3) were actually years.
                if (!projectData.fileRetentionYears) {
                    const oldValidity = parseInt(projectData.projectValidityMonths || '1');
                    
                    if (oldValidity <= 3) {
                        // It was years
                        updates.fileRetentionYears = String(oldValidity);
                        updates.projectValidityMonths = '3'; // Default gallery validity
                    } else {
                        // It might already be in months or default
                        updates.fileRetentionYears = '1';
                        updates.projectValidityMonths = String(oldValidity);
                    }
                }

                if (Object.keys(updates).length > 0) {
                    const projectDocRef = doc(db, 'studios', domain, 'projects', projectDoc.id);
                    await updateDoc(projectDocRef, updates);
                    totalUpdated++;
                }
            }
        }

        console.log(`Migration complete. Updated ${totalUpdated} projects.`);
        return totalUpdated;
    } catch (error) {
        console.error('Error migrating projects validity fields:', error);
        throw error;
    }
};

export const addProjectActivityLogInFirestore = async (domain, projectId, activityEntry) => {
    try {
        const projectDocRef = doc(db, 'studios', domain, 'projects', projectId);
        const activity = {
            id: `act-${generateRandomString(5)}`,
            timestamp: Date.now(),
            ...activityEntry
        };
        await updateDoc(projectDocRef, {
            activityLog: arrayUnion(activity)
        });
        return activity;
    } catch (error) {
        console.error('Error logging project activity:', error);
        throw error;
    }
};

