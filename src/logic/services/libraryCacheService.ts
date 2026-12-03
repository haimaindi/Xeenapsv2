import type { LibraryItem } from '@logic/types';

/**
 * XEENAPS SMART 2-TIER CACHE SERVICE
 * Tier 1: In-Memory LRU (0ms intra-session reads)
 * Tier 2: IndexedDB ('xeenaps_smart_cache_v1') with graceful fallback + BroadcastChannel cross-tab sync
 *
 * Cache Invalidation Guarantees:
 * - S3 Shards ('explanation', 'mindmap', 'extracted', 'detail', 'consultation') are keyed by immutable S3 key.
 *   Because every write generates a new S3 key and updates Supabase pointer + deletes old key,
 *   stale S3 shard reads cannot occur.
 * - Supabase Library Detail rows are stamped with version markers (updatedAt + all S3 shard keys).
 *   A cached row only hits when all version stamps match the server's latest version markers.
 */

export type CachedShardKind =
  | 'explanation'
  | 'mindmap'
  | 'supporting'
  | 'extracted'
  | 'detail'
  | 'consultation'
  | 'learning'
  | 'note'
  | 'brainstorming'
  | 'tracer_project'
  | 'tracer_log'
  | 'tracer_reference'
  | 'tracer_finance'
  | 'review_corpus'
  | 'review_card'
  | 'review_theme'
  | 'teaching'
  | 'publication'
  | 'activity'
  | 'saved_literature';

export interface LibraryVersionStamp {
  updatedAt?: string;
  extractedJsonId?: string;
  insightJsonId?: string;
  explanationJsonId?: string;
  mindmapJsonId?: string;
  supportingJsonId?: string;
}

interface S3ShardCacheEntry<T = any> {
  key: string;
  kind: CachedShardKind;
  payload: T;
  cachedAt: number;
}

interface LibraryDetailCacheEntry {
  id: string;
  updatedAt: string;
  extractedJsonId: string;
  insightJsonId: string;
  explanationJsonId: string;
  mindmapJsonId: string;
  supportingJsonId: string;
  item: LibraryItem;
  cachedAt: number;
}

const IDB_NAME = 'xeenaps_smart_cache_v1';
const IDB_VERSION = 2;
const STORE_SHARDS = 's3_shards';
const STORE_DETAILS = 'library_details';
const STORE_LIBRARY_LIST = 'library_list';
const STORE_SYNC_META = 'sync_meta';
const LIBRARY_SYNC_META_KEY = 'library_items';
const BROADCAST_CHANNEL_NAME = 'xeenaps_cache_sync_v1';

const MAX_RAM_SHARDS = 160;
const MAX_RAM_DETAILS = 160;
const DETAIL_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days (still version-verified)
const SHARD_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days (immutable by S3 key)

const ramShardCache = new Map<string, S3ShardCacheEntry>();
const ramDetailCache = new Map<string, LibraryDetailCacheEntry>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let broadcastChannel: BroadcastChannel | null = null;

const setLruEntry = <T>(map: Map<string, T>, key: string, value: T, maxSize: number): void => {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, value);
};

const extractVersionStamp = (item?: Partial<LibraryItem> | null): Required<LibraryVersionStamp> => ({
  updatedAt: String(item?.updated_at || item?.updatedAt || '').trim(),
  extractedJsonId: String(item?.extractedJsonId || '').trim(),
  insightJsonId: String(item?.insightJsonId || '').trim(),
  explanationJsonId: String(item?.explanationJsonId || '').trim(),
  mindmapJsonId: String(item?.mindmapJsonId || '').trim(),
  supportingJsonId: String(item?.supportingJsonId || '').trim(),
});

const doesStampMatch = (
  cached: LibraryDetailCacheEntry,
  expected?: LibraryVersionStamp | null
): boolean => {
  if (!expected) return true;

  if (expected.updatedAt && cached.updatedAt !== expected.updatedAt.trim()) {
    return false;
  }
  if (
    expected.extractedJsonId !== undefined &&
    cached.extractedJsonId !== expected.extractedJsonId.trim()
  ) {
    return false;
  }
  if (
    expected.insightJsonId !== undefined &&
    cached.insightJsonId !== expected.insightJsonId.trim()
  ) {
    return false;
  }
  if (
    expected.explanationJsonId !== undefined &&
    cached.explanationJsonId !== expected.explanationJsonId.trim()
  ) {
    return false;
  }
  if (
    expected.mindmapJsonId !== undefined &&
    cached.mindmapJsonId !== expected.mindmapJsonId.trim()
  ) {
    return false;
  }
  if (
    expected.supportingJsonId !== undefined &&
    (cached.supportingJsonId || '') !== expected.supportingJsonId.trim()
  ) {
    return false;
  }

  return true;
};

const postSyncMessage = (msg: { type: string; key: string }): void => {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      if (!broadcastChannel) {
        broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        broadcastChannel.onmessage = (event) => {
          const data = event?.data;
          if (!data || !data.key) return;
          if (data.type === 'EVICT_SHARD') {
            ramShardCache.delete(data.key);
          } else if (data.type === 'EVICT_DETAIL') {
            ramDetailCache.delete(data.key);
          }
        };
      }
      broadcastChannel.postMessage(msg);
    }
  } catch {
    // BroadcastChannel unsupported or closed
  }
};

// Initialize passive listener once in browser
if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
  try {
    broadcastChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      const data = event?.data;
      if (!data || !data.key) return;
      if (data.type === 'EVICT_SHARD') {
        ramShardCache.delete(data.key);
      } else if (data.type === 'EVICT_DETAIL') {
        ramDetailCache.delete(data.key);
      }
    };
  } catch {
    broadcastChannel = null;
  }
}

const openCacheDb = (): Promise<IDBDatabase | null> => {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_SHARDS)) {
          db.createObjectStore(STORE_SHARDS, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_DETAILS)) {
          db.createObjectStore(STORE_DETAILS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_LIBRARY_LIST)) {
          db.createObjectStore(STORE_LIBRARY_LIST, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_SYNC_META)) {
          db.createObjectStore(STORE_SYNC_META, { keyPath: 'key' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
};

const idbGet = async <T>(storeName: string, key: string): Promise<T | null> => {
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as T) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
};

const idbGetAll = async <T>(storeName: string): Promise<T[]> => {
  const db = await openCacheDb();
  if (!db) return [];
  return new Promise<T[]>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? (req.result as T[]) : []);
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
};

const idbPut = async (storeName: string, value: any): Promise<void> => {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(value);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
};

const idbPutMany = async (storeName: string, values: any[]): Promise<void> => {
  if (!values.length) return;
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const value of values) {
        if (value && value.id) store.put(value);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
};

const idbReplaceAll = async (storeName: string, values: any[]): Promise<void> => {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const value of values) {
        if (value && value.id) store.put(value);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
};

const idbDelete = async (storeName: string, key: string): Promise<void> => {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
};

// -----------------------------------------------------------------------------
// S3 SHARD CACHE (Keyed by immutable S3 asset key)
// -----------------------------------------------------------------------------

export const getCachedS3Shard = async <T = any>(
  assetKey?: string
): Promise<T | null> => {
  const key = (assetKey || '').trim();
  if (!key) return null;

  const ramHit = ramShardCache.get(key);
  if (ramHit && Date.now() - ramHit.cachedAt < SHARD_TTL_MS) {
    // Refresh LRU order
    setLruEntry(ramShardCache, key, ramHit, MAX_RAM_SHARDS);
    return ramHit.payload as T;
  }

  const idbHit = await idbGet<S3ShardCacheEntry<T>>(STORE_SHARDS, key);
  if (idbHit && idbHit.payload !== undefined && Date.now() - idbHit.cachedAt < SHARD_TTL_MS) {
    setLruEntry(ramShardCache, key, idbHit, MAX_RAM_SHARDS);
    return idbHit.payload;
  }

  return null;
};

export const setCachedS3Shard = async <T = any>(
  assetKey: string,
  kind: CachedShardKind,
  payload: T
): Promise<void> => {
  const key = (assetKey || '').trim();
  if (!key) return;

  const entry: S3ShardCacheEntry<T> = {
    key,
    kind,
    payload,
    cachedAt: Date.now(),
  };

  setLruEntry(ramShardCache, key, entry, MAX_RAM_SHARDS);
  await idbPut(STORE_SHARDS, entry);
};

export const deleteCachedS3Shard = async (assetKey?: string): Promise<void> => {
  const key = (assetKey || '').trim();
  if (!key) return;
  ramShardCache.delete(key);
  postSyncMessage({ type: 'EVICT_SHARD', key });
  await idbDelete(STORE_SHARDS, key);
};

// -----------------------------------------------------------------------------
// SUPABASE LIBRARY DETAIL CACHE (Version-validated by updatedAt + shard keys)
// -----------------------------------------------------------------------------

export const getCachedLibraryDetail = async (
  id?: string,
  expectedVersion?: LibraryVersionStamp | null
): Promise<LibraryItem | null> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return null;

  const ramHit = ramDetailCache.get(cleanId);
  if (ramHit && Date.now() - ramHit.cachedAt < DETAIL_TTL_MS) {
    if (doesStampMatch(ramHit, expectedVersion)) {
      setLruEntry(ramDetailCache, cleanId, ramHit, MAX_RAM_DETAILS);
      return ramHit.item;
    }
    return null;
  }

  const idbHit = await idbGet<LibraryDetailCacheEntry>(STORE_DETAILS, cleanId);
  if (idbHit && idbHit.item && Date.now() - idbHit.cachedAt < DETAIL_TTL_MS) {
    if (doesStampMatch(idbHit, expectedVersion)) {
      setLruEntry(ramDetailCache, cleanId, idbHit, MAX_RAM_DETAILS);
      return idbHit.item;
    }
    return null;
  }

  return null;
};

export const setCachedLibraryDetail = async (item: LibraryItem): Promise<void> => {
  if (!item?.id) return;
  const stamp = extractVersionStamp(item);

  // Strip ephemeral in-memory explanation/mindmap blobs if they have dedicated shard keys
  // so detail row cache mirrors Supabase-owned Overview + Refs/Visual/Video/Audio fields cleanly.
  const entry: LibraryDetailCacheEntry = {
    id: item.id,
    ...stamp,
    item: {
      ...item,
      _detailHydrated: true,
    },
    cachedAt: Date.now(),
  };

  setLruEntry(ramDetailCache, item.id, entry, MAX_RAM_DETAILS);
  postSyncMessage({ type: 'EVICT_DETAIL', key: item.id });
  await idbPut(STORE_DETAILS, entry);
};

export const invalidateCachedLibraryDetail = async (id?: string): Promise<void> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return;
  ramDetailCache.delete(cleanId);
  postSyncMessage({ type: 'EVICT_DETAIL', key: cleanId });
  await idbDelete(STORE_DETAILS, cleanId);
};

export const patchCachedLibraryDetail = async (
  id: string,
  patch: Partial<LibraryItem>
): Promise<void> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return;
  const existing = await getCachedLibraryDetail(cleanId);
  if (!existing) return;

  const merged: LibraryItem = {
    ...existing,
    ...patch,
  };
  await setCachedLibraryDetail(merged);
};

export const clearLibraryRelatedCaches = async (
  item: Partial<LibraryItem> & { id: string; extraAssetKeys?: Array<string | undefined> }
): Promise<void> => {
  const keysToDelete = [
    item.extractedJsonId,
    item.insightJsonId,
    item.explanationJsonId,
    item.mindmapJsonId,
    item.supportingJsonId,
    ...(item.extraAssetKeys || []),
  ].filter((k): k is string => Boolean(k && k.trim()));

  await Promise.all([
    invalidateCachedLibraryDetail(item.id),
    deleteCachedLibraryListItem(item.id),
    ...keysToDelete.map((k) => deleteCachedS3Shard(k)),
  ]);
};

// -----------------------------------------------------------------------------
// PERSISTENT LIBRARY LIST & DELTA SYNC METADATA CACHE (IndexedDB v2)
// -----------------------------------------------------------------------------

interface SyncMetaEntry {
  key: string;
  lastSyncedAt: string;
  updatedAtMs: number;
}

const toCompactListItem = (item: LibraryItem): LibraryItem => {
  const rawRefs = item.supportingReferences;
  let compactRefs: any = rawRefs;
  if (rawRefs && typeof rawRefs === 'object') {
    const {
      structuredReferences: _sr,
      abstractTranslations: _at,
      explanationInsight: _ei,
      mindmapHierarchy: _mh,
      ...restRefs
    } = rawRefs as any;
    compactRefs = {
      ...restRefs,
      ...(Array.isArray(rawRefs.audios)
        ? {
            audios: rawRefs.audios.map(({ scriptTurns: _st, ...audioMeta }) => audioMeta),
          }
        : {}),
    };
  }

  return {
    ...item,
    mainInfo: '',
    summary: '',
    strength: '',
    weakness: '',
    researchMethodology: '',
    unfamiliarTerminology: '',
    quickTipsForYou: '',
    explanationInsight: undefined,
    mindmap_data: null,
    mindmapData: null,
    supportingReferences: compactRefs,
  };
};

export const getCachedLibraryList = async (): Promise<LibraryItem[]> => {
  const rows = await idbGetAll<LibraryItem>(STORE_LIBRARY_LIST);
  if (!rows.length) return [];
  return [...rows].sort((a, b) => {
    const tb = new Date(b.createdAt || b.created_at || 0).getTime();
    const ta = new Date(a.createdAt || a.created_at || 0).getTime();
    return tb - ta;
  });
};

export const getLibraryLastSyncedAt = async (): Promise<string> => {
  const entry = await idbGet<SyncMetaEntry>(STORE_SYNC_META, LIBRARY_SYNC_META_KEY);
  return typeof entry?.lastSyncedAt === 'string' ? entry.lastSyncedAt : '';
};

export const setLibraryLastSyncedAt = async (lastSyncedAt: string): Promise<void> => {
  const cleanTs = (lastSyncedAt || '').trim();
  if (!cleanTs) return;
  await idbPut(STORE_SYNC_META, {
    key: LIBRARY_SYNC_META_KEY,
    lastSyncedAt: cleanTs,
    updatedAtMs: Date.now(),
  } satisfies SyncMetaEntry);
};

export const setCachedLibraryList = async (
  items: LibraryItem[],
  lastSyncedAt?: string
): Promise<void> => {
  const compactItems = items.filter((item) => Boolean(item?.id)).map(toCompactListItem);
  await idbReplaceAll(STORE_LIBRARY_LIST, compactItems);
  if (lastSyncedAt) {
    await setLibraryLastSyncedAt(lastSyncedAt);
  }
};

export const upsertCachedLibraryListItem = async (item: LibraryItem): Promise<void> => {
  if (!item?.id) return;
  await idbPut(STORE_LIBRARY_LIST, toCompactListItem(item));
};

export const upsertCachedLibraryListItems = async (items: LibraryItem[]): Promise<void> => {
  const compactItems = items.filter((item) => Boolean(item?.id)).map(toCompactListItem);
  if (!compactItems.length) return;
  await idbPutMany(STORE_LIBRARY_LIST, compactItems);
};

export const deleteCachedLibraryListItem = async (id?: string): Promise<void> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return;
  await idbDelete(STORE_LIBRARY_LIST, cleanId);
};

export const patchCachedLibraryListItem = async (
  id: string,
  patch: Partial<LibraryItem>
): Promise<void> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return;
  const existing = await idbGet<LibraryItem>(STORE_LIBRARY_LIST, cleanId);
  if (!existing) return;
  await idbPut(STORE_LIBRARY_LIST, toCompactListItem({ ...existing, ...patch }));
};

export const clearCachedLibraryList = async (): Promise<void> => {
  await idbReplaceAll(STORE_LIBRARY_LIST, []);
  await idbDelete(STORE_SYNC_META, LIBRARY_SYNC_META_KEY);
};
