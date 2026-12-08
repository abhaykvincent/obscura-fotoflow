import { useEffect } from 'react';

// Marker used to identify the history entry we add while an upload is running.
const UPLOAD_GUARD_STATE_KEY = '__ffUploadGuard';

/**
 * Prevents accidental navigation away from the page while an upload is active.
 *
 * Two layers of protection are applied:
 *
 * 1. `beforeunload` — the browser's native "Leave site?" confirmation, which
 *    covers tab/window close, refresh, and navigations that unload the page.
 * 2. A history sentinel + `popstate` listener — keeps the user on the current
 *    page when they press the browser Back (or Forward) button. Without this,
 *    a full page unload could silently cancel in-flight uploads.
 *
 * The guard is intentionally scoped to an active upload (`isActive`). When the
 * upload completes, fails, or the owning component unmounts, all listeners are
 * removed and the sentinel history entry is popped so normal navigation resumes.
 *
 * @param {boolean} isActive - True while an upload session is in progress.
 */
const useUploadNavigationGuard = (isActive) => {
    // Layer 1: Native unload confirmation.
    useEffect(() => {
        if (!isActive || typeof window === 'undefined') return undefined;

        const handleBeforeUnload = (event) => {
            event.preventDefault();
            // Legacy browsers require returnValue to be set for the prompt.
            event.returnValue = '';
            return '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isActive]);

    // Layer 2: In-app browser Back/Forward guard.
    useEffect(() => {
        if (!isActive || typeof window === 'undefined' || !window.history) return undefined;

        let sentinelActive = false;

        try {
            window.history.pushState(
                { ...(window.history.state || {}), [UPLOAD_GUARD_STATE_KEY]: true },
                '',
                window.location.href
            );
            sentinelActive = true;
        } catch {
            // pushState can throw in sandboxed/iframe contexts; beforeunload still protects us.
            sentinelActive = false;
        }

        const handlePopState = () => {
            if (!sentinelActive) return;
            // The user tried to navigate away. Re-add the sentinel so they stay
            // on the upload page while the transfer is still in progress.
            window.history.pushState(
                { ...(window.history.state || {}), [UPLOAD_GUARD_STATE_KEY]: true },
                '',
                window.location.href
            );
        };

        window.addEventListener('popstate', handlePopState);

        return () => {
            window.removeEventListener('popstate', handlePopState);

            // Remove the sentinel entry we added so the Back button behaves
            // normally again once the upload is over.
            if (sentinelActive && window.history.state && window.history.state[UPLOAD_GUARD_STATE_KEY]) {
                window.history.back();
            }
        };
    }, [isActive]);
};

export const UPLOAD_GUARD_STATE = UPLOAD_GUARD_STATE_KEY;
export default useUploadNavigationGuard;
