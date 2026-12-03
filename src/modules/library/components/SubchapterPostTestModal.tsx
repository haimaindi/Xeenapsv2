import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AcademicCapIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ForwardIcon,
  XCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { ExplanationPostTestQuestion } from '@logic/types';
import { AcademicRichText } from '@ui/components/common/AcademicRichText';

export type PostTestModalMode = 'choice' | 'quiz';

interface SubchapterPostTestModalProps {
  isOpen: boolean;
  initialMode: PostTestModalMode;
  topicHeading: string;
  questions: ExplanationPostTestQuestion[];
  isAlreadyMastered: boolean;
  onClose: () => void;
  onSkipMaster: () => Promise<void> | void;
  onCompleteMaster: () => Promise<void> | void;
}

const getOptionLetter = (idx: number): string => {
  return String.fromCharCode(65 + idx);
};

const getScoreBadgeClass = (percent: number): string => {
  if (percent >= 80) return 'bg-emerald-50 border-emerald-200 text-emerald-800';
  if (percent >= 50) return 'bg-amber-50 border-amber-200 text-amber-800';
  return 'bg-rose-50 border-rose-200 text-rose-800';
};

const getScoreProgressColor = (percent: number): string => {
  const clamped = Math.max(0, Math.min(100, percent));
  const hue = clamped <= 50
    ? Math.round((clamped / 50) * 42)
    : Math.round(42 + ((clamped - 50) / 50) * 100);
  return `hsl(${hue}, 78%, 42%)`;
};

export const SubchapterPostTestModal: React.FC<SubchapterPostTestModalProps> = ({
  isOpen,
  initialMode,
  topicHeading,
  questions,
  isAlreadyMastered,
  onClose,
  onSkipMaster,
  onCompleteMaster,
}) => {
  const [step, setStep] = useState<PostTestModalMode>(initialMode);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, number>>({});
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isApplyingMastery, setIsApplyingMastery] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep(initialMode);
      setSelectedAnswers({});
      setIsSubmitted(false);
      setIsApplyingMastery(false);
    }
  }, [isOpen, initialMode, topicHeading]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isApplyingMastery) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isApplyingMastery, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const totalQuestions = questions.length;
  const answeredCount = Object.keys(selectedAnswers).length;
  const allAnswered = totalQuestions > 0 && answeredCount === totalQuestions;

  const correctCount = questions.reduce((acc, q, idx) => {
    return selectedAnswers[idx] === q.correctIndex ? acc + 1 : acc;
  }, 0);
  const scorePercent = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const handleRetry = () => {
    setSelectedAnswers({});
    setIsSubmitted(false);
  };

  const handleConfirmMaster = async (skipQuiz: boolean) => {
    if (isApplyingMastery) return;
    setIsApplyingMastery(true);
    try {
      if (skipQuiz) {
        await onSkipMaster();
      } else {
        await onCompleteMaster();
      }
    } finally {
      setIsApplyingMastery(false);
    }
  };

  const radius = 22;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (scorePercent / 100) * circumference;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isApplyingMastery) onClose();
      }}
    >
      <div
        data-tour="library-posttest-modal"
        className="bg-white w-full max-w-2xl rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="subchapter-post-test-title"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <AcademicCapIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3
                id="subchapter-post-test-title"
                className="text-base font-bold text-primary tracking-tight"
              >
                {step === 'choice'
                  ? 'Verify Topic Understanding'
                  : isAlreadyMastered
                  ? 'Topic Retest Quiz'
                  : 'Sub-Topic Post-Test'}
              </h3>
              <p className="text-xs text-slate-500 truncate">
                <AcademicRichText inline content={topicHeading} variant="light" />
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isApplyingMastery}
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        {step === 'choice' ? (
          <div className="p-4 sm:p-6 space-y-5 overflow-y-auto">
            <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-100 space-y-1.5">
              <p className="text-xs sm:text-sm font-bold text-primary">
                Quick Comprehension Check ({totalQuestions}{' '}
                {totalQuestions === 1 ? 'Question' : 'Questions'})
              </p>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed text-justify">
                Complete a short post-test to reinforce mastery of this topic, or skip directly to mark it as mastered. Scores are iterative and only displayed during this session.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isApplyingMastery}
                onClick={() => setStep('quiz')}
                className="min-h-11 p-4 rounded-xl border border-primary bg-primary text-white hover:bg-primary-dark text-left space-y-1.5 transition-colors cursor-pointer shadow-sm"
              >
                <div className="flex items-center gap-2 text-sm font-bold">
                  <AcademicCapIcon className="w-4 h-4 shrink-0" />
                  <span>Take Post-Test</span>
                </div>
                <p className="text-xs sm:text-sm text-sky-100 leading-relaxed">
                  Answer {totalQuestions} tailored questions with instant explanations.
                </p>
              </button>

              <button
                type="button"
                disabled={isApplyingMastery}
                onClick={() => handleConfirmMaster(true)}
                className="min-h-11 p-4 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-slate-700 text-left space-y-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <ForwardIcon className="w-4 h-4 shrink-0 text-slate-600" />
                  <span>Skip & Mark Mastered</span>
                </div>
                <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
                  Mark this topic mastered right away without taking the quiz.
                </p>
              </button>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isApplyingMastery}
                onClick={onClose}
                className="w-full sm:w-auto min-h-11 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-sm transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="p-5 md:p-6 space-y-5 overflow-y-auto custom-scrollbar flex-1">
              {/* Ephemeral Score Banner after submission */}
              {isSubmitted && (
                <div
                  className={`p-4 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${getScoreBadgeClass(
                    scorePercent
                  )}`}
                >
                  <div className="flex items-center gap-3">
                    <div className="relative w-14 h-14 shrink-0 flex items-center justify-center bg-white rounded-full border border-slate-200">
                      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 52 52">
                        <circle
                          cx="26"
                          cy="26"
                          r={radius}
                          fill="none"
                          stroke="#e2e8f0"
                          strokeWidth="5"
                        />
                        <circle
                          cx="26"
                          cy="26"
                          r={radius}
                          fill="none"
                          stroke={getScoreProgressColor(scorePercent)}
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={strokeDashoffset}
                        />
                      </svg>
                      <span className="absolute text-xs font-bold text-slate-800">
                        {scorePercent}%
                      </span>
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold">
                        Session Score: {correctCount} / {totalQuestions} Correct
                      </p>
                      <p className="text-xs opacity-90">
                        {scorePercent >= 80
                          ? 'Strong mastery demonstrated on this sub-topic.'
                          : scorePercent >= 50
                          ? 'Good progress. Review the highlighted explanations below.'
                          : 'Consider reviewing the sub-topic notes and retrying.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Questions List */}
              <div className="space-y-4">
                {questions.map((q, qIdx) => {
                  const chosenIdx = selectedAnswers[qIdx];
                  const isCorrect = isSubmitted && chosenIdx === q.correctIndex;

                  return (
                    <div
                      key={qIdx}
                      className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded-md bg-primary text-white text-xs font-bold shrink-0">
                            Q{qIdx + 1}
                          </span>
                          <div className="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">
                            <AcademicRichText content={q.question} variant="light" />
                          </div>
                        </div>
                        {isSubmitted && (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold shrink-0 ${
                              isCorrect
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {isCorrect ? (
                              <CheckCircleIcon className="w-3.5 h-3.5" />
                            ) : (
                              <XCircleIcon className="w-3.5 h-3.5" />
                            )}
                            <span>{isCorrect ? 'Correct' : 'Incorrect'}</span>
                          </span>
                        )}
                      </div>

                      <div className="space-y-2">
                        {q.options.map((opt, oIdx) => {
                          const isSelected = chosenIdx === oIdx;
                          const isAnswerKey = q.correctIndex === oIdx;

                          let optionClass =
                            'bg-white border-slate-200 text-slate-700 hover:border-primary/50 hover:bg-sky-50/40';
                          if (!isSubmitted && isSelected) {
                            optionClass =
                              'bg-sky-50 border-primary text-primary ring-1 ring-primary';
                          } else if (isSubmitted) {
                            if (isAnswerKey) {
                              optionClass =
                                'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold';
                            } else if (isSelected && !isAnswerKey) {
                              optionClass =
                                'bg-rose-50 border-rose-300 text-rose-900';
                            } else {
                              optionClass = 'bg-white border-slate-200 text-slate-500';
                            }
                          }

                          return (
                            <button
                              key={oIdx}
                              type="button"
                              disabled={isSubmitted}
                              onClick={() =>
                                setSelectedAnswers((prev) => ({
                                  ...prev,
                                  [qIdx]: oIdx,
                                }))
                              }
                              className={`w-full min-h-11 text-left px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm transition-colors flex items-start gap-2.5 ${optionClass} ${
                                isSubmitted ? 'cursor-default' : 'cursor-pointer'
                              }`}
                            >
                              <span className="w-6 h-6 rounded-md bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center shrink-0">
                                {getOptionLetter(oIdx)}
                              </span>
                              <span className="flex-1 leading-relaxed">
                                <AcademicRichText inline content={opt} variant="light" />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {isSubmitted && q.explanation && (
                        <div className="p-3 rounded-lg bg-white border border-slate-200 text-xs sm:text-sm text-slate-700 leading-relaxed space-y-1 text-justify break-words">
                          <span className="font-bold text-primary block">Explanation:</span>
                          <AcademicRichText content={q.explanation} variant="light" />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-slate-50/60 shrink-0">
              <span className="text-xs sm:text-sm font-medium text-slate-500">
                {isSubmitted
                  ? 'Score is not permanently saved — you may retry anytime.'
                  : `${answeredCount} of ${totalQuestions} answered`}
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!isSubmitted ? (
                  <>
                    <button
                      type="button"
                      onClick={onClose}
                      className="min-h-11 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-sm transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!allAnswered}
                      onClick={() => setIsSubmitted(true)}
                      className="min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Submit Answers
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isApplyingMastery}
                      onClick={handleRetry}
                      className="min-h-11 px-4 py-2.5 bg-white border border-slate-200 hover:border-primary text-slate-700 hover:text-primary rounded-xl font-bold text-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ArrowPathIcon className="w-4 h-4 shrink-0" />
                      <span>Retry Quiz</span>
                    </button>
                    {isAlreadyMastered ? (
                      <button
                        type="button"
                        onClick={onClose}
                        className="min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer"
                      >
                        Done
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isApplyingMastery}
                        onClick={() => handleConfirmMaster(false)}
                        className="min-h-11 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircleIcon className="w-4 h-4 shrink-0" />
                        <span>Complete & Mark Mastered</span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
};

export default SubchapterPostTestModal;
