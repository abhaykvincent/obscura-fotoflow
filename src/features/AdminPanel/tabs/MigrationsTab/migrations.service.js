/**
 * Migration service adapter.
 *
 * Every migration read and action goes through this module. It currently
 * returns local mock data and reports the backend as disconnected. Replace the
 * implementations below with Firebase-backed calls later without changing the
 * components.
 */

import { MIGRATIONS, MIGRATION_STATUS } from './migrations.config';

const BACKEND_CONNECTED = false;
const NETWORK_DELAY_MS = 350;

const wait = (ms = NETWORK_DELAY_MS) =>
    new Promise((resolve) => setTimeout(resolve, ms));

const clone = (value) =>
    value === undefined ? value : JSON.parse(JSON.stringify(value));

const sortNewestFirst = (runs) =>
    [...runs].sort((a, b) => {
        const aTime = new Date(a.updatedAt || a.startedAt || 0).getTime();
        const bTime = new Date(b.updatedAt || b.startedAt || 0).getTime();
        return bTime - aTime;
    });

const MOCK_RUNS = [
    {
        id: 'run-project-storage-unit-001',
        migrationId: 'project-storage-unit-v1',
        status: MIGRATION_STATUS.COMPLETED,
        progress: {
            total: 500,
            processed: 500,
            migrated: 480,
            skipped: 18,
            failed: 2,
        },
        startedAt: '2026-11-18T09:12:00.000Z',
        updatedAt: '2026-11-18T09:24:00.000Z',
        completedAt: '2026-11-18T09:24:00.000Z',
        error: null,
    },
    {
        id: 'run-project-storage-unit-002',
        migrationId: 'project-storage-unit-v1',
        status: MIGRATION_STATUS.FAILED,
        progress: {
            total: 512,
            processed: 143,
            migrated: 136,
            skipped: 5,
            failed: 2,
        },
        startedAt: '2026-11-20T14:02:00.000Z',
        updatedAt: '2026-11-20T14:07:00.000Z',
        completedAt: null,
        error: 'Storage accounting update timed out for 2 projects.',
    },
];

export class BackendNotConnectedError extends Error {
    constructor(message = 'Migration backend is not connected yet.') {
        super(message);
        this.name = 'BackendNotConnectedError';
        this.code = 'BACKEND_NOT_CONNECTED';
    }
}

const getRunsForMigration = (migrationId) =>
    sortNewestFirst(MOCK_RUNS.filter((run) => run.migrationId === migrationId));

const getDefinition = (migrationId) =>
    MIGRATIONS.find((migration) => migration.id === migrationId);

const buildMockPreview = (migration, options = {}) => {
    const affected = 500;

    return {
        migrationId: migration.id,
        scope: options.scope || migration.scope,
        simulated: true,
        generatedAt: new Date().toISOString(),
        affected,
        estimatedChanges: 120,
        sample: [
            {
                projectId: 'sample-project-1',
                currentValue: 75.177,
                proposedValue: 75.177 * 1_000_000,
            },
            {
                projectId: 'sample-project-2',
                currentValue: 12,
                proposedValue: 12 * 1_000_000,
            },
        ],
    };
};

export const migrationsService = {
    isBackendConnected() {
        return BACKEND_CONNECTED;
    },

    async getMigrations() {
        await wait();

        return MIGRATIONS.map((migration) => {
            const runs = getRunsForMigration(migration.id);
            return {
                ...clone(migration),
                latestRun: runs[0] ? clone(runs[0]) : null,
                runsCount: runs.length,
                backendConnected: BACKEND_CONNECTED,
            };
        });
    },

    async getRuns(migrationId) {
        await wait();
        return clone(getRunsForMigration(migrationId));
    },

    async preview(migrationId, options = {}) {
        await wait();

        const migration = getDefinition(migrationId);
        if (!migration) {
            throw new Error(`Unknown migration: ${migrationId}`);
        }

        return buildMockPreview(migration, options);
    },

    async start(migrationId, options = {}) {
        if (!BACKEND_CONNECTED) {
            throw new BackendNotConnectedError();
        }

        await wait();
        return {
            id: `run-${migrationId}-${Date.now()}`,
            migrationId,
            status: MIGRATION_STATUS.QUEUED,
            progress: {
                total: options.total ?? null,
                processed: 0,
                migrated: 0,
                skipped: 0,
                failed: 0,
            },
            startedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            completedAt: null,
            error: null,
        };
    },

    async getRunStatus(runId) {
        const mockRun = MOCK_RUNS.find((run) => run.id === runId);
        if (mockRun) {
            await wait();
            return clone(mockRun);
        }

        if (!BACKEND_CONNECTED) {
            throw new BackendNotConnectedError();
        }

        await wait();
        throw new Error(`Unknown migration run: ${runId}`);
    },

    async retry(runId) {
        if (!BACKEND_CONNECTED) {
            throw new BackendNotConnectedError();
        }

        await wait();
        return {
            id: `retry-${runId}-${Date.now()}`,
            status: MIGRATION_STATUS.QUEUED,
            updatedAt: new Date().toISOString(),
        };
    },
};
