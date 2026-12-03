import {
  ActiveRecallMode,
  LibraryItem,
  MaterialComplexityTier,
} from '@logic/types';
import { getCurrentDeviceDate } from './timeUtils';

export interface MaterialComplexityProfile {
  tier: MaterialComplexityTier;
  minQuestions: number;
  maxQuestions: number;
  recommendedPretestCount: number;
  recommendedQuizCount: number;
  recommendedFlashcardCount: number;
  rationale: string;
}

export interface SpacedRepetitionCalculation {
  nextStreak: number;
  nextIntervalDays: number;
  suggestedNextAtIso: string;
  suggestedNextDateInput: string;
  rationale: string;
}

export interface LearningReadinessSummary {
  hasOutline: boolean;
  totalTopics: number;
  exploredTopics: number;
  masteredTopics: number;
  exploredPercent: number;
  masteredPercent: number;
  isLowCoverage: boolean;
}

/**
 * Computes material complexity dynamically from extracted text volume,
 * outline breadth (chapters/subsections), and terminology density.
 * Avoids fixed/hardcoded question counts across short notes vs dense books.
 */
export const assessMaterialComplexity = (params: {
  item: LibraryItem;
  fullTextLength: number;
  scope?: 'full' | 'explored_only';
}): MaterialComplexityProfile => {
  const { item, fullTextLength, scope = 'full' } = params;
  const insight =
    item.explanationInsight || item.supportingReferences?.explanationInsight;
  const modules = insight?.learningModules || [];

  let relevantSubtopics = 0;
  let relevantModules = 0;

  for (const mod of modules) {
    const subs = mod.subsections || [];
    if (scope === 'explored_only') {
      const exploredSubs = subs.filter(
        (s) => Boolean(s.isExplained) || Boolean(s.narrative && s.narrative.trim().length > 20)
      );
      if (exploredSubs.length > 0 || (!subs.length && !mod.isOutlinedOnly && mod.content)) {
        relevantModules += 1;
        relevantSubtopics += Math.max(1, exploredSubs.length);
      }
    } else {
      relevantModules += 1;
      relevantSubtopics += Math.max(1, subs.length);
    }
  }

  const termCount = insight?.terminologyDecoder?.length || 0;
  const effectiveChars =
    scope === 'explored_only' && relevantSubtopics > 0 && modules.length > 0
      ? Math.round(
          fullTextLength *
            Math.min(
              1,
              relevantSubtopics /
                Math.max(
                  1,
                  modules.reduce((acc, m) => acc + Math.max(1, m.subsections?.length || 0), 0)
                )
            )
        )
      : fullTextLength;

  // Composite complexity score (length + structural topics + technical terms)
  const textSignal =
    effectiveChars > 80000
      ? 4
      : effectiveChars > 35000
      ? 3
      : effectiveChars > 12000
      ? 2
      : effectiveChars > 0
      ? 1
      : 0;
  const structureSignal =
    relevantSubtopics >= 12 || relevantModules >= 6
      ? 3
      : relevantSubtopics >= 6 || relevantModules >= 3
      ? 2
      : relevantSubtopics >= 2
      ? 1
      : 0;
  const termSignal = termCount >= 12 ? 2 : termCount >= 5 ? 1 : 0;

  const composite = textSignal + structureSignal + termSignal;

  if (composite <= 2) {
    return {
      tier: 'concise',
      minQuestions: 3,
      maxQuestions: 6,
      recommendedPretestCount: 4,
      recommendedQuizCount: 5,
      recommendedFlashcardCount: 6,
      rationale: 'Concise source material with focused key concepts.',
    };
  }

  if (composite <= 4) {
    return {
      tier: 'moderate',
      minQuestions: 5,
      maxQuestions: 9,
      recommendedPretestCount: 6,
      recommendedQuizCount: 7,
      recommendedFlashcardCount: 9,
      rationale: 'Standard research paper or multi-section study unit.',
    };
  }

  if (composite <= 6) {
    return {
      tier: 'dense',
      minQuestions: 7,
      maxQuestions: 12,
      recommendedPretestCount: 8,
      recommendedQuizCount: 10,
      recommendedFlashcardCount: 12,
      rationale: 'Dense academic text spanning multiple interconnected concepts.',
    };
  }

  return {
    tier: 'comprehensive',
    minQuestions: 9,
    maxQuestions: 15,
    recommendedPretestCount: 10,
    recommendedQuizCount: 12,
    recommendedFlashcardCount: 15,
    rationale: 'Comprehensive handbook, thesis, or multi-chapter monograph.',
  };
};

/**
 * Formats a Date into local YYYY-MM-DD for native date inputs without UTC shift bugs.
 */
export const formatLocalDateInput = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/**
 * Converts a local YYYY-MM-DD date string to an ISO UTC timestamp representing
 * end-of-morning (09:00 local device time) on the chosen review date.
 */
export const localDateInputToReviewIso = (dateStr: string): string => {
  const clean = (dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(9, 0, 0, 0);
    return tomorrow.toISOString();
  }
  const [y, m, d] = clean.split('-').map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1, 9, 0, 0, 0);
  return target.toISOString();
};

/**
 * Converts an ISO timestamp into local YYYY-MM-DD string for date pickers.
 */
export const isoToLocalDateInput = (isoString?: string | null): string => {
  if (!isoString) return getCurrentDeviceDate();
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return getCurrentDeviceDate();
  return formatLocalDateInput(d);
};

/**
 * Adaptive Spaced Repetition Interval Calculator (Simplified Score + Streak SM-2):
 * - Pre-test always sets an initial +1 day baseline review.
 * - Score < 60% resets streak to 0 and schedules +1 day rapid reinforcement.
 * - Score 60-79% preserves momentum with conservative ~1.3x growth (2 to 21 days).
 * - Score >= 80% advances streak along an exponential retention curve [1, 3, 7, 14, 30, 45].
 */
export const calculateAdaptiveSpacedRepetition = (params: {
  scorePercent: number;
  currentStreak: number;
  currentIntervalDays: number;
  sessionType: ActiveRecallMode;
}): SpacedRepetitionCalculation => {
  const { scorePercent, currentStreak, currentIntervalDays, sessionType } = params;
  const clampedScore = Math.max(0, Math.min(100, Math.round(scorePercent)));
  const safeInterval = Math.max(1, currentIntervalDays || 1);
  const safeStreak = Math.max(0, currentStreak || 0);

  let nextStreak = safeStreak;
  let nextIntervalDays = 1;
  let rationale = '';

  if (sessionType === 'pretest') {
    nextStreak = 0;
    nextIntervalDays = 1;
    rationale = 'Diagnostic baseline established. Recommended first recall session after studying: tomorrow.';
  } else if (clampedScore < 60) {
    nextStreak = 0;
    nextIntervalDays = 1;
    rationale = 'Score below 60% resets mastery streak to reinforce weak areas within 24 hours.';
  } else if (clampedScore < 80) {
    nextStreak = Math.max(1, safeStreak);
    nextIntervalDays = Math.max(2, Math.min(21, Math.round(safeInterval * 1.3)));
    rationale = `Moderate retention (${clampedScore}%). Interval scaled conservatively to ${nextIntervalDays} days.`;
  } else {
    nextStreak = safeStreak + 1;
    const ladder = [1, 3, 7, 14, 30, 45];
    const ladderIdx = Math.min(ladder.length - 1, nextStreak - 1);
    nextIntervalDays = ladder[ladderIdx];
    rationale = `Strong recall (${clampedScore}%, streak ${nextStreak}). Extended retention interval to ${nextIntervalDays} days.`;
  }

  const targetDate = new Date();
  targetDate.setDate(targetDate.getDate() + nextIntervalDays);
  targetDate.setHours(9, 0, 0, 0);

  return {
    nextStreak,
    nextIntervalDays,
    suggestedNextAtIso: targetDate.toISOString(),
    suggestedNextDateInput: formatLocalDateInput(targetDate),
    rationale,
  };
};

/**
 * Evaluates how much of the library's structured learning outline has been explored/mastered
 * to surface an honest, non-blocking readiness notice before launching a recall session.
 */
export const computeLearningReadiness = (item: LibraryItem): LearningReadinessSummary => {
  const insight =
    item.explanationInsight || item.supportingReferences?.explanationInsight;
  const modules = insight?.learningModules || [];

  if (modules.length === 0) {
    return {
      hasOutline: false,
      totalTopics: 0,
      exploredTopics: 0,
      masteredTopics: 0,
      exploredPercent: 0,
      masteredPercent: 0,
      isLowCoverage: false,
    };
  }

  let totalTopics = 0;
  let exploredTopics = 0;
  let masteredTopics = 0;

  for (const mod of modules) {
    const subs = mod.subsections || [];
    if (subs.length > 0) {
      for (const sub of subs) {
        totalTopics += 1;
        const isExpl =
          Boolean(sub.isExplained) ||
          Boolean(sub.narrative && sub.narrative.trim().length > 20);
        if (isExpl) exploredTopics += 1;
        if (sub.isMastered) masteredTopics += 1;
      }
    } else {
      totalTopics += 1;
      const isExpl =
        !mod.isOutlinedOnly && Boolean(mod.content && mod.content.trim().length > 20);
      if (isExpl) exploredTopics += 1;
      if (mod.isMastered) masteredTopics += 1;
    }
  }

  const exploredPercent =
    totalTopics > 0 ? Math.round((exploredTopics / totalTopics) * 100) : 0;
  const masteredPercent =
    totalTopics > 0 ? Math.round((masteredTopics / totalTopics) * 100) : 0;

  return {
    hasOutline: true,
    totalTopics,
    exploredTopics,
    masteredTopics,
    exploredPercent,
    masteredPercent,
    isLowCoverage: totalTopics > 0 && exploredPercent < 60,
  };
};
