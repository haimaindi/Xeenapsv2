import { getSupabase } from './supabaseClient';
import {
  PublicationAuthor,
  PublicationAuthorRole,
  PublicationItem,
  PublicationStatus,
  PublicationVaultItem,
} from '@logic/types';
import { getCurrentDeviceISO, getUserTimezone } from '@logic/utils';
import {
  executeResilientSelect,
  extractMissingSupabaseColumnName,
  isSupabaseColumnMismatchError,
} from '../utils/supabaseSelectHelper';
import { deleteJsonShard, readJsonShard, writeJsonShard } from './jsonShardHelper';
import { isValidS3AssetKey } from './unifiedStorageService';

const LOCAL_PUBLICATION_CACHE_KEY = 'xeenaps_publications_v1_cache';

export const PUBLICATION_LIST_COLUMNS = [
  'id',
  'title',
  'authors',
  'authorList',
  'type',
  'status',
  'publisherName',
  'indexing',
  'quartile',
  'doi',
  'volume',
  'issue',
  'pages',
  'year',
  'publicationDate',
  'manuscriptLink',
  'isFavorite',
  'vaultJsonId',
  'storageNodeUrl',
  'created_at',
  'updated_at',
].join(',');

export interface PublicationQueryFilters {
  type?: string;
  status?: string;
  indexing?: string;
  year?: string;
  onlyFavorites?: boolean;
}

const VALID_ROLES: PublicationAuthorRole[] = [
  'First Author',
  'Corresponding Author',
  'Co-Author',
];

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

const normalizeAuthorList = (rawList: any, rawAuthors: any): PublicationAuthor[] => {
  const parsedList = parseJsonArray(rawList)
    .filter((a) => a && typeof a === 'object' && String(a.name || '').trim())
    .map((a, idx) => ({
      name: String(a.name || '').trim(),
      order: Number.isFinite(Number(a.order)) && Number(a.order) > 0 ? Number(a.order) : idx + 1,
      role: VALID_ROLES.includes(a.role)
        ? (a.role as PublicationAuthorRole)
        : idx === 0
        ? 'First Author'
        : 'Co-Author',
    }))
    .sort((a, b) => a.order - b.order)
    .map((a, idx) => ({ ...a, order: idx + 1 }));

  if (parsedList.length > 0) return parsedList;

  const fallbackAuthors = Array.isArray(rawAuthors)
    ? rawAuthors.map((n) => String(n || '').trim()).filter(Boolean)
    : [];

  return fallbackAuthors.map((name, idx) => ({
    name,
    order: idx + 1,
    role: idx === 0 ? 'First Author' : 'Co-Author',
  }));
};

const normalizeVaultItems = (raw: any): PublicationVaultItem[] => {
  return parseJsonArray(raw)
    .filter((v) => v && typeof v === 'object')
    .map((v, idx) => ({
      id: String(v.id || `pub-vault-${idx}-${v.fileId || v.url || v.label || 'item'}`),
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

export const normalizePublicationRow = (row: any): PublicationItem => {
  const nowIso = getCurrentDeviceISO();
  const authorList = normalizeAuthorList(row?.authorList ?? row?.author_list, row?.authors);
  const authors = authorList.length > 0
    ? authorList.map((a) => a.name)
    : Array.isArray(row?.authors)
    ? row.authors.map((n: any) => String(n || '').trim()).filter(Boolean)
    : [];

  const keywords = Array.isArray(row?.keywords)
    ? row.keywords.map((k: any) => String(k || '').trim()).filter(Boolean)
    : typeof row?.keywords === 'string' && row.keywords.trim()
    ? row.keywords.split(',').map((k: string) => k.trim()).filter(Boolean)
    : [];

  return {
    id: String(row?.id || ''),
    title: String(row?.title || ''),
    authors,
    authorList,
    type: String(row?.type || row?.publication_type || 'Journal'),
    status: (row?.status || row?.publication_status || PublicationStatus.DRAFT) as PublicationStatus,
    publisherName: String(row?.publisherName || row?.publisher_or_journal || ''),
    researchDomain: String(row?.researchDomain || row?.research_domain || ''),
    affiliation: String(row?.affiliation || ''),
    indexing: String(row?.indexing || ''),
    quartile: String(row?.quartile || row?.rank || ''),
    doi: String(row?.doi || row?.doi_number || ''),
    issn_isbn: String(row?.issn_isbn || ''),
    volume: String(row?.volume || ''),
    issue: String(row?.issue || ''),
    pages: String(row?.pages || ''),
    year: String(row?.year || ''),
    submissionDate: String(row?.submissionDate || row?.submission_date || ''),
    acceptanceDate: String(row?.acceptanceDate || row?.acceptance_date || ''),
    publicationDate: String(row?.publicationDate || row?.published_date || ''),
    brainstormingId: row?.brainstormingId ? String(row.brainstormingId) : '',
    libraryId: row?.libraryId ? String(row.libraryId) : '',
    manuscriptLink: String(row?.manuscriptLink || row?.primary_link || ''),
    abstract: String(row?.abstract || row?.abstract_content || ''),
    keywords,
    remarks: String(row?.remarks || row?.process_remarks || ''),
    isFavorite: Boolean(row?.isFavorite),
    vaultJsonId: String(row?.vaultJsonId || row?.vault_json_id || ''),
    vault_items: normalizeVaultItems(row?.vault_items),
    storageNodeUrl: String(row?.storageNodeUrl || row?.storage_node_url || ''),
    createdAt: String(row?.createdAt || row?.created_at || row?.created_datetime || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.updated_datetime || row?.created_at || nowIso),
  };
};

export const buildPublicationSearchAll = (item: Partial<PublicationItem>): string => {
  const authorText = Array.isArray(item.authorList) && item.authorList.length > 0
    ? item.authorList.map((a) => `${a.name} ${a.role}`).join(' ')
    : Array.isArray(item.authors)
    ? item.authors.join(' ')
    : '';
  const vaultText = Array.isArray(item.vault_items)
    ? item.vault_items.map((v) => `${v.label || ''} ${v.url || ''}`).join(' ')
    : '';
  const keywordsText = Array.isArray(item.keywords) ? item.keywords.join(' ') : '';

  return [
    item.title,
    authorText,
    item.type,
    item.status,
    item.publisherName,
    item.researchDomain,
    item.affiliation,
    item.indexing,
    item.quartile,
    item.doi,
    item.issn_isbn,
    item.year,
    keywordsText,
    item.abstract,
    item.remarks,
    vaultText,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
};

const safeReadLocalPublications = (): PublicationItem[] => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_PUBLICATION_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizePublicationRow) : [];
  } catch {
    return [];
  }
};

const safeWriteLocalPublications = (items: PublicationItem[]): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_PUBLICATION_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota issues
  }
};

const mergeSlimPublicationsWithCache = (
  slimItems: PublicationItem[],
  cachedExisting: PublicationItem[]
): PublicationItem[] => {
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
      researchDomain: prev.researchDomain,
      affiliation: prev.affiliation,
      issn_isbn: prev.issn_isbn,
      submissionDate: prev.submissionDate,
      acceptanceDate: prev.acceptanceDate,
      brainstormingId: prev.brainstormingId,
      libraryId: prev.libraryId,
      abstract: prev.abstract,
      keywords: prev.keywords,
      remarks: prev.remarks,
      vaultJsonId: prev.vaultJsonId,
      vault_items: prev.vault_items,
      storageNodeUrl: prev.storageNodeUrl,
    };
  });
};

const sortPublicationsLocal = (
  list: PublicationItem[],
  sortKey: string = 'created_at',
  sortDir: string = 'desc'
): PublicationItem[] => {
  const asc = sortDir === 'asc';
  return [...list].sort((a, b) => {
    if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) {
      return a.isFavorite ? -1 : 1;
    }
    let cmp = 0;
    if (sortKey === 'title') {
      cmp = (a.title || '').localeCompare(b.title || '');
    } else if (sortKey === 'year') {
      cmp = (a.year || '').localeCompare(b.year || '');
    } else {
      cmp = (a.createdAt || '').localeCompare(b.createdAt || '');
    }
    return asc ? cmp : -cmp;
  });
};

const filterPublicationsLocal = (
  list: PublicationItem[],
  search: string,
  filters?: PublicationQueryFilters
): PublicationItem[] => {
  let out = list;
  if (filters?.type && filters.type !== 'All') {
    out = out.filter((item) => item.type === filters.type);
  }
  if (filters?.status && filters.status !== 'All') {
    out = out.filter((item) => item.status === filters.status);
  }
  if (filters?.indexing && filters.indexing !== 'All') {
    out = out.filter((item) => item.indexing === filters.indexing);
  }
  if (filters?.year && filters.year !== 'All') {
    out = out.filter((item) => item.year === filters.year);
  }
  if (filters?.onlyFavorites) {
    out = out.filter((item) => item.isFavorite);
  }
  const q = search.trim().toLowerCase();
  if (q) {
    out = out.filter((item) => buildPublicationSearchAll(item).includes(q));
  }
  return out;
};

const resolveOrderColumn = (sortKey: string): string => {
  if (sortKey === 'createdAt' || sortKey === 'created_at') return 'created_at';
  if (sortKey === 'updatedAt' || sortKey === 'updated_at') return 'updated_at';
  return sortKey;
};

export const fetchPublicationsPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  sortKey: string = 'created_at',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: PublicationItem[]; totalCount: number }> => {
  const cachedAll = safeReadLocalPublications();
  const client = getSupabase();
  const safePage = Math.max(1, page);
  const safeLimit = Math.max(1, limit);
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit - 1;

  if (!client) {
    const filtered = sortPublicationsLocal(
      filterPublicationsLocal(cachedAll, search),
      sortKey,
      sortDir
    );
    return {
      items: filtered.slice(from, from + safeLimit),
      totalCount: filtered.length,
    };
  }

  try {
    const { data, error, count } = await executeResilientSelect(
      PUBLICATION_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('publications').select(activeColumns, { count: 'exact' });
        if (search.trim()) {
          query = query.ilike('search_all', `%${search.trim().toLowerCase()}%`);
        }

        query = query
          .order(resolveOrderColumn(sortKey), { ascending: sortDir === 'asc' })
          .range(from, to);

        if (signal) {
          query = query.abortSignal(signal);
        }

        return await query;
      }
    );

    if (error) {
      if (error.code !== 'PGRST205') {
        console.warn('Supabase Publication Fetch Warning:', error.message);
      }
      const filtered = sortPublicationsLocal(
        filterPublicationsLocal(cachedAll, search),
        sortKey,
        sortDir
      );
      return {
        items: filtered.slice(from, from + safeLimit),
        totalCount: filtered.length,
      };
    }

    const normalized = (data || []).map(normalizePublicationRow);
    if (safePage === 1 && !search.trim()) {
      safeWriteLocalPublications(mergeSlimPublicationsWithCache(normalized, cachedAll));
    }

    return {
      items: normalized,
      totalCount: count ?? normalized.length,
    };
  } catch {
    const filtered = sortPublicationsLocal(
      filterPublicationsLocal(cachedAll, search),
      sortKey,
      sortDir
    );
    return {
      items: filtered.slice(from, from + safeLimit),
      totalCount: filtered.length,
    };
  }
};

export const fetchPublicationsPaginatedLookahead = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  filters?: PublicationQueryFilters,
  sortKey: string = 'created_at',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: PublicationItem[]; hasMore: boolean }> => {
  const cachedAll = safeReadLocalPublications();
  const safePage = Math.max(1, page);
  const safeLimit = Math.max(1, limit);
  const from = (safePage - 1) * safeLimit;
  const to = from + safeLimit; // limit + 1 rows without COUNT(*)

  const client = getSupabase();
  if (!client) {
    const filtered = sortPublicationsLocal(
      filterPublicationsLocal(cachedAll, search, filters),
      sortKey,
      sortDir
    );
    const slice = filtered.slice(from, to + 1);
    const hasMore = slice.length > safeLimit;
    return {
      items: hasMore ? slice.slice(0, safeLimit) : slice,
      hasMore,
    };
  }

  try {
    const cleanSearch = search.trim();
    const { data, error } = await executeResilientSelect(
      PUBLICATION_LIST_COLUMNS,
      async (activeColumns) => {
        let query = client.from('publications').select(activeColumns);

        if (filters?.type && filters.type !== 'All') {
          query = query.eq('type', filters.type);
        }
        if (filters?.status && filters.status !== 'All') {
          query = query.eq('status', filters.status);
        }
        if (filters?.indexing && filters.indexing !== 'All') {
          query = query.eq('indexing', filters.indexing);
        }
        if (filters?.year && filters.year !== 'All') {
          query = query.eq('year', filters.year);
        }
        if (filters?.onlyFavorites) {
          query = query.eq('isFavorite', true);
        }

        if (cleanSearch) {
          const safeTerm = cleanSearch.replace(/[%_,()]/g, ' ').replace(/\s+/g, ' ').trim();
          if (safeTerm) {
            const tokens = safeTerm.split(' ').filter(Boolean).slice(0, 6);
            for (const token of tokens) {
              query = query.ilike('search_all', `%${token.toLowerCase()}%`);
            }
          }
        }

        query = query
          .order('isFavorite', { ascending: false })
          .order(resolveOrderColumn(sortKey), { ascending: sortDir === 'asc' })
          .order('id', { ascending: true })
          .range(from, to);

        if (signal) {
          query = query.abortSignal(signal);
        }

        return await query;
      }
    );

    if (error) {
      const filtered = sortPublicationsLocal(
        filterPublicationsLocal(cachedAll, search, filters),
        sortKey,
        sortDir
      );
      const slice = filtered.slice(from, to + 1);
      const hasMore = slice.length > safeLimit;
      return {
        items: hasMore ? slice.slice(0, safeLimit) : slice,
        hasMore,
      };
    }

    const rawRows = data || [];
    const hasMore = rawRows.length > safeLimit;
    const sliced = hasMore ? rawRows.slice(0, safeLimit) : rawRows;
    const normalized = sliced.map(normalizePublicationRow);

    if (
      safePage === 1 &&
      !cleanSearch &&
      (!filters?.type || filters.type === 'All') &&
      (!filters?.status || filters.status === 'All') &&
      (!filters?.indexing || filters.indexing === 'All') &&
      (!filters?.year || filters.year === 'All') &&
      !filters?.onlyFavorites
    ) {
      safeWriteLocalPublications(mergeSlimPublicationsWithCache(normalized, cachedAll));
    }

    return {
      items: normalized,
      hasMore,
    };
  } catch {
    const filtered = sortPublicationsLocal(
      filterPublicationsLocal(cachedAll, search, filters),
      sortKey,
      sortDir
    );
    const slice = filtered.slice(from, to + 1);
    const hasMore = slice.length > safeLimit;
    return {
      items: hasMore ? slice.slice(0, safeLimit) : slice,
      hasMore,
    };
  }
};

interface PublicationS3ShardPayload {
  version: number;
  id: string;
  updatedAt: string;
  abstract: string;
  remarks: string;
  vault_items: PublicationVaultItem[];
}

const hasHeavyPublicationContent = (item: PublicationItem): boolean =>
  Boolean(
    item.abstract?.trim() ||
      item.remarks?.trim() ||
      (item.vault_items && item.vault_items.length > 0)
  );

const buildPublicationSearchIndex = (item: PublicationItem): string => {
  const vaultText = Array.isArray(item.vault_items)
    ? item.vault_items.map((v) => `${v.label || ''} ${v.url || ''}`).join(' ')
    : '';
  return [item.abstract, item.remarks, vaultText]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 700);
};

const hydratePublicationFromS3 = async (item: PublicationItem): Promise<PublicationItem> => {
  if (!isValidS3AssetKey(item.vaultJsonId)) return item;
  if (hasHeavyPublicationContent(item)) return item;

  const shard = await readJsonShard<PublicationS3ShardPayload>({
    jsonId: item.vaultJsonId,
    nodeUrl: item.storageNodeUrl,
    kind: 'publication',
  });
  if (!shard || typeof shard !== 'object') return item;

  return {
    ...item,
    abstract: shard.abstract ?? item.abstract,
    remarks: shard.remarks ?? item.remarks,
    vault_items:
      Array.isArray(shard.vault_items) && shard.vault_items.length > 0
        ? normalizeVaultItems(shard.vault_items)
        : item.vault_items,
  };
};

export const fetchPublicationByIdFromSupabase = async (
  id: string
): Promise<PublicationItem | null> => {
  if (!id) return null;

  const localHit = safeReadLocalPublications().find((p) => p.id === id) || null;
  const client = getSupabase();
  if (!client) return localHit;

  try {
    const { data, error } = await client
      .from('publications')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return localHit;
    const fullItem = await hydratePublicationFromS3(normalizePublicationRow(data));
    const currentLocal = safeReadLocalPublications();
    const nextLocal = currentLocal.some((p) => p.id === fullItem.id)
      ? currentLocal.map((p) => (p.id === fullItem.id ? fullItem : p))
      : [fullItem, ...currentLocal];
    safeWriteLocalPublications(sortPublicationsLocal(nextLocal));
    return fullItem;
  } catch {
    return localHit;
  }
};

export const upsertPublicationToSupabase = async (
  item: PublicationItem
): Promise<boolean> => {
  if (!item?.id) return false;

  const normalized = normalizePublicationRow(item);
  const nowIso = getCurrentDeviceISO();
  const tz = getUserTimezone();

  const itemToCache: PublicationItem = {
    ...normalized,
    createdAt: normalized.createdAt || nowIso,
    updatedAt: nowIso,
  };

  const client = getSupabase();

  let previousKey = itemToCache.vaultJsonId || '';
  let previousNodeUrl = itemToCache.storageNodeUrl || '';
  if (client && !previousKey) {
    try {
      const { data: existingRow } = await client
        .from('publications')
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

  if (client && hasHeavyPublicationContent(itemToCache)) {
    const shardRes = await writeJsonShard<PublicationS3ShardPayload>({
      kind: 'publication',
      prefix: 'pub',
      id: itemToCache.id,
      payload: {
        version: 1,
        id: itemToCache.id,
        updatedAt: nowIso,
        abstract: itemToCache.abstract || '',
        remarks: itemToCache.remarks || '',
        vault_items: Array.isArray(itemToCache.vault_items) ? itemToCache.vault_items : [],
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

  const currentLocal = safeReadLocalPublications();
  const existsIdx = currentLocal.findIndex((p) => p.id === itemToCache.id);
  const nextLocal =
    existsIdx >= 0
      ? currentLocal.map((p) => (p.id === itemToCache.id ? itemToCache : p))
      : [itemToCache, ...currentLocal];
  safeWriteLocalPublications(sortPublicationsLocal(nextLocal));

  if (!client) return true;

  const payload: Record<string, any> = {
    id: itemToCache.id,
    title: itemToCache.title.trim(),
    authors: itemToCache.authors,
    authorList: itemToCache.authorList || [],
    type: itemToCache.type || 'Journal',
    status: itemToCache.status || PublicationStatus.DRAFT,
    publisherName: itemToCache.publisherName.trim(),
    researchDomain: itemToCache.researchDomain.trim(),
    affiliation: itemToCache.affiliation.trim(),
    indexing: itemToCache.indexing.trim(),
    quartile: itemToCache.quartile.trim(),
    doi: itemToCache.doi.trim(),
    issn_isbn: itemToCache.issn_isbn.trim(),
    volume: itemToCache.volume.trim(),
    issue: itemToCache.issue.trim(),
    pages: itemToCache.pages.trim(),
    year: itemToCache.year.trim(),
    submissionDate: itemToCache.submissionDate || '',
    acceptanceDate: itemToCache.acceptanceDate || '',
    publicationDate: itemToCache.publicationDate || '',
    brainstormingId: itemToCache.brainstormingId || '',
    libraryId: itemToCache.libraryId || '',
    manuscriptLink: itemToCache.manuscriptLink.trim(),
    abstract: shardedToS3 ? '' : (itemToCache.abstract || ''),
    keywords: Array.isArray(itemToCache.keywords) ? itemToCache.keywords : [],
    remarks: shardedToS3 ? '' : (itemToCache.remarks || ''),
    isFavorite: Boolean(itemToCache.isFavorite),
    vaultJsonId: vaultJsonId || '',
    vault_items: shardedToS3 ? [] : (Array.isArray(itemToCache.vault_items) ? itemToCache.vault_items : []),
    storageNodeUrl: storageNodeUrl || '',
    search_index: buildPublicationSearchIndex(itemToCache),
    search_all: buildPublicationSearchAll(itemToCache),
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
      .from('publications')
      .upsert(activePayload, { onConflict: 'id' });

    for (let attempt = 0; error && isSupabaseColumnMismatchError(error) && attempt < 6; attempt++) {
      const missingCol = extractMissingSupabaseColumnName(error);
      if (!missingCol || missingCol === 'id') break;
      const matchingKey = Object.keys(activePayload).find(
        (k) => k.toLowerCase() === missingCol.toLowerCase()
      );
      if (!matchingKey) break;
      delete activePayload[matchingKey];
      const retry = await client.from('publications').upsert(activePayload, { onConflict: 'id' });
      error = retry.error;
    }

    if (error) {
      console.warn('Supabase Publication Upsert Deferred to Local Cache:', error.message);
      return true;
    }
    return true;
  } catch (err) {
    console.warn('Supabase Publication Upsert Exception:', err);
    return true;
  }
};

export const patchPublicationFavoriteInSupabase = async (
  id: string,
  isFavorite: boolean
): Promise<boolean> => {
  if (!id) return false;

  const nowIso = getCurrentDeviceISO();
  const currentLocal = safeReadLocalPublications();
  const nextLocal = currentLocal.map((p) =>
    p.id === id ? { ...p, isFavorite: Boolean(isFavorite), updatedAt: nowIso } : p
  );
  safeWriteLocalPublications(nextLocal);

  const client = getSupabase();
  if (!client) return true;

  try {
    const { error } = await client
      .from('publications')
      .update({
        isFavorite: Boolean(isFavorite),
        updated_at: nowIso,
        updated_datetime: nowIso,
        updated_timezone: getUserTimezone(),
      })
      .eq('id', id);

    if (error) {
      console.warn('[PublicationSupabaseService] Pin update warning:', error.message);
      return true;
    }
    return true;
  } catch {
    return true;
  }
};

export const deletePublicationFromSupabase = async (id: string): Promise<boolean> => {
  if (!id) return false;

  const filteredLocal = safeReadLocalPublications().filter((p) => p.id !== id);
  safeWriteLocalPublications(filteredLocal);

  const client = getSupabase();
  if (!client) return true;

  try {
    const { data: existing } = await client
      .from('publications')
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
    const { error } = await client.from('publications').delete().eq('id', id);
    if (error) {
      console.error('Supabase Publication Delete Error:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
};
