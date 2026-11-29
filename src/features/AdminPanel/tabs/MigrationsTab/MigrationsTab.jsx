import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ACTIVE_RUN_STATUSES,
    getMigrationStatus,
} from './migrations.config';
import { migrationsService } from './migrations.service';
import MigrationList from './components/MigrationList';
import MigrationDetails from './components/MigrationDetails';
import MigrationRunDialog from './components/MigrationRunDialog';
import './MigrationsTab.scss';

const INITIAL_DETAILS = null;
const INITIAL_DIALOG = null;

export const MigrationsTab = () => {
    const [migrations, setMigrations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [backendConnected, setBackendConnected] = useState(
        migrationsService.isBackendConnected()
    );
    const [query, setQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');
    const [details, setDetails] = useState(INITIAL_DETAILS);
    const [runDialog, setRunDialog] = useState(INITIAL_DIALOG);
    const isMounted = useRef(true);

    useEffect(
        () => () => {
            isMounted.current = false;
        },
        []
    );

    const loadMigrations = useCallback(async ({ silent = false } = {}) => {
        if (!silent) {
            setLoading(true);
        }
        setError(null);
        try {
            const list = await migrationsService.getMigrations();
            if (!isMounted.current) return;
            setMigrations(list);
            setBackendConnected(
                typeof list[0]?.backendConnected === 'boolean'
                    ? list[0].backendConnected
                    : migrationsService.isBackendConnected()
            );
        } catch (loadError) {
            if (!isMounted.current) return;
            setError(loadError.message || 'Failed to load migrations.');
        } finally {
            if (isMounted.current && !silent) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        loadMigrations();
    }, [loadMigrations]);

    const filteredMigrations = useMemo(() => {
        const normalizedQuery = query.trim().toLowerCase();

        return migrations.filter((migration) => {
            const matchesQuery =
                !normalizedQuery ||
                (migration.name || '').toLowerCase().includes(normalizedQuery) ||
                (migration.description || '').toLowerCase().includes(normalizedQuery) ||
                (migration.scope || '').toLowerCase().includes(normalizedQuery);

            const matchesStatus =
                statusFilter === 'all' || getMigrationStatus(migration) === statusFilter;

            return matchesQuery && matchesStatus;
        });
    }, [migrations, query, statusFilter]);

    const openPreview = useCallback(async (migration) => {
        setRunDialog({
            migration,
            phase: 'previewing',
            preview: null,
            run: migration.latestRun || null,
            error: null,
        });

        try {
            const preview = await migrationsService.preview(migration.id, {
                scope: migration.scope,
            });
            if (!isMounted.current) return;
            setRunDialog((current) =>
                current && current.migration.id === migration.id
                    ? { ...current, phase: 'ready', preview, error: null }
                    : current
            );
        } catch (previewError) {
            if (!isMounted.current) return;
            setRunDialog((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        phase: 'ready',
                        error: previewError.message || 'Failed to build preview.',
                    }
                    : current
            );
        }
    }, []);

    const handleStart = useCallback(async () => {
        if (!runDialog) return;
        const migration = runDialog.migration;

        setRunDialog((current) =>
            current ? { ...current, phase: 'starting', error: null } : current
        );

        try {
            const run = await migrationsService.start(migration.id, {
                scope: migration.scope,
            });
            if (!isMounted.current) return;
            setRunDialog((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        run,
                        phase: run.status || 'queued',
                        error: null,
                    }
                    : current
            );
        } catch (startError) {
            if (!isMounted.current) return;
            setRunDialog((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        phase: 'ready',
                        error: startError.message || 'Failed to start migration.',
                    }
                    : current
            );
        }
    }, [runDialog]);

    const handleRetry = useCallback(async (migration, run) => {
        if (!migration || !run?.id) return;

        setRunDialog({
            migration,
            phase: 'starting',
            preview: null,
            run,
            error: null,
        });

        try {
            const nextRun = await migrationsService.retry(run.id);
            if (!isMounted.current) return;
            setRunDialog((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        run: nextRun,
                        phase: nextRun.status || 'queued',
                        error: null,
                    }
                    : current
            );
            loadMigrations({ silent: true });
        } catch (retryError) {
            if (!isMounted.current) return;
            setRunDialog((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        phase: 'failed',
                        error: retryError.message || 'Failed to retry migration.',
                    }
                    : current
            );
        }
    }, [loadMigrations]);

    const openDetails = useCallback(async (migration) => {
        setDetails({
            migration,
            runs: migration.latestRun ? [migration.latestRun] : [],
            loading: true,
            error: null,
        });

        try {
            const runs = await migrationsService.getRuns(migration.id);
            if (!isMounted.current) return;
            setDetails((current) =>
                current && current.migration.id === migration.id
                    ? { ...current, runs, loading: false, error: null }
                    : current
            );
        } catch (runsError) {
            if (!isMounted.current) return;
            setDetails((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        loading: false,
                        error: runsError.message || 'Failed to load run history.',
                    }
                    : current
            );
        }
    }, []);

    const refreshDetails = useCallback(async () => {
        if (!details) return;
        const migration = details.migration;
        setDetails((current) => (current ? { ...current, loading: true, error: null } : current));
        try {
            const runs = await migrationsService.getRuns(migration.id);
            if (!isMounted.current) return;
            setDetails((current) =>
                current && current.migration.id === migration.id
                    ? { ...current, runs, loading: false, error: null }
                    : current
            );
        } catch (runsError) {
            if (!isMounted.current) return;
            setDetails((current) =>
                current && current.migration.id === migration.id
                    ? {
                        ...current,
                        loading: false,
                        error: runsError.message || 'Failed to load run history.',
                    }
                    : current
            );
        }
    }, [details]);

    const handleRetryRun = useCallback(
        (run) => {
            const migration =
                migrations.find((item) => item.id === run.migrationId) ||
                details?.migration;
            if (migration) {
                handleRetry(migration, run);
            }
        },
        [migrations, details, handleRetry]
    );

    useEffect(() => {
        const run = runDialog?.run;
        if (
            !backendConnected ||
            !run?.id ||
            !ACTIVE_RUN_STATUSES.includes(run.status)
        ) {
            return undefined;
        }

        let cancelled = false;
        const intervalId = window.setInterval(async () => {
            try {
                const latest = await migrationsService.getRunStatus(run.id);
                if (cancelled || !isMounted.current) return;

                setRunDialog((current) =>
                    current && current.run?.id === run.id
                        ? { ...current, run: latest, phase: latest.status }
                        : current
                );

                if (!ACTIVE_RUN_STATUSES.includes(latest.status)) {
                    loadMigrations({ silent: true });
                    window.clearInterval(intervalId);
                }
            } catch (statusError) {
                if (cancelled || !isMounted.current) return;
                setRunDialog((current) =>
                    current && current.run?.id === run.id
                        ? {
                            ...current,
                            error: statusError.message || 'Failed to refresh run status.',
                        }
                        : current
                );
            }
        }, 4000);

        return () => {
            cancelled = true;
            window.clearInterval(intervalId);
        };
    }, [backendConnected, runDialog?.run?.id, runDialog?.run?.status, loadMigrations]);

    return (
        <div className="migrations-tab">
            <MigrationList
                migrations={filteredMigrations}
                loading={loading}
                error={error}
                query={query}
                statusFilter={statusFilter}
                backendConnected={backendConnected}
                onQueryChange={setQuery}
                onStatusFilterChange={setStatusFilter}
                onRefresh={() => loadMigrations()}
                onPreview={openPreview}
                onRun={openPreview}
                onDetails={openDetails}
                onRetry={handleRetry}
            />

            <MigrationDetails
                migration={details?.migration}
                runs={details?.runs || []}
                loading={details?.loading}
                error={details?.error}
                backendConnected={backendConnected}
                onClose={() => setDetails(null)}
                onRun={(migration) => {
                    setDetails(null);
                    openPreview(migration);
                }}
                onRetryRun={handleRetryRun}
                onRefresh={refreshDetails}
            />

            <MigrationRunDialog
                migration={runDialog?.migration}
                phase={runDialog?.phase}
                preview={runDialog?.preview}
                run={runDialog?.run}
                error={runDialog?.error}
                backendConnected={backendConnected}
                onClose={() => setRunDialog(null)}
                onStart={handleStart}
                onRetry={() =>
                    runDialog && handleRetry(runDialog.migration, runDialog.run)
                }
            />
        </div>
    );
};

export default MigrationsTab;
