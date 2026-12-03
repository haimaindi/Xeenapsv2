/**
 * XEENAPS AI MODEL CONFIGURATION SERVICE
 * Centralized Single Source of Truth for all AI Model configurations across Xeenaps.
 * Fetches and parses Google Spreadsheet dynamically based on Column A (Key/Provider) -> Column B (Model Name/Endpoint).
 * Default Canonical Spreadsheet URL:
 * https://docs.google.com/spreadsheets/d/1x5buMkwYLLm4ijyf77lTfBD-Jtka66mBfSgT6qrQshw/edit?gid=0#gid=0
 */

import { clearResolvedModelCache } from './aiModelDiscoveryService';

export const DEFAULT_AI_MODEL_SPREADSHEET_URL = 'https://docs.google.com/spreadsheets/d/1x5buMkwYLLm4ijyf77lTfBD-Jtka66mBfSgT6qrQshw/export?format=csv';
const LEGACY_AI_MODEL_SPREADSHEET_ID = '1RVYM2-U5LRb8S8JElRSEv2ICHdlOp9pnulcAM8Nd44s';
export const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-flash-latest';

const AI_MODEL_CONFIG_CACHE_KEY = 'xeenaps_ai_model_config_cache';
const AI_MODEL_CONFIG_SYNCED_AT_KEY = 'xeenaps_ai_model_config_synced_at';
const AI_MODEL_SPREADSHEET_URL_KEY = 'xeenaps_ai_model_spreadsheet_url';
const MODEL_CONFIG_TTL_MS = 2 * 60 * 1000; // 2 minutes TTL for zero-config long-term spreadsheet updates

export interface AiModelConfigMap {
  GeminiTTS?: string;
  GeminiImage?: string;
  Gemini?: string;
  Groq?: string;
  GLM?: string;
  Zhipu?: string;
  ZAI?: string;
  Cerebras?: string;
  OpenRouter?: string;
  rosters?: Record<string, string[]>;
  [key: string]: string | Record<string, string[]> | undefined;
}

// In-memory cache & sync deduplication state
let inMemoryConfigCache: AiModelConfigMap | null = null;
let lastSyncTimestamp = 0;
let inFlightSyncPromise: Promise<AiModelConfigMap> | null = null;

/**
 * Normalize human-readable Gemini model names (e.g. "Gemini 3.5 Flash Lite")
 * into canonical slug format ("gemini-3.5-flash-lite").
 */
const normalizeGeminiSlugIfNeeded = (val: string): string => {
  const clean = (val || '').trim().replace(/^models\//i, '');
  if (!clean) return '';
  return /[\sA-Z]/.test(clean)
    ? clean.toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    : clean;
};

/**
 * Parse a single CSV/TSV/Pipe line respecting basic double-quoted cells
 */
const splitSpreadsheetLine = (line: string): string[] => {
  if (line.includes('\t')) {
    return line.split('\t').map((p) => p.replace(/^["']|["']$/g, '').trim());
  }
  if (line.includes('|')) {
    return line.split('|').map((p) => p.replace(/^["']|["']$/g, '').trim());
  }
  if (line.includes(',')) {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cells.push(current.replace(/^["']|["']$/g, '').trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.replace(/^["']|["']$/g, '').trim());
    return cells;
  }
  return [line.replace(/^["']|["']$/g, '').trim()];
};

const pushRosterModel = (
  rosters: Record<string, string[]>,
  rosterKey: string,
  modelVal: string
) => {
  const clean = (modelVal || '').trim();
  if (!clean) return;
  if (!rosters[rosterKey]) {
    rosters[rosterKey] = [];
  }
  const exists = rosters[rosterKey].some((m) => m.toLowerCase() === clean.toLowerCase());
  if (!exists) {
    rosters[rosterKey].push(clean);
  }
};

/**
 * Smart Model Name Extractor
 * Extracts standard model identifier if Column B contains a full REST URL endpoint,
 * e.g., "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent"
 * -> returns "gemini-flash-latest"
 */
export const extractModelNameFromValue = (rawVal: string): string => {
  if (!rawVal || !rawVal.trim()) return '';

  const clean = rawVal.trim();

  // Handle full Google Gemini REST API URLs
  if (clean.includes('/models/')) {
    const match = clean.match(/\/models\/([a-zA-Z0-9-._]+)(?::[a-zA-Z]+)?/);
    if (match && match[1]) {
      return match[1];
    }
  }

  // Handle URL strings if ending in model parameter
  if (clean.startsWith('http://') || clean.startsWith('https://')) {
    try {
      const urlObj = new URL(clean);
      const pathname = urlObj.pathname;
      const parts = pathname.split('/').filter(Boolean);
      const lastPart = parts[parts.length - 1] || '';
      return lastPart.replace(/:[a-zA-Z]+$/, '');
    } catch {
      return clean;
    }
  }

  return clean;
};

/**
 * Load cached model configurations from LocalStorage or Memory
 */
export const getAiModelConfig = (): AiModelConfigMap => {
  if (inMemoryConfigCache) {
    return inMemoryConfigCache;
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(AI_MODEL_CONFIG_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          inMemoryConfigCache = parsed;
          const savedSyncedAt = Number(localStorage.getItem(AI_MODEL_CONFIG_SYNCED_AT_KEY) || '0');
          if (savedSyncedAt > 0) {
            lastSyncTimestamp = savedSyncedAt;
          }
          return parsed;
        }
      }
    }
  } catch (err) {
    console.warn('[AiModelConfigService] Failed to load config cache:', err);
  }

  return {};
};

/**
 * Save model configuration map to LocalStorage and memory
 */
export const saveAiModelConfig = (configMap: Partial<AiModelConfigMap>): AiModelConfigMap => {
  const current = getAiModelConfig();
  const updated: AiModelConfigMap = {
    ...current,
    ...configMap,
    rosters: {
      ...(current.rosters || {}),
      ...(configMap.rosters || {}),
    },
  };

  inMemoryConfigCache = updated;
  lastSyncTimestamp = Date.now();
  clearResolvedModelCache();

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AI_MODEL_CONFIG_CACHE_KEY, JSON.stringify(updated));
      localStorage.setItem(AI_MODEL_CONFIG_SYNCED_AT_KEY, String(lastSyncTimestamp));
    }
  } catch (err) {
    console.warn('[AiModelConfigService] Failed to save config cache:', err);
  }

  return updated;
};

/**
 * Parse raw text/CSV content from Google Spreadsheet or Apps Script
 * Scans line by line dynamically matching Column A (Provider/Key) -> Column B (Model Value).
 * Preserves multi-row ordered rosters (top-to-bottom priority) while keeping Row #1 as primary scalar.
 */
export const parseSpreadsheetModelConfig = (rawContent: string): AiModelConfigMap => {
  if (!rawContent || !rawContent.trim()) {
    return getAiModelConfig();
  }

  const parsedMap: AiModelConfigMap = { rosters: {} };
  const rosters = parsedMap.rosters!;
  const lines = rawContent.split(/\r?\n/);

  for (const line of lines) {
    if (!line.trim()) continue;

    const parts = splitSpreadsheetLine(line);
    if (parts.length >= 1) {
      const colA = parts[0] || '';
      const rawColB = parts.length >= 2 ? (parts[1] || '') : '';

      // Skip header row if matches "provider" or "key"
      if (colA.toLowerCase() === 'provider' || colA.toLowerCase() === 'key') {
        continue;
      }

      if (colA) {
        const extractedModel = extractModelNameFromValue(rawColB);
        const lowerKey = colA.toLowerCase().replace(/[^a-z0-9]/g, '');

        // Store first occurrence under exact key so topmost row remains primary
        if (extractedModel && !parsedMap[colA]) {
          parsedMap[colA] = extractedModel;
        }

        if (lowerKey === 'geminitts') {
          if (extractedModel) {
            if (!parsedMap['GeminiTTS']) parsedMap['GeminiTTS'] = extractedModel;
            pushRosterModel(rosters, 'GeminiTTS', extractedModel);
          }
        } else if (lowerKey === 'geminiimage') {
          const normGeminiImg = normalizeGeminiSlugIfNeeded(extractedModel);
          if (normGeminiImg) {
            if (!parsedMap['GeminiImage']) parsedMap['GeminiImage'] = normGeminiImg;
            pushRosterModel(rosters, 'GeminiImage', normGeminiImg);
          }
        } else if (lowerKey === 'gemini') {
          const normGemini = normalizeGeminiSlugIfNeeded(extractedModel);
          if (normGemini) {
            if (!parsedMap['Gemini']) parsedMap['Gemini'] = normGemini;
            pushRosterModel(rosters, 'Gemini', normGemini);
          }
        } else if (lowerKey === 'groq') {
          if (extractedModel) {
            if (!parsedMap['Groq']) parsedMap['Groq'] = extractedModel;
            pushRosterModel(rosters, 'Groq', extractedModel);
          }
        } else if (lowerKey === 'glm' || lowerKey === 'zhipu' || lowerKey === 'zai') {
          if (extractedModel) {
            if (!parsedMap['GLM']) parsedMap['GLM'] = extractedModel;
            if (!parsedMap['Zhipu']) parsedMap['Zhipu'] = extractedModel;
            if (!parsedMap['ZAI']) parsedMap['ZAI'] = extractedModel;
            pushRosterModel(rosters, 'GLM', extractedModel);
            pushRosterModel(rosters, 'Zhipu', extractedModel);
            pushRosterModel(rosters, 'ZAI', extractedModel);
          }
        } else if (lowerKey === 'cerebras') {
          if (extractedModel) {
            if (!parsedMap['Cerebras']) parsedMap['Cerebras'] = extractedModel;
            pushRosterModel(rosters, 'Cerebras', extractedModel);
          }
        } else if (lowerKey === 'openrouter') {
          if (extractedModel) {
            if (!parsedMap['OpenRouter']) parsedMap['OpenRouter'] = extractedModel;
            pushRosterModel(rosters, 'OpenRouter', extractedModel);
          }
        } else if (extractedModel) {
          pushRosterModel(rosters, colA, extractedModel);
        }
      }
    }
  }

  const hasValues =
    Object.keys(rosters).length > 0 ||
    Object.keys(parsedMap).some((k) => k !== 'rosters' && Boolean(parsedMap[k]));

  if (hasValues) {
    // Replace stale cache completely with freshly parsed sheet snapshot so removed rows disappear immediately
    inMemoryConfigCache = parsedMap;
    lastSyncTimestamp = Date.now();
    clearResolvedModelCache();
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AI_MODEL_CONFIG_CACHE_KEY, JSON.stringify(parsedMap));
        localStorage.setItem(AI_MODEL_CONFIG_SYNCED_AT_KEY, String(lastSyncTimestamp));
      }
    } catch (err) {
      console.warn('[AiModelConfigService] Failed to persist parsed config:', err);
    }
  }

  return getAiModelConfig();
};

/**
 * Fetch and sync model configurations directly from a Google Sheet CSV URL
 */
export const fetchModelConfigFromSpreadsheetUrl = async (
  url?: string,
  signal?: AbortSignal
): Promise<AiModelConfigMap> => {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  if (!url && inFlightSyncPromise) {
    return inFlightSyncPromise;
  }

  const runSync = async (): Promise<AiModelConfigMap> => {
    let targetUrl = url?.trim();

    if (!targetUrl && typeof localStorage !== 'undefined') {
      const storedUrl = localStorage.getItem(AI_MODEL_SPREADSHEET_URL_KEY) || '';
      if (storedUrl.includes(LEGACY_AI_MODEL_SPREADSHEET_ID)) {
        localStorage.setItem(AI_MODEL_SPREADSHEET_URL_KEY, DEFAULT_AI_MODEL_SPREADSHEET_URL);
        localStorage.removeItem(AI_MODEL_CONFIG_CACHE_KEY);
        localStorage.removeItem(AI_MODEL_CONFIG_SYNCED_AT_KEY);
        inMemoryConfigCache = null;
        lastSyncTimestamp = 0;
        clearResolvedModelCache();
        targetUrl = DEFAULT_AI_MODEL_SPREADSHEET_URL;
      } else {
        targetUrl = storedUrl;
      }
    }

    if (!targetUrl) {
      // Environment variable or canonical default
      try {
        // @ts-ignore
        targetUrl = import.meta.env?.VITE_AI_MODEL_SPREADSHEET_URL || process.env?.VITE_AI_MODEL_SPREADSHEET_URL || DEFAULT_AI_MODEL_SPREADSHEET_URL;
      } catch {
        targetUrl = DEFAULT_AI_MODEL_SPREADSHEET_URL;
      }
    }

    if (!targetUrl) {
      return getAiModelConfig();
    }

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AI_MODEL_SPREADSHEET_URL_KEY, targetUrl);
      }

      // Convert edit URL to CSV export URL automatically
      let fetchUrl = targetUrl;
      if (targetUrl.includes('docs.google.com/spreadsheets/d/')) {
        const sheetIdMatch = targetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
        if (sheetIdMatch && sheetIdMatch[1] && !targetUrl.includes('export?format=csv')) {
          fetchUrl = `https://docs.google.com/spreadsheets/d/${sheetIdMatch[1]}/export?format=csv`;
        }
      }

      // Cache-busting query param to bypass browser/CDN stale CSV responses + 5s safety timeout
      const separator = fetchUrl.includes('?') ? '&' : '?';
      const bustedUrl = `${fetchUrl}${separator}_t=${Date.now()}`;
      const controller = new AbortController();
      const onParentAbort = () => controller.abort(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
      if (signal) {
        if (signal.aborted) onParentAbort();
        else signal.addEventListener('abort', onParentAbort, { once: true });
      }
      const timeoutId = setTimeout(() => controller.abort('TIMEOUT'), 5000);

      try {
        const response = await fetch(bustedUrl, { signal: controller.signal, cache: 'no-store' });
        if (response.ok) {
          const csvText = await response.text();
          return parseSpreadsheetModelConfig(csvText);
        }
      } finally {
        clearTimeout(timeoutId);
        if (signal) {
          signal.removeEventListener('abort', onParentAbort);
        }
      }
    } catch (err: any) {
      if (signal?.aborted) {
        throw signal.reason ?? err;
      }
      console.warn('[AiModelConfigService] Sync from spreadsheet failed, using cache:', err);
    }

    return getAiModelConfig();
  };

  if (!url) {
    inFlightSyncPromise = runSync().finally(() => {
      inFlightSyncPromise = null;
    });
    return inFlightSyncPromise;
  }

  return runSync();
};

/**
 * Ensure config is synced if empty or stale
 */
const ensureSyncedAiModelConfig = async (signal?: AbortSignal): Promise<AiModelConfigMap> => {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  let config = getAiModelConfig();
  const isCacheEmpty = Object.keys(config).length === 0;
  const isCacheStale = !lastSyncTimestamp || (Date.now() - lastSyncTimestamp > MODEL_CONFIG_TTL_MS);

  if (isCacheEmpty || isCacheStale) {
    try {
      config = await fetchModelConfigFromSpreadsheetUrl(undefined, signal);
    } catch (err: any) {
      if (signal?.aborted) throw err;
    }
  }
  return config;
};

/**
 * Lookup dynamic ordered model roster by Column A key (Layer 1 priority order: top-to-bottom)
 */
export const getAiModelListByKey = async (
  keyName: string,
  fallbackDefaults: string[] = [],
  signal?: AbortSignal
): Promise<string[]> => {
  const config = await ensureSyncedAiModelConfig(signal);
  const normalizedKey = keyName.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
  const rosters = config.rosters || {};

  const dedupePush = (target: string[], candidate?: string) => {
    const clean = (candidate || '').trim();
    if (!clean) return;
    if (!target.some((m) => m.toLowerCase() === clean.toLowerCase())) {
      target.push(clean);
    }
  };

  const result: string[] = [];

  if (normalizedKey === 'glm' || normalizedKey === 'zhipu' || normalizedKey === 'zai') {
    for (const k of ['Zhipu', 'GLM', 'ZAI']) {
      if (Array.isArray(rosters[k])) {
        rosters[k].forEach((m) => dedupePush(result, m));
      }
      const scalar = config[k];
      if (typeof scalar === 'string') dedupePush(result, scalar);
    }
  } else {
    if (Array.isArray(rosters[keyName])) {
      rosters[keyName].forEach((m) => dedupePush(result, m));
    }
    for (const rk of Object.keys(rosters)) {
      if (rk.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedKey) {
        rosters[rk].forEach((m) => dedupePush(result, m));
      }
    }
    const exactVal = config[keyName];
    if (typeof exactVal === 'string') dedupePush(result, exactVal);

    for (const k of Object.keys(config)) {
      if (k === 'rosters') continue;
      if (k.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedKey) {
        const val = config[k];
        if (typeof val === 'string') dedupePush(result, val);
      }
    }
  }

  if (result.length === 0 && fallbackDefaults.length > 0) {
    fallbackDefaults.forEach((m) => dedupePush(result, m));
  }

  return result;
};

/**
 * Lookup primary dynamic model name by Column A key (Row #1)
 */
export const getAiModelByKey = async (
  keyName: string,
  fallbackDefault?: string,
  signal?: AbortSignal
): Promise<string> => {
  const list = await getAiModelListByKey(keyName, [], signal);
  if (list.length > 0) {
    return list[0];
  }
  return fallbackDefault !== undefined ? fallbackDefault : '';
};

/**
 * Helper specifically for Gemini Image Generation model
 * Looks up Column A = 'GeminiImage'
 */
export const getGeminiImageModel = async (): Promise<string> => {
  const model = await getAiModelByKey('GeminiImage');
  return model;
};

/**
 * Helper specifically for Gemini TTS ordered roster
 * Looks up Column A = 'GeminiTTS'. Returns empty array when unconfigured so live auto-discovery leads.
 */
export const getGeminiTtsModels = async (signal?: AbortSignal): Promise<string[]> => {
  return await getAiModelListByKey('GeminiTTS', [], signal);
};

/**
 * Helper specifically for Gemini Text Copilot model
 * Looks up Column A = 'Gemini'
 */
export const getGeminiTextModel = async (): Promise<string> => {
  const model = await getAiModelByKey('Gemini');
  if (model && model.trim()) {
    return model.trim();
  }
  return DEFAULT_GEMINI_TEXT_MODEL;
};

/**
 * Manually update the Gemini Image model name
 */
export const saveGeminiImageModel = (modelName: string): string => {
  const cleanModel = extractModelNameFromValue(modelName);
  saveAiModelConfig({ GeminiImage: cleanModel });
  return cleanModel;
};

export default {
  DEFAULT_AI_MODEL_SPREADSHEET_URL,
  DEFAULT_GEMINI_IMAGE_MODEL,
  DEFAULT_GEMINI_TEXT_MODEL,
  extractModelNameFromValue,
  getAiModelConfig,
  saveAiModelConfig,
  getAiModelByKey,
  getAiModelListByKey,
  getGeminiImageModel,
  getGeminiTtsModels,
  getGeminiTextModel,
  saveGeminiImageModel,
  parseSpreadsheetModelConfig,
  fetchModelConfigFromSpreadsheetUrl,
};
