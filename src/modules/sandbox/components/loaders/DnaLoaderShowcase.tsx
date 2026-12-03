import React, { useEffect, useState } from 'react';
import { Copy, Play } from 'lucide-react';
import { AppBootLoader, DnaLoader } from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export const DnaLoaderShowcase: React.FC = () => {
  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>('vertical');
  const [size, setSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [rungs, setRungs] = useState<8 | 10 | 12>(12);
  const [showRungs, setShowRungs] = useState(true);
  const [showFullscreenPreview, setShowFullscreenPreview] = useState(false);

  useEffect(() => {
    if (!showFullscreenPreview) return;
    const timer = window.setTimeout(() => {
      setShowFullscreenPreview(false);
      showXeenapsToast('success', 'DNA fullscreen boot preview finished.');
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [showFullscreenPreview]);

  const handleCopySnippet = () => {
    const snippet = `import { DnaLoader } from '@ui/components/common/loaders';

<DnaLoader
  size="${size}"
  orientation="${orientation}"
  rungs={${rungs}}
  showRungs={${showRungs}}
  label="Synthesizing Literature"
  subLabel="Mapping concept connections..."
/>`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'DNA loader snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            DNA Double-Helix Loader
          </h2>
          <p className="text-xs text-slate-500">
            Animated sinusoidal double-helix loader in Xeenaps primary color for research, AI synthesis, and global boot states.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StandardButton
            variant="primary"
            size="compact"
            icon={<Play className="w-4 h-4" />}
            onClick={() => setShowFullscreenPreview(true)}
          >
            Test Fullscreen
          </StandardButton>
          <StandardButton
            variant="outline"
            size="compact"
            icon={<Copy className="w-4 h-4" />}
            onClick={handleCopySnippet}
          >
            Copy Usage
          </StandardButton>
        </div>
      </div>

      {/* Interactive Controls */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Orientation:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['vertical', 'horizontal'] as const).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOrientation(o)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  orientation === o
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {o}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Size:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['sm', 'md', 'lg'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSize(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold uppercase transition-colors cursor-pointer ${
                  size === s
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Rungs:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {([8, 10, 12] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRungs(r)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold font-mono transition-colors cursor-pointer ${
                  rungs === r
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Connectors:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setShowRungs(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                showRungs
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              With Bonds
            </button>
            <button
              type="button"
              onClick={() => setShowRungs(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                !showRungs
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Dots Only
            </button>
          </div>
        </div>
      </div>

      {/* Live Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Main Interactive Stage */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/70 p-8 flex items-center justify-center min-h-full">
          <DnaLoader
            size={size}
            orientation={orientation}
            rungs={rungs}
            showRungs={showRungs}
            label="Analyzing Knowledge Graph"
            subLabel="Matching concepts across your library..."
          />
        </div>

        {/* Scale & Surface Matrix */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col items-center justify-center gap-3">
            <span className="text-xs font-semibold text-slate-500">Vertical · Dots Only</span>
            <DnaLoader size="md" orientation="vertical" rungs={12} showRungs={false} />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col items-center justify-center gap-3">
            <span className="text-xs font-semibold text-slate-500">Vertical · Bonded</span>
            <DnaLoader size="md" orientation="vertical" rungs={10} showRungs />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col items-center justify-center gap-3">
            <span className="text-xs font-semibold text-slate-500">Horizontal · Compact</span>
            <DnaLoader size="sm" orientation="horizontal" rungs={10} showRungs />
          </div>

          <div className="rounded-2xl border border-primary bg-primary p-5 flex flex-col items-center justify-center gap-3">
            <span className="text-xs font-semibold text-white/80">Inverted · On Primary</span>
            <DnaLoader size="sm" orientation="horizontal" tone="white" rungs={10} showRungs />
          </div>
        </div>
      </div>

      {showFullscreenPreview && (
        <AppBootLoader
          isFullscreen
          loaderVariant="dna"
          message="Loading Xeenaps"
          subMessage="Sequencing your knowledge workspace..."
        />
      )}
    </section>
  );
};
