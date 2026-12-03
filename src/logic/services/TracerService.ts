import {
  ResearchVaultItem,
  TracerFinanceItem,
  TracerLog,
  TracerProject,
  TracerReference,
  TracerTodo,
} from '@logic/types';
import {
  deleteProjectFinanceFromSupabase,
  deleteProjectNoteFromSupabase,
  deleteProjectReferenceFromSupabase,
  deleteProjectTodoFromSupabase,
  deleteTracerProjectFromSupabase,
  fetchProjectFinanceFromSupabase,
  fetchProjectNotesFromSupabase,
  fetchProjectReferencesFromSupabase,
  fetchProjectTodosFromSupabase,
  fetchReferenceProjectsForCollectionFromSupabase,
  fetchTracerProjectByIdFromSupabase,
  fetchTracerProjectsFromSupabase,
  fetchTracerProjectsLookaheadFromSupabase,
  normalizeTracerProjectRow,
  ResearchProjectQueryFilters,
  upsertProjectFinanceToSupabase,
  upsertProjectNoteToSupabase,
  upsertProjectReferenceToSupabase,
  upsertProjectTodoToSupabase,
  upsertTracerProjectToSupabase,
} from './TracerSupabaseService';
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
 * XEENAPS RESEARCH SERVICE (formerly Tracer Service)
 * Manages Research Projects, 14-Day To Do Heatmap, Chronological Notes,
 * Curated References, Multi-Currency Finance, and Documentation Vaults.
 */

export const RESEARCH_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const createSafeResearchId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const fetchTracerProjects = async (
  page: number = 1,
  limit: number = 100,
  search: string = ''
): Promise<{ items: TracerProject[]; totalCount: number }> => {
  return await fetchTracerProjectsFromSupabase(page, limit, search);
};

export const fetchTracerProjectsPaginatedLookahead = async (
  page: number = 1,
  limit: number = 24,
  search: string = '',
  filters?: ResearchProjectQueryFilters,
  sortKey: string = 'createdAt',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: TracerProject[]; hasMore: boolean }> => {
  return await fetchTracerProjectsLookaheadFromSupabase(
    page,
    limit,
    search,
    filters,
    sortKey,
    sortDir,
    signal
  );
};

export const fetchTracerProjectById = async (
  id: string
): Promise<TracerProject | null> => {
  return await fetchTracerProjectByIdFromSupabase(id);
};

export const saveTracerProject = async (
  project: Partial<TracerProject>
): Promise<boolean> => {
  const normalized = normalizeTracerProjectRow({
    ...project,
    id: project.id || createSafeResearchId(),
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-tracer-updated', { detail: normalized }));
  }

  return await upsertTracerProjectToSupabase(normalized);
};

export const deleteTracerProject = async (id: string): Promise<boolean> => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-tracer-deleted', { detail: id }));
  }

  try {
    const [existing, logs, finances] = await Promise.all([
      fetchTracerProjectByIdFromSupabase(id),
      fetchProjectNotesFromSupabase(id),
      fetchProjectFinanceFromSupabase(id),
    ]);
    const deletions: Promise<boolean>[] = [];
    if (existing && Array.isArray(existing.vault_items)) {
      for (const vItem of existing.vault_items) {
        if (vItem.type === 'FILE' && vItem.fileId) {
          deletions.push(
            deleteResearchStorageFile(vItem.fileId, vItem.nodeUrl, vItem.sizeBytes, vItem.nodeId)
          );
        }
      }
    }
    for (const log of logs) {
      if (Array.isArray(log.vault_items)) {
        for (const att of log.vault_items) {
          if (att.type === 'FILE' && att.fileId) {
            deletions.push(
              deleteResearchStorageFile(att.fileId, att.nodeUrl, att.sizeBytes, att.nodeId)
            );
          }
        }
      }
    }
    for (const fin of finances) {
      if (Array.isArray(fin.attachments)) {
        for (const att of fin.attachments) {
          if (att.type === 'FILE' && att.fileId) {
            deletions.push(
              deleteResearchStorageFile(att.fileId, att.nodeUrl, att.sizeBytes, att.nodeId)
            );
          }
        }
      }
    }
    if (deletions.length > 0) {
      await Promise.allSettled(deletions);
    }
    const ok = await deleteTracerProjectFromSupabase(id);
    if (ok && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('xeenaps-notif-refresh'));
    }
    return ok;
  } catch (err) {
    console.error('deleteTracerProject error:', err);
    return false;
  }
};

// --- TODOS ---

export const fetchProjectTodos = async (projectId: string): Promise<TracerTodo[]> => {
  return await fetchProjectTodosFromSupabase(projectId);
};

export const saveProjectTodo = async (todo: TracerTodo): Promise<boolean> => {
  const ok = await upsertProjectTodoToSupabase(todo);
  if (ok && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-notif-refresh'));
  }
  return ok;
};

export const deleteProjectTodo = async (id: string): Promise<boolean> => {
  const ok = await deleteProjectTodoFromSupabase(id);
  if (ok && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-notif-refresh'));
  }
  return ok;
};

// --- NOTES (tracer_logs) ---

export const fetchProjectNotes = async (projectId: string): Promise<TracerLog[]> => {
  return await fetchProjectNotesFromSupabase(projectId);
};

export const saveProjectNote = async (note: TracerLog): Promise<boolean> => {
  return await upsertProjectNoteToSupabase(note);
};

export const deleteProjectNote = async (
  id: string,
  attachments?: ResearchVaultItem[]
): Promise<boolean> => {
  if (Array.isArray(attachments) && attachments.length > 0) {
    const deletions = attachments
      .filter((att) => att.type === 'FILE' && Boolean(att.fileId))
      .map((att) => deleteResearchStorageFile(att.fileId, att.nodeUrl, att.sizeBytes, att.nodeId));
    if (deletions.length > 0) {
      await Promise.allSettled(deletions);
    }
  }
  return await deleteProjectNoteFromSupabase(id);
};

// --- REFERENCES (tracer_references) ---

export const fetchProjectReferences = async (
  projectId: string
): Promise<TracerReference[]> => {
  return await fetchProjectReferencesFromSupabase(projectId);
};

export const fetchReferenceProjectsForCollection = async (
  collectionId: string
): Promise<TracerReference[]> => {
  return await fetchReferenceProjectsForCollectionFromSupabase(collectionId);
};

export const saveProjectReference = async (
  ref: TracerReference
): Promise<boolean> => {
  return await upsertProjectReferenceToSupabase(ref);
};

export const deleteProjectReference = async (id: string): Promise<boolean> => {
  return await deleteProjectReferenceFromSupabase(id);
};

// --- FINANCE (tracer_finance) ---

export const fetchProjectFinance = async (
  projectId: string
): Promise<TracerFinanceItem[]> => {
  return await fetchProjectFinanceFromSupabase(projectId);
};

export const saveProjectFinanceItem = async (
  item: TracerFinanceItem
): Promise<boolean> => {
  return await upsertProjectFinanceToSupabase(item);
};

export const deleteProjectFinanceItem = async (
  id: string,
  attachments?: ResearchVaultItem[]
): Promise<boolean> => {
  if (Array.isArray(attachments) && attachments.length > 0) {
    const deletions = attachments
      .filter((att) => att.type === 'FILE' && Boolean(att.fileId))
      .map((att) => deleteResearchStorageFile(att.fileId, att.nodeUrl, att.sizeBytes, att.nodeId));
    if (deletions.length > 0) {
      await Promise.allSettled(deletions);
    }
  }
  return await deleteProjectFinanceFromSupabase(id);
};

// --- S3 DOCUMENTATION & RECEIPT STORAGE HELPERS ---

export const checkResearchStorageQuota = async (
  fileSizeBytes: number
): Promise<{ ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' }> => {
  try {
    const check = await checkMultiNodeUploadCapacity(fileSizeBytes);
    if (!check.ok) {
      return { ok: false, reason: check.reason || 'QUOTA_EXCEEDED' };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[ResearchService] Quota check bypassed:', err);
    return { ok: true };
  }
};

export const uploadResearchFileToS3 = async (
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
      throw new Error('S3 storage node is not configured.');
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
    console.error('[ResearchService] File upload failed:', err);
    return null;
  }
};

export const deleteResearchStorageFile = async (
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

export const resolveResearchFileUrl = async (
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

export const resolveResearchVaultItemUrl = async (
  item: ResearchVaultItem
): Promise<string | null> => {
  if (item.url && /^https?:\/\//i.test(item.url.trim())) {
    return item.url.trim();
  }
  if (item.fileId) {
    return await resolveResearchFileUrl(item.fileId, item.nodeUrl, item.nodeId);
  }
  return null;
};
