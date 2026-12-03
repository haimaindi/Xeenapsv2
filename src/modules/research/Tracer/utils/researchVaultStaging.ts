import Swal from 'sweetalert2';
import { ResearchVaultItem } from '@logic/types';
import {
  checkResearchStorageQuota,
  createSafeResearchId,
  deleteResearchStorageFile,
  RESEARCH_MAX_FILE_BYTES,
  uploadResearchFileToS3,
} from '@logic/services/TracerService';
import { showXeenapsToast, XEENAPS_SWAL_CONFIG } from '@logic/utils';
import { formatFileSizeLabel } from './researchHelpers';

export const isStagedVaultItem = (item: ResearchVaultItem): boolean =>
  Boolean(item && item.type === 'FILE' && item._stagedFile && !item.fileId);

export const revokeStagedVaultItemPreview = (item?: ResearchVaultItem | null): void => {
  if (
    item?._previewUrl &&
    typeof item._previewUrl === 'string' &&
    item._previewUrl.startsWith('blob:')
  ) {
    try {
      URL.revokeObjectURL(item._previewUrl);
    } catch {
      // Ignore already revoked URLs
    }
  }
};

export const revokeStagedVaultItems = (items: ResearchVaultItem[]): void => {
  for (const item of items) {
    if (isStagedVaultItem(item)) {
      revokeStagedVaultItemPreview(item);
    }
  }
};

export const stripTransientVaultFields = (
  items: ResearchVaultItem[]
): ResearchVaultItem[] =>
  items.map((item) => {
    const clean: ResearchVaultItem = {
      id: item.id,
      type: item.type,
      label: item.label,
      url: item.url,
      fileId: item.fileId,
      nodeId: item.nodeId,
      nodeUrl: item.nodeUrl,
      sizeBytes: item.sizeBytes,
      mimeType: item.mimeType,
      createdAt: item.createdAt,
    };
    return clean;
  });

export const stageResearchFilesLocally = async (
  fileList: FileList | File[],
  customLabel?: string
): Promise<ResearchVaultItem[] | null> => {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];

  for (const file of files) {
    if (file.size > RESEARCH_MAX_FILE_BYTES) {
      await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'error',
        title: 'File Too Large',
        text: `"${file.name}" (${formatFileSizeLabel(file.size)}) exceeds the 25 MB maximum upload limit.`,
      });
      return null;
    }
  }

  const nowIso = new Date().toISOString();
  return files.map((file) => ({
    id: createSafeResearchId(),
    type: 'FILE' as const,
    label: files.length === 1 && customLabel?.trim() ? customLabel.trim() : file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    createdAt: nowIso,
    _stagedFile: file,
    _previewUrl: URL.createObjectURL(file),
  }));
};

export const commitStagedVaultUploads = async (
  items: ResearchVaultItem[],
  onProgress?: (statusText: string) => void
): Promise<{
  ok: boolean;
  committedItems: ResearchVaultItem[];
  newlyUploadedFiles: ResearchVaultItem[];
}> => {
  const stagedItems = items.filter(isStagedVaultItem);
  if (stagedItems.length === 0) {
    return {
      ok: true,
      committedItems: stripTransientVaultFields(items),
      newlyUploadedFiles: [],
    };
  }

  const totalBytes = stagedItems.reduce(
    (sum, item) => sum + (item._stagedFile?.size || item.sizeBytes || 0),
    0
  );

  onProgress?.('Checking storage quota...');
  let quotaResult: { ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' } = {
    ok: true,
  };
  try {
    quotaResult = await checkResearchStorageQuota(totalBytes);
  } catch {
    quotaResult = { ok: false, reason: 'NO_CONFIG' };
  }

  if (!quotaResult.ok) {
    await Swal.fire({
      ...XEENAPS_SWAL_CONFIG,
      icon: 'warning',
      title:
        quotaResult.reason === 'NO_CONFIG' ? 'Storage Not Configured' : 'Storage Full',
      text:
        quotaResult.reason === 'NO_CONFIG'
          ? 'Please configure an active S3 storage node in Settings before saving uploaded files.'
          : 'Your remaining storage quota is insufficient for these staged files.',
    });
    return {
      ok: false,
      committedItems: items,
      newlyUploadedFiles: [],
    };
  }

  const uploadedById = new Map<string, ResearchVaultItem>();
  const newlyUploadedFiles: ResearchVaultItem[] = [];

  for (let idx = 0; idx < stagedItems.length; idx += 1) {
    const staged = stagedItems[idx];
    const file = staged._stagedFile;
    if (!file) continue;

    onProgress?.(
      stagedItems.length > 1
        ? `Uploading file ${idx + 1} of ${stagedItems.length}...`
        : 'Uploading file to storage...'
    );

    const uploaded = await uploadResearchFileToS3(file);
    if (!uploaded) {
      if (newlyUploadedFiles.length > 0) {
        await Promise.allSettled(
          newlyUploadedFiles.map((item) =>
            deleteResearchStorageFile(
              item.fileId,
              item.nodeUrl,
              item.sizeBytes,
              item.nodeId
            )
          )
        );
      }
      showXeenapsToast(
        'error',
        `Failed to upload "${staged.label}". Check your storage configuration.`
      );
      return {
        ok: false,
        committedItems: items,
        newlyUploadedFiles: [],
      };
    }

    const committedItem: ResearchVaultItem = {
      id: staged.id || createSafeResearchId(),
      type: 'FILE',
      label: staged.label || uploaded.fileName,
      fileId: uploaded.fileId,
      nodeId: uploaded.nodeId,
      nodeUrl: uploaded.nodeUrl,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
      createdAt: staged.createdAt || new Date().toISOString(),
    };

    if (staged.id) {
      uploadedById.set(staged.id, committedItem);
    }
    newlyUploadedFiles.push(committedItem);
  }

  for (const staged of stagedItems) {
    revokeStagedVaultItemPreview(staged);
  }

  const nextCommitted = items.map((item) => {
    if (isStagedVaultItem(item) && item.id && uploadedById.has(item.id)) {
      return uploadedById.get(item.id)!;
    }
    return stripTransientVaultFields([item])[0];
  });

  return {
    ok: true,
    committedItems: nextCommitted,
    newlyUploadedFiles,
  };
};

export const rollbackUploadedVaultFiles = async (
  uploadedFiles: ResearchVaultItem[]
): Promise<void> => {
  if (!uploadedFiles.length) return;
  await Promise.allSettled(
    uploadedFiles
      .filter((f) => Boolean(f.fileId))
      .map((f) => deleteResearchStorageFile(f.fileId, f.nodeUrl, f.sizeBytes, f.nodeId))
  );
};
