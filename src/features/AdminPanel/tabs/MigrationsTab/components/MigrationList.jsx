import React from 'react';
import { STATUS_FILTERS } from '../migrations.config';
import MigrationItem from './MigrationItem';

export const MigrationList = ({
    migrations,
    loading,
    error,
    query,
    statusFilter,
    backendConnected,
    onQueryChange,
    onStatusFilterChange,
    onRefresh,
    onPreview,
    onRun,
    onDetails,
    onRetry,
}) => {
    return (
        <div className="migrations-list-window">
            <div className="actions">
                <div className="left-actions">
                    <div className="search-input-wrapper">
                        <input
                            type="text"
                            placeholder="Search migrations..."
                            className="search-input"
                            value={query}
                            onChange={(event) => onQueryChange(event.target.value)}
                        />
                        {query && (
                            <button
                                type="button"
                                className="clear-search-button"
                                onClick={() => onQueryChange('')}
                            >
                                &times;
                            </button>
                        )}
                    </div>
                    <div className="status-filter-wrap">
                        <label className="status-filter-label" htmlFor="migration-status-filter">
                            Status
                        </label>
                        <select
                            id="migration-status-filter"
                            className="status-filter"
                            value={statusFilter}
                            onChange={(event) => onStatusFilterChange(event.target.value)}
                        >
                            {STATUS_FILTERS.map((filter) => (
                                <option key={filter.value} value={filter.value}>
                                    {filter.label}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>
                <div className="right-actions">
                    <button
                        type="button"
                        className="button secondary outline small"
                        onClick={onRefresh}
                        disabled={loading}
                    >
                        {loading ? 'Refreshing...' : 'Refresh'}
                    </button>
                </div>
            </div>

            {!backendConnected && (
                <div className="backend-notice" role="status">
                    <strong>Backend not connected.</strong> Showing sample migration data. Run and
                    retry actions are disabled until execution is connected.
                </div>
            )}

            {loading && (
                <div className="migrations-state" role="status">
                    Loading migrations...
                </div>
            )}

            {!loading && error && (
                <div className="migrations-state error" role="alert">
                    <p>{error}</p>
                    <button type="button" className="button primary small" onClick={onRefresh}>
                        Try again
                    </button>
                </div>
            )}

            {!loading && !error && migrations.length === 0 && (
                <div className="migrations-state empty">
                    <p>No migrations match your filters.</p>
                </div>
            )}

            {!loading && !error && migrations.length > 0 && (
                <div className="migrations-list">
                    {migrations.map((migration) => (
                        <MigrationItem
                            key={migration.id}
                            migration={migration}
                            backendConnected={backendConnected}
                            onPreview={onPreview}
                            onRun={onRun}
                            onDetails={onDetails}
                            onRetry={onRetry}
                        />
                    ))}
                </div>
            )}
        </div>
    );
};

export default MigrationList;
