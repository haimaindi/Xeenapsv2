import {
  uploadFileToS3Node,
  deleteFileFromS3Node,
  readTextFileFromS3,
  resolveS3ConfigForFile,
  getRegisteredNodeConfigById,
  ensureStorageNodesHydrated,
  getActiveS3Config,
} from './s3StorageService';
import {
  normalizeStorageManifest,
  upsertManifestSlot,
  resolveManifestAsset,
  parseStorageNodeCell,
  encodeStorageNodeCell,
} from './storageManifestService';
import {
  getCachedS3Shard,
  setCachedS3Shard,
  deleteCachedS3Shard,
} from './libraryCacheService';
import type {
  LibraryItem,
  LibraryStorageManifest,
  SupportingData,
  ExplanationInsightData,
  MindmapExportData,
  AudioScriptTurn,
  LiteratureArticle,
} from '@logic/types';

/**
 * UNIFIED STORAGE SERVICE (MODERN S3 MULTI-NODE SHARDING ARCHITECTURE)
 *
 * Manages S3 sharding & 2-tier smart cache integration:
 * - Extracted document text: .txt shard (`extractedJsonId`)
 * - Explanation AI/structured learning modules: dedicated .json shard (`explanationJsonId`)
 * - Mind Map diagram structure: dedicated .json shard (`mindmapJsonId`), lazy-loaded on tab open
 * - Heavy Supporting payloads (`audios[].scriptTurns`, `structuredReferences`, `abstractTranslations`): dedicated .json shard (`supportingJsonId`)
 * - Legacy monolithic `insightJsonId` (`detail_*.json`): read-only backward compatibility fallback
 *
 * Inline Supabase fields kept directly in PostgreSQL:
 * - Tab Overview (`abstract`, `mainInfo`, citations)
 * - Tab Visual/Video/Audio (`imageView`, `youtubeId`, lightweight `supportingReferences.images/videos/audios/audioAssetKeys/translatedLanguages`)
 */

export interface StorageProcessingPayload {
  item?: any;
  fileUploadData?: { file: File } | File | null;
  extractedText?: string;
}

export interface StorageProcessingResult {
  status: 'success' | 'error';
  fileId?: string;
  url?: string;
  extractedJsonId?: string;
  storageNodeUrl?: string;
  nodeUrl?: string; // Backward compatibility alias for storageNodeUrl
  nodeId?: string;
  sizeBytes?: number;
  storageManifest?: LibraryStorageManifest;
  title?: string;
  message?: string;
}

export interface LibraryDetailShardPayload {
  version: 1;
  updatedAt: string;
  abstract: string;
  mainInfo: string;
  summary: string;
  strength: string;
  weakness: string;
  researchMethodology: string;
  unfamiliarTerminology: string;
  quickTipsForYou: string;
  inTextHarvard: string;
  bibHarvard: string;
  explanationInsight?: ExplanationInsightData;
  supportingReferences: SupportingData;
  mindmap_data?: MindmapExportData | null;
}

export interface ExplanationShardPayload {
  version: 1;
  updatedAt: string;
  summary: string;
  strength: string;
  weakness: string;
  researchMethodology: string;
  unfamiliarTerminology: string;
  quickTipsForYou: string;
  explanationInsight?: ExplanationInsightData;
}

export interface SupportingShardPayload {
  version: 1;
  updatedAt: string;
  audiosScriptTurns?: Record<string, AudioScriptTurn[]>;
  structuredReferences?: LiteratureArticle[];
  abstractTranslations?: Record<string, string>;
}

export interface DetailShardSaveResult {
  status: 'success' | 'skipped' | 'error';
  fileId: string;
  storageNodeUrl: string;
  nodeId?: string;
  sizeBytes?: number;
  message?: string;
}

export const isValidS3AssetKey = (val?: string): boolean => {
  if (!val) return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (
    trimmed.startsWith('local_') ||
    trimmed.startsWith('err_') ||
    trimmed.startsWith('insight_') ||
    trimmed.startsWith('stored_') ||
    trimmed.startsWith('blob:')
  ) {
    return false;
  }
  return true;
};

const MAX_SHARD_CACHE_ENTRIES = 120;
const detailShardCache = new Map<string, LibraryDetailShardPayload>();
const inFlightShardReads = new Map<string, Promise<LibraryDetailShardPayload | null>>();
const inFlightExplanationReads = new Map<string, Promise<ExplanationShardPayload | null>>();
const inFlightMindmapReads = new Map<string, Promise<MindmapExportData | null>>();
const inFlightSupportingReads = new Map<string, Promise<SupportingShardPayload | null>>();

const cacheDetailShard = (key: string, payload: LibraryDetailShardPayload): void => {
  if (!isValidS3AssetKey(key)) return;
  if (detailShardCache.has(key)) {
    detailShardCache.delete(key);
  } else if (detailShardCache.size >= MAX_SHARD_CACHE_ENTRIES) {
    const oldestKey = detailShardCache.keys().next().value;
    if (oldestKey) detailShardCache.delete(oldestKey);
  }
  detailShardCache.set(key, payload);
  void setCachedS3Shard(key, 'detail', payload);
};

export const updateCachedDetailShardQueries = (
  insightJsonId: string | undefined,
  queries: Partial<NonNullable<SupportingData['queries']>>
): void => {
  if (!insightJsonId || !isValidS3AssetKey(insightJsonId)) return;
  const existing = detailShardCache.get(insightJsonId);
  if (!existing) return;
  const updatedPayload: LibraryDetailShardPayload = {
    ...existing,
    supportingReferences: {
      ...(existing.supportingReferences || { references: [] }),
      queries: {
        ...(existing.supportingReferences?.queries || {}),
        ...queries,
      },
    },
  };
  detailShardCache.set(insightJsonId, updatedPayload);
  void setCachedS3Shard(insightJsonId, 'detail', updatedPayload);
};

const hasNonEmptyObjectKeys = (obj: unknown): boolean => {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  return Object.keys(obj).length > 0;
};

const hasNonEmptyString = (val: unknown): boolean =>
  typeof val === 'string' && val.trim().length > 0;

/**
 * Determines whether a LibraryItem contains any Explanation data to store in S3 shard.
 */
export const hasExplanationDataToShard = (item: LibraryItem): boolean => {
  if (
    hasNonEmptyString(item.summary) ||
    hasNonEmptyString(item.strength) ||
    hasNonEmptyString(item.weakness) ||
    hasNonEmptyString(item.researchMethodology) ||
    hasNonEmptyString(item.unfamiliarTerminology) ||
    hasNonEmptyString(item.quickTipsForYou)
  ) {
    return true;
  }

  return Boolean(item.explanationInsight || item.supportingReferences?.explanationInsight);
};

/**
 * Determines whether a LibraryItem contains Mind Map diagram data to store in S3 shard.
 */
export const hasMindmapDataToShard = (item: LibraryItem): boolean => {
  return Boolean(
    item.mindmap_data ||
    item.mindmapData ||
    item.supportingReferences?.mindmapHierarchy
  );
};

/**
 * Determines whether a LibraryItem contains heavy Supporting payloads
 * (`audios[].scriptTurns`, `structuredReferences`, or `abstractTranslations`) to store in S3 shard.
 */
export const hasSupportingDataToShard = (item: LibraryItem): boolean => {
  const refs = item.supportingReferences;
  if (!refs || typeof refs !== 'object') return false;

  const hasAudioScripts =
    Array.isArray(refs.audios) &&
    refs.audios.some((a) => Array.isArray(a?.scriptTurns) && a.scriptTurns.length > 0);
  const hasStructuredRefs =
    Array.isArray(refs.structuredReferences) && refs.structuredReferences.length > 0;
  const hasTranslations =
    hasNonEmptyObjectKeys(refs.abstractTranslations) &&
    Object.values(refs.abstractTranslations || {}).some((v) => typeof v === 'string' && v.trim().length > 0);

  return hasAudioScripts || hasStructuredRefs || hasTranslations;
};

/**
 * Legacy helper preserved for backward compatibility callers.
 */
export const hasDetailDataToShard = (item: LibraryItem): boolean => {
  if (
    hasNonEmptyString(item.abstract) ||
    hasNonEmptyString(item.mainInfo) ||
    hasNonEmptyString(item.inTextHarvard) ||
    hasNonEmptyString(item.bibHarvard) ||
    hasExplanationDataToShard(item) ||
    hasMindmapDataToShard(item)
  ) {
    return true;
  }

  const refs = item.supportingReferences;
  if (!refs || typeof refs !== 'object') return false;

  if (
    (Array.isArray(refs.references) && refs.references.length > 0) ||
    (Array.isArray(refs.structuredReferences) && refs.structuredReferences.length > 0) ||
    (Array.isArray(refs.videos) && refs.videos.length > 0) ||
    (Array.isArray(refs.audios) && refs.audios.length > 0) ||
    (Array.isArray(refs.images) && refs.images.length > 0) ||
    hasNonEmptyObjectKeys(refs.abstractTranslations)
  ) {
    return true;
  }

  return false;
};

export const buildExplanationShardPayload = (
  item: LibraryItem
): ExplanationShardPayload => {
  const explanationInsight =
    item.explanationInsight || item.supportingReferences?.explanationInsight || undefined;

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    summary: item.summary || '',
    strength: item.strength || '',
    weakness: item.weakness || '',
    researchMethodology: item.researchMethodology || '',
    unfamiliarTerminology: item.unfamiliarTerminology || '',
    quickTipsForYou: item.quickTipsForYou || '',
    ...(explanationInsight ? { explanationInsight } : {}),
  };
};

export const buildSupportingShardPayload = (
  item: LibraryItem
): SupportingShardPayload => {
  const refs = item.supportingReferences;
  const audiosScriptTurns: Record<string, AudioScriptTurn[]> = {};
  if (Array.isArray(refs?.audios)) {
    refs.audios.forEach((audio, idx) => {
      if (Array.isArray(audio?.scriptTurns) && audio.scriptTurns.length > 0) {
        const trackKey = (audio.id || String(idx)).trim();
        audiosScriptTurns[trackKey] = audio.scriptTurns;
      }
    });
  }

  const structuredReferences = Array.isArray(refs?.structuredReferences)
    ? refs.structuredReferences.filter(Boolean)
    : [];

  const abstractTranslations: Record<string, string> = {};
  if (refs?.abstractTranslations && typeof refs.abstractTranslations === 'object') {
    for (const [lang, text] of Object.entries(refs.abstractTranslations)) {
      if (typeof text === 'string' && text.trim()) {
        abstractTranslations[lang] = text;
      }
    }
  }

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    ...(Object.keys(audiosScriptTurns).length > 0 ? { audiosScriptTurns } : {}),
    ...(structuredReferences.length > 0 ? { structuredReferences } : {}),
    ...(Object.keys(abstractTranslations).length > 0 ? { abstractTranslations } : {}),
  };
};

export const buildLibraryDetailShardPayload = (
  item: LibraryItem
): LibraryDetailShardPayload => {
  const rawRefs: Record<string, any> =
    item.supportingReferences && typeof item.supportingReferences === 'object'
      ? { ...item.supportingReferences }
      : { references: [] };

  delete rawRefs._sharded;

  const explanationInsight =
    item.explanationInsight || rawRefs.explanationInsight || undefined;

  if (explanationInsight && !rawRefs.explanationInsight) {
    rawRefs.explanationInsight = explanationInsight;
  }

  const mindmapPayload =
    item.mindmap_data ||
    item.mindmapData ||
    rawRefs.mindmapHierarchy ||
    null;

  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    abstract: item.abstract || '',
    mainInfo: item.mainInfo || '',
    summary: item.summary || '',
    strength: item.strength || '',
    weakness: item.weakness || '',
    researchMethodology: item.researchMethodology || '',
    unfamiliarTerminology: item.unfamiliarTerminology || '',
    quickTipsForYou: item.quickTipsForYou || '',
    inTextHarvard: item.inTextHarvard || '',
    bibHarvard: item.bibHarvard || '',
    ...(explanationInsight ? { explanationInsight } : {}),
    supportingReferences: {
      references: Array.isArray(rawRefs.references) ? rawRefs.references : [],
      ...rawRefs,
    } as SupportingData,
    mindmap_data: mindmapPayload,
  };
};

export const buildLightweightSupportingReferences = (
  item: LibraryItem,
  sharded: boolean
): SupportingData => {
  const refs = item.supportingReferences;
  const audioAssetKeys = Array.from(
    new Set([
      ...((refs?.audioAssetKeys || []).filter((k) => isValidS3AssetKey(k))),
      ...((refs?.audios || []).map((a) => a.fileId).filter((k): k is string => isValidS3AssetKey(k))),
      ...((refs?.images || []).map((img) => img.fileId).filter((k): k is string => isValidS3AssetKey(k))),
      ...((refs?.conceptVideos || []).map((v) => v.audioFileId).filter((k): k is string => isValidS3AssetKey(k))),
    ])
  );

  const queries =
    refs?.queries && typeof refs.queries === 'object'
      ? {
          ...(refs.queries.literatureQuery ? { literatureQuery: refs.queries.literatureQuery } : {}),
          ...(refs.queries.youtubeQuery ? { youtubeQuery: refs.queries.youtubeQuery } : {}),
          ...(refs.queries.imageQuery ? { imageQuery: refs.queries.imageQuery } : {}),
          ...(refs.queries.mindmapQuery ? { mindmapQuery: refs.queries.mindmapQuery } : {}),
        }
      : undefined;

  const hasQueries = !!queries && Object.keys(queries).length > 0;
  const videoUrl = refs?.videoUrl || item.youtubeId || '';
  const audioUrl = refs?.audioUrl || '';
  const imageUrl = refs?.imageUrl || item.imageView || refs?.images?.[0]?.url || '';

  return {
    references: [],
    _sharded: sharded,
    ...(hasQueries ? { queries } : {}),
    ...(videoUrl ? { videoUrl } : {}),
    ...(audioUrl ? { audioUrl } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(audioAssetKeys.length > 0 ? { audioAssetKeys } : {}),
  };
};

/**
 * Prepares a LibraryItem for direct Supabase upsert:
 * - Preserves Tab Overview (`abstract`, `mainInfo`, `supportingReferences.abstractTranslations`, citations)
 * - Preserves Tab Image / Video / Audio / Relevant References (`supportingReferences` arrays & metadata)
 * - Clears Explanation inline fields when offloaded to `explanationJsonId`
 * - Clears Mind Map inline fields when offloaded to `mindmapJsonId`
 */
export const prepareLibraryItemForSupabase = (
  item: LibraryItem,
  options?: {
    explanationJsonId?: string;
    mindmapJsonId?: string;
    supportingJsonId?: string;
    storageNodeUrl?: string;
    clearExplanationInline?: boolean;
    clearMindmapInline?: boolean;
    clearSupportingInline?: boolean;
  }
): LibraryItem => {
  const resolvedExplanationId =
    options?.explanationJsonId !== undefined
      ? options.explanationJsonId
      : item.explanationJsonId || '';
  const resolvedMindmapId =
    options?.mindmapJsonId !== undefined
      ? options.mindmapJsonId
      : item.mindmapJsonId || '';
  const resolvedSupportingId =
    options?.supportingJsonId !== undefined
      ? options.supportingJsonId
      : item.supportingJsonId || '';

  const shouldClearExplanation =
    options?.clearExplanationInline ?? isValidS3AssetKey(resolvedExplanationId);
  const shouldClearMindmap =
    options?.clearMindmapInline ?? isValidS3AssetKey(resolvedMindmapId);
  const shouldClearSupporting =
    options?.clearSupportingInline ?? isValidS3AssetKey(resolvedSupportingId);

  const rawRefs: Record<string, any> =
    item.supportingReferences && typeof item.supportingReferences === 'object'
      ? { ...item.supportingReferences }
      : { references: [] };

  const audioAssetKeys = Array.from(
    new Set([
      ...((Array.isArray(rawRefs.audioAssetKeys) ? rawRefs.audioAssetKeys : []).filter((k: any) =>
        isValidS3AssetKey(k)
      )),
      ...((Array.isArray(rawRefs.audios) ? rawRefs.audios : [])
        .map((a: any) => a?.fileId)
        .filter((k: any): k is string => isValidS3AssetKey(k))),
      ...((Array.isArray(rawRefs.images) ? rawRefs.images : [])
        .map((img: any) => img?.fileId)
        .filter((k: any): k is string => isValidS3AssetKey(k))),
      ...((Array.isArray(rawRefs.conceptVideos) ? rawRefs.conceptVideos : [])
        .map((v: any) => v?.audioFileId)
        .filter((k: any): k is string => isValidS3AssetKey(k))),
    ])
  );

  if (audioAssetKeys.length > 0) {
    rawRefs.audioAssetKeys = audioAssetKeys;
  }
  rawRefs._sharded = false;

  if (shouldClearExplanation) {
    delete rawRefs.explanationInsight;
  } else if (item.explanationInsight && !rawRefs.explanationInsight) {
    rawRefs.explanationInsight = item.explanationInsight;
  }

  if (shouldClearMindmap) {
    delete rawRefs.mindmapHierarchy;
  }

  if (shouldClearSupporting) {
    if (Array.isArray(rawRefs.audios)) {
      rawRefs.audios = rawRefs.audios.map((a: any) => {
        if (!a || typeof a !== 'object') return a;
        const { scriptTurns: _scriptTurns, ...audioMeta } = a;
        return audioMeta;
      });
    }

    const existingLangs = Array.isArray(rawRefs.translatedLanguages)
      ? rawRefs.translatedLanguages.filter((l: any) => typeof l === 'string' && l.trim())
      : [];
    const inlineLangs =
      rawRefs.abstractTranslations && typeof rawRefs.abstractTranslations === 'object'
        ? Object.keys(rawRefs.abstractTranslations).filter(
            (lang) => typeof rawRefs.abstractTranslations[lang] === 'string' && rawRefs.abstractTranslations[lang].trim()
          )
        : [];
    const mergedLangs = Array.from(new Set([...existingLangs, ...inlineLangs]));
    if (mergedLangs.length > 0) {
      rawRefs.translatedLanguages = mergedLangs;
    } else if (!rawRefs._supportingSharded) {
      delete rawRefs.translatedLanguages;
    }
    delete rawRefs.abstractTranslations;

    if (Array.isArray(rawRefs.structuredReferences)) {
      rawRefs.structuredReferenceCount = rawRefs.structuredReferences.length;
    }
    delete rawRefs.structuredReferences;

    rawRefs._supportingSharded = true;
  } else {
    delete rawRefs._supportingSharded;
  }

  const normalizedManifest = normalizeStorageManifest(
    item.storageManifest || item.storage_manifest
  );

  return {
    ...item,
    explanationJsonId: resolvedExplanationId,
    mindmapJsonId: resolvedMindmapId,
    supportingJsonId: resolvedSupportingId,
    storageNodeUrl: item.storageNodeUrl || options?.storageNodeUrl || '',
    storageManifest: normalizedManifest,
    storage_manifest: normalizedManifest,
    supportingReferences: {
      references: Array.isArray(rawRefs.references) ? rawRefs.references : [],
      ...rawRefs,
    } as SupportingData,
    ...(shouldClearExplanation
      ? {
          summary: '',
          strength: '',
          weakness: '',
          researchMethodology: '',
          unfamiliarTerminology: '',
          quickTipsForYou: '',
          explanationInsight: undefined,
        }
      : {}),
    ...(shouldClearMindmap
      ? {
          mindmap_data: null,
          mindmapData: null,
        }
      : {}),
  };
};

/**
 * Legacy helper retained so callers importing `stripHeavyFieldsForSupabase` stay compatible.
 */
export const stripHeavyFieldsForSupabase = (
  item: LibraryItem,
  insightJsonId: string,
  storageNodeUrl?: string
): LibraryItem => {
  return {
    ...item,
    insightJsonId,
    storageNodeUrl: item.storageNodeUrl || storageNodeUrl || '',
    abstract: '',
    mainInfo: '',
    summary: '',
    strength: '',
    weakness: '',
    researchMethodology: '',
    unfamiliarTerminology: '',
    quickTipsForYou: '',
    inTextHarvard: '',
    bibHarvard: '',
    explanationInsight: undefined,
    mindmap_data: null,
    mindmapData: null,
    supportingReferences: buildLightweightSupportingReferences(item, true),
  };
};

/**
 * Uploads the dedicated Explanation JSON shard (`explanation_*.json`) onto Tigris S3 and caches it.
 */
export const saveExplanationShard = async (
  item: LibraryItem
): Promise<DetailShardSaveResult> => {
  try {
    if (!hasExplanationDataToShard(item)) {
      return {
        status: 'skipped',
        fileId: item.explanationJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
      };
    }

    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    if (!activeConfig) {
      return {
        status: 'skipped',
        fileId: item.explanationJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
        message: 'S3 storage credentials are not configured; keeping explanation inline.',
      };
    }

    const payload = buildExplanationShardPayload(item);
    const jsonString = JSON.stringify(payload);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const jsonFile = new File([blob], `explanation_${Date.now()}.json`, {
      type: 'application/json',
    });

    const shardResult = await uploadFileToS3Node(jsonFile, activeConfig);
    if (!shardResult || shardResult.status !== 'success' || !isValidS3AssetKey(shardResult.fileId)) {
      return {
        status: 'error',
        fileId: '',
        storageNodeUrl: '',
        message: shardResult?.error || 'Failed to upload explanation JSON shard to S3 storage.',
      };
    }

    await setCachedS3Shard(shardResult.fileId, 'explanation', payload);

    return {
      status: 'success',
      fileId: shardResult.fileId,
      storageNodeUrl: shardResult.storageNodeUrl,
      nodeId: shardResult.nodeId,
      sizeBytes: shardResult.sizeBytes ?? jsonFile.size,
    };
  } catch (err: any) {
    console.error('[Unified Storage] Error saving explanation JSON shard:', err);
    return {
      status: 'error',
      fileId: '',
      storageNodeUrl: '',
      message: err?.message || 'Unexpected error while saving explanation shard to S3.',
    };
  }
};

/**
 * Uploads the dedicated Mind Map JSON shard (`mindmap_*.json`) onto Tigris S3 and caches it.
 */
export const saveMindmapShard = async (
  item: LibraryItem
): Promise<DetailShardSaveResult> => {
  try {
    const mindmapData =
      item.mindmap_data ||
      item.mindmapData ||
      item.supportingReferences?.mindmapHierarchy ||
      null;

    if (!mindmapData) {
      return {
        status: 'skipped',
        fileId: item.mindmapJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
      };
    }

    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    if (!activeConfig) {
      return {
        status: 'skipped',
        fileId: item.mindmapJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
        message: 'S3 storage credentials are not configured; keeping mind map inline.',
      };
    }

    const payload = {
      version: 1,
      updatedAt: new Date().toISOString(),
      mindmap_data: mindmapData,
    };
    const jsonString = JSON.stringify(payload);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const jsonFile = new File([blob], `mindmap_${Date.now()}.json`, {
      type: 'application/json',
    });

    const shardResult = await uploadFileToS3Node(jsonFile, activeConfig);
    if (!shardResult || shardResult.status !== 'success' || !isValidS3AssetKey(shardResult.fileId)) {
      return {
        status: 'error',
        fileId: '',
        storageNodeUrl: '',
        message: shardResult?.error || 'Failed to upload mind map JSON shard to S3 storage.',
      };
    }

    await setCachedS3Shard(shardResult.fileId, 'mindmap', mindmapData);

    return {
      status: 'success',
      fileId: shardResult.fileId,
      storageNodeUrl: shardResult.storageNodeUrl,
      nodeId: shardResult.nodeId,
      sizeBytes: shardResult.sizeBytes ?? jsonFile.size,
    };
  } catch (err: any) {
    console.error('[Unified Storage] Error saving mind map JSON shard:', err);
    return {
      status: 'error',
      fileId: '',
      storageNodeUrl: '',
      message: err?.message || 'Unexpected error while saving mind map shard to S3.',
    };
  }
};

/**
 * Uploads the dedicated Supporting JSON shard (`supporting_*.json`) containing
 * `audios[].scriptTurns`, `structuredReferences`, and `abstractTranslations` onto Tigris S3.
 */
export const saveSupportingShard = async (
  item: LibraryItem
): Promise<DetailShardSaveResult> => {
  try {
    if (!hasSupportingDataToShard(item)) {
      return {
        status: 'skipped',
        fileId: item.supportingJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
      };
    }

    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    if (!activeConfig) {
      return {
        status: 'skipped',
        fileId: item.supportingJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
        message: 'S3 storage credentials are not configured; keeping supporting payload inline.',
      };
    }

    const payload = buildSupportingShardPayload(item);
    const jsonString = JSON.stringify(payload);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const jsonFile = new File([blob], `supporting_${Date.now()}.json`, {
      type: 'application/json',
    });

    const shardResult = await uploadFileToS3Node(jsonFile, activeConfig);
    if (!shardResult || shardResult.status !== 'success' || !isValidS3AssetKey(shardResult.fileId)) {
      return {
        status: 'error',
        fileId: '',
        storageNodeUrl: '',
        message: shardResult?.error || 'Failed to upload supporting JSON shard to S3 storage.',
      };
    }

    await setCachedS3Shard(shardResult.fileId, 'supporting', payload);

    return {
      status: 'success',
      fileId: shardResult.fileId,
      storageNodeUrl: shardResult.storageNodeUrl,
      nodeId: shardResult.nodeId,
      sizeBytes: shardResult.sizeBytes ?? jsonFile.size,
    };
  } catch (err: any) {
    console.error('[Unified Storage] Error saving supporting JSON shard:', err);
    return {
      status: 'error',
      fileId: '',
      storageNodeUrl: '',
      message: err?.message || 'Unexpected error while saving supporting shard to S3.',
    };
  }
};

/**
 * Uploads the legacy full detail JSON shard (`detail_*.json`) for a LibraryItem onto S3.
 */
export const saveLibraryDetailShard = async (
  item: LibraryItem
): Promise<DetailShardSaveResult> => {
  try {
    if (!hasDetailDataToShard(item)) {
      return {
        status: 'skipped',
        fileId: item.insightJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
      };
    }

    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    if (!activeConfig) {
      return {
        status: 'skipped',
        fileId: item.insightJsonId || '',
        storageNodeUrl: item.storageNodeUrl || '',
        message: 'S3 storage credentials are not configured; keeping data inline.',
      };
    }

    const payload = buildLibraryDetailShardPayload(item);
    const jsonString = JSON.stringify(payload);
    const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8' });
    const jsonFile = new File([blob], `detail_${Date.now()}.json`, { type: 'application/json' });

    const shardResult = await uploadFileToS3Node(jsonFile, activeConfig);
    if (!shardResult || shardResult.status !== 'success' || !isValidS3AssetKey(shardResult.fileId)) {
      return {
        status: 'error',
        fileId: '',
        storageNodeUrl: '',
        message: shardResult?.error || 'Failed to upload detail JSON shard to S3 storage.',
      };
    }

    cacheDetailShard(shardResult.fileId, payload);

    return {
      status: 'success',
      fileId: shardResult.fileId,
      storageNodeUrl: shardResult.storageNodeUrl,
      nodeId: shardResult.nodeId,
      sizeBytes: shardResult.sizeBytes ?? jsonFile.size,
    };
  } catch (err: any) {
    console.error('[Unified Storage] Error saving detail JSON shard:', err);
    return {
      status: 'error',
      fileId: '',
      storageNodeUrl: '',
      message: err?.message || 'Unexpected error while saving detail shard to S3.',
    };
  }
};

const normalizeExplanationShardObject = (parsed: any): ExplanationShardPayload | null => {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const explanationInsight =
    parsed.explanationInsight ||
    parsed.supportingReferences?.explanationInsight ||
    undefined;

  const summary = typeof parsed.summary === 'string' ? parsed.summary : '';
  const strength = typeof parsed.strength === 'string' ? parsed.strength : '';
  const weakness = typeof parsed.weakness === 'string' ? parsed.weakness : '';
  const researchMethodology =
    typeof parsed.researchMethodology === 'string' ? parsed.researchMethodology : '';
  const unfamiliarTerminology =
    typeof parsed.unfamiliarTerminology === 'string' ? parsed.unfamiliarTerminology : '';
  const quickTipsForYou =
    typeof parsed.quickTipsForYou === 'string' ? parsed.quickTipsForYou : '';

  if (
    !explanationInsight &&
    !summary &&
    !strength &&
    !weakness &&
    !researchMethodology &&
    !unfamiliarTerminology &&
    !quickTipsForYou
  ) {
    return null;
  }

  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    summary,
    strength,
    weakness,
    researchMethodology,
    unfamiliarTerminology,
    quickTipsForYou,
    ...(explanationInsight ? { explanationInsight } : {}),
  };
};

/**
 * Fetches Explanation data from dedicated `explanationJsonId` shard (RAM + IndexedDB cached),
 * with automatic backward-compatible fallback to legacy `insightJsonId` (`detail_*.json`).
 */
export const fetchExplanationShard = async (
  explanationJsonId?: string,
  storageNodeUrl?: string,
  legacyInsightJsonId?: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<ExplanationShardPayload | null> => {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  if (isValidS3AssetKey(explanationJsonId)) {
    const shardKey = explanationJsonId!.trim();

    if (!options?.forceRefresh) {
      const cached = await getCachedS3Shard<ExplanationShardPayload>(shardKey);
      if (cached) return cached;
    }

    const runRead = async (): Promise<ExplanationShardPayload | null> => {
      await ensureStorageNodesHydrated().catch(() => {});
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }

      const resolvedConfig = resolveS3ConfigForFile(storageNodeUrl || shardKey);
      let s3Response = await readTextFileFromS3(shardKey, resolvedConfig, signal);

      if (!s3Response.success && storageNodeUrl && !signal?.aborted) {
        s3Response = await readTextFileFromS3(shardKey, undefined, signal);
      }

      if (!s3Response.success || typeof s3Response.content !== 'string' || !s3Response.content.trim()) {
        return null;
      }

      try {
        const parsed = JSON.parse(s3Response.content);
        const normalized = normalizeExplanationShardObject(parsed);
        if (normalized) {
          await setCachedS3Shard(shardKey, 'explanation', normalized);
        }
        return normalized;
      } catch (parseErr) {
        console.warn('[Unified Storage] Invalid JSON in explanation shard:', shardKey, parseErr);
        return null;
      }
    };

    if (!options?.forceRefresh && !signal) {
      const existingFlight = inFlightExplanationReads.get(shardKey);
      if (existingFlight) {
        return await existingFlight;
      }
      const flightPromise = runRead().finally(() => {
        inFlightExplanationReads.delete(shardKey);
      });
      inFlightExplanationReads.set(shardKey, flightPromise);
      return await flightPromise;
    }

    return await runRead();
  }

  // Backward compatibility: fallback to legacy detail_*.json shard
  if (isValidS3AssetKey(legacyInsightJsonId)) {
    const legacyShard = await fetchLibraryDetailShard(legacyInsightJsonId, storageNodeUrl, options);
    if (!legacyShard) return null;
    return normalizeExplanationShardObject(legacyShard);
  }

  return null;
};

/**
 * Fetches Mind Map data from dedicated `mindmapJsonId` shard (RAM + IndexedDB cached),
 * lazy-loaded only when the user opens the Mind Map tab.
 * Automatically falls back to legacy `insightJsonId` (`detail_*.json`) if `mindmapJsonId` is empty.
 */
export const fetchMindmapShard = async (
  mindmapJsonId?: string,
  storageNodeUrl?: string,
  legacyInsightJsonId?: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<MindmapExportData | null> => {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  if (isValidS3AssetKey(mindmapJsonId)) {
    const shardKey = mindmapJsonId!.trim();

    if (!options?.forceRefresh) {
      const cached = await getCachedS3Shard<MindmapExportData>(shardKey);
      if (cached) return cached;
    }

    const runRead = async (): Promise<MindmapExportData | null> => {
      await ensureStorageNodesHydrated().catch(() => {});
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }

      const resolvedConfig = resolveS3ConfigForFile(storageNodeUrl || shardKey);
      let s3Response = await readTextFileFromS3(shardKey, resolvedConfig, signal);

      if (!s3Response.success && storageNodeUrl && !signal?.aborted) {
        s3Response = await readTextFileFromS3(shardKey, undefined, signal);
      }

      if (!s3Response.success || typeof s3Response.content !== 'string' || !s3Response.content.trim()) {
        return null;
      }

      try {
        const parsed = JSON.parse(s3Response.content);
        const unwrapped: MindmapExportData | null =
          parsed?.mindmap_data || parsed?.mindmapData || (parsed?.nodes ? parsed : null);
        if (unwrapped) {
          await setCachedS3Shard(shardKey, 'mindmap', unwrapped);
        }
        return unwrapped;
      } catch (parseErr) {
        console.warn('[Unified Storage] Invalid JSON in mind map shard:', shardKey, parseErr);
        return null;
      }
    };

    if (!options?.forceRefresh && !signal) {
      const existingFlight = inFlightMindmapReads.get(shardKey);
      if (existingFlight) {
        return await existingFlight;
      }
      const flightPromise = runRead().finally(() => {
        inFlightMindmapReads.delete(shardKey);
      });
      inFlightMindmapReads.set(shardKey, flightPromise);
      return await flightPromise;
    }

    return await runRead();
  }

  // Backward compatibility: fallback to legacy detail_*.json shard
  if (isValidS3AssetKey(legacyInsightJsonId)) {
    const legacyShard = await fetchLibraryDetailShard(legacyInsightJsonId, storageNodeUrl, options);
    return legacyShard?.mindmap_data || null;
  }

  return null;
};

const normalizeSupportingShardObject = (parsed: any): SupportingShardPayload | null => {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const audiosScriptTurns: Record<string, AudioScriptTurn[]> = {};
  if (parsed.audiosScriptTurns && typeof parsed.audiosScriptTurns === 'object' && !Array.isArray(parsed.audiosScriptTurns)) {
    for (const [key, turns] of Object.entries(parsed.audiosScriptTurns)) {
      if (Array.isArray(turns) && turns.length > 0) {
        audiosScriptTurns[key] = turns as AudioScriptTurn[];
      }
    }
  } else if (Array.isArray(parsed.supportingReferences?.audios)) {
    parsed.supportingReferences.audios.forEach((audio: any, idx: number) => {
      if (Array.isArray(audio?.scriptTurns) && audio.scriptTurns.length > 0) {
        audiosScriptTurns[(audio.id || String(idx)).trim()] = audio.scriptTurns;
      }
    });
  }

  const structuredReferences: LiteratureArticle[] = Array.isArray(parsed.structuredReferences)
    ? parsed.structuredReferences.filter(Boolean)
    : Array.isArray(parsed.supportingReferences?.structuredReferences)
      ? parsed.supportingReferences.structuredReferences.filter(Boolean)
      : [];

  const rawTranslations =
    parsed.abstractTranslations || parsed.supportingReferences?.abstractTranslations;
  const abstractTranslations: Record<string, string> = {};
  if (rawTranslations && typeof rawTranslations === 'object' && !Array.isArray(rawTranslations)) {
    for (const [lang, text] of Object.entries(rawTranslations)) {
      if (typeof text === 'string' && text.trim()) {
        abstractTranslations[lang] = text;
      }
    }
  }

  if (
    Object.keys(audiosScriptTurns).length === 0 &&
    structuredReferences.length === 0 &&
    Object.keys(abstractTranslations).length === 0
  ) {
    return null;
  }

  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    ...(Object.keys(audiosScriptTurns).length > 0 ? { audiosScriptTurns } : {}),
    ...(structuredReferences.length > 0 ? { structuredReferences } : {}),
    ...(Object.keys(abstractTranslations).length > 0 ? { abstractTranslations } : {}),
  };
};

/**
 * Fetches heavy Supporting data from dedicated `supportingJsonId` shard (RAM + IndexedDB cached),
 * with automatic backward-compatible fallback to legacy `insightJsonId` (`detail_*.json`).
 */
export const fetchSupportingShard = async (
  supportingJsonId?: string,
  storageNodeUrl?: string,
  legacyInsightJsonId?: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<SupportingShardPayload | null> => {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  if (isValidS3AssetKey(supportingJsonId)) {
    const shardKey = supportingJsonId!.trim();

    if (!options?.forceRefresh) {
      const cached = await getCachedS3Shard<SupportingShardPayload>(shardKey);
      if (cached) return cached;
    }

    const runRead = async (): Promise<SupportingShardPayload | null> => {
      await ensureStorageNodesHydrated().catch(() => {});
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }

      const resolvedConfig = resolveS3ConfigForFile(storageNodeUrl || shardKey);
      let s3Response = await readTextFileFromS3(shardKey, resolvedConfig, signal);

      if (!s3Response.success && storageNodeUrl && !signal?.aborted) {
        s3Response = await readTextFileFromS3(shardKey, undefined, signal);
      }

      if (!s3Response.success || typeof s3Response.content !== 'string' || !s3Response.content.trim()) {
        return null;
      }

      try {
        const parsed = JSON.parse(s3Response.content);
        const normalized = normalizeSupportingShardObject(parsed);
        if (normalized) {
          await setCachedS3Shard(shardKey, 'supporting', normalized);
        }
        return normalized;
      } catch (parseErr) {
        console.warn('[Unified Storage] Invalid JSON in supporting shard:', shardKey, parseErr);
        return null;
      }
    };

    if (!options?.forceRefresh && !signal) {
      const existingFlight = inFlightSupportingReads.get(shardKey);
      if (existingFlight) {
        return await existingFlight;
      }
      const flightPromise = runRead().finally(() => {
        inFlightSupportingReads.delete(shardKey);
      });
      inFlightSupportingReads.set(shardKey, flightPromise);
      return await flightPromise;
    }

    return await runRead();
  }

  if (isValidS3AssetKey(legacyInsightJsonId)) {
    const legacyShard = await fetchLibraryDetailShard(legacyInsightJsonId, storageNodeUrl, options);
    if (!legacyShard) return null;
    return normalizeSupportingShardObject(legacyShard);
  }

  return null;
};

const normalizeRawShardObject = (parsed: any): LibraryDetailShardPayload | null => {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;

  const rawRefs: Record<string, any> =
    parsed.supportingReferences && typeof parsed.supportingReferences === 'object'
      ? { ...parsed.supportingReferences }
      : { references: Array.isArray(parsed.references) ? parsed.references : [] };

  delete rawRefs._sharded;

  const explanationInsight =
    parsed.explanationInsight ||
    rawRefs.explanationInsight ||
    undefined;

  if (explanationInsight && !rawRefs.explanationInsight) {
    rawRefs.explanationInsight = explanationInsight;
  }

  return {
    version: 1,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    abstract: typeof parsed.abstract === 'string' ? parsed.abstract : '',
    mainInfo: typeof parsed.mainInfo === 'string' ? parsed.mainInfo : '',
    summary: typeof parsed.summary === 'string' ? parsed.summary : '',
    strength: typeof parsed.strength === 'string' ? parsed.strength : '',
    weakness: typeof parsed.weakness === 'string' ? parsed.weakness : '',
    researchMethodology:
      typeof parsed.researchMethodology === 'string' ? parsed.researchMethodology : '',
    unfamiliarTerminology:
      typeof parsed.unfamiliarTerminology === 'string' ? parsed.unfamiliarTerminology : '',
    quickTipsForYou: typeof parsed.quickTipsForYou === 'string' ? parsed.quickTipsForYou : '',
    inTextHarvard: typeof parsed.inTextHarvard === 'string' ? parsed.inTextHarvard : '',
    bibHarvard: typeof parsed.bibHarvard === 'string' ? parsed.bibHarvard : '',
    ...(explanationInsight ? { explanationInsight } : {}),
    supportingReferences: {
      references: Array.isArray(rawRefs.references) ? rawRefs.references : [],
      ...rawRefs,
    } as SupportingData,
    mindmap_data:
      parsed.mindmap_data ||
      parsed.mindmapData ||
      rawRefs.mindmapHierarchy ||
      null,
  };
};

/**
 * Fetches & parses a LibraryItem's legacy `.json` detail shard from S3 (RAM + IndexedDB cached + deduplicated).
 */
export const fetchLibraryDetailShard = async (
  insightJsonId?: string,
  storageNodeUrl?: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<LibraryDetailShardPayload | null> => {
  const signal = options?.signal;
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  if (!isValidS3AssetKey(insightJsonId)) return null;
  const shardKey = insightJsonId!.trim();

  if (!options?.forceRefresh && detailShardCache.has(shardKey)) {
    return detailShardCache.get(shardKey) || null;
  }

  if (!options?.forceRefresh) {
    const idbHit = await getCachedS3Shard<LibraryDetailShardPayload>(shardKey);
    if (idbHit) {
      detailShardCache.set(shardKey, idbHit);
      return idbHit;
    }
  }

  const runRead = async (): Promise<LibraryDetailShardPayload | null> => {
    await ensureStorageNodesHydrated().catch(() => {});
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const resolvedConfig = resolveS3ConfigForFile(storageNodeUrl || shardKey);
    let s3Response = await readTextFileFromS3(shardKey, resolvedConfig, signal);

    if (!s3Response.success && storageNodeUrl && !signal?.aborted) {
      s3Response = await readTextFileFromS3(shardKey, undefined, signal);
    }

    if (!s3Response.success || typeof s3Response.content !== 'string' || !s3Response.content.trim()) {
      return null;
    }

    try {
      const parsed = JSON.parse(s3Response.content);
      const normalized = normalizeRawShardObject(parsed);
      if (normalized) {
        cacheDetailShard(shardKey, normalized);
      }
      return normalized;
    } catch (parseErr) {
      console.warn('[Unified Storage] Invalid JSON in library detail shard:', shardKey, parseErr);
      return null;
    }
  };

  if (!options?.forceRefresh && !signal) {
    const existingFlight = inFlightShardReads.get(shardKey);
    if (existingFlight) {
      return await existingFlight;
    }
    const flightPromise = runRead().finally(() => {
      inFlightShardReads.delete(shardKey);
    });
    inFlightShardReads.set(shardKey, flightPromise);
    return await flightPromise;
  }

  return await runRead();
};

/**
 * Merges a legacy S3 detail shard back into a LibraryItem row.
 * Preserves any non-empty inline fields or lightweight manifest updates.
 */
export const mergeDetailShardIntoItem = (
  item: LibraryItem,
  shard: LibraryDetailShardPayload | null
): LibraryItem => {
  if (!shard) {
    return {
      ...item,
      ...(isValidS3AssetKey(item.insightJsonId) ? {} : { _shardHydrated: true }),
    };
  }

  const itemRefs: SupportingData =
    item.supportingReferences && typeof item.supportingReferences === 'object'
      ? item.supportingReferences
      : { references: [] };
  const shardRefs: SupportingData =
    shard.supportingReferences && typeof shard.supportingReferences === 'object'
      ? shard.supportingReferences
      : { references: [] };

  const mergedQueries =
    shardRefs.queries || itemRefs.queries
      ? {
          ...(shardRefs.queries || {}),
          ...(itemRefs.queries || {}),
        }
      : undefined;

  const mergedSupporting: SupportingData = {
    ...itemRefs,
    ...shardRefs,
    references: Array.isArray(shardRefs.references)
      ? shardRefs.references
      : Array.isArray(itemRefs.references)
        ? itemRefs.references
        : [],
    ...(mergedQueries ? { queries: mergedQueries } : {}),
    ...(itemRefs.videoUrl || shardRefs.videoUrl ? { videoUrl: itemRefs.videoUrl || shardRefs.videoUrl } : {}),
    ...(itemRefs.audioUrl || shardRefs.audioUrl ? { audioUrl: itemRefs.audioUrl || shardRefs.audioUrl } : {}),
    ...(itemRefs.imageUrl || shardRefs.imageUrl ? { imageUrl: itemRefs.imageUrl || shardRefs.imageUrl } : {}),
    _sharded: false,
  };

  const mergedInsight =
    item.explanationInsight ||
    shard.explanationInsight ||
    mergedSupporting.explanationInsight;

  if (mergedInsight && !mergedSupporting.explanationInsight) {
    mergedSupporting.explanationInsight = mergedInsight;
  }

  const mergedMindmap =
    shard.mindmap_data ||
    item.mindmap_data ||
    item.mindmapData ||
    mergedSupporting.mindmapHierarchy ||
    null;

  return {
    ...item,
    abstract: item.abstract || shard.abstract || '',
    mainInfo: item.mainInfo || shard.mainInfo || '',
    summary: item.summary || shard.summary || '',
    strength: item.strength || shard.strength || '',
    weakness: item.weakness || shard.weakness || '',
    researchMethodology: item.researchMethodology || shard.researchMethodology || '',
    unfamiliarTerminology: item.unfamiliarTerminology || shard.unfamiliarTerminology || '',
    quickTipsForYou: item.quickTipsForYou || shard.quickTipsForYou || '',
    inTextHarvard: item.inTextHarvard || shard.inTextHarvard || '',
    bibHarvard: item.bibHarvard || shard.bibHarvard || '',
    explanationInsight: mergedInsight,
    supportingReferences: mergedSupporting,
    mindmap_data: mergedMindmap,
    mindmapData: mergedMindmap,
    _shardHydrated: true,
    _detailHydrated: true,
  };
};

/**
 * Hydrates a legacy sharded LibraryItem from its `insightJsonId` `.json` shard if needed.
 */
export const hydrateLibraryItemFromStorage = async (
  item: LibraryItem,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<LibraryItem> => {
  if (!item) return item;
  if (!isValidS3AssetKey(item.insightJsonId)) {
    return item._shardHydrated ? item : { ...item, _shardHydrated: true, _detailHydrated: true };
  }
  if (item._shardHydrated && !options?.forceRefresh) {
    return item;
  }
  const detailAsset = resolveManifestAsset(item, 'detailLegacy');
  const detailNodeTarget = detailAsset.nodeId
    ? encodeStorageNodeCell({ url: detailAsset.nodeUrl || item.storageNodeUrl, nodeId: detailAsset.nodeId })
    : (detailAsset.nodeUrl || item.storageNodeUrl);
  const shard = await fetchLibraryDetailShard(
    detailAsset.key || item.insightJsonId,
    detailNodeTarget,
    options
  );
  if (!shard) {
    return item;
  }
  return mergeDetailShardIntoItem(item, shard);
};

/**
 * Hydrates a LibraryItem's Explanation fields (`explanationInsight`, `summary`, etc.)
 * from its dedicated `explanationJsonId` S3 shard (with legacy `insightJsonId` fallback).
 */
export const hydrateLibraryExplanationFromStorage = async (
  item: LibraryItem,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<LibraryItem> => {
  if (!item) return item;
  if (item._explanationHydrated && !options?.forceRefresh) {
    return item;
  }
  const hasPointer =
    isValidS3AssetKey(item.explanationJsonId) ||
    isValidS3AssetKey(item.insightJsonId);
  if (!hasPointer) {
    return { ...item, _explanationHydrated: true };
  }
  const expAsset = resolveManifestAsset(item, 'explanation');
  const legacyAsset = resolveManifestAsset(item, 'detailLegacy');
  const expNodeTarget = (expAsset.nodeId || legacyAsset.nodeId)
    ? encodeStorageNodeCell({
        url: expAsset.nodeUrl || legacyAsset.nodeUrl || item.storageNodeUrl,
        nodeId: expAsset.nodeId || legacyAsset.nodeId,
      })
    : (expAsset.nodeUrl || legacyAsset.nodeUrl || item.storageNodeUrl);
  const expShard = await fetchExplanationShard(
    expAsset.key || item.explanationJsonId,
    expNodeTarget,
    legacyAsset.key || item.insightJsonId,
    options
  );
  if (!expShard) {
    return item;
  }
  const nextInsight =
    item.explanationInsight ||
    expShard.explanationInsight ||
    item.supportingReferences?.explanationInsight;
  return {
    ...item,
    summary: item.summary || expShard.summary || '',
    strength: item.strength || expShard.strength || '',
    weakness: item.weakness || expShard.weakness || '',
    researchMethodology:
      item.researchMethodology || expShard.researchMethodology || '',
    unfamiliarTerminology:
      item.unfamiliarTerminology || expShard.unfamiliarTerminology || '',
    quickTipsForYou: item.quickTipsForYou || expShard.quickTipsForYou || '',
    ...(nextInsight ? { explanationInsight: nextInsight } : {}),
    supportingReferences: {
      ...(item.supportingReferences || { references: [] }),
      ...(nextInsight ? { explanationInsight: nextInsight } : {}),
    },
    _explanationHydrated: true,
  };
};

/**
 * Hydrates heavy Supporting fields (`audios[].scriptTurns`, `structuredReferences`, `abstractTranslations`)
 * from the dedicated `supportingJsonId` S3 shard (with legacy `insightJsonId` fallback).
 */
export const hydrateLibrarySupportingFromStorage = async (
  item: LibraryItem,
  options?: { forceRefresh?: boolean; signal?: AbortSignal }
): Promise<LibraryItem> => {
  if (!item) return item;
  if (item._supportingHydrated && !options?.forceRefresh) {
    return item;
  }
  const hasPointer =
    isValidS3AssetKey(item.supportingJsonId) ||
    isValidS3AssetKey(item.insightJsonId);
  if (!hasPointer) {
    return { ...item, _supportingHydrated: true };
  }

  const supAsset = resolveManifestAsset(item, 'supporting');
  const legacyAsset = resolveManifestAsset(item, 'detailLegacy');
  const supNodeTarget = (supAsset.nodeId || legacyAsset.nodeId)
    ? encodeStorageNodeCell({
        url: supAsset.nodeUrl || legacyAsset.nodeUrl || item.storageNodeUrl,
        nodeId: supAsset.nodeId || legacyAsset.nodeId,
      })
    : (supAsset.nodeUrl || legacyAsset.nodeUrl || item.storageNodeUrl);
  const supShard = await fetchSupportingShard(
    supAsset.key || item.supportingJsonId,
    supNodeTarget,
    legacyAsset.key || item.insightJsonId,
    options
  );
  if (!supShard) {
    return item;
  }

  const currentRefs: SupportingData =
    item.supportingReferences && typeof item.supportingReferences === 'object'
      ? item.supportingReferences
      : { references: [] };

  const mergedAudios = Array.isArray(currentRefs.audios)
    ? currentRefs.audios.map((audio, idx) => {
        if (Array.isArray(audio.scriptTurns) && audio.scriptTurns.length > 0) {
          return audio;
        }
        const turns =
          supShard.audiosScriptTurns?.[audio.id] ||
          supShard.audiosScriptTurns?.[String(idx)];
        return turns ? { ...audio, scriptTurns: turns } : audio;
      })
    : currentRefs.audios;

  const mergedStructuredRefs =
    Array.isArray(currentRefs.structuredReferences) && currentRefs.structuredReferences.length > 0
      ? currentRefs.structuredReferences
      : supShard.structuredReferences;

  const mergedTranslations =
    supShard.abstractTranslations || currentRefs.abstractTranslations
      ? {
          ...(supShard.abstractTranslations || {}),
          ...(currentRefs.abstractTranslations || {}),
        }
      : undefined;

  return {
    ...item,
    supportingReferences: {
      ...currentRefs,
      ...(mergedAudios ? { audios: mergedAudios } : {}),
      ...(mergedStructuredRefs ? { structuredReferences: mergedStructuredRefs } : {}),
      ...(mergedTranslations && Object.keys(mergedTranslations).length > 0
        ? { abstractTranslations: mergedTranslations }
        : {}),
    },
    _supportingHydrated: true,
  };
};

const unwrapExtractedTextPayload = (rawText: string): string => {
  if (!rawText) return '';
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') {
        if (typeof parsed.fullText === 'string') return parsed.fullText;
        if (typeof parsed.content === 'string') return parsed.content;
      }
    } catch {
      // Plain text that happens to start with '{'
    }
  }
  return rawText;
};

/**
 * Atomic multi-node storage processing for library items:
 * 1. Hydrates registered expansion nodes from Supabase so active node credentials are ready.
 * 2. Uploads the original binary document (PDF/DOCX/PPTX) to the active S3 node.
 * 3. Uploads the full extracted text as a lightweight UTF-8 .txt shard to the SAME active S3 node.
 * 4. Fails loudly with explicit error details if an attempted upload did not actually succeed on S3
 *    (preventing broken blob:/err_ references from being written into Supabase).
 */
export const processLibraryItemStorage = async (
  payload: StorageProcessingPayload
): Promise<StorageProcessingResult> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});

    const { item, fileUploadData, extractedText } = payload;
    let fileId = item?.fileId || '';
    let publicUrl = item?.url || '';
    let extractedJsonId = item?.extractedJsonId || '';
    let storageNodeUrl = item?.storageNodeUrl || '';
    let storageManifest = normalizeStorageManifest(
      item?.storageManifest || item?.storage_manifest
    );
    let uploadedMainFileSize = 0;
    let uploadedMainFileNodeId = '';
    let uploadedMainRawUrl = '';

    // 1. Upload original document file if provided
    const targetFile = fileUploadData instanceof File
      ? fileUploadData
      : (fileUploadData && (fileUploadData as any).file instanceof File)
        ? (fileUploadData as any).file
        : null;

    if (targetFile) {
      const s3Result = await uploadFileToS3Node(targetFile);
      if (!s3Result || s3Result.status !== 'success') {
        return {
          status: 'error',
          title: 'Cloud Storage Upload Failed',
          message: s3Result?.error || 'Could not upload document file to S3 cloud storage. Verify your S3 node credentials and CORS configuration.',
        };
      }
      fileId = s3Result.fileId;
      publicUrl = s3Result.publicOrPresignedUrl;
      uploadedMainFileSize = s3Result.sizeBytes ?? targetFile.size;
      uploadedMainFileNodeId = s3Result.nodeId || '';
      uploadedMainRawUrl = s3Result.storageNodeUrl;
      storageNodeUrl = encodeStorageNodeCell({
        url: s3Result.storageNodeUrl,
        nodeId: s3Result.nodeId,
        sizeBytes: uploadedMainFileSize,
      });
      storageManifest = upsertManifestSlot(storageManifest, 'mainFile', {
        key: s3Result.fileId,
        nodeId: s3Result.nodeId,
        nodeUrl: s3Result.storageNodeUrl,
        sizeBytes: uploadedMainFileSize,
      });
    }

    // 2. Upload full extracted text as a lightweight .txt shard to the active S3 node
    if (extractedText && extractedText.trim()) {
      const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
      const textFile = new File([blob], `extracted_${Date.now()}.txt`, { type: 'text/plain' });
      const shardResult = await uploadFileToS3Node(textFile);
      if (!shardResult || shardResult.status !== 'success') {
        // Roll back newly uploaded binary file if shard upload failed in the same transaction
        if (targetFile && isValidS3AssetKey(fileId)) {
          await deleteFileFromS3Node(
            fileId,
            {
              nodeId: uploadedMainFileNodeId || undefined,
              nodeUrl: uploadedMainRawUrl || storageNodeUrl,
              sizeBytes: uploadedMainFileSize,
            },
            uploadedMainFileSize,
            uploadedMainFileNodeId || undefined
          ).catch(() => false);
        }
        return {
          status: 'error',
          title: 'Extracted Content Upload Failed',
          message: shardResult?.error || 'Could not save extracted text to S3 cloud storage.',
        };
      }
      extractedJsonId = shardResult.fileId;
      void setCachedS3Shard(shardResult.fileId, 'extracted', extractedText);
      const shardSize = shardResult.sizeBytes ?? textFile.size;
      storageManifest = upsertManifestSlot(storageManifest, 'extracted', {
        key: shardResult.fileId,
        nodeId: shardResult.nodeId,
        nodeUrl: shardResult.storageNodeUrl,
        sizeBytes: shardSize,
      });
      if (!storageNodeUrl) {
        storageNodeUrl = encodeStorageNodeCell({
          url: shardResult.storageNodeUrl,
          nodeId: shardResult.nodeId,
          sizeBytes: shardSize,
        });
      }
      if (!uploadedMainFileNodeId && shardResult.nodeId) {
        uploadedMainFileNodeId = shardResult.nodeId;
      }
    }

    return {
      status: 'success',
      fileId,
      url: publicUrl,
      extractedJsonId,
      storageNodeUrl,
      nodeUrl: storageNodeUrl, // Alias for backward compatibility
      nodeId: uploadedMainFileNodeId || undefined,
      sizeBytes: uploadedMainFileSize || undefined,
      storageManifest,
    };
  } catch (error: any) {
    console.error('[Unified Storage] Error processing library item files:', error);
    return {
      status: 'error',
      title: 'Cloud Storage Error',
      message: error?.message || 'Unexpected error while storing library files in S3.',
    };
  }
};

/**
 * Saves or updates an extracted text shard cleanly to the active S3 storage node.
 */
export const saveLibraryExtractedText = async (
  extractedText: string
): Promise<{
  status: 'success' | 'error';
  fileId: string;
  storageNodeUrl: string;
  url: string;
  nodeId?: string;
  sizeBytes?: number;
  message?: string;
}> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});

    const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
    const textFile = new File([blob], `extracted_${Date.now()}.txt`, { type: 'text/plain' });
    const shardResult = await uploadFileToS3Node(textFile);

    if (shardResult && shardResult.status === 'success' && isValidS3AssetKey(shardResult.fileId)) {
      await setCachedS3Shard(shardResult.fileId, 'extracted', extractedText);
      return {
        status: 'success',
        fileId: shardResult.fileId,
        storageNodeUrl: shardResult.storageNodeUrl,
        url: shardResult.publicOrPresignedUrl,
        nodeId: shardResult.nodeId,
        sizeBytes: shardResult.sizeBytes ?? textFile.size,
      };
    }

    return {
      status: 'error',
      fileId: '',
      storageNodeUrl: '',
      url: '',
      message: shardResult?.error || 'Failed to upload extracted text shard to S3 storage.',
    };
  } catch (err: any) {
    console.error('[Unified Storage] Error saving extracted text shard:', err);
    return {
      status: 'error',
      fileId: '',
      storageNodeUrl: '',
      url: '',
      message: err?.message || 'Failed to upload extracted text shard to S3 storage.',
    };
  }
};

/**
 * Fetch full text content of an extracted shard (RAM + IndexedDB cached, falling back to direct S3 SigV4 GET).
 */
export const fetchLibraryFileText = async (
  fileId: string,
  nodeUrl?: string,
  signal?: AbortSignal
): Promise<{ fullText: string; content: string }> => {
  try {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    if (!isValidS3AssetKey(fileId)) return { fullText: '', content: '' };

    const cachedText = await getCachedS3Shard<string>(fileId);
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    if (typeof cachedText === 'string' && cachedText.length > 0) {
      return { fullText: cachedText, content: cachedText };
    }

    await ensureStorageNodesHydrated().catch(() => {});
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const resolvedConfig = resolveS3ConfigForFile(nodeUrl || fileId);
    let s3Response = await readTextFileFromS3(fileId, resolvedConfig, signal);

    // Fallback to active/primary config if bucket lookup via nodeUrl failed
    if (!s3Response.success && nodeUrl && !signal?.aborted) {
      s3Response = await readTextFileFromS3(fileId, undefined, signal);
    }

    if (s3Response.success && typeof s3Response.content === 'string') {
      const normalized = unwrapExtractedTextPayload(s3Response.content);
      if (normalized) {
        void setCachedS3Shard(fileId, 'extracted', normalized);
      }
      return { fullText: normalized, content: normalized };
    }

    return { fullText: '', content: '' };
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') {
      throw err;
    }
    console.warn('[Unified Storage] Error fetching file text from node:', err);
    return { fullText: '', content: '' };
  }
};

/**
 * Deletes an extracted text or JSON shard from S3 storage and evicts local cache.
 */
export const deleteLibraryExtractedFile = async (
  fileId: string,
  nodeUrl?: string,
  sizeBytesHint?: number,
  nodeIdHint?: string
): Promise<boolean> => {
  try {
    if (!isValidS3AssetKey(fileId)) return true;
    detailShardCache.delete(fileId);
    await deleteCachedS3Shard(fileId);
    await ensureStorageNodesHydrated().catch(() => {});
    const parsedMeta = parseStorageNodeCell(nodeUrl);
    const effectiveNodeId = nodeIdHint || parsedMeta.nodeId;
    const effectiveSize = sizeBytesHint ?? parsedMeta.sizeBytes;
    const resolvedConfig =
      (effectiveNodeId ? getRegisteredNodeConfigById(effectiveNodeId) : null) ||
      resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMeta.url || fileId });
    return await deleteFileFromS3Node(fileId, resolvedConfig, effectiveSize, effectiveNodeId);
  } catch {
    return false;
  }
};

/**
 * Complete lifecycle cleanup: Deletes original binary file, extracted text shard, and any extra S3 asset keys,
 * routing each asset to its own manifest nodeId/nodeUrl/sizeBytes when available and evicting local caches.
 */
export const deleteLibraryItemFiles = async (
  fileId?: string,
  extractedJsonId?: string,
  storageNodeUrl?: string,
  extraAssetKeys?: Array<string | undefined>,
  assetMetaMap?: Record<string, { nodeId?: string; nodeUrl?: string; sizeBytes?: number }>
): Promise<boolean> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const parsedRoot = parseStorageNodeCell(storageNodeUrl);
    const resolvedRootConfig = storageNodeUrl
      ? resolveS3ConfigForFile({ nodeId: parsedRoot.nodeId, nodeUrl: parsedRoot.url })
      : undefined;

    const candidates = Array.from(
      new Set([fileId, extractedJsonId, ...(extraAssetKeys || [])].filter((k): k is string => isValidS3AssetKey(k)))
    );

    await Promise.all(
      candidates.map(async (key) => {
        detailShardCache.delete(key);
        await deleteCachedS3Shard(key);
        const meta = assetMetaMap?.[key];
        const parsedMetaUrl = parseStorageNodeCell(meta?.nodeUrl);
        const effectiveNodeId = meta?.nodeId || parsedMetaUrl.nodeId || parsedRoot.nodeId;
        const effectiveSize = meta?.sizeBytes ?? parsedMetaUrl.sizeBytes;
        const keyConfig =
          (effectiveNodeId ? getRegisteredNodeConfigById(effectiveNodeId) : null) ||
          (parsedMetaUrl.url ? resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMetaUrl.url }) : null) ||
          resolveS3ConfigForFile(key) ||
          resolvedRootConfig;
        return deleteFileFromS3Node(key, keyConfig, effectiveSize, effectiveNodeId).catch(() => false);
      })
    );
    return true;
  } catch {
    return false;
  }
};
