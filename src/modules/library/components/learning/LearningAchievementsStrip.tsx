import React, { useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import {
  LibraryLearningSession,
  LibraryLearningState,
} from '@logic/types';
import {
  computeLearningBadges,
  LearningBadgeItem,
  LearningReadinessSummary,
} from '@logic/utils';

interface LearningAchievementsStripProps {
  learningState: LibraryLearningState | null;
  sessions: LibraryLearningSession[];
  readiness: LearningReadinessSummary;
  onOpenExplanationOutline: () => void;
}

const getBadgeProgressPercent = (badge: LearningBadgeItem): number => {
  if (badge.unlocked) return 100;
  if (badge.id === 'polymath') {
    const match = badge.progressText.match(/^(\d+)\/4/);
    if (match) return Math.min(100, Math.round((parseInt(match[1], 10) / 4) * 100));
  }
  if (badge.id === 'streak_3') {
    const match = badge.progressText.match(/^(\d+)\/3/);
    if (match) return Math.min(100, Math.round((parseInt(match[1], 10) / 3) * 100));
  }
  if (badge.id === 'high_mastery') {
    const match = badge.progressText.match(/Best\s+(\d+)%/);
    if (match) return Math.min(100, Math.round((parseInt(match[1], 10) / 85) * 100));
  }
  if (badge.id === 'outline_explorer') {
    const match = badge.progressText.match(/^(\d+)%/);
    if (match) return Math.min(100, parseInt(match[1], 10));
  }
  return 0;
};

export const LearningAchievementsStrip: React.FC<
  LearningAchievementsStripProps
> = ({ learningState, sessions, readiness, onOpenExplanationOutline }) => {
  const badges = useMemo(
    () => computeLearningBadges(learningState, sessions, readiness),
    [learningState, sessions, readiness]
  );

  const unlockedCount = badges.filter((b) => b.unlocked).length;
  const [selectedBadge, setSelectedBadge] = useState<LearningBadgeItem | null>(
    null
  );

  return (
    <section className="rounded-2xl bg-primary text-white border border-primary-dark shadow-sm p-5 md:p-6 space-y-4">
      {/* Header with Gamification & Reading Mastery Micro-Indicators */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-secondary shrink-0" />
          <h2 className="text-sm font-bold text-white">
            Milestones &amp; Reading Mastery
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs text-sky-100">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15">
            <span className="text-sky-200 font-medium">Milestones:</span>
            <span className="font-bold text-secondary tabular-nums">
              {unlockedCount} / {badges.length}
            </span>
          </div>

          {readiness.hasOutline && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15">
              <span className="text-sky-200 font-medium">Reading:</span>
              <div className="w-16 h-1.5 rounded-full bg-white/15 overflow-hidden flex shrink-0">
                <div
                  className="h-full bg-secondary rounded-full transition-all duration-300"
                  style={{ width: `${Math.min(100, readiness.exploredPercent)}%` }}
                />
              </div>
              <span className="font-bold text-white tabular-nums">
                {readiness.exploredTopics}/{readiness.totalTopics}
              </span>
              {readiness.masteredTopics > 0 && (
                <span className="font-bold text-emerald-300 tabular-nums">
                  · {readiness.masteredTopics} mastered
                </span>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onOpenExplanationOutline}
            className="text-xs font-bold text-secondary hover:underline cursor-pointer ml-1 whitespace-nowrap shrink-0"
          >
            <span>{readiness.hasOutline ? 'Open Outline' : 'Create Outline'}</span>
          </button>
        </div>
      </div>

      {/* Icon-free Editorial 6-Milestone Grid on Primary Surface */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {badges.map((badge, index) => {
          const isSelected = selectedBadge?.id === badge.id;
          const progressPercent = getBadgeProgressPercent(badge);
          const stepNumber = String(index + 1).padStart(2, '0');

          return (
            <button
              key={badge.id}
              type="button"
              onClick={() =>
                setSelectedBadge((prev) => (prev?.id === badge.id ? null : badge))
              }
              className={`rounded-xl border p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                badge.unlocked
                  ? isSelected
                    ? 'border-emerald-300 bg-emerald-400/25 shadow-md ring-2 ring-emerald-300/50'
                    : 'border-emerald-300/45 bg-emerald-400/15 hover:bg-emerald-400/20 hover:border-emerald-300'
                  : isSelected
                  ? 'border-secondary bg-white/20 ring-2 ring-secondary/50 shadow-md'
                  : 'border-white/15 bg-white/10 hover:bg-white/15 hover:border-white/30'
              }`}
            >
              {/* Top Row: Editorial Index & Status */}
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={`text-xs font-bold tabular-nums tracking-wide ${
                    badge.unlocked ? 'text-emerald-300' : 'text-sky-200'
                  }`}
                >
                  {stepNumber}
                </span>

                <span
                  className={`text-xs font-bold tabular-nums truncate ${
                    badge.unlocked
                      ? 'text-emerald-300'
                      : progressPercent > 0
                      ? 'text-secondary'
                      : 'text-sky-200'
                  }`}
                >
                  {badge.unlocked ? 'Unlocked' : badge.progressText}
                </span>
              </div>

              {/* Bottom: Milestone Title & Progress Track */}
              <div className="space-y-2 min-w-0">
                <p className="text-xs font-bold leading-snug text-white">
                  {badge.title}
                </p>

                <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      badge.unlocked
                        ? 'bg-emerald-400'
                        : progressPercent > 0
                        ? 'bg-secondary'
                        : 'bg-transparent'
                    }`}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {selectedBadge && (
        <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-sky-100">
            <strong className="text-secondary">{selectedBadge.title}:</strong>{' '}
            {selectedBadge.description}
          </p>
          <span
            className={`font-bold tabular-nums ${
              selectedBadge.unlocked ? 'text-emerald-300' : 'text-sky-200'
            }`}
          >
            {selectedBadge.unlocked ? 'Earned' : selectedBadge.progressText}
          </span>
        </div>
      )}
    </section>
  );
};

