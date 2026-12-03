import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import Swal from 'sweetalert2';
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  BrainstormingItem,
  BrainstormingPillar,
  BrainstormingStatus,
  LibraryItem,
} from '@logic/types';
import {
  BrainstormingFieldKey,
  createSafeBrainstormingId,
  deleteBrainstorming,
  fetchBrainstormingById,
  generateBrainstormingAbstract,
  promoteBrainstormingToResearch,
  regenerateBrainstormingField,
  runOpenAlexQueriesForBrainstorming,
  saveBrainstorming,
  synthesizeBrainstormingConcept,
  translateBrainstormingFieldText,
} from '@logic/services/BrainstormingService';
import {
  showXeenapsDeleteConfirm,
  showXeenapsToast,
  XEENAPS_SWAL_CONFIG,
} from '@logic/utils';
import {
  CompactDropdown,
  FormAutoTextarea,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import {
  BrainstormingLanguageModal,
  BrainstormingLanguageModalMode,
} from './components/BrainstormingLanguageModal';
import { BrainstormingFieldToolbar } from './components/BrainstormingFieldToolbar';
import { BrainstormingDetailSkeleton } from './components/BrainstormingDetailSkeleton';
import { OpenAlexExplorerSection } from './components/OpenAlexExplorerSection';
import {
  BRAINSTORMING_STATUS_OPTIONS,
  getBrainstormingStatusClass,
} from './utils/brainstormingHelpers';
import { isDemoBrainstormingId } from './brainstormingDemoFixtures';
import {
  BRAINSTORMING_DETAIL_TOUR_IDS,
  useBrainstormingDetailTourDemo,
} from './useBrainstormingTourDemo';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useGameLoaderState } from '@logic/hooks';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { FullscreenGameLoader } from '@ui/components/common/loaders';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';

const BRAINSTORMING_FIELD_LABELS: Record<BrainstormingFieldKey, string> = {
  problemStatement: 'Problem Framing',
  titleProposals: 'Academic Title Proposals',
  proposedTitle: 'Chosen Proposed Academic Title',
  explorationAngles: 'Exploration Angles',
  keyVariables: 'Key Variables / Constructs',
  investigationQuestions: 'Investigation Questions',
  methodology: 'Methodology Options',
  population: 'Targeted Population / Scope',
  discussionPillars: 'Discussion Pillars',
  keywords: 'Strategic Keywords',
};

interface BrainstormingRouteState {
  session?: BrainstormingItem;
}

interface BrainstormingDetailProps {
  libraryItems?: LibraryItem[];
}

const createInitialBrainstormingState = (): BrainstormingItem => {
  const nowIso = new Date().toISOString();
  return {
    id: createSafeBrainstormingId(),
    label: '',
    roughIdea: '',
    proposedTitle: '',
    problemStatement: '',
    researchGap: '',
    researchQuestion: '',
    methodology: '',
    population: '',
    keywords: [],
    pillars: [],
    proposedAbstract: '',
    externalRefs: [],
    internalRefs: [],
    isFavorite: false,
    isUsed: false,
    sessionStatus: 'Raw Idea',
    targetLanguage: 'en',
    explorationAngles: [],
    titleProposals: [],
    keyVariables: [],
    investigationQuestions: [],
    discussionPillars: [],
    openalexQueries: [],
    recommendedReferences: [],
    scratchpadNotes: '',
    linkedResearchId: '',
    fieldTranslations: {},
    createdAt: nowIso,
    updatedAt: nowIso,
  };
};

const computeBrainstormingSignature = (item: BrainstormingItem): string =>
  JSON.stringify({
    label: item.label || '',
    roughIdea: item.roughIdea || '',
    proposedTitle: item.proposedTitle || '',
    problemStatement: item.problemStatement || '',
    researchGap: item.researchGap || '',
    researchQuestion: item.researchQuestion || '',
    methodology: item.methodology || '',
    population: item.population || '',
    keywords: item.keywords || [],
    proposedAbstract: item.proposedAbstract || '',
    isFavorite: Boolean(item.isFavorite),
    isUsed: Boolean(item.isUsed),
    sessionStatus: item.sessionStatus || 'Raw Idea',
    targetLanguage: item.targetLanguage || 'en',
    explorationAngles: item.explorationAngles || [],
    titleProposals: item.titleProposals || [],
    keyVariables: item.keyVariables || [],
    investigationQuestions: item.investigationQuestions || [],
    discussionPillars: item.discussionPillars || [],
    openalexQueries: item.openalexQueries || [],
    recommendedReferences: item.recommendedReferences || [],
    scratchpadNotes: item.scratchpadNotes || '',
    linkedResearchId: item.linkedResearchId || '',
    fieldTranslations: item.fieldTranslations || {},
  });

const serializePillarsText = (pillars: BrainstormingPillar[]): string =>
  pillars
    .map((p, idx) => {
      const pts = (p.keyPoints || []).map((k) => `- ${k}`).join('\n');
      return `${idx + 1}. ${p.pillarHeading}${pts ? `\n${pts}` : ''}`;
    })
    .join('\n\n');

const parseLinesToArray = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter(Boolean);

export const BrainstormingDetail: React.FC<BrainstormingDetailProps> = ({
  libraryItems = [],
}) => {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = (location.state as BrainstormingRouteState | null) || null;
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(BRAINSTORMING_DETAIL_TOUR_IDS);
  const detailTourDemo = useBrainstormingDetailTourDemo();
  const gameLoader = useGameLoaderState('flappy');
  const aiAbortRef = useRef<AbortController | null>(null);
  const [gameLoaderTitle, setGameLoaderTitle] = useState<string>(
    'Synthesizing Research Concept...'
  );
  const [gameLoaderCompleteMsg, setGameLoaderCompleteMsg] = useState<string>(
    'Your AI generation is complete. The game is paused—would you like to continue playing or close now?'
  );

  const isDemoRoute = isDemoBrainstormingId(id) || detailTourDemo.isActive;
  const isEditMode = Boolean(id && id !== 'new');

  const [formState, setFormState] = useState<BrainstormingItem>(() => {
    if (isDemoBrainstormingId(id)) {
      return detailTourDemo.demoSession;
    }
    if (isEditMode && routeState?.session && routeState.session.id === id) {
      return routeState.session;
    }
    return createInitialBrainstormingState();
  });

  const [baselineSession, setBaselineSession] = useState<BrainstormingItem>(() => {
    if (isDemoBrainstormingId(id)) {
      return detailTourDemo.demoSession;
    }
    if (isEditMode && routeState?.session && routeState.session.id === id) {
      return routeState.session;
    }
    return createInitialBrainstormingState();
  });

  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(
    isEditMode && !isDemoBrainstormingId(id) && !(routeState?.session && routeState.session.id === id)
  );
  const [notFound, setNotFound] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [isSynthesizing, setIsSynthesizing] = useState<boolean>(false);
  const [isGeneratingAbstract, setIsGeneratingAbstract] = useState<boolean>(false);
  const [isFetchingRefs, setIsFetchingRefs] = useState<boolean>(false);
  const [isPromoting, setIsPromoting] = useState<boolean>(false);
  const [isTourHubOpen, setIsTourHubOpen] = useState<boolean>(false);

  useEffect(() => {
    if (
      reopenHubRequest?.hubId === 'brainstorming' &&
      reopenHubRequest.returnRoute === location.pathname
    ) {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest, location.pathname]);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  // Language modal & translation state
  const [langModalMode, setLangModalMode] =
    useState<BrainstormingLanguageModalMode | null>(null);
  const [modalSelectedLanguage, setModalSelectedLanguage] = useState<string>('en');
  const [translatingField, setTranslatingField] = useState<string | null>(null);
  const [regeneratingFieldKey, setRegeneratingFieldKey] =
    useState<BrainstormingFieldKey | null>(null);
  const [openTranslationMenu, setOpenTranslationMenu] = useState<string | null>(null);
  const [activeFieldLanguages, setActiveFieldLanguages] = useState<Record<string, string>>({});

  // Chip / list inline add inputs
  const [newVariableInput, setNewVariableInput] = useState('');
  const [newKeywordInput, setNewKeywordInput] = useState('');

  // Dirty guard refs
  const bypassDirtyGuardRef = useRef<boolean>(false);
  const popRevertStateRef = useRef<{ ignoreNext: boolean; timer: number | null }>({
    ignoreNext: false,
    timer: null,
  });

  useEffect(() => {
    if (isDemoBrainstormingId(id) || detailTourDemo.isActive) {
      setFormState(detailTourDemo.demoSession);
      setBaselineSession(detailTourDemo.demoSession);
      setIsLoadingSession(false);
      setNotFound(false);
      return;
    }

    if (!isEditMode || !id) {
      const fresh = createInitialBrainstormingState();
      setFormState(fresh);
      setBaselineSession(fresh);
      setIsLoadingSession(false);
      setNotFound(false);
      return;
    }

    let cancelled = false;
    const hasSeed = routeState?.session && routeState.session.id === id;

    if (hasSeed && routeState?.session) {
      const seedSession = routeState.session;
      setFormState(seedSession);
      setBaselineSession(seedSession);
      setIsLoadingSession(false);
      setNotFound(false);

      void fetchBrainstormingById(id).then((fetched) => {
        if (cancelled || !fetched) return;
        setBaselineSession(fetched);
        setFormState((prev) => {
          if (!isDirtyRef.current) return fetched;
          return {
            ...prev,
            problemStatement:
              prev.problemStatement === seedSession.problemStatement
                ? fetched.problemStatement
                : prev.problemStatement,
            researchQuestion:
              prev.researchQuestion === seedSession.researchQuestion
                ? fetched.researchQuestion
                : prev.researchQuestion,
            methodology:
              prev.methodology === seedSession.methodology
                ? fetched.methodology
                : prev.methodology,
            population:
              prev.population === seedSession.population
                ? fetched.population
                : prev.population,
            keywords:
              (prev.keywords?.length || 0) === 0 && (seedSession.keywords?.length || 0) === 0
                ? fetched.keywords
                : prev.keywords,
            proposedAbstract:
              prev.proposedAbstract === seedSession.proposedAbstract
                ? fetched.proposedAbstract
                : prev.proposedAbstract,
            explorationAngles:
              (prev.explorationAngles?.length || 0) === 0 &&
              (seedSession.explorationAngles?.length || 0) === 0
                ? fetched.explorationAngles
                : prev.explorationAngles,
            keyVariables:
              (prev.keyVariables?.length || 0) === 0 &&
              (seedSession.keyVariables?.length || 0) === 0
                ? fetched.keyVariables
                : prev.keyVariables,
            investigationQuestions:
              (prev.investigationQuestions?.length || 0) === 0 &&
              (seedSession.investigationQuestions?.length || 0) === 0
                ? fetched.investigationQuestions
                : prev.investigationQuestions,
            openalexQueries:
              (prev.openalexQueries?.length || 0) === 0 &&
              (seedSession.openalexQueries?.length || 0) === 0
                ? fetched.openalexQueries
                : prev.openalexQueries,
            scratchpadNotes:
              prev.scratchpadNotes === seedSession.scratchpadNotes
                ? fetched.scratchpadNotes
                : prev.scratchpadNotes,
            fieldTranslations:
              Object.keys(prev.fieldTranslations || {}).length === 0 &&
              Object.keys(seedSession.fieldTranslations || {}).length === 0
                ? fetched.fieldTranslations
                : prev.fieldTranslations,
            externalRefs:
              (prev.externalRefs?.length || 0) === 0 &&
              (seedSession.externalRefs?.length || 0) === 0
                ? fetched.externalRefs
                : prev.externalRefs,
            internalRefs:
              (prev.internalRefs?.length || 0) === 0 &&
              (seedSession.internalRefs?.length || 0) === 0
                ? fetched.internalRefs
                : prev.internalRefs,
            titleProposals:
              (prev.titleProposals?.length || 0) === 0 &&
              (seedSession.titleProposals?.length || 0) === 0
                ? fetched.titleProposals
                : prev.titleProposals,
            discussionPillars:
              (prev.discussionPillars?.length || 0) === 0 &&
              (seedSession.discussionPillars?.length || 0) === 0
                ? fetched.discussionPillars
                : prev.discussionPillars,
            recommendedReferences:
              (prev.recommendedReferences?.length || 0) === 0 &&
              (seedSession.recommendedReferences?.length || 0) === 0
                ? fetched.recommendedReferences
                : prev.recommendedReferences,
            brainstormingJsonId: prev.brainstormingJsonId || fetched.brainstormingJsonId,
            storageNodeUrl: prev.storageNodeUrl || fetched.storageNodeUrl,
          };
        });
      });

      return () => {
        cancelled = true;
      };
    }

    setIsLoadingSession(true);
    setNotFound(false);
    void fetchBrainstormingById(id).then((fetched) => {
      if (cancelled) return;
      if (!fetched) {
        setNotFound(true);
        setIsLoadingSession(false);
        return;
      }
      setFormState(fetched);
      setBaselineSession(fetched);
      setIsLoadingSession(false);
    });

    return () => {
      cancelled = true;
    };
  }, [id, isEditMode, routeState?.session, detailTourDemo.isActive, detailTourDemo.demoSession]);

  const isDirty = useMemo(() => {
    if (isLoadingSession || notFound || isDemoRoute) return false;
    return (
      computeBrainstormingSignature(formState) !==
      computeBrainstormingSignature(baselineSession)
    );
  }, [formState, baselineSession, isLoadingSession, notFound, isDemoRoute]);

  const isDirtyRef = useRef<boolean>(false);
  isDirtyRef.current = isDirty;

  const formStateRef = useRef<BrainstormingItem>(formState);
  formStateRef.current = formState;

  const baselineRef = useRef<BrainstormingItem>(baselineSession);
  baselineRef.current = baselineSession;

  const updateField = <K extends keyof BrainstormingItem>(
    field: K,
    value: BrainstormingItem[K]
  ) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const saveSessionInternal = useCallback(
    async (overrideItem?: BrainstormingItem): Promise<BrainstormingItem | null> => {
      if (isDemoRoute) {
        showXeenapsToast('info', 'Demo mode: tour changes are not saved to your database.');
        return null;
      }
      const current = overrideItem || formStateRef.current;
      const cleanLabel = (current.label || '').trim();
      const cleanRough = (current.roughIdea || '').trim();
      const cleanGap = (current.researchGap || '').trim();
      const cleanTitle = (current.proposedTitle || '').trim();

      if (!cleanLabel && !cleanRough && !cleanGap && !cleanTitle) {
        showXeenapsToast(
          'error',
          'Please provide at least a Session Label, Rough Idea, or Observed Gap.'
        );
        return null;
      }

      const resolvedLabel =
        cleanLabel ||
        cleanTitle.slice(0, 48) ||
        cleanRough.slice(0, 48) ||
        cleanGap.slice(0, 48) ||
        'Brainstorming Session';

      const payload: BrainstormingItem = {
        ...current,
        label: resolvedLabel,
        investigationQuestions:
          current.researchQuestion && (!current.investigationQuestions || current.investigationQuestions.length === 0)
            ? parseLinesToArray(current.researchQuestion)
            : current.investigationQuestions || [],
        updatedAt: new Date().toISOString(),
      };

      setIsSaving(true);
      try {
        const ok = await saveBrainstorming(payload);
        if (!ok) {
          showXeenapsToast('error', 'Failed to save brainstorming session.');
          return null;
        }
        setFormState(payload);
        setBaselineSession(payload);
        isDirtyRef.current = false;
        (window as any).xeenapsIsDirty = false;
        showXeenapsToast(
          'success',
          isEditMode ? 'Brainstorming session saved.' : 'Brainstorming session created.'
        );
        return payload;
      } finally {
        setIsSaving(false);
      }
    },
    [isEditMode, isDemoRoute]
  );

  const handleDiscardChanges = useCallback(() => {
    setFormState(baselineRef.current);
    isDirtyRef.current = false;
    (window as any).xeenapsIsDirty = false;
    showXeenapsToast('info', 'Unsaved changes discarded.');
  }, []);

  const confirmLeaveIfDirty = useCallback(async (): Promise<boolean> => {
    if (bypassDirtyGuardRef.current) {
      bypassDirtyGuardRef.current = false;
      return true;
    }
    if (!isDirtyRef.current) return true;

    const res = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Unsaved Brainstorming Changes',
      text: 'You have unsaved changes in this brainstorming session. Save before leaving?',
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Save & Continue',
      denyButtonText: 'Discard Changes',
      cancelButtonText: 'Cancel',
    });

    if (res.isConfirmed) {
      const saved = await saveSessionInternal();
      return Boolean(saved);
    }

    if (res.isDenied) {
      handleDiscardChanges();
      return true;
    }

    return false;
  }, [saveSessionInternal, handleDiscardChanges]);

  useEffect(() => {
    (window as any).xeenapsIsDirty = isDirty;
    (window as any).xeenapsConfirmLeaveIfDirty = isDirty ? confirmLeaveIfDirty : null;

    if (!isDirty) {
      return () => {
        (window as any).xeenapsIsDirty = false;
        (window as any).xeenapsConfirmLeaveIfDirty = null;
      };
    }

    const lockedIdx: number | null =
      typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
    const lockedHref = window.location.href;
    const lockedHistoryState = window.history.state;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };

    const handlePopStateCapture = (e: PopStateEvent) => {
      if (popRevertStateRef.current.ignoreNext) {
        popRevertStateRef.current.ignoreNext = false;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
          popRevertStateRef.current.timer = null;
        }
        e.stopImmediatePropagation();
        return;
      }

      if (!(window as any).xeenapsIsDirty) return;

      e.stopImmediatePropagation();

      const nextIdx: number | null =
        typeof window.history.state?.idx === 'number' ? window.history.state.idx : null;
      const targetHref = window.location.href;
      const delta = lockedIdx !== null && nextIdx !== null ? nextIdx - lockedIdx : 0;

      if (delta !== 0) {
        popRevertStateRef.current.ignoreNext = true;
        if (popRevertStateRef.current.timer !== null) {
          window.clearTimeout(popRevertStateRef.current.timer);
        }
        popRevertStateRef.current.timer = window.setTimeout(() => {
          popRevertStateRef.current.ignoreNext = false;
          popRevertStateRef.current.timer = null;
        }, 500);
        window.history.go(-delta);
      } else if (window.location.href !== lockedHref) {
        window.history.replaceState(lockedHistoryState, '', lockedHref);
      }

      void confirmLeaveIfDirty().then((ok) => {
        if (!ok) return;
        (window as any).xeenapsIsDirty = false;
        if (delta !== 0) {
          window.history.go(delta);
        } else if (targetHref !== lockedHref) {
          const hashIdx = targetHref.indexOf('#');
          const nextRoute = hashIdx >= 0 ? targetHref.slice(hashIdx + 1) : '/';
          navigate(nextRoute || '/');
        }
      });
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('popstate', handlePopStateCapture, true);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('popstate', handlePopStateCapture, true);
      if (popRevertStateRef.current.timer !== null) {
        window.clearTimeout(popRevertStateRef.current.timer);
        popRevertStateRef.current.timer = null;
      }
      (window as any).xeenapsIsDirty = false;
      (window as any).xeenapsConfirmLeaveIfDirty = null;
    };
  }, [isDirty, confirmLeaveIfDirty, navigate]);

  const handleSaveClick = async () => {
    const saved = await saveSessionInternal();
    if (!saved) return;
    if (!isEditMode) {
      bypassDirtyGuardRef.current = true;
      navigate(`/brainstorming/${saved.id}`, {
        replace: true,
        state: { session: saved },
      });
    }
  };

  const handleBackClick = async () => {
    const ok = await confirmLeaveIfDirty();
    if (ok) {
      navigate('/brainstorming');
    }
  };

  const handleDeleteClick = async () => {
    if (!isEditMode) return;
    if (isDemoRoute) {
      showXeenapsToast('info', 'Demo mode: tour sessions cannot be deleted.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      const ok = await deleteBrainstorming(formState.id);
      if (!ok) {
        showXeenapsToast('error', 'Failed to delete brainstorming session.');
        return;
      }
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      bypassDirtyGuardRef.current = true;
      showXeenapsToast('success', 'Brainstorming session deleted.');
      navigate('/brainstorming');
    } finally {
      setIsDeleting(false);
    }
  };

  // --- AI SYNTHESIS & ABSTRACT ---
  const handleOpenSynthesizeModal = () => {
    if (!formState.roughIdea.trim() && !formState.researchGap.trim()) {
      showXeenapsToast(
        'warning',
        'Please fill in either Rough Idea or Observed Gap before running AI synthesis.'
      );
      return;
    }
    setModalSelectedLanguage(formState.targetLanguage || 'en');
    setLangModalMode(formState.discussionPillars?.length ? 'resynthesize' : 'synthesize');
  };

  const handleOpenAbstractModal = () => {
    if (
      !formState.proposedTitle.trim() &&
      !formState.roughIdea.trim() &&
      !formState.problemStatement.trim()
    ) {
      showXeenapsToast(
        'warning',
        'Please enter a title, rough idea, or problem framing before generating an abstract.'
      );
      return;
    }
    setModalSelectedLanguage(formState.targetLanguage || 'en');
    setLangModalMode('abstract');
  };

  const handleCancelAiLoader = useCallback(() => {
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    gameLoader.cancelLoader();
    setIsSynthesizing(false);
    setIsGeneratingAbstract(false);
    setIsFetchingRefs(false);
    setRegeneratingFieldKey(null);
    showXeenapsToast('info', 'AI generation cancelled.');
  }, [gameLoader]);

  const handleConfirmLanguageModal = async (langCode: string) => {
    const mode = langModalMode;
    setLangModalMode(null);
    if (!mode) return;

    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    if (mode === 'abstract') {
      setIsGeneratingAbstract(true);
      setGameLoaderTitle('Generating Working Abstract...');
      setGameLoaderCompleteMsg(
        'Your working abstract has been generated. The game is paused—would you like to continue playing or close now?'
      );
      gameLoader.startLoader('Drafting cohesive academic abstract...');
      try {
        const abs = await generateBrainstormingAbstract(
          { ...formState, targetLanguage: langCode },
          langCode,
          controller.signal
        );
        if (controller.signal.aborted) {
          gameLoader.cancelLoader();
          return;
        }
        setFormState((prev) => ({
          ...prev,
          targetLanguage: langCode,
          proposedAbstract: abs,
        }));
        gameLoader.markComplete(() => {
          showXeenapsToast('success', 'Abstract generated.');
        });
      } catch (err: any) {
        gameLoader.cancelLoader();
        if (err?.name !== 'AbortError') {
          showXeenapsToast('error', err?.message || 'Failed to generate abstract.');
        }
      } finally {
        setIsGeneratingAbstract(false);
      }
      return;
    }

    // Synthesize or Re-synthesize
    setIsSynthesizing(true);
    setGameLoaderTitle(
      mode === 'resynthesize'
        ? 'Re-synthesizing Research Concept...'
        : 'Synthesizing Research Concept...'
    );
    setGameLoaderCompleteMsg(
      'Your concept framework, discussion pillars, and literature pool are ready. The game is paused—would you like to continue playing or close now?'
    );
    gameLoader.startLoader('Synthesizing conceptual framework & discussion pillars...');
    try {
      const result = await synthesizeBrainstormingConcept(
        {
          roughIdea: formState.roughIdea,
          observedGap: formState.researchGap,
          existingLabel: formState.label,
        },
        langCode,
        controller.signal
      );

      if (controller.signal.aborted) {
        gameLoader.cancelLoader();
        return;
      }

      const nextStatus: BrainstormingStatus =
        formState.sessionStatus === 'Raw Idea'
          ? 'Exploring'
          : formState.sessionStatus || 'Exploring';

      const questionsText = result.investigationQuestions.join('\n');

      // Guardrail: NEVER touch researchGap!
      setFormState((prev) => ({
        ...prev,
        label: prev.label.trim() ? prev.label : result.sessionLabel || prev.label,
        targetLanguage: langCode,
        sessionStatus: nextStatus,
        explorationAngles: result.explorationAngles,
        problemStatement: result.problemFraming,
        titleProposals: result.titleProposals,
        proposedTitle:
          mode === 'resynthesize' || !prev.proposedTitle.trim()
            ? result.titleProposals[0] || prev.proposedTitle
            : prev.proposedTitle,
        keyVariables: result.keyVariables,
        investigationQuestions: result.investigationQuestions,
        researchQuestion: questionsText,
        methodology: result.methodologyOptions,
        population: result.targetedPopulation,
        discussionPillars: result.discussionPillars,
        keywords: result.strategicKeywords,
        openalexQueries: result.openalexQueries,
      }));

      if (result.openalexQueries.length > 0) {
        setIsFetchingRefs(true);
        gameLoader.updateStatus(
          'Concept synthesized. Fetching scholarly literature from OpenAlex...'
        );
        try {
          const fetchedRefs = await runOpenAlexQueriesForBrainstorming(
            result.openalexQueries,
            formStateRef.current.recommendedReferences || [],
            8,
            controller.signal
          );
          if (controller.signal.aborted) {
            gameLoader.cancelLoader();
            return;
          }
          setFormState((prev) => ({
            ...prev,
            recommendedReferences: fetchedRefs,
          }));
          gameLoader.markComplete(() => {
            showXeenapsToast(
              'success',
              `Concept synthesized & retrieved ${fetchedRefs.length} scholarly papers.`
            );
          });
        } finally {
          setIsFetchingRefs(false);
        }
      } else {
        gameLoader.markComplete(() => {
          showXeenapsToast(
            'success',
            'Concept framework & discussion pillars synthesized.'
          );
        });
      }
    } catch (err: any) {
      gameLoader.cancelLoader();
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', err?.message || 'AI synthesis failed.');
      }
    } finally {
      setIsSynthesizing(false);
    }
  };

  // --- LITERATURE SEARCH ACTIONS ---
  const handleRunAllOpenAlex = async () => {
    const queries = formState.openalexQueries || [];
    if (queries.every((q) => !q.trim())) {
      showXeenapsToast('warning', 'Add at least one academic search query first.');
      return;
    }
    setIsFetchingRefs(true);
    try {
      const nextRefs = await runOpenAlexQueriesForBrainstorming(
        queries,
        formState.recommendedReferences || [],
        8
      );
      updateField('recommendedReferences', nextRefs);
      showXeenapsToast(
        'success',
        `Retrieved ${nextRefs.length} scholarly references.`
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to fetch literature.');
    } finally {
      setIsFetchingRefs(false);
    }
  };

  const handleRunSingleOpenAlexQuery = async (queryIndex: number) => {
    const q = (formState.openalexQueries || [])[queryIndex]?.trim();
    if (!q) return;
    setIsFetchingRefs(true);
    try {
      const nextRefs = await runOpenAlexQueriesForBrainstorming(
        [q],
        formState.recommendedReferences || [],
        15,
        undefined,
        { preserveUnselected: true }
      );
      updateField('recommendedReferences', nextRefs);
      showXeenapsToast(
        'success',
        `Merged scholarly papers for query ${queryIndex + 1} (${nextRefs.length} total).`
      );
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Literature search failed.');
    } finally {
      setIsFetchingRefs(false);
    }
  };

  const handleToggleSelectRef = (paperId: string) => {
    const next = (formState.recommendedReferences || []).map((r) =>
      r.paperId === paperId ? { ...r, isSelected: !r.isSelected } : r
    );
    updateField('recommendedReferences', next);
  };

  const handleClearUnselectedRefs = () => {
    const kept = (formState.recommendedReferences || []).filter((r) => r.isSelected);
    updateField('recommendedReferences', kept);
  };

  const getFieldStringValue = useCallback((fieldKey: string): string => {
    switch (fieldKey) {
      case 'label':
        return formStateRef.current.label || '';
      case 'roughIdea':
        return formStateRef.current.roughIdea || '';
      case 'researchGap':
        return formStateRef.current.researchGap || '';
      case 'proposedTitle':
        return formStateRef.current.proposedTitle || '';
      case 'titleProposals':
        return (formStateRef.current.titleProposals || []).join('\n');
      case 'explorationAngles':
        return (formStateRef.current.explorationAngles || []).join('\n');
      case 'problemStatement':
        return formStateRef.current.problemStatement || '';
      case 'keyVariables':
        return (formStateRef.current.keyVariables || []).join(', ');
      case 'researchQuestion':
        return formStateRef.current.researchQuestion || '';
      case 'methodology':
        return formStateRef.current.methodology || '';
      case 'population':
        return formStateRef.current.population || '';
      case 'keywords':
        return (formStateRef.current.keywords || []).join(', ');
      case 'proposedAbstract':
        return formStateRef.current.proposedAbstract || '';
      case 'openalexQueries':
        return (formStateRef.current.openalexQueries || []).join('\n');
      case 'scratchpadNotes':
        return formStateRef.current.scratchpadNotes || '';
      case 'discussionPillars':
        return serializePillarsText(formStateRef.current.discussionPillars || []);
      default:
        return '';
    }
  }, []);

  const applyFieldValue = useCallback((fieldKey: string, textOrList: string) => {
    switch (fieldKey) {
      case 'label':
        updateField('label', textOrList);
        break;
      case 'roughIdea':
        updateField('roughIdea', textOrList);
        break;
      case 'researchGap':
        updateField('researchGap', textOrList);
        break;
      case 'proposedTitle':
        updateField('proposedTitle', textOrList);
        break;
      case 'titleProposals':
        updateField('titleProposals', parseLinesToArray(textOrList));
        break;
      case 'explorationAngles':
        updateField('explorationAngles', parseLinesToArray(textOrList));
        break;
      case 'problemStatement':
        updateField('problemStatement', textOrList);
        break;
      case 'keyVariables':
        updateField(
          'keyVariables',
          textOrList
            .split(/[,\n]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        );
        break;
      case 'researchQuestion':
        updateField('researchQuestion', textOrList);
        updateField('investigationQuestions', parseLinesToArray(textOrList));
        break;
      case 'methodology':
        updateField('methodology', textOrList);
        break;
      case 'population':
        updateField('population', textOrList);
        break;
      case 'keywords':
        updateField(
          'keywords',
          textOrList
            .split(/[,\n]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        );
        break;
      case 'proposedAbstract':
        updateField('proposedAbstract', textOrList);
        break;
      case 'openalexQueries':
        updateField('openalexQueries', parseLinesToArray(textOrList));
        break;
      case 'scratchpadNotes':
        updateField('scratchpadNotes', textOrList);
        break;
      case 'discussionPillars': {
        const blocks = textOrList.split(/\n{2,}/).filter((b) => b.trim());
        const nextPillars: BrainstormingPillar[] = blocks.map((block, idx) => {
          const lines = block
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const heading = (lines[0] || `Pillar ${idx + 1}`).replace(
            /^\d+[.)]\s*/,
            ''
          );
          const pts = lines
            .slice(1)
            .map((l) => l.replace(/^[-*•\s]+/, '').trim())
            .filter(Boolean);
          return { pillarHeading: heading, keyPoints: pts };
        });
        if (nextPillars.length > 0) {
          updateField('discussionPillars', nextPillars);
        }
        break;
      }
      default:
        break;
    }
  }, []);

  // --- PER-FIELD TRANSLATION ---
  const handleSelectFieldLanguage = (fieldKey: string, langCode: string) => {
    const translations = formStateRef.current.fieldTranslations?.[fieldKey] || {};
    let targetText = '';
    if (langCode === 'original') {
      targetText = translations.original || '';
    } else {
      targetText = translations[langCode] || '';
    }

    if (targetText.trim()) {
      applyFieldValue(fieldKey, targetText);
      showXeenapsToast(
        'info',
        langCode === 'original' ? 'Restored original text.' : 'Switched language version.'
      );
    }
    setActiveFieldLanguages((prev) => ({ ...prev, [fieldKey]: langCode }));
  };

  const handleTranslateField = async (
    fieldKey: string,
    langCode: string
  ) => {
    const currentVal = getFieldStringValue(fieldKey);
    if (!currentVal.trim()) return;

    const existingTranslations = formStateRef.current.fieldTranslations?.[fieldKey] || {};
    const activeLang = activeFieldLanguages[fieldKey] || 'original';
    const trueOriginal =
      activeLang === 'original' || !existingTranslations.original
        ? currentVal
        : existingTranslations.original;

    setTranslatingField(fieldKey);
    try {
      const translated = await translateBrainstormingFieldText(
        trueOriginal,
        langCode
      );
      const nextTranslations = {
        ...(formStateRef.current.fieldTranslations || {}),
        [fieldKey]: {
          ...existingTranslations,
          original: trueOriginal,
          [langCode]: translated,
        },
      };

      // Instantly update the field directly with the newly translated text!
      applyFieldValue(fieldKey, translated);
      setFormState((prev) => ({
        ...prev,
        fieldTranslations: nextTranslations,
      }));
      setActiveFieldLanguages((prev) => ({ ...prev, [fieldKey]: langCode }));
      showXeenapsToast('success', 'Field translated and updated.');
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Translation failed.');
    } finally {
      setTranslatingField(null);
    }
  };

  // --- PER-FIELD AI REGENERATE ---
  const hasAnySynthesisFieldFilled = useMemo(() => {
    if ((formState.titleProposals || []).some((t) => t.trim().length > 0)) return true;
    if (formState.proposedTitle.trim().length > 0) return true;
    if ((formState.explorationAngles || []).some((a) => a.trim().length > 0)) return true;
    if (formState.problemStatement.trim().length > 0) return true;
    if ((formState.keyVariables || []).length > 0) return true;
    if (formState.researchQuestion.trim().length > 0) return true;
    if (formState.methodology.trim().length > 0) return true;
    if (formState.population.trim().length > 0) return true;
    if ((formState.discussionPillars || []).length > 0) return true;
    if ((formState.keywords || []).length > 0) return true;
    return false;
  }, [formState]);

  // Rule: If rough idea hasn't been created AND no field in Area 2 is filled, hide the regenerate button!
  const canShowAiRegenerate = Boolean(
    formState.roughIdea.trim().length > 0 || hasAnySynthesisFieldFilled
  );

  const handleRegenerateSingleField = async (fieldKey: BrainstormingFieldKey) => {
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;

    const fieldLabel = BRAINSTORMING_FIELD_LABELS[fieldKey] || 'Field';
    setRegeneratingFieldKey(fieldKey);
    setGameLoaderTitle(`Generating ${fieldLabel}...`);
    setGameLoaderCompleteMsg(
      `${fieldLabel} has been generated. The game is paused—would you like to continue playing or close now?`
    );
    gameLoader.startLoader(`Synthesizing ${fieldLabel} with AI...`);
    try {
      const generated = await regenerateBrainstormingField(
        fieldKey,
        formStateRef.current,
        formStateRef.current.targetLanguage || 'en',
        controller.signal
      );
      if (controller.signal.aborted) {
        gameLoader.cancelLoader();
        return;
      }
      if (fieldKey === 'problemStatement') {
        updateField('problemStatement', generated);
      } else if (fieldKey === 'titleProposals') {
        updateField('titleProposals', generated);
        if (!formStateRef.current.proposedTitle.trim() && generated[0]) {
          updateField('proposedTitle', generated[0]);
        }
      } else if (fieldKey === 'proposedTitle') {
        updateField('proposedTitle', generated);
      } else if (fieldKey === 'explorationAngles') {
        updateField('explorationAngles', generated);
      } else if (fieldKey === 'keyVariables') {
        updateField('keyVariables', generated);
      } else if (fieldKey === 'investigationQuestions') {
        const text = Array.isArray(generated) ? generated.join('\n') : String(generated);
        updateField(
          'investigationQuestions',
          Array.isArray(generated) ? generated : parseLinesToArray(text)
        );
        updateField('researchQuestion', text);
      } else if (fieldKey === 'methodology') {
        updateField('methodology', generated);
      } else if (fieldKey === 'population') {
        updateField('population', generated);
      } else if (fieldKey === 'discussionPillars') {
        updateField('discussionPillars', generated);
      } else if (fieldKey === 'keywords') {
        updateField('keywords', generated);
      }
      gameLoader.markComplete(() => {
        showXeenapsToast('success', `${fieldLabel} generated with AI.`);
      });
    } catch (err: any) {
      gameLoader.cancelLoader();
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', err?.message || 'Failed to generate field.');
      }
    } finally {
      setRegeneratingFieldKey(null);
    }
  };

  // --- PROMOTE TO RESEARCH ---
  const handlePromoteToResearch = async () => {
    if (isDemoRoute) {
      showXeenapsToast('info', 'Demo mode: promoting to Research is disabled during tour.');
      return;
    }
    if (
      !formState.proposedTitle.trim() &&
      !formState.label.trim() &&
      !formState.roughIdea.trim()
    ) {
      showXeenapsToast(
        'warning',
        'Please enter a Session Label, Proposed Title, or Rough Idea before promoting to Research.'
      );
      return;
    }

    const selectedCount = (formState.recommendedReferences || []).filter(
      (r) => r.isSelected
    ).length;

    const confirmRes = await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'question',
      title: 'Send to Research?',
      text: `This creates a new Research Project with your framing, questions, methodology, and ${selectedCount} selected scholarly ${
        selectedCount === 1 ? 'reference' : 'references'
      }.`,
      showCancelButton: true,
      confirmButtonText: 'Create Research Project',
      cancelButtonText: 'Cancel',
    });

    if (!confirmRes.isConfirmed) return;

    setIsPromoting(true);
    try {
      const saved = await saveSessionInternal();
      if (!saved) return;

      const { project, linkedRefsCount } = await promoteBrainstormingToResearch(
        saved,
        libraryItems
      );

      const syncedSession: BrainstormingItem = {
        ...saved,
        isUsed: true,
        sessionStatus: 'Ready for Research',
        linkedResearchId: project.id,
        updatedAt: new Date().toISOString(),
      };
      setFormState(syncedSession);
      setBaselineSession(syncedSession);
      isDirtyRef.current = false;
      (window as any).xeenapsIsDirty = false;
      bypassDirtyGuardRef.current = true;

      showXeenapsToast(
        'success',
        `Promoted to Research (${linkedRefsCount} ${
          linkedRefsCount === 1 ? 'reference' : 'references'
        } linked).`
      );
      navigate(`/research/${project.id}`, { state: { project } });
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to promote to Research.');
    } finally {
      setIsPromoting(false);
    }
  };

  // --- MUTATORS FOR ARRAYS & PILLARS ---
  const handleAddChip = (
    field: 'keyVariables' | 'keywords',
    rawVal: string,
    clearInput: () => void
  ) => {
    const clean = rawVal.trim();
    if (!clean) return;
    const existing = formState[field] || [];
    if (!existing.some((x) => x.toLowerCase() === clean.toLowerCase())) {
      updateField(field, [...existing, clean]);
    }
    clearInput();
  };

  const handleRemoveChip = (field: 'keyVariables' | 'keywords', idx: number) => {
    const existing = formState[field] || [];
    updateField(
      field,
      existing.filter((_, i) => i !== idx)
    );
  };

  const handleUpdatePillarHeading = (idx: number, heading: string) => {
    const next = [...(formState.discussionPillars || [])];
    next[idx] = { ...next[idx], pillarHeading: heading };
    updateField('discussionPillars', next);
  };

  const handleUpdatePillarPoint = (
    pillarIdx: number,
    pointIdx: number,
    val: string
  ) => {
    const next = [...(formState.discussionPillars || [])];
    const pts = [...(next[pillarIdx].keyPoints || [])];
    pts[pointIdx] = val;
    next[pillarIdx] = { ...next[pillarIdx], keyPoints: pts };
    updateField('discussionPillars', next);
  };

  const handleAddPillarPoint = (pillarIdx: number) => {
    const next = [...(formState.discussionPillars || [])];
    next[pillarIdx] = {
      ...next[pillarIdx],
      keyPoints: [...(next[pillarIdx].keyPoints || []), ''],
    };
    updateField('discussionPillars', next);
  };

  const handleRemovePillarPoint = (pillarIdx: number, pointIdx: number) => {
    const next = [...(formState.discussionPillars || [])];
    next[pillarIdx] = {
      ...next[pillarIdx],
      keyPoints: (next[pillarIdx].keyPoints || []).filter((_, i) => i !== pointIdx),
    };
    updateField('discussionPillars', next);
  };

  const handleAddPillar = () => {
    const next = [...(formState.discussionPillars || [])];
    next.push({
      pillarHeading: `Pillar ${next.length + 1}`,
      keyPoints: [''],
    });
    updateField('discussionPillars', next);
  };

  const handleRemovePillar = (pillarIdx: number) => {
    updateField(
      'discussionPillars',
      (formState.discussionPillars || []).filter((_, i) => i !== pillarIdx)
    );
  };

  if (isLoadingSession) {
    return (
      <FormPageContainer>
        <BrainstormingDetailSkeleton />
      </FormPageContainer>
    );
  }

  if (notFound) {
    return (
      <FormPageContainer>
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 text-center space-y-3">
          <h2 className="text-lg font-bold text-primary">
            Brainstorming Session Not Found
          </h2>
          <p className="text-sm text-slate-500">
            This brainstorming session could not be located or may have been removed.
          </p>
          <button
            type="button"
            onClick={() => navigate('/brainstorming')}
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer transition-colors"
          >
            Back to Brainstorming
          </button>
        </div>
      </FormPageContainer>
    );
  }

  const selectedRefCount = (formState.recommendedReferences || []).filter(
    (r) => r.isSelected
  ).length;
  const pillarsText = serializePillarsText(formState.discussionPillars || []);

  return (
    <FormPageContainer className="pb-16">
      <ModuleTourHubModal
        hubId="brainstorming"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
      <div data-tour="brainstorming-detail-header">
        <FormStickyHeader
          title={
            isEditMode
              ? formState.label || formState.proposedTitle || 'Brainstorming Workspace'
              : 'New Brainstorming Session'
          }
          subtitle={`Status: ${formState.sessionStatus || 'Raw Idea'}${
            isDirty ? ' · Unsaved Changes' : ''
          }`}
          onBack={handleBackClick}
          actions={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <TourTriggerButton
                tourId="brainstorming-ideation"
                capsuleAlign="left"
                onClick={() => setIsTourHubOpen(true)}
                ariaLabel="Open Brainstorming Guided Tours"
              />
              <CompactDropdown
              ariaLabel="Session Status"
              value={formState.sessionStatus || 'Raw Idea'}
              onChange={(val) =>
                updateField('sessionStatus', val as BrainstormingStatus)
              }
              options={BRAINSTORMING_STATUS_OPTIONS}
              allowCustom={false}
              disabled={isSaving || isDeleting || isPromoting}
              triggerClassName={`min-h-11 font-bold whitespace-nowrap ${getBrainstormingStatusClass(
                formState.sessionStatus || 'Raw Idea'
              )}`}
            />

            {formState.linkedResearchId && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/research/${formState.linkedResearchId}`)
                }
                className="min-h-11 px-3.5 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                <span>Open Linked Research</span>
              </button>
            )}

            {isEditMode && (
              <button
                type="button"
                disabled={isDeleting || isSaving || isPromoting}
                onClick={() => void handleDeleteClick()}
                className="min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <TrashIcon className="w-4 h-4 shrink-0" />
                <span>{isDeleting ? 'Deleting...' : 'Delete'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSaving || isPromoting}
              onClick={() => void handleSaveClick()}
              className={`min-h-11 px-4 py-2 rounded-xl text-sm font-bold transition-all cursor-pointer disabled:opacity-50 ${
                isDirty
                  ? 'bg-primary text-white shadow-sm ring-2 ring-primary/20 hover:bg-primary-dark'
                  : 'border border-slate-200 bg-white hover:border-primary text-primary'
              }`}
            >
              {isSaving
                ? 'Saving...'
                : isEditMode
                ? 'Save Changes'
                : 'Create Session'}
            </button>

            <button
              type="button"
              disabled={isPromoting || isSaving}
              onClick={() => void handlePromoteToResearch()}
              className="min-h-11 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {isPromoting && (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              )}
              <span>{isPromoting ? 'Promoting...' : 'Send to Research'}</span>
            </button>
          </div>
        }
      />
      </div>

      {/* SECTION 1: User Input (Ideation & Observation) */}
      <div
        data-tour="brainstorming-section-input"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <h3 className="text-lg font-bold text-primary">
              1. Initial Idea & User-Owned Observation
            </h3>
            <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
              Start with a rough idea, an observed research gap, or both. AI will synthesize concepts, discussion pillars, and scholarly search queries.
            </p>
          </div>

          <button
            type="button"
            data-tour="brainstorming-ai-synthesize"
            disabled={isSynthesizing || isFetchingRefs}
            onClick={handleOpenSynthesizeModal}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50 shrink-0 shadow-sm"
          >
            {isSynthesizing ? (
              <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <SparklesIcon className="w-4 h-4 shrink-0" />
            )}
            <span>
              {isSynthesizing
                ? 'Synthesizing...'
                : (formState.discussionPillars?.length || 0) > 0
                ? 'Re-synthesize with AI'
                : 'Synthesize with AI'}
            </span>
          </button>
        </div>

        <div className="space-y-1.5">
          <BrainstormingFieldToolbar
            fieldKey="label"
            label="Session Label"
            required
            originalText={formState.label}
            savedTranslations={formState.fieldTranslations?.label}
            activeLanguage={activeFieldLanguages.label || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
          />
          <input
            type="text"
            value={formState.label}
            onChange={(e) => updateField('label', e.target.value)}
            placeholder="Short memorable label for this ideation session..."
            className="w-full min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary focus:outline-none text-base font-normal text-primary placeholder:text-slate-400 placeholder:font-normal"
          />
        </div>

        {/* Rough Idea */}
        <div className="space-y-1.5">
          <BrainstormingFieldToolbar
            fieldKey="roughIdea"
            label="Rough Idea / Initial Topic"
            originalText={formState.roughIdea}
            savedTranslations={formState.fieldTranslations?.roughIdea}
            activeLanguage={activeFieldLanguages.roughIdea || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
          />
          <textarea
            rows={3}
            value={formState.roughIdea}
            onChange={(e) => updateField('roughIdea', e.target.value)}
            placeholder="Describe your initial topic interest, phenomenon, or unstructured thoughts..."
            className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>

        {/* User-Owned Observed Gap */}
        <div className="space-y-1.5">
          <BrainstormingFieldToolbar
            fieldKey="researchGap"
            label="Observed Gap / White Space (User-Owned)"
            originalText={formState.researchGap}
            savedTranslations={formState.fieldTranslations?.researchGap}
            activeLanguage={activeFieldLanguages.researchGap || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
          />
          <textarea
            rows={3}
            value={formState.researchGap}
            onChange={(e) => updateField('researchGap', e.target.value)}
            placeholder="Write the specific empirical, methodological, or practical gap you have observed (or refine this after reviewing literature results below)..."
            className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
          <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200/80 rounded-xl px-3.5 py-2.5 font-medium leading-relaxed">
            User-Owned Guardrail: AI never writes or overwrites your Observed Gap automatically. Check by yourself to inspect real papers and formulate your gap with verified evidence.
          </p>
        </div>
      </div>

      {/* SECTION 2: AI Concept & Framework Synthesis */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5">
        <div className="border-b border-slate-100 pb-4">
          <h3 className="text-lg font-bold text-primary">
            2. Concept Synthesis & Discussion Pillars
          </h3>
          <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
            Refine the synthesized framing, title proposals, investigation questions, and universal discussion pillars. Every field can be copied or translated.
          </p>
        </div>

        {/* Title Proposals + Proposed Title */}
        <div data-tour="brainstorming-title-proposals" className="space-y-3">
          <BrainstormingFieldToolbar
            fieldKey="titleProposals"
            label="Academic Title Proposals"
            originalText={(formState.titleProposals || []).join('\n')}
            savedTranslations={formState.fieldTranslations?.titleProposals}
            activeLanguage={activeFieldLanguages.titleProposals || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
            showAiRegenerate={canShowAiRegenerate}
            isRegeneratingAi={regeneratingFieldKey === 'titleProposals'}
            onRegenerateAi={() => void handleRegenerateSingleField('titleProposals')}
          />

          {(formState.titleProposals || []).length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5">
              {(formState.titleProposals || []).map((proposal, idx) => {
                const isChosen =
                  formState.proposedTitle.trim() === proposal.trim();
                return (
                  <div
                    key={`title-prop-${idx}`}
                    className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isChosen
                        ? 'border-primary bg-sky-50/50'
                        : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <p className="text-sm font-semibold text-primary leading-relaxed">
                      {proposal}
                    </p>
                    <button
                      type="button"
                      onClick={() => updateField('proposedTitle', proposal)}
                      className={`min-h-11 px-3.5 py-2 rounded-xl text-sm font-bold shrink-0 cursor-pointer border transition-colors ${
                        isChosen
                          ? 'bg-primary text-white border-primary'
                          : 'bg-white text-primary border-slate-200 hover:border-primary'
                      }`}
                    >
                      {isChosen ? 'Selected Title' : 'Use This Title'}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-400 italic">
              Run AI synthesis to generate 2–3 tentative academic title options.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <BrainstormingFieldToolbar
            fieldKey="proposedTitle"
            label="Chosen Proposed Academic Title"
            originalText={formState.proposedTitle}
            savedTranslations={formState.fieldTranslations?.proposedTitle}
            activeLanguage={activeFieldLanguages.proposedTitle || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
            showAiRegenerate={canShowAiRegenerate}
            isRegeneratingAi={regeneratingFieldKey === 'proposedTitle'}
            onRegenerateAi={() => void handleRegenerateSingleField('proposedTitle')}
          />
          <FormAutoTextarea
            value={formState.proposedTitle}
            onChange={(val) => updateField('proposedTitle', val)}
            placeholder="Select one of the proposals above or craft your own working title..."
          />
        </div>

        {/* Exploration Angles + Problem Framing */}
        <div
          data-tour="brainstorming-angles-framing"
          className="grid grid-cols-1 lg:grid-cols-2 gap-5"
        >
          <div className="space-y-2">
            <BrainstormingFieldToolbar
              fieldKey="explorationAngles"
              label="Exploration Angles"
              originalText={(formState.explorationAngles || []).join('\n')}
              savedTranslations={formState.fieldTranslations?.explorationAngles}
              activeLanguage={activeFieldLanguages.explorationAngles || 'original'}
              translatingField={translatingField}
              openTranslationMenu={openTranslationMenu}
              setOpenTranslationMenu={setOpenTranslationMenu}
              onSelectLanguage={handleSelectFieldLanguage}
              onTranslateField={handleTranslateField}
              showAiRegenerate={canShowAiRegenerate}
              isRegeneratingAi={regeneratingFieldKey === 'explorationAngles'}
              onRegenerateAi={() => void handleRegenerateSingleField('explorationAngles')}
            />
            <div className="space-y-2.5">
              {(formState.explorationAngles || []).map((angle, idx) => (
                <div key={`angle-${idx}`} className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2">
                  <textarea
                    rows={2}
                    value={angle}
                    onChange={(e) => {
                      const next = [...(formState.explorationAngles || [])];
                      next[idx] = e.target.value;
                      updateField('explorationAngles', next);
                    }}
                    placeholder="Exploration angle..."
                    className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-primary focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal resize-y leading-relaxed"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'explorationAngles',
                        (formState.explorationAngles || []).filter(
                          (_, i) => i !== idx
                        )
                      )
                    }
                    className="min-h-11 px-3.5 py-2 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer shrink-0 transition-colors"
                  >
                    Remove
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  updateField('explorationAngles', [
                    ...(formState.explorationAngles || []),
                    '',
                  ])
                }
                className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <PlusIcon className="w-4 h-4 shrink-0" />
                <span>Add Angle</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <BrainstormingFieldToolbar
              fieldKey="problemStatement"
              label="Problem Framing"
              originalText={formState.problemStatement}
              savedTranslations={formState.fieldTranslations?.problemStatement}
              activeLanguage={activeFieldLanguages.problemStatement || 'original'}
              translatingField={translatingField}
              openTranslationMenu={openTranslationMenu}
              setOpenTranslationMenu={setOpenTranslationMenu}
              onSelectLanguage={handleSelectFieldLanguage}
              onTranslateField={handleTranslateField}
              showAiRegenerate={canShowAiRegenerate}
              isRegeneratingAi={regeneratingFieldKey === 'problemStatement'}
              onRegenerateAi={() => void handleRegenerateSingleField('problemStatement')}
            />
            <textarea
              rows={4}
              value={formState.problemStatement}
              onChange={(e) => updateField('problemStatement', e.target.value)}
              placeholder="Core academic problem framing and analytical tension..."
              className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
            />
          </div>
        </div>

        {/* Key Variables / Constructs + Questions + Methodology */}
        <div data-tour="brainstorming-variables-methods" className="space-y-5">
        <div className="space-y-2">
          <BrainstormingFieldToolbar
            fieldKey="keyVariables"
            label="Key Variables / Constructs"
            originalText={(formState.keyVariables || []).join(', ')}
            savedTranslations={formState.fieldTranslations?.keyVariables}
            activeLanguage={activeFieldLanguages.keyVariables || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
            showAiRegenerate={canShowAiRegenerate}
            isRegeneratingAi={regeneratingFieldKey === 'keyVariables'}
            onRegenerateAi={() => void handleRegenerateSingleField('keyVariables')}
          />
          <div className="flex flex-wrap gap-2">
            {(formState.keyVariables || []).map((variable, idx) => (
              <span
                key={`var-${idx}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 border border-slate-200 text-sm font-semibold text-primary"
              >
                <span>{variable}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveChip('keyVariables', idx)}
                  aria-label={`Remove variable ${variable}`}
                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={newVariableInput}
              onChange={(e) => setNewVariableInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddChip('keyVariables', newVariableInput, () =>
                    setNewVariableInput('')
                  );
                }
              }}
              placeholder="Add variable, construct, or dimension..."
              className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-primary focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal"
            />
            <button
              type="button"
              disabled={!newVariableInput.trim()}
              onClick={() =>
                handleAddChip('keyVariables', newVariableInput, () =>
                  setNewVariableInput('')
                )
              }
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
            >
              <PlusIcon className="w-4 h-4 shrink-0" />
              <span>Add Variable</span>
            </button>
          </div>
        </div>

        {/* Investigation Questions */}
        <div className="space-y-1.5">
          <BrainstormingFieldToolbar
            fieldKey="researchQuestion"
            label="Investigation Questions"
            originalText={formState.researchQuestion}
            savedTranslations={formState.fieldTranslations?.researchQuestion}
            activeLanguage={activeFieldLanguages.researchQuestion || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
            showAiRegenerate={canShowAiRegenerate}
            isRegeneratingAi={regeneratingFieldKey === 'investigationQuestions'}
            onRegenerateAi={() => void handleRegenerateSingleField('investigationQuestions')}
          />
          <textarea
            rows={3}
            value={formState.researchQuestion}
            onChange={(e) => {
              const val = e.target.value;
              setFormState((prev) => ({
                ...prev,
                researchQuestion: val,
                investigationQuestions: parseLinesToArray(val),
              }));
            }}
            placeholder="List your research questions (one per line)..."
            className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>

        {/* Methodology & Population */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <BrainstormingFieldToolbar
              fieldKey="methodology"
              label="Methodology Options"
              originalText={formState.methodology}
              savedTranslations={formState.fieldTranslations?.methodology}
              activeLanguage={activeFieldLanguages.methodology || 'original'}
              translatingField={translatingField}
              openTranslationMenu={openTranslationMenu}
              setOpenTranslationMenu={setOpenTranslationMenu}
              onSelectLanguage={handleSelectFieldLanguage}
              onTranslateField={handleTranslateField}
              showAiRegenerate={canShowAiRegenerate}
              isRegeneratingAi={regeneratingFieldKey === 'methodology'}
              onRegenerateAi={() => void handleRegenerateSingleField('methodology')}
            />
            <textarea
              rows={3}
              value={formState.methodology}
              onChange={(e) => updateField('methodology', e.target.value)}
              placeholder="Proposed study designs, instruments, or analytical methods..."
              className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <BrainstormingFieldToolbar
              fieldKey="population"
              label="Targeted Population / Scope"
              originalText={formState.population}
              savedTranslations={formState.fieldTranslations?.population}
              activeLanguage={activeFieldLanguages.population || 'original'}
              translatingField={translatingField}
              openTranslationMenu={openTranslationMenu}
              setOpenTranslationMenu={setOpenTranslationMenu}
              onSelectLanguage={handleSelectFieldLanguage}
              onTranslateField={handleTranslateField}
              showAiRegenerate={canShowAiRegenerate}
              isRegeneratingAi={regeneratingFieldKey === 'population'}
              onRegenerateAi={() => void handleRegenerateSingleField('population')}
            />
            <FormAutoTextarea
              value={formState.population}
              onChange={(val) => updateField('population', val)}
              placeholder="Subjects, institutions, datasets, or contextual boundaries..."
            />
          </div>
        </div>

        </div>

        {/* Universal Discussion Pillars (3-5 items) */}
        <div
          data-tour="brainstorming-pillars"
          className="space-y-3 pt-2 border-t border-slate-100"
        >
          <BrainstormingFieldToolbar
            fieldKey="discussionPillars"
            label="Discussion Pillars (Sub-Topic Roadmap)"
            originalText={pillarsText}
            savedTranslations={formState.fieldTranslations?.discussionPillars}
            activeLanguage={activeFieldLanguages.discussionPillars || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
            showAiRegenerate={canShowAiRegenerate}
            isRegeneratingAi={regeneratingFieldKey === 'discussionPillars'}
            onRegenerateAi={() => void handleRegenerateSingleField('discussionPillars')}
          />

          {(formState.discussionPillars || []).length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {(formState.discussionPillars || []).map((pillar, pIdx) => (
                <div
                  key={`pillar-${pIdx}`}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-600">
                      Pillar {pIdx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemovePillar(pIdx)}
                      className="min-h-10 px-3 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer transition-colors"
                    >
                      Remove Pillar
                    </button>
                  </div>

                  <input
                    type="text"
                    value={pillar.pillarHeading}
                    onChange={(e) =>
                      handleUpdatePillarHeading(pIdx, e.target.value)
                    }
                    placeholder="Pillar heading..."
                    className="w-full min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-primary focus:outline-none text-base font-normal text-primary placeholder:text-slate-400 placeholder:font-normal"
                  />

                  <div className="space-y-2">
                    {(pillar.keyPoints || []).map((pt, ptIdx) => (
                      <div
                        key={`pt-${pIdx}-${ptIdx}`}
                        className="flex flex-col sm:flex-row items-stretch sm:items-start gap-2"
                      >
                        <textarea
                          rows={2}
                          value={pt}
                          onChange={(e) =>
                            handleUpdatePillarPoint(pIdx, ptIdx, e.target.value)
                          }
                          placeholder="Key analytical point..."
                          className="flex-1 min-w-0 min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white focus:border-primary focus:outline-none text-base font-normal text-slate-700 placeholder:text-slate-400 placeholder:font-normal resize-y leading-relaxed"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemovePillarPoint(pIdx, ptIdx)}
                          className="min-h-11 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-sm font-semibold cursor-pointer shrink-0 transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => handleAddPillarPoint(pIdx)}
                      className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <PlusIcon className="w-4 h-4 shrink-0" />
                      <span>Add Key Point</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-400 italic">
              Discussion pillars are automatically generated for every synthesis scenario to outline your analytical roadmap.
            </p>
          )}

          <div>
            <button
              type="button"
              onClick={handleAddPillar}
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <PlusIcon className="w-4 h-4 shrink-0" />
              <span>Add Discussion Pillar</span>
            </button>
          </div>
        </div>

        {/* Strategic Keywords */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <BrainstormingFieldToolbar
            fieldKey="keywords"
            label="Strategic Keywords"
            originalText={(formState.keywords || []).join(', ')}
            savedTranslations={formState.fieldTranslations?.keywords}
            activeLanguage={activeFieldLanguages.keywords || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
            showAiRegenerate={canShowAiRegenerate}
            isRegeneratingAi={regeneratingFieldKey === 'keywords'}
            onRegenerateAi={() => void handleRegenerateSingleField('keywords')}
          />
          <div className="flex flex-wrap gap-2">
            {(formState.keywords || []).map((kw, idx) => (
              <span
                key={`kw-${idx}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 border border-sky-200 text-sm font-semibold text-primary"
              >
                <span>{kw}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveChip('keywords', idx)}
                  aria-label={`Remove keyword ${kw}`}
                  className="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={newKeywordInput}
              onChange={(e) => setNewKeywordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddChip('keywords', newKeywordInput, () =>
                    setNewKeywordInput('')
                  );
                }
              }}
              placeholder="Add strategic keyword..."
              className="flex-1 min-w-0 min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white focus:border-primary focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal"
            />
            <button
              type="button"
              disabled={!newKeywordInput.trim()}
              onClick={() =>
                handleAddChip('keywords', newKeywordInput, () =>
                  setNewKeywordInput('')
                )
              }
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 transition-colors"
            >
              <PlusIcon className="w-4 h-4 shrink-0" />
              <span>Add Keyword</span>
            </button>
          </div>
        </div>

        {/* Proposed Abstract */}
        <div className="space-y-2.5 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex-1 min-w-0">
              <BrainstormingFieldToolbar
                fieldKey="proposedAbstract"
                label="Proposed Working Abstract"
                originalText={formState.proposedAbstract}
                savedTranslations={formState.fieldTranslations?.proposedAbstract}
                activeLanguage={
                  activeFieldLanguages.proposedAbstract || 'original'
                }
                translatingField={translatingField}
                openTranslationMenu={openTranslationMenu}
                setOpenTranslationMenu={setOpenTranslationMenu}
                onSelectLanguage={handleSelectFieldLanguage}
                onTranslateField={handleTranslateField}
              />
            </div>
            <button
              type="button"
              disabled={isGeneratingAbstract}
              onClick={handleOpenAbstractModal}
              className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-primary text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isGeneratingAbstract ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <SparklesIcon className="w-4 h-4 shrink-0" />
              )}
              <span>
                {isGeneratingAbstract ? 'Generating...' : 'Generate Abstract'}
              </span>
            </button>
          </div>

          <textarea
            rows={4}
            value={formState.proposedAbstract}
            onChange={(e) => updateField('proposedAbstract', e.target.value)}
            placeholder="Draft or AI-generated working abstract synthesizing your rough idea, observed gap, and methodology..."
            className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>
      </div>

      {/* SECTION 3: Literature Recommendations */}
      <OpenAlexExplorerSection
        queries={formState.openalexQueries || []}
        references={formState.recommendedReferences || []}
        isFetchingRefs={isFetchingRefs}
        onUpdateQueries={(next) => updateField('openalexQueries', next)}
        onRunQuery={(idx) => void handleRunSingleOpenAlexQuery(idx)}
        onRunAllQueries={() => void handleRunAllOpenAlex()}
        onToggleSelectRef={handleToggleSelectRef}
        onClearUnselected={handleClearUnselectedRefs}
        savedTranslations={formState.fieldTranslations?.openalexQueries}
        activeLanguage={activeFieldLanguages.openalexQueries || 'original'}
        translatingField={translatingField}
        openTranslationMenu={openTranslationMenu}
        setOpenTranslationMenu={setOpenTranslationMenu}
        onSelectLanguage={handleSelectFieldLanguage}
        onTranslateField={handleTranslateField}
      />

      {/* SECTION 4: Scratchpad & Promote to Research */}
      <div
        data-tour="brainstorming-scratchpad-promote"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 md:p-6 shadow-sm space-y-5"
      >
        <div className="border-b border-slate-100 pb-4">
          <h3 className="text-lg font-bold text-primary">
            4. Scratchpad Notes & Research Promotion
          </h3>
          <p className="text-sm text-slate-500 mt-0.5 leading-relaxed">
            Capture reading notes from literature papers, finalize your Observed Gap above, and promote everything into a Research Project.
          </p>
        </div>

        <div className="space-y-1.5">
          <BrainstormingFieldToolbar
            fieldKey="scratchpadNotes"
            label="Personal Scratchpad Notes"
            originalText={formState.scratchpadNotes || ''}
            savedTranslations={formState.fieldTranslations?.scratchpadNotes}
            activeLanguage={activeFieldLanguages.scratchpadNotes || 'original'}
            translatingField={translatingField}
            openTranslationMenu={openTranslationMenu}
            setOpenTranslationMenu={setOpenTranslationMenu}
            onSelectLanguage={handleSelectFieldLanguage}
            onTranslateField={handleTranslateField}
          />
          <textarea
            rows={4}
            value={formState.scratchpadNotes || ''}
            onChange={(e) => updateField('scratchpadNotes', e.target.value)}
            placeholder="Jot down observations, contradictions across literature papers, or notes for refining your research gap..."
            className="w-full min-w-0 min-h-11 px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
          />
        </div>

        {/* Readiness Summary & Send to Research CTA */}
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-primary">
              Promotion Readiness Summary
            </h4>
            <p className="text-sm text-slate-600 leading-relaxed">
              Discussion Pillars: <span className="font-bold text-primary">{formState.discussionPillars?.length || 0}</span>
              {' · '}
              Selected References: <span className="font-bold text-primary">{selectedRefCount}</span>
              {' · '}
              Observed Gap:{' '}
              <span
                className={`font-bold ${
                  formState.researchGap.trim()
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }`}
              >
                {formState.researchGap.trim()
                  ? 'Defined by User'
                  : 'Pending User Input'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {formState.linkedResearchId && (
              <button
                type="button"
                onClick={() =>
                  navigate(`/research/${formState.linkedResearchId}`)
                }
                className="min-h-11 px-4 py-2.5 rounded-xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                <span>Open Linked Research</span>
              </button>
            )}

            <button
              type="button"
              disabled={isPromoting || isSaving}
              onClick={() => void handlePromoteToResearch()}
              className="min-h-11 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-sm"
            >
              {isPromoting && (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              )}
              <span>{isPromoting ? 'Promoting...' : 'Send to Research'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Language Selection Modal */}
      {langModalMode && (
        <BrainstormingLanguageModal
          mode={langModalMode}
          isOpen={Boolean(langModalMode)}
          selectedLanguage={modalSelectedLanguage}
          onSelectLanguage={setModalSelectedLanguage}
          onClose={() => setLangModalMode(null)}
          onConfirm={() => void handleConfirmLanguageModal(modalSelectedLanguage)}
        />
      )}

      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        isPausedForPrompt={gameLoader.isPausedForPrompt}
        initialGame={gameLoader.preferredGame}
        mode="brainstorming"
        title={gameLoaderTitle}
        statusMessage={gameLoader.statusMessage}
        completeTitle="AI Generation Complete!"
        completeMessage={gameLoaderCompleteMsg}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelAiLoader}
        onClose={gameLoader.closeLoader}
      />

      {/* Sticky Brainstorming Dirty State Bar */}
      {isDirty && (
        <div className="sticky bottom-4 z-40 bg-white border border-primary/20 shadow-xl rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in slide-in-from-bottom duration-200">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <div>
              <p className="text-sm font-bold text-primary">
                Unsaved Brainstorming Changes
              </p>
              <p className="text-xs text-slate-500">
                You have unsaved changes in this session.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <button
              type="button"
              disabled={isSaving}
              onClick={handleDiscardChanges}
              className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold cursor-pointer disabled:opacity-50 transition-colors"
            >
              Discard Changes
            </button>
            <button
              type="button"
              disabled={isSaving}
              onClick={() => void handleSaveClick()}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 transition-colors"
            >
              {isSaving ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <CheckIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{isSaving ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </div>
        </div>
      )}
    </FormPageContainer>
  );
};

export default BrainstormingDetail;
