import { getSupabase } from './supabaseClient';
import { BloomsLevel, QuestionItem, QuestionOption } from '@logic/types';
import { getUserTimezone } from '@logic/utils';

/**
 * XEENAPS QUESTION SUPABASE SERVICE
 * High-performance registry for Bloom's Taxonomy assessment items.
 */

const normalizeBloomLevel = (raw?: string): BloomsLevel => {
  const val = String(raw || '').trim();
  const values = Object.values(BloomsLevel) as string[];
  if (values.includes(val)) return val as BloomsLevel;
  const upper = val.toUpperCase();
  if (upper.startsWith('C1')) return BloomsLevel.C1_REMEMBER;
  if (upper.startsWith('C2')) return BloomsLevel.C2_UNDERSTAND;
  if (upper.startsWith('C3')) return BloomsLevel.C3_APPLY;
  if (upper.startsWith('C4')) return BloomsLevel.C4_ANALYZE;
  if (upper.startsWith('C5')) return BloomsLevel.C5_EVALUATE;
  if (upper.startsWith('C6')) return BloomsLevel.C6_CREATE;
  return BloomsLevel.C2_UNDERSTAND;
};

const normalizeOptions = (raw: any): QuestionOption[] => {
  const keys = ['A', 'B', 'C', 'D', 'E'];
  let list: QuestionOption[] = [];
  if (Array.isArray(raw)) {
    list = raw.map((opt, idx) => ({
      key: String(opt?.key || keys[idx] || String.fromCharCode(65 + idx)).trim().toUpperCase(),
      text: String(opt?.text ?? opt?.label ?? opt ?? '').trim(),
    }));
  } else if (raw && typeof raw === 'object') {
    list = keys
      .filter((k) => raw[k] !== undefined)
      .map((k) => ({ key: k, text: String(raw[k] ?? '').trim() }));
  }
  return list.slice(0, 5);
};

const normalizeQuestionRow = (row: any): QuestionItem => ({
  id: String(row.id || ''),
  collectionId: String(row.collectionId ?? row.collection_id ?? ''),
  collectionTitle: String(row.collectionTitle ?? row.collection_title ?? ''),
  bloomLevel: normalizeBloomLevel(row.bloomLevel ?? row.bloom_level),
  customLabel: String(row.customLabel ?? row.custom_label ?? ''),
  questionText: String(row.questionText ?? row.question_text ?? ''),
  options: normalizeOptions(row.options),
  correctAnswer: String(row.correctAnswer ?? row.correct_answer ?? 'A').trim().toUpperCase(),
  reasoningCorrect: String(row.reasoningCorrect ?? row.reasoning_correct ?? ''),
  reasoningDistractors:
    (row.reasoningDistractors ?? row.reasoning_distractors) &&
    typeof (row.reasoningDistractors ?? row.reasoning_distractors) === 'object'
      ? (row.reasoningDistractors ?? row.reasoning_distractors)
      : {},
  verbatimReference: String(row.verbatimReference ?? row.verbatim_reference ?? ''),
  evidencePage:
    typeof row.evidencePage === 'number'
      ? row.evidencePage
      : typeof row.evidence_page === 'number'
      ? row.evidence_page
      : undefined,
  sourceSection: String(row.sourceSection ?? row.source_section ?? ''),
  language: String(row.language || 'English'),
  createdAt: String(row.createdAt || row.created_at || new Date().toISOString()),
  updatedAt: String(row.updatedAt || row.updated_at || new Date().toISOString()),
});

export const fetchQuestionsFromSupabase = async (
  page: number = 1,
  limit: number = 20,
  search: string = '',
  collectionId: string = '',
  bloomFilter: string = 'All',
  startDate: string = '',
  endDate: string = '',
  sortKey: string = 'createdAt',
  sortDir: string = 'desc',
  questionIds?: string[],
  signal?: AbortSignal
): Promise<{ items: QuestionItem[]; totalCount: number }> => {
  const client = getSupabase();
  if (!client) return { items: [], totalCount: 0 };

  if (Array.isArray(questionIds) && questionIds.length === 0) {
    return { items: [], totalCount: 0 };
  }

  let query = client.from('questions').select('*', { count: 'exact' });

  if (collectionId && collectionId.trim()) {
    query = query.eq('collectionId', collectionId.trim());
  }

  if (Array.isArray(questionIds) && questionIds.length > 0) {
    query = query.in('id', questionIds);
  }

  if (bloomFilter && bloomFilter !== 'All') {
    query = query.eq('bloomLevel', bloomFilter);
  }

  if (search && search.trim()) {
    const safeTerm = search
      .trim()
      .replace(/[%_,()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (safeTerm) {
      const tokens = safeTerm.split(' ').filter(Boolean).slice(0, 5);
      for (const token of tokens) {
        query = query.ilike('search_all', `%${token.toLowerCase()}%`);
      }
    }
  }

  if (startDate) query = query.gte('createdAt', startDate);
  if (endDate) query = query.lte('createdAt', endDate);

  const safeSortKey = sortKey || 'createdAt';
  query = query
    .order(safeSortKey, { ascending: sortDir === 'asc' })
    .order('id', { ascending: true });

  const from = Math.max(0, (page - 1) * limit);
  const to = from + limit - 1;
  query = query.range(from, to);

  if (signal) {
    query = query.abortSignal(signal);
  }

  const { data, error, count } = await query;

  if (error) {
    if (error.code !== 'PGRST205') {
      console.error('Supabase Questions Fetch Error:', error);
    }
    return { items: [], totalCount: 0 };
  }

  return {
    items: Array.isArray(data) ? data.map(normalizeQuestionRow) : [],
    totalCount: count || 0,
  };
};

/**
 * 25+1 Lookahead Pagination (Zero COUNT(*) full-table scan)
 */
export const fetchQuestionsPaginatedLookahead = async (params: {
  page?: number;
  limit?: number;
  search?: string;
  collectionId?: string;
  bloomFilter?: string;
  startDate?: string;
  endDate?: string;
  sortKey?: string;
  sortDir?: 'asc' | 'desc';
  questionIds?: string[];
  signal?: AbortSignal;
}): Promise<{ items: QuestionItem[]; hasMore: boolean }> => {
  const client = getSupabase();
  if (!client) return { items: [], hasMore: false };

  if (Array.isArray(params.questionIds) && params.questionIds.length === 0) {
    return { items: [], hasMore: false };
  }

  const page = Math.max(1, params.page || 1);
  const limit = Math.max(1, params.limit || 25);
  const from = (page - 1) * limit;
  const to = from + limit; // Fetch limit + 1 for lookahead

  let query = client.from('questions').select('*');

  if (params.collectionId && params.collectionId.trim()) {
    query = query.eq('collectionId', params.collectionId.trim());
  }

  if (Array.isArray(params.questionIds) && params.questionIds.length > 0) {
    query = query.in('id', params.questionIds);
  }

  if (params.bloomFilter && params.bloomFilter !== 'All') {
    query = query.eq('bloomLevel', params.bloomFilter);
  }

  if (params.search && params.search.trim()) {
    const safeTerm = params.search
      .trim()
      .replace(/[%_,()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (safeTerm) {
      const tokens = safeTerm.split(' ').filter(Boolean).slice(0, 5);
      for (const token of tokens) {
        query = query.ilike('search_all', `%${token.toLowerCase()}%`);
      }
    }
  }

  if (params.startDate) query = query.gte('createdAt', params.startDate);
  if (params.endDate) query = query.lte('createdAt', params.endDate);

  const safeSortKey = params.sortKey || 'createdAt';
  query = query
    .order(safeSortKey, { ascending: params.sortDir === 'asc' })
    .order('id', { ascending: true })
    .range(from, to);

  if (params.signal) {
    query = query.abortSignal(params.signal);
  }

  const { data, error } = await query;

  if (error) {
    if (error.code !== 'PGRST205') {
      console.error('Supabase Questions Lookahead Fetch Error:', error);
    }
    return { items: [], hasMore: false };
  }

  const rawRows = Array.isArray(data) ? data : [];
  const hasMore = rawRows.length > limit;
  const sliced = hasMore ? rawRows.slice(0, limit) : rawRows;

  return {
    items: sliced.map(normalizeQuestionRow),
    hasMore,
  };
};

export const fetchQuestionsByIds = async (ids: string[]): Promise<QuestionItem[]> => {
  const client = getSupabase();
  const cleanIds = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) return [];

  const { data, error } = await client.from('questions').select('*').in('id', cleanIds);

  if (error) {
    console.error('Supabase Questions By IDs Fetch Error:', error);
    return [];
  }

  return Array.isArray(data) ? data.map(normalizeQuestionRow) : [];
};

const buildQuestionUpsertPayload = (item: QuestionItem): Record<string, any> => {
  const now = new Date().toISOString();
  const timezone = getUserTimezone();
  const { search_all, search_vector, ...cleanItem } = item as any;
  const cleanCollectionId = String(cleanItem.collectionId || '').trim();

  return {
    id: String(cleanItem.id || crypto.randomUUID()),
    collectionId: cleanCollectionId || null,
    collectionTitle: String(cleanItem.collectionTitle || ''),
    bloomLevel: normalizeBloomLevel(cleanItem.bloomLevel),
    customLabel: String(cleanItem.customLabel || ''),
    questionText: String(cleanItem.questionText || ''),
    options: Array.isArray(cleanItem.options) ? cleanItem.options : [],
    correctAnswer: String(cleanItem.correctAnswer || 'A').trim().toUpperCase(),
    reasoningCorrect: String(cleanItem.reasoningCorrect || ''),
    reasoningDistractors:
      cleanItem.reasoningDistractors && typeof cleanItem.reasoningDistractors === 'object'
        ? cleanItem.reasoningDistractors
        : {},
    verbatimReference: String(cleanItem.verbatimReference || ''),
    evidencePage:
      typeof cleanItem.evidencePage === 'number' && Number.isFinite(cleanItem.evidencePage)
        ? Math.max(1, Math.floor(cleanItem.evidencePage))
        : null,
    sourceSection: String(cleanItem.sourceSection || ''),
    language: String(cleanItem.language || 'English'),
    createdAt: cleanItem.createdAt || now,
    updatedAt: now,
    created_datetime: cleanItem.createdAt || now,
    updated_datetime: now,
    created_at: cleanItem.createdAt || now,
    created_by: 'admin-01',
    created_timezone: timezone,
    updated_at: now,
    updated_by: 'admin-01',
    updated_timezone: timezone,
  };
};

export const upsertQuestionToSupabase = async (item: QuestionItem): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  const payload = buildQuestionUpsertPayload(item);

  const { error } = await client.from('questions').upsert(payload, { onConflict: 'id' });

  if (error) {
    console.error('Supabase Question Upsert Error:', error);
    return false;
  }
  return true;
};

export const upsertQuestionsBatchToSupabase = async (items: QuestionItem[]): Promise<boolean> => {
  const client = getSupabase();
  if (!client || items.length === 0) return items.length === 0;

  const payloads = items.map(buildQuestionUpsertPayload);
  const { error } = await client.from('questions').upsert(payloads, { onConflict: 'id' });

  if (error) {
    console.error('Supabase Question Batch Upsert Error:', error);
    return false;
  }
  return true;
};

export const deleteQuestionFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !id) return false;

  const { error } = await client.from('questions').delete().eq('id', id);

  if (error) {
    console.error('Supabase Question Delete Error:', error);
    return false;
  }
  return true;
};

export const deleteQuestionsBatchFromSupabase = async (ids: string[]): Promise<boolean> => {
  const client = getSupabase();
  const cleanIds = Array.from(new Set(ids.map((id) => String(id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) return false;

  const { error } = await client.from('questions').delete().in('id', cleanIds);

  if (error) {
    console.error('Supabase Question Batch Delete Error:', error);
    return false;
  }
  return true;
};