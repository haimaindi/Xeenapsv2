import { NoteAttachment, NoteColorTheme, NoteContent, NoteItem } from '@logic/types';
import {
  fetchNotesPaginatedFromSupabase,
  fetchNoteByIdFromSupabase,
  upsertNoteToSupabase,
  patchNoteMetadataInSupabase,
  deleteNoteFromSupabase,
  fetchNoteContentFallbackFromSupabase,
} from './NoteSupabaseService';
import { isValidS3AssetKey } from './unifiedStorageService';
import {
  getCachedS3Shard,
  setCachedS3Shard,
  deleteCachedS3Shard,
} from './libraryCacheService';
import {
  uploadFileToS3Node,
  readTextFileFromS3,
  deleteFileFromS3Node,
  resolveS3ConfigForFile,
  ensureStorageNodesHydrated,
  getActiveS3Config,
  createPresignedGetUrl,
  getS3FileUrl,
  encodeStorageNodeCell,
  parseStorageNodeCell,
  resolveNodeIdForConfig,
} from './s3StorageService';

export const createSafeNoteUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

export const stripNoteHtmlToPlainText = (html: string): string => {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const text = (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
      return text;
    } catch {
      // Fallback regex strip below
    }
  }
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const buildNotePreviewText = (html: string, maxLen: number = 180): string => {
  const plain = stripNoteHtmlToPlainText(html);
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen).trim()}...`;
};

export const buildNoteSearchIndex = (
  label: string,
  html: string,
  attachments: NoteAttachment[],
  tags: string[] = []
): string => {
  const plainBody = stripNoteHtmlToPlainText(html).slice(0, 750);
  const attText = attachments
    .map((a) => `${a.label || ''} ${a.url || ''}`.trim())
    .filter(Boolean)
    .join(' ');
  const tagText = tags.join(' ');
  return [label, plainBody, attText, tagText]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
};

export const fetchNotesPaginated = async (
  page: number = 1,
  limit: number = 40,
  search: string = '',
  collectionId: string = '',
  sortKey: string = 'updated_at',
  sortDir: string = 'desc',
  onlyFavorites: boolean = false
): Promise<{ items: NoteItem[]; totalCount: number; fromDatabase: boolean }> => {
  return await fetchNotesPaginatedFromSupabase(
    page,
    limit,
    search,
    collectionId,
    sortKey,
    sortDir,
    onlyFavorites
  );
};

export const fetchNoteById = async (id: string): Promise<NoteItem | null> => {
  return await fetchNoteByIdFromSupabase(id);
};

export const fetchNoteContent = async (
  noteOrJsonId: NoteItem | string,
  nodeUrl?: string,
  signal?: AbortSignal
): Promise<NoteContent | null> => {
  const noteObj = typeof noteOrJsonId === 'string' ? null : noteOrJsonId;
  const noteJsonId = typeof noteOrJsonId === 'string' ? noteOrJsonId : noteOrJsonId.noteJsonId;
  const storageNodeUrl = nodeUrl || noteObj?.storageNodeUrl || '';

  if (noteObj?.contentJson) {
    return noteObj.contentJson;
  }

  if (isValidS3AssetKey(noteJsonId)) {
    const cached = await getCachedS3Shard<NoteContent>(noteJsonId);
    if (cached && (typeof cached.description === 'string' || Array.isArray(cached.attachments))) {
      return cached;
    }

    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const parsed = parseStorageNodeCell(storageNodeUrl);
      const effectiveNodeId = parsed.nodeId;
      const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsed.url || noteJsonId });
      let s3Res = await readTextFileFromS3(noteJsonId, cfg, signal);
      if (!s3Res.success && storageNodeUrl && !signal?.aborted) {
        s3Res = await readTextFileFromS3(noteJsonId, undefined, signal);
      }

      if (s3Res.success && s3Res.content) {
        const parsed = JSON.parse(s3Res.content);
        const normalized: NoteContent = {
          description: String(parsed?.description || ''),
          attachments: Array.isArray(parsed?.attachments) ? parsed.attachments : [],
        };
        await setCachedS3Shard(noteJsonId, 'note', normalized);
        return normalized;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      console.warn('[NoteService] Failed to read note shard from S3:', err);
    }
  }

  if (noteObj?.id) {
    return await fetchNoteContentFallbackFromSupabase(noteObj.id);
  }

  return null;
};

export const saveNote = async (
  item: NoteItem,
  content: NoteContent,
  options?: { contentDirty?: boolean }
): Promise<{ item: NoteItem; savedToDb: boolean; shardedToS3: boolean } | null> => {
  try {
    const nowIso = new Date().toISOString();
    const noteId = item.id || createSafeNoteUuid();
    const cleanAttachments = Array.isArray(content.attachments) ? content.attachments : [];
    const cleanContent: NoteContent = {
      description: String(content.description || ''),
      attachments: cleanAttachments,
    };

    const label = (item.label || '').trim() || 'Untitled Note';
    const previewText = buildNotePreviewText(cleanContent.description, 180);
    const searchIndex = buildNoteSearchIndex(label, cleanContent.description, cleanAttachments, item.tags);

    let noteJsonId = item.noteJsonId || '';
    let storageNodeUrl = item.storageNodeUrl || '';
    let shardedToS3 = isValidS3AssetKey(noteJsonId);
    const shouldWriteS3 = options?.contentDirty !== false || !shardedToS3;

    if (shouldWriteS3) {
      try {
        await ensureStorageNodesHydrated().catch(() => {});
        const activeConfig = getActiveS3Config();
        if (activeConfig) {
          const payloadJson = JSON.stringify({
            version: 1,
            id: noteId,
            updatedAt: nowIso,
            description: cleanContent.description,
            attachments: cleanAttachments,
          });
          const blob = new Blob([payloadJson], { type: 'application/json;charset=utf-8' });
          const file = new File([blob], `note_${noteId}_${Date.now()}.json`, {
            type: 'application/json',
          });
          const uploadRes = await uploadFileToS3Node(file, activeConfig);
          if (uploadRes.status === 'success' && isValidS3AssetKey(uploadRes.fileId)) {
            await setCachedS3Shard(uploadRes.fileId, 'note', cleanContent);

            const sizeBytes = uploadRes.sizeBytes ?? blob.size;
            const nodeId = uploadRes.nodeId || resolveNodeIdForConfig(activeConfig);
            noteJsonId = uploadRes.fileId;
            storageNodeUrl = encodeStorageNodeCell({
              url: uploadRes.storageNodeUrl,
              nodeId,
              sizeBytes,
            });
            shardedToS3 = true;
          }
        }
      } catch (err) {
        console.warn('[NoteService] S3 note shard upload skipped, using Supabase fallback:', err);
      }
    }

    const updatedItem: NoteItem = {
      ...item,
      id: noteId,
      label,
      previewText,
      attachmentsCount: cleanAttachments.length,
      noteJsonId,
      storageNodeUrl,
      searchIndex,
      contentJson: shardedToS3 ? undefined : cleanContent,
      createdAt: item.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const upsertRes = await upsertNoteToSupabase(updatedItem);
    if (!upsertRes.success) {
      if (shardedToS3 && noteJsonId && noteJsonId !== item.noteJsonId) {
        const newlyCreatedMeta = parseStorageNodeCell(storageNodeUrl);
        const rollbackCfg = resolveS3ConfigForFile({
          nodeId: newlyCreatedMeta.nodeId,
          nodeUrl: newlyCreatedMeta.url || noteJsonId,
        });
        await deleteFileFromS3Node(
          noteJsonId,
          rollbackCfg,
          newlyCreatedMeta.sizeBytes,
          newlyCreatedMeta.nodeId
        ).catch(() => false);
        void deleteCachedS3Shard(noteJsonId);
      }
      return null;
    }

    if (
      shardedToS3 &&
      item.noteJsonId &&
      isValidS3AssetKey(item.noteJsonId) &&
      item.noteJsonId !== noteJsonId
    ) {
      const oldMeta = parseStorageNodeCell(item.storageNodeUrl);
      const oldCfg = resolveS3ConfigForFile({
        nodeId: oldMeta.nodeId,
        nodeUrl: oldMeta.url || item.noteJsonId,
      });
      await deleteCachedS3Shard(item.noteJsonId).catch(() => {});
      await deleteFileFromS3Node(
        item.noteJsonId,
        oldCfg,
        oldMeta.sizeBytes,
        oldMeta.nodeId
      ).catch(() => false);
    }

    return {
      item: updatedItem,
      savedToDb: upsertRes.savedToDb,
      shardedToS3,
    };
  } catch (err) {
    console.error('[NoteService] Save Note Failed:', err);
    return null;
  }
};

export const toggleNoteFavorite = async (
  note: NoteItem
): Promise<{ item: NoteItem; savedToDb: boolean }> => {
  const nextFav = !note.isFavorite;
  const updated: NoteItem = {
    ...note,
    isFavorite: nextFav,
    updatedAt: new Date().toISOString(),
  };
  const res = await patchNoteMetadataInSupabase(note.id, { isFavorite: nextFav });
  return { item: updated, savedToDb: res.savedToDb };
};

export const updateNoteColor = async (
  note: NoteItem,
  noteColor: NoteColorTheme
): Promise<{ item: NoteItem; savedToDb: boolean }> => {
  const updated: NoteItem = {
    ...note,
    noteColor,
    updatedAt: new Date().toISOString(),
  };
  const res = await patchNoteMetadataInSupabase(note.id, { noteColor });
  return { item: updated, savedToDb: res.savedToDb };
};

export const deleteNoteComplete = async (note: NoteItem): Promise<boolean> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});

    let fileAttachments: NoteAttachment[] = [];
    if (note.contentJson?.attachments) {
      fileAttachments = note.contentJson.attachments;
    } else if (isValidS3AssetKey(note.noteJsonId)) {
      const cached = await getCachedS3Shard<NoteContent>(note.noteJsonId);
      if (cached?.attachments) {
        fileAttachments = cached.attachments;
      } else {
        try {
          const meta = parseStorageNodeCell(note.storageNodeUrl);
          const cfg = resolveS3ConfigForFile({ nodeId: meta.nodeId, nodeUrl: meta.url || note.noteJsonId });
          const s3Res = await readTextFileFromS3(note.noteJsonId, cfg);
          if (s3Res.success && s3Res.content) {
            const parsed = JSON.parse(s3Res.content);
            if (Array.isArray(parsed?.attachments)) {
              fileAttachments = parsed.attachments;
            }
          }
        } catch {
          // ignore
        }
      }
    }

    if (isValidS3AssetKey(note.noteJsonId)) {
      await deleteCachedS3Shard(note.noteJsonId);
      const meta = parseStorageNodeCell(note.storageNodeUrl);
      const cfg = resolveS3ConfigForFile({ nodeId: meta.nodeId, nodeUrl: meta.url || note.noteJsonId });
      await deleteFileFromS3Node(note.noteJsonId, cfg, meta.sizeBytes, meta.nodeId).catch(() => false);
    }

    for (const att of fileAttachments) {
      if (att.type === 'FILE' && att.fileId && isValidS3AssetKey(att.fileId)) {
        const attMeta = parseStorageNodeCell(att.nodeUrl);
        const effectiveNodeId = att.nodeId || attMeta.nodeId;
        const effectiveSize = att.sizeBytes ?? attMeta.sizeBytes;
        const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: attMeta.url || att.fileId });
        await deleteFileFromS3Node(att.fileId, cfg, effectiveSize, effectiveNodeId).catch(() => false);
      }
    }

    return await deleteNoteFromSupabase(note.id);
  } catch (err) {
    console.warn('[NoteService] Delete warning:', err);
    return await deleteNoteFromSupabase(note.id);
  }
};

export const deleteNote = async (id: string): Promise<boolean> => {
  return await deleteNoteFromSupabase(id);
};

export const uploadNoteAttachment = async (
  file: File
): Promise<{ fileId: string; nodeId?: string; nodeUrl: string; mimeType: string; sizeBytes: number } | null> => {
  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const activeConfig = getActiveS3Config();
    if (!activeConfig) {
      throw new Error('S3 storage node is not configured. Configure Storage in Settings first.');
    }

    const res = await uploadFileToS3Node(file, activeConfig);
    if (res.status === 'success' && isValidS3AssetKey(res.fileId)) {
      return {
        fileId: res.fileId,
        nodeId: res.nodeId || resolveNodeIdForConfig(activeConfig),
        nodeUrl: res.storageNodeUrl,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: res.sizeBytes ?? file.size,
      };
    }
    return null;
  } catch (err) {
    console.error('[NoteService] Attachment upload failed:', err);
    return null;
  }
};

export const deleteUploadedNoteAttachment = async (att: NoteAttachment): Promise<void> => {
  if (att.type !== 'FILE' || !att.fileId || !isValidS3AssetKey(att.fileId)) return;
  try {
    await ensureStorageNodesHydrated().catch(() => {});
    const parsed = parseStorageNodeCell(att.nodeUrl);
    const effectiveNodeId = att.nodeId || parsed.nodeId;
    const effectiveSize = att.sizeBytes ?? parsed.sizeBytes;
    const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsed.url || att.fileId });
    await deleteFileFromS3Node(att.fileId, cfg, effectiveSize, effectiveNodeId);
  } catch {
    // Non-blocking cleanup
  }
};

export const resolveNoteAttachmentUrl = async (att: NoteAttachment): Promise<string | null> => {
  if (att.url && /^https?:\/\//i.test(att.url.trim())) {
    return att.url.trim();
  }
  if (att.fileId && isValidS3AssetKey(att.fileId)) {
    try {
      await ensureStorageNodesHydrated().catch(() => {});
      const parsed = parseStorageNodeCell(att.nodeUrl);
      const effectiveNodeId = att.nodeId || parsed.nodeId;
      const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsed.url || att.fileId });
      const signed = await createPresignedGetUrl(att.fileId, 3600, cfg);
      if (signed) return signed;
      return getS3FileUrl(att.fileId, cfg);
    } catch {
      return null;
    }
  }
  return null;
};
