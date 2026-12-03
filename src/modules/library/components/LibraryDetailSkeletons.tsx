import React from 'react';

const PULSE_SURFACE = 'animate-pulse bg-slate-200/75';
const PULSE_SOFT = 'animate-pulse bg-slate-100';

/**
 * Calm pulse skeleton matching LibraryOverviewTab layout:
 * 1. Header metadata card (type/category badges + Extracted Content button + title/author + pubInfo inset box + timestamps footer)
 * 2. Two-column Keywords & Labels grid
 * 3. Abstract / Brief Summary card
 */
export const OverviewTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading overview">
      {/* 1. Header Metadata Card */}
      <header className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 items-center">
            <div className={`h-6 w-20 rounded-lg ${PULSE_SURFACE}`} />
            <div className={`h-6 w-24 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-6 w-20 rounded-lg ${PULSE_SOFT}`} />
          </div>
          <div className={`h-8 w-36 rounded-xl ${PULSE_SOFT}`} />
        </div>

        <div className="space-y-2">
          <div className={`h-7 w-11/12 rounded-xl ${PULSE_SURFACE}`} />
          <div className={`h-7 w-2/3 rounded-xl ${PULSE_SURFACE}`} />
          <div className={`h-4 w-5/12 rounded-lg pt-1 ${PULSE_SOFT}`} />
        </div>

        {/* Publication & Identifiers inset box */}
        <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-100 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
            <div className={`h-3.5 w-24 rounded-md shrink-0 ${PULSE_SURFACE}`} />
            <div className={`h-3.5 w-16 rounded-md ${PULSE_SOFT}`} />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
            <div className={`h-3.5 w-24 rounded-md shrink-0 ${PULSE_SURFACE}`} />
            <div className={`h-3.5 w-48 rounded-md ${PULSE_SOFT}`} />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
            <div className={`h-3.5 w-24 rounded-md shrink-0 ${PULSE_SURFACE}`} />
            <div className={`h-3.5 w-72 max-w-full rounded-md ${PULSE_SOFT}`} />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
            <div className={`h-3.5 w-24 rounded-md shrink-0 ${PULSE_SURFACE}`} />
            <div className="flex flex-wrap gap-1.5">
              <div className={`h-5 w-36 rounded-md ${PULSE_SURFACE}`} />
              <div className={`h-5 w-28 rounded-md ${PULSE_SOFT}`} />
            </div>
          </div>
        </div>

        {/* Timestamps footer */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className={`h-3.5 w-36 rounded-md ${PULSE_SOFT}`} />
          <div className={`h-3.5 w-36 rounded-md ${PULSE_SOFT}`} />
        </div>
      </header>

      {/* 2. Keywords & Labels Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className={`h-4 w-24 rounded-md ${PULSE_SURFACE}`} />
          <div className="flex flex-wrap gap-1.5">
            <div className={`h-7 w-20 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-28 rounded-lg ${PULSE_SURFACE}`} />
            <div className={`h-7 w-16 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-24 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-20 rounded-lg ${PULSE_SURFACE}`} />
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
          <div className={`h-4 w-20 rounded-md ${PULSE_SURFACE}`} />
          <div className="flex flex-wrap gap-1.5">
            <div className={`h-7 w-24 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-20 rounded-lg ${PULSE_SURFACE}`} />
            <div className={`h-7 w-28 rounded-lg ${PULSE_SOFT}`} />
          </div>
        </div>
      </section>

      {/* 3. Abstract / Brief Summary Card */}
      <section className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className={`h-4 w-44 rounded-md ${PULSE_SURFACE}`} />
          <div className={`h-8 w-24 rounded-xl ${PULSE_SOFT}`} />
        </div>
        <div className="space-y-2.5 pt-1">
          <div className={`h-4 w-full rounded-md ${PULSE_SOFT}`} />
          <div className={`h-4 w-full rounded-md ${PULSE_SURFACE}`} />
          <div className={`h-4 w-11/12 rounded-md ${PULSE_SOFT}`} />
          <div className={`h-4 w-10/12 rounded-md ${PULSE_SOFT}`} />
          <div className={`h-4 w-3/4 rounded-md ${PULSE_SURFACE}`} />
        </div>
      </section>
    </div>
  );
};

/**
 * Calm pulse skeleton matching LibraryExplanationTab layout:
 * 1. Top-right Reexplain action bar
 * 2. Quick Digest triage card (labels + core takeaway + relevance & limitation boxes)
 * 3. Executive accordion cards (IMRAD Summary, Critical Evaluation, Key Terms, Modular Learning Guide)
 */
export const ExplanationTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-6 pb-12" aria-busy="true" aria-label="Loading explanation">
      {/* Top-right Reexplain bar */}
      <div className="flex items-center justify-end">
        <div className={`h-9 w-28 rounded-xl ${PULSE_SURFACE}`} />
      </div>

      {/* Quick Digest Card */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className={`h-4 w-28 rounded-md ${PULSE_SURFACE}`} />
            <div className={`h-6 w-24 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-6 w-20 rounded-lg ${PULSE_SOFT}`} />
          </div>
          <div className="flex items-center gap-1.5">
            <div className={`h-7 w-20 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-7 rounded-lg ${PULSE_SOFT}`} />
          </div>
        </div>

        {/* Core Takeaway inset */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
          <div className={`h-3.5 w-28 rounded-md ${PULSE_SURFACE}`} />
          <div className={`h-4 w-full rounded-md ${PULSE_SURFACE}`} />
          <div className={`h-4 w-5/6 rounded-md ${PULSE_SOFT}`} />
        </div>

        {/* Relevance & Key Validity Boundary two-column callouts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
            <div className={`h-3.5 w-24 rounded-md ${PULSE_SURFACE}`} />
            <div className={`h-3.5 w-full rounded-md ${PULSE_SOFT}`} />
            <div className={`h-3.5 w-4/5 rounded-md ${PULSE_SOFT}`} />
          </div>
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 space-y-2">
            <div className={`h-3.5 w-36 rounded-md ${PULSE_SURFACE}`} />
            <div className={`h-3.5 w-full rounded-md ${PULSE_SOFT}`} />
            <div className={`h-3.5 w-3/4 rounded-md ${PULSE_SOFT}`} />
          </div>
        </div>
      </section>

      {/* Accordion Stack (IMRAD, Critical Evaluation, Terminology, Modular Learning Guide) */}
      <div className="space-y-4">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={`exp-accordion-skel-${idx}`}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className={`w-9 h-9 rounded-xl shrink-0 ${PULSE_SURFACE}`} />
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className={`h-4 w-48 max-w-full rounded-md ${PULSE_SURFACE}`} />
                <div className={`h-3 w-72 max-w-full rounded-md ${PULSE_SOFT}`} />
              </div>
            </div>
            <div className={`w-7 h-7 rounded-lg shrink-0 ${PULSE_SOFT}`} />
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Calm pulse skeleton matching LibraryMindmapTab layout:
 * 1. Top-right Regenerate button slot
 * 2. Bordered Mind Map canvas card with node graph placeholders
 */
export const MindmapTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading mind map">
      <div className="flex items-center justify-end">
        <div className={`h-10 w-44 rounded-xl ${PULSE_SURFACE}`} />
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="min-h-96 flex flex-col justify-between bg-slate-50 rounded-xl border border-slate-100 p-6">
          <div className="flex-1 flex flex-col md:flex-row items-center justify-center gap-8 py-8">
            {/* Root node */}
            <div className={`h-14 w-44 rounded-2xl border border-slate-200 ${PULSE_SURFACE}`} />

            {/* Mid-level branch nodes */}
            <div className="flex flex-col gap-5">
              <div className={`h-11 w-40 rounded-xl ${PULSE_SURFACE}`} />
              <div className={`h-11 w-44 rounded-xl ${PULSE_SOFT}`} />
              <div className={`h-11 w-36 rounded-xl ${PULSE_SURFACE}`} />
            </div>

            {/* Leaf nodes */}
            <div className="hidden sm:flex flex-col gap-3">
              <div className={`h-8 w-36 rounded-lg ${PULSE_SOFT}`} />
              <div className={`h-8 w-40 rounded-lg ${PULSE_SURFACE}`} />
              <div className={`h-8 w-32 rounded-lg ${PULSE_SOFT}`} />
              <div className={`h-8 w-36 rounded-lg ${PULSE_SOFT}`} />
            </div>
          </div>

          {/* Canvas controls strip */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-200">
            <div className="flex items-center gap-1.5">
              <div className={`h-8 w-8 rounded-lg ${PULSE_SURFACE}`} />
              <div className={`h-8 w-8 rounded-lg ${PULSE_SOFT}`} />
              <div className={`h-8 w-8 rounded-lg ${PULSE_SOFT}`} />
            </div>
            <div className={`h-8 w-28 rounded-xl ${PULSE_SOFT}`} />
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Calm pulse skeleton matching LibraryVisualTab (Image) layout:
 * 1. Search + Add URL + Create Image control strip
 * 2. 4-column Google Images style 16:9 gallery grid
 */
export const VisualTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading images">
      {/* Search Controls */}
      <div className="p-4 bg-slate-50 rounded-2xl">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className={`h-10 flex-1 rounded-xl ${PULSE_SURFACE}`} />
          <div className={`h-10 w-24 rounded-xl shrink-0 ${PULSE_SURFACE}`} />
          <div className={`h-10 w-24 rounded-xl shrink-0 ${PULSE_SOFT}`} />
          <div className={`h-10 w-32 rounded-xl shrink-0 ${PULSE_SOFT}`} />
        </div>
      </div>

      {/* 4-column Image Card Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div
            key={`visual-skel-${idx}`}
            className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col"
          >
            <div className={`aspect-video w-full ${idx % 2 === 0 ? PULSE_SURFACE : PULSE_SOFT}`} />
            <div className="p-3.5 space-y-2">
              <div className={`h-3.5 w-full rounded-md ${PULSE_SURFACE}`} />
              <div className={`h-3.5 w-2/3 rounded-md ${PULSE_SOFT}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Calm pulse skeleton matching LibraryVideoTab layout:
 * 1. Search + Add URL + Create Video control strip
 * 2. 3-column 16:9 video card grid with title, channel, and bottom Play action bar
 */
export const VideoTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading videos">
      {/* Search Controls */}
      <div className="p-4 bg-slate-50 rounded-2xl">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className={`h-10 flex-1 rounded-xl ${PULSE_SURFACE}`} />
          <div className={`h-10 w-24 rounded-xl shrink-0 ${PULSE_SURFACE}`} />
          <div className={`h-10 w-24 rounded-xl shrink-0 ${PULSE_SOFT}`} />
          <div className={`h-10 w-32 rounded-xl shrink-0 ${PULSE_SOFT}`} />
        </div>
      </div>

      {/* 3-column Video Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={`video-skel-${idx}`}
            className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between"
          >
            <div className={`aspect-video w-full ${PULSE_SURFACE}`} />
            <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className={`h-4 w-full rounded-md ${PULSE_SURFACE}`} />
                <div className={`h-4 w-3/4 rounded-md ${PULSE_SURFACE}`} />
                <div className={`h-3 w-1/2 rounded-md ${PULSE_SOFT}`} />
              </div>
              <div className="pt-2.5 border-t border-slate-100 flex items-center gap-2">
                <div className={`h-9 flex-1 rounded-xl ${PULSE_SURFACE}`} />
                <div className={`h-9 w-9 rounded-xl shrink-0 ${PULSE_SOFT}`} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Calm pulse skeleton matching LibraryAudioTab layout:
 * 1. Top configuration studio card (3-column dropdowns + instructions textarea + Create Audio button)
 * 2. Saved audio track cards with player scrubber bar
 */
export const AudioTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading audio">
      {/* Configuration Studio Card */}
      <div className="p-5 bg-slate-50 rounded-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className={`h-4 w-40 rounded-md ${PULSE_SURFACE}`} />
          <div className={`h-9 w-28 rounded-xl ${PULSE_SOFT}`} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={`audio-dd-skel-${idx}`} className="space-y-1.5">
              <div className={`h-3.5 w-24 rounded-md ${PULSE_SURFACE}`} />
              <div className={`h-10 w-full rounded-xl ${PULSE_SOFT}`} />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
          <div className="lg:col-span-9 space-y-1.5">
            <div className={`h-3.5 w-44 rounded-md ${PULSE_SURFACE}`} />
            <div className={`h-20 w-full rounded-xl ${PULSE_SOFT}`} />
          </div>
          <div className="lg:col-span-3">
            <div className={`h-10 w-full rounded-xl ${PULSE_SURFACE}`} />
          </div>
        </div>
      </div>

      {/* Saved Audio Cards */}
      <div className="space-y-3">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div
            key={`audio-track-skel-${idx}`}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1.5 flex-1 min-w-0">
                <div className={`h-4 w-64 max-w-full rounded-md ${PULSE_SURFACE}`} />
                <div className={`h-3 w-40 rounded-md ${PULSE_SOFT}`} />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className={`h-8 w-24 rounded-xl ${PULSE_SOFT}`} />
                <div className={`h-8 w-8 rounded-xl ${PULSE_SOFT}`} />
              </div>
            </div>
            <div className={`h-11 w-full rounded-xl ${PULSE_SOFT}`} />
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Calm pulse skeleton matching LibraryReferencesTab layout:
 * 1. Search + Add dropdown bar
 * 2. Stacked numbered reference cards with citation & action pills
 */
export const ReferencesTabSkeleton: React.FC = () => {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading references">
      {/* Search + Add Dropdown Bar */}
      <div className="p-4 bg-slate-50 rounded-2xl">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className={`h-10 flex-1 rounded-xl ${PULSE_SURFACE}`} />
          <div className="flex gap-2 shrink-0">
            <div className={`h-10 w-24 rounded-xl ${PULSE_SURFACE}`} />
            <div className={`h-10 w-20 rounded-xl ${PULSE_SOFT}`} />
          </div>
        </div>
      </div>

      {/* Stacked Citation Cards */}
      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={`ref-skel-${idx}`}
            className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3"
          >
            <div className="flex items-start gap-3">
              <div className={`w-6 h-6 rounded-full shrink-0 ${PULSE_SURFACE}`} />
              <div className="flex-1 min-w-0 space-y-2">
                <div className={`h-4 w-11/12 rounded-md ${PULSE_SURFACE}`} />
                <div className={`h-4 w-2/3 rounded-md ${PULSE_SURFACE}`} />
                <div className={`h-3 w-1/2 rounded-md ${PULSE_SOFT}`} />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className={`h-8 w-24 rounded-xl ${PULSE_SOFT}`} />
                <div className={`h-8 w-28 rounded-xl ${PULSE_SOFT}`} />
              </div>
              <div className={`h-8 w-20 rounded-xl ${PULSE_SOFT}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Full-overlay calm pulse shell skeleton for LibraryDetailView React.Suspense boundary.
 * Replaces the spinning Xeenaps logo loader completely.
 */
export const LibraryDetailShellSkeleton: React.FC = () => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading collection detail"
      className="fixed inset-0 z-50 bg-white flex flex-col overflow-hidden"
    >
      {/* Top sticky bar matching Header + Detail nav strip */}
      <div className="sticky top-0 z-20 bg-white border-b border-slate-100">
        <div className="px-4 md:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className={`h-5 w-40 rounded-lg ${PULSE_SURFACE}`} />
          <div className="flex items-center gap-2">
            <div className={`h-9 w-9 rounded-xl ${PULSE_SOFT}`} />
            <div className={`h-9 w-9 rounded-xl ${PULSE_SOFT}`} />
          </div>
        </div>

        <div className="px-4 md:px-8 py-3 flex items-center justify-between border-t border-slate-100 gap-3">
          <div className={`h-8 w-16 rounded-xl shrink-0 ${PULSE_SOFT}`} />

          <div className="hidden xl:flex flex-1 min-w-0 max-w-2xl mx-3 items-center gap-1.5 p-1 bg-slate-100 rounded-xl">
            <div className={`h-7 w-20 rounded-lg ${PULSE_SURFACE}`} />
            <div className={`h-7 w-24 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-20 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-16 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-16 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-16 rounded-lg ${PULSE_SOFT}`} />
            <div className={`h-7 w-32 rounded-lg ${PULSE_SOFT}`} />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className={`h-8 w-24 rounded-xl xl:hidden ${PULSE_SOFT}`} />
            <div className={`h-8 w-24 rounded-xl hidden xl:block ${PULSE_SURFACE}`} />
            <div className={`h-8 w-8 rounded-xl ${PULSE_SOFT}`} />
          </div>
        </div>
      </div>

      {/* Scrollable content area defaulting to Overview tab skeleton */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-6">
          <OverviewTabSkeleton />
        </div>
      </div>
    </div>
  );
};
