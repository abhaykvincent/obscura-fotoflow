import React from 'react';
import { ACTIVE_RUN_STATUSES, getStatusLabel } from '../migrations.config';

const formatTimestamp = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
};

const formatCount = (value) =>
    typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';

const hasValue = (value) => value !== undefined && value !== null;

const PhaseProgress = ({ run }) => {
    const progress = run?.progress || {};
    const percent =
        hasValue(progress.total) && progress.total > 0
            ? Math.min(100, Math.round(((progress.processed || 0) / progress.total) * 100))
            : null;

    return (
        <div className="migration-run-progress">
            <div className="progress-labels">
                <span>
                    {formatCount(progress.processed)} / {formatCount(progress.total)} processed
                </span>
                {percent !== null && <span>{percent}%</span>}
            </div>
            <div
                className="progress-track"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={percent ?? undefined}
            >
                <div
                    className="progress-fill"
                    style={{ width: percent === null ? '15%' : `${percent}%` }}
                />
            </div>
            <div className="migration-counts">
                <span className="count migrated">
                    Completed <strong>{formatCount(progress.migrated)}</strong>
                </span>
                <span className="count skipped">
                    Skipped <strong>{formatCount(progress.skipped)}</strong>
                </span>
                <span className="count failed">
                    Failed <strong>{formatCount(progress.failed)}</strong>
                </span>
            </div>
            <p className="run-timestamp">Last update: {formatTimestamp(run.updatedAt)}</p>
        </div>
    );
};

export const MigrationRunDialog = ({
    migration,
    phase,
    preview,
    run,
    error,
    backendConnected,
    onClose,
    onStart,
    onRetry,
}) => {
    if (!migration || !phase) return null;

    const status = run?.status || phase;
    const isActive = ACTIVE_RUN_STATUSES.includes(status);
    const capabilities = migration.capabilities || {};
    const canRetry = status === 'failed' && capabilities.retry === true && backendConnected;

    const renderBody = () => {
        if (phase === 'previewing') {
            return <p className="dialog-message">Generating preview...</p>;
        }

        if (phase === 'ready') {
            return (
                <div className="preview-content">
                    <p className="dialog-message">
                        You are about to run <strong>{migration.name}</strong> (v
                        {migration.version}) on <strong>{migration.scope}</strong>.
                    </p>
                    {preview?.simulated && (
                        <p className="dialog-note">
                            Sample preview generated locally. The migration backend is not
                            connected, so no changes will be made.
                        </p>
                    )}
                    <div className="preview-metrics">
                        <div className="preview-metric">
                            <span className="metric-label">Affected records</span>
                            <span className="metric-value">
                                {formatCount(preview?.affected)}
                            </span>
                        </div>
                        <div className="preview-metric">
                            <span className="metric-label">Estimated changes</span>
                            <span className="metric-value">
                                {formatCount(preview?.estimatedChanges)}
                            </span>
                        </div>
                        <div className="preview-metric">
                            <span className="metric-label">Generated</span>
                            <span className="metric-value">
                                {formatTimestamp(preview?.generatedAt)}
                            </span>
                        </div>
                    </div>
                    {migration.details?.risk && (
                        <p className="dialog-warning">{migration.details.risk}</p>
                    )}
                    {!backendConnected && (
                        <p className="dialog-note error-text">
                            Backend not connected. Starting is disabled.
                        </p>
                    )}
                    {error && <p className="dialog-note error-text">{error}</p>}
                </div>
            );
        }

        if (phase === 'starting') {
            return <p className="dialog-message">Starting migration...</p>;
        }

        if (isActive) {
            return (
                <div>
                    <p className="dialog-message">
                        Migration is {getStatusLabel(status).toLowerCase()}.
                    </p>
                    <PhaseProgress run={run} />
                </div>
            );
        }

        if (status === 'completed') {
            const progress = run?.progress || {};
            return (
                <div>
                    <p className="dialog-message success-text">Migration completed.</p>
                    <div className="preview-metrics">
                        <div className="preview-metric">
                            <span className="metric-label">Completed</span>
                            <span className="metric-value">{formatCount(progress.migrated)}</span>
                        </div>
                        <div className="preview-metric">
                            <span className="metric-label">Skipped</span>
                            <span className="metric-value">{formatCount(progress.skipped)}</span>
                        </div>
                        <div className="preview-metric">
                            <span className="metric-label">Failed</span>
                            <span className="metric-value">{formatCount(progress.failed)}</span>
                        </div>
                    </div>
                    <p className="run-timestamp">
                        Completed at: {formatTimestamp(run?.completedAt || run?.updatedAt)}
                    </p>
                </div>
            );
        }

        if (status === 'failed') {
            return (
                <div>
                    <p className="dialog-message error-text">Migration failed.</p>
                    <p className="dialog-note">{run?.error || error || 'Unknown error.'}</p>
                    <PhaseProgress run={run} />
                </div>
            );
        }

        if (status === 'cancelled') {
            return <p className="dialog-message">Migration was cancelled.</p>;
        }

        return <p className="dialog-message">No run status available yet.</p>;
    };

    return (
        <div className="migration-dialog-overlay" role="presentation" onClick={onClose}>
            <div
                className="migration-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={`${migration.name} migration`}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="migration-dialog-header">
                    <div>
                        <h2>{migration.name}</h2>
                        <p className="dialog-subtitle">
                            v{migration.version} · {migration.scope}
                        </p>
                    </div>
                    <button
                        type="button"
                        className="dialog-close"
                        onClick={onClose}
                        aria-label="Close dialog"
                    >
                        &times;
                    </button>
                </div>

                <div className="migration-dialog-body">{renderBody()}</div>

                <div className="migration-dialog-actions">
                    <button type="button" className="button secondary outline" onClick={onClose}>
                        Close
                    </button>
                    {phase === 'ready' && (
                        <button
                            type="button"
                            className="button primary"
                            onClick={onStart}
                            disabled={!backendConnected}
                            title={!backendConnected ? 'Backend not connected' : undefined}
                        >
                            Confirm &amp; start migration
                        </button>
                    )}
                    {phase === 'failed' && canRetry && (
                        <button type="button" className="button primary" onClick={onRetry}>
                            Retry migration
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MigrationRunDialog;
