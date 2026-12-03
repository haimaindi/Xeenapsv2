import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FlagIcon as FlagOutline,
} from '@heroicons/react/24/outline';
import { FlagIcon as FlagSolid } from '@heroicons/react/24/solid';
import { QuestionItem } from '@logic/types';
import AcademicRichText from '@ui/components/common/AcademicRichText';

export interface CbtFocusModeProps {
  questions?: QuestionItem[];
  mode?: 'draft_review' | 'practice_exam';
  title?: string;
  initialScoreEnabled?: boolean;
  isSavingDrafts?: boolean;
  onVerifyEvidencePdf?: (question: QuestionItem) => void;
  onSaveSelectedDrafts?: (selectedQuestions: QuestionItem[]) => Promise<void> | void;
  onDiscardDraft?: (questionId: string) => void;
  onDiscardAllDrafts?: () => void;
  onExit: () => void;
}

const formatElapsed = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

export const CbtFocusMode: React.FC<CbtFocusModeProps> = ({
  questions = [],
  mode = 'practice_exam',
  title = 'Question Simulation',
  initialScoreEnabled = true,
  isSavingDrafts = false,
  onVerifyEvidencePdf,
  onSaveSelectedDrafts,
  onDiscardDraft,
  onDiscardAllDrafts,
  onExit,
}) => {
  const isDraftMode = mode === 'draft_review';

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [peekedIds, setPeekedIds] = useState<Record<string, boolean>>({});
  const [flaggedIds, setFlaggedIds] = useState<Record<string, boolean>>({});
  const [selectedSaveIds, setSelectedSaveIds] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    questions.forEach((q) => {
      initial[q.id] = true;
    });
    return initial;
  });

  const [scoreEnabled, setScoreEnabled] = useState<boolean>(initialScoreEnabled);
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  useEffect(() => {
    setSelectedSaveIds((prev) => {
      const next: Record<string, boolean> = {};
      questions.forEach((q) => {
        next[q.id] = prev[q.id] !== undefined ? prev[q.id] : true;
      });
      return next;
    });
    if (currentIndex >= questions.length && questions.length > 0) {
      setCurrentIndex(questions.length - 1);
    }
  }, [questions, currentIndex]);

  useEffect(() => {
    if (isFinished) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isFinished]);

  const currentQuestion = questions[currentIndex];
  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id])).length,
    [questions, answers]
  );

  const selectedToSaveList = useMemo(
    () => questions.filter((q) => selectedSaveIds[q.id]),
    [questions, selectedSaveIds]
  );

  const summaryStats = useMemo(() => {
    const total = questions.length;
    const correct = questions.filter(
      (q) => answers[q.id] && answers[q.id] === q.correctAnswer
    ).length;
    const percent = total > 0 ? Math.round((correct / total) * 100) : 0;

    const byBloom: Record<string, { total: number; correct: number }> = {};
    questions.forEach((q) => {
      const key = q.bloomLevel;
      if (!byBloom[key]) byBloom[key] = { total: 0, correct: 0 };
      byBloom[key].total += 1;
      if (answers[q.id] === q.correctAnswer) {
        byBloom[key].correct += 1;
      }
    });

    return { total, correct, percent, byBloom };
  }, [questions, answers]);

  if (typeof document === 'undefined') return null;

  if (questions.length === 0) {
    return createPortal(
      <div className="fixed inset-0 xeenaps-modal-overlay bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 max-w-md w-full text-center space-y-4">
          <h3 className="text-lg font-bold text-primary">No Questions in Simulation</h3>
          <p className="text-sm text-slate-600 leading-relaxed">
            All draft questions have been discarded or none were selected.
          </p>
          <button
            type="button"
            onClick={onExit}
            className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer"
          >
            Return to Question Bank
          </button>
        </div>
      </div>,
      document.body
    );
  }

  const chosenAnswer = currentQuestion ? answers[currentQuestion.id] : undefined;
  const isPeeked = currentQuestion ? Boolean(peekedIds[currentQuestion.id]) || isFinished : false;
  const isFlagged = currentQuestion ? Boolean(flaggedIds[currentQuestion.id]) : false;

  const handleSelectOption = (key: string) => {
    if (!currentQuestion || isFinished) return;
    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: key }));
  };

  const togglePeek = () => {
    if (!currentQuestion) return;
    setPeekedIds((prev) => ({
      ...prev,
      [currentQuestion.id]: !prev[currentQuestion.id],
    }));
  };

  const toggleFlag = () => {
    if (!currentQuestion) return;
    setFlaggedIds((prev) => ({
      ...prev,
      [currentQuestion.id]: !prev[currentQuestion.id],
    }));
  };

  const toggleSaveSelect = (id: string) => {
    setSelectedSaveIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelectAllSave = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    questions.forEach((q) => {
      next[q.id] = checked;
    });
    setSelectedSaveIds(next);
  };

  const handleResetAttempt = () => {
    setAnswers({});
    setPeekedIds({});
    setIsFinished(false);
    setElapsedSeconds(0);
    setCurrentIndex(0);
  };

  return createPortal(
    <div
      data-tour="library-qb-cbt-mode"
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-50 flex flex-col overflow-hidden"
    >
      {/* Top CBT Header Bar */}
      <header className="bg-white border-b border-slate-200 px-4 md:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors shrink-0 whitespace-nowrap cursor-pointer"
          >
            <ChevronLeftIcon className="w-4 h-4 shrink-0" />
            <span>{isDraftMode ? 'Back to Drafts' : 'Exit Simulation'}</span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-semibold">
              <span className="text-primary font-bold">
                {isDraftMode ? 'Unsaved AI Drafts · Local Memory' : 'CBT Exam Simulation'}
              </span>
              <span>·</span>
              <span className="tabular-nums">
                Answered {answeredCount}/{questions.length}
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-bold text-primary truncate">
              {title}
            </h2>
          </div>
        </div>

        <div className="w-full md:w-auto flex flex-wrap items-center justify-between md:justify-end gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setScoreEnabled((prev) => !prev)}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl border text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              scoreEnabled
                ? 'border-primary bg-sky-50 text-primary'
                : 'border-slate-200 bg-white text-slate-500'
            }`}
          >
            Score Feedback: {scoreEnabled ? 'On' : 'Off'}
          </button>

          <div className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono font-bold text-primary tabular-nums inline-flex items-center justify-center shrink-0">
            {formatElapsed(elapsedSeconds)}
          </div>

          {!isFinished ? (
            <button
              type="button"
              onClick={() => setIsFinished(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer"
            >
              Finish Attempt
            </button>
          ) : (
            <button
              type="button"
              onClick={handleResetAttempt}
              className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
            >
              Retry Attempt
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-4 sm:py-6 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* Primary Question Stage (Below Quiz Navigation on small/medium screens, left on desktop) */}
          <div className="order-2 lg:order-1 lg:col-span-8 space-y-5 min-w-0">
            {isFinished && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-500">
                      Simulation Summary
                    </div>
                    <h3 className="text-lg font-bold text-primary mt-0.5">
                      {scoreEnabled
                        ? `Score: ${summaryStats.percent}% (${summaryStats.correct} of ${summaryStats.total} correct)`
                        : `Completed ${answeredCount} of ${summaryStats.total} items`}
                    </h3>
                  </div>
                  <div className="text-left sm:text-right tabular-nums text-xs text-slate-500">
                    <div>Time: {formatElapsed(elapsedSeconds)}</div>
                    <div>Answered: {answeredCount}/{summaryStats.total}</div>
                  </div>
                </div>

                {scoreEnabled && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
                    {Object.entries(summaryStats.byBloom).map(([lvl, stat]) => (
                      <div
                        key={lvl}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div className="text-xs font-bold text-primary">{lvl}</div>
                        <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                          {stat.correct}/{stat.total} correct
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {currentQuestion && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 md:p-7 space-y-5 sm:space-y-6">
                {/* Question Metadata Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <span className="font-bold text-primary tabular-nums">
                      Question {currentIndex + 1} of {questions.length}
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-bold text-primary">
                      {currentQuestion.bloomLevel}
                    </span>
                    {currentQuestion.customLabel && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-600">{currentQuestion.customLabel}</span>
                      </>
                    )}
                    {currentQuestion.language && (
                      <>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">{currentQuestion.language}</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto sm:justify-end">
                    <button
                      type="button"
                      onClick={toggleFlag}
                      className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold border whitespace-nowrap transition-colors cursor-pointer ${
                        isFlagged
                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {isFlagged ? (
                        <FlagSolid className="w-4 h-4 text-amber-500 shrink-0" />
                      ) : (
                        <FlagOutline className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isFlagged ? 'Flagged' : 'Flag'}</span>
                    </button>

                    {isDraftMode && (
                      <label className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm font-semibold text-primary whitespace-nowrap cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(selectedSaveIds[currentQuestion.id])}
                          onChange={() => toggleSaveSelect(currentQuestion.id)}
                          className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                        />
                        <span>Keep to Save</span>
                      </label>
                    )}
                  </div>
                </div>

                {/* Stem / Vignette */}
                <div className="max-w-3xl">
                  <AcademicRichText
                    content={currentQuestion.questionText}
                    variant="light"
                    className="text-base text-slate-800 leading-relaxed font-medium"
                  />
                </div>

                {/* 5 MCQ Options (A-E) */}
                <div className="space-y-2.5">
                  {(currentQuestion.options || []).map((opt) => {
                    const isPicked = chosenAnswer === opt.key;
                    const isCorrect = opt.key === currentQuestion.correctAnswer;

                    let cardStyle =
                      'border-slate-200 bg-white hover:border-primary/50 hover:bg-slate-50/50';
                    let keyBadgeStyle = 'bg-slate-100 text-slate-700';

                    if (isPeeked) {
                      if (isCorrect) {
                        cardStyle = 'border-emerald-300 bg-emerald-50/60';
                        keyBadgeStyle = 'bg-emerald-600 text-white';
                      } else if (isPicked && !isCorrect) {
                        cardStyle = 'border-rose-300 bg-rose-50/60';
                        keyBadgeStyle = 'bg-rose-600 text-white';
                      }
                    } else if (isPicked) {
                      cardStyle = 'border-primary bg-sky-50/70 ring-1 ring-primary';
                      keyBadgeStyle = 'bg-primary text-white';
                    }

                    const rationaleText = isCorrect
                      ? currentQuestion.reasoningCorrect
                      : currentQuestion.reasoningDistractors?.[opt.key] ||
                        `Option ${opt.key} is incorrect based on the document evidence.`;

                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleSelectOption(opt.key)}
                        disabled={isFinished}
                        className={`w-full text-left p-3.5 sm:p-4 rounded-xl border transition-colors flex items-start gap-3.5 cursor-pointer disabled:cursor-default ${cardStyle}`}
                      >
                        <span
                          className={`w-7 h-7 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 ${keyBadgeStyle}`}
                        >
                          {opt.key}
                        </span>
                        <span className="flex-1 min-w-0 space-y-1.5 block">
                          <span className="flex items-start justify-between gap-2">
                            <span className="text-base text-slate-800 leading-relaxed">
                              <AcademicRichText
                                inline
                                content={opt.text}
                                variant="light"
                              />
                            </span>
                            {isPeeked && isCorrect && (
                              <span className="text-xs font-semibold text-emerald-700 shrink-0 mt-1">
                                Correct
                              </span>
                            )}
                            {isPeeked && isPicked && !isCorrect && (
                              <span className="text-xs font-semibold text-rose-600 shrink-0 mt-1">
                                Incorrect
                              </span>
                            )}
                          </span>

                          {isPeeked && rationaleText && (
                            <span
                              className={`block text-sm leading-relaxed ${
                                isCorrect
                                  ? 'text-emerald-800 font-medium'
                                  : 'text-slate-600'
                              }`}
                            >
                              <AcademicRichText
                                inline
                                content={rationaleText}
                                variant="light"
                              />
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Peeked Evidence Anchor Box */}
                {isPeeked &&
                  (currentQuestion.verbatimReference || currentQuestion.sourceSection) && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="text-xs font-semibold text-primary">
                          Document Evidence
                          {currentQuestion.evidencePage
                            ? ` · Page ${currentQuestion.evidencePage}`
                            : ''}
                          {currentQuestion.sourceSection
                            ? ` · ${currentQuestion.sourceSection}`
                            : ''}
                        </div>
                        {onVerifyEvidencePdf && currentQuestion.collectionId && (
                          <button
                            type="button"
                            onClick={() => onVerifyEvidencePdf(currentQuestion)}
                            className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-dark whitespace-nowrap transition-colors cursor-pointer shrink-0"
                          >
                            Verify in Viewer
                          </button>
                        )}
                      </div>
                      {currentQuestion.verbatimReference && (
                        <p className="text-sm italic text-slate-600 leading-relaxed">
                          &ldquo;{currentQuestion.verbatimReference}&rdquo;
                        </p>
                      )}
                    </div>
                  )}

                {/* Bottom Question Navigation & Actions */}
                <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                      disabled={currentIndex === 0}
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <ChevronLeftIcon className="w-4 h-4 shrink-0" />
                      <span>Previous</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                      }
                      disabled={currentIndex >= questions.length - 1}
                      className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span>Next</span>
                      <ChevronRightIcon className="w-4 h-4 shrink-0" />
                    </button>
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full sm:w-auto sm:justify-end">
                    {!isFinished && (
                      <button
                        type="button"
                        onClick={togglePeek}
                        className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
                      >
                        {isPeeked ? 'Hide Answer & Rationale' : 'Peek Answer & Evidence'}
                      </button>
                    )}

                    {isDraftMode && onDiscardDraft && (
                      <button
                        type="button"
                        onClick={() => onDiscardDraft(currentQuestion.id)}
                        className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
                      >
                        Discard This Draft
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Quiz Navigator & Draft Save Panel (Top on mobile/tablet, Right on desktop) */}
          <aside className="order-1 lg:order-2 lg:col-span-4 space-y-4 min-w-0">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-base font-bold text-primary">Quiz Navigation</h4>
                <span className="text-xs font-semibold text-slate-500 tabular-nums">
                  {answeredCount}/{questions.length} done
                </span>
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-5 gap-2.5">
                {questions.map((q, idx) => {
                  const isCurrent = idx === currentIndex;
                  const isAnswered = Boolean(answers[q.id]);
                  const isQFlagged = Boolean(flaggedIds[q.id]);
                  const isKeepChecked = Boolean(selectedSaveIds[q.id]);
                  const isQCorrect =
                    isFinished && answers[q.id] === q.correctAnswer;
                  const isQWrong =
                    isFinished && Boolean(answers[q.id]) && answers[q.id] !== q.correctAnswer;

                  let btnClass =
                    'border-slate-200 bg-white text-slate-700 hover:border-primary/50';
                  if (isFinished) {
                    if (isQCorrect) btnClass = 'border-emerald-300 bg-emerald-50 text-emerald-800';
                    else if (isQWrong) btnClass = 'border-rose-300 bg-rose-50 text-rose-800';
                  } else if (isAnswered) {
                    btnClass = 'border-primary bg-primary text-white';
                  }

                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setCurrentIndex(idx)}
                      className={`relative min-h-11 rounded-xl border text-sm font-bold tabular-nums transition-colors cursor-pointer flex items-center justify-center ${btnClass} ${
                        isCurrent ? 'ring-2 ring-primary ring-offset-1' : ''
                      }`}
                    >
                      {idx + 1}
                      {isQFlagged && (
                        <span
                          className="absolute -top-1.5 -right-1.5 bg-white rounded-full p-0.5 shadow-sm border border-amber-200 flex items-center justify-center"
                          aria-label="Flagged"
                        >
                          <FlagSolid className="w-3 h-3 text-amber-500" />
                        </span>
                      )}
                      {isDraftMode && isKeepChecked && (
                        <span
                          className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-600 text-white flex items-center justify-center border border-white"
                          aria-label="Selected to Save"
                        >
                          <CheckIcon className="w-2.5 h-2.5 stroke-2" />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 pt-2 border-t border-slate-100">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-primary inline-block" />
                  Answered
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded border border-slate-300 bg-white inline-block" />
                  Unanswered
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FlagSolid className="w-3.5 h-3.5 text-amber-500 inline-block" />
                  Flagged
                </span>
              </div>
            </div>

            {isDraftMode && onSaveSelectedDrafts && (
              <div className="bg-white border border-amber-200 rounded-2xl p-5 space-y-4">
                <div>
                  <div className="text-xs font-bold text-amber-800">
                    Unsaved Local Drafts
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Select which generated questions you want to keep in your Question Bank. Unselected or discarded drafts will not be saved.
                  </p>
                </div>

                <div className="flex items-center justify-between text-xs font-semibold text-primary">
                  <span className="tabular-nums">
                    {selectedToSaveList.length} of {questions.length} selected
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectAllSave(true)}
                      className="text-primary hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      type="button"
                      onClick={() => handleSelectAllSave(false)}
                      className="text-slate-500 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={selectedToSaveList.length === 0 || isSavingDrafts}
                    onClick={() => onSaveSelectedDrafts(selectedToSaveList)}
                    className="w-full min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingDrafts
                      ? 'Saving Questions...'
                      : `Save Selected (${selectedToSaveList.length})`}
                  </button>

                  {onDiscardAllDrafts && (
                    <button
                      type="button"
                      disabled={isSavingDrafts}
                      onClick={onDiscardAllDrafts}
                      className="w-full min-h-11 px-4 py-2.5 bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Discard All Drafts
                    </button>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CbtFocusMode;
