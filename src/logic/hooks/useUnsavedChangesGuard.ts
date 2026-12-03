import { useCallback, useEffect, useRef } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';

export interface UseUnsavedChangesGuardOptions {
  isDirty: boolean;
  title?: string;
  message?: string;
  onSave: () => Promise<boolean>;
  onDiscard: () => void;
}

/**
 * Unified unsaved-changes guard wiring:
 * - window.xeenapsIsDirty & window.xeenapsConfirmLeaveIfDirty (consumed by Sidebar / Layout links)
 * - window beforeunload warning on tab close / refresh
 * - capture-phase popstate interception for browser back/forward
 */
export function useUnsavedChangesGuard({
  isDirty,
  title = 'Unsaved Changes',
  message = 'You have unsaved changes in this workspace. Save them before leaving?',
  onSave,
  onDiscard,
}: UseUnsavedChangesGuardOptions) {
  const navigate = useNavigate();
  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const popRevertStateRef = useRef<{
    ignoreNext: boolean;
    timer: number | null;
  }>({ ignoreNext: false, timer: null });

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    if (!isDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title,
      text: message,
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await onSave();
      if (!saved) return false;
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      return true;
    }

    if (res.isDenied) {
      onDiscard();
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      return true;
    }

    return false;
  }, [title, message, onSave, onDiscard]);

  useEffect(() => {
    (window as any).xeenapsIsDirty = isDirty;
    (window as any).xeenapsConfirmLeaveIfDirty = isDirty ? confirmLeaveIfDirty : null;

    if (!isDirty) {
      return () => {
        (window as any).xeenapsIsDirty = false;
        (window as any).xeenapsConfirmLeaveIfDirty = null;
      };
    }

    const lockedIdx: number | null =
      typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
    const lockedHref = window.location.href;
    const lockedHistoryState = window.history.state;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    const handlePopStateCapture = (e: PopStateEvent) => {
      if (popRevertStateRef.current.ignoreNext) {
        popRevertStateRef.current.ignoreNext = false;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
          popRevertStateRef.current.timer = null;
        }
        e.stopImmediatePropagation();
        return;
      }

      if (!(window as any).xeenapsIsDirty) return;

      e.stopImmediatePropagation();

      const nextIdx: number | null =
        typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
      const targetHref = window.location.href;
      const delta = lockedIdx !== null && nextIdx !== null ? nextIdx - lockedIdx : 0;

      if (delta !== 0) {
        popRevertStateRef.current.ignoreNext = true;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
        }
        popRevertStateRef.current.timer = window.setTimeout(() => {
          popRevertStateRef.current.ignoreNext = false;
          popRevertStateRef.current.timer = null;
        }, 500);
        window.history.go(-delta);
      } else if (window.location.href !== lockedHref) {
        window.history.replaceState(lockedHistoryState, '', lockedHref);
      }

      void confirmLeaveIfDirty().then((ok) => {
        if (!ok) return;
        (window as any).xeenapsIsDirty = false;
        if (delta !== 0) {
          window.history.go(delta);
        } else if (targetHref !== lockedHref) {
          const hashIdx = targetHref.indexOf('#');
          const nextRoute = hashIdx >= 0 ? targetHref.slice(hashIdx + 1) : '/';
          navigate(nextRoute || '/');
        }
      });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopStateCapture, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopStateCapture, true);
      if (popRevertStateRef.current.timer !== null) {
        window.clearTimeout(popRevertStateRef.current.timer);
        popRevertStateRef.current.timer = null;
      }
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
    };
  }, [isDirty, confirmLeaveIfDirty, navigate]);

  return { confirmLeaveIfDirty };
}

export default useUnsavedChangesGuard;
