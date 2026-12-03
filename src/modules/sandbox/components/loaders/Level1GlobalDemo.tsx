import React, { useEffect, useState } from 'react';
import { Copy, Play } from 'lucide-react';
import {
  AppBootLoader,
  GlobalBlockingOverlay,
  RouteShellSkeleton,
  SkeletonMotionStyle,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface Level1GlobalDemoProps {
  motion: SkeletonMotionStyle;
}

export const Level1GlobalDemo: React.FC<Level1GlobalDemoProps> = ({ motion }) => {
  const [showFullscreenBoot, setShowFullscreenBoot] = useState(false);
  const [showFullscreenOverlay, setShowFullscreenOverlay] = useState(false);
  const [fullscreenProgress, setFullscreenProgress] = useState(0);
  const [inlineOverlayActive, setInlineOverlayActive] = useState(true);
  const [inlineProgress, setInlineProgress] = useState(62);
  const [routeVariant, setRouteVariant] = useState<'collection' | 'dashboard' | 'form'>('collection');
  const [loaderStyle, setLoaderStyle] = useState<'spinner' | 'dna'>('dna');

  useEffect(() => {
    if (!showFullscreenBoot) return;
    const timer = window.setTimeout(() => {
      setShowFullscreenBoot(false);
      showXeenapsToast('success', 'App boot simulation completed.');
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [showFullscreenBoot]);

  useEffect(() => {
    if (!showFullscreenOverlay) return;
    setFullscreenProgress(12);
    const interval = window.setInterval(() => {
      setFullscreenProgress((prev) => {
        if (prev >= 100) {
          window.clearInterval(interval);
          setShowFullscreenOverlay(false);
          showXeenapsToast('success', 'Cloud sync completed.');
          return 100;
        }
        return Math.min(100, prev + 18);
      });
    }, 450);
    return () => window.clearInterval(interval);
  }, [showFullscreenOverlay]);

  const handleCopySnippet = () => {
    const snippet = `import { AppBootLoader, RouteShellSkeleton, GlobalBlockingOverlay } from '@ui/components/common/loaders';

// 1. Cold start / Auth check
<AppBootLoader message="Loading Xeenaps" subMessage="Preparing your workspace..." />

// 2. React.Suspense route fallback
<React.Suspense fallback={<RouteShellSkeleton variant="${routeVariant}" />}>
  <Routes>...</Routes>
</React.Suspense>

// 3. Blocking save / sync overlay
<GlobalBlockingOverlay isVisible={isSaving} title="Saving Changes" progress={progress} onCancel={handleCancel} />`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'Level 1 snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Level 1. Global Application & Route Shell
          </h2>
          <p className="text-xs text-slate-500">
            Used for cold app boot, authentication gates, React.Suspense route transitions, and critical blocking saves.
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* 1A. AppBootLoader */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary">1A. AppBootLoader</h3>
              <p className="text-xs text-slate-500">Initial session check and brand splash state.</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
                {(['spinner', 'dna'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setLoaderStyle(s)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold uppercase transition-colors cursor-pointer ${
                      loaderStyle === s
                        ? 'bg-white text-primary shadow-sm'
                        : 'text-slate-600 hover:text-primary'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <StandardButton
                variant="primary"
                size="compact"
                icon={<Play className="w-4 h-4" />}
                onClick={() => setShowFullscreenBoot(true)}
              >
                Test Fullscreen
              </StandardButton>
            </div>
          </div>
          <AppBootLoader
            isFullscreen={false}
            loaderVariant={loaderStyle}
            message="Loading Xeenaps"
            subMessage="Preparing your workspace..."
          />
        </div>

        {/* 1B. GlobalBlockingOverlay */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-primary">1B. GlobalBlockingOverlay</h3>
              <p className="text-xs text-slate-500">Critical cloud mutation with deterministic progress & cancel.</p>
            </div>
            <StandardButton
              variant="outline"
              size="compact"
              icon={<Play className="w-4 h-4" />}
              onClick={() => setShowFullscreenOverlay(true)}
            >
              Test Fullscreen
            </StandardButton>
          </div>

          <div className="relative h-64 rounded-2xl border border-slate-200 bg-slate-50 p-5 overflow-hidden">
            <div className="space-y-2 opacity-60">
              <div className="h-4 w-40 rounded-md bg-slate-200" />
              <div className="h-3 w-full rounded-md bg-slate-200" />
              <div className="h-3 w-4/5 rounded-md bg-slate-200" />
              <div className="h-24 w-full rounded-xl bg-white border border-slate-200" />
            </div>

            {!inlineOverlayActive && (
              <div className="absolute inset-0 flex items-center justify-center">
                <StandardButton
                  variant="primary"
                  size="compact"
                  onClick={() => setInlineOverlayActive(true)}
                >
                  Restore Overlay Preview
                </StandardButton>
              </div>
            )}

            <GlobalBlockingOverlay
              isFullscreen={false}
              isVisible={inlineOverlayActive}
              loaderVariant={loaderStyle}
              title="Saving Changes"
              message="Uploading attachments and syncing metadata..."
              progress={inlineProgress}
              onCancel={() => {
                setInlineOverlayActive(false);
                showXeenapsToast('info', 'Blocking overlay cancelled.');
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Preview Progress:</span>
            <div className="flex items-center gap-1.5">
              {[20, 48, 76, 100].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setInlineOverlayActive(true);
                    setInlineProgress(val);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    inlineProgress === val && inlineOverlayActive
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {val}%
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 1C. RouteShellSkeleton */}
      <div className="space-y-3 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-primary">1C. RouteShellSkeleton</h3>
            <p className="text-xs text-slate-500">
              Structure-matched React.Suspense fallback to prevent blank flash between routes.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['collection', 'dashboard', 'form'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setRouteVariant(v)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  routeVariant === v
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
          <RouteShellSkeleton variant={routeVariant} motion={motion} />
        </div>
      </div>

      {showFullscreenBoot && (
        <AppBootLoader
          isFullscreen
          loaderVariant={loaderStyle}
          message="Loading Xeenaps"
          subMessage="Testing fullscreen boot state..."
        />
      )}

      <GlobalBlockingOverlay
        isFullscreen
        isVisible={showFullscreenOverlay}
        loaderVariant={loaderStyle}
        title="Syncing Workspace"
        message="Simulating fullscreen blocking operation..."
        progress={fullscreenProgress}
        onCancel={() => {
          setShowFullscreenOverlay(false);
          showXeenapsToast('warning', 'Fullscreen operation cancelled.');
        }}
      />
    </section>
  );
};
