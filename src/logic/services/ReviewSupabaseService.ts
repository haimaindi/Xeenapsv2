import {
  LibraryItem,
  LibraryStudyCard,
  ReviewBlueprintSectionPoint,
  ReviewEvidenceQuote,
  ReviewProject,
  ReviewProjectStatus,
  ReviewProjectType,
  ReviewScreeningItem,
  ReviewScreeningStatus,
  ReviewThemeGroup,
} from '@logic/types';
import { getSupabase } from './supabaseClient';
import { getResearchDbClient } from '../libs/researchDbClient';
import { LIBRARY_LIST_COLUMNS, normalizeLibraryItem } from './LibrarySupabaseService';
import {
  executeResilientSelect,
  extractMissingSupabaseColumnName,
  isSupabaseColumnMismatchError,
} from '../utils/supabaseSelectHelper';
import {
  deleteJsonShard,
  hydrateManyWithConcurrency,
  readJsonShard,
  writeJsonShard,
} from './jsonShardHelper';
import { isValidS3AssetKey } from './unifiedStorageService';

export const REVIEW_PROJECT_LIST_COLUMNS = [
  'id',
  'title',
  'label',
  'review_type',
  'central_question',
  'topic',
  'citation_style',
  'status',
  'review_json_id',
  'corpus_json_id',
  'storage_node_url',
  'is_favorite',
  'created_at',
  'updated_at',
  'created_datetime',
  'updated_datetime',
].join(',');

export const REVIEW_ITEM_COLUMNS = [
  'id',
  'project_id',
  'library_item_id',
  'source_origin',
  'pdf_eligibility',
  'title',
  'authors',
  'year',
  'journal_name',
  'doi',
  'pmid',
  'arxiv_id',
  'url',
  'abstract',
  'keywords',
  'screening_status',
  'exclusion_reason',
  'is_duplicate',
  'duplicate_of_id',
  'reviewer_notes',
  'theme_id',
  'custom_tags',
  'created_datetime',
  'updated_datetime',
  'created_at',
  'updated_at',
].join(',');

export const REVIEW_LIBRARY_ITEM_COLUMNS = `${LIBRARY_LIST_COLUMNS},abstract`;

const nowAudit = () => {
  const iso = new Date().toISOString();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta';
  return {
    created_datetime: iso,
    updated_datetime: iso,
    created_at: iso,
    created_by: 'admin-01',
    created_timezone: tz,
    updated_at: iso,
    updated_by: 'admin-01',
    updated_timezone: tz,
  };
};

const upsertRowsWithColumnFallback = async (
  client: any,
  table: string,
  payload: Record<string, any> | Record<string, any>[],
  onConflict: string = 'id'
): Promise<{ error: any }> => {
  const isBatch = Array.isArray(payload);
  let activePayload: any = isBatch ? payload.map((r) => ({ ...r })) : { ...payload };
  let res = await client.from(table).upsert(activePayload, { onConflict });

  for (let attempt = 0; res.error && isSupabaseColumnMismatchError(res.error) && attempt < 12; attempt++) {
    const missingCol = extractMissingSupabaseColumnName(res.error);
    if (!missingCol || missingCol === 'id') break;

    const sampleRow = isBatch ? activePayload[0] : activePayload;
    if (!sampleRow) break;
    const matchingKey = Object.keys(sampleRow).find(
      (k) => k.toLowerCase() === missingCol.toLowerCase()
    );
    if (!matchingKey) break;

    if (isBatch) {
      activePayload = activePayload.map((r: Record<string, any>) => {
        const clone = { ...r };
        delete clone[matchingKey];
        return clone;
      });
    } else {
      delete activePayload[matchingKey];
    }

    res = await client.from(table).upsert(activePayload, { onConflict });
  }

  return res;
};

const normalizeProjectCitationStyle = (raw?: string): string => {
  const trimmed = String(raw || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'apa') return 'APA 7th Edition';
  return trimmed;
};

const normalizeProject = (row: any): ReviewProject => ({
  id: String(row.id || ''),
  title: String(row.title || ''),
  label: String(row.label || ''),
  reviewType: (row.review_type as ReviewProjectType) || 'Systematic',
  centralQuestion: String(row.central_question || ''),
  topic: String(row.topic || ''),
  inclusionCriteria: String(row.inclusion_criteria || ''),
  exclusionCriteria: String(row.exclusion_criteria || ''),
  includeKeywords: Array.isArray(row.include_keywords) ? row.include_keywords : [],
  excludeKeywords: Array.isArray(row.exclude_keywords) ? row.exclude_keywords : [],
  citationStyle: normalizeProjectCitationStyle(row.citation_style),
  status: (row.status as ReviewProjectStatus) || 'Screening',
  reviewJsonId: String(row.review_json_id || ''),
  corpusJsonId: String(row.corpus_json_id || ''),
  storageNodeUrl: String(row.storage_node_url || ''),
  isFavorite: Boolean(row.is_favorite),
  createdAt: String(row.created_at || row.created_datetime || new Date().toISOString()),
  updatedAt: String(row.updated_at || row.updated_datetime || new Date().toISOString()),
});

const normalizeScreeningItem = (row: any): ReviewScreeningItem => ({
  id: String(row.id || ''),
  projectId: String(row.project_id || ''),
  libraryItemId: String(row.library_item_id || ''),
  sourceOrigin: (row.source_origin as any) || 'library',
  pdfEligibility: (row.pdf_eligibility as any) || 'abstract_only',
  title: String(row.title || ''),
  authors: Array.isArray(row.authors) ? row.authors : [],
  year: String(row.year || ''),
  journalName: String(row.journal_name || ''),
  doi: String(row.doi || ''),
  pmid: String(row.pmid || ''),
  arxivId: String(row.arxiv_id || ''),
  url: String(row.url || ''),
  abstract: String(row.abstract || ''),
  keywords: Array.isArray(row.keywords) ? row.keywords : [],
  screeningStatus: (row.screening_status as ReviewScreeningStatus) || 'Undecided',
  exclusionReason: String(row.exclusion_reason || ''),
  isDuplicate: Boolean(row.is_duplicate),
  duplicateOfId: String(row.duplicate_of_id || ''),
  reviewerNotes: String(row.reviewer_notes || ''),
  themeId: String(row.theme_id || ''),
  customTags: Array.isArray(row.custom_tags) ? row.custom_tags : [],
  createdAt: String(row.created_at || row.created_datetime || new Date().toISOString()),
  updatedAt: String(row.updated_at || row.updated_datetime || new Date().toISOString()),
});

const normalizeStudyCard = (row: any): LibraryStudyCard => ({
  id: String(row.id || ''),
  libraryItemId: String(row.library_item_id || ''),
  reviewItemId: String(row.review_item_id || ''),
  coverageType: (row.coverage_type as any) || 'abstract_only',
  confidenceLevel: (row.confidence_level as any) || 'medium',
  extractionStatus: (row.extraction_status as any) || 'pending',
  extractionError: String(row.extraction_error || ''),
  manualLocked: Boolean(row.manual_locked),
  researchQuestion: row.research_question ?? null,
  studyDesign: row.study_design ?? null,
  methodology: row.methodology ?? null,
  sampleScope: row.sample_scope ?? null,
  contextCountry: row.context_country ?? null,
  variablesOrIntervention: row.variables_or_intervention ?? null,
  keyFindings: Array.isArray(row.key_findings) ? row.key_findings : [],
  limitations: Array.isArray(row.limitations) ? row.limitations : [],
  futureResearch: row.future_research ?? null,
  qualityAppraisal: row.quality_appraisal ?? null,
  evidenceQuotes: Array.isArray(row.evidence_quotes) ? (row.evidence_quotes as ReviewEvidenceQuote[]) : [],
  compactSummary: String(row.compact_summary || ''),
  aiProvider: String(row.ai_provider || ''),
  aiModel: String(row.ai_model || ''),
  extractedAt: row.extracted_at ? String(row.extracted_at) : undefined,
  cardJsonId: String(row.card_json_id || row.cardJsonId || ''),
  storageNodeUrl: String(row.storage_node_url || row.storageNodeUrl || ''),
  createdAt: String(row.created_at || row.created_datetime || new Date().toISOString()),
  updatedAt: String(row.updated_at || row.updated_datetime || new Date().toISOString()),
});

const normalizeThemeGroup = (row: any): ReviewThemeGroup => ({
  id: String(row.id || ''),
  projectId: String(row.project_id || ''),
  name: String(row.name || ''),
  description: String(row.description || ''),
  sortOrder: Number(row.sort_order) || 0,
  reviewItemIds: Array.isArray(row.review_item_ids) ? row.review_item_ids : [],
  consensusPoints: Array.isArray(row.consensus_points) ? row.consensus_points : [],
  contradictionPoints: Array.isArray(row.contradiction_points) ? row.contradiction_points : [],
  methodologyGaps: Array.isArray(row.methodology_gaps) ? row.methodology_gaps : [],
  blueprintOutline: Array.isArray(row.blueprint_outline)
    ? (row.blueprint_outline as ReviewBlueprintSectionPoint[])
    : [],
  synthesisNarrative: String(row.synthesis_narrative || ''),
  citedItemIds: Array.isArray(row.cited_item_ids) ? row.cited_item_ids : [],
  isGenerated: Boolean(row.is_generated),
  themeJsonId: String(row.theme_json_id || row.themeJsonId || ''),
  storageNodeUrl: String(row.storage_node_url || row.storageNodeUrl || ''),
  createdAt: String(row.created_at || row.created_datetime || new Date().toISOString()),
  updatedAt: String(row.updated_at || row.updated_datetime || new Date().toISOString()),
});

// --- REVIEW PROJECTS ---

export const fetchReviewProjectsPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 12,
  search: string = '',
  reviewTypeFilter: string = 'All',
  sortKey: string = 'updated_at',
  sortDir: string = 'desc'
): Promise<{ items: ReviewProject[]; totalCount: number }> => {
  const client = getResearchDbClient();
  if (!client) return { items: [], totalCount: 0 };

  const mappedSort = sortKey === 'createdAt' ? 'created_at' : sortKey === 'updatedAt' ? 'updated_at' : sortKey;
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, count, error } = await executeResilientSelect(
    REVIEW_PROJECT_LIST_COLUMNS,
    async (activeColumns) => {
      let query = client.from('review_projects').select(activeColumns, { count: 'exact' });
      if (search.trim()) {
        const clean = search.trim().toLowerCase();
        query = query.ilike('search_all', `%${clean}%`);
      }
      if (reviewTypeFilter && reviewTypeFilter !== 'All') {
        query = query.eq('review_type', reviewTypeFilter);
      }
      return await query
        .order(mappedSort, { ascending: sortDir === 'asc' })
        .range(from, to);
    }
  );

  if (error) {
    console.error('[ReviewSupabaseService] fetchReviewProjects error:', error.message);
    return { items: [], totalCount: 0 };
  }
  return {
    items: (data || []).map(normalizeProject),
    totalCount: count || 0,
  };
};

export const fetchReviewProjectByIdFromSupabase = async (id: string): Promise<ReviewProject | null> => {
  const client = getResearchDbClient();
  if (!client || !id) return null;
  const { data, error } = await client.from('review_projects').select('*').eq('id', id).maybeSingle();
  if (error || !data) return null;
  return normalizeProject(data);
};

export const upsertReviewProjectToSupabase = async (project: ReviewProject): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client) return false;
  const audit = nowAudit();
  const payload: Record<string, any> = {
    id: project.id,
    title: project.title || '',
    label: project.label || '',
    review_type: project.reviewType || 'Systematic',
    central_question: project.centralQuestion || '',
    topic: project.topic || '',
    inclusion_criteria: project.inclusionCriteria || '',
    exclusion_criteria: project.exclusionCriteria || '',
    include_keywords: project.includeKeywords || [],
    exclude_keywords: project.excludeKeywords || [],
    citation_style: normalizeProjectCitationStyle(project.citationStyle),
    status: project.status || 'Screening',
    review_json_id: project.reviewJsonId || '',
    corpus_json_id: project.corpusJsonId || '',
    storage_node_url: project.storageNodeUrl || '',
    is_favorite: Boolean(project.isFavorite),
    created_datetime: project.createdAt || audit.created_datetime,
    updated_datetime: audit.updated_datetime,
    created_at: project.createdAt || audit.created_at,
    created_by: audit.created_by,
    created_timezone: audit.created_timezone,
    updated_at: audit.updated_at,
    updated_by: audit.updated_by,
    updated_timezone: audit.updated_timezone,
  };

  const { error } = await upsertRowsWithColumnFallback(client, 'review_projects', payload, 'id');
  if (error) {
    console.error('[ReviewSupabaseService] upsertReviewProject error:', error.message);
    return false;
  }
  return true;
};

export const deleteReviewProjectFromSupabase = async (id: string): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || !id) return false;

  try {
    const [{ data: projRow }, { data: themeRows }] = await Promise.all([
      client
        .from('review_projects')
        .select('corpus_json_id,review_json_id,storage_node_url')
        .eq('id', id)
        .maybeSingle(),
      client
        .from('review_themes')
        .select('theme_json_id,storage_node_url')
        .eq('project_id', id),
    ]);

    if (projRow) {
      const nodeUrl = String((projRow as any).storage_node_url || '');
      await deleteJsonShard(String((projRow as any).corpus_json_id || ''), nodeUrl);
      await deleteJsonShard(String((projRow as any).review_json_id || ''), nodeUrl);
    }
    if (Array.isArray(themeRows)) {
      await hydrateManyWithConcurrency(
        themeRows,
        async (row: any) => {
          await deleteJsonShard(String(row.theme_json_id || ''), String(row.storage_node_url || ''));
        },
        4
      );
    }
  } catch {
    // Non-blocking S3 shard cleanup
  }

  const { error } = await client.from('review_projects').delete().eq('id', id);
  return !error;
};

// --- REVIEW SCREENING ITEMS & BUNDLED PROJECT CORPUS SHARD ---

interface ReviewCorpusShardPayload {
  version: number;
  projectId: string;
  updatedAt: string;
  abstracts: Record<string, string>;
}

const fetchProjectCorpusPointer = async (
  client: any,
  projectId: string
): Promise<{ corpusJsonId: string; storageNodeUrl: string }> => {
  try {
    const { data } = await client
      .from('review_projects')
      .select('corpus_json_id,storage_node_url')
      .eq('id', projectId)
      .maybeSingle();
    if (data) {
      return {
        corpusJsonId: String((data as any).corpus_json_id || ''),
        storageNodeUrl: String((data as any).storage_node_url || ''),
      };
    }
  } catch {
    // Column might not exist yet before DB Sync
  }
  return { corpusJsonId: '', storageNodeUrl: '' };
};

const hydrateReviewItemsFromCorpus = async (
  client: any,
  projectId: string,
  items: ReviewScreeningItem[]
): Promise<ReviewScreeningItem[]> => {
  if (!items.length || items.every((i) => Boolean(i.abstract?.trim()))) {
    return items;
  }

  const pointer = await fetchProjectCorpusPointer(client, projectId);
  if (!isValidS3AssetKey(pointer.corpusJsonId)) {
    return items;
  }

  const shard = await readJsonShard<ReviewCorpusShardPayload>({
    jsonId: pointer.corpusJsonId,
    nodeUrl: pointer.storageNodeUrl,
    kind: 'review_corpus',
  });
  if (!shard?.abstracts || typeof shard.abstracts !== 'object') {
    return items;
  }

  return items.map((item) => {
    if (item.abstract?.trim()) return item;
    const restored = shard.abstracts[item.id];
    return restored ? { ...item, abstract: restored } : item;
  });
};

const mergeProjectCorpusAbstractsToS3 = async (
  client: any,
  projectId: string,
  incomingAbstracts: Record<string, string>
): Promise<boolean> => {
  const incomingEntries = Object.entries(incomingAbstracts).filter(([, abs]) => Boolean(abs.trim()));
  const pointer = await fetchProjectCorpusPointer(client, projectId);
  const hasExistingCorpus = isValidS3AssetKey(pointer.corpusJsonId);

  if (incomingEntries.length === 0) {
    return hasExistingCorpus;
  }

  let existingAbstracts: Record<string, string> = {};
  if (hasExistingCorpus) {
    const existingShard = await readJsonShard<ReviewCorpusShardPayload>({
      jsonId: pointer.corpusJsonId,
      nodeUrl: pointer.storageNodeUrl,
      kind: 'review_corpus',
    });
    if (existingShard?.abstracts && typeof existingShard.abstracts === 'object') {
      existingAbstracts = existingShard.abstracts;
    }
  }

  // Skip unnecessary S3 PUT if all incoming abstracts are already identical in the existing bundle
  const hasChanges =
    !hasExistingCorpus ||
    incomingEntries.some(([id, abs]) => existingAbstracts[id] !== abs);

  if (!hasChanges) {
    return true;
  }

  const mergedAbstracts: Record<string, string> = {
    ...existingAbstracts,
  };
  for (const [id, abs] of incomingEntries) {
    mergedAbstracts[id] = abs;
  }

  const res = await writeJsonShard<ReviewCorpusShardPayload>({
    kind: 'review_corpus',
    prefix: 'review_corpus',
    id: projectId,
    payload: {
      version: 1,
      projectId,
      updatedAt: new Date().toISOString(),
      abstracts: mergedAbstracts,
    },
    previousKey: pointer.corpusJsonId,
    previousNodeUrl: pointer.storageNodeUrl,
  });

  if (res.sharded && isValidS3AssetKey(res.jsonId)) {
    try {
      const patchRes = await client
        .from('review_projects')
        .update({
          corpus_json_id: res.jsonId,
          storage_node_url: res.nodeUrl,
          updated_at: new Date().toISOString(),
          updated_datetime: new Date().toISOString(),
        })
        .eq('id', projectId);
      if (patchRes.error && isSupabaseColumnMismatchError(patchRes.error)) {
        return false;
      }
      return !patchRes.error;
    } catch {
      return false;
    }
  }

  return hasExistingCorpus;
};

export const fetchAllReviewItemsForProjectFromSupabase = async (
  projectId: string
): Promise<ReviewScreeningItem[]> => {
  const client = getResearchDbClient();
  if (!client || !projectId) return [];

  // Paginated batch loop to bypass PostgREST 1,000-row cap safely for thousands of screening records
  const batchSize = 1000;
  let from = 0;
  const allRows: ReviewScreeningItem[] = [];

  while (true) {
    const { data, error } = await executeResilientSelect(
      REVIEW_ITEM_COLUMNS,
      async (activeColumns) =>
        await client
          .from('review_items')
          .select(activeColumns)
          .eq('project_id', projectId)
          .order('created_at', { ascending: false })
          .range(from, from + batchSize - 1)
    );

    if (error) {
      console.error('[ReviewSupabaseService] fetchAllReviewItems error:', error.message);
      break;
    }
    const batch = (data || []).map(normalizeScreeningItem);
    allRows.push(...batch);
    if (batch.length < batchSize) break;
    from += batchSize;
  }

  return await hydrateReviewItemsFromCorpus(client, projectId, allRows);
};

export const fetchReviewItemsPaginatedFromSupabase = async (
  projectId: string,
  page: number = 1,
  limit: number = 25,
  search: string = '',
  statusFilter: string = 'All'
): Promise<{ items: ReviewScreeningItem[]; totalCount: number }> => {
  const client = getResearchDbClient();
  if (!client || !projectId) return { items: [], totalCount: 0 };

  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const { data, count, error } = await executeResilientSelect(
    REVIEW_ITEM_COLUMNS,
    async (activeColumns) => {
      let query = client
        .from('review_items')
        .select(activeColumns, { count: 'exact' })
        .eq('project_id', projectId);

      if (search.trim()) {
        query = query.ilike('search_all', `%${search.trim().toLowerCase()}%`);
      }
      if (statusFilter === 'Duplicates') {
        query = query.eq('is_duplicate', true);
      } else if (statusFilter && statusFilter !== 'All') {
        query = query.eq('screening_status', statusFilter);
      }

      return await query
        .order('created_at', { ascending: false })
        .range(from, to);
    }
  );

  if (error) {
    console.error('[ReviewSupabaseService] fetchReviewItemsPaginated error:', error.message);
    return { items: [], totalCount: 0 };
  }
  const normalized = (data || []).map(normalizeScreeningItem);
  const hydrated = await hydrateReviewItemsFromCorpus(client, projectId, normalized);
  return {
    items: hydrated,
    totalCount: count || 0,
  };
};

export const upsertReviewItemsBatchToSupabase = async (
  items: ReviewScreeningItem[]
): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || items.length === 0) return false;
  const audit = nowAudit();

  // Bundle all abstracts per project into ONE S3 JSON file (prevents N Class A PUTs on batch imports)
  const abstractsByProject = new Map<string, Record<string, string>>();
  for (const item of items) {
    if (!item.projectId) continue;
    let map = abstractsByProject.get(item.projectId);
    if (!map) {
      map = {};
      abstractsByProject.set(item.projectId, map);
    }
    if (item.abstract?.trim()) {
      map[item.id] = item.abstract.trim();
    }
  }

  const shardedProjects = new Set<string>();
  for (const [projectId, abstractsMap] of abstractsByProject.entries()) {
    const sharded = await mergeProjectCorpusAbstractsToS3(client, projectId, abstractsMap);
    if (sharded) shardedProjects.add(projectId);
  }

  const rows = items.map((item) => {
    const isSharded = shardedProjects.has(item.projectId);
    const abstractText = item.abstract || '';
    return {
      id: item.id,
      project_id: item.projectId,
      library_item_id: item.libraryItemId || '',
      source_origin: item.sourceOrigin || 'library',
      pdf_eligibility: item.pdfEligibility || 'abstract_only',
      title: item.title || '',
      authors: item.authors || [],
      year: item.year || '',
      journal_name: item.journalName || '',
      doi: item.doi || '',
      pmid: item.pmid || '',
      arxiv_id: item.arxivId || '',
      url: item.url || '',
      abstract: isSharded ? '' : abstractText,
      search_index: abstractText.replace(/\s+/g, ' ').trim().slice(0, 350),
      keywords: item.keywords || [],
      screening_status: item.screeningStatus || 'Undecided',
      exclusion_reason: item.exclusionReason || '',
      is_duplicate: Boolean(item.isDuplicate),
      duplicate_of_id: item.duplicateOfId || '',
      reviewer_notes: item.reviewerNotes || '',
      theme_id: item.themeId || '',
      custom_tags: item.customTags || [],
      created_datetime: item.createdAt || audit.created_datetime,
      updated_datetime: audit.updated_datetime,
      created_at: item.createdAt || audit.created_at,
      created_by: audit.created_by,
      created_timezone: audit.created_timezone,
      updated_at: audit.updated_at,
      updated_by: audit.updated_by,
      updated_timezone: audit.updated_timezone,
    };
  });

  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const { error } = await upsertRowsWithColumnFallback(client, 'review_items', chunk, 'id');
    if (error) {
      console.error('[ReviewSupabaseService] upsertReviewItemsBatch error:', error.message);
      return false;
    }
  }
  return true;
};

export const patchReviewItemInSupabase = async (
  id: string,
  patch: Record<string, any>
): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || !id) return false;
  const audit = nowAudit();
  const { error } = await client
    .from('review_items')
    .update({
      ...patch,
      updated_at: audit.updated_at,
      updated_datetime: audit.updated_datetime,
    })
    .eq('id', id);
  return !error;
};

export const deleteReviewItemsBatchFromSupabase = async (ids: string[]): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || ids.length === 0) return false;
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await client.from('review_items').delete().in('id', ids.slice(i, i + 200));
    if (error) return false;
  }
  return true;
};

// --- LIBRARY STUDY CARDS ---

interface StudyCardS3ShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  researchQuestion: string | null;
  studyDesign: string | null;
  methodology: string | null;
  sampleScope: string | null;
  contextCountry: string | null;
  variablesOrIntervention: string | null;
  keyFindings: string[];
  limitations: string[];
  futureResearch: string | null;
  qualityAppraisal: string | null;
  evidenceQuotes: ReviewEvidenceQuote[];
  compactSummary: string;
}

const hasHeavyStudyCardContent = (card: LibraryStudyCard): boolean =>
  Boolean(
    card.extractionStatus === 'done' ||
      card.manualLocked ||
      card.researchQuestion?.trim() ||
      card.methodology?.trim() ||
      card.sampleScope?.trim() ||
      card.variablesOrIntervention?.trim() ||
      card.futureResearch?.trim() ||
      card.qualityAppraisal?.trim() ||
      card.compactSummary?.trim() ||
      (card.keyFindings && card.keyFindings.length > 0) ||
      (card.limitations && card.limitations.length > 0) ||
      (card.evidenceQuotes && card.evidenceQuotes.length > 0)
  );

const hydrateStudyCardFromS3 = async (card: LibraryStudyCard): Promise<LibraryStudyCard> => {
  if (!isValidS3AssetKey(card.cardJsonId)) return card;
  const hasInlineHeavy = Boolean(
    card.researchQuestion ||
      card.methodology ||
      card.compactSummary ||
      (card.keyFindings && card.keyFindings.length > 0) ||
      (card.evidenceQuotes && card.evidenceQuotes.length > 0)
  );
  if (hasInlineHeavy) return card;

  const shard = await readJsonShard<StudyCardS3ShardPayload>({
    jsonId: card.cardJsonId,
    nodeUrl: card.storageNodeUrl,
    kind: 'review_card',
  });
  if (!shard || typeof shard !== 'object') return card;

  return {
    ...card,
    researchQuestion: shard.researchQuestion ?? card.researchQuestion,
    studyDesign: shard.studyDesign ?? card.studyDesign,
    methodology: shard.methodology ?? card.methodology,
    sampleScope: shard.sampleScope ?? card.sampleScope,
    contextCountry: shard.contextCountry ?? card.contextCountry,
    variablesOrIntervention: shard.variablesOrIntervention ?? card.variablesOrIntervention,
    keyFindings: Array.isArray(shard.keyFindings) ? shard.keyFindings : card.keyFindings,
    limitations: Array.isArray(shard.limitations) ? shard.limitations : card.limitations,
    futureResearch: shard.futureResearch ?? card.futureResearch,
    qualityAppraisal: shard.qualityAppraisal ?? card.qualityAppraisal,
    evidenceQuotes: Array.isArray(shard.evidenceQuotes) ? shard.evidenceQuotes : card.evidenceQuotes,
    compactSummary: shard.compactSummary ?? card.compactSummary,
  };
};

export const fetchStudyCardsByIdsFromSupabase = async (
  libraryItemIds: string[],
  reviewItemIds: string[] = []
): Promise<LibraryStudyCard[]> => {
  const client = getResearchDbClient();
  if (!client) return [];

  const cards: LibraryStudyCard[] = [];
  const seenIds = new Set<string>();

  const cleanLibIds = Array.from(new Set(libraryItemIds.map((x) => x.trim()).filter(Boolean)));
  for (let i = 0; i < cleanLibIds.length; i += 100) {
    const { data } = await client
      .from('library_study_cards')
      .select('*')
      .in('library_item_id', cleanLibIds.slice(i, i + 100));
    for (const row of data || []) {
      const card = normalizeStudyCard(row);
      if (!seenIds.has(card.id)) {
        seenIds.add(card.id);
        cards.push(card);
      }
    }
  }

  const cleanRevIds = Array.from(new Set(reviewItemIds.map((x) => x.trim()).filter(Boolean)));
  for (let i = 0; i < cleanRevIds.length; i += 100) {
    const { data } = await client
      .from('library_study_cards')
      .select('*')
      .in('review_item_id', cleanRevIds.slice(i, i + 100));
    for (const row of data || []) {
      const card = normalizeStudyCard(row);
      if (!seenIds.has(card.id)) {
        seenIds.add(card.id);
        cards.push(card);
      }
    }
  }

  return await hydrateManyWithConcurrency(cards, hydrateStudyCardFromS3, 5);
};

export const upsertStudyCardToSupabase = async (card: LibraryStudyCard): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client) return false;
  const audit = nowAudit();

  const libId = (card.libraryItemId || '').trim();
  const revId = libId ? '' : (card.reviewItemId || '').trim();
  let targetId = card.id;
  let previousKey = card.cardJsonId || '';
  let previousNodeUrl = card.storageNodeUrl || '';

  if (libId) {
    const { data: existingByLib } = await client
      .from('library_study_cards')
      .select('id,card_json_id,storage_node_url')
      .eq('library_item_id', libId)
      .maybeSingle()
      .then(async (res: any) =>
        res?.error && isSupabaseColumnMismatchError(res.error)
          ? await client.from('library_study_cards').select('id').eq('library_item_id', libId).maybeSingle()
          : res
      );
    if (existingByLib?.id) {
      targetId = String(existingByLib.id);
      if (!previousKey) previousKey = String((existingByLib as any).card_json_id || '');
      if (!previousNodeUrl) previousNodeUrl = String((existingByLib as any).storage_node_url || '');
    }
  } else if (revId) {
    const { data: existingByRev } = await client
      .from('library_study_cards')
      .select('id,card_json_id,storage_node_url')
      .eq('review_item_id', revId)
      .maybeSingle()
      .then(async (res: any) =>
        res?.error && isSupabaseColumnMismatchError(res.error)
          ? await client.from('library_study_cards').select('id').eq('review_item_id', revId).maybeSingle()
          : res
      );
    if (existingByRev?.id) {
      targetId = String(existingByRev.id);
      if (!previousKey) previousKey = String((existingByRev as any).card_json_id || '');
      if (!previousNodeUrl) previousNodeUrl = String((existingByRev as any).storage_node_url || '');
    }
  }

  if (targetId && targetId !== card.id) {
    card.id = targetId;
  }

  let cardJsonId = previousKey;
  let storageNodeUrl = previousNodeUrl;
  let shardedToS3 = false;

  if (hasHeavyStudyCardContent(card)) {
    const shardPayload: StudyCardS3ShardPayload = {
      version: 1,
      id: targetId,
      updatedAt: audit.updated_at,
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
    };

    const shardRes = await writeJsonShard({
      kind: 'review_card',
      prefix: 'review_card',
      id: targetId,
      payload: shardPayload,
      previousKey,
      previousNodeUrl,
    });
    if (shardRes.sharded && isValidS3AssetKey(shardRes.jsonId)) {
      cardJsonId = shardRes.jsonId;
      storageNodeUrl = shardRes.nodeUrl;
      shardedToS3 = true;
      card.cardJsonId = cardJsonId;
      card.storageNodeUrl = storageNodeUrl;
    }
  }

  const buildPayload = (resolvedId: string) => ({
    id: resolvedId,
    library_item_id: libId,
    review_item_id: revId,
    coverage_type: card.coverageType || 'abstract_only',
    confidence_level: card.confidenceLevel || 'medium',
    extraction_status: card.extractionStatus || 'pending',
    extraction_error: card.extractionError || '',
    manual_locked: Boolean(card.manualLocked),
    study_design: card.studyDesign ?? null,
    context_country: card.contextCountry ?? null,
    research_question: shardedToS3 ? null : (card.researchQuestion ?? null),
    methodology: shardedToS3 ? null : (card.methodology ?? null),
    sample_scope: shardedToS3 ? null : (card.sampleScope ?? null),
    variables_or_intervention: shardedToS3 ? null : (card.variablesOrIntervention ?? null),
    key_findings: shardedToS3 ? [] : (card.keyFindings || []),
    limitations: shardedToS3 ? [] : (card.limitations || []),
    future_research: shardedToS3 ? null : (card.futureResearch ?? null),
    quality_appraisal: shardedToS3 ? null : (card.qualityAppraisal ?? null),
    evidence_quotes: shardedToS3 ? [] : (card.evidenceQuotes || []),
    compact_summary: shardedToS3 ? '' : (card.compactSummary || ''),
    ai_provider: card.aiProvider || '',
    ai_model: card.aiModel || '',
    card_json_id: cardJsonId || '',
    storage_node_url: storageNodeUrl || '',
    extracted_at: card.extractedAt || audit.updated_at,
    created_datetime: card.createdAt || audit.created_datetime,
    updated_datetime: audit.updated_datetime,
    created_at: card.createdAt || audit.created_at,
    created_by: audit.created_by,
    created_timezone: audit.created_timezone,
    updated_at: audit.updated_at,
    updated_by: audit.updated_by,
    updated_timezone: audit.updated_timezone,
  });

  let { error } = await upsertRowsWithColumnFallback(
    client,
    'library_study_cards',
    buildPayload(targetId),
    'id'
  );

  // Retry once against existing canonical row if a concurrent write triggered 23505 on partial unique index
  if (error && error.code === '23505') {
    const conflictCol = libId ? 'library_item_id' : revId ? 'review_item_id' : '';
    const conflictVal = libId || revId;
    if (conflictCol && conflictVal) {
      const { data: existingRow } = await client
        .from('library_study_cards')
        .select('id')
        .eq(conflictCol, conflictVal)
        .maybeSingle();
      if (existingRow?.id) {
        const canonicalId = String(existingRow.id);
        card.id = canonicalId;
        const retry = await upsertRowsWithColumnFallback(
          client,
          'library_study_cards',
          buildPayload(canonicalId),
          'id'
        );
        error = retry.error;
      }
    }
  }

  if (error) {
    console.error('[ReviewSupabaseService] upsertStudyCard error:', error.message);
    return false;
  }
  return true;
};

// --- REVIEW THEMES ---

interface ReviewThemeS3ShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  consensusPoints: string[];
  contradictionPoints: string[];
  methodologyGaps: string[];
  blueprintOutline: ReviewBlueprintSectionPoint[];
  synthesisNarrative: string;
}

const hasHeavyThemeContent = (t: ReviewThemeGroup): boolean =>
  Boolean(
    t.isGenerated ||
      (t.consensusPoints && t.consensusPoints.length > 0) ||
      (t.contradictionPoints && t.contradictionPoints.length > 0) ||
      (t.methodologyGaps && t.methodologyGaps.length > 0) ||
      (t.blueprintOutline && t.blueprintOutline.length > 0) ||
      t.synthesisNarrative?.trim()
  );

const hydrateThemeFromS3 = async (theme: ReviewThemeGroup): Promise<ReviewThemeGroup> => {
  if (!isValidS3AssetKey(theme.themeJsonId)) return theme;
  const hasInlineHeavy = Boolean(
    theme.synthesisNarrative?.trim() ||
      (theme.blueprintOutline && theme.blueprintOutline.length > 0) ||
      (theme.consensusPoints && theme.consensusPoints.length > 0)
  );
  if (hasInlineHeavy) return theme;

  const shard = await readJsonShard<ReviewThemeS3ShardPayload>({
    jsonId: theme.themeJsonId,
    nodeUrl: theme.storageNodeUrl,
    kind: 'review_theme',
  });
  if (!shard || typeof shard !== 'object') return theme;

  return {
    ...theme,
    consensusPoints: Array.isArray(shard.consensusPoints) ? shard.consensusPoints : theme.consensusPoints,
    contradictionPoints: Array.isArray(shard.contradictionPoints)
      ? shard.contradictionPoints
      : theme.contradictionPoints,
    methodologyGaps: Array.isArray(shard.methodologyGaps) ? shard.methodologyGaps : theme.methodologyGaps,
    blueprintOutline: Array.isArray(shard.blueprintOutline) ? shard.blueprintOutline : theme.blueprintOutline,
    synthesisNarrative: shard.synthesisNarrative ?? theme.synthesisNarrative,
  };
};

export const fetchReviewThemesFromSupabase = async (
  projectId: string
): Promise<ReviewThemeGroup[]> => {
  const client = getResearchDbClient();
  if (!client || !projectId) return [];
  const { data, error } = await client
    .from('review_themes')
    .select('*')
    .eq('project_id', projectId)
    .order('sort_order', { ascending: true });
  if (error) return [];
  const normalized = (data || []).map(normalizeThemeGroup);
  return await hydrateManyWithConcurrency(normalized, hydrateThemeFromS3, 5);
};

export const upsertReviewThemesBatchToSupabase = async (
  themes: ReviewThemeGroup[]
): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || themes.length === 0) return false;
  const audit = nowAudit();

  // Fetch existing shard pointers if any caller didn't supply them
  const existingPointerMap = new Map<string, { themeJsonId: string; storageNodeUrl: string }>();
  try {
    const missingPointerIds = themes.filter((t) => !t.themeJsonId).map((t) => t.id);
    if (missingPointerIds.length > 0) {
      const { data: existingRows } = await client
        .from('review_themes')
        .select('id,theme_json_id,storage_node_url')
        .in('id', missingPointerIds);
      for (const r of existingRows || []) {
        existingPointerMap.set(String((r as any).id), {
          themeJsonId: String((r as any).theme_json_id || ''),
          storageNodeUrl: String((r as any).storage_node_url || ''),
        });
      }
    }
  } catch {
    // Non-fatal pre-migration lookup
  }

  const rows = await hydrateManyWithConcurrency(
    themes.map((t, idx) => ({ t, idx })),
    async ({ t, idx }) => {
      const prevPtr = existingPointerMap.get(t.id);
      const previousKey = t.themeJsonId || prevPtr?.themeJsonId || '';
      const previousNodeUrl = t.storageNodeUrl || prevPtr?.storageNodeUrl || '';

      let themeJsonId = previousKey;
      let storageNodeUrl = previousNodeUrl;
      let shardedToS3 = false;

      if (hasHeavyThemeContent(t)) {
        const shardRes = await writeJsonShard<ReviewThemeS3ShardPayload>({
          kind: 'review_theme',
          prefix: 'review_theme',
          id: t.id,
          payload: {
            version: 1,
            id: t.id,
            updatedAt: audit.updated_at,
            consensusPoints: t.consensusPoints || [],
            contradictionPoints: t.contradictionPoints || [],
            methodologyGaps: t.methodologyGaps || [],
            blueprintOutline: t.blueprintOutline || [],
            synthesisNarrative: t.synthesisNarrative || '',
          },
          previousKey,
          previousNodeUrl,
        });
        if (shardRes.sharded && isValidS3AssetKey(shardRes.jsonId)) {
          themeJsonId = shardRes.jsonId;
          storageNodeUrl = shardRes.nodeUrl;
          shardedToS3 = true;
          t.themeJsonId = themeJsonId;
          t.storageNodeUrl = storageNodeUrl;
        }
      } else if (isValidS3AssetKey(previousKey)) {
        await deleteJsonShard(previousKey, previousNodeUrl);
        themeJsonId = '';
        storageNodeUrl = '';
      }

      return {
        id: t.id,
        project_id: t.projectId,
        name: t.name,
        description: t.description || '',
        sort_order: Number.isFinite(t.sortOrder) ? t.sortOrder : idx,
        review_item_ids: t.reviewItemIds || [],
        consensus_points: shardedToS3 ? [] : (t.consensusPoints || []),
        contradiction_points: shardedToS3 ? [] : (t.contradictionPoints || []),
        methodology_gaps: shardedToS3 ? [] : (t.methodologyGaps || []),
        blueprint_outline: shardedToS3 ? [] : (t.blueprintOutline || []),
        synthesis_narrative: shardedToS3 ? '' : (t.synthesisNarrative || ''),
        cited_item_ids: t.citedItemIds || [],
        is_generated: Boolean(t.isGenerated),
        theme_json_id: themeJsonId || '',
        storage_node_url: storageNodeUrl || '',
        created_datetime: t.createdAt || audit.created_datetime,
        updated_datetime: audit.updated_datetime,
        created_at: t.createdAt || audit.created_at,
        created_by: audit.created_by,
        created_timezone: audit.created_timezone,
        updated_at: audit.updated_at,
        updated_by: audit.updated_by,
        updated_timezone: audit.updated_timezone,
      };
    },
    4
  );

  const { error } = await upsertRowsWithColumnFallback(client, 'review_themes', rows, 'id');
  return !error;
};

export const deleteReviewThemeFromSupabase = async (themeId: string): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || !themeId) return false;

  try {
    const { data: existing } = await client
      .from('review_themes')
      .select('theme_json_id,storage_node_url')
      .eq('id', themeId)
      .maybeSingle();
    if (existing) {
      await deleteJsonShard(
        String((existing as any).theme_json_id || ''),
        String((existing as any).storage_node_url || '')
      );
    }
  } catch {
    // Non-blocking S3 cleanup
  }

  const { error } = await client.from('review_themes').delete().eq('id', themeId);
  return !error;
};

export const deleteReviewThemesByProjectFromSupabase = async (projectId: string): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || !projectId) return false;

  try {
    const { data: existingRows } = await client
      .from('review_themes')
      .select('theme_json_id,storage_node_url')
      .eq('project_id', projectId);
    if (Array.isArray(existingRows)) {
      await hydrateManyWithConcurrency(
        existingRows,
        async (r: any) => {
          await deleteJsonShard(String(r.theme_json_id || ''), String(r.storage_node_url || ''));
        },
        4
      );
    }
  } catch {
    // Non-blocking S3 cleanup
  }

  const { error } = await client.from('review_themes').delete().eq('project_id', projectId);
  if (error) {
    console.error('[ReviewSupabaseService] deleteReviewThemesByProject error:', error.message);
    return false;
  }
  return true;
};

// --- DIRECT LIBRARY ITEMS LOOKUP (Bypasses App.tsx 1,000-row cap) ---

export const fetchLibraryItemsByIdsFromSupabase = async (
  ids: string[]
): Promise<LibraryItem[]> => {
  const client = getSupabase();
  if (!client || ids.length === 0) return [];
  const cleanIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  const results: LibraryItem[] = [];

  for (let i = 0; i < cleanIds.length; i += 80) {
    const chunkIds = cleanIds.slice(i, i + 80);
    const { data, error } = await executeResilientSelect(
      REVIEW_LIBRARY_ITEM_COLUMNS,
      async (activeColumns) =>
        await client
          .from('library_items')
          .select(activeColumns)
          .in('id', chunkIds)
    );
    if (!error && Array.isArray(data)) {
      results.push(...data.map(normalizeLibraryItem));
    }
  }
  return results;
};
