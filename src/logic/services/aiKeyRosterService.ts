import { getSupabase } from '../libs/supabaseClient';
import { AppApiKeyItem } from '../types/types';
import { getAiModelByKey, getAiModelListByKey } from './aiModelConfigService';
import {
  isModelFailureError,
  isPayloadTooLargeError,
  discoverFallbackModels,
  isValidTextModelId,
  shouldUseGeminiServerProxy,
  markGeminiClientProxyBlocked,
  isProxyGenerationDisabledError,
} from './aiModelDiscoveryService';

/**
 * XEENAPS AI KEY ROSTER SERVICE
 * Manages API keys per provider (Gemini, Groq, OpenRouter) with intelligent multi-key rotation (roster)
 * and automatic failover upon HTTP 429 (rate-limit), invalid auth, timeouts, or transient server errors.
 * Conforms strictly with AGENTS.md, DatabaseRule.md, and Single Source of Truth architecture.
 */

// In-memory cache, rotation tracker, and persistent session cooldown/health trackers
const memoryKeyCache: Record<string, AppApiKeyItem[]> = {};
const memoryKeyFetchedAt: Record<string, number> = {};
const inFlightKeyFetches: Record<string, Promise<AppApiKeyItem[]> | undefined> = {};
const KEY_FETCH_TTL_MS = 60 * 1000; // 60s short TTL cache so concurrent AI calls don't spam Supabase

const providerRosterIndex: Record<string, number> = {};

const GLOBAL_UNAVAILABLE_STORAGE_KEY = 'xeenaps_ai_global_unavailable_v1';
const GLOBAL_HIGH_DEMAND_STORAGE_KEY = 'xeenaps_ai_global_high_demand_v1';
const KEY_COOLDOWN_STORAGE_KEY = 'xeenaps_ai_key_cooldowns_v1';
const KEY_MODEL_COOLDOWN_STORAGE_KEY = 'xeenaps_ai_key_model_cooldowns_v1';
const MODEL_HEALTH_STORAGE_KEY = 'xeenaps_ai_model_health_v1';

interface ModelHealthStat {
  lastSuccessAt: number;
  avgLatencyMs: number;
  successCount: number;
}

const loadPersistedExpiryMap = (storageKey: string): Record<string, number> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const ts = Number(v);
      if (Number.isFinite(ts) && ts > now) {
        cleaned[k] = ts;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
};

const savePersistedExpiryMap = (storageKey: string, map: Record<string, number>): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    const now = Date.now();
    const compact: Record<string, number> = {};
    for (const [k, v] of Object.entries(map)) {
      if (v > now) compact[k] = v;
    }
    localStorage.setItem(storageKey, JSON.stringify(compact));
  } catch {}
};

const loadPersistedHealthMap = (): Record<string, ModelHealthStat> => {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(MODEL_HEALTH_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const cutoff = Date.now() - 45 * 60 * 1000;
    const cleaned: Record<string, ModelHealthStat> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const item = v as any;
      if (item && Number(item.lastSuccessAt) > cutoff) {
        cleaned[k] = {
          lastSuccessAt: Number(item.lastSuccessAt),
          avgLatencyMs: Math.max(200, Number(item.avgLatencyMs) || 5000),
          successCount: Math.max(1, Number(item.successCount) || 1),
        };
      }
    }
    return cleaned;
  } catch {
    return {};
  }
};

const savePersistedHealthMap = (map: Record<string, ModelHealthStat>): void => {
  if (typeof localStorage === 'undefined') return;
  try {
    const cutoff = Date.now() - 45 * 60 * 1000;
    const compact: Record<string, ModelHealthStat> = {};
    for (const [k, v] of Object.entries(map)) {
      if (v.lastSuccessAt > cutoff) compact[k] = v;
    }
    localStorage.setItem(MODEL_HEALTH_STORAGE_KEY, JSON.stringify(compact));
  } catch {}
};

const keyCooldownUntil: Record<string, number> = loadPersistedExpiryMap(KEY_COOLDOWN_STORAGE_KEY);
const keyModelCooldownUntil: Record<string, number> = loadPersistedExpiryMap(KEY_MODEL_COOLDOWN_STORAGE_KEY);
const globalModelCooldownUntil: Record<string, number> = loadPersistedExpiryMap(GLOBAL_UNAVAILABLE_STORAGE_KEY);
const globalModelHighDemandUntil: Record<string, number> = loadPersistedExpiryMap(GLOBAL_HIGH_DEMAND_STORAGE_KEY);
const modelSuccessTelemetry: Record<string, ModelHealthStat> = loadPersistedHealthMap();

const getCacheKey = (provider: string) => `xeenaps_${provider.toLowerCase()}_keys_cache`;
const getCooldownKey = (provider: string, keyValue: string) =>
  `${provider.toLowerCase().trim()}:${keyValue.slice(0, 12)}:${keyValue.slice(-6)}`;
const getKeyModelCooldownKey = (provider: string, keyValue: string, modelId: string) =>
  `${getCooldownKey(provider, keyValue)}:${modelId.trim().toLowerCase()}`;
const getGlobalModelCooldownKey = (provider: string, modelId: string) =>
  `${provider.toLowerCase().trim()}:${modelId.trim().toLowerCase().replace(/^models\//i, '')}`;

export const isKeyAuthCooledDown = (provider: string, keyValue: string): boolean => {
  const key = getCooldownKey(provider, keyValue);
  const until = keyCooldownUntil[key] || 0;
  if (until <= Date.now()) {
    if (until > 0) {
      delete keyCooldownUntil[key];
      savePersistedExpiryMap(KEY_COOLDOWN_STORAGE_KEY, keyCooldownUntil);
    }
    return false;
  }
  return true;
};

export const markKeyAuthInvalid = (
  provider: string,
  keyValue: string,
  durationMs: number = 10 * 60 * 1000
): void => {
  keyCooldownUntil[getCooldownKey(provider, keyValue)] = Date.now() + durationMs;
  savePersistedExpiryMap(KEY_COOLDOWN_STORAGE_KEY, keyCooldownUntil);
};

export const clearKeyAuthCooldown = (provider: string, keyValue: string): void => {
  const key = getCooldownKey(provider, keyValue);
  if (keyCooldownUntil[key]) {
    delete keyCooldownUntil[key];
    savePersistedExpiryMap(KEY_COOLDOWN_STORAGE_KEY, keyCooldownUntil);
  }
};

export const isKeyModelCooledDown = (
  provider: string,
  keyValue: string,
  modelId: string
): boolean => {
  const key = getKeyModelCooldownKey(provider, keyValue, modelId);
  const until = keyModelCooldownUntil[key] || 0;
  if (until <= Date.now()) {
    if (until > 0) {
      delete keyModelCooldownUntil[key];
      savePersistedExpiryMap(KEY_MODEL_COOLDOWN_STORAGE_KEY, keyModelCooldownUntil);
    }
    return false;
  }
  return true;
};

export const markKeyModelCooldown = (
  provider: string,
  keyValue: string,
  modelId: string,
  durationMs: number = 60 * 1000
): void => {
  keyModelCooldownUntil[getKeyModelCooldownKey(provider, keyValue, modelId)] =
    Date.now() + durationMs;
  savePersistedExpiryMap(KEY_MODEL_COOLDOWN_STORAGE_KEY, keyModelCooldownUntil);
};

export const clearKeyModelCooldown = (
  provider: string,
  keyValue: string,
  modelId: string
): void => {
  const key = getKeyModelCooldownKey(provider, keyValue, modelId);
  if (keyModelCooldownUntil[key]) {
    delete keyModelCooldownUntil[key];
    savePersistedExpiryMap(KEY_MODEL_COOLDOWN_STORAGE_KEY, keyModelCooldownUntil);
  }
};

export const isGlobalModelUnavailable = (provider: string, modelId: string): boolean => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  const until = globalModelCooldownUntil[key] || 0;
  if (until <= Date.now()) {
    if (until > 0) {
      delete globalModelCooldownUntil[key];
      savePersistedExpiryMap(GLOBAL_UNAVAILABLE_STORAGE_KEY, globalModelCooldownUntil);
    }
    return false;
  }
  return true;
};

export const markGlobalModelUnavailable = (
  provider: string,
  modelId: string,
  durationMs: number = 30 * 60 * 1000
): void => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  globalModelCooldownUntil[key] = Date.now() + durationMs;
  delete modelSuccessTelemetry[key];
  savePersistedExpiryMap(GLOBAL_UNAVAILABLE_STORAGE_KEY, globalModelCooldownUntil);
  savePersistedHealthMap(modelSuccessTelemetry);
};

export const clearGlobalModelUnavailable = (provider: string, modelId: string): void => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  delete globalModelCooldownUntil[key];
  savePersistedExpiryMap(GLOBAL_UNAVAILABLE_STORAGE_KEY, globalModelCooldownUntil);
};

export const isGlobalModelHighDemand = (provider: string, modelId: string): boolean => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  const until = globalModelHighDemandUntil[key] || 0;
  if (until <= Date.now()) {
    if (until > 0) {
      delete globalModelHighDemandUntil[key];
      savePersistedExpiryMap(GLOBAL_HIGH_DEMAND_STORAGE_KEY, globalModelHighDemandUntil);
    }
    return false;
  }
  return true;
};

export const markGlobalModelHighDemand = (
  provider: string,
  modelId: string,
  durationMs: number = 60 * 1000
): void => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  globalModelHighDemandUntil[key] = Date.now() + durationMs;
  delete modelSuccessTelemetry[key];
  savePersistedExpiryMap(GLOBAL_HIGH_DEMAND_STORAGE_KEY, globalModelHighDemandUntil);
  savePersistedHealthMap(modelSuccessTelemetry);
};

export const clearGlobalModelHighDemand = (provider: string, modelId: string): void => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  delete globalModelHighDemandUntil[key];
  savePersistedExpiryMap(GLOBAL_HIGH_DEMAND_STORAGE_KEY, globalModelHighDemandUntil);
};

export const getHighDemandModelsForProvider = (provider: string): string[] => {
  const prefix = `${provider.toLowerCase().trim()}:`;
  const now = Date.now();
  const list: string[] = [];
  for (const [k, until] of Object.entries(globalModelHighDemandUntil)) {
    if (k.startsWith(prefix) && until > now) {
      list.push(k.slice(prefix.length));
    }
  }
  return list;
};

export const recordModelSuccessTelemetry = (
  provider: string,
  modelId: string,
  latencyMs: number
): void => {
  const cleanId = (modelId || '').trim().replace(/^models\//i, '');
  if (!cleanId) return;
  const key = getGlobalModelCooldownKey(provider, cleanId);
  const prev = modelSuccessTelemetry[key];
  const clampedLatency = Math.max(200, Math.min(90000, Math.round(latencyMs)));
  const avgLatencyMs = prev
    ? Math.round(prev.avgLatencyMs * 0.55 + clampedLatency * 0.45)
    : clampedLatency;

  modelSuccessTelemetry[key] = {
    lastSuccessAt: Date.now(),
    avgLatencyMs,
    successCount: (prev?.successCount || 0) + 1,
  };
  savePersistedHealthMap(modelSuccessTelemetry);
};

export const clearModelSuccessTelemetry = (provider: string, modelId: string): void => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  if (modelSuccessTelemetry[key]) {
    delete modelSuccessTelemetry[key];
    savePersistedHealthMap(modelSuccessTelemetry);
  }
};

export const isModelRecentlyHealthy = (
  provider: string,
  modelId: string,
  withinMs: number = 10 * 60 * 1000
): boolean => {
  const key = getGlobalModelCooldownKey(provider, modelId);
  const stat = modelSuccessTelemetry[key];
  if (!stat) return false;
  if (isGlobalModelUnavailable(provider, modelId) || isGlobalModelHighDemand(provider, modelId)) {
    return false;
  }
  return Date.now() - stat.lastSuccessAt <= withinMs;
};

export const getModelHealthBonusMap = (provider: string): Record<string, number> => {
  const prefix = `${provider.toLowerCase().trim()}:`;
  const now = Date.now();
  const maxAgeMs = 45 * 60 * 1000;
  const result: Record<string, number> = {};

  for (const [k, stat] of Object.entries(modelSuccessTelemetry)) {
    if (!k.startsWith(prefix)) continue;
    const age = now - stat.lastSuccessAt;
    if (age > maxAgeMs) continue;
    const modelName = k.slice(prefix.length);
    if (isGlobalModelUnavailable(provider, modelName) || isGlobalModelHighDemand(provider, modelName)) {
      continue;
    }

    const freshnessFactor = Math.max(0.25, 1 - age / maxAgeMs);
    const speedBonus =
      stat.avgLatencyMs <= 4000
        ? 30
        : stat.avgLatencyMs <= 10000
        ? 22
        : stat.avgLatencyMs <= 20000
        ? 12
        : 5;
    const reliabilityBonus = Math.min(stat.successCount * 4, 16);
    result[modelName] = Math.round((45 + speedBonus + reliabilityBonus) * freshnessFactor);
  }

  return result;
};

export const isPlaceholderApiKey = (rawKey?: string): boolean => {
  const k = (rawKey || '').trim();
  if (!k || k.length < 12) return true;
  const lower = k.toLowerCase();
  if (/^[A-Z0-9_]+_KEY$/.test(k)) return true;
  if (/[_-]api[_-]?key$/i.test(k)) return true;
  return (
    /(^|[_-])your([_-]|$)/i.test(k) ||
    /(placeholder|changeme|replace[_-]?me|insert[_-]?your|your-.*-key)/i.test(lower) ||
    /^<.*>$/.test(k)
  );
};

const pickFirstValidEnvKey = (...candidates: Array<string | undefined>): string => {
  for (const candidate of candidates) {
    const trimmed = (candidate || '').trim();
    if (trimmed && !isPlaceholderApiKey(trimmed)) {
      return trimmed;
    }
  }
  return '';
};

/**
 * Get fallback environment key for a given provider
 */
export const getEnvApiKey = (provider: string): string => {
  const norm = provider.toLowerCase().trim();
  try {
    const metaEnv = (import.meta as any)?.env || {};
    const procEnv = (typeof process !== 'undefined' ? process.env : {}) || {};

    if (norm === 'gemini') {
      return pickFirstValidEnvKey(metaEnv.VITE_GEMINI_API_KEY, procEnv.GEMINI_API_KEY, procEnv.VITE_GEMINI_API_KEY);
    }
    if (norm === 'groq') {
      return pickFirstValidEnvKey(metaEnv.VITE_GROQ_API_KEY, procEnv.GROQ_API_KEY, procEnv.VITE_GROQ_API_KEY);
    }
    if (norm === 'openrouter') {
      return pickFirstValidEnvKey(metaEnv.VITE_OPENROUTER_API_KEY, procEnv.OPENROUTER_API_KEY, procEnv.VITE_OPENROUTER_API_KEY);
    }
    if (norm === 'cerebras') {
      return pickFirstValidEnvKey(metaEnv.VITE_CEREBRAS_API_KEY, procEnv.CEREBRAS_API_KEY, procEnv.VITE_CEREBRAS_API_KEY);
    }
    if (norm === 'glm' || norm === 'zai' || norm === 'zhipu') {
      return pickFirstValidEnvKey(
        metaEnv.VITE_ZAI_API_KEY,
        procEnv.ZAI_API_KEY,
        procEnv.VITE_ZAI_API_KEY,
        metaEnv.VITE_GLM_API_KEY,
        procEnv.GLM_API_KEY,
        procEnv.VITE_GLM_API_KEY,
        metaEnv.VITE_ZHIPU_API_KEY,
        procEnv.ZHIPU_API_KEY,
        procEnv.VITE_ZHIPU_API_KEY
      );
    }
  } catch {}
  return '';
};

export const invalidateProviderKeyCache = (provider?: string, userId: string = 'admin-01'): void => {
  if (!provider) {
    Object.keys(memoryKeyFetchedAt).forEach((k) => delete memoryKeyFetchedAt[k]);
    Object.keys(memoryKeyCache).forEach((k) => delete memoryKeyCache[k]);
    return;
  }
  const cacheBucket = `${provider.toLowerCase().trim()}:${userId}`;
  delete memoryKeyFetchedAt[cacheBucket];
};

/**
 * Fetch all registered keys for a specific AI provider from Supabase app_api_keys
 * Uses short 60s TTL memory cache & in-flight deduplication to keep Supabase from bottlenecking AI loops.
 */
export const fetchProviderKeys = async (
  provider: string,
  userId: string = 'admin-01',
  signal?: AbortSignal,
  forceRefresh: boolean = false
): Promise<AppApiKeyItem[]> => {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  const normProvider = provider.toLowerCase().trim();
  const cacheBucket = `${normProvider}:${userId}`;

  if (
    !forceRefresh &&
    memoryKeyCache[normProvider] &&
    memoryKeyFetchedAt[cacheBucket] &&
    Date.now() - memoryKeyFetchedAt[cacheBucket] < KEY_FETCH_TTL_MS
  ) {
    return memoryKeyCache[normProvider];
  }

  const supabase = getSupabase();

  if (supabase) {
    const existingFlight = !forceRefresh ? inFlightKeyFetches[cacheBucket] : undefined;
    if (existingFlight) {
      return existingFlight;
    }

    const fetchPromise = (async (): Promise<AppApiKeyItem[]> => {
      try {
        const { data, error } = await supabase
          .from('app_api_keys')
          .select('*')
          .eq('provider', normProvider)
          .eq('created_by', userId)
          .order('created_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          const mapped: AppApiKeyItem[] = data.map((item: any) => ({
            id: item.id,
            provider: item.provider,
            key_value: item.key_value,
            label: item.label,
            is_active: item.is_active ?? true,
            notes: item.notes || '',
            quota_cache: item.quota_cache || undefined,
            created_at: item.created_at,
            updated_at: item.updated_at,
            created_by: item.created_by,
          }));

          memoryKeyCache[normProvider] = mapped;
          memoryKeyFetchedAt[cacheBucket] = Date.now();
          try {
            localStorage.setItem(getCacheKey(normProvider), JSON.stringify(mapped));
          } catch (_) {}

          return mapped;
        }
      } catch (err) {
        console.warn(`[AiKeyRosterService] Error fetching keys for ${normProvider}, fallback to cache:`, err);
      }

      if (memoryKeyCache[normProvider]) {
        return memoryKeyCache[normProvider];
      }

      try {
        const raw = localStorage.getItem(getCacheKey(normProvider));
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            memoryKeyCache[normProvider] = parsed;
            return parsed;
          }
        }
      } catch (_) {}

      return [];
    })().finally(() => {
      delete inFlightKeyFetches[cacheBucket];
    });

    inFlightKeyFetches[cacheBucket] = fetchPromise;
    return await fetchPromise;
  }

  // LocalStorage / Memory Fallback
  if (memoryKeyCache[normProvider]) {
    return memoryKeyCache[normProvider];
  }

  try {
    const raw = localStorage.getItem(getCacheKey(normProvider));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        memoryKeyCache[normProvider] = parsed;
        return parsed;
      }
    }
  } catch (_) {}

  return [];
};

/**
 * Save new or update existing API key in Supabase (with identical-key deduplication)
 */
export const saveProviderKey = async (
  provider: string,
  keyData: {
    id?: string;
    key_value: string;
    label: string;
    notes?: string;
    is_active?: boolean;
  },
  userId: string = 'admin-01'
): Promise<{ success: boolean; error?: string; item?: AppApiKeyItem }> => {
  const normProvider = provider.toLowerCase().trim();
  if (!keyData.key_value?.trim() || !keyData.label?.trim()) {
    return { success: false, error: 'API Key and Label are required' };
  }

  const cleanKey = keyData.key_value.trim();
  const cleanLabel = keyData.label.trim();
  const supabase = getSupabase();

  let targetId = keyData.id;
  if (!targetId) {
    const existingList = await fetchProviderKeys(normProvider, userId, undefined, true);
    const duplicate = existingList.find((k) => (k.key_value || '').trim() === cleanKey);
    if (duplicate?.id) {
      targetId = duplicate.id;
    }
  }

  if (supabase) {
    try {
      const payload: any = {
        provider: normProvider,
        key_value: cleanKey,
        label: cleanLabel,
        notes: keyData.notes?.trim() || '',
        is_active: keyData.is_active ?? true,
        updated_at: new Date().toISOString(),
        updated_by: userId,
        updated_timezone: 'Asia/Jakarta',
      };

      if (targetId) {
        payload.id = targetId;
      } else {
        payload.created_at = new Date().toISOString();
        payload.created_by = userId;
        payload.created_timezone = 'Asia/Jakarta';
      }

      const { data, error } = await supabase
        .from('app_api_keys')
        .upsert(payload)
        .select()
        .single();

      if (error) {
        return { success: false, error: error.message };
      }

      clearKeyAuthCooldown(normProvider, cleanKey);
      invalidateProviderKeyCache(normProvider, userId);
      await fetchProviderKeys(normProvider, userId, undefined, true);
      return { success: true, item: data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save key to Supabase' };
    }
  }

  // LocalStorage Fallback
  const fallbackItem: AppApiKeyItem = {
    id: targetId || crypto.randomUUID(),
    provider: normProvider as any,
    key_value: cleanKey,
    label: cleanLabel,
    notes: keyData.notes || '',
    is_active: keyData.is_active ?? true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: userId,
  };

  const existing = await fetchProviderKeys(normProvider, userId);
  const updated = existing.filter(k => k.id !== fallbackItem.id && (k.key_value || '').trim() !== cleanKey);
  updated.unshift(fallbackItem);
  memoryKeyCache[normProvider] = updated;
  memoryKeyFetchedAt[`${normProvider}:${userId}`] = Date.now();
  try {
    localStorage.setItem(getCacheKey(normProvider), JSON.stringify(updated));
  } catch (_) {}

  return { success: true, item: fallbackItem };
};

/**
 * Delete key from Supabase
 */
export const deleteProviderKey = async (
  provider: string,
  id: string,
  userId: string = 'admin-01'
): Promise<boolean> => {
  const normProvider = provider.toLowerCase().trim();
  const supabase = getSupabase();

  if (supabase) {
    try {
      await supabase
        .from('app_api_keys')
        .delete()
        .eq('id', id)
        .eq('provider', normProvider)
        .eq('created_by', userId);
    } catch (e) {
      console.warn(`[AiKeyRosterService] Supabase delete error for ${normProvider}:`, e);
    }
  }

  invalidateProviderKeyCache(normProvider, userId);
  const existing = await fetchProviderKeys(normProvider, userId, undefined, true);
  const filtered = existing.filter(k => k.id !== id);
  memoryKeyCache[normProvider] = filtered;
  try {
    localStorage.setItem(getCacheKey(normProvider), JSON.stringify(filtered));
  } catch (_) {}
  return true;
};

/**
 * Toggle active status of a key in the roster
 */
export const toggleProviderKeyActive = async (
  provider: string,
  id: string,
  isActive: boolean,
  userId: string = 'admin-01'
): Promise<boolean> => {
  const normProvider = provider.toLowerCase().trim();
  const supabase = getSupabase();

  if (supabase) {
    try {
      await supabase
        .from('app_api_keys')
        .update({ is_active: isActive })
        .eq('id', id)
        .eq('provider', normProvider)
        .eq('created_by', userId);
    } catch (e) {
      console.warn(`[AiKeyRosterService] Toggle active error:`, e);
    }
  }

  invalidateProviderKeyCache(normProvider, userId);
  const existing = await fetchProviderKeys(normProvider, userId, undefined, true);
  const updated = existing.map(k => k.id === id ? { ...k, is_active: isActive } : k);
  memoryKeyCache[normProvider] = updated;
  try {
    localStorage.setItem(getCacheKey(normProvider), JSON.stringify(updated));
  } catch (_) {}
  return true;
};

/**
 * Get active keys pool for roster rotation (deduplicated, with .env key appended as final safety fallback)
 */
export const getActiveKeysPool = async (
  provider: string,
  userId: string = 'admin-01',
  signal?: AbortSignal
): Promise<Array<{ key_value: string; label: string; id?: string }>> => {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  const normProvider = provider.toLowerCase().trim();
  const pool: Array<{ key_value: string; label: string; id?: string }> = [];
  const seenKeyValues = new Set<string>();

  const pushUnique = (item: { key_value: string; label: string; id?: string }) => {
    const cleanVal = (item.key_value || '').trim();
    if (!cleanVal || seenKeyValues.has(cleanVal)) return;
    seenKeyValues.add(cleanVal);
    pool.push({
      key_value: cleanVal,
      label: item.label,
      id: item.id,
    });
  };

  const allKeys = await fetchProviderKeys(normProvider, userId, signal);
  const activeKeys = allKeys.filter(k => k.is_active && k.key_value?.trim());

  for (const k of activeKeys) {
    pushUnique({
      key_value: k.key_value.trim(),
      label: k.label || `${normProvider}-key`,
      id: k.id,
    });
  }

  // Alias lookup if user saved GLM keys under 'zhipu', 'zai', or 'glm'
  if (pool.length === 0 && (normProvider === 'glm' || normProvider === 'zhipu' || normProvider === 'zai')) {
    const aliases = ['zhipu', 'glm', 'zai'];
    for (const alias of aliases) {
      if (alias === normProvider) continue;
      const aliasKeys = (await fetchProviderKeys(alias, userId, signal)).filter(k => k.is_active && k.key_value?.trim());
      for (const k of aliasKeys) {
        pushUnique({
          key_value: k.key_value.trim(),
          label: k.label || `${alias}-key`,
          id: k.id,
        });
      }
      if (pool.length > 0) break;
    }
  }

  // Always append environment variable key as final fallback candidate if not already in roster
  const envKey = getEnvApiKey(normProvider);
  if (envKey) {
    pushUnique({
      key_value: envKey.trim(),
      label: `Default Environment (${normProvider.toUpperCase()})`,
    });
  }

  return pool;
};

/**
 * Return ordered API keys pool prioritizing:
 * 1) Healthy keys whose primary model (if provided) is NOT cooled down
 * 2) Healthy keys whose primary model IS cooled down (can still run Layer 1B discovery models)
 * 3) Keys in key-level auth cooldown (last resort)
 */
export const getOrderedKeyCandidates = async (
  provider: string,
  userId: string = 'admin-01',
  signal?: AbortSignal,
  primaryModelHint?: string
): Promise<Array<{ key_value: string; label: string; id?: string }>> => {
  const normProvider = provider.toLowerCase().trim();
  const pool = await getActiveKeysPool(normProvider, userId, signal);

  if (pool.length === 0) {
    throw new Error(
      `No active API key found. Please add an active API key in Settings or environment variables.`
    );
  }

  const healthyKeys = pool.filter((k) => !isKeyAuthCooledDown(normProvider, k.key_value));
  const authCooledKeys = pool.filter((k) => isKeyAuthCooledDown(normProvider, k.key_value));

  if (primaryModelHint && primaryModelHint.trim() && healthyKeys.length > 1) {
    const cleanPrimary = primaryModelHint.trim();
    const readyPrimaryKeys = healthyKeys.filter(
      (k) => !isKeyModelCooledDown(normProvider, k.key_value, cleanPrimary)
    );
    const cooledPrimaryKeys = healthyKeys.filter((k) =>
      isKeyModelCooledDown(normProvider, k.key_value, cleanPrimary)
    );
    return [...readyPrimaryKeys, ...cooledPrimaryKeys, ...authCooledKeys];
  }

  return [...healthyKeys, ...authCooledKeys];
};

/**
 * Execute an AI request with automatic multi-key roster rotation and failover.
 * If Key #1 hits rate limit (429) or quota exhaustion, it immediately rotates to Key #2, Key #3, etc.
 */
export const executeWithKeyRoster = async <T>(
  provider: string,
  executor: (apiKey: string, keyInfo: { id?: string; label: string }) => Promise<T>,
  userId: string = 'admin-01'
): Promise<T> => {
  const normProvider = provider.toLowerCase().trim();
  const pool = await getActiveKeysPool(normProvider, userId);

  if (pool.length === 0) {
    throw new Error(
      `No active API key found. Please add an active API key in Settings or environment variables.`
    );
  }

  const now = Date.now();
  const startIndex = (providerRosterIndex[normProvider] || 0) % pool.length;

  // Build round-robin candidate order, prioritizing healthy keys not currently in session cooldown
  const rotatedPool = pool.map((_, idx) => pool[(startIndex + idx) % pool.length]);
  const healthyCandidates = rotatedPool.filter(
    (k) => (keyCooldownUntil[getCooldownKey(normProvider, k.key_value)] || 0) <= now
  );
  const cooldownCandidates = rotatedPool.filter(
    (k) => (keyCooldownUntil[getCooldownKey(normProvider, k.key_value)] || 0) > now
  );
  const orderedCandidates = [...healthyCandidates, ...cooldownCandidates];

  let lastError: any = null;

  for (let i = 0; i < orderedCandidates.length; i++) {
    const currentCandidate = orderedCandidates[i];
    const cooldownKey = getCooldownKey(normProvider, currentCandidate.key_value);

    try {
      const result = await executor(currentCandidate.key_value, currentCandidate);

      // Clear any previous cooldown and advance rotation index on success
      delete keyCooldownUntil[cooldownKey];
      const originalIndex = pool.findIndex((p) => p.key_value === currentCandidate.key_value);
      providerRosterIndex[normProvider] = ((originalIndex >= 0 ? originalIndex : i) + 1) % pool.length;
      return result;
    } catch (error: any) {
      lastError = error;

      // Do not rotate keys if caller manually aborted the workflow (non-timeout AbortError)
      if (error?.name === 'AbortError' && !String(error?.message || '').toLowerCase().includes('timeout')) {
        throw error;
      }

      const errorMsg = String(error?.message || error || '').toLowerCase();
      const isProxyOrPromptOrModelError =
        isModelFailureError(errorMsg) ||
        isPayloadTooLargeError(errorMsg) ||
        errorMsg.includes('proxy_html_response') ||
        errorMsg.includes('failed to validate json') ||
        errorMsg.includes('json_validate_failed');

      const isPermanentAuthError =
        errorMsg.includes('api_key_invalid') ||
        errorMsg.includes('api key not valid') ||
        errorMsg.includes('invalid api key') ||
        errorMsg.includes('401') ||
        errorMsg.includes('unauthorized');

      const isRateLimitError =
        errorMsg.includes('429') ||
        errorMsg.includes('402') ||
        errorMsg.includes('rate limit') ||
        errorMsg.includes('rate_limit') ||
        errorMsg.includes('quota') ||
        errorMsg.includes('resource_exhausted') ||
        errorMsg.includes('too many requests') ||
        errorMsg.includes('exceeded') ||
        errorMsg.includes('credit');

      const isTransientOrTimeoutError =
        errorMsg.includes('timeout') ||
        errorMsg.includes('timed out') ||
        errorMsg.includes('408') ||
        errorMsg.includes('500') ||
        errorMsg.includes('502') ||
        errorMsg.includes('504') ||
        errorMsg.includes('failed to fetch') ||
        errorMsg.includes('network');

      const isKeyFailoverError = !isProxyOrPromptOrModelError && (
        isPermanentAuthError ||
        isRateLimitError ||
        isTransientOrTimeoutError ||
        errorMsg.includes('invalid_argument') ||
        errorMsg.includes('400') ||
        errorMsg.includes('403')
      );

      if (!errorMsg.includes('proxy_html_response')) {
        if (isPermanentAuthError) {
          keyCooldownUntil[cooldownKey] = Date.now() + 10 * 60 * 1000; // 10 min cooldown for invalid keys
        } else if (isRateLimitError) {
          keyCooldownUntil[cooldownKey] = Date.now() + 60 * 1000; // 60 sec cooldown for rate-limited keys
        }
      }

      if (isKeyFailoverError && i < orderedCandidates.length - 1) {
        console.warn(
          `[AiKeyRosterService] Key "${currentCandidate.label}" for ${normProvider} failed (${errorMsg.slice(0, 100)}). ` +
          `Rotating automatically to next roster key...`
        );
        continue;
      }

      throw error;
    }
  }

  throw lastError || new Error(`All API keys in the roster failed.`);
};

/**
 * Test connectivity and validity of an API key
 */
export const testProviderKeyConnection = async (
  provider: string,
  keyValue: string,
  modelName?: string
): Promise<{ valid: boolean; message: string }> => {
  const norm = provider.toLowerCase().trim();
  if (!keyValue?.trim()) {
    return { valid: false, message: 'API Key cannot be empty' };
  }

  const cleanKey = keyValue.trim();

  try {
    if (norm === 'gemini') {
      const sheetModels = await getAiModelListByKey('Gemini');
      const configuredPrimary =
        modelName?.trim() || sheetModels.find((m) => isValidTextModelId('gemini', m)) || '';

      const runGeminiViaServer = async (cleanModel: string) => {
        const res = await fetch('/api/gemini/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: 'Reply with OK',
            model: cleanModel,
            maxTokens: 16,
            apiKey: cleanKey,
          }),
          signal: AbortSignal.timeout(25000),
        });
        const data = await res.json().catch(() => null);
        return {
          ok: res.ok,
          status: Number(data?.upstreamStatus) || res.status,
          statusText: res.statusText,
          data,
        };
      };

      const runGeminiTest = async (testModel: string) => {
        const cleanModel = testModel.trim().replace(/^models\//i, '');
        if (shouldUseGeminiServerProxy()) {
          return await runGeminiViaServer(cleanModel);
        }

        try {
          const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-goog-api-key': cleanKey,
              },
              body: JSON.stringify({
                contents: [{ role: 'user', parts: [{ text: 'Reply with OK' }] }],
                generationConfig: { maxOutputTokens: 16 },
              }),
              signal: AbortSignal.timeout(25000),
            }
          );
          const data = await res.json().catch(() => null);
          const rawErr = data?.error?.message || data?.message || '';
          if (!res.ok && isProxyGenerationDisabledError(rawErr)) {
            markGeminiClientProxyBlocked();
            return await runGeminiViaServer(cleanModel);
          }
          return {
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            data,
          };
        } catch (directErr: any) {
          if (isProxyGenerationDisabledError(directErr)) {
            markGeminiClientProxyBlocked();
            return await runGeminiViaServer(cleanModel);
          }
          throw directErr;
        }
      };

      const discoveredList = !configuredPrimary
        ? await discoverFallbackModels('gemini', { apiKey: cleanKey })
        : [];
      let usedModel = configuredPrimary || discoveredList[0] || '';
      if (!usedModel) {
        return {
          valid: false,
          message: 'No compatible text models were discovered for this API key.',
        };
      }

      let res = await runGeminiTest(usedModel);
      if (!res.ok) {
        const rawMsg = res.data?.error?.message || res.data?.message || res.statusText || 'API did not return a valid response.';
        if (isModelFailureError(`${res.status} ${rawMsg}`)) {
          const candidates = await discoverFallbackModels('gemini', {
            apiKey: cleanKey,
            excludeModels: [usedModel],
          });
          for (const altModel of candidates.slice(0, 3)) {
            usedModel = altModel;
            res = await runGeminiTest(usedModel);
            if (res.ok) break;
          }
        } else {
          const aqHint = cleanKey.startsWith('AQ.')
            ? ' (Note: Keys starting with "AQ." are not standard Google AI Studio "AIzaSy..." API keys.)'
            : '';
          return { valid: false, message: `${rawMsg}${aqHint}` };
        }
      }

      if (res.ok) {
        const textOut =
          res.data?.candidates?.[0]?.content?.parts?.[0]?.text ?? res.data?.text;
        if (res.data && textOut !== undefined) {
          return { valid: true, message: `Connection verified! (Model: ${res.data?.model || usedModel})` };
        }
      }
      const rawMsg = res.data?.error?.message || res.data?.message || 'API did not return a valid response.';
      const aqHint = cleanKey.startsWith('AQ.')
        ? ' (Note: Keys starting with "AQ." are not standard Google AI Studio "AIzaSy..." API keys.)'
        : '';
      return { valid: false, message: `${rawMsg}${aqHint}` };
    } else if (norm === 'groq') {
      const configuredPrimary = modelName?.trim() || (await getAiModelByKey('Groq'));
      const runGroqTest = async (testModel: string) =>
        await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cleanKey}`,
          },
          body: JSON.stringify({
            model: testModel,
            messages: [{ role: 'user', content: 'Reply with OK' }],
            max_tokens: 32,
          }),
          signal: AbortSignal.timeout(25000),
        });

      const discoveredList = !configuredPrimary
        ? await discoverFallbackModels('groq', { apiKey: cleanKey })
        : [];
      let usedModel = configuredPrimary || discoveredList[0] || '';
      if (!usedModel) {
        return {
          valid: false,
          message: 'No active chat models were discovered for this API key.',
        };
      }

      let res = await runGroqTest(usedModel);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const rawMsg = errJson?.error?.message || res.statusText;
        if (isModelFailureError(`${res.status} ${rawMsg}`)) {
          const candidates = await discoverFallbackModels('groq', {
            apiKey: cleanKey,
            excludeModels: [usedModel],
          });
          for (const altModel of candidates.slice(0, 3)) {
            usedModel = altModel;
            res = await runGroqTest(usedModel);
            if (res.ok) break;
          }
        } else {
          return { valid: false, message: `Failed (${res.status}): ${rawMsg}` };
        }
      }

      if (res.ok) {
        return { valid: true, message: `Connection verified! (Model: ${usedModel})` };
      } else {
        const errJson = await res.json().catch(() => ({}));
        return {
          valid: false,
          message: `Failed (${res.status}): ${errJson?.error?.message || res.statusText}`,
        };
      }
    } else if (norm === 'openrouter') {
      const targetModel = modelName?.trim() || (await getAiModelByKey('OpenRouter')) || 'openrouter/free';
      const runOpenRouterTest = async (testModel: string) =>
        await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cleanKey}`,
            'HTTP-Referer': 'https://xeenaps.app',
            'X-Title': 'Xeenaps PKM',
          },
          body: JSON.stringify({
            model: testModel,
            messages: [{ role: 'user', content: 'Reply with OK' }],
            max_tokens: 64,
            reasoning: { effort: 'none', exclude: true },
          }),
          signal: AbortSignal.timeout(25000),
        });

      let usedModel = targetModel;
      let res = await runOpenRouterTest(usedModel);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const rawMsg = errJson?.error?.message || res.statusText;
        if (isModelFailureError(`${res.status} ${rawMsg}`)) {
          const candidates = await discoverFallbackModels('openrouter', {
            excludeModels: [usedModel],
          });
          if (candidates.length > 0) {
            usedModel = candidates[0];
            res = await runOpenRouterTest(usedModel);
          }
        } else {
          return { valid: false, message: `Failed (${res.status}): ${rawMsg}` };
        }
      }

      if (res.ok) {
        return { valid: true, message: `Connection verified! (Model: ${usedModel})` };
      } else {
        const errJson = await res.json().catch(() => ({}));
        return {
          valid: false,
          message: `Failed (${res.status}): ${errJson?.error?.message || res.statusText}`,
        };
      }
    } else if (norm === 'glm' || norm === 'zai' || norm === 'zhipu') {
      const targetModel = modelName?.trim() || (await getAiModelByKey('Zhipu')) || (await getAiModelByKey('GLM')) || 'glm-4.7-flash';
      const runGlmTest = async (testModel: string) => {
        try {
          const res = await fetch('/api/glm/generate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: 'Reply with OK',
              model: testModel,
              maxTokens: 32,
              apiKey: cleanKey,
            }),
            signal: AbortSignal.timeout(30000),
          });
          const rawText = await res.text();
          let json: any = null;
          try {
            json = JSON.parse(rawText);
          } catch {}
          return {
            ok: res.ok,
            status: res.status,
            statusText: res.statusText,
            rawText,
            json,
          };
        } catch (fetchErr: any) {
          return {
            ok: false,
            status: 0,
            statusText: fetchErr?.message || 'Network error',
            rawText: '',
            json: null,
          };
        }
      };

      let usedModel = targetModel;
      let testRes = await runGlmTest(usedModel);

      // Check if server returned HTML (Vite SPA Fallback)
      if (testRes.rawText && (testRes.rawText.startsWith('<!DOCTYPE') || testRes.rawText.startsWith('<html'))) {
        console.error('[AiKeyRosterService] Connection test returned HTML instead of API JSON:', testRes.rawText.slice(0, 200));
        return {
          valid: false,
          message: 'Server proxy returned HTML instead of JSON. Please refresh the page and try again.',
        };
      }

      if (!testRes.ok) {
        const rawMsg = testRes.json?.message || testRes.json?.error?.message || testRes.rawText?.slice(0, 100) || testRes.statusText || 'Connection failed';
        console.warn(`[AiKeyRosterService] GLM test primary model "${usedModel}" failed (${testRes.status}): ${rawMsg}`);

        if (isModelFailureError(`${testRes.status} ${rawMsg}`)) {
          const candidates = await discoverFallbackModels('glm', {
            apiKey: cleanKey,
            excludeModels: [usedModel],
          });
          if (candidates.length > 0) {
            usedModel = candidates[0];
            console.log(`[AiKeyRosterService] Testing fallback GLM model: ${usedModel}...`);
            testRes = await runGlmTest(usedModel);
          }
        }
      }

      if (testRes.ok) {
        if (testRes.json?.text || testRes.json?.status === 'success') {
          console.log(`[AiKeyRosterService] Connection verified successfully with model: ${testRes.json?.model || usedModel}`);
          return { valid: true, message: `Connection verified! (Model: ${testRes.json?.model || usedModel})` };
        }
        return {
          valid: false,
          message: `Failed (${testRes.status}): ${testRes.json?.message || 'Model returned an empty response.'}`,
        };
      }

      const finalMsg = testRes.json?.message || testRes.json?.error?.message || testRes.rawText?.slice(0, 100) || testRes.statusText || 'Connection test failed';
      console.error(`[AiKeyRosterService] Connection test failed (${testRes.status}):`, finalMsg);
      return {
        valid: false,
        message: `Failed (${testRes.status}): ${finalMsg}`,
      };
    } else if (norm === 'cerebras') {
      const targetModel = modelName?.trim() || (await getAiModelByKey('Cerebras')) || 'llama3.3-70b';
      const runCerebrasTest = async (testModel: string) =>
        await fetch('https://api.cerebras.ai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${cleanKey}`,
          },
          body: JSON.stringify({
            model: testModel,
            messages: [{ role: 'user', content: 'Reply with OK' }],
            max_tokens: 32,
          }),
          signal: AbortSignal.timeout(25000),
        });

      let usedModel = targetModel;
      let res = await runCerebrasTest(usedModel);
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const rawMsg = errJson?.error?.message || res.statusText;
        if (isModelFailureError(`${res.status} ${rawMsg}`)) {
          const candidates = await discoverFallbackModels('cerebras', {
            apiKey: cleanKey,
            excludeModels: [usedModel],
          });
          if (candidates.length > 0) {
            usedModel = candidates[0];
            res = await runCerebrasTest(usedModel);
          }
        } else {
          return { valid: false, message: `Failed (${res.status}): ${rawMsg}` };
        }
      }

      if (res.ok) {
        return { valid: true, message: `Connection verified! (Model: ${usedModel})` };
      } else {
        const errJson = await res.json().catch(() => ({}));
        return {
          valid: false,
          message: `Failed (${res.status}): ${errJson?.error?.message || res.statusText}`,
        };
      }
    }

    return { valid: true, message: `Key format for ${provider} accepted` };
  } catch (err: any) {
    return { valid: false, message: err?.message || 'Connection test failed' };
  }
};
