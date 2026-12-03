import { getSupabase } from '../libs/supabaseClient';
import { CVDocument, CVTemplateType } from '@logic/types';
import { getCurrentDeviceISO } from '@logic/utils';
import {
  normalizeCVColorTheme,
  normalizeCVFontStyle,
} from './cvStyleConfig';

const LOCAL_CV_CACHE_KEY = 'xeenaps_cv_documents_v1_cache';

export const normalizeCVTemplate = (raw?: string | null): CVTemplateType => {
  const val = String(raw || '').trim();
  if (
    val === CVTemplateType.MODERN ||
    val === 'Modern Clean' ||
    val === 'Template B'
  ) {
    return CVTemplateType.MODERN;
  }
  if (val === CVTemplateType.ACADEMIC || val === 'Template A') {
    return CVTemplateType.ACADEMIC;
  }
  if (
    val === CVTemplateType.PROFESSIONAL ||
    val === 'Compact' ||
    val === 'Template C'
  ) {
    return CVTemplateType.PROFESSIONAL;
  }
  return CVTemplateType.MODERN;
};

const normalizeIdArray = (raw: any): string[] => {
  if (Array.isArray(raw)) {
    return raw.map((id) => String(id || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((id) => String(id || '').trim()).filter(Boolean);
      }
    } catch {
      return [];
    }
  }
  return [];
};

export const normalizeCVRow = (row: any): CVDocument => {
  const nowIso = getCurrentDeviceISO();
  const template = normalizeCVTemplate(row?.template);
  return {
    id: String(row?.id || ''),
    title: String(row?.title || 'Untitled CV'),
    template,
    fontStyle: normalizeCVFontStyle(row?.fontStyle ?? row?.font_style, template),
    colorTheme: normalizeCVColorTheme(row?.colorTheme ?? row?.color_theme, template),
    fileId: '',
    storageNodeUrl: '',
    selectedEducationIds: normalizeIdArray(row?.selectedEducationIds),
    selectedCareerIds: normalizeIdArray(row?.selectedCareerIds),
    selectedPublicationIds: normalizeIdArray(row?.selectedPublicationIds),
    selectedActivityIds: normalizeIdArray(row?.selectedActivityIds),
    includePhoto: Boolean(row?.includePhoto),
    aiSummary: String(row?.aiSummary || ''),
    createdAt: String(row?.createdAt || row?.created_at || row?.created_datetime || nowIso),
    updatedAt: String(row?.updatedAt || row?.updated_at || row?.updated_datetime || row?.createdAt || nowIso),
  };
};

const safeReadLocalCVs = (): CVDocument[] => {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_CV_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeCVRow) : [];
  } catch {
    return [];
  }
};

const safeWriteLocalCVs = (items: CVDocument[]): void => {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_CV_CACHE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
};

const mergeCVLists = (remote: CVDocument[], local: CVDocument[]): CVDocument[] => {
  const map = new Map<string, CVDocument>();
  for (const item of local) {
    if (item.id) map.set(item.id, item);
  }
  for (const item of remote) {
    if (!item.id) continue;
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
    } else {
      const remoteTs = new Date(item.updatedAt || item.createdAt || 0).getTime();
      const localTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      // Preserve local fontStyle/colorTheme if remote row lacked those columns
      const mergedItem =
        remoteTs >= localTs
          ? {
              ...item,
              fontStyle: item.fontStyle || existing.fontStyle,
              colorTheme: item.colorTheme || existing.colorTheme,
            }
          : existing;
      map.set(item.id, mergedItem);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const tA = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const tB = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return tB - tA;
  });
};

export const fetchCVListFromSupabase = async (): Promise<CVDocument[]> => {
  const localItems = safeReadLocalCVs();
  const client = getSupabase();
  if (!client) return localItems;

  try {
    const { data, error } = await client
      .from('cv_documents')
      .select('*')
      .order('createdAt', { ascending: false });

    if (error) {
      if (error.code !== 'PGRST205') {
        console.warn('Supabase CV Fetch Warning:', error.message);
      }
      return localItems;
    }

    const remoteItems = (data || []).map(normalizeCVRow);
    const merged = mergeCVLists(remoteItems, localItems);
    safeWriteLocalCVs(merged);
    return merged;
  } catch (err) {
    console.warn('Supabase CV Fetch Exception:', err);
    return localItems;
  }
};

export const fetchCVByIdFromSupabase = async (id: string): Promise<CVDocument | null> => {
  const cleanId = String(id || '').trim();
  if (!cleanId) return null;

  const localItems = safeReadLocalCVs();
  const localMatch = localItems.find((item) => item.id === cleanId) || null;

  const client = getSupabase();
  if (!client) return localMatch;

  try {
    const { data, error } = await client
      .from('cv_documents')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (error || !data) {
      return localMatch;
    }
    const normalized = normalizeCVRow(data);
    const updatedCache = mergeCVLists([normalized], localItems);
    safeWriteLocalCVs(updatedCache);
    return normalized;
  } catch {
    return localMatch;
  }
};

export const upsertCVToSupabase = async (item: CVDocument): Promise<boolean> => {
  const nowIso = getCurrentDeviceISO();
  const normalizedItem: CVDocument = {
    ...normalizeCVRow(item),
    createdAt: item.createdAt || nowIso,
    updatedAt: nowIso,
  };

  // Always update local cache immediately for instant continuity
  const existing = safeReadLocalCVs();
  const nextLocal = [
    normalizedItem,
    ...existing.filter((entry) => entry.id !== normalizedItem.id),
  ];
  safeWriteLocalCVs(nextLocal);

  const client = getSupabase();
  if (!client) return true;

  const basePayload = {
    id: normalizedItem.id,
    title: normalizedItem.title,
    template: normalizedItem.template,
    fileId: '',
    storageNodeUrl: '',
    selectedEducationIds: normalizedItem.selectedEducationIds,
    selectedCareerIds: normalizedItem.selectedCareerIds,
    selectedPublicationIds: normalizedItem.selectedPublicationIds,
    selectedActivityIds: normalizedItem.selectedActivityIds,
    includePhoto: normalizedItem.includePhoto,
    aiSummary: normalizedItem.aiSummary,
    createdAt: normalizedItem.createdAt,
    updatedAt: normalizedItem.updatedAt,
  };

  try {
    const fullPayload = {
      ...basePayload,
      fontStyle: normalizedItem.fontStyle,
      colorTheme: normalizedItem.colorTheme,
    };

    const { error } = await client.from('cv_documents').upsert(fullPayload);
    if (error) {
      // Fallback if remote DB hasn't synced fontStyle/colorTheme columns yet
      if (
        error.code === 'PGRST204' ||
        error.code === '42703' ||
        /fontStyle|colorTheme/i.test(error.message || '')
      ) {
        const retry = await client.from('cv_documents').upsert(basePayload);
        if (retry.error) {
          console.warn('Supabase CV Upsert Fallback Warning:', retry.error.message);
        }
        return true;
      }
      console.warn('Supabase CV Upsert Warning (saved to local cache):', error.message);
      return true;
    }
    return true;
  } catch (err) {
    console.warn('Supabase CV Upsert Exception (saved to local cache):', err);
    return true;
  }
};

export const deleteCVFromSupabase = async (id: string): Promise<boolean> => {
  const cleanId = String(id || '').trim();
  if (!cleanId) return false;

  const existing = safeReadLocalCVs();
  safeWriteLocalCVs(existing.filter((entry) => entry.id !== cleanId));

  const client = getSupabase();
  if (!client) return true;

  try {
    const { error } = await client.from('cv_documents').delete().eq('id', cleanId);
    if (error) {
      console.warn('Supabase CV Delete Warning:', error.message);
      return true;
    }
    return true;
  } catch {
    return true;
  }
};
