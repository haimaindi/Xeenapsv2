import { TeachingItem, TeachingVaultItem } from '@logic/types';
import {
  deleteTeachingFromSupabase,
  fetchAllTeachingForReportFromSupabase,
  fetchTeachingByIdFromSupabase,
  fetchTeachingPaginatedFromSupabase,
  fetchTeachingPaginatedLookahead as fetchTeachingLookaheadFromSupabase,
  normalizeTeachingRow,
  TeachingQueryOptions,
  upsertTeachingToSupabase,
} from './TeachingSupabaseService';
import {
  checkMultiNodeUploadCapacity,
  createPresignedGetUrl,
  deleteFileFromS3Node,
  ensureStorageNodesHydrated,
  getActiveS3Config,
  getS3FileUrl,
  parseStorageNodeCell,
  resolveNodeIdForConfig,
  resolveS3ConfigForFile,
  uploadFileToS3Node,
} from './s3StorageService';
import { isValidS3AssetKey } from './unifiedStorageService';

/**
 * XEENAPS TEACHING SERVICE
 * Manages teaching session lifecycle, materials, documentation folder, and S3 file cleanup.
 */

export const TEACHING_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const createSafeTeachingId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const fetchTeachingPaginated = async (
  page: number = 1,
  limit: number = 100,
  search: string = '',
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal,
  options?: TeachingQueryOptions
): Promise<{ items: TeachingItem[]; totalCount: number }> => {
  return await fetchTeachingPaginatedFromSupabase(
    page,
    limit,
    search,
    startDate,
    endDate,
    signal,
    options
  );
};

export const fetchTeachingPaginatedLookahead = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal,
  options?: TeachingQueryOptions
): Promise<{ items: TeachingItem[]; hasMore: boolean }> => {
  return await fetchTeachingLookaheadFromSupabase(
    page,
    limit,
    search,
    startDate,
    endDate,
    signal,
    options
  );
};

export const fetchAllTeachingForReport = async (
  startDate?: string,
  endDate?: string,
  signal?: AbortSignal
): Promise<TeachingItem[]> => {
  return await fetchAllTeachingForReportFromSupabase(startDate, endDate, signal);
};

export const fetchTeachingById = async (id: string): Promise<TeachingItem | null> => {
  return await fetchTeachingByIdFromSupabase(id);
};

export const saveTeachingItem = async (item: Partial<TeachingItem>): Promise<boolean> => {
  const normalized = normalizeTeachingRow({
    ...item,
    id: item.id || createSafeTeachingId(),
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-teaching-updated', { detail: normalized }));
  }

  return await upsertTeachingToSupabase(normalized);
};

export const deleteTeachingStorageFile = async (
  fileId?: string,
  nodeUrl?: string,
  sizeBytes?: number,
  nodeId?: string
): Promise<boolean> => {
  if (!fileId || fileId.startsWith('optimistic_')) return false;

  const parsed = parseStorageNodeCell(nodeUrl);
  const effectiveNodeId = nodeId || parsed.nodeId;
  const effectiveSize = sizeBytes ?? parsed.sizeBytes;
  const effectiveUrl = parsed.url || nodeUrl;

  if (isValidS3AssetKey(fileId)) {
    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: effectiveUrl || fileId });
      return await deleteFileFromS3Node(fileId, cfg, effectiveSize, effectiveNodeId);
    } catch {
      return false;
    }
  }

  return false;
};

export const deleteTeachingItem = async (id: string): Promise<boolean> => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-teaching-deleted', { detail: id }));
  }

  try {
    const item = await fetchTeachingByIdFromSupabase(id);
    if (item) {
      const deletions: Promise<boolean>[] = [];
      if (Array.isArray(item.vault_items)) {
        for (const vItem of item.vault_items) {
          if (vItem.type === 'FILE' && vItem.fileId) {
            deletions.push(
              deleteTeachingStorageFile(vItem.fileId, vItem.nodeUrl, vItem.sizeBytes, vItem.nodeId)
            );
          }
        }
      }
      if (Array.isArray(item.presentationId)) {
        for (const slide of item.presentationId) {
          if (slide.fileId) {
            deletions.push(
              deleteTeachingStorageFile(slide.fileId, slide.nodeUrl, slide.sizeBytes, slide.nodeId)
            );
          }
        }
      }
      if (deletions.length > 0) {
        await Promise.allSettled(deletions);
      }
    }

    return await deleteTeachingFromSupabase(id);
  } catch (err) {
    console.error('[TeachingService] deleteTeachingItem error:', err);
    return false;
  }
};

export const checkTeachingStorageQuota = async (
  fileSizeBytes: number
): Promise<{ ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' }> => {
  try {
    const check = await checkMultiNodeUploadCapacity(fileSizeBytes);
    if (!check.ok) {
      return { ok: false, reason: check.reason || 'QUOTA_EXCEEDED' };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[TeachingService] Quota check bypassed:', err);
    return { ok: true };
  }
};

export const uploadTeachingFileToS3 = async (
  file: File
): Promise<{
  fileId: string;
  nodeId?: string;
  nodeUrl: string;
  mimeType: string;
  fileName: string;
  sizeBytes: number;
} | null> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    if (!activeConfig) {
      throw new Error('S3 storage node is not configured. Please configure Storage in Settings first.');
    }

    const res = await uploadFileToS3Node(file, activeConfig);
    if (res.status === 'success' && isValidS3AssetKey(res.fileId)) {
      return {
        fileId: res.fileId,
        nodeId: res.nodeId || resolveNodeIdForConfig(activeConfig),
        nodeUrl: res.storageNodeUrl,
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        sizeBytes: res.sizeBytes ?? file.size,
      };
    }
    return null;
  } catch (err) {
    console.error('[TeachingService] File upload failed:', err);
    return null;
  }
};

export const resolveTeachingFileUrl = async (
  fileId?: string,
  nodeUrl?: string,
  nodeId?: string
): Promise<string | null> => {
  if (!fileId) return null;

  if (/^https?:\/\//i.test(fileId.trim())) {
    return fileId.trim();
  }

  if (isValidS3AssetKey(fileId)) {
    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const parsed = parseStorageNodeCell(nodeUrl);
      const effectiveNodeId = nodeId || parsed.nodeId;
      const effectiveUrl = parsed.url || nodeUrl;
      const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: effectiveUrl || fileId });
      const signed = await createPresignedGetUrl(fileId, 3600, cfg);
      if (signed) return signed;
      return getS3FileUrl(fileId, cfg);
    } catch {
      return null;
    }
  }

  return null;
};

export const resolveTeachingVaultItemUrl = async (
  item: TeachingVaultItem
): Promise<string | null> => {
  if (item.url && /^https?:\/\//i.test(item.url.trim())) {
    return item.url.trim();
  }
  if (item.fileId) {
    return await resolveTeachingFileUrl(item.fileId, item.nodeUrl, item.nodeId);
  }
  return null;
};
