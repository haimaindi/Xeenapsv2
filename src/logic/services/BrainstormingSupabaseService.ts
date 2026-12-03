import {
  BrainstormingItem,
  BrainstormingPillar,
  BrainstormingRecommendedRef,
  BrainstormingStatus,
} from '@logic/types';
import { getCurrentDeviceISO, getUserTimezone } from '@logic/utils';
import { executeResilientSelect } from '../utils/supabaseSelectHelper';
import { getResearchDbClient } from '../libs/researchDbClient';
import { deleteJsonShard, readJsonShard, writeJsonShard } from './jsonShardHelper';
import { isValidS3AssetKey } from './unifiedStorageService';

export const BRAINSTORMING_LIST_COLUMNS = [
  'id',
  'label',
  'roughIdea',
  'proposedTitle',
  'researchGap',
  'session_status',
  'pillars',
  'linked_research_id',
  'isFavorite',
  'isUsed',
  'brainstorming_json_id',
  'storage_node_url',
  'pillars_count',
  'refs_total_count',
  'refs_selected_count',
  'createdAt',
  'updatedAt',
  'created_at',
  'updated_at',
].join(',');

/**
 * XEENAPS BRAINSTORMING SUPABASE SERVICE
 * Registry Metadata & Structured Ideation Workspace for Research Incubation.
 */

export interface BrainstormingQueryFilters {
  status?: string;
}

const parseJsonArray = (raw: any): any[] => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
};

const parseJsonObject = (raw: any): Record<string, any> => {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

const parseStringArray = (raw: any): string[] => {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      return raw
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }
  }
  return [];
};

const normalizeDiscussionPillars = (raw: any, legacyPillars?: any): BrainstormingPillar[] => {
  const parsed = parseJsonArray(raw);
  if (parsed.length > 0) {
    return parsed
      .filter((p) => p && typeof p === 'object')
      .map((p) => ({
        pillarHeading: String(p.pillarHeading || p.pillar_heading || p.heading || '').trim(),
        keyPoints: parseStringArray(p.keyPoints || p.key_points),
      }))
      .filter((p) => Boolean(p.pillarHeading));
  }

  const legacy = parseStringArray(legacyPillars);
  if (legacy.length > 0) {
    return legacy.map((heading) => ({
      pillarHeading: heading,
      keyPoints: [],
    }));
  }

  return [];
};

const normalizeRecommendedReferences = (raw: any): BrainstormingRecommendedRef[] => {
  return parseJsonArray(raw)
    .filter((r) => r && typeof r === 'object' && String(r.title || '').trim())
    .map((r, idx) => ({
      paperId: String(r.paperId || r.paper_id || `oa-ref-${idx}`),
      title: String(r.title || '').trim(),
      authors: parseStringArray(r.authors),
      year: Number.isFinite(Number(r.year)) ? Number(r.year) : 0,
      venue: String(r.venue || r.venue_or_journal || '').trim(),
      doi: String(r.doi || '').trim(),
      url: String(r.url || '').trim(),
      oaUrl: r.oaUrl ? String(r.oaUrl).trim() : r.open_access_url ? String(r.open_access_url).trim() : undefined,
      pdfUrl: r.pdfUrl ? String(r.pdfUrl).trim() : undefined,
      abstract: r.abstract ? String(r.abstract).trim() : '',
      citationCount: Number.isFinite(Number(r.citationCount)) ? Number(r.citationCount) : 0,
      isOpenAccess: Boolean(r.isOpenAccess),
      isSelected: Boolean(r.isSelected ?? r.is_selected),
      queryUsed: r.queryUsed ? String(r.queryUsed).trim() : undefined,
    }));
};

const normalizeSessionStatus = (raw: any, isUsed?: boolean): BrainstormingStatus => {
  const val = String(raw || '').trim();
  if (
    val === 'Raw Idea' ||
    val === 'Exploring' ||
    val === 'Ready for Research' ||
    val === 'Archived'
  ) {
    return val;
  }
  return isUsed ? 'Ready for Research' : 'Raw Idea';
};

export const normalizeBrainstormingRow = (row: any): BrainstormingItem => {
  const nowIso = getCurrentDeviceISO();
  const discussionPillars = normalizeDiscussionPillars(
    row?.discussion_pillars ?? row?.discussionPillars,
    row?.pillars
  );
  const pillarsFlat = parseStringArray(row?.pillars);
  const resolvedPillars =
    pillarsFlat.length > 0
      ? pillarsFlat
      : discussionPillars.map((p) => p.pillarHeading).filter(Boolean);

  const investigationQuestions = parseStringArray(
    row?.investigation_questions ?? row?.investigationQuestions
  );
  const researchQuestionStr = String(
    row?.researchQuestion || investigationQuestions.join('\n') || ''
  );

  const isUsed = Boolean(row?.isUsed);
  const recommendedReferences = normalizeRecommendedReferences(
    row?.recommended_references ?? row?.recommendedReferences
  );
  const resolvedPillarsCount =
    Number.isFinite(Number(row?.pillars_count ?? row?.pillarsCount)) &&
    (row?.pillars_count !== undefined || row?.pillarsCount !== undefined)
      ? Number(row?.pillars_count ?? row?.pillarsCount)
      : discussionPillars.length || resolvedPillars.length;
  const resolvedRefsTotalCount =
    Number.isFinite(Number(row?.refs_total_count ?? row?.refsTotalCount)) &&
    (row?.refs_total_count !== undefined || row?.refsTotalCount !== undefined)
      ? Number(row?.refs_total_count ?? row?.refsTotalCount)
      : recommendedReferences.length;
  const resolvedRefsSelectedCount =
    Number.isFinite(Number(row?.refs_selected_count ?? row?.refsSelectedCount)) &&
    (row?.refs_selected_count !== undefined || row?.refsSelectedCount !== undefined)
      ? Number(row?.refs_selected_count ?? row?.refsSelectedCount)
      : recommendedReferences.filter((r) => r.isSelected).length;

  return {
    id: String(row?.id || ''),
    label: String(row?.label || ''),
    roughIdea: String(row?.roughIdea || ''),
    proposedTitle: String(row?.proposedTitle || ''),
    problemStatement: String(row?.problemStatement || ''),
    researchGap: String(row?.researchGap || ''),
    researchQuestion: researchQuestionStr,
    methodology: String(row?.methodology || ''),
    population: String(row?.population || ''),
    keywords: parseStringArray(row?.keywords),
    pillars: resolvedPillars,
    proposedAbstract: String(row?.proposedAbstract || ''),
    externalRefs: parseStringArray(row?.externalRefs),
    internalRefs: parseStringArray(row?.internalRefs),
    sessionStatus: normalizeSessionStatus(row?.session_status ?? row?.sessionStatus, isUsed),
    targetLanguage: String(row?.target_language ?? row?.targetLanguage ?? 'en'),
    explorationAngles: parseStringArray(row?.exploration_angles ?? row?.explorationAngles),
    titleProposals: parseStringArray(row?.title_proposals ?? row?.titleProposals),
    keyVariables: parseStringArray(row?.key_variables ?? row?.keyVariables),
    investigationQuestions,
    discussionPillars,
    openalexQueries: parseStringArray(row?.openalex_queries ?? row?.openalexQueries),
    recommendedReferences,
    scratchpadNotes: String(row?.scratchpad_notes ?? row?.scratchpadNotes ?? ''),
    linkedResearchId: String(row?.linked_research_id ?? row?.linkedResearchId ?? ''),
    fieldTranslations: parseJsonObject(row?.field_translations ?? row?.fieldTranslations),
    brainstormingJsonId: String(row?.brainstorming_json_id ?? row?.brainstormingJsonId ?? ''),
    storageNodeUrl: String(row?.storage_node_url ?? row?.storageNodeUrl ?? ''),
    pillarsCount: resolvedPillarsCount,
    refsTotalCount: resolvedRefsTotalCount,
    refsSelectedCount: resolvedRefsSelectedCount,
    isFavorite: Boolean(row?.isFavorite),
    isUsed,
    createdAt: String(row?.createdAt || row?.created_at || row?.created_datetime || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.updated_datetime || row?.created_at || nowIso),
  };
};

const isMissingTableNotice = (error: any): boolean =>
  error?.code === 'PGRST205' || Boolean(error?.message?.includes('schema cache'));

const isColumnMismatchError = (error: any): boolean => {
  if (!error) return false;
  if (error.code === 'PGRST204' || error.code === '42703') return true;
  const msg = String(error.message || '').toLowerCase();
  return (
    msg.includes('column') &&
    (msg.includes('does not exist') ||
      msg.includes('schema cache') ||
      msg.includes('could not find'))
  );
};

const extractMissingColumnName = (error: any): string | null => {
  const combined = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  const pgrstMatch = combined.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = combined.match(
    /column ["']?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)["']?(?: of relation ["']?brainstorming["']?)? does not exist/i
  );
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
};

export const fetchBrainstormingPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  sortKey: string = 'created_at',
  sortDir: string = 'desc'
): Promise<{ items: BrainstormingItem[]; totalCount: number }> => {
  const client = getResearchDbClient();
  if (!client) return { items: [], totalCount: 0 };

  const dbSortKey =
    sortKey === 'createdAt' ? 'created_at' : sortKey === 'updatedAt' ? 'updated_at' : sortKey;

  const from = (page - 1) * limit;
  const to = from + limit - 1;

  const { data, error, count } = await executeResilientSelect(
    BRAINSTORMING_LIST_COLUMNS,
    async (activeColumns) => {
      let query = client.from('brainstorming').select(activeColumns, { count: 'exact' });

      if (search.trim()) {
        const clean = search.replace(/[,%()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
        if (clean) {
          const tokens = clean.split(' ').filter(Boolean).slice(0, 6);
          for (const token of tokens) {
            query = query.ilike('search_all', `%${token}%`);
          }
        }
      }

      return await query
        .order(dbSortKey, { ascending: sortDir === 'asc' })
        .order('id', { ascending: true })
        .range(from, to);
    }
  );

  if (error) {
    if (!isMissingTableNotice(error)) {
      console.warn('Supabase Brainstorming Fetch Warning:', error.message);
    }
    return { items: [], totalCount: 0 };
  }

  return {
    items: (data || []).map(normalizeBrainstormingRow),
    totalCount: count || 0,
  };
};

export const fetchBrainstormingLookaheadFromSupabase = async (
  page: number = 1,
  limit: number = 24,
  search: string = '',
  filters?: BrainstormingQueryFilters,
  sortKey: string = 'created_at',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: BrainstormingItem[]; hasMore: boolean }> => {
  const client = getResearchDbClient();
  if (!client) return { items: [], hasMore: false };

  const dbSortKey =
    sortKey === 'createdAt' ? 'created_at' : sortKey === 'updatedAt' ? 'updated_at' : sortKey;

  try {
    const from = (page - 1) * limit;
    const to = from + limit;

    const { data, error } = await executeResilientSelect(
      BRAINSTORMING_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('brainstorming').select(activeColumns);

        if (filters?.status && filters.status !== 'All') {
          query = query.eq('session_status', filters.status);
        }

        if (search.trim()) {
          const clean = search.replace(/[,%()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
          if (clean) {
            const tokens = clean.split(' ').filter(Boolean).slice(0, 6);
            for (const token of tokens) {
              query = query.ilike('search_all', `%${token}%`);
            }
          }
        }

        query = query
          .order('isFavorite', { ascending: false })
          .order(dbSortKey, { ascending: sortDir === 'asc' })
          .order('id', { ascending: true })
          .range(from, to);

        if (signal) {
          query = query.abortSignal(signal);
        }

        return await query;
      }
    );
    if (error) {
      if (!isMissingTableNotice(error)) {
        console.warn('Supabase Brainstorming Lookahead Warning:', error.message);
      }
      return { items: [], hasMore: false };
    }

    const raw = data || [];
    const hasMore = raw.length > limit;
    const sliced = hasMore ? raw.slice(0, limit) : raw;
    return {
      items: sliced.map(normalizeBrainstormingRow),
      hasMore,
    };
  } catch (err: any) {
    if (err?.name !== 'AbortError') {
      console.warn('fetchBrainstormingLookaheadFromSupabase error:', err);
    }
    return { items: [], hasMore: false };
  }
};

interface BrainstormingS3ShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  problemStatement?: string;
  researchQuestion?: string;
  methodology?: string;
  population?: string;
  proposedAbstract?: string;
  externalRefs?: string[];
  internalRefs?: string[];
  explorationAngles?: string[];
  titleProposals?: string[];
  keyVariables?: string[];
  investigationQuestions?: string[];
  discussionPillars?: BrainstormingPillar[];
  openalexQueries?: string[];
  recommendedReferences?: BrainstormingRecommendedRef[];
  scratchpadNotes?: string;
  fieldTranslations?: Record<string, Record<string, string>>;
}

const buildBrainstormingSearchIndex = (item: BrainstormingItem): string => {
  const pillarText = (item.discussionPillars || [])
    .map((p) => `${p.pillarHeading} ${(p.keyPoints || []).slice(0, 3).join(' ')}`)
    .join(' ');
  const titlesText = (item.titleProposals || []).join(' ');
  const varsText = (item.keyVariables || []).join(' ');
  const queriesText = (item.openalexQueries || []).join(' ');

  return [
    titlesText,
    varsText,
    pillarText,
    queriesText,
    item.problemStatement,
    item.researchQuestion,
    item.methodology,
    item.population,
    item.scratchpadNotes,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700);
};

const hasHeavyBrainstormingContent = (item: BrainstormingItem): boolean =>
  Boolean(
    item.problemStatement?.trim() ||
      item.researchQuestion?.trim() ||
      item.methodology?.trim() ||
      item.population?.trim() ||
      item.proposedAbstract?.trim() ||
      item.scratchpadNotes?.trim() ||
      (item.externalRefs && item.externalRefs.length > 0) ||
      (item.internalRefs && item.internalRefs.length > 0) ||
      (item.explorationAngles && item.explorationAngles.length > 0) ||
      (item.titleProposals && item.titleProposals.length > 0) ||
      (item.keyVariables && item.keyVariables.length > 0) ||
      (item.investigationQuestions && item.investigationQuestions.length > 0) ||
      (item.discussionPillars && item.discussionPillars.length > 0) ||
      (item.openalexQueries && item.openalexQueries.length > 0) ||
      (item.recommendedReferences && item.recommendedReferences.length > 0) ||
      (item.fieldTranslations && Object.keys(item.fieldTranslations).length > 0)
  );

export const fetchBrainstormingByIdFromSupabase = async (
  id: string
): Promise<BrainstormingItem | null> => {
  const client = getResearchDbClient();
  if (!client || !id) return null;

  try {
    const { data, error } = await client
      .from('brainstorming')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return null;
    const item = normalizeBrainstormingRow(data);

    if (isValidS3AssetKey(item.brainstormingJsonId)) {
      const shard = await readJsonShard<BrainstormingS3ShardPayload>({
        jsonId: item.brainstormingJsonId,
        nodeUrl: item.storageNodeUrl,
        kind: 'brainstorming',
      });
      if (shard && typeof shard === 'object') {
        const mergedPillars = normalizeDiscussionPillars(
          shard.discussionPillars,
          item.pillars
        );
        const mergedRefs = normalizeRecommendedReferences(shard.recommendedReferences);
        const mergedQuestions = parseStringArray(shard.investigationQuestions);
        return {
          ...item,
          problemStatement: shard.problemStatement ?? item.problemStatement,
          researchQuestion:
            shard.researchQuestion ??
            (mergedQuestions.join('\n') || item.researchQuestion),
          methodology: shard.methodology ?? item.methodology,
          population: shard.population ?? item.population,
          proposedAbstract: shard.proposedAbstract ?? item.proposedAbstract,
          externalRefs: shard.externalRefs
            ? parseStringArray(shard.externalRefs)
            : item.externalRefs,
          internalRefs: shard.internalRefs
            ? parseStringArray(shard.internalRefs)
            : item.internalRefs,
          explorationAngles: shard.explorationAngles
            ? parseStringArray(shard.explorationAngles)
            : item.explorationAngles,
          titleProposals: shard.titleProposals
            ? parseStringArray(shard.titleProposals)
            : item.titleProposals,
          keyVariables: shard.keyVariables
            ? parseStringArray(shard.keyVariables)
            : item.keyVariables,
          investigationQuestions: mergedQuestions.length
            ? mergedQuestions
            : item.investigationQuestions,
          discussionPillars: mergedPillars.length
            ? mergedPillars
            : item.discussionPillars,
          openalexQueries: shard.openalexQueries
            ? parseStringArray(shard.openalexQueries)
            : item.openalexQueries,
          recommendedReferences: mergedRefs.length
            ? mergedRefs
            : item.recommendedReferences,
          scratchpadNotes: shard.scratchpadNotes ?? item.scratchpadNotes,
          fieldTranslations: shard.fieldTranslations
            ? parseJsonObject(shard.fieldTranslations)
            : item.fieldTranslations,
          pillarsCount: mergedPillars.length || item.pillarsCount,
          refsTotalCount: mergedRefs.length || item.refsTotalCount,
          refsSelectedCount:
            mergedRefs.filter((r) => r.isSelected).length || item.refsSelectedCount,
        };
      }
    }

    return item;
  } catch {
    return null;
  }
};

export const upsertBrainstormingToSupabase = async (
  item: BrainstormingItem
): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client) return false;

  const now = getCurrentDeviceISO();
  const timezone = getUserTimezone();
  const normalized = normalizeBrainstormingRow(item);

  let previousKey = normalized.brainstormingJsonId || '';
  let previousNodeUrl = normalized.storageNodeUrl || '';
  if (!previousKey) {
    try {
      const { data: existingRow } = await client
        .from('brainstorming')
        .select('brainstorming_json_id,storage_node_url')
        .eq('id', normalized.id)
        .maybeSingle();
      if (existingRow) {
        previousKey = String((existingRow as any).brainstorming_json_id || '');
        previousNodeUrl = String((existingRow as any).storage_node_url || '');
      }
    } catch {
      // Non-fatal lookup if schema is not synced yet
    }
  }

  let jsonId = previousKey;
  let storageNodeUrl = previousNodeUrl;
  let shardedToS3 = false;

  if (hasHeavyBrainstormingContent(normalized)) {
    const shardPayload: BrainstormingS3ShardPayload = {
      version: 1,
      id: normalized.id,
      updatedAt: now,
      problemStatement: normalized.problemStatement || '',
      researchQuestion: normalized.researchQuestion || '',
      methodology: normalized.methodology || '',
      population: normalized.population || '',
      proposedAbstract: normalized.proposedAbstract || '',
      externalRefs: normalized.externalRefs || [],
      internalRefs: normalized.internalRefs || [],
      explorationAngles: normalized.explorationAngles || [],
      titleProposals: normalized.titleProposals || [],
      keyVariables: normalized.keyVariables || [],
      investigationQuestions: normalized.investigationQuestions || [],
      discussionPillars: normalized.discussionPillars || [],
      openalexQueries: normalized.openalexQueries || [],
      recommendedReferences: normalized.recommendedReferences || [],
      scratchpadNotes: normalized.scratchpadNotes || '',
      fieldTranslations: normalized.fieldTranslations || {},
    };

    const shardRes = await writeJsonShard({
      kind: 'brainstorming',
      prefix: 'brainstorming',
      id: normalized.id,
      payload: shardPayload,
      previousKey,
      previousNodeUrl,
    });
    if (shardRes.sharded && isValidS3AssetKey(shardRes.jsonId)) {
      jsonId = shardRes.jsonId;
      storageNodeUrl = shardRes.nodeUrl;
      shardedToS3 = true;
    }
  } else if (isValidS3AssetKey(previousKey)) {
    await deleteJsonShard(previousKey, previousNodeUrl);
    jsonId = '';
    storageNodeUrl = '';
  }

  const pillarsCount = (normalized.discussionPillars || []).length || (normalized.pillars || []).length;
  const refsTotalCount = (normalized.recommendedReferences || []).length;
  const refsSelectedCount = (normalized.recommendedReferences || []).filter((r) => r.isSelected).length;

  const payload: Record<string, any> = {
    id: normalized.id,
    label: normalized.label,
    roughIdea: normalized.roughIdea,
    proposedTitle: normalized.proposedTitle,
    researchGap: normalized.researchGap,
    keywords: normalized.keywords,
    pillars: normalized.pillars,
    isFavorite: normalized.isFavorite,
    isUsed: normalized.isUsed,
    session_status: normalized.sessionStatus || 'Raw Idea',
    target_language: normalized.targetLanguage || 'en',
    linked_research_id: normalized.linkedResearchId || '',
    brainstorming_json_id: jsonId || '',
    storage_node_url: storageNodeUrl || '',
    pillars_count: pillarsCount,
    refs_total_count: refsTotalCount,
    refs_selected_count: refsSelectedCount,
    search_index: buildBrainstormingSearchIndex(normalized),
    problemStatement: shardedToS3 ? '' : normalized.problemStatement,
    researchQuestion: shardedToS3 ? '' : normalized.researchQuestion,
    methodology: shardedToS3 ? '' : normalized.methodology,
    population: shardedToS3 ? '' : normalized.population,
    proposedAbstract: shardedToS3 ? '' : normalized.proposedAbstract,
    externalRefs: shardedToS3 ? [] : normalized.externalRefs,
    internalRefs: shardedToS3 ? [] : normalized.internalRefs,
    exploration_angles: shardedToS3 ? [] : (normalized.explorationAngles || []),
    title_proposals: shardedToS3 ? [] : (normalized.titleProposals || []),
    key_variables: shardedToS3 ? [] : (normalized.keyVariables || []),
    investigation_questions: shardedToS3 ? [] : (normalized.investigationQuestions || []),
    discussion_pillars: shardedToS3 ? [] : (normalized.discussionPillars || []),
    openalex_queries: shardedToS3 ? [] : (normalized.openalexQueries || []),
    recommended_references: shardedToS3 ? [] : (normalized.recommendedReferences || []),
    scratchpad_notes: shardedToS3 ? '' : (normalized.scratchpadNotes || ''),
    field_translations: shardedToS3 ? {} : (normalized.fieldTranslations || {}),
    createdAt: normalized.createdAt || now,
    updatedAt: now,
    created_datetime: normalized.createdAt || now,
    updated_datetime: now,
    created_at: normalized.createdAt || now,
    created_by: 'admin-01',
    created_timezone: timezone,
    updated_at: now,
    updated_by: 'admin-01',
    updated_timezone: timezone,
  };

  let { error } = await client.from('brainstorming').upsert(payload);

  // Defensive fallback if user hasn't synced latest brainstorming.sql columns yet
  if (error && isColumnMismatchError(error)) {
    const activePayload = { ...payload };
    for (let attempt = 0; error && isColumnMismatchError(error) && attempt < 18; attempt++) {
      const missingCol = extractMissingColumnName(error);
      if (!missingCol || missingCol === 'id') break;
      const matchingKey = Object.keys(activePayload).find(
        (k) => k.toLowerCase() === missingCol.toLowerCase()
      );
      if (!matchingKey) break;
      delete activePayload[matchingKey];
      const retry = await client.from('brainstorming').upsert(activePayload);
      error = retry.error;
    }
  }

  if (error) {
    console.error('Supabase Brainstorming Upsert Error:', error);
    return false;
  }
  return true;
};

export const patchBrainstormingFavoriteInSupabase = async (
  id: string,
  isFavorite: boolean
): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client || !id) return false;

  const now = getCurrentDeviceISO();
  const { error } = await client
    .from('brainstorming')
    .update({
      isFavorite: Boolean(isFavorite),
      updatedAt: now,
      updated_datetime: now,
      updated_at: now,
      updated_timezone: getUserTimezone(),
    })
    .eq('id', id);

  if (error) {
    console.warn('[BrainstormingSupabaseService] Favorite update warning:', error.message);
    return false;
  }
  return true;
};

export const deleteBrainstormingFromSupabase = async (id: string): Promise<boolean> => {
  const client = getResearchDbClient();
  if (!client) return false;

  try {
    const { data: existing } = await client
      .from('brainstorming')
      .select('brainstorming_json_id,storage_node_url')
      .eq('id', id)
      .maybeSingle();
    if (existing) {
      await deleteJsonShard(
        String((existing as any).brainstorming_json_id || ''),
        String((existing as any).storage_node_url || '')
      );
    }
  } catch {
    // Non-blocking S3 cleanup lookup
  }

  const { error } = await client.from('brainstorming').delete().eq('id', id);

  if (error) {
    console.error('Supabase Brainstorming Delete Error:', error);
    return false;
  }
  return true;
};