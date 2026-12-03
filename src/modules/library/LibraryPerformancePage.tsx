import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Award,
  BookOpen,
  FileText,
  Play,
  Sparkles,
  X,
} from 'lucide-react';
import {
  ActiveRecallMode,
  BloomsLevel,
  LibraryItem,
  LibraryLearningSession,
  LibraryLearningState,
  RecallScope,
  WeakSectionPointer,
} from '@logic/types';
import {
  fetchLibraryItemByIdFromSupabase,
} from '@logic/services/LibrarySupabaseService';
import {
  hydrateLibraryExplanationFromStorage,
  hydrateLibraryItemFromStorage,
  isValidS3AssetKey,
} from '@logic/services/unifiedStorageService';
import {
  generateFreeformRecallPromptWithAi,
  generateLearningFlashcardsWithAi,
  generateLearningQuizWithAi,
} from '@logic/services/LibraryLearningAiService';
import {
  loadCollectionLearningOverview,
  loadLearningSessionDetailPayload,
  updateLearningScheduleOrStop,
} from '@logic/services/LibraryLearningService';
import {
  ensureStorageNodesHydrated,
  resolveDocumentSourceForViewer,
} from '@logic/services/s3StorageService';
import {
  computeLearningReadiness,
  computeMasteryXpAndLevel,
  formatLocalDateInput,
  formatUserDate,
  formatUserSafeAiError,
  isoToLocalDateInput,
  localDateInputToReviewIso,
  showXeenapsToast,
} from '@logic/utils';
import { useGameLoaderState } from '@logic/hooks';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { isItemViewerSupported, ViewerKind } from '@logic/utils/viewerSourceUtils';
import { UnifiedDocumentViewer } from '@modules/viewer/UnifiedDocumentViewer';
import { FullscreenGameLoader } from '@ui/components/common/loaders';
import {
  ActiveRecallArena,
  ActiveRecallSessionView,
  LearningAchievementsStrip,
  LearningHeroBanner,
  LearningTrajectoryAndLadder,
} from './components/learning';
import type { ActiveSessionInput } from './components/learning/ActiveRecallSessionView';
import {
  DEMO_PERF_LEARNING_STATE,
  DEMO_PERF_SESSIONS,
  isDemoLibraryId,
} from './libraryDemoFixtures';
import { DEMO_LIBRARY_ITEMS } from './useLibraryTourDemo';
import { createDemoPdfArrayBuffer } from './utils/demoPdfGenerator';

interface LibraryPerformancePageProps {
  items?: LibraryItem[];
}

interface PerformanceRouteState {
  item?: LibraryItem;
  returnPath?: string;
  returnState?: any;
  originSource?: 'library_detail' | 'external_detail' | 'dashboard' | 'header';
  autoStartPretestLang?: string | null;
  startTourId?: string;
  tourReturnRoute?: string;
  tourReopenHubId?: string;
}

const SESSION_MODE_LABELS: Record<ActiveRecallMode, string> = {
  pretest: 'Pre-test',
  quiz: 'Quiz',
  flashcard: 'Flashcard',
  brain_dump: 'Brain Dump',
  feynman: 'Feynman Teach-Back',
};

const HISTORY_FILTERS: { id: 'all' | ActiveRecallMode; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pretest', label: 'Pre-test' },
  { id: 'quiz', label: 'Quiz' },
  { id: 'flashcard', label: 'Flashcard' },
  { id: 'brain_dump', label: 'Brain Dump' },
  { id: 'feynman', label: 'Feynman' },
];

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

export const LibraryPerformancePage: React.FC<LibraryPerformancePageProps> = ({
  items = [],
}) => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const initialRouteState = (location.state as PerformanceRouteState | null) || null;

  // Freeze safe return route context across internal state replacements
  const returnMetaRef = useRef<{
    returnPath?: string;
    returnState?: any;
    originSource?: PerformanceRouteState['originSource'];
  }>({
    returnPath: initialRouteState?.returnPath,
    returnState: initialRouteState?.returnState,
    originSource: initialRouteState?.originSource,
  });

  useEffect(() => {
    const incoming = location.state as PerformanceRouteState | null;
    if (incoming?.returnPath) {
      returnMetaRef.current = {
        returnPath: incoming.returnPath,
        returnState: incoming.returnState,
        originSource: incoming.originSource,
      };
    }
  }, [location.state]);

  const { startTour } = useGuidedTour();
  const isDemoItem = isDemoLibraryId(id);
  const tourAutoStartHandledRef = useRef(false);

  const initialMatchedItem = useMemo(() => {
    if (isDemoItem) {
      return DEMO_LIBRARY_ITEMS[0];
    }
    if (initialRouteState?.item && (!id || initialRouteState.item.id === id)) {
      return initialRouteState.item;
    }
    return id ? items.find((i) => i.id === id) || null : null;
  }, [id, items, initialRouteState, isDemoItem]);

  const [item, setItem] = useState<LibraryItem | null>(initialMatchedItem);
  const [isLoadingItem, setIsLoadingItem] = useState<boolean>(!initialMatchedItem && !isDemoItem);
  const [isHydratingExplanation, setIsHydratingExplanation] = useState<boolean>(false);

  const [learningState, setLearningState] = useState<LibraryLearningState | null>(null);
  const [sessions, setSessions] = useState<LibraryLearningSession[]>([]);
  const [isLoadingOverview, setIsLoadingOverview] = useState<boolean>(true);

  // Active Recall Arena Controls
  const [sessionPurpose, setSessionPurpose] = useState<'mastery' | 'drill'>('mastery');
  const [selectedMode, setSelectedMode] =
    useState<Exclude<ActiveRecallMode, 'pretest'>>('quiz');
  const [quizDifficulty, setQuizDifficulty] = useState<BloomsLevel>(
    BloomsLevel.C2_UNDERSTAND
  );
  const [conceptualDepth, setConceptualDepth] = useState<'core' | 'deep'>('core');
  const [selectedScope, setSelectedScope] = useState<RecallScope>('full');
  const [selectedLanguage, setSelectedLanguage] = useState<string>(
    initialRouteState?.autoStartPretestLang || 'en'
  );
  const [customFocus, setCustomFocus] = useState<string>('');
  const [historyFilter, setHistoryFilter] = useState<'all' | ActiveRecallMode>('all');

  const [isGenerating, setIsGenerating] = useState(false);
  const [generatingLabel, setGeneratingLabel] = useState('');
  const gameLoader = useGameLoaderState('flappy');
  const {
    startLoader: startGameLoader,
    updateStatus: updateGameLoaderStatus,
    markComplete: markGameLoaderComplete,
    cancelLoader: cancelGameLoader,
  } = gameLoader;
  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [activeSessionInput, setActiveSessionInput] =
    useState<ActiveSessionInput | null>(null);
  const [isNewSessionModalOpen, setIsNewSessionModalOpen] = useState(false);

  const [scheduleDateInput, setScheduleDateInput] = useState<string>(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    return formatLocalDateInput(tomorrow);
  });
  const [isSavingSchedule, setIsSavingSchedule] = useState(false);

  // Interactive Viewer state for direct weak-section citation jump
  const [showPdfViewer, setShowPdfViewer] = useState(false);
  const [pdfViewerKind, setPdfViewerKind] = useState<ViewerKind>('pdf');
  const [pdfViewerSource, setPdfViewerSource] = useState<string | ArrayBuffer | null>(null);
  const [pdfViewerTarget, setPdfViewerTarget] = useState<{
    initialPage?: number;
    targetQuote?: string;
    targetTopic?: string;
  } | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const autoStartedPretestRef = useRef<boolean>(false);

  // Auto-start performance guided tour when navigated from Tour Hub
  useEffect(() => {
    const incoming = location.state as PerformanceRouteState | null;
    if (
      incoming?.startTourId === 'library-performance' &&
      !tourAutoStartHandledRef.current
    ) {
      tourAutoStartHandledRef.current = true;
      const tourReturnRoute = incoming.tourReturnRoute;
      const tourReopenHubId = incoming.tourReopenHubId;
      navigate(location.pathname, {
        replace: true,
        state: {
          returnPath: incoming.returnPath,
          returnState: incoming.returnState,
          originSource: incoming.originSource,
        },
      });
      void startTour('library-performance', {
        ...(tourReturnRoute ? { returnRoute: tourReturnRoute } : {}),
        ...(tourReopenHubId ? { reopenHubId: tourReopenHubId } : {}),
      });
    }
  }, [location.state, location.pathname, navigate, startTour]);

  // Listen to Performance tour step preparation
  useEffect(() => {
    const handlePerfTourPrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId) return;

      if (nextStepId === 'library-perf-arena-modal') {
        setActiveSessionInput(null);
        setIsNewSessionModalOpen(true);
      } else {
        setIsNewSessionModalOpen(false);
        setActiveSessionInput(null);
      }
    };

    window.addEventListener('xeenaps-library-perf-tour-prepare', handlePerfTourPrepare);
    return () => {
      window.removeEventListener('xeenaps-library-perf-tour-prepare', handlePerfTourPrepare);
    };
  }, []);

  // Hydrate LibraryItem cleanly (supports direct deep links / page reloads)
  useEffect(() => {
    let cancelled = false;
    if (!id) {
      setIsLoadingItem(false);
      return;
    }

    if (isDemoLibraryId(id)) {
      setItem(DEMO_LIBRARY_ITEMS[0]);
      setIsLoadingItem(false);
      setIsHydratingExplanation(false);
      return;
    }

    const storeMatch =
      (initialRouteState?.item?.id === id ? initialRouteState.item : null) ||
      items.find((i) => i.id === id) ||
      null;

    if (storeMatch) {
      setItem((prev) => {
        if (prev?.id === storeMatch.id && prev._detailHydrated) {
          if (prev._explanationHydrated || !storeMatch._explanationHydrated) {
            return prev;
          }
          return storeMatch;
        }
        return storeMatch;
      });
      setIsLoadingItem(false);
    }

    const needsDetailHydration = !storeMatch || !storeMatch._detailHydrated;
    const needsExplanationHydration =
      !storeMatch ||
      (!storeMatch._explanationHydrated &&
        (isValidS3AssetKey(storeMatch.explanationJsonId) ||
          isValidS3AssetKey(storeMatch.insightJsonId)));

    const hydrateItem = async () => {
      if (!storeMatch) setIsLoadingItem(true);
      setIsHydratingExplanation(true);
      try {
        let resolved: LibraryItem | null = storeMatch;
        if (needsDetailHydration) {
          const fetched = await fetchLibraryItemByIdFromSupabase(id, {
            knownItem: storeMatch || undefined,
          });
          resolved = fetched || storeMatch;
        }
        if (resolved && !resolved._detailHydrated && isValidS3AssetKey(resolved.insightJsonId)) {
          resolved = await hydrateLibraryItemFromStorage(resolved);
        }
        if (
          resolved &&
          !resolved._explanationHydrated &&
          (isValidS3AssetKey(resolved.explanationJsonId) ||
            isValidS3AssetKey(resolved.insightJsonId))
        ) {
          resolved = await hydrateLibraryExplanationFromStorage(resolved);
        }
        if (!cancelled && resolved) {
          setItem(resolved);
        }
      } catch (err) {
        console.warn('[LibraryPerformancePage] Item hydration warning:', err);
      } finally {
        if (!cancelled) {
          setIsLoadingItem(false);
          setIsHydratingExplanation(false);
        }
      }
    };

    if (needsDetailHydration || needsExplanationHydration) {
      void hydrateItem();
    }

    return () => {
      cancelled = true;
    };
  }, [id, items]);

  const refreshLearningOverview = useCallback(async (targetId: string) => {
    if (!targetId) return;
    if (isDemoLibraryId(targetId)) {
      setLearningState(DEMO_PERF_LEARNING_STATE);
      setSessions(DEMO_PERF_SESSIONS);
      setIsLoadingOverview(false);
      return;
    }
    setIsLoadingOverview(true);
    try {
      const { state, sessions: fetchedSessions } =
        await loadCollectionLearningOverview(targetId);
      setLearningState(state);
      setSessions(fetchedSessions);
    } finally {
      setIsLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    void refreshLearningOverview(id);

    const handleLearningUpdated = (e: any) => {
      if (!e?.detail || e.detail === id) {
        void refreshLearningOverview(id);
      }
    };
    window.addEventListener('xeenaps-learning-updated', handleLearningUpdated);
    return () => {
      window.removeEventListener('xeenaps-learning-updated', handleLearningUpdated);
    };
  }, [id, refreshLearningOverview]);

  useEffect(() => {
    if (learningState?.preferredLanguage && !initialRouteState?.autoStartPretestLang) {
      setSelectedLanguage(learningState.preferredLanguage);
    }
    if (learningState?.nextReviewAt) {
      setScheduleDateInput(isoToLocalDateInput(learningState.nextReviewAt));
    }
  }, [
    learningState?.preferredLanguage,
    learningState?.nextReviewAt,
    initialRouteState?.autoStartPretestLang,
  ]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const hasContent = Boolean(item?.extractedJsonId);
  const isPdfSourceAvailable = useMemo(() => {
    if (!item) return false;
    return isItemViewerSupported(item);
  }, [item]);

  const readiness = useMemo(
    () =>
      item
        ? computeLearningReadiness(item)
        : {
            hasOutline: false,
            totalTopics: 0,
            exploredTopics: 0,
            masteredTopics: 0,
            exploredPercent: 0,
            masteredPercent: 0,
            isLowCoverage: false,
          },
    [item]
  );

  const levelInfo = useMemo(
    () => computeMasteryXpAndLevel(learningState, sessions, readiness),
    [learningState, sessions, readiness]
  );

  const filteredSessions = useMemo(() => {
    if (historyFilter === 'all') return sessions;
    return sessions.filter((s) => s.sessionType === historyFilter);
  }, [sessions, historyFilter]);

  const resolveLibraryReturnPath = (): string => {
    const candidate = returnMetaRef.current.returnPath || '';
    if (
      candidate === '/library' ||
      candidate.startsWith('/library?') ||
      candidate === '/favorite' ||
      candidate === '/bookmark'
    ) {
      return candidate;
    }
    return '/library';
  };

  // Safe deterministic back navigation preserving origin route context
  const handleBack = () => {
    const { returnPath, returnState, originSource } = returnMetaRef.current;

    if (originSource === 'dashboard' || originSource === 'header') {
      navigate(returnPath || '/dashboard', {
        state: returnState,
        replace: true,
      });
      return;
    }

    if (originSource === 'external_detail' && item) {
      navigate('/library', {
        state: {
          openItem: item,
          openItemId: item.id,
          fromPath: returnPath,
          fromState: returnState,
        },
        replace: true,
      });
      return;
    }

    if (item) {
      const targetPath = resolveLibraryReturnPath();
      navigate(targetPath, {
        state: {
          ...(returnState && typeof returnState === 'object' ? returnState : {}),
          openItem: item,
          openItemId: item.id,
        },
        replace: true,
      });
      return;
    }

    navigate('/library', { replace: true });
  };

  const handleOpenCollection = (
    detailTab?: 'overview' | 'explanation',
    weakSection?: WeakSectionPointer
  ) => {
    if (!item) {
      navigate('/library', { replace: true });
      return;
    }
    const { returnPath, returnState, originSource } = returnMetaRef.current;
    const targetPath = resolveLibraryReturnPath();

    const preserveExternalOrigin =
      originSource === 'dashboard' || originSource === 'header'
        ? {
            fromPath: returnPath || '/dashboard',
            fromState: returnState,
          }
        : originSource === 'external_detail'
        ? {
            fromPath: returnPath,
            fromState: returnState,
          }
        : returnState && typeof returnState === 'object'
        ? returnState
        : {};

    navigate(targetPath, {
      state: {
        ...preserveExternalOrigin,
        openItem: item,
        openItemId: item.id,
        ...(detailTab ? { openDetailTab: detailTab } : {}),
        ...(weakSection ? { focusWeakSection: weakSection } : {}),
      },
      replace: true,
    });
  };

  const resolveViewerSource = async (): Promise<{
    kind: ViewerKind;
    source: string | ArrayBuffer;
  } | null> => {
    if (!item || !isPdfSourceAvailable) return null;
    if (isDemoLibraryId(item.id)) {
      return { kind: 'pdf', source: createDemoPdfArrayBuffer() };
    }
    await ensureStorageNodesHydrated().catch(() => {});

    const resolved = await resolveDocumentSourceForViewer({
      fileId: item.fileId,
      storageNodeUrl: item.storageNodeUrl,
      url: item.url,
      format: item.format,
    });

    if (!resolved.ok || !resolved.source || !resolved.kind) {
      showXeenapsToast('error', resolved.errorMessage || 'Document source not found.');
      return null;
    }

    return { kind: resolved.kind, source: resolved.source };
  };

  const handleJumpToStudyTarget = async (
    weakSection?: WeakSectionPointer,
    preferPdf?: boolean
  ) => {
    const shouldOpenViewer = Boolean(
      (preferPdf !== undefined ? preferPdf : isPdfSourceAvailable) && isPdfSourceAvailable
    );

    if (shouldOpenViewer) {
      const resolved = await resolveViewerSource();
      if (resolved) {
        setPdfViewerTarget({
          targetTopic: weakSection?.subtopicHeading || weakSection?.moduleTitle,
          targetQuote: weakSection?.targetQuote || weakSection?.reason,
        });
        setPdfViewerKind(resolved.kind);
        setPdfViewerSource(resolved.source);
        setShowPdfViewer(true);
        return;
      }
    }

    handleOpenCollection('explanation', weakSection);
  };

  const handleCancelGeneration = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    cancelGameLoader();
    setIsGenerating(false);
    setGeneratingLabel('');
  };

  const launchPretest = useCallback(
    async (languageCode: string) => {
      if (!item || !item.extractedJsonId) {
        showXeenapsToast('warning', 'Source text has not been extracted for this item yet.');
        return;
      }
      if (isDemoLibraryId(item.id)) {
        showXeenapsToast('info', 'Demo preview: Diagnostic Pre-test completed in this sample record.');
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const label = 'Preparing diagnostic Pre-test...';
      setIsGenerating(true);
      setGeneratingLabel(label);
      startGameLoader(label);
      try {
        const generated = await generateLearningQuizWithAi({
          item,
          mode: 'pretest',
          difficulty: 'diagnostic',
          scope: 'full',
          language: languageCode,
          signal: controller.signal,
        });

        if (controller.signal.aborted) {
          cancelGameLoader();
          return;
        }

        const nextSessionInput: ActiveSessionInput = {
          kind: 'live_quiz',
          mode: 'pretest',
          difficulty: 'diagnostic',
          scope: 'full',
          language: languageCode,
          complexityTier: generated.complexityTier,
          questions: generated.questions,
        };
        markGameLoaderComplete(() => {
          setActiveSessionInput(nextSessionInput);
        });
      } catch (err: any) {
        cancelGameLoader();
        if (err?.name !== 'AbortError') {
          showXeenapsToast('error', formatUserSafeAiError(err));
        }
      } finally {
        setIsGenerating(false);
        setGeneratingLabel('');
      }
    },
    [item, startGameLoader, markGameLoaderComplete, cancelGameLoader]
  );

  // Auto-start Pre-test when redirected directly from FirstOpenPretestModal
  useEffect(() => {
    const autoLang = initialRouteState?.autoStartPretestLang;
    if (
      autoLang &&
      item &&
      item.extractedJsonId &&
      !autoStartedPretestRef.current
    ) {
      autoStartedPretestRef.current = true;
      setSelectedLanguage(autoLang);
      void launchPretest(autoLang);
    }
  }, [initialRouteState?.autoStartPretestLang, item, launchPretest]);

  const handleLaunchActiveRecall = async (
    overrideMode?: Exclude<ActiveRecallMode, 'pretest'>,
    options?: { ignoreCustomFocus?: boolean }
  ) => {
    if (!item || !hasContent || isGenerating) {
      if (!hasContent) {
        showXeenapsToast('warning', 'Extract source content first before starting active recall.');
      }
      return;
    }
    if (isDemoLibraryId(item.id)) {
      showXeenapsToast('info', 'Demo preview: Active Recall generation is simulated safely here.');
      return;
    }

    const modeToRun = overrideMode || selectedMode;
    if (overrideMode) {
      setSelectedMode(overrideMode);
    }

    const effectiveSessionPurpose = sessionPurpose;
    const effectiveScope: RecallScope =
      effectiveSessionPurpose === 'mastery'
        ? 'full'
        : options?.ignoreCustomFocus
        ? 'full'
        : selectedScope === 'explored_only' && readiness.exploredTopics > 0
        ? 'explored_only'
        : 'full';

    const effectiveDifficulty =
      modeToRun === 'quiz' ? quizDifficulty : conceptualDepth;

    const trimmedFocus =
      effectiveSessionPurpose === 'mastery' || options?.ignoreCustomFocus
        ? undefined
        : customFocus.trim() || undefined;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsGenerating(true);
    const initialLabel =
      modeToRun === 'quiz'
        ? 'Generating adaptive Quiz...'
        : modeToRun === 'flashcard'
        ? 'Creating Flashcard deck...'
        : modeToRun === 'brain_dump'
        ? 'Preparing Brain Dump prompt...'
        : 'Preparing Feynman Teach-Back prompt...';
    setGeneratingLabel(initialLabel);
    startGameLoader(initialLabel);

    try {
      if (modeToRun === 'quiz') {
        updateGameLoaderStatus('Generating adaptive Quiz...');
        const res = await generateLearningQuizWithAi({
          item,
          mode: 'quiz',
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          customFocus: trimmedFocus,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          cancelGameLoader();
          return;
        }
        const nextSessionInput: ActiveSessionInput = {
          kind: 'live_quiz',
          mode: 'quiz',
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          complexityTier: res.complexityTier,
          customFocus: trimmedFocus,
          sessionPurpose: effectiveSessionPurpose,
          questions: res.questions,
        };
        markGameLoaderComplete(() => {
          setActiveSessionInput(nextSessionInput);
        });
      } else if (modeToRun === 'flashcard') {
        updateGameLoaderStatus('Creating Flashcard deck...');
        const res = await generateLearningFlashcardsWithAi({
          item,
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          customFocus: trimmedFocus,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          cancelGameLoader();
          return;
        }
        const nextSessionInput: ActiveSessionInput = {
          kind: 'live_flashcard',
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          complexityTier: res.complexityTier,
          customFocus: trimmedFocus,
          sessionPurpose: effectiveSessionPurpose,
          flashcards: res.flashcards,
        };
        markGameLoaderComplete(() => {
          setActiveSessionInput(nextSessionInput);
        });
      } else {
        updateGameLoaderStatus(
          modeToRun === 'brain_dump'
            ? 'Preparing Brain Dump prompt...'
            : 'Preparing Feynman Teach-Back prompt...'
        );
        const res = await generateFreeformRecallPromptWithAi({
          item,
          mode: modeToRun,
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          customFocus: trimmedFocus,
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          cancelGameLoader();
          return;
        }
        const nextSessionInput: ActiveSessionInput = {
          kind: 'live_freeform',
          mode: modeToRun,
          difficulty: effectiveDifficulty,
          scope: effectiveScope,
          language: selectedLanguage,
          complexityTier: res.complexityTier,
          customFocus: trimmedFocus,
          sessionPurpose: effectiveSessionPurpose,
          promptText: res.promptText,
          guidingFocus: res.guidingFocus,
        };
        markGameLoaderComplete(() => {
          setActiveSessionInput(nextSessionInput);
        });
      }
    } catch (err: any) {
      cancelGameLoader();
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', formatUserSafeAiError(err));
      }
    } finally {
      setIsGenerating(false);
      setGeneratingLabel('');
    }
  };

  const handleInspectSession = async (session: LibraryLearningSession) => {
    if (isDemoLibraryId(session.libraryId)) {
      showXeenapsToast('info', `Demo preview: ${SESSION_MODE_LABELS[session.sessionType]} (${session.score}%) feedback summary shown.`);
      return;
    }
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
        session: { ...session, sessionPayload: payload },
        payload,
      });
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setLoadingSessionId(null);
    }
  };

  const handleInspectSessionById = (sessionId: string) => {
    const target = sessions.find((s) => s.id === sessionId);
    if (target) {
      void handleInspectSession(target);
    }
  };

  const handleInspectPretest = () => {
    const pretestSession =
      sessions.find((s) => s.id === learningState?.pretestSessionId) ||
      sessions.find((s) => s.sessionType === 'pretest');
    if (pretestSession) {
      void handleInspectSession(pretestSession);
    } else {
      showXeenapsToast('info', 'Pre-test record is still syncing.');
    }
  };

  const handleSaveSchedule = async (
    action: 'reschedule' | 'complete',
    overrideDate?: string
  ) => {
    if (!item || !learningState || isSavingSchedule) return;
    if (isDemoLibraryId(item.id)) {
      const nextIso = action === 'reschedule' ? localDateInputToReviewIso(overrideDate || scheduleDateInput) : null;
      setLearningState((prev) =>
        prev
          ? {
              ...prev,
              nextReviewAt: nextIso,
              courseStatus: action === 'complete' ? 'completed' : prev.courseStatus,
            }
          : prev
      );
      showXeenapsToast('info', 'Demo preview: Spaced repetition schedule updated locally.');
      return;
    }
    setIsSavingSchedule(true);
    try {
      const nextReviewAtIso =
        action === 'reschedule'
          ? localDateInputToReviewIso(overrideDate || scheduleDateInput)
          : null;
      const updated = await updateLearningScheduleOrStop({
        libraryId: item.id,
        existingState: learningState,
        action,
        nextReviewAtIso,
      });
      setLearningState(updated);
      showXeenapsToast(
        'success',
        action === 'complete'
          ? 'Spaced repetition completed for this material.'
          : `Next review scheduled for ${formatUserDate(nextReviewAtIso)}.`
      );
    } catch (err: any) {
      showXeenapsToast('error', formatUserSafeAiError(err));
    } finally {
      setIsSavingSchedule(false);
    }
  };

  if (isLoadingItem && !item) {
    return (
      <div className="max-w-6xl mx-auto py-8 space-y-4">
        <div className="h-12 rounded-2xl bg-slate-100 animate-pulse" />
        <div className="h-44 rounded-2xl bg-slate-100 animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 h-64 rounded-2xl bg-slate-100 animate-pulse" />
          <div className="lg:col-span-5 h-64 rounded-2xl bg-slate-100 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="max-w-4xl mx-auto py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center space-y-3">
          <h2 className="text-base font-bold text-primary">
            Collection Not Found
          </h2>
          <p className="text-xs text-slate-500">
            This library record could not be loaded or may have been deleted.
          </p>
          <button
            type="button"
            onClick={() => navigate('/library', { replace: true })}
            className="px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Library</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-5 pb-12">
      {/* Generating State or Active / Review Session Workspace */}
      {isGenerating ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <button
              type="button"
              onClick={handleCancelGeneration}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Cancel &amp; Return</span>
            </button>
            <p className="text-xs font-semibold text-slate-500 truncate max-w-md">
              {item.title}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white py-16 flex flex-col items-center justify-center text-center space-y-3">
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
        </div>
      ) : activeSessionInput ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>
              <div className="min-w-0">
                <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                  Learning Performance
                </h1>
                <p className="text-xs text-slate-500 truncate">{item.title}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleOpenCollection()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white border border-primary shadow-sm text-xs font-bold transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Open Collection</span>
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 md:p-6">
            <ActiveRecallSessionView
              item={item}
              existingState={learningState}
              input={activeSessionInput}
              isPdfSourceAvailable={isPdfSourceAvailable}
              onBackToOverview={() => setActiveSessionInput(null)}
              onSessionSaved={(nextState, savedSession) => {
                setLearningState(nextState);
                setSessions((prev) => [
                  savedSession,
                  ...prev.filter((s) => s.id !== savedSession.id),
                ]);
              }}
              onStateUpdated={(nextState) => {
                setLearningState(nextState);
              }}
              onJumpToStudyTarget={handleJumpToStudyTarget}
            />
          </div>
        </div>
      ) : (
        <>
          {/* 1. Hero Banner: Gauge, XP Level, Streak & Quick Actions */}
          <LearningHeroBanner
            item={item}
            learningState={learningState}
            levelInfo={levelInfo}
            hasContent={hasContent}
            onBack={handleBack}
            onOpenCollection={() => handleOpenCollection()}
            onTakePretest={() => launchPretest(selectedLanguage)}
            onInspectPretest={handleInspectPretest}
            onQuickStartQuiz={() =>
              handleLaunchActiveRecall('quiz', { ignoreCustomFocus: true })
            }
            isLoadingSession={Boolean(loadingSessionId)}
          />

          {/* 2. Score Trajectory Chart + Spaced Repetition Ladder */}
          <div data-tour="library-perf-trajectory">
            <LearningTrajectoryAndLadder
              learningState={learningState}
              sessions={sessions}
              scheduleDateInput={scheduleDateInput}
              onChangeScheduleDate={setScheduleDateInput}
              onSaveSchedule={handleSaveSchedule}
              isSavingSchedule={isSavingSchedule}
              onInspectSessionById={handleInspectSessionById}
              onTakePretest={() => launchPretest(selectedLanguage)}
              hasContent={hasContent}
            />
          </div>

          {/* 3. Priority Weak Sections to Revisit (Simple Amber/Yellow Card) */}
          {learningState?.latestWeakSections &&
            learningState.latestWeakSections.length > 0 && (
              <section
                data-tour="library-perf-weak"
                className="rounded-2xl border border-amber-300 bg-amber-50 p-4 md:p-5 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-amber-950">
                    Priority Sections to Revisit
                  </h2>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-xs font-bold tabular-nums">
                    {learningState.latestWeakSections.length} area(s)
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {learningState.latestWeakSections.map((w, idx) => {
                    const heading = formatWeakHeading(w, item.title);
                    return (
                      <div
                        key={idx}
                        className="rounded-xl border border-amber-200 bg-white p-4 flex flex-col justify-between gap-3 shadow-xs"
                      >
                        <div className="space-y-1.5">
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

                        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2.5 border-t border-slate-100">
                          {isPdfSourceAvailable && (
                            <button
                              type="button"
                              onClick={() => handleJumpToStudyTarget(w, true)}
                              className="px-3 py-1.5 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Open in Viewer</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleJumpToStudyTarget(w, false)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-primary hover:text-white hover:border-primary text-xs font-bold text-primary transition-colors cursor-pointer"
                          >
                            <span>Open Explanation</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

          {/* 4. Interactive Milestones & Reading Mastery */}
          <div data-tour="library-perf-achievements">
            <LearningAchievementsStrip
              learningState={learningState}
              sessions={sessions}
              readiness={readiness}
              onOpenExplanationOutline={() => handleOpenCollection('explanation')}
            />
          </div>

          {/* 5. Filterable Session History with New Session Trigger */}
          <section
            data-tour="library-perf-history"
            className="rounded-2xl border border-slate-200 bg-white p-4 md:p-5 space-y-3"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-primary shrink-0" />
                <h2 className="text-sm font-bold text-primary tabular-nums">
                  Session History ({filteredSessions.length})
                </h2>
                {isLoadingOverview && (
                  <span className="text-xs text-slate-400">Syncing...</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* User Request 7: Prominent New Session button */}
                <button
                  type="button"
                  onClick={() => setIsNewSessionModalOpen(true)}
                  disabled={!hasContent}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors cursor-pointer shadow-sm disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  <span>New Session</span>
                </button>

                <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100">
                  {HISTORY_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setHistoryFilter(f.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        historyFilter === f.id
                          ? 'bg-white text-primary shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-8 text-center space-y-1.5">
                <Award className="w-5 h-5 text-slate-300 mx-auto" />
                <p className="text-xs font-medium text-slate-500">
                  {sessions.length === 0
                    ? 'No Pre-test or Active Recall sessions recorded yet.'
                    : 'No sessions recorded for this mode filter.'}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200 overflow-hidden divide-y divide-slate-100">
                {filteredSessions.map((s) => {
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
                          {s.sessionPurpose === 'drill' && (
                            <span className="text-sky-700 font-semibold">· Focused</span>
                          )}
                          {s.questionCount > 0 && (
                            <span className="text-slate-400 tabular-nums">
                              ({s.correctCount}/{s.questionCount})
                            </span>
                          )}
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600">{s.difficulty}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500 uppercase">{s.language}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-400 tabular-nums">
                            {formatUserDate(s.completedAt)}
                          </span>
                        </div>
                        {s.customFocus && (
                          <p className="text-xs text-primary font-medium truncate">
                            Focus: {s.customFocus}
                          </p>
                        )}
                        {s.summaryFeedback && (
                          <p className="text-xs text-slate-600 leading-relaxed">
                            {s.summaryFeedback}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <span className={`text-sm font-bold tabular-nums ${scoreColor}`}>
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
          </section>
        </>
      )}

      {/* User Request 7: Active Recall Arena Modal Dialog */}
      {isNewSessionModalOpen && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 md:p-4 bg-slate-900/60 backdrop-blur-xs">
            <div
              data-tour="library-perf-arena-modal"
              className="relative w-full max-w-4xl max-h-[92vh] flex flex-col bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            >
              <div className="flex items-center justify-between p-4 md:p-6 pb-3 border-b border-slate-200 bg-white sticky top-0 z-25 shrink-0">
                <div>
                  <h2 className="text-base font-extrabold text-primary">
                    Start New Active Recall Session
                  </h2>
                  <p className="text-xs text-slate-500">
                    Choose mode, difficulty level, language, and material scope
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNewSessionModalOpen(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                  aria-label="Close session setup"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 md:p-6 overflow-y-auto flex-1 space-y-4">
                <ActiveRecallArena
                  sessions={sessions}
                  readiness={readiness}
                  isHydratingExplanation={isHydratingExplanation}
                  hasContent={hasContent}
                  sessionPurpose={sessionPurpose}
                  onSelectSessionPurpose={setSessionPurpose}
                  selectedMode={selectedMode}
                  onSelectMode={setSelectedMode}
                  selectedLanguage={selectedLanguage}
                  onSelectLanguage={setSelectedLanguage}
                  quizDifficulty={quizDifficulty}
                  onSelectQuizDifficulty={setQuizDifficulty}
                  conceptualDepth={conceptualDepth}
                  onSelectConceptualDepth={setConceptualDepth}
                  selectedScope={sessionPurpose === 'mastery' ? 'full' : selectedScope}
                  onSelectScope={setSelectedScope}
                  customFocus={sessionPurpose === 'mastery' ? '' : customFocus}
                  onChangeCustomFocus={setCustomFocus}
                  onLaunch={() => {
                    setIsNewSessionModalOpen(false);
                    handleLaunchActiveRecall();
                  }}
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Fullscreen Game AI Loader during generation */}
      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        isPausedForPrompt={gameLoader.isPausedForPrompt}
        initialGame={gameLoader.preferredGame}
        mode="questions"
        title={generatingLabel || 'Preparing Active Recall Session...'}
        statusMessage={gameLoader.statusMessage || generatingLabel || null}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelGeneration}
        onClose={gameLoader.closeLoader}
      />

      {showPdfViewer && typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 xeenaps-pdf-overlay overflow-hidden">
            <UnifiedDocumentViewer
              kind={pdfViewerKind}
              source={pdfViewerSource || item.url || ''}
              title={item.title}
              libraryId={item.id}
              initialPage={pdfViewerTarget?.initialPage}
              targetQuote={pdfViewerTarget?.targetQuote}
              targetTopic={pdfViewerTarget?.targetTopic}
              onClose={() => {
                setShowPdfViewer(false);
                setPdfViewerTarget(null);
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
};

export default LibraryPerformancePage;
