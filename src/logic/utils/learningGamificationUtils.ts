import {
  ActiveRecallMode,
  LearningSessionPurpose,
  LibraryLearningSession,
  LibraryLearningState,
  RecallScope,
} from '@logic/types';
import { LearningReadinessSummary } from './spacedRepetitionUtils';

export interface MasteryLevelInfo {
  level: number;
  title: string;
  totalXp: number;
  currentLevelFloorXp: number;
  nextLevelXp: number;
  progressPercent: number;
  compositeMasteryPercent: number;
  pretestDelta: number | null;
}

export interface LearningBadgeItem {
  id: string;
  title: string;
  description: string;
  unlocked: boolean;
  progressText: string;
}

export interface RetentionMilestoneStep {
  days: number;
  label: string;
  status: 'completed' | 'current' | 'upcoming';
}

export interface ScoreTrajectoryPoint {
  sessionId: string;
  attemptNumber: number;
  mode: ActiveRecallMode;
  scope: RecallScope;
  sessionPurpose: LearningSessionPurpose;
  customFocus?: string;
  questionCount: number;
  correctCount: number;
  score: number;
  completedAt: string;
}

export const resolveLearningSessionPurpose = (params: {
  mode: ActiveRecallMode;
  scope?: RecallScope;
  customFocus?: string;
  sessionPurpose?: LearningSessionPurpose;
}): LearningSessionPurpose => {
  if (params.mode === 'pretest') return 'mastery';
  if (params.sessionPurpose === 'mastery' || params.sessionPurpose === 'drill') {
    return params.sessionPurpose;
  }
  if (params.customFocus && params.customFocus.trim().length > 0) {
    return 'drill';
  }
  if (params.scope === 'explored_only') {
    return 'drill';
  }
  return 'mastery';
};

const LEVEL_TITLES: { minXp: number; level: number; title: string }[] = [
  { minXp: 0, level: 1, title: 'Explorer' },
  { minXp: 150, level: 2, title: 'Apprentice' },
  { minXp: 350, level: 3, title: 'Practitioner' },
  { minXp: 650, level: 4, title: 'Analyst' },
  { minXp: 1050, level: 5, title: 'Strategist' },
  { minXp: 1550, level: 6, title: 'Scholar' },
  { minXp: 2200, level: 7, title: 'Master' },
];

export const computeMasteryXpAndLevel = (
  learningState: LibraryLearningState | null,
  sessions: LibraryLearningSession[],
  readiness: LearningReadinessSummary
): MasteryLevelInfo => {
  const sessionXp = sessions.reduce(
    (sum, s) => sum + 40 + Math.round(Math.max(0, Math.min(100, s.score)) * 0.8),
    0
  );
  const explorationXp =
    readiness.exploredTopics * 15 + readiness.masteredTopics * 30;
  const streakXp = (learningState?.streakCount || 0) * 25;
  const totalXp = sessionXp + explorationXp + streakXp;

  let currentIdx = 0;
  for (let i = 0; i < LEVEL_TITLES.length; i += 1) {
    if (totalXp >= LEVEL_TITLES[i].minXp) {
      currentIdx = i;
    }
  }

  const currentTier = LEVEL_TITLES[currentIdx];
  const nextTier = LEVEL_TITLES[currentIdx + 1];
  const currentLevelFloorXp = currentTier.minXp;
  const nextLevelXp = nextTier ? nextTier.minXp : currentTier.minXp + 600;
  const span = Math.max(1, nextLevelXp - currentLevelFloorXp);
  const progressPercent = nextTier
    ? Math.min(100, Math.round(((totalXp - currentLevelFloorXp) / span) * 100))
    : 100;

  const bestRecall = learningState?.bestScore ?? learningState?.latestScore ?? null;
  const compositeMasteryPercent =
    bestRecall !== null && readiness.hasOutline
      ? Math.round(bestRecall * 0.65 + readiness.masteredPercent * 0.35)
      : bestRecall !== null
      ? Math.round(bestRecall)
      : readiness.hasOutline
      ? Math.round(readiness.exploredPercent * 0.5 + readiness.masteredPercent * 0.5)
      : 0;

  const pretestDelta =
    learningState?.pretestScore !== null &&
    learningState?.pretestScore !== undefined &&
    learningState?.latestScore !== null &&
    learningState?.latestScore !== undefined
      ? Math.round(learningState.latestScore - learningState.pretestScore)
      : null;

  return {
    level: currentTier.level,
    title: currentTier.title,
    totalXp,
    currentLevelFloorXp,
    nextLevelXp,
    progressPercent,
    compositeMasteryPercent,
    pretestDelta,
  };
};

export const computeLearningBadges = (
  learningState: LibraryLearningState | null,
  sessions: LibraryLearningSession[],
  readiness: LearningReadinessSummary
): LearningBadgeItem[] => {
  const recallModesTried = new Set(
    sessions
      .map((s) => s.sessionType)
      .filter((m): m is Exclude<ActiveRecallMode, 'pretest'> => m !== 'pretest')
  );
  const recallCount = sessions.filter((s) => s.sessionType !== 'pretest').length;
  const hasPretest =
    Boolean(learningState?.pretestSessionId) ||
    sessions.some((s) => s.sessionType === 'pretest');
  const streak = learningState?.streakCount || 0;
  const bestScore = learningState?.bestScore ?? 0;

  return [
    {
      id: 'baseline',
      title: 'Diagnostic Baseline',
      description: 'Complete the initial Pre-test for this material.',
      unlocked: hasPretest,
      progressText: hasPretest ? 'Completed' : 'Pending',
    },
    {
      id: 'first_recall',
      title: 'First Active Recall',
      description: 'Finish your first Quiz, Flashcard, Brain Dump, or Feynman check.',
      unlocked: recallCount >= 1,
      progressText: `${Math.min(1, recallCount)}/1 session`,
    },
    {
      id: 'polymath',
      title: 'Four-Mode Polymath',
      description: 'Practice across all 4 active recall techniques.',
      unlocked: recallModesTried.size >= 4,
      progressText: `${recallModesTried.size}/4 modes`,
    },
    {
      id: 'streak_3',
      title: 'Retention Momentum',
      description: 'Reach a 3-session streak scoring 80% or higher.',
      unlocked: streak >= 3,
      progressText: `${Math.min(3, streak)}/3 streak`,
    },
    {
      id: 'high_mastery',
      title: 'Peak Precision',
      description: 'Score 85% or higher in any active recall evaluation.',
      unlocked: bestScore >= 85,
      progressText: bestScore > 0 ? `Best ${bestScore}%` : 'Target 85%',
    },
    {
      id: 'outline_explorer',
      title: 'Deep Reader',
      description: 'Explore at least 75% of document subtopics in Explanation.',
      unlocked: readiness.hasOutline && readiness.exploredPercent >= 75,
      progressText: readiness.hasOutline
        ? `${readiness.exploredPercent}% explored`
        : 'Create outline',
    },
  ];
};

export const computeSpacedRepetitionLadder = (
  learningState: LibraryLearningState | null
): RetentionMilestoneStep[] => {
  const ladderDays = [1, 3, 7, 14, 30, 45];
  const streak = learningState?.streakCount || 0;
  const currentInterval = learningState?.currentIntervalDays || 0;
  const isCompleted = learningState?.courseStatus === 'completed';

  return ladderDays.map((days, idx) => {
    const label = `${days}d`;
    if (isCompleted) {
      return { days, label, status: 'completed' };
    }
    if (streak > idx + 1 || (currentInterval > days && streak > 0)) {
      return { days, label, status: 'completed' };
    }
    if (
      (streak === 0 && idx === 0 && Boolean(learningState?.nextReviewAt)) ||
      (streak > 0 && idx === Math.min(ladderDays.length - 1, streak - 1))
    ) {
      return { days, label, status: 'current' };
    }
    return { days, label, status: 'upcoming' };
  });
};

export const buildScoreTrajectory = (
  sessions: LibraryLearningSession[],
  purposeFilter: 'all' | 'mastery' = 'all'
): ScoreTrajectoryPoint[] => {
  const chronological = [...sessions]
    .sort((a, b) => new Date(a.completedAt).getTime() - new Date(b.completedAt).getTime())
    .filter((s) => {
      if (purposeFilter === 'all') return true;
      const purpose = resolveLearningSessionPurpose({
        mode: s.sessionType,
        scope: s.scope,
        customFocus: s.customFocus ?? s.sessionPayload?.customFocus,
        sessionPurpose: s.sessionPurpose ?? s.sessionPayload?.sessionPurpose,
      });
      return purpose === 'mastery';
    });

  return chronological.map((s, idx) => {
    const customFocus = (s.customFocus ?? s.sessionPayload?.customFocus ?? '').trim() || undefined;
    const sessionPurpose = resolveLearningSessionPurpose({
      mode: s.sessionType,
      scope: s.scope,
      customFocus,
      sessionPurpose: s.sessionPurpose ?? s.sessionPayload?.sessionPurpose,
    });
    return {
      sessionId: s.id,
      attemptNumber: idx + 1,
      mode: s.sessionType,
      scope: s.scope || 'full',
      sessionPurpose,
      customFocus,
      questionCount: Number(s.questionCount || 0),
      correctCount: Number(s.correctCount || 0),
      score: Math.max(0, Math.min(100, Math.round(s.score))),
      completedAt: s.completedAt,
    };
  });
};
