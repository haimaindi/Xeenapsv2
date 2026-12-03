import { getSupabase } from './supabaseClient';
import { LibraryFolder, LibraryItem } from '@logic/types';
import { getUserTimezone } from '@logic/utils';
import { fetchLibraryPaginatedFromSupabase } from './LibrarySupabaseService';

/**
 * XEENAPS LIBRARY FOLDER SERVICE
 * Manages Google Drive-style Many-to-Many Library Folders (`library_folders` & `library_folder_items`).
 * Uses 25+1 lookahead pagination (zero full-table scans & zero COUNT(*)).
 * Deleting a folder or removing an item from a folder NEVER deletes or edits the underlying LibraryItem.
 */

export type FolderSortKey = 'name' | 'updated_at' | 'created_at';
export type FolderSortDir = 'asc' | 'desc';

export interface FetchFoldersPaginatedParams {
  parentId?: string | null;
  search?: string;
  page?: number;
  limit?: number;
  sortKey?: FolderSortKey;
  sortDir?: FolderSortDir;
  excludeFolderId?: string;
}

export interface FetchFoldersPaginatedResult {
  folders: LibraryFolder[];
  hasMore: boolean;
}

const FOLDER_COLUMNS = [
  'id',
  'name',
  'description',
  'parent_id',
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
  itemCounts?: Map<string, number>,
  subfolderCounts?: Map<string, number>
): LibraryFolder => ({
  id: row.id,
  name: row.name || 'Untitled Folder',
  description: row.description || '',
  parentId: row.parent_id ?? row.parentId ?? null,
  color: row.color || '#004A74',
  isPinned: Boolean(row.is_pinned ?? row.isPinned),
  itemCount: itemCounts?.get(row.id) ?? 0,
  subfolderCount: subfolderCounts?.get(row.id) ?? 0,
  createdAt: row.created_at || row.createdAt || new Date().toISOString(),
  updatedAt: row.updated_at || row.updatedAt || new Date().toISOString(),
  created_at: row.created_at,
  updated_at: row.updated_at,
  created_datetime: row.created_datetime,
  updated_datetime: row.updated_datetime,
  created_by: row.created_by || 'admin-01',
  updated_by: row.updated_by || 'admin-01',
  created_timezone: row.created_timezone || 'Asia/Jakarta',
  updated_timezone: row.updated_timezone || 'Asia/Jakarta',
});

/**
 * Fetches exact item and direct subfolder counts scoped strictly to visible folder IDs (never full-table scan).
 */
const fetchFolderCountsForIds = async (
  folderIds: string[]
): Promise<{
  itemCounts: Map<string, number>;
  subfolderCounts: Map<string, number>;
}> => {
  const itemCounts = new Map<string, number>();
  const subfolderCounts = new Map<string, number>();
  const client = getSupabase();
  const cleanIds = Array.from(new Set(folderIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) {
    return { itemCounts, subfolderCounts };
  }

  const [itemsRes, foldersRes] = await Promise.all([
    client.from('library_folder_items').select('folder_id').in('folder_id', cleanIds),
    client.from('library_folders').select('parent_id').in('parent_id', cleanIds),
  ]);

  if (!itemsRes.error && Array.isArray(itemsRes.data)) {
    for (const row of itemsRes.data) {
      const fId = String((row as any).folder_id || '').trim();
      if (fId) itemCounts.set(fId, (itemCounts.get(fId) || 0) + 1);
    }
  }

  if (!foldersRes.error && Array.isArray(foldersRes.data)) {
    for (const row of foldersRes.data) {
      const pId = String((row as any).parent_id || '').trim();
      if (pId) subfolderCounts.set(pId, (subfolderCounts.get(pId) || 0) + 1);
    }
  }

  return { itemCounts, subfolderCounts };
};

/**
 * Explicitly bumps `updated_at` and `updated_datetime` on folders whenever collections are added or removed.
 * Ensures folder sort order reflects collection membership changes immediately without touching library_items.
 */
const touchFoldersUpdatedAt = async (folderIds: string[]): Promise<void> => {
  const client = getSupabase();
  const cleanIds = Array.from(new Set(folderIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) return;

  const now = new Date().toISOString();
  const timezone = getUserTimezone();

  const { error } = await client
    .from('library_folders')
    .update({
      updated_at: now,
      updated_datetime: now,
      updated_by: 'admin-01',
      updated_timezone: timezone,
    })
    .in('id', cleanIds);

  if (error) {
    console.warn('[LibraryFolderService] touchFoldersUpdatedAt warning:', error.message);
  }
};

/**
 * Paginated Folder Query using 25+1 Lookahead Pagination (Zero Full Table Scan, Zero COUNT(*)).
 */
export const fetchLibraryFoldersPaginated = async (
  params: FetchFoldersPaginatedParams = {}
): Promise<FetchFoldersPaginatedResult> => {
  const client = getSupabase();
  if (!client) return { folders: [], hasMore: false };

  const page = Math.max(1, params.page || 1);
  const limit = Math.max(1, params.limit || 25);
  const from = (page - 1) * limit;
  const to = from + limit; // Fetch limit + 1 (e.g. 26 rows) for lookahead

  const sortKey: FolderSortKey = params.sortKey || 'updated_at';
  const sortDir: FolderSortDir = params.sortDir || 'desc';
  const dbSortColumn =
    sortKey === 'name'
      ? 'name'
      : sortKey === 'created_at'
      ? 'created_at'
      : 'updated_at';

  let query = client.from('library_folders').select(FOLDER_COLUMNS);

  if (params.parentId === null) {
    query = query.is('parent_id', null);
  } else if (typeof params.parentId === 'string' && params.parentId.trim()) {
    query = query.eq('parent_id', params.parentId.trim());
  }

  if (params.excludeFolderId && params.excludeFolderId.trim()) {
    query = query.neq('id', params.excludeFolderId.trim());
  }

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
      console.error('[LibraryFolderService] fetchLibraryFoldersPaginated error:', error);
    }
    return { folders: [], hasMore: false };
  }

  const rawRows = Array.isArray(data) ? data : [];
  const hasMore = rawRows.length > limit;
  const pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;
  const pageIds = pageRows.map((r: any) => String(r.id || '').trim()).filter(Boolean);

  const counts = await fetchFolderCountsForIds(pageIds);

  return {
    folders: pageRows.map((row) =>
      normalizeFolderRow(row, counts.itemCounts, counts.subfolderCounts)
    ),
    hasMore,
  };
};

export interface FolderTreeEntry {
  folder: LibraryFolder;
  depth: number;
}

export interface FetchFolderTreePaginatedResult {
  entries: FolderTreeEntry[];
  hasMore: boolean;
}

const compareRawFolderRows = (
  a: any,
  b: any,
  sortKey: FolderSortKey,
  sortDir: FolderSortDir
): number => {
  const aPinned = Boolean(a.is_pinned ?? a.isPinned) ? 1 : 0;
  const bPinned = Boolean(b.is_pinned ?? b.isPinned) ? 1 : 0;
  if (aPinned !== bPinned) return bPinned - aPinned;

  const dir = sortDir === 'asc' ? 1 : -1;
  if (sortKey === 'name') {
    const cmp = String(a.name || '').localeCompare(String(b.name || ''));
    if (cmp !== 0) return cmp * dir;
  } else {
    const col = sortKey === 'created_at' ? 'created_at' : 'updated_at';
    const cmp = String(a[col] || '').localeCompare(String(b[col] || ''));
    if (cmp !== 0) return cmp * dir;
  }

  return String(a.id || '').localeCompare(String(b.id || ''));
};

/**
 * Paginates root folders (25+1 lookahead) when browsing and eagerly groups descendant subfolders
 * right underneath their parent folder so child folders are indented and never orphaned.
 */
export const fetchLibraryFolderTreePaginated = async (
  params: FetchFoldersPaginatedParams = {}
): Promise<FetchFolderTreePaginatedResult> => {
  const client = getSupabase();
  if (!client) return { entries: [], hasMore: false };

  const page = Math.max(1, params.page || 1);
  const limit = Math.max(1, params.limit || 25);
  const from = (page - 1) * limit;
  const to = from + limit;

  const sortKey: FolderSortKey = params.sortKey || 'updated_at';
  const sortDir: FolderSortDir = params.sortDir || 'desc';
  const dbSortColumn =
    sortKey === 'name'
      ? 'name'
      : sortKey === 'created_at'
      ? 'created_at'
      : 'updated_at';

  const cleanExclude = params.excludeFolderId?.trim() || '';
  const cleanSearch = (params.search || '').trim();

  if (!cleanSearch) {
    let rootQuery = client.from('library_folders').select(FOLDER_COLUMNS).is('parent_id', null);
    if (cleanExclude) {
      rootQuery = rootQuery.neq('id', cleanExclude);
    }
    rootQuery = rootQuery
      .order('is_pinned', { ascending: false })
      .order(dbSortColumn, { ascending: sortDir === 'asc' })
      .order('id', { ascending: true })
      .range(from, to);

    const { data: rootData, error: rootError } = await rootQuery;
    if (rootError) {
      if (rootError.code !== 'PGRST205') {
        console.error('[LibraryFolderService] fetchLibraryFolderTreePaginated error:', rootError);
      }
      return { entries: [], hasMore: false };
    }

    const rawRoots = Array.isArray(rootData) ? rootData : [];
    const hasMore = rawRoots.length > limit;
    const pageRoots = hasMore ? rawRoots.slice(0, limit) : rawRoots;
    if (pageRoots.length === 0) return { entries: [], hasMore: false };

    const seenIds = new Set<string>(pageRoots.map((r: any) => String(r.id || '').trim()).filter(Boolean));
    const allRows: any[] = [...pageRoots];
    const childrenByParent = new Map<string, any[]>();
    let frontier = Array.from(seenIds);

    for (let hop = 0; hop < 8 && frontier.length > 0; hop++) {
      let childQuery = client
        .from('library_folders')
        .select(FOLDER_COLUMNS)
        .in('parent_id', frontier);

      if (cleanExclude) {
        childQuery = childQuery.neq('id', cleanExclude);
      }

      childQuery = childQuery
        .order('is_pinned', { ascending: false })
        .order(dbSortColumn, { ascending: sortDir === 'asc' })
        .order('id', { ascending: true });

      const { data: childData, error: childError } = await childQuery;
      if (childError || !Array.isArray(childData) || childData.length === 0) {
        break;
      }

      const nextFrontier: string[] = [];
      for (const row of childData) {
        const id = String((row as any).id || '').trim();
        const pId = String((row as any).parent_id || '').trim();
        if (!id || !pId || seenIds.has(id)) continue;
        seenIds.add(id);
        allRows.push(row);
        nextFrontier.push(id);
        const list = childrenByParent.get(pId) || [];
        list.push(row);
        childrenByParent.set(pId, list);
      }
      frontier = nextFrontier;
    }

    const counts = await fetchFolderCountsForIds(allRows.map((r: any) => String(r.id || '').trim()));
    const entries: FolderTreeEntry[] = [];

    const visit = (row: any, depth: number) => {
      const folder = normalizeFolderRow(row, counts.itemCounts, counts.subfolderCounts);
      entries.push({ folder, depth });
      const children = childrenByParent.get(folder.id) || [];
      children.sort((a, b) => compareRawFolderRows(a, b, sortKey, sortDir));
      for (const child of children) {
        visit(child, depth + 1);
      }
    };

    for (const rootRow of pageRoots) {
      visit(rootRow, 0);
    }

    return { entries, hasMore };
  }

  // Search mode: lookahead fetch matching folders, resolve their ancestor chain, and group tree cleanly
  let searchQuery = client.from('library_folders').select(FOLDER_COLUMNS);
  if (cleanExclude) {
    searchQuery = searchQuery.neq('id', cleanExclude);
  }
  const safeTerm = cleanSearch
    .replace(/[%_,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (safeTerm) {
    const tokens = safeTerm.split(' ').filter(Boolean).slice(0, 6);
    for (const token of tokens) {
      searchQuery = searchQuery.ilike('search_all', `%${token}%`);
    }
  }
  searchQuery = searchQuery
    .order('is_pinned', { ascending: false })
    .order(dbSortColumn, { ascending: sortDir === 'asc' })
    .order('id', { ascending: true })
    .range(from, to);

  const { data: matchData, error: matchError } = await searchQuery;
  if (matchError) {
    if (matchError.code !== 'PGRST205') {
      console.error('[LibraryFolderService] fetchLibraryFolderTreePaginated search error:', matchError);
    }
    return { entries: [], hasMore: false };
  }

  const rawMatches = Array.isArray(matchData) ? matchData : [];
  const hasMore = rawMatches.length > limit;
  const pageMatches = hasMore ? rawMatches.slice(0, limit) : rawMatches;
  if (pageMatches.length === 0) return { entries: [], hasMore: false };

  const rowsById = new Map<string, any>();
  for (const r of pageMatches) {
    const id = String((r as any).id || '').trim();
    if (id) rowsById.set(id, r);
  }

  // Resolve missing parent folders up to 8 hops so matched child folders render indented under parents
  for (let hop = 0; hop < 8; hop++) {
    const missingParentIds = Array.from(
      new Set(
        Array.from(rowsById.values())
          .map((r: any) => String(r.parent_id || '').trim())
          .filter((pId) => Boolean(pId) && !rowsById.has(pId) && pId !== cleanExclude)
      )
    );
    if (missingParentIds.length === 0) break;

    const { data: parentRows, error: parentErr } = await client
      .from('library_folders')
      .select(FOLDER_COLUMNS)
      .in('id', missingParentIds);

    if (parentErr || !Array.isArray(parentRows) || parentRows.length === 0) break;
    let addedAny = false;
    for (const pRow of parentRows) {
      const id = String((pRow as any).id || '').trim();
      if (id && !rowsById.has(id)) {
        rowsById.set(id, pRow);
        addedAny = true;
      }
    }
    if (!addedAny) break;
  }

  const allNodes = Array.from(rowsById.values());
  const counts = await fetchFolderCountsForIds(allNodes.map((r: any) => String(r.id || '').trim()));

  const childrenByParent = new Map<string, any[]>();
  const topNodes: any[] = [];
  for (const row of allNodes) {
    const pId = String((row as any).parent_id || '').trim();
    if (pId && rowsById.has(pId)) {
      const list = childrenByParent.get(pId) || [];
      list.push(row);
      childrenByParent.set(pId, list);
    } else {
      topNodes.push(row);
    }
  }
  topNodes.sort((a, b) => compareRawFolderRows(a, b, sortKey, sortDir));

  const entries: FolderTreeEntry[] = [];
  const visited = new Set<string>();
  const visitSearchNode = (row: any, depth: number) => {
    const id = String((row as any).id || '').trim();
    if (!id || visited.has(id)) return;
    visited.add(id);
    const folder = normalizeFolderRow(row, counts.itemCounts, counts.subfolderCounts);
    entries.push({ folder, depth });
    const children = childrenByParent.get(folder.id) || [];
    children.sort((a, b) => compareRawFolderRows(a, b, sortKey, sortDir));
    for (const child of children) {
      visitSearchNode(child, depth + 1);
    }
  };

  for (const top of topNodes) {
    visitSearchNode(top, 0);
  }

  return { entries, hasMore };
};

/**
 * Fetches parent folder names strictly for a bounded set of parent IDs (for path display in pickers).
 */
export const fetchFolderNamesByIds = async (
  folderIds: string[]
): Promise<Map<string, string>> => {
  const map = new Map<string, string>();
  const client = getSupabase();
  const cleanIds = Array.from(new Set(folderIds.map((id) => (id || '').trim()).filter(Boolean)));
  if (!client || cleanIds.length === 0) return map;

  const { data, error } = await client
    .from('library_folders')
    .select('id,name')
    .in('id', cleanIds);

  if (!error && Array.isArray(data)) {
    for (const row of data) {
      const id = String((row as any).id || '').trim();
      const name = String((row as any).name || '').trim();
      if (id && name) map.set(id, name);
    }
  }

  return map;
};

export const fetchLibraryFolderById = async (
  folderId: string
): Promise<LibraryFolder | null> => {
  const cleanId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return null;

  const [{ data, error }, counts] = await Promise.all([
    client.from('library_folders').select(FOLDER_COLUMNS).eq('id', cleanId).maybeSingle(),
    fetchFolderCountsForIds([cleanId]),
  ]);

  if (error || !data) return null;
  return normalizeFolderRow(data, counts.itemCounts, counts.subfolderCounts);
};

/**
 * Walks ancestor chain iteratively via PK lookup (max depth 10) instead of scanning all folders.
 */
export const fetchFolderBreadcrumbs = async (
  folderId: string
): Promise<LibraryFolder[]> => {
  const client = getSupabase();
  const trail: LibraryFolder[] = [];
  const visited = new Set<string>();
  let currentId: string | null | undefined = (folderId || '').trim();

  if (!client || !currentId) return trail;

  for (let depth = 0; depth < 10 && currentId && !visited.has(currentId); depth++) {
    visited.add(currentId);
    const { data, error } = await client
      .from('library_folders')
      .select(FOLDER_COLUMNS)
      .eq('id', currentId)
      .maybeSingle();

    if (error || !data) break;
    const node = normalizeFolderRow(data);
    trail.unshift(node);
    currentId = node.parentId;
  }

  return trail;
};

export const createLibraryFolder = async (payload: {
  name: string;
  description?: string;
  parentId?: string | null;
  color?: string;
}): Promise<LibraryFolder | null> => {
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
    parent_id: payload.parentId || null,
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
    .from('library_folders')
    .insert(row)
    .select(FOLDER_COLUMNS)
    .single();

  if (error || !data) {
    console.error('[LibraryFolderService] createLibraryFolder error:', error);
    return null;
  }

  const folder = normalizeFolderRow(data);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-folder-updated', { detail: folder }));
  }
  return folder;
};

export const updateLibraryFolder = async (
  id: string,
  patch: {
    name?: string;
    description?: string;
    color?: string;
    isPinned?: boolean;
    parentId?: string | null;
  }
): Promise<LibraryFolder | null> => {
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
  if (patch.parentId !== undefined && patch.parentId !== cleanId) {
    updatePayload.parent_id = patch.parentId || null;
  }

  const { data, error } = await client
    .from('library_folders')
    .update(updatePayload)
    .eq('id', cleanId)
    .select(FOLDER_COLUMNS)
    .single();

  if (error || !data) {
    console.error('[LibraryFolderService] updateLibraryFolder error:', error);
    return null;
  }

  const folder = normalizeFolderRow(data);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-folder-updated', { detail: folder }));
  }
  return folder;
};

export const deleteLibraryFolder = async (folderId: string): Promise<boolean> => {
  const cleanId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return false;

  const { error } = await client
    .from('library_folders')
    .delete()
    .eq('id', cleanId);

  if (error) {
    console.error('[LibraryFolderService] deleteLibraryFolder error:', error);
    return false;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-folder-deleted', { detail: cleanId }));
  }
  return true;
};

export const fetchFolderItemIds = async (folderId: string): Promise<string[]> => {
  const cleanId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return [];

  const { data, error } = await client
    .from('library_folder_items')
    .select('library_id')
    .eq('folder_id', cleanId);

  if (error || !Array.isArray(data)) {
    console.error('[LibraryFolderService] fetchFolderItemIds error:', error);
    return [];
  }

  return data.map((r: any) => String(r.library_id || '').trim()).filter(Boolean);
};

export const fetchFolderItemsPaginated = async (
  folderId: string,
  page: number = 1,
  limit: number = 25,
  search: string = '',
  type: string = 'All',
  sortKey: string = 'createdAt',
  sortDir: string = 'desc',
  statusFilter?: { onlyFavorite?: boolean; onlyBookmarked?: boolean }
): Promise<{ items: LibraryItem[]; hasMore: boolean }> => {
  const memberIds = await fetchFolderItemIds(folderId);
  if (memberIds.length === 0) {
    return { items: [], hasMore: false };
  }

  return await fetchLibraryPaginatedFromSupabase(
    page,
    limit,
    search,
    type,
    '',
    sortKey,
    sortDir,
    undefined,
    undefined,
    memberIds,
    statusFilter
  );
};

export const fetchItemFolderIds = async (libraryId: string): Promise<string[]> => {
  const cleanId = (libraryId || '').trim();
  const client = getSupabase();
  if (!client || !cleanId) return [];

  const { data, error } = await client
    .from('library_folder_items')
    .select('folder_id')
    .eq('library_id', cleanId);

  if (error || !Array.isArray(data)) {
    console.error('[LibraryFolderService] fetchItemFolderIds error:', error);
    return [];
  }

  return data.map((r: any) => String(r.folder_id || '').trim()).filter(Boolean);
};

export const addItemsToFolder = async (
  folderId: string,
  libraryIds: string[]
): Promise<boolean> => {
  const cleanFolderId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanFolderId) return false;

  const uniqueIds = Array.from(
    new Set(libraryIds.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return true;

  const now = new Date().toISOString();
  const timezone = getUserTimezone();

  const rows = uniqueIds.map((libraryId) => ({
    folder_id: cleanFolderId,
    library_id: libraryId,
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
    .from('library_folder_items')
    .upsert(rows, { onConflict: 'folder_id,library_id', ignoreDuplicates: true })
    .select('folder_id');

  if (error) {
    console.error('[LibraryFolderService] addItemsToFolder error:', error);
    return false;
  }

  if (Array.isArray(data) && data.length > 0) {
    await touchFoldersUpdatedAt([cleanFolderId]);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('xeenaps-folder-membership-updated', {
        detail: { folderId: cleanFolderId, libraryIds: uniqueIds },
      })
    );
  }
  return true;
};

export const removeItemsFromFolder = async (
  folderId: string,
  libraryIds: string[]
): Promise<boolean> => {
  const cleanFolderId = (folderId || '').trim();
  const client = getSupabase();
  if (!client || !cleanFolderId) return false;

  const uniqueIds = Array.from(
    new Set(libraryIds.map((id) => (id || '').trim()).filter(Boolean))
  );
  if (uniqueIds.length === 0) return true;

  const { data, error } = await client
    .from('library_folder_items')
    .delete()
    .eq('folder_id', cleanFolderId)
    .in('library_id', uniqueIds)
    .select('folder_id');

  if (error) {
    console.error('[LibraryFolderService] removeItemsFromFolder error:', error);
    return false;
  }

  if (Array.isArray(data) && data.length > 0) {
    await touchFoldersUpdatedAt([cleanFolderId]);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('xeenaps-folder-membership-updated', {
        detail: { folderId: cleanFolderId, libraryIds: uniqueIds },
      })
    );
  }
  return true;
};

export const setItemFolders = async (
  libraryId: string,
  targetFolderIds: string[]
): Promise<boolean> => {
  const cleanLibraryId = (libraryId || '').trim();
  const client = getSupabase();
  if (!client || !cleanLibraryId) return false;

  const existingIds = await fetchItemFolderIds(cleanLibraryId);
  const targetSet = new Set(targetFolderIds.map((id) => id.trim()).filter(Boolean));
  const existingSet = new Set(existingIds);

  const toAdd = Array.from(targetSet).filter((id) => !existingSet.has(id));
  const toRemove = existingIds.filter((id) => !targetSet.has(id));

  const now = new Date().toISOString();
  const timezone = getUserTimezone();

  if (toAdd.length > 0) {
    const rows = toAdd.map((folderId) => ({
      folder_id: folderId,
      library_id: cleanLibraryId,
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

    const { error: addError } = await client
      .from('library_folder_items')
      .upsert(rows, { onConflict: 'folder_id,library_id', ignoreDuplicates: true });

    if (addError) {
      console.error('[LibraryFolderService] setItemFolders add error:', addError);
      return false;
    }
  }

  if (toRemove.length > 0) {
    const { error: removeError } = await client
      .from('library_folder_items')
      .delete()
      .eq('library_id', cleanLibraryId)
      .in('folder_id', toRemove);

    if (removeError) {
      console.error('[LibraryFolderService] setItemFolders remove error:', removeError);
      return false;
    }
  }

  const touchedFolderIds = Array.from(new Set([...toAdd, ...toRemove]));
  if (touchedFolderIds.length > 0) {
    await touchFoldersUpdatedAt(touchedFolderIds);
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('xeenaps-folder-membership-updated', {
        detail: { libraryIds: [cleanLibraryId] },
      })
    );
  }
  return true;
};
