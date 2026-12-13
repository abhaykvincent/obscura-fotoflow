import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { MIGRATIONS } from '../migrations/migrationRegistry';

const STATUS_FILTERS = [
    { id: 'all', label: 'All Migrations' },
    { id: 'ready', label: 'Ready' },
    { id: 'in-progress', label: 'In Progress' },
    { id: 'completed', label: 'Completed' },
    { id: 'failed', label: 'Failed' },
];

export const MigrationsTab = () => {
    const navigate = useNavigate();
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    const filteredMigrations = useMemo(() => {
        const query = searchQuery.toLowerCase();

        return MIGRATIONS.filter((migration) => {
            const matchesStatus = statusFilter === 'all' || migration.status === statusFilter;
            const matchesSearch =
                migration.id.toLowerCase().includes(query) ||
                migration.name.toLowerCase().includes(query) ||
                migration.target.toLowerCase().includes(query) ||
                migration.scope.toLowerCase().includes(query);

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
                                <th>DATA AFFECTED</th>
                                <th>SCOPE</th>
                                <th>STATUS</th>
                                <th>PROGRESS</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {filteredMigrations.map((migration) => (
                                <tr
                                    key={migration.id}
                                    className="clickable-row"
                                    onClick={() => migration.slug && navigate(`/admin/migrations/${migration.slug}`)}
                                >
                                    <td>{migration.id} — {migration.name}</td>
                                    <td>{migration.target}</td>
                                    <td>{migration.scope}</td>
                                    <td>{migration.status}</td>
                                    <td>{migration.progress}%</td>
                                    <td className="actions"></td>
                                </tr>
                            ))}
                            {filteredMigrations.length === 0 && (
                                <tr>
                                    <td colSpan="6">No migrations found</td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </section>
            </div>
        </div>
    );
};
