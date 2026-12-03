import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowPathIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { TourPlacement } from '@logic/types';
import { StandardButton } from '@ui/components/common/ButtonComponents';

interface PixelRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface ViewportMetrics {
  width: number;
  height: number;
  rootFontSize: number;
}

interface RemRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const getViewportMetrics = (): ViewportMetrics => {
  if (typeof window === 'undefined') {
    return { width: 1200, height: 800, rootFontSize: 16 };
  }
  const vv = window.visualViewport;
  const width = vv ? vv.width : window.innerWidth;
  const height = vv ? vv.height : window.innerHeight;
  const rootFontSize =
    parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
  return { width, height, rootFontSize };
};

const rectIntersectionArea = (a: RemRect, b: RemRect): number => {
  const xOverlap = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
};

export const GuidedTourOverlay: React.FC = () => {
  const {
    activeTour,
    currentStepIndex,
    nextStep,
    prevStep,
    replayStep,
    skipTour,
    finishTour,
  } = useGuidedTour();

  const maskId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const [targetRect, setTargetRect] = useState<PixelRect | null>(null);
  const [viewport, setViewport] = useState<ViewportMetrics>(getViewportMetrics);
  const [measuredCardHeightRem, setMeasuredCardHeightRem] = useState<number>(15);
  const [dragOffsetRem, setDragOffsetRem] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragSessionRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    rootFontSize: number;
  } | null>(null);

  const currentStep = activeTour ? activeTour.steps[currentStepIndex] : null;
  const totalSteps = activeTour ? activeTour.steps.length : 0;
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex >= totalSteps - 1;

  // Reset manual drag offset whenever the active step changes
  useEffect(() => {
    setDragOffsetRem({ x: 0, y: 0 });
  }, [activeTour?.tourId, currentStepIndex]);

  // Measure actual card height so vertical bounds & collision math are accurate
  useEffect(() => {
    const el = cardRef.current;
    if (!el || !activeTour) return;

    const updateHeight = () => {
      const rem = getViewportMetrics().rootFontSize || 16;
      const h = el.getBoundingClientRect().height;
      if (h > 0) {
        setMeasuredCardHeightRem(Math.max(10, Math.min(34, h / rem)));
      }
    };

    updateHeight();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateHeight);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [activeTour, currentStepIndex, viewport.width]);

  const measureTarget = useCallback(() => {
    setViewport(getViewportMetrics());
    // Only skip target lookup when step genuinely has no targetSelector
    if (!currentStep || !currentStep.targetSelector) {
      setTargetRect(null);
      return;
    }

    const el = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
    if (!el) {
      setTargetRect(null);
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setTargetRect(null);
      return;
    }

    setTargetRect({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
    });
  }, [currentStep]);

  // Scroll target safely into view when step changes, then keep tracking geometry (including async portals/lazy views)
  useEffect(() => {
    if (!activeTour || !currentStep) {
      setTargetRect(null);
      return;
    }

    let rafId = 0;
    const settleTimers: number[] = [];
    let resizeObserver: ResizeObserver | null = null;
    let mutationObserver: MutationObserver | null = null;
    let observedEl: HTMLElement | null = null;
    let hasScrolledForStep = false;

    const bindAndMeasure = () => {
      if (currentStep.targetSelector) {
        const nextEl = document.querySelector(currentStep.targetSelector) as HTMLElement | null;
        if (nextEl && nextEl !== observedEl) {
          resizeObserver?.disconnect();
          observedEl = nextEl;
          if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(scheduleMeasure);
            resizeObserver.observe(nextEl);
          }
          if (!hasScrolledForStep && currentStep.placement !== 'center') {
            const initialRect = nextEl.getBoundingClientRect();
            if (initialRect.width > 0 || initialRect.height > 0) {
              const isTallTarget = initialRect.height > window.innerHeight * 0.45;
              nextEl.scrollIntoView({
                behavior: 'smooth',
                block: isTallTarget ? 'start' : 'center',
                inline: 'nearest',
              });
              hasScrolledForStep = true;
            }
          }
        }
      }
      measureTarget();
    };

    const scheduleMeasure = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(bindAndMeasure);
    };

    scheduleMeasure();
    [80, 240, 520].forEach((delay) => {
      settleTimers.push(window.setTimeout(scheduleMeasure, delay));
    });

    if (currentStep.targetSelector && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(scheduleMeasure);
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('scroll', scheduleMeasure, { capture: true, passive: true });
    window.visualViewport?.addEventListener('resize', scheduleMeasure);
    window.visualViewport?.addEventListener('scroll', scheduleMeasure);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      settleTimers.forEach((id) => window.clearTimeout(id));
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('resize', scheduleMeasure);
      window.removeEventListener('scroll', scheduleMeasure, true);
      window.visualViewport?.removeEventListener('resize', scheduleMeasure);
      window.visualViewport?.removeEventListener('scroll', scheduleMeasure);
    };
  }, [activeTour, currentStep, measureTarget]);

  // Keyboard navigation (Escape never closes an active tour; only X or Finish exits)
  useEffect(() => {
    if (!activeTour) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' && !isLastStep) {
        e.preventDefault();
        void nextStep();
      } else if (e.key === 'ArrowLeft' && !isFirstStep) {
        e.preventDefault();
        void prevStep();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTour, isFirstStep, isLastStep, nextStep, prevStep]);

  const layoutComputation = useMemo(() => {
    const rem = viewport.rootFontSize || 16;
    const widthRem = viewport.width / rem;
    const heightRem = viewport.height / rem;

    // Responsive Window Size Classes per RESPONSIVEUI:
    // Compact (< 37.5rem) or Short-Height Landscape (< 30rem) uses Docked Sheet mode
    const isDockedSheetMode = widthRem < 37.5 || heightRem < 30;

    // Spotlight padding in rem (0.5rem)
    const padPx = 0.5 * rem;
    const spot = targetRect
      ? {
          x: Math.max(0, targetRect.left - padPx),
          y: Math.max(0, targetRect.top - padPx),
          w: Math.min(viewport.width, targetRect.width + padPx * 2),
          h: Math.min(viewport.height, targetRect.height + padPx * 2),
        }
      : null;

    const spotRem: RemRect | null = spot
      ? {
          top: spot.y / rem,
          left: spot.x / rem,
          width: spot.w / rem,
          height: spot.h / rem,
        }
      : null;

    // In Docked Sheet mode, always dock farthest away from the target spotlight
    let dockPosition: 'bottom' | 'top' | 'center' = 'bottom';
    if (!spotRem) {
      dockPosition = currentStep?.targetSelector ? 'bottom' : 'center';
    } else {
      const spaceTop = spotRem.top;
      const spaceBottom = heightRem - (spotRem.top + spotRem.height);
      if (spotRem.top < heightRem * 0.25 && spotRem.height > heightRem * 0.55) {
        dockPosition = 'bottom';
      } else {
        dockPosition = spaceTop > spaceBottom + 2 ? 'top' : 'bottom';
      }
    }

    let floatingStyle: React.CSSProperties | null = null;
    let resolvedCardWidthRem = Math.min(25, Math.max(18, widthRem - 2));

    if (!isDockedSheetMode && currentStep?.targetSelector && !spotRem) {
      const marginRem = 1;
      const estH = Math.min(heightRem - marginRem * 2, measuredCardHeightRem || 15);
      const pendingW = Math.min(19.5, Math.max(16, widthRem - 2));
      const finalTop = Math.max(marginRem, Math.min(heightRem - estH - marginRem, heightRem - estH - marginRem + dragOffsetRem.y));
      const finalLeft = Math.max(marginRem, Math.min(widthRem - pendingW - marginRem, widthRem - pendingW - marginRem + dragOffsetRem.x));
      resolvedCardWidthRem = pendingW;
      floatingStyle = {
        top: `${finalTop.toFixed(3)}rem`,
        left: `${finalLeft.toFixed(3)}rem`,
        width: `${pendingW.toFixed(3)}rem`,
      };
    }

    if (!isDockedSheetMode && spotRem && currentStep?.targetSelector) {
      const gapRem = 0.875;
      const marginRem = 1;
      const estH = Math.min(heightRem - marginRem * 2, measuredCardHeightRem || 15);
      const standardWidth = Math.min(24.5, Math.max(18, widthRem - 2));
      const compactSideWidth = Math.min(20, Math.max(17.5, widthRem - 2));
      const slimSideWidth = Math.min(17.5, Math.max(15.5, widthRem - 2));

      const sTop = spotRem.top;
      const sLeft = spotRem.left;
      const sRight = spotRem.left + spotRem.width;
      const sBottom = spotRem.top + spotRem.height;
      const sW = spotRem.width;
      const sH = spotRem.height;

      const preferred: TourPlacement = currentStep.placement || 'bottom';
      const directionOrder: Exclude<TourPlacement, 'center'>[] = (
        [
          preferred !== 'center' ? preferred : 'right',
          'right',
          'left',
          'bottom',
          'top',
        ].filter((v, idx, arr) => arr.indexOf(v) === idx) as Exclude<TourPlacement, 'center'>[]
      );

      interface PositionedCandidate {
        dir: string;
        rect: RemRect;
      }

      const buildOutsideCandidate = (
        dir: Exclude<TourPlacement, 'center'>,
        w: number
      ): PositionedCandidate | null => {
        if (dir === 'bottom') {
          const top = sBottom + gapRem;
          if (top + estH > heightRem - marginRem) return null;
          const left = Math.max(
            marginRem,
            Math.min(widthRem - w - marginRem, sLeft + sW / 2 - w / 2)
          );
          return { dir, rect: { top, left, width: w, height: estH } };
        }
        if (dir === 'top') {
          const top = sTop - estH - gapRem;
          if (top < marginRem) return null;
          const left = Math.max(
            marginRem,
            Math.min(widthRem - w - marginRem, sLeft + sW / 2 - w / 2)
          );
          return { dir, rect: { top, left, width: w, height: estH } };
        }
        if (dir === 'right') {
          const left = sRight + gapRem;
          if (left + w > widthRem - marginRem) return null;
          const top = Math.max(
            marginRem,
            Math.min(heightRem - estH - marginRem, sTop + sH / 2 - estH / 2)
          );
          return { dir, rect: { top, left, width: w, height: estH } };
        }
        // left
        const left = sLeft - w - gapRem;
        if (left < marginRem) return null;
        const top = Math.max(
          marginRem,
          Math.min(heightRem - estH - marginRem, sTop + sH / 2 - estH / 2)
        );
        return { dir, rect: { top, left, width: w, height: estH } };
      };

      // 1. Try strictly non-overlapping side/top/bottom positions (standard -> compact -> slim side width)
      let chosen: PositionedCandidate | null = null;
      for (const candidateW of [standardWidth, compactSideWidth, slimSideWidth]) {
        for (const dir of directionOrder) {
          const candidate = buildOutsideCandidate(dir, candidateW);
          if (candidate && rectIntersectionArea(candidate.rect, spotRem) <= 0.01) {
            chosen = candidate;
            break;
          }
        }
        if (chosen) break;
      }

      // 2. For full-height/full-width workspaces (e.g. Detail tabs, PDF viewer, CBT mode),
      // pick an unobstructed/minimal-overlap perimeter corner instead of covering center!
      if (!chosen) {
        const cornerW = Math.min(19.5, Math.max(16, widthRem - 2));
        const maxTop = Math.max(marginRem, heightRem - estH - marginRem);
        const maxLeft = Math.max(marginRem, widthRem - cornerW - marginRem);

        // Focal inner 64% of spot (never cover the visual core of what is being taught)
        const focalSpot: RemRect = {
          top: spotRem.top + spotRem.height * 0.18,
          left: spotRem.left + spotRem.width * 0.18,
          width: spotRem.width * 0.64,
          height: spotRem.height * 0.64,
        };

        const cornerOrder: { key: string; top: number; left: number; prefWeight: number }[] = [
          {
            key: 'bottom-right',
            top: maxTop,
            left: maxLeft,
            prefWeight: preferred === 'bottom' || preferred === 'right' ? 0 : 2,
          },
          {
            key: 'top-right',
            top: marginRem,
            left: maxLeft,
            prefWeight: preferred === 'top' || preferred === 'right' ? 0 : 2,
          },
          {
            key: 'bottom-left',
            top: maxTop,
            left: marginRem,
            prefWeight: preferred === 'bottom' || preferred === 'left' ? 0 : 2,
          },
          {
            key: 'top-left',
            top: marginRem,
            left: marginRem,
            prefWeight: preferred === 'top' || preferred === 'left' ? 0 : 2,
          },
        ];

        const scored = cornerOrder
          .map((c) => {
            const rect: RemRect = { top: c.top, left: c.left, width: cornerW, height: estH };
            const centerOverlap = rectIntersectionArea(rect, focalSpot);
            const totalOverlap = rectIntersectionArea(rect, spotRem);
            return {
              candidate: { dir: c.key, rect },
              score: centerOverlap * 8 + totalOverlap + c.prefWeight,
            };
          })
          .sort((a, b) => a.score - b.score);

        chosen = scored[0]?.candidate || null;
      }

      if (chosen) {
        const finalW = chosen.rect.width;
        const finalTop = Math.max(
          marginRem,
          Math.min(heightRem - estH - marginRem, chosen.rect.top + dragOffsetRem.y)
        );
        const finalLeft = Math.max(
          marginRem,
          Math.min(widthRem - finalW - marginRem, chosen.rect.left + dragOffsetRem.x)
        );

        resolvedCardWidthRem = finalW;
        floatingStyle = {
          top: `${finalTop.toFixed(3)}rem`,
          left: `${finalLeft.toFixed(3)}rem`,
          width: `${finalW.toFixed(3)}rem`,
        };
      }
    }

    return {
      isDockedSheetMode,
      dockPosition,
      spot,
      spotRem,
      spotRadius: Math.round(0.75 * rem),
      floatingStyle,
      widthRem,
      cardWidthRem: resolvedCardWidthRem,
    };
  }, [viewport, targetRect, currentStep, measuredCardHeightRem, dragOffsetRem]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (layoutComputation.isDockedSheetMode || !layoutComputation.floatingStyle) return;
    if ((e.target as HTMLElement).closest('button')) return;

    const rootFontSize = viewport.rootFontSize || 16;
    dragSessionRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: dragOffsetRem.x,
      origY: dragOffsetRem.y,
      rootFontSize,
    };

    const handleMove = (ev: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) return;
      const dxRem = (ev.clientX - session.startX) / session.rootFontSize;
      const dyRem = (ev.clientY - session.startY) / session.rootFontSize;
      setDragOffsetRem({
        x: session.origX + dxRem,
        y: session.origY + dyRem,
      });
    };

    const handleUp = () => {
      dragSessionRef.current = null;
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  if (!activeTour || !currentStep || typeof document === 'undefined') {
    return null;
  }

  const progressPercent = Math.round(((currentStepIndex + 1) / totalSteps) * 100);
  const {
    isDockedSheetMode,
    dockPosition,
    spot,
    spotRem,
    spotRadius,
    floatingStyle,
    widthRem,
    cardWidthRem,
  } = layoutComputation;

  const isCenteredCard =
    (!isDockedSheetMode && !floatingStyle) ||
    (isDockedSheetMode && dockPosition === 'center');

  const effectiveCardWidthRem = isCenteredCard
    ? Math.min(28, widthRem - 2)
    : isDockedSheetMode
    ? Math.min(32, widthRem - 1.5)
    : cardWidthRem || 24.5;

  const showReplay = currentStepIndex >= 1;

  let buttonLayout: 'single' | 'row' | 'grid2x1' | 'stack' = 'row';
  if (isFirstStep) {
    buttonLayout = 'single';
  } else if (effectiveCardWidthRem < 18.5) {
    buttonLayout = 'stack';
  } else if (effectiveCardWidthRem < 23) {
    buttonLayout = 'grid2x1';
  } else {
    buttonLayout = 'row';
  }

  const gridColsClass =
    buttonLayout === 'single' || buttonLayout === 'stack'
      ? 'grid-cols-1'
      : buttonLayout === 'grid2x1'
      ? 'grid-cols-2'
      : 'grid-cols-3';

  const popoverWrapperClass = isCenteredCard
    ? 'fixed inset-0 xeenaps-tour-popover flex items-center justify-center p-4 safe-area-shell pointer-events-none'
    : isDockedSheetMode
    ? `fixed inset-x-0 xeenaps-tour-popover flex justify-center p-3 safe-area-shell pointer-events-none ${
        dockPosition === 'top' ? 'top-0' : 'bottom-0'
      }`
    : 'fixed xeenaps-tour-popover pointer-events-none transition-all duration-200';

  const cardWidthClass = isCenteredCard
    ? 'w-full max-w-md'
    : isDockedSheetMode
    ? 'w-full max-w-lg'
    : 'w-full';

  const overlayContent = (
    <>
      {/* Dimmed SVG Cutout Backdrop (clicks absorbed so accidental taps outside card never close the tour) */}
      <div
        className="fixed inset-0 xeenaps-tour-backdrop pointer-events-auto"
        aria-hidden="true"
      >
        <svg className="w-full h-full block">
          <defs>
            <mask id={maskId}>
              <rect x="0" y="0" width="100%" height="100%" fill="white" />
              {spot && (
                <rect
                  x={spot.x}
                  y={spot.y}
                  width={spot.w}
                  height={spot.h}
                  rx={spotRadius}
                  ry={spotRadius}
                  fill="black"
                />
              )}
            </mask>
          </defs>
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            fill="rgba(15, 23, 42, 0.58)"
            mask={`url(#${maskId})`}
          />
        </svg>
      </div>

      {/* Animated Spotlight Ring */}
      {spotRem && (
        <div
          aria-hidden="true"
          className="fixed pointer-events-none xeenaps-tour-popover rounded-2xl border-2 border-secondary xeenaps-tour-ring transition-all duration-200"
          style={{
            top: `${spotRem.top.toFixed(3)}rem`,
            left: `${spotRem.left.toFixed(3)}rem`,
            width: `${spotRem.width.toFixed(3)}rem`,
            height: `${spotRem.height.toFixed(3)}rem`,
          }}
        />
      )}

      {/* Adaptive Tour Card (Docked Sheet on Compact / Floating Edge-Aware Popover on Tablet & Desktop) */}
      <div
        className={popoverWrapperClass}
        style={!isDockedSheetMode && floatingStyle ? floatingStyle : undefined}
      >
        <div
          ref={cardRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="xeenaps-tour-step-title"
          className={`${cardWidthClass} pointer-events-auto bg-white rounded-2xl border border-slate-200 shadow-2xl max-h-modal overflow-y-auto p-4 sm:p-5 space-y-3.5`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Step Progress Header (Draggable on Tablet/Desktop) */}
          <div
            onPointerDown={handleHeaderPointerDown}
            className={`space-y-2 ${
              !isDockedSheetMode && floatingStyle ? 'cursor-grab active:cursor-grabbing select-none' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="px-2.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-semibold shrink-0">
                  Step {currentStepIndex + 1} of {totalSteps}
                </span>
                <span className="text-xs font-semibold text-slate-500 truncate">
                  {activeTour.title}
                </span>
              </div>

              <button
                type="button"
                onClick={skipTour}
                aria-label="Close tutorial"
                className="min-h-11 min-w-11 -mr-2 -my-2 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-primary hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
              >
                <XMarkIcon className="w-5 h-5" />
              </button>
            </div>

            <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Step Title & Explanation */}
          <div className="space-y-1.5">
            <h4
              id="xeenaps-tour-step-title"
              className="text-base font-bold text-primary leading-snug"
            >
              {currentStep.title}
            </h4>
            <p className="text-sm text-slate-600 leading-relaxed max-w-prose">
              {currentStep.description}
            </p>
          </div>

          {/* Navigation Controls */}
          <div className={`grid ${gridColsClass} gap-2 pt-2 border-t border-slate-100`}>
            {showReplay && (
              <StandardButton
                variant="outline"
                size="compact"
                onClick={() => void replayStep()}
                icon={<ArrowPathIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
                className="w-full justify-center px-2 text-xs sm:text-sm text-slate-700 font-semibold"
                title="Replay step demonstration"
              >
                Replay
              </StandardButton>
            )}

            {!isFirstStep && (
              <StandardButton
                variant="outline"
                size="compact"
                onClick={() => void prevStep()}
                icon={<ArrowLeftIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />}
                className="w-full justify-center px-2 text-xs sm:text-sm font-semibold"
              >
                Back
              </StandardButton>
            )}

            <StandardButton
              variant="primary"
              size="compact"
              onClick={() => (isLastStep ? finishTour() : void nextStep())}
              icon={
                isLastStep ? (
                  <CheckIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                ) : (
                  <ArrowRightIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                )
              }
              className={`w-full justify-center px-2 text-xs sm:text-sm font-bold ${
                buttonLayout === 'grid2x1' ? 'col-span-2' : ''
              }`}
            >
              {isLastStep ? 'Finish' : 'Next'}
            </StandardButton>
          </div>
        </div>
      </div>
    </>
  );

  return ReactDOM.createPortal(overlayContent, document.body);
};

export default GuidedTourOverlay;
