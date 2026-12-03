import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  BloomsLevel,
  LibraryItem,
  QuestionFolder,
  QuestionGenerationConfig,
  QuestionItem,
} from '@logic/types';
import {
  deleteQuestion,
  deleteQuestionsBatch,
  fetchAllQuestionsLookahead,
  generateQuestionsDraftWorkflow,
  saveQuestionsBatch,
} from '@logic/services/QuestionService';
import {
  createQuestionFolder,
  deleteQuestionFolder,
  fetchQuestionFolderItemIds,
  fetchQuestionFolderItemsPaginated,
  fetchQuestionFoldersPaginated,
  removeQuestionsFromGroup,
  updateQuestionFolder,
} from '@logic/services/QuestionFolderService';
import { fetchQuestionsByIds } from '@logic/services/QuestionSupabaseService';
import { fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import AcademicRichText from '@ui/components/common/AcademicRichText';
import InteractiveAiLoaderModal from '@ui/components/common/InteractiveAiLoaderModal';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { GlobalAppLoader } from '@ui/components/common/LoadingComponents';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import QuestionSetupModal from './QuestionSetupModal';
import QuestionGroupModal from './QuestionGroupModal';
import AddToQuestionGroupModal from './AddToQuestionGroupModal';
import QuestionLibraryPickerModal from './QuestionLibraryPickerModal';
import QuestionGenerateLibraryModal from './QuestionGenerateLibraryModal';

const QuestionExportModal = lazyWithRetry(() => import('./QuestionExportModal'));
const CbtFocusMode = lazyWithRetry(() => import('./CbtFocusMode'));
import { useQuestionPdfViewer } from './useQuestionPdfViewer';
import {
  clearStoredDraftQuestions,
  getStoredDraftQuestions,
  setStoredDraftQuestions,
  SIDEBAR_DRAFT_STORE_KEY,
} from './QuestionDraftStore';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { DEMO_QB_SAVED_QUESTIONS } from '@modules/library/libraryDemoFixtures';
import { DEMO_LIBRARY_ITEMS } from '@modules/library/useLibraryTourDemo';
import { QB_TOUR_IDS, useQuestionBankTourDemo } from './useQuestionBankTourDemo';

interface AllQuestionProps {
  items?: LibraryItem[];
}

const BLOOM_FILTERS: { label: string; value: string }[] = [
  { label: 'All Levels', value: 'All' },
  { label: 'C1 Remember', value: BloomsLevel.C1_REMEMBER },
  { label: 'C2 Understand', value: BloomsLevel.C2_UNDERSTAND },
  { label: 'C3 Apply', value: BloomsLevel.C3_APPLY },
  { label: 'C4 Analyze', value: BloomsLevel.C4_ANALYZE },
  { label: 'C5 Evaluate', value: BloomsLevel.C5_EVALUATE },
  { label: 'C6 Create', value: BloomsLevel.C6_CREATE },
];

const getGroupColorBgClass = (color?: string): string => {
  switch (color) {
    case '#0284C7':
      return 'bg-sky-600';
    case '#059669':
      return 'bg-emerald-600';
    case '#D97706':
      return 'bg-amber-600';
    case '#7C3AED':
      return 'bg-violet-600';
    case '#475569':
      return 'bg-slate-600';
    default:
      return 'bg-primary';
  }
};

export const AllQuestion: React.FC<AllQuestionProps> = ({ items = [] }) => {
  const navigate = useNavigate();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(QB_TOUR_IDS);
  const tourDemo = useQuestionBankTourDemo();

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'question-bank') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const [activeView, setActiveView] = useState<'all' | 'groups'>('all');
  const [openedGroup, setOpenedGroup] = useState<QuestionFolder | null>(null);

  // Compiled Questions State
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Search & Filter State
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [bloomFilter, setBloomFilter] = useState<string>('All');
  const [libraryFilter, setLibraryFilter] = useState<string>('');
  const [libraryFilterTitle, setLibraryFilterTitle] = useState<string>('');
  const [isLibraryPickerOpen, setIsLibraryPickerOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Question Generation from Sidebar State
  const [isGenerateLibraryPickerOpen, setIsGenerateLibraryPickerOpen] = useState(false);
  const [pendingGenCollection, setPendingGenCollection] = useState<LibraryItem | null>(null);
  const [isGenerateSetupOpen, setIsGenerateSetupOpen] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSavingDrafts, setIsSavingDrafts] = useState(false);
  const [draftQuestions, setDraftQuestions] = useState<QuestionItem[]>(() =>
    getStoredDraftQuestions(SIDEBAR_DRAFT_STORE_KEY)
  );
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[]>(() =>
    getStoredDraftQuestions(SIDEBAR_DRAFT_STORE_KEY).map((q) => q.id)
  );
  const generateAbortRef = useRef<AbortController | null>(null);

  // Question Groups State
  const [groups, setGroups] = useState<QuestionFolder[]>([]);
  const [groupsPage, setGroupsPage] = useState(1);
  const [groupsHasMore, setGroupsHasMore] = useState(false);
  const [isGroupsLoading, setIsGroupsLoading] = useState(true);
  const [isLoadingMoreGroups, setIsLoadingMoreGroups] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<QuestionFolder | null>(null);
  const [isGroupSubmitting, setIsGroupSubmitting] = useState(false);
  const [groupAssignIds, setGroupAssignIds] = useState<string[] | null>(null);

  // Modals & CBT Simulation State
  const [exportState, setExportState] = useState<{
    questions: QuestionItem[];
    title: string;
  } | null>(null);
  const [simSetupState, setSimSetupState] = useState<{
    questions: QuestionItem[];
    title: string;
  } | null>(null);
  const [activeCbt, setActiveCbt] = useState<{
    questions: QuestionItem[];
    mode: 'draft_review' | 'practice_exam';
    title: string;
    scoreEnabled: boolean;
  } | null>(null);

  const knownLibraryItems = useMemo(() => {
    if (!pendingGenCollection) return items;
    if (items.some((i) => i.id === pendingGenCollection.id)) return items;
    return [pendingGenCollection, ...items];
  }, [items, pendingGenCollection]);

  const { openEvidenceInPdf, pdfViewerPortal } = useQuestionPdfViewer(knownLibraryItems);

  useEffect(() => {
    setStoredDraftQuestions(SIDEBAR_DRAFT_STORE_KEY, draftQuestions);
  }, [draftQuestions]);

  // Debounce search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setAppliedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const loadGroups = useCallback(
    async (targetPage: number = 1, append: boolean = false) => {
      if (append) setIsLoadingMoreGroups(true);
      else setIsGroupsLoading(true);
      try {
        const res = await fetchQuestionFoldersPaginated({
          search: activeView === 'groups' && !openedGroup ? appliedSearch : '',
          page: targetPage,
          limit: 25,
        });
        setGroups((prev) => (append ? [...prev, ...res.folders] : res.folders));
        setGroupsHasMore(res.hasMore);
        setGroupsPage(targetPage);
      } finally {
        setIsGroupsLoading(false);
        setIsLoadingMoreGroups(false);
      }
    },
    [activeView, openedGroup, appliedSearch]
  );

  useEffect(() => {
    void loadGroups(1, false);
  }, [loadGroups]);

  const loadQuestions = useCallback(
    async (targetPage: number = 1, append: boolean = false) => {
      if (append) setIsLoadingMore(true);
      else setIsLoading(true);

      try {
        if (openedGroup) {
          const res = await fetchQuestionFolderItemsPaginated({
            folderId: openedGroup.id,
            page: targetPage,
            limit: 25,
            search: appliedSearch,
            bloomFilter,
          });
          setHasMore(res.hasMore);
          setPage(targetPage);
          setQuestions((prev) => (append ? [...prev, ...res.items] : res.items));
        } else {
          const res = await fetchAllQuestionsLookahead({
            page: targetPage,
            limit: 25,
            search: appliedSearch,
            collectionId: libraryFilter || undefined,
            bloomFilter,
          });
          setHasMore(res.hasMore);
          setPage(targetPage);
          setQuestions((prev) => (append ? [...prev, ...res.items] : res.items));
        }
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
        if (!append) setHasInitialFetchDone(true);
      }
    },
    [openedGroup, appliedSearch, libraryFilter, bloomFilter]
  );

  useEffect(() => {
    if (activeView === 'all' || openedGroup) {
      void loadQuestions(1, false);
    }
  }, [activeView, openedGroup, loadQuestions]);

  const markModuleReady = useModuleEntranceReady('question-bank');
  useEffect(() => {
    if (hasInitialFetchDone || tourDemo.isActive) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  // Real-time event listeners
  useEffect(() => {
    const handleQuestionUpdated = (e: any) => {
      const updated = e.detail as QuestionItem;
      if (!updated) return;
      setQuestions((prev) => {
        const idx = prev.findIndex((q) => q.id === updated.id);
        if (idx >= 0) return prev.map((q) => (q.id === updated.id ? updated : q));
        return [updated, ...prev];
      });
    };
    const handleQuestionDeleted = (e: any) => {
      const id = e.detail as string;
      setQuestions((prev) => prev.filter((q) => q.id !== id));
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      void loadGroups(1, false);
    };
    const handleGroupChanged = () => {
      void loadGroups(1, false);
      if (openedGroup) void loadQuestions(1, false);
    };

    window.addEventListener('xeenaps-question-updated', handleQuestionUpdated);
    window.addEventListener('xeenaps-question-deleted', handleQuestionDeleted);
    window.addEventListener('xeenaps-question-folder-updated', handleGroupChanged);
    window.addEventListener('xeenaps-question-folder-deleted', handleGroupChanged);
    window.addEventListener('xeenaps-question-folder-membership-updated', handleGroupChanged);

    return () => {
      window.removeEventListener('xeenaps-question-updated', handleQuestionUpdated);
      window.removeEventListener('xeenaps-question-deleted', handleQuestionDeleted);
      window.removeEventListener('xeenaps-question-folder-updated', handleGroupChanged);
      window.removeEventListener('xeenaps-question-folder-deleted', handleGroupChanged);
      window.removeEventListener('xeenaps-question-folder-membership-updated', handleGroupChanged);
    };
  }, [loadGroups, loadQuestions, openedGroup]);

  const resolveLibraryTitle = (q: QuestionItem): string => {
    if (q.collectionTitle) return q.collectionTitle;
    const found = knownLibraryItems.find((i) => i.id === q.collectionId);
    return found?.title || 'Library Source';
  };

  const openQuestionDetail = (question: QuestionItem, isDraft: boolean = false) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Open Section 03 in the Question Bank tour to explore Question Details.');
      return;
    }
    navigate(`/questions/${question.id}`, {
      state: {
        question,
        isDraft,
        draftStorageKey: isDraft ? SIDEBAR_DRAFT_STORE_KEY : undefined,
        returnPath: '/questions',
      },
    });
  };

  const handleSelectSourceLibraryForGeneration = async (selected: LibraryItem) => {
    if (tourDemo.isActive) return;
    let hydrated = selected;
    if (!selected.extractedJsonId && !selected.summary) {
      const full = await fetchLibraryItemByIdFromSupabase(selected.id).catch(() => null);
      if (full) hydrated = full;
    }
    setPendingGenCollection(hydrated);
    setIsGenerateSetupOpen(true);
  };

  const handleGenerateQuestions = async (config: QuestionGenerationConfig) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: AI Question generation uses offline samples during the tour.');
      return;
    }
    if (!pendingGenCollection) {
      showXeenapsToast('error', 'Select a source document first.');
      return;
    }

    generateAbortRef.current?.abort();
    const controller = new AbortController();
    generateAbortRef.current = controller;

    setIsGenerateSetupOpen(false);
    setIsGenerating(true);

    try {
      const generated = await generateQuestionsDraftWorkflow({
        collection: pendingGenCollection,
        config,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      setDraftQuestions(generated);
      setSelectedDraftIds(generated.map((q) => q.id));
      showXeenapsToast(
        'success',
        `Generated ${generated.length} questions in local memory. Entering simulation...`
      );

      setActiveCbt({
        questions: generated,
        mode: 'draft_review',
        title: `${pendingGenCollection.title} — AI Draft Simulation`,
        scoreEnabled: true,
      });
    } catch (err: any) {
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
    setIsGenerating(false);
    showXeenapsToast('info', 'Question generation cancelled.');
  };

  const handleSaveDraftSelection = async (explicitQuestions?: QuestionItem[]) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Draft review actions are simulated during the tour.');
      return;
    }
    if (draftQuestions.length === 0) return;

    const toSave =
      explicitQuestions && explicitQuestions.length > 0
        ? explicitQuestions
        : draftQuestions.filter((q) => selectedDraftIds.includes(q.id));

    if (toSave.length === 0) {
      showXeenapsToast('warning', 'Select at least one draft question to save.');
      return;
    }

    setIsSavingDrafts(true);
    try {
      const ok = await saveQuestionsBatch(toSave);
      if (!ok) {
        showXeenapsToast('error', 'Failed to save questions to Question Bank.');
        return;
      }

      clearStoredDraftQuestions(SIDEBAR_DRAFT_STORE_KEY);
      setDraftQuestions([]);
      setSelectedDraftIds([]);
      setActiveCbt((prev) => (prev?.mode === 'draft_review' ? null : prev));
      setActiveView('all');
      setOpenedGroup(null);
      setQuestions((prev) => {
        const existingIds = new Set(prev.map((p) => p.id));
        const fresh = toSave.filter((q) => !existingIds.has(q.id));
        return [...fresh, ...prev];
      });
      showXeenapsToast(
        'success',
        `Saved ${toSave.length} question(s) to Question Bank.`
      );
    } finally {
      setIsSavingDrafts(false);
    }
  };

  const handleDiscardAllDrafts = () => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Draft review actions are simulated during the tour.');
      return;
    }
    clearStoredDraftQuestions(SIDEBAR_DRAFT_STORE_KEY);
    setDraftQuestions([]);
    setSelectedDraftIds([]);
    setActiveCbt((prev) => (prev?.mode === 'draft_review' ? null : prev));
    showXeenapsToast('info', 'Unsaved generated drafts discarded.');
  };

  const handleDiscardSingleDraft = (questionId: string) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Draft review actions are simulated during the tour.');
      return;
    }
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

  const fetchAllGroupQuestionsForAction = async (
    group: QuestionFolder
  ): Promise<QuestionItem[]> => {
    const ids = await fetchQuestionFolderItemIds(group.id);
    if (ids.length === 0) return [];
    return await fetchQuestionsByIds(ids);
  };

  const handleGroupFormSubmit = async (values: {
    name: string;
    description: string;
    color: string;
  }) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Group creation modal runs on offline preview during the tour.');
      return;
    }
    setIsGroupSubmitting(true);
    try {
      if (editingGroup) {
        const updated = await updateQuestionFolder(editingGroup.id, values);
        if (updated) {
          if (openedGroup?.id === updated.id) setOpenedGroup(updated);
          showXeenapsToast('success', 'Question group updated.');
          setIsGroupModalOpen(false);
          setEditingGroup(null);
        }
      } else {
        const created = await createQuestionFolder(values);
        if (created) {
          showXeenapsToast('success', `Group "${created.name}" created.`);
          setIsGroupModalOpen(false);
        }
      }
    } finally {
      setIsGroupSubmitting(false);
    }
  };

  const handleDeleteGroup = async (group: QuestionFolder) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample groups remain untouched during the tour.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteQuestionFolder(group.id);
    if (ok) {
      if (openedGroup?.id === group.id) {
        setOpenedGroup(null);
      }
      showXeenapsToast('success', 'Question group deleted (questions preserved).');
    }
  };

  const handleTogglePinGroup = async (group: QuestionFolder) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample groups remain untouched during the tour.');
      return;
    }
    await updateQuestionFolder(group.id, { isPinned: !group.isPinned });
  };

  const handleSimulateGroup = async (group: QuestionFolder) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: CBT simulation runs safely in demo preview.');
      return;
    }
    const pool = await fetchAllGroupQuestionsForAction(group);
    if (pool.length === 0) {
      showXeenapsToast('info', 'This group has no questions yet.');
      return;
    }
    setSimSetupState({ questions: pool, title: group.name });
  };

  const handleExportGroup = async (group: QuestionFolder) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Export is disabled during the interactive tour.');
      return;
    }
    const pool = await fetchAllGroupQuestionsForAction(group);
    if (pool.length === 0) {
      showXeenapsToast('info', 'This group has no questions to export.');
      return;
    }
    setExportState({ questions: pool, title: group.name });
  };

  const handleRemoveFromGroup = async (questionIdsToRemove: string[]) => {
    if (tourDemo.isActive) return;
    if (!openedGroup || questionIdsToRemove.length === 0) return;
    const ok = await removeQuestionsFromGroup(openedGroup.id, questionIdsToRemove);
    if (ok) {
      setQuestions((prev) => prev.filter((q) => !questionIdsToRemove.includes(q.id)));
      setSelectedIds((prev) => prev.filter((id) => !questionIdsToRemove.includes(id)));
      showXeenapsToast('success', 'Removed question(s) from group.');
    }
  };

  const handleDeleteSavedSingle = async (id: string) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample questions stay intact during the tour.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteQuestion(id);
    if (ok) {
      showXeenapsToast('success', 'Question deleted.');
    }
  };

  const handleDeleteSavedSelected = async () => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample questions stay intact during the tour.');
      return;
    }
    if (selectedIds.length === 0) return;
    const confirmed = await showXeenapsDeleteConfirm(selectedIds.length);
    if (!confirmed) return;
    const ok = await deleteQuestionsBatch(selectedIds);
    if (ok) {
      setSelectedIds([]);
      showXeenapsToast('success', 'Selected questions deleted.');
    }
  };

  const effectiveActiveView = tourDemo.isActive ? tourDemo.activeView : activeView;
  const effectiveOpenedGroup = tourDemo.isActive ? null : openedGroup;
  const effectiveQuestions = tourDemo.isActive ? tourDemo.questions : questions;
  const effectiveDraftQuestions = tourDemo.isActive ? tourDemo.draftQuestions : draftQuestions;
  const effectiveSelectedDraftIds = tourDemo.isActive
    ? tourDemo.selectedDraftIds
    : selectedDraftIds;
  const effectiveGroups = tourDemo.isActive ? tourDemo.groups : groups;
  const effectiveSelectedIds = tourDemo.isActive ? tourDemo.selectedIds : selectedIds;
  const effectiveSearchInput = tourDemo.isActive ? tourDemo.searchInput : searchInput;
  const effectiveBloomFilter = tourDemo.isActive ? tourDemo.bloomFilter : bloomFilter;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;
  const effectiveIsGroupsLoading = tourDemo.isActive ? false : isGroupsLoading;
  const effectiveIsGeneratePickerOpen = tourDemo.isActive
    ? tourDemo.isGeneratePickerOpen
    : isGenerateLibraryPickerOpen;
  const effectiveIsGenerateSetupOpen = tourDemo.isActive
    ? tourDemo.isGenerateSetupOpen
    : isGenerateSetupOpen;
  const effectiveIsGroupModalOpen = tourDemo.isActive
    ? tourDemo.isGroupModalOpen
    : isGroupModalOpen;
  const effectiveSimSetupState = tourDemo.isActive
    ? tourDemo.isSimSetupOpen
      ? {
          questions: DEMO_QB_SAVED_QUESTIONS,
          title: 'Transformer Architecture Mastery Pool',
        }
      : null
    : simSetupState;

  const selectedList = useMemo(
    () => effectiveQuestions.filter((q) => effectiveSelectedIds.includes(q.id)),
    [effectiveQuestions, effectiveSelectedIds]
  );

  const toggleSelect = (id: string) => {
    if (tourDemo.isActive) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (tourDemo.isActive) return;
    if (selectedIds.length === questions.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(questions.map((q) => q.id));
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Top Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 w-full lg:w-auto lg:flex-1">
          {effectiveOpenedGroup && (
            <button
              type="button"
              onClick={() => {
                setOpenedGroup(null);
                setSelectedIds([]);
              }}
              className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors shrink-0 cursor-pointer"
            >
              <ChevronLeftIcon className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                {effectiveOpenedGroup ? effectiveOpenedGroup.name : 'Question Bank'}
              </h1>
              {!effectiveOpenedGroup && (
                <TourTriggerButton
                  tourId="qb-workspace"
                  onClick={() => setIsTourHubOpen(true)}
                  ariaLabel="Open Question Bank guided tours"
                />
              )}
            </div>
            {effectiveOpenedGroup && (
              <p className="text-sm text-slate-500 font-medium truncate mt-0.5">
                {effectiveOpenedGroup.description ||
                  `Question Group · ${effectiveQuestions.length} item(s)`}
              </p>
            )}
          </div>
        </div>

        <div
          data-tour="qb-header-actions"
          className="w-full lg:w-auto flex flex-wrap items-center gap-2 lg:justify-end min-w-0"
        >
          {effectiveQuestions.length > 0 &&
            (effectiveActiveView === 'all' || Boolean(effectiveOpenedGroup)) && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (tourDemo.isActive) return;
                  setSimSetupState({
                    questions,
                    title: openedGroup ? openedGroup.name : 'Question Bank Practice',
                  });
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {effectiveOpenedGroup ? 'Simulate Group' : 'Simulate View'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (tourDemo.isActive) return;
                  setExportState({
                    questions,
                    title: openedGroup ? openedGroup.name : 'Question Bank Export',
                  });
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                {effectiveOpenedGroup ? 'Export Group' : 'Export View'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => {
              if (tourDemo.isActive) return;
              setEditingGroup(null);
              setIsGroupModalOpen(true);
            }}
            className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            New Question Group
          </button>
          <button
            type="button"
            onClick={() => {
              if (!tourDemo.isActive) setIsGenerateLibraryPickerOpen(true);
            }}
            className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            Generate Questions
          </button>
        </div>
      </div>

      {/* Unsaved AI Drafts Banner (when generated from Sidebar) */}
      {effectiveDraftQuestions.length > 0 && (
        <div
          data-tour="qb-drafts-banner"
          className="p-4 md:p-5 rounded-2xl border border-amber-300 bg-amber-50/60 space-y-3"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold text-amber-800">
                Unsaved Drafts in Local Memory ({effectiveDraftQuestions.length})
              </div>
              <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">
                {effectiveDraftQuestions[0]?.collectionTitle
                  ? `Source: ${effectiveDraftQuestions[0].collectionTitle} · `
                  : ''}
                Review in CBT Simulation or inspect Details, then save selected items.
              </p>
            </div>
            <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 lg:justify-end min-w-0">
              <button
                type="button"
                onClick={() => {
                  if (tourDemo.isActive) return;
                  setActiveCbt({
                    questions: draftQuestions,
                    mode: 'draft_review',
                    title: `${draftQuestions[0]?.collectionTitle || 'Question Bank'} — AI Draft Simulation`,
                    scoreEnabled: true,
                  });
                }}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                Resume Simulation
              </button>
              <button
                type="button"
                disabled={effectiveSelectedDraftIds.length === 0 || isSavingDrafts}
                onClick={() => void handleSaveDraftSelection()}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
              >
                {isSavingDrafts
                  ? 'Saving...'
                  : `Save Selected (${effectiveSelectedDraftIds.length})`}
              </button>
              <button
                type="button"
                disabled={isSavingDrafts}
                onClick={handleDiscardAllDrafts}
                className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                Discard All
              </button>
            </div>
          </div>

          <div className="bg-white border border-amber-200 rounded-xl divide-y divide-amber-100 overflow-hidden">
            {effectiveDraftQuestions.map((dq, idx) => {
              const checked = effectiveSelectedDraftIds.includes(dq.id);
              return (
                <div
                  key={dq.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-2.5 hover:bg-amber-50/30 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        if (tourDemo.isActive) return;
                        setSelectedDraftIds((prev) =>
                          prev.includes(dq.id)
                            ? prev.filter((id) => id !== dq.id)
                            : [...prev, dq.id]
                        );
                      }}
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
                      <div className="text-base text-slate-800 group-hover:text-primary transition-colors line-clamp-1 font-medium mt-1">
                        <AcademicRichText
                          inline
                          content={dq.questionText}
                          variant="light"
                        />
                      </div>
                    </button>
                  </div>
                  <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 sm:justify-end pt-2 border-t border-amber-100 sm:pt-0 sm:border-t-0">
                    <button
                      type="button"
                      onClick={() => openQuestionDetail(dq, true)}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Details
                    </button>
                    {dq.collectionId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (!tourDemo.isActive) void openEvidenceInPdf(dq);
                        }}
                        className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Verify PDF
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDiscardSingleDraft(dq.id)}
                      className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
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

      {/* View Switcher */}
      {!effectiveOpenedGroup && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div
            data-tour="qb-view-switcher"
            className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex items-center gap-1.5 p-1 rounded-xl bg-slate-100"
          >
            <button
              type="button"
              onClick={() => {
                if (tourDemo.isActive) return;
                setActiveView('all');
                setSelectedIds([]);
              }}
              className={`min-h-11 px-4 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer text-center ${
                effectiveActiveView === 'all'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              All Questions
            </button>
            <button
              type="button"
              onClick={() => {
                if (tourDemo.isActive) return;
                setActiveView('groups');
                setSelectedIds([]);
              }}
              className={`min-h-11 px-4 py-2 rounded-lg text-sm font-bold transition-colors cursor-pointer text-center ${
                effectiveActiveView === 'groups'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-500 hover:text-primary'
              }`}
            >
              Question Groups ({effectiveGroups.length})
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter Row */}
      <div
        data-tour="qb-filter-bar"
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <div className="flex flex-col sm:flex-row gap-3 flex-1 min-w-0">
          <SmartSearchBox
            value={effectiveSearchInput}
            onChange={(val) => {
              if (!tourDemo.isActive) setSearchInput(val);
            }}
            onSearch={(val) => {
              if (!tourDemo.isActive) setAppliedSearch(val.trim());
            }}
            placeholder={
              effectiveActiveView === 'groups' && !effectiveOpenedGroup
                ? 'Search question groups...'
                : 'Search stems, topics, or evidence...'
            }
            className="w-full md:max-w-md"
          />

          {effectiveActiveView === 'all' && !effectiveOpenedGroup && (
            <div className="flex items-center gap-2 sm:max-w-xs w-full">
              <button
                type="button"
                onClick={() => {
                  if (!tourDemo.isActive) setIsLibraryPickerOpen(true);
                }}
                className="flex-1 min-w-0 min-h-11 flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 hover:border-slate-300 rounded-xl text-left text-sm font-medium transition-colors cursor-pointer"
              >
                <span
                  className={`truncate ${
                    libraryFilter ? 'text-slate-800' : 'text-slate-500'
                  }`}
                >
                  {libraryFilterTitle || 'All Source Documents'}
                </span>
                <ChevronDownIcon className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
              {libraryFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setLibraryFilter('');
                    setLibraryFilterTitle('');
                  }}
                  aria-label="Clear Source Document Filter"
                  className="min-h-11 min-w-11 flex items-center justify-center p-2.5 bg-white border border-slate-200 hover:border-primary text-slate-500 hover:text-primary rounded-xl transition-colors cursor-pointer shrink-0"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        {(effectiveActiveView === 'all' || Boolean(effectiveOpenedGroup)) && (
          <div className="flex items-center gap-2 flex-wrap">
            {BLOOM_FILTERS.map((bf) => {
              const active = effectiveBloomFilter === bf.value;
              return (
                <button
                  key={bf.value}
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setBloomFilter(bf.value);
                  }}
                  className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-white border-primary'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-primary/50'
                  }`}
                >
                  {bf.value === 'All' ? 'All' : bf.value.split(' ')[0]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION A: QUESTION GROUPS GRID */}
      {effectiveActiveView === 'groups' && !effectiveOpenedGroup ? (
        effectiveIsGroupsLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-40 rounded-2xl bg-slate-100 animate-pulse border border-slate-100"
              />
            ))}
          </div>
        ) : effectiveGroups.length === 0 ? (
          <div className="border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-base font-bold text-primary">No Question Groups Yet</h3>
              <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                Group compiled questions into custom exam sets for CBT simulation or PDF, Word, Excel, and CSV export.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingGroup(null);
                setIsGroupModalOpen(true);
              }}
              className="w-full sm:w-auto min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer"
            >
              Create Question Group
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div
              data-tour="qb-groups-grid"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
            >
              {effectiveGroups.map((grp) => (
                <div
                  key={grp.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (tourDemo.isActive) return;
                          setOpenedGroup(grp);
                          setSelectedIds([]);
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 ${getGroupColorBgClass(grp.color)}`}
                        />
                        <div className="min-w-0">
                          <h3 className="text-base font-bold text-primary group-hover:underline truncate">
                            {grp.name}
                          </h3>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {grp.questionCount || 0} question
                            {grp.questionCount === 1 ? '' : 's'}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap sm:justify-end">
                        <button
                          type="button"
                          onClick={() => void handleTogglePinGroup(grp)}
                          className={`min-h-11 px-2.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                            grp.isPinned
                              ? 'border-primary bg-sky-50 text-primary'
                              : 'border-slate-200 bg-white text-slate-500 hover:border-primary/50 hover:text-primary'
                          }`}
                        >
                          {grp.isPinned ? 'Pinned' : 'Pin'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (tourDemo.isActive) return;
                            setEditingGroup(grp);
                            setIsGroupModalOpen(true);
                          }}
                          className="min-h-11 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-slate-600 hover:border-primary/50 hover:text-primary transition-colors cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGroup(grp)}
                          className="min-h-11 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 bg-white text-rose-600 hover:border-rose-300 transition-colors cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>

                    {grp.description && (
                      <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                        {grp.description}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (tourDemo.isActive) return;
                        setOpenedGroup(grp);
                        setSelectedIds([]);
                      }}
                      className="min-h-11 px-3 py-1.5 rounded-xl text-sm font-semibold text-primary hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      Open Group
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSimulateGroup(grp)}
                        className="min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                      >
                        Simulate
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleExportGroup(grp)}
                        className="min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                      >
                        Export
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {!tourDemo.isActive && groupsHasMore && (
              <div className="pt-2 text-center">
                <button
                  type="button"
                  disabled={isLoadingMoreGroups}
                  onClick={() => void loadGroups(groupsPage + 1, true)}
                  className="min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isLoadingMoreGroups ? 'Loading...' : 'Load More Groups'}
                </button>
              </div>
            )}
          </div>
        )
      ) : (
        /* SECTION B: MINIMALIST QUESTIONS LIST */
        <div className="space-y-4">
          {/* Bulk Action Bar */}
          {effectiveSelectedIds.length > 0 && (
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-sm font-bold text-primary tabular-nums">
                {effectiveSelectedIds.length} question{effectiveSelectedIds.length === 1 ? '' : 's'} selected
              </div>
              <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setSimSetupState({
                      questions: selectedList,
                      title: openedGroup
                        ? `${openedGroup.name} (Selected)`
                        : 'Selected Questions Simulation',
                    });
                  }}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Simulate Selected
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setExportState({
                      questions: selectedList,
                      title: openedGroup
                        ? `${openedGroup.name} - Selected`
                        : 'Selected Questions Export',
                    });
                  }}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Export Selected
                </button>
                {!effectiveOpenedGroup ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!tourDemo.isActive) setGroupAssignIds(selectedIds);
                    }}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Add to Group
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleRemoveFromGroup(effectiveSelectedIds)}
                    className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Remove from Group
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleDeleteSavedSelected}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  Delete Permanently
                </button>
              </div>
            </div>
          )}

          {effectiveIsLoading ? (
            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 bg-slate-50 animate-pulse" />
              ))}
            </div>
          ) : effectiveQuestions.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 sm:p-12 text-center space-y-4">
              <div className="space-y-1.5">
                <h3 className="text-base font-bold text-primary">
                  {effectiveOpenedGroup ? 'No Questions in This Group' : 'No Questions Compiled Yet'}
                </h3>
                <p className="text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                  {effectiveOpenedGroup
                    ? 'Select questions from the All Questions view and assign them to this group.'
                    : 'Generate Bloom-aligned questions from any Library document, practice in CBT simulation, and save them here.'}
                </p>
              </div>
              {!effectiveOpenedGroup && (
                <button
                  type="button"
                  onClick={() => setIsGenerateLibraryPickerOpen(true)}
                  className="w-full sm:w-auto min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer"
                >
                  Generate Questions
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <label className="min-h-11 inline-flex items-center gap-2 text-sm font-semibold text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      effectiveQuestions.length > 0 &&
                      effectiveSelectedIds.length === effectiveQuestions.length
                    }
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <span>Select All ({effectiveQuestions.length})</span>
                </label>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {effectiveQuestions.map((q, idx) => {
                  const isSelected = effectiveSelectedIds.includes(q.id);
                  return (
                    <div
                      key={q.id}
                      data-tour={idx === 0 ? 'qb-first-row' : undefined}
                      className={`flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                        isSelected
                          ? 'bg-sky-50/40'
                          : 'bg-white hover:bg-slate-50/70'
                      }`}
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(q.id)}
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
                            <span className="text-slate-300">·</span>
                            <span className="truncate max-w-xs">
                              {resolveLibraryTitle(q)}
                            </span>
                          </div>

                          <div className="text-base text-slate-800 font-medium leading-snug line-clamp-2 group-hover:text-primary transition-colors mt-1">
                            <AcademicRichText
                              inline
                              content={q.questionText}
                              variant="light"
                            />
                          </div>
                        </button>
                      </div>

                      {/* Right-aligned minimalist row actions */}
                      <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 lg:justify-end pt-2.5 border-t border-slate-100 lg:pt-0 lg:border-t-0">
                        <button
                          type="button"
                          onClick={() => openQuestionDetail(q, false)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Details
                        </button>
                        {q.collectionId && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!tourDemo.isActive) void openEvidenceInPdf(q);
                            }}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Verify PDF
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (tourDemo.isActive) return;
                            setSimSetupState({
                              questions: [q],
                              title: resolveLibraryTitle(q),
                            });
                          }}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Simulate
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (tourDemo.isActive) return;
                            setExportState({
                              questions: [q],
                              title: `${resolveLibraryTitle(q)} - Question`,
                            });
                          }}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Export
                        </button>
                        {effectiveOpenedGroup ? (
                          <button
                            type="button"
                            onClick={() => void handleRemoveFromGroup([q.id])}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-slate-600 hover:text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Remove from Group
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (!tourDemo.isActive) setGroupAssignIds([q.id]);
                            }}
                            className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Add to Group
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteSavedSingle(q.id)}
                          className="flex-1 sm:flex-none inline-flex items-center justify-center min-h-11 px-3 py-1.5 bg-white border border-slate-200 hover:border-rose-300 text-rose-600 rounded-xl text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!tourDemo.isActive && hasMore && (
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
      )}

      {/* Modals & Pickers */}
      <QuestionLibraryPickerModal
        isOpen={isLibraryPickerOpen}
        selectedCollectionId={libraryFilter}
        onClose={() => setIsLibraryPickerOpen(false)}
        onSelectCollection={(col) => {
          if (col) {
            setLibraryFilter(col.id);
            setLibraryFilterTitle(col.title);
          } else {
            setLibraryFilter('');
            setLibraryFilterTitle('');
          }
        }}
      />

      <QuestionGenerateLibraryModal
        isOpen={effectiveIsGeneratePickerOpen}
        demoMode={tourDemo.isActive}
        onClose={() => {
          if (!tourDemo.isActive) setIsGenerateLibraryPickerOpen(false);
        }}
        onSelectLibrary={(libItem) => {
          void handleSelectSourceLibraryForGeneration(libItem);
        }}
      />

      <QuestionSetupModal
        isOpen={effectiveIsGenerateSetupOpen}
        mode="generate"
        sourceTitle={
          tourDemo.isActive
            ? DEMO_LIBRARY_ITEMS[0].title
            : pendingGenCollection?.title || ''
        }
        isGenerating={isGenerating}
        onClose={() => {
          if (!tourDemo.isActive) setIsGenerateSetupOpen(false);
        }}
        onGenerateAi={handleGenerateQuestions}
      />

      <InteractiveAiLoaderModal
        isOpen={isGenerating}
        mode="questions"
        onCancel={handleCancelGeneration}
      />

      <QuestionGroupModal
        isOpen={effectiveIsGroupModalOpen}
        editingGroup={tourDemo.isActive ? null : editingGroup}
        isSubmitting={isGroupSubmitting}
        demoMode={tourDemo.isActive}
        onClose={() => {
          if (tourDemo.isActive) return;
          setIsGroupModalOpen(false);
          setEditingGroup(null);
        }}
        onSubmit={handleGroupFormSubmit}
      />

      {groupAssignIds && (
        <AddToQuestionGroupModal
          isOpen={Boolean(groupAssignIds)}
          questionIds={groupAssignIds}
          onClose={() => setGroupAssignIds(null)}
          onSuccess={() => setSelectedIds([])}
        />
      )}

      {effectiveSimSetupState && (
        <QuestionSetupModal
          isOpen={Boolean(effectiveSimSetupState)}
          mode="simulate"
          sourceTitle={effectiveSimSetupState.title}
          questionPoolCount={effectiveSimSetupState.questions.length}
          onClose={() => {
            if (!tourDemo.isActive) setSimSetupState(null);
          }}
          onStart={(opts) => {
            if (tourDemo.isActive) return;
            const ordered = opts?.shuffle
              ? [...effectiveSimSetupState.questions].sort(() => Math.random() - 0.5)
              : effectiveSimSetupState.questions;
            setActiveCbt({
              questions: ordered,
              mode: 'practice_exam',
              title: effectiveSimSetupState.title,
              scoreEnabled: opts?.scoreEnabled ?? true,
            });
            setSimSetupState(null);
          }}
        />
      )}

      {activeCbt && (
        <React.Suspense fallback={<GlobalAppLoader />}>
          <CbtFocusMode
            questions={activeCbt.questions}
            mode={activeCbt.mode}
            title={activeCbt.title}
            initialScoreEnabled={activeCbt.scoreEnabled}
            isSavingDrafts={isSavingDrafts}
            onVerifyEvidencePdf={(item) => void openEvidenceInPdf(item)}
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
            onExit={() => setActiveCbt(null)}
          />
        </React.Suspense>
      )}

      {exportState && (
        <React.Suspense fallback={<GlobalAppLoader />}>
          <QuestionExportModal
            isOpen={Boolean(exportState)}
            questions={exportState.questions}
            defaultTitle={exportState.title}
            sourceCollections={knownLibraryItems}
            onClose={() => setExportState(null)}
          />
        </React.Suspense>
      )}

      {pdfViewerPortal}

      <ModuleTourHubModal
        hubId="question-bank"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export default AllQuestion;
