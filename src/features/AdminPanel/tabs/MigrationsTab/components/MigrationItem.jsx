import React from 'react';
import { ACTIVE_RUN_STATUSES, getMigrationStatus, getStatusLabel } from '../migrations.config';

const formatTimestamp = (value) => {
    if (!value) return 'Never';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Unknown';
    return date.toLocaleString();
};

const formatCount = (value) =>
    typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '—';

const hasValue = (value) => value !== undefined && value !== null;

export const MigrationItem = ({
    migration,
    backendConnected,
    onPreview,
    onRun,
    onDetails,
    onRetry,
}) => {
    const latestRun = migration.latestRun || null;
    const status = getMigrationStatus(migration);
    const progress = latestRun?.progress || {};
    const isActive = ACTIVE_RUN_STATUSES.includes(status);
    const percent =
        hasValue(progress.total) && progress.total > 0
            ? Math.min(100, Math.round(((progress.processed || 0) / progress.total) * 100))
            : null;
    const hasCounts =
        hasValue(progress.migrated) ||
        hasValue(progress.skipped) ||
        hasValue(progress.failed);
    const supportsPreview = migration.capabilities?.preview !== false;
    const supportsRetry = migration.capabilities?.retry === true;
    const updatedAt =
        latestRun?.updatedAt || latestRun?.completedAt || latestRun?.startedAt || null;

    return (
        <article className={`migration-item status-${status}`}>
            <div className="migration-item-header">
                <div className="migration-heading">
                    <div className="migration-title-row">
                        <h3 className="migration-name">{migration.name}</h3>
                        <span className="migration-version">v{migration.version}</span>
                    </div>
                    <p className="migration-description">{migration.description}</p>
                </div>
                <span className={`migration-status status-${status}`}>{getStatusLabel(status)}</span>
            </div>

            <div className="migration-meta">
                <span className="meta-pair">
                    <span className="meta-label">Scope</span>
                    <span className="meta-value">{migration.scope}</span>
                </span>
                <span className="meta-pair">
                    <span className="meta-label">Updated</span>
                    <span className="meta-value">{formatTimestamp(updatedAt)}</span>
                </span>
            </div>

            {isActive && (
                <div className="migration-progress-block">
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
                </div>
            )}

            {hasCounts && (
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
            )}

            {status === 'failed' && latestRun?.error && (
                <p className="migration-error-summary">{latestRun.error}</p>
            )}

            <div className="migration-actions">
                {supportsPreview && (
                    <button
                        type="button"
                        className="button secondary outline small"
                        onClick={() => onPreview(migration)}
                    >
                        Preview
                    </button>
                )}
                <button
                    type="button"
                    className="button primary small"
                    onClick={() => onRun(migration)}
                    disabled={!backendConnected || isActive}
                    title={
                        !backendConnected
                            ? 'Backend not connected'
                            : isActive
                                ? 'Migration is already running'
                                : undefined
                    }
                >
                    Run migration
                </button>
                {supportsRetry && status === 'failed' && (
                    <button
                        type="button"
                        className="button secondary outline small"
                        onClick={() => onRetry(migration, latestRun)}
                        disabled={!backendConnected}
                        title={!backendConnected ? 'Backend not connected' : undefined}
                    >
                        Retry
                    </button>
                )}
                <button
                    type="button"
                    className="button secondary outline small"
                    onClick={() => onDetails(migration)}
                >
                    View details
                </button>
            </div>
        </article>
    );
};

export default MigrationItem;
