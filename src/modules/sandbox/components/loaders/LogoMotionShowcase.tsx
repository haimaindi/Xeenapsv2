import React, { useState } from 'react';
import { Copy, Play } from 'lucide-react';
import {
  GlobalStartupLoader,
  LogoDashLoader,
  LogoFlipLoader,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export const LogoMotionShowcase: React.FC = () => {
  const [size, setSize] = useState<'sm' | 'md' | 'lg'>('md');
  const [showStageGuides, setShowStageGuides] = useState(true);
  const [showStartupTest, setShowStartupTest] = useState(false);

  const handleCopySnippet = () => {
    const snippet = `import { LogoFlipLoader, LogoDashLoader, GlobalStartupLoader } from '@ui/components/common/loaders';

// 1. Horizontal then Vertical 3D Flip Loop
<LogoFlipLoader size="${size}" label="Syncing Workspace" />

// 2. Ground Emerge -> Roll Dash -> Brake -> Sky Jump Loop
<LogoDashLoader size="${size}" showStageGuides={${showStageGuides}} label="Preparing Workspace" />

// 3. Global 3-Loop Startup Sequence
<GlobalStartupLoader isActive={showStartup} isAppReady={isReady} minLoops={3} onComplete={handleDone} />`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'Logo motion snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Brand Logo Motion Loaders
          </h2>
          <p className="text-xs text-slate-500">
            Custom choreographed animations using the Xeenaps logo icon for brand splash screens and engaging wait states.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StandardButton
            variant="primary"
            size="compact"
            icon={<Play className="w-4 h-4" />}
            onClick={() => setShowStartupTest(true)}
          >
            Test 3-Loop Startup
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

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-4">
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
          <span className="text-xs font-semibold text-slate-500">Dash Stage Boundary:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setShowStageGuides(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                showStageGuides
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Show Ground & Ceiling
            </button>
            <button
              type="button"
              onClick={() => setShowStageGuides(false)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                !showStageGuides
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Clean Surface
            </button>
          </div>
        </div>
      </div>

      {/* Two Showcase Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Horizontal + Vertical Flip Loop */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-primary">
              1. Dual-Axis Flip (Horizontal → Vertical Loop)
            </h3>
            <p className="text-xs text-slate-500">
              Rotates cleanly across the horizontal axis, settles briefly, then flips vertically in a continuous loop.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-8 flex items-center justify-center h-48">
            <LogoFlipLoader
              size={size}
              label="Syncing Workspace"
              subLabel="Flipping horizontal and vertical axes..."
            />
          </div>
        </div>

        {/* Card 2: 5-Step Ground-to-Sky Choreography */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-primary">
              2. Kinetic Dash (Emerge → Roll → Brake → Sky Launch)
            </h3>
            <p className="text-xs text-slate-500">
              Emerges from underground, winds back, rolls like a wheel, brakes abruptly, crouches, and launches past the ceiling.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 flex items-center justify-center h-48">
            <LogoDashLoader
              size={size}
              showStageGuides={showStageGuides}
              label="Preparing Workspace"
              subLabel="1. Emerge · 2. Wind-up · 3. Roll · 4. Brake · 5. Launch"
            />
          </div>
        </div>
      </div>

      <GlobalStartupLoader
        isActive={showStartupTest}
        isAppReady={true}
        minLoops={3}
        onComplete={() => {
          setShowStartupTest(false);
          showXeenapsToast('success', '3-loop startup sequence completed.');
        }}
      />
    </section>
  );
};
