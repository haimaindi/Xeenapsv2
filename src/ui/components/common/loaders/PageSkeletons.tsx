import React from 'react';
import { getSkeletonSurfaceClass, SkeletonMotionStyle } from './types';
import { MobileCardSkeleton, TableRowSkeleton, MediaAssetSkeleton } from './ItemLoaders';

export interface DashboardPageSkeletonProps {
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const DashboardPageSkeleton: React.FC<DashboardPageSkeletonProps> = ({
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  return (
    <div className={`space-y-5 ${className}`}>
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <div className={`h-6 w-48 rounded-md ${skel}`} />
          <div className={`h-3.5 w-64 rounded-md ${skel}`} />
        </div>
        <div className={`h-10 w-32 rounded-xl ${skel}`} />
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={`kpi-skel-${idx}`}
            className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className={`h-3.5 w-24 rounded-md ${skel}`} />
              <div className={`w-8 h-8 rounded-xl ${skel}`} />
            </div>
            <div className={`h-7 w-20 rounded-md ${skel}`} />
            <div className={`h-3 w-32 rounded-md ${skel}`} />
          </div>
        ))}
      </div>

      {/* Analytics + Action Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8">
          <MediaAssetSkeleton variant="chart" motion={motion} />
        </div>
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
          <div className={`h-4 w-32 rounded-md ${skel}`} />
          <div className="space-y-2.5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={`queue-${idx}`} className="p-3 rounded-xl bg-slate-50 space-y-1.5">
                <div className={`h-3.5 w-3/4 rounded-md ${skel}`} />
                <div className={`h-3 w-1/2 rounded-md ${skel}`} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export interface CollectionSplitSkeletonProps {
  rows?: number;
  cols?: number;
  mode?: 'auto' | 'desktop' | 'mobile';
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const CollectionSplitSkeleton: React.FC<CollectionSplitSkeletonProps> = ({
  rows = 5,
  cols = 5,
  mode = 'auto',
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  const showDesktopTable = mode === 'desktop' || mode === 'auto';
  const showMobileCards = mode === 'mobile' || mode === 'auto';

  return (
    <div className={`space-y-4 ${className}`}>
      {/* Page Header + Primary Action */}
      <div className="flex items-center justify-between gap-3">
        <div className={`h-6 w-40 rounded-md ${skel}`} />
        <div className={`h-10 w-36 rounded-xl ${skel}`} />
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap items-center gap-3">
        <div className={`h-10 flex-1 min-w-0 rounded-xl ${skel}`} />
        <div className={`h-10 w-28 rounded-xl shrink-0 ${skel}`} />
        <div className={`h-10 w-28 rounded-xl shrink-0 ${skel}`} />
      </div>

      {/* Desktop Data Table */}
      {showDesktopTable && (
        <div
          className={`${
            mode === 'auto' ? 'hidden lg:block' : 'block'
          } bg-white border border-slate-200 rounded-2xl overflow-hidden`}
        >
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70">
                <th className="px-4 py-3 w-10">
                  <div className={`w-4 h-4 rounded mx-auto ${skel}`} />
                </th>
                {Array.from({ length: cols }).map((_, idx) => (
                  <th key={`th-skel-${idx}`} className="px-4 py-3">
                    <div className={`h-3 w-20 rounded-md ${skel}`} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <TableRowSkeleton rows={rows} cols={cols} showCheckbox motion={motion} />
            </tbody>
          </table>
        </div>
      )}

      {/* Mobile Native Card Stack */}
      {showMobileCards && (
        <div className={mode === 'auto' ? 'lg:hidden' : 'block'}>
          <MobileCardSkeleton count={Math.min(rows, 3)} motion={motion} />
        </div>
      )}
    </div>
  );
};

export interface FormPageSkeletonProps {
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const FormPageSkeleton: React.FC<FormPageSkeletonProps> = ({
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  return (
    <div className={`space-y-5 ${className}`}>
      {/* Sticky Header Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="flex items-center gap-3">
          <div className={`h-10 w-20 rounded-xl ${skel}`} />
          <div className={`h-6 w-40 rounded-md ${skel}`} />
        </div>
        <div className="flex items-center gap-2">
          <div className={`h-10 w-24 rounded-xl ${skel}`} />
          <div className={`h-10 w-28 rounded-xl ${skel}`} />
        </div>
      </div>

      {/* Primary Section Card (4-col metadata grid) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div className="border-b border-slate-100 pb-3">
          <div className={`h-5 w-52 rounded-md ${skel}`} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={`field-skel-${idx}`} className="space-y-2">
              <div className={`h-3.5 w-20 rounded-md ${skel}`} />
              <div className={`h-11 w-full rounded-xl ${skel}`} />
            </div>
          ))}
        </div>
      </div>

      {/* Dual Column Editor Skeleton */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="border-b border-slate-100 pb-3">
          <div className={`h-5 w-44 rounded-md ${skel}`} />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className={`h-3.5 w-24 rounded-md ${skel}`} />
            <div className={`h-40 w-full rounded-xl ${skel}`} />
          </div>
          <div className="space-y-2">
            <div className={`h-3.5 w-28 rounded-md ${skel}`} />
            <div className={`h-40 w-full rounded-xl ${skel}`} />
          </div>
        </div>
      </div>
    </div>
  );
};
