import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import { SkeletonMotionStyle } from '@ui/components/common/loaders';
import { DnaLoaderShowcase } from './components/loaders/DnaLoaderShowcase';
import { InteractiveGameLoaderShowcase } from './components/loaders/InteractiveGameLoaderShowcase';
import { LogoMotionShowcase } from './components/loaders/LogoMotionShowcase';
import { Level1GlobalDemo } from './components/loaders/Level1GlobalDemo';
import { Level2PageDemo } from './components/loaders/Level2PageDemo';
import { Level3SectionDemo } from './components/loaders/Level3SectionDemo';
import { Level4ItemDemo } from './components/loaders/Level4ItemDemo';
import { Level5MicroDemo } from './components/loaders/Level5MicroDemo';

type LevelFilter = 'all' | '1' | '2' | '3' | '4' | '5';

const LEVEL_CATALOG: { id: Exclude<LevelFilter, 'all'>; name: string; scope: string }[] = [
  { id: '1', name: '01. Global & Route Shell', scope: 'App boot, Suspense fallback, blocking sync' },
  { id: '2', name: '02. Page & Workspace', scope: 'Full-module initial load skeletons' },
  { id: '3', name: '03. Section & Container', scope: 'Tab switches, reload scrim, top bar' },
  { id: '4', name: '04. Item & Media', scope: 'Rows, mobile cards, load more, assets' },
  { id: '5', name: '05. Micro & Controls', scope: 'Buttons, field check, upload, inline AI' },
];

export const LoaderSandboxMain: React.FC = () => {
  const [activeLevel, setActiveLevel] = useState<LevelFilter>('all');
  const [motionStyle, setMotionStyle] = useState<SkeletonMotionStyle>('pulse');

  const showLevel = (lvl: Exclude<LevelFilter, 'all'>) =>
    activeLevel === 'all' || activeLevel === lvl;

  return (
    <div className="w-full max-w-6xl mx-auto p-4 md:p-6 space-y-6 bg-white">
      {/* Header */}
      <div className="border-b border-slate-200 pb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-primary tracking-tight">
              Loader & Skeleton Architecture
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-600">
            5-Level Hierarchy · Calm Enterprise System · Ready to import from @ui/components/common/loaders
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Skeleton Motion:</span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setMotionStyle('pulse')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  motionStyle === 'pulse'
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                Calm Pulse
              </button>
              <button
                type="button"
                onClick={() => setMotionStyle('shimmer')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  motionStyle === 'shimmer'
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                Brand Shimmer
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Hierarchy Navigation Strip */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Filter Hierarchy Level
          </span>
          {activeLevel !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveLevel('all')}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Show All 5 Levels
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {LEVEL_CATALOG.map((item) => {
            const isSelected = activeLevel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveLevel(isSelected ? 'all' : item.id)}
                className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1 ${
                  isSelected
                    ? 'bg-primary text-white border-primary shadow-sm'
                    : 'bg-slate-50/70 text-primary border-slate-200 hover:bg-white hover:border-slate-300'
                }`}
              >
                <p className="text-xs font-bold leading-snug">{item.name}</p>
                <p
                  className={`text-xs leading-relaxed ${
                    isSelected ? 'text-white/80' : 'text-slate-500'
                  }`}
                >
                  {item.scope}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Custom Brand & DNA Loaders + Level Sections */}
      <div className="space-y-6">
        {activeLevel === 'all' && <InteractiveGameLoaderShowcase />}
        {activeLevel === 'all' && <LogoMotionShowcase />}
        {activeLevel === 'all' && <DnaLoaderShowcase />}
        {showLevel('1') && <Level1GlobalDemo motion={motionStyle} />}
        {showLevel('2') && <Level2PageDemo motion={motionStyle} />}
        {showLevel('3') && <Level3SectionDemo motion={motionStyle} />}
        {showLevel('4') && <Level4ItemDemo motion={motionStyle} />}
        {showLevel('5') && <Level5MicroDemo />}
      </div>
    </div>
  );
};

export default LoaderSandboxMain;
