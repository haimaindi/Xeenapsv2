import { getSupabase } from './supabaseClient';
import { PdfAnnotation } from '@logic/types';
import { getUserTimezone } from '@logic/utils';

/**
 * PDF ANNOTATION SUPABASE SERVICE
 * Non-destructive Zotero/Mendeley coordinate-based layering.
 * Handles storage & retrieval of annotations with automatic client-side fallback
 * for Sandbox testing, local files, and offline resilience.
 */

const getLocalStorageKey = (libraryId: string): string => `xeenaps_annotations_${libraryId}`;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const isValidUuid = (value?: string | null): boolean => {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
};

export const createSafeUuid = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const normalizeAnnotationForDb = (annotation: PdfAnnotation): PdfAnnotation => {
  const safeId = isValidUuid(annotation.id) ? annotation.id : createSafeUuid();
  return {
    ...annotation,
    id: safeId,
  };
};

export interface AnnotationBatchSyncResult {
  success: boolean;
  annotations: PdfAnnotation[];
  errorMessage?: string;
  schemaOutOfSync?: boolean;
}

export const fetchAnnotationsForLibrary = async (libraryId: string): Promise<PdfAnnotation[]> => {
  if (!libraryId) return [];

  // Local / Sandbox items fall back to LocalStorage
  if (libraryId.startsWith('sandbox-') || libraryId.startsWith('local-') || libraryId.startsWith('demo-')) {
    try {
      const stored = localStorage.getItem(getLocalStorageKey(libraryId));
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  const client = getSupabase();
  if (!client) {
    try {
      const stored = localStorage.getItem(getLocalStorageKey(libraryId));
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  try {
    const { data, error } = await client
      .from('library_annotations')
      .select('*')
      .eq('library_id', libraryId)
      .order('page_number', { ascending: true })
      .order('created_at', { ascending: true });

    if (error) {
      console.warn('[Annotations Service] Supabase query failed, checking fallback:', error.message);
      const stored = localStorage.getItem(getLocalStorageKey(libraryId));
      return stored ? JSON.parse(stored) : [];
    }

    if (data && data.length > 0) {
      return data.map((row: any): PdfAnnotation => ({
        id: row.id,
        libraryId: row.library_id,
        pageNumber: row.page_number,
        type: row.type || 'highlight',
        color: row.color || '#FED400',
        rects: Array.isArray(row.rects) ? row.rects : (row.rects?.rects || []),
        points: row.rects?.points || row.points || [],
        strokeWidth: row.rects?.strokeWidth || row.stroke_width || 2,
        selectedText: row.selected_text || '',
        comment: row.comment || '',
        tags: Array.isArray(row.tags) ? row.tags : [],
        attachments: Array.isArray(row.attachments) ? row.attachments : [],
        createdDatetime: row.created_datetime,
        updatedDatetime: row.updated_datetime,
        createdAt: row.created_at,
        createdBy: row.created_by
      }));
    }

    // Secondary fallback
    const stored = localStorage.getItem(getLocalStorageKey(libraryId));
    return stored ? JSON.parse(stored) : [];
  } catch (err) {
    console.warn('[Annotations Service] Error fetching annotations:', err);
    try {
      const stored = localStorage.getItem(getLocalStorageKey(libraryId));
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }
};

export const saveAnnotationToSupabase = async (annotation: PdfAnnotation): Promise<PdfAnnotation | null> => {
  const normalized = normalizeAnnotationForDb(annotation);
  const libraryId = normalized.libraryId || 'sandbox-default';

  // Always update LocalStorage cache
  try {
    const localKey = getLocalStorageKey(libraryId);
    const existing: PdfAnnotation[] = JSON.parse(localStorage.getItem(localKey) || '[]');
    const filtered = existing.filter(a => a.id !== annotation.id && a.id !== normalized.id);
    filtered.push(normalized);
    localStorage.setItem(localKey, JSON.stringify(filtered));
  } catch (localErr) {
    console.warn('[Annotations Service] LocalStorage save warning:', localErr);
  }

  // If local or sandbox, return immediately
  if (libraryId.startsWith('sandbox-') || libraryId.startsWith('local-') || libraryId.startsWith('demo-')) {
    return normalized;
  }

  const client = getSupabase();
  if (!client) return normalized;

  try {
    const rectsPayload = normalized.points && normalized.points.length > 0
      ? { rects: normalized.rects, points: normalized.points, strokeWidth: normalized.strokeWidth || 2 }
      : normalized.rects;

    const nowIso = new Date().toISOString();
    const tz = getUserTimezone();
    const payload = {
      id: normalized.id,
      library_id: normalized.libraryId,
      page_number: normalized.pageNumber,
      type: normalized.type,
      color: normalized.color,
      rects: rectsPayload,
      selected_text: normalized.selectedText || '',
      comment: normalized.comment || '',
      tags: normalized.tags || [],
      attachments: normalized.attachments || [],
      created_datetime: normalized.createdDatetime || nowIso,
      updated_datetime: nowIso,
      updated_at: nowIso,
      created_by: 'admin-01',
      updated_by: 'admin-01',
      created_timezone: tz,
      updated_timezone: tz,
    };

    const { data, error } = await client
      .from('library_annotations')
      .upsert(payload, { onConflict: 'id' })
      .select()
      .single();

    if (error) {
      console.warn('[Annotations Service] Supabase upsert error (saved locally):', error.message);
      return normalized;
    }

    return {
      ...normalized,
      id: data.id || normalized.id,
      createdAt: data.created_at
    };
  } catch (err) {
    console.warn('[Annotations Service] Error saving annotation to DB:', err);
    return normalized;
  }
};

export const syncAnnotationsBatchWithDetails = async (
  annotations: PdfAnnotation[],
  libraryId: string
): Promise<AnnotationBatchSyncResult> => {
  if (!libraryId) {
    return { success: false, annotations, errorMessage: 'Missing library item ID.' };
  }

  const normalizedAnnotations = annotations.map(normalizeAnnotationForDb);

  // Always update LocalStorage cache first
  try {
    const localKey = getLocalStorageKey(libraryId);
    localStorage.setItem(localKey, JSON.stringify(normalizedAnnotations));
  } catch (localErr) {
    console.warn('[Annotations Service] LocalStorage batch save warning:', localErr);
  }

  if (libraryId.startsWith('sandbox-') || libraryId.startsWith('local-') || libraryId.startsWith('demo-')) {
    return { success: true, annotations: normalizedAnnotations };
  }

  const client = getSupabase();
  if (!client) {
    return { success: true, annotations: normalizedAnnotations };
  }

  if (!isValidUuid(libraryId)) {
    return {
      success: false,
      annotations: normalizedAnnotations,
      errorMessage: 'Library ID is not a valid UUID.',
    };
  }

  try {
    const nowIso = new Date().toISOString();
    const tz = getUserTimezone();

    if (normalizedAnnotations.length > 0) {
      const payloads = normalizedAnnotations.map((a) => ({
        id: a.id,
        library_id: libraryId,
        page_number: a.pageNumber,
        type: a.type,
        color: a.color,
        rects:
          a.points && a.points.length > 0
            ? { rects: a.rects, points: a.points, strokeWidth: a.strokeWidth || 2 }
            : a.rects,
        selected_text: a.selectedText || '',
        comment: a.comment || '',
        tags: a.tags || [],
        attachments: a.attachments || [],
        created_datetime: a.createdDatetime || nowIso,
        updated_datetime: nowIso,
        updated_at: nowIso,
        created_by: 'admin-01',
        updated_by: 'admin-01',
        created_timezone: tz,
        updated_timezone: tz,
      }));

      // 1. Upsert first (preserves existing DB data cleanly if anything fails)
      const { error: upsertError } = await client
        .from('library_annotations')
        .upsert(payloads, { onConflict: 'id' });

      if (upsertError) {
        const msg = upsertError.message || 'Database upsert failed.';
        const lower = msg.toLowerCase();
        const schemaOutOfSync =
          lower.includes('relation') ||
          lower.includes('does not exist') ||
          lower.includes('schema cache') ||
          lower.includes('column') ||
          upsertError.code === '42P01' ||
          upsertError.code === '42703' ||
          upsertError.code === 'PGRST204' ||
          upsertError.code === 'PGRST205';

        console.warn('[Annotations Service] Supabase batch upsert error:', msg);
        return {
          success: false,
          annotations: normalizedAnnotations,
          errorMessage: msg,
          schemaOutOfSync,
        };
      }

      // 2. Prune deleted annotation IDs only after upsert succeeds
      const { data: existingRows, error: fetchIdsErr } = await client
        .from('library_annotations')
        .select('id')
        .eq('library_id', libraryId);

      if (!fetchIdsErr && Array.isArray(existingRows) && existingRows.length > 0) {
        const keepIds = new Set(normalizedAnnotations.map((a) => a.id));
        const staleIds = existingRows
          .map((row: any) => row.id)
          .filter((id: string) => id && !keepIds.has(id));

        if (staleIds.length > 0) {
          const { error: deleteStaleErr } = await client
            .from('library_annotations')
            .delete()
            .eq('library_id', libraryId)
            .in('id', staleIds);

          if (deleteStaleErr) {
            console.warn('[Annotations Service] Stale cleanup warning:', deleteStaleErr.message);
          }
        }
      }

      return { success: true, annotations: normalizedAnnotations };
    }

    // When all annotations are deleted
    const { error: clearErr } = await client
      .from('library_annotations')
      .delete()
      .eq('library_id', libraryId);

    if (clearErr) {
      const msg = clearErr.message || 'Failed to clear removed annotations.';
      console.warn('[Annotations Service] Supabase delete error:', msg);
      return {
        success: false,
        annotations: normalizedAnnotations,
        errorMessage: msg,
      };
    }

    return { success: true, annotations: normalizedAnnotations };
  } catch (err: any) {
    console.warn('[Annotations Service] Error batch saving annotations:', err);
    return {
      success: false,
      annotations: normalizedAnnotations,
      errorMessage: err?.message || 'Unexpected error syncing annotations.',
    };
  }
};

export const batchSaveAnnotationsToSupabase = async (
  annotations: PdfAnnotation[],
  libraryId: string
): Promise<boolean> => {
  const result = await syncAnnotationsBatchWithDetails(annotations, libraryId);
  return result.success;
};

export const updateAnnotationInSupabase = async (
  id: string,
  libraryId: string,
  updates: Partial<PdfAnnotation>
): Promise<boolean> => {
  // Update LocalStorage
  try {
    const localKey = getLocalStorageKey(libraryId);
    const existing: PdfAnnotation[] = JSON.parse(localStorage.getItem(localKey) || '[]');
    const index = existing.findIndex(a => a.id === id);
    if (index !== -1) {
      existing[index] = { ...existing[index], ...updates, updatedDatetime: new Date().toISOString() };
      localStorage.setItem(localKey, JSON.stringify(existing));
    }
  } catch (localErr) {
    console.warn('[Annotations Service] LocalStorage update warning:', localErr);
  }

  if (libraryId.startsWith('sandbox-') || libraryId.startsWith('local-') || libraryId.startsWith('demo-')) {
    return true;
  }

  const client = getSupabase();
  if (!client) return true;

  try {
    const nowIso = new Date().toISOString();
    const dbPayload: any = {
      updated_datetime: nowIso,
      updated_at: nowIso,
      updated_by: 'admin-01',
      updated_timezone: getUserTimezone(),
    };

    if (updates.color !== undefined) dbPayload.color = updates.color;
    if (updates.comment !== undefined) dbPayload.comment = updates.comment;
    if (updates.tags !== undefined) dbPayload.tags = updates.tags;
    if (updates.rects !== undefined) dbPayload.rects = updates.rects;

    const { error } = await client
      .from('library_annotations')
      .update(dbPayload)
      .eq('id', id);

    if (error) {
      console.warn('[Annotations Service] Supabase update warning:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[Annotations Service] Error updating annotation:', err);
    return false;
  }
};

export const deleteAnnotationFromSupabase = async (
  id: string,
  libraryId: string
): Promise<boolean> => {
  // Update LocalStorage
  try {
    const localKey = getLocalStorageKey(libraryId);
    const existing: PdfAnnotation[] = JSON.parse(localStorage.getItem(localKey) || '[]');
    const filtered = existing.filter(a => a.id !== id);
    localStorage.setItem(localKey, JSON.stringify(filtered));
  } catch (localErr) {
    console.warn('[Annotations Service] LocalStorage delete warning:', localErr);
  }

  if (libraryId.startsWith('sandbox-') || libraryId.startsWith('local-') || libraryId.startsWith('demo-')) {
    return true;
  }

  const client = getSupabase();
  if (!client) return true;

  try {
    const { error } = await client
      .from('library_annotations')
      .delete()
      .eq('id', id);

    if (error) {
      console.warn('[Annotations Service] Supabase delete warning:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[Annotations Service] Error deleting annotation:', err);
    return false;
  }
};
