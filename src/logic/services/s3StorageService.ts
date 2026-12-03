import { getS3EnvironmentConfig } from '../constants';
import { getSupabase } from '../libs/supabaseClient';
import { encryptS3SecretKey, decryptS3SecretKey } from './storageCryptoService';
import {
  STORAGE_LOCK_BYTES,
  buildQuotaInfoFromLedger,
  fetchStorageNodeLedger,
  updateStorageNodeQuotaLimit,
  dispatchStorageQuotaUpdated,
  recordStorageUsageDelta,
  reconcileStorageNodeSnapshot,
  persistActiveStorageNodeInDb,
  checkNodeUploadAllowance,
} from './storageQuotaService';
import {
  extractBucketFromS3Url,
  parseStorageNodeCell,
  encodeStorageNodeCell,
  extractStorageNodeUrl,
  getCachedPresignedUrl,
  setCachedPresignedUrl,
  invalidatePresignedUrlCache,
} from './storageManifestService';
import {
  ViewerKind,
  base64ToArrayBuffer,
  classifyViewerCandidate,
  detectBufferViewerKind,
} from '../utils/viewerSourceUtils';

export { parseStorageNodeCell, encodeStorageNodeCell, extractStorageNodeUrl };

export interface S3NodeConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface RegisteredStorageNode {
  id?: string;
  nodeId: string;
  label: string;
  provider: 'TIGRIS_S3' | 'B2_S3';
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string; // In-memory decrypted
  quotaLimitBytes: number; // Default 4.5 GB Decimal SI (4,500,000,000)
  usedBytes?: number;
  objectCount?: number;
  isLocked?: boolean;
  lastCalibratedAt?: string | null;
  isActive: boolean;
  notes?: string;
}

export interface StorageQuotaInfo {
  nodeId: string;
  label: string;
  usedBytes: number;
  limitBytes: number;
  remainingBytes: number;
  usedFormatted: string;
  limitFormatted: string;
  remainingFormatted: string;
  percentage: number;
  fileCount: number;
  isNearLimit: boolean;
  isFull: boolean;
  lastChecked: number;
}

export interface StorageUploadResult {
  fileId: string;
  storageNodeUrl: string;
  provider: 'TIGRIS_S3' | 'B2_S3' | 'LOCAL';
  publicOrPresignedUrl: string;
  status: 'success' | 'fallback' | 'error';
  nodeId?: string;
  sizeBytes?: number;
  error?: string;
}

const encoder = new TextEncoder();

const getStoredActiveNodeId = (): string => {
  try {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('xeenaps_active_storage_node') || 'node-01';
    }
  } catch {
    // fallback to default
  }
  return 'node-01';
};

// In-memory decrypted node registry cache & active node selection
const QUOTA_LOCAL_STORAGE_KEY = 'xeenaps_s3_quota_cache_v1';
const QUOTA_CACHE_TTL_MS = 600000; // 10 minutes persistent cache to protect Tigris Class A ListObjectsV2 quota

let memoryNodesCache: RegisteredStorageNode[] = [];
let activeNodeIdState: string = getStoredActiveNodeId();
let cachedQuotaInfo: Record<string, { data: StorageQuotaInfo; timestamp: number }> = (() => {
  try {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem(QUOTA_LOCAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  return {};
})();

const persistQuotaCache = (): void => {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(QUOTA_LOCAL_STORAGE_KEY, JSON.stringify(cachedQuotaInfo));
    }
  } catch {
    // ignore quota storage errors
  }
};

export const formatStorageBytes = (bytes: number): string => {
  if (bytes <= 0) return '0 B';
  const k = 1000; // Standar Desimal SI (Sama persis dengan Dashboard Tigris & Cloudflare)
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

const hmacSha256 = async (key: ArrayBuffer | Uint8Array, message: string): Promise<ArrayBuffer> => {
  const keyData: ArrayBuffer = key instanceof Uint8Array ? (key.buffer as ArrayBuffer) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
};

const getSignatureKey = async (
  secretKey: string,
  dateStamp: string,
  region: string,
  service: string = 's3'
): Promise<ArrayBuffer> => {
  const kDate = await hmacSha256(encoder.encode('AWS4' + secretKey), dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return await hmacSha256(kService, 'aws4_request');
};

/**
 * Helper to sign S3 REST API requests using AWS SigV4 via Web Crypto API
 * Properly supports Canonical Query String sorting for ListObjectsV2 queries
 */
export const signS3Request = async (
  method: string,
  url: string,
  config: S3NodeConfig,
  bodyBuffer?: ArrayBuffer | Uint8Array | null,
  contentType: string = 'application/octet-stream'
): Promise<Record<string, string>> => {
  try {
    const parsedUrl = new URL(url);
    const host = parsedUrl.host;
    const path = parsedUrl.pathname;
    
    // Canonical Query String handling
    const queryEntries = Array.from(parsedUrl.searchParams.entries()).sort(([a], [b]) => a.localeCompare(b));
    const canonicalQueryString = queryEntries
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]/g, '').split('.')[0] + 'Z';
    const dateStamp = amzDate.substring(0, 8);
    const region = config.region || 'auto';

    let payloadHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    if (bodyBuffer) {
      const bufferData: ArrayBuffer = bodyBuffer instanceof Uint8Array ? bodyBuffer.buffer as ArrayBuffer : bodyBuffer;
      const digest = await crypto.subtle.digest('SHA-256', bufferData);
      payloadHash = Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
    }

    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

    const canonicalRequest = [
      method.toUpperCase(),
      path,
      canonicalQueryString,
      canonicalHeaders,
      signedHeaders,
      payloadHash
    ].join('\n');

    const requestHashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(canonicalRequest));
    const requestHash = Array.from(new Uint8Array(requestHashBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      requestHash
    ].join('\n');

    const signingKey = await getSignatureKey(config.secretAccessKey, dateStamp, region, 's3');
    const signatureBuffer = await hmacSha256(signingKey, stringToSign);
    const signature = Array.from(new Uint8Array(signatureBuffer))
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    const authorizationHeader = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

    const headers: Record<string, string> = {
      'Host': host,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      'Authorization': authorizationHeader,
    };

    if (contentType && method.toUpperCase() === 'PUT') {
      headers['Content-Type'] = contentType;
    }

    return headers;
  } catch (err) {
    console.warn('[S3 Storage] SigV4 signing error:', err);
    return contentType ? { 'Content-Type': contentType } : {};
  }
};

/**
 * Returns Primary Node #1 from environment configuration
 */
export const getPrimaryS3Config = (): S3NodeConfig | null => {
  const env = getS3EnvironmentConfig();
  if (!env.endpoint || !env.bucket || !env.accessKeyId || !env.secretAccessKey) {
    return null;
  }
  return {
    endpoint: env.endpoint,
    region: env.region || 'auto',
    bucket: env.bucket,
    accessKeyId: env.accessKeyId,
    secretAccessKey: env.secretAccessKey,
  };
};

const isSameS3Config = (a?: S3NodeConfig | null, b?: S3NodeConfig | null): boolean => {
  if (!a || !b) return false;
  return (
    a.endpoint.trim().replace(/\/$/, '').toLowerCase() ===
      b.endpoint.trim().replace(/\/$/, '').toLowerCase() &&
    a.bucket.trim() === b.bucket.trim() &&
    a.accessKeyId.trim() === b.accessKeyId.trim()
  );
};

interface OrderedNodeCandidate {
  nodeId: string;
  label: string;
  config: S3NodeConfig;
  quotaLimitBytes: number;
  usedBytes?: number;
}

const getOrderedNodeCandidates = (): OrderedNodeCandidate[] => {
  const byId = new Map<string, OrderedNodeCandidate>();

  const primary = getPrimaryS3Config();
  if (primary) {
    byId.set('node-01', {
      nodeId: 'node-01',
      label: 'Tigris Node 1 (Primary .ENV)',
      config: primary,
      quotaLimitBytes: STORAGE_LOCK_BYTES,
    });
  }

  for (const node of memoryNodesCache) {
    if (!node.endpoint || !node.bucket || !node.accessKeyId || !node.secretAccessKey) {
      continue;
    }
    byId.set(node.nodeId, {
      nodeId: node.nodeId,
      label: node.label || node.nodeId,
      config: {
        endpoint: node.endpoint,
        region: node.region || 'auto',
        bucket: node.bucket,
        accessKeyId: node.accessKeyId,
        secretAccessKey: node.secretAccessKey,
      },
      quotaLimitBytes:
        node.quotaLimitBytes && node.quotaLimitBytes > 0
          ? node.quotaLimitBytes
          : STORAGE_LOCK_BYTES,
      usedBytes: node.usedBytes,
    });
  }

  const allNodes = Array.from(byId.values()).sort((a, b) =>
    a.nodeId.localeCompare(b.nodeId, undefined, { numeric: true, sensitivity: 'base' })
  );

  const activeIdx = allNodes.findIndex((n) => n.nodeId === activeNodeIdState);
  if (activeIdx > 0) {
    const [activeEntry] = allNodes.splice(activeIdx, 1);
    allNodes.unshift(activeEntry);
  }

  return allNodes;
};

/**
 * Returns active S3 configuration (Active expansion node or default primary #1)
 */
export const getActiveS3Config = (): S3NodeConfig | null => {
  if (activeNodeIdState !== 'node-01') {
    const foundNode = memoryNodesCache.find((n) => n.nodeId === activeNodeIdState);
    if (foundNode && foundNode.secretAccessKey) {
      return {
        endpoint: foundNode.endpoint,
        region: foundNode.region || 'auto',
        bucket: foundNode.bucket,
        accessKeyId: foundNode.accessKeyId,
        secretAccessKey: foundNode.secretAccessKey,
      };
    }
  }

  const primary = getPrimaryS3Config();
  if (primary) {
    return primary;
  }

  const firstConfigured = memoryNodesCache.find(
    (n) => Boolean(n.endpoint && n.bucket && n.accessKeyId && n.secretAccessKey)
  );
  if (firstConfigured) {
    return {
      endpoint: firstConfigured.endpoint,
      region: firstConfigured.region || 'auto',
      bucket: firstConfigured.bucket,
      accessKeyId: firstConfigured.accessKeyId,
      secretAccessKey: firstConfigured.secretAccessKey,
    };
  }

  console.warn('[S3 Storage] Kredensial Tigris S3 belum lengkap di .env. Menggunakan fallback mode.');
  return null;
};

export const setActiveStorageNodeId = (nodeId: string): void => {
  activeNodeIdState = nodeId;
  memoryNodesCache = memoryNodesCache.map((node) => ({
    ...node,
    isActive: node.nodeId === nodeId,
  }));
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem('xeenaps_active_storage_node', nodeId);
    }
  } catch {
    // ignore storage error
  }
  void persistActiveStorageNodeInDb(nodeId);
};

export const setActiveStorageNode = async (nodeId: string): Promise<boolean> => {
  activeNodeIdState = nodeId;
  memoryNodesCache = memoryNodesCache.map((node) => ({
    ...node,
    isActive: node.nodeId === nodeId,
  }));
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem('xeenaps_active_storage_node', nodeId);
    }
  } catch {
    // ignore storage error
  }
  return await persistActiveStorageNodeInDb(nodeId);
};

export const getActiveStorageNodeId = (): string => {
  return activeNodeIdState;
};

export interface StorageNodeTargetMeta {
  nodeId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
}

const isS3NodeConfigObject = (val: any): val is S3NodeConfig =>
  Boolean(
    val &&
      typeof val === 'object' &&
      typeof val.endpoint === 'string' &&
      typeof val.bucket === 'string' &&
      typeof val.accessKeyId === 'string' &&
      typeof val.secretAccessKey === 'string'
  );

export const getRegisteredNodeConfigById = (nodeId?: string | null): S3NodeConfig | null => {
  const cleanId = typeof nodeId === 'string' ? nodeId.trim() : '';
  if (!cleanId) return null;

  const matched = memoryNodesCache.find(
    (n) => n.nodeId === cleanId && Boolean(n.secretAccessKey)
  );
  if (matched) {
    return {
      endpoint: matched.endpoint,
      region: matched.region || 'auto',
      bucket: matched.bucket,
      accessKeyId: matched.accessKeyId,
      secretAccessKey: matched.secretAccessKey,
    };
  }

  if (cleanId === 'node-01') {
    return getPrimaryS3Config();
  }

  return null;
};

export const resolveNodeIdForConfig = (config?: S3NodeConfig | null): string => {
  if (!config) return activeNodeIdState || 'node-01';
  const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '').toLowerCase();
  const cleanBucket = config.bucket.trim();
  const cleanAccessKey = config.accessKeyId.trim();

  const exactCachedWithKey = memoryNodesCache.find(
    (node) =>
      node.bucket === cleanBucket &&
      node.endpoint.trim().replace(/\/$/, '').toLowerCase() === cleanEndpoint &&
      (!cleanAccessKey || node.accessKeyId === cleanAccessKey)
  );
  if (exactCachedWithKey) return exactCachedWithKey.nodeId;

  const primary = getPrimaryS3Config();
  if (
    primary &&
    primary.bucket === cleanBucket &&
    primary.endpoint.trim().replace(/\/$/, '').toLowerCase() === cleanEndpoint &&
    (!cleanAccessKey || primary.accessKeyId === cleanAccessKey)
  ) {
    return 'node-01';
  }

  const matched = memoryNodesCache.find(
    (node) =>
      node.bucket === cleanBucket &&
      node.endpoint.trim().replace(/\/$/, '').toLowerCase() === cleanEndpoint
  );
  if (matched) return matched.nodeId;

  if (
    primary &&
    primary.bucket === cleanBucket &&
    primary.endpoint.trim().replace(/\/$/, '').toLowerCase() === cleanEndpoint
  ) {
    return 'node-01';
  }

  const bucketOnlyMatch = memoryNodesCache.find((node) => node.bucket === cleanBucket);
  if (bucketOnlyMatch) return bucketOnlyMatch.nodeId;

  if (primary && primary.bucket === cleanBucket) return 'node-01';
  return cleanBucket || activeNodeIdState || 'node-01';
};

export const resolveNodeIdForFileOrUrl = (
  fileIdOrUrlOrMeta?: string | StorageNodeTargetMeta | null
): string | undefined => {
  if (!fileIdOrUrlOrMeta) {
    const cfg = getActiveS3Config();
    return cfg ? resolveNodeIdForConfig(cfg) : undefined;
  }
  if (typeof fileIdOrUrlOrMeta === 'string') {
    const parsedCell = parseStorageNodeCell(fileIdOrUrlOrMeta);
    if (parsedCell.nodeId) return parsedCell.nodeId;
    const cfg = resolveS3ConfigForFile(parsedCell.url || fileIdOrUrlOrMeta);
    return cfg ? resolveNodeIdForConfig(cfg) : undefined;
  }
  const parsedUrl = parseStorageNodeCell(fileIdOrUrlOrMeta.nodeUrl);
  if (fileIdOrUrlOrMeta.nodeId) return fileIdOrUrlOrMeta.nodeId;
  if (parsedUrl.nodeId) return parsedUrl.nodeId;
  const cfg = resolveS3ConfigForFile(parsedUrl.url || fileIdOrUrlOrMeta);
  return cfg ? resolveNodeIdForConfig(cfg) : undefined;
};

/**
 * Resolves appropriate S3 configuration by prioritizing explicit nodeId first (immune to
 * same-endpoint/same-bucket multi-account collisions), then matching endpoint+bucket/url.
 */
export const resolveS3ConfigForFile = (
  fileIdOrUrlOrMeta: string | StorageNodeTargetMeta | null | undefined
): S3NodeConfig | null => {
  if (!fileIdOrUrlOrMeta) return getActiveS3Config();

  let explicitNodeId = '';
  let rawHint = '';

  if (typeof fileIdOrUrlOrMeta === 'string') {
    const parsedCell = parseStorageNodeCell(fileIdOrUrlOrMeta);
    explicitNodeId = parsedCell.nodeId || '';
    rawHint = parsedCell.url || (parsedCell.rawFormat === 'json' ? '' : fileIdOrUrlOrMeta.trim());
  } else {
    const parsedCell = parseStorageNodeCell(fileIdOrUrlOrMeta.nodeUrl);
    explicitNodeId = (fileIdOrUrlOrMeta.nodeId || parsedCell.nodeId || '').trim();
    rawHint = parsedCell.url || '';
  }

  if (explicitNodeId) {
    const byId = getRegisteredNodeConfigById(explicitNodeId);
    if (byId) return byId;
  }

  if (!rawHint) return getActiveS3Config();
  const primary = getPrimaryS3Config();

  let targetBucket = '';
  let targetOrigin = '';

  if (/^https?:\/\//i.test(rawHint)) {
    const parsed = extractBucketFromS3Url(rawHint);
    targetBucket = parsed.bucket || '';
    targetOrigin = (parsed.endpoint || '').replace(/\/$/, '').toLowerCase();
  } else {
    const segments = rawHint.split('/').filter(Boolean);
    if (segments.length >= 2) {
      targetBucket = segments[0];
    }
  }

  if (targetBucket) {
    // 1. Exact endpoint + bucket match in expansion cache / primary
    if (targetOrigin) {
      const exactCached = memoryNodesCache.find(
        (n) =>
          n.bucket === targetBucket &&
          n.endpoint.trim().replace(/\/$/, '').toLowerCase() === targetOrigin &&
          n.secretAccessKey
      );
      if (exactCached) {
        return {
          endpoint: exactCached.endpoint,
          region: exactCached.region || 'auto',
          bucket: exactCached.bucket,
          accessKeyId: exactCached.accessKeyId,
          secretAccessKey: exactCached.secretAccessKey,
        };
      }
      if (
        primary &&
        primary.bucket === targetBucket &&
        primary.endpoint.trim().replace(/\/$/, '').toLowerCase() === targetOrigin
      ) {
        return primary;
      }
    }

    // 2. Exact bucket name match
    const bucketCached = memoryNodesCache.find(
      (n) => n.bucket === targetBucket && n.secretAccessKey
    );
    if (bucketCached) {
      return {
        endpoint: bucketCached.endpoint,
        region: bucketCached.region || 'auto',
        bucket: bucketCached.bucket,
        accessKeyId: bucketCached.accessKeyId,
        secretAccessKey: bucketCached.secretAccessKey,
      };
    }

    if (primary && primary.bucket === targetBucket) {
      return primary;
    }
  }

  return getActiveS3Config();
};

export const resolvePresignedAssetUrl = async (
  fileIdOrKey: string,
  nodeUrl?: string,
  expiresInSeconds: number = 3600,
  nodeIdHint?: string
): Promise<string> => {
  const cleanKey = String(fileIdOrKey || '').trim();
  if (!cleanKey) return '';

  await ensureStorageNodesHydrated().catch(() => {});

  const parsedCell = parseStorageNodeCell(nodeUrl);
  const effectiveNodeId = (nodeIdHint || parsedCell.nodeId || '').trim() || undefined;
  const unwrappedNodeUrl = parsedCell.url || undefined;

  if (/^https?:\/\//i.test(cleanKey) && !unwrappedNodeUrl && !effectiveNodeId) {
    const matchedCfg = resolveS3ConfigForFile(cleanKey);
    if (matchedCfg) {
      return await createPresignedGetUrl(cleanKey, expiresInSeconds, matchedCfg);
    }
    return cleanKey;
  }

  const targetConfig =
    (effectiveNodeId ? getRegisteredNodeConfigById(effectiveNodeId) : null) ||
    (unwrappedNodeUrl ? resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: unwrappedNodeUrl }) : null) ||
    resolveS3ConfigForFile(cleanKey) ||
    getActiveS3Config();

  if (!targetConfig) return cleanKey;
  return await createPresignedGetUrl(cleanKey, expiresInSeconds, targetConfig);
};

let inFlightNodeHydration: Promise<RegisteredStorageNode[]> | null = null;

/**
 * Ensures secondary/expansion S3 nodes from Supabase are hydrated into memoryNodesCache
 * once per session so uploads and presigned URLs work seamlessly outside Storage Settings.
 */
export const ensureStorageNodesHydrated = async (): Promise<void> => {
  if (memoryNodesCache.length > 0) return;
  if (!inFlightNodeHydration) {
    inFlightNodeHydration = fetchRegisteredStorageNodes().finally(() => {
      inFlightNodeHydration = null;
    });
  }
  await inFlightNodeHydration.catch(() => []);
};

const seedQuotaCacheFromNode = (node: RegisteredStorageNode): void => {
  if (node.usedBytes === undefined && node.objectCount === undefined) return;
  const cacheKey = `${node.endpoint.replace(/\/$/, '')}_${node.bucket}`;
  if (cachedQuotaInfo[cacheKey] && Date.now() - cachedQuotaInfo[cacheKey].timestamp < QUOTA_CACHE_TTL_MS) {
    return;
  }
  const quotaData = buildQuotaInfoFromLedger({
    nodeId: node.nodeId,
    label: node.label || node.bucket,
    usedBytes: node.usedBytes || 0,
    limitBytes: node.quotaLimitBytes || STORAGE_LOCK_BYTES,
    fileCount: node.objectCount || 0,
    isLocked: node.isLocked,
    lastChecked: node.lastCalibratedAt ? Date.parse(node.lastCalibratedAt) || Date.now() : Date.now(),
  });
  cachedQuotaInfo[cacheKey] = {
    data: quotaData,
    timestamp: Date.now(),
  };
  persistQuotaCache();
};

/**
 * Fetches registered storage nodes from Supabase and decrypts secret keys in memory
 */
export const fetchRegisteredStorageNodes = async (
  masterPassword?: string
): Promise<RegisteredStorageNode[]> => {
  const client = getSupabase();
  const primary = getPrimaryS3Config();

  const result: RegisteredStorageNode[] = [];

  // Always include Node #1 from .env
  let primaryNodeEntry: RegisteredStorageNode | null = null;
  if (primary) {
    primaryNodeEntry = {
      nodeId: 'node-01',
      label: 'Tigris Node 1 (Primary .ENV)',
      provider: 'TIGRIS_S3',
      endpoint: primary.endpoint,
      bucket: primary.bucket,
      region: primary.region,
      accessKeyId: primary.accessKeyId,
      secretAccessKey: primary.secretAccessKey,
      quotaLimitBytes: STORAGE_LOCK_BYTES, // 4.5 GB Desimal SI
      isActive: activeNodeIdState === 'node-01',
      notes: 'Storage node utama yang terkonfigurasi di environment.',
    };
    result.push(primaryNodeEntry);
  }

  if (!client) {
    memoryNodesCache = result;
    return result;
  }

  try {
    const { data, error } = await client
      .from('storage_nodes')
      .select('*')
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('[Storage Multi-Node] Could not read storage_nodes table:', error.message);
      memoryNodesCache = result;
      return result;
    }

    if (data && data.length > 0) {
      // Sync active node from DB row if explicitly marked active in database
      const dbActiveRow = data.find((row: any) => row.is_active === true);
      if (dbActiveRow?.node_id) {
        activeNodeIdState = dbActiveRow.node_id;
        try {
          if (typeof window !== 'undefined') {
            localStorage.setItem('xeenaps_active_storage_node', dbActiveRow.node_id);
          }
        } catch {
          // ignore
        }
      }

      for (const row of data) {
        const rawLimit = Number(row.quota_limit_bytes);
        const standardizedLimit =
          rawLimit > 0 && rawLimit !== 4831838208 ? rawLimit : STORAGE_LOCK_BYTES;
        const usedBytes = Math.max(0, Number(row.used_bytes) || 0);
        const objectCount = Math.max(0, Number(row.object_count) || 0);
        const isLocked = Boolean(row.is_locked) || usedBytes >= standardizedLimit;

        if (row.node_id === 'node-01') {
          // Merge DB quota ledger onto .env-backed node-01 without duplicating the card
          if (primaryNodeEntry) {
            primaryNodeEntry.id = row.id;
            primaryNodeEntry.quotaLimitBytes = standardizedLimit;
            primaryNodeEntry.usedBytes = usedBytes;
            primaryNodeEntry.objectCount = objectCount;
            primaryNodeEntry.isLocked = isLocked;
            primaryNodeEntry.lastCalibratedAt = row.last_calibrated_at || null;
            primaryNodeEntry.isActive = activeNodeIdState === 'node-01';
            seedQuotaCacheFromNode(primaryNodeEntry);
          }
          continue;
        }

        let decryptedSecret = '';
        try {
          decryptedSecret = await decryptS3SecretKey(row.encrypted_secret_key, row.iv, masterPassword);
        } catch {
          decryptedSecret = '';
        }

        const nodeEntry: RegisteredStorageNode = {
          id: row.id,
          nodeId: row.node_id,
          label: row.label,
          provider: row.provider || 'TIGRIS_S3',
          endpoint: row.endpoint,
          bucket: row.bucket,
          region: row.region || 'auto',
          accessKeyId: row.access_key_id,
          secretAccessKey: decryptedSecret,
          quotaLimitBytes: standardizedLimit,
          usedBytes,
          objectCount,
          isLocked,
          lastCalibratedAt: row.last_calibrated_at || null,
          isActive: activeNodeIdState === row.node_id,
          notes: row.notes,
        };
        result.push(nodeEntry);
        seedQuotaCacheFromNode(nodeEntry);
      }

      if (primaryNodeEntry) {
        primaryNodeEntry.isActive = activeNodeIdState === 'node-01';
      }
    }

    memoryNodesCache = result;
    return result;
  } catch (err) {
    console.error('[Storage Multi-Node] Error fetching storage nodes:', err);
    memoryNodesCache = result;
    return result;
  }
};

/**
 * Saves or updates a secondary storage node with client-side encrypted credentials to Supabase.
 * Preserves existing is_active / quota ledger values when editing an existing node.
 */
export const saveStorageNodeToSupabase = async (
  nodeData: {
    nodeId: string;
    label: string;
    provider: 'TIGRIS_S3' | 'B2_S3';
    endpoint: string;
    bucket: string;
    region?: string;
    accessKeyId: string;
    secretAccessKey: string;
    quotaLimitBytes?: number;
    notes?: string;
  },
  masterPassword?: string
): Promise<{ success: boolean; error?: string }> => {
  const client = getSupabase();
  if (!client) return { success: false, error: 'Database Supabase belum terhubung.' };

  try {
    const { ciphertext, iv } = await encryptS3SecretKey(nodeData.secretAccessKey, masterPassword);
    const existing = memoryNodesCache.find((n) => n.nodeId === nodeData.nodeId);
    const effectiveLimit =
      nodeData.quotaLimitBytes && nodeData.quotaLimitBytes >= 1_000_000
        ? Math.trunc(nodeData.quotaLimitBytes)
        : existing?.quotaLimitBytes || STORAGE_LOCK_BYTES;

    const { error } = await client.from('storage_nodes').upsert(
      [
        {
          node_id: nodeData.nodeId,
          label: nodeData.label,
          provider: nodeData.provider,
          endpoint: nodeData.endpoint.trim().replace(/\/$/, ''),
          bucket: nodeData.bucket.trim(),
          region: nodeData.region?.trim() || 'auto',
          access_key_id: nodeData.accessKeyId.trim(),
          encrypted_secret_key: ciphertext,
          iv: iv,
          quota_limit_bytes: effectiveLimit,
          is_active: existing ? existing.isActive : false,
          notes: nodeData.notes || '',
          updated_at: new Date().toISOString(),
          updated_datetime: new Date().toISOString(),
        },
      ],
      { onConflict: 'node_id' }
    );

    if (error) {
      return { success: false, error: error.message };
    }

    await fetchRegisteredStorageNodes(masterPassword);
    dispatchStorageQuotaUpdated();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
};

/**
 * Updates configurable upper quota limit (bytes) for any node (node-01 or secondary)
 */
export const updateNodeQuotaLimitInService = async (
  nodeId: string,
  limitBytes: number
): Promise<{ success: boolean; quotaInfo?: StorageQuotaInfo; error?: string }> => {
  const cleanLimit = Math.max(1_000_000, Math.trunc(Number(limitBytes) || STORAGE_LOCK_BYTES));
  const row = await updateStorageNodeQuotaLimit(nodeId, cleanLimit);
  if (!row) {
    return { success: false, error: 'Failed to update storage limit in database.' };
  }

  let matchedNode = memoryNodesCache.find((n) => n.nodeId === nodeId);
  if (!matchedNode && nodeId === 'node-01') {
    const primary = getPrimaryS3Config();
    if (primary) {
      matchedNode = {
        nodeId: 'node-01',
        label: 'Tigris Node 1 (Primary .ENV)',
        provider: 'TIGRIS_S3',
        endpoint: primary.endpoint,
        bucket: primary.bucket,
        region: primary.region,
        accessKeyId: primary.accessKeyId,
        secretAccessKey: primary.secretAccessKey,
        quotaLimitBytes: row.quotaLimitBytes,
        usedBytes: row.usedBytes,
        objectCount: row.objectCount,
        isLocked: row.isLocked,
        isActive: activeNodeIdState === 'node-01',
      };
    }
  }

  const updatedQuota = buildQuotaInfoFromLedger({
    nodeId,
    label: matchedNode?.label || nodeId,
    usedBytes: row.usedBytes,
    limitBytes: row.quotaLimitBytes,
    fileCount: row.objectCount,
    isLocked: row.isLocked,
  });

  if (matchedNode) {
    const cacheKey = `${matchedNode.endpoint.trim().replace(/\/$/, '')}_${matchedNode.bucket}`;
    cachedQuotaInfo[cacheKey] = {
      data: updatedQuota,
      timestamp: Date.now(),
    };
    persistQuotaCache();
  }

  memoryNodesCache = memoryNodesCache.map((n) =>
    n.nodeId === nodeId
      ? {
          ...n,
          quotaLimitBytes: row.quotaLimitBytes,
          usedBytes: row.usedBytes,
          objectCount: row.objectCount,
          isLocked: row.isLocked,
        }
      : n
  );

  dispatchStorageQuotaUpdated();
  return { success: true, quotaInfo: updatedQuota };
};

/**
 * Deletes an expansion storage node from Supabase
 */
export const deleteStorageNodeFromSupabase = async (
  nodeId: string,
  masterPassword?: string
): Promise<boolean> => {
  const client = getSupabase();
  if (!client) return false;

  try {
    const { error } = await client.from('storage_nodes').delete().eq('node_id', nodeId);
    if (!error) {
      if (activeNodeIdState === nodeId) {
        await setActiveStorageNode('node-01');
      }
      await fetchRegisteredStorageNodes(masterPassword);
      dispatchStorageQuotaUpdated();
      return true;
    }
    return false;
  } catch {
    return false;
  }
};

const scanBucketPhysicalUsage = async (
  config: S3NodeConfig
): Promise<{ totalBytes: number; fileCount: number }> => {
  const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
  let totalBytes = 0;
  let fileCount = 0;
  let continuationToken: string | null = null;
  let isTruncated = true;
  let pageCount = 0;

  // Physical calibration guard: max 50 pages (50,000 objects) per manual audit run
  while (isTruncated && pageCount < 50) {
    pageCount++;
    let queryUrl = `${cleanEndpoint}/${config.bucket}?list-type=2`;
    if (continuationToken) {
      queryUrl += `&continuation-token=${encodeURIComponent(continuationToken)}`;
    }

    const authHeaders = await signS3Request('GET', queryUrl, config, null);
    const res = await fetch(queryUrl, {
      method: 'GET',
      headers: authHeaders,
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Failed to inspect bucket ${config.bucket}`);
    }

    const xmlText = await res.text();
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xmlText, 'text/xml');

    const errorEl = xmlDoc.querySelector('Error');
    if (errorEl) {
      const errorMsg = errorEl.querySelector('Message')?.textContent || 'S3 Inspection Error';
      throw new Error(errorMsg);
    }

    const contents = xmlDoc.querySelectorAll('Contents');
    contents.forEach((item) => {
      const sizeNode = item.querySelector('Size');
      if (sizeNode && sizeNode.textContent) {
        const sizeVal = parseInt(sizeNode.textContent, 10);
        if (!isNaN(sizeVal)) {
          totalBytes += sizeVal;
          fileCount++;
        }
      }
    });

    const isTruncatedNode = xmlDoc.querySelector('IsTruncated');
    isTruncated = isTruncatedNode?.textContent?.toLowerCase() === 'true';

    if (isTruncated) {
      const nextTokenNode = xmlDoc.querySelector('NextContinuationToken');
      continuationToken = nextTokenNode?.textContent || null;
      if (!continuationToken) break;
    }
  }

  return { totalBytes, fileCount };
};

export interface CalibrateAllNodesResult {
  totalNodes: number;
  calibratedCount: number;
  failedNodes: string[];
  nodes: RegisteredStorageNode[];
}

/**
 * Performs a real physical S3 ListObjectsV2 audit across every registered node
 * and updates used_bytes, object_count, and lock state in Supabase storage_nodes.
 */
export const calibrateAllStorageNodes = async (
  onProgress?: (current: number, total: number, nodeLabel: string) => void
): Promise<CalibrateAllNodesResult> => {
  const nodes = await fetchRegisteredStorageNodes();
  if (nodes.length === 0) {
    return {
      totalNodes: 0,
      calibratedCount: 0,
      failedNodes: [],
      nodes: [],
    };
  }

  let calibratedCount = 0;
  const failedNodes: string[] = [];
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const updatedNodes: RegisteredStorageNode[] = [];

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx];
    const nodeDisplayLabel = node.label || node.bucket || node.nodeId;
    onProgress?.(idx + 1, nodes.length, nodeDisplayLabel);

    const config: S3NodeConfig = {
      endpoint: node.endpoint,
      bucket: node.bucket,
      region: node.region || 'auto',
      accessKeyId: node.accessKeyId,
      secretAccessKey: node.secretAccessKey,
    };

    if (!config.endpoint || !config.bucket || !config.accessKeyId || !config.secretAccessKey) {
      failedNodes.push(node.label || node.nodeId);
      updatedNodes.push(node);
      continue;
    }

    try {
      const { totalBytes, fileCount } = await scanBucketPhysicalUsage(config);
      const dbLedger = await reconcileStorageNodeSnapshot(node.nodeId, totalBytes, fileCount);
      const effectiveLimitBytes =
        dbLedger?.quotaLimitBytes || node.quotaLimitBytes || STORAGE_LOCK_BYTES;

      const quotaResult = buildQuotaInfoFromLedger({
        nodeId: node.nodeId,
        label: node.label || config.bucket,
        usedBytes: totalBytes,
        limitBytes: effectiveLimitBytes,
        fileCount,
        isLocked: dbLedger?.isLocked ?? totalBytes >= effectiveLimitBytes,
        lastChecked: now,
      });

      const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
      const cacheKey = `${cleanEndpoint}_${config.bucket}`;
      cachedQuotaInfo[cacheKey] = {
        data: quotaResult,
        timestamp: now,
      };

      updatedNodes.push({
        ...node,
        quotaLimitBytes: effectiveLimitBytes,
        usedBytes: totalBytes,
        objectCount: fileCount,
        isLocked: quotaResult.isFull,
        lastCalibratedAt: nowIso,
      });
      calibratedCount++;
    } catch {
      failedNodes.push(node.label || node.nodeId);
      updatedNodes.push(node);
    }
  }

  memoryNodesCache = updatedNodes;
  persistQuotaCache();
  dispatchStorageQuotaUpdated();

  return {
    totalNodes: nodes.length,
    calibratedCount,
    failedNodes,
    nodes: updatedNodes,
  };
};

/**
 * Hybrid Quota Inspection (Database Ledger First, Manual Physical Audit on forceRefresh=true):
 * - Default (`forceRefresh=false`): reads self-managed ledger from Supabase (`0` Tigris Class A requests).
 * - Manual Physical Audit (`forceRefresh=true`): scans `ListObjectsV2` (max 50 pages / 50k objects)
 *   and recalibrates DB ledger via `reconcile_storage_node_usage`.
 */
export const getTigrisStorageQuota = async (
  customConfig?: S3NodeConfig | null,
  forceRefresh: boolean = false
): Promise<StorageQuotaInfo> => {
  const config = customConfig || getActiveS3Config();
  const resolvedNodeId = config ? resolveNodeIdForConfig(config) : 'none';
  const memNodeInitial = memoryNodesCache.find((n) => n.nodeId === resolvedNodeId);
  const defaultLimitBytes = memNodeInitial?.quotaLimitBytes || STORAGE_LOCK_BYTES;

  if (!config) {
    return buildQuotaInfoFromLedger({
      nodeId: 'none',
      label: 'Node Tidak Terkonfigurasi',
      usedBytes: 0,
      limitBytes: defaultLimitBytes,
      fileCount: 0,
      lastChecked: Date.now(),
    });
  }

  const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
  const cacheKey = `${cleanEndpoint}_${config.bucket}`;
  const nodeId = resolvedNodeId;
  const now = Date.now();
  const limitBytes = defaultLimitBytes;

  if (!forceRefresh) {
    const memoryNode = memoryNodesCache.find((n) => n.nodeId === nodeId);
    const dbLedger = await fetchStorageNodeLedger(nodeId);
    if (dbLedger) {
      const ledgerQuota = buildQuotaInfoFromLedger({
        nodeId,
        label: memoryNode?.label || config.bucket,
        usedBytes: dbLedger.usedBytes,
        limitBytes: dbLedger.quotaLimitBytes || limitBytes,
        fileCount: dbLedger.objectCount,
        isLocked: dbLedger.isLocked,
        lastChecked: dbLedger.lastCalibratedAt
          ? Date.parse(dbLedger.lastCalibratedAt) || now
          : now,
      });
      cachedQuotaInfo[cacheKey] = {
        data: ledgerQuota,
        timestamp: now,
      };
      persistQuotaCache();
      return ledgerQuota;
    }

    if (cachedQuotaInfo[cacheKey]?.data) {
      const cached = cachedQuotaInfo[cacheKey].data;
      return buildQuotaInfoFromLedger({
        nodeId,
        label: memoryNode?.label || cached.label || config.bucket,
        usedBytes: cached.usedBytes,
        limitBytes: cached.limitBytes || limitBytes,
        fileCount: cached.fileCount,
        isLocked: cached.isFull,
        lastChecked: cached.lastChecked || now,
      });
    }

    return buildQuotaInfoFromLedger({
      nodeId,
      label: memoryNode?.label || config.bucket,
      usedBytes: memoryNode?.usedBytes || 0,
      limitBytes: memoryNode?.quotaLimitBytes || limitBytes,
      fileCount: memoryNode?.objectCount || 0,
      isLocked: memoryNode?.isLocked,
      lastChecked: now,
    });
  }

  try {
    const { totalBytes, fileCount } = await scanBucketPhysicalUsage(config);

    const memoryNode = memoryNodesCache.find((n) => n.nodeId === nodeId);
    const dbLedger = await reconcileStorageNodeSnapshot(nodeId, totalBytes, fileCount);
    const effectiveLimitBytes =
      dbLedger?.quotaLimitBytes || memoryNode?.quotaLimitBytes || limitBytes;

    const quotaResult = buildQuotaInfoFromLedger({
      nodeId,
      label: memoryNode?.label || config.bucket,
      usedBytes: totalBytes,
      limitBytes: effectiveLimitBytes,
      fileCount,
      isLocked: dbLedger?.isLocked ?? totalBytes >= effectiveLimitBytes,
      lastChecked: now,
    });

    cachedQuotaInfo[cacheKey] = {
      data: quotaResult,
      timestamp: now,
    };
    persistQuotaCache();

    memoryNodesCache = memoryNodesCache.map((n) =>
      n.nodeId === nodeId
        ? {
            ...n,
            quotaLimitBytes: effectiveLimitBytes,
            usedBytes: totalBytes,
            objectCount: fileCount,
            isLocked: quotaResult.isFull,
            lastCalibratedAt: new Date(now).toISOString(),
          }
        : n
    );
    dispatchStorageQuotaUpdated();

    return quotaResult;
  } catch (error: any) {
    console.warn('[Tigris Quota] Error calculating quota directly from S3:', error);
    const fallbackCached = cachedQuotaInfo[cacheKey]?.data;
    if (fallbackCached) {
      return fallbackCached;
    }
    return {
      nodeId,
      label: config.bucket,
      usedBytes: 0,
      limitBytes,
      remainingBytes: limitBytes,
      usedFormatted: '0 B (Tidak terjangkau)',
      limitFormatted: formatStorageBytes(limitBytes),
      remainingFormatted: formatStorageBytes(limitBytes),
      percentage: 0,
      fileCount: 0,
      isNearLimit: false,
      isFull: false,
      lastChecked: now,
    };
  }
};

/**
 * Smart multi-node pre-upload capacity check.
 * Checks the active node first, then scans sequential expansion nodes to verify
 * whether ANY configured storage node has remaining space under its Setting limit.
 */
export const checkMultiNodeUploadCapacity = async (
  incomingBytes: number = 0
): Promise<{
  ok: boolean;
  reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED';
  targetNodeId?: string;
  message?: string;
}> => {
  await ensureStorageNodesHydrated().catch(() => {});
  const candidates = getOrderedNodeCandidates();
  if (candidates.length === 0) {
    return {
      ok: false,
      reason: 'NO_CONFIG',
      message: 'Kredensial S3 storage belum dikonfigurasi.',
    };
  }

  let lastReason = '';
  for (const candidate of candidates) {
    const cleanEndpoint = candidate.config.endpoint.trim().replace(/\/$/, '');
    const cacheKey = `${cleanEndpoint}_${candidate.config.bucket}`;
    const cachedUsed = cachedQuotaInfo[cacheKey]?.data?.usedBytes ?? candidate.usedBytes;
    const fallbackLimitBytes =
      candidate.quotaLimitBytes ||
      cachedQuotaInfo[cacheKey]?.data?.limitBytes ||
      STORAGE_LOCK_BYTES;

    const allowance = await checkNodeUploadAllowance(
      candidate.nodeId,
      incomingBytes,
      cachedUsed,
      fallbackLimitBytes
    );

    if (allowance.allowed) {
      return {
        ok: true,
        targetNodeId: candidate.nodeId,
      };
    }
    if (allowance.reason) {
      lastReason = allowance.reason;
    }
  }

  return {
    ok: false,
    reason: 'QUOTA_EXCEEDED',
    message:
      lastReason ||
      'Seluruh node penyimpanan telah mencapai batas limit kapasitas. Tambahkan node baru atau naikkan limit di Settings.',
  };
};

/**
 * Direct Client-Side S3 Upload using Direct HTTP REST API with SigV4.
 * Automatically routes to the active node first, then sequentially fails over
 * across remaining registered nodes if the active node reaches its configured limit
 * or lacks space for the incoming file.
 */
export const uploadFileToS3Node = async (
  file: File,
  customNodeConfig?: S3NodeConfig | null,
  onProgress?: (percent: number) => void
): Promise<StorageUploadResult> => {
  await ensureStorageNodesHydrated().catch(() => {});

  const currentActiveConfig = getActiveS3Config();
  const allowSmartFailover =
    !customNodeConfig || isSameS3Config(customNodeConfig, currentActiveConfig);

  let config: S3NodeConfig | null = null;
  let nodeId = 'node-01';
  let cacheKey = '';
  let allowance: Awaited<ReturnType<typeof checkNodeUploadAllowance>> | null = null;

  if (allowSmartFailover) {
    const candidates = getOrderedNodeCandidates();
    if (candidates.length === 0) {
      const fallbackId = `local_file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const objectUrl = URL.createObjectURL(file);
      if (onProgress) onProgress(100);
      return {
        fileId: fallbackId,
        storageNodeUrl: 'local://fallback',
        provider: 'LOCAL',
        publicOrPresignedUrl: objectUrl,
        status: 'fallback',
        error: 'S3 storage credentials are not configured.',
      };
    }

    let firstFailureReason = '';
    let firstCheckedNodeId = candidates[0].nodeId;
    let firstNodeLockedOrExhausted = false;

    for (let idx = 0; idx < candidates.length; idx++) {
      const candidate = candidates[idx];
      const candidateEndpoint = candidate.config.endpoint.trim().replace(/\/$/, '');
      const candidateCacheKey = `${candidateEndpoint}_${candidate.config.bucket}`;
      const cachedUsed = cachedQuotaInfo[candidateCacheKey]?.data?.usedBytes ?? candidate.usedBytes;
      const fallbackLimitBytes =
        candidate.quotaLimitBytes ||
        cachedQuotaInfo[candidateCacheKey]?.data?.limitBytes ||
        STORAGE_LOCK_BYTES;

      const candidateAllowance = await checkNodeUploadAllowance(
        candidate.nodeId,
        file.size,
        cachedUsed,
        fallbackLimitBytes
      );

      if (idx === 0) {
        firstCheckedNodeId = candidate.nodeId;
        firstFailureReason = candidateAllowance.reason || '';
        const remainingBytes = Math.max(0, candidateAllowance.limitBytes - candidateAllowance.usedBytes);
        firstNodeLockedOrExhausted = candidateAllowance.isLocked || remainingBytes < 100_000;
      }

      if (candidateAllowance.allowed) {
        config = candidate.config;
        nodeId = candidate.nodeId;
        cacheKey = candidateCacheKey;
        allowance = candidateAllowance;

        // Auto-promote failover node to Aktif when previous active node hit its configured lock/limit
        if (idx > 0 && firstNodeLockedOrExhausted && candidate.nodeId !== activeNodeIdState) {
          await setActiveStorageNode(candidate.nodeId).catch(() => false);
          dispatchStorageQuotaUpdated();
        }
        break;
      }
    }

    if (!config || !allowance) {
      return {
        fileId: '',
        storageNodeUrl: '',
        provider: 'LOCAL',
        publicOrPresignedUrl: '',
        status: 'error',
        nodeId: firstCheckedNodeId,
        error:
          candidates.length > 1
            ? 'Semua node penyimpanan telah mencapai batas limit atau sisa ruang tidak mencukupi. Tambahkan node baru atau naikkan limit di Settings.'
            : firstFailureReason || 'Kapasitas node penyimpanan telah mencapai batas limit yang ditentukan.',
      };
    }
  } else {
    config = customNodeConfig!;
    nodeId = resolveNodeIdForConfig(config);
    const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
    cacheKey = `${cleanEndpoint}_${config.bucket}`;
    const cachedUsed = cachedQuotaInfo[cacheKey]?.data?.usedBytes;
    const memoryNode = memoryNodesCache.find((n) => n.nodeId === nodeId);
    const fallbackLimitBytes =
      memoryNode?.quotaLimitBytes ||
      cachedQuotaInfo[cacheKey]?.data?.limitBytes ||
      STORAGE_LOCK_BYTES;

    allowance = await checkNodeUploadAllowance(
      nodeId,
      file.size,
      cachedUsed,
      fallbackLimitBytes
    );
    if (!allowance.allowed) {
      return {
        fileId: '',
        storageNodeUrl: '',
        provider: 'LOCAL',
        publicOrPresignedUrl: '',
        status: 'error',
        nodeId,
        error:
          allowance.reason ||
          `Storage node (${nodeId}) telah mencapai batas limit ${formatStorageBytes(allowance.limitBytes)}.`,
      };
    }
  }

  const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');

  try {
    const trimmedName = file.name.trim();
    const lastDot = trimmedName.lastIndexOf('.');
    const fileExtension =
      lastDot > 0 && lastDot < trimmedName.length - 1
        ? trimmedName.slice(lastDot + 1).toLowerCase()
        : 'bin';
    const rawBase = file.name
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .replace(/^xeenaps_/i, '')
      .slice(0, 28);
    const cleanPrefix = rawBase ? `${rawBase}_` : '';
    const fileId = `xeenaps_${cleanPrefix}${Date.now()}_${Math.random().toString(36).substring(2, 8)}.${fileExtension}`;
    const uploadUrl = `${cleanEndpoint}/${config.bucket}/${fileId}`;

    if (onProgress) onProgress(20);

    const fileBuffer = await file.arrayBuffer();
    const contentType = file.type || 'application/octet-stream';
    const authHeaders = await signS3Request('PUT', uploadUrl, config, fileBuffer, contentType);

    // Direct HTTP Upload to S3 Endpoint with SigV4
    const response = await fetch(uploadUrl, {
      method: 'PUT',
      headers: authHeaders,
      body: fileBuffer,
    });

    if (onProgress) onProgress(100);

    const providerName = config.endpoint.includes('tigris') || config.accessKeyId.startsWith('tid_') ? 'TIGRIS_S3' : 'B2_S3';

    if (!response.ok) {
      const errBody = await response.text().catch(() => '');
      const errMsg = `S3 upload failed (HTTP ${response.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''})`;
      console.warn(`[S3 Direct Upload] ${errMsg}.`);
      return {
        fileId,
        storageNodeUrl: uploadUrl,
        provider: providerName,
        publicOrPresignedUrl: URL.createObjectURL(file),
        status: 'fallback',
        nodeId,
        error: errMsg,
      };
    }

    const applyLocalQuotaSnapshot = async (
      deltaBytes: number,
      deltaObjects: number,
      fallbackUsed: number = 0
    ) => {
      const dbLedger = await recordStorageUsageDelta(nodeId, deltaBytes, deltaObjects);
      const prevCached = cachedQuotaInfo[cacheKey]?.data;
      const nextUsed = dbLedger
        ? dbLedger.usedBytes
        : Math.max(0, (prevCached?.usedBytes ?? fallbackUsed) + deltaBytes);
      const nextCount = dbLedger
        ? dbLedger.objectCount
        : Math.max(0, (prevCached?.fileCount ?? 0) + deltaObjects);
      const updatedQuota = buildQuotaInfoFromLedger({
        nodeId,
        label: prevCached?.label || config.bucket,
        usedBytes: nextUsed,
        limitBytes: dbLedger?.quotaLimitBytes || prevCached?.limitBytes || STORAGE_LOCK_BYTES,
        fileCount: nextCount,
        isLocked: dbLedger?.isLocked,
      });
      cachedQuotaInfo[cacheKey] = {
        data: updatedQuota,
        timestamp: Date.now(),
      };
      persistQuotaCache();

      memoryNodesCache = memoryNodesCache.map((n) =>
        n.nodeId === nodeId
          ? {
              ...n,
              usedBytes: updatedQuota.usedBytes,
              objectCount: updatedQuota.fileCount,
              isLocked: updatedQuota.isFull,
            }
          : n
      );
      dispatchStorageQuotaUpdated();
    };

    // Update DB ledger (+file.size, +1) and local quota cache immediately
    await applyLocalQuotaSnapshot(file.size, 1, allowance.usedBytes);

    let presignedUrl = uploadUrl;
    try {
      presignedUrl = await createPresignedGetUrl(fileId, 3600, config);
    } catch {
      presignedUrl = uploadUrl;
    }

    return {
      fileId,
      storageNodeUrl: uploadUrl,
      provider: providerName,
      publicOrPresignedUrl: presignedUrl,
      status: 'success',
      nodeId,
      sizeBytes: file.size,
    };
  } catch (error: any) {
    console.error('[S3 Storage] Error uploading file to S3 node:', error);
    return {
      fileId: `err_${Date.now()}`,
      storageNodeUrl: '',
      provider: 'LOCAL',
      publicOrPresignedUrl: URL.createObjectURL(file),
      status: 'fallback',
      nodeId,
      error: error?.message || 'Network or CORS error uploading to S3 storage.',
    };
  }
};

const resolveConfigFromCustomOrMeta = (
  fileIdOrKey: string,
  customConfigOrMeta?: S3NodeConfig | StorageNodeTargetMeta | string | null,
  nodeIdHint?: string
): { config: S3NodeConfig | null; nodeId?: string; sizeBytes?: number; unwrappedNodeUrl?: string } => {
  if (isS3NodeConfigObject(customConfigOrMeta)) {
    return {
      config: customConfigOrMeta,
      nodeId: nodeIdHint || resolveNodeIdForConfig(customConfigOrMeta),
    };
  }

  let metaNodeId = nodeIdHint || '';
  let metaUrl = '';
  let metaSize: number | undefined;

  if (typeof customConfigOrMeta === 'string') {
    const parsed = parseStorageNodeCell(customConfigOrMeta);
    metaNodeId = metaNodeId || parsed.nodeId || '';
    metaUrl = parsed.url;
    metaSize = parsed.sizeBytes;
  } else if (customConfigOrMeta && typeof customConfigOrMeta === 'object') {
    const parsed = parseStorageNodeCell(customConfigOrMeta.nodeUrl);
    metaNodeId = metaNodeId || customConfigOrMeta.nodeId || parsed.nodeId || '';
    metaUrl = parsed.url;
    metaSize =
      typeof customConfigOrMeta.sizeBytes === 'number' && customConfigOrMeta.sizeBytes >= 0
        ? Math.trunc(customConfigOrMeta.sizeBytes)
        : parsed.sizeBytes;
  }

  const parsedFileArg = parseStorageNodeCell(fileIdOrKey);
  metaNodeId = metaNodeId || parsedFileArg.nodeId || '';
  if (metaSize === undefined) metaSize = parsedFileArg.sizeBytes;

  const config =
    (metaNodeId ? getRegisteredNodeConfigById(metaNodeId) : null) ||
    (metaUrl ? resolveS3ConfigForFile({ nodeId: metaNodeId, nodeUrl: metaUrl }) : null) ||
    resolveS3ConfigForFile(parsedFileArg.url || fileIdOrKey);

  const resolvedNodeId = metaNodeId || (config ? resolveNodeIdForConfig(config) : undefined);

  return {
    config,
    nodeId: resolvedNodeId,
    sizeBytes: metaSize,
    unwrappedNodeUrl: metaUrl || undefined,
  };
};

/**
 * Creates an AWS SigV4 Presigned GET URL for secure access to Private S3 Buckets.
 * Reuses cached signed URLs up to 75% of TTL so X-Amz-Date remains stable for browser HTTP caching.
 */
export const createPresignedGetUrl = async (
  fileIdOrKey: string,
  expiresInSeconds: number = 900,
  customConfigOrMeta?: S3NodeConfig | StorageNodeTargetMeta | string | null
): Promise<string> => {
  const cleanKey = (parseStorageNodeCell(fileIdOrKey).url || fileIdOrKey || '').trim();
  if (!cleanKey) return '';
  if (!isS3NodeConfigObject(customConfigOrMeta)) {
    await ensureStorageNodesHydrated().catch(() => {});
  }
  const config = resolveConfigFromCustomOrMeta(cleanKey, customConfigOrMeta).config;
  if (!config) return cleanKey;

  const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
  const rawTarget = cleanKey.startsWith('http')
    ? cleanKey
    : `${cleanEndpoint}/${config.bucket}/${cleanKey}`;
  const cacheKey = `${cleanEndpoint}|${config.bucket}|${rawTarget}|${expiresInSeconds}`;
  const cachedSigned = getCachedPresignedUrl(cacheKey);
  if (cachedSigned) return cachedSigned;

  try {
    const parsedUrl = new URL(rawTarget);
    const host = parsedUrl.host;
    const path = parsedUrl.pathname;

    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]/g, '').split('.')[0] + 'Z';
    const dateStamp = amzDate.substring(0, 8);
    const region = config.region || 'auto';
    const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;

    const queryParams = [
      `X-Amz-Algorithm=AWS4-HMAC-SHA256`,
      `X-Amz-Credential=${encodeURIComponent(`${config.accessKeyId}/${credentialScope}`)}`,
      `X-Amz-Date=${amzDate}`,
      `X-Amz-Expires=${expiresInSeconds}`,
      `X-Amz-SignedHeaders=host`,
    ];
    const canonicalQueryString = queryParams.join('&');

    const canonicalHeaders = `host:${host}\n`;
    const signedHeaders = 'host';
    const payloadHash = 'UNSIGNED-PAYLOAD';

    const canonicalRequest = [
      'GET',
      path,
      canonicalQueryString,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const requestHashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(canonicalRequest));
    const requestHash = Array.from(new Uint8Array(requestHashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      credentialScope,
      requestHash,
    ].join('\n');

    const signingKey = await getSignatureKey(config.secretAccessKey, dateStamp, region, 's3');
    const signatureBuffer = await hmacSha256(signingKey, stringToSign);
    const signature = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');

    const signedUrl = `${parsedUrl.origin}${path}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
    setCachedPresignedUrl(cacheKey, signedUrl, expiresInSeconds);
    return signedUrl;
  } catch (err) {
    console.warn('[S3 Storage] Error generating presigned GET URL:', err);
    return getS3FileUrl(fileIdOrKey, config);
  }
};

/**
 * Reads the text content of a file from S3 Storage Node directly
 */
export const readTextFileFromS3 = async (
  fileIdOrKey: string,
  customConfigOrMeta?: S3NodeConfig | StorageNodeTargetMeta | string | null,
  signal?: AbortSignal
): Promise<{ success: boolean; content?: string; error?: string; latencyMs: number }> => {
  const start = Date.now();
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  if (!isS3NodeConfigObject(customConfigOrMeta)) {
    await ensureStorageNodesHydrated().catch(() => {});
  }
  const cleanKey = (parseStorageNodeCell(fileIdOrKey).url || fileIdOrKey || '').trim();
  const config = resolveConfigFromCustomOrMeta(cleanKey, customConfigOrMeta).config;
  if (!config) {
    return { success: false, error: 'Kredensial S3 belum lengkap.', latencyMs: 0 };
  }

  try {
    const cleanEndpoint = config.endpoint.replace(/\/$/, '');
    const targetUrl = cleanKey.startsWith('http')
      ? cleanKey
      : `${cleanEndpoint}/${config.bucket}/${cleanKey}`;

    const authHeaders = await signS3Request('GET', targetUrl, config, null);
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: authHeaders,
      signal,
    });

    const latencyMs = Date.now() - start;

    if (!res.ok) {
      return {
        success: false,
        error: `HTTP ${res.status}: ${res.statusText || 'Gagal membaca file dari S3'}`,
        latencyMs,
      };
    }

    const content = await res.text();
    return {
      success: true,
      content,
      latencyMs,
    };
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') {
      throw err;
    }
    return {
      success: false,
      error: err?.message || String(err),
      latencyMs: Date.now() - start,
    };
  }
};

/**
 * Reads a binary file (e.g. PDF) from an S3 Storage Node using direct SigV4 signed GET
 */
export const readBinaryFileFromS3 = async (
  fileIdOrKey: string,
  customConfigOrMeta?: S3NodeConfig | StorageNodeTargetMeta | string | null,
  signal?: AbortSignal
): Promise<{ success: boolean; data?: ArrayBuffer; error?: string; latencyMs: number }> => {
  const start = Date.now();
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  if (!isS3NodeConfigObject(customConfigOrMeta)) {
    await ensureStorageNodesHydrated().catch(() => {});
  }
  const cleanKey = (parseStorageNodeCell(fileIdOrKey).url || fileIdOrKey || '').trim();
  const config = resolveConfigFromCustomOrMeta(cleanKey, customConfigOrMeta).config;
  if (!config) {
    return { success: false, error: 'S3 storage credentials are not configured.', latencyMs: 0 };
  }

  try {
    const cleanEndpoint = config.endpoint.replace(/\/$/, '');
    const targetUrl = cleanKey.startsWith('http')
      ? cleanKey
      : `${cleanEndpoint}/${config.bucket}/${cleanKey}`;

    const authHeaders = await signS3Request('GET', targetUrl, config, null);
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: authHeaders,
      signal,
    });

    const latencyMs = Date.now() - start;

    if (!res.ok) {
      return {
        success: false,
        error: `HTTP ${res.status}: ${res.statusText || 'Failed to read binary file from S3'}`,
        latencyMs,
      };
    }

    const data = await res.arrayBuffer();
    if (!data || data.byteLength === 0) {
      return {
        success: false,
        error: 'Empty PDF payload returned from storage node.',
        latencyMs,
      };
    }

    return {
      success: true,
      data,
      latencyMs,
    };
  } catch (err: any) {
    if (signal?.aborted || err?.name === 'AbortError') {
      throw err;
    }
    return {
      success: false,
      error: err?.message || String(err),
      latencyMs: Date.now() - start,
    };
  }
};

// extractBucketFromS3Url imported from ./storageManifestService

/**
 * Resolves a PDF source (authenticated ArrayBuffer preferred, URL fallback) for InteractivePdfViewer.
 * Handles storageNodeUrl (plain URL or encoded JSON metadata) matching, SigV4 signed binary fetch, presigned URL fallback, and multi-node failover.
 */
export const resolvePdfSourceForViewer = async (params: {
  fileId?: string;
  storageNodeUrl?: string;
  nodeId?: string;
  url?: string;
  signal?: AbortSignal;
}): Promise<ArrayBuffer | string | null> => {
  const fileId = String(params.fileId || '').trim();
  const parsedNodeCell = parseStorageNodeCell(params.storageNodeUrl);
  const storageNodeUrl = parsedNodeCell.url;
  const preferredNodeId = (params.nodeId || parsedNodeCell.nodeId || '').trim();
  const fallbackUrl = String(params.url || '').trim();

  const isInvalidLocalId =
    fileId.startsWith('local_') || fileId.startsWith('err_') || fileId.startsWith('stored_');

  if (!fileId || isInvalidLocalId) {
    return fallbackUrl || null;
  }

  const isS3Candidate =
    fileId.startsWith('xeenaps_') ||
    fileId.includes('.') ||
    Boolean(storageNodeUrl && storageNodeUrl.startsWith('http')) ||
    Boolean(preferredNodeId);

  if (!isS3Candidate) {
    return fallbackUrl || null;
  }

  await ensureStorageNodesHydrated().catch(() => {});

  const candidateConfigs: S3NodeConfig[] = [];
  const seenKeys = new Set<string>();
  const pushConfig = (cfg: S3NodeConfig | null | undefined) => {
    if (!cfg || !cfg.endpoint || !cfg.bucket || !cfg.accessKeyId || !cfg.secretAccessKey) return;
    const dedupeKey = `${cfg.endpoint.replace(/\/$/, '')}|${cfg.bucket}|${cfg.accessKeyId}`;
    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      candidateConfigs.push(cfg);
    }
  };

  if (preferredNodeId) {
    pushConfig(getRegisteredNodeConfigById(preferredNodeId));
  }

  if (storageNodeUrl) {
    pushConfig(resolveS3ConfigForFile({ nodeId: preferredNodeId, nodeUrl: storageNodeUrl }));
    const parsedNode = extractBucketFromS3Url(storageNodeUrl);
    if (parsedNode.bucket) {
      const matchedNode = memoryNodesCache.find((n) => n.bucket === parsedNode.bucket && n.secretAccessKey);
      if (matchedNode) {
        pushConfig({
          endpoint: matchedNode.endpoint,
          region: matchedNode.region || 'auto',
          bucket: matchedNode.bucket,
          accessKeyId: matchedNode.accessKeyId,
          secretAccessKey: matchedNode.secretAccessKey,
        });
      }
      const primary = getPrimaryS3Config();
      if (primary) {
        pushConfig({
          ...primary,
          endpoint: parsedNode.endpoint || primary.endpoint,
          bucket: parsedNode.bucket,
        });
      }
    }
  }

  pushConfig(resolveS3ConfigForFile(fileId));
  pushConfig(getActiveS3Config());
  pushConfig(getPrimaryS3Config());
  for (const node of memoryNodesCache) {
    if (node.secretAccessKey) {
      pushConfig({
        endpoint: node.endpoint,
        region: node.region || 'auto',
        bucket: node.bucket,
        accessKeyId: node.accessKeyId,
        secretAccessKey: node.secretAccessKey,
      });
    }
  }

  const parsedNode = extractBucketFromS3Url(storageNodeUrl);
  const candidateFileKeys = Array.from(
    new Set(
      [
        fileId.startsWith('http') ? extractBucketFromS3Url(fileId).key || fileId : fileId,
        parsedNode.key,
      ].filter((k): k is string => Boolean(k && !k.startsWith('http')))
    )
  );

  // 1. Prefer direct SigV4 header-authenticated binary fetch (same path as readTextFileFromS3)
  for (const cfg of candidateConfigs) {
    for (const key of candidateFileKeys) {
      const binRes = await readBinaryFileFromS3(key, cfg, params.signal);
      if (binRes.success && binRes.data && binRes.data.byteLength > 0) {
        return binRes.data;
      }
    }
  }

  // 2. Fallback: Presigned URL verified fetch across candidate nodes
  for (const cfg of candidateConfigs) {
    for (const key of candidateFileKeys) {
      try {
        const presigned = await createPresignedGetUrl(key, 3600, cfg);
        if (presigned) {
          const res = await fetch(presigned, { signal: params.signal });
          if (res.ok) {
            const buf = await res.arrayBuffer();
            if (buf && buf.byteLength > 0) {
              return buf;
            }
          }
        }
      } catch (err: any) {
        if (params.signal?.aborted || err?.name === 'AbortError') throw err;
      }
    }
  }

  if (fileId.startsWith('http://') || fileId.startsWith('https://')) {
    return fileId;
  }

  return fallbackUrl || null;
};

export interface ResolvedViewerDocument {
  ok: boolean;
  kind?: ViewerKind;
  source?: ArrayBuffer | string;
  fileName?: string;
  unsupported?: boolean;
  errorMessage?: string;
}

/**
 * Resolves any Viewer-supported document (S3 PDF/DOCX/PPTX, direct URLs, Google Docs/Slides exported to PDF,
 * or public Google Drive PDF/DOCX/PPTX) into an authenticated ArrayBuffer or stream source + resolved ViewerKind.
 */
export const resolveDocumentSourceForViewer = async (params: {
  fileId?: string;
  storageNodeUrl?: string;
  nodeId?: string;
  url?: string;
  format?: string;
  signal?: AbortSignal;
}): Promise<ResolvedViewerDocument> => {
  const classification = classifyViewerCandidate({
    fileId: params.fileId,
    url: params.url,
    format: params.format,
  });

  if (!classification.supported || !classification.initialKind) {
    return {
      ok: false,
      unsupported: true,
      errorMessage: 'This item format is not supported in Viewer.',
    };
  }

  const fileId = String(params.fileId || '').trim();
  const url = String(params.url || '').trim();
  const isInvalidLocalId =
    fileId.startsWith('local_') || fileId.startsWith('err_') || fileId.startsWith('stored_');

  const isUploadedS3 =
    Boolean(fileId) &&
    !isInvalidLocalId &&
    (fileId.startsWith('xeenaps_') ||
      fileId.includes('.') ||
      Boolean(params.storageNodeUrl && params.storageNodeUrl.startsWith('http')) ||
      Boolean(params.nodeId));

  // 1. Uploaded S3 Asset (PDF, DOCX, PPTX)
  if (isUploadedS3) {
    const resolved = await resolvePdfSourceForViewer({
      fileId: params.fileId,
      storageNodeUrl: params.storageNodeUrl,
      nodeId: params.nodeId,
      url: params.url,
      signal: params.signal,
    });

    if (resolved instanceof ArrayBuffer) {
      const detected =
        detectBufferViewerKind(resolved, fileId, undefined) ||
        (classification.initialKind !== 'gdrive_unknown' ? classification.initialKind : null);
      if (!detected) {
        return {
          ok: false,
          unsupported: true,
          errorMessage: 'Unsupported document binary format for Viewer.',
        };
      }
      return {
        ok: true,
        kind: detected,
        source: resolved,
        fileName: fileId,
      };
    }

    if (typeof resolved === 'string' && resolved.trim() && classification.initialKind !== 'gdrive_unknown') {
      return {
        ok: true,
        kind: classification.initialKind,
        source: resolved,
        fileName: fileId,
      };
    }
  }

  // 2. Public Google Docs / Google Slides -> Export directly as PDF via server proxy
  if ((classification.isGoogleDoc || classification.isGoogleSlide) && url) {
    try {
      const proxyRes = await fetch('/api/fetch-public-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, exportFormat: 'pdf' }),
        signal: params.signal,
      });
      const data = await proxyRes.json().catch(() => null);
      if (proxyRes.ok && data?.status === 'success' && data?.isBinary && data?.base64) {
        const buffer = base64ToArrayBuffer(data.base64);
        const kind = detectBufferViewerKind(buffer, data.fileName, data.contentType);
        if (kind === 'pdf') {
          return {
            ok: true,
            kind: 'pdf',
            source: buffer,
            fileName: data.fileName || 'document.pdf',
          };
        }
      }
      return {
        ok: false,
        errorMessage:
          data?.message ||
          'Unable to export this Google document as PDF. Please verify sharing is set to "Anyone with the link".',
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      return {
        ok: false,
        errorMessage: err?.message || 'Failed to fetch Google document.',
      };
    }
  }

  // 3. Google Drive public link OR direct remote file URL -> fetch through CORS-safe server proxy
  const targetExternalUrl =
    url ||
    (classification.isGoogleDrive && classification.googleId
      ? `https://drive.google.com/file/d/${classification.googleId}/view`
      : '');

  if (targetExternalUrl) {
    try {
      const proxyRes = await fetch('/api/fetch-public-doc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetExternalUrl, exportFormat: 'original' }),
        signal: params.signal,
      });
      const data = await proxyRes.json().catch(() => null);
      if (proxyRes.ok && data?.status === 'success' && data?.isBinary && data?.base64) {
        const buffer = base64ToArrayBuffer(data.base64);
        const kind =
          detectBufferViewerKind(buffer, data.fileName, data.contentType) ||
          (classification.initialKind !== 'gdrive_unknown' ? classification.initialKind : null);

        if (!kind) {
          return {
            ok: false,
            unsupported: true,
            errorMessage: 'This file format is not supported in Interactive Viewer.',
          };
        }

        return {
          ok: true,
          kind,
          source: buffer,
          fileName: data.fileName || fileId || 'document',
        };
      }

      if (proxyRes.ok && data?.status === 'success' && !data?.isBinary) {
        return {
          ok: false,
          unsupported: true,
          errorMessage: 'Link returned an HTML/text page instead of a supported PDF, DOCX, or PPTX file.',
        };
      }

      if (data?.message) {
        return {
          ok: false,
          errorMessage: data.message,
        };
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
    }

    // Direct URL fallback for non-GDrive PDF URLs (e.g. OpenAlex / direct PDF URL)
    if (!classification.isGoogleDrive && classification.initialKind === 'pdf') {
      return {
        ok: true,
        kind: 'pdf',
        source: targetExternalUrl,
        fileName: fileId || 'document.pdf',
      };
    }
  }

  return {
    ok: false,
    errorMessage: 'Document file source is unavailable.',
  };
};

const fetchS3ObjectContentLength = async (
  targetUrl: string,
  config: S3NodeConfig
): Promise<number | undefined> => {
  try {
    const authHeaders = await signS3Request('HEAD', targetUrl, config, null);
    const res = await fetch(targetUrl, {
      method: 'HEAD',
      headers: authHeaders,
    });
    if (!res.ok) return undefined;
    const lenHeader = res.headers.get('content-length');
    if (!lenHeader) return undefined;
    const parsed = Number(lenHeader);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : undefined;
  } catch {
    return undefined;
  }
};

const applyNodeUsageDelta = async (
  config: S3NodeConfig,
  nodeId: string,
  deltaBytes: number,
  deltaObjects: number
): Promise<void> => {
  const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
  const dbLedger = await recordStorageUsageDelta(nodeId, deltaBytes, deltaObjects);

  const cacheKey = `${cleanEndpoint}_${config.bucket}`;
  const prevCached = cachedQuotaInfo[cacheKey]?.data;
  if (prevCached || dbLedger) {
    const nextUsed = dbLedger
      ? dbLedger.usedBytes
      : Math.max(0, (prevCached?.usedBytes || 0) + deltaBytes);
    const nextCount = dbLedger
      ? dbLedger.objectCount
      : Math.max(0, (prevCached?.fileCount || 0) + deltaObjects);
    const updatedQuota = buildQuotaInfoFromLedger({
      nodeId,
      label: prevCached?.label || config.bucket,
      usedBytes: nextUsed,
      limitBytes: dbLedger?.quotaLimitBytes || prevCached?.limitBytes || STORAGE_LOCK_BYTES,
      fileCount: nextCount,
      isLocked: dbLedger?.isLocked,
    });
    cachedQuotaInfo[cacheKey] = {
      data: updatedQuota,
      timestamp: Date.now(),
    };
    persistQuotaCache();

    memoryNodesCache = memoryNodesCache.map((n) =>
      n.nodeId === nodeId
        ? {
            ...n,
            usedBytes: updatedQuota.usedBytes,
            objectCount: updatedQuota.fileCount,
            isLocked: updatedQuota.isFull,
          }
        : n
    );
    dispatchStorageQuotaUpdated();
  }
};

/**
 * Updates or overwrites the text content of an existing file on S3 Storage Node
 * and updates DB quota ledger with exact (newSizeBytes - oldSizeBytes) delta.
 */
export const updateTextFileInS3 = async (
  fileIdOrKey: string,
  newContent: string,
  customConfigOrMeta?: S3NodeConfig | StorageNodeTargetMeta | string | null,
  oldSizeHint?: number
): Promise<{
  success: boolean;
  url: string;
  nodeId?: string;
  sizeBytes?: number;
  error?: string;
  latencyMs: number;
}> => {
  const start = Date.now();
  await ensureStorageNodesHydrated().catch(() => {});

  const resolved = resolveConfigFromCustomOrMeta(fileIdOrKey, customConfigOrMeta);
  const config = resolved.config;
  if (!config) {
    return { success: false, url: '', error: 'Kredensial S3 belum lengkap.', latencyMs: 0 };
  }

  try {
    const cleanEndpoint = config.endpoint.replace(/\/$/, '');
    const cleanKey = parseStorageNodeCell(fileIdOrKey).url || fileIdOrKey;
    const uploadUrl = cleanKey.startsWith('http')
      ? cleanKey
      : `${cleanEndpoint}/${config.bucket}/${cleanKey}`;

    const fileBuffer = encoder.encode(newContent);
    const newSizeBytes = fileBuffer.byteLength;

    let previousBytes: number | undefined =
      typeof oldSizeHint === 'number' && Number.isFinite(oldSizeHint) && oldSizeHint >= 0
        ? Math.trunc(oldSizeHint)
        : resolved.sizeBytes;
    if (previousBytes === undefined) {
      previousBytes = await fetchS3ObjectContentLength(uploadUrl, config);
    }

    const contentType = 'text/plain;charset=utf-8';
    const authHeaders = await signS3Request('PUT', uploadUrl, config, fileBuffer, contentType);

    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: authHeaders,
      body: fileBuffer,
    });

    const latencyMs = Date.now() - start;

    if (!res.ok) {
      return {
        success: false,
        url: uploadUrl,
        error: `HTTP ${res.status}: Gagal memperbarui file di S3`,
        latencyMs,
      };
    }

    const nodeId = resolved.nodeId || resolveNodeIdForConfig(config);
    const deltaBytes =
      previousBytes !== undefined ? newSizeBytes - previousBytes : 0;
    if (deltaBytes !== 0) {
      await applyNodeUsageDelta(config, nodeId, deltaBytes, 0);
    }

    let presignedUrl = uploadUrl;
    try {
      presignedUrl = await createPresignedGetUrl(cleanKey, 3600, config);
    } catch {
      presignedUrl = uploadUrl;
    }

    return {
      success: true,
      url: presignedUrl,
      nodeId,
      sizeBytes: newSizeBytes,
      latencyMs,
    };
  } catch (err: any) {
    return {
      success: false,
      url: '',
      error: err?.message || String(err),
      latencyMs: Date.now() - start,
    };
  }
};

/**
 * Generates a public or presigned GET URL for reading S3 files
 */
export const getS3FileUrl = (fileIdOrKey: string, customConfig?: S3NodeConfig | null): string => {
  if (!fileIdOrKey) return '';
  const unwrapped = parseStorageNodeCell(fileIdOrKey).url || fileIdOrKey;
  if (unwrapped.startsWith('http://') || unwrapped.startsWith('https://') || unwrapped.startsWith('blob:')) {
    return unwrapped;
  }

  const config = customConfig || resolveS3ConfigForFile(fileIdOrKey);
  if (!config) return unwrapped;

  const cleanEndpoint = config.endpoint.replace(/\/$/, '');
  return `${cleanEndpoint}/${config.bucket}/${unwrapped}`;
};

/**
 * Deletes a file from S3 Storage Node and updates DB quota ledger.
 * Uses explicit nodeId / sizeBytes when provided, and falls back to HTTP HEAD Content-Length for legacy rows.
 */
export const deleteFileFromS3Node = async (
  fileIdOrKey: string,
  customConfigOrMeta?: S3NodeConfig | StorageNodeTargetMeta | string | null,
  sizeBytesHint?: number,
  nodeIdHint?: string
): Promise<boolean> => {
  const cleanKey = (parseStorageNodeCell(fileIdOrKey).url || fileIdOrKey || '').trim();
  if (!cleanKey) return true;

  await ensureStorageNodesHydrated().catch(() => {});
  const resolved = resolveConfigFromCustomOrMeta(fileIdOrKey, customConfigOrMeta, nodeIdHint);
  const config = resolved.config;
  if (!config) return false;

  try {
    const cleanEndpoint = config.endpoint.trim().replace(/\/$/, '');
    const targetUrl = cleanKey.startsWith('http')
      ? cleanKey
      : `${cleanEndpoint}/${config.bucket}/${cleanKey}`;

    let effectiveSize: number | undefined =
      typeof sizeBytesHint === 'number' && Number.isFinite(sizeBytesHint) && sizeBytesHint >= 0
        ? Math.trunc(sizeBytesHint)
        : resolved.sizeBytes;

    // Fallback to S3 HEAD Content-Length for legacy records lacking stored sizeBytes
    if (effectiveSize === undefined) {
      effectiveSize = await fetchS3ObjectContentLength(targetUrl, config);
    }

    const authHeaders = await signS3Request('DELETE', targetUrl, config, null);

    const res = await fetch(targetUrl, {
      method: 'DELETE',
      headers: authHeaders,
    });
    const deleted = res.ok || res.status === 204;
    if (deleted) {
      invalidatePresignedUrlCache(cleanKey);
      const nodeId = resolved.nodeId || resolveNodeIdForConfig(config);
      const deductBytes = Math.max(0, effectiveSize ?? 0);
      await applyNodeUsageDelta(config, nodeId, -deductBytes, -1);
    }
    return deleted;
  } catch {
    return false;
  }
};

/**
 * Upload Base64 image payload to active S3 Storage Node
 */
export const uploadBase64ToS3 = async (
  base64Data: string,
  fileName: string = 'image.jpg',
  mimeType: string = 'image/jpeg',
  _masterPassword?: string
): Promise<{
  success: boolean;
  url?: string;
  fileId?: string;
  nodeId?: string;
  nodeUrl?: string;
  encodedNodeUrl?: string;
  sizeBytes?: number;
  error?: string;
}> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const arr = base64Data.split(',');
    const bstr = atob(arr[arr.length - 1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    const file = new File([u8arr], fileName, { type: mimeType });
    const result = await uploadFileToS3Node(file);
    if (result.status === 'success' || result.status === 'fallback') {
      const resolvedSize = result.sizeBytes ?? file.size;
      const resolvedNodeId = result.nodeId || resolveNodeIdForFileOrUrl(result.storageNodeUrl || result.fileId);
      return {
        success: true,
        url: result.publicOrPresignedUrl,
        fileId: result.fileId,
        nodeId: resolvedNodeId,
        nodeUrl: result.storageNodeUrl,
        encodedNodeUrl: encodeStorageNodeCell({
          url: result.storageNodeUrl,
          nodeId: resolvedNodeId,
          sizeBytes: resolvedSize,
        }),
        sizeBytes: resolvedSize,
      };
    }
    return {
      success: false,
      error: result.error || 'S3 upload status returned non-success',
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to convert/upload Base64' };
  }
};
