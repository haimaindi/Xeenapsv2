import { getSupabase } from '../libs/supabaseClient';
import type { RegisteredStorageNode, StorageQuotaInfo } from './s3StorageService';

export const STORAGE_WARN_BYTES = 4_000_000_000; // 4.0 GB Decimal SI
export const STORAGE_LOCK_BYTES = 4_500_000_000; // 4.5 GB Decimal SI

export interface StorageNodeLedgerRow {
  nodeId: string;
  usedBytes: number;
  objectCount: number;
  isLocked: boolean;
  quotaLimitBytes: number;
  isActive?: boolean;
  lastCalibratedAt?: string | null;
}

export type StorageStatusLevel = 'green' | 'yellow' | 'red';

export interface StorageThresholdConfig {
  redMaxRemainingPct: number;
  yellowMaxRemainingPct: number;
}

export const DEFAULT_STORAGE_THRESHOLDS: StorageThresholdConfig = {
  redMaxRemainingPct: 10,
  yellowMaxRemainingPct: 30,
};

const THRESHOLD_STORAGE_KEY = 'xeenaps_storage_thresholds_v1';

export const normalizeStorageThresholds = (
  input?: Partial<StorageThresholdConfig> | null
): StorageThresholdConfig => {
  const redRaw = Number(input?.redMaxRemainingPct);
  const yellowRaw = Number(input?.yellowMaxRemainingPct);

  const redMaxRemainingPct = Number.isFinite(redRaw)
    ? Math.min(80, Math.max(1, Math.round(redRaw * 10) / 10))
    : DEFAULT_STORAGE_THRESHOLDS.redMaxRemainingPct;

  const minYellow = Math.min(95, Math.round((redMaxRemainingPct + 1) * 10) / 10);
  const yellowMaxRemainingPct = Number.isFinite(yellowRaw)
    ? Math.min(95, Math.max(minYellow, Math.round(yellowRaw * 10) / 10))
    : Math.max(minYellow, DEFAULT_STORAGE_THRESHOLDS.yellowMaxRemainingPct);

  return {
    redMaxRemainingPct,
    yellowMaxRemainingPct,
  };
};

let cachedThresholds: StorageThresholdConfig | null = null;

export const getCachedStorageThresholds = (): StorageThresholdConfig => {
  if (cachedThresholds) return cachedThresholds;
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(THRESHOLD_STORAGE_KEY);
      if (raw) {
        const parsed = normalizeStorageThresholds(JSON.parse(raw));
        cachedThresholds = parsed;
        return parsed;
      }
    } catch {
      // Ignore storage read error
    }
  }
  cachedThresholds = { ...DEFAULT_STORAGE_THRESHOLDS };
  return cachedThresholds;
};

export const setCachedStorageThresholds = (
  next: Partial<StorageThresholdConfig> | null | undefined,
  notify = true
): StorageThresholdConfig => {
  const normalized = normalizeStorageThresholds(next);
  cachedThresholds = normalized;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(THRESHOLD_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage write error
    }
  }
  if (notify) {
    dispatchStorageQuotaUpdated();
  }
  return normalized;
};

export const resolveStorageStatusLevel = (
  remainingPercentage: number,
  thresholds: StorageThresholdConfig = getCachedStorageThresholds()
): StorageStatusLevel => {
  const normalized = normalizeStorageThresholds(thresholds);
  if (remainingPercentage <= normalized.redMaxRemainingPct) {
    return 'red';
  }
  if (remainingPercentage < normalized.yellowMaxRemainingPct) {
    return 'yellow';
  }
  return 'green';
};

export interface AggregateStorageSummary {
  totalUsedBytes: number;
  totalLimitBytes: number;
  totalRemainingBytes: number;
  usedPercentage: number;
  remainingPercentage: number;
  nodeCount: number;
  statusLevel: StorageStatusLevel;
  thresholds: StorageThresholdConfig;
  isWarning: boolean;
  isCritical: boolean;
}

export const dispatchStorageQuotaUpdated = (): void => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-storage-quota-updated'));
  }
};

export const formatDecimalBytes = (bytes: number): string => {
  if (bytes <= 0) return '0 B';
  const k = 1000;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

export const buildQuotaInfoFromLedger = (params: {
  nodeId: string;
  label: string;
  usedBytes: number;
  limitBytes?: number;
  fileCount: number;
  isLocked?: boolean;
  lastChecked?: number;
}): StorageQuotaInfo => {
  const limitBytes =
    params.limitBytes && params.limitBytes > 0 && params.limitBytes !== 4831838208
      ? params.limitBytes
      : STORAGE_LOCK_BYTES;
  const usedBytes = Math.max(0, Number(params.usedBytes) || 0);
  const remainingBytes = Math.max(0, limitBytes - usedBytes);
  const percentage = Math.min(100, parseFloat(((usedBytes / limitBytes) * 100).toFixed(1)));
  const isFull = Boolean(params.isLocked) || usedBytes >= limitBytes;
  const isNearLimit = usedBytes >= limitBytes * 0.85;

  return {
    nodeId: params.nodeId,
    label: params.label,
    usedBytes,
    limitBytes,
    remainingBytes,
    usedFormatted: formatDecimalBytes(usedBytes),
    limitFormatted: formatDecimalBytes(limitBytes),
    remainingFormatted: formatDecimalBytes(remainingBytes),
    percentage,
    fileCount: Math.max(0, Number(params.fileCount) || 0),
    isNearLimit,
    isFull,
    lastChecked: params.lastChecked || Date.now(),
  };
};

export const computeAggregateStorageSummary = (
  nodes: RegisteredStorageNode[],
  quotaMap?: Record<string, StorageQuotaInfo>,
  customThresholds?: StorageThresholdConfig
): AggregateStorageSummary => {
  const thresholds = normalizeStorageThresholds(
    customThresholds || getCachedStorageThresholds()
  );

  if (!Array.isArray(nodes) || nodes.length === 0) {
    return {
      totalUsedBytes: 0,
      totalLimitBytes: STORAGE_LOCK_BYTES,
      totalRemainingBytes: STORAGE_LOCK_BYTES,
      usedPercentage: 0,
      remainingPercentage: 100,
      nodeCount: 0,
      statusLevel: 'green',
      thresholds,
      isWarning: false,
      isCritical: false,
    };
  }

  let totalUsedBytes = 0;
  let totalLimitBytes = 0;

  for (const node of nodes) {
    const q = quotaMap?.[node.nodeId];
    const limit = q?.limitBytes || node.quotaLimitBytes || STORAGE_LOCK_BYTES;
    const used = Math.max(0, q?.usedBytes ?? node.usedBytes ?? 0);
    totalLimitBytes += Math.max(1_000_000, limit);
    totalUsedBytes += used;
  }

  if (totalLimitBytes <= 0) {
    totalLimitBytes = STORAGE_LOCK_BYTES;
  }

  const totalRemainingBytes = Math.max(0, totalLimitBytes - totalUsedBytes);
  const usedPercentage = Math.min(
    100,
    parseFloat(((totalUsedBytes / totalLimitBytes) * 100).toFixed(1))
  );
  const remainingPercentage = Math.max(
    0,
    parseFloat((100 - usedPercentage).toFixed(1))
  );
  const statusLevel = resolveStorageStatusLevel(remainingPercentage, thresholds);

  return {
    totalUsedBytes,
    totalLimitBytes,
    totalRemainingBytes,
    usedPercentage,
    remainingPercentage,
    nodeCount: nodes.length,
    statusLevel,
    thresholds,
    isWarning: statusLevel === 'yellow',
    isCritical: statusLevel === 'red',
  };
};

const normalizeRpcLedgerResult = (raw: any, fallbackNodeId: string): StorageNodeLedgerRow | null => {
  if (!raw || typeof raw !== 'object') return null;
  const limitRaw = Number(raw.quota_limit_bytes);
  const quotaLimitBytes =
    limitRaw > 0 && limitRaw !== 4831838208 ? limitRaw : STORAGE_LOCK_BYTES;
  const usedBytes = Math.max(0, Number(raw.used_bytes) || 0);
  return {
    nodeId: String(raw.node_id || fallbackNodeId),
    usedBytes,
    objectCount: Math.max(0, Number(raw.object_count) || 0),
    isLocked: Boolean(raw.is_locked) || usedBytes >= quotaLimitBytes,
    quotaLimitBytes,
    isActive: typeof raw.is_active === 'boolean' ? raw.is_active : undefined,
    lastCalibratedAt: raw.last_calibrated_at || null,
  };
};

export const fetchStorageNodeLedger = async (
  nodeId: string
): Promise<StorageNodeLedgerRow | null> => {
  const client = getSupabase();
  if (!client || !nodeId) return null;

  try {
    const { data, error } = await client
      .from('storage_nodes')
      .select('node_id,used_bytes,object_count,is_locked,quota_limit_bytes,is_active,last_calibrated_at')
      .eq('node_id', nodeId)
      .maybeSingle();

    if (error || !data) return null;
    return normalizeRpcLedgerResult(data, nodeId);
  } catch {
    return null;
  }
};

export const updateStorageNodeQuotaLimit = async (
  nodeId: string,
  limitBytes: number
): Promise<StorageNodeLedgerRow | null> => {
  const client = getSupabase();
  if (!client || !nodeId) return null;

  const cleanLimit = Math.max(1_000_000, Math.trunc(Number(limitBytes) || STORAGE_LOCK_BYTES));

  try {
    const { data, error } = await client.rpc('update_storage_node_quota_limit', {
      p_node_id: nodeId,
      p_quota_limit_bytes: cleanLimit,
    });

    if (!error && data) {
      const normalized = normalizeRpcLedgerResult(data, nodeId);
      dispatchStorageQuotaUpdated();
      return normalized;
    }

    // Graceful fallback if SQL RPC is not yet synced
    const nowIso = new Date().toISOString();
    if (nodeId === 'node-01') {
      const existing = await fetchStorageNodeLedger('node-01');
      const usedBytes = existing?.usedBytes || 0;
      const objectCount = existing?.objectCount || 0;
      const isLocked = usedBytes >= cleanLimit;

      const { data: upsertData, error: upsertErr } = await client
        .from('storage_nodes')
        .upsert(
          [
            {
              node_id: 'node-01',
              label: 'Tigris Node 1 (Primary .ENV)',
              provider: 'TIGRIS_S3',
              endpoint: 'ENV_MANAGED',
              bucket: 'ENV_MANAGED',
              region: 'auto',
              access_key_id: 'ENV_MANAGED',
              encrypted_secret_key: '',
              iv: '',
              quota_limit_bytes: cleanLimit,
              used_bytes: usedBytes,
              object_count: objectCount,
              is_locked: isLocked,
              is_active: true,
              notes: 'Ledger kuota otomatis untuk node environment utama.',
              updated_at: nowIso,
              updated_datetime: nowIso,
            },
          ],
          { onConflict: 'node_id' }
        )
        .select('node_id,used_bytes,object_count,is_locked,quota_limit_bytes,is_active,last_calibrated_at')
        .single();

      if (!upsertErr && upsertData) {
        const normalized = normalizeRpcLedgerResult(upsertData, nodeId);
        dispatchStorageQuotaUpdated();
        return normalized;
      }
      return null;
    }

    const existing = await fetchStorageNodeLedger(nodeId);
    const usedBytes = existing?.usedBytes || 0;
    const { data: updatedData, error: updErr } = await client
      .from('storage_nodes')
      .update({
        quota_limit_bytes: cleanLimit,
        is_locked: usedBytes >= cleanLimit,
        updated_at: nowIso,
        updated_datetime: nowIso,
      })
      .eq('node_id', nodeId)
      .select('node_id,used_bytes,object_count,is_locked,quota_limit_bytes,is_active,last_calibrated_at')
      .maybeSingle();

    if (!updErr && updatedData) {
      const normalized = normalizeRpcLedgerResult(updatedData, nodeId);
      dispatchStorageQuotaUpdated();
      return normalized;
    }
    return null;
  } catch {
    return null;
  }
};

export const recordStorageUsageDelta = async (
  nodeId: string,
  deltaBytes: number,
  deltaObjects: number
): Promise<StorageNodeLedgerRow | null> => {
  const client = getSupabase();
  if (!client || !nodeId) return null;

  const cleanBytes = Math.trunc(Number(deltaBytes) || 0);
  const cleanObjects = Math.trunc(Number(deltaObjects) || 0);
  if (cleanBytes === 0 && cleanObjects === 0) return null;

  try {
    const { data, error } = await client.rpc('adjust_storage_node_usage', {
      p_node_id: nodeId,
      p_delta_bytes: cleanBytes,
      p_delta_objects: cleanObjects,
    });
    if (error) {
      return null;
    }
    return normalizeRpcLedgerResult(data, nodeId);
  } catch {
    return null;
  }
};

export const reconcileStorageNodeSnapshot = async (
  nodeId: string,
  usedBytes: number,
  objectCount: number
): Promise<StorageNodeLedgerRow | null> => {
  const client = getSupabase();
  if (!client || !nodeId) return null;

  const cleanUsed = Math.max(0, Math.trunc(Number(usedBytes) || 0));
  const cleanCount = Math.max(0, Math.trunc(Number(objectCount) || 0));

  try {
    const { data, error } = await client.rpc('reconcile_storage_node_usage', {
      p_node_id: nodeId,
      p_used_bytes: cleanUsed,
      p_object_count: cleanCount,
    });
    if (!error && data) {
      return normalizeRpcLedgerResult(data, nodeId);
    }

    // Graceful fallback if SQL RPC is not yet synced
    const nowIso = new Date().toISOString();
    const existing = await fetchStorageNodeLedger(nodeId);
    const effectiveLimit = existing?.quotaLimitBytes || STORAGE_LOCK_BYTES;
    const isLocked = cleanUsed >= effectiveLimit;

    if (nodeId === 'node-01') {
      const { data: upsertData, error: upsertErr } = await client
        .from('storage_nodes')
        .upsert(
          [
            {
              node_id: 'node-01',
              label: 'Tigris Node 1 (Primary .ENV)',
              provider: 'TIGRIS_S3',
              endpoint: 'ENV_MANAGED',
              bucket: 'ENV_MANAGED',
              region: 'auto',
              access_key_id: 'ENV_MANAGED',
              encrypted_secret_key: '',
              iv: '',
              quota_limit_bytes: effectiveLimit,
              used_bytes: cleanUsed,
              object_count: cleanCount,
              is_locked: isLocked,
              last_calibrated_at: nowIso,
              is_active: existing?.isActive ?? true,
              notes: 'Ledger kuota otomatis untuk node environment utama.',
              updated_at: nowIso,
              updated_datetime: nowIso,
            },
          ],
          { onConflict: 'node_id' }
        )
        .select('node_id,used_bytes,object_count,is_locked,quota_limit_bytes,is_active,last_calibrated_at')
        .single();

      if (!upsertErr && upsertData) {
        return normalizeRpcLedgerResult(upsertData, nodeId);
      }
      return null;
    }

    const { data: updatedData, error: updErr } = await client
      .from('storage_nodes')
      .update({
        used_bytes: cleanUsed,
        object_count: cleanCount,
        is_locked: isLocked,
        last_calibrated_at: nowIso,
        updated_at: nowIso,
        updated_datetime: nowIso,
      })
      .eq('node_id', nodeId)
      .select('node_id,used_bytes,object_count,is_locked,quota_limit_bytes,is_active,last_calibrated_at')
      .maybeSingle();

    if (!updErr && updatedData) {
      return normalizeRpcLedgerResult(updatedData, nodeId);
    }
    return null;
  } catch {
    return null;
  }
};

export const persistActiveStorageNodeInDb = async (nodeId: string): Promise<boolean> => {
  const client = getSupabase();
  if (!client || !nodeId) return false;

  try {
    const { data, error } = await client.rpc('set_active_storage_node', {
      p_node_id: nodeId,
    });
    if (!error) return Boolean(data ?? true);

    await client
      .from('storage_nodes')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .neq('node_id', nodeId);

    if (nodeId !== 'node-01') {
      await client
        .from('storage_nodes')
        .update({ is_active: true, updated_at: new Date().toISOString() })
        .eq('node_id', nodeId);
    }
    return true;
  } catch {
    return false;
  }
};

export const checkNodeUploadAllowance = async (
  nodeId: string,
  incomingBytes: number,
  fallbackUsedBytes?: number,
  fallbackLimitBytes?: number
): Promise<{
  allowed: boolean;
  isLocked: boolean;
  usedBytes: number;
  limitBytes: number;
  reason?: string;
}> => {
  const defaultLimit =
    fallbackLimitBytes && fallbackLimitBytes > 0 && fallbackLimitBytes !== 4831838208
      ? fallbackLimitBytes
      : STORAGE_LOCK_BYTES;
  const fallbackUsed = Math.max(0, Number(fallbackUsedBytes) || 0);

  const ledger = await fetchStorageNodeLedger(nodeId);
  const usedBytes = ledger ? ledger.usedBytes : fallbackUsed;
  const limitBytes = ledger ? ledger.quotaLimitBytes : defaultLimit;
  const isLocked = Boolean(ledger?.isLocked) || usedBytes >= limitBytes;

  if (isLocked) {
    return {
      allowed: false,
      isLocked: true,
      usedBytes,
      limitBytes,
      reason: `Node penyimpanan (${nodeId}) telah mencapai batas kuota ${formatDecimalBytes(
        limitBytes
      )} dan dikunci. Tambahkan atau pilih node penyimpanan lain di Settings.`,
    };
  }

  if (incomingBytes > 0 && usedBytes + incomingBytes > limitBytes) {
    return {
      allowed: false,
      isLocked: false,
      usedBytes,
      limitBytes,
      reason: `Sisa kuota node (${nodeId}) tidak mencukupi (${formatDecimalBytes(
        Math.max(0, limitBytes - usedBytes)
      )} tersisa) untuk berkas sebesar ${formatDecimalBytes(incomingBytes)}.`,
    };
  }

  return {
    allowed: true,
    isLocked: false,
    usedBytes,
    limitBytes,
  };
};
