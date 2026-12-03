import React, { useEffect, useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import {
  SectionOverlayLoader,
  SectionPanelSkeleton,
  SkeletonMotionStyle,
  TopProgressBar,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface Level3SectionDemoProps {
  motion: SkeletonMotionStyle;
}

export const Level3SectionDemo: React.FC<Level3SectionDemoProps> = ({ motion }) => {
  const [panelVariant, setPanelVariant] = useState<'cards' | 'list' | 'article' | 'split'>('cards');
  const [isRefreshingSection, setIsRefreshingSection] = useState(false);
  const [barMode, setBarMode] = useState<'indeterminate' | 'determinate'>('indeterminate');
  const [barProgress, setBarProgress] = useState(45);
  const [overlayStyle, setOverlayStyle] = useState<'spinner' | 'dna'>('dna');

  useEffect(() => {
    if (!isRefreshingSection) return;
    if (barMode === 'determinate') {
      setBarProgress(15);
      const interval = window.setInterval(() => {
        setBarProgress((prev) => {
          if (prev >= 100) {
            window.clearInterval(interval);
            setIsRefreshingSection(false);
            showXeenapsToast('success', 'Section data refreshed.');
            return 100;
          }
          return Math.min(100, prev + 22);
        });
      }, 380);
      return () => window.clearInterval(interval);
    }

    const timer = window.setTimeout(() => {
      setIsRefreshingSection(false);
      showXeenapsToast('success', 'Section data refreshed.');
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [isRefreshingSection, barMode]);

  const handleCopySnippet = () => {
    const snippet = `import { SectionPanelSkeleton, SectionOverlayLoader, TopProgressBar } from '@ui/components/common/loaders';

// Tab or section initial load
<SectionPanelSkeleton variant="${panelVariant}" count={3} />

// Partial refresh keeping existing content visible
<TopProgressBar isActive={isRefreshing} />
<SectionOverlayLoader isVisible={isRefreshing} label="Refreshing section...">
  {children}
</SectionOverlayLoader>`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'Level 3 snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Level 3. Section & Container Loaders
          </h2>
          <p className="text-xs text-slate-500">
            Used when switching tabs inside a module, filtering populated panels, or running background delta syncs.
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

      {/* 3A. SectionPanelSkeleton */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-primary">3A. SectionPanelSkeleton</h3>
            <p className="text-xs text-slate-500">Container-level placeholders for cards, rows, prose insights, and split views.</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['cards', 'list', 'article', 'split'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setPanelVariant(v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  panelVariant === v
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <SectionPanelSkeleton variant={panelVariant} count={3} motion={motion} />
        </div>
      </div>

      {/* 3B & 3C. SectionOverlayLoader + TopProgressBar */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-primary">3B & 3C. SectionOverlayLoader + TopProgressBar</h3>
            <p className="text-xs text-slate-500">
              Non-destructive container refresh keeping layout height intact while re-fetching.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(['spinner', 'dna'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setOverlayStyle(s)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold uppercase transition-colors cursor-pointer ${
                    overlayStyle === s
                      ? 'bg-white text-primary shadow-sm'
                      : 'text-slate-600 hover:text-primary'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setBarMode('indeterminate')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  barMode === 'indeterminate'
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                Sweep
              </button>
              <button
                type="button"
                onClick={() => setBarMode('determinate')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  barMode === 'determinate'
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                Percent
              </button>
            </div>

            <StandardButton
              variant="primary"
              size="compact"
              icon={<RefreshCw className={`w-4 h-4 ${isRefreshingSection ? 'animate-spin' : ''}`} />}
              disabled={isRefreshingSection}
              onClick={() => setIsRefreshingSection(true)}
            >
              {isRefreshingSection ? 'Refreshing...' : 'Simulate Reload'}
            </StandardButton>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <TopProgressBar
            isActive={isRefreshingSection}
            progress={barMode === 'determinate' ? barProgress : undefined}
          />
          <SectionOverlayLoader
            isVisible={isRefreshingSection}
            loaderVariant={overlayStyle}
            label="Syncing literature list..."
          >
            <div className="p-4 divide-y divide-slate-100">
              {[
                {
                  title: 'Attention Is All You Need',
                  meta: 'Vaswani et al. · NeurIPS · 2017',
                  status: 'Indexed',
                },
                {
                  title: 'Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks',
                  meta: 'Lewis et al. · NeurIPS · 2020',
                  status: 'Annotated',
                },
                {
                  title: 'PRISMA 2020 Statement: An Updated Guideline for Reporting Systematic Reviews',
                  meta: 'Page et al. · BMJ · 2021',
                  status: 'Included',
                },
              ].map((item) => (
                <div key={item.title} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-primary truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 mt-0.5">{item.meta}</p>
                  </div>
                  <span className="text-xs font-semibold text-slate-600 shrink-0">{item.status}</span>
                </div>
              ))}
            </div>
          </SectionOverlayLoader>
        </div>
      </div>
    </section>
  );
};
