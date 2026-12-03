import React, { useCallback, useEffect, useMemo, useState } from 'react';
// @ts-ignore
import { useNavigate, useParams } from 'react-router-dom';
import {
  Edit3,
  Filter,
  Table2,
  Layers,
  Save,
  RotateCcw,
} from 'lucide-react';
import {
  LibraryItem,
  LibraryStudyCard,
  ReviewPdfEligibility,
  ReviewProject,
  ReviewScreeningItem,
  ReviewThemeGroup,
} from '@logic/types';
import {
  buildCardMapForItems,
  buildReviewItemsFromCandidates,
  buildReviewItemsFromLibrary,
  loadReviewWorkspaceData,
  persistReviewWorkspaceChanges,
} from '@logic/services/ReviewService';
import {
  detectDuplicateReviewItems,
  ParsedCitationCandidate,
} from '@logic/utils/reviewCitationFileParser';
import { useUnsavedChangesGuard } from '@logic/hooks/useUnsavedChangesGuard';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { FormPageContainer, FormStickyHeader } from '@ui/components/common/FormComponents';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { ReviewTourTab } from './literatureReviewTour';
import { isDemoReviewId } from './literatureReviewDemoFixtures';
import {
  REVIEW_WORKSPACE_TOUR_IDS,
  useReviewDetailTourDemo,
} from './useLiteratureReviewTourDemo';
import ReviewLibraryPickerModal from './components/ReviewLibraryPickerModal';
import ReviewImportModal from './components/ReviewImportModal';
import ReviewAttachPdfModal from './components/ReviewAttachPdfModal';
import ReviewScreeningTab from './components/ReviewScreeningTab';
import ReviewMatrixTab from './components/ReviewMatrixTab';
import ReviewBlueprintTab from './components/ReviewBlueprintTab';

interface ReviewDetailProps {
  libraryItems?: LibraryItem[];
  isMobileSidebarOpen?: boolean;
}

type WorkspaceTab = 'screening' | 'matrix' | 'blueprint';

const serializeItemForDirtyCheck = (item: ReviewScreeningItem): string =>
  JSON.stringify({
    id: item.id,
    libraryItemId: item.libraryItemId || '',
    pdfEligibility: item.pdfEligibility,
    title: item.title,
    screeningStatus: item.screeningStatus,
    exclusionReason: item.exclusionReason || '',
    isDuplicate: Boolean(item.isDuplicate),
    duplicateOfId: item.duplicateOfId || '',
    reviewerNotes: item.reviewerNotes || '',
    themeId: item.themeId || '',
  });

const serializeCardForDirtyCheck = (card: LibraryStudyCard): string =>
  JSON.stringify({
    id: card.id,
    libraryItemId: card.libraryItemId || '',
    reviewItemId: card.reviewItemId || '',
    coverageType: card.coverageType,
    confidenceLevel: card.confidenceLevel,
    extractionStatus: card.extractionStatus,
    extractionError: card.extractionError || '',
    manualLocked: Boolean(card.manualLocked),
    researchQuestion: card.researchQuestion ?? null,
    studyDesign: card.studyDesign ?? null,
    methodology: card.methodology ?? null,
    sampleScope: card.sampleScope ?? null,
    contextCountry: card.contextCountry ?? null,
    variablesOrIntervention: card.variablesOrIntervention ?? null,
    keyFindings: card.keyFindings || [],
    limitations: card.limitations || [],
    futureResearch: card.futureResearch ?? null,
    qualityAppraisal: card.qualityAppraisal ?? null,
    evidenceQuotes: card.evidenceQuotes || [],
    compactSummary: card.compactSummary || '',
  });

const serializeThemeForDirtyCheck = (theme: ReviewThemeGroup): string =>
  JSON.stringify({
    id: theme.id,
    name: theme.name,
    description: theme.description || '',
    sortOrder: theme.sortOrder,
    reviewItemIds: theme.reviewItemIds || [],
    consensusPoints: theme.consensusPoints || [],
    contradictionPoints: theme.contradictionPoints || [],
    methodologyGaps: theme.methodologyGaps || [],
    blueprintOutline: theme.blueprintOutline || [],
    synthesisNarrative: theme.synthesisNarrative || '',
    citedItemIds: theme.citedItemIds || [],
    isGenerated: Boolean(theme.isGenerated),
  });

export const ReviewDetail: React.FC<ReviewDetailProps> = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const isDemoMode = isDemoReviewId(id);
  const tourDemo = useReviewDetailTourDemo();
  useRouteTourStarter(REVIEW_WORKSPACE_TOUR_IDS);

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('screening');
  const [isLoading, setIsLoading] = useState(!isDemoMode);
  const [isSavingWorkspace, setIsSavingWorkspace] = useState(false);

  const [project, setProject] = useState<ReviewProject | null>(() =>
    isDemoMode ? tourDemo.demoProject : null
  );
  const [items, setItems] = useState<ReviewScreeningItem[]>(() =>
    isDemoMode ? tourDemo.demoItems : []
  );
  const [baselineItems, setBaselineItems] = useState<ReviewScreeningItem[]>(() =>
    isDemoMode ? tourDemo.demoItems : []
  );
  const [cards, setCards] = useState<LibraryStudyCard[]>(() =>
    isDemoMode ? tourDemo.demoCards : []
  );
  const [baselineCards, setBaselineCards] = useState<LibraryStudyCard[]>(() =>
    isDemoMode ? tourDemo.demoCards : []
  );
  const [themes, setThemes] = useState<ReviewThemeGroup[]>(() =>
    isDemoMode ? tourDemo.demoThemes : []
  );
  const [baselineThemes, setBaselineThemes] = useState<ReviewThemeGroup[]>(() =>
    isDemoMode ? tourDemo.demoThemes : []
  );
  const [libraryMap, setLibraryMap] = useState<Map<string, LibraryItem>>(() =>
    isDemoMode ? new Map(tourDemo.demoLibraryMap) : new Map()
  );

  const [isLibraryPickerOpen, setIsLibraryPickerOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [attachPdfTarget, setAttachPdfTarget] = useState<ReviewScreeningItem | null>(null);

  // Sync automatic tour tab switches
  useEffect(() => {
    const handleTourPrepare = (e: Event) => {
      const detail = (e as CustomEvent<{ stepId?: string; tab?: ReviewTourTab }>).detail;
      if (detail?.tab) {
        setActiveTab(detail.tab);
      }
    };
    window.addEventListener('xeenaps-review-tour-prepare', handleTourPrepare);
    return () => window.removeEventListener('xeenaps-review-tour-prepare', handleTourPrepare);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!id) return;
    if (isDemoReviewId(id)) {
      setProject(tourDemo.demoProject);
      setItems(tourDemo.demoItems);
      setBaselineItems(tourDemo.demoItems);
      setCards(tourDemo.demoCards);
      setBaselineCards(tourDemo.demoCards);
      setThemes(tourDemo.demoThemes);
      setBaselineThemes(tourDemo.demoThemes);
      setLibraryMap(new Map(tourDemo.demoLibraryMap));
      setIsLoading(false);
      return;
    }

    try {
      const data = await loadReviewWorkspaceData(id);
      setProject(data.project);
      setItems(data.items);
      setBaselineItems(data.items);
      setCards(data.cards);
      setBaselineCards(data.cards);
      setThemes(data.themes);
      setBaselineThemes(data.themes);
      setLibraryMap(data.libraryMap);
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to load review workspace.');
    } finally {
      setIsLoading(false);
    }
  }, [id, tourDemo.demoProject, tourDemo.demoItems, tourDemo.demoCards, tourDemo.demoThemes, tourDemo.demoLibraryMap]);

  useEffect(() => {
    setIsLoading(!isDemoMode);
    void refreshWorkspace();
  }, [isDemoMode, refreshWorkspace]);

  // Compute exact dirty state & pending deltas across all 3 workspace tabs
  const dirtyDiff = useMemo(() => {
    const baseItemMap = new Map<string, string>(
      baselineItems.map((i) => [i.id, serializeItemForDirtyCheck(i)])
    );
    const currentItemIds = new Set(items.map((i) => i.id));
    const upsertedItems = items.filter(
      (i) => baseItemMap.get(i.id) !== serializeItemForDirtyCheck(i)
    );
    const deletedItemIds = baselineItems
      .filter((i) => !currentItemIds.has(i.id))
      .map((i) => i.id);

    const baseCardMap = new Map<string, string>(
      baselineCards.map((c) => [c.id, serializeCardForDirtyCheck(c)])
    );
    const upsertedCards = cards.filter(
      (c) => baseCardMap.get(c.id) !== serializeCardForDirtyCheck(c)
    );

    const baseThemeMap = new Map<string, string>(
      baselineThemes.map((t) => [t.id, serializeThemeForDirtyCheck(t)])
    );
    const currentThemeIds = new Set(themes.map((t) => t.id));
    const upsertedThemes = themes.filter(
      (t) => baseThemeMap.get(t.id) !== serializeThemeForDirtyCheck(t)
    );
    const deletedThemeIds = baselineThemes
      .filter((t) => !currentThemeIds.has(t.id))
      .map((t) => t.id);

    const isDirty =
      upsertedItems.length > 0 ||
      deletedItemIds.length > 0 ||
      upsertedCards.length > 0 ||
      upsertedThemes.length > 0 ||
      deletedThemeIds.length > 0;

    return {
      isDirty,
      upsertedItems,
      deletedItemIds,
      upsertedCards,
      upsertedThemes,
      deletedThemeIds,
    };
  }, [items, baselineItems, cards, baselineCards, themes, baselineThemes]);

  const effectiveIsDirty = !isDemoMode && !isLoading && Boolean(project) && dirtyDiff.isDirty;

  const handleSaveWorkspace = useCallback(async (): Promise<boolean> => {
    if (isDemoMode) {
      showXeenapsToast('info', 'Demo preview: Changes are not written to your database.');
      return true;
    }
    if (!dirtyDiff.isDirty) return true;

    setIsSavingWorkspace(true);
    try {
      const ok = await persistReviewWorkspaceChanges({
        upsertedItems: dirtyDiff.upsertedItems,
        deletedItemIds: dirtyDiff.deletedItemIds,
        upsertedCards: dirtyDiff.upsertedCards,
        upsertedThemes: dirtyDiff.upsertedThemes,
        deletedThemeIds: dirtyDiff.deletedThemeIds,
      });

      if (!ok) {
        showXeenapsToast('error', 'Failed to save one or more workspace changes.');
        return false;
      }

      setBaselineItems(items);
      setBaselineCards(cards);
      setBaselineThemes(themes);
      showXeenapsToast('success', 'Literature review workspace changes saved.');
      return true;
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to save workspace changes.');
      return false;
    } finally {
      setIsSavingWorkspace(false);
    }
  }, [isDemoMode, dirtyDiff, items, cards, themes]);

  const handleDiscardWorkspace = useCallback(() => {
    setItems(baselineItems);
    setCards(baselineCards);
    setThemes(baselineThemes);
    showXeenapsToast('info', 'Unsaved workspace edits discarded.');
  }, [baselineItems, baselineCards, baselineThemes]);

  const { confirmLeaveIfDirty } = useUnsavedChangesGuard({
    isDirty: effectiveIsDirty,
    title: 'Unsaved Review Workspace Changes',
    message:
      'You have unsaved screening decisions, Study Cards, or theme changes. Save before leaving this workspace?',
    onSave: handleSaveWorkspace,
    onDiscard: handleDiscardWorkspace,
  });

  const handleNavigateBack = async () => {
    if (!(await confirmLeaveIfDirty())) return;
    navigate('/research/literature-review');
  };

  const handleNavigateEditProtocol = async () => {
    if (!project) return;
    if (!(await confirmLeaveIfDirty())) return;
    navigate(`/research/literature-review/${project.id}/edit`);
  };

  const cardByItemId = useMemo(() => buildCardMapForItems(items, cards), [items, cards]);

  const includedItems = useMemo(
    () => items.filter((i) => i.screeningStatus === 'Include'),
    [items]
  );

  const existingLibraryIds = useMemo(
    () => new Set(items.map((i) => i.libraryItemId || '').filter(Boolean)),
    [items]
  );

  const handleCardUpdated = useCallback((updatedCard: LibraryStudyCard) => {
    setCards((prev) => {
      const exists = prev.some((c) => c.id === updatedCard.id);
      if (exists) return prev.map((c) => (c.id === updatedCard.id ? updatedCard : c));
      return [...prev, updatedCard];
    });
  }, []);

  const handleAddLibraryItems = useCallback(
    (selectedLibItems: LibraryItem[], folderName?: string) => {
      if (!project) return;
      const { newItems, skippedDuplicates, ineligible } = buildReviewItemsFromLibrary(
        project.id,
        items,
        selectedLibItems,
        'Undecided'
      );

      if (newItems.length > 0) {
        setItems((prev) => [...newItems, ...prev]);
        setLibraryMap((prev) => {
          const next = new Map(prev);
          selectedLibItems.forEach((lib) => next.set(lib.id, lib));
          return next;
        });
      }

      if (folderName) {
        showXeenapsToast(
          'success',
          `Folder "${folderName}": staged ${newItems.length}, skipped ${skippedDuplicates} duplicates, ${ineligible} non-PDF.`
        );
      } else {
        showXeenapsToast(
          newItems.length > 0 ? 'success' : 'info',
          `Staged ${newItems.length} eligible PDF source(s). Click Save Changes to persist.`
        );
      }
    },
    [project, items]
  );

  const handleImportCandidates = useCallback(
    (
      candidates: ParsedCitationCandidate[],
      sourceOrigin: 'import_ris' | 'import_bib' | 'import_csv',
      runDedupe: boolean
    ) => {
      if (!project) return;
      const newRecords = buildReviewItemsFromCandidates(
        project.id,
        candidates,
        sourceOrigin
      );
      if (newRecords.length === 0) return;

      setItems((prev) => {
        const merged = [...newRecords, ...prev];
        if (!runDedupe || merged.length < 2) return merged;
        const diffs = detectDuplicateReviewItems(merged);
        if (diffs.length === 0) return merged;
        const diffMap = new Map(diffs.map((d) => [d.id, d]));
        return merged.map((item) => {
          const d = diffMap.get(item.id);
          return d
            ? { ...item, isDuplicate: d.isDuplicate, duplicateOfId: d.duplicateOfId }
            : item;
        });
      });
    },
    [project]
  );

  const handleAttachPdfSelected = useCallback(
    (
      reviewItemId: string,
      libItem: LibraryItem,
      eligibility: ReviewPdfEligibility
    ) => {
      const nowIso = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) =>
          item.id === reviewItemId
            ? {
                ...item,
                libraryItemId: libItem.id,
                pdfEligibility: eligibility,
                updatedAt: nowIso,
              }
            : item
        )
      );
      setLibraryMap((prev) => {
        const next = new Map(prev);
        next.set(libItem.id, libItem);
        return next;
      });
    },
    []
  );

  const showSaveControls =
    effectiveIsDirty ||
    (isDemoMode && tourDemo.activeStepId === 'rev-scr-save-guard');

  const currentTourId =
    activeTab === 'matrix'
      ? 'review-matrix'
      : activeTab === 'blueprint'
      ? 'review-blueprint'
      : 'review-screening';

  if (isLoading) {
    return (
      <FormPageContainer>
        <FormStickyHeader
          title="Loading Review Workspace..."
          onBack={() => navigate('/research/literature-review')}
        />
        <div className="bg-white rounded-2xl border border-slate-200 p-8 animate-pulse space-y-4">
          <div className="h-6 w-1/3 rounded bg-slate-100" />
          <div className="h-24 w-full rounded bg-slate-50" />
        </div>
      </FormPageContainer>
    );
  }

  if (!project) {
    return (
      <FormPageContainer>
        <FormStickyHeader
          title="Review Project Not Found"
          onBack={() => navigate('/research/literature-review')}
        />
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <p className="text-base font-bold text-primary">
            This Literature Review project could not be loaded.
          </p>
          <StandardButton
            variant="primary"
            size="md"
            onClick={() => navigate('/research/literature-review')}
          >
            Back
          </StandardButton>
        </div>
      </FormPageContainer>
    );
  }

  return (
    <FormPageContainer>
      <FormStickyHeader
        title={project.title}
        onBack={() => void handleNavigateBack()}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <TourTriggerButton
              tourId={currentTourId}
              onClick={() => setIsTourHubOpen(true)}
              ariaLabel="Open Literature Review workspace tours"
            />
            {showSaveControls && (
              <div data-tour="review-save-area" className="flex flex-wrap items-center gap-2">
                <StandardButton
                  variant="secondary"
                  size="compact"
                  disabled={isSavingWorkspace}
                  onClick={handleDiscardWorkspace}
                  icon={<RotateCcw className="w-4 h-4 shrink-0" />}
                >
                  Discard
                </StandardButton>
                <StandardButton
                  variant="primary"
                  size="compact"
                  disabled={isSavingWorkspace}
                  onClick={() => void handleSaveWorkspace()}
                  icon={<Save className="w-4 h-4 shrink-0" />}
                >
                  {isSavingWorkspace ? 'Saving...' : 'Save Changes'}
                </StandardButton>
              </div>
            )}
            <StandardButton
              variant="outline"
              size="compact"
              onClick={() => void handleNavigateEditProtocol()}
              icon={<Edit3 className="w-4 h-4 shrink-0" />}
            >
              Edit Protocol
            </StandardButton>
          </div>
        }
      />

      {/* Protocol Overview Strip */}
      <div
        data-tour="review-protocol-strip"
        className="bg-white rounded-2xl border border-slate-200 p-4 md:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-primary border border-sky-200 font-semibold">
              {project.reviewType} Review
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
              Stage: {project.status}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
              Style: {project.citationStyle}
            </span>
          </div>

          {/* Sub-navigation Tabs */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setActiveTab('screening')}
              className={`min-h-11 sm:min-h-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'screening'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <Filter className="w-4 h-4 shrink-0" />
              <span>
                Screening &amp; PRISMA (
                <span className="font-normal tabular-nums">{items.length}</span>)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`min-h-11 sm:min-h-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'matrix'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <Table2 className="w-4 h-4 shrink-0" />
              <span>
                Study Cards &amp; Matrix (
                <span className="font-normal tabular-nums">{includedItems.length}</span>)
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('blueprint')}
              className={`min-h-11 sm:min-h-10 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                activeTab === 'blueprint'
                  ? 'bg-primary text-white shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>
                Blueprint &amp; Export (
                <span className="font-normal tabular-nums">{themes.length}</span>)
              </span>
            </button>
          </div>
        </div>

        {project.centralQuestion && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 leading-relaxed">
            <span className="font-bold text-primary">Central Question: </span>
            {project.centralQuestion}
          </div>
        )}
      </div>

      {/* Active Workspace Tab */}
      {activeTab === 'screening' && (
        <ReviewScreeningTab
          project={project}
          items={items}
          onUpdateItems={setItems}
          onOpenLibraryPicker={() => setIsLibraryPickerOpen(true)}
          onOpenImportModal={() => setIsImportModalOpen(true)}
          onOpenAttachPdf={(item) => setAttachPdfTarget(item)}
        />
      )}

      {activeTab === 'matrix' && (
        <ReviewMatrixTab
          project={project}
          includedItems={includedItems}
          libraryMap={libraryMap}
          cardByItemId={cardByItemId}
          isDemoMode={isDemoMode}
          onCardUpdated={handleCardUpdated}
          onOpenAttachPdf={(item) => setAttachPdfTarget(item)}
        />
      )}

      {activeTab === 'blueprint' && (
        <ReviewBlueprintTab
          project={project}
          allItems={items}
          includedItems={includedItems}
          themes={themes}
          libraryMap={libraryMap}
          cardByItemId={cardByItemId}
          isDemoMode={isDemoMode}
          onUpdateThemes={setThemes}
        />
      )}

      {/* Workspace Modals */}
      <ReviewLibraryPickerModal
        isOpen={isLibraryPickerOpen}
        existingLibraryIds={existingLibraryIds}
        onClose={() => setIsLibraryPickerOpen(false)}
        onAddLibraryItems={handleAddLibraryItems}
      />

      <ReviewImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        onImportCandidates={handleImportCandidates}
      />

      <ReviewAttachPdfModal
        isOpen={Boolean(attachPdfTarget)}
        reviewItem={attachPdfTarget}
        onClose={() => setAttachPdfTarget(null)}
        onAttachSelected={handleAttachPdfSelected}
      />

      <ModuleTourHubModal
        hubId="literature-review"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </FormPageContainer>
  );
};

export default ReviewDetail;
