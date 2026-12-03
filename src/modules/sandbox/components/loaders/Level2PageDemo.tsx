import React, { useState } from 'react';
import { Copy } from 'lucide-react';
import {
  CollectionSplitSkeleton,
  DashboardPageSkeleton,
  FormPageSkeleton,
  SkeletonMotionStyle,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface Level2PageDemoProps {
  motion: SkeletonMotionStyle;
}

export const Level2PageDemo: React.FC<Level2PageDemoProps> = ({ motion }) => {
  const [activePage, setActivePage] = useState<'dashboard' | 'collection' | 'form'>('collection');
  const [viewportMode, setViewportMode] = useState<'auto' | 'desktop' | 'mobile'>('desktop');

  const handleCopySnippet = () => {
    const componentName =
      activePage === 'dashboard'
        ? '<DashboardPageSkeleton />'
        : activePage === 'form'
          ? '<FormPageSkeleton />'
          : '<CollectionSplitSkeleton rows={6} cols={5} />';

    const snippet = `import { DashboardPageSkeleton, CollectionSplitSkeleton, FormPageSkeleton } from '@ui/components/common/loaders';

// Module initial fetch state
if (isLoading && items.length === 0) {
  return ${componentName};
}`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'Level 2 snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Level 2. Page & Workspace Skeletons
          </h2>
          <p className="text-xs text-slate-500">
            Full-module first-load skeletons preserving exact header, toolbar, table, card, and form geometry.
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setActivePage('collection')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activePage === 'collection'
                ? 'bg-white text-primary shadow-sm'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            Collection Split
          </button>
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activePage === 'dashboard'
                ? 'bg-white text-primary shadow-sm'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            Dashboard KPI
          </button>
          <button
            type="button"
            onClick={() => setActivePage('form')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              activePage === 'form'
                ? 'bg-white text-primary shadow-sm'
                : 'text-slate-600 hover:text-primary'
            }`}
          >
            Detail Form
          </button>
        </div>

        {activePage === 'collection' && (
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-500">Viewport Preview:</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(['desktop', 'mobile', 'auto'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewportMode(m)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    viewportMode === m
                      ? 'bg-white text-primary shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div
        className={`rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 ${
          activePage === 'collection' && viewportMode === 'mobile' ? 'max-w-sm mx-auto' : 'w-full'
        }`}
      >
        {activePage === 'collection' && (
          <CollectionSplitSkeleton rows={5} cols={5} mode={viewportMode} motion={motion} />
        )}
        {activePage === 'dashboard' && <DashboardPageSkeleton motion={motion} />}
        {activePage === 'form' && <FormPageSkeleton motion={motion} />}
      </div>
    </section>
  );
};
