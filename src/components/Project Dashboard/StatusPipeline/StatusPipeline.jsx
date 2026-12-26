import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { openModal } from '../../../app/slices/modalSlice';
import { selectSelectionRequests } from '../../../app/slices/selectionRequestSlice';
import { formatDateStyle02 } from '../../../utils/dateUtils';
import './StatusPipeline.scss';

const STAGES = ['Booking', 'Crew', 'Shoot', 'Upload', 'Selection', 'Design', 'Delivery'];

// Auto-scroll sequencing: let layout settle, scroll, then reveal the matching details.
const AUTO_SCROLL_DELAY_MS = 180;
const DETAILS_OPEN_DELAY_MS = 140;
const SCROLL_END_FALLBACK_MS = 700;

// Timezone-safe helper functions for date comparisons
const isToday = (dateStr) => {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  const today = new Date();
  return d.getDate() === today.getDate() &&
         d.getMonth() === today.getMonth() &&
         d.getFullYear() === today.getFullYear();
};

const isPast = (dateStr) => {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const compareDate = new Date(d);
  compareDate.setHours(0, 0, 0, 0);
  return compareDate < today;
};

const isWithin48Hours = (dateStr) => {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return false;
  const now = Date.now();
  const diffTime = d.getTime() - now;
  return diffTime > 0 && diffTime <= 48 * 60 * 60 * 1000;
};

const StatusPipeline = ({ project, currentView, setView, activeTab, setActiveTab }) => {
  const dispatch = useDispatch();
  const selectionRequests = useSelector(selectSelectionRequests) || [];
  const galleriesFromStore = useSelector((s) => s.selectionGalleries?.byProject?.[project?.id] || []);
  const [activeDetailsStage, setActiveDetailsStage] = useState(null);
  const [swipeDirection, setSwipeDirection] = useState('');
  const swipeStartRef = useRef(null);
  const [overflowShadows, setOverflowShadows] = useState({ left: false, right: false });
  const containerRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const stageTabRefs = useRef({});
  const lastAutoScrolledProjectRef = useRef(null);

  const pendingRequest = selectionRequests.find(req => req.projectId === project?.id);

  // Merge store galleries into the project view-model for gallery-aware stage info.
  // Falls back to any pre-attached preview so public/legacy paths keep working.
  const enrichedProject = project
    ? { ...project, selectionGalleriesPreview: galleriesFromStore.length > 0 ? galleriesFromStore : (project.selectionGalleriesPreview || []) }
    : project;

  useEffect(() => {
    if (!project?.id) return;
    if (galleriesFromStore.length > 0) return;
    let cancelled = false;
    import('../../../app/slices/selectionGalleriesSlice').then(({ fetchGalleries }) => {
      // Resolve domain from project or fallback; fetch is best-effort for dashboard enrichment
      const domain = project.domain || project.studioDomain || project.studio || null;
      if (!domain || cancelled) return;
      dispatch(fetchGalleries({ domain, projectId: project.id })).catch(() => {});
    }).catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  // Close the details card when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setActiveDetailsStage(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
    
  }, []);

  // Flag hidden overflow on each side so the edge shadows only show when there
  // are tabs the user cannot see yet.
  const syncOverflowShadows = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    const left = el.scrollLeft > 1;
    const right = maxScrollLeft - el.scrollLeft > 1;
    setOverflowShadows((prev) => (
      prev.left === left && prev.right === right ? prev : { left, right }
    ));
  }, []);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return undefined;

    syncOverflowShadows();
    el.addEventListener('scroll', syncOverflowShadows, { passive: true });
    window.addEventListener('resize', syncOverflowShadows);

    let resizeObserver;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(syncOverflowShadows);
      resizeObserver.observe(el);
    }

    return () => {
      el.removeEventListener('scroll', syncOverflowShadows);
      window.removeEventListener('resize', syncOverflowShadows);
      if (resizeObserver) resizeObserver.disconnect();
    };
  }, [syncOverflowShadows]);

  // Center the latest non-pending workflow stage once per project load, then
  // reveal its details after the scroll settles. The ref guard keeps subsequent
  // renders and user scrolling from moving the pipeline again.
  useEffect(() => {
    if (!project?.id) return;

    const targetStage = [...STAGES].reverse().find((stage) => getStageDetails(stage).status !== 'pending') || STAGES[0];
    const container = scrollContainerRef.current;
    const targetTab = stageTabRefs.current[targetStage];
    if (!container || !targetTab) return;

    // Drop any stale highlight before moving to the new project's target stage.
    setActiveDetailsStage((current) => (current === targetStage ? current : null));

    let cancelled = false;
    let detailsScheduled = false;
    let scrollTimer = null;
    let detailsTimer = null;
    let fallbackTimer = null;

    const clearTimers = () => {
      clearTimeout(scrollTimer);
      clearTimeout(detailsTimer);
      clearTimeout(fallbackTimer);
    };

    const cancelAutoOpen = () => {
      cancelled = true;
      clearTimers();
    };

    const openDetails = () => {
      if (cancelled) return;
      setActiveDetailsStage(targetStage);
    };

    const handleScrollEnd = () => {
      if (cancelled || detailsScheduled) return;
      detailsScheduled = true;
      clearTimeout(fallbackTimer);
      detailsTimer = setTimeout(openDetails, DETAILS_OPEN_DELAY_MS);
    };

    // Any direct interaction cancels the pending highlight so we never override it.
    container.addEventListener('pointerdown', cancelAutoOpen);
    container.addEventListener('wheel', cancelAutoOpen, { passive: true });
    container.addEventListener('touchstart', cancelAutoOpen, { passive: true });

    scrollTimer = setTimeout(() => {
      if (cancelled || lastAutoScrolledProjectRef.current === project.id) return;
      lastAutoScrolledProjectRef.current = project.id;

      const containerRect = container.getBoundingClientRect();
      const tabRect = targetTab.getBoundingClientRect();
      const centeredLeft = container.scrollLeft
        + (tabRect.left - containerRect.left)
        - (containerRect.width - tabRect.width) / 2;
      const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);

      container.scrollTo({
        left: Math.min(Math.max(centeredLeft, 0), maxLeft),
        behavior: 'smooth',
      });

      container.addEventListener('scrollend', handleScrollEnd);
      fallbackTimer = setTimeout(handleScrollEnd, SCROLL_END_FALLBACK_MS);
    }, AUTO_SCROLL_DELAY_MS);

    return () => {
      cancelled = true;
      clearTimers();
      container.removeEventListener('pointerdown', cancelAutoOpen);
      container.removeEventListener('wheel', cancelAutoOpen);
      container.removeEventListener('touchstart', cancelAutoOpen);
      container.removeEventListener('scrollend', handleScrollEnd);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id]);

  // Safe wrapper to format date inside tooltip
  const formatEventDate = (dateStr) => {
    try {
      return formatDateStyle02(dateStr);
    } catch {
      return new Date(dateStr).toLocaleDateString();
    }
  };

  const getStageDetails = (stage) => {
    const project = enrichedProject;
    switch (stage) {
      case 'Booking': {
        const isBooked = project?.status !== 'draft' || (project?.events && project.events.length > 0);
        return {
          status: isBooked ? 'completed' : 'active',
          label: isBooked ? 'Booking confirmed' : 'Booking in draft stage',
          info: isBooked 
            ? 'Project has been activated and booking is finalized.' 
            : 'Project is still in draft mode. Complete basic details to activate.',
          actionLabel: isBooked ? null : 'Activate Project',
          actionType: 'activate'
        };
      }
      case 'Crew': {
        if (!project?.events || project.events.length === 0) {
          return {
            status: 'pending',
            label: 'Pending events',
            info: 'No shoots or events have been created for this project yet.',
            actionLabel: 'Add Shoot Event',
            actionType: 'addEvent'
          };
        }
        
        // Critical: event in the next 48 hours or today with no crew
        const criticalEvent = project.events.find(e => {
          const isUrgent = isWithin48Hours(e.date) || isToday(e.date);
          const noCrew = !e.crews || e.crews.length === 0;
          return isUrgent && noCrew;
        });

        if (criticalEvent) {
          return {
            status: 'warning',
            isBlinking: true,
            label: 'Action Required: Crew missing',
            info: `Critical: The shoot on ${formatEventDate(criticalEvent.date)} has no crew assigned!`,
            actionLabel: 'Assign Crew Now',
            actionType: 'assignCrew'
          };
        }

        const allCrewAssigned = project.events.every(e => e.crews && e.crews.length > 0);
        if (allCrewAssigned) {
          return {
            status: 'completed',
            label: 'Crew fully assigned',
            info: 'All scheduled events have crew members assigned.',
            actionLabel: 'Manage Crew',
            actionType: 'assignCrew'
          };
        }

        return {
          status: 'warning',
          label: 'Partial crew assignment',
          info: 'Some scheduled events do not have crew assigned yet.',
          actionLabel: 'Assign Crew',
          actionType: 'assignCrew'
        };
      }
      case 'Shoot': {
        if (!project?.events || project.events.length === 0) {
          return {
            status: 'pending',
            label: 'No shoots scheduled',
            info: 'Schedule events/shoots to start tracking progress.',
            actionLabel: 'Schedule Shoot',
            actionType: 'addEvent'
          };
        }

        const hasTodayEvent = project.events.some(e => isToday(e.date));
        const allEventsPast = project.events.every(e => isPast(e.date));

        if (hasTodayEvent) {
          return {
            status: 'active',
            isBlinking: true,
            label: 'Shoot is active today!',
            info: 'An event is currently scheduled for today.',
            actionLabel: 'View Shoots',
            actionType: 'viewShoots'
          };
        }

        if (allEventsPast) {
          return {
            status: 'completed',
            label: 'Shoots completed',
            info: 'All scheduled shoots and events have concluded.',
            actionLabel: 'View Shoots',
            actionType: 'viewShoots'
          };
        }

        return {
          status: 'active',
          label: 'Upcoming shoots',
          info: 'There are future shoots scheduled.',
          actionLabel: 'View Shoots',
          actionType: 'viewShoots'
        };
      }
      case 'Upload': {
        const filesCount = project?.uploadedFilesCount || 0;
        const allEventsPast = project?.events && project.events.length > 0 && project.events.every(e => isPast(e.date));

        if (filesCount > 0) {
          return {
            status: 'completed',
            label: `${filesCount} photos uploaded`,
            info: `A total of ${filesCount} photos have been uploaded across collections.`,
            actionLabel: 'Upload More',
            actionType: 'uploadPhotos'
          };
        }

        if (allEventsPast) {
          return {
            status: 'warning',
            label: 'Action Required: Upload photos',
            info: 'All shoots are completed, but no photos have been uploaded yet.',
            actionLabel: 'Upload Photos',
            actionType: 'uploadPhotos'
          };
        }

        return {
          status: 'pending',
          label: 'Pending uploads',
          info: 'Photos will be uploaded once shoots are completed.',
          actionLabel: 'Upload Photos',
          actionType: 'uploadPhotos'
        };
      }
      case 'Selection': {
        const galleries = project?.selectionGalleriesPreview || [];
        const completedGalleries = galleries.filter((g) => g.status === 'completed');
        const activeGalleries = galleries.filter((g) => g.status === 'active');
        if (project?.status === 'selected' || (galleries.length > 0 && completedGalleries.length === galleries.length)) {
          const selectedCount = project?.selectedFilesCount || completedGalleries.reduce((a, g) => a + (g.selectedCount || 0), 0) || 0;
          const names = completedGalleries.map((g) => g.name).join(', ');
          return {
            status: 'completed',
            label: galleries.length > 1 ? `${completedGalleries.length}/${galleries.length} selections completed` : 'Selection completed',
            info: names ? `Client finalized selections (${selectedCount} photos): ${names}.` : `Client finalized selections (${selectedCount} photos selected).`,
            actionLabel: 'View Selections',
            actionType: 'viewSelections'
          };
        }

        if (pendingRequest) {
          const gallerySuffix = pendingRequest.selectionGalleryId ? ` for "${pendingRequest.galleryName || pendingRequest.selectionGalleryId}"` : '';
          return {
            status: 'warning',
            isBlinking: true,
            label: 'Selection reset requested',
            info: `Client has requested to reset their selections${gallerySuffix} to select again.`,
            actionLabel: 'Review Request',
            actionType: 'respondReset'
          };
        }

        if (activeGalleries.length > 0) {
          const summary = activeGalleries.map((g) => `${g.name}: ${g.selectedCount || 0}${g.selectionLimit ? `/${g.selectionLimit}` : ''}`).join(' · ');
          return {
            status: 'active',
            label: galleries.length > 1 ? `${activeGalleries.length} selection${activeGalleries.length === 1 ? '' : 's'} in progress` : 'Client selecting',
            info: summary ? `Selection is currently open. ${summary}.` : 'Selection is currently open. Waiting for client to submit selections.',
            actionLabel: 'Share Gallery Link',
            actionType: 'shareGallery'
          };
        }

        const hasActiveSelection = project?.collections?.some(c => c.selectionGallery === true || c.status === 'active');
        if (hasActiveSelection) {
          return {
            status: 'active',
            label: 'Client selecting',
            info: 'Selection is currently open. Waiting for client to submit selections.',
            actionLabel: 'Share Gallery Link',
            actionType: 'shareGallery'
          };
        }

        return {
          status: 'pending',
          label: 'Not started',
          info: 'Create a Selection Gallery to allow clients to select photos with limits and categories.',
          actionLabel: 'Enable Selection',
          actionType: 'viewGalleries'
        };
      }
      case 'Design': {
        const hasDesignedCollection = project?.collections?.some(c => c.sections && c.sections.length > 0);
        if (hasDesignedCollection) {
          return {
            status: 'completed',
            label: 'Gallery designed',
            info: 'At least one gallery collection has been custom designed with sections.',
            actionLabel: 'Customize Design',
            actionType: 'viewGalleries'
          };
        }

        if (project?.status === 'selected') {
          return {
            status: 'warning',
            label: 'Ready for layout design',
            info: 'Selection is completed. Customize the gallery layout design now.',
            actionLabel: 'Start Design',
            actionType: 'viewGalleries'
          };
        }

        return {
          status: 'pending',
          label: 'Pending design',
          info: 'Design can be customized once selection is complete or photos are uploaded.',
          actionLabel: 'Design Layout',
          actionType: 'viewGalleries'
        };
      }
      case 'Delivery': {
        const isCompleted = project?.status === 'completed' || project?.status === 'archived';
        if (isCompleted) {
          return {
            status: 'completed',
            label: project.status === 'archived' ? 'Project archived' : 'Delivered to client',
            info: project.status === 'archived' ? 'Project has been delivered and archived.' : 'Project is marked as completed.',
            actionLabel: 'Manage Delivery',
            actionType: 'shareGallery'
          };
        }

        const hasDesignedCollection = project?.collections?.some(c => c.sections && c.sections.length > 0);
        const isSelected = project?.status === 'selected';
        if (isSelected && hasDesignedCollection) {
          return {
            status: 'warning',
            label: 'Ready for final delivery',
            info: 'Selection and layout design are completed. Deliver the final gallery to the client.',
            actionLabel: 'Deliver Gallery',
            actionType: 'shareGallery'
          };
        }

        return {
          status: 'pending',
          label: 'Pending delivery',
          info: 'Delivery will be enabled after selection and design phases.',
          actionLabel: 'Deliver Gallery',
          actionType: 'shareGallery'
        };
      }
      case 'Payment': {
        const totalPayments = project?.payments?.reduce((acc, p) => acc + (p?.amount || 0), 0) || 0;
        const budgetAmount = project?.budgets?.amount || 0;

        if (!project?.budgets) {
          return {
            status: 'pending',
            label: 'Budget not set',
            info: 'Set a budget to start tracking payments.',
            actionLabel: 'Set Budget',
            actionType: 'addBudget'
          };
        }

        const balance = budgetAmount - totalPayments;
        if (balance <= 0) {
          return {
            status: 'completed',
            label: 'Fully paid',
            info: `Cleared! Total payments received: ₹ ${totalPayments / 1000} K.`,
            actionLabel: 'View Payments',
            actionType: 'viewFinancials'
          };
        }

        return {
          status: 'warning',
          label: `₹ ${balance / 1000} K pending`,
          info: `Paid: ₹ ${totalPayments / 1000} K of ₹ ${budgetAmount / 1000} K budget.`,
          actionLabel: totalPayments > 0 ? 'Record Payment' : 'Record Initial Payment',
          actionType: 'addPayment'
        };
      }
      default:
        return { status: 'pending', label: 'Pending' };
    }
  };

  // Swipe the open status card to move through the workflow stages.
  const handleCardPointerDown = (event) => {
    // This interaction is intentionally touch-only; mouse users keep the
    // existing click-to-open workflow without swipe navigation.
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    swipeStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const handleCardPointerUp = (event) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;

    const deltaX = event.clientX - start.x;
    const deltaY = event.clientY - start.y;
    if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY) * 1.2) return;

    const stages = [...STAGES, 'Payment'];
    const currentIndex = stages.indexOf(activeDetailsStage);
    const nextIndex = Math.min(stages.length - 1, Math.max(0, currentIndex + (deltaX < 0 ? 1 : -1)));
    if (nextIndex === currentIndex) return;

    setSwipeDirection(deltaX < 0 ? 'left' : 'right');
    setActiveDetailsStage(stages[nextIndex]);
  };

  const handleAction = (actionType) => {
    switch (actionType) {
      case 'activate': {
        const statusSelect = document.querySelector('.project-status select');
        if (statusSelect) {
          statusSelect.focus();
          statusSelect.style.outline = '2px solid #21ade4';
          setTimeout(() => { statusSelect.style.outline = ''; }, 2000);
        }
        break;
      }
      case 'viewGalleries':
        if (setView) setView('abstract');
        if (setActiveTab) setActiveTab('galleries');
        break;
      case 'viewShoots':
        if (setView) setView('dashboard');
        if (setActiveTab) setActiveTab('shoots');
        break;
      case 'viewFinancials':
        if (setView) setView('dashboard');
        if (setActiveTab) setActiveTab('financials');
        break;
      case 'addEvent':
        dispatch(openModal('addEvent'));
        break;
      case 'assignCrew':
        if (setView) setView('dashboard');
        if (setActiveTab) setActiveTab('shoots');
        // Let's trigger a modal after a small layout transition delay
        setTimeout(() => {
          dispatch(openModal('addCrew'));
        }, 100);
        break;
      case 'uploadPhotos':
        if (setView) setView('abstract');
        if (project?.collections?.length === 0) {
          dispatch(openModal('createCollection'));
        }
        break;
      case 'shareGallery':
        dispatch(openModal('shareGallery'));
        break;
      case 'addBudget':
        dispatch(openModal('addBudget'));
        break;
      case 'addPayment':
        dispatch(openModal('addPayment'));
        break;
      case 'viewSelections':
        if (setView) setView('abstract');
        break;
      case 'respondReset': {
        const requestItem = document.querySelector('.selection-requests-list');
        if (requestItem) {
          requestItem.scrollIntoView({ behavior: 'smooth' });
          requestItem.style.boxShadow = '0 0 15px rgba(33, 173, 228, 0.5)';
          setTimeout(() => { requestItem.style.boxShadow = ''; }, 2000);
        }
        break;
      }
      default:
        break;
    }
    setActiveDetailsStage(null);
  };

  // Keep the selected stage visible and centered on touch-oriented devices.
  const centerTabOnMobile = (stage) => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    if (!window.matchMedia('(hover: none) and (pointer: coarse)').matches) return;

    const container = scrollContainerRef.current;
    const tab = stageTabRefs.current[stage];
    if (!container || !tab) return;

    const containerRect = container.getBoundingClientRect();
    const tabRect = tab.getBoundingClientRect();
    const targetLeft = container.scrollLeft
      + (tabRect.left - containerRect.left)
      - (container.clientWidth - tabRect.width) / 2;
    const maxScrollLeft = Math.max(0, container.scrollWidth - container.clientWidth);

    container.scrollTo({
      left: Math.min(Math.max(targetLeft, 0), maxScrollLeft),
      behavior: 'smooth',
    });
  };

  const renderTab = (stage) => {
    const stageDetails = getStageDetails(stage);
    const isTabActive = currentView === 'dashboard'
      ? (stage === 'Crew' || stage === 'Shoot') && activeTab === 'shoots'
      : currentView === 'abstract' && (stage !== 'Crew' && stage !== 'Shoot' && stage !== 'Payment');

    const handleTabClick = (e) => {
      e.stopPropagation();
      centerTabOnMobile(stage);
      setActiveDetailsStage(activeDetailsStage === stage ? null : stage);
    };

    return (
      <div 
        key={stage} 
        ref={(el) => { stageTabRefs.current[stage] = el; }}
        className={`pipeline-tab ${isTabActive ? 'active' : ''} ${activeDetailsStage === stage ? 'details-open' : ''}`}
        onClick={handleTabClick}
      >
        <div className={`led-indicator ${stageDetails.status} ${stageDetails.isBlinking ? 'led-blink' : ''}`} />
        <span className="tab-name">{stage}</span>
      </div>
    );
  };

  return (
    <div className="status-pipeline-container" ref={containerRef}>
      <div
        className={`status-pipeline-scroll-shell${overflowShadows.left ? ' has-overflow-left' : ''}${overflowShadows.right ? ' has-overflow-right' : ''}`}
      >
        <div className="status-pipeline-wrapper" ref={scrollContainerRef}>
          <div className="status-pipeline">
            {STAGES.map(renderTab)}
          </div>
          {renderTab('Payment')}
        </div>
      </div>

      {activeDetailsStage && (() => {
        const details = getStageDetails(activeDetailsStage);
        return (
          <div
            key={activeDetailsStage}
            className={`pipeline-stage-details-card glass-card ${swipeDirection ? `swipe-${swipeDirection}` : 'fade-in'}`}
            role="group"
            aria-label={`${activeDetailsStage} status details.`}
            onPointerDown={handleCardPointerDown}
            onPointerUp={handleCardPointerUp}
            onPointerCancel={() => { swipeStartRef.current = null; }}
          >
            <div className="card-header">
              <h4>{activeDetailsStage} Stage</h4>
              <span className={`status-badge ${details.status}`}>
                {details.status}
              </span>
            </div>
            <p className="stage-label">{details.label}</p>
            <p className="stage-info">{details.info}</p>
            {details.actionLabel && (
              <button 
                className="button primary small outline" 
                onClick={(e) => {
                  e.stopPropagation();
                  handleAction(details.actionType);
                }}
              >
                {details.actionLabel}
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
};

export default StatusPipeline;
