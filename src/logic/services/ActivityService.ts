import { ActivityItem, ActivityVaultItem } from '@logic/types';
import {
  ActivityQueryOptions,
  deleteActivityFromSupabase,
  fetchActivitiesPaginatedFromSupabase,
  fetchActivityByIdFromSupabase,
  patchActivityFavoriteInSupabase,
  upsertActivityToSupabase,
} from './ActivitySupabaseService';
import {
  checkMultiNodeUploadCapacity,
  createPresignedGetUrl,
  deleteFileFromS3Node,
  encodeStorageNodeCell,
  ensureStorageNodesHydrated,
  getActiveS3Config,
  getS3FileUrl,
  parseStorageNodeCell,
  resolveNodeIdForConfig,
  resolveS3ConfigForFile,
  uploadFileToS3Node,
} from './s3StorageService';
import { isValidS3AssetKey } from './unifiedStorageService';

export const ACTIVITY_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const createSafeActivityId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const fetchActivitiesPaginated = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  startDate: string = '',
  endDate: string = '',
  type: string = 'All',
  _signal?: AbortSignal,
  sortKey: string = 'startDate',
  sortDir: string = 'desc',
  options?: ActivityQueryOptions
): Promise<{ items: ActivityItem[]; totalCount: number }> => {
  return await fetchActivitiesPaginatedFromSupabase(
    page,
    limit,
    search,
    startDate,
    endDate,
    type,
    sortKey,
    sortDir,
    options
  );
};

export const fetchActivityById = async (id: string): Promise<ActivityItem | null> => {
  return await fetchActivityByIdFromSupabase(id);
};

export const saveActivity = async (item: ActivityItem): Promise<boolean> => {
  const normalized: ActivityItem = {
    ...item,
    updatedAt: new Date().toISOString(),
  };

  window.dispatchEvent(new CustomEvent('xeenaps-activity-updated', { detail: normalized }));
  return await upsertActivityToSupabase(normalized);
};

export const toggleActivityFavorite = async (item: ActivityItem): Promise<ActivityItem | null> => {
  const nextFav = !item.isFavorite;
  const updated: ActivityItem = {
    ...item,
    isFavorite: nextFav,
    updatedAt: new Date().toISOString(),
  };

  window.dispatchEvent(new CustomEvent('xeenaps-activity-updated', { detail: updated }));
  const ok = await patchActivityFavoriteInSupabase(item.id, nextFav);
  return ok ? updated : null;
};

/**
 * Legacy helper preserved for CVService compatibility (deletes GAS Drive file by nodeUrl).
 */
export const deleteRemoteFile = async (fileId: string, nodeUrl: string): Promise<boolean> => {
  try {
    if (!fileId || !nodeUrl || !/^https?:\/\//i.test(nodeUrl)) return false;
    const res = await fetch(nodeUrl, {
      method: 'POST',
      body: JSON.stringify({ action: 'deleteRemoteFiles', fileIds: [fileId] }),
    });
    const result = await res.json();
    return result.status === 'success';
  } catch {
    return false;
  }
};

export const deleteActivityStorageFile = async (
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

  if (effectiveUrl && /^https?:\/\//i.test(effectiveUrl)) {
    return await deleteRemoteFile(fileId, effectiveUrl);
  }

  return false;
};

export const deleteActivity = async (id: string): Promise<boolean> => {
  window.dispatchEvent(new CustomEvent('xeenaps-activity-deleted', { detail: id }));

  try {
    const item = await fetchActivityByIdFromSupabase(id);

    if (item) {
      const deletions: Promise<boolean>[] = [];
      if (item.certificateFileId) {
        deletions.push(deleteActivityStorageFile(item.certificateFileId, item.certificateNodeUrl));
      }

      if (Array.isArray(item.vault_items)) {
        for (const vItem of item.vault_items) {
          if (vItem.type === 'FILE' && vItem.fileId) {
            deletions.push(
              deleteActivityStorageFile(vItem.fileId, vItem.nodeUrl, vItem.sizeBytes, vItem.nodeId)
            );
          }
        }
      }

      if (deletions.length > 0) {
        await Promise.allSettled(deletions);
      }
    }

    return await deleteActivityFromSupabase(id);
  } catch (e) {
    console.error('Delete Activity Failed:', e);
    return false;
  }
};

export const checkActivityStorageQuota = async (
  fileSizeBytes: number
): Promise<{ ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' }> => {
  try {
    const check = await checkMultiNodeUploadCapacity(fileSizeBytes);
    if (!check.ok) {
      return { ok: false, reason: check.reason || 'QUOTA_EXCEEDED' };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[ActivityService] Quota validation bypassed:', err);
    return { ok: true };
  }
};

export const uploadActivityFileToS3 = async (
  file: File
): Promise<{
  fileId: string;
  nodeId?: string;
  nodeUrl: string;
  encodedNodeUrl: string;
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
      const sizeBytes = res.sizeBytes ?? file.size;
      const nodeId = res.nodeId || resolveNodeIdForConfig(activeConfig);
      return {
        fileId: res.fileId,
        nodeId,
        nodeUrl: res.storageNodeUrl,
        encodedNodeUrl: encodeStorageNodeCell({
          url: res.storageNodeUrl,
          nodeId,
          sizeBytes,
        }),
        mimeType: file.type || 'application/octet-stream',
        fileName: file.name,
        sizeBytes,
      };
    }
    return null;
  } catch (err) {
    console.error('[ActivityService] File upload failed:', err);
    return null;
  }
};

export const resolveActivityFileUrl = async (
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

export const resolveVaultItemUrl = async (item: ActivityVaultItem): Promise<string | null> => {
  if (item.url && /^https?:\/\//i.test(item.url.trim())) {
    return item.url.trim();
  }
  if (item.fileId) {
    return await resolveActivityFileUrl(item.fileId, item.nodeUrl, item.nodeId);
  }
  return null;
};