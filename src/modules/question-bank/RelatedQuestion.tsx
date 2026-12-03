import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
// @ts-ignore
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';
import Swal from 'sweetalert2';
import {
  BloomsLevel,
  LibraryItem,
  QuestionGenerationConfig,
  QuestionItem,
} from '@logic/types';
import {
  deleteQuestion,
  deleteQuestionsBatch,
  fetchRelatedQuestionsLookahead,
  generateQuestionsDraftWorkflow,
  saveQuestionsBatch,
} from '@logic/services/QuestionService';
import { useGameLoaderState } from '@logic/hooks';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import AcademicRichText from '@ui/components/common/AcademicRichText';
import { FullscreenGameLoader } from '@ui/components/common/loaders';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import QuestionSetupModal from './QuestionSetupModal';
import QuestionExportModal from './QuestionExportModal';
import AddToQuestionGroupModal from './AddToQuestionGroupModal';
import CbtFocusMode from './CbtFocusMode';
import { useQuestionPdfViewer } from './useQuestionPdfViewer';
import {
  clearStoredDraftQuestions,
  getStoredDraftQuestions,
  setStoredDraftQuestions,
} from './QuestionDraftStore';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  DEMO_QB_DRAFT_QUESTIONS,
  DEMO_QB_SAVED_QUESTIONS,
  isDemoLibraryId,
} from '@modules/library/libraryDemoFixtures';

interface RelatedQuestionProps {
  collection?: LibraryItem;
  collectionId?: string;
  collectionTitle?: string;
  onBack?: () => void;
  onRefresh?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onRegisterSaveDraftsHandler?: (handler: () => Promise<boolean>) => void;
  onRegisterDiscardDraftsHandler?: (handler: () => void) => void;
  onVerifyEvidencePdf?: (quote: string, pageHint?: number, topic?: string) => void;
  className?: string;
}

const BLOOM_FILTERS: { label: string; value: string }[] = [
  { label: 'All', value: 'All' },
  { label: 'C1', value: BloomsLevel.C1_REMEMBER },
  { label: 'C2', value: BloomsLevel.C2_UNDERSTAND },
  { label: 'C3', value: BloomsLevel.C3_APPLY },
  { label: 'C4', value: BloomsLevel.C4_ANALYZE },
  { label: 'C5', value: BloomsLevel.C5_EVALUATE },
  { label: 'C6', value: BloomsLevel.C6_CREATE },
];

export const RelatedQuestion: React.FC<RelatedQuestionProps> = ({
  collection,
  collectionId: propCollectionId,
  collectionTitle: propCollectionTitle,
  onBack,
  onRefresh,
  onDirtyChange,
  onRegisterSaveDraftsHandler,
  onRegisterDiscardDraftsHandler,
  onVerifyEvidencePdf,
  className = '',
}) => {
  const navigate = useNavigate();
  const location = useLocation();

  const targetCollectionId = collection?.id || propCollectionId || '';
  const targetCollectionTitle =
    collection?.title || propCollectionTitle || 'Library Collection';
  const isDemoMode = isDemoLibraryId(targetCollectionId);

  const { activeTour, currentStepIndex } = useGuidedTour();
  const activeQbTourStepId =
    activeTour?.tourId === 'library-question-bank'
      ? activeTour.steps[currentStepIndex]?.id || null
      : null;

  const [savedQuestions, setSavedQuestions] = useState<QuestionItem[]>(() =>
    isDemoMode ? DEMO_QB_SAVED_QUESTIONS : []
  );
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(() => !isDemoMode);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [bloomFilter, setBloomFilter] = useState<string>('All');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Local-memory AI drafts backed by QuestionDraftStore so QuestionDetailView return preserves drafts
  const [draftQuestions, setDraftQuestions] = useState<QuestionItem[]>(() =>
    isDemoMode ? DEMO_QB_DRAFT_QUESTIONS : getStoredDraftQuestions(targetCollectionId)
  );
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>(() =>
    (isDemoMode ? DEMO_QB_DRAFT_QUESTIONS : getStoredDraftQuestions(targetCollectionId)).map(
      (q) => q.id
    )
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingDrafts, setIsSavingDrafts] = useState(false);
  const generateAbortRef = useRef<AbortController | null>(null);
  const gameLoader = useGameLoaderState('flappy');

  // Modals & CBT Arena
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [isSimSetupOpen, setIsSimSetupOpen] = useState(false);
  const [simPendingQuestions, setSimPendingQuestions] = useState<QuestionItem[]>([]);
  const [activeCbt, setActiveCbt] = useState<{
    questions: QuestionItem[];
    mode: 'draft_review' | 'practice_exam';
    title: string;
    scoreEnabled: boolean;
  } | null>(null);
  const [exportQuestions, setExportQuestions] = useState<QuestionItem[] | null>(null);
  const [groupAssignIds, setGroupAssignIds] = useState<string[] | null>(null);

  const draftQuestionsRef = useRef<QuestionItem[]>([]);
  draftQuestionsRef.current = draftQuestions;
  const selectedDraftIdsRef = useRef<string[]>([]);
  selectedDraftIdsRef.current = selectedDraftIds;

  useEffect(() => {
    if (isDemoMode) {
      setDraftQuestions(DEMO_QB_DRAFT_QUESTIONS);
      setSelectedDraftIds(DEMO_QB_DRAFT_QUESTIONS.map((q) => q.id));
      return;
    }
    const stored = getStoredDraftQuestions(targetCollectionId);
    setDraftQuestions(stored);
    setSelectedDraftIds(stored.map((q) => q.id));
  }, [targetCollectionId, isDemoMode]);

  useEffect(() => {
    if (isDemoMode) return;
    if (targetCollectionId) {
      setStoredDraftQuestions(targetCollectionId, draftQuestions);
    }
  }, [targetCollectionId, draftQuestions, isDemoMode]);

  const applyQbTourStep = useCallback(
    (stepId?: string | null) => {
      if (!stepId || !stepId.startsWith('library-qb-')) return;
      setIsSimSetupOpen(false);
      setGroupAssignIds(null);
      if (stepId === 'library-qb-generate-modal') {
        setIsGenerateModalOpen(true);
        setActiveCbt(null);
        setExportQuestions(null);
      } else if (stepId === 'library-qb-cbt-mode') {
        setIsGenerateModalOpen(false);
        setExportQuestions(null);
        setActiveCbt({
          questions: DEMO_QB_SAVED_QUESTIONS,
          mode: 'practice_exam',
          title: targetCollectionTitle,
          scoreEnabled: true,
        });
      } else if (stepId === 'library-qb-export-modal') {
        setIsGenerateModalOpen(false);
        setActiveCbt(null);
        setExportQuestions(DEMO_QB_SAVED_QUESTIONS);
      } else {
        setIsGenerateModalOpen(false);
        setActiveCbt(null);
        setExportQuestions(null);
      }
    },
    [targetCollectionTitle]
  );

  useEffect(() => {
    if (!isDemoMode) return;
    if (activeQbTourStepId) {
      applyQbTourStep(activeQbTourStepId);
    }
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      applyQbTourStep(customEvent.detail?.stepId);
    };
    window.addEventListener('xeenaps-library-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-library-tour-prepare', handlePrepare);
  }, [isDemoMode, activeQbTourStepId, applyQbTourStep]);

  const { openEvidenceInPdf, pdfViewerPortal } = useQuestionPdfViewer(
    collection ? [collection] : []
  );

  const handleVerifyPdf = useCallback(
    (question: QuestionItem) => {
      if (isDemoMode) return;
      if (onVerifyEvidencePdf) {
        onVerifyEvidencePdf(
          question.verbatimReference || '',
          question.evidencePage || 1,
          question.customLabel || question.bloomLevel
        );
        return;
      }
      void openEvidenceInPdf(question, collection);
    },
    [collection, isDemoMode, onVerifyEvidencePdf, openEvidenceInPdf]
  );

  const openQuestionDetail = useCallback(
    (question: QuestionItem, isDraft: boolean = false) => {
      if (isDemoMode) return;
      const isLibraryListRoute =
        location.pathname === '/library' ||
        location.pathname === '/favorite' ||
        location.pathname === '/bookmark';
      const returnPath = isLibraryListRoute ? location.pathname : '/library';
      const currentState =
        location.state && typeof location.state === 'object'
          ? (location.state as Record<string, any>)
          : {};

      navigate(`/questions/${question.id}`, {
        state: {
          question,
          isDraft,
          draftStorageKey: targetCollectionId,
          returnPath,
          returnState: {
            ...currentState,
            openItem: collection,
            openItemId: targetCollectionId,
            openQuestions: true,
          },
        },
      });
    },
    [collection, location.pathname, location.state, navigate, targetCollectionId]
  );

  // Debounce search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setAppliedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadQuestions = useCallback(
    async (targetPage: number = 1, append: boolean = false) => {
      if (!targetCollectionId) {
        setSavedQuestions([]);
        setIsLoading(false);
        return;
      }

      if (isDemoMode) {
        const q = appliedSearch.trim().toLowerCase();
        const filtered = DEMO_QB_SAVED_QUESTIONS.filter((item) => {
          const matchesBloom = bloomFilter === 'All' || item.bloomLevel === bloomFilter;
          const matchesQuery =
            !q ||
            item.questionText.toLowerCase().includes(q) ||
            (item.customLabel || '').toLowerCase().includes(q) ||
            (item.verbatimReference || '').toLowerCase().includes(q);
          return matchesBloom && matchesQuery;
        });
        setSavedQuestions(filtered);
        setHasMore(false);
        setPage(1);
        setIsLoading(false);
        setIsLoadingMore(false);
        return;
      }

      if (append) setIsLoadingMore(true);
      else setIsLoading(true);

      try {
        const res = await fetchRelatedQuestionsLookahead({
          collectionId: targetCollectionId,
          page: targetPage,
          limit: 25,
          search: appliedSearch,
          bloomFilter,
        });
        setHasMore(res.hasMore);
        setPage(targetPage);
        setSavedQuestions((prev) => (append ? [...prev, ...res.items] : res.items));
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [targetCollectionId, appliedSearch, bloomFilter, isDemoMode]
  );

  useEffect(() => {
    void loadQuestions(1, false);
  }, [loadQuestions]);

  // Listen to global question mutations
  useEffect(() => {
    const handleUpdated = (e: any) => {
      const updated = e.detail as QuestionItem;
      if (!updated || updated.collectionId !== targetCollectionId) return;
      setSavedQuestions((prev) => {
        const idx = prev.findIndex((q) => q.id === updated.id);
        if (idx >= 0) return prev.map((q) => (q.id === updated.id ? updated : q));
        return [updated, ...prev];
      });
    };
    const handleDeleted = (e: any) => {
      const id = e.detail as string;
      setSavedQuestions((prev) => prev.filter((q) => q.id !== id));
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    };

    window.addEventListener('xeenaps-question-updated', handleUpdated);
    window.addEventListener('xeenaps-question-deleted', handleDeleted);
    return () => {
      window.removeEventListener('xeenaps-question-updated', handleUpdated);
      window.removeEventListener('xeenaps-question-deleted', handleDeleted);
    };
  }, [targetCollectionId]);

  const handleSaveDraftSelection = useCallback(
    async (explicitQuestions?: QuestionItem[]): Promise<boolean> => {
      if (isDemoMode) return true;
      const currentDrafts = draftQuestionsRef.current;
      if (currentDrafts.length === 0) return true;

      const toSave =
        explicitQuestions && explicitQuestions.length > 0
          ? explicitQuestions
          : currentDrafts.filter((q) => selectedDraftIdsRef.current.includes(q.id));

      if (toSave.length === 0) {
        showXeenapsToast('warning', 'Select at least one draft question to save.');
        return false;
      }

      setIsSavingDrafts(true);
      try {
        const ok = await saveQuestionsBatch(toSave);
        if (!ok) {
          showXeenapsToast('error', 'Failed to save questions to Question Bank.');
          return false;
        }

        const savedIds = new Set(toSave.map((q) => q.id));
        clearStoredDraftQuestions(targetCollectionId);
        setDraftQuestions([]);
        setSelectedDraftIds([]);
        setSavedQuestions((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const fresh = toSave.filter((q) => !existingIds.has(q.id));
          return [...fresh, ...prev];
        });
        setActiveCbt((prev) => (prev?.mode === 'draft_review' ? null : prev));
        showXeenapsToast(
          'success',
          `Saved ${savedIds.size} question(s) to Question Bank.`
        );
        onRefresh?.();
        return true;
      } finally {
        setIsSavingDrafts(false);
      }
    },
    [isDemoMode, onRefresh, targetCollectionId]
  );

  const handleDiscardAllDrafts = useCallback(() => {
    if (isDemoMode) return;
    clearStoredDraftQuestions(targetCollectionId);
    setDraftQuestions([]);
    setSelectedDraftIds([]);
    setActiveCbt((prev) => (prev?.mode === 'draft_review' ? null : prev));
    showXeenapsToast('info', 'Unsaved generated drafts discarded.');
  }, [isDemoMode, targetCollectionId]);

  const isDirty = !isDemoMode && draftQuestions.length > 0;
  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    onRegisterSaveDraftsHandler?.(async () => {
      const target =
        selectedDraftIdsRef.current.length > 0
          ? draftQuestionsRef.current.filter((q) =>
              selectedDraftIdsRef.current.includes(q.id)
            )
          : draftQuestionsRef.current;
      return await handleSaveDraftSelection(target);
    });
  }, [handleSaveDraftSelection, onRegisterSaveDraftsHandler]);

  useEffect(() => {
    onRegisterDiscardDraftsHandler?.(handleDiscardAllDrafts);
  }, [handleDiscardAllDrafts, onRegisterDiscardDraftsHandler]);

  useEffect(() => {
    if (onDirtyChange || !isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty, onDirtyChange]);

  const confirmLeaveDraftsIfDirty = useCallback(async (): Promise<boolean> => {
    if (draftQuestionsRef.current.length === 0) return true;

    const countToSave =
      selectedDraftIdsRef.current.length > 0
        ? selectedDraftIdsRef.current.length
        : draftQuestionsRef.current.length;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Generated Questions',
      text: `You have ${draftQuestionsRef.current.length} unsaved AI-generated question(s) in local memory. Do you want to save before leaving?`,
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: `Save (${countToSave}) & Leave`,
      denyButtonText: 'Discard Drafts',
      cancelButtonText: 'Stay Here',
    });

    if (res.isConfirmed) {
      const toSave =
        selectedDraftIdsRef.current.length > 0
          ? draftQuestionsRef.current.filter((q) =>
              selectedDraftIdsRef.current.includes(q.id)
            )
          : draftQuestionsRef.current;
      return await handleSaveDraftSelection(toSave);
    }

    if (res.isDenied) {
      handleDiscardAllDrafts();
      return true;
    }

    return false;
  }, [handleDiscardAllDrafts, handleSaveDraftSelection]);

  const handleBackClick = async () => {
    if (isDemoMode) return;
    if (!(await confirmLeaveDraftsIfDirty())) return;
    onBack?.();
  };

  const handleGenerateQuestions = async (config: QuestionGenerationConfig) => {
    if (isDemoMode) return;
    if (!collection) {
      showXeenapsToast('error', 'Collection context is required for AI generation.');
      return;
    }

    generateAbortRef.current?.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;

    setIsGenerateModalOpen(false);
    setIsGenerating(true);
    gameLoader.startLoader();

    try {
      const generated = await generateQuestionsDraftWorkflow({
        collection,
        config,
        signal: controller.signal,
      });

      if (controller.signal.aborted) {
        gameLoader.cancelLoader();
        return;
      }

      setDraftQuestions(generated);
      setSelectedDraftIds(generated.map((q) => q.id));
      gameLoader.markComplete(() => {
        showXeenapsToast(
          'success',
          `Generated ${generated.length} questions in local memory. Entering simulation...`
        );

        setActiveCbt({
          questions: generated,
          mode: 'draft_review',
          title: `${targetCollectionTitle} — AI Draft Simulation`,
          scoreEnabled: true,
        });
      });
    } catch (err: any) {
      gameLoader.cancelLoader();
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      showXeenapsToast('error', err?.message || 'Failed to generate questions.');
    } finally {
      if (generateAbortRef.current === controller) {
        generateAbortRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleCancelGeneration = () => {
    generateAbortRef.current?.abort();
    generateAbortRef.current = null;
    gameLoader.cancelLoader();
    setIsGenerating(false);
    showXeenapsToast('info', 'Question generation cancelled.');
  };

  const handleDiscardSingleDraft = (questionId: string) => {
    if (isDemoMode) return;
    setDraftQuestions((prev) => {
      const next = prev.filter((q) => q.id !== questionId);
      if (next.length === 0) {
        setActiveCbt((curr) => (curr?.mode === 'draft_review' ? null : curr));
      } else {
        setActiveCbt((curr) =>
          curr?.mode === 'draft_review' ? { ...curr, questions: next } : curr
        );
      }
      return next;
    });
    setSelectedDraftIds((prev) => prev.filter((id) => id !== questionId));
  };

  const launchSimulation = (pool: QuestionItem[]) => {
    if (isDemoMode) return;
    if (pool.length === 0) {
      showXeenapsToast('info', 'No questions available to simulate.');
      return;
    }
    setSimPendingQuestions(pool);
    setIsSimSetupOpen(true);
  };

  const handleStartConfiguredSimulation = (opts?: {
    scoreEnabled: boolean;
    shuffle: boolean;
  }) => {
    const scoreEnabled = opts?.scoreEnabled ?? true;
    const shuffle = opts?.shuffle ?? false;
    const ordered = shuffle
      ? [...simPendingQuestions].sort(() => Math.random() - 0.5)
      : simPendingQuestions;

    setIsSimSetupOpen(false);
    setActiveCbt({
      questions: ordered,
      mode: 'practice_exam',
      title: targetCollectionTitle,
      scoreEnabled,
    });
  };

  const handleDeleteSavedSingle = async (id: string) => {
    if (isDemoMode) return;
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteQuestion(id);
    if (ok) {
      showXeenapsToast('success', 'Question deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete question.');
    }
  };

  const handleDeleteSavedSelected = async () => {
    if (isDemoMode) return;
    if (selectedIds.length === 0) return;
    const confirmed = await showXeenapsDeleteConfirm(selectedIds.length);
    if (!confirmed) return;
    const ok = await deleteQuestionsBatch(selectedIds);
    if (ok) {
      setSelectedIds([]);
      showXeenapsToast('success', 'Selected questions deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete selected questions.');
    }
  };

  const toggleSelectSaved = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllSaved = () => {
    if (selectedIds.length === savedQuestions.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(savedQuestions.map((q) => q.id));
    }
  };

  const selectedSavedList = useMemo(
    () => savedQuestions.filter((q) => selectedIds.includes(q.id)),
    [savedQuestions, selectedIds]
  );

  return (
    <div className={`flex-1 flex flex-col bg-white overflow-hidden ${className}`}>
      {/* Header Bar */}
      <div className="px-4 md:px-6 lg:px-8 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0 bg-white">
        <div className="flex items-center gap-3 min-w-0 w-full lg:w-auto lg:flex-1">
          {onBack && (
            <button
              type="button"
              onClick={handleBackClick}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors shrink-0 whitespace-nowrap cursor-pointer"
            >
              <ChevronLeftIcon className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-slate-500">
              Library Question Bank ·{' '}
              <span className="tabular-nums">{savedQuestions.length}</span> saved
            </div>
            <h2 className="text-lg font-bold text-primary leading-snug truncate">
              {targetCollectionTitle}
            </h2>
          </div>
        </div>

        <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 lg:justify-end min-w-0">
          {savedQuestions.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => launchSimulation(savedQuestions)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
              >
                Simulate All
              </button>
              <button
                type="button"
                onClick={() => setExportQuestions(savedQuestions)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
              >
                Export All
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setIsGenerateModalOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer"
          >
            Generate Questions
          </button>
        </div>
      </div>

      {/* Main Scrollable Area */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-5 sm:py-6">
        <div className="max-w-6xl mx-auto space-y-6">
          {/* Unsaved AI Drafts Banner */}
          {draftQuestions.length > 0 && (
            <div
              data-tour="library-qb-drafts"
              className="p-4 md:p-5 rounded-2xl border border-amber-300 bg-amber-50/60 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-amber-800">
                    Unsaved Drafts in Local Memory ({draftQuestions.length})
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Review in CBT Simulation or open Details, then select which questions to save.
                  </p>
                </div>
                <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 lg:justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveCbt({
                        questions: draftQuestions,
                        mode: 'draft_review',
                        title: `${targetCollectionTitle} — AI Draft Simulation`,
                        scoreEnabled: true,
                      })
                    }
                    className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
                  >
                    Resume Simulation
                  </button>
                  <button
                    type="button"
                    disabled={selectedDraftIds.length === 0 || isSavingDrafts}
                    onClick={() => void handleSaveDraftSelection()}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSavingDrafts
                      ? 'Saving...'
                      : `Save Selected (${selectedDraftIds.length})`}
                  </button>
                  <button
                    type="button"
                    disabled={isSavingDrafts}
                    onClick={handleDiscardAllDrafts}
                    className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Discard All
                  </button>
                </div>
              </div>

              <div className="bg-white border border-amber-200 rounded-xl divide-y divide-amber-100 overflow-hidden">
                {draftQuestions.map((dq, idx) => {
                  const checked = selectedDraftIds.includes(dq.id);
                  return (
                    <div
                      key={dq.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 hover:bg-amber-50/30 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedDraftIds((prev) =>
                              prev.includes(dq.id)
                                ? prev.filter((id) => id !== dq.id)
                                : [...prev, dq.id]
                            )
                          }
                          className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                        />
                        <button
                          type="button"
                          onClick={() => openQuestionDetail(dq, true)}
                          className="flex-1 min-w-0 text-left cursor-pointer group"
                        >
                          <div className="text-xs text-slate-500 truncate">
                            <span className="font-bold text-primary">
                              Draft #{idx + 1} · {dq.bloomLevel}
                            </span>
                            {dq.customLabel ? ` · ${dq.customLabel}` : ''}
                          </div>
                          <div className="text-base text-slate-800 group-hover:text-primary transition-colors line-clamp-1 font-medium mt-0.5">
                            <AcademicRichText
                              inline
                              content={dq.questionText}
                              variant="light"
                            />
                          </div>
                        </button>
                      </div>
                      <div className="w-full sm:w-auto flex items-center gap-2 flex-wrap sm:justify-end pt-2 border-t border-amber-100 sm:pt-0 sm:border-t-0">
                        <button
                          type="button"
                          onClick={() => openQuestionDetail(dq, true)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Details
                        </button>
                        {dq.collectionId && (
                          <button
                            type="button"
                            onClick={() => handleVerifyPdf(dq)}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                          >
                            Verify PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDiscardSingleDraft(dq.id)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Discard
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filter & Search Toolbar */}
          <div
            data-tour="library-qb-toolbar"
            className="flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <SmartSearchBox
              value={searchInput}
              onChange={setSearchInput}
              onSearch={(val) => setAppliedSearch(val.trim())}
              placeholder="Search questions, labels, or evidence..."
              className="w-full md:max-w-md"
            />

            <div className="flex items-center gap-2 flex-wrap">
              {BLOOM_FILTERS.map((bf) => {
                const active = bloomFilter === bf.value;
                return (
                  <button
                    key={bf.label}
                    type="button"
                    onClick={() => setBloomFilter(bf.value)}
                    className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-primary/50'
                    }`}
                  >
                    {bf.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selection Action Bar */}
          {selectedIds.length > 0 && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-sm font-bold text-primary tabular-nums">
                {selectedIds.length} question{selectedIds.length === 1 ? '' : 's'} selected
              </div>
              <div className="w-full lg:w-auto flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => launchSimulation(selectedSavedList)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer"
                >
                  Simulate Selected
                </button>
                <button
                  type="button"
                  onClick={() => setGroupAssignIds(selectedIds)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
                >
                  Add to Group
                </button>
                <button
                  type="button"
                  onClick={() => setExportQuestions(selectedSavedList)}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm whitespace-nowrap transition-colors cursor-pointer"
                >
                  Export Selected
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSavedSelected}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-sm shadow-sm whitespace-nowrap transition-colors cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          )}

          {/* Minimalist Saved Questions List */}
          {isLoading ? (
            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 bg-slate-50 animate-pulse" />
              ))}
            </div>
          ) : savedQuestions.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-4">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-primary">No Questions Saved Yet</h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  Generate Bloom-aligned 5-option MCQs from this source document, try them out in CBT Simulation, and save the ones you want to keep.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGenerateModalOpen(true)}
                className="w-full sm:w-auto inline-flex items-center justify-center min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer"
              >
                Generate Questions
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <label className="inline-flex items-center gap-2.5 min-h-11 text-sm font-semibold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      savedQuestions.length > 0 &&
                      selectedIds.length === savedQuestions.length
                    }
                    onChange={toggleSelectAllSaved}
                    className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>Select All ({savedQuestions.length})</span>
                </label>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {savedQuestions.map((q, idx) => {
                  const isSelected = selectedIds.includes(q.id);
                  return (
                    <div
                      key={q.id}
                      className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 transition-colors ${
                        isSelected
                          ? 'bg-sky-50/40'
                          : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectSaved(q.id)}
                          className="mt-1 sm:mt-0 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0"
                        />

                        <button
                          type="button"
                          onClick={() => openQuestionDetail(q, false)}
                          className="flex-1 min-w-0 text-left cursor-pointer group"
                        >
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                            <span className="font-bold text-primary tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span className="font-semibold text-primary">
                              {q.bloomLevel}
                            </span>
                            {q.customLabel && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span className="truncate max-w-xs">{q.customLabel}</span>
                              </>
                            )}
                            {q.language && (
                              <>
                                <span className="text-slate-300">·</span>
                                <span>{q.language}</span>
                              </>
                            )}
                          </div>

                          <div className="text-base text-slate-800 font-medium leading-snug line-clamp-2 group-hover:text-primary transition-colors mt-0.5">
                            <AcademicRichText
                              inline
                              content={q.questionText}
                              variant="light"
                            />
                          </div>
                        </button>
                      </div>

                      {/* Right-aligned responsive row actions */}
                      <div className="w-full lg:w-auto flex items-center gap-2 flex-wrap lg:justify-end pt-2.5 border-t border-slate-100 lg:pt-0 lg:border-t-0">
                        <button
                          type="button"
                          onClick={() => openQuestionDetail(q, false)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Details
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerifyPdf(q)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Verify PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => launchSimulation([q])}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Simulate
                        </button>
                        <button
                          type="button"
                          onClick={() => setExportQuestions([q])}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Export
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedSingle(q.id)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {hasMore && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    disabled={isLoadingMore}
                    onClick={() => void loadQuestions(page + 1, true)}
                    className="min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isLoadingMore ? 'Loading...' : 'Load More Questions'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modals, Snake Loader & CBT Arena */}
      <QuestionSetupModal
        isOpen={isGenerateModalOpen}
        mode="generate"
        sourceTitle={targetCollectionTitle}
        isGenerating={isGenerating}
        onClose={() => {
          if (!isDemoMode) setIsGenerateModalOpen(false);
        }}
        onGenerateAi={handleGenerateQuestions}
      />

      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        isPausedForPrompt={gameLoader.isPausedForPrompt}
        initialGame={gameLoader.preferredGame}
        mode="questions"
        statusMessage={gameLoader.statusMessage}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelGeneration}
        onClose={gameLoader.closeLoader}
      />

      <QuestionSetupModal
        isOpen={isSimSetupOpen}
        mode="simulate"
        sourceTitle={targetCollectionTitle}
        questionPoolCount={simPendingQuestions.length}
        onClose={() => setIsSimSetupOpen(false)}
        onStart={handleStartConfiguredSimulation}
      />

      {activeCbt && (
        <CbtFocusMode
          questions={activeCbt.questions}
          mode={activeCbt.mode}
          title={activeCbt.title}
          initialScoreEnabled={activeCbt.scoreEnabled}
          isSavingDrafts={isSavingDrafts}
          onVerifyEvidencePdf={handleVerifyPdf}
          onSaveSelectedDrafts={
            activeCbt.mode === 'draft_review'
              ? async (selected) => {
                  await handleSaveDraftSelection(selected);
                }
              : undefined
          }
          onDiscardDraft={
            activeCbt.mode === 'draft_review' ? handleDiscardSingleDraft : undefined
          }
          onDiscardAllDrafts={
            activeCbt.mode === 'draft_review' ? handleDiscardAllDrafts : undefined
          }
          onExit={() => {
            if (!isDemoMode) setActiveCbt(null);
          }}
        />
      )}

      {exportQuestions && (
        <QuestionExportModal
          isOpen={Boolean(exportQuestions)}
          questions={exportQuestions}
          defaultTitle={`${targetCollectionTitle} - Questions`}
          sourceCollections={collection ? [collection] : []}
          onClose={() => {
            if (!isDemoMode) setExportQuestions(null);
          }}
        />
      )}

      {groupAssignIds && (
        <AddToQuestionGroupModal
          isOpen={Boolean(groupAssignIds)}
          questionIds={groupAssignIds}
          onClose={() => setGroupAssignIds(null)}
        />
      )}

      {pdfViewerPortal}
    </div>
  );
};

export default RelatedQuestion;
