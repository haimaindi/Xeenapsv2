import {
  PublicationAuthor,
  PublicationItem,
  PublicationVaultItem,
} from '@logic/types';
import {
  deletePublicationFromSupabase,
  fetchPublicationByIdFromSupabase,
  fetchPublicationsPaginatedFromSupabase,
  fetchPublicationsPaginatedLookahead as fetchPublicationsLookaheadFromSupabase,
  normalizePublicationRow,
  patchPublicationFavoriteInSupabase,
  PublicationQueryFilters,
  upsertPublicationToSupabase,
} from './PublicationSupabaseService';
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

export const PUBLICATION_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB

export const createSafePublicationId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const fetchPublicationsPaginated = async (
  page: number = 1,
  limit: number = 25,
  search: string = '',
  sortKey: string = 'created_at',
  sortDir: string = 'desc',
  signal?: AbortSignal
): Promise<{ items: PublicationItem[]; totalCount: number }> => {
  return await fetchPublicationsPaginatedFromSupabase(
    page,
    limit,
    search,
    sortKey,
    sortDir,
    signal
  );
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
  return await fetchPublicationsLookaheadFromSupabase(
    page,
    limit,
    search,
    filters,
    sortKey,
    sortDir,
    signal
  );
};

export const fetchPublicationById = async (
  id: string
): Promise<PublicationItem | null> => {
  return await fetchPublicationByIdFromSupabase(id);
};

export const savePublication = async (item: PublicationItem): Promise<boolean> => {
  const normalized = normalizePublicationRow({
    ...item,
    id: item.id || createSafePublicationId(),
    updatedAt: new Date().toISOString(),
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-publication-updated', { detail: normalized }));
  }
  return await upsertPublicationToSupabase(normalized);
};

export const togglePublicationFavorite = async (
  item: PublicationItem
): Promise<PublicationItem | null> => {
  const updated: PublicationItem = {
    ...item,
    isFavorite: !item.isFavorite,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-publication-updated', { detail: updated }));
  }

  const ok = await patchPublicationFavoriteInSupabase(updated.id, updated.isFavorite);
  return ok ? updated : null;
};

export const deletePublicationStorageFile = async (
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

export const deletePublication = async (id: string): Promise<boolean> => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('xeenaps-publication-deleted', { detail: id }));
  }

  try {
    const existing = await fetchPublicationByIdFromSupabase(id);
    if (existing && Array.isArray(existing.vault_items)) {
      const deletions: Promise<boolean>[] = [];
      for (const vItem of existing.vault_items) {
        if (vItem.type === 'FILE' && vItem.fileId) {
          deletions.push(
            deletePublicationStorageFile(vItem.fileId, vItem.nodeUrl, vItem.sizeBytes, vItem.nodeId)
          );
        }
      }
      if (deletions.length > 0) {
        await Promise.allSettled(deletions);
      }
    }
    return await deletePublicationFromSupabase(id);
  } catch (err) {
    console.error('[PublicationService] deletePublication error:', err);
    return false;
  }
};

export const checkPublicationStorageQuota = async (
  fileSizeBytes: number
): Promise<{ ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' }> => {
  try {
    const check = await checkMultiNodeUploadCapacity(fileSizeBytes);
    if (!check.ok) {
      return { ok: false, reason: check.reason || 'QUOTA_EXCEEDED' };
    }
    return { ok: true };
  } catch (err) {
    console.warn('[PublicationService] Quota check bypassed:', err);
    return { ok: true };
  }
};

export const uploadPublicationFileToS3 = async (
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
    console.error('[PublicationService] File upload failed:', err);
    return null;
  }
};

export const resolvePublicationFileUrl = async (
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

export const resolvePublicationVaultItemUrl = async (
  item: PublicationVaultItem
): Promise<string | null> => {
  if (item.url && /^https?:\/\//i.test(item.url.trim())) {
    return item.url.trim();
  }
  if (item.fileId) {
    return await resolvePublicationFileUrl(item.fileId, item.nodeUrl, item.nodeId);
  }
  return null;
};

export interface CrossrefMetadataResult {
  title?: string;
  authors?: string[];
  authorList?: PublicationAuthor[];
  type?: string;
  publisherName?: string;
  affiliation?: string;
  issn_isbn?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  year?: string;
  publicationDate?: string;
  manuscriptLink?: string;
  abstract?: string;
  doi?: string;
}

const mapCrossrefWorkType = (rawType?: string): string => {
  switch ((rawType || '').toLowerCase()) {
    case 'journal-article':
      return 'Journal';
    case 'book':
    case 'monograph':
    case 'edited-book':
      return 'Book';
    case 'book-chapter':
    case 'book-section':
      return 'Book Chapter';
    case 'proceedings-article':
    case 'paper-conference':
      return 'Conference Proceeding';
    default:
      return 'Journal';
  }
};

const pad2 = (n: number) => String(n).padStart(2, '0');

export const cleanDoiString = (raw: string): string => {
  return (raw || '')
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
};

export const fetchPublicationMetadataByDoi = async (
  rawDoi: string,
  signal?: AbortSignal
): Promise<CrossrefMetadataResult | null> => {
  const cleanDoi = cleanDoiString(rawDoi);
  if (!cleanDoi) return null;

  const endpoint = `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`;
  const res = await fetch(endpoint, { signal });
  if (!res.ok) return null;

  const data = await res.json();
  const msg = data?.message;
  if (!msg) return null;

  const title = Array.isArray(msg.title) ? String(msg.title[0] || '').trim() : String(msg.title || '').trim();
  const rawAuthors = Array.isArray(msg.author) ? msg.author : [];
  const authorList: PublicationAuthor[] = rawAuthors
    .map((a: any, idx: number) => {
      const fullName = [a.given, a.family].filter(Boolean).join(' ').trim() || String(a.name || '').trim();
      if (!fullName) return null;
      return {
        name: fullName,
        order: idx + 1,
        role: idx === 0 ? 'First Author' : 'Co-Author',
      } as PublicationAuthor;
    })
    .filter(Boolean) as PublicationAuthor[];

  const firstAffiliation =
    rawAuthors.find((a: any) => Array.isArray(a.affiliation) && a.affiliation[0]?.name)?.affiliation?.[0]
      ?.name || '';

  const container = Array.isArray(msg['container-title']) ? msg['container-title'][0] : '';
  const publisherName = String(container || msg.publisher || '').trim();
  const issn_isbn =
    (Array.isArray(msg.ISSN) && msg.ISSN[0]) ||
    (Array.isArray(msg.ISBN) && msg.ISBN[0]) ||
    '';

  const dateParts: number[] | undefined =
    msg['published-print']?.['date-parts']?.[0] ||
    msg['published-online']?.['date-parts']?.[0] ||
    msg.published?.['date-parts']?.[0] ||
    msg.issued?.['date-parts']?.[0];

  const year = dateParts?.[0] ? String(dateParts[0]) : '';
  const publicationDate =
    dateParts && dateParts.length >= 3
      ? `${dateParts[0]}-${pad2(dateParts[1])}-${pad2(dateParts[2])}`
      : dateParts && dateParts.length === 2
      ? `${dateParts[0]}-${pad2(dateParts[1])}-01`
      : '';

  const abstract = msg.abstract
    ? String(msg.abstract)
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    : '';

  const resolvedDoi = String(msg.DOI || cleanDoi).trim();
  const manuscriptLink = String(msg.URL || (resolvedDoi ? `https://doi.org/${resolvedDoi}` : '')).trim();

  return {
    doi: resolvedDoi,
    title: title || undefined,
    authors: authorList.map((a) => a.name),
    authorList: authorList.length > 0 ? authorList : undefined,
    type: mapCrossrefWorkType(msg.type),
    publisherName: publisherName || undefined,
    affiliation: firstAffiliation ? String(firstAffiliation).trim() : undefined,
    issn_isbn: issn_isbn ? String(issn_isbn).trim() : undefined,
    volume: msg.volume ? String(msg.volume).trim() : undefined,
    issue: msg.issue ? String(msg.issue).trim() : undefined,
    pages: msg.page ? String(msg.page).trim() : undefined,
    year: year || undefined,
    publicationDate: publicationDate || undefined,
    manuscriptLink: manuscriptLink || undefined,
    abstract: abstract || undefined,
  };
};
