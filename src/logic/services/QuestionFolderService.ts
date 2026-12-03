import { getSupabase } from './supabaseClient';
import { QuestionFolder, QuestionItem } from '@logic/types';
import { getUserTimezone } from '@logic/utils';
import { fetchQuestionsPaginatedLookahead } from './QuestionSupabaseService';

/**
 * XEENAPS QUESTION GROUP / FOLDER SERVICE
 * Manages non-destructive Many-to-Many Question Groups (`question_folders` & `question_folder_items`).
 * Deleting a group or removing a question from a group NEVER deletes the underlying QuestionItem.
 */

export type QuestionFolderSortKey = 'name' | 'updated_at' | 'created_at';
export type QuestionFolderSortDir = 'asc' | 'desc';

export interface FetchQuestionFoldersParams {
  search?: string;
  page?: number;
  limit?: number;
  sortKey?: QuestionFolderSortKey;
  sortDir?: QuestionFolderSortDir;
}

const FOLDER_COLUMNS = [
  'id',
  'name',
  'description',
  'color',
  'is_pinned',
  'created_at',
  'updated_at',
  'created_datetime',
  'updated_datetime',
  'created_by',
  'updated_by',
  'created_timezone',
  'updated_timezone',
].join(',');

const normalizeFolderRow = (
  row: any,
  questionCounts?: Map<string, number>
): QuestionFolder => ({
  id: String(row.id || ''),
  name: String(row.name || 'Untitled Group'),
  description: String(row.description || ''),
  color: String(row.color || '#004A74'),
  isPinned: Boolean(row.is_pinned ?? row.isPinned),
  questionCount: questionCounts?.get(String(row.id || '')) ?? 0,
  createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
  updatedAt: String(row.updated_at || row.updatedAt || new Date().toISOString()),
  created_at: row.created_at,
  updated_at: row.updated_at,
  created_datetime: row.created_datetime,
  updated_datetime: row.updated_datetime,
  created_by: row.created_by || 'admin-01',
  updated_by: row.updated_by || 'admin-01',
  created_timezone: row.created_timezone || 'Asia/Jakarta',
  updated_timezone: row.updated_timezone || 'Asia/Jakarta',
});

const fetchFolderQuestionCountsForIds = async (
  folderIds: string[]
): Promise<Map<string, number>> => {
  const counts = new Map<string, number>();
  const client = getSupabase();
  const cleanIds = Array.from(new Set(folderIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) return counts;

  const { data, error } = await client
    .from('question_folder_items')
    .select('folder_id')
    .in('folder_id', cleanIds);

  if (!error && Array.isArray(data)) {
    for (const row of data) {
      const fId = String((row as any).folder_id || '').trim();
      if (fId) counts.set(fId, (counts.get(fId) || 0) + 1);
    }
  }
  return counts;
};

const touchQuestionFoldersUpdatedAt = async (folderIds: string[]): Promise<void> => {
  const client = getSupabase();
  const cleanIds = Array.from(new Set(folderIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) return;

  const now = new Date().toISOString();
  const timezone = getUserTimezone();
  await client
    .from('question_folders')
    .update({
      updated_at: now,
      updated_datetime: now,
      updated_by: 'admin-01',
      updated_timezone: timezone,
    })
    .in('id', cleanIds);
};

export const fetchQuestionFoldersPaginated = async (
  params: FetchQuestionFoldersParams = {}
): Promise<{ folders: QuestionFolder[]; hasMore: boolean }> => {
  const client = getSupabase();
  if (!client) return { folders: [], hasMore: false };

  const page = Math.max(1, params.page || 1);
  const limit = Math.max(1, params.limit || 25);
  const from = (page - 1) * limit;
  const to = from + limit;

  const sortKey: QuestionFolderSortKey = params.sortKey || 'updated_at';
  const sortDir: QuestionFolderSortDir = params.sortDir || 'desc';
  const dbSortColumn =
    sortKey === 'name' ? 'name' : sortKey === 'created_at' ? 'created_at' : 'updated_at';

  let query = client.from('question_folders').select(FOLDER_COLUMNS);

  if (params.search && params.search.trim()) {
    const safeTerm = params.search
      .trim()
      .replace(/[%_,()]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (safeTerm) {
      const tokens = safeTerm.split(' ').filter(Boolean).slice(0, 6);
      for (const token of tokens) {
        query = query.ilike('search_all', `%${token}%`);
      }
    }
  }

  query = query
    .order('is_pinned', { ascending: false })
    .order(dbSortColumn, { ascending: sortDir === 'asc' })
    .order('id', { ascending: true })
    .range(from, to);

  const { data, error } = await query;

  if (error) {
    if (error.code !== 'PGRST205') {
      console.error('[QuestionFolderService] fetchQuestionFoldersPaginated error:', error);
    }
    return { folders: [], hasMore: false };
  }

  const rawRows = Array.isArray(data) ? data : [];
  const hasMore = rawRows.length > limit;
  const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
  const pageIds = pageRows.map((r: any) => String(r.id || '').trim()).filter(Boolean);
  const counts = await fetchFolderQuestionCountsForIds(pageIds);

  return {
    folders: pageRows.map((row) => normalizeFolderRow(row, counts)),
    hasMore,
  };
};

export const fetchQuestionFolderById = async (
  folderId: string
): Promise<QuestionFolder | null> => {
  const cleanId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return null;

  const [{ data, error }, counts] = await Promise.all([
    client.from('question_folders').select(FOLDER_COLUMNS).eq('id', cleanId).maybeSingle(),
    fetchFolderQuestionCountsForIds([cleanId]),
  ]);

  if (error || !data) return null;
  return normalizeFolderRow(data, counts);
};

export const createQuestionFolder = async (payload: {
  name: string;
  description?: string;
  color?: string;
}): Promise<QuestionFolder | null> => {
  const client = getSupabase();
  if (!client) return null;

  const cleanName = (payload.name || '').trim();
  if (!cleanName) return null;

  const now = new Date().toISOString();
  const timezone = getUserTimezone();
  const id = crypto.randomUUID();

  const row = {
    id,
    name: cleanName,
    description: (payload.description || '').trim(),
    color: (payload.color || '#004A74').trim(),
    is_pinned: false,
    created_datetime: now,
    updated_datetime: now,
    created_at: now,
    updated_at: now,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: timezone,
    updated_timezone: timezone,
  };

  const { data, error } = await client
    .from('question_folders')
    .insert(row)
    .select(FOLDER_COLUMNS)
    .single();

  if (error || !data) {
    console.error('[QuestionFolderService] createQuestionFolder error:', error);
    return null;
  }

  const folder = normalizeFolderRow(data);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-question-folder-updated', { detail: folder }));
  }
  return folder;
};

export const updateQuestionFolder = async (
  id: string,
  patch: {
    name?: string;
    description?: string;
    color?: string;
    isPinned?: boolean;
  }
): Promise<QuestionFolder | null> => {
  const cleanId = (id || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return null;

  const now = new Date().toISOString();
  const timezone = getUserTimezone();
  const updatePayload: Record<string, any> = {
    updated_datetime: now,
    updated_at: now,
    updated_by: 'admin-01',
    updated_timezone: timezone,
  };

  if (patch.name !== undefined) {
    const trimmed = patch.name.trim();
    if (!trimmed) return null;
    updatePayload.name = trimmed;
  }
  if (patch.description !== undefined) {
    updatePayload.description = patch.description.trim();
  }
  if (patch.color !== undefined) {
    updatePayload.color = patch.color.trim() || '#004A74';
  }
  if (patch.isPinned !== undefined) {
    updatePayload.is_pinned = Boolean(patch.isPinned);
  }

  const { data, error } = await client
    .from('question_folders')
    .update(updatePayload)
    .eq('id', cleanId)
    .select(FOLDER_COLUMNS)
    .single();

  if (error || !data) {
    console.error('[QuestionFolderService] updateQuestionFolder error:', error);
    return null;
  }

  const counts = await fetchFolderQuestionCountsForIds([cleanId]);
  const folder = normalizeFolderRow(data, counts);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-question-folder-updated', { detail: folder }));
  }
  return folder;
};

export const deleteQuestionFolder = async (folderId: string): Promise<boolean> => {
  const cleanId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return false;

  const { error } = await client.from('question_folders').delete().eq('id', cleanId);

  if (error) {
    console.error('[QuestionFolderService] deleteQuestionFolder error:', error);
    return false;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-question-folder-deleted', { detail: cleanId }));
  }
  return true;
};

export const fetchQuestionFolderItemIds = async (folderId: string): Promise<string[]> => {
  const cleanId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return [];

  const { data, error } = await client
    .from('question_folder_items')
    .select('question_id')
    .eq('folder_id', cleanId);

  if (error || !Array.isArray(data)) {
    console.error('[QuestionFolderService] fetchQuestionFolderItemIds error:', error);
    return [];
  }

  return data.map((r: any) => String(r.question_id || '').trim()).filter(Boolean);
};

export const fetchQuestionFolderItemsPaginated = async (params: {
  folderId: string;
  page?: number;
  limit?: number;
  search?: string;
  bloomFilter?: string;
  sortKey?: string;
  sortDir?: 'asc' | 'desc';
  signal?: AbortSignal;
}): Promise<{ items: QuestionItem[]; hasMore: boolean }> => {
  const memberIds = await fetchQuestionFolderItemIds(params.folderId);
  if (memberIds.length === 0) {
    return { items: [], hasMore: false };
  }

  return await fetchQuestionsPaginatedLookahead({
    page: params.page || 1,
    limit: params.limit || 25,
    search: params.search || '',
    bloomFilter: params.bloomFilter || 'All',
    sortKey: params.sortKey || 'createdAt',
    sortDir: params.sortDir || 'desc',
    questionIds: memberIds,
    signal: params.signal,
  });
};

export const fetchQuestionMembershipFolderIds = async (questionId: string): Promise<string[]> => {
  const cleanId = (questionId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return [];

  const { data, error } = await client
    .from('question_folder_items')
    .select('folder_id')
    .eq('question_id', cleanId);

  if (error || !Array.isArray(data)) {
    return [];
  }

  return data.map((r: any) => String(r.folder_id || '').trim()).filter(Boolean);
};

export const addQuestionsToGroup = async (
  folderId: string,
  questionIds: string[]
): Promise<boolean> => {
  const cleanFolderId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanFolderId) return false;

  const uniqueIds = Array.from(
    new Set(questionIds.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return true;

  const now = new Date().toISOString();
  const timezone = getUserTimezone();

  const rows = uniqueIds.map((questionId) => ({
    folder_id: cleanFolderId,
    question_id: questionId,
    added_at: now,
    created_datetime: now,
    updated_datetime: now,
    created_at: now,
    updated_at: now,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: timezone,
    updated_timezone: timezone,
  }));

  const { data, error } = await client
    .from('question_folder_items')
    .upsert(rows, { onConflict: 'folder_id,question_id', ignoreDuplicates: true })
    .select('folder_id');

  if (error) {
    console.error('[QuestionFolderService] addQuestionsToGroup error:', error);
    return false;
  }

  if (Array.isArray(data) && data.length > 0) {
    await touchQuestionFoldersUpdatedAt([cleanFolderId]);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('xeenaps-question-folder-membership-updated', {
        detail: { folderId: cleanFolderId, questionIds: uniqueIds },
      })
    );
  }
  return true;
};

export const removeQuestionsFromGroup = async (
  folderId: string,
  questionIds: string[]
): Promise<boolean> => {
  const cleanFolderId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanFolderId) return false;

  const uniqueIds = Array.from(
    new Set(questionIds.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return true;

  const { data, error } = await client
    .from('question_folder_items')
    .delete()
    .eq('folder_id', cleanFolderId)
    .in('question_id', uniqueIds)
    .select('folder_id');

  if (error) {
    console.error('[QuestionFolderService] removeQuestionsFromGroup error:', error);
    return false;
  }

  if (Array.isArray(data) && data.length > 0) {
    await touchQuestionFoldersUpdatedAt([cleanFolderId]);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('xeenaps-question-folder-membership-updated', {
        detail: { folderId: cleanFolderId, questionIds: uniqueIds },
      })
    );
  }
  return true;
};
