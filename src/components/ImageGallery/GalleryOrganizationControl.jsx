import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './GalleryOrganizationControl.scss';

const SORT_OPTIONS = [
  { value: 'smart', label: 'Smart Gallery', detail: 'Capture time and shooting sessions' },
  { value: 'capture', label: 'Capture time', detail: 'When the photo was taken' },
  { value: 'upload', label: 'Upload time', detail: 'When the photo was added' },
  { value: 'name', label: 'File name', detail: 'Alphabetical order' },
  { value: 'size', label: 'File size', detail: 'Largest or smallest first' },
  { value: 'selected', label: 'Selection status', detail: 'Selected photos first' },
];

const GROUP_OPTIONS = [
  { value: 'none', label: 'No grouping' },
  { value: 'day', label: 'Capture day' },
  { value: 'session', label: 'Shooting sessions' },
  { value: 'camera', label: 'Camera model' },
  { value: 'type', label: 'File type' },
];

const GalleryOrganizationControl = ({ value, onChange, target }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (!target) return null;

  const selectedSort = SORT_OPTIONS.find((option) => option.value === value.sortBy) || SORT_OPTIONS[0];
  const orderLabel = value.sortBy === 'name'
    ? (value.direction === 'asc' ? 'A–Z' : 'Z–A')
    : value.sortBy === 'size'
      ? (value.direction === 'asc' ? 'Smallest first' : 'Largest first')
      : value.sortBy === 'selected'
        ? (value.direction === 'asc' ? 'Selected first' : 'Unselected first')
        : (value.direction === 'asc' ? 'Oldest first' : 'Newest first');
  const menu = (
    <div className="gallery-organization" ref={rootRef}>
      <button
        type="button"
        className={`gallery-organization-trigger ${open ? 'is-open' : ''}`}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Gallery organization"
      >
        <span className="organization-trigger-icon" aria-hidden="true">⇅</span>
        <span className="organization-trigger-label">{selectedSort.label}</span>
        <span className="organization-chevron" aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="gallery-organization-menu" role="dialog" aria-label="Organize gallery">
          <div className="organization-menu-heading">ORGANIZE PHOTOS</div>
          <div className="organization-menu-section">
            <div className="organization-section-label">SORT BY</div>
            {SORT_OPTIONS.map((option) => (
              <button
                type="button"
                key={option.value}
                className={`organization-option ${value.sortBy === option.value ? 'active' : ''}`}
                onClick={() => onChange({ ...value, sortBy: option.value, groupBy: option.value === 'smart' ? 'session' : value.groupBy })}
              >
                <span className="organization-option-copy">
                  <span>{option.label}</span>
                  <small>{option.detail}</small>
                </span>
                {value.sortBy === option.value && <span className="organization-check" aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
          <div className="organization-menu-section">
            <div className="organization-section-label">GROUP BY</div>
            <div className="organization-group-options">
              {GROUP_OPTIONS.map((option) => (
                <button
                  type="button"
                  key={option.value}
                  className={`organization-group-option ${value.groupBy === option.value ? 'active' : ''}`}
                  onClick={() => onChange({ ...value, groupBy: option.value })}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
          <div className="organization-menu-footer">
            <span className="organization-section-label">ORDER</span>
            <button
              type="button"
              className="organization-order"
              onClick={() => onChange({ ...value, direction: value.direction === 'asc' ? 'desc' : 'asc' })}
            >
              {orderLabel} {value.direction === 'asc' ? '↑' : '↓'}
            </button>
          </div>
          <button
            type="button"
            className="organization-reset"
            onClick={() => onChange({ sortBy: 'smart', groupBy: 'session', direction: 'asc' })}
          >
            Reset organization
          </button>
        </div>
      )}
    </div>
  );

  return createPortal(menu, target);
};

export default GalleryOrganizationControl;
