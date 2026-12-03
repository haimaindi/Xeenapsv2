import Swal from 'sweetalert2';
import { PublicationVaultItem } from '@logic/types';
import {
  checkPublicationStorageQuota,
  createSafePublicationId,
  deletePublicationStorageFile,
  PUBLICATION_MAX_FILE_BYTES,
  uploadPublicationFileToS3,
} from '@logic/services/PublicationService';
import { showXeenapsToast, XEENAPS_SWAL_CONFIG } from '@logic/utils';
import { formatFileSizeLabel } from './publicationHelpers';

export const isStagedPublicationVaultItem = (item: PublicationVaultItem): boolean =>
  Boolean(item && item.type === 'FILE' && item._stagedFile && !item.fileId);

export const revokeStagedPublicationVaultItemPreview = (
  item?: PublicationVaultItem | null
): void => {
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

export const revokeStagedPublicationVaultItems = (
  items: PublicationVaultItem[]
): void => {
  for (const item of items) {
    if (isStagedPublicationVaultItem(item)) {
      revokeStagedPublicationVaultItemPreview(item);
    }
  }
};

export const stripTransientPublicationVaultFields = (
  items: PublicationVaultItem[]
): PublicationVaultItem[] =>
  items.map((item) => ({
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
  }));

export const stagePublicationFilesLocally = async (
  fileList: FileList | File[],
  customLabel?: string
): Promise<PublicationVaultItem[] | null> => {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];

  for (const file of files) {
    if (file.size > PUBLICATION_MAX_FILE_BYTES) {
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
    id: createSafePublicationId(),
    type: 'FILE' as const,
    label: files.length === 1 && customLabel?.trim() ? customLabel.trim() : file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    createdAt: nowIso,
    _stagedFile: file,
    _previewUrl: URL.createObjectURL(file),
  }));
};

export const commitStagedPublicationVaultUploads = async (
  items: PublicationVaultItem[],
  onProgress?: (statusText: string) => void
): Promise<{
  ok: boolean;
  committedItems: PublicationVaultItem[];
  newlyUploadedFiles: PublicationVaultItem[];
}> => {
  const stagedItems = items.filter(isStagedPublicationVaultItem);
  if (stagedItems.length === 0) {
    return {
      ok: true,
      committedItems: stripTransientPublicationVaultFields(items),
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
    quotaResult = await checkPublicationStorageQuota(totalBytes);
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

  const uploadedById = new Map<string, PublicationVaultItem>();
  const newlyUploadedFiles: PublicationVaultItem[] = [];

  for (let idx = 0; idx < stagedItems.length; idx += 1) {
    const staged = stagedItems[idx];
    const file = staged._stagedFile;
    if (!file) continue;

    onProgress?.(
      stagedItems.length > 1
        ? `Uploading file ${idx + 1} of ${stagedItems.length}...`
        : 'Uploading file to storage...'
    );

    const uploaded = await uploadPublicationFileToS3(file);
    if (!uploaded) {
      if (newlyUploadedFiles.length > 0) {
        await Promise.allSettled(
          newlyUploadedFiles.map((item) =>
            deletePublicationStorageFile(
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

    const committedItem: PublicationVaultItem = {
      id: staged.id || createSafePublicationId(),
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
    revokeStagedPublicationVaultItemPreview(staged);
  }

  const nextCommitted = items.map((item) => {
    if (
      isStagedPublicationVaultItem(item) &&
      item.id &&
      uploadedById.has(item.id)
    ) {
      return uploadedById.get(item.id)!;
    }
    return stripTransientPublicationVaultFields([item])[0];
  });

  return {
    ok: true,
    committedItems: nextCommitted,
    newlyUploadedFiles,
  };
};

export const rollbackUploadedPublicationVaultFiles = async (
  uploadedFiles: PublicationVaultItem[]
): Promise<void> => {
  if (!uploadedFiles.length) return;
  await Promise.allSettled(
    uploadedFiles
      .filter((f) => Boolean(f.fileId))
      .map((f) =>
        deletePublicationStorageFile(f.fileId, f.nodeUrl, f.sizeBytes, f.nodeId)
      )
  );
};
