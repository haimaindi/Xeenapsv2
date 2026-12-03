import { UserProfile } from '@logic/types';
import { fetchProfileFromSupabase } from './ProfileSupabaseService';
import {
  createPresignedGetUrl,
  deleteFileFromS3Node,
  encodeStorageNodeCell,
  ensureStorageNodesHydrated,
  getActiveS3Config,
  parseStorageNodeCell,
  resolveNodeIdForConfig,
  resolvePresignedAssetUrl,
  resolveS3ConfigForFile,
  uploadFileToS3Node,
} from './s3StorageService';

export const isTigrisProfileNodeUrl = (nodeUrl?: string): boolean => {
  if (!nodeUrl) return false;
  const parsed = parseStorageNodeCell(nodeUrl);
  if (parsed.isTigris) return true;
  const clean = nodeUrl.trim();
  return clean === 'TIGRIS_S3' || clean.startsWith('TIGRIS_S3::');
};

export const extractTigrisProfileNodeUrl = (nodeUrl?: string): string => {
  if (!nodeUrl) return '';
  const parsed = parseStorageNodeCell(nodeUrl);
  if (parsed.url) return parsed.url;
  const clean = nodeUrl.trim();
  return clean.startsWith('TIGRIS_S3::') ? clean.slice('TIGRIS_S3::'.length) : '';
};

/**
 * XEENAPS PROFILE SERVICE
 * Handles:
 * 1. Academic name sanitization (front prefixes & back suffixes/degrees)
 * 2. Dynamic age calculation from date of birth
 * 3. Non-sensitive Profile Identifier generation
 * 4. Resilient profile photo upload/resolution/cleanup (Tigris S3, GAS, or compressed DataURL fallback)
 */

export const sanitizeAcademicName = (fullName?: string): string => {
  if (!fullName || !fullName.trim()) return 'Xeenaps User';

  // 1. Remove back suffixes/degrees after the first comma (e.g. ", S.Kom., M.Cs., Ph.D.")
  let cleaned = fullName.split(',')[0].trim();

  // 2. Repeatedly remove front academic, professional, or honorific prefixes
  const prefixPattern =
    /^(?:(?:Assoc\.|Asst\.|Prof\.|Dr\.|Drs\.|Dra\.|Ir\.|Ns\.|Apt\.|KH\.|K\.H\.|Hj\.|H\.|Mr\.|Mrs\.|Ms\.|Mx\.|Rev\.|Brigjen\.|Mayjen\.|Letjen\.|Jend\.|Kombes\.|[A-Za-zÀ-ÿ]{1,6}\.)\s*|\((?:H\.C\.|HC)\)\s*)+/i;

  let prev = '';
  while (cleaned !== prev) {
    prev = cleaned;
    cleaned = cleaned.replace(prefixPattern, '').trim();
  }

  // 3. Remove common trailing uncomma'd academic degree tokens if present
  const trailingDegreePattern =
    /(?:\s+(?:Ph\.?D\.?|M\.?D\.?|M\.?Sc\.?|M\.?Si\.?|M\.?Kom\.?|M\.?Pd\.?|M\.?T\.?|M\.?M\.?|M\.?B\.?A\.?|S\.?Kom\.?|S\.?Pd\.?|S\.?T\.?|S\.?E\.?|S\.?H\.?|S\.?Si\.?|S\.?Kep\.?|B\.?Sc\.?|B\.?A\.?|LL\.?M\.?|Ed\.?D\.?))+$/i;
  cleaned = cleaned.replace(trailingDegreePattern, '').trim();

  return cleaned || 'Xeenaps User';
};

export const getCleanedProfileName = async (): Promise<string> => {
  const profile = await fetchProfileFromSupabase();
  return sanitizeAcademicName(profile?.fullName);
};

export const calculateDynamicAge = (birthDate?: string): string => {
  if (!birthDate || !birthDate.trim()) return 'Not set';
  const dob = new Date(`${birthDate.trim()}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return 'Not set';

  const now = new Date();
  if (dob > now) return 'Invalid birth date';

  let years = now.getFullYear() - dob.getFullYear();
  let months = now.getMonth() - dob.getMonth();
  const days = now.getDate() - dob.getDate();

  if (days < 0) {
    months -= 1;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years < 0) return 'Invalid birth date';
  if (years === 0 && months === 0) return 'Under 1 month';
  if (months === 0) return `${years} ${years === 1 ? 'year' : 'years'}`;
  if (years === 0) return `${months} ${months === 1 ? 'month' : 'months'}`;
  return `${years} ${years === 1 ? 'year' : 'years'}, ${months} ${
    months === 1 ? 'month' : 'months'
  }`;
};

export const ensureProfileIdentifier = (existingId?: string): string => {
  const clean = (existingId || '').trim();
  if (clean) return clean;
  const randomCode = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `XNP-USR-${randomCode}`;
};

const compressProfileImage = async (
  file: File
): Promise<{ blob: Blob; dataUrl: string; ext: string }> => {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Invalid image file.'));
      image.src = objectUrl;
    });

    const maxDim = 384;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to initialize image processor.');
    }
    ctx.drawImage(img, 0, 0, width, height);

    const mimeType = 'image/jpeg';
    const dataUrl = canvas.toDataURL(mimeType, 0.84);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Image compression failed.'))),
        mimeType,
        0.84
      );
    });

    return { blob, dataUrl, ext: 'jpg' };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

export interface ProfilePhotoThumbnail {
  blob: Blob;
  dataUrl: string;
  ext: string;
}

export const createProfilePhotoThumbnail = async (
  file: File
): Promise<ProfilePhotoThumbnail> => compressProfileImage(file);

export const resolveProfilePhotoUrl = async (
  profile?: Partial<UserProfile> | null
): Promise<string> => {
  if (!profile) return '';
  const cleanFileId = String(profile.photoFileId || '').trim();
  const cleanNodeCell = String(profile.photoNodeUrl || '').trim();
  const isInline = cleanNodeCell === 'INLINE_DATA_URL';
  const isLegacyGas =
    cleanNodeCell.includes('script.google.com') ||
    cleanNodeCell.includes('googleusercontent.com');

  if (cleanFileId && !isInline && !isLegacyGas) {
    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const parsed = parseStorageNodeCell(cleanNodeCell);
      const explicitNodeUrl = extractTigrisProfileNodeUrl(cleanNodeCell);
      const signed = await resolvePresignedAssetUrl(
        cleanFileId,
        explicitNodeUrl || undefined,
        86400,
        parsed.nodeId
      );
      if (signed) return signed;
    } catch {
      // Fallback to stored photoUrl
    }
  }
  return profile.photoUrl || '';
};

export const uploadProfilePhoto = async (
  source: File | ProfilePhotoThumbnail
): Promise<{
  photoUrl: string;
  fileId: string;
  nodeUrl: string;
  nodeId?: string;
  sizeBytes?: number;
} | null> => {
  try {
    const { blob, dataUrl, ext } =
      source instanceof File ? await compressProfileImage(source) : source;

    await ensureStorageNodesHydrated().catch(() => {});
    const s3Config = getActiveS3Config();
    if (s3Config) {
      const compressedFile = new File(
        [blob],
        `profile_avatar_${Date.now()}.${ext}`,
        { type: 'image/jpeg' }
      );
      const uploaded = await uploadFileToS3Node(
        compressedFile,
        s3Config
      );
      if (uploaded.status === 'success' && uploaded.fileId) {
        const nodeId = uploaded.nodeId || resolveNodeIdForConfig(s3Config);
        const sizeBytes = uploaded.sizeBytes ?? blob.size;
        const presigned = await createPresignedGetUrl(
          uploaded.fileId,
          86400,
          { nodeId, nodeUrl: uploaded.storageNodeUrl }
        );
        const encodedNodeUrl = encodeStorageNodeCell({
          url: uploaded.storageNodeUrl,
          nodeId,
          sizeBytes,
        });
        return {
          photoUrl: presigned || uploaded.publicOrPresignedUrl || dataUrl,
          fileId: uploaded.fileId,
          nodeUrl: encodedNodeUrl,
          nodeId,
          sizeBytes,
        };
      }
    }

    return {
      photoUrl: dataUrl,
      fileId: '',
      nodeUrl: 'INLINE_DATA_URL',
    };
  } catch (e) {
    console.error('Upload Profile Photo Failed:', e);
    return null;
  }
};

export const deleteProfilePhoto = async (
  fileId: string,
  nodeUrl: string,
  sizeBytes?: number,
  nodeId?: string
): Promise<boolean> => {
  if (!fileId) return true;
  try {
    const parsed = parseStorageNodeCell(nodeUrl);
    const effectiveNodeId = nodeId || parsed.nodeId;
    const effectiveSize = sizeBytes ?? parsed.sizeBytes;
    if (isTigrisProfileNodeUrl(nodeUrl)) {
      await ensureStorageNodesHydrated().catch(() => {});
      const explicitNodeUrl = extractTigrisProfileNodeUrl(nodeUrl);
      const cfg = resolveS3ConfigForFile({
        nodeId: effectiveNodeId,
        nodeUrl: explicitNodeUrl || fileId,
      });
      return await deleteFileFromS3Node(fileId, cfg, effectiveSize, effectiveNodeId);
    }
    const targetUrl = parsed.url || nodeUrl;
    if (!targetUrl || targetUrl === 'INLINE_DATA_URL' || !/^https?:\/\//i.test(targetUrl)) return true;
    const res = await fetch(targetUrl, {
      method: 'POST',
      body: JSON.stringify({ action: 'deleteRemoteFiles', fileIds: [fileId] }),
    });
    const result = await res.json();
    return result.status === 'success';
  } catch {
    return false;
  }
};
