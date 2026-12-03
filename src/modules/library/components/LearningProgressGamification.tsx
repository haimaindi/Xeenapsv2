import React from 'react';

export interface LearningCapsuleUnit {
  id: string;
  label: string;
  isExplained: boolean;
  isMastered: boolean;
}

interface LearningProgressGamificationProps {
  units: LearningCapsuleUnit[];
  totalUnits: number;
  exploredUnits: number;
  masteredUnits: number;
  progressPercent: number;
  exploredPercent: number;
  activeLanguageName: string;
  onOpenLanguageModal: () => void;
}

const getPercentTextClass = (percent: number): string => {
  if (percent >= 80) return 'text-emerald-300';
  if (percent >= 45) return 'text-amber-300';
  if (percent > 0) return 'text-rose-200';
  return 'text-sky-200';
};

const getProgressWheelStrokeColor = (percent: number): string => {
  if (percent <= 0) return '#0a6399';
  const clamped = Math.max(0, Math.min(100, percent));
  // Smooth HSL interpolation: 0% -> Coral Red (0deg), 50% -> Amber Gold (44deg), 100% -> Emerald Green (148deg)
  const hue = clamped <= 50
    ? Math.round((clamped / 50) * 44)
    : Math.round(44 + ((clamped - 50) / 50) * 104);
  const lightness = clamped <= 50 ? 64 : 58;
  return `hsl(${hue}, 85%, ${lightness}%)`;
};

const getCapsuleColorClass = (unit: LearningCapsuleUnit): string => {
  if (unit.isMastered) return 'bg-emerald-400';
  if (unit.isExplained) return 'bg-amber-400';
  return 'bg-white/20';
};

export const LearningProgressGamification: React.FC<LearningProgressGamificationProps> = ({
  units,
  totalUnits,
  exploredUnits,
  masteredUnits,
  progressPercent,
  exploredPercent,
  activeLanguageName,
  onOpenLanguageModal,
}) => {
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const clampedPercent = Math.max(0, Math.min(100, progressPercent));
  const strokeDashoffset = circumference - (clampedPercent / 100) * circumference;
  const wheelStrokeColor = getProgressWheelStrokeColor(clampedPercent);

  return (
    <section className="bg-primary text-white rounded-2xl border border-primary-dark shadow-sm p-4 sm:p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {/* Pie / Wheel Progress Gauge (Red -> Amber -> Green Gradient) */}
          <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
            <svg
              className="w-16 h-16 -rotate-90"
              viewBox="0 0 60 60"
              aria-label={`Mastery Progress ${clampedPercent}%`}
            >
              <circle
                cx="30"
                cy="30"
                r={radius}
                fill="none"
                stroke="#0a6399"
                strokeWidth="6"
              />
              <circle
                cx="30"
                cy="30"
                r={radius}
                fill="none"
                stroke={wheelStrokeColor}
                strokeWidth="6"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-xs font-bold leading-none ${getPercentTextClass(clampedPercent)}`}>
                {clampedPercent}%
              </span>
            </div>
          </div>

          <div className="space-y-0.5 min-w-0">
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-white">
              Interactive Learning Path
            </h3>
            <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
              Click any chapter or topic below to unlock explanations and verify mastery via post-test.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span className="px-2.5 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/40 text-xs font-semibold text-amber-100">
            Explored: {exploredUnits}/{totalUnits}
          </span>
          <span className="px-2.5 py-1.5 rounded-xl bg-emerald-400/20 border border-emerald-300/40 text-xs font-semibold text-emerald-100">
            Mastered: {masteredUnits}/{totalUnits}
          </span>
          <button
            type="button"
            onClick={onOpenLanguageModal}
            className="min-h-10 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            Language: {activeLanguageName}
          </button>
        </div>
      </div>

      {/* Segmented Dashed Capsules Row */}
      <div className="space-y-2">
        <div
          className="flex items-center gap-1.5 w-full"
          role="progressbar"
          aria-valuenow={clampedPercent}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          {units.map((unit) => (
            <div
              key={unit.id}
              title={`${unit.label} — ${
                unit.isMastered ? 'Mastered' : unit.isExplained ? 'Explored' : 'Not Explored'
              }`}
              className={`flex-1 h-2.5 rounded-full transition-colors duration-300 ${getCapsuleColorClass(
                unit
              )}`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-sky-100">
          <span>
            {exploredPercent === 100
              ? 'All sections unlocked — complete post-tests or mark topics mastered as you review.'
              : `${exploredPercent}% of sections unlocked`}
          </span>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1.5 rounded-full bg-emerald-400" />
              <span>Mastered</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1.5 rounded-full bg-amber-400" />
              <span>Explored</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-1.5 rounded-full bg-white/25" />
              <span>Remaining</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};

export default LearningProgressGamification;
