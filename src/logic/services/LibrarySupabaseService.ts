import { getSupabase } from './supabaseClient';
import { getResearchDbClient } from '../libs/researchDbClient';
import { LibraryItem, LibraryItemDbRow } from '@logic/types';
import { getUserTimezone } from '@logic/utils';
import { sanitizeAndDeduplicateKeyqueries } from '../utils/keyqueriesUtils';
import {
  isValidS3AssetKey,
  hasExplanationDataToShard,
  hasMindmapDataToShard,
  hasSupportingDataToShard,
  saveExplanationShard,
  saveMindmapShard,
  saveSupportingShard,
  prepareLibraryItemForSupabase,
  hydrateLibraryItemFromStorage,
  hydrateLibrarySupportingFromStorage,
  deleteLibraryExtractedFile,
  deleteLibraryItemFiles,
} from './unifiedStorageService';
import {
  normalizeStorageManifest,
  upsertManifestSlot,
  removeManifestSlot,
  resolveManifestAsset,
  parseStorageNodeCell,
} from './storageManifestService';
import {
  getCachedLibraryDetail,
  setCachedLibraryDetail,
  invalidateCachedLibraryDetail,
  patchCachedLibraryDetail,
  clearLibraryRelatedCaches,
  getCachedLibraryList,
  setCachedLibraryList,
  upsertCachedLibraryListItem,
  upsertCachedLibraryListItems,
  deleteCachedLibraryListItem,
  patchCachedLibraryListItem,
  getLibraryLastSyncedAt,
  setLibraryLastSyncedAt,
  getCachedS3Shard,
} from './libraryCacheService';
import {
  readTextFileFromS3,
  resolveS3ConfigForFile,
} from './s3StorageService';

/**
 * XEENAPS LIBRARY SUPABASE SERVICE
 * High-performance text database registry optimized for:
 * - Light list projections (excluding heavy abstract/refs/mindmap/search payloads)
 * - Direct PostgreSQL storage for Overview, Media (Image/Video/Audio), and Relevant References
 * - Dedicated Tigris S3 JSON shards for Explanation & Mind Map (lazy-loaded)
 * - Version-validated 2-tier local caching (RAM LRU + IndexedDB)
 * - Complete cascade S3 + DB + cache cleanup on delete
 */

export const LIBRARY_LIST_COLUMNS = [
  'id',
  'title',
  'type',
  'category',
  'topic',
  'subtopic',
  'authors',
  'publisher',
  'year',
  'fulldate',
  'journalname',
  'volume',
  'issue',
  'pages',
  'doi',
  'issn',
  'isbn',
  'pmid',
  'arxivid',
  'bibcode',
  'source',
  'format',
  'url',
  'fileid',
  'imageview',
  'youtubeid',
  'tags',
  'extractedjsonid',
  'insightjsonid',
  'explanation_json_id',
  'mindmap_json_id',
  'supporting_json_id',
  'storagenodeurl',
  'storage_manifest',
  'isfavorite',
  'isbookmarked',
  'is_first_open',
  'is_deleted',
  'created_at',
  'updated_at',
  'created_datetime',
  'updated_datetime',
  'created_by',
  'updated_by',
  'created_timezone',
  'updated_timezone',
].join(',');

export const LIBRARY_VERSION_COLUMNS =
  'id,updated_at,extractedjsonid,insightjsonid,explanation_json_id,mindmap_json_id,supporting_json_id';

const parseJsonObjectSafe = (val: any): Record<string, any> => {
  if (!val) return {};
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return {};
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof val === 'object' && !Array.isArray(val)) return val;
  return {};
};

const mergeJsonObjects = (primary: any, fallback: any): Record<string, any> => {
  const fallbackObj = parseJsonObjectSafe(fallback);
  const primaryObj = parseJsonObjectSafe(primary);
  return { ...fallbackObj, ...primaryObj };
};

const hasNonEmptyObjectKeys = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return Object.keys(obj).length > 0;
};

const extractMissingColumnName = (error: any): string | null => {
  const combined = `${error?.message || ''} ${error?.details || ''} ${error?.hint || ''}`;
  const pgrstMatch = combined.match(/Could not find the ['"]([^'"]+)['"] column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = combined.match(
    /column ["']?(?:[a-zA-Z0-9_]+\.)?([a-zA-Z0-9_]+)["']?(?: of relation ["']?library_items["']?)? does not exist/i
  );
  if (pgMatch?.[1]) return pgMatch[1];
  return null;
};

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

const stripColumnFromCsv = (columnsCsv: string, missingCol: string): string | null => {
  const lowerTarget = missingCol.toLowerCase();
  const cols = columnsCsv
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const filtered = cols.filter((c) => c.toLowerCase() !== lowerTarget);
  if (filtered.length === cols.length || filtered.length === 0) return null;
  return filtered.join(',');
};

/**
 * Normalizes raw Supabase row into a type-safe LibraryItem, ensuring createdAt/updatedAt,
 * shard pointers (`explanationJsonId`, `mindmapJsonId`, `insightJsonId`), and hydration flags
 * stay consistent whether the row came from a light list query or full detail query.
 */
export const normalizeLibraryItem = (row: any): LibraryItem => {
  if (!row) return row;
  const pubInfo = mergeJsonObjects(row.pubinfo, row.pubInfo);
  const identifiers = parseJsonObjectSafe(row.identifiers);
  const supportingReferences = mergeJsonObjects(row.supportingreferences, row.supportingReferences);
  const tagsObj = parseJsonObjectSafe(row.tags);

  const insightJsonId = row.insightJsonId || row.insightjsonid || '';
  const explanationJsonId = row.explanationJsonId || row.explanation_json_id || '';
  const mindmapJsonId = row.mindmapJsonId || row.mindmap_json_id || '';
  const supportingJsonId = row.supportingJsonId || row.supporting_json_id || '';
  const storageManifest = normalizeStorageManifest(row.storageManifest || row.storage_manifest);

  const hasDetailColumnsInRow =
    Object.prototype.hasOwnProperty.call(row, 'abstract') ||
    Object.prototype.hasOwnProperty.call(row, 'maininfo') ||
    Object.prototype.hasOwnProperty.call(row, 'mainInfo') ||
    Object.prototype.hasOwnProperty.call(row, 'supportingreferences') ||
    Object.prototype.hasOwnProperty.call(row, 'supportingReferences');

  const hasInlineCoreData =
    Boolean(row.abstract) ||
    Boolean(row.mainInfo || row.maininfo) ||
    (Array.isArray(supportingReferences.structuredReferences) && supportingReferences.structuredReferences.length > 0) ||
    (Array.isArray(supportingReferences.videos) && supportingReferences.videos.length > 0) ||
    (Array.isArray(supportingReferences.conceptVideos) && supportingReferences.conceptVideos.length > 0) ||
    (Array.isArray(supportingReferences.audios) && supportingReferences.audios.length > 0) ||
    (Array.isArray(supportingReferences.images) && supportingReferences.images.length > 0) ||
    (Array.isArray(supportingReferences.references) && supportingReferences.references.length > 0) ||
    hasNonEmptyObjectKeys(supportingReferences.abstractTranslations);

  const needsLegacyDetailHydration =
    isValidS3AssetKey(insightJsonId) &&
    (Boolean(supportingReferences._sharded) || !hasInlineCoreData);

  const hasSupportingShardedPointer =
    isValidS3AssetKey(supportingJsonId) || Boolean(supportingReferences._supportingSharded);

  const resolvedExplanationInsight =
    supportingReferences.explanationInsight ||
    (row as any).explanationInsight ||
    (row as any).insightData;

  const resolvedMindmapData =
    row.mindmap_data ||
    row.mindmapdata ||
    row.mindmapData ||
    supportingReferences.mindmapHierarchy ||
    null;

  const hasInlineExplanation =
    Boolean(row.summary) ||
    Boolean(row.strength) ||
    Boolean(row.weakness) ||
    Boolean(row.researchMethodology || row.researchmethodology) ||
    Boolean(row.unfamiliarTerminology || row.unfamiliarterminology) ||
    Boolean(row.quickTipsForYou || row.quicktipsforyou) ||
    Boolean(resolvedExplanationInsight);

  return {
    ...row,
    id: row.id,
    title: row.title || '',
    type: row.type || 'Literature',
    category: row.category || 'General',
    topic: row.topic || '',
    subTopic: row.subTopic || row.subtopic || '',
    authors: Array.isArray(row.authors) ? row.authors : [],
    publisher: row.publisher || '',
    year: row.year ? String(row.year) : '',
    fullDate: row.fullDate || row.fulldate || '',
    pubInfo: {
      journal: pubInfo.journal || row.journalName || row.journalname || '',
      vol: pubInfo.vol || row.volume || '',
      issue: pubInfo.issue || row.issue || '',
      pages: pubInfo.pages || row.pages || ''
    },
    identifiers: {
      doi: identifiers.doi || row.doi || '',
      issn: identifiers.issn || row.issn || '',
      isbn: identifiers.isbn || row.isbn || '',
      pmid: identifiers.pmid || row.pmid || '',
      arxiv: identifiers.arxiv || row.arxivId || row.arxivid || '',
      bibcode: identifiers.bibcode || row.bibcode || ''
    },
    journalName: row.journalName || row.journalname || pubInfo.journal || '',
    volume: row.volume || pubInfo.vol || '',
    issue: row.issue || pubInfo.issue || '',
    pages: row.pages || pubInfo.pages || '',
    doi: row.doi || identifiers.doi || '',
    issn: row.issn || identifiers.issn || '',
    isbn: row.isbn || identifiers.isbn || '',
    pmid: row.pmid || identifiers.pmid || '',
    arxivId: row.arxivId || row.arxivid || identifiers.arxiv || '',
    bibcode: row.bibcode || identifiers.bibcode || '',
    source: row.source || 'LINK',
    format: row.format || 'PDF',
    url: row.url || '',
    fileId: row.fileId || row.fileid || '',
    imageView: row.imageView || row.imageview || supportingReferences.imageUrl || (supportingReferences.images && supportingReferences.images[0]?.url) || '',
    youtubeId: row.youtubeId || row.youtubeid || supportingReferences.videoUrl || '',
    tags: {
      keywords: Array.isArray(tagsObj.keywords) ? tagsObj.keywords : [],
      labels: Array.isArray(tagsObj.labels) ? tagsObj.labels : [],
      ...(Array.isArray(tagsObj.keyqueries) && tagsObj.keyqueries.length > 0
        ? { keyqueries: tagsObj.keyqueries.map(String).filter(Boolean) }
        : {})
    },
    abstract: row.abstract || '',
    mainInfo: row.mainInfo || row.maininfo || '',
    summary: row.summary || '',
    strength: row.strength || '',
    weakness: row.weakness || '',
    researchMethodology: row.researchMethodology || row.researchmethodology || '',
    unfamiliarTerminology: row.unfamiliarTerminology || row.unfamiliarterminology || '',
    quickTipsForYou: row.quickTipsForYou || row.quicktipsforyou || '',
    inTextHarvard: row.inTextHarvard || row.intextharvard || '',
    bibHarvard: row.bibHarvard || row.bibharvard || '',
    explanationInsight: resolvedExplanationInsight,
    supportingReferences: supportingReferences as any,
    extractedJsonId: row.extractedJsonId || row.extractedjsonid || '',
    insightJsonId,
    explanationJsonId,
    mindmapJsonId,
    supportingJsonId,
    storageNodeUrl: row.storageNodeUrl || row.storagenodeurl || '',
    storageManifest,
    storage_manifest: storageManifest,
    mindmap_data: resolvedMindmapData,
    mindmapData: resolvedMindmapData,
    isFavorite: typeof row.isFavorite === 'boolean' ? row.isFavorite : (typeof row.isfavorite === 'boolean' ? row.isfavorite : false),
    isBookmarked: typeof row.isBookmarked === 'boolean' ? row.isBookmarked : (typeof row.isbookmarked === 'boolean' ? row.isbookmarked : false),
    isFirstOpen: typeof row.isFirstOpen === 'boolean' ? row.isFirstOpen : (typeof row.is_first_open === 'boolean' ? row.is_first_open : false),
    _shardHydrated: hasDetailColumnsInRow && !needsLegacyDetailHydration,
    _detailHydrated: hasDetailColumnsInRow && !needsLegacyDetailHydration,
    _explanationHydrated: hasInlineExplanation,
    _mindmapHydrated: Boolean(resolvedMindmapData),
    _supportingHydrated:
      hasDetailColumnsInRow &&
      !needsLegacyDetailHydration &&
      !hasSupportingShardedPointer,
    // Unified timestamp mapping (bridges DB snake_case to TS camelCase)
    createdAt: row.createdAt || row.created_at || row.created_datetime || new Date().toISOString(),
    updatedAt: row.updatedAt || row.updated_at || row.updated_datetime || new Date().toISOString(),
    // Standard Audit Trail Fields
    created_at: row.created_at || row.createdAt,
    updated_at: row.updated_at || row.updatedAt,
    created_datetime: row.created_datetime || row.createdAt,
    updated_datetime: row.updated_datetime || row.updatedAt,
    created_by: row.created_by || 'admin-01',
    updated_by: row.updated_by || 'admin-01',
    created_timezone: row.created_timezone || 'Asia/Jakarta',
    updated_timezone: row.updated_timezone || 'Asia/Jakarta'
  };
};

/**
 * Transforms a TypeScript LibraryItem into the formal database row contract payload.
 * Uses canonical unquoted lowercase PostgreSQL column identifiers matching pg_attribute.
 */
export const toDatabasePayload = (item: LibraryItem, forcedNow?: string): LibraryItemDbRow => {
  const now = forcedNow || new Date().toISOString();
  const timezone = getUserTimezone();

  const mergedIdentifiers = {
    doi: item.doi || item.identifiers?.doi || '',
    issn: item.issn || item.identifiers?.issn || '',
    isbn: item.isbn || item.identifiers?.isbn || '',
    pmid: item.pmid || item.identifiers?.pmid || '',
    arxiv: item.arxivId || item.identifiers?.arxiv || '',
    bibcode: item.bibcode || item.identifiers?.bibcode || '',
    ...(item.identifiers || {})
  };

  const mergedPubInfo = {
    journal: item.journalName || item.pubInfo?.journal || '',
    vol: item.volume || item.pubInfo?.vol || '',
    issue: item.issue || item.pubInfo?.issue || '',
    pages: item.pages || item.pubInfo?.pages || '',
    ...(item.pubInfo || {})
  };

  const resolvedInsight = item.explanationInsight ?? item.supportingReferences?.explanationInsight;
  const mergedSupportingReferences: Record<string, any> = {
    references: [],
    ...(item.supportingReferences || {}),
    videoUrl: item.youtubeId || item.supportingReferences?.videoUrl || '',
    imageUrl:
      item.imageView ||
      (item.supportingReferences as any)?.imageUrl ||
      (item.supportingReferences?.images?.[0]?.url) ||
      '',
  };
  if (resolvedInsight) {
    mergedSupportingReferences.explanationInsight = resolvedInsight;
  } else {
    delete mergedSupportingReferences.explanationInsight;
  }

  const resolvedJournalName = item.journalName || mergedPubInfo.journal || '';
  const resolvedVolume = item.volume || mergedPubInfo.vol || '';
  const resolvedIssue = item.issue || mergedPubInfo.issue || '';
  const resolvedPages = item.pages || mergedPubInfo.pages || '';
  const resolvedDoi = item.doi || mergedIdentifiers.doi || '';
  const resolvedIssn = item.issn || mergedIdentifiers.issn || '';
  const resolvedIsbn = item.isbn || mergedIdentifiers.isbn || '';
  const resolvedPmid = item.pmid || mergedIdentifiers.pmid || '';
  const resolvedArxivId = item.arxivId || mergedIdentifiers.arxiv || '';
  const resolvedBibcode = item.bibcode || mergedIdentifiers.bibcode || '';
  const resolvedImageView =
    item.imageView ||
    mergedSupportingReferences.imageUrl ||
    item.supportingReferences?.images?.[0]?.url ||
    '';
  const resolvedYoutubeId = item.youtubeId || mergedSupportingReferences.videoUrl || '';
  const resolvedKeywords = Array.isArray(item.tags?.keywords) ? item.tags.keywords : [];
  const resolvedLabels = Array.isArray(item.tags?.labels) ? item.tags.labels : [];
  const sanitizedKeyqueries = sanitizeAndDeduplicateKeyqueries(item.tags?.keyqueries, {
    title: item.title || '',
    authors: Array.isArray(item.authors) ? item.authors : [],
    year: item.year ? String(item.year) : '',
    topic: item.topic || '',
    subTopic: item.subTopic || '',
    publisher: item.publisher || '',
    journalName: resolvedJournalName,
    category: item.category || '',
    doi: resolvedDoi,
    issn: resolvedIssn,
    isbn: resolvedIsbn,
    pmid: resolvedPmid,
    arxivId: resolvedArxivId,
    bibcode: resolvedBibcode,
    keywords: resolvedKeywords,
    labels: resolvedLabels,
  });

  return {
    id: item.id,
    title: item.title || '',
    type: item.type || 'Literature',
    category: item.category || 'General',
    topic: item.topic || '',
    subtopic: item.subTopic || '',
    authors: Array.isArray(item.authors) ? item.authors : [],
    publisher: item.publisher || '',
    year: item.year ? String(item.year) : '',
    fulldate: item.fullDate || '',
    pubinfo: {},
    identifiers: {},
    journalname: resolvedJournalName,
    volume: resolvedVolume,
    issue: resolvedIssue,
    pages: resolvedPages,
    doi: resolvedDoi,
    issn: resolvedIssn,
    isbn: resolvedIsbn,
    pmid: resolvedPmid,
    arxivid: resolvedArxivId,
    bibcode: resolvedBibcode,
    source: item.source || 'LINK',
    format: item.format || 'PDF',
    url: item.url || '',
    fileid: item.fileId || '',
    imageview: resolvedImageView,
    youtubeid: resolvedYoutubeId,
    extractedjsonid: item.extractedJsonId || '',
    insightjsonid: item.insightJsonId || '',
    explanation_json_id: item.explanationJsonId || '',
    mindmap_json_id: item.mindmapJsonId || '',
    supporting_json_id: item.supportingJsonId || '',
    storagenodeurl: item.storageNodeUrl || '',
    storage_manifest: normalizeStorageManifest(item.storageManifest || item.storage_manifest),
    tags: {
      keywords: resolvedKeywords,
      labels: resolvedLabels,
      ...(sanitizedKeyqueries.length > 0 ? { keyqueries: sanitizedKeyqueries } : {})
    },
    abstract: item.abstract || '',
    maininfo: item.mainInfo || '',
    summary: item.summary || '',
    strength: item.strength || '',
    weakness: item.weakness || '',
    researchmethodology: item.researchMethodology || '',
    unfamiliarterminology: item.unfamiliarTerminology || '',
    quicktipsforyou: item.quickTipsForYou || '',
    intextharvard: item.inTextHarvard || '',
    bibharvard: item.bibHarvard || '',
    supportingreferences: mergedSupportingReferences,
    mindmap_data: item.mindmap_data || item.mindmapData || item.supportingReferences?.mindmapHierarchy || null,
    isfavorite: !!item.isFavorite,
    isbookmarked: !!item.isBookmarked,
    is_first_open: item.isFirstOpen ?? false,
    is_deleted: false,

    // 8 Standard Audit Trail Columns
    created_datetime: item.created_datetime || item.createdAt || now,
    updated_datetime: now,
    created_at: item.created_at || item.createdAt || now,
    created_by: item.created_by || 'admin-01',
    created_timezone: item.created_timezone || timezone,
    updated_at: now,
    updated_by: 'admin-01',
    updated_timezone: timezone
  };
};

/**
 * Fallback camelCase payload for legacy databases provisioned with double-quoted identifiers.
 */
export const toCamelCasePayload = (item: LibraryItem, forcedNow?: string): Record<string, any> => {
  const base = toDatabasePayload(item, forcedNow);
  return {
    ...base,
    subTopic: item.subTopic || '',
    fullDate: item.fullDate || '',
    pubInfo: {},
    journalName: base.journalname,
    arxivId: base.arxivid,
    fileId: item.fileId || '',
    imageView: base.imageview,
    youtubeId: base.youtubeid,
    extractedJsonId: item.extractedJsonId || '',
    insightJsonId: item.insightJsonId || '',
    explanationJsonId: item.explanationJsonId || '',
    mindmapJsonId: item.mindmapJsonId || '',
    supportingJsonId: item.supportingJsonId || '',
    storageNodeUrl: item.storageNodeUrl || '',
    storageManifest: base.storage_manifest,
    mainInfo: item.mainInfo || '',
    summary: item.summary || '',
    strength: item.strength || '',
    weakness: item.weakness || '',
    researchMethodology: item.researchMethodology || '',
    unfamiliarTerminology: item.unfamiliarTerminology || '',
    quickTipsForYou: item.quickTipsForYou || '',
    inTextHarvard: item.inTextHarvard || '',
    bibHarvard: item.bibHarvard || '',
    supportingReferences: base.supportingreferences,
    mindmap_data: base.mindmap_data,
    mindmapData: base.mindmap_data,
    isFavorite: !!item.isFavorite,
    isBookmarked: !!item.isBookmarked,
    isFirstOpen: item.isFirstOpen ?? false,
    createdAt: base.created_at,
    updatedAt: base.updated_at
  };
};

/**
 * Maps frontend sort keys to database column names.
 * Ensures 'createdAt' resolves to 'created_at', preventing PostgreSQL 42703 errors.
 */
const mapSortKeyToDbColumn = (key: string): string => {
  const mapping: Record<string, string> = {
    createdAt: 'created_at',
    updatedAt: 'updated_at',
    createdDatetime: 'created_datetime',
    updatedDatetime: 'updated_datetime',
    isFavorite: 'isfavorite',
    isBookmarked: 'isbookmarked',
    subTopic: 'subtopic',
    fullDate: 'fulldate',
    fileId: 'fileid',
    journalName: 'journalname',
    arxivId: 'arxivid',
    imageView: 'imageview',
    youtubeId: 'youtubeid',
    extractedJsonId: 'extractedjsonid',
    insightJsonId: 'insightjsonid',
    explanationJsonId: 'explanation_json_id',
    mindmapJsonId: 'mindmap_json_id',
    supportingJsonId: 'supporting_json_id',
    storageNodeUrl: 'storagenodeurl',
  };
  return mapping[key] || key;
};

export const fetchLibraryFromSupabase = async (): Promise<LibraryItem[]> => {
  const client = getSupabase();
  if (!client) return [];

  let activeColumns = LIBRARY_LIST_COLUMNS;
  for (let attempt = 0; attempt < 6; attempt++) {
    const { data, error } = await client
      .from('library_items')
      .select(activeColumns)
      .order('created_at', { ascending: false });

    if (!error) {
      return (data || []).map(normalizeLibraryItem);
    }

    if (isColumnMismatchError(error)) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol) {
        const nextCols = stripColumnFromCsv(activeColumns, missingCol);
        if (nextCols) {
          console.warn(`[LibrarySupabaseService] Retrying list select without unmigrated column "${missingCol}".`);
          activeColumns = nextCols;
          continue;
        }
      }
    }

    console.error('Supabase Fetch Error:', error);
    return [];
  }

  return [];
};

const fetchLibraryRowsPaginatedBatches = async (
  extraFilter?: (query: any) => any
): Promise<{ ok: boolean; items: LibraryItem[] }> => {
  const client = getSupabase();
  if (!client) return { ok: false, items: [] };

  const BATCH_SIZE = 1000;
  let activeColumns = LIBRARY_LIST_COLUMNS;
  const allRows: any[] = [];
  let offset = 0;

  while (true) {
    let succeeded = false;
    let batchRows: any[] = [];

    for (let attempt = 0; attempt < 6; attempt++) {
      let query = client.from('library_items').select(activeColumns);
      if (extraFilter) query = extraFilter(query);
      query = query
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + BATCH_SIZE - 1);

      const { data, error } = await query;
      if (!error) {
        batchRows = data || [];
        succeeded = true;
        break;
      }

      if (isColumnMismatchError(error)) {
        const missingCol = extractMissingColumnName(error);
        if (missingCol) {
          const nextCols = stripColumnFromCsv(activeColumns, missingCol);
          if (nextCols) {
            activeColumns = nextCols;
            continue;
          }
        }
      }

      console.error('[LibrarySupabaseService] Batch fetch error:', error);
      return { ok: false, items: [] };
    }

    if (!succeeded) return { ok: false, items: [] };
    allRows.push(...batchRows);
    if (batchRows.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  return { ok: true, items: allRows.map(normalizeLibraryItem) };
};

const fetchAllLibraryIdsFromSupabase = async (): Promise<{
  ok: boolean;
  ids: Set<string>;
}> => {
  const client = getSupabase();
  if (!client) return { ok: false, ids: new Set() };

  const BATCH_SIZE = 1000;
  const ids = new Set<string>();
  let offset = 0;

  while (true) {
    const { data, error } = await client
      .from('library_items')
      .select('id')
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + BATCH_SIZE - 1);

    if (error) {
      console.warn('[LibrarySupabaseService] ID reconciliation fetch failed:', error.message);
      return { ok: false, ids };
    }

    const batch = data || [];
    for (const row of batch) {
      if (row?.id) ids.add(String(row.id));
    }
    if (batch.length < BATCH_SIZE) break;
    offset += BATCH_SIZE;
  }

  return { ok: true, ids };
};

const computeMaxUpdatedAt = (items: LibraryItem[], fallback = ''): string => {
  let maxIso = fallback;
  let maxMs = fallback ? new Date(fallback).getTime() : 0;
  if (!Number.isFinite(maxMs)) maxMs = 0;

  for (const item of items) {
    const raw = String(item.updated_at || item.updatedAt || '').trim();
    if (!raw) continue;
    const ms = new Date(raw).getTime();
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
      maxIso = raw;
    }
  }
  return maxIso;
};

/**
 * Cache-First + Incremental Delta Sync for Library master list (`App.tsx` boot & background refresh).
 * - Full scan only when IndexedDB cache is empty or `forceFull` is requested.
 * - Subsequent runs fetch only rows with `updated_at > lastSyncedAt` plus a tiny `.select('id')` reconciliation pass.
 */
export const fetchLibraryDeltaSyncFromSupabase = async (options?: {
  forceFull?: boolean;
}): Promise<LibraryItem[]> => {
  const cachedList = options?.forceFull ? [] : await getCachedLibraryList();
  const lastSyncedAt = options?.forceFull ? '' : await getLibraryLastSyncedAt();

  const client = getSupabase();
  if (!client) return cachedList;

  if (options?.forceFull || cachedList.length === 0 || !lastSyncedAt) {
    const fullRes = await fetchLibraryRowsPaginatedBatches();
    if (!fullRes.ok) {
      return cachedList;
    }
    const maxTs = computeMaxUpdatedAt(fullRes.items, new Date().toISOString());
    await setCachedLibraryList(fullRes.items, maxTs);
    return fullRes.items;
  }

  const [deltaRes, idRecon] = await Promise.all([
    fetchLibraryRowsPaginatedBatches((q) => q.gt('updated_at', lastSyncedAt)),
    fetchAllLibraryIdsFromSupabase(),
  ]);

  if (!deltaRes.ok && !idRecon.ok) {
    return cachedList;
  }

  const byId = new Map<string, LibraryItem>();
  let prunedAny = false;

  for (const existing of cachedList) {
    if (!existing?.id) continue;
    if (idRecon.ok && !idRecon.ids.has(existing.id)) {
      prunedAny = true;
      void invalidateCachedLibraryDetail(existing.id);
      continue;
    }
    byId.set(existing.id, existing);
  }

  const deltaItems = deltaRes.ok ? deltaRes.items : [];
  for (const changed of deltaItems) {
    if (!changed?.id) continue;
    byId.set(changed.id, changed);
  }

  const merged = Array.from(byId.values()).sort((a, b) => {
    const tb = new Date(b.createdAt || b.created_at || 0).getTime();
    const ta = new Date(a.createdAt || a.created_at || 0).getTime();
    return tb - ta;
  });

  const nextLastSyncedAt = computeMaxUpdatedAt(deltaItems, lastSyncedAt);

  if (prunedAny) {
    await setCachedLibraryList(merged, nextLastSyncedAt);
  } else if (deltaItems.length > 0) {
    await upsertCachedLibraryListItems(deltaItems);
    if (nextLastSyncedAt && nextLastSyncedAt !== lastSyncedAt) {
      await setLibraryLastSyncedAt(nextLastSyncedAt);
    }
  }

  return merged;
};

const fetchLibraryVersionStampFromSupabase = async (
  cleanId: string
): Promise<{
  found: boolean;
  stamp?: {
    updatedAt: string;
    extractedJsonId: string;
    insightJsonId: string;
    explanationJsonId: string;
    mindmapJsonId: string;
    supportingJsonId: string;
  };
  queryFailed?: boolean;
}> => {
  const client = getSupabase();
  if (!client) return { found: false, queryFailed: true };

  let activeCols = LIBRARY_VERSION_COLUMNS;
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await client
      .from('library_items')
      .select(activeCols)
      .eq('id', cleanId)
      .maybeSingle();

    if (!error) {
      if (!data) return { found: false };
      const row = data as Record<string, any>;
      return {
        found: true,
        stamp: {
          updatedAt: String(row.updated_at || ''),
          extractedJsonId: String(row.extractedjsonid || ''),
          insightJsonId: String(row.insightjsonid || ''),
          explanationJsonId: String(row.explanation_json_id || ''),
          mindmapJsonId: String(row.mindmap_json_id || ''),
          supportingJsonId: String(row.supporting_json_id || ''),
        },
      };
    }

    if (isColumnMismatchError(error)) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol) {
        const nextCols = stripColumnFromCsv(activeCols, missingCol);
        if (nextCols) {
          activeCols = nextCols;
          continue;
        }
      }
    }

    return { found: false, queryFailed: true };
  }

  return { found: false, queryFailed: true };
};

export const fetchLibraryItemByIdFromSupabase = async (
  id: string,
  options?: { forceRefresh?: boolean; knownItem?: LibraryItem }
): Promise<LibraryItem | null> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return null;

  // Smart Cache Check #1: If caller already fetched fresh list projection (`knownItem`), validate cached full row against list stamps in 0ms without an extra Supabase query
  if (!options?.forceRefresh && options?.knownItem) {
    const cachedByKnown = await getCachedLibraryDetail(cleanId, {
      updatedAt: options.knownItem.updatedAt,
      extractedJsonId: options.knownItem.extractedJsonId,
      insightJsonId: options.knownItem.insightJsonId,
      explanationJsonId: options.knownItem.explanationJsonId,
      mindmapJsonId: options.knownItem.mindmapJsonId,
      supportingJsonId: options.knownItem.supportingJsonId,
    });
    if (cachedByKnown) {
      return cachedByKnown;
    }
  }

  const client = getSupabase();
  if (!client) {
    return await getCachedLibraryDetail(cleanId);
  }

  // Smart Cache Check #2: When opening without known list stamp, run a tiny ~150-byte version check before downloading the full row
  if (!options?.forceRefresh && !options?.knownItem) {
    const localCandidate = await getCachedLibraryDetail(cleanId);
    if (localCandidate) {
      const versionCheck = await fetchLibraryVersionStampFromSupabase(cleanId);
      if (!versionCheck.queryFailed) {
        if (!versionCheck.found) {
          await invalidateCachedLibraryDetail(cleanId);
          return null;
        }
        if (versionCheck.stamp) {
          const validated = await getCachedLibraryDetail(cleanId, versionCheck.stamp);
          if (validated) {
            return validated;
          }
        }
      }
    }
  }

  const { data, error } = await client
    .from('library_items')
    .select('*')
    .eq('id', cleanId)
    .maybeSingle();

  if (error) {
    console.error('Supabase Fetch By ID Error:', error);
    return null;
  }

  if (!data) {
    await invalidateCachedLibraryDetail(cleanId);
    return null;
  }

  const normalized = normalizeLibraryItem(data);
  if (normalized._detailHydrated) {
    await setCachedLibraryDetail(normalized);
  }
  return normalized;
};

const applyLibraryListFilters = (
  query: any,
  type: string,
  path: string,
  excludeId?: string,
  excludeIds?: string[],
  includeIds?: string[],
  statusFilter?: { onlyFavorite?: boolean; onlyBookmarked?: boolean }
) => {
  let next = query;

  // 1. Filtering by Type
  if (type !== "All") {
    next = next.eq('type', type);
  }

  // 2. Filtering by Path / Status Flags (canonical lowercase columns)
  if (path === "favorite" || statusFilter?.onlyFavorite) {
    next = next.eq('isfavorite', true);
  }
  if (path === "bookmark" || statusFilter?.onlyBookmarked) {
    next = next.eq('isbookmarked', true);
  }
  if (path === "research_ai") {
    // STRICT AI MODE: Must have extracted content (Tracer, Review, Presentation)
    next = next.not('extractedjsonid', 'is', null).neq('extractedjsonid', '');
  }
  // Note: path === "research" allows ALL items (hybrid mode for Question Bank)

  // 2b. Optional inclusion (e.g., Library items inside a Folder)
  if (includeIds && includeIds.length > 0) {
    const cleanIncludeIds = Array.from(
      new Set(includeIds.map((id) => (id || '').trim().replace(/["'(),]/g, '')).filter(Boolean))
    );
    if (cleanIncludeIds.length === 1) {
      next = next.eq('id', cleanIncludeIds[0]);
    } else if (cleanIncludeIds.length > 1) {
      next = next.in('id', cleanIncludeIds);
    }
  }

  // 3. Optional exclusion (e.g., excluding active & already-linked Library items from picker)
  const combinedExcludeIds = Array.from(
    new Set([
      ...(excludeId && excludeId.trim() ? [excludeId.trim()] : []),
      ...((excludeIds || []).map((id) => (id || '').trim()).filter(Boolean)),
    ])
  )
    .map((id) => id.replace(/["'(),]/g, ''))
    .filter(Boolean)
    .slice(0, 100);

  if (combinedExcludeIds.length === 1) {
    next = next.neq('id', combinedExcludeIds[0]);
  } else if (combinedExcludeIds.length > 1) {
    next = next.not('id', 'in', `(${combinedExcludeIds.join(',')})`);
  }

  return next;
};

export const fetchLibraryPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 25,
  search: string = "",
  type: string = "All",
  path: string = "",
  sortKey: string = "createdAt",
  sortDir: string = "desc",
  excludeId?: string,
  excludeIds?: string[],
  includeIds?: string[],
  statusFilter?: { onlyFavorite?: boolean; onlyBookmarked?: boolean }
): Promise<{ items: LibraryItem[]; hasMore: boolean }> => {
  if (includeIds !== undefined && includeIds.length === 0) {
    return { items: [], hasMore: false };
  }

  const client = getSupabase();
  if (!client) return { items: [], hasMore: false };

  const dbSortKey = mapSortKeyToDbColumn(sortKey);
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * limit;
  const to = from + limit; // Fetch limit + 1 items (e.g., 26 rows for limit 25) to determine hasMore without COUNT(*)

  let activeColumns = LIBRARY_LIST_COLUMNS;
  for (let attempt = 0; attempt < 6; attempt++) {
    let query = applyLibraryListFilters(
      client.from('library_items').select(activeColumns),
      type,
      path,
      excludeId,
      excludeIds,
      includeIds,
      statusFilter
    );

    // Unlimited-Row DB-Level Search: filters strictly via GIN-indexed search_all (includes title, authors, year, identifiers, tags)
    if (search && search.trim()) {
      const safeTerm = search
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
      .order(dbSortKey, { ascending: sortDir === 'asc' })
      .order('id', { ascending: true })
      .range(from, to);

    const { data, error } = await query;

    if (!error) {
      const fetchedData = data || [];
      const hasMore = fetchedData.length > limit;
      const rawItems = hasMore ? fetchedData.slice(0, limit) : fetchedData;
      const items = rawItems.map(normalizeLibraryItem);

      return {
        items,
        hasMore
      };
    }

    if (isColumnMismatchError(error)) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol) {
        const nextCols = stripColumnFromCsv(activeColumns, missingCol);
        if (nextCols) {
          console.warn(`[LibrarySupabaseService] Retrying paginated select without unmigrated column "${missingCol}".`);
          activeColumns = nextCols;
          continue;
        }
      }
    }

    console.error('Supabase Paginated Fetch Error:', error);
    return { items: [], hasMore: false };
  }

  return { items: [], hasMore: false };
};

export const fetchLibrarySlidesPaginatedFromSupabase = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  sortKey: string = 'createdAt',
  sortDir: string = 'desc',
  excludeIds?: string[]
): Promise<{ items: LibraryItem[]; hasMore: boolean }> => {
  const client = getSupabase();
  if (!client) return { items: [], hasMore: false };

  const dbSortKey = mapSortKeyToDbColumn(sortKey);
  const safePage = Math.max(1, page);
  const from = (safePage - 1) * limit;
  const to = from + limit; // Fetch limit + 1 (e.g., 26 rows) for anti-full-table-scan lookahead

  const slideOrFilter = [
    'format.ilike.%ppt%',
    'url.ilike.%ppt%',
    'url.ilike.%docs.google.com/presentation%',
    'url.ilike.%slides.google%',
    'url.ilike.%slideshare%',
    'url.ilike.%speakerdeck%',
    'url.ilike.%canva.com%',
    'url.ilike.%pitch.com%',
    'url.ilike.%slide%',
  ].join(',');

  let activeColumns = LIBRARY_LIST_COLUMNS;
  for (let attempt = 0; attempt < 6; attempt++) {
    let query = applyLibraryListFilters(
      client.from('library_items').select(activeColumns),
      'All',
      '',
      undefined,
      excludeIds,
      undefined
    );

    query = query.or(slideOrFilter);

    if (search && search.trim()) {
      const safeTerm = search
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
      .order(dbSortKey, { ascending: sortDir === 'asc' })
      .order('id', { ascending: true })
      .range(from, to);

    const { data, error } = await query;

    if (!error) {
      const fetchedData = data || [];
      const hasMore = fetchedData.length > limit;
      const rawItems = hasMore ? fetchedData.slice(0, limit) : fetchedData;
      return {
        items: rawItems.map(normalizeLibraryItem),
        hasMore,
      };
    }

    if (isColumnMismatchError(error)) {
      const missingCol = extractMissingColumnName(error);
      if (missingCol) {
        const nextCols = stripColumnFromCsv(activeColumns, missingCol);
        if (nextCols) {
          activeColumns = nextCols;
          continue;
        }
      }
    }

    console.error('Supabase Slides Paginated Fetch Error:', error);
    return { items: [], hasMore: false };
  }

  return { items: [], hasMore: false };
};

const upsertLibraryRowOnly = async (
  item: LibraryItem,
  forcedNow?: string
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) {
    console.error('[LibrarySupabaseService] Supabase client is not initialized.');
    return false;
  }

  const now = forcedNow || new Date().toISOString();

  // 1. Send clean payload conforming to canonical PostgreSQL catalog column names
  let activePayload: Record<string, any> = { ...toDatabasePayload(item, now) };
  let { error } = await client
    .from('library_items')
    .upsert(activePayload);

  // 2. Resilient Fallback: If table still has unmigrated columns, retry cleanly
  if (error && isColumnMismatchError(error)) {
    activePayload = { ...toCamelCasePayload(item, now) };
    const camelRetry = await client
      .from('library_items')
      .upsert(activePayload);
    error = camelRetry.error;

    for (let attempt = 0; error && isColumnMismatchError(error) && attempt < 8; attempt++) {
      const missingCol = extractMissingColumnName(error);
      if (!missingCol || missingCol === 'id' || missingCol === 'title') break;
      const matchingKey = Object.keys(activePayload).find((k) => k.toLowerCase() === missingCol.toLowerCase());
      if (!matchingKey) break;
      console.warn(`[LibrarySupabaseService] Retrying upsert without unmigrated column "${matchingKey}".`);
      delete activePayload[matchingKey];
      const strippedRetry = await client
        .from('library_items')
        .upsert(activePayload);
      error = strippedRetry.error;
    }
  }

  if (error) {
    console.error('[LibrarySupabaseService] Supabase Upsert Error:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      itemId: item.id,
    });
    return false;
  }
  return true;
};

const mapPatchToCamelUpdates = (patch: Record<string, any>): Partial<LibraryItem> => {
  const camel: Partial<LibraryItem> = {};
  if ('isfavorite' in patch || 'isFavorite' in patch) {
    camel.isFavorite = Boolean(patch.isfavorite ?? patch.isFavorite);
  }
  if ('isbookmarked' in patch || 'isBookmarked' in patch) {
    camel.isBookmarked = Boolean(patch.isbookmarked ?? patch.isBookmarked);
  }
  if ('is_first_open' in patch || 'isFirstOpen' in patch) {
    camel.isFirstOpen = Boolean(patch.is_first_open ?? patch.isFirstOpen);
  }
  if ('extractedjsonid' in patch || 'extractedJsonId' in patch) {
    camel.extractedJsonId = patch.extractedjsonid ?? patch.extractedJsonId ?? '';
  }
  if ('fileid' in patch || 'fileId' in patch) {
    camel.fileId = patch.fileid ?? patch.fileId ?? '';
  }
  if ('format' in patch) {
    camel.format = patch.format;
  }
  if ('source' in patch) {
    camel.source = patch.source;
  }
  if ('url' in patch) {
    camel.url = patch.url ?? '';
  }
  if ('explanation_json_id' in patch || 'explanationJsonId' in patch) {
    camel.explanationJsonId = patch.explanation_json_id ?? patch.explanationJsonId ?? '';
  }
  if ('mindmap_json_id' in patch || 'mindmapJsonId' in patch) {
    camel.mindmapJsonId = patch.mindmap_json_id ?? patch.mindmapJsonId ?? '';
  }
  if ('supporting_json_id' in patch || 'supportingJsonId' in patch) {
    camel.supportingJsonId = patch.supporting_json_id ?? patch.supportingJsonId ?? '';
  }
  if ('storagenodeurl' in patch || 'storageNodeUrl' in patch) {
    camel.storageNodeUrl = patch.storagenodeurl ?? patch.storageNodeUrl ?? '';
  }
  if ('storage_manifest' in patch || 'storageManifest' in patch) {
    const normalized = normalizeStorageManifest(patch.storage_manifest ?? patch.storageManifest);
    camel.storageManifest = normalized;
    camel.storage_manifest = normalized;
  }
  if ('updated_at' in patch) {
    camel.updated_at = patch.updated_at;
    camel.updatedAt = patch.updated_at;
  }
  if ('updated_datetime' in patch) {
    camel.updated_datetime = patch.updated_datetime;
  }
  if ('supportingreferences' in patch || 'supportingReferences' in patch) {
    camel.supportingReferences = patch.supportingreferences ?? patch.supportingReferences;
  }
  if ('imageview' in patch || 'imageView' in patch) {
    camel.imageView = patch.imageview ?? patch.imageView;
  }
  if ('youtubeid' in patch || 'youtubeId' in patch) {
    camel.youtubeId = patch.youtubeid ?? patch.youtubeId;
  }
  return camel;
};

/**
 * Targeted lightweight UPDATE for metadata-only changes (favorites, bookmarks,
 * extractedJsonId, search query manifest) without touching Explanation/Mind Map S3 shards.
 */
export const patchLibraryItemMetadataInSupabase = async (
  id: string,
  patch: Record<string, any>
): Promise<boolean> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return false;

  const client = getSupabase();
  if (!client) {
    console.error('[LibrarySupabaseService] Supabase client is not initialized.');
    return false;
  }

  const now = new Date().toISOString();
  const timezone = getUserTimezone();

  const updatePayload: Record<string, any> = {
    ...patch,
    updated_at: now,
    updated_datetime: now,
    updated_by: 'admin-01',
    updated_timezone: timezone,
  };

  let { error } = await client
    .from('library_items')
    .update(updatePayload)
    .eq('id', cleanId);

  if (error && isColumnMismatchError(error)) {
    for (let attempt = 0; error && isColumnMismatchError(error) && attempt < 4; attempt++) {
      const missingCol = extractMissingColumnName(error);
      if (!missingCol) break;
      const matchingKey = Object.keys(updatePayload).find((k) => k.toLowerCase() === missingCol.toLowerCase());
      if (!matchingKey) break;
      delete updatePayload[matchingKey];
      const retry = await client
        .from('library_items')
        .update(updatePayload)
        .eq('id', cleanId);
      error = retry.error;
    }
  }

  if (error) {
    console.error('[LibrarySupabaseService] Supabase Metadata Patch Error:', {
      code: error.code,
      message: error.message,
      details: error.details,
      itemId: cleanId,
    });
    return false;
  }

  const camelPatch = mapPatchToCamelUpdates(updatePayload);
  await Promise.all([
    patchCachedLibraryDetail(cleanId, camelPatch),
    patchCachedLibraryListItem(cleanId, camelPatch),
  ]);
  return true;
};

export interface SaveLibraryShardOptions {
  dirtyShards?: Array<'explanation' | 'mindmap' | 'supporting'>;
  skipShardUpload?: boolean;
}

/**
 * Selective S3-Sharded Save:
 * - Tab Overview, Visual/Image, Video, and lightweight Audio/Ref metadata stay directly in Supabase (`skipShardUpload: true`).
 * - Tab Explanation uploads only `explanation_*.json` (`dirtyShards: ['explanation']`).
 * - Tab Mind Map uploads only `mindmap_*.json` (`dirtyShards: ['mindmap']`).
 * - Heavy Supporting payloads (`audios[].scriptTurns`, `structuredReferences`, `abstractTranslations`) upload `supporting_*.json` (`dirtyShards: ['supporting']`).
 * - Automatically protects legacy `insightJsonId` and unhydrated `supportingJsonId` rows from blanking existing shards.
 * - Rolls back newly created S3 shards if DB write fails; deletes superseded S3 shards after DB commit; syncs smart cache.
 */
export const saveLibraryItemWithShard = async (
  item: LibraryItem,
  options?: SaveLibraryShardOptions
): Promise<{ success: boolean; item: LibraryItem }> => {
  const prevExplanationJsonId = item.explanationJsonId;
  const prevMindmapJsonId = item.mindmapJsonId;
  const prevSupportingJsonId = item.supportingJsonId;
  let workingItem: LibraryItem = item;

  // Rescue unhydrated legacy detail_* shard rows before mutating/writing to Supabase
  if (
    isValidS3AssetKey(item.insightJsonId) &&
    !item._detailHydrated &&
    (item.supportingReferences?._sharded || (!item.abstract && !item.mainInfo))
  ) {
    const hydrated = await hydrateLibraryItemFromStorage(item);
    workingItem = {
      ...hydrated,
      ...item,
      abstract: item.abstract || hydrated.abstract || '',
      mainInfo: item.mainInfo || hydrated.mainInfo || '',
      summary: item.summary || hydrated.summary || '',
      strength: item.strength || hydrated.strength || '',
      weakness: item.weakness || hydrated.weakness || '',
      researchMethodology: item.researchMethodology || hydrated.researchMethodology || '',
      unfamiliarTerminology: item.unfamiliarTerminology || hydrated.unfamiliarTerminology || '',
      quickTipsForYou: item.quickTipsForYou || hydrated.quickTipsForYou || '',
      inTextHarvard: item.inTextHarvard || hydrated.inTextHarvard || '',
      bibHarvard: item.bibHarvard || hydrated.bibHarvard || '',
      explanationInsight: item.explanationInsight || hydrated.explanationInsight,
      mindmap_data: item.mindmap_data || item.mindmapData || hydrated.mindmap_data || null,
      mindmapData: item.mindmap_data || item.mindmapData || hydrated.mindmap_data || null,
      supportingReferences: {
        ...(hydrated.supportingReferences || { references: [] }),
        ...(item.supportingReferences || {}),
        structuredReferences:
          item.supportingReferences?.structuredReferences ??
          hydrated.supportingReferences?.structuredReferences,
        references:
          (item.supportingReferences?.references && item.supportingReferences.references.length > 0)
            ? item.supportingReferences.references
            : (hydrated.supportingReferences?.references || []),
        videos: item.supportingReferences?.videos ?? hydrated.supportingReferences?.videos,
        conceptVideos:
          item.supportingReferences?.conceptVideos ?? hydrated.supportingReferences?.conceptVideos,
        audios: item.supportingReferences?.audios ?? hydrated.supportingReferences?.audios,
        images: item.supportingReferences?.images ?? hydrated.supportingReferences?.images,
        abstractTranslations:
          item.supportingReferences?.abstractTranslations ??
          hydrated.supportingReferences?.abstractTranslations,
        _sharded: false,
      },
      _detailHydrated: true,
      _shardHydrated: true,
    };
  }

  // Rescue unhydrated supporting_* shard rows before replacing supporting_* shard
  if (
    options?.dirtyShards?.includes('supporting') &&
    isValidS3AssetKey(workingItem.supportingJsonId) &&
    !workingItem._supportingHydrated
  ) {
    const hydratedSup = await hydrateLibrarySupportingFromStorage(workingItem);
    const curRefs = workingItem.supportingReferences || { references: [] };
    const hydRefs = hydratedSup.supportingReferences || { references: [] };
    workingItem = {
      ...hydratedSup,
      ...workingItem,
      supportingReferences: {
        ...hydRefs,
        ...curRefs,
        audios: curRefs.audios
          ? curRefs.audios.map((a, idx) => {
              if (Array.isArray(a.scriptTurns) && a.scriptTurns.length > 0) return a;
              const match = hydRefs.audios?.find((ha, hIdx) => (ha.id && ha.id === a.id) || hIdx === idx);
              return match?.scriptTurns ? { ...a, scriptTurns: match.scriptTurns } : a;
            })
          : hydRefs.audios,
        structuredReferences: curRefs.structuredReferences ?? hydRefs.structuredReferences,
        abstractTranslations:
          curRefs.abstractTranslations || hydRefs.abstractTranslations
            ? {
                ...(hydRefs.abstractTranslations || {}),
                ...(curRefs.abstractTranslations || {}),
              }
            : undefined,
      },
      _supportingHydrated: hydratedSup._supportingHydrated,
    };
  }

  const shouldUploadExplanation =
    !options?.skipShardUpload &&
    (options?.dirtyShards
      ? options.dirtyShards.includes('explanation') && hasExplanationDataToShard(workingItem)
      : hasExplanationDataToShard(workingItem) && !isValidS3AssetKey(workingItem.explanationJsonId));

  const shouldUploadMindmap =
    !options?.skipShardUpload &&
    (options?.dirtyShards
      ? options.dirtyShards.includes('mindmap') && hasMindmapDataToShard(workingItem)
      : hasMindmapDataToShard(workingItem) && !isValidS3AssetKey(workingItem.mindmapJsonId));

  const supportingClearedBecauseEmpty =
    !options?.skipShardUpload &&
    Boolean(options?.dirtyShards?.includes('supporting')) &&
    !hasSupportingDataToShard(workingItem) &&
    isValidS3AssetKey(prevSupportingJsonId);

  const shouldUploadSupporting =
    !options?.skipShardUpload &&
    (options?.dirtyShards
      ? options.dirtyShards.includes('supporting') && hasSupportingDataToShard(workingItem)
      : hasSupportingDataToShard(workingItem) && !isValidS3AssetKey(workingItem.supportingJsonId));

  let nextExplanationJsonId = workingItem.explanationJsonId || '';
  let nextMindmapJsonId = workingItem.mindmapJsonId || '';
  let nextSupportingJsonId = supportingClearedBecauseEmpty ? '' : (workingItem.supportingJsonId || '');
  let resolvedStorageNodeUrl = workingItem.storageNodeUrl || '';
  let workingManifest = normalizeStorageManifest(
    workingItem.storageManifest || workingItem.storage_manifest
  );
  if (supportingClearedBecauseEmpty) {
    workingManifest = removeManifestSlot(workingManifest, 'supporting');
  }
  const prevExplanationMeta = resolveManifestAsset(workingItem, 'explanation');
  const prevMindmapMeta = resolveManifestAsset(workingItem, 'mindmap');
  const prevSupportingMeta = resolveManifestAsset(workingItem, 'supporting');
  const createdShardAssets: Array<{ fileId: string; storageNodeUrl: string; sizeBytes?: number; nodeId?: string }> = [];

  if (shouldUploadExplanation) {
    const expRes = await saveExplanationShard(workingItem);
    if (expRes.status === 'error') {
      console.error('[LibrarySupabaseService] Explanation shard upload failed; aborting DB write:', expRes.message);
      return { success: false, item: workingItem };
    }
    if (expRes.status === 'success' && isValidS3AssetKey(expRes.fileId)) {
      nextExplanationJsonId = expRes.fileId;
      resolvedStorageNodeUrl = resolvedStorageNodeUrl || expRes.storageNodeUrl;
      workingManifest = upsertManifestSlot(workingManifest, 'explanation', {
        key: expRes.fileId,
        nodeId: expRes.nodeId,
        nodeUrl: expRes.storageNodeUrl,
        sizeBytes: expRes.sizeBytes,
      });
      createdShardAssets.push({
        fileId: expRes.fileId,
        storageNodeUrl: expRes.storageNodeUrl,
        sizeBytes: expRes.sizeBytes,
        nodeId: expRes.nodeId,
      });
    }
  }

  if (shouldUploadMindmap) {
    const mapRes = await saveMindmapShard(workingItem);
    if (mapRes.status === 'error') {
      console.error('[LibrarySupabaseService] Mind map shard upload failed; rolling back and aborting DB write:', mapRes.message);
      await Promise.all(
        createdShardAssets.map((a) => deleteLibraryExtractedFile(a.fileId, a.storageNodeUrl, a.sizeBytes, a.nodeId).catch(() => false))
      );
      return { success: false, item: workingItem };
    }
    if (mapRes.status === 'success' && isValidS3AssetKey(mapRes.fileId)) {
      nextMindmapJsonId = mapRes.fileId;
      resolvedStorageNodeUrl = resolvedStorageNodeUrl || mapRes.storageNodeUrl;
      workingManifest = upsertManifestSlot(workingManifest, 'mindmap', {
        key: mapRes.fileId,
        nodeId: mapRes.nodeId,
        nodeUrl: mapRes.storageNodeUrl,
        sizeBytes: mapRes.sizeBytes,
      });
      createdShardAssets.push({
        fileId: mapRes.fileId,
        storageNodeUrl: mapRes.storageNodeUrl,
        sizeBytes: mapRes.sizeBytes,
        nodeId: mapRes.nodeId,
      });
    }
  }

  if (shouldUploadSupporting) {
    const supRes = await saveSupportingShard(workingItem);
    if (supRes.status === 'error') {
      console.error('[LibrarySupabaseService] Supporting shard upload failed; rolling back and aborting DB write:', supRes.message);
      await Promise.all(
        createdShardAssets.map((a) => deleteLibraryExtractedFile(a.fileId, a.storageNodeUrl, a.sizeBytes, a.nodeId).catch(() => false))
      );
      return { success: false, item: workingItem };
    }
    if (supRes.status === 'success' && isValidS3AssetKey(supRes.fileId)) {
      nextSupportingJsonId = supRes.fileId;
      resolvedStorageNodeUrl = resolvedStorageNodeUrl || supRes.storageNodeUrl;
      workingManifest = upsertManifestSlot(workingManifest, 'supporting', {
        key: supRes.fileId,
        nodeId: supRes.nodeId,
        nodeUrl: supRes.storageNodeUrl,
        sizeBytes: supRes.sizeBytes,
      });
      createdShardAssets.push({
        fileId: supRes.fileId,
        storageNodeUrl: supRes.storageNodeUrl,
        sizeBytes: supRes.sizeBytes,
        nodeId: supRes.nodeId,
      });
    }
  }

  workingItem = {
    ...workingItem,
    storageManifest: workingManifest,
    storage_manifest: workingManifest,
  };

  const dbItem = prepareLibraryItemForSupabase(workingItem, {
    explanationJsonId: nextExplanationJsonId,
    mindmapJsonId: nextMindmapJsonId,
    supportingJsonId: nextSupportingJsonId,
    storageNodeUrl: resolvedStorageNodeUrl,
  });

  const now = new Date().toISOString();
  const dbSuccess = await upsertLibraryRowOnly(dbItem, now);

  if (!dbSuccess) {
    await Promise.all(
      createdShardAssets.map((a) => deleteLibraryExtractedFile(a.fileId, a.storageNodeUrl, a.sizeBytes, a.nodeId).catch(() => false))
    );
    return { success: false, item: workingItem };
  }

  // Cleanup superseded S3 shard files asynchronously after DB commit
  if (
    shouldUploadExplanation &&
    isValidS3AssetKey(prevExplanationJsonId) &&
    prevExplanationJsonId !== nextExplanationJsonId
  ) {
    await deleteLibraryExtractedFile(
      prevExplanationJsonId,
      prevExplanationMeta.nodeUrl || workingItem.storageNodeUrl,
      prevExplanationMeta.sizeBytes,
      prevExplanationMeta.nodeId
    ).catch(() => false);
  }
  if (
    shouldUploadMindmap &&
    isValidS3AssetKey(prevMindmapJsonId) &&
    prevMindmapJsonId !== nextMindmapJsonId
  ) {
    await deleteLibraryExtractedFile(
      prevMindmapJsonId,
      prevMindmapMeta.nodeUrl || workingItem.storageNodeUrl,
      prevMindmapMeta.sizeBytes,
      prevMindmapMeta.nodeId
    ).catch(() => false);
  }
  if (
    (shouldUploadSupporting || supportingClearedBecauseEmpty) &&
    isValidS3AssetKey(prevSupportingJsonId) &&
    prevSupportingJsonId !== nextSupportingJsonId
  ) {
    await deleteLibraryExtractedFile(
      prevSupportingJsonId,
      prevSupportingMeta.nodeUrl || workingItem.storageNodeUrl,
      prevSupportingMeta.sizeBytes,
      prevSupportingMeta.nodeId
    ).catch(() => false);
  }

  const cachedDbItem: LibraryItem = {
    ...dbItem,
    updatedAt: now,
    updated_at: now,
    updated_datetime: now,
    _detailHydrated: true,
    _shardHydrated: true,
    _supportingHydrated: !isValidS3AssetKey(nextSupportingJsonId),
  };
  await Promise.all([
    setCachedLibraryDetail(cachedDbItem),
    upsertCachedLibraryListItem(cachedDbItem),
  ]);

  const returnItem: LibraryItem = {
    ...workingItem,
    explanationJsonId: nextExplanationJsonId,
    mindmapJsonId: nextMindmapJsonId,
    supportingJsonId: nextSupportingJsonId,
    storageNodeUrl: resolvedStorageNodeUrl || workingItem.storageNodeUrl || '',
    storageManifest: workingManifest,
    storage_manifest: workingManifest,
    updatedAt: now,
    updated_at: now,
    updated_datetime: now,
    _detailHydrated: true,
    _shardHydrated: true,
    _explanationHydrated: hasExplanationDataToShard(workingItem) || workingItem._explanationHydrated,
    _mindmapHydrated: hasMindmapDataToShard(workingItem) || workingItem._mindmapHydrated,
    _supportingHydrated: hasSupportingDataToShard(workingItem) || workingItem._supportingHydrated || supportingClearedBecauseEmpty,
  };

  return {
    success: true,
    item: returnItem,
  };
};

export const upsertLibraryItemToSupabase = async (item: LibraryItem): Promise<boolean> => {
  const res = await saveLibraryItemWithShard(item);
  return res.success;
};

export const batchUpsertLibraryItemsToSupabase = async (
  items: LibraryItem[],
  chunkSize: number = 25
): Promise<{ successCount: number; failedCount: number; savedItems: LibraryItem[] }> => {
  const client = getSupabase();
  if (!client || items.length === 0) {
    return { successCount: 0, failedCount: items.length, savedItems: [] };
  }

  let successCount = 0;
  let failedCount = 0;
  const savedItems: LibraryItem[] = [];
  const safeChunkSize = Math.max(1, Math.min(50, chunkSize));

  for (let idx = 0; idx < items.length; idx += safeChunkSize) {
    const chunk = items.slice(idx, idx + safeChunkSize);
    const now = new Date().toISOString();

    const preparedItems = chunk.map((item) => {
      const prepared = prepareLibraryItemForSupabase(item);
      return {
        ...prepared,
        updatedAt: now,
        updated_at: now,
        updated_datetime: now,
        _detailHydrated: true,
        _shardHydrated: true,
      } as LibraryItem;
    });

    let activePayloads: Record<string, any>[] = preparedItems.map((it) => ({
      ...toDatabasePayload(it, now),
    }));

    let { error } = await client.from('library_items').upsert(activePayloads);

    if (error && isColumnMismatchError(error)) {
      activePayloads = preparedItems.map((it) => ({ ...toCamelCasePayload(it, now) }));
      const camelRetry = await client.from('library_items').upsert(activePayloads);
      error = camelRetry.error;

      for (let attempt = 0; error && isColumnMismatchError(error) && attempt < 8; attempt++) {
        const missingCol = extractMissingColumnName(error);
        if (!missingCol || missingCol === 'id' || missingCol === 'title') break;
        const sampleKey = Object.keys(activePayloads[0] || {}).find(
          (k) => k.toLowerCase() === missingCol.toLowerCase()
        );
        if (!sampleKey) break;
        activePayloads = activePayloads.map((row) => {
          const next = { ...row };
          delete next[sampleKey];
          return next;
        });
        const strippedRetry = await client.from('library_items').upsert(activePayloads);
        error = strippedRetry.error;
      }
    }

    if (!error) {
      successCount += preparedItems.length;
      savedItems.push(...preparedItems);
      await Promise.all([
        ...preparedItems.map((it) => setCachedLibraryDetail(it).catch(() => {})),
        upsertCachedLibraryListItems(preparedItems).catch(() => {}),
      ]);
    } else {
      console.warn('[LibrarySupabaseService] Chunk batch upsert failed, falling back per item:', error.message);
      for (const singleItem of preparedItems) {
        const ok = await upsertLibraryRowOnly(singleItem, now);
        if (ok) {
          successCount += 1;
          savedItems.push(singleItem);
          await Promise.all([
            setCachedLibraryDetail(singleItem).catch(() => {}),
            upsertCachedLibraryListItem(singleItem).catch(() => {}),
          ]);
        } else {
          failedCount += 1;
        }
      }
    }
  }

  return { successCount, failedCount, savedItems };
};

export const deleteLibraryItemFromSupabase = async (id: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client) {
    console.error('[LibrarySupabaseService] Supabase client is not initialized.');
    return false;
  }

  const { error } = await client
    .from('library_items')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('[LibrarySupabaseService] Supabase Delete Error:', {
      code: error.code,
      message: error.message,
      details: error.details,
      itemId: id,
    });
    return false;
  }

  await Promise.all([
    invalidateCachedLibraryDetail(id),
    deleteCachedLibraryListItem(id),
  ]);
  return true;
};

/**
 * Complete cascade cleanup for a LibraryItem:
 * 1. Resolves full item detail (if list item was passed) so audio keys and shard pointers aren't missed.
 * 2. Collects linked consultation S3 transcript keys (`session_json_id`) BEFORE DB cascade delete.
 * 3. Deletes all associated S3 files (`fileId`, `extractedJsonId`, `insightJsonId`, `explanationJsonId`, `mindmapJsonId`, audio tracks, consultations).
 * 4. Clears 2-tier local caches & consultation/annotation localStorage caches.
 * 5. Deletes the `library_items` row (cascading to `library_annotations`, `consultations`, `mindmap_data`, etc.).
 */
export const deleteLibraryItemCompletely = async (
  id: string,
  hintItem?: LibraryItem
): Promise<boolean> => {
  const cleanId = (id || '').trim();
  if (!cleanId) return false;

  let fullItem: LibraryItem | null = hintItem || null;
  if (!fullItem || !fullItem._detailHydrated) {
    const resolved = await fetchLibraryItemByIdFromSupabase(cleanId, { knownItem: hintItem }).catch(() => null);
    if (resolved) fullItem = resolved;
  }

  const client = getSupabase();
  const childAssets: Array<{ fileId: string; storageNodeUrl?: string; nodeId?: string; sizeBytes?: number }> = [];

  if (client) {
    try {
      const { data: consultRows } = await client
        .from('consultations')
        .select('id,session_json_id,storage_node_url')
        .eq('library_id', cleanId);

      if (Array.isArray(consultRows)) {
        for (const row of consultRows) {
          if (row?.session_json_id && isValidS3AssetKey(row.session_json_id)) {
            const parsed = parseStorageNodeCell(row.storage_node_url);
            childAssets.push({
              fileId: row.session_json_id,
              storageNodeUrl: parsed.url || undefined,
              nodeId: parsed.nodeId || undefined,
              sizeBytes: parsed.sizeBytes,
            });
          }
        }
      }
    } catch {
      // Proceed even if consultations table is not yet provisioned
    }

    try {
      const { data: noteRows } = await client
        .from('notes')
        .select('id,note_json_id,storage_node_url')
        .eq('collection_id', cleanId);

      if (Array.isArray(noteRows)) {
        for (const row of noteRows) {
          if (row?.note_json_id && isValidS3AssetKey(row.note_json_id)) {
            const parsed = parseStorageNodeCell(row.storage_node_url);
            childAssets.push({
              fileId: row.note_json_id,
              storageNodeUrl: parsed.url || undefined,
              nodeId: parsed.nodeId || undefined,
              sizeBytes: parsed.sizeBytes,
            });

            // Inspect note JSON to discover attached file keys and their nodes
            try {
              const cached = await getCachedS3Shard<any>(row.note_json_id);
              let noteAttachments = cached?.attachments;
              if (!noteAttachments) {
                const cfg = resolveS3ConfigForFile({ nodeId: parsed.nodeId, nodeUrl: parsed.url || row.note_json_id });
                const s3Res = await readTextFileFromS3(row.note_json_id, cfg);
                if (s3Res.success && s3Res.content) {
                  const p = JSON.parse(s3Res.content);
                  if (Array.isArray(p?.attachments)) {
                    noteAttachments = p.attachments;
                  }
                }
              }
              if (Array.isArray(noteAttachments)) {
                for (const att of noteAttachments) {
                  if (att.type === 'FILE' && att.fileId && isValidS3AssetKey(att.fileId)) {
                    const attMeta = parseStorageNodeCell(att.nodeUrl);
                    childAssets.push({
                      fileId: att.fileId,
                      storageNodeUrl: attMeta.url || undefined,
                      nodeId: att.nodeId || attMeta.nodeId || undefined,
                      sizeBytes: att.sizeBytes ?? attMeta.sizeBytes,
                    });
                  }
                }
              }
            } catch {
              // Ignore note attachment fetch failures during batch delete
            }
          }
        }
      }
    } catch {
      // Proceed even if notes table is not yet provisioned
    }

    try {
      const { data: learningRows } = await client
        .from('library_learning_sessions')
        .select('id,session_json_id,storage_node_url')
        .eq('library_id', cleanId);

      if (Array.isArray(learningRows)) {
        for (const row of learningRows) {
          if (row?.session_json_id && isValidS3AssetKey(row.session_json_id)) {
            const parsed = parseStorageNodeCell(row.storage_node_url);
            childAssets.push({
              fileId: row.session_json_id,
              storageNodeUrl: parsed.url || undefined,
              nodeId: parsed.nodeId || undefined,
              sizeBytes: parsed.sizeBytes,
            });
          }
        }
      }
    } catch {
      // Proceed even if library_learning_sessions table is not yet provisioned
    }
  }

  // Delete from Supabase first so database remains authoritative
  const deleted = await deleteLibraryItemFromSupabase(cleanId);
  if (!deleted) {
    return false;
  }

  // Once database delete succeeds, clean up S3 files and local caches
  const audioKeys = Array.from(
    new Set([
      ...(fullItem?.supportingReferences?.audioAssetKeys || []),
      ...((fullItem?.supportingReferences?.audios || []).map((a) => a.fileId).filter(Boolean) as string[]),
      ...((fullItem?.supportingReferences?.images || []).map((img) => img.fileId).filter(Boolean) as string[]),
      ...((fullItem?.supportingReferences?.conceptVideos || []).map((v) => v.audioFileId).filter(Boolean) as string[]),
    ])
  );

  const extraAssetKeys: Array<string | undefined> = [
    fullItem?.insightJsonId,
    fullItem?.explanationJsonId,
    fullItem?.mindmapJsonId,
    fullItem?.supportingJsonId,
    ...audioKeys,
    ...childAssets.map((c) => c.fileId),
  ];

  const assetMetaMap: Record<string, { nodeId?: string; nodeUrl?: string; sizeBytes?: number }> = {};
  const manifest = normalizeStorageManifest(fullItem?.storageManifest || fullItem?.storage_manifest);
  for (const slot of ['mainFile', 'extracted', 'explanation', 'mindmap', 'supporting', 'detailLegacy'] as const) {
    const entry = manifest[slot];
    if (entry?.key) {
      assetMetaMap[entry.key] = {
        nodeId: entry.nodeId,
        nodeUrl: entry.nodeUrl || fullItem?.storageNodeUrl,
        sizeBytes: entry.sizeBytes,
      };
    }
  }
  for (const aud of fullItem?.supportingReferences?.audios || []) {
    if (aud?.fileId) {
      const parsed = parseStorageNodeCell(aud.storageNodeUrl);
      assetMetaMap[aud.fileId] = {
        nodeId: aud.nodeId || parsed.nodeId,
        nodeUrl: parsed.url || aud.storageNodeUrl || fullItem?.storageNodeUrl,
        sizeBytes: aud.sizeBytes ?? parsed.sizeBytes,
      };
    }
  }
  for (const img of fullItem?.supportingReferences?.images || []) {
    if (img?.fileId) {
      const parsed = parseStorageNodeCell(img.storageNodeUrl);
      assetMetaMap[img.fileId] = {
        nodeId: img.nodeId || parsed.nodeId,
        nodeUrl: parsed.url || img.storageNodeUrl || fullItem?.storageNodeUrl,
        sizeBytes: img.sizeBytes ?? parsed.sizeBytes,
      };
    }
  }
  for (const vid of fullItem?.supportingReferences?.conceptVideos || []) {
    if (vid?.audioFileId) {
      const parsed = parseStorageNodeCell(vid.audioStorageNodeUrl);
      assetMetaMap[vid.audioFileId] = {
        nodeId: vid.audioNodeId || parsed.nodeId,
        nodeUrl: parsed.url || vid.audioStorageNodeUrl || fullItem?.storageNodeUrl,
        sizeBytes: vid.audioSizeBytes ?? parsed.sizeBytes,
      };
    }
  }
  for (const extra of childAssets) {
    if (extra.fileId) {
      assetMetaMap[extra.fileId] = {
        nodeId: extra.nodeId,
        nodeUrl: extra.storageNodeUrl || fullItem?.storageNodeUrl,
        sizeBytes: extra.sizeBytes,
      };
    }
  }

  // Clean up S3 files routing each asset to its manifest nodeId/nodeUrl/sizeBytes
  await deleteLibraryItemFiles(
    fullItem?.fileId,
    fullItem?.extractedJsonId,
    fullItem?.storageNodeUrl,
    extraAssetKeys,
    assetMetaMap
  ).catch(() => false);

  // Evict caches & feature localStorage
  await clearLibraryRelatedCaches({
    id: cleanId,
    extractedJsonId: fullItem?.extractedJsonId,
    insightJsonId: fullItem?.insightJsonId,
    explanationJsonId: fullItem?.explanationJsonId,
    mindmapJsonId: fullItem?.mindmapJsonId,
    supportingJsonId: fullItem?.supportingJsonId,
    extraAssetKeys: [...audioKeys, ...childAssets.map((c) => c.fileId)],
  });

  try {
    if (typeof window !== 'undefined') {
      localStorage.removeItem(`xeenaps_consultation_sessions_v2_${cleanId}`);
      localStorage.removeItem(`xeenaps_annotations_${cleanId}`);
      localStorage.removeItem(`xeenaps_learning_state_v1_${cleanId}`);
      localStorage.removeItem(`xeenaps_learning_sessions_v1_${cleanId}`);
    }
  } catch {
    // ignore storage quota errors
  }

  try {
    const researchClient = getResearchDbClient();
    if (researchClient) {
      await researchClient
        .from('review_items')
        .update({ library_item_id: '', pdf_eligibility: 'abstract_only' })
        .eq('library_item_id', cleanId);
      await researchClient
        .from('library_study_cards')
        .update({ library_item_id: '' })
        .eq('library_item_id', cleanId);
    }
  } catch {
    // Non-blocking cross-DB cleanup
  }
  return deleted;
};
