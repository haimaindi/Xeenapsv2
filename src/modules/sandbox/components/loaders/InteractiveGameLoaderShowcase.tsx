import React, { useEffect, useState } from 'react';
import { Copy, Play } from 'lucide-react';
import {
  FullscreenGameLoader,
  GameLoaderMode,
  LoaderGameType,
  useTransparentLogoSrc,
} from '@ui/components/common/loaders';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { showXeenapsToast } from '@logic/utils/toastUtils';

const MODE_OPTIONS: { id: GameLoaderMode; label: string }[] = [
  { id: 'insights', label: 'Insights' },
  { id: 'outline', label: 'Outline' },
  { id: 'mindmap', label: 'Mindmap' },
  { id: 'audio', label: 'Audio' },
  { id: 'questions', label: 'Questions' },
];

const DURATION_OPTIONS = [5, 10, 20] as const;

export const InteractiveGameLoaderShowcase: React.FC = () => {
  const logoSrc = useTransparentLogoSrc();
  const [selectedGame, setSelectedGame] = useState<LoaderGameType>('flappy');
  const [selectedMode, setSelectedMode] = useState<GameLoaderMode>('insights');
  const [simulatedSeconds, setSimulatedSeconds] = useState<number>(8);
  const [isOpen, setIsOpen] = useState(false);
  const [isProcessComplete, setIsProcessComplete] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setIsProcessComplete(false);
    const timer = window.setTimeout(() => {
      setIsProcessComplete(true);
    }, simulatedSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [isOpen, simulatedSeconds]);

  const launchLoader = (game: LoaderGameType) => {
    setSelectedGame(game);
    setIsProcessComplete(false);
    setIsOpen(true);
  };

  const handleCopySnippet = () => {
    const snippet = `import { FullscreenGameLoader } from '@ui/components/common/loaders';

<FullscreenGameLoader
  isOpen={isLoadingOpen}
  isProcessComplete={isTaskDone}
  initialGame="${selectedGame}"
  mode="${selectedMode}"
  onCancel={handleAbortProcess}
  onClose={() => setIsLoadingOpen(false)}
/>`;
    navigator.clipboard.writeText(snippet);
    showXeenapsToast('success', 'FullscreenGameLoader snippet copied to clipboard.');
  };

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-primary">
            Interactive Fullscreen Game Loaders
          </h2>
          <p className="text-xs text-slate-500">
            Fullscreen viewport-adaptive mini-games with looping status copy, cancel guard, and pause-on-complete confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StandardButton
            variant="primary"
            size="compact"
            icon={<Play className="w-4 h-4" />}
            onClick={() => launchLoader(selectedGame)}
          >
            Launch Fullscreen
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

      {/* Simulation Controls */}
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Default Game:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSelectedGame('flappy')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                selectedGame === 'flappy'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Flappy Logo
            </button>
            <button
              type="button"
              onClick={() => setSelectedGame('snake')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                selectedGame === 'snake'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Snake
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Looping Copy:</span>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {MODE_OPTIONS.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMode(m.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === m.id
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-500">Simulated Load:</span>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {DURATION_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSimulatedSeconds(sec)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold font-mono tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                  simulatedSeconds === sec
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Two Interactive Preview Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card 1: Flappy Logo */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-primary">
                01. Flappy Logo (Rotating Brand Icon)
              </h3>
              <p className="text-xs text-slate-500">
                Tap screen, click, or press Space to lift the rotating Xeenaps logo through vibrant pipes across any screen ratio.
              </p>
            </div>
            <StandardButton
              variant="primary"
              size="compact"
              icon={<Play className="w-3.5 h-3.5" />}
              onClick={() => launchLoader('flappy')}
            >
              Play
            </StandardButton>
          </div>

          {/* Live Stylized Pixel Mario Primary Preview */}
          <div
            onClick={() => launchLoader('flappy')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                launchLoader('flappy');
              }
            }}
            className="relative h-44 rounded-xl border-2 border-primary overflow-hidden cursor-pointer group bg-gradient-to-b from-sky-200 via-sky-100 to-sky-50 select-none"
          >
            {/* Pixel Sun */}
            <div className="absolute top-3 right-6 w-5 h-5 bg-secondary border-2 border-amber-400" />

            {/* Stepped Pixel Clouds */}
            <div className="absolute top-5 left-8 w-14 h-4 bg-white border-b-2 border-sky-200">
              <div className="absolute -top-2 left-3 w-7 h-2 bg-white" />
            </div>
            <div className="absolute top-10 right-24 w-12 h-3.5 bg-white border-b-2 border-sky-200">
              <div className="absolute -top-1.5 left-2.5 w-6 h-1.5 bg-white" />
            </div>

            {/* Primary-Themed Pixel Pipes */}
            <div className="absolute top-0 right-20 w-10 h-14 bg-primary border-2 border-primary-dark">
              <div className="w-2 h-full bg-sky-400/50 ml-1" />
              <div className="absolute -bottom-2 -left-1 -right-1 h-4 bg-primary border-2 border-primary-dark" />
            </div>
            <div className="absolute bottom-6 right-20 w-10 h-14 bg-sky-600 border-2 border-sky-900">
              <div className="w-2 h-full bg-sky-300/50 ml-1" />
              <div className="absolute -top-2 -left-1 -right-1 h-4 bg-sky-600 border-2 border-sky-900" />
            </div>
            <div className="absolute top-0 right-4 w-10 h-20 bg-amber-600 border-2 border-amber-950">
              <div className="w-2 h-full bg-secondary/70 ml-1" />
              <div className="absolute -bottom-2 -left-1 -right-1 h-4 bg-amber-600 border-2 border-amber-950" />
            </div>

            {/* Transparent Rotating Xeenaps Logo (No White Background, No Shadow) */}
            <div className="absolute left-12 top-1/2 -translate-y-1/2 w-12 h-12 flex items-center justify-center group-hover:scale-110 transition-transform">
              <img
                src={logoSrc}
                alt="Rotating Xeenaps Logo"
                className="w-11 h-11 object-contain animate-spin"
                style={{ animationDuration: '3.2s' }}
              />
            </div>

            {/* Primary Pixel Brick Ground */}
            <div className="absolute bottom-0 inset-x-0 h-6 bg-primary border-t-4 border-sky-500 flex items-center justify-around">
              <span className="w-3 h-1 bg-secondary/80" />
              <span className="w-3 h-1 bg-secondary/80" />
              <span className="w-3 h-1 bg-secondary/80" />
              <span className="w-3 h-1 bg-secondary/80" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Touch to Flap</span>
            <span aria-hidden="true">·</span>
            <span>Fullscreen Fit</span>
            <span aria-hidden="true">·</span>
            <span>Pause on Complete</span>
          </div>
        </div>

        {/* Card 2: Fullscreen Snake */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-primary">
                02. Fullscreen Adaptive Snake
              </h3>
              <p className="text-xs text-slate-500">
                Dynamic grid calculates optimal rows & columns for any mobile, tablet, or desktop viewport with swipe and D-Pad support.
              </p>
            </div>
            <StandardButton
              variant="outline"
              size="compact"
              icon={<Play className="w-3.5 h-3.5" />}
              onClick={() => launchLoader('snake')}
            >
              Play
            </StandardButton>
          </div>

          {/* Live Stylized Snake Preview */}
          <div
            onClick={() => launchLoader('snake')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                launchLoader('snake');
              }
            }}
            className="relative h-44 rounded-xl border border-slate-200 bg-slate-50 overflow-hidden cursor-pointer group flex items-center justify-center select-none"
          >
            <div className="flex items-center gap-1 group-hover:scale-105 transition-transform">
              <span className="w-5 h-5 rounded bg-primary" />
              <span className="w-5 h-5 rounded bg-primary" />
              <span className="w-5 h-5 rounded bg-primary" />
              <span className="w-5 h-5 rounded bg-primary-dark relative flex items-center justify-end pr-0.5">
                <span className="w-1 h-1 rounded-full bg-secondary" />
              </span>
              <span className="w-8" />
              <span className="w-4 h-4 rounded bg-secondary border-2 border-primary" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Swipe / Arrows / D-Pad</span>
            <span aria-hidden="true">·</span>
            <span>Dynamic Grid</span>
            <span aria-hidden="true">·</span>
            <span>Pause on Complete</span>
          </div>
        </div>
      </div>

      <FullscreenGameLoader
        isOpen={isOpen}
        isProcessComplete={isProcessComplete}
        initialGame={selectedGame}
        mode={selectedMode}
        onCancel={() => {
          setIsOpen(false);
          setIsProcessComplete(false);
          showXeenapsToast('warning', 'Simulated process cancelled.');
        }}
        onClose={() => {
          setIsOpen(false);
          setIsProcessComplete(false);
          showXeenapsToast('success', 'Loader closed after process completion.');
        }}
      />
    </section>
  );
};

export default InteractiveGameLoaderShowcase;
