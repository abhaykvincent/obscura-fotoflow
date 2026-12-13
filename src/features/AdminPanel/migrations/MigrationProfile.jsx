import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { MIGRATIONS } from './migrationRegistry';
import './MigrationProfile.scss';

/**
 * Individual migration page — the template shell for migration pages,
 * modelled on StudioProfile (/admin/studio/:studioName).
 * Route: /admin/migrations/:migrationId
 *
 * To add a migration page: create its component (see
 * PhotoCountMigrationPage.jsx), then register it in migrationRegistry.js
 * with a slug and component. This shell renders the shared chrome
 * (breadcrumb, header, meta pills) and the registered component below it.
 */
function MigrationProfile() {
    const { migrationId } = useParams();
    const migration = MIGRATIONS.find((entry) => entry.slug === migrationId);
    const Page = migration?.component;

    if (!migration || !Page) {
        return (
            <main className="migration-profile-page billing-container">
                <div className="breadcrumbs">
                    <Link className="back-link" to="/admin/migrations">
                        <span className="back-arrow">&larr;</span> Admin Migrations
                    </Link>
                </div>
                <div className="empty-state">
                    <h2>Migration Not Found</h2>
                    <p>No migration page found for &quot;{migrationId}&quot;.</p>
                </div>
            </main>
        );
    }

    return (
        <main className="migration-profile-page billing-container">
            <div className="breadcrumbs">
                <Link className="back-link" to="/admin/migrations">
                    <span className="back-arrow">&larr;</span> Admin Migrations
                </Link>
                <span className="breadcrumb-separator">/</span>
                <span className="breadcrumb-current">{migration.name}</span>
            </div>

            <div className="migration-profile-header">
                <div className="migration-title-row">
                    <h1 className="migration-name">{migration.name}</h1>
                    <span className="code-pill">{migration.id}</span>
                    <span className="scope-pill">{migration.scope}</span>
                </div>
                <p className="migration-target">Data affected: <code>{migration.target}</code></p>
            </div>

            <Page migration={migration} />
        </main>
    );
}

export default MigrationProfile;
