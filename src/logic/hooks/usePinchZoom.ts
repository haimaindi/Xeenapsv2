import { useEffect, useRef } from 'react';

export interface UsePinchZoomOptions {
  viewportRef: React.RefObject<HTMLElement | null>;
  contentRef: React.RefObject<HTMLElement | null>;
  currentScale: number;
  minScale: number;
  maxScale: number;
  onCommitScale: (nextScale: number) => void;
  onPinchStart?: () => void;
  enabled?: boolean;
}

interface ActivePinchState {
  active: boolean;
  startDistance: number;
  startScale: number;
  targetScale: number;
  midViewportX: number;
  midViewportY: number;
  startScrollLeft: number;
  startScrollTop: number;
}

const getTouchDistance = (t1: Touch, t2: Touch): number => {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
};

export const usePinchZoom = ({
  viewportRef,
  contentRef,
  currentScale,
  minScale,
  maxScale,
  onCommitScale,
  onPinchStart,
  enabled = true,
}: UsePinchZoomOptions) => {
  const scaleRef = useRef<number>(currentScale);
  scaleRef.current = currentScale;

  const minScaleRef = useRef<number>(minScale);
  minScaleRef.current = minScale;

  const maxScaleRef = useRef<number>(maxScale);
  maxScaleRef.current = maxScale;

  const onCommitScaleRef = useRef(onCommitScale);
  onCommitScaleRef.current = onCommitScale;

  const onPinchStartRef = useRef(onPinchStart);
  onPinchStartRef.current = onPinchStart;

  const enabledRef = useRef<boolean>(enabled);
  enabledRef.current = enabled;

  const isPinchingRef = useRef<boolean>(false);
  const justPinchedUntilRef = useRef<number>(0);

  const pinchRef = useRef<ActivePinchState>({
    active: false,
    startDistance: 0,
    startScale: 1,
    targetScale: 1,
    midViewportX: 0,
    midViewportY: 0,
    startScrollLeft: 0,
    startScrollTop: 0,
  });

  useEffect(() => {
    const viewportEl = viewportRef.current;
    if (!viewportEl) return;

    const resetContentTransform = () => {
      const contentEl = contentRef.current;
      if (!contentEl) return;
      contentEl.style.transform = '';
      contentEl.style.transformOrigin = '';
      contentEl.style.willChange = '';
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (!enabledRef.current) return;
      if (e.touches.length !== 2) return;

      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const distance = getTouchDistance(t1, t2);
      if (distance < 10) return;

      e.preventDefault();

      const viewportRect = viewportEl.getBoundingClientRect();
      const midClientX = (t1.clientX + t2.clientX) / 2;
      const midClientY = (t1.clientY + t2.clientY) / 2;

      const startScale = scaleRef.current;
      pinchRef.current = {
        active: true,
        startDistance: distance,
        startScale,
        targetScale: startScale,
        midViewportX: midClientX - viewportRect.left,
        midViewportY: midClientY - viewportRect.top,
        startScrollLeft: viewportEl.scrollLeft,
        startScrollTop: viewportEl.scrollTop,
      };

      isPinchingRef.current = true;
      onPinchStartRef.current?.();

      const contentEl = contentRef.current;
      if (contentEl) {
        const contentRect = contentEl.getBoundingClientRect();
        const originXPct =
          contentRect.width > 0
            ? Math.min(100, Math.max(0, ((midClientX - contentRect.left) / contentRect.width) * 100))
            : 50;
        const originYPct =
          contentRect.height > 0
            ? Math.min(100, Math.max(0, ((midClientY - contentRect.top) / contentRect.height) * 100))
            : 50;
        contentEl.style.transformOrigin = `${originXPct.toFixed(2)}% ${originYPct.toFixed(2)}%`;
        contentEl.style.willChange = 'transform';
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      const state = pinchRef.current;
      if (!enabledRef.current || !state.active) return;
      if (e.touches.length !== 2) return;

      e.preventDefault();

      const distance = getTouchDistance(e.touches[0], e.touches[1]);
      if (state.startDistance <= 0) return;

      const ratio = distance / state.startDistance;
      const rawScale = state.startScale * ratio;
      const clampedScale = Math.min(
        maxScaleRef.current,
        Math.max(minScaleRef.current, rawScale)
      );
      state.targetScale = clampedScale;

      const visualRatio = clampedScale / state.startScale;
      const contentEl = contentRef.current;
      if (contentEl) {
        contentEl.style.transform = `scale(${visualRatio.toFixed(4)})`;
      }
    };

    const finalizePinch = (e: TouchEvent) => {
      const state = pinchRef.current;
      if (!state.active) return;
      if (e.touches.length >= 2) return;

      resetContentTransform();
      state.active = false;
      isPinchingRef.current = false;
      justPinchedUntilRef.current = Date.now() + 360;

      const finalScale = Math.min(
        maxScaleRef.current,
        Math.max(minScaleRef.current, Number(state.targetScale.toFixed(2)))
      );

      if (Math.abs(finalScale - state.startScale) >= 0.02) {
        const scaleFactor = finalScale / state.startScale;
        const targetScrollLeft = Math.max(
          0,
          (state.startScrollLeft + state.midViewportX) * scaleFactor - state.midViewportX
        );
        const targetScrollTop = Math.max(
          0,
          (state.startScrollTop + state.midViewportY) * scaleFactor - state.midViewportY
        );

        onCommitScaleRef.current(finalScale);

        window.requestAnimationFrame(() => {
          viewportEl.scrollLeft = targetScrollLeft;
          viewportEl.scrollTop = targetScrollTop;
        });
      }
    };

    viewportEl.addEventListener('touchstart', handleTouchStart, { passive: false });
    viewportEl.addEventListener('touchmove', handleTouchMove, { passive: false });
    viewportEl.addEventListener('touchend', finalizePinch);
    viewportEl.addEventListener('touchcancel', finalizePinch);

    return () => {
      resetContentTransform();
      viewportEl.removeEventListener('touchstart', handleTouchStart);
      viewportEl.removeEventListener('touchmove', handleTouchMove);
      viewportEl.removeEventListener('touchend', finalizePinch);
      viewportEl.removeEventListener('touchcancel', finalizePinch);
    };
  }, [viewportRef, contentRef]);

  return {
    isPinchingRef,
    justPinchedUntilRef,
  };
};
