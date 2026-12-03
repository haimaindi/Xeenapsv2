import type { LibraryStorageManifest, StorageAssetManifestEntry } from '@logic/types';

export interface ParsedS3Url {
  endpoint?: string;
  bucket?: string;
  key?: string;
}

export interface ParsedStorageNodeCell {
  url: string;
  nodeId?: string;
  sizeBytes?: number;
  isTigris: boolean;
  rawFormat: 'json' | 'legacy_tigris' | 'plain' | 'empty';
}

const normalizePositiveInt = (val: any): number | undefined => {
  if (val === null || val === undefined || val === '') return undefined;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return Math.floor(num);
};

export const parseStorageNodeCell = (raw?: string | null): ParsedStorageNodeCell => {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { url: '', isTigris: false, rawFormat: 'empty' };
  }

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const url = typeof parsed.url === 'string' ? parsed.url.trim() : '';
        const nodeId = typeof parsed.nodeId === 'string' && parsed.nodeId.trim() ? parsed.nodeId.trim() : undefined;
        const sizeBytes = normalizePositiveInt(parsed.size ?? parsed.sizeBytes);
        return {
          url,
          ...(nodeId ? { nodeId } : {}),
          ...(sizeBytes !== undefined ? { sizeBytes } : {}),
          isTigris: Boolean(nodeId || url.startsWith('http')),
          rawFormat: 'json',
        };
      }
    } catch {
      // Fallback to plain/legacy parsing below
    }
  }

  if (trimmed === 'TIGRIS_S3') {
    return { url: '', isTigris: true, rawFormat: 'legacy_tigris' };
  }

  if (trimmed.startsWith('TIGRIS_S3::')) {
    const remainder = trimmed.slice('TIGRIS_S3::'.length).trim();
    const pipeIdx = remainder.indexOf('::');
    if (pipeIdx > 0 && !remainder.startsWith('http')) {
      const possibleNodeId = remainder.slice(0, pipeIdx).trim();
      const possibleUrl = remainder.slice(pipeIdx + 2).trim();
      return {
        url: possibleUrl,
        ...(possibleNodeId ? { nodeId: possibleNodeId } : {}),
        isTigris: true,
        rawFormat: 'legacy_tigris',
      };
    }
    return {
      url: remainder,
      isTigris: true,
      rawFormat: 'legacy_tigris',
    };
  }

  if (trimmed === 'local://fallback' || trimmed === 'INLINE_DATA_URL') {
    return { url: trimmed, isTigris: false, rawFormat: 'plain' };
  }

  return {
    url: trimmed,
    isTigris: trimmed.startsWith('http'),
    rawFormat: 'plain',
  };
};

export const extractStorageNodeUrl = (raw?: string | null): string => {
  return parseStorageNodeCell(raw).url;
};

export const encodeStorageNodeCell = (input: {
  url?: string | null;
  nodeId?: string | null;
  sizeBytes?: number | null;
}): string => {
  const parsedExisting = parseStorageNodeCell(input.url);
  const cleanUrl = parsedExisting.url.trim();
  const cleanNodeId = (input.nodeId || parsedExisting.nodeId || '').trim();
  const cleanSize =
    normalizePositiveInt(input.sizeBytes) ?? parsedExisting.sizeBytes;

  if (!cleanUrl && !cleanNodeId && cleanSize === undefined) {
    return '';
  }

  if (cleanUrl === 'local://fallback' || cleanUrl === 'INLINE_DATA_URL') {
    return cleanUrl;
  }

  const payload: Record<string, string | number> = {};
  if (cleanUrl) payload.url = cleanUrl;
  if (cleanNodeId) payload.nodeId = cleanNodeId;
  if (cleanSize !== undefined) payload.size = cleanSize;

  return JSON.stringify(payload);
};

export const extractBucketFromS3Url = (rawUrl?: string): ParsedS3Url => {
  const unwrappedUrl = extractStorageNodeUrl(rawUrl);
  if (!unwrappedUrl || !unwrappedUrl.startsWith('http')) return {};
  try {
    const parsed = new URL(unwrappedUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length >= 2) {
      return {
        endpoint: parsed.origin,
        bucket: segments[0],
        key: segments.slice(1).join('/'),
      };
    }
    if (segments.length === 1) {
      return { endpoint: parsed.origin, key: segments[0] };
    }
  } catch {
    // ignore invalid URL
  }
  return {};
};

const normalizeManifestEntry = (raw: any): StorageAssetManifestEntry | undefined => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const key = typeof raw.key === 'string' ? raw.key.trim() : '';
  if (!key) return undefined;

  const parsedNode = parseStorageNodeCell(typeof raw.nodeUrl === 'string' ? raw.nodeUrl : undefined);
  const nodeId =
    (typeof raw.nodeId === 'string' && raw.nodeId.trim() ? raw.nodeId.trim() : undefined) ||
    parsedNode.nodeId;
  const nodeUrl = parsedNode.url || undefined;
  const sizeBytes =
    normalizePositiveInt(raw.sizeBytes) ?? parsedNode.sizeBytes;

  return {
    key,
    ...(nodeId ? { nodeId } : {}),
    ...(nodeUrl ? { nodeUrl } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
  };
};

export const normalizeStorageManifest = (raw: any): LibraryStorageManifest => {
  let parsed = raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return {};
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

  const slots: Array<keyof LibraryStorageManifest> = [
    'mainFile',
    'extracted',
    'explanation',
    'mindmap',
    'supporting',
    'detailLegacy',
  ];

  const manifest: LibraryStorageManifest = {};
  for (const slot of slots) {
    const entry = normalizeManifestEntry(parsed[slot]);
    if (entry) {
      manifest[slot] = entry;
    }
  }
  return manifest;
};

export const upsertManifestSlot = (
  manifest: LibraryStorageManifest | undefined,
  slot: keyof LibraryStorageManifest,
  entry?: StorageAssetManifestEntry | null
): LibraryStorageManifest => {
  const base = normalizeStorageManifest(manifest);
  if (!entry || !entry.key?.trim()) {
    delete base[slot];
    return base;
  }
  const parsedNode = parseStorageNodeCell(entry.nodeUrl);
  const nodeId = (entry.nodeId || parsedNode.nodeId || '').trim() || undefined;
  const nodeUrl = parsedNode.url || undefined;
  const sizeBytes = normalizePositiveInt(entry.sizeBytes) ?? parsedNode.sizeBytes;

  base[slot] = {
    key: entry.key.trim(),
    ...(nodeId ? { nodeId } : {}),
    ...(nodeUrl ? { nodeUrl } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
  };
  return base;
};

export const removeManifestSlot = (
  manifest: LibraryStorageManifest | undefined,
  slot: keyof LibraryStorageManifest
): LibraryStorageManifest => {
  const base = normalizeStorageManifest(manifest);
  delete base[slot];
  return base;
};

export const resolveManifestAsset = (
  item: {
    fileId?: string;
    extractedJsonId?: string;
    explanationJsonId?: string;
    mindmapJsonId?: string;
    supportingJsonId?: string;
    insightJsonId?: string;
    storageNodeUrl?: string;
    storageManifest?: LibraryStorageManifest;
    storage_manifest?: LibraryStorageManifest;
  } | null | undefined,
  slot: keyof LibraryStorageManifest
): { key: string; nodeId?: string; nodeUrl?: string; sizeBytes?: number } => {
  const manifest = normalizeStorageManifest(item?.storageManifest || item?.storage_manifest);
  const slotEntry = manifest[slot];
  const parsedFallback = parseStorageNodeCell(item?.storageNodeUrl);

  let fallbackKey = '';
  if (slot === 'mainFile') fallbackKey = item?.fileId || '';
  else if (slot === 'extracted') fallbackKey = item?.extractedJsonId || '';
  else if (slot === 'explanation') fallbackKey = item?.explanationJsonId || '';
  else if (slot === 'mindmap') fallbackKey = item?.mindmapJsonId || '';
  else if (slot === 'supporting') fallbackKey = item?.supportingJsonId || '';
  else if (slot === 'detailLegacy') fallbackKey = item?.insightJsonId || '';

  const key = (slotEntry?.key || fallbackKey || '').trim();
  const nodeUrl = (slotEntry?.nodeUrl || parsedFallback.url || '').trim() || undefined;
  const nodeId = slotEntry?.nodeId || (!slotEntry?.nodeUrl ? parsedFallback.nodeId : undefined);
  const sizeBytes =
    slotEntry?.sizeBytes ?? (!slotEntry?.key ? parsedFallback.sizeBytes : undefined);
  return {
    key,
    ...(nodeId ? { nodeId } : {}),
    ...(nodeUrl ? { nodeUrl } : {}),
    ...(sizeBytes !== undefined ? { sizeBytes } : {}),
  };
};

// ============================================================================
// In-Memory Presigned URL Cache (Class B + Browser HTTP Cache Protection)
// ============================================================================

interface PresignCacheEntry {
  url: string;
  expiresAtMs: number;
  maxReuseUntilMs: number;
}

const MAX_PRESIGN_CACHE_SIZE = 500;
const presignedUrlCache = new Map<string, PresignCacheEntry>();

export const getCachedPresignedUrl = (cacheKey: string): string | null => {
  if (!cacheKey) return null;
  const hit = presignedUrlCache.get(cacheKey);
  if (!hit) return null;

  const now = Date.now();
  if (now >= hit.maxReuseUntilMs || hit.expiresAtMs - now < 60_000) {
    presignedUrlCache.delete(cacheKey);
    return null;
  }
  return hit.url;
};

export const setCachedPresignedUrl = (
  cacheKey: string,
  url: string,
  expiresInSeconds: number
): void => {
  if (!cacheKey || !url || expiresInSeconds <= 60) return;

  if (presignedUrlCache.size >= MAX_PRESIGN_CACHE_SIZE) {
    const oldestKey = presignedUrlCache.keys().next().value;
    if (oldestKey) presignedUrlCache.delete(oldestKey);
  }

  const now = Date.now();
  const ttlMs = expiresInSeconds * 1000;
  // Reuse signed URL cleanly up to 75% of its lifetime so X-Amz-Date stays stable for browser HTTP caching
  presignedUrlCache.set(cacheKey, {
    url,
    expiresAtMs: now + ttlMs,
    maxReuseUntilMs: now + Math.floor(ttlMs * 0.75),
  });
};

export const invalidatePresignedUrlCache = (keyOrUrl?: string): void => {
  if (!keyOrUrl) {
    presignedUrlCache.clear();
    return;
  }
  const cleanNeedle = extractBucketFromS3Url(keyOrUrl).key || keyOrUrl;
  for (const mapKey of Array.from(presignedUrlCache.keys())) {
    if (mapKey.includes(keyOrUrl) || (cleanNeedle && mapKey.includes(cleanNeedle))) {
      presignedUrlCache.delete(mapKey);
    }
  }
};
