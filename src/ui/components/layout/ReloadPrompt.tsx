import React, { useEffect, useRef } from 'react';
import {
  ensureDevicePushSubscriptionSynced,
  hasPromptedPwaPushPermission,
  isPushSupportedInBrowser,
  isStandalonePwa,
  registerPwaServiceWorker,
  requestPwaPushPermissionOnFirstLaunch,
} from '@logic/services/pushNotificationService';

interface ReloadPromptProps {
  isAuthenticated?: boolean;
}

/**
 * PWA Lifecycle, Viewport Zoom Lock & Push Worker Coordinator
 * - Registers /sw.js immediately
 * - Locks pinch-to-zoom & browser zoom gestures on mobile/tablet & installed PWAs
 * - Requests push notification access on first PWA install / standalone launch
 * - Silently registers device PushSubscription once authenticated
 */
export const ReloadPrompt: React.FC<ReloadPromptProps> = ({ isAuthenticated = false }) => {
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  // 1. Lock browser pinch / gesture / wheel zoom on installed PWAs & mobile/tablet viewports
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const isCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const isStandalone = isStandalonePwa();
    const shouldLockTouchZoom = isStandalone || isCoarsePointer || window.innerWidth < 1024;

    const preventDefault = (event: Event) => {
      event.preventDefault();
    };

    const handleMultiTouch = (event: TouchEvent) => {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    };

    const handleWheelZoom = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
    };

    if (shouldLockTouchZoom) {
      document.addEventListener('gesturestart', preventDefault, { passive: false });
      document.addEventListener('gesturechange', preventDefault, { passive: false });
      document.addEventListener('gestureend', preventDefault, { passive: false });
      document.addEventListener('touchstart', handleMultiTouch, { passive: false });
      document.addEventListener('touchmove', handleMultiTouch, { passive: false });
    }

    if (isStandalone) {
      window.addEventListener('wheel', handleWheelZoom, { passive: false });
    }

    return () => {
      if (shouldLockTouchZoom) {
        document.removeEventListener('gesturestart', preventDefault);
        document.removeEventListener('gesturechange', preventDefault);
        document.removeEventListener('gestureend', preventDefault);
        document.removeEventListener('touchstart', handleMultiTouch);
        document.removeEventListener('touchmove', handleMultiTouch);
      }
      if (isStandalone) {
        window.removeEventListener('wheel', handleWheelZoom);
      }
    };
  }, []);

  // 1b. Best-effort OS-level portrait lock for installed small-screen mobile PWAs (Android WebAPK)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (!isStandalonePwa()) return;

    const isCoarsePointer =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;
    const shortestScreenEdge = Math.min(window.screen.width, window.screen.height);
    const shortestViewportEdge = Math.min(window.innerWidth, window.innerHeight);

    if (!isCoarsePointer || (shortestScreenEdge >= 540 && shortestViewportEdge >= 540)) {
      return;
    }

    const attemptPortraitLock = () => {
      try {
        const orientationApi = window.screen?.orientation as
          | (ScreenOrientation & { lock?: (orientation: string) => Promise<void> })
          | undefined;
        if (orientationApi && typeof orientationApi.lock === 'function') {
          void orientationApi.lock('portrait-primary').catch(() => {});
        }
      } catch {
        // Silently ignore on unsupported platforms (e.g., iOS Safari or non-fullscreen contexts)
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        attemptPortraitLock();
      }
    };

    attemptPortraitLock();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // 2. Register Service Worker & request notification permission on first PWA install / launch
  useEffect(() => {
    if (typeof window === 'undefined') return;

    let gestureCleanup: (() => void) | null = null;

    const clearGestureFallback = () => {
      if (gestureCleanup) {
        gestureCleanup();
        gestureCleanup = null;
      }
    };

    const attachGestureFallback = () => {
      clearGestureFallback();
      const onFirstGesture = () => {
        clearGestureFallback();
        void requestPwaPushPermissionOnFirstLaunch().then((perm) => {
          if (perm === 'granted' && isAuthenticatedRef.current) {
            void ensureDevicePushSubscriptionSynced();
          }
        });
      };
      window.addEventListener('pointerdown', onFirstGesture, { capture: true, once: true });
      window.addEventListener('keydown', onFirstGesture, { capture: true, once: true });
      gestureCleanup = () => {
        window.removeEventListener('pointerdown', onFirstGesture, { capture: true });
        window.removeEventListener('keydown', onFirstGesture, { capture: true });
      };
    };

    const triggerFirstPwaPushPrompt = async () => {
      await registerPwaServiceWorker();

      if (window.self !== window.top || !isPushSupportedInBrowser()) {
        return;
      }

      if (Notification.permission === 'granted') {
        if (isAuthenticatedRef.current) {
          void ensureDevicePushSubscriptionSynced();
        }
        return;
      }

      if (Notification.permission === 'default' && !hasPromptedPwaPushPermission()) {
        const result = await requestPwaPushPermissionOnFirstLaunch();
        if (result === 'granted' && isAuthenticatedRef.current) {
          void ensureDevicePushSubscriptionSynced();
        } else if (result === 'default') {
          // Browsers requiring user activation (e.g. iOS Safari Home Screen PWA)
          attachGestureFallback();
        }
      }
    };

    void registerPwaServiceWorker();

    if (isStandalonePwa()) {
      void triggerFirstPwaPushPrompt();
    }

    const handleAppInstalled = () => {
      void triggerFirstPwaPushPrompt();
    };

    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      clearGestureFallback();
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // 3. Once user is authenticated and permission is granted, ensure device subscription is saved
  useEffect(() => {
    if (!isAuthenticated) return;
    if (typeof window === 'undefined' || window.self !== window.top) return;
    if (!isPushSupportedInBrowser()) return;

    if (Notification.permission === 'granted') {
      void ensureDevicePushSubscriptionSynced();
    }
  }, [isAuthenticated]);

  return null;
};

export default ReloadPrompt;
