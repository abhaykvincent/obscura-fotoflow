import React from 'react';
import { useModalFocus } from '../../../hooks/modalInputFocus';

/**
 * Final confirmation shown before a client submits their selection.
 * Submitting sends the selection to the photographer for approval; any change
 * afterwards needs a fresh re-selection request and the photographer's consent.
 *
 * Mirrors the app's standard modal shell (header controls + body + actions) so it
 * matches components like UploadCompleted and SelectionSyncCompleted.
 */
export default function SelectionSubmitConfirm({
  selectedCount = 0,
  limit = null,
  galleryName = '',
  onCancel,
  onConfirm,
  submitting = false,
}) {
  const modalRef = useModalFocus(true);

  const handleClose = () => {
    if (!submitting) onCancel();
  };

  return (
    <div className="modal-container selection-submit-modal" ref={modalRef}>
      <div className="modal island">
        <div className="modal-header">
          <div className="modal-controls">
            <div className="control close" onClick={handleClose}></div>
            <div className="control minimize"></div>
            <div className="control maximize"></div>
          </div>
          <div className="modal-title">
            Submit Selection
            {galleryName && <p className="modal-subtitle">- {galleryName}</p>}
          </div>
        </div>

        <div className="modal-body">
          <div className="selection-submit" data-testid="selection-submit-confirm">
            <h2>Submit your selection?</h2>
            <p className="selection-submit-summary">
              You are about to send{' '}
              <b>{selectedCount}</b>
              {limit ? <> of <b>{limit}</b></> : null}{' '}
              selected photo{selectedCount === 1 ? '' : 's'} to your photographer.
            </p>
            <div className="selection-submit-warning" role="alert">
              <strong>Please review before submitting.</strong>
              <p>
                Your selection will be submitted to the studio for approval. Once
                submitted, making changes requires a re-selection request and your
                photographer&apos;s approval.
              </p>
            </div>
          </div>
        </div>

        <div className="actions">
          <div
            className={`button secondary${submitting ? ' disabled' : ''}`}
            aria-disabled={submitting}
            onClick={submitting ? undefined : onCancel}
          >
            Keep Editing
          </div>
          <div
            className={`button primary${submitting ? ' disabled' : ''}`}
            aria-disabled={submitting}
            onClick={submitting ? undefined : onConfirm}
          >
            {submitting ? 'Submitting…' : 'Confirm & Submit'}
          </div>
        </div>
      </div>
      <div className="modal-backdrop" onClick={handleClose}></div>
    </div>
  );
}
