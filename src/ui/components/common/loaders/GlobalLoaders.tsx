import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { BRAND_ASSETS } from '@ui/styles/assets';
import { getProgressWidthClass, SkeletonMotionStyle } from './types';
import { CollectionSplitSkeleton, DashboardPageSkeleton, FormPageSkeleton } from './PageSkeletons';
import { InlineSpinner } from './MicroLoaders';
import { DnaLoader } from './DnaLoader';
import { LogoDashLoader } from './LogoMotionLoaders';

const STARTUP_MESSAGES = [
  'Good to see you...',
  'Preparing...',
  'Ready to learn more...',
] as const;

export interface GlobalStartupLoaderProps {
  isActive: boolean;
  isAppReady: boolean;
  minLoops?: number;
  onComplete: () => void;
  className?: string;
}

export const GlobalStartupLoader: React.FC<GlobalStartupLoaderProps> = ({
  isActive,
  isAppReady,
  minLoops = 3,
  onComplete,
  className = '',
}) => {
  const [loopIndex, setLoopIndex] = useState(0);
  const [isFadingOut, setIsFadingOut] = useState(false);
  const completedRef = useRef(false);
  const startedAtRef = useRef<number>(Date.now());
  const lastIterationAtRef = useRef<number>(Date.now());

  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const finishStartup = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setIsFadingOut(true);
    window.setTimeout(() => {
      onComplete();
    }, 280);
  }, [onComplete]);

  useEffect(() => {
    const now = Date.now();
    if (!isActive) {
      completedRef.current = false;
      startedAtRef.current = now;
      lastIterationAtRef.current = now;
      setLoopIndex(0);
      setIsFadingOut(false);
    } else {
      completedRef.current = false;
      startedAtRef.current = now;
      lastIterationAtRef.current = now;
    }
  }, [isActive]);

  // Check completion whenever loopIndex or isAppReady changes
  useEffect(() => {
    if (!isActive || completedRef.current) return;
    const minDurationMs = prefersReducedMotion ? minLoops * 1000 : minLoops * 2500;
    const elapsedMs = Date.now() - startedAtRef.current;

    if (loopIndex >= minLoops && isAppReady && elapsedMs >= minDurationMs) {
      finishStartup();
    }
  }, [isActive, loopIndex, minLoops, isAppReady, prefersReducedMotion, finishStartup]);

  // Fallback progression only if reduced motion is active or animation events were paused (e.g. background tab)
  useEffect(() => {
    if (!isActive) return;

    const intervalMs = prefersReducedMotion ? 1100 : 1000;
    const fallbackTimer = window.setInterval(() => {
      if (completedRef.current) return;
      const now = Date.now();
      const elapsedSinceRealTick = now - lastIterationAtRef.current;
      if (prefersReducedMotion ? elapsedSinceRealTick >= 1050 : elapsedSinceRealTick >= 3300) {
        lastIterationAtRef.current = now;
        setLoopIndex((prev) => prev + 1);
      }
    }, intervalMs);

    return () => window.clearInterval(fallbackTimer);
  }, [isActive, prefersReducedMotion]);

  const handleLoopIteration = useCallback(() => {
    if (completedRef.current) return;
    const now = Date.now();
    // Guard against duplicate/rapid-fire animation events within the same 2.8s cycle
    if (now - lastIterationAtRef.current < 2200) return;
    lastIterationAtRef.current = now;
    setLoopIndex((prev) => prev + 1);
  }, []);

  if (!isActive || typeof document === 'undefined') return null;

  const messageIndex = isFadingOut
    ? Math.max(0, loopIndex - 1) % STARTUP_MESSAGES.length
    : loopIndex % STARTUP_MESSAGES.length;
  const currentMessage = STARTUP_MESSAGES[messageIndex];

  return createPortal(
    <div
      role="status"
      aria-live="polite"
      aria-label={currentMessage}
      className={`fixed inset-0 xeenaps-startup-overlay flex flex-col items-center justify-center bg-white p-6 transition-opacity duration-300 ${
        isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      } ${className}`}
    >
      <div className="flex flex-col items-center justify-center gap-4 text-center">
        <div className={`transition-opacity duration-200 ${isFadingOut ? 'opacity-0' : 'opacity-100'}`}>
          <LogoDashLoader
            size="lg"
            stageStyle="ground"
            onLoopIteration={handleLoopIteration}
          />
        </div>
        <p className="text-base font-bold text-primary tracking-tight transition-opacity duration-200">
          {currentMessage}
        </p>
      </div>
    </div>,
    document.body
  );
};

export interface AppBootLoaderProps {
  message?: string;
  subMessage?: string;
  isFullscreen?: boolean;
  loaderVariant?: 'spinner' | 'dna';
  className?: string;
}

export const AppBootLoader: React.FC<AppBootLoaderProps> = ({
  message = 'Loading Xeenaps',
  subMessage = 'Preparing your workspace...',
  isFullscreen = true,
  loaderVariant = 'spinner',
  className = '',
}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        isFullscreen ? 'fixed inset-0 z-50' : 'w-full h-64 rounded-2xl border border-slate-200'
      } flex flex-col items-center justify-center bg-white/95 backdrop-blur-sm p-6 ${className}`}
    >
      <div className="flex flex-col items-center text-center gap-4">
        {loaderVariant === 'dna' ? (
          <DnaLoader size="md" orientation="vertical" rungs={10} />
        ) : (
          <div className="relative w-14 h-14 flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-slate-200 border-t-primary animate-spin" />
            <img
              src={BRAND_ASSETS.LOGO_ICON}
              alt="Xeenaps"
              className="w-7 h-7 object-contain"
            />
          </div>
        )}
        <div className="space-y-1">
          <p className="text-sm font-bold text-primary tracking-tight">
            {message}
          </p>
          {subMessage && (
            <p className="text-xs text-slate-500">
              {subMessage}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export interface RouteShellSkeletonProps {
  variant?: 'collection' | 'dashboard' | 'form';
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const RouteShellSkeleton: React.FC<RouteShellSkeletonProps> = ({
  variant = 'collection',
  motion = 'pulse',
  className = '',
}) => {
  return (
    <div className={`w-full py-2 ${className}`} aria-busy="true">
      {variant === 'dashboard' ? (
        <DashboardPageSkeleton motion={motion} />
      ) : variant === 'form' ? (
        <FormPageSkeleton motion={motion} />
      ) : (
        <CollectionSplitSkeleton motion={motion} rows={4} cols={4} />
      )}
    </div>
  );
};

export interface GlobalBlockingOverlayProps {
  isVisible: boolean;
  title?: string;
  message?: string;
  progress?: number;
  onCancel?: () => void;
  isFullscreen?: boolean;
  loaderVariant?: 'spinner' | 'dna';
  className?: string;
}

export const GlobalBlockingOverlay: React.FC<GlobalBlockingOverlayProps> = ({
  isVisible,
  title = 'Saving Changes',
  message = 'Syncing updates to cloud storage...',
  progress,
  onCancel,
  isFullscreen = true,
  loaderVariant = 'spinner',
  className = '',
}) => {
  if (!isVisible) return null;

  const hasProgress = typeof progress === 'number';
  const widthClass = hasProgress ? getProgressWidthClass(progress) : 'w-0';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className={`${
        isFullscreen ? 'fixed inset-0 z-50' : 'absolute inset-0 z-20 rounded-2xl'
      } flex items-center justify-center bg-slate-900/35 backdrop-blur-sm p-4 ${className}`}
    >
      <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          {loaderVariant === 'dna' ? (
            <div className="px-2.5 py-2 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
              <DnaLoader size="sm" orientation="vertical" rungs={8} showRungs={false} />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
              <InlineSpinner size="md" tone="primary" />
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <h3 className="text-sm font-bold text-primary tracking-tight">
              {title}
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              {message}
            </p>
          </div>
        </div>

        {hasProgress && (
          <div className="space-y-1.5">
            <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full bg-primary transition-all duration-300 ${widthClass}`}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500 font-mono tabular-nums">
              <span>Progress</span>
              <span>{Math.max(0, Math.min(100, Math.round(progress)))}%</span>
            </div>
          </div>
        )}

        {onCancel && (
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-primary transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
