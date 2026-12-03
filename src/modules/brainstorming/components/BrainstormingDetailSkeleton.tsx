import React from 'react';
import { getSkeletonSurfaceClass, SkeletonMotionStyle } from '@ui/components/common/loaders/types';

export interface BrainstormingDetailSkeletonProps {
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const BrainstormingDetailSkeleton: React.FC<BrainstormingDetailSkeletonProps> = ({
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  return (
    <div className={`space-y-4 pb-16 ${className}`}>
      {/* Sticky Header Bar Skeleton */}
      <div className="bg-white py-2.5 border-b border-slate-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`h-9 w-16 rounded-xl shrink-0 ${skel}`} />
          <div className="space-y-1.5 min-w-0">
            <div className={`h-5 w-56 rounded-md ${skel}`} />
            <div className={`h-3.5 w-36 rounded-md ${skel}`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 w-full sm:w-auto">
          <div className={`h-11 w-32 rounded-xl ${skel}`} />
          <div className={`h-11 w-24 rounded-xl ${skel}`} />
          <div className={`h-11 w-28 rounded-xl ${skel}`} />
          <div className={`h-11 w-36 rounded-xl ${skel}`} />
        </div>
      </div>

      {/* Section 1: Initial Idea & User-Owned Observation */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-2 flex-1 min-w-0">
            <div className={`h-5 w-72 rounded-md ${skel}`} />
            <div className={`h-4 w-full max-w-xl rounded-md ${skel}`} />
          </div>
          <div className={`h-11 w-44 rounded-xl shrink-0 ${skel}`} />
        </div>

        {/* Session Label */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className={`h-4 w-28 rounded-md ${skel}`} />
            <div className="flex gap-1.5">
              <div className={`h-9 w-20 rounded-xl ${skel}`} />
              <div className={`h-9 w-24 rounded-xl ${skel}`} />
            </div>
          </div>
          <div className={`h-11 w-full rounded-xl ${skel}`} />
        </div>

        {/* Rough Idea */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className={`h-4 w-44 rounded-md ${skel}`} />
            <div className="flex gap-1.5">
              <div className={`h-9 w-20 rounded-xl ${skel}`} />
              <div className={`h-9 w-24 rounded-xl ${skel}`} />
            </div>
          </div>
          <div className={`h-24 w-full rounded-xl ${skel}`} />
        </div>

        {/* Observed Gap */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className={`h-4 w-56 rounded-md ${skel}`} />
            <div className="flex gap-1.5">
              <div className={`h-9 w-20 rounded-xl ${skel}`} />
              <div className={`h-9 w-24 rounded-xl ${skel}`} />
            </div>
          </div>
          <div className={`h-24 w-full rounded-xl ${skel}`} />
          <div className={`h-11 w-full rounded-xl ${skel}`} />
        </div>
      </div>

      {/* Section 2: Concept Synthesis & Discussion Pillars */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-4 space-y-2">
          <div className={`h-5 w-64 rounded-md ${skel}`} />
          <div className={`h-4 w-full max-w-lg rounded-md ${skel}`} />
        </div>

        {/* Title Proposals */}
        <div className="space-y-2.5">
          <div className={`h-4 w-48 rounded-md ${skel}`} />
          {Array.from({ length: 2 }).map((_, idx) => (
            <div
              key={`title-skel-${idx}`}
              className="rounded-xl border border-slate-100 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className={`h-4 w-3/4 rounded-md ${skel}`} />
              <div className={`h-10 w-32 rounded-xl shrink-0 ${skel}`} />
            </div>
          ))}
        </div>

        {/* Angles + Problem Framing 2-Col */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-2.5">
            <div className={`h-4 w-40 rounded-md ${skel}`} />
            <div className={`h-16 w-full rounded-xl ${skel}`} />
            <div className={`h-16 w-full rounded-xl ${skel}`} />
          </div>
          <div className="space-y-2.5">
            <div className={`h-4 w-36 rounded-md ${skel}`} />
            <div className={`h-32 w-full rounded-xl ${skel}`} />
          </div>
        </div>

        {/* Methodology & Population 2-Col */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className={`h-4 w-40 rounded-md ${skel}`} />
            <div className={`h-24 w-full rounded-xl ${skel}`} />
          </div>
          <div className="space-y-2">
            <div className={`h-4 w-44 rounded-md ${skel}`} />
            <div className={`h-24 w-full rounded-xl ${skel}`} />
          </div>
        </div>

        {/* Discussion Pillars 2x2 Grid */}
        <div className="space-y-3 pt-2 border-t border-slate-100">
          <div className={`h-4 w-56 rounded-md ${skel}`} />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {Array.from({ length: 2 }).map((_, idx) => (
              <div
                key={`pillar-skel-${idx}`}
                className="rounded-xl border border-slate-100 p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className={`h-4 w-20 rounded-md ${skel}`} />
                  <div className={`h-9 w-28 rounded-xl ${skel}`} />
                </div>
                <div className={`h-11 w-full rounded-xl ${skel}`} />
                <div className={`h-14 w-full rounded-xl ${skel}`} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section 3: Literature Explorer */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className={`h-5 w-44 rounded-md ${skel}`} />
          <div className={`h-11 w-40 rounded-xl ${skel}`} />
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className={`h-14 flex-1 rounded-xl ${skel}`} />
            <div className={`h-11 w-28 rounded-xl ${skel}`} />
            <div className={`h-11 w-24 rounded-xl ${skel}`} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <div className={`h-10 w-24 rounded-xl ${skel}`} />
          <div className={`h-10 w-28 rounded-xl ${skel}`} />
          <div className={`h-10 w-32 rounded-xl ${skel}`} />
        </div>

        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, idx) => (
            <div
              key={`ref-skel-${idx}`}
              className="rounded-xl border border-slate-100 p-4 space-y-2.5"
            >
              <div className={`h-5 w-4/5 rounded-md ${skel}`} />
              <div className={`h-3.5 w-1/2 rounded-md ${skel}`} />
              <div className={`h-10 w-44 rounded-xl ${skel}`} />
            </div>
          ))}
        </div>
      </div>

      {/* Section 4: Scratchpad & Promotion */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-4 space-y-2">
          <div className={`h-5 w-64 rounded-md ${skel}`} />
          <div className={`h-4 w-full max-w-lg rounded-md ${skel}`} />
        </div>
        <div className={`h-28 w-full rounded-xl ${skel}`} />
        <div className="rounded-xl border border-slate-100 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <div className={`h-4 w-48 rounded-md ${skel}`} />
            <div className={`h-4 w-72 rounded-md ${skel}`} />
          </div>
          <div className={`h-11 w-40 rounded-xl ${skel}`} />
        </div>
      </div>
    </div>
  );
};

export default BrainstormingDetailSkeleton;
