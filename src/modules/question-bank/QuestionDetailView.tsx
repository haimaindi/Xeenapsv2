import React, { useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';
import { BloomsLevel, LibraryItem, QuestionItem } from '@logic/types';
import {
  deleteQuestion,
  saveQuestionRecord,
} from '@logic/services/QuestionService';
import { fetchQuestionsByIds } from '@logic/services/QuestionSupabaseService';
import { FormDropdown } from '@ui/components/common/FormDropdown';
import AcademicRichText from '@ui/components/common/AcademicRichText';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import QuestionSetupModal from './QuestionSetupModal';
import QuestionExportModal from './QuestionExportModal';
import CbtFocusMode from './CbtFocusMode';
import { useQuestionPdfViewer } from './useQuestionPdfViewer';
import {
  getStoredDraftQuestions,
  removeStoredDraftQuestion,
  updateStoredDraftQuestion,
} from './QuestionDraftStore';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import {
  DEMO_QB_DRAFT_QUESTIONS,
  DEMO_QB_SAVED_QUESTIONS,
} from '@modules/library/libraryDemoFixtures';

const ALL_DEMO_QUESTIONS = [...DEMO_QB_SAVED_QUESTIONS, ...DEMO_QB_DRAFT_QUESTIONS];
const QB_DETAIL_TOUR_IDS = ['qb-detail'];

interface QuestionDetailViewProps {
  libraryItems?: LibraryItem[];
}

interface QuestionDetailLocationState {
  question?: QuestionItem;
  isDraft?: boolean;
  draftStorageKey?: string;
  returnPath?: string;
  returnState?: any;
}

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;
const BLOOM_OPTIONS = Object.values(BloomsLevel);

export const QuestionDetailView: React.FC<QuestionDetailViewProps> = ({
  libraryItems = [],
}) => {
  const { questionId } = useParams<{ questionId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = (location.state as QuestionDetailLocationState | null) || null;

  const isDemoQuestion = Boolean(questionId && questionId.startsWith('demo-q-'));
  const isDraft = Boolean(locationState?.isDraft);
  const draftStorageKey = locationState?.draftStorageKey || '';
  const returnPath = locationState?.returnPath || '/questions';
  const returnState = locationState?.returnState;

  useRouteTourStarter(QB_DETAIL_TOUR_IDS);
  const { isActive: isTourOpen, activeTourId, activeStepId } = useGuidedTour();
  const isDetailTourActive = Boolean(isTourOpen && activeTourId === 'qb-detail');

  const initialQuestion = useMemo(() => {
    if (isDemoQuestion && questionId) {
      return (
        ALL_DEMO_QUESTIONS.find((q) => q.id === questionId) ||
        DEMO_QB_SAVED_QUESTIONS[0]
      );
    }
    if (
      locationState?.question &&
      (!questionId || locationState.question.id === questionId)
    ) {
      return locationState.question;
    }
    if (draftStorageKey && questionId) {
      const match = getStoredDraftQuestions(draftStorageKey).find(
        (q) => q.id === questionId
      );
      if (match) return match;
    }
    return null;
  }, [isDemoQuestion, locationState?.question, draftStorageKey, questionId]);

  const [item, setItem] = useState<QuestionItem | null>(initialQuestion);
  const [draft, setDraft] = useState<QuestionItem | null>(initialQuestion);
  const [isLoading, setIsLoading] = useState<boolean>(!initialQuestion);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [isSimSetupOpen, setIsSimSetupOpen] = useState(false);
  const [activeCbt, setActiveCbt] = useState<{
    questions: QuestionItem[];
    title: string;
    scoreEnabled: boolean;
  } | null>(null);
  const [isExportOpen, setIsExportOpen] = useState(false);

  const { openEvidenceInPdf, pdfViewerPortal } = useQuestionPdfViewer(libraryItems);

  useEffect(() => {
    const handleDetailPrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId || !nextStepId.startsWith('qb-detail-')) return;
      setIsEditing(nextStepId === 'qb-detail-edit');
    };
    window.addEventListener('xeenaps-qb-detail-tour-prepare', handleDetailPrepare);
    return () => {
      window.removeEventListener('xeenaps-qb-detail-tour-prepare', handleDetailPrepare);
    };
  }, []);

  useEffect(() => {
    if (isDetailTourActive) {
      setIsEditing(activeStepId === 'qb-detail-edit');
    } else if (isDemoQuestion) {
      setIsEditing(false);
    }
  }, [isDetailTourActive, activeStepId, isDemoQuestion]);

  useEffect(() => {
    let cancelled = false;

    if (initialQuestion) {
      setItem(initialQuestion);
      setDraft(initialQuestion);
      setIsLoading(false);
      return;
    }

    if (!questionId) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    fetchQuestionsByIds([questionId])
      .then((rows) => {
        if (cancelled) return;
        const found = rows[0] || null;
        setItem(found);
        setDraft(found);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialQuestion, questionId]);

  const handleBack = () => {
    navigate(returnPath, returnState ? { state: returnState } : undefined);
  };

  const handleOptionTextChange = (key: string, nextText: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        options: prev.options.map((opt) =>
          opt.key === key ? { ...opt, text: nextText } : opt
        ),
      };
    });
  };

  const handleDistractorReasonChange = (key: string, nextReason: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        reasoningDistractors: {
          ...(prev.reasoningDistractors || {}),
          [key]: nextReason,
        },
      };
    });
  };

  const handleSave = async () => {
    if (!draft || isSaving) return;
    if (isDemoQuestion) {
      setItem(draft);
      setIsEditing(false);
      showXeenapsToast('info', 'Demo preview: Inline edits apply to the temporary tour view only.');
      return;
    }
    const updatedPayload: QuestionItem = {
      ...draft,
      updatedAt: new Date().toISOString(),
    };

    if (isDraft && draftStorageKey) {
      updateStoredDraftQuestion(draftStorageKey, updatedPayload);
      setItem(updatedPayload);
      setDraft(updatedPayload);
      setIsEditing(false);
      showXeenapsToast('success', 'Draft question updated in local memory.');
      return;
    }

    setIsSaving(true);
    try {
      const ok = await saveQuestionRecord(updatedPayload);
      if (ok) {
        setItem(updatedPayload);
        setDraft(updatedPayload);
        setIsEditing(false);
        showXeenapsToast('success', 'Question updated.');
      } else {
        showXeenapsToast('error', 'Failed to update question.');
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    if (isDemoQuestion) {
      showXeenapsToast('info', 'Demo preview: Sample question cannot be deleted during the tour.');
      return;
    }

    if (isDraft && draftStorageKey) {
      removeStoredDraftQuestion(draftStorageKey, item.id);
      showXeenapsToast('info', 'Draft discarded.');
      handleBack();
      return;
    }

    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const ok = await deleteQuestion(item.id);
    if (ok) {
      showXeenapsToast('success', 'Question deleted.');
      handleBack();
    } else {
      showXeenapsToast('error', 'Failed to delete question.');
    }
  };

  if (isLoading) {
    return (
      <div className="w-full py-8 space-y-4">
        <div className="h-10 w-32 rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-40 rounded-2xl bg-slate-100 animate-pulse" />
        <div className="h-64 rounded-2xl bg-slate-100 animate-pulse" />
      </div>
    );
  }

  if (!item || !draft) {
    return (
      <div className="w-full py-12 px-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-4 max-w-lg mx-auto">
          <h2 className="text-lg font-bold text-primary">Question Not Found</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            This question may have been removed or is no longer available in this view.
          </p>
          <button
            type="button"
            onClick={handleBack}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm transition-colors cursor-pointer"
          >
            <ChevronLeftIcon className="w-4 h-4 shrink-0" />
            <span>Back to Question Bank</span>
          </button>
        </div>
      </div>
    );
  }

  const displayItem = isEditing ? draft : item;

  return (
    <div className="w-full pb-14 space-y-5">
      {/* Page Header */}
      <div
        data-tour="qb-detail-header"
        className="bg-white border border-slate-200 rounded-2xl px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
      >
        <div className="flex items-center gap-3 min-w-0 w-full lg:w-auto lg:flex-1">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors shrink-0 whitespace-nowrap cursor-pointer"
          >
            <ChevronLeftIcon className="w-4 h-4 shrink-0" />
            <span>Back</span>
          </button>

          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-bold text-primary">{displayItem.bloomLevel}</span>
              {displayItem.customLabel && (
                <>
                  <span>·</span>
                  <span>{displayItem.customLabel}</span>
                </>
              )}
              {displayItem.language && (
                <>
                  <span>·</span>
                  <span>{displayItem.language}</span>
                </>
              )}
              {isDraft && (
                <>
                  <span>·</span>
                  <span className="text-amber-700 font-semibold">
                    Draft in Local Memory
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 min-w-0 mt-0.5">
              <h1 className="text-base sm:text-lg font-bold text-primary tracking-tight truncate">
                {displayItem.collectionTitle || 'Question Details & Evidence'}
              </h1>
              <TourTriggerButton
                tourId="qb-detail"
                ariaLabel="Open Question Details guided tour"
              />
            </div>
          </div>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 lg:justify-end min-w-0">
          {isEditing ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setDraft(item);
                  setIsEditing(false);
                }}
                disabled={isSaving}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel Edit
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setDraft(item);
                  setIsEditing(true);
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => setIsSimSetupOpen(true)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
              >
                Simulate
              </button>
              <button
                type="button"
                onClick={() => setIsExportOpen(true)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
              >
                Export
              </button>
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
              >
                {isDraft ? 'Discard' : 'Delete'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Content Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 md:p-7 space-y-5">
        {isEditing ? (
          <div data-tour="qb-detail-edit-area" className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
              <FormDropdown
                label="Bloom Level"
                options={BLOOM_OPTIONS}
                value={draft.bloomLevel}
                onChange={(val) =>
                  setDraft({ ...draft, bloomLevel: val as BloomsLevel })
                }
                allowCustom={false}
                isMulti={false}
              />
              <div className="space-y-1.5">
                <label className="block text-sm font-semibold text-primary">
                  Topic Label
                </label>
                <input
                  type="text"
                  value={draft.customLabel}
                  onChange={(e) => setDraft({ ...draft, customLabel: e.target.value })}
                  className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">
                Question Stem / Vignette
              </label>
              <textarea
                rows={4}
                value={draft.questionText}
                onChange={(e) => setDraft({ ...draft, questionText: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors resize-y"
              />
            </div>

            <div className="space-y-2.5">
              <label className="block text-sm font-semibold text-primary">
                Options (A–E) &amp; Correct Key
              </label>
              {OPTION_KEYS.map((key) => {
                const opt = draft.options.find((o) => o.key === key) || { key, text: '' };
                const isCorrect = draft.correctAnswer === key;
                return (
                  <div
                    key={key}
                    className={`p-3 rounded-xl border space-y-2 ${
                      isCorrect ? 'border-emerald-300 bg-emerald-50/40' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDraft({ ...draft, correctAnswer: key })}
                        className={`min-h-11 min-w-11 rounded-xl text-sm font-bold shrink-0 cursor-pointer transition-colors flex items-center justify-center ${
                          isCorrect
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {key}
                      </button>
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => handleOptionTextChange(key, e.target.value)}
                        className="w-full min-h-11 px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-base font-normal text-slate-800 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                      />
                    </div>
                    {isCorrect ? (
                      <textarea
                        rows={2}
                        value={draft.reasoningCorrect}
                        onChange={(e) =>
                          setDraft({ ...draft, reasoningCorrect: e.target.value })
                        }
                        placeholder={`Why option ${key} is correct...`}
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors resize-y"
                      />
                    ) : (
                      <textarea
                        rows={2}
                        value={draft.reasoningDistractors?.[key] || ''}
                        onChange={(e) => handleDistractorReasonChange(key, e.target.value)}
                        placeholder={`Why option ${key} is incorrect...`}
                        className="w-full px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors resize-y"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">
                Verbatim Evidence Quote (from source document)
              </label>
              <textarea
                rows={2}
                value={draft.verbatimReference}
                onChange={(e) =>
                  setDraft({ ...draft, verbatimReference: e.target.value })
                }
                className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors resize-y"
              />
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div data-tour="qb-detail-options" className="space-y-6">
              {/* Question Stem */}
              <AcademicRichText
                content={displayItem.questionText}
                variant="light"
                className="text-base font-medium text-slate-800 leading-relaxed"
              />

              {/* 5 Options with Per-Option Rationales */}
              <div className="space-y-2.5">
                {(displayItem.options || []).map((opt) => {
                  const isCorrect = opt.key === displayItem.correctAnswer;
                  const rationale = isCorrect
                    ? displayItem.reasoningCorrect
                    : displayItem.reasoningDistractors?.[opt.key];

                  return (
                    <div
                      key={opt.key}
                      className={`p-3.5 rounded-xl border ${
                        isCorrect
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`w-7 h-7 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                            isCorrect
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {opt.key}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <span
                              className={`text-base leading-relaxed ${
                                isCorrect
                                  ? 'font-semibold text-emerald-950'
                                  : 'text-slate-800'
                              }`}
                            >
                              <AcademicRichText
                                inline
                                content={opt.text}
                                variant="light"
                              />
                            </span>
                            {isCorrect && (
                              <span className="text-xs font-semibold text-emerald-700 shrink-0 mt-1">
                                Correct
                              </span>
                            )}
                          </div>
                          {rationale && (
                            <AcademicRichText
                              content={rationale}
                              variant="light"
                              className={`text-sm leading-relaxed ${
                                isCorrect ? 'text-emerald-800' : 'text-slate-600'
                              }`}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Verbatim Source Evidence */}
            {(displayItem.verbatimReference || displayItem.sourceSection) && (
              <div
                data-tour="qb-detail-evidence"
                className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2.5"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="text-xs font-semibold text-primary">
                    Source Evidence
                    {displayItem.evidencePage ? ` · Page ${displayItem.evidencePage}` : ''}
                    {displayItem.sourceSection ? ` · ${displayItem.sourceSection}` : ''}
                  </div>
                  {displayItem.collectionId && (
                    <button
                      type="button"
                      onClick={() => {
                        if (isDemoQuestion) {
                          showXeenapsToast('info', 'Demo preview: Opens Unified Viewer jumped directly to this highlighted passage.');
                          return;
                        }
                        void openEvidenceInPdf(displayItem);
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-3.5 py-2 rounded-xl bg-primary text-white text-sm font-semibold hover:bg-primary-dark whitespace-nowrap transition-colors cursor-pointer shrink-0"
                    >
                      Verify in Viewer
                    </button>
                  )}
                </div>
                {displayItem.verbatimReference && (
                  <p className="text-sm italic text-slate-600 leading-relaxed">
                    &ldquo;{displayItem.verbatimReference}&rdquo;
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Simulation & Export Modals */}
      <QuestionSetupModal
        isOpen={isSimSetupOpen}
        mode="simulate"
        sourceTitle={displayItem.collectionTitle || 'Question Simulation'}
        questionPoolCount={1}
        onClose={() => setIsSimSetupOpen(false)}
        onStart={(opts) => {
          setIsSimSetupOpen(false);
          setActiveCbt({
            questions: [displayItem],
            title: displayItem.collectionTitle || 'Question Simulation',
            scoreEnabled: opts?.scoreEnabled ?? true,
          });
        }}
      />

      {activeCbt && (
        <CbtFocusMode
          questions={activeCbt.questions}
          mode="practice_exam"
          title={activeCbt.title}
          initialScoreEnabled={activeCbt.scoreEnabled}
          onVerifyEvidencePdf={(q) => void openEvidenceInPdf(q)}
          onExit={() => setActiveCbt(null)}
        />
      )}

      {isExportOpen && (
        <QuestionExportModal
          isOpen={isExportOpen}
          questions={[displayItem]}
          defaultTitle={`${displayItem.collectionTitle || 'Question'} - Question`}
          sourceCollections={libraryItems}
          onClose={() => setIsExportOpen(false)}
        />
      )}

      {pdfViewerPortal}
    </div>
  );
};

export default QuestionDetailView;
