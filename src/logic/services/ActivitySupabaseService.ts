import { getSupabase } from '../libs/supabaseClient';
import {
  ActivityItem,
  ActivityLevel,
  ActivityRole,
  ActivityType,
  ActivityVaultItem,
} from '@logic/types';
import { getCurrentDeviceISO, getUserTimezone } from '@logic/utils';
import {
  executeResilientSelect,
  extractMissingSupabaseColumnName,
  isSupabaseColumnMismatchError,
} from '../utils/supabaseSelectHelper';
import { deleteJsonShard, readJsonShard, writeJsonShard } from './jsonShardHelper';
import { isValidS3AssetKey } from './unifiedStorageService';

const LOCAL_ACTIVITIES_CACHE_KEY = 'xeenaps_activities_v1_cache';

export const ACTIVITY_LIST_COLUMNS = [
  'id',
  'type',
  'eventName',
  'organizer',
  'location',
  'level',
  'startDate',
  'endDate',
  'role',
  'certificateNumber',
  'credit',
  'link',
  'isFavorite',
  'vaultJsonId',
  'vault_count',
  'vault_items',
  'storageNodeUrl',
  'certificateFileId',
  'certificateNodeUrl',
  'certificateFileName',
  'certificateMimeType',
  'created_at',
  'updated_at',
].join(',');

export const ACTIVITY_LIST_WITH_DESC_COLUMNS = `${ACTIVITY_LIST_COLUMNS},description`;

export interface ActivityQueryOptions {
  level?: string;
  onlyFavorites?: boolean;
  pinnedFirst?: boolean;
  includeDescription?: boolean;
}

const stripHtmlForSearch = (html?: string): string => {
  if (!html) return '';
  return String(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const buildActivitySearchAll = (item: Partial<ActivityItem>): string => {
  const vaultText = Array.isArray(item.vault_items)
    ? item.vault_items
        .map((v) => `${v.label || ''} ${v.url || ''}`.trim())
        .filter(Boolean)
        .join(' ')
    : '';

  return [
    item.eventName,
    item.organizer,
    item.location,
    item.type,
    item.level,
    item.role,
    item.certificateNumber,
    item.credit,
    item.link,
    stripHtmlForSearch(item.description),
    item.notes,
    vaultText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
};

const normalizeVaultItems = (raw: any): ActivityVaultItem[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((v) => v && typeof v === 'object')
    .map((v, idx) => ({
      id: String(v.id || `vault-${idx}-${v.fileId || v.url || v.label || 'item'}`),
      type: v.type === 'FILE' ? 'FILE' : 'LINK',
      fileId: v.fileId ? String(v.fileId) : undefined,
      nodeId: v.nodeId ? String(v.nodeId) : undefined,
      url: v.url ? String(v.url) : undefined,
      label: String(v.label || (v.type === 'FILE' ? 'Attached File' : 'External Link')),
      mimeType: v.mimeType ? String(v.mimeType) : undefined,
      nodeUrl: v.nodeUrl ? String(v.nodeUrl) : undefined,
      sizeBytes: typeof v.sizeBytes === 'number' && Number.isFinite(v.sizeBytes) && v.sizeBytes >= 0 ? Math.trunc(v.sizeBytes) : undefined,
      createdAt: v.createdAt ? String(v.createdAt) : undefined,
    }));
};

export const normalizeActivityRow = (row: any): ActivityItem => {
  const nowIso = getCurrentDeviceISO();
  const normalizedVault = normalizeVaultItems(row.vault_items);
  const rawVaultCount = row.vault_count ?? row.vaultCount;
  const vaultCount =
    rawVaultCount !== undefined && rawVaultCount !== null
      ? Math.max(Number(rawVaultCount) || 0, normalizedVault.length)
      : normalizedVault.length;

  return {
    id: String(row.id || ''),
    type: (row.type || ActivityType.SEMINAR) as ActivityType,
    eventName: String(row.eventName || row.event_name || ''),
    organizer: String(row.organizer || ''),
    location: String(row.location || ''),
    level: (row.level || ActivityLevel.NATIONAL) as ActivityLevel,
    startDate: String(row.startDate || row.start_date || ''),
    endDate: String(row.endDate || row.end_date || row.startDate || row.start_date || ''),
    role: (row.role || ActivityRole.PARTICIPANT) as ActivityRole,
    description: String(row.description || ''),
    notes: String(row.notes || ''),
    certificateNumber: String(row.certificateNumber || row.certificate_number || ''),
    credit: String(row.credit || ''),
    link: String(row.link || ''),
    isFavorite: Boolean(row.isFavorite ?? row.is_favorite ?? false),
    vaultJsonId: String(row.vaultJsonId || row.vault_json_id || ''),
    vault_items: normalizedVault,
    vaultCount,
    storageNodeUrl: String(row.storageNodeUrl || row.storage_node_url || ''),
    certificateFileId: String(row.certificateFileId || row.certificate_file_id || ''),
    certificateNodeUrl: String(row.certificateNodeUrl || row.certificate_node_url || ''),
    certificateFileName: String(row.certificateFileName || row.certificate_file_name || ''),
    certificateMimeType: String(row.certificateMimeType || row.certificate_mime_type || ''),
    createdAt: String(row.createdAt || row.created_at || row.created_datetime || nowIso),
    updatedAt: String(row.updatedAt || row.updated_at || row.updated_datetime || row.created_at || nowIso),
  };
};

const safeReadLocalActivities = (): ActivityItem[] => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_ACTIVITIES_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeActivityRow) : [];
  } catch {
    return [];
  }
};

const safeWriteLocalActivities = (items: ActivityItem[]): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_ACTIVITIES_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
};

const mergeSlimActivitiesWithCache = (
  slimItems: ActivityItem[],
  cachedExisting: ActivityItem[]
): ActivityItem[] => {
  if (!cachedExisting.length) return slimItems;
  const byId = new Map(cachedExisting.map((item) => [item.id, item]));
  return slimItems.map((slim) => {
    const prev = byId.get(slim.id);
    if (!prev || (prev.updatedAt && slim.updatedAt && prev.updatedAt !== slim.updatedAt)) {
      return slim;
    }
    return {
      ...prev,
      ...slim,
      description: slim.description || prev.description,
      notes: prev.notes,
      vaultJsonId: slim.vaultJsonId || prev.vaultJsonId,
      vaultCount: slim.vaultCount ?? prev.vaultCount,
      storageNodeUrl: slim.storageNodeUrl || prev.storageNodeUrl,
    };
  });
};

const sortActivitiesLocal = (
  list: ActivityItem[],
  sortKey: string = 'startDate',
  sortDir: string = 'desc',
  pinnedFirst: boolean = true
): ActivityItem[] => {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...list].sort((a, b) => {
    if ((pinnedFirst || sortKey === 'isFavorite') && a.isFavorite !== b.isFavorite) {
      return a.isFavorite ? -1 : 1;
    }
    if (sortKey === 'eventName') {
      return a.eventName.localeCompare(b.eventName) * dir;
    }
    if (sortKey === 'updatedAt' || sortKey === 'updated_at') {
      const ta = new Date(a.updatedAt || a.createdAt).getTime() || 0;
      const tb = new Date(b.updatedAt || b.createdAt).getTime() || 0;
      return (ta - tb) * dir;
    }
    const dateA = a.startDate || a.createdAt || '';
    const dateB = b.startDate || b.createdAt || '';
    const cmp = dateA.localeCompare(dateB) * dir;
    if (cmp !== 0) return cmp;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
};

const filterActivitiesLocal = (
  list: ActivityItem[],
  search: string,
  startDate: string,
  endDate: string,
  type: string,
  options?: ActivityQueryOptions
): ActivityItem[] => {
  let out = list;

  if (type && type !== 'All') {
    out = out.filter((item) => item.type === type);
  }

  if (options?.level && options.level !== 'All') {
    out = out.filter((item) => item.level === options.level);
  }

  if (options?.onlyFavorites) {
    out = out.filter((item) => item.isFavorite);
  }

  if (startDate) {
    out = out.filter((item) => (item.startDate || '') >= startDate);
  }

  if (endDate) {
    out = out.filter((item) => (item.startDate || '') <= endDate);
  }

  const q = search.trim().toLowerCase();
  if (q) {
    out = out.filter((item) => buildActivitySearchAll(item).includes(q));
  }

  return out;
};

export const fetchActivitiesPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  startDate: string = '',
  endDate: string = '',
  type: string = 'All',
  sortKey: string = 'startDate',
  sortDir: string = 'desc',
  options?: ActivityQueryOptions
): Promise<{ items: ActivityItem[]; totalCount: number }> => {
  const cachedAll = safeReadLocalActivities();
  const pinnedFirst = options?.pinnedFirst ?? true;
  const client = getSupabase();

  if (!client) {
    const filtered = sortActivitiesLocal(
      filterActivitiesLocal(cachedAll, search, startDate, endDate, type, options),
      sortKey,
      sortDir,
      pinnedFirst
    );
    const from = (page - 1) * limit;
    return {
      items: filtered.slice(from, from + limit),
      totalCount: filtered.length,
    };
  }

  try {
    const cleanSearch = search.trim();
    const from = (page - 1) * limit;
    const to = from + limit - 1;
    const selectColumns = options?.includeDescription
      ? ACTIVITY_LIST_WITH_DESC_COLUMNS
      : ACTIVITY_LIST_COLUMNS;

    const { data, error, count } = await executeResilientSelect(
      selectColumns,
      async (activeColumns) => {
        let query = client
          .from('activities')
          .select(activeColumns, { count: 'exact' });

        if (type && type !== 'All') {
          query = query.eq('type', type);
        }

        if (options?.level && options.level !== 'All') {
          query = query.eq('level', options.level);
        }

        if (options?.onlyFavorites) {
          query = query.eq('isFavorite', true);
        }

        if (cleanSearch) {
          query = query.ilike('search_all', `%${cleanSearch.toLowerCase()}%`);
        }

        if (startDate) {
          query = query.gte('startDate', startDate);
        }
        if (endDate) {
          query = query.lte('startDate', endDate);
        }

        if (pinnedFirst || sortKey === 'isFavorite') {
          query = query.order('isFavorite', { ascending: false });
        }

        const dbSortCol =
          sortKey === 'eventName'
            ? 'eventName'
            : sortKey === 'updatedAt' || sortKey === 'updated_at'
            ? 'updated_at'
            : 'startDate';

        if (sortKey !== 'isFavorite') {
          query = query.order(dbSortCol, { ascending: sortDir === 'asc' });
        } else {
          query = query.order('startDate', { ascending: false });
        }

        query = query.range(from, to);

        return await query;
      }
    );

    if (error) {
      if (error.code !== 'PGRST205') {
        console.warn('[ActivitySupabaseService] Fetch failed, using local cache:', error.message);
      }
      const filtered = sortActivitiesLocal(
        filterActivitiesLocal(cachedAll, search, startDate, endDate, type, options),
        sortKey,
        sortDir,
        pinnedFirst
      );
      return {
        items: filtered.slice(from, from + limit),
        totalCount: filtered.length,
      };
    }

    const normalized = (data || []).map(normalizeActivityRow);

    if (
      page === 1 &&
      !cleanSearch &&
      !startDate &&
      !endDate &&
      type === 'All' &&
      (!options?.level || options.level === 'All') &&
      !options?.onlyFavorites
    ) {
      safeWriteLocalActivities(mergeSlimActivitiesWithCache(normalized, cachedAll));
    }

    return {
      items: normalized,
      totalCount: count ?? normalized.length,
    };
  } catch (err) {
    console.warn('[ActivitySupabaseService] Unexpected fetch error, using cache:', err);
    const filtered = sortActivitiesLocal(
      filterActivitiesLocal(cachedAll, search, startDate, endDate, type, options),
      sortKey,
      sortDir,
      pinnedFirst
    );
    const from = (page - 1) * limit;
    return {
      items: filtered.slice(from, from + limit),
      totalCount: filtered.length,
    };
  }
};

interface ActivityS3ShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  notes: string;
  vault_items: ActivityVaultItem[];
}

const hasHeavyActivityContent = (item: ActivityItem): boolean =>
  Boolean(item.notes?.trim() || (item.vault_items && item.vault_items.length > 0));

const buildActivitySearchIndex = (item: ActivityItem): string => {
  const vaultText = Array.isArray(item.vault_items)
    ? item.vault_items.map((v) => `${v.label || ''} ${v.url || ''}`.trim()).filter(Boolean).join(' ')
    : '';
  return [item.notes, vaultText].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 500);
};

const hydrateActivityFromS3 = async (item: ActivityItem): Promise<ActivityItem> => {
  if (!isValidS3AssetKey(item.vaultJsonId)) return item;
  if (hasHeavyActivityContent(item)) return item;

  const shard = await readJsonShard<ActivityS3ShardPayload>({
    jsonId: item.vaultJsonId,
    nodeUrl: item.storageNodeUrl,
    kind: 'activity',
  });
  if (!shard || typeof shard !== 'object') return item;

  const hydratedVault =
    Array.isArray(shard.vault_items) && shard.vault_items.length > 0
      ? normalizeVaultItems(shard.vault_items)
      : item.vault_items || [];

  return {
    ...item,
    notes: shard.notes ?? item.notes,
    vault_items: hydratedVault,
    vaultCount: Math.max(item.vaultCount || 0, hydratedVault.length),
  };
};

export const upsertActivityToSupabase = async (item: ActivityItem): Promise<boolean> => {
  if (!item?.id) return false;

  const normalized = normalizeActivityRow(item);
  const nowIso = getCurrentDeviceISO();
  const tz = getUserTimezone();
  const vaultItemsSafe = Array.isArray(normalized.vault_items) ? normalized.vault_items : [];
  const itemToCache: ActivityItem = {
    ...normalized,
    vault_items: vaultItemsSafe,
    vaultCount: vaultItemsSafe.length,
    createdAt: normalized.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const client = getSupabase();

  let previousKey = itemToCache.vaultJsonId || '';
  let previousNodeUrl = itemToCache.storageNodeUrl || '';
  if (client && !previousKey) {
    try {
      const { data: existingRow } = await client
        .from('activities')
        .select('vaultJsonId,storageNodeUrl')
        .eq('id', itemToCache.id)
        .maybeSingle();
      if (existingRow) {
        previousKey = String((existingRow as any).vaultJsonId || '');
        previousNodeUrl = String((existingRow as any).storageNodeUrl || '');
      }
    } catch {
      // Non-fatal pre-migration lookup
    }
  }

  let vaultJsonId = previousKey;
  let storageNodeUrl = previousNodeUrl;
  let shardedToS3 = false;

  if (client && hasHeavyActivityContent(itemToCache)) {
    const shardRes = await writeJsonShard<ActivityS3ShardPayload>({
      kind: 'activity',
      prefix: 'act',
      id: itemToCache.id,
      payload: {
        version: 1,
        id: itemToCache.id,
        updatedAt: nowIso,
        notes: itemToCache.notes || '',
        vault_items: vaultItemsSafe,
      },
      previousKey,
      previousNodeUrl,
    });
    if (shardRes.sharded && isValidS3AssetKey(shardRes.jsonId)) {
      vaultJsonId = shardRes.jsonId;
      storageNodeUrl = shardRes.nodeUrl;
      shardedToS3 = true;
      itemToCache.vaultJsonId = vaultJsonId;
      itemToCache.storageNodeUrl = storageNodeUrl;
    }
  } else if (client && isValidS3AssetKey(previousKey)) {
    await deleteJsonShard(previousKey, previousNodeUrl);
    vaultJsonId = '';
    storageNodeUrl = '';
    itemToCache.vaultJsonId = '';
    itemToCache.storageNodeUrl = '';
  }

  const currentLocal = safeReadLocalActivities();
  const existsIdx = currentLocal.findIndex((a) => a.id === itemToCache.id);
  const nextLocal =
    existsIdx >= 0
      ? currentLocal.map((a) => (a.id === itemToCache.id ? itemToCache : a))
      : [itemToCache, ...currentLocal];
  safeWriteLocalActivities(sortActivitiesLocal(nextLocal, 'startDate', 'desc', true));

  if (!client) return true;

  const payload: Record<string, any> = {
    id: itemToCache.id,
    type: itemToCache.type || ActivityType.SEMINAR,
    eventName: itemToCache.eventName.trim(),
    organizer: itemToCache.organizer.trim(),
    location: itemToCache.location.trim(),
    level: itemToCache.level || ActivityLevel.NATIONAL,
    startDate: itemToCache.startDate || '',
    endDate: itemToCache.endDate || itemToCache.startDate || '',
    role: itemToCache.role || ActivityRole.PARTICIPANT,
    description: itemToCache.description || '',
    notes: shardedToS3 ? '' : (itemToCache.notes || ''),
    certificateNumber: itemToCache.certificateNumber.trim(),
    credit: itemToCache.credit.trim(),
    link: itemToCache.link.trim(),
    isFavorite: Boolean(itemToCache.isFavorite),
    vaultJsonId: vaultJsonId || '',
    vault_items: shardedToS3 ? [] : vaultItemsSafe,
    vault_count: vaultItemsSafe.length,
    storageNodeUrl: storageNodeUrl || '',
    certificateFileId: itemToCache.certificateFileId || '',
    certificateNodeUrl: itemToCache.certificateNodeUrl || '',
    certificateFileName: itemToCache.certificateFileName || '',
    certificateMimeType: itemToCache.certificateMimeType || '',
    search_index: buildActivitySearchIndex(itemToCache),
    search_all: buildActivitySearchAll(itemToCache),
    created_datetime: itemToCache.createdAt || nowIso,
    updated_datetime: nowIso,
    updated_at: nowIso,
    created_by: 'admin-01',
    updated_by: 'admin-01',
    created_timezone: tz,
    updated_timezone: tz,
  };

  try {
    let activePayload = { ...payload };
    let { error } = await client
      .from('activities')
      .upsert(activePayload, { onConflict: 'id' });

    for (let attempt = 0; error && isSupabaseColumnMismatchError(error) && attempt < 6; attempt++) {
      const missingCol = extractMissingSupabaseColumnName(error);
      if (!missingCol || missingCol === 'id') break;
      const matchingKey = Object.keys(activePayload).find(
        (k) => k.toLowerCase() === missingCol.toLowerCase()
      );
      if (!matchingKey) break;
      delete activePayload[matchingKey];
      const retry = await client.from('activities').upsert(activePayload, { onConflict: 'id' });
      error = retry.error;
    }

    if (error) {
      console.warn('[ActivitySupabaseService] Upsert deferred to local cache:', error.message);
      return true;
    }
    return true;
  } catch (err) {
    console.warn('[ActivitySupabaseService] Upsert exception:', err);
    return true;
  }
};

export const patchActivityFavoriteInSupabase = async (
  id: string,
  isFavorite: boolean
): Promise<boolean> => {
  if (!id) return false;

  const nowIso = getCurrentDeviceISO();
  const currentLocal = safeReadLocalActivities();
  const nextLocal = currentLocal.map((a) =>
    a.id === id ? { ...a, isFavorite, updatedAt: nowIso } : a
  );
  safeWriteLocalActivities(nextLocal);

  const client = getSupabase();
  if (!client) return true;

  try {
    const { error } = await client
      .from('activities')
      .update({
        isFavorite: Boolean(isFavorite),
        updated_at: nowIso,
        updated_datetime: nowIso,
        updated_timezone: getUserTimezone(),
      })
      .eq('id', id);

    if (error) {
      console.warn('[ActivitySupabaseService] Pin update warning:', error.message);
      return true;
    }
    return true;
  } catch {
    return true;
  }
};

export const deleteActivityFromSupabase = async (id: string): Promise<boolean> => {
  if (!id) return false;

  const filteredLocal = safeReadLocalActivities().filter((a) => a.id !== id);
  safeWriteLocalActivities(filteredLocal);

  const client = getSupabase();
  if (!client) return true;

  try {
    const { data: existing } = await client
      .from('activities')
      .select('vaultJsonId,storageNodeUrl')
      .eq('id', id)
      .maybeSingle();
    if (existing) {
      await deleteJsonShard(
        String((existing as any).vaultJsonId || ''),
        String((existing as any).storageNodeUrl || '')
      );
    }
  } catch {
    // Non-blocking S3 shard cleanup
  }

  try {
    const { error } = await client
      .from('activities')
      .delete()
      .eq('id', id);

    if (error) {
      console.error('[ActivitySupabaseService] Delete error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

export const fetchActivityByIdFromSupabase = async (id: string): Promise<ActivityItem | null> => {
  if (!id) return null;

  const localHit = safeReadLocalActivities().find((a) => a.id === id) || null;
  const client = getSupabase();
  if (!client) return localHit;

  try {
    const { data, error } = await client
      .from('activities')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return localHit;
    const fullItem = await hydrateActivityFromS3(normalizeActivityRow(data));
    const currentLocal = safeReadLocalActivities();
    const nextLocal = currentLocal.some((a) => a.id === fullItem.id)
      ? currentLocal.map((a) => (a.id === fullItem.id ? fullItem : a))
      : [fullItem, ...currentLocal];
    safeWriteLocalActivities(sortActivitiesLocal(nextLocal, 'startDate', 'desc', true));
    return fullItem;
  } catch {
    return localHit;
  }
};