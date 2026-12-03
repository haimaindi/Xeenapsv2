import React from 'react';
import { getSkeletonSurfaceClass } from '@ui/components/common/loaders/types';

export const ResearchDetailSkeleton: React.FC = () => {
  const s = getSkeletonSurfaceClass('pulse');

  return (
    <div
      className="w-full space-y-5 pb-16"
      aria-busy="true"
      aria-label="Loading research workspace"
    >
      {/* Sticky Header Bar Skeleton */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl shrink-0 ${s}`} />
          <div className="space-y-2 min-w-0 flex-1">
            <div className={`h-6 w-56 sm:w-72 rounded-lg ${s}`} />
            <div className={`h-4 w-44 sm:w-64 rounded-md ${s}`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className={`h-11 w-24 rounded-xl ${s}`} />
          <div className={`h-11 w-28 rounded-xl ${s}`} />
          <div className={`h-11 w-32 rounded-xl ${s}`} />
        </div>
      </div>

      {/* 6-Tab Workspace Bar Skeleton */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-1.5 shadow-sm overflow-x-auto">
        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className={`h-10 w-24 sm:w-28 rounded-xl shrink-0 ${s}`} />
          ))}
        </div>
      </div>

      {/* Identity & Framework Cards Skeleton */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className={`h-5 w-44 rounded-lg ${s}`} />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className={`h-11 rounded-xl ${s}`} />
          <div className={`h-11 rounded-xl ${s}`} />
          <div className={`h-11 rounded-xl ${s}`} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className={`h-11 rounded-xl ${s}`} />
          <div className={`h-11 rounded-xl ${s}`} />
        </div>
      </div>

      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
        <div className={`h-5 w-52 rounded-lg ${s}`} />
        <div className={`h-24 rounded-xl ${s}`} />
        <div className={`h-24 rounded-xl ${s}`} />
      </div>
    </div>
  );
};

export const ResearchNoteEditorSkeleton: React.FC = () => {
  const s = getSkeletonSurfaceClass('pulse');

  return (
    <div
      className="w-full space-y-5 pb-16"
      aria-busy="true"
      aria-label="Loading research note editor"
    >
      {/* Sticky Header Skeleton */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl shrink-0 ${s}`} />
          <div className="space-y-2 min-w-0">
            <div className={`h-6 w-52 sm:w-64 rounded-lg ${s}`} />
            <div className={`h-4 w-40 sm:w-56 rounded-md ${s}`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className={`h-11 w-24 rounded-xl ${s}`} />
          <div className={`h-11 w-28 rounded-xl ${s}`} />
          <div className={`h-11 w-32 rounded-xl ${s}`} />
        </div>
      </div>

      {/* Note Fields & Rich-Text Editor Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-8 space-y-2">
            <div className={`h-4 w-24 rounded ${s}`} />
            <div className={`h-11 w-full rounded-xl ${s}`} />
          </div>
          <div className="md:col-span-4 space-y-2">
            <div className={`h-4 w-24 rounded ${s}`} />
            <div className={`h-11 w-full rounded-xl ${s}`} />
          </div>
        </div>

        <div className="space-y-2">
          <div className={`h-4 w-28 rounded ${s}`} />
          <div className={`h-80 w-full rounded-xl ${s}`} />
        </div>
      </div>

      {/* Attachments Folder Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 sm:p-6 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className={`h-5 w-40 rounded ${s}`} />
            <div className={`h-4 w-64 rounded ${s}`} />
          </div>
          <div className="flex items-center gap-2">
            <div className={`h-10 w-24 rounded-xl ${s}`} />
            <div className={`h-10 w-24 rounded-xl ${s}`} />
          </div>
        </div>
        <div className={`h-20 w-full rounded-xl ${s}`} />
      </div>
    </div>
  );
};

export const ResearchReferenceNotesSkeleton: React.FC = () => {
  const s = getSkeletonSurfaceClass('pulse');

  return (
    <div
      className="w-full space-y-5 pb-16"
      aria-busy="true"
      aria-label="Loading reference notes and quotes"
    >
      {/* Sticky Header Skeleton */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl shrink-0 ${s}`} />
          <div className="space-y-2 min-w-0">
            <div className={`h-6 w-60 sm:w-80 rounded-lg ${s}`} />
            <div className={`h-4 w-48 sm:w-64 rounded-md ${s}`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className={`h-11 w-28 rounded-xl ${s}`} />
          <div className={`h-11 w-36 rounded-xl ${s}`} />
          <div className={`h-11 w-28 rounded-xl ${s}`} />
        </div>
      </div>

      {/* Asymmetric 5/7 Studio Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-5 space-y-5">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <div className={`h-5 w-40 rounded ${s}`} />
            <div className={`h-4 w-56 rounded ${s}`} />
            <div className={`h-24 w-full rounded-xl ${s}`} />
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <div className={`h-4 w-44 rounded ${s}`} />
            <div className={`h-28 w-full rounded-xl ${s}`} />
          </div>
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <div className={`h-5 w-36 rounded ${s}`} />
            <div className={`h-24 w-full rounded-xl ${s}`} />
            <div className={`h-11 w-full rounded-xl ${s}`} />
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className={`h-6 w-52 rounded ${s}`} />
            <div className={`h-10 w-32 rounded-xl ${s}`} />
          </div>
          {[1, 2].map((row) => (
            <div key={row} className={`h-36 w-full rounded-xl ${s}`} />
          ))}
        </div>
      </div>
    </div>
  );
};

export const ResearchQuoteFinderSkeleton: React.FC = () => {
  const s = getSkeletonSurfaceClass('pulse');

  return (
    <div
      className="w-full space-y-5 pb-16"
      aria-busy="true"
      aria-label="Loading verbatim evidence finder"
    >
      {/* Sticky Header Skeleton */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl shrink-0 ${s}`} />
          <div className="space-y-2 min-w-0">
            <div className={`h-6 w-56 sm:w-64 rounded-lg ${s}`} />
            <div className={`h-4 w-52 sm:w-80 rounded-md ${s}`} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className={`h-11 w-24 rounded-xl ${s}`} />
          <div className={`h-11 w-32 rounded-xl ${s}`} />
        </div>
      </div>

      {/* Target Reference Radio Grid */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className={`h-5 w-60 rounded ${s}`} />
          <div className={`h-6 w-28 rounded-md ${s}`} />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className={`h-24 rounded-xl ${s}`} />
          <div className={`h-24 rounded-xl ${s}`} />
        </div>
      </div>

      {/* Prompt Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
        <div className={`h-5 w-52 rounded ${s}`} />
        <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-end">
          <div className={`h-24 flex-1 rounded-xl ${s}`} />
          <div className={`h-11 w-44 rounded-xl ${s}`} />
        </div>
      </div>
    </div>
  );
};
