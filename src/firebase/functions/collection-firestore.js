import { db } from "../app";
import { trackEvent } from "../../analytics/utils";
import { doc, collection, getDoc, setDoc, updateDoc, arrayUnion } from "firebase/firestore";
import { deleteCollectionFromStorage } from "../../utils/storageOperations";
import { generateRandomString } from "../../utils/stringUtils";
import { removePhotoFromCollection } from './photo-firestore';

// Collection Operations
export const addCollectionToStudioProject = async (domain, projectId, collectionData) => {
    const { name, status } = collectionData;
    const id = `${name.toLowerCase().replace(/\s/g, '-')}-${generateRandomString(5)}`;

    const collectionDoc = {
        id: `${id}`,
        name,
        status,
        photoIds: [], // Collection → Photo relationship (ordered list of photoIds)
        photoCount: 0,
        smartGallery: {
            id: `${id}`,
            name: name,
            description: "",
            projectCover: "",
            focusPoint: {
                x: 0.5,
                y: 0.5
            },
            coverSize: "medium",
            textPosition: "center",
            overlayColor: "rgba(0, 0, 0, 0.5)",
            sections: [],
            createdAt: Date.now(),
            updatedAt: Date.now(),
        },
    };

    try {
        // Reference to the studio document
        const studioDocRef = doc(db, 'studios', domain);

        // Reference to the specific project's document within the studio
        const projectDocRef = doc(studioDocRef, 'projects', projectId);

        // Reference to the collections sub-collection within the project
        const collectionsCollectionRef = collection(projectDocRef, 'collections');

        // Update the project with the new collection ID, name, and status
        await updateDoc(projectDocRef, {
            collections: arrayUnion({ id, name, status, photoCount: 0 }), // Assuming collections is an array in your projectData
        });

        // Create the new collection document in the Firestore
        await setDoc(doc(collectionsCollectionRef, collectionDoc.id), collectionDoc);

        console.log('Collection added to project successfully 🎉');
        return collectionDoc.id;
    } catch (error) {
        console.error('Error adding collection to project:', error.message);
        throw error;
    }
};
export const deleteCollectionFromFirestore = async (domain, projectId, collectionId) => {
    console.log('deleteCollectionFromFirestore')
    if (!domain || !projectId || !collectionId) {
        throw new Error('Domain, Project ID, and Collection ID are required for deletion.');
    }
    
    let color = domain === '' ? 'gray' : '#0099ff';
    console.log(`%cDeleting Collection ${collectionId} from Project ${projectId} in ${domain ? domain : 'undefined'}`, `color: ${color};`);

    const studioDocRef = doc(db, 'studios', domain);
    const projectsCollectionRef = collection(studioDocRef, 'projects');
    const projectDocRef = doc(projectsCollectionRef, projectId);

    try {
        const projectSnapshot = await getDoc(projectDocRef);

        if (projectSnapshot.exists()) {
            const projectData = projectSnapshot.data();
            const updatedCollections = projectData.collections.filter(
                (collection) => collection.id !== collectionId
            );

            await updateDoc(projectDocRef, { collections: updatedCollections });
            color = '#54a134';
            console.log(`%cCollection ${collectionId} deleted successfully from Project ${projectId} in ${domain}`, `color: ${color};`);

            // --- Mandatory delete semantics for Project-Owned Photos ---
            // Deleting a Collection must:
            //   - remove Collection → Photo relationships (photoIds[])
            //   - remove Collection-specific metadata
            //   - PRESERVE Project Photo Assets (photos/{photoId})
            //   - PRESERVE Photos referenced by other Collections, Selection, Design, AI, Delivery
            // Deleting a Collection must NEVER delete canonical Project Photos.
            //
            // We remove each photoId from this collection's photoIds[] relationship
            // but do NOT touch the underlying Project Photo documents or Storage objects.
            const collectionDocRef = doc(projectDocRef, 'collections', collectionId);
            const collectionSnap = await getDoc(collectionDocRef);
            if (collectionSnap.exists()) {
                const collectionData = collectionSnap.data();
                const photoIds = Array.isArray(collectionData.photoIds) ? collectionData.photoIds : [];
                for (const photoId of photoIds) {
                    try {
                        await removePhotoFromCollection(domain, projectId, collectionId, photoId);
                    } catch (e) {
                        console.warn(`Failed to remove photo ${photoId} from collection ${collectionId}:`, e.message);
                    }
                }
            }

            // Storage cleanup: only remove collection-specific (non-photo) storage.
            // Canonical Project Photo storage (web/{domain}/{projectId}/{photoId}) is
            // NOT deleted here — it belongs to the Project, not the Collection.
            deleteCollectionFromStorage(domain, projectId, collectionId); // collection-specific stubs only
        } else {
            color = 'red';
            console.error(`%cProject ${projectId} does not exist in ${domain}`, `color: ${color};`);
            throw new Error('Project does not exist.');
        }
    } catch (error) {
        color = 'red';
        console.error(`%cError deleting collection ${collectionId} from Project ${projectId} in ${domain}: ${error.message}`, `color: ${color};`);
        throw error;
    }
};
export const updateCollectionNameInFirestore = async (domain, projectId, collectionId, newName) => {
    try {
      const collectionDocRef = doc(db, 'studios', domain, 'projects', projectId, 'collections', collectionId);
      await updateDoc(collectionDocRef, { name: newName });

      const projectDocRef = doc(db, 'studios', domain, 'projects', projectId);
      const projectSnapshot = await getDoc(projectDocRef);

      if (projectSnapshot.exists()) {
        const projectData = projectSnapshot.data();
        const updatedCollections = projectData.collections.map(collection => {
            if (collection.id === collectionId) {
                return { ...collection, name: newName };
            }
            return collection;
        });

        await updateDoc(projectDocRef, { collections: updatedCollections });
      }

      console.log('Collection name updated successfully 🎉');
    } catch (error) {
      console.error('Error updating collection name:', error.message);
      throw error;
    }
  };
export const fetchCollectionStatus = async (domain, projectId, collectionId) => {
    console.log(domain, projectId, collectionId);
    if (!domain || !projectId || !collectionId) {
        throw new Error('Domain, Project ID, and Collection ID are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);

    try {
        // --- Studio-status enforcement (access-control boundary) ---
        // Gallery access requires: Studio allowed + Project allowed + Collection allowed.
        // A suspended/inactive studio blocks the gallery even if the collection is active.
        const studioSnapshot = await getDoc(studioDocRef);
        if (studioSnapshot.exists()) {
            const studioStatus = (studioSnapshot.data()?.status || 'active').toLowerCase();
            if (studioStatus === 'suspended') {
                const err = new Error('Studio suspended.');
                err.code = 'studio-suspended';
                throw err;
            }
            if (studioStatus === 'inactive') {
                const err = new Error('Studio inactive.');
                err.code = 'studio-inactive';
                throw err;
            }
        }
        // If the studio document is missing, fall through to the project check
        // below so callers still get a meaningful "Project does not exist" error.

        const projectsCollectionRef = collection(studioDocRef, 'projects');
        const projectDocRef = doc(projectsCollectionRef, projectId);

        const projectSnapshot = await getDoc(projectDocRef);

        if (!projectSnapshot.exists()) {
            throw new Error('Project does not exist.');
        }

        const projectData = projectSnapshot.data();
        const matchedCollection = projectData.collections.find(c => c.id === collectionId);

        if (matchedCollection) {
            return matchedCollection.status;
        } else {
            throw new Error('Collection not found in project.');
        }
    } catch (error) {
        console.error(`Error fetching collection status: ${error.message}`);
        throw error;
    }
};

export const updateCollectionStatusByCollectionIdInFirestore = async (domain, projectId, collectionId, status,selectionGallery) => {
    try {

        console.log(status,selectionGallery)
        const projectRef = doc(db, 'studios', domain, 'projects', projectId);
        const projectSnapshot = await getDoc(projectRef);

        if (!projectSnapshot.exists()) {
            throw new Error('Project does not exist.');
        }

        const projectData = projectSnapshot.data();
        const previousCollection = (projectData.collections || []).find((collection) => collection.id === collectionId);
        const updatedCollections = (projectData.collections || []).map(collection => {
            if (collection.id === collectionId) {
                return { 
                    ...collection, 
                    selectionGallery: selectionGallery !== undefined ? selectionGallery : (collection?.selectionGallery ?? false),
                    status:status,
                    version: 2
                };
            }
            return collection;
        });

        await updateDoc(projectRef, { collections: updatedCollections });
        if (previousCollection?.status !== status) {
            trackEvent('collection_visibility_changed', {
                visibility: status === 'visible' ? 'visible' : status === 'hide' ? 'hidden' : 'other',
            });
        }
        if (status === 'visible' && previousCollection?.status !== 'visible') {
            trackEvent('gallery_published', { gallery_type: 'photo_collection' });
        }
        console.log(`Collection ${collectionId} status updated to ${status} for project ${projectId}`);
    } catch (error) {
        console.error("Error updating collection status:", error);
        throw error;
    }
};


export const updateSelectionGalleryStatusByCollectionIdInFirestore = async (domain, projectId, collectionId, status) => {
    try {
        const projectRef = doc(db, 'studios', domain, 'projects', projectId);
        const projectSnapshot = await getDoc(projectRef);

        if (!projectSnapshot.exists()) {
            throw new Error('Project does not exist.');
        }

        const projectData = projectSnapshot.data();
        const updatedCollections = projectData.collections.map(collection => {
            if (collection.id === collectionId) {
                return { 
                    ...collection, 
                    selectionGallery:status,
                };
            }
            return collection;
        });

        await updateDoc(projectRef, { collections: updatedCollections });
        console.log(`Collection ${collectionId} selection gallery status updated to ${status} for project ${projectId}`);
    } catch (error) {
        console.error("Error updating collection selection gallery status:", error);
        throw error;
    }
};
export const updateCollectionSelectionStatusByCollectionIdInFirestore = async (domain, projectId, collectionId, status) => {
    try {
        const projectRef = doc(db, 'studios', domain, 'projects', projectId);
        const projectSnapshot = await getDoc(projectRef);

        if (!projectSnapshot.exists()) {
            throw new Error('Project does not exist.');
        }

        const projectData = projectSnapshot.data();
        const updatedCollections = projectData.collections.map(collection => {
            if (collection.id === collectionId) {
                return { 
                    ...collection, 
                    selectionStatus:status,
                };
            }
            return collection;
        });

        await updateDoc(projectRef, { collections: updatedCollections });
        console.log(`Collection ${collectionId} selection status updated to ${status} for project ${projectId}`);
    } catch (error) {
        console.error("Error updating collection selection status:", error);
        throw error;
    }
};

/**
 * Studio-status-aware gallery access decision.
 *
 * Resolves domain → studio → studio.status → project → collection and denies
 * gallery access when the studio is not permitted to serve the gallery.
 *
 * Effective rule: Studio allowed + Project allowed + Collection allowed → visible.
 * If any required parent access condition fails → blocked.
 *
 * Collection status, project status, subscription status, and studio status
 * remain separate concepts; this function only combines them into a decision.
 *
 * @returns {Promise<{allowed: boolean, reason: string|null, studioStatus: string|null, collectionStatus: string|null, projectStatus: string|null}>}
 */
export const fetchGalleryAccess = async (domain, projectId, collectionId) => {
    if (!domain || !projectId || !collectionId) {
        throw new Error('Domain, Project ID, and Collection ID are required.');
    }

    const studioDocRef = doc(db, 'studios', domain);
    const projectDocRef = doc(studioDocRef, 'projects', projectId);

    // 1. Studio check (operational access to the tenant — not billing status).
    let studioStatus = null;
    try {
        const studioSnapshot = await getDoc(studioDocRef);
        if (studioSnapshot.exists()) {
            studioStatus = (studioSnapshot.data()?.status || 'active').toLowerCase();
        }
    } catch (error) {
        console.error(`Error fetching studio status for gallery access: ${error.message}`);
        throw error;
    }

    if (studioStatus === 'suspended') {
        return { allowed: false, reason: 'studio-suspended', studioStatus, collectionStatus: null, projectStatus: null };
    }
    if (studioStatus === 'inactive') {
        return { allowed: false, reason: 'studio-inactive', studioStatus, collectionStatus: null, projectStatus: null };
    }

    // 2. Project + collection checks.
    const projectSnapshot = await getDoc(projectDocRef);
    if (!projectSnapshot.exists()) {
        const err = new Error('Project does not exist.');
        err.code = 'project-not-found';
        throw err;
    }
    const projectData = projectSnapshot.data();
    const matchedCollection = projectData.collections?.find(c => c.id === collectionId);
    if (!matchedCollection) {
        const err = new Error('Collection not found in project.');
        err.code = 'collection-not-found';
        throw err;
    }

    const collectionStatus = matchedCollection.status;
    const projectStatus = projectData.status || null;
    const allowed = collectionStatus === 'visible' || collectionStatus === 'active';
    return {
        allowed,
        reason: allowed ? null : 'collection-hidden',
        studioStatus: studioStatus || 'active',
        collectionStatus,
        projectStatus,
    };
};
