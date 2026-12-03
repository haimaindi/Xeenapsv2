import React, { useEffect, useState } from 'react';
import { Copy, Plus } from 'lucide-react';
import {
  LoadMoreBarSkeleton,
  MediaAssetSkeleton,
  MobileCardSkeleton,
  SkeletonMotionStyle,
  TableRowSkeleton,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface Level4ItemDemoProps {
  motion: SkeletonMotionStyle;
}

export const Level4ItemDemo: React.FC<Level4ItemDemoProps> = ({ motion }) => {
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadedExtraCount, setLoadedExtraCount] = useState(0);
  const [mediaVariant, setMediaVariant] = useState<'thumbnail' | 'avatar' | 'document' | 'chart'>('document');

  useEffect(() => {
    if (!isLoadingMore) return;
    const timer = window.setTimeout(() => {
      setIsLoadingMore(false);
      setLoadedExtraCount((prev) => prev + 2);
      showXeenapsToast('success', 'Loaded 2 additional entries.');
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isLoadingMore]);

  const handleCopySnippet = () => {
    const snippet = `import { TableRowSkeleton, MobileCardSkeleton, LoadMoreBarSkeleton, MediaAssetSkeleton } from '@ui/components/common/loaders';

// Inside <tbody> during table loading
<TableRowSkeleton rows={5} cols={4} />

// Lookahead pagination bottom indicator
<LoadMoreBarSkeleton isLoading={isLoadingMore} label="Loading more items..." />

// Media placeholder
<MediaAssetSkeleton variant="${mediaVariant}" />`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'Level 4 snippet copied to clipboard.');
  };

  const baseEntries = [
    { id: 1, title: 'Systematic Review Protocol Draft', tag: 'Protocol' },
    { id: 2, title: 'Qualitative Coding Matrix v2', tag: 'Matrix' },
  ];
  const visibleEntries = [
    ...baseEntries,
    ...Array.from({ length: loadedExtraCount }).map((_, idx) => ({
      id: 100 + idx,
      title: `Loaded Batch Literature Item #${idx + 3}`,
      tag: 'Synced',
    })),
  ];

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Level 4. Item, Pagination & Media Placeholders
          </h2>
          <p className="text-xs text-slate-500">
            Granular placeholders for table rows, mobile card stacks, lookahead pagination, and async media previews.
          </p>
        </div>
        <StandardButton
          variant="outline"
          size="compact"
          icon={<Copy className="w-4 h-4" />}
          onClick={handleCopySnippet}
        >
          Copy Usage
        </StandardButton>
      </div>

      {/* 4A. TableRowSkeleton & MobileCardSkeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-primary">4A. TableRowSkeleton (Desktop)</h3>
            <p className="text-xs text-slate-500">Pure Tailwind width variations inside existing table bodies.</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
                  <th className="px-4 py-3 w-10 text-center">#</th>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Updated</th>
                </tr>
              </thead>
              <tbody>
                <TableRowSkeleton rows={4} cols={3} showCheckbox motion={motion} />
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div>
            <h3 className="text-sm font-bold text-primary">4B. MobileCardSkeleton (Compact)</h3>
            <p className="text-xs text-slate-500">Native card stack placeholder for mobile viewports.</p>
          </div>
          <MobileCardSkeleton count={2} motion={motion} />
        </div>
      </div>

      {/* 4C. LoadMoreBarSkeleton + 4D. MediaAssetSkeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-100">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary">4C. LoadMoreBarSkeleton</h3>
              <p className="text-xs text-slate-500">Lookahead pagination feedback at the bottom of scrollable feeds.</p>
            </div>
            <div className="flex items-center gap-2">
              {loadedExtraCount > 0 && (
                <button
                  type="button"
                  onClick={() => setLoadedExtraCount(0)}
                  className="text-xs font-semibold text-slate-500 hover:text-primary cursor-pointer"
                >
                  Reset
                </button>
              )}
              <StandardButton
                variant="outline"
                size="compact"
                icon={<Plus className="w-4 h-4" />}
                disabled={isLoadingMore}
                onClick={() => setIsLoadingMore(true)}
              >
                {isLoadingMore ? 'Loading...' : 'Load More'}
              </StandardButton>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="space-y-2">
              {visibleEntries.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex items-center justify-between gap-3"
                >
                  <span className="text-sm font-semibold text-primary truncate">{entry.title}</span>
                  <span className="text-xs text-slate-500 shrink-0">{entry.tag}</span>
                </div>
              ))}
            </div>

            <LoadMoreBarSkeleton
              isLoading={isLoadingMore}
              label="Fetching next 20 records..."
              showGhostRows
              motion={motion}
            />
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary">4D. MediaAssetSkeleton</h3>
              <p className="text-xs text-slate-500">Async image, avatar, document page, and chart slots.</p>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl w-full">
            {(['document', 'chart', 'thumbnail', 'avatar'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setMediaVariant(v)}
                className={`flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  mediaVariant === v
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
            <MediaAssetSkeleton variant={mediaVariant} motion={motion} />
          </div>
        </div>
      </div>
    </section>
  );
};
