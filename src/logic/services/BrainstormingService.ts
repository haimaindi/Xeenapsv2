import {
  BrainstormingItem,
  BrainstormingRecommendedRef,
  FileFormat,
  LibraryItem,
  LibraryType,
  SourceType,
  TracerProject,
  TracerReference,
  TracerStatus,
} from '@logic/types';
import { searchAcademicPapers } from './academicSearchService';
import {
  BrainstormingQueryFilters,
  deleteBrainstormingFromSupabase,
  fetchBrainstormingByIdFromSupabase,
  fetchBrainstormingLookaheadFromSupabase,
  fetchBrainstormingPaginatedFromSupabase,
  normalizeBrainstormingRow,
  patchBrainstormingFavoriteInSupabase,
  upsertBrainstormingToSupabase,
} from './BrainstormingSupabaseService';
import {
  BrainstormingFieldKey,
  generateBrainstormingAbstract,
  regenerateBrainstormingField,
  synthesizeBrainstormingConcept,
  translateBrainstormingFieldText,
} from './BrainstormingAiService';

export {
  generateBrainstormingAbstract,
  regenerateBrainstormingField,
  synthesizeBrainstormingConcept,
  translateBrainstormingFieldText,
};
export type { BrainstormingFieldKey };
import {
  createSafeResearchId,
  deleteTracerProject,
  saveProjectReference,
  saveTracerProject,
} from './TracerService';
import { saveLibraryItemWithShard } from './LibrarySupabaseService';
import { fetchLibraryPaginatedFromSupabase } from './LibrarySupabaseService';

/**
 * XEENAPS BRAINSTORMING SERVICE
 * - CRUD & Lookahead Pagination -> Supabase
 * - Concept & OpenAlex Query Synthesis -> Universal AI Service
 * - Real-time Literature Grounding -> OpenAlex REST API
 * - Promote to Research -> Creates TracerProject + LibraryItems + TracerReferences
 */

export const createSafeBrainstormingId = (): string => createSafeResearchId();

export const fetchBrainstormingPaginated = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  sortKey: string = 'created_at',
  sortDir: string = 'desc',
  _signal?: AbortSignal
): Promise<{ items: BrainstormingItem[]; totalCount: number }> => {
  return await fetchBrainstormingPaginatedFromSupabase(page, limit, search, sortKey, sortDir);
};

export const fetchBrainstormingPaginatedLookahead = async (
  page: number = 1,
  limit: number = 24,
  search: string = '',
  filters?: BrainstormingQueryFilters,
  sortKey: string = 'created_at',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: BrainstormingItem[]; hasMore: boolean }> => {
  return await fetchBrainstormingLookaheadFromSupabase(
    page,
    limit,
    search,
    filters,
    sortKey,
    sortDir,
    signal
  );
};

export const fetchBrainstormingById = async (
  id: string
): Promise<BrainstormingItem | null> => {
  return await fetchBrainstormingByIdFromSupabase(id);
};

export const saveBrainstorming = async (
  item: Partial<BrainstormingItem>
): Promise<boolean> => {
  const normalized = normalizeBrainstormingRow({
    ...item,
    id: item.id || createSafeBrainstormingId(),
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-brainstorming-updated', { detail: normalized }));
  }

  return await upsertBrainstormingToSupabase(normalized);
};

export const toggleBrainstormingFavorite = async (
  item: BrainstormingItem
): Promise<BrainstormingItem | null> => {
  const updated: BrainstormingItem = {
    ...item,
    isFavorite: !item.isFavorite,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-brainstorming-updated', { detail: updated }));
  }

  const ok = await patchBrainstormingFavoriteInSupabase(updated.id, updated.isFavorite);
  return ok ? updated : null;
};

export const deleteBrainstorming = async (id: string): Promise<boolean> => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-brainstorming-deleted', { detail: id }));
  }
  return await deleteBrainstormingFromSupabase(id);
};


const normalizeRefDedupKey = (ref: { doi?: string; paperId?: string; title?: string }): string => {
  const doi = (ref.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim().toLowerCase();
  if (doi) return `doi:${doi}`;
  const pid = (ref.paperId || '').trim().toLowerCase();
  if (pid) return `pid:${pid}`;
  return `title:${(ref.title || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
};

export interface RunOpenAlexQueriesOptions {
  preserveUnselected?: boolean;
}

/**
 * Executes 1..N OpenAlex search queries in parallel, deduplicates results,
 * preserves `isSelected` flags (and optionally unselected prior results on single-query runs),
 * and prioritizes Open Access.
 */
export const runOpenAlexQueriesForBrainstorming = async (
  queries: string[],
  existingRefs: BrainstormingRecommendedRef[] = [],
  perQueryLimit: number = 8,
  signal?: AbortSignal,
  options?: RunOpenAlexQueriesOptions
): Promise<BrainstormingRecommendedRef[]> => {
  const cleanQueries = queries.map((q) => q.trim()).filter(Boolean);
  if (cleanQueries.length === 0) return existingRefs;

  const preserveUnselected = Boolean(options?.preserveUnselected);
  const preservedMap = new Map<string, BrainstormingRecommendedRef>();
  for (const prev of existingRefs) {
    if (prev.isSelected || preserveUnselected) {
      preservedMap.set(normalizeRefDedupKey(prev), prev);
    }
  }

  const results = await Promise.allSettled(
    cleanQueries.map((q) =>
      searchAcademicPapers(
        {
          query: q,
          page: 1,
          limit: perQueryLimit,
          sortBy: 'relevance',
          searchField: 'all',
        },
        signal
      ).then((res) => ({ query: q, items: res.items || [] }))
    )
  );

  const mergedMap = new Map<string, BrainstormingRecommendedRef>();

  // Preserve user-selected items (and existing refs when merging incrementally)
  for (const [key, prevRef] of preservedMap.entries()) {
    mergedMap.set(key, prevRef);
  }

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    const { query, items } = res.value;
    for (const art of items) {
      const candidate: BrainstormingRecommendedRef = {
        paperId: art.paperId || `oa_${Math.random().toString(36).slice(2, 10)}`,
        title: art.title || 'Untitled Publication',
        authors: Array.isArray(art.authors)
          ? art.authors.map((a) => a.name).filter(Boolean)
          : [],
        year: Number(art.year || 0),
        venue: art.venue || '',
        doi: art.doi || '',
        url: art.url || '',
        oaUrl: art.oaUrl,
        pdfUrl: art.pdfUrl,
        abstract: art.abstract || '',
        citationCount: Number(art.citationCount || 0),
        isOpenAccess: Boolean(art.isOpenAccess),
        isSelected: false,
        queryUsed: query,
      };
      const key = normalizeRefDedupKey(candidate);
      if (!mergedMap.has(key)) {
        mergedMap.set(key, candidate);
      }
    }
  }

  const all = Array.from(mergedMap.values());
  // Sort: Selected first, then Open Access, then higher citation count
  all.sort((a, b) => {
    if (a.isSelected !== b.isSelected) return a.isSelected ? -1 : 1;
    if (Boolean(a.isOpenAccess) !== Boolean(b.isOpenAccess)) return a.isOpenAccess ? -1 : 1;
    return (b.citationCount || 0) - (a.citationCount || 0);
  });

  return all;
};

/**
 * Promotes a Brainstorming session into a full Research Project (TracerProject):
 * 1. Creates the TracerProject with Identity fields populated.
 * 2. Ensures each selected OpenAlex reference exists in `library_items` (creates minimal LibraryItem if new).
 * 3. Links each reference as a `TracerReference` inside the new project's References tab.
 * 4. Marks the Brainstorming session as `Ready for Research`, `isUsed = true`, and saves `linkedResearchId`.
 */
export const promoteBrainstormingToResearch = async (
  session: BrainstormingItem,
  existingLibraryItems: LibraryItem[] = []
): Promise<{ project: TracerProject; linkedRefsCount: number }> => {
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);
  const projectId = createSafeResearchId();

  const resolvedTitle = (
    session.proposedTitle ||
    session.titleProposals?.[0] ||
    session.label ||
    'Untitled Research Project'
  ).trim();
  const resolvedLabel = (session.label || resolvedTitle.slice(0, 48)).trim();

  const anglesText =
    session.explorationAngles && session.explorationAngles.length > 0
      ? session.explorationAngles.map((a) => `- ${a}`).join('\n')
      : '';

  const combinedProblem = [session.problemStatement.trim(), anglesText]
    .filter(Boolean)
    .join('\n\n');

  const resolvedQuestions = (
    session.researchQuestion ||
    (session.investigationQuestions || []).join('\n') ||
    ''
  ).trim();

  const newProject: TracerProject = {
    id: projectId,
    label: resolvedLabel,
    title: resolvedTitle,
    topic: (session.keyVariables || []).slice(0, 3).join(', '),
    problemStatement: combinedProblem,
    researchGap: (session.researchGap || '').trim(),
    researchQuestion: resolvedQuestions,
    methodology: (session.methodology || '').trim(),
    population: (session.population || '').trim(),
    keywords: Array.isArray(session.keywords) ? session.keywords : [],
    category: 'Research',
    authors: [],
    startDate: todayIso,
    estEndDate: '',
    status: TracerStatus.IN_PROGRESS,
    progress: 0,
    linkedPublicationIds: [],
    externalPublications: [],
    vault_items: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const projectSaved = await saveTracerProject(newProject);
  if (!projectSaved) {
    throw new Error('Failed to create Research project in database.');
  }

  const selectedRefs = (session.recommendedReferences || []).filter((r) => r.isSelected);
  let linkedRefsCount = 0;

  for (const ref of selectedRefs) {
    const cleanDoi = (ref.doi || '').replace(/^https?:\/\/doi\.org\//i, '').trim().toLowerCase();
    const cleanTitle = (ref.title || '').trim().toLowerCase();

    const matchedLib = existingLibraryItems.find((lib) => {
      const libDoi = (lib.doi || lib.identifiers?.doi || '')
        .replace(/^https?:\/\/doi\.org\//i, '')
        .trim()
        .toLowerCase();
      if (cleanDoi && libDoi && cleanDoi === libDoi) return true;
      return cleanTitle && (lib.title || '').trim().toLowerCase() === cleanTitle;
    });

    let collectionId = matchedLib?.id || '';

    if (!collectionId) {
      const newLibId = createSafeResearchId();
      const targetUrl =
        ref.pdfUrl ||
        ref.oaUrl ||
        (ref.doi ? `https://doi.org/${ref.doi.replace(/^https?:\/\/doi\.org\//i, '')}` : ref.url) ||
        '';

      const newLibItem: LibraryItem = {
        id: newLibId,
        title: ref.title || 'Untitled Reference',
        type: LibraryType.LITERATURE,
        category: 'Original Research',
        topic: (session.keyVariables || [])[0] || session.label || 'Research Literature',
        subTopic: (session.keyVariables || [])[1] || '',
        authors: Array.isArray(ref.authors) ? ref.authors : [],
        publisher: ref.venue || 'OpenAlex',
        journalName: ref.venue || '',
        year: ref.year ? String(ref.year) : '',
        pubInfo: { journal: ref.venue || '' },
        identifiers: { doi: ref.doi || '' },
        doi: ref.doi || '',
        source: SourceType.LINK,
        format: FileFormat.URL,
        url: targetUrl,
        tags: {
          keywords: Array.isArray(session.keywords) ? session.keywords.slice(0, 7) : [],
          labels: ['Brainstorming', resolvedLabel].filter(Boolean),
        },
        abstract: ref.abstract || '',
        mainInfo: ref.abstract ? ref.abstract.slice(0, 800) : ref.title || '',
        isFavorite: false,
        isBookmarked: false,
        isFirstOpen: false,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const savedLibRes = await saveLibraryItemWithShard(newLibItem, {
        skipShardUpload: true,
      });

      if (savedLibRes.success) {
        collectionId = savedLibRes.item.id;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('xeenaps-library-updated', { detail: savedLibRes.item })
          );
        }
      }
    }

    if (collectionId) {
      const tracerRef: TracerReference = {
        id: createSafeResearchId(),
        projectId,
        collectionId,
        contentJsonId: '',
        storageNodeUrl: '',
        quotes: [],
        note: `Promoted from Brainstorming "${resolvedLabel}"${ref.queryUsed ? ` (OpenAlex Query: ${ref.queryUsed})` : ''}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const refSaved = await saveProjectReference(tracerRef);
      if (refSaved) {
        linkedRefsCount += 1;
      }
    }
  }

  const updatedSession: BrainstormingItem = {
    ...session,
    isUsed: true,
    sessionStatus: 'Ready for Research',
    linkedResearchId: projectId,
    updatedAt: new Date().toISOString(),
  };
  const saved = await saveBrainstorming(updatedSession);
  if (!saved) {
    await deleteTracerProject(projectId).catch(() => false);
    throw new Error('Failed to mark brainstorming session as promoted. Changes were rolled back.');
  }

  return { project: newProject, linkedRefsCount };
};

// Keep legacy helper functional for backward compatibility if called elsewhere
export const getInternalRecommendations = async (
  item: BrainstormingItem
): Promise<LibraryItem[]> => {
  try {
    const keywords = Array.isArray(item.keywords) ? item.keywords : [];
    const query = keywords.length > 0 ? keywords[0] : item.proposedTitle || '';
    if (!query) return [];

    const result = await fetchLibraryPaginatedFromSupabase(
      1,
      10,
      query,
      'Literature',
      'research'
    );

    return (result.items || []).filter(
      (lib) =>
        lib.title &&
        lib.title.trim() !== '' &&
        lib.title !== 'Untitled' &&
        lib.id !== item.id
    );
  } catch (error) {
    console.error('Internal Recs Error:', error);
    return [];
  }
};
