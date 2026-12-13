import { renderHook, act } from '@testing-library/react';
import useUploadNavigationGuard, { UPLOAD_GUARD_STATE } from './useUploadNavigationGuard';

describe('useUploadNavigationGuard', () => {
    let pushStateSpy;
    let backSpy;

    beforeEach(() => {
        pushStateSpy = jest.spyOn(window.history, 'pushState');
        // Prevent the cleanup `history.back()` from actually navigating jsdom.
        backSpy = jest.spyOn(window.history, 'back').mockImplementation(() => {});
    });

    afterEach(() => {
        pushStateSpy.mockRestore();
        backSpy.mockRestore();
        window.history.replaceState(null, '', '/');
    });

    test('does nothing while no upload is active', () => {
        renderHook(() => useUploadNavigationGuard(false));

        expect(pushStateSpy).not.toHaveBeenCalled();
        expect(backSpy).not.toHaveBeenCalled();
    });

    test('registers unload and back guards while an upload is active', () => {
        const addSpy = jest.spyOn(window, 'addEventListener');

        renderHook(() => useUploadNavigationGuard(true));

        expect(addSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));
        expect(addSpy).toHaveBeenCalledWith('popstate', expect.any(Function));

        addSpy.mockRestore();
    });

    test('prompts the browser before unloading the page', () => {
        renderHook(() => useUploadNavigationGuard(true));

        const event = new Event('beforeunload', { cancelable: true });
        window.dispatchEvent(event);

        expect(event.defaultPrevented).toBe(true);
    });

    test('pushes a sentinel history entry that blocks browser Back', () => {
        renderHook(() => useUploadNavigationGuard(true));

        expect(pushStateSpy).toHaveBeenCalledTimes(1);
        expect(pushStateSpy.mock.calls[0][0][UPLOAD_GUARD_STATE]).toBe(true);

        // Simulate the user pressing Back: a popstate fires, the guard re-adds
        // the sentinel so the user stays on the upload page.
        act(() => {
            window.dispatchEvent(new PopStateEvent('popstate'));
        });

        expect(pushStateSpy).toHaveBeenCalledTimes(2);
        expect(pushStateSpy.mock.calls[1][0][UPLOAD_GUARD_STATE]).toBe(true);
    });

    test('removes the guards and sentinel once the upload finishes', () => {
        const removeSpy = jest.spyOn(window, 'removeEventListener');

        const { rerender } = renderHook(
            ({ active }) => useUploadNavigationGuard(active),
            { initialProps: { active: true } }
        );

        expect(window.history.state[UPLOAD_GUARD_STATE]).toBe(true);

        rerender({ active: false });

        expect(removeSpy).toHaveBeenCalledWith('beforeunload', expect.any(Function));
        expect(removeSpy).toHaveBeenCalledWith('popstate', expect.any(Function));
        expect(backSpy).toHaveBeenCalled();

        removeSpy.mockRestore();
    });
});
