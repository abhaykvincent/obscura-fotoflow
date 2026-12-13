import React, { useState, useMemo } from 'react';

// Dummy data — placeholder until wired to real migration state
// (see src/firebase/functions/photoMigration.js).
const DUMMY_MIGRATIONS = [
    { id: 'MIG-1001', project: 'Wedding — Smith', studio: 'Lens & Light', domain: 'lensandlight', type: 'Photo Migration', status: 'completed', progress: 100 },
    { id: 'MIG-1002', project: 'Engagement — Doe', studio: 'Aperture Studio', domain: 'aperturestudio', type: 'Photo Migration', status: 'in-progress', progress: 64 },
    { id: 'MIG-1003', project: 'Product Shoot', studio: 'Pixel Perfect', domain: 'pixelperfect', type: 'Selection Gallery', status: 'in-progress', progress: 32 },
    { id: 'MIG-1004', project: 'Family Session', studio: 'Lens & Light', domain: 'lensandlight', type: 'Storage Accounting', status: 'failed', progress: 87 },
    { id: 'MIG-1005', project: 'Corporate Event', studio: 'Frame Story', domain: 'framestory', type: 'Subscription v2', status: 'completed', progress: 100 },
    { id: 'MIG-1006', project: 'Newborn — Lee', studio: 'Aperture Studio', domain: 'aperturestudio', type: 'Photo Migration', status: 'queued', progress: 0 },
];

const STATUS_FILTERS = [
    { id: 'all', label: 'All Migrations' },
    { id: 'in-progress', label: 'In Progress' },
    { id: 'completed', label: 'Completed' },
    { id: 'failed', label: 'Failed' },
];

export const MigrationsTab = () => {
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    const filteredMigrations = useMemo(() => {
        const query = searchQuery.toLowerCase();

        return DUMMY_MIGRATIONS.filter((migration) => {
            const matchesStatus = statusFilter === 'all' || migration.status === statusFilter;
            const matchesSearch =
                migration.id.toLowerCase().includes(query) ||
                migration.project.toLowerCase().includes(query) ||
                migration.studio.toLowerCase().includes(query) ||
                migration.domain.toLowerCase().includes(query) ||
                migration.type.toLowerCase().includes(query);

            return matchesStatus && matchesSearch;
        });
    }, [searchQuery, statusFilter]);

    return (
        <div className="users-tab-window migrations-tab-window">
            <div className="list-display">
                <section className="users-list migrations-list">
                    <div className="actions">
                        <div className="left-actions">
                            <div className="search-input-wrapper">
                                <input
                                    type="text"
                                    placeholder="Search migrations..."
                                    className="search-input"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                                {searchQuery && (
                                    <button className="clear-search-button" onClick={() => setSearchQuery('')}>&times;</button>
                                )}
                            </div>
                            {STATUS_FILTERS.map((filter) => (
                                <div
                                    key={filter.id}
                                    className={`pill secondary ${statusFilter === filter.id ? '' : 'idle'}`}
                                    onClick={() => setStatusFilter(filter.id)}
                                >
                                    {filter.label}
                                </div>
                            ))}
                        </div>
                        <div className="right-actions"></div>
                    </div>
                    <table className="table-view migrations-table">
                        <thead>
                            <tr>
                                <th>MIGRATION</th>
                                <th>PROJECT</th>
                                <th>STUDIO</th>
                                <th>TYPE</th>
                                <th>STATUS</th>
                                <th>PROGRESS</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredMigrations.map((migration) => (
                                <tr key={migration.id} className="clickable-row">
                                    <td>{migration.id}</td>
                                    <td>{migration.project}</td>
                                    <td>{migration.studio}</td>
                                    <td>{migration.type}</td>
                                    <td>{migration.status}</td>
                                    <td>{migration.progress}%</td>
                                    <td className="actions"></td>
                                </tr>
                            ))}
                            {filteredMigrations.length === 0 && (
                                <tr>
                                    <td colSpan="7">No migrations found</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </section>
            </div>
        </div>
    );
};
