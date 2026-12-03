import React, { useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  StopCircle,
  TrendingUp,
} from 'lucide-react';
import {
  ActiveRecallMode,
  LibraryLearningSession,
  LibraryLearningState,
} from '@logic/types';
import {
  buildScoreTrajectory,
  computeSpacedRepetitionLadder,
  formatLocalDateInput,
  formatUserDate,
} from '@logic/utils';

interface LearningTrajectoryAndLadderProps {
  learningState: LibraryLearningState | null;
  sessions: LibraryLearningSession[];
  scheduleDateInput: string;
  onChangeScheduleDate: (val: string) => void;
  onSaveSchedule: (action: 'reschedule' | 'complete', overrideDate?: string) => Promise<void>;
  isSavingSchedule: boolean;
  onInspectSessionById: (sessionId: string) => void;
  onTakePretest: () => void;
  hasContent: boolean;
}

const MODE_SHORT_LABELS: Record<ActiveRecallMode, string> = {
  pretest: 'Pre-test',
  quiz: 'Quiz',
  flashcard: 'Flashcard',
  brain_dump: 'Brain Dump',
  feynman: 'Feynman',
};

export const LearningTrajectoryAndLadder: React.FC<
  LearningTrajectoryAndLadderProps
> = ({
  learningState,
  sessions,
  scheduleDateInput,
  onChangeScheduleDate,
  onSaveSchedule,
  isSavingSchedule,
  onInspectSessionById,
  onTakePretest,
  hasContent,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [trajectoryFilter, setTrajectoryFilter] = useState<'all' | 'mastery'>('all');
  const inputRef = useRef<HTMLInputElement>(null);

  const trajectory = useMemo(
    () => buildScoreTrajectory(sessions, trajectoryFilter),
    [sessions, trajectoryFilter]
  );
  const hasDrillPoints = useMemo(
    () =>
      sessions.some(
        (s) =>
          s.sessionPurpose === 'drill' ||
          Boolean(s.customFocus?.trim()) ||
          s.scope === 'explored_only'
      ),
    [sessions]
  );
  const ladderSteps = useMemo(
    () => computeSpacedRepetitionLadder(learningState),
    [learningState]
  );

  const scheduledDaysFromNow = useMemo(() => {
    if (!scheduleDateInput) return null;
    const parts = scheduleDateInput.split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
    const target = new Date(parts[0], parts[1] - 1, parts[2]);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  }, [scheduleDateInput]);

  const pretestBaseline =
    learningState?.pretestScore !== null &&
    learningState?.pretestScore !== undefined
      ? learningState.pretestScore
      : null;

  // Responsive SVG coordinate mapping (viewBox 0 0 560 180)
  const chartData = useMemo(() => {
    if (trajectory.length === 0) return null;
    const width = 560;
    const height = 170;
    const padX = 28;
    const padTop = 20;
    const padBottom = 26;
    const plotW = width - padX * 2;
    const plotH = height - padTop - padBottom;

    const points = trajectory.map((pt, idx) => {
      const x =
        trajectory.length === 1
          ? width / 2
          : padX + (idx / (trajectory.length - 1)) * plotW;
      const y = padTop + ((100 - pt.score) / 100) * plotH;
      return { ...pt, x, y };
    });

    const masteryPoints = points.filter((p) => p.sessionPurpose === 'mastery');
    const lineSource = masteryPoints.length >= 2 ? masteryPoints : masteryPoints.length === 0 ? points : [];
    const isDashedConnector = masteryPoints.length === 0 && points.length >= 2;

    const linePath = lineSource
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      masteryPoints.length > 1
        ? `${linePath} L ${masteryPoints[masteryPoints.length - 1].x.toFixed(1)} ${(
            padTop + plotH
          ).toFixed(1)} L ${masteryPoints[0].x.toFixed(1)} ${(
            padTop + plotH
          ).toFixed(1)} Z`
        : '';

    const pretestY =
      pretestBaseline !== null
        ? padTop + ((100 - Math.max(0, Math.min(100, pretestBaseline))) / 100) * plotH
        : null;

    return {
      width,
      height,
      padX,
      padTop,
      plotW,
      plotH,
      points,
      linePath,
      areaPath,
      isDashedConnector,
      pretestY,
    };
  }, [trajectory, pretestBaseline]);

  const activeHoverPoint =
    hoveredIdx !== null && chartData?.points[hoveredIdx]
      ? chartData.points[hoveredIdx]
      : chartData?.points[chartData.points.length - 1] || null;

  const applyPresetDays = async (days: number) => {
    const target = new Date();
    target.setDate(target.getDate() + days);
    const formatted = formatLocalDateInput(target);
    onChangeScheduleDate(formatted);
    if (learningState) {
      await onSaveSchedule('reschedule', formatted);
    }
  };

  return (
    <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      {/* Left: Score Trajectory Interactive Chart */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 md:p-5 flex flex-col justify-between space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-primary shrink-0" />
            <h2 className="text-sm font-bold text-primary">Score Trajectory</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasDrillPoints && (
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setHoveredIdx(null);
                    setTrajectoryFilter('all');
                  }}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                    trajectoryFilter === 'all'
                      ? 'bg-primary text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHoveredIdx(null);
                    setTrajectoryFilter('mastery');
                  }}
                  className={`px-2 py-0.5 rounded-md font-semibold transition-colors cursor-pointer ${
                    trajectoryFilter === 'mastery'
                      ? 'bg-primary text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Mastery
                </button>
              </div>
            )}

            {activeHoverPoint && (
              <div className="text-xs text-slate-600 tabular-nums">
                <span className="font-bold text-slate-900">
                  #{activeHoverPoint.attemptNumber} · {MODE_SHORT_LABELS[activeHoverPoint.mode]}
                </span>
                {activeHoverPoint.sessionPurpose === 'drill' && (
                  <span className="text-sky-700 font-semibold ml-1">· Focused</span>
                )}
                <span className="text-slate-400 mx-1.5">·</span>
                <span className="font-bold text-primary">
                  {activeHoverPoint.score}%
                  {activeHoverPoint.questionCount > 0
                    ? ` (${activeHoverPoint.correctCount}/${activeHoverPoint.questionCount})`
                    : ''}
                </span>
                <span className="text-slate-400 mx-1.5">·</span>
                <span>{formatUserDate(activeHoverPoint.completedAt)}</span>
              </div>
            )}
          </div>
        </div>

        {!chartData ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 space-y-2.5">
            <p className="text-xs font-medium text-slate-600 max-w-sm">
              {trajectoryFilter === 'mastery' && sessions.length > 0
                ? 'No full-document Mastery sessions yet. Switch to All to view Focused practice sessions, or launch a Full Document check.'
                : 'Complete a diagnostic Pre-test or Active Recall check to unlock your retention curve.'}
            </p>
            {trajectoryFilter === 'mastery' && sessions.length > 0 ? (
              <button
                type="button"
                onClick={() => setTrajectoryFilter('all')}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-primary transition-colors cursor-pointer"
              >
                Show All Sessions
              </button>
            ) : (
              <button
                type="button"
                onClick={onTakePretest}
                disabled={!hasContent}
                className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Take Pre-test Now
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="w-full overflow-hidden rounded-xl bg-slate-50/70 border border-slate-100 p-2">
              <svg
                viewBox={`0 0 ${chartData.width} ${chartData.height}`}
                className="w-full h-44"
                role="img"
                aria-label="Session score progression chart"
              >
                {/* Horizontal percentage gridlines */}
                {[0, 50, 80, 100].map((val) => {
                  const y =
                    chartData.padTop + ((100 - val) / 100) * chartData.plotH;
                  return (
                    <g key={val}>
                      <line
                        x1={chartData.padX}
                        y1={y}
                        x2={chartData.width - chartData.padX}
                        y2={y}
                        stroke={val === 80 ? '#a7f3d0' : '#e2e8f0'}
                        strokeDasharray={val === 80 ? '4 4' : undefined}
                        strokeWidth="1"
                      />
                      <text
                        x={chartData.padX - 6}
                        y={y + 3}
                        textAnchor="end"
                        className="fill-slate-400 text-xs"
                      >
                        {val}
                      </text>
                    </g>
                  );
                })}

                {/* Pre-test Baseline Reference */}
                {chartData.pretestY !== null && (
                  <line
                    x1={chartData.padX}
                    y1={chartData.pretestY}
                    x2={chartData.width - chartData.padX}
                    y2={chartData.pretestY}
                    stroke="#f59e0b"
                    strokeDasharray="5 4"
                    strokeWidth="1.5"
                  />
                )}

                {/* Area fill under trajectory */}
                {chartData.areaPath && (
                  <path d={chartData.areaPath} fill="#004A74" fillOpacity="0.08" />
                )}

                {/* Main trajectory line */}
                {chartData.linePath && (
                  <path
                    d={chartData.linePath}
                    fill="none"
                    stroke={chartData.isDashedConnector ? '#94a3b8' : '#004A74'}
                    strokeDasharray={chartData.isDashedConnector ? '4 4' : undefined}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Clickable Session Nodes */}
                {chartData.points.map((pt, idx) => {
                  const isSelected = activeHoverPoint?.sessionId === pt.sessionId;
                  const isDrill = pt.sessionPurpose === 'drill';
                  const toneColor =
                    pt.score >= 80
                      ? '#059669'
                      : pt.score >= 60
                      ? '#d97706'
                      : '#e11d48';
                  return (
                    <g
                      key={pt.sessionId}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => onInspectSessionById(pt.sessionId)}
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isSelected ? 7 : 5}
                        fill={isDrill ? '#ffffff' : toneColor}
                        stroke={isDrill ? toneColor : '#ffffff'}
                        strokeWidth={isDrill ? '2.5' : '2'}
                      />
                      <text
                        x={pt.x}
                        y={chartData.height - 6}
                        textAnchor="middle"
                        className="fill-slate-500 text-xs"
                      >
                        #{pt.attemptNumber}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {activeHoverPoint?.customFocus && (
              <p className="text-xs text-primary font-medium truncate">
                Focus: {activeHoverPoint.customFocus}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>Click any data point to inspect answers and AI feedback.</span>
              <div className="flex flex-wrap items-center gap-3">
                {hasDrillPoints && (
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 h-2.5 rounded-full border-2 border-slate-500 bg-white inline-block" />
                    <span>Focused Drill</span>
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-emerald-400 inline-block" />
                  <span>80% Mastery Target</span>
                </span>
                {pretestBaseline !== null && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <span className="w-2.5 h-0.5 bg-amber-500 inline-block" />
                    <span>Pre-test {pretestBaseline}%</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Right: Spaced Repetition Retention Ladder & Quick Scheduler */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 md:p-5 flex flex-col justify-between space-y-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary shrink-0" />
              <h2 className="text-sm font-bold text-primary">
                Spaced Repetition Ladder
              </h2>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              Interval {learningState?.currentIntervalDays || 1}d
            </span>
          </div>

          {/* 6-Step Adaptive Interval Track (Interactive & Synchronized) */}
          <div className="grid grid-cols-6 gap-1.5">
            {ladderSteps.map((step) => {
              const isSelectedByDate = scheduledDaysFromNow === step.days;
              const isCurrentInterval = learningState?.currentIntervalDays === step.days;
              const isHighlighted = isSelectedByDate || (scheduledDaysFromNow === null && isCurrentInterval);

              let stepClass = 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-white hover:border-slate-300';
              if (step.status === 'completed') {
                stepClass = isHighlighted
                  ? 'border-emerald-400 bg-emerald-100 text-emerald-900 ring-2 ring-emerald-400 shadow-xs'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100/70';
              } else if (isHighlighted) {
                stepClass = 'border-primary bg-sky-50 text-primary ring-2 ring-primary/40 shadow-xs font-bold';
              } else if (step.status === 'current') {
                stepClass = 'border-sky-300 bg-sky-50/60 text-primary hover:bg-sky-50';
              }

              return (
                <button
                  key={step.days}
                  type="button"
                  disabled={!learningState || isSavingSchedule}
                  onClick={() => applyPresetDays(step.days)}
                  title={`Click to schedule review in +${step.days} day(s)`}
                  className={`min-h-11 rounded-xl border py-2 px-1 text-center space-y-1 transition-all cursor-pointer disabled:opacity-50 ${stepClass}`}
                >
                  <div className="flex justify-center">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 ${
                        step.status === 'completed'
                          ? 'text-emerald-600'
                          : isHighlighted
                          ? 'text-primary'
                          : 'text-slate-300'
                      }`}
                    />
                  </div>
                  <p className="text-xs font-bold tabular-nums leading-none">{step.label}</p>
                  {isHighlighted && (
                    <span className="block text-xs font-semibold tracking-tight text-primary leading-none">
                      Active
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed tabular-nums">
            {learningState?.nextReviewAt
              ? `Next scheduled review: ${formatUserDate(learningState.nextReviewAt)} (${
                  scheduledDaysFromNow !== null
                    ? scheduledDaysFromNow <= 0
                      ? 'Due today'
                      : `in ${scheduledDaysFromNow} day(s)`
                    : ''
                })`
              : learningState?.courseStatus === 'completed'
              ? 'Spaced repetition cycle marked complete for this material.'
              : 'Click any interval step above or pick a custom date below to schedule notifications.'}
          </p>
        </div>

        {/* Interactive Schedule Presets & Date Picker */}
        <div className="pt-3 border-t border-slate-100 space-y-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500 font-semibold mr-1">Quick Add:</span>
            <button
              type="button"
              disabled={!learningState || isSavingSchedule}
              onClick={() => applyPresetDays(1)}
              className="min-h-11 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
            >
              Tomorrow
            </button>
            <button
              type="button"
              disabled={!learningState || isSavingSchedule}
              onClick={() => applyPresetDays(3)}
              className="min-h-11 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
            >
              +3 Days
            </button>
            <button
              type="button"
              disabled={!learningState || isSavingSchedule}
              onClick={() => applyPresetDays(7)}
              className="min-h-11 px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-white text-sm font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
            >
              +7 Days
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="flex items-center gap-2 w-full sm:flex-1 min-w-0">
              <button
                type="button"
                onClick={() => {
                  try {
                    inputRef.current?.showPicker?.();
                  } catch {
                    inputRef.current?.focus();
                  }
                }}
                className="min-h-11 min-w-11 flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-primary transition-colors shrink-0 cursor-pointer border border-slate-200"
                title="Open calendar picker"
                aria-label="Open calendar picker"
              >
                <Calendar className="w-4 h-4 text-primary shrink-0" />
              </button>
              <div className="relative flex-1 min-w-0">
                <input
                  ref={inputRef}
                  type="date"
                  value={scheduleDateInput}
                  onChange={(e) => onChangeScheduleDate(e.target.value)}
                  disabled={!learningState || isSavingSchedule}
                  className="xeenaps-date-input min-h-11 w-full rounded-xl border border-slate-300 bg-white pl-3 pr-9 py-2 text-base font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary disabled:opacity-50 cursor-pointer"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 bg-white text-primary flex items-center justify-center"
                >
                  <Calendar className="w-4 h-4 text-primary shrink-0" />
                </span>
              </div>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
              <button
                type="button"
                disabled={!learningState || isSavingSchedule}
                onClick={() => onSaveSchedule('reschedule')}
                className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 shadow-sm"
              >
                Save Date
              </button>
              <button
                type="button"
                disabled={!learningState || isSavingSchedule}
                onClick={() => onSaveSchedule('complete')}
                className="min-h-11 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40 shadow-sm border border-rose-600"
              >
                <StopCircle className="w-4 h-4 shrink-0" />
                <span>Stop</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
