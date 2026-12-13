import { PhotoCountMigrationPage } from './PhotoCountMigrationPage';

/**
 * Registry of Fotoflow platform migrations (all studios).
 * MigrationsTab renders one row per entry; entries with a `component`
 * get an individual page at /admin/migrations/:slug (MigrationProfile).
 * Entries without a component are planned migrations shown as rows only.
 */
export const MIGRATIONS = [
    {
        slug: 'photo-count-recount',
        id: 'MIG-007',
        name: 'Collection Photo Count Recount',
        target: 'projects/{projectId}.collections[].filesCount + collections/{collectionId}.photoCount',
        scope: 'All Studios',
        status: 'ready',
        progress: 0,
        component: PhotoCountMigrationPage,
    },
    { slug: null, id: 'MIG-001', name: 'Users to Multi-Studio', target: 'users', scope: 'All Studios', status: 'completed', progress: 100 },
    { slug: null, id: 'MIG-002', name: 'Subscription v1 to v2', target: 'subscriptions, invoices', scope: 'All Studios', status: 'completed', progress: 100 },
    { slug: null, id: 'MIG-003', name: 'Project Validity Fields Backfill', target: 'studios/{domain}/projects', scope: 'All Studios', status: 'in-progress', progress: 68 },
    { slug: null, id: 'MIG-004', name: 'Legacy Selections to Default Gallery', target: 'selectionGalleries, selections', scope: 'All Studios', status: 'in-progress', progress: 41 },
    { slug: null, id: 'MIG-005', name: 'Legacy Photos to Project-Owned Assets', target: 'photos (Firestore + Storage)', scope: 'All Studios', status: 'queued', progress: 0 },
    { slug: null, id: 'MIG-006', name: 'Storage Usage Reconciliation', target: 'studio storage quotas', scope: 'All Studios', status: 'failed', progress: 87 },
];
