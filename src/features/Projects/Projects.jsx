import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react'; // Import useRef
import { createPortal } from 'react-dom';
import { useDispatch, useSelector } from 'react-redux'

// --- Selectors and Actions ---
import { selectUserStudio } from '../../app/slices/authSlice';
import { selectProjects } from '../../app/slices/projectsSlice';
import { openModal } from '../../app/slices/modalSlice';

// --- Utility Functions ---
import {  getProjectsByStatus, getProjectsByStorageStatus} from '../../utils/projectFilters';
import { retrieveProjectsViewType, storeProjectsViewType } from '../../utils/localStorageUtills';

// --- Components ---
import AddProjectModal from '../../components/Modal/AddProject/AddProject';
import ProjectCard from '../../components/Project/ProjectCard/ProjectCard';
import ProjectCardRedefined from '../../components/Project/ProjectCard/ProjectCardRedefined';
import SearchInput from '../../components/Search/SearchInput';

// --- Styles ---
import './Projects.scss';
import { isDeveloper } from '../../analytics/utils';

// --- Constants ---
const FILTER_TABS = {
    ALL: 'all',
    DRAFT: 'draft',
    SELECTED: 'selected',
    COMPLETED: 'completed',
    ARCHIVED: 'archive',
    EXPIRED: 'expired'
};

const VIEW_TYPES = {
    CARDS: 'cards',
    LIST: 'list',
    REDEFINED: 'redefined',
    TIMELINE: 'timeline',
    STATUS: 'status',
    CALENDAR: 'calendar',
};

const MODAL_IDS = {
    CREATE_PROJECT: 'createProject',
};

const DAY_RANGES = {
    INITIAL: 180,
    LOAD_MORE_1: 270,
    LOAD_MORE_2: 360,
    ALL_TIME: 900,
};

// --- Helper Functions ---
const sortProjectsByDateDesc = (a, b) => {
    const dateA = a.createdAt ? new Date(a.createdAt) : new Date(0);
    const dateB = b.createdAt ? new Date(b.createdAt) : new Date(0);
    return dateB.getTime() - dateA.getTime();
};

const groupProjectsByMonth = (projects) => {
    const grouped = projects.reduce((groups, project) => {
        const date = project.createdAt ? new Date(project.createdAt) : new Date();
        const projectMonthYear = date.toLocaleString('default', { month: 'long', year: 'numeric' });

        if (!groups[projectMonthYear]) {
            groups[projectMonthYear] = [];
        }
        groups[projectMonthYear].push(project);
        return groups;
    }, {});

    const sortedMonthKeys = Object.keys(grouped).sort((a, b) => {
        const dateA = new Date(a + " 1, 1970");
        const dateB = new Date(b + " 1, 1970");
        return dateB.getTime() - dateA.getTime();
    });

    return sortedMonthKeys.map(month => ({
        month,
        projects: [...grouped[month]].sort(sortProjectsByDateDesc)
    }));
};


// --- Main Component ---
function Projects() {
    const dispatch = useDispatch();
    const defaultStudio = useSelector(selectUserStudio);
    const allProjects = useSelector(selectProjects);
    isDeveloper && console.log(allProjects)
    // --- State ---
    const [selectedTab, setSelectedTab] = useState(FILTER_TABS.ALL);
    const initialViewType = retrieveProjectsViewType() || VIEW_TYPES.CARDS;
    const [viewType, setViewType] = useState(initialViewType);
    const [visibleDays, setVisibleDays] = useState(DAY_RANGES.INITIAL);
    // Ref to store the keys of initially loaded month groups
    const initialMonthKeysRef = useRef(new Set());

    // --- Effects ---
    useEffect(() => {
        if (defaultStudio?.domain) {
            document.title = `${defaultStudio.domain} | Projects`;
        }
    }, [defaultStudio?.domain]);

    useEffect(() => {
        storeProjectsViewType(viewType);
    }, [viewType]);

    // --- Memoized Derived Data ---
    const filteredProjects = useMemo(() => {
        const now = new Date();
        const cutoffDate = new Date(now.setDate(now.getDate() - visibleDays));

        const projectsWithinRange = allProjects.filter(project => {
            const projectDate = new Date(project.createdAt);
            // Ensure projectDate is a valid date before comparison
            return !isNaN(projectDate) && projectDate >= cutoffDate;
        });

        const archiveCutoffDate = new Date(now.setDate(now.getDate() - 180));

        const archiveProjectsWithinRange = allProjects.filter(project => {
            const projectDate = new Date(project.createdAt);
            // Ensure projectDate is a valid date before comparison
            return !isNaN(projectDate) && projectDate >= archiveCutoffDate;
        });

        if (selectedTab === FILTER_TABS.ARCHIVED) {
            return getProjectsByStorageStatus(archiveProjectsWithinRange, 'archive');
        }

        // For all other tabs (Live view), exclude archived projects
        const liveProjects = projectsWithinRange.filter(project => project.storage?.status !== 'archive');

        switch (selectedTab) {
            case FILTER_TABS.DRAFT:
                return getProjectsByStatus(liveProjects, 'draft');
            case FILTER_TABS.SELECTED:
                return getProjectsByStatus(liveProjects, 'selected');
            case FILTER_TABS.COMPLETED:
                return getProjectsByStatus(liveProjects, 'completed');
            case FILTER_TABS.EXPIRED:
                return getProjectsByStatus(liveProjects, 'expired');
            default:
                return liveProjects;
        }
    }, [allProjects, selectedTab, visibleDays]);

    const groupedProjects = useMemo(() => {
        if (!filteredProjects || filteredProjects.length === 0) {
            return [];
        }
        const grouped = groupProjectsByMonth(filteredProjects);

        // On initial load (visibleDays === DAY_RANGES.INITIAL), capture the month keys
        if (visibleDays === DAY_RANGES.INITIAL) {
            initialMonthKeysRef.current = new Set(grouped.map(group => group.month));
        }
        return grouped;
    }, [filteredProjects, visibleDays]); // Add visibleDays to dependencies

     const hasMoreProjectsToLoad = useMemo(() => {
        // First, check if there are any projects in total. If not, no need to load more.
        if (allProjects.length === 0) {
            return false;
        }

        const now = new Date();
        const currentVisibleDate = new Date(now.setDate(now.getDate() - visibleDays));

        // Check if there are any projects older than the current visible range
        return allProjects.some(project => {
            const projectDate = new Date(project.createdAt);

            return !isNaN(projectDate) && projectDate < currentVisibleDate;
        });

    }, [allProjects, visibleDays]);


    // --- Event Handlers ---
    const handleNewProjectClick = useCallback(() => {
        dispatch(openModal(MODAL_IDS.CREATE_PROJECT));
    }, [dispatch]);

    const handleTabClick = useCallback((tab) => {
        setSelectedTab(tab);
        setVisibleDays(DAY_RANGES.INITIAL); // Reset visible days when tab changes
        // Clear initialMonthKeysRef when tab changes as content will be re-initialised
        initialMonthKeysRef.current.clear();
    }, []);

    const handleViewTypeClick = useCallback((type) => {
        setViewType(type);
    }, []);

    const statusColumns = useMemo(() => ([
        { key: 'draft', label: 'Draft' },
        { key: 'uploaded', label: 'In progress' },
        { key: 'selecting', label: 'Selecting' },
        { key: 'selected', label: 'Selected' },
        { key: 'editing', label: 'Editing' },
        { key: 'client-review', label: 'Client review' },
        { key: 'completed', label: 'Completed' },
        { key: 'expired', label: 'Expired' },
    ]), []);

    const calendarMonths = useMemo(() => {
        const groups = filteredProjects.reduce((map, project) => {
            const eventDate = project.events?.find(event => event?.date)?.date;
            const date = new Date(eventDate || project.createdAt);
            if (isNaN(date)) return map;
            const month = date.toLocaleString('default', { month: 'long', year: 'numeric' });
            if (!map[month]) map[month] = { date: new Date(date.getFullYear(), date.getMonth(), 1), projects: [] };
            map[month].projects.push({ project, day: date.getDate() });
            return map;
        }, {});
        return Object.entries(groups).sort((a, b) => b[1].date - a[1].date).map(([month, group]) => {
            const offset = (group.date.getDay() + 6) % 7;
            const daysInMonth = new Date(group.date.getFullYear(), group.date.getMonth() + 1, 0).getDate();
            const days = Array.from({ length: offset + daysInMonth }, (_, index) => index < offset ? null : index - offset + 1);
            const byDay = group.projects.reduce((map, item) => {
                map[item.day] = [...(map[item.day] || []), item.project];
                return map;
            }, {});
            return { month, days, byDay };
        });
    }, [filteredProjects]);

    const renderStatusBoard = () => (
        <div className="project-kanban-board">
            {statusColumns.map(column => {
                const projectsInColumn = filteredProjects.filter(project => {
                    const status = String(project.status || 'draft').toLowerCase();
                    if (column.key === 'uploaded') return ['uploaded', 'upload', 'in-progress', 'in progress'].includes(status);
                    return status === column.key;
                });
                return (
                    <section className="project-kanban-column" key={column.key}>
                        <header><span>{column.label}</span><span className="column-count">{projectsInColumn.length}</span></header>
                        <div className="project-kanban-items">
                            {projectsInColumn.map(project => <ProjectCard project={project} key={project.id} type="projects" />)}
                        </div>
                    </section>
                );
            })}
        </div>
    );

    const renderCalendar = () => (
        <div className="project-calendar-view">
            {calendarMonths.map(({ month, days, byDay }) => (
                <section className="project-calendar-month" key={month}>
                    <h3>{month}</h3>
                    <div className="calendar-grid calendar-weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day}>{day}</span>)}</div>
                    <div className="calendar-grid">
                        {days.map((day, index) => (
                            <div className={`calendar-day${day ? '' : ' empty'}`} key={`${month}-${index}`}>
                                {day && <><span className="day-number">{day}</span>{(byDay[day] || []).map(project => <div className="calendar-project" key={project.id}>{project.name}</div>)}</>}
                            </div>
                        ))}
                    </div>
                </section>
            ))}
        </div>
    );

    const handleLoadMore = useCallback(() => {
        setVisibleDays(prevDays => {
            if (prevDays === DAY_RANGES.INITIAL) {
                return DAY_RANGES.LOAD_MORE_1;
            } else if (prevDays === DAY_RANGES.LOAD_MORE_1) {
                return DAY_RANGES.LOAD_MORE_2;
            } else if (prevDays === DAY_RANGES.LOAD_MORE_2) {
                return DAY_RANGES.ALL_TIME;
            }
            return prevDays;
        });
    }, []);

    // --- Render Logic ---
    const renderEmptyState = () => {
        let heading = "No projects found";
        
        if (selectedTab === FILTER_TABS.DRAFT) {
            heading = "No draft projects found for this period";
        } else if (selectedTab === FILTER_TABS.SELECTED) {
            heading = "No selection completed projects found for this period";
        } else if (selectedTab === FILTER_TABS.COMPLETED) {
            heading = "No completed projects found for this period";
        } else if (selectedTab === FILTER_TABS.ARCHIVED) {
            heading = "No archived projects found for this period";
        } else if (selectedTab === FILTER_TABS.EXPIRED) {
            heading = "No expired projects found for this period";
        }

        return (
            <div className="section recent">
                <h3 className="section-heading">{heading}</h3>
                <p className="empty-state-message">Try adjusting the filter or loading older projects.</p>
                {hasMoreProjectsToLoad && (
                    <div className="load-more-container" style={{ marginLeft: 0 }}>
                        <button className="button secondary" onClick={handleLoadMore}>
                            Load Older Projects
                        </button>
                    </div>
                )}
            </div>
        );
    };

    const renderProjectGroups = () => (
        <>
            {groupedProjects.map(({ month, projects: projectsInMonth }, index) => {
                const isNewlyLoaded = visibleDays > DAY_RANGES.INITIAL && !initialMonthKeysRef.current.has(month);
                return (
                    <div
                        key={month}
                        className={`month-group ${isNewlyLoaded ? 'loaded-more' : ''}`} // Add the new class here
                        style={{ '--group-index': index + 1 }}
                    >
                        <h3 className="month-name">{month}</h3>
                        <div className={`projects-list ${viewType === VIEW_TYPES.LIST ? 'list' : 'cards'}`}>
                            {projectsInMonth.map((project) => (
                                viewType === VIEW_TYPES.REDEFINED ? (
                                    <ProjectCardRedefined project={project} key={project.id} type='projects' />
                                ) : (
                                    <ProjectCard project={project} key={project.id} type='projects' />
                                )
                            ))}
                        </div>
                    </div>
                );
            })}
            {hasMoreProjectsToLoad && (
                <div className="load-more-container">
                    <button className="button secondary" onClick={handleLoadMore}>
                        Load More
                    </button>
                </div>
            )}
        </>
    );

    if (!defaultStudio) {
        return <div>Loading studio information...</div>;
    }

    return (
        <>
            <AddProjectModal />

            {createPortal(
                <div className="projects-page-header">
                    <div className="search-bar">
                        <SearchInput />
                    </div>
                </div>,
                document.getElementById('header-feature-content') || document.body
            )}

            <main className="projects">
                <div className="projects-header">
                    <div className="page-title">
                        {/* <div className="icon projects-ill"></div> */}
                        <h1>Projects</h1>
                    </div>
                    <div className="actions">
                        <button className="button primary icon add" onClick={handleNewProjectClick}>
                            New
                        </button>
                    </div>
                </div>

                {allProjects.length > 0 ? (
                    <>
                        <div className="separator horizontal"></div>
                        <div className="view-control">
                            <div className="filter-controls">
                                <div className="control-wrap">

                                    <div className="label">Storage</div>
                                    <div className="controls">
                                        <div
                                            className={`control status-control control-live  ${selectedTab !== FILTER_TABS.ARCHIVED ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.ALL)}
                                            role="button" tabIndex={0}
                                        >
                                            <div className="status-signal"></div>
                                            Live
                                        </div>
                                        <div
                                            className={`control status-control control-archive ${selectedTab === FILTER_TABS.ARCHIVED ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.ARCHIVED)}
                                            role="button" tabIndex={0}
                                        >
                                            <div className="status-signal"></div>
                                            Archive
                                        </div>
                                    </div>
                                </div>
                                <div className="control-wrap">
                                    <div className="label">Filter</div>
                                    <div className="controls">
                                        <div
                                            className={`control ctrl-all ${selectedTab === FILTER_TABS.ALL ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.ALL)}
                                            role="button" tabIndex={0}
                                        >
                                            All
                                        </div>
                                        <div
                                            className={`control ctrl-draft ${selectedTab === FILTER_TABS.DRAFT ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.DRAFT)}
                                            role="button" tabIndex={0}
                                        >
                                            Draft
                                        </div>
                                        <div
                                            className={`control ctrl-draft ${selectedTab === FILTER_TABS.SELECTED ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.SELECTED)}
                                            role="button" tabIndex={0}
                                        >
                                            Selected
                                        </div>
                                        <div
                                            className={`control ctrl-draft ${selectedTab === FILTER_TABS.COMPLETED ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.COMPLETED)}
                                            role="button" tabIndex={0}
                                        >
                                            Completed
                                        </div>
                                        <div
                                            className={`control ctrl-expired ${selectedTab === FILTER_TABS.EXPIRED ? 'active' : ''}`}
                                            onClick={() => handleTabClick(FILTER_TABS.EXPIRED)}
                                            role="button" tabIndex={0}
                                        >
                                            Expired
                                        </div>
                                    </div>
                                </div>
                            <div className="control-wrap view-type-controls">
                                <div className="label">View</div>
                                <div className="controls view-mode-selector" role="group" aria-label="Project view">
                                    {[[VIEW_TYPES.TIMELINE, 'Timeline'], [VIEW_TYPES.STATUS, 'Status'], [VIEW_TYPES.CALENDAR, 'Calendar']].map(([type, label]) => <button type="button" className={`control ${(type === VIEW_TYPES.TIMELINE ? [VIEW_TYPES.TIMELINE, VIEW_TYPES.CARDS, VIEW_TYPES.LIST, VIEW_TYPES.REDEFINED].includes(viewType) : viewType === type) ? 'active' : ''}`} key={type} onClick={() => handleViewTypeClick(type)} aria-pressed={type === VIEW_TYPES.TIMELINE ? [VIEW_TYPES.TIMELINE, VIEW_TYPES.CARDS, VIEW_TYPES.LIST, VIEW_TYPES.REDEFINED].includes(viewType) : viewType === type}>{label}</button>)}
                                </div>
                                {/* {[VIEW_TYPES.TIMELINE, VIEW_TYPES.CARDS, VIEW_TYPES.LIST, VIEW_TYPES.REDEFINED].includes(viewType) && <>
                                <div className="label view-format-label">Layout</div>
                                <div className="controls view-format-selector" role="group" aria-label="Timeline layout">
                                    <button type="button" className={`control ctrl-cards ${viewType === VIEW_TYPES.CARDS ? 'active' : ''}`} onClick={() => handleViewTypeClick(VIEW_TYPES.CARDS)} aria-label="Card View" aria-pressed={viewType === VIEW_TYPES.CARDS}><span className="icon card-view" /></button>
                                    <button type="button" className={`control ctrl-redefined ${viewType === VIEW_TYPES.REDEFINED ? 'active' : ''}`} onClick={() => handleViewTypeClick(VIEW_TYPES.REDEFINED)} aria-label="Redefined View" aria-pressed={viewType === VIEW_TYPES.REDEFINED}><span className="icon redefined-view" /></button>
                                    <button type="button" className={`control ctrl-list ${viewType === VIEW_TYPES.LIST ? 'active' : ''}`} onClick={() => handleViewTypeClick(VIEW_TYPES.LIST)} aria-label="List View" aria-pressed={viewType === VIEW_TYPES.LIST}><span className="icon list-view" /></button>
                                </div>
                                </>} */}
                            </div>
                            </div>

                        </div>
                        <div className="separator horizontal"></div>
                    </>
                ):
                <div className="mascot-empty-projects">
                    <div className="mascot-image"></div>
                    <p className="mascot-label">
                        <span className='highlight'>Create your first     Project</span>
                        <span>Click the <span className='highlight button primary small icon add'
                    onClick={() => dispatch(openModal('createProject'))}
                        >  New </span> button to create your project</span>
                        </p>
                </div>
            
            }
                {filteredProjects.length > 0 || allProjects.length === 0 ? (viewType === VIEW_TYPES.STATUS ? renderStatusBoard() : viewType === VIEW_TYPES.CALENDAR ? renderCalendar() : renderProjectGroups()) : renderEmptyState()}

            </main>
        </>
    );
}

export default Projects;