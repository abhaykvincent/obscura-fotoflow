import React from 'react';
import { getMigrationStatus, getStatusLabel } from '../migrations.config';

const formatTimestamp = (value) => {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
};

const formatCount = (value) =>
    typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';

const RunRow = ({ run, backendConnected, canRetry, onRetry }) => {
    const progress = run.progress || {};
    return (
        <div className={`migration-run-row status-${run.status}`}>
            <div className="run-row-header">
                <span className={`migration-status status-${run.status}`}>
                    {getStatusLabel(run.status)}
                </span>
                <span className="run-row-time">{formatTimestamp(run.updatedAt)}</span>
            </div>
            <div className="run-row-counts">
                <span>
                    Processed <strong>{formatCount(progress.processed)}</strong>
                    {progress.total !== undefined && progress.total !== null
                        ? ` / ${formatCount(progress.total)}`
                        : ''}
                </span>
                <span>
                    Completed <strong>{formatCount(progress.migrated)}</strong>
                </span>
                <span>
                    Skipped <strong>{formatCount(progress.skipped)}</strong>
                </span>
                <span>
                    Failed <strong>{formatCount(progress.failed)}</strong>
                </span>
            </div>
            {run.error && <p className="migration-error-summary">{run.error}</p>}
            {run.status === 'failed' && canRetry && (
                <div className="run-row-actions">
                    <button
                        type="button"
                        className="button secondary outline small"
                        onClick={() => onRetry(run)}
                        disabled={!backendConnected}
                        title={!backendConnected ? 'Backend not connected' : undefined}
                    >
                        Retry run
                    </button>
                </div>
            )}
        </div>
    );
};

export const MigrationDetails = ({
    migration,
    runs,
    loading,
    error,
    backendConnected,
    onClose,
    onRun,
    onRetryRun,
    onRefresh,
}) => {
    if (!migration) return null;

    const status = getMigrationStatus(migration);
    const details = migration.details || {};
    const capabilities = migration.capabilities || {};
    const canRetry = capabilities.retry === true;

    return (
        <div className="migration-dialog-overlay" role="presentation" onClick={onClose}>
            <div
                className="migration-dialog migration-details-dialog"
                role="dialog"
                aria-modal="true"
                aria-label={`${migration.name} details`}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="migration-dialog-header">
                    <div>
                        <h2>{migration.name}</h2>
                        <p className="dialog-subtitle">
                            v{migration.version} · {migration.scope} ·{' '}
                            {getStatusLabel(status)}
                        </p>
                    </div>
                    <button
                        type="button"
                        className="dialog-close"
                        onClick={onClose}
                        aria-label="Close details"
                    >
                        &times;
                    </button>
                </div>

                <div className="migration-dialog-body">
                    <p className="dialog-message">{migration.description}</p>

                    <dl className="migration-definition">
                        <div>
                            <dt>Source</dt>
                            <dd>{details.source || 'Not specified'}</dd>
                        </div>
                        <div>
                            <dt>Target</dt>
                            <dd>{details.target || 'Not specified'}</dd>
                        </div>
                        <div>
                            <dt>Fields</dt>
                            <dd>{details.fields?.join(', ') || 'Not specified'}</dd>
                        </div>
                        <div>
                            <dt>Capabilities</dt>
                            <dd>
                                Preview: {capabilities.preview ? 'Yes' : 'No'} · Dry run:{' '}
                                {capabilities.dryRun ? 'Yes' : 'No'} · Retry:{' '}
                                {capabilities.retry ? 'Yes' : 'No'}
                            </dd>
                        </div>
                    </dl>

                    {details.risk && <p className="dialog-warning">{details.risk}</p>}

                    {!backendConnected && (
                        <p className="dialog-note error-text">
                            Backend not connected. Run and retry actions are disabled.
                        </p>
                    )}

                    <div className="run-history-header">
                        <h3>Run history</h3>
                        <button
                            type="button"
                            className="button secondary outline small"
                            onClick={onRefresh}
                            disabled={loading}
                        >
                            {loading ? 'Loading...' : 'Refresh'}
                        </button>
                    </div>

                    {loading && <p className="dialog-message">Loading run history...</p>}

                    {!loading && error && (
                        <p className="dialog-note error-text">{error}</p>
                    )}

                    {!loading && !error && runs.length === 0 && (
                        <p className="dialog-note">No runs recorded yet.</p>
                    )}

                    {!loading && !error && runs.length > 0 && (
                        <div className="migration-run-list">
                            {runs.map((run) => (
                                <RunRow
                                    key={run.id}
                                    run={run}
                                    backendConnected={backendConnected}
                                    canRetry={canRetry}
                                    onRetry={onRetryRun}
                                />
                            ))}
                        </div>
                    )}
                </div>

                <div className="migration-dialog-actions">
                    <button type="button" className="button secondary outline" onClick={onClose}>
                        Close
                    </button>
                    <button
                        type="button"
                        className="button primary"
                        onClick={() => onRun(migration)}
                        disabled={!backendConnected}
                        title={!backendConnected ? 'Backend not connected' : undefined}
                    >
                        Run migration
                    </button>
                </div>
            </div>
        </div>
    );
};

export default MigrationDetails;
