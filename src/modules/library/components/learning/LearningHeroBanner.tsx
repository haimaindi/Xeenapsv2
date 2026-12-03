import React from 'react';
import {
  ArrowLeft,
  Award,
  BookOpen,
  Flame,
  Play,
  TrendingUp,
} from 'lucide-react';
import { LibraryItem, LibraryLearningState } from '@logic/types';
import { MasteryLevelInfo } from '@logic/utils';
import { formatUserDate } from '@logic/utils';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';

interface LearningHeroBannerProps {
  item: LibraryItem;
  learningState: LibraryLearningState | null;
  levelInfo: MasteryLevelInfo;
  hasContent: boolean;
  onBack: () => void;
  onOpenCollection: () => void;
  onTakePretest: () => void;
  onInspectPretest: () => void;
  onQuickStartQuiz: () => void;
  isLoadingSession: boolean;
}

const getWheelStrokeColor = (percent: number): string => {
  if (percent <= 0) return '#0a6399';
  const clamped = Math.max(0, Math.min(100, percent));
  const hue =
    clamped <= 50
      ? Math.round((clamped / 50) * 44)
      : Math.round(44 + ((clamped - 50) / 50) * 104);
  const lightness = clamped <= 50 ? 64 : 58;
  return `hsl(${hue}, 85%, ${lightness}%)`;
};

const COURSE_STATUS_LABELS: Record<string, string> = {
  not_started: 'Not Started',
  active: 'Active Review',
  completed: 'Completed',
  paused: 'Paused',
};

export const LearningHeroBanner: React.FC<LearningHeroBannerProps> = ({
  item,
  learningState,
  levelInfo,
  hasContent,
  onBack,
  onOpenCollection,
  onTakePretest,
  onInspectPretest,
  onQuickStartQuiz,
  isLoadingSession,
}) => {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clampedPercent = Math.max(0, Math.min(100, levelInfo.compositeMasteryPercent));
  const strokeDashoffset = circumference - (clampedPercent / 100) * circumference;
  const wheelStrokeColor = getWheelStrokeColor(clampedPercent);

  const hasPretest =
    learningState?.pretestScore !== null &&
    learningState?.pretestScore !== undefined;

  return (
    <div className="space-y-4" data-tour="library-perf-hero">
      {/* Top Page Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back</span>
          </button>

          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
              Learning Performance
            </h1>
            <p className="text-xs text-slate-500 truncate">{item.title}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <TourTriggerButton tourId="library-performance" capsuleAlign="left" />

          <button
            type="button"
            onClick={onOpenCollection}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white border border-primary shadow-sm text-xs font-bold transition-colors cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" />
            <span>Open Collection</span>
          </button>

          <button
            type="button"
            onClick={onQuickStartQuiz}
            disabled={!hasContent}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 shrink-0" />
            <span>Quick Quiz</span>
          </button>
        </div>
      </div>

      {/* Gamified Mastery Hero Card */}
      <section className="rounded-2xl bg-primary text-white border border-primary-dark shadow-sm p-5 md:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Gauge + Level & XP Track */}
          <div className="lg:col-span-7 flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="relative w-24 h-24 shrink-0 flex items-center justify-center mx-auto sm:mx-0">
              <svg
                className="w-24 h-24 -rotate-90"
                viewBox="0 0 84 84"
                aria-label={`Overall Mastery ${clampedPercent}%`}
              >
                <circle
                  cx="42"
                  cy="42"
                  r={radius}
                  fill="none"
                  stroke="#0a6399"
                  strokeWidth="7"
                />
                <circle
                  cx="42"
                  cy="42"
                  r={radius}
                  fill="none"
                  stroke={wheelStrokeColor}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xl font-bold leading-none tabular-nums">
                  {clampedPercent}%
                </span>
                <span className="text-xs text-sky-200 mt-0.5">Mastery</span>
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-secondary shrink-0" />
                  <h2 className="text-sm font-bold text-white">
                    Level {levelInfo.level} · {levelInfo.title}
                  </h2>
                </div>
                <span className="text-xs font-semibold text-sky-100 tabular-nums">
                  {levelInfo.totalXp} / {levelInfo.nextLevelXp} XP
                </span>
              </div>

              <div
                className="w-full h-2.5 rounded-full bg-white/15 overflow-hidden"
                role="progressbar"
                aria-valuenow={levelInfo.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-secondary transition-all duration-500"
                  style={{ width: `${levelInfo.progressPercent}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-sky-100 tabular-nums">
                <span>
                  Status: {COURSE_STATUS_LABELS[learningState?.courseStatus || 'not_started'] || 'Not Started'}
                </span>
                <span>·</span>
                <span>{learningState?.attemptCount || 0} sessions completed</span>
                {levelInfo.pretestDelta !== null && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-300">
                      <TrendingUp className="w-3.5 h-3.5" />
                      {levelInfo.pretestDelta >= 0
                        ? `+${levelInfo.pretestDelta}% vs Pre-test`
                        : `${levelInfo.pretestDelta}% vs Pre-test`}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right Key Stats Grid */}
          <div className="lg:col-span-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1">
              <p className="text-xs text-sky-200">Pre-test</p>
              <p className="text-xl font-bold text-white tabular-nums">
                {hasPretest ? `${learningState?.pretestScore}%` : '—'}
              </p>
              {hasPretest ? (
                <button
                  type="button"
                  onClick={onInspectPretest}
                  disabled={isLoadingSession}
                  className="text-xs font-semibold text-secondary hover:underline cursor-pointer disabled:opacity-50"
                >
                  Review Key
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onTakePretest}
                  disabled={!hasContent}
                  className="text-xs font-semibold text-secondary hover:underline cursor-pointer disabled:opacity-50"
                >
                  Take Pre-test
                </button>
              )}
            </div>

            <div className="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1">
              <p className="text-xs text-sky-200">Best Score</p>
              <p className="text-xl font-bold text-emerald-300 tabular-nums">
                {learningState?.bestScore !== null &&
                learningState?.bestScore !== undefined
                  ? `${learningState.bestScore}%`
                  : '—'}
              </p>
              <p className="text-xs text-sky-200 tabular-nums truncate">
                {learningState?.latestScore !== null &&
                learningState?.latestScore !== undefined
                  ? `Last ${learningState.latestScore}%`
                  : 'No recall yet'}
              </p>
            </div>

            <div className="rounded-xl bg-white/10 border border-white/15 p-3 space-y-1">
              <p className="text-xs text-sky-200">Streak</p>
              <div className="flex items-center gap-1">
                <Flame className="w-4 h-4 text-secondary shrink-0" />
                <p className="text-xl font-bold text-white tabular-nums">
                  {learningState?.streakCount || 0}
                </p>
              </div>
              <p className="text-xs text-sky-200 tabular-nums truncate">
                {learningState?.nextReviewAt
                  ? `Due ${formatUserDate(learningState.nextReviewAt)}`
                  : 'Unscheduled'}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
