import { getSupabase } from '../libs/supabaseClient';
import { NoteColorTheme, NoteContent, NoteItem } from '@logic/types';
import { getUserTimezone } from '@logic/utils';
import { isValidS3AssetKey } from './unifiedStorageService';

const LOCAL_NOTES_CACHE_KEY = 'xeenaps_notes_v2_cache';
const NOTE_LIST_COLUMNS =
  'id,collection_id,collection_title,label,preview_text,tags,note_color,attachments_count,note_json_id,storage_node_url,is_favorite,is_used,created_at,updated_at';

const VALID_COLORS: NoteColorTheme[] = ['default', 'sky', 'amber', 'emerald', 'rose', 'slate'];

const isUuid = (val?: string): boolean =>
  typeof val === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val.trim());

const normalizeColor = (raw: any): NoteColorTheme =>
  VALID_COLORS.includes(raw) ? raw : 'default';

const normalizeTags = (raw: any): string[] => {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .map((t) => String(t || '').trim())
        .filter(Boolean)
    )
  ).slice(0, 12);
};

export const normalizeNoteRow = (row: any): NoteItem => {
  const rawContent = row.content_json ?? row.contentJson;
  const hasInlineContent =
    rawContent &&
    typeof rawContent === 'object' &&
    (typeof rawContent.description === 'string' || Array.isArray(rawContent.attachments)) &&
    (Boolean(rawContent.description) || (Array.isArray(rawContent.attachments) && rawContent.attachments.length > 0));

  return {
    id: String(row.id),
    collectionId: String(row.collection_id || row.collectionId || ''),
    collectionTitle: String(row.collection_title || row.collectionTitle || ''),
    label: String(row.label || 'Untitled Note'),
    previewText: String(row.preview_text || row.previewText || ''),
    tags: normalizeTags(row.tags),
    noteColor: normalizeColor(row.note_color || row.noteColor),
    attachmentsCount: Number(row.attachments_count ?? row.attachmentsCount ?? 0),
    noteJsonId: String(row.note_json_id || row.noteJsonId || ''),
    storageNodeUrl: String(row.storage_node_url || row.storageNodeUrl || ''),
    searchIndex: String(row.search_index || row.searchIndex || ''),
    contentJson: hasInlineContent ? (rawContent as NoteContent) : undefined,
    isFavorite: Boolean(row.is_favorite ?? row.isFavorite ?? false),
    isUsed: Boolean(row.is_used ?? row.isUsed ?? false),
    createdAt: String(row.created_at || row.createdAt || new Date().toISOString()),
    updatedAt: String(row.updated_at || row.updatedAt || row.created_at || new Date().toISOString()),
  };
};

const safeReadLocalNotes = (): NoteItem[] => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_NOTES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeNoteRow) : [];
  } catch {
    return [];
  }
};

const safeWriteLocalNotes = (notes: NoteItem[]): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_NOTES_CACHE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota errors
  }
};

const sortNotesLocal = (list: NoteItem[], sortKey: string, sortDir: string): NoteItem[] => {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
    if (sortKey === 'label') {
      return a.label.localeCompare(b.label) * dir;
    }
    const ta = new Date(sortKey === 'created_at' || sortKey === 'createdAt' ? a.createdAt : a.updatedAt).getTime();
    const tb = new Date(sortKey === 'created_at' || sortKey === 'createdAt' ? b.createdAt : b.updatedAt).getTime();
    return (ta - tb) * dir;
  });
};

const filterNotesLocal = (
  list: NoteItem[],
  search: string,
  collectionId: string,
  onlyFavorites: boolean
): NoteItem[] => {
  let out = list;
  if (collectionId === '__INDEPENDENT__') {
    out = out.filter((n) => !n.collectionId);
  } else if (collectionId === '__LINKED__') {
    out = out.filter((n) => Boolean(n.collectionId));
  } else if (collectionId) {
    out = out.filter((n) => n.collectionId === collectionId);
  }

  if (onlyFavorites) {
    out = out.filter((n) => n.isFavorite);
  }

  const q = search.trim().toLowerCase();
  if (q) {
    out = out.filter(
      (n) =>
        n.label.toLowerCase().includes(q) ||
        (n.collectionTitle || '').toLowerCase().includes(q) ||
        (n.previewText || '').toLowerCase().includes(q) ||
        (n.searchIndex || '').toLowerCase().includes(q) ||
        (n.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }
  return out;
};

const mapSortColumn = (sortKey: string): string => {
  switch (sortKey) {
    case 'createdAt':
    case 'created_at':
      return 'created_at';
    case 'label':
      return 'label';
    case 'isFavorite':
    case 'is_favorite':
      return 'is_favorite';
    case 'updatedAt':
    case 'updated_at':
    default:
      return 'updated_at';
  }
};

export const fetchNotesPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 40,
  search: string = '',
  collectionId: string = '',
  sortKey: string = 'updated_at',
  sortDir: string = 'desc',
  onlyFavorites: boolean = false
): Promise<{ items: NoteItem[]; totalCount: number; fromDatabase: boolean }> => {
  const cachedAll = safeReadLocalNotes();
  const client = getSupabase();

  if (!client) {
    const filtered = sortNotesLocal(
      filterNotesLocal(cachedAll, search, collectionId, onlyFavorites),
      sortKey,
      sortDir
    );
    const from = (page - 1) * limit;
    return {
      items: filtered.slice(from, from + limit),
      totalCount: filtered.length,
      fromDatabase: false,
    };
  }

  try {
    let query = client
      .from('notes')
      .select(NOTE_LIST_COLUMNS, { count: 'exact' });

    if (collectionId === '__INDEPENDENT__') {
      query = query.is('collection_id', null);
    } else if (collectionId === '__LINKED__') {
      query = query.not('collection_id', 'is', null);
    } else if (collectionId && isUuid(collectionId)) {
      query = query.eq('collection_id', collectionId);
    }

    if (onlyFavorites) {
      query = query.eq('is_favorite', true);
    }

    const cleanSearch = search.trim();
    if (cleanSearch) {
      query = query.ilike('search_all', `%${cleanSearch.toLowerCase()}%`);
    }

    query = query.order('is_favorite', { ascending: false });
    const dbSortCol = mapSortColumn(sortKey);
    if (dbSortCol !== 'is_favorite') {
      query = query.order(dbSortCol, { ascending: sortDir === 'asc' });
    }

    const from = (page - 1) * limit;
    const to = from + limit - 1;
    query = query.range(from, to);

    const { data, error, count } = await query;

    if (error) {
      console.warn('[NoteSupabaseService] Supabase fetch failed, using local cache:', error.message);
      const filtered = sortNotesLocal(
        filterNotesLocal(cachedAll, search, collectionId, onlyFavorites),
        sortKey,
        sortDir
      );
      return {
        items: filtered.slice(from, from + limit),
        totalCount: filtered.length,
        fromDatabase: false,
      };
    }

    const normalized = (data || []).map(normalizeNoteRow);

    if (!cleanSearch && !collectionId && !onlyFavorites && page === 1) {
      safeWriteLocalNotes(normalized);
    }

    return {
      items: normalized,
      totalCount: count ?? normalized.length,
      fromDatabase: true,
    };
  } catch (err) {
    console.warn('[NoteSupabaseService] Fetch fallback:', err);
    const filtered = sortNotesLocal(
      filterNotesLocal(cachedAll, search, collectionId, onlyFavorites),
      sortKey,
      sortDir
    );
    const from = (page - 1) * limit;
    return {
      items: filtered.slice(from, from + limit),
      totalCount: filtered.length,
      fromDatabase: false,
    };
  }
};

export const upsertNoteToSupabase = async (
  item: NoteItem
): Promise<{ success: boolean; savedToDb: boolean }> => {
  if (!item?.id) return { success: false, savedToDb: false };

  const currentLocal = safeReadLocalNotes();
  const existsIdx = currentLocal.findIndex((n) => n.id === item.id);
  const nextLocal =
    existsIdx >= 0
      ? currentLocal.map((n) => (n.id === item.id ? item : n))
      : [item, ...currentLocal];
  safeWriteLocalNotes(sortNotesLocal(nextLocal, 'updated_at', 'desc'));

  const client = getSupabase();
  if (!client) {
    return { success: true, savedToDb: false };
  }

  const nowIso = new Date().toISOString();
  const tz = getUserTimezone();
  const hasS3Shard = isValidS3AssetKey(item.noteJsonId);

  const payload = {
    id: item.id,
    collection_id: isUuid(item.collectionId) ? item.collectionId.trim() : null,
    collection_title: item.collectionTitle || '',
    label: (item.label || '').trim() || 'Untitled Note',
    preview_text: item.previewText || '',
    tags: normalizeTags(item.tags),
    note_color: normalizeColor(item.noteColor),
    attachments_count: Number(item.attachmentsCount ?? 0),
    note_json_id: item.noteJsonId || '',
    storage_node_url: item.storageNodeUrl || '',
    content_json: hasS3Shard ? {} : (item.contentJson || {}),
    search_index: (item.searchIndex || '').slice(0, 900),
    is_favorite: Boolean(item.isFavorite),
    is_used: Boolean(item.isUsed),
    created_datetime: item.createdAt || nowIso,
    updated_datetime: nowIso,
    updated_at: nowIso,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: tz,
    updated_timezone: tz,
  };

  try {
    const { error } = await client
      .from('notes')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      console.warn('[NoteSupabaseService] Upsert deferred to local cache:', error.message);
      return { success: true, savedToDb: false };
    }
    return { success: true, savedToDb: true };
  } catch (err) {
    console.warn('[NoteSupabaseService] Upsert exception:', err);
    return { success: true, savedToDb: false };
  }
};

export const patchNoteMetadataInSupabase = async (
  id: string,
  patch: Partial<Pick<NoteItem, 'isFavorite' | 'noteColor' | 'label' | 'collectionId' | 'collectionTitle' | 'tags'>>
): Promise<{ success: boolean; savedToDb: boolean }> => {
  if (!id) return { success: false, savedToDb: false };

  const nowIso = new Date().toISOString();
  const currentLocal = safeReadLocalNotes();
  const updatedLocal = currentLocal.map((n) =>
    n.id === id ? { ...n, ...patch, updatedAt: nowIso } : n
  );
  safeWriteLocalNotes(updatedLocal);

  const client = getSupabase();
  if (!client) return { success: true, savedToDb: false };

  const dbPatch: Record<string, any> = {
    updated_at: nowIso,
    updated_datetime: nowIso,
    updated_timezone: getUserTimezone(),
  };

  if (patch.isFavorite !== undefined) dbPatch.is_favorite = Boolean(patch.isFavorite);
  if (patch.noteColor !== undefined) dbPatch.note_color = normalizeColor(patch.noteColor);
  if (patch.label !== undefined) dbPatch.label = patch.label.trim() || 'Untitled Note';
  if (patch.collectionId !== undefined) {
    dbPatch.collection_id = isUuid(patch.collectionId) ? patch.collectionId.trim() : null;
  }
  if (patch.collectionTitle !== undefined) dbPatch.collection_title = patch.collectionTitle || '';
  if (patch.tags !== undefined) dbPatch.tags = normalizeTags(patch.tags);

  try {
    const { error } = await client.from('notes').update(dbPatch).eq('id', id);
    if (error) {
      console.warn('[NoteSupabaseService] Patch metadata warning:', error.message);
      return { success: true, savedToDb: false };
    }
    return { success: true, savedToDb: true };
  } catch {
    return { success: true, savedToDb: false };
  }
};

export const deleteNoteFromSupabase = async (id: string): Promise<boolean> => {
  if (!id) return false;

  const filteredLocal = safeReadLocalNotes().filter((n) => n.id !== id);
  safeWriteLocalNotes(filteredLocal);

  const client = getSupabase();
  if (!client) return true;

  try {
    const { error } = await client.from('notes').delete().eq('id', id);
    if (error) {
      console.warn('[NoteSupabaseService] Delete error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

export const fetchNoteContentFallbackFromSupabase = async (
  noteId: string
): Promise<NoteContent | null> => {
  const localHit = safeReadLocalNotes().find((n) => n.id === noteId);
  if (localHit?.contentJson) {
    return localHit.contentJson;
  }

  const client = getSupabase();
  if (!client || !noteId) return null;

  try {
    const { data, error } = await client
      .from('notes')
      .select('content_json')
      .eq('id', noteId)
      .maybeSingle();

    if (error || !data) return null;
    const raw = (data as any).content_json;
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.description !== 'string' && !Array.isArray(raw.attachments)) return null;
    return {
      description: String(raw.description || ''),
      attachments: Array.isArray(raw.attachments) ? raw.attachments : [],
    };
  } catch {
    return null;
  }
};

export const fetchNoteByIdFromSupabase = async (id: string): Promise<NoteItem | null> => {
  if (!id) return null;

  const localHit = safeReadLocalNotes().find((n) => n.id === id);
  const client = getSupabase();
  if (!client) return localHit || null;

  try {
    const { data, error } = await client
      .from('notes')
      .select(NOTE_LIST_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (error || !data) {
      return localHit || null;
    }
    return normalizeNoteRow(data);
  } catch {
    return localHit || null;
  }
};