import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';
import Preview from '../../features/Preview/Preview';
import { shortenFileName } from '../../utils/stringUtils';
import { downloadImage } from '../ImageDownload/ImageDownload';
import { showAlert } from '../../app/slices/alertSlice';
import { deleteFile, toggleFileFavorite } from '../../app/slices/projectsSlice';
import { setCoverPhotoInFirestore, setGalleryCoverPhotoInFirestore } from '../../firebase/functions/firestore';
import { getPhotoThumbnailUrl } from '../../utils/urlUtils';
import { selectIsAuthenticated, selectUser } from '../../app/slices/authSlice';
import { isPinValid } from '../../utils/pinUtils';
import { runTemporalSegmentation } from '../../features/TimelineGallery/segmentation/temporalSegmentation';
import { resolveCaptureTimestamp } from '../../features/TimelineGallery/segmentation/timestampUtils';
import GalleryOrganizationControl from './GalleryOrganizationControl';

const DEFAULT_ORGANIZATION = { sortBy: 'smart', groupBy: 'session', direction: 'asc' };

const toMillis = (value) => {
  if (value?.toDate) return value.toDate().getTime();
  if (value instanceof Date) return value.getTime();
  const parsed = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getUploadTime = (photo) => toMillis(photo?.uploadedAt || photo?.createdAt || photo?.lastModified || photo?.updatedAt);
const getCamera = (photo) => photo?.cameraModel || photo?.model || photo?.exif?.Model || photo?.metadata?.cameraModel || 'Unknown camera';
const getFileType = (photo) => (photo?.name || '').split('.').pop()?.toUpperCase() || 'Unknown';

const sortPhotos = (photos, organization) => {
  const { sortBy, direction } = organization;
  const multiplier = direction === 'desc' ? -1 : 1;
  const indexed = photos.map((photo, index) => ({ photo, index }));
  const captureTime = (photo) => resolveCaptureTimestamp(photo)?.timestamp ?? null;

  indexed.sort((a, b) => {
    let comparison = 0;
    if (sortBy === 'name') comparison = String(a.photo?.name || '').localeCompare(String(b.photo?.name || ''), undefined, { numeric: true, sensitivity: 'base' });
    else if (sortBy === 'size') comparison = (Number(a.photo?.size || a.photo?.fileSize || 0) - Number(b.photo?.size || b.photo?.fileSize || 0));
    else if (sortBy === 'selected') comparison = Number(b.photo?.status === 'selected') - Number(a.photo?.status === 'selected');
    else if (sortBy === 'upload') comparison = getUploadTime(a.photo) - getUploadTime(b.photo);
    else {
      const aTime = captureTime(a.photo);
      const bTime = captureTime(b.photo);
      // Photos without EXIF capture time stay after timestamped photos in either direction.
      if (aTime === null && bTime !== null) return 1;
      if (bTime === null && aTime !== null) return -1;
      comparison = (aTime ?? 0) - (bTime ?? 0);
    }
    return comparison === 0 ? a.index - b.index : comparison * multiplier;
  });

  return indexed.map(({ photo }) => photo);
};

const buildPhotoGroups = (photos, organization) => {
  if (organization.groupBy === 'none') return [{ id: 'all', label: '', photos }];

  if (organization.groupBy === 'session') {
    const result = runTemporalSegmentation(photos, { timeGapMinutes: 30 });
    const orderedSegments = organization.direction === 'desc' ? [...result.segments].reverse() : result.segments;
    const groups = orderedSegments.map((segment) => {
      const sessionPhotos = ['smart', 'capture'].includes(organization.sortBy)
        ? segment.photos
        : sortPhotos(segment.photos, organization);
      return {
        id: segment.id,
        label: new Date(segment.startTime).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }),
        photos: organization.direction === 'desc' && ['smart', 'capture'].includes(organization.sortBy)
          ? [...sessionPhotos].reverse()
          : sessionPhotos,
      };
    });
    if (result.invalidPhotos.length) {
      groups.push({
        id: 'no-capture-time',
        label: 'Capture time unavailable',
        photos: sortPhotos(result.invalidPhotos, organization),
      });
    }
    return groups;
  }

  const buckets = new Map();
  photos.forEach((photo) => {
    let label;
    if (organization.groupBy === 'day') {
      const timestamp = resolveCaptureTimestamp(photo)?.timestamp;
      label = timestamp ? new Date(timestamp).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : 'Capture date unavailable';
    } else if (organization.groupBy === 'camera') label = getCamera(photo);
    else label = getFileType(photo);

    if (!buckets.has(label)) buckets.set(label, []);
    buckets.get(label).push(photo);
  });

  return Array.from(buckets, ([label, groupedPhotos]) => ({ id: label, label, photos: groupedPhotos }));
};

const PhotoItem = React.memo(({ fileUrl, index, onImageClick, isArchived, projectId, collectionId }) => {
  const [showOptionsMenu, setShowOptionsMenu] = useState(false);
  const dispatch = useDispatch();
  const { studioName } = useParams();

  const isAuthenticated = useSelector(selectIsAuthenticated);
  const user = useSelector(selectUser);
  const projects = useSelector((state) => state.projects.data);

  const isPhotographer = isAuthenticated && user?.studio?.domain === studioName;
  const isClientWithPIN = isPinValid(projectId);
  const collection = projects.find(p => p.id === projectId)?.collections.find(c => c.id === collectionId);
  const canSelect = isPhotographer || (isClientWithPIN && collection?.selectionGallery === true);

  const handleMenuIconClick = (e) => {
    e.stopPropagation();
    setShowOptionsMenu((prev) => !prev);
  };

  const handleDownload = (e) => {
    e.stopPropagation();
    if (isArchived) {
      dispatch(showAlert({ type: 'error', message: 'Project is archived. Restore it to download original files.' }));
      return;
    }
    downloadImage(fileUrl.url, fileUrl.name);
    setShowOptionsMenu(false);
  };

  const handleFavoriteToggle = (e) => {
    e.stopPropagation();
    dispatch(toggleFileFavorite({ studioName, projectId, collectionId, imageUrl: fileUrl.url }));
  };

  const handleShare = (e) => {
    e.stopPropagation();
    navigator.clipboard.writeText(fileUrl.url);
    dispatch(showAlert({ type: 'success', message: 'Image URL copied to clipboard!' }));
    setShowOptionsMenu(false);
  };

  const handleSetProjectCover = async (e) => {
    e.stopPropagation();
    try {
      await setCoverPhotoInFirestore(studioName, projectId, fileUrl.url);
      dispatch(showAlert({ type: 'success', message: 'Set as project cover!' }));
    } catch (error) {
      dispatch(showAlert({ type: 'error', message: 'Failed to set project cover.' }));
    }
    setShowOptionsMenu(false);
  };

  const handleSetGalleryCover = async (e) => {
    e.stopPropagation();
    try {
      await setGalleryCoverPhotoInFirestore(studioName, projectId, collectionId, fileUrl.url);
      dispatch(showAlert({ type: 'success', message: 'Set as gallery cover!' }));
    } catch (error) {
      dispatch(showAlert({ type: 'error', message: 'Failed to set gallery cover.' }));
    }
    setShowOptionsMenu(false);
  };

  const handleDelete = (e) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to delete this photo?')) {
      dispatch(deleteFile({ studioName, projectId, collectionId, imageUrl: fileUrl.url, imageName: fileUrl.name }));
    }
    setShowOptionsMenu(false);
  };

  return (
    <div className="photo-wrap" onClick={() => onImageClick(index)}>
      <div className="hover-options-wrap">
        <div className="hover-options">
          {canSelect && (
            <div className="favorite-wrap" onClick={handleFavoriteToggle}>
              <div className={`favorite ${fileUrl?.status === 'selected' ? 'selected' : ''}`}>
                <div className="icon"></div>
              </div>
            </div>
          )}
          <div className="top">
            <div className="menu-icon" onClick={handleMenuIconClick}></div>
            <div className={`option-menu ${showOptionsMenu ? 'visible' : ''}`} onClick={(e) => e.stopPropagation()}>
              <div className="photo-option" onClick={handleDownload}>Download</div>
              <div className="photo-option" onClick={handleShare}>Share</div>
              <div className="photo-option" onClick={handleSetProjectCover}>Set as project cover</div>
              <div className="photo-option" onClick={handleSetGalleryCover}>Set as gallery cover</div>
              <div className="photo-option delete-option" onClick={handleDelete}>Delete</div>
            </div>
          </div>
          <div className="bottom">
            <div className="filename">{shortenFileName(fileUrl.name)}</div>
          </div>
        </div>
      </div>
      <div className="photo" style={{ backgroundImage: `url("${getPhotoThumbnailUrl(fileUrl)}")` }} alt={`File ${index}`}></div>
    </div>
  );
});

const ImageGalleryGrid = React.memo(({ projectId, collectionId, imageUrls, project }) => {
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [organization, setOrganization] = useState(DEFAULT_ORGANIZATION);
  const [organizationTarget, setOrganizationTarget] = useState(null);
  const containerRef = useRef(null);

  const isArchived = project?.storage?.status === 'archive';

  useEffect(() => {
    setOrganizationTarget(document.querySelector('.gallery-header-right'));
  }, []);

  const organizedPhotos = useMemo(() => sortPhotos(imageUrls || [], organization), [imageUrls, organization]);
  const photoGroups = useMemo(() => buildPhotoGroups(organizedPhotos, organization), [organizedPhotos, organization]);

  const openPreview = (index) => {
    setPreviewIndex(index);
    setIsPreviewOpen(true);
  };

  const closePreview = () => setIsPreviewOpen(false);

  useEffect(() => {
    const header = document.querySelector('.header');
    const sidebar = document.querySelector('.sidebar');
    const projectInfo = document.querySelector('.project-info');

    if (isPreviewOpen) {
      if (header) header.style.display = 'none';
      if (sidebar) sidebar.style.display = 'none';
      if (projectInfo) projectInfo.style.display = 'none';
      document.body.style.overflow = 'hidden';
    } else {
      if (header) header.style.display = 'grid';
      if (sidebar) sidebar.style.display = 'flex';
      if (projectInfo) projectInfo.style.display = 'grid';
      document.body.style.overflow = 'auto';
    }
  }, [isPreviewOpen]);

  useEffect(() => {
    const targetImage = containerRef.current?.querySelector(`[data-photo-index="${previewIndex}"]`);
    if (targetImage) targetImage.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
  }, [previewIndex]);

  useEffect(() => {
    const updateDisplayStyles = () => {
      const header = document.querySelector('.header');
      const sidebar = document.querySelector('.sidebar');
      if (header) header.style.display = 'grid';
      if (sidebar) sidebar.style.display = 'block';
      document.body.style.overflow = 'auto';
    };
    window.addEventListener('popstate', updateDisplayStyles);
    return () => window.removeEventListener('popstate', updateDisplayStyles);
  }, []);

  return (
    <>
      {organizationTarget && (
        <GalleryOrganizationControl value={organization} onChange={setOrganization} target={organizationTarget} />
      )}
      {isPreviewOpen && (
        <Preview
          images={organizedPhotos}
          image={organizedPhotos[previewIndex]}
          previewIndex={previewIndex}
          setPreviewIndex={setPreviewIndex}
          imagesLength={organizedPhotos.length}
          closePreview={closePreview}
          projectId={projectId}
          collectionId={collectionId}
          isArchived={isArchived}
        />
      )}
      <div className="gallary">
        {photoGroups.map((group) => (
          <section className="gallery-organization-group" key={group.id}>
            {group.label && <div className="gallery-organization-group-heading">{group.label}<span>{group.photos.length} photos</span></div>}
            <div className="photos">
              {group.photos.map((fileUrl) => {
                const index = organizedPhotos.indexOf(fileUrl);
                return (
                  <div key={fileUrl.url} data-photo-index={index}>
                    <PhotoItem
                      fileUrl={fileUrl}
                      index={index}
                      onImageClick={openPreview}
                      isArchived={isArchived}
                      projectId={projectId}
                      collectionId={collectionId}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </>
  );
});

export default ImageGalleryGrid;
