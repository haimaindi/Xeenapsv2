import Swal from 'sweetalert2';
import { TeachingSlideAttachment, TeachingVaultItem } from '@logic/types';
import {
  checkTeachingStorageQuota,
  createSafeTeachingId,
  deleteTeachingStorageFile,
  TEACHING_MAX_FILE_BYTES,
  uploadTeachingFileToS3,
} from '@logic/services/TeachingService';
import { showXeenapsToast, XEENAPS_SWAL_CONFIG } from '@logic/utils';
import { formatFileSizeLabel } from './teachingHelpers';

export const isStagedTeachingVaultItem = (item: TeachingVaultItem): boolean =>
  Boolean(item && item.type === 'FILE' && item._stagedFile && !item.fileId);

export const isStagedTeachingSlide = (slide: TeachingSlideAttachment): boolean =>
  Boolean(slide && slide._stagedFile && !slide.fileId);

export const revokeStagedTeachingPreviewUrl = (url?: string | null): void => {
  if (url && typeof url === 'string' && url.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore already revoked URLs
    }
  }
};

export const revokeStagedTeachingVaultItems = (items: TeachingVaultItem[]): void => {
  for (const item of items) {
    if (isStagedTeachingVaultItem(item)) {
      revokeStagedTeachingPreviewUrl(item._previewUrl);
    }
  }
};

export const revokeStagedTeachingSlides = (slides: TeachingSlideAttachment[]): void => {
  for (const slide of slides) {
    if (isStagedTeachingSlide(slide)) {
      revokeStagedTeachingPreviewUrl(slide._previewUrl);
    }
  }
};

export const stripTransientTeachingVaultFields = (
  items: TeachingVaultItem[]
): TeachingVaultItem[] =>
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

export const stripTransientTeachingSlideFields = (
  slides: TeachingSlideAttachment[]
): TeachingSlideAttachment[] =>
  slides.map((slide) => ({
    id: slide.id,
    title: slide.title,
    url: slide.url,
    fileId: slide.fileId,
    nodeId: slide.nodeId,
    nodeUrl: slide.nodeUrl,
    sizeBytes: slide.sizeBytes,
    mimeType: slide.mimeType,
  }));

const validateMaxUploadBytes = async (files: File[]): Promise<boolean> => {
  for (const file of files) {
    if (file.size > TEACHING_MAX_FILE_BYTES) {
      await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'error',
        title: 'File Too Large',
        text: `"${file.name}" (${formatFileSizeLabel(file.size)}) exceeds the 25 MB maximum upload limit.`,
      });
      return false;
    }
  }
  return true;
};

export const stageTeachingFilesLocally = async (
  fileList: FileList | File[],
  customLabel?: string
): Promise<TeachingVaultItem[] | null> => {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];

  if (!(await validateMaxUploadBytes(files))) return null;

  const nowIso = new Date().toISOString();
  return files.map((file) => ({
    id: createSafeTeachingId(),
    type: 'FILE' as const,
    label: files.length === 1 && customLabel?.trim() ? customLabel.trim() : file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    createdAt: nowIso,
    _stagedFile: file,
    _previewUrl: URL.createObjectURL(file),
  }));
};

export const stageTeachingSlideFilesLocally = async (
  fileList: FileList | File[]
): Promise<TeachingSlideAttachment[] | null> => {
  const files = Array.from(fileList || []);
  if (files.length === 0) return [];

  if (!(await validateMaxUploadBytes(files))) return null;

  return files.map((file) => ({
    id: createSafeTeachingId(),
    title: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    _stagedFile: file,
    _previewUrl: URL.createObjectURL(file),
  }));
};

export interface UploadedTeachingStorageRef {
  fileId?: string;
  nodeUrl?: string;
  sizeBytes?: number;
  nodeId?: string;
}

export const rollbackUploadedTeachingFiles = async (
  uploadedFiles: UploadedTeachingStorageRef[]
): Promise<void> => {
  if (!uploadedFiles.length) return;
  await Promise.allSettled(
    uploadedFiles
      .filter((f) => Boolean(f.fileId))
      .map((f) =>
        deleteTeachingStorageFile(f.fileId, f.nodeUrl, f.sizeBytes, f.nodeId)
      )
  );
};

export const commitStagedTeachingUploads = async (
  slides: TeachingSlideAttachment[],
  vaultItems: TeachingVaultItem[],
  onProgress?: (statusText: string) => void
): Promise<{
  ok: boolean;
  committedSlides: TeachingSlideAttachment[];
  committedVaultItems: TeachingVaultItem[];
  newlyUploadedFiles: UploadedTeachingStorageRef[];
}> => {
  const stagedSlides = slides.filter(isStagedTeachingSlide);
  const stagedVault = vaultItems.filter(isStagedTeachingVaultItem);

  if (stagedSlides.length === 0 && stagedVault.length === 0) {
    return {
      ok: true,
      committedSlides: stripTransientTeachingSlideFields(slides),
      committedVaultItems: stripTransientTeachingVaultFields(vaultItems),
      newlyUploadedFiles: [],
    };
  }

  const totalBytes =
    stagedSlides.reduce(
      (sum, s) => sum + (s._stagedFile?.size || s.sizeBytes || 0),
      0
    ) +
    stagedVault.reduce(
      (sum, v) => sum + (v._stagedFile?.size || v.sizeBytes || 0),
      0
    );

  onProgress?.('Checking storage quota...');
  let quotaResult: { ok: boolean; reason?: 'NO_CONFIG' | 'QUOTA_EXCEEDED' } = {
    ok: true,
  };
  try {
    quotaResult = await checkTeachingStorageQuota(totalBytes);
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
      committedSlides: slides,
      committedVaultItems: vaultItems,
      newlyUploadedFiles: [],
    };
  }

  const uploadedSlideById = new Map<string, TeachingSlideAttachment>();
  const uploadedVaultById = new Map<string, TeachingVaultItem>();
  const newlyUploadedFiles: UploadedTeachingStorageRef[] = [];

  const totalCount = stagedSlides.length + stagedVault.length;
  let currentIndex = 0;

  for (const staged of stagedSlides) {
    const file = staged._stagedFile;
    if (!file) continue;
    currentIndex += 1;
    onProgress?.(
      totalCount > 1
        ? `Uploading file ${currentIndex} of ${totalCount}...`
        : 'Uploading slide to storage...'
    );

    const uploaded = await uploadTeachingFileToS3(file);
    if (!uploaded) {
      await rollbackUploadedTeachingFiles(newlyUploadedFiles);
      showXeenapsToast(
        'error',
        `Failed to upload "${staged.title}". Check your storage configuration.`
      );
      return {
        ok: false,
        committedSlides: slides,
        committedVaultItems: vaultItems,
        newlyUploadedFiles: [],
      };
    }

    const committed: TeachingSlideAttachment = {
      id: staged.id || createSafeTeachingId(),
      title: staged.title || uploaded.fileName,
      fileId: uploaded.fileId,
      nodeId: uploaded.nodeId,
      nodeUrl: uploaded.nodeUrl,
      mimeType: uploaded.mimeType,
      sizeBytes: uploaded.sizeBytes,
    };
    uploadedSlideById.set(staged.id, committed);
    newlyUploadedFiles.push(committed);
  }

  for (const staged of stagedVault) {
    const file = staged._stagedFile;
    if (!file) continue;
    currentIndex += 1;
    onProgress?.(
      totalCount > 1
        ? `Uploading file ${currentIndex} of ${totalCount}...`
        : 'Uploading file to storage...'
    );

    const uploaded = await uploadTeachingFileToS3(file);
    if (!uploaded) {
      await rollbackUploadedTeachingFiles(newlyUploadedFiles);
      showXeenapsToast(
        'error',
        `Failed to upload "${staged.label}". Check your storage configuration.`
      );
      return {
        ok: false,
        committedSlides: slides,
        committedVaultItems: vaultItems,
        newlyUploadedFiles: [],
      };
    }

    const committed: TeachingVaultItem = {
      id: staged.id || createSafeTeachingId(),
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
      uploadedVaultById.set(staged.id, committed);
    }
    newlyUploadedFiles.push(committed);
  }

  revokeStagedTeachingSlides(stagedSlides);
  revokeStagedTeachingVaultItems(stagedVault);

  const nextCommittedSlides = slides.map((s) => {
    if (isStagedTeachingSlide(s) && s.id && uploadedSlideById.has(s.id)) {
      return uploadedSlideById.get(s.id)!;
    }
    return stripTransientTeachingSlideFields([s])[0];
  });

  const nextCommittedVault = vaultItems.map((v) => {
    if (isStagedTeachingVaultItem(v) && v.id && uploadedVaultById.has(v.id)) {
      return uploadedVaultById.get(v.id)!;
    }
    return stripTransientTeachingVaultFields([v])[0];
  });

  return {
    ok: true,
    committedSlides: nextCommittedSlides,
    committedVaultItems: nextCommittedVault,
    newlyUploadedFiles,
  };
};
