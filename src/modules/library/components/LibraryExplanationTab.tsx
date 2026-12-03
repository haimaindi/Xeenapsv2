import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  SparklesIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  InformationCircleIcon,
  BookOpenIcon,
  PencilSquareIcon,
  PlusIcon,
  TrashIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  LibraryItem,
  ExplanationInsightData,
  ExplanationLearningModule,
  ExplanationPostTestQuestion,
  ExplanationTriage,
  ExplanationTriageLabel,
  ExplanationTermItem,
  WeakSectionPointer,
} from '@logic/types';
import { SUPPORTED_LANGUAGES as EXPLANATION_LANGUAGES } from '@logic/constants';
import { AcademicRichText } from '@ui/components/common/AcademicRichText';
import { showXeenapsConfirm } from '@logic/utils/swalUtils';
import { SectionTranslateButton } from './SectionTranslateButton';
import {
  ExplanationLanguageModal,
  ExplanationLanguageModalMode,
} from './ExplanationLanguageModal';
import { ExplanationRichTextEditor } from './ExplanationRichTextEditor';
import {
  LearningProgressGamification,
  LearningCapsuleUnit,
} from './LearningProgressGamification';
import {
  SubchapterPostTestModal,
  PostTestModalMode,
} from './SubchapterPostTestModal';
import { useGameLoaderState } from '@logic/hooks';
import {
  FullscreenGameLoader,
  GameLoaderMode,
} from '@ui/components/common/loaders';
import {
  TRIAGE_COLOR_OPTIONS,
  getTriageLabelClasses,
  isTriageColorDark,
  resolveTriageLabels,
} from './triageLabelColors';
import { ExplanationTabSkeleton } from './LibraryDetailSkeletons';

interface LibraryExplanationTabProps {
  currentItem: LibraryItem;
  isGeneratingInsights: boolean;
  isFetchingStoredInsights: boolean;
  translatingSection: string | null;
  openTranslationMenu: string | null;
  setOpenTranslationMenu: (v: string | null) => void;
  sectionViewLanguages: Record<string, string>;
  onSelectSectionLanguage: (section: string, langCode: string) => void;
  editingSection: string | null;
  setEditingSection: (section: string | null) => void;
  onSaveEditedSection: (section: string, payload: any) => Promise<void>;
  onWarnActiveEdit: () => void;
  handleGenerateInsights: (provider?: string, language?: string) => Promise<void>;
  isGeneratingOutline?: boolean;
  handleGenerateOutline?: (provider?: string, language?: string) => Promise<void>;
  handleTranslateSection: (section: string, langCode: string) => Promise<void>;
  handleTextSelection: (sectionName: string) => void;
  handleContainerMouseOver: (e: React.MouseEvent) => void;
  handleContainerMouseOut: (e: React.MouseEvent) => void;
  handleContainerClick: (e: React.MouseEvent) => void;
  onOpenContentManager: () => void;
  handleExplainSubchapter?: (chapterIndex: number, subchapterIndex: number, provider?: string, language?: string) => Promise<void>;
  handleExplainChapter?: (chapterIndex: number, provider?: string, language?: string) => Promise<void>;
  handleToggleSubchapterMastery?: (chapterIndex: number, subchapterIndex: number, forceMastered?: boolean) => Promise<void>;
  loadingSubchapterKey?: string | null;
  loadingChapterIndex?: number | null;
  aiGenerationOutcome?: {
    nonce: number;
    status: 'success' | 'error' | 'cancelled';
  } | null;
  onCancelAiGeneration?: () => void;
  focusedWeakSection?: (WeakSectionPointer & { nonce?: number }) | null;
  onClearFocusedWeakSection?: () => void;
  tourDemoStepId?: string | null;
}

export const LibraryExplanationTab: React.FC<LibraryExplanationTabProps> = ({
  currentItem,
  isGeneratingInsights,
  isGeneratingOutline = false,
  isFetchingStoredInsights,
  translatingSection,
  openTranslationMenu,
  setOpenTranslationMenu,
  sectionViewLanguages,
  onSelectSectionLanguage,
  editingSection,
  setEditingSection,
  onSaveEditedSection,
  onWarnActiveEdit,
  handleGenerateInsights,
  handleGenerateOutline,
  handleTranslateSection,
  onOpenContentManager,
  handleExplainSubchapter,
  handleExplainChapter,
  handleToggleSubchapterMastery,
  loadingSubchapterKey,
  loadingChapterIndex,
  aiGenerationOutcome,
  onCancelAiGeneration,
  focusedWeakSection,
  onClearFocusedWeakSection,
  tourDemoStepId = null,
}) => {
  const isGeneratingSubchapter = Boolean(loadingSubchapterKey);
  const isGeneratingChapter = typeof loadingChapterIndex === 'number';
  const isGeneratingAi =
    isGeneratingInsights ||
    isGeneratingOutline ||
    isGeneratingSubchapter ||
    isGeneratingChapter;
  const isFetchingStoredSkeleton = Boolean(isFetchingStoredInsights && !isGeneratingAi);
  const isAnyLoading = isGeneratingAi || isFetchingStoredSkeleton;
  const loaderMode: GameLoaderMode = isGeneratingSubchapter || isGeneratingChapter
    ? 'subchapter'
    : isGeneratingOutline
    ? 'outline'
    : 'insights';
  const hasExtractedDoc = Boolean(currentItem.extractedJsonId);

  const gameLoader = useGameLoaderState('flappy');
  const {
    startLoader: startGameLoader,
    markComplete: markGameLoaderComplete,
    cancelLoader: cancelGameLoader,
  } = gameLoader;
  const prevGeneratingAiRef = useRef(false);
  const activeLoaderModeRef = useRef<GameLoaderMode>(loaderMode);

  if (isGeneratingAi) {
    activeLoaderModeRef.current = loaderMode;
  }

  useEffect(() => {
    const wasGenerating = prevGeneratingAiRef.current;
    prevGeneratingAiRef.current = isGeneratingAi;

    if (isGeneratingAi && !wasGenerating) {
      activeLoaderModeRef.current = loaderMode;
      startGameLoader();
    } else if (!isGeneratingAi && wasGenerating) {
      if (aiGenerationOutcome?.status === 'success') {
        markGameLoaderComplete();
      } else {
        cancelGameLoader();
      }
    }
  }, [
    isGeneratingAi,
    loaderMode,
    aiGenerationOutcome,
    startGameLoader,
    markGameLoaderComplete,
    cancelGameLoader,
  ]);

  // Language Selection Modal State (Explanation is Gemini-only)
  const [isAiModalOpen, setIsAiModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ExplanationLanguageModalMode>('generate');
  const [pendingTarget, setPendingTarget] = useState<{ chapterIndex: number; subchapterIndex?: number } | null>(null);
  const [selectedLanguage, setSelectedLanguage] = useState<string>(() => {
    return localStorage.getItem('xeenaps_preferred_explanation_language') || 'en';
  });

  // Accordion Expand/Collapse States (Semua tertutup saat tab Explanation dibuka)
  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>(() => {
    if (tourDemoStepId === 'library-learning-explanation-insights') {
      return { structure: true, critical: true, terminology: true };
    }
    if (
      tourDemoStepId === 'library-learning-explanation-modules' ||
      tourDemoStepId === 'library-learning-posttest-modal'
    ) {
      return { 'module-0': true, 'sub-0-0': true };
    }
    return {};
  });

  // Inline Edit Mode State
  const [editDraft, setEditDraft] = useState<any>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const editBaselineRef = useRef<string>('');

  // Ephemeral Sub-Topic Post-Test Quiz Modal State
  const [quizModalState, setQuizModalState] = useState<{
    chapterIndex: number;
    subchapterIndex: number;
    mode: PostTestModalMode;
  } | null>(() =>
    tourDemoStepId === 'library-learning-posttest-modal'
      ? { chapterIndex: 0, subchapterIndex: 0, mode: 'choice' }
      : null
  );

  useEffect(() => {
    const applyDemoStepState = (stepId?: string | null) => {
      if (stepId === 'library-learning-explanation-insights') {
        setOpenAccordions({ structure: true, critical: true, terminology: true });
        setQuizModalState(null);
      } else if (stepId === 'library-learning-explanation-modules') {
        setOpenAccordions({ 'module-0': true, 'sub-0-0': true });
        setQuizModalState(null);
      } else if (stepId === 'library-learning-posttest-modal') {
        setOpenAccordions({ 'module-0': true, 'sub-0-0': true });
        setQuizModalState({ chapterIndex: 0, subchapterIndex: 0, mode: 'choice' });
      } else if (stepId !== undefined && !stepId?.startsWith('library-learning-')) {
        setQuizModalState(null);
      }
    };

    applyDemoStepState(tourDemoStepId);

    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId) return;
      applyDemoStepState(nextStepId);
    };

    window.addEventListener('xeenaps-library-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-library-tour-prepare', handlePrepare);
  }, [tourDemoStepId]);

  const toggleAccordion = (key: string) => {
    if (tourDemoStepId) return;
    if (editingSection) {
      onWarnActiveEdit();
      return;
    }
    setOpenAccordions((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const handleOpenAiModal = (
    mode: ExplanationLanguageModalMode = 'generate',
    target: { chapterIndex: number; subchapterIndex?: number } | null = null
  ) => {
    if (editingSection) {
      onWarnActiveEdit();
      return;
    }
    setModalMode(mode);
    setPendingTarget(target);
    setIsAiModalOpen(true);
  };

  const handleConfirmGenerate = () => {
    localStorage.setItem('xeenaps_preferred_explanation_language', selectedLanguage);
    setIsAiModalOpen(false);
    if (modalMode === 'preferences') {
      setPendingTarget(null);
      return;
    }
    if (
      (modalMode === 'chapter' || modalMode === 'chapter_reexplain') &&
      pendingTarget &&
      typeof pendingTarget.chapterIndex === 'number' &&
      handleExplainChapter
    ) {
      const { chapterIndex } = pendingTarget;
      setPendingTarget(null);
      handleExplainChapter(chapterIndex, 'GEMINI', selectedLanguage);
      return;
    }
    if (
      (modalMode === 'subchapter' || modalMode === 'subchapter_reexplain') &&
      pendingTarget &&
      typeof pendingTarget.subchapterIndex === 'number' &&
      handleExplainSubchapter
    ) {
      const { chapterIndex, subchapterIndex } = pendingTarget;
      setPendingTarget(null);
      handleExplainSubchapter(chapterIndex, subchapterIndex, 'GEMINI', selectedLanguage);
      return;
    }
    if (modalMode === 'outline' || modalMode === 'outline_recreate') {
      setPendingTarget(null);
      if (handleGenerateOutline) {
        handleGenerateOutline('GEMINI', selectedLanguage);
      }
      return;
    }
    setPendingTarget(null);
    handleGenerateInsights('GEMINI', selectedLanguage);
  };

  const startEditSection = (sectionKey: string, initialDraft: any) => {
    if (editingSection && editingSection !== sectionKey) {
      onWarnActiveEdit();
      return;
    }
    const cloned = JSON.parse(JSON.stringify(initialDraft));
    editBaselineRef.current = JSON.stringify(cloned);
    setEditDraft(cloned);
    setEditingSection(sectionKey);
  };

  const handleCancelEdit = async () => {
    if (isSavingEdit) return;
    const isDirty = JSON.stringify(editDraft) !== editBaselineRef.current;
    if (isDirty) {
      const res = await showXeenapsConfirm(
        'Discard Unsaved Changes?',
        'Your edits in this section have not been saved yet.',
        'Discard'
      );
      if (!res.isConfirmed) return;
    }
    setEditingSection(null);
    setEditDraft(null);
    editBaselineRef.current = '';
  };

  const handleSaveEdit = async () => {
    if (!editingSection || isSavingEdit) return;
    setIsSavingEdit(true);
    try {
      let sanitizedPayload = editDraft;
      if (editingSection === 'triage' && editDraft && Array.isArray(editDraft.labels)) {
        sanitizedPayload = {
          ...editDraft,
          labels: editDraft.labels.filter(
            (lbl: ExplanationTriageLabel) =>
              String(lbl?.text || '').replace(/<[^>]*>/g, '').trim().length > 0
          ),
        };
      }
      await onSaveEditedSection(editingSection, sanitizedPayload);
      setEditDraft(null);
      editBaselineRef.current = '';
    } finally {
      setIsSavingEdit(false);
    }
  };

  const renderEditModeBar = (hasSavedTranslations: boolean) => (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-xs font-semibold text-primary">
          Editing Original Content
        </span>
        {hasSavedTranslations && (
          <span className="text-xs text-amber-700 font-medium">
            Saving edits will clear outdated translations for this section.
          </span>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={isSavingEdit}
          onClick={handleCancelEdit}
          className="min-h-10 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-xs sm:text-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <XMarkIcon className="w-4 h-4 shrink-0" />
          <span>Cancel</span>
        </button>
        <button
          type="button"
          disabled={isSavingEdit}
          onClick={handleSaveEdit}
          className="min-h-10 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {isSavingEdit ? (
            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <CheckIcon className="w-4 h-4 shrink-0" />
          )}
          <span>{isSavingEdit ? 'Saving...' : 'Save'}</span>
        </button>
      </div>
    </div>
  );

  // Resolve Insight Data from item
  const insight: ExplanationInsightData | undefined =
    currentItem.explanationInsight ||
    currentItem.supportingReferences?.explanationInsight;

  const hasInsight = Boolean(insight || currentItem.summary);

  const formatModuleTitle = (rawTitle: string): string => {
    return (rawTitle || '').replace(/^(?:Bab|Chapter)\s*\d+\s*[:\-–—.]\s*/i, '').trim();
  };

  // Synthesize learning modules from either learningModules array or legacy fields
  const learningModules: ExplanationLearningModule[] = React.useMemo(() => {
    if (insight?.learningModules && insight.learningModules.length > 0) {
      return insight.learningModules;
    }

    const fallbackList: ExplanationLearningModule[] = [];
    if (insight?.scaffolding) {
      if (insight.scaffolding.level1Foundation) {
        fallbackList.push({
          moduleNumber: 1,
          title: 'Conceptual Foundation & Key Definitions',
          content: insight.scaffolding.level1Foundation,
          coreTakeaways: [],
        });
      }
      if (insight.scaffolding.level2Mechanism) {
        fallbackList.push({
          moduleNumber: 2,
          title: 'Core Mechanism & Operational Workflow',
          content: insight.scaffolding.level2Mechanism,
          coreTakeaways: [],
        });
      }
      if (insight.scaffolding.level3Synthesis) {
        fallbackList.push({
          moduleNumber: 3,
          title: 'Paradigm Synthesis & Advanced Implications',
          content: insight.scaffolding.level3Synthesis,
          coreTakeaways: [],
        });
      }
    } else if (insight?.chunking && insight.chunking.length > 0) {
      insight.chunking.forEach((ch, idx) => {
        fallbackList.push({
          moduleNumber: idx + 1,
          title: ch.title || `Core Topic ${idx + 1}`,
          content: ch.keyConcept || '',
          coreTakeaways: ch.takeaway ? [ch.takeaway] : [],
        });
      });
    }

    return fallbackList;
  }, [insight]);

  // Resolve target module / subtopic when jumping from Learning Performance or Active Recall Results
  const resolvedFocusTarget = useMemo(() => {
    if (!focusedWeakSection || learningModules.length === 0) {
      return null;
    }

    const normalizeText = (raw?: string): string =>
      (raw || '')
        .replace(/<[^>]*>/g, ' ')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const tokenize = (raw?: string): string[] =>
      normalizeText(raw)
        .split(' ')
        .filter((t) => t.length >= 3);

    const scoreMatch = (query?: string, candidate?: string): number => {
      const nq = normalizeText(query);
      const nc = normalizeText(candidate);
      if (!nq || !nc) return 0;
      if (nq === nc) return 100;
      if (nc.includes(nq) || nq.includes(nc)) return 60;
      const qTokens = tokenize(nq);
      const cTokenSet = new Set(tokenize(nc));
      if (qTokens.length === 0 || cTokenSet.size === 0) return 0;
      let overlap = 0;
      for (const t of qTokens) {
        if (cTokenSet.has(t)) overlap += 1;
      }
      return Math.round((overlap / Math.max(1, qTokens.length)) * 50);
    };

    let matchedModuleIdx: number | null = null;
    if (
      typeof focusedWeakSection.moduleIndex === 'number' &&
      focusedWeakSection.moduleIndex >= 0 &&
      focusedWeakSection.moduleIndex < learningModules.length
    ) {
      matchedModuleIdx = focusedWeakSection.moduleIndex;
    }

    let matchedSubIdx: number | null = null;
    const modQuery = `${focusedWeakSection.moduleTitle || ''} ${focusedWeakSection.subtopicHeading || ''}`;
    const subQuery = focusedWeakSection.subtopicHeading || focusedWeakSection.moduleTitle || '';

    // 1. Check subtopic index directly if parent module index is valid
    if (
      matchedModuleIdx !== null &&
      typeof focusedWeakSection.subtopicIndex === 'number' &&
      focusedWeakSection.subtopicIndex >= 0 &&
      focusedWeakSection.subtopicIndex <
        (learningModules[matchedModuleIdx].subsections?.length || 0)
    ) {
      matchedSubIdx = focusedWeakSection.subtopicIndex;
    }

    // 2. If not resolved by explicit index, search best matching subtopic across all modules
    if (matchedSubIdx === null) {
      let bestSubScore = 0;
      let bestPair: { m: number; s: number } | null = null;

      learningModules.forEach((mod, mIdx) => {
        const modTitleScore = scoreMatch(focusedWeakSection.moduleTitle, mod.title);
        (mod.subsections || []).forEach((sub, sIdx) => {
          const sScore =
            scoreMatch(subQuery, sub.heading) * 2 +
            scoreMatch(focusedWeakSection.reason, sub.heading) +
            Math.round(modTitleScore * 0.4);
          if (sScore > bestSubScore) {
            bestSubScore = sScore;
            bestPair = { m: mIdx, s: sIdx };
          }
        });
      });

      if (bestPair !== null && bestSubScore >= 18) {
        matchedModuleIdx = (bestPair as { m: number; s: number }).m;
        matchedSubIdx = (bestPair as { m: number; s: number }).s;
      }
    }

    // 3. If still no module matched, find best matching chapter title
    if (matchedModuleIdx === null) {
      let bestModScore = 0;
      learningModules.forEach((mod, mIdx) => {
        const score =
          scoreMatch(modQuery, mod.title) +
          scoreMatch(focusedWeakSection.reason, mod.title);
        if (score > bestModScore) {
          bestModScore = score;
          matchedModuleIdx = mIdx;
        }
      });
      if (bestModScore < 12) {
        matchedModuleIdx = null;
      }
    }

    if (matchedModuleIdx === null) {
      return null;
    }

    return {
      moduleIndex: matchedModuleIdx,
      subtopicIndex: matchedSubIdx,
    };
  }, [focusedWeakSection, learningModules]);

  useEffect(() => {
    if (!focusedWeakSection) return;

    if (resolvedFocusTarget) {
      setOpenAccordions((prev) => {
        const next: Record<string, boolean> = {
          ...prev,
          [`module-${resolvedFocusTarget.moduleIndex}`]: true,
        };
        if (resolvedFocusTarget.subtopicIndex !== null) {
          next[
            `sub-${resolvedFocusTarget.moduleIndex}-${resolvedFocusTarget.subtopicIndex}`
          ] = true;
        }
        return next;
      });
    }

    const timer = window.setTimeout(() => {
      const targetEl =
        document.querySelector('[data-study-focus-active="true"]') ||
        document.querySelector('[data-study-focus-fallback="true"]');
      if (targetEl instanceof HTMLElement) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [focusedWeakSection, resolvedFocusTarget]);

  const renderStudyFocusBanner = (headingOverride?: string) => {
    if (!focusedWeakSection) return null;
    const itemTitleNorm = (currentItem.title || '').trim().toLowerCase();
    const cleanMod = (focusedWeakSection.moduleTitle || '').trim();
    const cleanSub = (focusedWeakSection.subtopicHeading || '').trim();
    const fallbackTitle =
      headingOverride ||
      cleanSub ||
      (cleanMod && cleanMod.toLowerCase() !== itemTitleNorm
        ? cleanMod
        : 'Recommended Concept Focus');

    return (
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800">
            <ExclamationCircleIcon className="w-4 h-4 shrink-0 text-amber-600" />
            <span>Study Focus · {fallbackTitle}</span>
          </div>
          {focusedWeakSection.reason && (
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed text-justify break-words">
              {focusedWeakSection.reason}
            </p>
          )}
        </div>
        {onClearFocusedWeakSection && (
          <button
            type="button"
            onClick={onClearFocusedWeakSection}
            className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-xs sm:text-sm font-semibold text-amber-800 hover:bg-amber-100/60 shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        )}
      </div>
    );
  };

  // Gamified Learning Path Progress Metrics & Segmented Capsule Units
  const learningProgress = React.useMemo(() => {
    let totalUnits = 0;
    let exploredUnits = 0;
    let masteredUnits = 0;
    const units: LearningCapsuleUnit[] = [];

    learningModules.forEach((mod, mIdx) => {
      if (mod.subsections && mod.subsections.length > 0) {
        mod.subsections.forEach((sub, sIdx) => {
          totalUnits += 1;
          const isExplained = Boolean(sub.narrative && sub.narrative.trim().length > 20);
          const isMastered = Boolean(sub.isMastered);
          if (isExplained) exploredUnits += 1;
          if (isMastered) masteredUnits += 1;
          units.push({
            id: `${mIdx}-${sIdx}`,
            label: sub.heading.replace(/<[^>]*>/g, '').trim() || `Topic ${mIdx + 1}.${sIdx + 1}`,
            isExplained,
            isMastered,
          });
        });
      } else {
        totalUnits += 1;
        const isExplained = Boolean(mod.content && mod.content.trim().length > 20);
        const isMastered = Boolean(mod.isMastered);
        if (isExplained) exploredUnits += 1;
        if (isMastered) masteredUnits += 1;
        units.push({
          id: `${mIdx}`,
          label: mod.title.replace(/<[^>]*>/g, '').trim() || `Chapter ${mIdx + 1}`,
          isExplained,
          isMastered,
        });
      }
    });

    const progressPercent =
      totalUnits > 0
        ? Math.round(((exploredUnits * 0.5 + masteredUnits * 0.5) / totalUnits) * 100)
        : 0;
    const exploredPercent = totalUnits > 0 ? Math.round((exploredUnits / totalUnits) * 100) : 0;

    return {
      totalUnits,
      exploredUnits,
      masteredUnits,
      progressPercent,
      exploredPercent,
      units,
    };
  }, [learningModules]);

  const activeLanguageName =
    EXPLANATION_LANGUAGES.find((l) => l.code === selectedLanguage)?.name ||
    selectedLanguage.toUpperCase();

  // Per-section display resolution (Original vs Active Saved Translation)
  const triageSavedCodes = Object.keys(insight?.sectionTranslations?.triage || {});
  const triageActiveLang = sectionViewLanguages['triage'] || 'original';
  const displayedTriage: ExplanationTriage | undefined =
    (triageActiveLang !== 'original' && insight?.sectionTranslations?.triage?.[triageActiveLang]) ||
    insight?.triage;

  const execSavedCodes = Object.keys(insight?.sectionTranslations?.executiveSummary || {});
  const execActiveLang = sectionViewLanguages['executiveSummary'] || 'original';
  const execTranslated =
    execActiveLang !== 'original'
      ? insight?.sectionTranslations?.executiveSummary?.[execActiveLang]
      : undefined;
  const displayedImrad = execTranslated?.imrad || insight?.imrad;
  const displayedCoreSynthesis = execTranslated?.coreSynthesis || insight?.coreSynthesis;
  const displayedLegacySummary = execTranslated?.rawExecutiveSummary || currentItem.summary;

  const critSavedCodes = Object.keys(insight?.sectionTranslations?.criticalEvaluation || {});
  const critActiveLang = sectionViewLanguages['criticalEvaluation'] || 'original';
  const displayedAppraisal =
    (critActiveLang !== 'original' &&
      insight?.sectionTranslations?.criticalEvaluation?.[critActiveLang]) ||
    insight?.criticalAppraisal;

  const termSavedCodes = Object.keys(insight?.sectionTranslations?.terminology || {});
  const termActiveLang = sectionViewLanguages['terminology'] || 'original';
  const displayedTerminology: ExplanationTermItem[] | undefined =
    (termActiveLang !== 'original' &&
      insight?.sectionTranslations?.terminology?.[termActiveLang]) ||
    insight?.terminologyDecoder;

  if (isFetchingStoredSkeleton) {
    return <ExplanationTabSkeleton />;
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-sans pb-12">
      {/* Compact Reexplain Action Bar (only shown once insight exists) */}
      {!isAnyLoading && hasInsight && (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => handleOpenAiModal('regenerate')}
            disabled={isAnyLoading}
            className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            <SparklesIcon className="w-4 h-4 shrink-0" />
            <span>Reexplain</span>
          </button>
        </div>
      )}

      {/* 2. Notice if document has no extracted fulltext */}
      {!hasExtractedDoc && !hasInsight && (
        <div className="p-4 sm:p-5 bg-amber-50 border border-amber-200 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0 flex-1">
            <h4 className="text-xs sm:text-sm font-bold text-amber-900 flex items-center gap-1.5">
              <InformationCircleIcon className="w-4 h-4 text-amber-700 shrink-0" />
              Document Content Not Extracted
            </h4>
            <p className="text-xs sm:text-sm text-amber-700 leading-relaxed text-justify break-words">
              To generate an accurate and detailed IMRAD cognitive analysis, ensure the PDF document has been uploaded and extracted via the Extracted Content button.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenContentManager}
            className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors shrink-0 cursor-pointer"
          >
            Extracted Content
          </button>
        </div>
      )}

      {/* 3. Empty State (Belum ada insight) */}
      {!isAnyLoading && !hasInsight && (
        <div className="bg-white p-8 sm:p-10 rounded-2xl border border-slate-200 shadow-sm text-center space-y-4">
          <DocumentTextIcon className="w-12 h-12 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-primary tracking-tight">
              No Explanation Available
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto leading-relaxed font-medium">
              Click the button below to deconstruct the document essence into a structured explanation.
            </p>
          </div>
          <button
            type="button"
            disabled={!hasExtractedDoc}
            onClick={() => {
              if (!hasExtractedDoc) return;
              handleOpenAiModal('generate');
            }}
            className="min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <SparklesIcon className="w-4 h-4 shrink-0" />
            <span>Explain Now</span>
          </button>
        </div>
      )}

      {/* 4. Main Content: Streamlined Triage + Accordions Architecture */}
      {!isAnyLoading && hasInsight && (
        <div className="space-y-4">
          <div data-tour="library-explanation-insights" className="space-y-4">
          {/* LAYER 0: Quick Digest */}
          {insight?.triage && displayedTriage && (
            <section
              data-active-edit-panel={editingSection === 'triage' ? 'true' : undefined}
              className={`bg-white rounded-2xl border shadow-sm p-5 sm:p-6 space-y-3 ${
                editingSection === 'triage'
                  ? 'border-primary ring-2 ring-primary/15'
                  : 'border-slate-200'
              }`}
            >
              {editingSection === 'triage' && editDraft ? (
                <div className="space-y-4">
                  {renderEditModeBar(triageSavedCodes.length > 0)}

                  {/* Dynamic Colored Labels Editor */}
                  <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-bold uppercase tracking-wider text-primary">
                        Labels
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setEditDraft({
                            ...editDraft,
                            labels: [
                              ...(editDraft.labels || []),
                              { text: '', bgColor: 'primary' },
                            ],
                          })
                        }
                        className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-primary hover:border-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <PlusIcon className="w-4 h-4 shrink-0" />
                        <span>Add Label</span>
                      </button>
                    </div>

                    {(!editDraft.labels || editDraft.labels.length === 0) ? (
                      <p className="text-xs text-slate-500 italic">No labels yet.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {editDraft.labels.map((lbl: ExplanationTriageLabel, lIdx: number) => {
                          const activeColor = lbl.bgColor || 'primary';
                          return (
                            <div
                              key={lIdx}
                              className="p-3 rounded-xl bg-white border border-slate-200 space-y-2.5"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="text-xs font-medium text-slate-500 mr-1">
                                    Color:
                                  </span>
                                  {TRIAGE_COLOR_OPTIONS.map((opt) => {
                                    const isSelectedColor = activeColor === opt.id;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                          const nextLabels = [...editDraft.labels];
                                          nextLabels[lIdx] = { ...lbl, bgColor: opt.id };
                                          setEditDraft({ ...editDraft, labels: nextLabels });
                                        }}
                                        className={`w-4 h-4 rounded-full border transition-transform hover:scale-110 cursor-pointer ${
                                          opt.swatchClass
                                        } ${
                                          isSelectedColor ? 'ring-2 ring-offset-1 ring-primary' : ''
                                        }`}
                                        title={opt.label}
                                        aria-label={opt.label}
                                      />
                                    );
                                  })}
                                  <span
                                    className={`ml-1 px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getTriageLabelClasses(
                                      activeColor
                                    )}`}
                                  >
                                    {lbl.text?.replace(/<[^>]*>/g, '').trim() || 'Preview'}
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextLabels = editDraft.labels.filter(
                                      (_: any, i: number) => i !== lIdx
                                    );
                                    setEditDraft({ ...editDraft, labels: nextLabels });
                                  }}
                                  className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                                >
                                  <TrashIcon className="w-4 h-4 shrink-0" />
                                  <span>Remove</span>
                                </button>
                              </div>

                              <ExplanationRichTextEditor
                                compact
                                value={lbl.text || ''}
                                onChange={(val) => {
                                  const nextLabels = [...editDraft.labels];
                                  nextLabels[lIdx] = { ...lbl, text: val };
                                  setEditDraft({ ...editDraft, labels: nextLabels });
                                }}
                                placeholder="Enter label text..."
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-primary block">
                      Core Takeaway
                    </label>
                    <ExplanationRichTextEditor
                      heightClass="h-28 resize-y"
                      value={editDraft.coreTakeaway || ''}
                      onChange={(val) => setEditDraft({ ...editDraft, coreTakeaway: val })}
                      placeholder="Core takeaway..."
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-primary block">
                        Relevance
                      </label>
                      <ExplanationRichTextEditor
                        heightClass="h-28 resize-y"
                        value={editDraft.relevanceNote || ''}
                        onChange={(val) => setEditDraft({ ...editDraft, relevanceNote: val })}
                        placeholder="Relevance note..."
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-amber-900 block">
                        Key Validity Boundary
                      </label>
                      <ExplanationRichTextEditor
                        heightClass="h-28 resize-y"
                        value={editDraft.mainLimitation || ''}
                        onChange={(val) => setEditDraft({ ...editDraft, mainLimitation: val })}
                        placeholder="Main limitation..."
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-primary mr-1">
                        Quick Digest
                      </h3>
                      {resolveTriageLabels(displayedTriage).map((lbl, lIdx) => (
                        <span
                          key={lIdx}
                          className={`px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${getTriageLabelClasses(
                            lbl.bgColor
                          )}`}
                        >
                          <AcademicRichText
                            inline
                            content={lbl.text}
                            variant={isTriageColorDark(lbl.bgColor) ? 'dark' : 'light'}
                          />
                        </span>
                      ))}
                    </div>

                    <SectionTranslateButton
                      sectionKey="triage"
                      activeLanguage={triageActiveLang}
                      savedLanguageCodes={triageSavedCodes}
                      onSelectLanguage={onSelectSectionLanguage}
                      translatingSection={translatingSection}
                      openTranslationMenu={openTranslationMenu}
                      setOpenTranslationMenu={setOpenTranslationMenu}
                      onTranslate={handleTranslateSection}
                      onEdit={() =>
                        startEditSection('triage', {
                          coreTakeaway: insight.triage?.coreTakeaway || '',
                          labels: resolveTriageLabels(insight.triage),
                          mainLimitation: insight.triage?.mainLimitation || '',
                          relevanceNote: insight.triage?.relevanceNote || '',
                        })
                      }
                    />
                  </div>

                  <div className="text-xs sm:text-sm text-slate-800 leading-relaxed text-justify break-words">
                    <AcademicRichText content={displayedTriage.coreTakeaway} variant="light" />
                  </div>

                  {(displayedTriage.relevanceNote || displayedTriage.mainLimitation) && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      {displayedTriage.relevanceNote && (
                        <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-100 space-y-1">
                          <span className="text-xs font-bold text-primary block">
                            Relevance
                          </span>
                          <div className="text-xs sm:text-sm text-slate-700 leading-relaxed text-justify break-words">
                            <AcademicRichText content={displayedTriage.relevanceNote} variant="light" />
                          </div>
                        </div>
                      )}
                      {displayedTriage.mainLimitation && (
                        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                          <span className="text-xs font-bold text-amber-900 block">
                            Key Validity Boundary
                          </span>
                          <div className="text-xs sm:text-sm text-amber-950 leading-relaxed text-justify break-words">
                            <AcademicRichText content={displayedTriage.mainLimitation} variant="light" />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* ACCORDION 1: EXECUTIVE SUMMARY */}
          <div
            data-active-edit-panel={editingSection === 'executiveSummary' ? 'true' : undefined}
            className={`bg-white rounded-2xl border shadow-sm transition-colors ${
              editingSection === 'executiveSummary'
                ? 'border-primary ring-2 ring-primary/15'
                : 'border-slate-200'
            } ${openAccordions.structure ? 'overflow-visible' : 'overflow-hidden'}`}
          >
            <button
              type="button"
              onClick={() => toggleAccordion('structure')}
              className={`w-full p-4 sm:p-6 text-left flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors cursor-pointer ${
                openAccordions.structure ? 'rounded-t-2xl' : 'rounded-2xl'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-primary uppercase tracking-wide">
                  EXECUTIVE SUMMARY
                </h3>
              </div>
              <div className="text-primary p-1 rounded-lg shrink-0">
                {openAccordions.structure ? (
                  <ChevronUpIcon className="w-5 h-5 stroke-2" />
                ) : (
                  <ChevronDownIcon className="w-5 h-5 stroke-2" />
                )}
              </div>
            </button>

            {openAccordions.structure && (
              <div className="px-4 sm:px-6 pb-6 pt-3 border-t border-slate-100 space-y-4 animate-in fade-in duration-200">
                {editingSection === 'executiveSummary' && editDraft ? (
                  <div className="space-y-4">
                    {renderEditModeBar(execSavedCodes.length > 0)}

                    {editDraft.imrad ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-primary block">
                            Introduction — Background & Problem Statement
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-40 resize-y"
                            value={editDraft.imrad.introduction || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                imrad: { ...editDraft.imrad, introduction: val },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-indigo-950 block">
                            Methods — Methodology & Design
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-40 resize-y"
                            value={editDraft.imrad.methods || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                imrad: { ...editDraft.imrad, methods: val },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-emerald-950 block">
                            Results — Key Empirical Findings
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-40 resize-y"
                            value={editDraft.imrad.results || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                imrad: { ...editDraft.imrad, results: val },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-purple-950 block">
                            Discussion — Interpretation & Implications
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-40 resize-y"
                            value={editDraft.imrad.discussion || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                imrad: { ...editDraft.imrad, discussion: val },
                              })
                            }
                          />
                        </div>
                      </div>
                    ) : editDraft.coreSynthesis ? (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-primary block">
                            Background & Context
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-36 resize-y"
                            value={editDraft.coreSynthesis.background || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                coreSynthesis: { ...editDraft.coreSynthesis, background: val },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-indigo-950 block">
                            Central Arguments & Primary Propositions
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-36 resize-y"
                            value={editDraft.coreSynthesis.coreArguments || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                coreSynthesis: { ...editDraft.coreSynthesis, coreArguments: val },
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-emerald-950 block">
                            Final Synthesis & Conclusion
                          </label>
                          <ExplanationRichTextEditor
                            heightClass="h-36 resize-y"
                            value={editDraft.coreSynthesis.conclusion || ''}
                            onChange={(val) =>
                              setEditDraft({
                                ...editDraft,
                                coreSynthesis: { ...editDraft.coreSynthesis, conclusion: val },
                              })
                            }
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <label className="text-xs font-bold text-primary block">
                          Executive Summary Content
                        </label>
                        <ExplanationRichTextEditor
                          heightClass="h-48 resize-y"
                          value={editDraft.rawExecutiveSummary || ''}
                          onChange={(val) =>
                            setEditDraft({ ...editDraft, rawExecutiveSummary: val })
                          }
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="flex justify-end">
                      <SectionTranslateButton
                        sectionKey="executiveSummary"
                        activeLanguage={execActiveLang}
                        savedLanguageCodes={execSavedCodes}
                        onSelectLanguage={onSelectSectionLanguage}
                        translatingSection={translatingSection}
                        openTranslationMenu={openTranslationMenu}
                        setOpenTranslationMenu={setOpenTranslationMenu}
                        onTranslate={handleTranslateSection}
                        onEdit={() =>
                          startEditSection('executiveSummary', {
                            imrad: insight?.imrad,
                            coreSynthesis: insight?.coreSynthesis,
                            rawExecutiveSummary: insight?.rawExecutiveSummary || currentItem.summary || '',
                          })
                        }
                      />
                    </div>

                    {displayedImrad ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-xl bg-sky-50/60 border border-sky-100 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-primary text-white">
                              Introduction
                            </span>
                            <h4 className="text-xs font-bold text-primary">Background & Problem Statement</h4>
                          </div>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedImrad.introduction} variant="light" />
                          </div>
                        </div>

                        <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-indigo-700 text-white">
                              Methods
                            </span>
                            <h4 className="text-xs font-bold text-indigo-950">Methodology & Design</h4>
                          </div>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedImrad.methods} variant="light" />
                          </div>
                        </div>

                        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-700 text-white">
                              Results
                            </span>
                            <h4 className="text-xs font-bold text-emerald-950">Key Empirical Findings</h4>
                          </div>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedImrad.results} variant="light" />
                          </div>
                        </div>

                        <div className="p-4 rounded-xl bg-purple-50/60 border border-purple-100 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-purple-700 text-white">
                              Discussion
                            </span>
                            <h4 className="text-xs font-bold text-purple-950">Interpretation & Implications</h4>
                          </div>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedImrad.discussion} variant="light" />
                          </div>
                        </div>
                      </div>
                    ) : displayedCoreSynthesis ? (
                      <div className="space-y-4">
                        <div className="p-4 rounded-xl bg-sky-50/60 border border-sky-100 space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-primary">
                            Background & Context
                          </h4>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedCoreSynthesis.background} variant="light" />
                          </div>
                        </div>

                        <div className="p-4 rounded-xl bg-indigo-50/60 border border-indigo-100 space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-950">
                            Central Arguments & Primary Propositions
                          </h4>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedCoreSynthesis.coreArguments} variant="light" />
                          </div>
                        </div>

                        <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100 space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-950">
                            Final Synthesis & Conclusion
                          </h4>
                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                            <AcademicRichText content={displayedCoreSynthesis.conclusion} variant="light" />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                        <AcademicRichText content={displayedLegacySummary || ''} variant="light" />
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* ACCORDION 2: Critical Evaluation */}
          <div
            data-active-edit-panel={editingSection === 'criticalEvaluation' ? 'true' : undefined}
            className={`bg-white rounded-2xl border shadow-sm transition-colors ${
              editingSection === 'criticalEvaluation'
                ? 'border-primary ring-2 ring-primary/15'
                : 'border-slate-200'
            } ${openAccordions.critical ? 'overflow-visible' : 'overflow-hidden'}`}
          >
            <button
              type="button"
              onClick={() => toggleAccordion('critical')}
              className={`w-full p-4 sm:p-6 text-left flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors cursor-pointer ${
                openAccordions.critical ? 'rounded-t-2xl' : 'rounded-2xl'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <h3 className="text-xs sm:text-sm font-bold text-primary uppercase tracking-wide">
                  Critical Evaluation
                </h3>
              </div>
              <div className="text-primary p-1 rounded-lg shrink-0">
                {openAccordions.critical ? (
                  <ChevronUpIcon className="w-5 h-5 stroke-2" />
                ) : (
                  <ChevronDownIcon className="w-5 h-5 stroke-2" />
                )}
              </div>
            </button>

            {openAccordions.critical && (
              <div className="px-4 sm:px-6 pb-6 pt-3 border-t border-slate-100 space-y-3 animate-in fade-in duration-200">
                {editingSection === 'criticalEvaluation' && editDraft ? (
                  <div className="space-y-4">
                    {renderEditModeBar(critSavedCodes.length > 0)}

                    {(
                      [
                        { key: 'strengths', label: 'Strengths', panelClass: 'bg-emerald-50/50 border-emerald-200 text-emerald-900' },
                        { key: 'weaknesses', label: 'Weaknesses', panelClass: 'bg-rose-50/50 border-rose-200 text-rose-900' },
                        { key: 'limitations', label: 'Research Limitations', panelClass: 'bg-amber-50/50 border-amber-200 text-amber-900' },
                      ] as const
                    ).map((group) => {
                      const items: string[] = editDraft[group.key] || [];
                      return (
                        <div key={group.key} className={`p-4 rounded-xl border space-y-3 ${group.panelClass}`}>
                          <div className="flex items-center justify-between gap-2">
                            <h4 className="text-xs font-bold uppercase tracking-wider">
                              {group.label}
                            </h4>
                            <button
                              type="button"
                              onClick={() =>
                                setEditDraft({
                                  ...editDraft,
                                  [group.key]: [...items, ''],
                                })
                              }
                              className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-primary hover:border-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PlusIcon className="w-4 h-4 shrink-0" />
                              <span>Add Item</span>
                            </button>
                          </div>
                          {items.length === 0 ? (
                            <p className="text-xs text-slate-500 italic">No items yet.</p>
                          ) : (
                            <div className="space-y-2.5">
                              {items.map((pt, idx) => (
                                <div key={idx} className="flex flex-col sm:flex-row sm:items-start gap-2">
                                  <div className="flex-1 min-w-0">
                                    <ExplanationRichTextEditor
                                      compact
                                      value={pt}
                                      onChange={(val) => {
                                        const nextList = [...items];
                                        nextList[idx] = val;
                                        setEditDraft({ ...editDraft, [group.key]: nextList });
                                      }}
                                      placeholder={`Enter ${group.label.toLowerCase()} note...`}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextList = items.filter((_, i) => i !== idx);
                                      setEditDraft({ ...editDraft, [group.key]: nextList });
                                    }}
                                    className="min-h-10 px-3 py-2 rounded-xl bg-white border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                                  >
                                    <TrashIcon className="w-4 h-4 shrink-0" />
                                    <span>Remove</span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    <div className="flex justify-end">
                      <SectionTranslateButton
                        sectionKey="criticalEvaluation"
                        activeLanguage={critActiveLang}
                        savedLanguageCodes={critSavedCodes}
                        onSelectLanguage={onSelectSectionLanguage}
                        translatingSection={translatingSection}
                        openTranslationMenu={openTranslationMenu}
                        setOpenTranslationMenu={setOpenTranslationMenu}
                        onTranslate={handleTranslateSection}
                        onEdit={() =>
                          startEditSection(
                            'criticalEvaluation',
                            insight?.criticalAppraisal || {
                              strengths: [],
                              weaknesses: [],
                              limitations: [],
                            }
                          )
                        }
                      />
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {/* Strengths */}
                      <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100 space-y-3">
                        <div className="flex items-center gap-2">
                          <CheckCircleIcon className="w-4 h-4 text-emerald-700 shrink-0" />
                          <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                            Strengths
                          </h4>
                        </div>
                        {displayedAppraisal?.strengths?.length ? (
                          <ul className="space-y-2 list-none">
                            {displayedAppraisal.strengths.map((pt, i) => (
                              <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-slate-800 font-normal leading-relaxed">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0 mt-2" />
                                <div className="flex-1 min-w-0 text-justify break-words">
                                  <AcademicRichText content={pt} variant="light" />
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-emerald-800 italic">No strengths notes recorded.</p>
                        )}
                      </div>

                      {/* Weaknesses */}
                      <div className="p-4 rounded-xl bg-rose-50/60 border border-rose-100 space-y-3">
                        <div className="flex items-center gap-2">
                          <ExclamationCircleIcon className="w-4 h-4 text-rose-700 shrink-0" />
                          <h4 className="text-xs font-bold uppercase tracking-wider text-rose-900">
                            Weaknesses
                          </h4>
                        </div>
                        {displayedAppraisal?.weaknesses?.length ? (
                          <ul className="space-y-2 list-none">
                            {displayedAppraisal.weaknesses.map((pt, i) => (
                              <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-slate-800 font-normal leading-relaxed">
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0 mt-2" />
                                <div className="flex-1 min-w-0 text-justify break-words">
                                  <AcademicRichText content={pt} variant="light" />
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-rose-800 italic">No weaknesses notes recorded.</p>
                        )}
                      </div>

                      {/* Limitations */}
                      <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-100 space-y-3">
                        <div className="flex items-center gap-2">
                          <InformationCircleIcon className="w-4 h-4 text-amber-700 shrink-0" />
                          <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900">
                            Research Limitations
                          </h4>
                        </div>
                        {displayedAppraisal?.limitations?.length ? (
                          <ul className="space-y-2 list-none">
                            {displayedAppraisal.limitations.map((pt, i) => (
                              <li key={i} className="flex items-start gap-2 text-xs sm:text-sm text-slate-800 font-normal leading-relaxed">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0 mt-2" />
                                <div className="flex-1 min-w-0 text-justify break-words">
                                  <AcademicRichText content={pt} variant="light" />
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="text-xs text-amber-800 italic">No research limitations notes recorded.</p>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ACCORDION 3 (OPTIONAL): KEY TERMS & CONCEPTS */}
          {insight?.terminologyDecoder && insight.terminologyDecoder.length > 0 && displayedTerminology && (
            <div
              data-active-edit-panel={editingSection === 'terminology' ? 'true' : undefined}
              className={`bg-white rounded-2xl border shadow-sm transition-colors ${
                editingSection === 'terminology'
                  ? 'border-primary ring-2 ring-primary/15'
                  : 'border-slate-200'
              } ${openAccordions.terminology ? 'overflow-visible' : 'overflow-hidden'}`}
            >
              <button
                type="button"
                onClick={() => toggleAccordion('terminology')}
                className={`w-full p-4 sm:p-6 text-left flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors cursor-pointer ${
                  openAccordions.terminology ? 'rounded-t-2xl' : 'rounded-2xl'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <h3 className="text-xs sm:text-sm font-bold text-primary uppercase tracking-wide">
                    Key Terms & Concepts
                  </h3>
                </div>
                <div className="text-primary p-1 rounded-lg shrink-0">
                  {openAccordions.terminology ? (
                    <ChevronUpIcon className="w-5 h-5 stroke-2" />
                  ) : (
                    <ChevronDownIcon className="w-5 h-5 stroke-2" />
                  )}
                </div>
              </button>

              {openAccordions.terminology && (
                <div className="px-4 sm:px-6 pb-6 pt-3 border-t border-slate-100 space-y-3 animate-in fade-in duration-200">
                  {editingSection === 'terminology' && Array.isArray(editDraft) ? (
                    <div className="space-y-4">
                      {renderEditModeBar(termSavedCodes.length > 0)}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setEditDraft([
                              ...editDraft,
                              { term: '', plainMeaning: '', contextInPaper: '' },
                            ])
                          }
                          className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-primary hover:border-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <PlusIcon className="w-4 h-4 shrink-0" />
                          <span>Add Term</span>
                        </button>
                      </div>
                      <div className="space-y-3">
                        {editDraft.map((item: ExplanationTermItem, tIdx: number) => (
                          <div key={tIdx} className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-primary">
                                Term #{tIdx + 1}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditDraft(editDraft.filter((_: any, i: number) => i !== tIdx))
                                }
                                className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <TrashIcon className="w-4 h-4 shrink-0" />
                                <span>Remove</span>
                              </button>
                            </div>
                            <div className="space-y-1">
                              <label className="text-xs font-semibold text-slate-600 block">
                                Term Title
                              </label>
                              <ExplanationRichTextEditor
                                compact
                                value={item.term || ''}
                                onChange={(val) => {
                                  const next = [...editDraft];
                                  next[tIdx] = { ...item, term: val };
                                  setEditDraft(next);
                                }}
                              />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-600 block">
                                  Plain Meaning
                                </label>
                                <ExplanationRichTextEditor
                                  heightClass="h-24 resize-y"
                                  value={item.plainMeaning || ''}
                                  onChange={(val) => {
                                    const next = [...editDraft];
                                    next[tIdx] = { ...item, plainMeaning: val };
                                    setEditDraft(next);
                                  }}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-xs font-semibold text-slate-600 block">
                                  Context in Paper
                                </label>
                                <ExplanationRichTextEditor
                                  heightClass="h-24 resize-y"
                                  value={item.contextInPaper || ''}
                                  onChange={(val) => {
                                    const next = [...editDraft];
                                    next[tIdx] = { ...item, contextInPaper: val };
                                    setEditDraft(next);
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-end">
                        <SectionTranslateButton
                          sectionKey="terminology"
                          activeLanguage={termActiveLang}
                          savedLanguageCodes={termSavedCodes}
                          onSelectLanguage={onSelectSectionLanguage}
                          translatingSection={translatingSection}
                          openTranslationMenu={openTranslationMenu}
                          setOpenTranslationMenu={setOpenTranslationMenu}
                          onTranslate={handleTranslateSection}
                          onEdit={() => startEditSection('terminology', insight.terminologyDecoder || [])}
                        />
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {displayedTerminology.map((item, tIdx) => (
                          <div key={tIdx} className="p-4 rounded-xl bg-slate-50/80 border border-slate-200 space-y-1.5">
                            <h4 className="text-xs sm:text-sm font-bold text-primary">
                              <AcademicRichText inline content={item.term} variant="light" />
                            </h4>
                            {item.plainMeaning && (
                              <div className="text-xs sm:text-sm text-slate-800 leading-relaxed text-justify break-words">
                                <AcademicRichText content={item.plainMeaning} variant="light" />
                              </div>
                            )}
                            {item.contextInPaper && (
                              <div className="text-xs sm:text-sm text-slate-600 leading-relaxed pt-1 border-t border-slate-200/70 text-justify break-words">
                                <AcademicRichText content={item.contextInPaper} variant="light" />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
          </div>

          {/* SECTION DIVIDER: SUMMARY MODE -> DEEP LEARNING SECTION */}
          <div className="pt-2 flex items-center gap-3">
            <div className="flex-1 border-t border-slate-200" />
            <span className="px-3 py-1 rounded-xl bg-sky-50 border border-sky-200 text-xs font-semibold text-primary">
              Deep Learning Section
            </span>
            <div className="flex-1 border-t border-slate-200" />
          </div>

          {focusedWeakSection && !resolvedFocusTarget && (
            <div data-study-focus-fallback="true">
              {renderStudyFocusBanner()}
            </div>
          )}

          {/* STAGE 1B: EMPTY STATE WHEN OUTLINE NOT CREATED YET */}
          {learningModules.length === 0 && handleGenerateOutline && (
            <div className="bg-white p-6 sm:p-8 rounded-2xl border border-dashed border-slate-300 shadow-sm text-center space-y-3">
              <BookOpenIcon className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-sm font-bold text-primary tracking-tight">
                  Interactive Chapter & Sub-Topic Outline
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto leading-relaxed font-medium">
                  Generate a structured chapter and sub-topic roadmap anchored to the full document to unlock deep explanations and mastery checks.
                </p>
              </div>
              <button
                type="button"
                disabled={isAnyLoading}
                onClick={() => handleOpenAiModal('outline')}
                className="min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <SparklesIcon className="w-4 h-4 shrink-0" />
                <span>Create Learning Outline</span>
              </button>
            </div>
          )}

          {/* RECREATE OUTLINE BAR (SHOWN ONCE OUTLINE EXISTS) */}
          <div data-tour="library-explanation-modules" className="space-y-4">
          {learningModules.length > 0 && handleGenerateOutline && (
            <div className="flex items-center justify-end">
              <button
                type="button"
                disabled={isAnyLoading}
                onClick={() => handleOpenAiModal('outline_recreate')}
                className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 bg-white hover:bg-sky-50 text-primary border border-slate-200 hover:border-primary text-sm font-bold rounded-xl shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                <ArrowPathIcon className="w-4 h-4 shrink-0" />
                <span>Recreate Outline</span>
              </button>
            </div>
          )}

          {/* GAMIFIED LEARNING PATH PROGRESS (WHEEL + SEGMENTED CAPSULES) */}
          {learningModules.length > 0 && learningProgress.totalUnits > 0 && (
            <LearningProgressGamification
              units={learningProgress.units}
              totalUnits={learningProgress.totalUnits}
              exploredUnits={learningProgress.exploredUnits}
              masteredUnits={learningProgress.masteredUnits}
              progressPercent={learningProgress.progressPercent}
              exploredPercent={learningProgress.exploredPercent}
              activeLanguageName={activeLanguageName}
              onOpenLanguageModal={() => handleOpenAiModal('preferences')}
            />
          )}

          {/* CHAPTER ACCORDIONS (DYNAMIC LEARNING MODULES) */}
          {learningModules.map((mod, idx) => {
            const accordionKey = `module-${idx}`;
            const chapterSectionKey = `chapter-${idx}`;
            const isOpen = Boolean(openAccordions[accordionKey]);
            const isEditingThisChapter = editingSection === chapterSectionKey;
            const subs = mod.subsections || [];
            const explainedCount = subs.filter((s) =>
              Boolean(s.narrative && s.narrative.trim().length > 20)
            ).length;
            const masteredCount = subs.filter((s) => Boolean(s.isMastered)).length;
            const isChapterLoading = loadingChapterIndex === idx;
            const isChapterFullyExplained =
              subs.length > 0
                ? subs.every((s) => Boolean(s.narrative && s.narrative.trim().length > 20))
                : Boolean(mod.content && mod.content.trim().length > 20);

            const chapSavedCodes = Object.keys(mod.translations || {});
            const chapActiveLang = sectionViewLanguages[chapterSectionKey] || 'original';
            const chapTranslated =
              chapActiveLang !== 'original' ? mod.translations?.[chapActiveLang] : undefined;
            const displayedModTitle = chapTranslated?.title || mod.title;
            const displayedPlainIdea = chapTranslated?.plainIdea ?? mod.plainIdea;
            const displayedModContent = chapTranslated?.content ?? mod.content;
            const displayedTakeaways = chapTranslated?.coreTakeaways ?? mod.coreTakeaways;

            const isSubtopicEditingInChapter =
              Boolean(editingSection) && editingSection!.startsWith(`subchapter-${idx}-`);
            const isFocusedChapterOnly =
              Boolean(focusedWeakSection) &&
              resolvedFocusTarget?.moduleIndex === idx &&
              resolvedFocusTarget?.subtopicIndex === null;

            return (
              <div
                key={accordionKey}
                data-active-edit-panel={isEditingThisChapter ? 'true' : undefined}
                data-study-focus-active={isFocusedChapterOnly ? 'true' : undefined}
                className={`bg-white rounded-2xl border shadow-sm transition-colors ${
                  isEditingThisChapter
                    ? 'border-primary ring-2 ring-primary/15'
                    : isFocusedChapterOnly
                    ? 'border-amber-300 ring-2 ring-amber-200/70'
                    : 'border-slate-200'
                } ${isOpen ? 'overflow-visible' : 'overflow-hidden'}`}
              >
                <button
                  type="button"
                  onClick={() => toggleAccordion(accordionKey)}
                  className={`w-full p-4 sm:p-6 text-left flex items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors cursor-pointer ${
                    isOpen ? 'rounded-t-2xl' : 'rounded-2xl'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-xs sm:text-sm font-bold text-primary uppercase tracking-wide break-words">
                          <AcademicRichText
                            inline
                            content={formatModuleTitle(displayedModTitle)}
                            variant="light"
                          />
                        </h3>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {subs.length > 0 && (
                      <span
                        className={`px-2.5 py-0.5 rounded-lg text-xs font-semibold border ${
                          masteredCount === subs.length && subs.length > 0
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : explainedCount === subs.length
                            ? 'bg-sky-50 text-primary border-sky-200'
                            : explainedCount > 0
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {masteredCount === subs.length
                          ? 'Mastered'
                          : explainedCount === 0
                          ? `Outline (${subs.length})`
                          : `${explainedCount}/${subs.length} Explored`}
                      </span>
                    )}
                    <div className="text-primary p-1 rounded-lg">
                      {isOpen ? (
                        <ChevronUpIcon className="w-5 h-5 stroke-2" />
                      ) : (
                        <ChevronDownIcon className="w-5 h-5 stroke-2" />
                      )}
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 sm:px-6 pb-6 pt-3 border-t border-slate-100 space-y-4 animate-in fade-in duration-200">
                    {isEditingThisChapter && editDraft ? (
                      <div className="space-y-4">
                        {renderEditModeBar(chapSavedCodes.length > 0)}

                        <div className="space-y-1">
                          <label className="text-xs font-semibold text-primary block">
                            Chapter Title
                          </label>
                          <ExplanationRichTextEditor
                            compact
                            value={editDraft.title || ''}
                            onChange={(val) => setEditDraft({ ...editDraft, title: val })}
                            placeholder="Chapter title..."
                          />
                        </div>

                        {editDraft.plainIdea !== undefined && (
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-primary block">
                              Core Idea
                            </label>
                            <ExplanationRichTextEditor
                              heightClass="h-28 resize-y"
                              value={editDraft.plainIdea || ''}
                              onChange={(val) => setEditDraft({ ...editDraft, plainIdea: val })}
                              placeholder="Core idea..."
                            />
                          </div>
                        )}

                        {(subs.length === 0 || Boolean(editDraft.content)) && (
                          <div className="space-y-1">
                            <label className="text-xs font-semibold text-primary block">
                              Chapter Content
                            </label>
                            <ExplanationRichTextEditor
                              heightClass="h-44 resize-y"
                              value={editDraft.content || ''}
                              onChange={(val) => setEditDraft({ ...editDraft, content: val })}
                              placeholder="Chapter explanation content..."
                            />
                          </div>
                        )}

                        <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <label className="text-xs font-bold text-amber-950 uppercase tracking-wider">
                              Key Takeaways of This Chapter
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setEditDraft({
                                  ...editDraft,
                                  coreTakeaways: [...(editDraft.coreTakeaways || []), ''],
                                })
                              }
                              className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-primary hover:border-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <PlusIcon className="w-4 h-4 shrink-0" />
                              <span>Add Takeaway</span>
                            </button>
                          </div>
                          {(editDraft.coreTakeaways || []).length === 0 ? (
                            <p className="text-xs text-slate-500 italic">No takeaways yet.</p>
                          ) : (
                            <div className="space-y-2.5">
                              {(editDraft.coreTakeaways || []).map((pt: string, pIdx: number) => (
                                <div key={pIdx} className="flex flex-col sm:flex-row sm:items-start gap-2">
                                  <div className="flex-1 min-w-0">
                                    <ExplanationRichTextEditor
                                      compact
                                      value={pt}
                                      onChange={(val) => {
                                        const nextList = [...(editDraft.coreTakeaways || [])];
                                        nextList[pIdx] = val;
                                        setEditDraft({ ...editDraft, coreTakeaways: nextList });
                                      }}
                                    />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextList = (editDraft.coreTakeaways || []).filter(
                                        (_: any, i: number) => i !== pIdx
                                      );
                                      setEditDraft({ ...editDraft, coreTakeaways: nextList });
                                    }}
                                    className="min-h-10 px-3 py-2 rounded-xl bg-white border border-slate-200 text-rose-600 hover:bg-rose-50 hover:border-rose-300 text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
                                  >
                                    <TrashIcon className="w-4 h-4 shrink-0" />
                                    <span>Remove</span>
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <>
                        {!isSubtopicEditingInChapter && (
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <SectionTranslateButton
                              sectionKey={chapterSectionKey}
                              activeLanguage={chapActiveLang}
                              savedLanguageCodes={chapSavedCodes}
                              onSelectLanguage={onSelectSectionLanguage}
                              translatingSection={translatingSection}
                              openTranslationMenu={openTranslationMenu}
                              setOpenTranslationMenu={setOpenTranslationMenu}
                              onTranslate={handleTranslateSection}
                              onEdit={() =>
                                startEditSection(chapterSectionKey, {
                                  title: mod.title || '',
                                  plainIdea: mod.plainIdea || '',
                                  content: mod.content || '',
                                  coreTakeaways: mod.coreTakeaways || [],
                                })
                              }
                            />
                            {handleExplainChapter && (
                              <button
                                type="button"
                                disabled={
                                  isChapterLoading ||
                                  Boolean(loadingChapterIndex !== null) ||
                                  Boolean(loadingSubchapterKey)
                                }
                                onClick={() =>
                                  handleOpenAiModal(
                                    isChapterFullyExplained ? 'chapter_reexplain' : 'chapter',
                                    { chapterIndex: idx }
                                  )
                                }
                                className="min-h-10 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer border bg-primary hover:bg-primary-dark text-white border-primary shadow-sm disabled:opacity-50"
                              >
                                {isChapterLoading ? (
                                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                                ) : (
                                  <SparklesIcon className="w-4 h-4 shrink-0" />
                                )}
                                <span>
                                  {isChapterLoading
                                    ? isChapterFullyExplained
                                      ? 'Re-explaining...'
                                      : 'Explaining...'
                                    : isChapterFullyExplained
                                    ? 'Re-explain Full Chapter'
                                    : 'Explain Full Chapter'}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        {isFocusedChapterOnly && renderStudyFocusBanner()}

                        {/* Core Idea Callout */}
                        {displayedPlainIdea && (
                          <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1">
                            <span className="text-xs font-bold text-primary block">
                              Core Idea
                            </span>
                            <div className="text-xs sm:text-sm text-slate-800 leading-relaxed text-justify break-words">
                              <AcademicRichText content={displayedPlainIdea} variant="light" />
                            </div>
                          </div>
                        )}

                        {/* Module Content Body: Subsections or Fallback */}
                        {subs.length > 0 ? (
                          <div className="space-y-3">
                            {subs.map((sub, sIdx) => {
                              const subKey = `${idx}-${sIdx}`;
                              const subAccordionKey = `sub-${idx}-${sIdx}`;
                              const subSectionKey = `subchapter-${idx}-${sIdx}`;
                              const isExplained = Boolean(sub.narrative && sub.narrative.trim().length > 20);
                              const isSubLoading = loadingSubchapterKey === subKey;
                              const isEditingThisSub = editingSection === subSectionKey;
                              const isSubOpen = isEditingThisSub || Boolean(openAccordions[subAccordionKey]);

                              const subSavedCodes = Object.keys(sub.translations || {});
                              const subActiveLang = sectionViewLanguages[subSectionKey] || 'original';
                              const subTranslated =
                                subActiveLang !== 'original'
                                  ? sub.translations?.[subActiveLang]
                                  : undefined;
                              const displayedSubHeading = subTranslated?.heading || sub.heading;
                              const displayedOutlineHint = subTranslated?.outlineHint ?? sub.outlineHint;
                              const displayedNarrative = subTranslated?.narrative ?? sub.narrative;
                              const displayedPostTest: ExplanationPostTestQuestion[] =
                                subActiveLang !== 'original' &&
                                subTranslated?.postTest &&
                                subTranslated.postTest.length > 0
                                  ? subTranslated.postTest
                                  : sub.postTest || [];

                              const isFocusedSubtopic =
                                Boolean(focusedWeakSection) &&
                                resolvedFocusTarget?.moduleIndex === idx &&
                                resolvedFocusTarget?.subtopicIndex === sIdx;

                              const subCardClass = isEditingThisSub
                                ? 'rounded-xl border border-primary ring-2 ring-primary/15 bg-white overflow-visible'
                                : isFocusedSubtopic
                                ? `rounded-xl bg-amber-50/30 border border-amber-300 ring-2 ring-amber-200/70 transition-colors ${
                                    isSubOpen ? 'overflow-visible' : 'overflow-hidden'
                                  }`
                                : !isExplained
                                ? `rounded-xl bg-slate-50/80 border border-dashed border-slate-300 transition-colors hover:border-primary/50 ${
                                    isSubOpen ? 'overflow-visible' : 'overflow-hidden'
                                  }`
                                : `rounded-xl border transition-colors ${
                                    sub.isMastered
                                      ? 'bg-emerald-50/40 border-emerald-200'
                                      : 'bg-slate-50/80 border-slate-200'
                                  } ${isSubOpen ? 'overflow-visible' : 'overflow-hidden'}`;

                              return (
                                <div
                                  key={sIdx}
                                  data-active-edit-panel={isEditingThisSub ? 'true' : undefined}
                                  data-study-focus-active={isFocusedSubtopic ? 'true' : undefined}
                                  className={subCardClass}
                                >
                                  <button
                                    type="button"
                                    onClick={() => toggleAccordion(subAccordionKey)}
                                    className={`w-full px-4 py-3.5 sm:px-5 text-left flex items-center justify-between gap-3 hover:bg-slate-100/50 transition-colors cursor-pointer ${
                                      isSubOpen ? 'rounded-t-xl' : 'rounded-xl'
                                    }`}
                                  >
                                    <h4 className="text-xs font-bold text-primary uppercase tracking-wide flex items-center gap-2 min-w-0">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          sub.isMastered
                                            ? 'bg-emerald-500'
                                            : isExplained
                                            ? 'bg-primary'
                                            : 'bg-secondary'
                                        }`}
                                      />
                                      <span className="min-w-0">
                                        <AcademicRichText
                                          inline
                                          content={displayedSubHeading}
                                          variant="light"
                                        />
                                      </span>
                                    </h4>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span
                                        className={`px-2 py-0.5 rounded-md text-xs font-semibold border ${
                                          sub.isMastered
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : isExplained
                                            ? 'bg-sky-50 text-primary border-sky-200'
                                            : 'bg-white text-slate-600 border-slate-200'
                                        }`}
                                      >
                                        {sub.isMastered
                                          ? 'Mastered'
                                          : isExplained
                                          ? 'Explored'
                                          : 'Outline'}
                                      </span>
                                      <span className="text-primary p-0.5 rounded-md">
                                        {isSubOpen ? (
                                          <ChevronUpIcon className="w-4 h-4 stroke-2" />
                                        ) : (
                                          <ChevronDownIcon className="w-4 h-4 stroke-2" />
                                        )}
                                      </span>
                                    </div>
                                  </button>

                                  {isSubOpen && (
                                    <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-slate-200/70 space-y-3 animate-in fade-in duration-200">
                                      {isFocusedSubtopic && !isEditingThisSub && renderStudyFocusBanner(sub.heading)}
                                      {isEditingThisSub && editDraft ? (
                                        <div className="space-y-4">
                                          {renderEditModeBar(subSavedCodes.length > 0)}

                                          <div className="space-y-1">
                                            <label className="text-xs font-semibold text-primary block">
                                              Topic Title
                                            </label>
                                            <ExplanationRichTextEditor
                                              compact
                                              value={editDraft.heading || ''}
                                              onChange={(val) => setEditDraft({ ...editDraft, heading: val })}
                                              placeholder="Topic title..."
                                            />
                                          </div>

                                          {(sub.outlineHint !== undefined || !isExplained) && (
                                            <div className="space-y-1">
                                              <label className="text-xs font-semibold text-primary block">
                                                Outline Hint
                                              </label>
                                              <ExplanationRichTextEditor
                                                heightClass="h-24 resize-y"
                                                value={editDraft.outlineHint || ''}
                                                onChange={(val) =>
                                                  setEditDraft({ ...editDraft, outlineHint: val })
                                                }
                                                placeholder="Outline hint..."
                                              />
                                            </div>
                                          )}

                                          {isExplained && (
                                            <div className="space-y-1">
                                              <label className="text-xs font-semibold text-primary block">
                                                Topic Explanation
                                              </label>
                                              <ExplanationRichTextEditor
                                                heightClass="h-44 resize-y"
                                                value={editDraft.narrative || ''}
                                                onChange={(val) =>
                                                  setEditDraft({ ...editDraft, narrative: val })
                                                }
                                                placeholder="Detailed topic explanation..."
                                              />
                                            </div>
                                          )}
                                        </div>
                                      ) : !isExplained ? (
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                          <div className="text-xs sm:text-sm text-slate-600 leading-relaxed flex-1 text-justify break-words">
                                            {displayedOutlineHint ? (
                                              <AcademicRichText
                                                content={displayedOutlineHint}
                                                variant="light"
                                              />
                                            ) : (
                                              <span>
                                                Click Explain Topic to generate a detailed explanation for this topic.
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <button
                                              type="button"
                                              onClick={() =>
                                                startEditSection(subSectionKey, {
                                                  heading: sub.heading || '',
                                                  outlineHint: sub.outlineHint || '',
                                                  narrative: sub.narrative || '',
                                                })
                                              }
                                              className="min-h-10 px-3 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:border-primary hover:text-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                                            >
                                              <PencilSquareIcon className="w-4 h-4 shrink-0" />
                                              <span>Edit</span>
                                            </button>
                                            {handleExplainSubchapter && (
                                              <button
                                                type="button"
                                                disabled={isSubLoading || Boolean(loadingSubchapterKey)}
                                                onClick={() =>
                                                  handleOpenAiModal('subchapter', {
                                                    chapterIndex: idx,
                                                    subchapterIndex: sIdx,
                                                  })
                                                }
                                                className="min-h-10 px-3.5 py-2 bg-primary hover:bg-primary-dark text-white border border-primary text-xs sm:text-sm font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50 shadow-sm"
                                              >
                                                {isSubLoading ? (
                                                  <ArrowPathIcon className="w-4 h-4 animate-spin" />
                                                ) : (
                                                  <SparklesIcon className="w-4 h-4" />
                                                )}
                                                <span>{isSubLoading ? 'Explaining...' : 'Explain Topic'}</span>
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      ) : (
                                        <>
                                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                                            <SectionTranslateButton
                                              sectionKey={subSectionKey}
                                              activeLanguage={subActiveLang}
                                              savedLanguageCodes={subSavedCodes}
                                              onSelectLanguage={onSelectSectionLanguage}
                                              translatingSection={translatingSection}
                                              openTranslationMenu={openTranslationMenu}
                                              setOpenTranslationMenu={setOpenTranslationMenu}
                                              onTranslate={handleTranslateSection}
                                              onEdit={() =>
                                                startEditSection(subSectionKey, {
                                                  heading: sub.heading || '',
                                                  outlineHint: sub.outlineHint,
                                                  narrative: sub.narrative || '',
                                                })
                                              }
                                            />
                                            {handleExplainSubchapter && (
                                              <button
                                                type="button"
                                                disabled={isSubLoading || Boolean(loadingSubchapterKey)}
                                                onClick={() =>
                                                  handleOpenAiModal('subchapter_reexplain', {
                                                    chapterIndex: idx,
                                                    subchapterIndex: sIdx,
                                                  })
                                                }
                                                className="min-h-10 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer border bg-primary hover:bg-primary-dark text-white border-primary shadow-sm disabled:opacity-50"
                                              >
                                                <SparklesIcon className="w-4 h-4 shrink-0" />
                                                <span>{isSubLoading ? 'Reexplaining...' : 'Reexplain'}</span>
                                              </button>
                                            )}
                                            {handleToggleSubchapterMastery && (
                                              <>
                                                {sub.isMastered && displayedPostTest.length > 0 && (
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      if (editingSection) {
                                                        onWarnActiveEdit();
                                                        return;
                                                      }
                                                      setQuizModalState({
                                                        chapterIndex: idx,
                                                        subchapterIndex: sIdx,
                                                        mode: 'quiz',
                                                      });
                                                    }}
                                                    className="min-h-10 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer border bg-white text-primary border-sky-200 hover:bg-sky-50 hover:border-primary"
                                                  >
                                                    <ArrowPathIcon className="w-4 h-4 shrink-0" />
                                                    <span>Retest</span>
                                                  </button>
                                                )}
                                                <button
                                                  type="button"
                                                  onClick={() => {
                                                    if (editingSection) {
                                                      onWarnActiveEdit();
                                                      return;
                                                    }
                                                    if (sub.isMastered) {
                                                      handleToggleSubchapterMastery(idx, sIdx, false);
                                                      return;
                                                    }
                                                    if (displayedPostTest.length > 0) {
                                                      setQuizModalState({
                                                        chapterIndex: idx,
                                                        subchapterIndex: sIdx,
                                                        mode: 'choice',
                                                      });
                                                    } else {
                                                      handleToggleSubchapterMastery(idx, sIdx, true);
                                                    }
                                                  }}
                                                  className={`min-h-10 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer border ${
                                                    sub.isMastered
                                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                                      : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-400 hover:text-emerald-700'
                                                  }`}
                                                >
                                                  <CheckCircleIcon className="w-4 h-4 shrink-0" />
                                                  <span>{sub.isMastered ? 'Mastered' : 'Mark Mastered'}</span>
                                                </button>
                                              </>
                                            )}
                                          </div>
                                          <div className="text-xs sm:text-sm text-slate-800 leading-relaxed font-normal text-justify break-words">
                                            <AcademicRichText content={displayedNarrative} variant="light" />
                                          </div>
                                        </>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="p-4 sm:p-5 rounded-xl bg-slate-50/70 border border-slate-200 text-xs sm:text-sm text-slate-800 leading-relaxed font-normal space-y-3 text-justify break-words">
                            <AcademicRichText content={displayedModContent} variant="light" />
                          </div>
                        )}

                        {/* Core Takeaways of this Chapter */}
                        {displayedTakeaways && displayedTakeaways.length > 0 && (
                          <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-2">
                            <div className="flex items-center gap-2">
                              <BookOpenIcon className="w-4 h-4 text-amber-800 shrink-0" />
                              <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950">
                                Key Takeaways of This Chapter
                              </h4>
                            </div>
                            <ul className="space-y-1.5 list-none pl-1">
                              {displayedTakeaways.map((point, pIdx) => (
                                <li
                                  key={pIdx}
                                  className="flex items-start gap-2 text-xs sm:text-sm text-amber-950 font-normal leading-relaxed"
                                >
                                  <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0 mt-2" />
                                  <div className="flex-1 min-w-0 text-justify break-words">
                                    <AcademicRichText content={point} variant="light" />
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* 5. TOP-LEVEL BODY PORTAL: FULLSCREEN GAME AI LOADER MODAL */}
      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        isPausedForPrompt={gameLoader.isPausedForPrompt}
        initialGame={gameLoader.preferredGame}
        mode={activeLoaderModeRef.current}
        statusMessage={gameLoader.statusMessage}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={() => {
          onCancelAiGeneration?.();
          cancelGameLoader();
        }}
        onClose={gameLoader.closeLoader}
      />

      {/* 6. CALM ENTERPRISE LANGUAGE SELECTION MODAL */}
      <ExplanationLanguageModal
        isOpen={isAiModalOpen}
        mode={modalMode}
        selectedLanguage={selectedLanguage}
        onSelectLanguage={setSelectedLanguage}
        onClose={() => setIsAiModalOpen(false)}
        onConfirm={handleConfirmGenerate}
      />

      {/* 7. SUB-TOPIC POST-TEST & RETEST QUIZ MODAL */}
      {(() => {
        if (!quizModalState) return null;
        const targetMod = learningModules[quizModalState.chapterIndex];
        const targetSub = targetMod?.subsections?.[quizModalState.subchapterIndex];
        if (!targetSub) return null;
        const modalSubKey = `subchapter-${quizModalState.chapterIndex}-${quizModalState.subchapterIndex}`;
        const modalLang = sectionViewLanguages[modalSubKey] || 'original';
        const modalTranslated =
          modalLang !== 'original' ? targetSub.translations?.[modalLang] : undefined;
        const modalHeading = modalTranslated?.heading || targetSub.heading;
        const modalQuestions =
          modalLang !== 'original' &&
          modalTranslated?.postTest &&
          modalTranslated.postTest.length > 0
            ? modalTranslated.postTest
            : targetSub.postTest || [];

        const applyMasteredAndClose = async () => {
          if (handleToggleSubchapterMastery) {
            await handleToggleSubchapterMastery(
              quizModalState.chapterIndex,
              quizModalState.subchapterIndex,
              true
            );
          }
          setQuizModalState(null);
        };

        return (
          <SubchapterPostTestModal
            isOpen={Boolean(quizModalState)}
            initialMode={quizModalState.mode}
            topicHeading={modalHeading}
            questions={modalQuestions}
            isAlreadyMastered={Boolean(targetSub.isMastered)}
            onClose={() => setQuizModalState(null)}
            onSkipMaster={applyMasteredAndClose}
            onCompleteMaster={applyMasteredAndClose}
          />
        );
      })()}
    </div>
  );
};

export default LibraryExplanationTab;
