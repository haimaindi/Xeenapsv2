import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Layers,
  LayoutList,
  Lightbulb,
  Pause,
  Play,
  RotateCw,
  Send,
  Sparkles,
  StopCircle,
  XCircle,
} from 'lucide-react';
import {
  ActiveRecallMode,
  FlashcardRating,
  LearningFlashcardItem,
  LearningFreeformSubmission,
  LearningQuizQuestion,
  LearningSessionPayload,
  LearningSessionPurpose,
  LibraryItem,
  LibraryLearningSession,
  LibraryLearningState,
  MaterialComplexityTier,
  RecallDifficulty,
  RecallScope,
  WeakSectionPointer,
} from '@logic/types';
import {
  evaluateFreeformRecallWithAi,
  generateWeakSectionGuidanceForQuiz,
  saveCompletedLearningSession,
  updateLearningScheduleOrStop,
} from '@logic/services';
import {
  formatLocalDateInput,
  formatUserDate,
  formatUserSafeAiError,
  isoToLocalDateInput,
  localDateInputToReviewIso,
  showXeenapsToast,
} from '@logic/utils';

export type ActiveSessionInput =
  | {
      kind: 'live_quiz';
      mode: 'pretest' | 'quiz';
      difficulty: RecallDifficulty;
      scope: RecallScope;
      language: string;
      complexityTier: MaterialComplexityTier;
      customFocus?: string;
      sessionPurpose?: LearningSessionPurpose;
      questions: LearningQuizQuestion[];
    }
  | {
      kind: 'live_flashcard';
      difficulty: RecallDifficulty;
      scope: RecallScope;
      language: string;
      complexityTier: MaterialComplexityTier;
      customFocus?: string;
      sessionPurpose?: LearningSessionPurpose;
      flashcards: LearningFlashcardItem[];
    }
  | {
      kind: 'live_freeform';
      mode: 'brain_dump' | 'feynman';
      difficulty: RecallDifficulty;
      scope: RecallScope;
      language: string;
      complexityTier: MaterialComplexityTier;
      customFocus?: string;
      sessionPurpose?: LearningSessionPurpose;
      promptText: string;
      guidingFocus: string[];
    }
  | {
      kind: 'review';
      session: LibraryLearningSession;
      payload: LearningSessionPayload;
    };

interface ActiveRecallSessionViewProps {
  item: LibraryItem;
  existingState: LibraryLearningState | null;
  input: ActiveSessionInput;
  isPdfSourceAvailable: boolean;
  onBackToOverview: () => void;
  onSessionSaved: (
    nextState: LibraryLearningState,
    savedSession: LibraryLearningSession
  ) => void;
  onStateUpdated: (nextState: LibraryLearningState) => void;
  onJumpToStudyTarget: (
    weakSection?: WeakSectionPointer,
    preferPdf?: boolean
  ) => void;
}

const MODE_LABELS: Record<ActiveRecallMode, string> = {
  pretest: 'Diagnostic Pre-test',
  quiz: 'Active Recall Quiz',
  flashcard: 'Flashcard Recall',
  brain_dump: 'Brain Dump Free Recall',
  feynman: 'Feynman Teach-Back',
};

const RATING_META: Record<
  FlashcardRating,
  { label: string; sub: string; points: number; toneClass: string }
> = {
  again: {
    label: 'Forgot',
    sub: 'Need full review',
    points: 0,
    toneClass: 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100',
  },
  hard: {
    label: 'Uncertain',
    sub: 'Partial recall',
    points: 45,
    toneClass: 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100',
  },
  good: {
    label: 'Recalled',
    sub: 'Solid grasp',
    points: 85,
    toneClass: 'border-sky-200 bg-sky-50 text-primary hover:bg-sky-100',
  },
  easy: {
    label: 'Effortless',
    sub: 'Mastered',
    points: 100,
    toneClass: 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100',
  },
};

const formatWeakHeading = (
  weak: WeakSectionPointer,
  documentTitle: string
): { title: string; subtitle?: string } => {
  const docNorm = (documentTitle || '').trim().toLowerCase();
  const mod = (weak.moduleTitle || '').trim();
  const sub = (weak.subtopicHeading || '').trim();

  if (!mod || mod.toLowerCase() === docNorm) {
    return {
      title: sub || 'Focused Section Review',
      subtitle: undefined,
    };
  }
  if (sub && sub.toLowerCase() !== mod.toLowerCase()) {
    return { title: mod, subtitle: sub };
  }
  return { title: mod, subtitle: undefined };
};

export const ActiveRecallSessionView: React.FC<ActiveRecallSessionViewProps> = ({
  item,
  existingState,
  input,
  isPdfSourceAvailable,
  onBackToOverview,
  onSessionSaved,
  onStateUpdated,
  onJumpToStudyTarget,
}) => {
  const isReview = input.kind === 'review';

  // Quiz state
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [quizViewMode, setQuizViewMode] = useState<'step' | 'all'>('step');
  const [activeQuizIdx, setActiveQuizIdx] = useState(0);
  const quizCardRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [isSaving, setIsSaving] = useState(false);

  // Flashcard state
  const [cardIndex, setCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [cardRatings, setCardRatings] = useState<Record<string, FlashcardRating>>({});

  // Freeform state (Brain Dump Sprint & Feynman Teach-Back Studio)
  const [freeformText, setFreeformText] = useState('');
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [showBrainDumpPrompts, setShowBrainDumpPrompts] = useState(false);
  const [brainDumpElapsedSec, setBrainDumpElapsedSec] = useState(0);
  const [isTimerPaused, setIsTimerPaused] = useState(false);
  const [checkedFeynmanFocus, setCheckedFeynmanFocus] = useState<Record<number, boolean>>({});
  const freeformTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Completed session state (after submission inside this view)
  const [completedResult, setCompletedResult] = useState<{
    session: LibraryLearningSession;
    payload: LearningSessionPayload;
    state: LibraryLearningState;
    recommendedDays: number;
    scheduleRationale: string;
  } | null>(null);

  // Schedule editor state
  const [scheduleDateInput, setScheduleDateInput] = useState<string>(() => {
    if (existingState?.nextReviewAt) {
      return isoToLocalDateInput(existingState.nextReviewAt);
    }
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return formatLocalDateInput(tomorrow);
  });
  const [isUpdatingSchedule, setIsUpdatingSchedule] = useState(false);
  const [scheduleConfirmedText, setScheduleConfirmedText] = useState<string | null>(null);

  const activePayload: LearningSessionPayload | null = isReview
    ? input.payload
    : completedResult?.payload || null;

  const activeSession: LibraryLearningSession | null = isReview
    ? input.session
    : completedResult?.session || null;

  const activeMode: ActiveRecallMode =
    input.kind === 'review'
      ? input.session.sessionType
      : input.kind === 'live_flashcard'
      ? 'flashcard'
      : input.mode;

  const freeformWordCount = useMemo(() => {
    const clean = freeformText.trim();
    return clean ? clean.split(/\s+/).length : 0;
  }, [freeformText]);

  const freeformIdeaLineCount = useMemo(() => {
    return freeformText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean).length;
  }, [freeformText]);

  const feynmanClarityStats = useMemo(() => {
    const clean = freeformText.trim();
    if (!clean) {
      return {
        sentenceCount: 0,
        avgWordsPerSentence: 0,
        label: 'Start teaching to see clarity pace',
        toneClass: 'text-slate-500 bg-slate-100 border-slate-200',
      };
    }
    const sentences = clean
      .split(/[.!?]+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    const sentenceCount = Math.max(1, sentences.length);
    const avgWordsPerSentence = Math.round(freeformWordCount / sentenceCount);

    if (sentences.length < 2) {
      return {
        sentenceCount: sentences.length,
        avgWordsPerSentence,
        label: 'Building explanation...',
        toneClass: 'text-primary bg-sky-50 border-sky-200',
      };
    }
    if (avgWordsPerSentence <= 18) {
      return {
        sentenceCount: sentences.length,
        avgWordsPerSentence,
        label: 'Clear & conversational',
        toneClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
      };
    }
    if (avgWordsPerSentence <= 28) {
      return {
        sentenceCount: sentences.length,
        avgWordsPerSentence,
        label: 'Moderate complexity',
        toneClass: 'text-amber-800 bg-amber-50 border-amber-200',
      };
    }
    return {
      sentenceCount: sentences.length,
      avgWordsPerSentence,
      label: 'Dense — try shorter sentences',
      toneClass: 'text-rose-700 bg-rose-50 border-rose-200',
    };
  }, [freeformText, freeformWordCount]);

  // Live Sprint Stopwatch for Brain Dump
  useEffect(() => {
    if (
      input.kind !== 'live_freeform' ||
      input.mode !== 'brain_dump' ||
      completedResult ||
      isEvaluating ||
      isTimerPaused
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setBrainDumpElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [input, completedResult, isEvaluating, isTimerPaused]);

  const handleSubmitQuiz = async () => {
    if (input.kind !== 'live_quiz' || isSaving) return;
    const total = input.questions.length;
    const answered = Object.keys(selectedAnswers).length;
    if (answered < total) {
      showXeenapsToast('warning', `Please answer all ${total} questions before submitting.`);
      return;
    }

    setIsSaving(true);
    try {
      const gradedQuestions: LearningQuizQuestion[] = input.questions.map((q, idx) => ({
        ...q,
        userSelectedIndex: selectedAnswers[idx] ?? null,
      }));

      const correctCount = gradedQuestions.filter(
        (q) => q.userSelectedIndex === q.correctIndex
      ).length;
      const score = total > 0 ? Math.round((correctCount / total) * 100) : 0;

      const guidance = generateWeakSectionGuidanceForQuiz(
        item,
        gradedQuestions,
        input.language
      );

      const saved = await saveCompletedLearningSession({
        item,
        existingState,
        mode: input.mode,
        difficulty: input.difficulty,
        scope: input.scope,
        language: input.language,
        complexityTier: input.complexityTier,
        questionCount: total,
        correctCount,
        score,
        summaryFeedback: guidance.overallFeedback,
        weakSections: guidance.weakSections,
        payloadBody: {
          mode: input.mode,
          difficulty: input.difficulty,
          scope: input.scope,
          language: input.language,
          complexityTier: input.complexityTier,
          ...(input.customFocus ? { customFocus: input.customFocus } : {}),
          ...(input.sessionPurpose ? { sessionPurpose: input.sessionPurpose } : {}),
          questions: gradedQuestions,
          overallFeedback: guidance.overallFeedback,
          strengths: guidance.strengths,
          weakSections: guidance.weakSections,
        },
      });

      setScheduleDateInput(isoToLocalDateInput(saved.suggestedNextAtIso));
      setCompletedResult({
        session: saved.session,
        payload: saved.session.sessionPayload!,
        state: saved.state,
        recommendedDays: saved.recommendedDays,
        scheduleRationale: saved.scheduleRationale,
      });
      onSessionSaved(saved.state, saved.session);
      showXeenapsToast('success', `${MODE_LABELS[input.mode]} completed (${score}%).`);
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleRateFlashcard = async (card: LearningFlashcardItem, rating: FlashcardRating) => {
    if (input.kind !== 'live_flashcard' || isSaving) return;

    const updatedRatings: Record<string, FlashcardRating> = {
      ...cardRatings,
      [card.id]: rating,
    };
    setCardRatings(updatedRatings);

    const cards = input.flashcards;
    if (cardIndex < cards.length - 1) {
      setCardIndex((prev) => prev + 1);
      setIsFlipped(false);
      setShowHint(false);
      return;
    }

    setIsSaving(true);
    try {
      const ratedCards: LearningFlashcardItem[] = cards.map((c) => ({
        ...c,
        selfRating: updatedRatings[c.id] || 'good',
      }));

      const totalPoints = ratedCards.reduce(
        (sum, c) => sum + RATING_META[c.selfRating || 'good'].points,
        0
      );
      const score = ratedCards.length > 0 ? Math.round(totalPoints / ratedCards.length) : 0;
      const solidCount = ratedCards.filter(
        (c) => c.selfRating === 'good' || c.selfRating === 'easy'
      ).length;

      const weakMap = new Map<string, WeakSectionPointer>();
      for (const c of ratedCards) {
        if (c.selfRating === 'again' || c.selfRating === 'hard') {
          const key = `${c.sourceModuleTitle}::${c.sourceSubtopicHeading || ''}`;
          if (!weakMap.has(key)) {
            weakMap.set(key, {
              moduleTitle: c.sourceModuleTitle || item.topic || 'Core Concepts',
              subtopicHeading: c.sourceSubtopicHeading,
              reason: `${c.frontPrompt} — Key answer: ${c.backAnswer}`,
              targetQuote: c.sourceSubtopicHeading || c.frontPrompt,
            });
          }
        }
      }
      const weakSections = Array.from(weakMap.values());
      const strengths = Array.from(
        new Set(
          ratedCards
            .filter((c) => c.selfRating === 'good' || c.selfRating === 'easy')
            .map((c) => c.sourceSubtopicHeading || c.sourceModuleTitle)
            .filter(Boolean)
        )
      ).slice(0, 4);

      const summaryFeedback =
        weakSections.length === 0
          ? `Strong recall across all ${ratedCards.length} flashcards (${score}%). Retention of core concepts is well consolidated.`
          : `Recalled ${solidCount} of ${ratedCards.length} flashcards cleanly (${score}%). Review the ${weakSections.length} flagged section(s) marked Uncertain or Forgot.`;

      const saved = await saveCompletedLearningSession({
        item,
        existingState,
        mode: 'flashcard',
        difficulty: input.difficulty,
        scope: input.scope,
        language: input.language,
        complexityTier: input.complexityTier,
        questionCount: ratedCards.length,
        correctCount: solidCount,
        score,
        summaryFeedback,
        weakSections,
        payloadBody: {
          mode: 'flashcard',
          difficulty: input.difficulty,
          scope: input.scope,
          language: input.language,
          complexityTier: input.complexityTier,
          ...(input.customFocus ? { customFocus: input.customFocus } : {}),
          ...(input.sessionPurpose ? { sessionPurpose: input.sessionPurpose } : {}),
          flashcards: ratedCards,
          overallFeedback: summaryFeedback,
          strengths,
          weakSections,
        },
      });

      setScheduleDateInput(isoToLocalDateInput(saved.suggestedNextAtIso));
      setCompletedResult({
        session: saved.session,
        payload: saved.session.sessionPayload!,
        state: saved.state,
        recommendedDays: saved.recommendedDays,
        scheduleRationale: saved.scheduleRationale,
      });
      onSessionSaved(saved.state, saved.session);
      showXeenapsToast('success', `Flashcard session saved (${score}%).`);
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitFreeform = async () => {
    if (input.kind !== 'live_freeform' || isEvaluating || isSaving) return;
    if (freeformText.trim().length < 20) {
      showXeenapsToast(
        'warning',
        'Please write a fuller response from memory (at least a few sentences) before evaluating.'
      );
      return;
    }

    setIsEvaluating(true);
    try {
      const evaluation = await evaluateFreeformRecallWithAi({
        item,
        mode: input.mode,
        promptText: input.promptText,
        userResponse: freeformText.trim(),
        scope: input.scope,
        language: input.language,
      });

      const freeformSubmission: LearningFreeformSubmission = {
        promptText: input.promptText,
        guidingFocus: input.guidingFocus,
        userResponse: freeformText.trim(),
        coveredPoints: evaluation.coveredPoints,
        missedPoints: evaluation.missedPoints,
        misconceptions: evaluation.misconceptions,
      };

      const saved = await saveCompletedLearningSession({
        item,
        existingState,
        mode: input.mode,
        difficulty: input.difficulty,
        scope: input.scope,
        language: input.language,
        complexityTier: input.complexityTier,
        questionCount: Math.max(
          1,
          evaluation.coveredPoints.length + evaluation.missedPoints.length
        ),
        correctCount: evaluation.coveredPoints.length,
        score: evaluation.score,
        summaryFeedback: evaluation.overallFeedback,
        weakSections: evaluation.weakSections,
        payloadBody: {
          mode: input.mode,
          difficulty: input.difficulty,
          scope: input.scope,
          language: input.language,
          complexityTier: input.complexityTier,
          ...(input.customFocus ? { customFocus: input.customFocus } : {}),
          ...(input.sessionPurpose ? { sessionPurpose: input.sessionPurpose } : {}),
          freeform: freeformSubmission,
          overallFeedback: evaluation.overallFeedback,
          strengths: evaluation.strengths,
          weakSections: evaluation.weakSections,
          nextStepAdvice: evaluation.nextStepAdvice,
        },
      });

      setScheduleDateInput(isoToLocalDateInput(saved.suggestedNextAtIso));
      setCompletedResult({
        session: saved.session,
        payload: saved.session.sessionPayload!,
        state: saved.state,
        recommendedDays: saved.recommendedDays,
        scheduleRationale: saved.scheduleRationale,
      });
      onSessionSaved(saved.state, saved.session);
      showXeenapsToast('success', `Recall evaluated (${evaluation.score}%).`);
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleSaveScheduleAction = async (action: 'reschedule' | 'complete') => {
    const targetState = completedResult?.state || existingState;
    if (!targetState || isUpdatingSchedule) return;

    setIsUpdatingSchedule(true);
    try {
      const nextReviewAtIso =
        action === 'reschedule' ? localDateInputToReviewIso(scheduleDateInput) : null;
      const updated = await updateLearningScheduleOrStop({
        libraryId: item.id,
        existingState: targetState,
        latestSession: completedResult?.session || activeSession,
        action,
        nextReviewAtIso,
      });

      onStateUpdated(updated);
      if (action === 'complete') {
        setScheduleConfirmedText('Spaced repetition completed for this material.');
        showXeenapsToast('success', 'Material marked as completed.');
      } else {
        setScheduleConfirmedText(
          `Next review scheduled for ${formatUserDate(nextReviewAtIso)}.`
        );
        showXeenapsToast('success', 'Spaced repetition schedule updated.');
      }
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setIsUpdatingSchedule(false);
    }
  };

  // Keyboard support for live Flashcard 3D flip & 1-4 rating shortcuts
  const rateFlashcardRef = useRef(handleRateFlashcard);
  rateFlashcardRef.current = handleRateFlashcard;

  useEffect(() => {
    if (input.kind !== 'live_flashcard' || completedResult || isSaving) return;
    const currentCard = input.flashcards[cardIndex];
    if (!currentCard) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
        return;
      }

      if (e.key === 'Enter' && tag !== 'BUTTON') {
        e.preventDefault();
        setIsFlipped((prev) => !prev);
        return;
      }

      if (isFlipped) {
        if (e.key === '1') {
          e.preventDefault();
          void rateFlashcardRef.current(currentCard, 'again');
        } else if (e.key === '2') {
          e.preventDefault();
          void rateFlashcardRef.current(currentCard, 'hard');
        } else if (e.key === '3') {
          e.preventDefault();
          void rateFlashcardRef.current(currentCard, 'good');
        } else if (e.key === '4') {
          e.preventDefault();
          void rateFlashcardRef.current(currentCard, 'easy');
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [input, cardIndex, isFlipped, completedResult, isSaving]);

  const appendTeachingPhrase = (phrase: string) => {
    setFreeformText((prev) => {
      const trimmedEnd = prev.trimEnd();
      if (!trimmedEnd) return phrase.trimStart();
      return `${trimmedEnd}${phrase}`;
    });
    window.setTimeout(() => {
      freeformTextareaRef.current?.focus();
    }, 0);
  };

  // RENDER 1: ACTIVE QUIZ / PRE-TEST BEFORE SUBMISSION
  if (input.kind === 'live_quiz' && !completedResult) {
    const total = input.questions.length;
    const answered = Object.keys(selectedAnswers).length;
    const progressPct = total > 0 ? Math.round((answered / total) * 100) : 0;
    const clampedQuizIdx = Math.min(activeQuizIdx, Math.max(0, total - 1));
    const currentQuizQuestion = input.questions[clampedQuizIdx];

    const renderQuestionCard = (q: LearningQuizQuestion, qIdx: number) => (
      <div
        key={q.id}
        ref={(el) => {
          quizCardRefs.current[qIdx] = el;
        }}
        className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3.5 shadow-xs"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-bold text-primary tabular-nums">
            Question {qIdx + 1} of {total}
          </span>
          <span className="text-xs text-slate-400">
            {q.sourceModuleTitle}
            {q.sourceSubtopicHeading ? ` · ${q.sourceSubtopicHeading}` : ''}
          </span>
        </div>

        <p className="text-sm font-semibold text-slate-800 leading-relaxed">
          {q.question}
        </p>

        <div className="grid grid-cols-1 gap-2">
          {q.options.map((opt, optIdx) => {
            const isChosen = selectedAnswers[qIdx] === optIdx;
            const letter = String.fromCharCode(65 + optIdx);
            return (
              <button
                key={optIdx}
                type="button"
                onClick={() =>
                  setSelectedAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                }
                className={`w-full text-left px-3.5 py-3 rounded-xl border text-xs transition-colors flex items-start gap-2.5 cursor-pointer min-h-11 ${
                  isChosen
                    ? 'border-primary bg-sky-50/80 text-slate-900 font-semibold ring-1 ring-primary/20'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 transition-colors ${
                    isChosen
                      ? 'bg-primary text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {letter}
                </span>
                <span className="leading-relaxed pt-0.5">{opt}</span>
              </button>
            );
          })}
        </div>
      </div>
    );

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <button
            type="button"
            onClick={onBackToOverview}
            disabled={isSaving}
            className="min-h-11 px-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Performance</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50 p-0.5">
              <button
                type="button"
                onClick={() => setQuizViewMode('step')}
                className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  quizViewMode === 'step'
                    ? 'bg-white text-primary shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <Layers className="w-4 h-4" />
                <span>One-by-One</span>
              </button>
              <button
                type="button"
                onClick={() => setQuizViewMode('all')}
                className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                  quizViewMode === 'all'
                    ? 'bg-white text-primary shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <LayoutList className="w-4 h-4" />
                <span>All</span>
              </button>
            </div>

            <div className="text-xs font-medium text-slate-500 tabular-nums">
              {MODE_LABELS[input.mode]} · {answered} / {total} answered · {input.complexityTier}
            </div>
          </div>
        </div>

        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Interactive Question Number Navigator */}
        {total > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {input.questions.map((q, idx) => {
              const isAnswered = selectedAnswers[idx] !== undefined;
              const isCurrent = quizViewMode === 'step' && idx === clampedQuizIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setActiveQuizIdx(idx);
                    if (quizViewMode === 'all') {
                      quizCardRefs.current[idx]?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'nearest',
                      });
                    }
                  }}
                  className={`min-w-10 min-h-10 rounded-lg text-sm font-bold tabular-nums transition-all cursor-pointer border ${
                    isCurrent
                      ? 'bg-primary text-white border-primary ring-2 ring-primary/20'
                      : isAnswered
                      ? 'bg-sky-50 text-primary border-sky-200 hover:border-primary'
                      : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                  }`}
                  title={`Question ${idx + 1}${isAnswered ? ' (Answered)' : ''}`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        )}

        {quizViewMode === 'step' && currentQuizQuestion ? (
          <div className="space-y-3">
            {renderQuestionCard(currentQuizQuestion, clampedQuizIdx)}

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveQuizIdx((prev) => Math.max(0, prev - 1))}
                disabled={clampedQuizIdx === 0}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Previous</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveQuizIdx((prev) => Math.min(total - 1, prev + 1))}
                disabled={clampedQuizIdx >= total - 1}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-primary hover:bg-sky-50 hover:border-primary inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <span>Next Question</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {input.questions.map((q, qIdx) => renderQuestionCard(q, qIdx))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <p className="text-xs text-slate-500 tabular-nums">
            {answered === total
              ? 'All questions answered. Ready to evaluate.'
              : `${total - answered} question(s) remaining`}
          </p>
          <button
            type="button"
            onClick={handleSubmitQuiz}
            disabled={isSaving || answered < total}
            className="min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin" />
                <span>Saving Results...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>Submit Answers</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // RENDER 2: ACTIVE FLASHCARD RUNNER BEFORE COMPLETION (Interactive 3D Flip Deck)
  if (input.kind === 'live_flashcard' && !completedResult) {
    const cards = input.flashcards;
    const currentCard = cards[cardIndex];
    const progressPct =
      cards.length > 0 ? Math.round(((cardIndex + 1) / cards.length) * 100) : 0;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <button
            type="button"
            onClick={onBackToOverview}
            disabled={isSaving}
            className="min-h-11 px-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Performance</span>
          </button>
          <div className="text-xs font-medium text-slate-500 tabular-nums">
            Flashcard Recall · Card {cardIndex + 1} of {cards.length}
          </div>
        </div>

        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Deck Card Stepper Dots */}
        {cards.length > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {cards.map((c, idx) => {
                const rating = cardRatings[c.id];
                const isCurrent = idx === cardIndex;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={isSaving}
                    onClick={() => {
                      setCardIndex(idx);
                      setIsFlipped(false);
                      setShowHint(false);
                    }}
                    className={`h-2.5 rounded-full transition-all cursor-pointer ${
                      isCurrent
                        ? 'w-7 bg-primary'
                        : rating === 'easy' || rating === 'good'
                        ? 'w-2.5 bg-emerald-500'
                        : rating === 'hard'
                        ? 'w-2.5 bg-amber-400'
                        : rating === 'again'
                        ? 'w-2.5 bg-rose-400'
                        : 'w-2.5 bg-slate-200 hover:bg-slate-300'
                    }`}
                    title={`Card ${idx + 1}${rating ? ` (${RATING_META[rating].label})` : ''}`}
                  />
                );
              })}
            </div>
            <span className="hidden sm:inline text-xs text-slate-400">
              Space to flip · Keys 1–4 to rate
            </span>
          </div>
        )}

        {currentCard && (
          <div className="space-y-4">
            {/* Interactive 3D Flip Card */}
            <div className="xeenaps-flashcard-scene">
              <div
                role="button"
                tabIndex={0}
                aria-label={isFlipped ? 'Flashcard answer side. Click to flip to prompt.' : 'Flashcard prompt side. Click to reveal answer.'}
                onClick={() => setIsFlipped((prev) => !prev)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setIsFlipped((prev) => !prev);
                  }
                }}
                className={`xeenaps-flashcard-inner cursor-pointer select-none focus:outline-none ${
                  isFlipped ? 'is-flipped' : ''
                }`}
              >
                {/* FRONT FACE: RECALL PROMPT */}
                <div
                  aria-hidden={isFlipped}
                  className={`xeenaps-flashcard-face rounded-2xl border-2 border-slate-200 bg-white p-5 sm:p-7 min-h-64 sm:min-h-72 flex flex-col justify-between shadow-sm hover:border-sky-300 transition-colors ${
                    isFlipped ? 'pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 text-xs text-slate-400">
                    <span className="leading-snug">
                      {currentCard.sourceModuleTitle}
                      {currentCard.sourceSubtopicHeading
                        ? ` · ${currentCard.sourceSubtopicHeading}`
                        : ''}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-sky-50 text-primary font-bold shrink-0">
                      Prompt
                    </span>
                  </div>

                  <div className="py-5 space-y-3 text-center">
                    <p className="text-base sm:text-lg font-bold text-slate-800 leading-relaxed">
                      {currentCard.frontPrompt}
                    </p>
                    {showHint && currentCard.hint && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mx-auto max-w-xl text-xs text-slate-700 bg-amber-50/80 border border-amber-200 rounded-xl p-3 text-left"
                      >
                        <span className="font-bold text-amber-900">Hint: </span>
                        {currentCard.hint}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
                    {currentCard.hint ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setShowHint((prev) => !prev);
                        }}
                        className="inline-flex items-center gap-1 text-xs text-primary font-semibold hover:underline cursor-pointer"
                      >
                        <HelpCircle className="w-3.5 h-3.5" />
                        <span>{showHint ? 'Hide Hint' : 'Show Hint'}</span>
                      </button>
                    ) : (
                      <span />
                    )}

                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Tap card to flip</span>
                    </span>
                  </div>
                </div>

                {/* BACK FACE: ANSWER & EXPLANATION */}
                <div
                  aria-hidden={!isFlipped}
                  className={`xeenaps-flashcard-face xeenaps-flashcard-face-back rounded-2xl border-2 border-primary/40 bg-sky-50/35 p-5 sm:p-7 min-h-64 sm:min-h-72 flex flex-col justify-between shadow-sm ${
                    !isFlipped ? 'pointer-events-none' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 text-xs text-slate-500">
                    <span className="leading-snug">
                      {currentCard.sourceModuleTitle}
                      {currentCard.sourceSubtopicHeading
                        ? ` · ${currentCard.sourceSubtopicHeading}`
                        : ''}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-primary text-white font-bold shrink-0">
                      Answer
                    </span>
                  </div>

                  <div className="py-5 space-y-2.5 text-center">
                    <p className="text-xs font-bold uppercase tracking-wider text-primary">
                      Answer &amp; Explanation
                    </p>
                    <p className="text-sm sm:text-base font-semibold text-slate-800 leading-relaxed">
                      {currentCard.backAnswer}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-2 border-t border-sky-100 text-xs text-slate-500">
                    <span className="font-medium truncate">
                      Prompt: {currentCard.frontPrompt}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-primary shrink-0">
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Flip back</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Action & Confidence Rating Controls */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              {!isFlipped ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (cardIndex > 0) {
                        setCardIndex((prev) => prev - 1);
                        setIsFlipped(false);
                        setShowHint(false);
                      }
                    }}
                    disabled={cardIndex === 0 || isSaving}
                    className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous Card</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsFlipped(true)}
                    className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>Reveal Answer</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-600">
                      How well did you recall this?
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsFlipped(false)}
                      className="min-h-10 px-2 text-sm font-semibold text-slate-500 hover:text-primary inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCw className="w-4 h-4" />
                      <span>View Prompt</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['again', 'hard', 'good', 'easy'] as FlashcardRating[]).map((rating, rIdx) => {
                      const meta = RATING_META[rating];
                      return (
                        <button
                          key={rating}
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleRateFlashcard(currentCard, rating)}
                          className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 flex items-start justify-between gap-2 ${meta.toneClass}`}
                        >
                          <div>
                            <div className="text-xs font-bold">{meta.label}</div>
                            <div className="text-xs opacity-80">{meta.sub}</div>
                          </div>
                          <span className="hidden sm:inline-flex text-xs font-bold opacity-60 tabular-nums">
                            {rIdx + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  // RENDER 3: ACTIVE BRAIN DUMP / FEYNMAN PROMPT BEFORE EVALUATION
  if (input.kind === 'live_freeform' && !completedResult) {
    const isBrainDump = input.mode === 'brain_dump';
    const minutes = String(Math.floor(brainDumpElapsedSec / 60)).padStart(2, '0');
    const seconds = String(brainDumpElapsedSec % 60).padStart(2, '0');
    const checkedFocusCount = Object.values(checkedFeynmanFocus).filter(Boolean).length;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <button
            type="button"
            onClick={onBackToOverview}
            disabled={isEvaluating}
            className="min-h-11 px-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Performance</span>
          </button>

          <div className="flex flex-wrap items-center gap-2.5">
            {isBrainDump && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-primary" />
                <span>{minutes}:{seconds}</span>
                <button
                  type="button"
                  onClick={() => setIsTimerPaused((prev) => !prev)}
                  className="ml-1 text-slate-400 hover:text-primary cursor-pointer"
                  title={isTimerPaused ? 'Resume timer' : 'Pause timer'}
                >
                  {isTimerPaused ? (
                    <Play className="w-3 h-3" />
                  ) : (
                    <Pause className="w-3 h-3" />
                  )}
                </button>
              </div>
            )}

            <span className="text-xs font-medium text-slate-500">
              {MODE_LABELS[input.mode]} · {input.complexityTier}
            </span>
          </div>
        </div>

        {isBrainDump ? (
          /* BRAIN DUMP: STRICT BLIND SPRINT HEADER & TOGGLEABLE CHECKPOINTS */
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-primary uppercase tracking-wider">
                Free Recall Instructions
              </p>
              {input.guidingFocus.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowBrainDumpPrompts((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-primary text-xs font-semibold text-primary transition-colors cursor-pointer"
                >
                  {showBrainDumpPrompts ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Hide Checkpoints</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Peek Checkpoints ({input.guidingFocus.length})</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <p className="text-sm font-medium text-slate-800 leading-relaxed">
              {input.promptText}
            </p>

            {input.guidingFocus.length > 0 && !showBrainDumpPrompts && (
              <p className="text-xs text-slate-500 italic pt-1 border-t border-slate-200/70">
                Strict blind recall mode active — memory anchor points are hidden so you retrieve concepts purely on your own first.
              </p>
            )}

            {input.guidingFocus.length > 0 && showBrainDumpPrompts && (
              <div className="pt-2 border-t border-slate-200/70 space-y-1">
                <p className="text-xs font-semibold text-slate-600">
                  Key points to cover from memory:
                </p>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600">
                  {input.guidingFocus.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          /* FEYNMAN TEACH-BACK: TEACHING AUDIENCE FRAME & INTERACTIVE PILLAR CHECKLIST */
          <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold text-primary uppercase tracking-wider">
                <Lightbulb className="w-3.5 h-3.5" />
                <span>Feynman Teach-Back Prompt</span>
              </div>
              <span className="px-2.5 py-0.5 rounded-lg bg-white border border-sky-200 text-xs font-semibold text-primary">
                Target: Teach a beginner plainly
              </span>
            </div>

            <p className="text-sm font-medium text-slate-800 leading-relaxed">
              {input.promptText}
            </p>

            {input.guidingFocus.length > 0 && (
              <div className="pt-2.5 border-t border-sky-200/70 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Concept Checklist — click each pillar as you explain it:
                  </p>
                  <span className="text-xs font-bold text-primary tabular-nums">
                    {checkedFocusCount} / {input.guidingFocus.length} covered
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {input.guidingFocus.map((pt, i) => {
                    const isChecked = Boolean(checkedFeynmanFocus[i]);
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          setCheckedFeynmanFocus((prev) => ({ ...prev, [i]: !prev[i] }))
                        }
                        className={`text-left px-3 py-2 rounded-xl border text-xs transition-colors flex items-start gap-2 cursor-pointer ${
                          isChecked
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900 font-semibold'
                            : 'bg-white border-slate-200 text-slate-700 hover:border-primary/50'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                            isChecked ? 'text-emerald-600' : 'text-slate-300'
                          }`}
                        />
                        <span className="leading-snug">{pt}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-primary">
              Your Explanation
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {!isBrainDump && (
                <span
                  className={`px-2 py-0.5 rounded-lg border text-xs font-semibold ${feynmanClarityStats.toneClass}`}
                >
                  {feynmanClarityStats.label}
                  {feynmanClarityStats.sentenceCount >= 2
                    ? ` (${feynmanClarityStats.avgWordsPerSentence}w/sentence)`
                    : ''}
                </span>
              )}
              <span className="text-xs text-slate-400 tabular-nums">
                {freeformWordCount} words{isBrainDump ? ` · ${freeformIdeaLineCount} lines` : ''}
              </span>
            </div>
          </div>

          {isBrainDump ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isEvaluating}
                onClick={() => appendTeachingPhrase(freeformText.trim() ? '\n- ' : '- ')}
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-primary text-xs font-semibold text-slate-600 hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                + Bullet Thought
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isEvaluating}
                onClick={() =>
                  appendTeachingPhrase(
                    freeformText.trim()
                      ? '\n\nIn everyday terms, this works like '
                      : 'In everyday terms, this works like '
                  )
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-primary text-xs font-semibold text-slate-600 hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                + Everyday Analogy
              </button>
              <button
                type="button"
                disabled={isEvaluating}
                onClick={() =>
                  appendTeachingPhrase(
                    freeformText.trim() ? '\n\nFor example, ' : 'For example, '
                  )
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-primary text-xs font-semibold text-slate-600 hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                + Simple Example
              </button>
              <button
                type="button"
                disabled={isEvaluating}
                onClick={() =>
                  appendTeachingPhrase(
                    freeformText.trim()
                      ? '\n\nThis matters because '
                      : 'This matters because '
                  )
                }
                className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:border-primary text-xs font-semibold text-slate-600 hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
              >
                + Why It Matters
              </button>
            </div>
          )}

          <textarea
            ref={freeformTextareaRef}
            value={freeformText}
            onChange={(e) => setFreeformText(e.target.value)}
            disabled={isEvaluating}
            rows={9}
            placeholder={
              isBrainDump
                ? 'Write everything you recall from memory without checking the document...'
                : 'Explain this clearly in plain language as if teaching someone new to the topic...'
            }
            className="w-full rounded-xl border border-slate-200 bg-white p-3.5 text-base font-normal text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-y"
          />
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={handleSubmitFreeform}
            disabled={isEvaluating || freeformText.trim().length < 20}
            className="min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {isEvaluating ? (
              <>
                <Sparkles className="w-4 h-4 animate-spin" />
                <span>Evaluating Against Source...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Evaluate My Recall</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  // RENDER 4: COMPLETED RESULTS OR HISTORICAL REVIEW VIEW
  if (!activePayload || !activeSession) {
    return (
      <div className="py-10 text-center space-y-3">
        <p className="text-sm text-slate-500">Session details could not be loaded.</p>
        <button
          type="button"
          onClick={onBackToOverview}
          className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Back to Performance
        </button>
      </div>
    );
  }

  const scoreToneClass =
    activeSession.score >= 80
      ? 'text-emerald-700'
      : activeSession.score >= 60
      ? 'text-amber-700'
      : 'text-rose-700';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <button
          type="button"
          onClick={onBackToOverview}
          className="min-h-11 px-2 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:text-primary-dark cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Performance</span>
        </button>
        <span className="text-xs text-slate-500 tabular-nums">
          {MODE_LABELS[activeMode]} · {formatUserDate(activeSession.completedAt)}
        </span>
      </div>

      {/* Score & Summary Feedback */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-primary">
              {isReview ? 'Saved Session Result' : 'Session Evaluation'}
            </p>
            <div className="flex items-baseline gap-2.5 mt-0.5">
              <span className={`text-xl font-bold tabular-nums ${scoreToneClass}`}>
                {activeSession.score}%
              </span>
              {activeSession.questionCount > 0 && (
                <span className="text-xs text-slate-500 tabular-nums">
                  {activeSession.correctCount} / {activeSession.questionCount} mastered ·{' '}
                  {activePayload.complexityTier} tier
                </span>
              )}
            </div>
          </div>
          <div className="text-xs text-slate-500">
            Difficulty: <span className="font-semibold text-slate-700">{activePayload.difficulty}</span>
          </div>
        </div>

        {activePayload.overallFeedback && (
          <p className="text-xs text-slate-700 leading-relaxed pt-2 border-t border-slate-200/70">
            {activePayload.overallFeedback}
          </p>
        )}

        {activePayload.nextStepAdvice && (
          <p className="text-xs text-primary font-medium leading-relaxed">
            Next focus: {activePayload.nextStepAdvice}
          </p>
        )}

        {(activePayload.sessionPurpose === 'drill' || activeSession.sessionPurpose === 'drill') && (
          <p className="text-xs text-sky-700 font-medium leading-relaxed">
            Targeted Practice (Drill) — Main Document Mastery % and Streak preserved.
          </p>
        )}

        {activePayload.customFocus && (
          <p className="text-xs text-slate-600 leading-relaxed">
            <span className="font-semibold text-slate-700">Focus request:</span>{' '}
            {activePayload.customFocus}
          </p>
        )}
      </div>

      {/* Weak Sections Pointer with Direct Jump (PDF or Explanation) */}
      {activePayload.weakSections && activePayload.weakSections.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 md:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>Recommended Sections to Revisit</span>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold tabular-nums">
              {activePayload.weakSections.length} area(s)
            </span>
          </div>
          <div className="space-y-2.5">
            {activePayload.weakSections.map((weak, idx) => {
              const heading = formatWeakHeading(weak, item.title);
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-amber-200 bg-white p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 shadow-xs"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <p className="text-xs font-bold text-slate-900 leading-snug">
                      {heading.title}
                      {heading.subtitle ? ` · ${heading.subtitle}` : ''}
                    </p>
                    {weak.reason && (
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {weak.reason}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isPdfSourceAvailable && (
                      <button
                        type="button"
                        onClick={() => onJumpToStudyTarget(weak, true)}
                        className="min-h-10 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileText className="w-4 h-4" />
                        <span>Open in PDF</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onJumpToStudyTarget(weak, false)}
                      className="min-h-10 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-primary hover:text-white hover:border-primary text-sm font-semibold text-primary transition-colors cursor-pointer"
                    >
                      <span>Open Explanation</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Spaced Repetition Scheduler Bar */}
      {completedResult && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-primary">
                <Calendar className="w-4 h-4" />
                <span>Spaced Repetition Schedule</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                {completedResult.scheduleRationale}
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 tabular-nums shrink-0">
              +{completedResult.recommendedDays}d recommended
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-1">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <label className="text-sm font-semibold text-slate-600 shrink-0">
                Next Review Date:
              </label>
              <input
                type="date"
                value={scheduleDateInput}
                onChange={(e) => setScheduleDateInput(e.target.value)}
                disabled={isUpdatingSchedule}
                className="min-h-11 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2 text-base font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSaveScheduleAction('reschedule')}
                disabled={isUpdatingSchedule}
                className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                Save Schedule
              </button>
              {/* User Request 6: Mark as completed / stop button colored red */}
              <button
                type="button"
                onClick={() => handleSaveScheduleAction('complete')}
                disabled={isUpdatingSchedule}
                className="min-h-11 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white border border-rose-600 shadow-sm text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <StopCircle className="w-4 h-4" />
                <span>Stop &amp; Mark Completed</span>
              </button>
            </div>
          </div>

          {scheduleConfirmedText && (
            <p className="text-xs font-semibold text-emerald-700">{scheduleConfirmedText}</p>
          )}
        </div>
      )}

      {/* Detailed Answer Key & Explanations for Quiz / Pre-test */}
      {activePayload.questions && activePayload.questions.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-xs font-semibold text-primary">
            Questions &amp; Answer Key ({activePayload.questions.length})
          </h4>
          {activePayload.questions.map((q, qIdx) => {
            const isCorrect = q.userSelectedIndex === q.correctIndex;
            return (
              <div
                key={q.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 tabular-nums">
                    Question {qIdx + 1} · {q.sourceModuleTitle}
                    {q.sourceSubtopicHeading ? ` · ${q.sourceSubtopicHeading}` : ''}
                  </span>
                  {isCorrect ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Correct
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-rose-700 shrink-0">
                      <XCircle className="w-3.5 h-3.5" />
                      Missed
                    </span>
                  )}
                </div>

                <p className="text-sm font-semibold text-slate-800 leading-relaxed">
                  {q.question}
                </p>

                <div className="grid grid-cols-1 gap-1.5">
                  {q.options.map((opt, optIdx) => {
                    const isAnswer = optIdx === q.correctIndex;
                    const isUserPick = optIdx === q.userSelectedIndex;
                    const letter = String.fromCharCode(65 + optIdx);

                    let optClass = 'border-slate-200 bg-slate-50/50 text-slate-600';
                    if (isAnswer) {
                      optClass = 'border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold';
                    } else if (isUserPick && !isAnswer) {
                      optClass = 'border-rose-300 bg-rose-50 text-rose-900';
                    }

                    return (
                      <div
                        key={optIdx}
                        className={`px-3 py-2 rounded-xl border text-xs flex items-start gap-2 ${optClass}`}
                      >
                        <span className="font-bold shrink-0">{letter}.</span>
                        <span className="flex-1 leading-relaxed">{opt}</span>
                        {isAnswer && (
                          <span className="font-bold shrink-0">Answer Key</span>
                        )}
                        {isUserPick && !isAnswer && (
                          <span className="font-bold shrink-0">Your Choice</span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {q.explanation && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50/80 rounded-xl p-3 border border-slate-100">
                    {q.explanation}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Detailed Flashcard Review List */}
      {activePayload.flashcards && activePayload.flashcards.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold text-primary">
            Flashcards Reviewed ({activePayload.flashcards.length})
          </h4>
          {activePayload.flashcards.map((card, idx) => (
            <div
              key={card.id}
              className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-500 tabular-nums">
                  Card {idx + 1} · {card.sourceModuleTitle}
                </span>
                {card.selfRating && (
                  <span className="font-bold text-primary">
                    {RATING_META[card.selfRating]?.label || card.selfRating}
                  </span>
                )}
              </div>
              <p className="text-sm font-semibold text-slate-800">{card.frontPrompt}</p>
              <p className="text-xs text-slate-600 leading-relaxed pt-1 border-t border-slate-100">
                {card.backAnswer}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Detailed Freeform Evaluation Breakdown */}
      {activePayload.freeform && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
            <h4 className="text-xs font-semibold text-primary">Your Submission</h4>
            <p className="text-xs text-slate-500 italic">{activePayload.freeform.promptText}</p>
            <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-wrap pt-2 border-t border-slate-100">
              {activePayload.freeform.userResponse}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-1.5">
              <p className="text-xs font-semibold text-emerald-800">
                Concepts Covered ({activePayload.freeform.coveredPoints.length})
              </p>
              {activePayload.freeform.coveredPoints.length === 0 ? (
                <p className="text-xs text-slate-500">No key concepts matched.</p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                  {activePayload.freeform.coveredPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              )}
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 space-y-1.5">
              <p className="text-xs font-semibold text-rose-800">
                Blind Spots Missed ({activePayload.freeform.missedPoints.length})
              </p>
              {activePayload.freeform.missedPoints.length === 0 ? (
                <p className="text-xs text-slate-500">No major gaps detected.</p>
              ) : (
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                  {activePayload.freeform.missedPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {activePayload.freeform.misconceptions.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 space-y-1.5">
              <p className="text-xs font-semibold text-amber-800">
                Misconceptions to Clarify
              </p>
              <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700">
                {activePayload.freeform.misconceptions.map((pt, i) => (
                  <li key={i}>{pt}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
