import { AppApiKeyItem } from '../types/types';
import {
  fetchProviderKeys,
  saveProviderKey,
  deleteProviderKey,
  toggleProviderKeyActive,
  getOrderedKeyCandidates,
  testProviderKeyConnection,
} from './aiKeyRosterService';

const GEMINI_ACTIVE_KEY_ID = 'xeenaps_active_gemini_key_id';

/**
 * Fetch all registered Gemini API keys from unified roster service
 */
export const fetchGeminiKeys = async (userId: string = 'admin-01'): Promise<AppApiKeyItem[]> => {
  return await fetchProviderKeys('gemini', userId);
};

/**
 * Save new or update existing Gemini API key in unified roster service
 */
export const saveGeminiKey = async (
  keyData: {
    id?: string;
    key_value: string;
    label: string;
    notes?: string;
    is_active?: boolean;
  },
  userId: string = 'admin-01'
): Promise<{ success: boolean; error?: string; item?: AppApiKeyItem }> => {
  return await saveProviderKey('gemini', keyData, userId);
};

/**
 * Delete a Gemini API key via unified roster service
 */
export const deleteGeminiKey = async (id: string, userId: string = 'admin-01'): Promise<boolean> => {
  return await deleteProviderKey('gemini', id, userId);
};

/**
 * Prefer a specific Gemini key as primary WITHOUT deactivating other keys in the multi-key roster
 */
export const setActiveGeminiKey = async (id: string, userId: string = 'admin-01'): Promise<boolean> => {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(GEMINI_ACTIVE_KEY_ID, id);
    }
    return await toggleProviderKeyActive('gemini', id, true, userId);
  } catch (e) {
    console.warn('[GeminiKeyService] Set preferred Gemini key error:', e);
    return false;
  }
};

/**
 * Get active/preferred Gemini API Key string (health-aware ordered roster)
 */
export const getActiveGeminiKey = async (
  userId: string = 'admin-01'
): Promise<{ key: string; id?: string; label?: string } | null> => {
  const roster = await getGeminiKeysRoster(userId);
  if (roster.length > 0) {
    return roster[0];
  }
  return null;
};

/**
 * Get all available Gemini API Keys for roster rotation (respecting optional preferred key hint)
 */
export const getGeminiKeysRoster = async (
  userId: string = 'admin-01'
): Promise<{ key: string; id?: string; label?: string }[]> => {
  try {
    const candidates = await getOrderedKeyCandidates('gemini', userId);
    const savedActiveId =
      typeof localStorage !== 'undefined' ? localStorage.getItem(GEMINI_ACTIVE_KEY_ID) : null;

    const mapped = candidates.map((c) => ({
      key: c.key_value,
      id: c.id,
      label: c.label,
    }));

    if (savedActiveId && mapped.length > 1) {
      const idx = mapped.findIndex((item) => item.id === savedActiveId);
      if (idx > 0) {
        const [preferred] = mapped.splice(idx, 1);
        mapped.unshift(preferred);
      }
    }

    return mapped;
  } catch {
    return [];
  }
};

/**
 * Test validation of a Gemini API Key via unified roster test connection
 */
export const testGeminiKeyConnection = async (
  apiKey: string
): Promise<{ valid: boolean; message: string }> => {
  return await testProviderKeyConnection('gemini', apiKey);
};

export default {
  fetchGeminiKeys,
  saveGeminiKey,
  deleteGeminiKey,
  setActiveGeminiKey,
  getActiveGeminiKey,
  getGeminiKeysRoster,
  testGeminiKeyConnection,
};
