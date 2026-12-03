import React from 'react';
import { getProgressWidthClass, getSkeletonSurfaceClass, SkeletonMotionStyle } from './types';
import { InlineSpinner } from './MicroLoaders';
import { DnaLoader } from './DnaLoader';

export interface SectionPanelSkeletonProps {
  variant?: 'cards' | 'list' | 'article' | 'split';
  count?: number;
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const SectionPanelSkeleton: React.FC<SectionPanelSkeletonProps> = ({
  variant = 'cards',
  count = 3,
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  if (variant === 'list') {
    return (
      <div className={`bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden ${className}`}>
        {Array.from({ length: count }).map((_, idx) => (
          <div key={`list-skel-${idx}`} className="p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className={`w-10 h-10 rounded-xl shrink-0 ${skel}`} />
              <div className="space-y-2 flex-1 min-w-0">
                <div className={`h-4 w-2/3 rounded-md ${skel}`} />
                <div className={`h-3 w-1/3 rounded-md ${skel}`} />
              </div>
            </div>
            <div className={`h-8 w-20 rounded-xl shrink-0 ${skel}`} />
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'article') {
    return (
      <div className={`bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5 ${className}`}>
        <div className="space-y-2.5 border-b border-slate-100 pb-4">
          <div className={`h-3 w-24 rounded-md ${skel}`} />
          <div className={`h-6 w-3/4 rounded-md ${skel}`} />
        </div>
        <div className="space-y-2.5">
          <div className={`h-3.5 w-full rounded-md ${skel}`} />
          <div className={`h-3.5 w-11/12 rounded-md ${skel}`} />
          <div className={`h-3.5 w-4/5 rounded-md ${skel}`} />
          <div className={`h-3.5 w-2/3 rounded-md ${skel}`} />
        </div>
        <div className="rounded-xl bg-slate-50 border border-slate-100 p-4 space-y-2">
          <div className={`h-3.5 w-1/3 rounded-md ${skel}`} />
          <div className={`h-3 w-full rounded-md ${skel}`} />
          <div className={`h-3 w-5/6 rounded-md ${skel}`} />
        </div>
      </div>
    );
  }

  if (variant === 'split') {
    return (
      <div className={`grid grid-cols-1 lg:grid-cols-12 gap-4 ${className}`}>
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className={`h-5 w-40 rounded-md ${skel}`} />
          <div className={`h-48 w-full rounded-xl ${skel}`} />
          <div className="flex items-center justify-between gap-3">
            <div className={`h-3.5 w-32 rounded-md ${skel}`} />
            <div className={`h-9 w-24 rounded-xl ${skel}`} />
          </div>
        </div>
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className={`h-5 w-32 rounded-md ${skel}`} />
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={`split-row-${idx}`} className="space-y-1.5">
                <div className={`h-3 w-20 rounded-md ${skel}`} />
                <div className={`h-4 w-full rounded-md ${skel}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 ${className}`}>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={`card-skel-${idx}`}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className={`h-3 w-24 rounded-md ${skel}`} />
            <div className={`h-5 w-14 rounded-md ${skel}`} />
          </div>
          <div className="space-y-2">
            <div className={`h-4 w-full rounded-md ${skel}`} />
            <div className={`h-4 w-3/4 rounded-md ${skel}`} />
          </div>
          <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
            <div className={`h-3 w-20 rounded-md ${skel}`} />
            <div className={`h-3 w-12 rounded-md ${skel}`} />
          </div>
        </div>
      ))}
    </div>
  );
};

export interface SectionOverlayLoaderProps {
  isVisible: boolean;
  label?: string;
  loaderVariant?: 'spinner' | 'dna';
  children: React.ReactNode;
  className?: string;
}

export const SectionOverlayLoader: React.FC<SectionOverlayLoaderProps> = ({
  isVisible,
  label = 'Refreshing section...',
  loaderVariant = 'spinner',
  children,
  className = '',
}) => {
  return (
    <div className={`relative ${className}`}>
      {children}
      {isVisible && (
        <div
          className="absolute inset-0 z-10 bg-white/80 backdrop-blur-sm rounded-2xl flex items-center justify-center p-4"
          role="status"
          aria-live="polite"
        >
          <div className="bg-white border border-slate-200 shadow-lg rounded-xl px-4 py-2.5 flex items-center gap-3">
            {loaderVariant === 'dna' ? (
              <>
                <DnaLoader size="sm" orientation="horizontal" rungs={8} showRungs={false} />
                <span className="text-xs font-semibold text-primary">{label}</span>
              </>
            ) : (
              <InlineSpinner size="sm" tone="primary" label={label} />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export interface TopProgressBarProps {
  isActive: boolean;
  progress?: number;
  position?: 'fixed' | 'container';
  className?: string;
}

export const TopProgressBar: React.FC<TopProgressBarProps> = ({
  isActive,
  progress,
  position = 'container',
  className = '',
}) => {
  if (!isActive) return null;

  const isDeterminate = typeof progress === 'number';
  const widthClass = isDeterminate ? getProgressWidthClass(progress) : 'w-1/3';

  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={isDeterminate ? Math.round(progress) : undefined}
      className={`${
        position === 'fixed' ? 'fixed top-0 left-0 right-0 z-50' : 'w-full rounded-full'
      } h-1 bg-slate-100 overflow-hidden ${className}`}
    >
      <div
        className={`h-full bg-primary transition-all duration-300 ${
          isDeterminate ? widthClass : 'xeenaps-progress-sweep w-1/3'
        }`}
      />
    </div>
  );
};
