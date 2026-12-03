import { BaseAuditFields, BloomsLevel } from './types';

export type ActiveRecallMode =
  | 'pretest'
  | 'quiz'
  | 'flashcard'
  | 'brain_dump'
  | 'feynman';

export type LearningCourseStatus =
  | 'not_started'
  | 'active'
  | 'completed'
  | 'paused';

export type RecallDifficulty =
  | 'diagnostic'
  | 'core'
  | 'deep'
  | BloomsLevel;

export type RecallScope = 'full' | 'explored_only';

export type LearningSessionPurpose = 'mastery' | 'drill';

export type MaterialComplexityTier =
  | 'concise'
  | 'moderate'
  | 'dense'
  | 'comprehensive';

export interface WeakSectionPointer {
  moduleTitle: string;
  subtopicHeading?: string;
  reason: string;
  targetQuote?: string;
  moduleIndex?: number;
  subtopicIndex?: number;
}

export interface LearningQuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  studySummary?: string;
  bloomLevel?: string;
  sourceModuleTitle: string;
  sourceSubtopicHeading?: string;
  targetQuote?: string;
  userSelectedIndex?: number | null;
}

export type FlashcardRating = 'again' | 'hard' | 'good' | 'easy';

export interface LearningFlashcardItem {
  id: string;
  frontPrompt: string;
  backAnswer: string;
  hint?: string;
  sourceModuleTitle: string;
  sourceSubtopicHeading?: string;
  selfRating?: FlashcardRating;
}

export interface LearningFreeformSubmission {
  promptText: string;
  guidingFocus?: string[];
  userResponse: string;
  followUpPrompt?: string;
  followUpResponse?: string;
  coveredPoints: string[];
  missedPoints: string[];
  misconceptions: string[];
}

export interface LearningSessionPayload {
  version: 1;
  sessionId: string;
  libraryId: string;
  mode: ActiveRecallMode;
  difficulty: RecallDifficulty;
  scope: RecallScope;
  language: string;
  complexityTier: MaterialComplexityTier;
  createdAt: string;
  sessionPurpose?: LearningSessionPurpose;
  customFocus?: string;
  questions?: LearningQuizQuestion[];
  flashcards?: LearningFlashcardItem[];
  freeform?: LearningFreeformSubmission;
  overallFeedback: string;
  strengths: string[];
  weakSections: WeakSectionPointer[];
  nextStepAdvice?: string;
}

export interface LibraryLearningState extends Partial<BaseAuditFields> {
  id: string;
  libraryId: string;
  courseStatus: LearningCourseStatus;
  pretestSessionId?: string;
  pretestScore?: number | null;
  pretestCompletedAt?: string | null;
  latestScore?: number | null;
  bestScore?: number | null;
  attemptCount: number;
  streakCount: number;
  currentIntervalDays: number;
  lastReviewedAt?: string | null;
  nextReviewAt?: string | null;
  preferredLanguage: string;
  latestWeakSections: WeakSectionPointer[];
  latestSummaryFeedback: string;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryLearningSession extends Partial<BaseAuditFields> {
  id: string;
  libraryId: string;
  learningStateId?: string;
  sessionType: ActiveRecallMode;
  difficulty: RecallDifficulty;
  scope: RecallScope;
  sessionPurpose?: LearningSessionPurpose;
  customFocus?: string;
  language: string;
  questionCount: number;
  correctCount: number;
  score: number;
  complexityTier: MaterialComplexityTier;
  summaryFeedback: string;
  weakSections: WeakSectionPointer[];
  recommendedNextDays?: number | null;
  scheduledNextAt?: string | null;
  sessionJsonId?: string;
  nodeId?: string;
  storageNodeUrl?: string;
  sessionSizeBytes?: number;
  sessionPayload?: LearningSessionPayload;
  completedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface DueReviewItem {
  learningState: LibraryLearningState;
  libraryId: string;
  title: string;
  category?: string;
  topic?: string;
  isOverdue: boolean;
  daysOverdue: number;
}
