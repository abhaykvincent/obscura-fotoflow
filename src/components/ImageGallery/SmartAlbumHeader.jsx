import React from 'react';
import { toTitleCase } from '../../utils/stringUtils';
import { getCoverUrl, getProjectCoverSource } from '../../utils/urlUtils';

const SmartAlbumHeader = ({ galleryData, project, collectionName }) => {
  const { projectCover, focusPoint, overlayColor, coverSize, textPosition } = galleryData;
  const coverSource = projectCover || getProjectCoverSource(project);

  return (
    <>
      <div className="project-header">
        {coverSource ? (
          <img 
            src={getCoverUrl(coverSource)}
            alt="Cover" 
            className="banner cover" 
            loading="lazy"
            style={{ 
              objectPosition: focusPoint 
                ? `${focusPoint.x * 100}% ${focusPoint.y * 100}%` 
                : 'center' 
            }} 
          />
        ) : (
          <div className="cover-photo-placeholder">
            <span>Cover Photo</span>
          </div>
        )}
        <div className="gallery-info">
          <h1 className="project-name">{toTitleCase(project?.name || '')}</h1>
          <p className="project-type">{toTitleCase(collectionName || '')}</p>
        </div>
      </div>

      <div className={`cover-photo-container ${coverSize || ''}`}>
        <div className={`text-overlay ${textPosition || ''}`} />
        <div 
          className="cover-overlay" 
          style={{ backgroundColor: overlayColor }} 
        />
      </div>
    </>
  );
};

export default SmartAlbumHeader;
