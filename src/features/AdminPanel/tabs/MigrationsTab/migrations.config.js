/**
 * Migration definitions.
 *
 * This file is configuration only. It describes what a migration does so the
 * UI can render it; it must never contain execution logic or database access.
 */

export const MIGRATION_STATUS = {
    NOT_STARTED: 'not_started',
    QUEUED: 'queued',
    RUNNING: 'running',
    COMPLETED: 'completed',
    FAILED: 'failed',
    CANCELLED: 'cancelled',
};

export const STATUS_LABELS = {
    [MIGRATION_STATUS.NOT_STARTED]: 'Not started',
    [MIGRATION_STATUS.QUEUED]: 'Queued',
    [MIGRATION_STATUS.RUNNING]: 'Running',
    [MIGRATION_STATUS.COMPLETED]: 'Completed',
    [MIGRATION_STATUS.FAILED]: 'Failed',
    [MIGRATION_STATUS.CANCELLED]: 'Cancelled',
};

export const STATUS_FILTERS = [
    { value: 'all', label: 'All statuses' },
    { value: MIGRATION_STATUS.NOT_STARTED, label: STATUS_LABELS[MIGRATION_STATUS.NOT_STARTED] },
    { value: MIGRATION_STATUS.QUEUED, label: STATUS_LABELS[MIGRATION_STATUS.QUEUED] },
    { value: MIGRATION_STATUS.RUNNING, label: STATUS_LABELS[MIGRATION_STATUS.RUNNING] },
    { value: MIGRATION_STATUS.COMPLETED, label: STATUS_LABELS[MIGRATION_STATUS.COMPLETED] },
    { value: MIGRATION_STATUS.FAILED, label: STATUS_LABELS[MIGRATION_STATUS.FAILED] },
    { value: MIGRATION_STATUS.CANCELLED, label: STATUS_LABELS[MIGRATION_STATUS.CANCELLED] },
];

export const ACTIVE_RUN_STATUSES = [MIGRATION_STATUS.QUEUED, MIGRATION_STATUS.RUNNING];

export const getStatusLabel = (status) =>
    STATUS_LABELS[status] || STATUS_LABELS[MIGRATION_STATUS.NOT_STARTED];

export const getMigrationStatus = (migration) =>
    migration?.latestRun?.status || migration?.status || MIGRATION_STATUS.NOT_STARTED;

/**
 * The legacy project storage field is `project.totalFileSize`. Older project
 * documents stored this value in decimal MB while current writes store
 * canonical bytes (see `src/utils/storageUnits.js`, which also uses
 * `uploadedFilesCount` to distinguish the two). These details are deliberately
 * kept in configuration so the backend can adjust them without touching the UI.
 */
export const MIGRATIONS = [
    {
        id: 'project-storage-unit-v1',
        name: 'Project storage unit normalization',
        description: 'Normalize legacy project storage values to the canonical byte unit.',
        version: 1,
        scope: 'projects',
        status: MIGRATION_STATUS.NOT_STARTED,
        capabilities: {
            preview: true,
            dryRun: true,
            retry: true,
        },
        details: {
            source: 'Legacy project.totalFileSize values stored in decimal MB',
            target: 'project.totalFileSize stored in canonical bytes (1 MB = 1,000,000 bytes)',
            fields: ['totalFileSize', 'uploadedFilesCount'],
            risk: 'Rewrites stored project storage totals. Values are classified using the average size per uploaded file, so projects with missing file counts should be reviewed before execution. Take a backup before running.',
        },
    },
];
