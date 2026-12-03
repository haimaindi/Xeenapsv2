import {
  LibraryItem,
  LibraryStudyCard,
  ReviewPdfEligibility,
  ReviewProject,
  ReviewScreeningItem,
  ReviewScreeningStatus,
  ReviewThemeGroup,
} from '@logic/types';
import {
  deleteReviewItemsBatchFromSupabase,
  deleteReviewProjectFromSupabase,
  deleteReviewThemeFromSupabase,
  deleteReviewThemesByProjectFromSupabase,
  fetchAllReviewItemsForProjectFromSupabase,
  fetchLibraryItemsByIdsFromSupabase,
  fetchReviewProjectByIdFromSupabase,
  fetchReviewProjectsPaginatedFromSupabase,
  fetchReviewThemesFromSupabase,
  fetchStudyCardsByIdsFromSupabase,
  patchReviewItemInSupabase,
  upsertReviewItemsBatchToSupabase,
  upsertReviewProjectToSupabase,
  upsertReviewThemesBatchToSupabase,
  upsertStudyCardToSupabase,
} from './ReviewSupabaseService';
import { fetchLibraryFileText } from './unifiedStorageService';
import {
  detectDuplicateReviewItems,
  ParsedCitationCandidate,
} from '../utils/reviewCitationFileParser';
import {
  buildStudyCardCompactSummary,
  getReviewPdfEligibility,
} from '../utils/reviewEligibilityUtils';
import {
  clusterReviewThemesWithAi,
  extractStudyCardWithAi,
  generateThemeBlueprintWithAi,
} from './ReviewAiService';

export const listReviewProjects = fetchReviewProjectsPaginatedFromSupabase;
export const getReviewProjectById = fetchReviewProjectByIdFromSupabase;
export const saveReviewProject = upsertReviewProjectToSupabase;
export const removeReviewProject = deleteReviewProjectFromSupabase;

export const loadReviewWorkspaceData = async (projectId: string): Promise<{
  project: ReviewProject | null;
  items: ReviewScreeningItem[];
  cards: LibraryStudyCard[];
  themes: ReviewThemeGroup[];
  libraryMap: Map<string, LibraryItem>;
}> => {
  const [project, items, themes] = await Promise.all([
    fetchReviewProjectByIdFromSupabase(projectId),
    fetchAllReviewItemsForProjectFromSupabase(projectId),
    fetchReviewThemesFromSupabase(projectId),
  ]);

  const libraryIds = items.map((i) => i.libraryItemId || '').filter(Boolean);
  const reviewItemIdsWithoutLib = items
    .filter((i) => !i.libraryItemId)
    .map((i) => i.id);

  const [cards, libraryItems] = await Promise.all([
    fetchStudyCardsByIdsFromSupabase(libraryIds, reviewItemIdsWithoutLib),
    fetchLibraryItemsByIdsFromSupabase(libraryIds),
  ]);

  const libraryMap = new Map<string, LibraryItem>();
  libraryItems.forEach((lib) => libraryMap.set(lib.id, lib));

  return { project, items, cards, themes, libraryMap };
};

export const buildCardMapForItems = (
  items: ReviewScreeningItem[],
  cards: LibraryStudyCard[]
): Map<string, LibraryStudyCard> => {
  const byLibId = new Map<string, LibraryStudyCard>();
  const byRevId = new Map<string, LibraryStudyCard>();
  for (const c of cards) {
    if (c.libraryItemId) byLibId.set(c.libraryItemId, c);
    if (c.reviewItemId) byRevId.set(c.reviewItemId, c);
  }
  const map = new Map<string, LibraryStudyCard>();
  for (const item of items) {
    const match = (item.libraryItemId && byLibId.get(item.libraryItemId)) || byRevId.get(item.id);
    if (match) map.set(item.id, match);
  }
  return map;
};

export const buildReviewItemsFromLibrary = (
  projectId: string,
  existingItems: ReviewScreeningItem[],
  libraryItems: LibraryItem[],
  defaultStatus: ReviewScreeningStatus = 'Undecided'
): {
  newItems: ReviewScreeningItem[];
  skippedDuplicates: number;
  ineligible: number;
} => {
  const existingLibIds = new Set(existingItems.map((e) => e.libraryItemId).filter(Boolean));
  const newItems: ReviewScreeningItem[] = [];
  let skippedDuplicates = 0;
  let ineligible = 0;
  const nowIso = new Date().toISOString();

  for (const lib of libraryItems) {
    if (existingLibIds.has(lib.id)) {
      skippedDuplicates++;
      continue;
    }
    const eligibility = getReviewPdfEligibility(lib);
    if (!eligibility) {
      ineligible++;
      continue;
    }

    newItems.push({
      id: crypto.randomUUID(),
      projectId,
      libraryItemId: lib.id,
      sourceOrigin: 'library',
      pdfEligibility: eligibility,
      title: lib.title || 'Untitled Document',
      authors: lib.authors || [],
      year: lib.year || '',
      journalName: lib.journalName || lib.publisher || '',
      doi: lib.doi || '',
      pmid: lib.pmid || '',
      arxivId: lib.arxivId || '',
      url: lib.url || '',
      abstract: lib.abstract || '',
      keywords: lib.tags?.keywords || [],
      screeningStatus: defaultStatus,
      exclusionReason: '',
      isDuplicate: false,
      duplicateOfId: '',
      reviewerNotes: '',
      themeId: '',
      customTags: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  return { newItems, skippedDuplicates, ineligible };
};

export const addLibraryItemsToReview = async (
  projectId: string,
  libraryItems: LibraryItem[],
  defaultStatus: ReviewScreeningStatus = 'Undecided'
): Promise<{ added: number; skippedDuplicates: number; ineligible: number }> => {
  const existing = await fetchAllReviewItemsForProjectFromSupabase(projectId);
  const { newItems, skippedDuplicates, ineligible } = buildReviewItemsFromLibrary(
    projectId,
    existing,
    libraryItems,
    defaultStatus
  );

  if (newItems.length > 0) {
    await upsertReviewItemsBatchToSupabase(newItems);
  }
  return { added: newItems.length, skippedDuplicates, ineligible };
};

export const buildReviewItemsFromCandidates = (
  projectId: string,
  candidates: ParsedCitationCandidate[],
  sourceOrigin: 'import_ris' | 'import_bib' | 'import_csv' | 'find_article'
): ReviewScreeningItem[] => {
  if (candidates.length === 0) return [];
  const nowIso = new Date().toISOString();
  return candidates.map((c) => ({
    id: crypto.randomUUID(),
    projectId,
    libraryItemId: '',
    sourceOrigin,
    pdfEligibility: 'abstract_only',
    title: c.title,
    authors: c.authors || [],
    year: c.year || '',
    journalName: c.journalName || '',
    doi: c.doi || '',
    pmid: c.pmid || '',
    arxivId: c.arxivId || '',
    url: c.url || '',
    abstract: c.abstract || '',
    keywords: c.keywords || [],
    screeningStatus: 'Undecided',
    exclusionReason: '',
    isDuplicate: false,
    duplicateOfId: '',
    reviewerNotes: '',
    themeId: '',
    customTags: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
};

export const importParsedCitationsToReview = async (
  projectId: string,
  candidates: ParsedCitationCandidate[],
  sourceOrigin: 'import_ris' | 'import_bib' | 'import_csv' | 'find_article'
): Promise<{ imported: number }> => {
  const records = buildReviewItemsFromCandidates(projectId, candidates, sourceOrigin);
  if (records.length === 0) return { imported: 0 };
  const ok = await upsertReviewItemsBatchToSupabase(records);
  return { imported: ok ? records.length : 0 };
};

export const attachLibraryPdfToReviewItem = async (
  reviewItemId: string,
  libraryItem: LibraryItem
): Promise<{ ok: boolean; eligibility?: ReviewPdfEligibility; error?: string }> => {
  const eligibility = getReviewPdfEligibility(libraryItem);
  if (!eligibility) {
    return {
      ok: false,
      error: 'Selected item must be an Uploaded PDF or public Google Drive PDF with extracted text.',
    };
  }
  const ok = await patchReviewItemInSupabase(reviewItemId, {
    library_item_id: libraryItem.id,
    pdf_eligibility: eligibility,
  });
  return ok ? { ok: true, eligibility } : { ok: false, error: 'Failed to attach Library PDF.' };
};

export const updateReviewItemScreening = async (
  id: string,
  status: ReviewScreeningStatus,
  exclusionReason: string = '',
  reviewerNotes?: string
): Promise<boolean> => {
  const patch: Record<string, any> = {
    screening_status: status,
    exclusion_reason: status === 'Exclude' ? exclusionReason : '',
  };
  if (reviewerNotes !== undefined) {
    patch.reviewer_notes = reviewerNotes;
  }
  return await patchReviewItemInSupabase(id, patch);
};

export const bulkUpdateScreeningStatus = async (
  items: ReviewScreeningItem[],
  status: ReviewScreeningStatus,
  exclusionReason: string = ''
): Promise<boolean> => {
  const updated = items.map((item) => ({
    ...item,
    screeningStatus: status,
    exclusionReason: status === 'Exclude' ? exclusionReason : '',
    updatedAt: new Date().toISOString(),
  }));
  return await upsertReviewItemsBatchToSupabase(updated);
};

export const runReviewDeduplication = async (
  items: ReviewScreeningItem[]
): Promise<{ flaggedCount: number }> => {
  const diffs = detectDuplicateReviewItems(items);
  if (diffs.length === 0) {
    return { flaggedCount: items.filter((i) => i.isDuplicate).length };
  }
  const diffMap = new Map(diffs.map((d) => [d.id, d]));
  const changedItems = items
    .filter((i) => diffMap.has(i.id))
    .map((i) => {
      const d = diffMap.get(i.id)!;
      return {
        ...i,
        isDuplicate: d.isDuplicate,
        duplicateOfId: d.duplicateOfId,
        updatedAt: new Date().toISOString(),
      };
    });
  await upsertReviewItemsBatchToSupabase(changedItems);
  return { flaggedCount: diffs.filter((d) => d.isDuplicate).length };
};

export const removeReviewItems = deleteReviewItemsBatchFromSupabase;

export const runPacedStudyCardQueue = async (params: {
  project: ReviewProject;
  targetItems: ReviewScreeningItem[];
  libraryMap: Map<string, LibraryItem>;
  existingCardByItemId: Map<string, LibraryStudyCard>;
  forceOverwriteLocked?: boolean;
  delayMs?: number;
  persistToDb?: boolean;
  signal?: AbortSignal;
  onItemProgress: (progress: {
    completed: number;
    total: number;
    currentTitle: string;
    card?: LibraryStudyCard;
    errorItemId?: string;
    errorMessage?: string;
  }) => void;
}): Promise<{ succeeded: number; failed: number; cancelled: boolean }> => {
  const {
    project,
    targetItems,
    libraryMap,
    existingCardByItemId,
    forceOverwriteLocked = false,
    delayMs = 3500,
    persistToDb = false,
    signal,
    onItemProgress,
  } = params;

  const queue = targetItems.filter((item) => {
    const existing = existingCardByItemId.get(item.id);
    if (!existing) return true;
    if (existing.manualLocked && !forceOverwriteLocked) return false;
    return existing.extractionStatus !== 'done';
  });

  let succeeded = 0;
  let failed = 0;

  for (let i = 0; i < queue.length; i++) {
    if (signal?.aborted) {
      return { succeeded, failed, cancelled: true };
    }

    const item = queue[i];
    const existing = existingCardByItemId.get(item.id);
    onItemProgress({
      completed: i,
      total: queue.length,
      currentTitle: item.title,
    });

    try {
      let libItem = item.libraryItemId ? libraryMap.get(item.libraryItemId) || null : null;
      if (item.libraryItemId && !libItem) {
        const fetched = await fetchLibraryItemsByIdsFromSupabase([item.libraryItemId]);
        libItem = fetched[0] || null;
      }

      let rawSourceText = '';
      if (libItem?.extractedJsonId) {
        const shard = await fetchLibraryFileText(libItem.extractedJsonId, libItem.storageNodeUrl);
        rawSourceText = shard?.fullText || shard?.content || '';
      }

      const card = await extractStudyCardWithAi({
        reviewItem: item,
        libraryItem: libItem,
        rawSourceText,
        centralQuestion: project.centralQuestion,
        existingCardId: existing?.id,
        signal,
      });

      if (persistToDb) {
        await upsertStudyCardToSupabase(card);
      }
      succeeded++;
      onItemProgress({
        completed: i + 1,
        total: queue.length,
        currentTitle: item.title,
        card,
      });
    } catch (err: any) {
      if (signal?.aborted) {
        return { succeeded, failed, cancelled: true };
      }
      failed++;
      const msg = err?.message || 'Extraction failed';
      const nowIso = new Date().toISOString();
      const failedCard: LibraryStudyCard = existing
        ? {
            ...existing,
            extractionStatus: 'failed',
            extractionError: msg,
            updatedAt: nowIso,
          }
        : {
            id: crypto.randomUUID(),
            libraryItemId: item.libraryItemId || '',
            reviewItemId: item.libraryItemId ? '' : item.id,
            coverageType: item.libraryItemId ? 'full_text' : 'abstract_only',
            confidenceLevel: 'low',
            extractionStatus: 'failed',
            extractionError: msg,
            manualLocked: false,
            researchQuestion: null,
            studyDesign: null,
            methodology: null,
            sampleScope: null,
            contextCountry: null,
            variablesOrIntervention: null,
            keyFindings: [],
            limitations: [],
            futureResearch: null,
            qualityAppraisal: null,
            evidenceQuotes: [],
            compactSummary: '',
            createdAt: nowIso,
            updatedAt: nowIso,
          };

      if (persistToDb) {
        await upsertStudyCardToSupabase(failedCard);
      }
      onItemProgress({
        completed: i + 1,
        total: queue.length,
        currentTitle: item.title,
        card: failedCard,
        errorItemId: item.id,
        errorMessage: msg,
      });
    }

    if (i < queue.length - 1 && !signal?.aborted) {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, delayMs);
        signal?.addEventListener(
          'abort',
          () => {
            window.clearTimeout(timer);
            resolve();
          },
          { once: true }
        );
      });
    }
  }

  return { succeeded, failed, cancelled: Boolean(signal?.aborted) };
};

export const prepareManualStudyCard = (
  card: LibraryStudyCard,
  meta: { title: string; authors?: string[]; year?: string }
): LibraryStudyCard => ({
  ...card,
  manualLocked: true,
  extractionStatus: 'done',
  extractionError: '',
  compactSummary: buildStudyCardCompactSummary(card, meta),
  updatedAt: new Date().toISOString(),
});

export const saveManualStudyCard = async (
  card: LibraryStudyCard,
  meta: { title: string; authors?: string[]; year?: string }
): Promise<LibraryStudyCard | null> => {
  const updated = prepareManualStudyCard(card, meta);
  const ok = await upsertStudyCardToSupabase(updated);
  return ok ? updated : null;
};

export const clusterThemesLocally = async (params: {
  project: ReviewProject;
  includedItems: ReviewScreeningItem[];
  cardByItemId: Map<string, LibraryStudyCard>;
  signal?: AbortSignal;
}): Promise<ReviewThemeGroup[]> => {
  const proposals = await clusterReviewThemesWithAi(params);
  if (proposals.length === 0) {
    return [];
  }

  const nowIso = new Date().toISOString();
  return proposals.map((p, idx) => ({
    id: crypto.randomUUID(),
    projectId: params.project.id,
    name: p.name,
    description: p.description,
    sortOrder: idx,
    reviewItemIds: p.reviewItemIds,
    consensusPoints: [],
    contradictionPoints: [],
    methodologyGaps: [],
    blueprintOutline: [],
    synthesisNarrative: '',
    citedItemIds: [],
    isGenerated: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
};

export const autoClusterAndSaveThemes = async (params: {
  project: ReviewProject;
  includedItems: ReviewScreeningItem[];
  cardByItemId: Map<string, LibraryStudyCard>;
  signal?: AbortSignal;
}): Promise<ReviewThemeGroup[]> => {
  const themes = await clusterThemesLocally(params);
  if (themes.length === 0) return [];

  const cleared = await deleteReviewThemesByProjectFromSupabase(params.project.id);
  if (!cleared) {
    throw new Error('Failed to clear previous thematic clusters before saving new ones.');
  }
  await upsertReviewThemesBatchToSupabase(themes);
  return themes;
};

export const generateThemeBlueprintLocally = async (params: {
  project: ReviewProject;
  theme: ReviewThemeGroup;
  allIncludedItems: ReviewScreeningItem[];
  cardByItemId: Map<string, LibraryStudyCard>;
  signal?: AbortSignal;
}): Promise<ReviewThemeGroup> => {
  const themeIdSet = new Set(params.theme.reviewItemIds);
  const themeItems = params.allIncludedItems.filter((i) => themeIdSet.has(i.id));
  const result = await generateThemeBlueprintWithAi({
    project: params.project,
    theme: params.theme,
    themeItems,
    cardByItemId: params.cardByItemId,
    signal: params.signal,
  });

  return {
    ...params.theme,
    consensusPoints: result.consensusPoints,
    contradictionPoints: result.contradictionPoints,
    methodologyGaps: result.methodologyGaps,
    blueprintOutline: result.blueprintOutline,
    synthesisNarrative: result.synthesisNarrative,
    citedItemIds: result.citedItemIds,
    isGenerated: true,
    updatedAt: new Date().toISOString(),
  };
};

export const generateAndSaveThemeBlueprint = async (params: {
  project: ReviewProject;
  theme: ReviewThemeGroup;
  allIncludedItems: ReviewScreeningItem[];
  cardByItemId: Map<string, LibraryStudyCard>;
  signal?: AbortSignal;
}): Promise<ReviewThemeGroup> => {
  const updated = await generateThemeBlueprintLocally(params);
  await upsertReviewThemesBatchToSupabase([updated]);
  return updated;
};

export const persistReviewWorkspaceChanges = async (params: {
  upsertedItems: ReviewScreeningItem[];
  deletedItemIds: string[];
  upsertedCards: LibraryStudyCard[];
  upsertedThemes: ReviewThemeGroup[];
  deletedThemeIds: string[];
}): Promise<boolean> => {
  if (params.upsertedItems.length > 0) {
    const ok = await upsertReviewItemsBatchToSupabase(params.upsertedItems);
    if (!ok) return false;
  }
  if (params.deletedItemIds.length > 0) {
    const ok = await deleteReviewItemsBatchFromSupabase(params.deletedItemIds);
    if (!ok) return false;
  }
  for (const card of params.upsertedCards) {
    const ok = await upsertStudyCardToSupabase(card);
    if (!ok) return false;
  }
  for (const themeId of params.deletedThemeIds) {
    const ok = await deleteReviewThemeFromSupabase(themeId);
    if (!ok) return false;
  }
  if (params.upsertedThemes.length > 0) {
    const ok = await upsertReviewThemesBatchToSupabase(params.upsertedThemes);
    if (!ok) return false;
  }
  return true;
};

export const saveThemesBatch = upsertReviewThemesBatchToSupabase;
export const removeTheme = deleteReviewThemeFromSupabase;
