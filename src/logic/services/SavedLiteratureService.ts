import { LiteratureArticle, AcademicSearchField } from '@logic/types';
import { getResearchDbClient } from '../libs/researchDbClient';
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

const LOCAL_STORAGE_KEY = 'xeenaps_saved_literature_v1';
const EVENT_SAVED_LITERATURE_CHANGED = 'xeenaps_saved_literature_changed';

const SAVED_LIT_LIST_COLUMNS = [
  'id',
  'title',
  'authors',
  'year',
  'doi',
  'venue',
  'citationCount',
  'abstract',
  'isOpenAccess',
  'pdfUrl',
  'oaUrl',
  'url',
  'sourceApi',
  'savedAt',
  'lit_json_id',
  'storage_node_url',
  'created_at',
  'updated_at',
].join(',');

interface SavedLiteratureS3ShardPayload {
  version: number;
  id: string;
  savedAt: string;
  abstract: string;
}

export interface SavedLiteratureItem extends LiteratureArticle {
  savedAt: string;
  litJsonId?: string;
  storageNodeUrl?: string;
}

export interface FetchSavedParams {
  page?: number;
  limit?: number;
  search?: string;
  searchField?: AcademicSearchField;
  yearStart?: number;
  yearEnd?: number;
  sortBy?: 'saved_desc' | 'year_desc' | 'citations_desc' | 'title_asc';
}

export interface FetchSavedResponse {
  items: SavedLiteratureItem[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}

// Memory Cache & Helpers
let memoryCache: SavedLiteratureItem[] | null = null;

const getStoredLocalItems = (): SavedLiteratureItem[] => {
  if (typeof window === 'undefined') return [];
  if (memoryCache !== null) return memoryCache;
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      memoryCache = [];
      return [];
    }
    const parsed = JSON.parse(raw);
    memoryCache = Array.isArray(parsed) ? parsed : [];
    return memoryCache;
  } catch (err) {
    console.warn('[SavedLiteratureService] Failed reading localStorage cache:', err);
    memoryCache = [];
    return [];
  }
};

const persistLocalItems = (items: SavedLiteratureItem[]) => {
  memoryCache = items;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(EVENT_SAVED_LITERATURE_CHANGED));
  } catch (err) {
    console.warn('[SavedLiteratureService] Failed writing localStorage cache:', err);
  }
};

export const getSavedLiteratureIds = (): Set<string> => {
  const items = getStoredLocalItems();
  const ids = new Set<string>();
  for (const item of items) {
    if (item.paperId) ids.add(item.paperId.toLowerCase());
    if (item.doi) ids.add(item.doi.toLowerCase());
    if (item.title) ids.add(item.title.trim().toLowerCase());
  }
  return ids;
};

export const isLiteratureSaved = (article: Partial<LiteratureArticle>): boolean => {
  const ids = getSavedLiteratureIds();
  if (article.paperId && ids.has(article.paperId.toLowerCase())) return true;
  if (article.doi && ids.has(article.doi.toLowerCase())) return true;
  if (article.title && ids.has(article.title.trim().toLowerCase())) return true;
  return false;
};

/**
 * Fetch Saved Literature with Anti-Full-Table-Scan Pagination
 */
export const fetchSavedLiteraturePaginated = async (
  params: FetchSavedParams = {}
): Promise<FetchSavedResponse> => {
  const page = Math.max(1, params.page || 1);
  const limit = Math.max(1, params.limit || 15);
  const search = (params.search || '').trim().toLowerCase();
  const searchField = params.searchField || 'all';
  const yearStart = params.yearStart;
  const yearEnd = params.yearEnd;
  const sortBy = params.sortBy || 'saved_desc';

  const client = getResearchDbClient();

  // Try Supabase first if online
  if (client) {
    try {
      const from = (page - 1) * limit;
      const to = from + limit - 1;

      const { data, count, error } = await executeResilientSelect(
        SAVED_LIT_LIST_COLUMNS,
        async (activeColumns) => {
          let query = client.from('saved_literature').select(activeColumns, { count: 'exact' });

          // Apply Search Filter on Indexed Columns
          if (search) {
            if (searchField === 'title') {
              query = query.ilike('title', `%${search}%`);
            } else if (searchField === 'author') {
              query = query.ilike('search_all', `%${search}%`);
            } else {
              query = query.ilike('search_all', `%${search}%`);
            }
          }

          // Year Range Filters
          if (yearStart) {
            query = query.gte('year', yearStart);
          }
          if (yearEnd) {
            query = query.lte('year', yearEnd);
          }

          // Order
          if (sortBy === 'year_desc') {
            query = query.order('year', { ascending: false });
          } else if (sortBy === 'citations_desc') {
            query = query.order('citationCount', { ascending: false });
          } else if (sortBy === 'title_asc') {
            query = query.order('title', { ascending: true });
          } else {
            query = query.order('savedAt', { ascending: false });
          }

          return await query.range(from, to);
        }
      );

      if (!error && data) {
        const rawItems: SavedLiteratureItem[] = data.map((row: any) => ({
          paperId: row.id,
          title: row.title,
          authors: Array.isArray(row.authors) ? row.authors : [],
          year: row.year || 0,
          doi: row.doi || '',
          venue: row.venue || '',
          citationCount: row.citationCount || 0,
          abstract: row.abstract || '',
          isOpenAccess: Boolean(row.isOpenAccess),
          pdfUrl: row.pdfUrl || undefined,
          oaUrl: row.oaUrl || undefined,
          url: row.url || '',
          sourceApi: row.sourceApi || 'Saved',
          savedAt: row.savedAt || row.created_at || new Date().toISOString(),
          litJsonId: String(row.lit_json_id || ''),
          storageNodeUrl: String(row.storage_node_url || ''),
        }));

        const items = await hydrateManyWithConcurrency(
          rawItems,
          async (item) => {
            if (item.abstract?.trim() || !isValidS3AssetKey(item.litJsonId)) {
              return item;
            }
            const shard = await readJsonShard<SavedLiteratureS3ShardPayload>({
              jsonId: item.litJsonId,
              nodeUrl: item.storageNodeUrl,
              kind: 'saved_literature',
            });
            return shard?.abstract ? { ...item, abstract: shard.abstract } : item;
          },
          5
        );

        const total = count || items.length;
        return {
          items,
          totalCount: total,
          page,
          limit,
          hasMore: page * limit < total,
        };
      }
    } catch (supaErr) {
      console.warn('[SavedLiteratureService] Supabase query fallback to local cache:', supaErr);
    }
  }

  // Fallback to Local Client Cache with In-Memory Filter & Paging
  let all = [...getStoredLocalItems()];

  // Filter Search
  if (search) {
    all = all.filter((item) => {
      if (searchField === 'title') {
        return item.title.toLowerCase().includes(search);
      }
      if (searchField === 'author') {
        return item.authors.some((a) => a.name.toLowerCase().includes(search));
      }
      // All Fields
      const authorMatch = item.authors.some((a) => a.name.toLowerCase().includes(search));
      const titleMatch = item.title.toLowerCase().includes(search);
      const venueMatch = (item.venue || '').toLowerCase().includes(search);
      const doiMatch = (item.doi || '').toLowerCase().includes(search);
      const abstractMatch = (item.abstract || '').toLowerCase().includes(search);
      return titleMatch || authorMatch || venueMatch || doiMatch || abstractMatch;
    });
  }

  // Filter Year
  if (yearStart) {
    all = all.filter((item) => item.year >= yearStart);
  }
  if (yearEnd) {
    all = all.filter((item) => item.year <= yearEnd);
  }

  // Sort
  all.sort((a, b) => {
    if (sortBy === 'year_desc') {
      return (b.year || 0) - (a.year || 0);
    }
    if (sortBy === 'citations_desc') {
      return (b.citationCount || 0) - (a.citationCount || 0);
    }
    if (sortBy === 'title_asc') {
      return a.title.localeCompare(b.title);
    }
    return new Date(b.savedAt || 0).getTime() - new Date(a.savedAt || 0).getTime();
  });

  const totalCount = all.length;
  const startIndex = (page - 1) * limit;
  const pagedItems = all.slice(startIndex, startIndex + limit);

  return {
    items: pagedItems,
    totalCount,
    page,
    limit,
    hasMore: page * limit < totalCount,
  };
};

/**
 * Toggle Save / Pin for Literature Item
 */
export const toggleSaveLiteratureItem = async (
  article: LiteratureArticle
): Promise<{ isSaved: boolean }> => {
  const current = getStoredLocalItems();
  const existingIdx = current.findIndex(
    (item) =>
      (article.paperId && item.paperId === article.paperId) ||
      (article.doi && item.doi && item.doi.toLowerCase() === article.doi.toLowerCase()) ||
      (article.title && item.title.trim().toLowerCase() === article.title.trim().toLowerCase())
  );

  const client = getResearchDbClient();

  if (existingIdx >= 0) {
    // Remove from saved
    const itemToRemove = current[existingIdx];
    const updated = current.filter((_, idx) => idx !== existingIdx);
    persistLocalItems(updated);

    if (client && itemToRemove.paperId) {
      try {
        const { data: existing } = await client
          .from('saved_literature')
          .select('lit_json_id,storage_node_url')
          .eq('id', itemToRemove.paperId)
          .maybeSingle();
        if (existing) {
          await deleteJsonShard(
            String((existing as any).lit_json_id || ''),
            String((existing as any).storage_node_url || '')
          );
        }
      } catch {
        // Non-blocking S3 cleanup
      }

      try {
        await client.from('saved_literature').delete().eq('id', itemToRemove.paperId);
      } catch (err) {
        console.warn('[SavedLiteratureService] Supabase delete warning:', err);
      }
    }
    return { isSaved: false };
  } else {
    // Add to saved
    const newItem: SavedLiteratureItem = {
      ...article,
      paperId: article.paperId || (article.doi ? `doi_${article.doi}` : `item_${Date.now()}`),
      savedAt: new Date().toISOString(),
    };

    let litJsonId = '';
    let storageNodeUrl = '';
    let shardedToS3 = false;

    if (client && newItem.abstract?.trim()) {
      const shardRes = await writeJsonShard<SavedLiteratureS3ShardPayload>({
        kind: 'saved_literature',
        prefix: 'saved_lit',
        id: newItem.paperId,
        payload: {
          version: 1,
          id: newItem.paperId,
          savedAt: newItem.savedAt,
          abstract: newItem.abstract,
        },
      });
      if (shardRes.sharded && isValidS3AssetKey(shardRes.jsonId)) {
        litJsonId = shardRes.jsonId;
        storageNodeUrl = shardRes.nodeUrl;
        shardedToS3 = true;
        newItem.litJsonId = litJsonId;
        newItem.storageNodeUrl = storageNodeUrl;
      }
    }

    const updated = [newItem, ...current];
    persistLocalItems(updated);

    if (client) {
      try {
        const activePayload: Record<string, any> = {
          id: newItem.paperId,
          title: newItem.title,
          authors: newItem.authors,
          year: newItem.year,
          doi: newItem.doi,
          venue: newItem.venue,
          citationCount: newItem.citationCount,
          abstract: shardedToS3 ? '' : newItem.abstract,
          search_index: (newItem.abstract || '').replace(/\s+/g, ' ').trim().slice(0, 400),
          lit_json_id: litJsonId || '',
          storage_node_url: storageNodeUrl || '',
          isOpenAccess: newItem.isOpenAccess,
          pdfUrl: newItem.pdfUrl,
          oaUrl: newItem.oaUrl,
          url: newItem.url,
          sourceApi: newItem.sourceApi,
          savedAt: newItem.savedAt,
        };

        let { error } = await client.from('saved_literature').upsert(activePayload);
        for (let attempt = 0; error && isSupabaseColumnMismatchError(error) && attempt < 5; attempt++) {
          const missingCol = extractMissingSupabaseColumnName(error);
          if (!missingCol || missingCol === 'id') break;
          const matchingKey = Object.keys(activePayload).find(
            (k) => k.toLowerCase() === missingCol.toLowerCase()
          );
          if (!matchingKey) break;
          delete activePayload[matchingKey];
          const retry = await client.from('saved_literature').upsert(activePayload);
          error = retry.error;
        }
      } catch (err) {
        console.warn('[SavedLiteratureService] Supabase upsert warning:', err);
      }
    }
    return { isSaved: true };
  }
};

/**
 * Delete a specific saved literature item
 */
export const deleteSavedLiteratureItem = async (id: string): Promise<boolean> => {
  const current = getStoredLocalItems();
  const updated = current.filter(
    (item) => item.paperId !== id && item.doi !== id
  );
  persistLocalItems(updated);

  const client = getResearchDbClient();
  if (client) {
    try {
      const { data: existing } = await client
        .from('saved_literature')
        .select('lit_json_id,storage_node_url')
        .eq('id', id)
        .maybeSingle();
      if (existing) {
        await deleteJsonShard(
          String((existing as any).lit_json_id || ''),
          String((existing as any).storage_node_url || '')
        );
      }
    } catch {
      // Non-blocking S3 cleanup
    }

    try {
      await client.from('saved_literature').delete().eq('id', id);
    } catch (err) {
      console.warn('[SavedLiteratureService] Supabase delete error:', err);
    }
  }
  return true;
};

/**
 * Get Total Saved Count
 */
export const getSavedLiteratureCount = (): number => {
  return getStoredLocalItems().length;
};
