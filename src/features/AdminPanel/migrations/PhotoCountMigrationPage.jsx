import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { showAlert } from '../../../app/slices/alertSlice';
import {
    scanCollectionPhotoCountMigration,
    runCollectionPhotoCountMigration,
} from '../../../firebase/functions/collectionPhotoCountMigration';

/**
 * Specific migration page: Collection Photo Count Recount.
 * Template for future migration pages — copy this file, swap the
 * scan/run service calls and the rules copy below, then register the
 * page in migrationRegistry.js. Scan = dry run (no writes);
 * Run writes photoCount onto each collection document, batched.
 */
export const PhotoCountMigrationPage = () => {
    const dispatch = useDispatch();
    const [rows, setRows] = useState([]);
    const [summary, setSummary] = useState(null);
    const [phase, setPhase] = useState('idle'); // idle | scanning | running | done | error
    const [progress, setProgress] = useState(null);
    const [confirmingRun, setConfirmingRun] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const controlsRef = useRef(null);
    // Stats only revealed while the controls group is in its natural
    // (unstuck) position at the top of the page; as soon as the group
    // is pinned by sticky positioning on scroll, stats collapse and
    // only actions/progress remain visible.
    const [isAtTop, setIsAtTop] = useState(true);

    const isBusy = phase === 'scanning' || phase === 'running';

    useEffect(() => {
        // The app scrolls inside <main> (App.scss: overflow-y: scroll),
        // not the window — listen on that scroller when present.
        const controls = controlsRef.current;
        const scroller = controls?.closest('main') || document.scrollingElement || document;
        const isWindowScroller = scroller === document || scroller === document.scrollingElement;
        // Window scrolling pins below the fixed app header ($header-height:
        // 60px); inside <main> the pinned offset is its scrollport top (0).
        const pinOffset = isWindowScroller ? 60 : 0;

        let frame = null;
        const updateIsAtTop = () => {
            const el = controlsRef.current;
            if (!el) {
                setIsAtTop(true);
                return;
            }
            const scrollerTop = isWindowScroller ? 0 : scroller.getBoundingClientRect().top;
            const relativeTop = el.getBoundingClientRect().top - scrollerTop;
            // Pinned iff the group sits at (within a couple px of — the
            // scroller's border adds ~1px) its sticky offset. Directly
            // checking the live rect avoids cache drift while stuck.
            const isPinned = relativeTop <= pinOffset + 2;
            setIsAtTop(!isPinned);
        };
        const handleScroll = () => {
            if (frame !== null) return;
            frame = window.requestAnimationFrame(() => {
                frame = null;
                updateIsAtTop();
            });
        };

        updateIsAtTop();
        scroller.addEventListener('scroll', handleScroll, { passive: true });
        window.addEventListener('resize', handleScroll);
        return () => {
            if (frame !== null) window.cancelAnimationFrame(frame);
            scroller.removeEventListener('scroll', handleScroll);
            window.removeEventListener('resize', handleScroll);
        };
    }, []);

    const filteredRows = useMemo(() => {
        if (!searchQuery) return rows;
        const query = searchQuery.toLowerCase();
        return rows.filter((row) =>
            row.domain.toLowerCase().includes(query) ||
            row.projectName.toLowerCase().includes(query) ||
            row.collectionName.toLowerCase().includes(query) ||
            row.collectionId.toLowerCase().includes(query)
        );
    }, [rows, searchQuery]);

    const handleScan = async () => {
        setPhase('scanning');
        setConfirmingRun(false);
        setProgress(null);
        try {
            const result = await scanCollectionPhotoCountMigration({ onProgress: setProgress });
            setRows(result.rows);
            setSummary(result.summary);
            setPhase('done');
            dispatch(showAlert({
                type: 'success',
                message: `Scan complete: ${result.summary.pending} of ${result.summary.collectionsScanned} collections need their photoCount updated.`,
            }));
        } catch (error) {
            setPhase('error');
            dispatch(showAlert({ type: 'error', message: error.message || 'Scan failed' }));
        }
    };

    const handleRun = async () => {
        setPhase('running');
        setConfirmingRun(false);
        try {
            const result = await runCollectionPhotoCountMigration({ onProgress: setProgress });
            setRows(result.rows);
            setSummary(result.summary);
            setPhase('done');
            dispatch(showAlert({
                type: result.summary.failed ? 'error' : 'success',
                message: `Migration complete: updated ${result.summary.updated}, failed ${result.summary.failed}, already correct ${result.summary.alreadyCorrect}, skipped ${result.summary.skipped}.`,
            }));
        } catch (error) {
            setPhase('error');
            dispatch(showAlert({ type: 'error', message: error.message || 'Migration failed' }));
        } finally {
            setConfirmingRun(false);
        }
    };

    const stats = summary ? [
        { label: 'Studios Scanned', value: summary.studiosScanned },
        { label: 'Projects Scanned', value: summary.projectsScanned },
        { label: 'Collections', value: summary.collectionsScanned },
        { label: 'New Schema (photoIds)', value: summary.newSchema },
        { label: 'Hybrid (legacy + recent)', value: summary.hybridSchema },
        { label: 'Old Schema (filesCount)', value: summary.oldSchema },
        { label: summary.updated ? 'Updated' : 'Needs Update', value: summary.updated || summary.pending },
        { label: 'Already Correct', value: summary.alreadyCorrect },
        { label: 'Skipped (no source)', value: summary.skipped },
    ] : [];

    return (
        <>
            <section className="migration-section">
                <h2>What this migration does</h2>
                <p>
                    A collection&apos;s photo count moved from the embedded <code>collections[].photoCount</code> field
                    on the project document to the <code>photoCount</code> field on the collection document
                    (<code>studios/&#123;domain&#125;/projects/&#123;projectId&#125;/collections/&#123;collectionId&#125;</code>).
                    This migration recounts every collection in every studio and writes the real count to
                    <strong> both</strong> fields — <code>photoCount</code> on the collection document and
                    <code>filesCount</code> on the embedded <code>collections[]</code> entry in the project document:
                </p>
                <ol>
                    <li><strong>New schema</strong> — the collection document exists: the real count is its unique <code>photoIds</code> length.</li>
                    <li><strong>Hybrid</strong> — old-schema project with recent new-schema uploads: legacy <code>uploadedFiles</code> entries not already represented in <code>photoIds</code> (matched on photoId/fileId/id/url) are added to the canonical count, so neither the legacy nor the recent photos are missed or double-counted.</li>
                    <li><strong>Old schema</strong> — no usable <code>photoIds</code>: the real count is the embedded collection&apos;s <code>uploadedFiles</code>, or its <code>filesCount</code> in the project document when no files array exists; a minimal collection document is created if none exists.</li>
                    <li>Collections with neither source are <strong>skipped</strong> (reported below, never guessed). Fields already holding the real count are not rewritten, so re-running is idempotent.</li>
                </ol>
            </section>

            <div ref={controlsRef} className="migration-controls">
            <div className="migration-actions">
                <div className={`button secondary ${isBusy ? 'disabled' : ''}`} onClick={!isBusy ? handleScan : undefined}>
                    {phase === 'scanning' ? 'Scanning...' : 'Scan (Dry Run)'}
                </div>
                {confirmingRun ? (
                    <>
                        <div className={`button primary ${isBusy ? 'disabled' : ''}`} onClick={!isBusy ? handleRun : undefined}>
                            {phase === 'running' ? 'Running...' : 'Confirm Run'}
                        </div>
                        <div className="button secondary" onClick={() => setConfirmingRun(false)}>Cancel</div>
                    </>
                ) : (
                    <div
                        className={`button primary ${isBusy || !summary?.pending ? 'disabled' : ''}`}
                        onClick={!isBusy && summary?.pending ? () => setConfirmingRun(true) : undefined}
                        title={!summary?.pending ? 'Run a scan first — only collections that need updating can be migrated' : undefined}
                    >
                        Run Migration
                    </div>
                )}
            </div>

            {progress && (
                <p className="migration-progress-note">
                    {progress.phase === 'run' ? 'Updating' : 'Scanning'}:
                    {' '}{progress.studiosScanned} studios, {progress.projectsScanned} projects, {progress.collectionsScanned} collections
                    {progress.phase === 'run' ? `, ${progress.updated} updated` : ''}...
                </p>
            )}

            {stats.length > 0 && (
                <div className={`migration-stats${isAtTop ? '' : ' is-collapsed'}`}>
                    {stats.map((stat) => (
                        <div key={stat.label} className="migration-stat">
                            <span className="stat-value">{stat.value}</span>
                            <span className="stat-label">{stat.label}</span>
                        </div>
                    ))}
                </div>
            )}
            </div>

            {rows.length > 0 && (
                <section className="migration-section">
                    <div className="actions">
                        <div className="left-actions">
                            <div className="search-input-wrapper">
                                <input
                                    type="text"
                                    placeholder="Search studio, project, collection..."
                                    className="search-input"
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                                {searchQuery && (
                                    <button className="clear-search-button" onClick={() => setSearchQuery('')}>&times;</button>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="migration-table-wrap">
                        <table className="table-view migrations-table">
                            <thead>
                                <tr>
                                    <th>STUDIO</th>
                                    <th>PROJECT</th>
                                    <th>COLLECTION</th>
                                    <th>SCHEMA</th>
                                    <th>SOURCE</th>
                                    <th>CURRENT (photoCount)</th>
                                    <th>CURRENT (filesCount)</th>
                                    <th>REAL</th>
                                    <th>RESULT</th>
                                </tr>
                            </thead>
                            <tbody>
                                {filteredRows.map((row) => (
                                    <tr key={`${row.domain}/${row.projectId}/${row.collectionId}`}>
                                        <td>{row.domain}</td>
                                        <td>{row.projectName}</td>
                                        <td>{row.collectionName}</td>
                                        <td>{row.schema}</td>
                                        <td>{row.source}</td>
                                        <td>{row.currentPhotoCount ?? '—'}</td>
                                        <td>{row.currentFilesCount ?? '—'}</td>
                                        <td>{row.realPhotoCount ?? '—'}</td>
                                        <td>{row.result}</td>
                                    </tr>
                                ))}
                                {filteredRows.length === 0 && (
                                    <tr><td colSpan="9">No collections match your search</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}
        </>
    );
};
