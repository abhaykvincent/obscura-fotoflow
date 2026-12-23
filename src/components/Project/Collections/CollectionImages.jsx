import React, { useState, useEffect, useRef, useCallback } from 'react';

import ImageGallery from '../../ImageGallery/ImageGallery';
import { fetchCollectionPhotosPage, fetchImages } from '../../../firebase/functions/firestore';
import { addAllFileSizesToMB, validateFileTypes } from '../../../utils/fileUtils';
import UploadButton from '../../UploadButton/UploadButton';
import { useDispatch, useSelector } from 'react-redux';
import { 
    selectUploadStatus,
    clearUploadSession
} from '../../../app/slices/uploadSlice';
import animationData from '../../../assets/animations/UploadFiles.json';
import { selectDomain, selectUserStudio } from '../../../app/slices/authSlice';
import DownloadFiles from '../../DownloadFiles/DownloadFiles';
import { findCollectionById } from '../../../utils/CollectionQuery';
import { openModal } from '../../../app/slices/modalSlice';
import ImageGalleryGrid from '../../ImageGallery/ImageGalleryGrid';
import CollectionImagesSkeleton from './CollectionImagesSkeleton';
import { showAlert } from '../../../app/slices/alertSlice';
import { selectStudio, selectStudioStorageUsage } from '../../../app/slices/studioSlice';
import { handleUpload } from '../../../utils/uploadOperations';
import { createNotification } from '../../../app/slices/notificationSlice';
import { updateCollectionStatus } from '../../../app/slices/projectsSlice';
import ImageGalleryDesigner from '../../ImageGalleryDesigner/ImageGalleryDesigner';
import { selectGalleryMode, setGalleryMode } from '../../../app/slices/gallerySlice';
import { getOperatingSystem } from '../../../utils/generalUtils';
import TimelineGallery from '../../../features/TimelineGallery/TimelineGallery';
import useAdminAuth from '../../../hooks/useAdminAuth';
import { trackEvent } from '../../../analytics/utils';

const matchesSelection = (image, selectedSet) => [
    image.photoId,
    image.fileId,
    image.id,
    image.url,
    image.name
].some((identifier) => identifier && selectedSet.has(identifier));

const applySelectionStatus = (images, selectedIds = []) => {
    const selectedSet = new Set(selectedIds);

    return images.map((img) => ({
        ...img,
        status: matchesSelection(img, selectedSet)
            ? 'selected'
            : (img.status === 'selected' ? 'none' : img.status)
    }));
};

const CollectionImages = ({ id, collectionId, project, setSelectedCount }) => {
    const projectCollectionRef = useRef(null);
    const dispatch = useDispatch();
    const requestedGalleryMode = useSelector(selectGalleryMode);
    const isAdmin = useAdminAuth();
    // Timeline (New) is developer-only. A persisted mode must never expose it to
    // a non-admin (e.g. mode left in Redux after switching accounts/studios).
    const timelineAllowed = isAdmin && requestedGalleryMode === 'timelineMode';
    const galleryMode = requestedGalleryMode === 'timelineMode' && !timelineAllowed
        ? 'workflowMode'
        : requestedGalleryMode;
    const domain = useSelector(selectDomain);
    const storageLimit = useSelector(selectStudioStorageUsage);
    const currentStudio = useSelector(selectUserStudio);
    const studio = useSelector(selectStudio);
    // dark light mode
    const [displayMode, setDisplayMode] = useState('darkMode');
    const [uploadTrigger, setUploadTrigger] = useState(false);

    // Files
    const [collectionImages, setCollectionImages] = useState([]);
    // Complete collection (all pages) used for selection totals and exports.
    // Paginated rendering still reads only `collectionImages`.
    const [allCollectionPhotos, setAllCollectionPhotos] = useState([]);
    const [imageUrls, setImageUrls] = useState([]);
    const [selectedImages, setSelectedImages] = useState([]);
    const [isPhotosImported, setIsPhotosImported] = useState(false);
    const [isLoadingPhotos, setIsLoadingPhotos] = useState(true);
    const [galleryView, setGalleryView] = useState('grid');

    // Import size
    const [showAllPhotos, setShowAllPhotos] = useState(true);
    const [size] = useState(16);
    const [totalPhotos, setTotalPhotos] = useState(0);
    const [nextOffset, setNextOffset] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const activeCollectionRef = useRef(null);
    const collectionDataRef = useRef(null);

    // Upload progress state (uploadList and uploadStatus) is now managed by Redux.
    // Local useState for uploadList and uploadStatus are removed.

    const [copyStatus, setCopyStatus] = useState('Desktop');
    
    const defaultOptions = {
        loop: true,
        autoplay: true,
        animationData: animationData,
        rendererSettings: {
            preserveAspectRatio: 'xMidYMid slice',
        },
    };

    const galleryPageRef = useRef(null);
    const loaderRef = useRef(null);

    const loadMorePhotos = useCallback(async () => {
        if (isLoadingMore || !hasMore) return;
        const activeCollectionId = activeCollectionRef.current;
        if (!activeCollectionId) return;

        const selectedIds = project?.selectedImageIds || [];
        setIsLoadingMore(true);
        try {
            const result = await fetchCollectionPhotosPage(domain, id, activeCollectionId, {
                offset: nextOffset,
                limit: size,
                collectionData: collectionDataRef.current,
            });
            if (activeCollectionRef.current !== activeCollectionId) return;
            collectionDataRef.current = result.collectionData;
            setCollectionImages((prev) => [
                ...prev,
                ...applySelectionStatus(result.photos, selectedIds),
            ]);
            setTotalPhotos(result.total);
            setNextOffset(result.nextOffset);
            setHasMore(result.hasMore);
        } catch (error) {
            console.log(error);
        } finally {
            setIsLoadingMore(false);
        }
    }, [domain, id, size, nextOffset, hasMore, isLoadingMore, project?.selectedImageIds]);

    // If a non-admin somehow has timelineMode persisted (account switch, shared
    // browser), fall back to the existing default gallery mode explicitly.
    useEffect(() => {
        if (requestedGalleryMode === 'timelineMode' && !isAdmin) {
            dispatch(setGalleryMode('workflowMode'));
        }
    }, [requestedGalleryMode, isAdmin, dispatch]);

    useEffect(() => {
        galleryPageRef.current = document.querySelector('.gallery-page');

        const handleScroll = () => {
            if (projectCollectionRef.current && galleryPageRef.current) {
                const projectCollectionTop = projectCollectionRef.current.getBoundingClientRect().top;
                const galleryPageTop = galleryPageRef.current.getBoundingClientRect().top;

                if (projectCollectionTop <= galleryPageTop + 8) {
                    projectCollectionRef.current.classList.add('scrolled-top');
                } else {
                    projectCollectionRef.current.classList.remove('scrolled-top');
                }
            }
        };

        if (galleryPageRef.current) {
            galleryPageRef.current.addEventListener('scroll', handleScroll);
        }

        return () => {
            if (galleryPageRef.current) {
                galleryPageRef.current.removeEventListener('scroll', handleScroll);
            }
        };
    }, []);

    // Infinite scroll observer
    useEffect(() => {
        if (!showAllPhotos || !galleryPageRef.current) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0].isIntersecting && hasMore) {
                    loadMorePhotos();
                }
            },
            {
                root: galleryPageRef.current,
                rootMargin: '600px', // Trigger load more 600px before reaching the bottom for preloading
            }
        );

        const currentLoader = loaderRef.current;
        if (currentLoader) {
            observer.observe(currentLoader);
        }

        return () => {
            if (currentLoader) {
                observer.unobserve(currentLoader);
            }
        };
    }, [hasMore, showAllPhotos, loadMorePhotos]);

    // Global upload status from Redux
    const globalUploadStatus = useSelector(selectUploadStatus);

    const handleDroppedFiles = async (files) => {
        const selectedFiles = Array.from(files);
        const importFileSize = addAllFileSizesToMB(selectedFiles);
    
        // Validate file types
        if (!validateFileTypes(selectedFiles)) {
            dispatch(showAlert({ type: 'error', message: 'Currently, only .jpg, .jpeg, and .png. More to come!' }));
            return; // Exit if files are not valid
        }
        setIsPhotosImported(true);
    
        
        // If Space Available
        // Upload files and update storage usage
        if (importFileSize < (storageLimit?.quota -  storageLimit?.used) ) {
          try {
            const startTime = Date.now();  // Record the start time
    
            // Handle upload Operation - Updated call
            const resp = await handleUpload({
              domain,
              files: selectedFiles,
              id,
              collectionId,
              importFileSize,
              dispatch,
              collectionName: findCollectionById(project, collectionId)?.name,
              bucketUrl: studio.bucketUrl
            });
    
            const endTime = Date.now();  // Record the end time
            const duration = (endTime - startTime) / 1000;  // Calculate duration in seconds
            console.log(`%c Upload Session Duration : ${duration} seconds`, 'color:#32adf0');
                
            const uploadedImages = resp.uploadedFiles
    
            setImageUrls(prevUrls => [...prevUrls, ...uploadedImages]);
            
            const dispatchNotification = () => {
              dispatch(
                createNotification({
                  studioId: currentStudio.domain, // Replace with the appropriate project or studio ID
                  notificationData: {
                    title: '', // Updated title
                    message: `${uploadedImages.length }new photos uploaded`, // Updated message
                    type: 'project', // Changed type to 'project'
                    actionLink: '/projects', // Updated action link to navigate to projects
                    priority: 'normal',
                    isRead: false,
                    metadata: {
                      createdAt: new Date().toISOString(),
                      eventType: 'project_created', // Updated event type
                      createdBy: 'system', // Added creator's email
                      projectName: 'Project Name', // Add the project name if available
                      authMethod: 'google', // Optional: Include if relevant
                    },
                  },
                })
              );
              };
              dispatch(updateCollectionStatus
                ({
                  domain,
                  projectId: id,
                  collectionId,
                  status: 'visible'
                }));
              console.log(domain)
            setTimeout(() => {
              dispatch(openModal('uploadCompleted'))
            }, 1000);
            
    
          } catch (error) {
            dispatch(showAlert({ type: 'error', message: 'Upload failed, please try again!' }));
          } finally {
            
              
            dispatch(showAlert({ type: 'success', message: 'Upload Complete' }));
            
            setIsPhotosImported(false);
          }
        } 
        else {
            const usagePercent = storageLimit?.quota > 0 ? (storageLimit.used / storageLimit.quota) * 100 : 0;
            trackEvent('storage_limit_reached', {
                usage_percent_bucket: usagePercent >= 100 ? '100%' : usagePercent >= 90 ? '90-99%' : usagePercent >= 75 ? '75-89%' : 'below-75%',
                plan_tier: (studio?.planName || 'unknown').toLowerCase(),
            });
            dispatch(showAlert({ type: 'error', message: 'Uploaded <b>file size exceeds</b> your limit! Upgrade' }));
          setIsPhotosImported(false);
        }
    };

    const handleDrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
            handleDroppedFiles(files);
            e.dataTransfer.clearData();
        }
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
    };

    // Handle post-upload actions based on globalUploadStatus
    useEffect(() => {
        if (globalUploadStatus === 'completed') {
            // showAlert('success', 'All files processed successfully!'); // Alert is shown by handleUpload
            setTimeout(() => {
                dispatch(clearUploadSession());
            }, 3000); // Delay before clearing
        } else if (globalUploadStatus === 'failed') {
            // showAlert('error', 'Some files failed to upload.'); // Alert is shown by handleUpload
            setTimeout(() => {
                dispatch(clearUploadSession());
            }, 3000); // Delay before clearing
        }
    }, [globalUploadStatus, dispatch]);

    // Obsolete useEffects for local uploadList and uploadStatus are removed.

    // Selected IDs are owned by the project document; read them without adding
    // project?.selectedImageIds as a dependency that would re-fetch page 1 on
    // every selection toggle.
    const selectedImageIdsRef = useRef(project?.selectedImageIds || []);
    selectedImageIdsRef.current = project?.selectedImageIds || [];

    // Initial collection images fetch: first page only. Remaining pages load on
    // scroll so the first thumbnails render without waiting for the collection.
    useEffect(() => {
        let cancelled = false;
        activeCollectionRef.current = collectionId;
        collectionDataRef.current = null;
        setShowAllPhotos(true);
        setCollectionImages([]);
        setAllCollectionPhotos([]);
        setImageUrls([]);
        setSelectedImages([]);
        setTotalPhotos(0);
        setNextOffset(0);
        setHasMore(false);
        setIsLoadingPhotos(true);

        fetchCollectionPhotosPage(domain, id, collectionId, { offset: 0, limit: size })
            .then((result) => {
                if (cancelled || activeCollectionRef.current !== collectionId) return;
                setIsLoadingPhotos(false);
                collectionDataRef.current = result.collectionData;
                setCollectionImages(applySelectionStatus(result.photos, selectedImageIdsRef.current));
                setTotalPhotos(result.total);
                setNextOffset(result.nextOffset);
                setHasMore(result.hasMore);
                setUploadTrigger(result.total === 0);
                console.log("Selected Filenames:", result.photos.filter(img => img.status === 'selected').map(img => img.name).join(', '));
            })
            .catch((error) => {
                if (cancelled || activeCollectionRef.current !== collectionId) return;
                setIsLoadingPhotos(false);
                console.log(error);
            });
        document.title = `${project.name}'s ${collectionId } Gallery`

        return () => {
            cancelled = true;
        };
    }, [collectionId, domain, id, project.name, size]);

    // Fetch the complete collection for selection totals and desktop export.
    // This is independent of pagination: the All Photos gallery keeps rendering
    // only the pages it has loaded.
    useEffect(() => {
        let cancelled = false;

        fetchImages(domain, id, collectionId)
            .then((photos) => {
                if (!cancelled && activeCollectionRef.current === collectionId) {
                    setAllCollectionPhotos(photos);
                }
            })
            .catch((error) => {
                console.error('Failed to fetch complete collection:', error);
            });

        return () => {
            cancelled = true;
        };
    }, [domain, id, collectionId]);

    // Selections are project-owned; intersect them with this collection's
    // complete photo list so other collections' selections are excluded.
    useEffect(() => {
        const selectedSet = new Set(project?.selectedImageIds || []);

        setSelectedImages(
            allCollectionPhotos.filter((image) => matchesSelection(image, selectedSet))
        );
    }, [allCollectionPhotos, project?.selectedImageIds]);

    // Update parent selected count
    useEffect(() => {
        if (setSelectedCount) {
            setSelectedCount(selectedImages.length);
        }
    }, [selectedImages, setSelectedCount]);

    // Render loaded photos immediately; the "Selected" view filters loaded ones.
    useEffect(() => {
        setImageUrls(showAllPhotos ? collectionImages : selectedImages);
    }, [showAllPhotos, collectionImages, selectedImages]);

    // Handle "Open in Desktop" click
    const handleOpenInDesktopApp = () => {
        if(selectedImages.length === 0) {
            dispatch(showAlert({
                type:'error',
                message:'No Images Selected'
              }
              ))
            return;
        }
        const selectedFilenames = [...new Set(
            selectedImages
                .map((image) => image.name)
                .filter(Boolean)
        )].join(', ');
        navigator.clipboard.writeText(selectedFilenames).then(() => {
            setCopyStatus('Copied');
            setTimeout(() => setCopyStatus('Desktop'), 2000);
            dispatch(showAlert({
                type:'success',
                message:'Filenames copied to clipboard'
              }
              ))
            
            // Open the instructions modal
            dispatch(openModal('openInDesktop'));
        });
    };

   const handleDesignClick = () => {
    setDisplayMode('lightMode');
    dispatch(setGalleryMode('designMode'));

    // DEFERRED SCROLL ACTION
    setTimeout(() => {
        if (projectCollectionRef.current) {
            projectCollectionRef.current.scrollIntoView({ 
                behavior: 'smooth', 
                block: 'start', 
                // offset is a non-standard property, see notes below
            });
        }
    }, 200); // Runs the scroll after the state updates and re-render are committed to the DOM
};

    return (
        <div className={`project-collection ${displayMode}`} ref={projectCollectionRef}>
            <div className="dark-light-mode">
                <div className="view-control">
                    <div className="control-wrap">
                        <div className="controls dark-controls">
                            <div className={`control  lightMode ${displayMode === 'lightMode'?'active':''} `}
                                onClick={() => setDisplayMode('lightMode')}
                            >
                                <div className="icon light-view"></div>
                            </div>
                            <div className={`control darkMode ${displayMode === 'darkMode'?'active':''} `}
                                onClick={() => setDisplayMode('darkMode')}
                            >
                                <div className="icon dark-view"></div>
                            </div>
                        </div>
                        <div className="active"></div>
                    </div>
                </div>
            </div>
            
            <div className="header">

                <div className="options">

                
                    {/* Updated UploadButton props: removed setUploadStatus, setUploadLists; added dispatch */}
                    <UploadButton {...{ 
                        isPhotosImported, 
                        setIsPhotosImported, 
                        imageUrls, 
                        setImageUrls, 
                        // setUploadStatus, // Removed
                        id, 
                        collectionId, 
                        collectionName: findCollectionById(project, collectionId)?.name,
                        // setUploadLists, // Removed
                        dispatch // Added
                    }} />
                        <div className="view-control">
                            {/* <div className="control-label label-all-photos">{collectionImages?.length ? collectionImages?.length: imageUrls.length} Photos</div> */}
                            <div className="control-wrap">
                                <div className="controls">
                                    <div className={`control ${showAllPhotos ? 'active' : ''}`} onClick={() => setShowAllPhotos(true)}>All photos</div>
                                    <div className={`control ${!showAllPhotos ? 'active' : ''}`} onClick={() => setShowAllPhotos(false)}>Selected ({selectedImages.length}) {selectedImages.length>0&&<div className='favorite selected'></div>}</div>
                                </div>
                                <div className={`active`}></div>
                            </div>
                            <div className={`control-label label-selected-photos ${selectedImages.length>0&&' active'}`}> </div>
                        </div>
                </div>
                <div className="view-control gallery-mode">
                        <div className="control-wrap">
                            <div className="controls">
                                <div className={`control ${galleryMode === 'workflowMode' ? 'active' : ''}`} onClick={() => { setDisplayMode('darkMode') ;dispatch(setGalleryMode('workflowMode'))}}>Worklow</div>
                                <div className={`control ${galleryMode === 'designMode' ? 'active' : ''}`} onClick={handleDesignClick}>Design {selectedImages.length>0&&<div className='favorite selected'></div>}</div>
                                {isAdmin && (
                                    <div
                                        className={`control timeline-mode-control ${galleryMode === 'timelineMode' ? 'active' : ''}`}
                                        onClick={() => {
                                            setDisplayMode('darkMode');
                                            dispatch(setGalleryMode('timelineMode'));
                                        }}
                                        role="button"
                                        tabIndex={0}
                                        aria-label="Timeline (New) developer view"
                                    >
                                        Timeline <span className="timeline-dev-tag">New</span>
                                    </div>
                                )}
                            </div>
                            <div className={`active`}></div>
                        </div>
                    </div>
                
                {collectionImages?.length > 0 || imageUrls.length > 0  ? (

                    <div className="gallery-header-right">
                        
                    { !showAllPhotos ?
                    <>
                    <div className={`open-in ${showAllPhotos ? 'disabled' : ''}`} onClick={handleOpenInDesktopApp}>
                         <button className={`lr button secondary icon copy${copyStatus === 'Copied' ? ' copied' : ''}`}>
                             {copyStatus === 'Copied' ? 'Copied' : `Open in Desktop`}
                          </button>
                    </div>
                    
                        </>:
                    <>
                    {/* <div className="control-wrap">
                        <div className="controls">
                            <div className={`control ctrl-all ${galleryView === 'grid' ? 'active' : ''}`} 
                                onClick={() => setGalleryView('grid')} 
                            ><div className="icon card-view"></div></div>
                            <div className={`control ctrl-active  ${galleryView === 'list' ? 'active' : ''}`} 
                                onClick={() => setGalleryView('list')}
                            ><div className="icon list-view"></div></div>
                        </div>
                    <div className={`active`}></div>
                </div> */}
                </>}
                    </div>
                ) : (
                    <div className="empty-message"></div>
                )}
            </div>


            
            {
                galleryMode === 'workflowMode' && (
                    
                
                imageUrls.length > 0 ? (
                    galleryView === 'grid' ?
                    <ImageGalleryGrid {...{ isPhotosImported, imageUrls, projectId: id, collectionId, project }} />:
                    <ImageGallery {...{ isPhotosImported, imageUrls, projectId: id, collectionId, project }} />
                ) : isLoadingPhotos ? (
                    <CollectionImagesSkeleton count={size} />
                ) : (
                    <label 
                        htmlFor="fileInput" 
                        className={`drop-upload ${isPhotosImported ? 'active' : ''}`}
                        onDrop={handleDrop}
                        onDragOver={handleDragOver}
                    >
                        <div className="drop-area">
{/*                             <Lottie options={defaultOptions} height={150} width={150} />
 */}                            <h2>Drop files here</h2>
                            <p>or use the "Upload" Button</p>
                        </div>
                    </label>
                )
                )
            }
            {
                galleryMode === 'designMode' &&(
                <ImageGalleryDesigner {...{project, collectionId }} />
            )
            }
            {
                galleryMode === 'timelineMode' && isAdmin && (
                    <TimelineGallery
                        photos={collectionImages}
                        projectId={id || project?.id}
                        collectionId={collectionId}
                        domain={domain}
                        onPhotosUpdate={setCollectionImages}
                    />
                )
            }

            {
                (collectionImages?.length > 0 || totalPhotos > 0) && galleryMode !== 'timelineMode' && <div className={`${galleryMode === 'designMode' && 'bottom-panel-light-mode'} image-gallery-bottom-panel `} ref={loaderRef}>
                    {/* <div className="button secondary">Load All</div> */}

                    {hasMore && showAllPhotos && <div className={`button primary`}
                        onClick={loadMorePhotos}
                    >{isLoadingMore ? 'Loading...' : 'Load more'}</div>}

                    {!hasMore && imageUrls.length > 0 && showAllPhotos && <p className='caughtup-label label'>You are all caught up!</p>}

                </div>
            }
        </div>
    );
};

export default CollectionImages;