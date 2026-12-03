import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  Brain,
  Calendar,
  FileQuestion,
  FileText,
  Layers,
  MessageSquare,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import {
  ActiveRecallMode,
  BloomsLevel,
  LibraryItem,
  LibraryLearningSession,
  LibraryLearningState,
  RecallDifficulty,
  RecallScope,
  WeakSectionPointer,
} from '@logic/types';
import {
  generateFreeformRecallPromptWithAi,
  generateLearningFlashcardsWithAi,
  generateLearningQuizWithAi,
  loadLearningSessionDetailPayload,
  updateLearningScheduleOrStop,
} from '@logic/services';
import {
  hydrateLibraryExplanationFromStorage,
  isValidS3AssetKey,
} from '@logic/services/unifiedStorageService';
import {
  computeLearningReadiness,
  formatLocalDateInput,
  formatUserDate,
  formatUserSafeAiError,
  isoToLocalDateInput,
  localDateInputToReviewIso,
  showXeenapsToast,
} from '@logic/utils';
import { FormDropdown } from '@ui/components/common/FormDropdown';
import {
  ActiveRecallSessionView,
  ActiveSessionInput,
} from './ActiveRecallSessionView';

interface LearningPerformanceModalProps {
  isOpen: boolean;
  item: LibraryItem;
  isPdfSourceAvailable: boolean;
  learningState: LibraryLearningState | null;
  sessions: LibraryLearningSession[];
  isLoadingOverview: boolean;
  autoStartPretestLanguage?: string | null;
  onConsumeAutoStartPretest?: () => void;
  onClose: () => void;
  onStateChange: (nextState: LibraryLearningState) => void;
  onSessionAdded: (
    nextState: LibraryLearningState,
    savedSession: LibraryLearningSession
  ) => void;
  onJumpToStudyTarget: (
    weakSection?: WeakSectionPointer,
    preferPdf?: boolean
  ) => void;
}

const RECALL_MODES: {
  id: Exclude<ActiveRecallMode, 'pretest'>;
  label: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'quiz',
    label: 'Quiz',
    description: 'Complexity-calibrated MCQ with answer keys',
    icon: <FileQuestion className="w-4 h-4" />,
  },
  {
    id: 'flashcard',
    label: 'Flashcard',
    description: 'Flip cards with 4-step confidence rating',
    icon: <Layers className="w-4 h-4" />,
  },
  {
    id: 'brain_dump',
    label: 'Brain Dump',
    description: 'Write everything remembered, check gaps',
    icon: <Brain className="w-4 h-4" />,
  },
  {
    id: 'feynman',
    label: 'Feynman Teach-Back',
    description: 'Explain clearly without jargon',
    icon: <MessageSquare className="w-4 h-4" />,
  },
];

const SESSION_MODE_LABELS: Record<ActiveRecallMode, string> = {
  pretest: 'Pre-test',
  quiz: 'Quiz',
  flashcard: 'Flashcard',
  brain_dump: 'Brain Dump',
  feynman: 'Feynman Teach-Back',
};

const COURSE_STATUS_LABELS: Record<string, string> = {
  not_started: 'Not Started',
  active: 'Active Review',
  completed: 'Completed',
  paused: 'Paused',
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

export const LearningPerformanceModal: React.FC<LearningPerformanceModalProps> = ({
  isOpen,
  item,
  isPdfSourceAvailable,
  learningState,
  sessions,
  isLoadingOverview,
  autoStartPretestLanguage,
  onConsumeAutoStartPretest,
  onClose,
  onStateChange,
  onSessionAdded,
  onJumpToStudyTarget,
}) => {
  const [selectedMode, setSelectedMode] =
    useState<Exclude<ActiveRecallMode, 'pretest'>>('quiz');
  const [quizDifficulty, setQuizDifficulty] = useState<BloomsLevel>(
    BloomsLevel.C2_UNDERSTAND
  );
  const [conceptualDepth, setConceptualDepth] = useState<'core' | 'deep'>('core');
  const [selectedScope, setSelectedScope] = useState<RecallScope>('full');
  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    learningState?.preferredLanguage || 'en'
  );

  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingLabel, setGeneratingLabel] = useState('');
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [activeSessionInput, setActiveSessionInput] =
    useState<ActiveSessionInput | null>(null);

  const [isEditingSchedule, setIsEditingSchedule] = useState(false);
  const [scheduleDateInput, setScheduleDateInput] = useState<string>(() => {
    if (learningState?.nextReviewAt) {
      return isoToLocalDateInput(learningState.nextReviewAt);
    }
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return formatLocalDateInput(tomorrow);
  });
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const [hydratedItem, setHydratedItem] = useState<LibraryItem>(item);
  const [isHydratingExplanation, setIsHydratingExplanation] = useState(false);

  useEffect(() => {
    setHydratedItem(item);
  }, [item]);

  useEffect(() => {
    let cancelled = false;
    if (!isOpen) return;
    const needsExplanation =
      !item._explanationHydrated &&
      (isValidS3AssetKey(item.explanationJsonId) || isValidS3AssetKey(item.insightJsonId));
    if (!needsExplanation) return;

    const hydrate = async () => {
      setIsHydratingExplanation(true);
      try {
        const next = await hydrateLibraryExplanationFromStorage(item);
        if (!cancelled) {
          setHydratedItem(next);
        }
      } finally {
        if (!cancelled) {
          setIsHydratingExplanation(false);
        }
      }
    };
    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [isOpen, item]);

  const hasContent = Boolean(hydratedItem.extractedJsonId);

  const readiness = useMemo(() => computeLearningReadiness(hydratedItem), [hydratedItem]);

  const languageOptions = useMemo(
    () => SUPPORTED_LANGUAGES.map((l) => ({ label: l.name, value: l.code })),
    []
  );
  const difficultyOptions = useMemo(
    () => Object.values(BloomsLevel).map((lvl) => ({ label: lvl, value: lvl })),
    []
  );

  useEffect(() => {
    if (learningState?.preferredLanguage) {
      setSelectedLanguage(learningState.preferredLanguage);
    }
    if (learningState?.nextReviewAt) {
      setScheduleDateInput(isoToLocalDateInput(learningState.nextReviewAt));
    }
  }, [learningState?.preferredLanguage, learningState?.nextReviewAt]);

  useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      setActiveSessionInput(null);
      setIsGenerating(false);
      setIsEditingSchedule(false);
    }
  }, [isOpen]);

  const handleCancelGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setGeneratingLabel('');
  };

  const launchPretest = async (languageCode: string) => {
    if (!hasContent) {
      showXeenapsToast('warning', 'Source text has not been extracted for this item yet.');
      return;
    }
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsGenerating(true);
    setGeneratingLabel('Preparing diagnostic Pre-test...');
    try {
      const generated = await generateLearningQuizWithAi({
        item: hydratedItem,
        mode: 'pretest',
        difficulty: 'diagnostic',
        scope: 'full',
        language: languageCode,
        signal: controller.signal,
      });

      setActiveSessionInput({
        kind: 'live_quiz',
        mode: 'pretest',
        difficulty: 'diagnostic',
        scope: 'full',
        language: languageCode,
        complexityTier: generated.complexityTier,
        questions: generated.questions,
      });
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', formatUserSafeAiError(err));
      }
    } finally {
      setIsGenerating(false);
      setGeneratingLabel('');
    }
  };

  useEffect(() => {
    if (isOpen && autoStartPretestLanguage) {
      const lang = autoStartPretestLanguage;
      setSelectedLanguage(lang);
      onConsumeAutoStartPretest?.();
      void launchPretest(lang);
    }
  }, [isOpen, autoStartPretestLanguage]);

  const handleLaunchActiveRecall = async () => {
    if (!hasContent || isGenerating) {
      if (!hasContent) {
        showXeenapsToast('warning', 'Extract source content first before starting active recall.');
      }
      return;
    }

    const effectiveScope: RecallScope =
      selectedScope === 'explored_only' && readiness.exploredTopics > 0
        ? 'explored_only'
        : 'full';

    const effectiveDifficulty: RecallDifficulty =
      selectedMode === 'quiz' ? quizDifficulty : conceptualDepth;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsGenerating(true);
    try {
      if (selectedMode === 'quiz') {
        setGeneratingLabel('Generating adaptive Quiz...');
        const res = await generateLearningQuizWithAi({
          item: hydratedItem,
          mode: 'quiz',
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          signal: controller.signal,
        });
        setActiveSessionInput({
          kind: 'live_quiz',
          mode: 'quiz',
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          complexityTier: res.complexityTier,
          questions: res.questions,
        });
      } else if (selectedMode === 'flashcard') {
        setGeneratingLabel('Creating Flashcard deck...');
        const res = await generateLearningFlashcardsWithAi({
          item: hydratedItem,
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          signal: controller.signal,
        });
        setActiveSessionInput({
          kind: 'live_flashcard',
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          complexityTier: res.complexityTier,
          flashcards: res.flashcards,
        });
      } else {
        setGeneratingLabel(
          selectedMode === 'brain_dump'
            ? 'Preparing Brain Dump prompt...'
            : 'Preparing Feynman Teach-Back prompt...'
        );
        const res = await generateFreeformRecallPromptWithAi({
          item: hydratedItem,
          mode: selectedMode,
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          signal: controller.signal,
        });
        setActiveSessionInput({
          kind: 'live_freeform',
          mode: selectedMode,
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          complexityTier: res.complexityTier,
          promptText: res.promptText,
          guidingFocus: res.guidingFocus,
        });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', formatUserSafeAiError(err));
      }
    } finally {
      setIsGenerating(false);
      setGeneratingLabel('');
    }
  };

  const handleInspectSession = async (session: LibraryLearningSession) => {
    if (loadingSessionId) return;
    setLoadingSessionId(session.id);
    try {
      const payload = await loadLearningSessionDetailPayload(session);
      if (!payload) {
        showXeenapsToast('warning', 'Detailed answers for this session were not found.');
        return;
      }
      setActiveSessionInput({
        kind: 'review',
        session,
        payload,
      });
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setLoadingSessionId(null);
    }
  };

  const handleInspectPretest = async () => {
    const pretestSession =
      sessions.find((s) => s.id === learningState?.pretestSessionId) ||
      sessions.find((s) => s.sessionType === 'pretest');
    if (!pretestSession) {
      showXeenapsToast('warning', 'Pre-test session record is not available.');
      return;
    }
    await handleInspectSession(pretestSession);
  };

  const handleQuickScheduleAction = async (
    action: 'reschedule' | 'complete' | 'pause'
  ) => {
    if (!learningState || isSavingSchedule) return;
    setIsSavingSchedule(true);
    try {
      const nextIso =
        action === 'reschedule' ? localDateInputToReviewIso(scheduleDateInput) : null;
      const updated = await updateLearningScheduleOrStop({
        libraryId: item.id,
        existingState: learningState,
        latestSession: sessions[0] || null,
        action,
        nextReviewAtIso: nextIso,
      });
      onStateChange(updated);
      setIsEditingSchedule(false);
      showXeenapsToast(
        'success',
        action === 'complete'
          ? 'Spaced repetition marked as completed.'
          : action === 'pause'
          ? 'Review schedule paused.'
          : 'Review date updated.'
      );
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setIsSavingSchedule(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      onClick={() => {
        if (!isGenerating) onClose();
      }}
    >
      <div
        className="w-full max-w-4xl max-h-full bg-white rounded-2xl border border-slate-200 shadow-xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-primary tracking-tight">
                Learning Performance
              </h2>
              <p className="text-xs text-slate-500 truncate">{item.title}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isGenerating}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-4 sm:p-5 space-y-4">
          {isGenerating ? (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary">
                <Sparkles className="w-5 h-5 animate-spin" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900">{generatingLabel}</p>
                <p className="text-xs text-slate-500">
                  Calibrating to source concepts and structure...
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelGeneration}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : activeSessionInput ? (
            <ActiveRecallSessionView
              item={hydratedItem}
              existingState={learningState}
              input={activeSessionInput}
              isPdfSourceAvailable={isPdfSourceAvailable}
              onBackToOverview={() => setActiveSessionInput(null)}
              onSessionSaved={(nextState, savedSession) => {
                onSessionAdded(nextState, savedSession);
              }}
              onStateUpdated={(nextState) => {
                onStateChange(nextState);
              }}
              onJumpToStudyTarget={(weak, preferPdf) => {
                onClose();
                onJumpToStudyTarget(weak, preferPdf);
              }}
            />
          ) : (
            <>
              {/* 1. Metrics Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">Pre-test Baseline</p>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xl font-bold text-slate-900 tabular-nums">
                      {learningState?.pretestScore !== null &&
                      learningState?.pretestScore !== undefined
                        ? `${learningState.pretestScore}%`
                        : '—'}
                    </span>
                    {learningState?.pretestScore !== null &&
                    learningState?.pretestScore !== undefined ? (
                      <button
                        type="button"
                        onClick={handleInspectPretest}
                        disabled={Boolean(loadingSessionId)}
                        className="text-xs font-bold text-primary hover:underline cursor-pointer"
                      >
                        Review Key
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => launchPretest(selectedLanguage)}
                        disabled={!hasContent}
                        className="text-xs font-bold text-primary hover:underline cursor-pointer disabled:opacity-40"
                      >
                        Take Pre-test
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {learningState?.pretestCompletedAt
                      ? formatUserDate(learningState.pretestCompletedAt)
                      : 'Not taken yet'}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">Latest Recall</p>
                  <div className="text-xl font-bold text-primary tabular-nums">
                    {learningState?.latestScore !== null &&
                    learningState?.latestScore !== undefined
                      ? `${learningState.latestScore}%`
                      : '—'}
                  </div>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {learningState?.lastReviewedAt
                      ? `Last: ${formatUserDate(learningState.lastReviewedAt)}`
                      : 'No recall sessions yet'}
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">Best Score &amp; Streak</p>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-xl font-bold text-emerald-700 tabular-nums">
                      {learningState?.bestScore !== null &&
                      learningState?.bestScore !== undefined
                        ? `${learningState.bestScore}%`
                        : '—'}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums">
                      · {learningState?.streakCount || 0} streak
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {learningState?.attemptCount || 0} total attempts
                  </p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">Spaced Repetition</p>
                  <div className="text-sm font-bold text-slate-900">
                    {COURSE_STATUS_LABELS[learningState?.courseStatus || 'not_started'] ||
                      'Not Started'}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                    <span>
                      {learningState?.nextReviewAt
                        ? `Due ${formatUserDate(learningState.nextReviewAt)}`
                        : learningState?.courseStatus === 'completed'
                        ? 'Review cycle stopped'
                        : 'Unscheduled'}
                    </span>
                    {learningState && (
                      <button
                        type="button"
                        onClick={() => setIsEditingSchedule((prev) => !prev)}
                        className="font-bold text-primary hover:underline cursor-pointer"
                      >
                        {isEditingSchedule ? 'Close' : 'Edit'}
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Schedule Editor */}
              {isEditingSchedule && learningState && (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-primary shrink-0" />
                    <label className="text-xs font-semibold text-slate-700">
                      Next Review Date:
                    </label>
                    <input
                      type="date"
                      value={scheduleDateInput}
                      onChange={(e) => setScheduleDateInput(e.target.value)}
                      disabled={isSavingSchedule}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleQuickScheduleAction('reschedule')}
                      disabled={isSavingSchedule}
                      className="px-3.5 py-1.5 rounded-xl bg-primary text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      Save Date
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickScheduleAction('complete')}
                      disabled={isSavingSchedule}
                      className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50 shadow-sm border border-rose-600"
                    >
                      Mark Completed
                    </button>
                  </div>
                </div>
              )}

              {/* Latest Weak Sections Reminder (Readable Cards) */}
              {learningState?.latestWeakSections &&
                learningState.latestWeakSections.length > 0 && (
                  <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-950">
                        Priority Sections to Revisit
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold tabular-nums">
                        {learningState.latestWeakSections.length} area(s)
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {learningState.latestWeakSections.slice(0, 4).map((w, idx) => {
                        const heading = formatWeakHeading(w, item.title);
                        return (
                          <div
                            key={idx}
                            className="rounded-xl border border-amber-200 bg-white p-3 flex flex-col justify-between gap-2.5 shadow-xs"
                          >
                            <div className="space-y-1">
                              <p className="text-xs font-bold text-slate-900 leading-snug">
                                {heading.title}
                                {heading.subtitle ? ` · ${heading.subtitle}` : ''}
                              </p>
                              {w.reason && (
                                <p className="text-xs text-slate-700 leading-relaxed">
                                  {w.reason}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1.5 border-t border-slate-100">
                              {isPdfSourceAvailable && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onClose();
                                    onJumpToStudyTarget(w, true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>Open in PDF</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onJumpToStudyTarget(w, false);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-primary hover:text-white hover:border-primary text-xs font-bold text-primary transition-colors cursor-pointer"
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

              {/* 2. Active Recall Launch Studio */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-sm font-bold text-primary">
                    Active Recall Studio
                  </h3>

                  <div className="flex items-center gap-2 w-full sm:w-56">
                    <span className="text-xs font-semibold text-slate-600 shrink-0">
                      Language:
                    </span>
                    <div className="flex-1 min-w-0">
                      <FormDropdown
                        options={languageOptions}
                        value={selectedLanguage}
                        onChange={(val) => setSelectedLanguage(val)}
                        placeholder="Language"
                      />
                    </div>
                  </div>
                </div>

                {/* Always-visible Material Scope & Reading Coverage Bar */}
                <div
                  className={`rounded-xl border p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                    readiness.hasOutline && readiness.isLowCoverage
                      ? 'border-amber-200 bg-amber-50/50'
                      : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className={`w-4 h-4 shrink-0 mt-0.5 ${
                        readiness.hasOutline && readiness.isLowCoverage ? 'text-amber-600' : 'text-primary'
                      }`}
                    />
                    <div className="space-y-0.5 text-xs">
                      {isHydratingExplanation && !readiness.hasOutline ? (
                        <>
                          <p className="font-semibold text-slate-800">
                            Checking reading progress...
                          </p>
                          <p className="text-slate-600">
                            Loading explored subtopics from storage.
                          </p>
                        </>
                      ) : readiness.hasOutline ? (
                        <>
                          <p className="font-semibold text-slate-800 tabular-nums">
                            Reading progress: {readiness.exploredTopics} of{' '}
                            {readiness.totalTopics} subtopics explored ({readiness.exploredPercent}
                            %) · {readiness.masteredTopics} mastered
                          </p>
                          <p className="text-slate-600">
                            {readiness.exploredTopics === 0
                              ? 'Explore at least 1 topic in the Explanation tab to enable Studied Topics Only, or test the entire document.'
                              : readiness.isLowCoverage
                              ? 'You can test the entire document or limit questions to studied sections.'
                              : 'Most explanation topics have been explored.'}
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="font-semibold text-slate-800">
                            Material Scope: Full Document or Studied Topics
                          </p>
                          <p className="text-slate-600">
                            Generate an outline and explore topics in Explanation to focus recall on studied sections.
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedScope('full')}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        selectedScope === 'full' || readiness.exploredTopics === 0
                          ? 'bg-primary text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Full Document
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedScope('explored_only')}
                      disabled={readiness.exploredTopics === 0}
                      title={
                        readiness.exploredTopics === 0
                          ? 'Explore at least 1 topic in the Explanation tab first'
                          : 'Focus recall on studied subtopics only'
                      }
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                        readiness.exploredTopics === 0
                          ? 'text-slate-400 cursor-not-allowed opacity-60'
                          : selectedScope === 'explored_only'
                          ? 'bg-primary text-white cursor-pointer'
                          : 'text-slate-600 hover:bg-slate-50 cursor-pointer'
                      }`}
                    >
                      Studied Topics Only
                    </button>
                  </div>
                </div>

                {/* Mode Picker */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {RECALL_MODES.map((m) => {
                    const active = selectedMode === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMode(m.id)}
                        className={`p-3 rounded-xl border text-left transition-colors cursor-pointer space-y-1 ${
                          active
                            ? 'border-primary bg-sky-50/70 text-slate-900'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={active ? 'text-primary' : 'text-slate-400'}>
                            {m.icon}
                          </span>
                          <span className="text-xs font-bold">{m.label}</span>
                        </div>
                        <p className="text-xs text-slate-500 leading-snug">{m.description}</p>
                      </button>
                    );
                  })}
                </div>

                {/* Difficulty Selector + Launch CTA */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
                  {selectedMode === 'quiz' ? (
                    <div className="flex items-center gap-2 w-full sm:w-72">
                      <span className="text-xs font-semibold text-slate-600 shrink-0">
                        Difficulty:
                      </span>
                      <div className="flex-1 min-w-0">
                        <FormDropdown
                          options={difficultyOptions}
                          value={quizDifficulty}
                          onChange={(val) => setQuizDifficulty(val as BloomsLevel)}
                          placeholder="Cognitive level"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-600">Depth:</span>
                      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                        <button
                          type="button"
                          onClick={() => setConceptualDepth('core')}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            conceptualDepth === 'core'
                              ? 'bg-primary text-white'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          Core Foundations
                        </button>
                        <button
                          type="button"
                          onClick={() => setConceptualDepth('deep')}
                          className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                            conceptualDepth === 'deep'
                              ? 'bg-primary text-white'
                              : 'text-slate-600 hover:bg-white'
                          }`}
                        >
                          Deep Synthesis
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleLaunchActiveRecall}
                    disabled={!hasContent}
                    className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>
                      {hasContent
                        ? `Start ${SESSION_MODE_LABELS[selectedMode]}`
                        : 'Extract Content First'}
                    </span>
                  </button>
                </div>
              </div>

              {/* 3. Session History List */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-primary">
                    Session History ({sessions.length})
                  </h3>
                  {isLoadingOverview && (
                    <span className="text-xs text-slate-400">Refreshing history...</span>
                  )}
                </div>

                {sessions.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center space-y-1.5">
                    <Award className="w-5 h-5 text-slate-300 mx-auto" />
                    <p className="text-xs font-medium text-slate-500">
                      No Pre-test or Active Recall sessions recorded yet.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                    {sessions.map((s) => {
                      const scoreColor =
                        s.score >= 80
                          ? 'text-emerald-700'
                          : s.score >= 60
                          ? 'text-amber-700'
                          : 'text-rose-700';

                      return (
                        <div
                          key={s.id}
                          className="p-3.5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="font-bold text-slate-900">
                                {SESSION_MODE_LABELS[s.sessionType]}
                              </span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-600">{s.difficulty}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-500 uppercase">{s.language}</span>
                              <span className="text-slate-400">·</span>
                              <span className="text-slate-400 tabular-nums">
                                {formatUserDate(s.completedAt)}
                              </span>
                            </div>
                            {s.summaryFeedback && (
                              <p className="text-xs text-slate-600 line-clamp-1">
                                {s.summaryFeedback}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            <span
                              className={`text-sm font-bold tabular-nums ${scoreColor}`}
                            >
                              {s.score}%
                            </span>
                            <button
                              type="button"
                              onClick={() => handleInspectSession(s)}
                              disabled={loadingSessionId === s.id}
                              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-primary hover:text-white hover:border-primary text-xs font-bold text-primary transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {loadingSessionId === s.id ? 'Loading...' : 'Review'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
