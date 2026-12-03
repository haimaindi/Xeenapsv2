import { useState, useEffect } from 'react';

export interface ViewportState {
  width: number;
  height: number;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isCompact: boolean;
  isMedium: boolean;
  isWide: boolean;
  isLandscape: boolean;
  isCoarsePointer: boolean;
  isSmallMobileLandscape: boolean;
}

const isEditableElementFocused = (): boolean => {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    active.isContentEditable
  );
};

const detectPhysicalLandscape = (width: number, height: number): boolean => {
  if (typeof window === 'undefined') return width > height;

  const orientationType = window.screen?.orientation?.type;
  if (typeof orientationType === 'string' && orientationType.length > 0) {
    if (orientationType.startsWith('landscape')) return true;
    if (orientationType.startsWith('portrait')) return false;
  }

  const legacyOrientation = (window as Window & { orientation?: number }).orientation;
  if (typeof legacyOrientation === 'number') {
    return Math.abs(legacyOrientation) === 90;
  }

  if (typeof window.matchMedia === 'function') {
    const mediaLandscape = window.matchMedia('(orientation: landscape)').matches;
    if (!mediaLandscape) return false;
    // Guard against virtual keyboard shrinking height while physically portrait
    if (isEditableElementFocused() && width < 520) {
      return false;
    }
    return true;
  }

  return width > height;
};

const detectCoarsePointer = (): boolean => {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(pointer: coarse)').matches;
};

const getViewportState = (): ViewportState => {
  if (typeof window === 'undefined') {
    return {
      width: 1200,
      height: 800,
      isMobile: false,
      isTablet: false,
      isDesktop: true,
      isCompact: false,
      isMedium: false,
      isWide: true,
      isLandscape: true,
      isCoarsePointer: false,
      isSmallMobileLandscape: false,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;
  const isDesktop = width >= 1024;
  const isLandscape = detectPhysicalLandscape(width, height);
  const isCoarsePointer = detectCoarsePointer();

  // Target small touch phones in physical landscape only (leave iPads/tablets >= 600px short edge & desktop mouse windows untouched)
  const isSmallMobileLandscape =
    isCoarsePointer &&
    isLandscape &&
    width > height &&
    height < 540 &&
    width < 1060;

  return {
    width,
    height,
    isMobile,
    isTablet,
    isDesktop,
    isCompact: isMobile,
    isMedium: isTablet,
    isWide: isDesktop,
    isLandscape,
    isCoarsePointer,
    isSmallMobileLandscape,
  };
};

/**
 * Reusable Viewport Hook for Adaptive Desktop/Tablet/Mobile Rendering.
 * Efficiently tracks window resize and screen orientation events with debouncing and passive listeners.
 */
export function useViewport(): ViewportState {
  const [viewport, setViewport] = useState<ViewportState>(getViewportState);

  useEffect(() => {
    let timeoutId: number | null = null;

    const syncNow = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
        timeoutId = null;
      }
      setViewport(getViewportState());
    };

    const handleResize = () => {
      if (timeoutId) {
        window.clearTimeout(timeoutId);
      }
      timeoutId = window.setTimeout(() => {
        setViewport(getViewportState());
      }, 50);
    };

    const screenOrientation = window.screen?.orientation;
    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', syncNow, { passive: true });
    screenOrientation?.addEventListener?.('change', syncNow);

    return () => {
      if (timeoutId) window.clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', syncNow);
      screenOrientation?.removeEventListener?.('change', syncNow);
    };
  }, []);

  return viewport;
}
