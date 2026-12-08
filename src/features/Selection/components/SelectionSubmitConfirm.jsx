import React from 'react';

/**
 * Final confirmation shown before a client submits their selection.
 * Submitting sends the selection to the photographer for approval; any change
 * afterwards needs a fresh re-selection request and the photographer's consent.
 */
export default function SelectionSubmitConfirm({
  selectedCount = 0,
  limit = null,
  galleryName = '',
  onCancel,
  onConfirm,
  submitting = false,
}) {
  return (
    <div className="selection-submit" data-testid="selection-submit-confirm">
      <h3>Submit your selection?</h3>
      {galleryName && <p className="selection-submit-gallery">{galleryName}</p>}
      <p className="selection-submit-summary">
        You are about to send{' '}
        <b>{selectedCount}</b>
        {limit ? <> of <b>{limit}</b></> : null}{' '}
        selected photo{selectedCount === 1 ? '' : 's'} to your photographer.
      </p>
      <div className="selection-submit-warning" role="alert">
        <strong>Please review before submitting.</strong>
        <p>
          Your selection will be submitted to the studio for approval. Once submitted,
          making changes requires a re-selection request and your photographer&apos;s
          approval.
        </p>
      </div>
      <div className="selection-review-actions">
        <button className="button secondary" onClick={onCancel} disabled={submitting}>
          Keep Editing
        </button>
        <button
          className="button primary large"
          onClick={onConfirm}
          disabled={submitting}
        >
          {submitting ? 'Submitting…' : 'Confirm & Submit'}
        </button>
      </div>
    </div>
  );
}
