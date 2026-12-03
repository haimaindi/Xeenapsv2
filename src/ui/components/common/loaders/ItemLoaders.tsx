import React from 'react';
import { FileText, Image as ImageIcon } from 'lucide-react';
import { getSkeletonSurfaceClass, SkeletonMotionStyle } from './types';
import { InlineSpinner } from './MicroLoaders';

export interface TableRowSkeletonProps {
  rows?: number;
  cols?: number;
  showCheckbox?: boolean;
  motion?: SkeletonMotionStyle;
}

const COL_WIDTH_CLASSES = ['w-3/4', 'w-2/3', 'w-1/2', 'w-4/5', 'w-2/5', 'w-20', 'w-24'];

export const TableRowSkeleton: React.FC<TableRowSkeletonProps> = ({
  rows = 5,
  cols = 5,
  showCheckbox = true,
  motion = 'pulse',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <tr key={`row-skel-${rowIdx}`} className="border-b border-slate-100 last:border-b-0">
          {showCheckbox && (
            <td className="px-4 py-3.5 w-10">
              <div className={`w-4 h-4 rounded mx-auto ${skel}`} />
            </td>
          )}
          {Array.from({ length: cols }).map((__, colIdx) => {
            const widthClass = COL_WIDTH_CLASSES[(rowIdx + colIdx) % COL_WIDTH_CLASSES.length];
            return (
              <td key={`col-skel-${rowIdx}-${colIdx}`} className="px-4 py-3.5">
                <div className={`h-3.5 rounded-md ${widthClass} ${skel}`} />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
};

export interface MobileCardSkeletonProps {
  count?: number;
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const MobileCardSkeleton: React.FC<MobileCardSkeletonProps> = ({
  count = 3,
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  return (
    <div className={`space-y-3 ${className}`}>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={`mobile-card-skel-${idx}`}
          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-3">
            <div className={`h-3 w-24 rounded-md ${skel}`} />
            <div className={`h-5 w-16 rounded-md ${skel}`} />
          </div>
          <div className="space-y-2">
            <div className={`h-4 w-full rounded-md ${skel}`} />
            <div className={`h-4 w-2/3 rounded-md ${skel}`} />
          </div>
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
            <div className={`h-3 w-28 rounded-md ${skel}`} />
            <div className={`h-7 w-16 rounded-lg ${skel}`} />
          </div>
        </div>
      ))}
    </div>
  );
};

export interface LoadMoreBarSkeletonProps {
  isLoading: boolean;
  label?: string;
  showGhostRows?: boolean;
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const LoadMoreBarSkeleton: React.FC<LoadMoreBarSkeletonProps> = ({
  isLoading,
  label = 'Loading more items...',
  showGhostRows = true,
  motion = 'pulse',
  className = '',
}) => {
  if (!isLoading) return null;
  const skel = getSkeletonSurfaceClass(motion);

  return (
    <div className={`space-y-3 ${className}`}>
      {showGhostRows && (
        <div className="space-y-2 opacity-75">
          <div className="bg-white border border-slate-200/80 rounded-xl p-3.5 flex items-center justify-between gap-4">
            <div className="flex-1 space-y-2">
              <div className={`h-3.5 w-2/3 rounded-md ${skel}`} />
              <div className={`h-3 w-1/3 rounded-md ${skel}`} />
            </div>
            <div className={`h-7 w-16 rounded-lg shrink-0 ${skel}`} />
          </div>
          <div className="bg-white border border-slate-200/60 rounded-xl p-3.5 flex items-center justify-between gap-4 opacity-60">
            <div className="flex-1 space-y-2">
              <div className={`h-3.5 w-1/2 rounded-md ${skel}`} />
              <div className={`h-3 w-1/4 rounded-md ${skel}`} />
            </div>
            <div className={`h-7 w-16 rounded-lg shrink-0 ${skel}`} />
          </div>
        </div>
      )}

      <div className="flex items-center justify-center py-2">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50">
          <InlineSpinner size="xs" tone="primary" label={label} />
        </div>
      </div>
    </div>
  );
};

export interface MediaAssetSkeletonProps {
  variant?: 'thumbnail' | 'avatar' | 'document' | 'chart';
  motion?: SkeletonMotionStyle;
  className?: string;
}

export const MediaAssetSkeleton: React.FC<MediaAssetSkeletonProps> = ({
  variant = 'thumbnail',
  motion = 'pulse',
  className = '',
}) => {
  const skel = getSkeletonSurfaceClass(motion);

  if (variant === 'avatar') {
    return (
      <div className={`inline-flex items-center gap-3 ${className}`}>
        <div className={`w-10 h-10 rounded-full shrink-0 ${skel}`} />
        <div className="space-y-1.5">
          <div className={`h-3.5 w-28 rounded-md ${skel}`} />
          <div className={`h-3 w-20 rounded-md ${skel}`} />
        </div>
      </div>
    );
  }

  if (variant === 'document') {
    return (
      <div
        className={`w-full h-56 rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between ${className}`}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-slate-300" />
            <div className={`h-3.5 w-32 rounded-md ${skel}`} />
          </div>
          <div className={`h-3 w-12 rounded-md ${skel}`} />
        </div>
        <div className="space-y-2.5 flex-1 py-4">
          <div className={`h-3 w-full rounded-md ${skel}`} />
          <div className={`h-3 w-11/12 rounded-md ${skel}`} />
          <div className={`h-3 w-4/5 rounded-md ${skel}`} />
          <div className={`h-3 w-full rounded-md ${skel}`} />
          <div className={`h-3 w-2/3 rounded-md ${skel}`} />
        </div>
        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div className={`h-2.5 w-16 rounded-md ${skel}`} />
          <div className={`h-2.5 w-10 rounded-md ${skel}`} />
        </div>
      </div>
    );
  }

  if (variant === 'chart') {
    const heights = ['h-16', 'h-24', 'h-32', 'h-20', 'h-28', 'h-36', 'h-20'];
    return (
      <div
        className={`w-full h-56 rounded-2xl border border-slate-200 bg-white p-5 flex flex-col justify-between ${className}`}
      >
        <div className="flex items-center justify-between">
          <div className={`h-4 w-32 rounded-md ${skel}`} />
          <div className={`h-3 w-16 rounded-md ${skel}`} />
        </div>
        <div className="flex-1 flex items-end justify-between gap-2 pt-6 pb-2 border-b border-slate-100">
          {heights.map((barH, idx) => (
            <div key={`bar-${idx}`} className={`flex-1 rounded-t-lg ${barH} ${skel}`} />
          ))}
        </div>
        <div className="flex items-center justify-between pt-2">
          {heights.map((_, idx) => (
            <div key={`lbl-${idx}`} className={`h-2.5 w-6 rounded-md ${skel}`} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`aspect-video w-full rounded-2xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2 ${className}`}
    >
      <ImageIcon className="w-7 h-7 text-slate-300" />
      <div className={`h-3 w-24 rounded-md ${skel}`} />
    </div>
  );
};
