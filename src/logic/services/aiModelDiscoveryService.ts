/**
 * XEENAPS AI MODEL DISCOVERY SERVICE
 * Single Responsibility (AGENTS.md Modular Monolith):
 * Dynamically discovers, filters, ranks, and caches compatible active text/chat/JSON models
 * from live provider APIs (Gemini, Groq, OpenRouter) whenever the primary Spreadsheet model
 * is deprecated, unavailable (404), overloaded (503), or incompatible.
 */

export type DiscoveryProvider = 'gemini' | 'groq' | 'openrouter' | 'glm' | 'cerebras';

export interface DiscoveredModelEntry {
  id: string;
  displayName?: string;
  contextWindow?: number;
  outputTokenLimit?: number;
  supportsJsonMode?: boolean;
  supportsReasoning?: boolean;
  supportedActions?: string[];
  active?: boolean;
}

export interface DiscoverFallbackOptions {
  apiKey?: string;
  excludeModels?: string[];
  deprioritizedModels?: string[];
  healthBoostMap?: Record<string, number>;
  jsonMode?: boolean;
  minContextWindow?: number;
  taskComplexity?: 'standard' | 'deep';
  signal?: AbortSignal;
}

const CATALOG_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RESOLVED_FALLBACK_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DISCOVERY_TIMEOUT_MS = 6000;

const catalogCache: Record<string, { fetchedAt: number; models: DiscoveredModelEntry[] }> = {};
const inFlightCatalogRequests: Record<string, Promise<DiscoveredModelEntry[]> | undefined> = {};
const resolvedFallbackCache: Record<string, { model: string; resolvedAt: number }> = {};

const getApiKeyCacheTag = (apiKey?: string): string => {
  const clean = (apiKey || '').trim();
  if (!clean) return 'anon';
  if (clean.length <= 12) return clean;
  return `${clean.slice(0, 6)}_${clean.slice(-6)}`;
};

let geminiClientProxyBlocked = false;

/**
 * Detect whether the app is currently running inside AI Studio Preview iframe/origin
 * where AI Studio's injected browser proxy intercepts direct client calls to
 * generativelanguage.googleapis.com:generateContent with PROXY_GENERATION_DISABLED.
 */
export const isAiStudioPreviewHost = (): boolean => {
  if (typeof window === 'undefined') return false;
  const host = (window.location?.hostname || '').toLowerCase();
  const isIframe = typeof window !== 'undefined' && window.parent !== window;
  const isDev = Boolean((import.meta as any)?.env?.DEV);
  return (
    isDev ||
    isIframe ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /(^|\.)(run\.app|aistudio\.google\.com|scf\.usercontent\.goog|googleusercontent\.com|aistudio\.build)$/i.test(host)
  );
};

export const markGeminiClientProxyBlocked = (): void => {
  geminiClientProxyBlocked = true;
};

export const shouldUseGeminiServerProxy = (): boolean => {
  return geminiClientProxyBlocked || isAiStudioPreviewHost();
};

export const isProxyGenerationDisabledError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  return (
    msg.includes('proxy_generation_disabled') ||
    msg.includes('generatecontent is not supported') ||
    msg.includes('proxy generation disabled')
  );
};

const linkSignalWithTimeout = (
  timeoutMs: number,
  parentSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void } => {
  const controller = new AbortController();
  const onParentAbort = () => {
    controller.abort(parentSignal?.reason ?? new DOMException('Aborted', 'AbortError'));
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      onParentAbort();
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    controller.abort(new Error('DISCOVERY_TIMEOUT'));
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
};

/**
 * Determine whether an error is caused by request payload/TPM size exceeding model ceiling (HTTP 413 / TPM)
 * rather than model deprecation or invalid API key.
 */
export const isPayloadTooLargeError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  return (
    msg.includes('413') ||
    msg.includes('request too large') ||
    msg.includes('tokens per minute') ||
    msg.includes('(tpm)') ||
    msg.includes('context_length_exceeded') ||
    msg.includes('maximum context length')
  );
};

/**
 * Determine whether an error is caused by an invalid/revoked API key (fail-fast to next key).
 */
export const isPermanentAuthError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('api key expired') ||
    msg.includes('invalid api key') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthorized') ||
    msg.includes('status 401') ||
    msg.includes('(401)') ||
    msg.includes('error (401)') ||
    msg.includes('error (403)') ||
    /\b401\b/.test(msg)
  );
};

/**
 * Determine whether an error came from an intermediate gateway/proxy returning HTML
 * or blocking client-side browser calls rather than from the AI model itself.
 */
export const isProxyHtmlOrGatewayError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  return (
    msg.includes('proxy_html_response') ||
    msg.includes('returned html instead of json') ||
    msg.includes('returned html instead of sse') ||
    msg.includes('temporary gateway interruption') ||
    isProxyGenerationDisabledError(msg)
  );
};

/**
 * Determine whether a model ID genuinely does not exist or is deprecated/unsupported (404/decommissioned).
 * Excludes auth, payload, and proxy/gateway HTML errors so transient glitches never poison all keys.
 */
export const isGlobalModelUnavailableError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  if (
    isPayloadTooLargeError(msg) ||
    isPermanentAuthError(msg) ||
    isProxyHtmlOrGatewayError(msg)
  ) {
    return false;
  }
  return (
    /\(\s*404\s*\)/.test(msg) ||
    /\bstatus\s*[:=]?\s*404\b/.test(msg) ||
    /\bhttp\s+404\b/.test(msg) ||
    msg.includes('not found for api version') ||
    msg.includes('is not found') ||
    msg.includes('no longer available') ||
    msg.includes('decommissioned') ||
    msg.includes('deprecated') ||
    msg.includes('does not exist') ||
    msg.includes('invalid model') ||
    msg.includes('unexpected model name format') ||
    msg.includes('model_not_found') ||
    msg.includes('model not supported') ||
    msg.includes('not supported for generatecontent') ||
    msg.includes('only supports interactions api') ||
    msg.includes('interactions api') ||
    msg.includes('does not support the requested response modalities')
  );
};

/**
 * Determine whether a (key, model) attempt hit rate limit, quota, overload, or empty/transient failure.
 */
export const isRateLimitOrCapacityError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('402') ||
    msg.includes('rate limit') ||
    msg.includes('rate_limit') ||
    msg.includes('quota') ||
    msg.includes('resource_exhausted') ||
    msg.includes('too many requests') ||
    msg.includes('exceeded') ||
    msg.includes('credit') ||
    msg.includes('503') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable')
  );
};

/**
 * Determine whether an error indicates the model has zero free-tier quota (limit: 0)
 * or requires billing/paid plan, so it can be long-cooled on that key without retrying every request.
 */
export const isFreeTierZeroQuotaError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  if (!msg) return false;
  const mentionsLimitZero =
    msg.includes('limit: 0') ||
    msg.includes('limit:0') ||
    msg.includes('quota limit: 0');
  const mentionsFreeTierZero =
    (msg.includes('free_tier') || msg.includes('freetier') || msg.includes('free tier')) &&
    (mentionsLimitZero || msg.includes('not available on free tier') || msg.includes('not enabled'));
  return mentionsLimitZero || mentionsFreeTierZero;
};

/**
 * Determine whether an error indicates temporary high demand, overload, or gateway timeout (503/504/TIMEOUT),
 * which is typically shared across API keys for that specific upstream model.
 */
export const isHighDemandOrOverloadError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  if (isPermanentAuthError(msg) || isPayloadTooLargeError(msg)) return false;
  // Never misclassify 400 client validation ("Manually set deadline 6s is too short. Minimum allowed deadline is 10s.") as model overload
  if (
    msg.includes('manually set deadline') ||
    msg.includes('minimum allowed deadline') ||
    msg.includes('is too short')
  ) {
    return false;
  }
  return (
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('unavailable') ||
    msg.includes('deadline exceeded') ||
    msg.includes('timeout') ||
    msg.includes('timed out')
  );
};

/**
 * Determine whether an error is caused by model incompatibility, deprecation, overload (503),
 * or empty model response rather than invalid API key / account quota.
 */
export const isModelFailureError = (errorOrMessage: any): boolean => {
  const msg = String(errorOrMessage?.message || errorOrMessage || '').toLowerCase();
  if (isPayloadTooLargeError(msg) || isProxyHtmlOrGatewayError(msg)) return false;
  return (
    isGlobalModelUnavailableError(msg) ||
    isHighDemandOrOverloadError(msg) ||
    msg.includes('empty response') ||
    msg.includes('mengembalikan respon kosong')
  );
};

export const getCachedResolvedModel = (provider: string, primaryModel: string): string | null => {
  const normProv = provider.toLowerCase().trim();
  const key = `${normProv}:${primaryModel.trim().toLowerCase()}`;
  const entry = resolvedFallbackCache[key];
  if (!entry) return null;
  if (Date.now() - entry.resolvedAt > RESOLVED_FALLBACK_TTL_MS) {
    delete resolvedFallbackCache[key];
    return null;
  }
  return entry.model;
};

export const setCachedResolvedModel = (
  provider: string,
  primaryModel: string,
  fallbackModel: string
): void => {
  const normProv = provider.toLowerCase().trim();
  const key = `${normProv}:${primaryModel.trim().toLowerCase()}`;
  if (!fallbackModel.trim() || fallbackModel.trim().toLowerCase() === primaryModel.trim().toLowerCase()) {
    return;
  }
  resolvedFallbackCache[key] = {
    model: fallbackModel.trim(),
    resolvedAt: Date.now(),
  };
};

export const clearResolvedModelCache = (provider?: string): void => {
  if (!provider) {
    Object.keys(resolvedFallbackCache).forEach((k) => delete resolvedFallbackCache[k]);
    return;
  }
  const prefix = `${provider.toLowerCase().trim()}:`;
  Object.keys(resolvedFallbackCache).forEach((k) => {
    if (k.startsWith(prefix)) delete resolvedFallbackCache[k];
  });
};

// ==========================================
// PROVIDER CATALOG FETCHERS + STRICT TEXT-ONLY CAPABILITY FILTERS
// ==========================================

const NON_TEXT_GEMINI_REGEX =
  /(^|[^a-z0-9])(image|tts|embedding|imagen|veo|lyria|robotics|transcribe|live|aqa|nano-banana|computer-use|deep-research|audio|bisect|realtime|native-audio|vision|speech|asr|dialog|music|learnlm|medlm|bison|customtools|retrieval|semantic|classifier|antigravity|omni|genie)(?=[^a-z0-9]|$)/i;
const GEMINI_BASE_NON_CHAT_REGEX = /(-pt$|-pt-|chat-bison|text-bison)/i;

const NON_CHAT_GROQ_REGEX =
  /(^|[^a-z0-9])(whisper|orpheus|playai|tts|stt|prompt-guard|safeguard|guard|moderation|embed|rerank|audio|distil-whisper|llama-guard|shield|compound|speech|transcribe)(?=[^a-z0-9]|$)/i;

const NON_CHAT_OPENROUTER_REGEX =
  /(^|[^a-z0-9])(embed|whisper|tts|audio|image|vision-only|diffusion|moderation|guard|speech|transcribe)(?=[^a-z0-9]|$)/i;

/**
 * Sanity-check any model ID (from Spreadsheet or discovery) to ensure obviously non-text
 * models (image/TTS/audio/embedding/guard) are skipped cleanly without rejecting future text models or codenames.
 */
export const isValidTextModelId = (provider: DiscoveryProvider, rawModelId: string): boolean => {
  const id = (rawModelId || '').trim().replace(/^models\//i, '').toLowerCase();
  if (!id) return false;

  if (provider === 'gemini') {
    return !NON_TEXT_GEMINI_REGEX.test(id) && !GEMINI_BASE_NON_CHAT_REGEX.test(id);
  }
  if (provider === 'groq') {
    return !NON_CHAT_GROQ_REGEX.test(id);
  }
  if (provider === 'openrouter') {
    if (id === 'openrouter/free' || id === 'openrouter/auto') return true;
    return !NON_CHAT_OPENROUTER_REGEX.test(id);
  }
  return true;
};

const parseGeminiModelEntry = (m: any): DiscoveredModelEntry | null => {
  const rawName = String(m?.id || m?.name || '').trim();
  const id = rawName.replace(/^models\//i, '');
  if (!id || NON_TEXT_GEMINI_REGEX.test(id) || GEMINI_BASE_NON_CHAT_REGEX.test(id)) {
    return null;
  }

  const actions: string[] = Array.isArray(m?.supportedGenerationMethods)
    ? m.supportedGenerationMethods
    : Array.isArray(m?.supportedActions)
    ? m.supportedActions
    : [];

  const supportsGenerate =
    actions.length > 0
      ? actions.some((a) => String(a).toLowerCase().trim() === 'generatecontent')
      : true;

  if (!supportsGenerate) return null;

  const outputTokenLimit = Number(m?.outputTokenLimit) || undefined;
  if (outputTokenLimit && outputTokenLimit < 2048) {
    return null;
  }

  return {
    id,
    displayName: String(m?.displayName || '').trim() || undefined,
    contextWindow: Number(m?.inputTokenLimit) || undefined,
    outputTokenLimit,
    supportsJsonMode: !id.toLowerCase().startsWith('gemma'),
    supportedActions: actions,
    active: true,
  };
};

const parseGeminiTtsModelEntry = (m: any): DiscoveredModelEntry | null => {
  const rawName = String(m?.id || m?.name || '').trim();
  const id = rawName.replace(/^models\//i, '');
  const displayName = String(m?.displayName || '').trim();
  if (!isValidTtsModelId(id, displayName)) {
    return null;
  }

  const actions: string[] = Array.isArray(m?.supportedGenerationMethods)
    ? m.supportedGenerationMethods
    : Array.isArray(m?.supportedActions)
    ? m.supportedActions
    : [];

  const supportsGenerate =
    actions.length > 0
      ? actions.some((a) => String(a).toLowerCase().trim() === 'generatecontent')
      : true;

  if (!supportsGenerate) return null;

  return {
    id,
    displayName: displayName || undefined,
    contextWindow: Number(m?.inputTokenLimit) || undefined,
    outputTokenLimit: Number(m?.outputTokenLimit) || undefined,
    supportedActions: actions,
    active: true,
  };
};

const NON_TTS_EXCLUDED_REGEX =
  /(^|[^a-z0-9])(native-audio|live|realtime|transcribe|asr|embedding|imagen|image|veo|lyria|music|bisect|aqa|computer-use|deep-research|nano-banana|genie|omni|antigravity|robotics)(?=[^a-z0-9]|$)/i;

/**
 * Sanity-check whether a Gemini model ID represents a unary generateContent TTS model
 * (excluding interactive Live native-audio, ASR transcription, image/video/embedding models).
 */
export const isValidTtsModelId = (rawModelId: string, displayName: string = ''): boolean => {
  const id = (rawModelId || '').trim().replace(/^models\//i, '').toLowerCase();
  if (!id) return false;
  if (NON_TTS_EXCLUDED_REGEX.test(id)) return false;
  const combined = `${id} ${displayName.toLowerCase()}`;
  return /(^|[^a-z0-9])tts(?=[^a-z0-9]|$)|text-to-speech/i.test(combined);
};

const fetchRawGeminiCatalogFromServerProxy = async (
  apiKey: string,
  signal: AbortSignal
): Promise<any[]> => {
  try {
    const res = await fetch('/api/gemini/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ apiKey }),
      signal,
    });
    if (!res.ok) return [];
    const text = await res.text();
    if (!text || text.trim().startsWith('<')) return [];
    const data = JSON.parse(text);
    return Array.isArray(data?.models) ? data.models : [];
  } catch {
    return [];
  }
};

const fetchRawGeminiCatalog = async (
  apiKey?: string,
  parentSignal?: AbortSignal
): Promise<any[]> => {
  const cleanKey = apiKey?.trim();
  if (!cleanKey || parentSignal?.aborted) return [];

  const { signal, cleanup } = linkSignalWithTimeout(DISCOVERY_TIMEOUT_MS, parentSignal);

  try {
    if (shouldUseGeminiServerProxy()) {
      return await fetchRawGeminiCatalogFromServerProxy(cleanKey, signal);
    }

    const rawModels: any[] = [];
    let pageToken = '';
    let pageCount = 0;

    while (pageCount < 3) {
      if (parentSignal?.aborted) return [];
      pageCount += 1;
      const url = pageToken
        ? `https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&pageToken=${encodeURIComponent(pageToken)}`
        : 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200';

      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'x-goog-api-key': cleanKey,
          'Accept': 'application/json',
        },
        signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (isProxyGenerationDisabledError(errText)) {
          markGeminiClientProxyBlocked();
          return await fetchRawGeminiCatalogFromServerProxy(cleanKey, signal);
        }
        break;
      }

      const data = await res.json().catch(() => null);
      const rawList = Array.isArray(data?.models) ? data.models : [];
      rawModels.push(...rawList);

      pageToken = typeof data?.nextPageToken === 'string' ? data.nextPageToken.trim() : '';
      if (!pageToken) break;
    }

    if (rawModels.length === 0 && !parentSignal?.aborted && !shouldUseGeminiServerProxy()) {
      return await fetchRawGeminiCatalogFromServerProxy(cleanKey, signal);
    }

    return rawModels;
  } catch (err: any) {
    if (parentSignal?.aborted) return [];
    if (isProxyGenerationDisabledError(err)) {
      markGeminiClientProxyBlocked();
      return await fetchRawGeminiCatalogFromServerProxy(cleanKey, signal);
    }
    return [];
  } finally {
    cleanup();
  }
};

const fetchGeminiCatalog = async (
  apiKey?: string,
  parentSignal?: AbortSignal
): Promise<DiscoveredModelEntry[]> => {
  const rawList = await fetchRawGeminiCatalog(apiKey, parentSignal);
  const collected: DiscoveredModelEntry[] = [];
  for (const m of rawList) {
    const entry = parseGeminiModelEntry(m);
    if (entry) collected.push(entry);
  }
  return collected;
};

const rawGeminiCacheByKey: Record<string, { fetchedAt: number; models: any[] }> = {};
const inFlightRawGeminiByKey: Record<string, Promise<any[]> | undefined> = {};

const getLiveRawGeminiCatalog = async (
  apiKey?: string,
  forceRefresh: boolean = false,
  signal?: AbortSignal
): Promise<any[]> => {
  if (signal?.aborted) return [];
  const keyTag = getApiKeyCacheTag(apiKey);
  const cached = rawGeminiCacheByKey[keyTag];
  if (!forceRefresh && cached && cached.models.length > 0 && Date.now() - cached.fetchedAt < CATALOG_CACHE_TTL_MS) {
    return cached.models;
  }
  const existingFlight = inFlightRawGeminiByKey[keyTag];
  if (existingFlight) return existingFlight;

  const loader = fetchRawGeminiCatalog(apiKey, signal)
    .then((list) => {
      if (list.length > 0) {
        rawGeminiCacheByKey[keyTag] = { fetchedAt: Date.now(), models: list };
      }
      return list;
    })
    .finally(() => {
      delete inFlightRawGeminiByKey[keyTag];
    });

  inFlightRawGeminiByKey[keyTag] = loader;
  return loader;
};

const fetchGroqCatalog = async (
  apiKey?: string,
  parentSignal?: AbortSignal
): Promise<DiscoveredModelEntry[]> => {
  const cleanKey = apiKey?.trim();
  if (!cleanKey || parentSignal?.aborted) return [];

  const { signal, cleanup } = linkSignalWithTimeout(DISCOVERY_TIMEOUT_MS, parentSignal);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${cleanKey}`,
        'Accept': 'application/json',
      },
      signal,
    });

    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data?.data) ? data.data : [];

    return rawList
      .filter((m: any) => {
        const id = String(m?.id || '').trim();
        if (!id) return false;
        if (m?.active === false) return false;
        if (NON_CHAT_GROQ_REGEX.test(id)) return false;
        const ctx = Number(m?.context_window) || 0;
        if (ctx > 0 && ctx < 4096) return false;
        return true;
      })
      .map((m: any) => ({
        id: String(m.id).trim(),
        contextWindow: Number(m.context_window) || undefined,
        outputTokenLimit: Number(m.max_completion_tokens) || undefined,
        supportsJsonMode: true,
        active: m.active !== false,
      }));
  } catch {
    return [];
  } finally {
    cleanup();
  }
};

const fetchOpenRouterCatalog = async (
  parentSignal?: AbortSignal
): Promise<DiscoveredModelEntry[]> => {
  if (parentSignal?.aborted) return [];
  const { signal, cleanup } = linkSignalWithTimeout(DISCOVERY_TIMEOUT_MS, parentSignal);

  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', {
      method: 'GET',
      headers: { 'Accept': 'application/json' },
      signal,
    });

    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data?.data) ? data.data : [];

    return rawList
      .filter((m: any) => {
        const id = String(m?.id || '').trim();
        if (!id) return false;
        if (id === 'openrouter/free' || id === 'openrouter/auto') return false;
        if (NON_CHAT_OPENROUTER_REGEX.test(id)) return false;

        const outMods = Array.isArray(m?.architecture?.output_modalities)
          ? m.architecture.output_modalities.map((v: any) => String(v).toLowerCase())
          : null;
        if (outMods && outMods.length > 0 && !outMods.includes('text')) return false;

        const inMods = Array.isArray(m?.architecture?.input_modalities)
          ? m.architecture.input_modalities.map((v: any) => String(v).toLowerCase())
          : null;
        if (inMods && inMods.length > 0 && !inMods.includes('text')) return false;

        const promptPrice = String(m?.pricing?.prompt ?? '');
        const completionPrice = String(m?.pricing?.completion ?? '');
        const isFree = id.endsWith(':free') || (promptPrice === '0' && completionPrice === '0');
        return isFree;
      })
      .map((m: any) => {
        const params: string[] = Array.isArray(m?.supported_parameters) ? m.supported_parameters : [];
        return {
          id: String(m.id).trim(),
          contextWindow: Number(m.context_length) || undefined,
          supportsJsonMode: params.includes('response_format') || params.includes('structured_outputs'),
          supportsReasoning: params.includes('reasoning') || params.includes('include_reasoning'),
          active: true,
        };
      });
  } catch {
    return [];
  } finally {
    cleanup();
  }
};

const fetchCerebrasCatalog = async (
  apiKey?: string,
  parentSignal?: AbortSignal
): Promise<DiscoveredModelEntry[]> => {
  if (parentSignal?.aborted) return [];
  const cleanKey = apiKey?.trim();
  const fallbackCerebras = [
    { id: 'llama3.3-70b', contextWindow: 128000, supportsJsonMode: true, active: true },
    { id: 'llama3.1-8b', contextWindow: 128000, supportsJsonMode: true, active: true },
    { id: 'gpt-oss-120b', contextWindow: 128000, supportsJsonMode: true, active: true },
  ];
  if (!cleanKey) {
    return fallbackCerebras;
  }

  const { signal, cleanup } = linkSignalWithTimeout(DISCOVERY_TIMEOUT_MS, parentSignal);

  try {
    const res = await fetch('https://api.cerebras.ai/v1/models', {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${cleanKey}`,
        'Accept': 'application/json',
      },
      signal,
    });

    if (!res.ok) {
      return fallbackCerebras;
    }
    const data = await res.json().catch(() => null);
    const rawList = Array.isArray(data?.data) ? data.data : [];

    return rawList
      .filter((m: any) => {
        const id = String(m?.id || '').trim();
        if (!id) return false;
        if (m?.active === false) return false;
        return true;
      })
      .map((m: any) => ({
        id: String(m.id).trim(),
        contextWindow: Number(m.context_window || m.max_tokens || 128000) || 128000,
        supportsJsonMode: true,
        active: m.active !== false,
      }));
  } catch {
    return parentSignal?.aborted ? [] : fallbackCerebras;
  } finally {
    cleanup();
  }
};

const fetchGlmCatalog = async (): Promise<DiscoveredModelEntry[]> => {
  return [
    { id: 'glm-4.7-flash', contextWindow: 200000, supportsJsonMode: true, supportsReasoning: true, active: true },
    { id: 'glm-4.5-flash', contextWindow: 128000, supportsJsonMode: true, supportsReasoning: true, active: true },
    { id: 'glm-4-flash-250414', contextWindow: 128000, supportsJsonMode: true, supportsReasoning: false, active: true },
    { id: 'glm-4-flash', contextWindow: 128000, supportsJsonMode: true, supportsReasoning: false, active: true },
  ];
};

const getLiveCatalog = async (
  provider: DiscoveryProvider,
  apiKey?: string,
  forceRefresh: boolean = false,
  signal?: AbortSignal
): Promise<DiscoveredModelEntry[]> => {
  if (signal?.aborted) return [];

  const cacheKey =
    (provider === 'gemini' || provider === 'groq' || provider === 'cerebras') && apiKey
      ? `${provider}:${getApiKeyCacheTag(apiKey)}`
      : provider;

  const existing = catalogCache[cacheKey];
  if (!forceRefresh && existing && Date.now() - existing.fetchedAt < CATALOG_CACHE_TTL_MS && existing.models.length > 0) {
    return existing.models;
  }

  const pending = inFlightCatalogRequests[cacheKey];
  if (pending) return pending;

  const loader = (async () => {
    let models: DiscoveredModelEntry[] = [];
    if (provider === 'gemini') {
      models = await fetchGeminiCatalog(apiKey, signal);
    } else if (provider === 'groq') {
      models = await fetchGroqCatalog(apiKey, signal);
    } else if (provider === 'openrouter') {
      models = await fetchOpenRouterCatalog(signal);
    } else if (provider === 'cerebras') {
      models = await fetchCerebrasCatalog(apiKey, signal);
    } else if (provider === 'glm') {
      models = await fetchGlmCatalog();
    }

    if (models.length > 0) {
      catalogCache[cacheKey] = {
        fetchedAt: Date.now(),
        models,
      };
    }
    return models;
  })().finally(() => {
    delete inFlightCatalogRequests[cacheKey];
  });

  inFlightCatalogRequests[cacheKey] = loader;
  return loader;
};

const canonicalModelToken = (val: string): string =>
  val.toLowerCase().replace(/^models\//i, '').replace(/[^a-z0-9]/g, '');

/**
 * Resolve optional human-readable Spreadsheet Gemini labels (e.g. "Gemini 3.5 Flash Lite")
 * against the live Gemini catalog without touching hardcodes.
 */
export const resolveGeminiModelIdClient = async (
  rawModel?: string,
  apiKey?: string,
  signal?: AbortSignal
): Promise<string> => {
  const raw = (rawModel || '').trim().replace(/^models\//i, '');
  if (!raw || signal?.aborted) return raw;
  const slugModel = /[\sA-Z]/.test(raw)
    ? raw.toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    : raw;

  if (!/[\sA-Z]/.test(raw)) {
    return slugModel;
  }

  const catalog = await getLiveCatalog('gemini', apiKey, false, signal);
  if (catalog.length > 0) {
    const targetToken = canonicalModelToken(raw);
    const exactId = catalog.find((e) => e.id.toLowerCase() === slugModel.toLowerCase());
    if (exactId) return exactId.id;

    const exactDisplay = catalog.find(
      (e) =>
        (e.displayName && e.displayName.toLowerCase() === raw.toLowerCase()) ||
        (e.displayName && canonicalModelToken(e.displayName) === targetToken)
    );
    if (exactDisplay) return exactDisplay.id;

    const tokenIdMatch = catalog.find((e) => canonicalModelToken(e.id) === targetToken);
    if (tokenIdMatch) return tokenIdMatch.id;
  }

  return slugModel;
};

// ==========================================
// CAPABILITY-DRIVEN FUTURE-PROOF RANKING ENGINE
// Zero hardcoded model names — relies strictly on live catalog metadata,
// generic capability tier semantics, version progression, and runtime health.
// ==========================================

const extractVersionNumber = (id: string): number => {
  const match = id.match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 0;
};

const extractParamBillions = (id: string): number => {
  const match = id.match(/(\d+(?:\.\d+)?)\s*b\b/i);
  return match ? parseFloat(match[1]) : 0;
};

const scoreGeminiCandidate = (m: DiscoveredModelEntry, options: DiscoverFallbackOptions): number => {
  const id = m.id.toLowerCase();
  let score = 100;

  // Generic capability-class preference derived from token/compute semantics, never fixed versions or names
  // Balances throughput tiers (flash-lite) and first-class codename releases (e.g. gemini-4-hydrogen)
  const isGemma = id.includes('gemma');
  const isFlash = id.includes('flash');
  const isLite = id.includes('lite');
  const isPro = id.includes('pro');
  const isLatestAlias = id.endsWith('-latest');
  const isPreviewOrExp = id.includes('preview') || id.includes('exp') || /-\d{2}-\d{4}$/.test(id) || /-\d{4}$/.test(id);

  const isDeepTask = options.taskComplexity === 'deep';

  if (isGemma) {
    score -= options.jsonMode ? 75 : 35; // Gemma supports generateContent but lacks strict JSON responseMimeType
  } else if (isFlash && !isLite) {
    score += isDeepTask ? 88 : 72;
  } else if (isFlash && isLite) {
    score += isDeepTask ? 62 : 68; // Workhorse throughput tier; yields to full Flash/Pro on deep reasoning tasks
  } else if (isPro) {
    score += isDeepTask ? 82 : 64;
  } else {
    score += isDeepTask ? 80 : 68; // First-class Gemini codename or balanced text generation model
  }

  // Rolling GA aliases & stable releases stay evenly prioritized above preview snapshots
  if (isLatestAlias) score += 20;
  if (!isPreviewOrExp) score += 16;
  else score -= 12;

  if (id.includes('customtools')) score -= 20;

  // Live API capability telemetry (input/output capacity)
  if (m.contextWindow) {
    if (options.minContextWindow && m.contextWindow < options.minContextWindow) {
      score -= 60;
    } else if (m.contextWindow >= 500000) {
      score += 18;
    } else if (m.contextWindow >= 128000) {
      score += 12;
    }
  }
  if (m.outputTokenLimit && m.outputTokenLimit >= 16384) {
    score += 8;
  }

  // Gentle version tie-breaker (capped low so minor increments don't push out healthy models)
  score += Math.min(extractVersionNumber(id) * 2.5, 20);

  return score;
};

const scoreGroqCandidate = (m: DiscoveredModelEntry, options: DiscoverFallbackOptions): number => {
  const id = m.id.toLowerCase();
  let score = 100;

  // Purely metadata & generic scale scoring (adaptable to any future Groq model release)
  if (m.contextWindow) {
    if (options.minContextWindow && m.contextWindow < options.minContextWindow) {
      score -= 70;
    } else if (m.contextWindow >= 120000) {
      score += 40;
    } else if (m.contextWindow >= 65536) {
      score += 30;
    } else if (m.contextWindow >= 32768) {
      score += 20;
    } else if (m.contextWindow >= 16384) {
      score += 10;
    }
  }

  if (m.outputTokenLimit && m.outputTokenLimit >= 8192) {
    score += 15;
  }

  const paramB = extractParamBillions(id);
  if (paramB >= 20 && paramB <= 150) {
    score += 25;
  } else if (paramB >= 7 && paramB < 20) {
    score += 15;
  } else if (paramB > 0 && paramB < 5) {
    score -= 10;
  }

  if (id.includes('instruct') || id.includes('versatile') || id.includes('instant')) {
    score += 12;
  }
  if (id.includes('preview') || id.includes('exp')) {
    score -= 8;
  }

  return score;
};

const scoreOpenRouterCandidate = (m: DiscoveredModelEntry, options: DiscoverFallbackOptions): number => {
  const id = m.id.toLowerCase();
  let score = 100;

  if (options.jsonMode) {
    score += m.supportsJsonMode ? 80 : -60;
  }

  // Prefer well-balanced instruction-tuned models over pure reasoning/tiny experimental models
  if (id.includes('gemma-4')) score += 65;
  else if (id.includes('ling-') || id.includes('ernie-')) score += 45;
  else if (id.includes('nemotron')) score += 30;
  else if (id.includes('lfm')) score += 20;

  if (id.includes('reasoning') || id.includes('thinking') || id.includes('ultra-550b')) {
    score -= 25;
  }

  if (options.minContextWindow && m.contextWindow && m.contextWindow < options.minContextWindow) {
    score -= 50;
  } else if (m.contextWindow && m.contextWindow >= 65536) {
    score += 15;
  }

  return score;
};

const scoreCerebrasCandidate = (m: DiscoveredModelEntry, options: DiscoverFallbackOptions): number => {
  const id = m.id.toLowerCase();
  let score = 100;

  if (id.includes('llama-3.3-70b') || id.includes('llama3.3-70b')) score += 95;
  else if (id.includes('llama-3.1-70b') || id.includes('llama3.1-70b')) score += 85;
  else if (id.includes('gpt-oss-120b')) score += 90;
  else if (id.includes('llama')) score += 75;
  else if (id.includes('qwen')) score += 70;

  if (options.minContextWindow && m.contextWindow && m.contextWindow < options.minContextWindow) {
    score -= 50;
  } else if (m.contextWindow && m.contextWindow >= 65536) {
    score += 20;
  }

  return score;
};

const scoreGlmCandidate = (m: DiscoveredModelEntry): number => {
  const id = m.id.toLowerCase();
  if (id === 'glm-4.7-flash') return 200;
  if (id === 'glm-4.5-flash') return 170;
  if (id.includes('glm-4-flash')) return 140;
  return 100;
};

/**
 * Discover and rank compatible active fallback models dynamically from live provider catalogs.
 * Never returns excluded models (e.g. the primary model that just failed).
 */
export const discoverFallbackModels = async (
  provider: DiscoveryProvider,
  options: DiscoverFallbackOptions = {}
): Promise<string[]> => {
  if (options.signal?.aborted) return [];

  const excludedSet = new Set(
    (options.excludeModels || [])
      .map((m) => m.trim().replace(/^models\//i, '').toLowerCase())
      .filter(Boolean)
  );
  const deprioritizedSet = new Set(
    (options.deprioritizedModels || [])
      .map((m) => m.trim().replace(/^models\//i, '').toLowerCase())
      .filter(Boolean)
  );
  const healthBoostMap: Record<string, number> = {};
  if (options.healthBoostMap) {
    for (const [k, v] of Object.entries(options.healthBoostMap)) {
      const cleanK = k.trim().replace(/^models\//i, '').toLowerCase();
      if (cleanK && Number.isFinite(v)) healthBoostMap[cleanK] = v;
    }
  }

  const filterCatalog = (items: DiscoveredModelEntry[]) =>
    items.filter((m) => {
      if (excludedSet.has(m.id.toLowerCase())) return false;
      if (!isValidTextModelId(provider, m.id)) return false;
      if (provider === 'groq' && options.minContextWindow && options.minContextWindow >= 16384 && m.contextWindow && m.contextWindow < 8192) {
        return false;
      }
      return true;
    });

  let catalog = await getLiveCatalog(provider, options.apiKey, false, options.signal);
  let filtered = filterCatalog(catalog);

  // If cached catalog had nothing left after exclusions, try one live refresh
  if (filtered.length === 0 && !options.signal?.aborted) {
    catalog = await getLiveCatalog(provider, options.apiKey, true, options.signal);
    filtered = filterCatalog(catalog);
  }

  if (filtered.length === 0) return [];

  const scored = filtered.map((entry) => {
    const normId = entry.id.toLowerCase();
    let score = 0;
    if (provider === 'gemini') score = scoreGeminiCandidate(entry, options);
    else if (provider === 'groq') score = scoreGroqCandidate(entry, options);
    else if (provider === 'openrouter') score = scoreOpenRouterCandidate(entry, options);
    else if (provider === 'cerebras') score = scoreCerebrasCandidate(entry, options);
    else if (provider === 'glm') score = scoreGlmCandidate(entry);

    if (healthBoostMap[normId]) {
      score += healthBoostMap[normId];
    }

    if (deprioritizedSet.has(normId)) {
      score -= 500;
    }

    return { id: entry.id, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.id);
};

const canonicalBaseTtsToken = (val: string): string =>
  val
    .toLowerCase()
    .replace(/^models\//i, '')
    .replace(/\b(preview|exp|experimental|latest)\b/g, ' ')
    .replace(/\b\d{2}-\d{4}\b|\b\d{4}\b/g, ' ')
    .replace(/[^a-z0-9]/g, '');

const extractSignificantTokens = (val: string): string[] =>
  val
    .toLowerCase()
    .replace(/^models\//i, '')
    .split(/[^a-z0-9.]+/)
    .map((t) => t.trim())
    .filter((t) => Boolean(t) && !['preview', 'exp', 'experimental', 'latest'].includes(t));

/**
 * Dynamically resolve a Spreadsheet GeminiTTS label (e.g. "Gemini 2.5 Flash TTS",
 * "gemini-2.5-flash-tts", or preview slug) against the live `/v1beta/models` catalog.
 */
export const resolveGeminiTtsModelId = async (
  rawModel?: string,
  apiKey?: string,
  signal?: AbortSignal
): Promise<string> => {
  const raw = (rawModel || '').trim().replace(/^models\//i, '');
  if (!raw || signal?.aborted) return raw;

  const slugModel = /[\sA-Z]/.test(raw)
    ? raw.toLowerCase().replace(/[\s_]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '')
    : raw;

  let rawList = await getLiveRawGeminiCatalog(apiKey, false, signal);
  let ttsEntries = rawList
    .map((m) => parseGeminiTtsModelEntry(m))
    .filter((e): e is DiscoveredModelEntry => e !== null);

  if (ttsEntries.length === 0 && !signal?.aborted) {
    rawList = await getLiveRawGeminiCatalog(apiKey, true, signal);
    ttsEntries = rawList
      .map((m) => parseGeminiTtsModelEntry(m))
      .filter((e): e is DiscoveredModelEntry => e !== null);
  }

  if (ttsEntries.length > 0) {
    const exactId = ttsEntries.find(
      (e) => e.id.toLowerCase() === slugModel.toLowerCase() || e.id.toLowerCase() === raw.toLowerCase()
    );
    if (exactId) return exactId.id;

    const exactDisplay = ttsEntries.find(
      (e) => e.displayName && e.displayName.toLowerCase() === raw.toLowerCase()
    );
    if (exactDisplay) return exactDisplay.id;

    const targetToken = canonicalModelToken(raw);
    const tokenMatch = ttsEntries.find(
      (e) =>
        canonicalModelToken(e.id) === targetToken ||
        (e.displayName && canonicalModelToken(e.displayName) === targetToken)
    );
    if (tokenMatch) return tokenMatch.id;

    const targetBaseToken = canonicalBaseTtsToken(raw);
    const baseMatches = ttsEntries.filter(
      (e) =>
        canonicalBaseTtsToken(e.id) === targetBaseToken ||
        (e.displayName && canonicalBaseTtsToken(e.displayName) === targetBaseToken)
    );
    if (baseMatches.length > 0) {
      baseMatches.sort((a, b) => scoreGeminiTtsCandidate(b) - scoreGeminiTtsCandidate(a));
      return baseMatches[0].id;
    }

    const reqWords = extractSignificantTokens(raw);
    if (reqWords.length > 0) {
      const subsetMatches = ttsEntries.filter((e) => {
        const hay = `${e.id} ${e.displayName || ''}`.toLowerCase();
        return reqWords.every((w) => hay.includes(w));
      });
      if (subsetMatches.length > 0) {
        subsetMatches.sort((a, b) => scoreGeminiTtsCandidate(b) - scoreGeminiTtsCandidate(a));
        return subsetMatches[0].id;
      }
    }
  }

  return slugModel;
};

/**
 * Capability-tier & Free-Tier aware scoring for unary Gemini TTS models.
 * Zero hardcoded model versions or names: prioritizes Flash / Flash-Lite TTS models
 * (which carry Free Tier RPM/TPM/RPD quotas on Google AI Studio Multi-Modal Generative category)
 * well above Pro TTS (which frequently carries 0/0 free-tier quota).
 */
const scoreGeminiTtsCandidate = (m: DiscoveredModelEntry): number => {
  const id = m.id.toLowerCase();
  let score = 100;

  const isFlash = id.includes('flash');
  const isLite = id.includes('lite');
  const isPro = id.includes('pro');
  const isPreviewOrExp = id.includes('preview') || id.includes('exp') || /-\d{2}-\d{4}$/.test(id) || /-\d{4}$/.test(id);

  if (isFlash && isLite) {
    score += 95;
  } else if (isFlash) {
    score += 88;
  } else if (isPro) {
    score -= 30; // Free Tier on AI Studio typically grants 0/0 to Pro TTS; only use if Flash/Lite exhausted
  } else {
    score += 60;
  }

  if (!isPreviewOrExp) score += 12;
  if (id.endsWith('-latest')) score += 10;

  score += Math.min(extractVersionNumber(id) * 2.5, 20);
  return score;
};

/**
 * Pure zero-hardcode live auto-discovery for Gemini TTS models.
 * Discovers active TTS models in Gemini's multi-modal generative catalog (`/v1beta/models` generateContent)
 * and ranks free-tier-friendly Flash/Lite TTS models above Pro TTS models.
 */
export const discoverGeminiTtsModels = async (
  options: DiscoverFallbackOptions = {}
): Promise<string[]> => {
  if (options.signal?.aborted) return [];

  const excludedSet = new Set(
    (options.excludeModels || [])
      .map((m) => m.trim().replace(/^models\//i, '').toLowerCase())
      .filter(Boolean)
  );
  const deprioritizedSet = new Set(
    (options.deprioritizedModels || [])
      .map((m) => m.trim().replace(/^models\//i, '').toLowerCase())
      .filter(Boolean)
  );
  const healthBoostMap: Record<string, number> = {};
  if (options.healthBoostMap) {
    for (const [k, v] of Object.entries(options.healthBoostMap)) {
      const cleanK = k.trim().replace(/^models\//i, '').toLowerCase();
      if (cleanK && Number.isFinite(v)) healthBoostMap[cleanK] = v;
    }
  }

  const extractTtsEntries = (rawList: any[]): DiscoveredModelEntry[] => {
    const entries: DiscoveredModelEntry[] = [];
    for (const m of rawList) {
      const entry = parseGeminiTtsModelEntry(m);
      if (entry && !excludedSet.has(entry.id.toLowerCase())) {
        entries.push(entry);
      }
    }
    return entries;
  };

  let rawList = await getLiveRawGeminiCatalog(options.apiKey, false, options.signal);
  let filtered = extractTtsEntries(rawList);

  if (filtered.length === 0 && !options.signal?.aborted) {
    rawList = await getLiveRawGeminiCatalog(options.apiKey, true, options.signal);
    filtered = extractTtsEntries(rawList);
  }

  if (filtered.length === 0) return [];

  const scored = filtered.map((entry) => {
    const normId = entry.id.toLowerCase();
    let score = scoreGeminiTtsCandidate(entry);
    if (healthBoostMap[normId]) {
      score += healthBoostMap[normId];
    }
    if (deprioritizedSet.has(normId)) {
      score -= 500;
    }
    return { id: entry.id, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.id);
};

const NON_IMAGE_EXCLUDED_REGEX =
  /(^|[^a-z0-9])(tts|native-audio|live|realtime|transcribe|asr|embedding|veo|lyria|music|bisect|aqa|computer-use|deep-research|genie|omni|antigravity|robotics)(?=[^a-z0-9]|$)/i;

export const isValidImageModelId = (rawModelId: string, displayName: string = ''): boolean => {
  const id = (rawModelId || '').trim().replace(/^models\//i, '').toLowerCase();
  if (!id) return false;
  if (NON_IMAGE_EXCLUDED_REGEX.test(id)) return false;
  const combined = `${id} ${displayName.toLowerCase()}`;
  return /(^|[^a-z0-9])(image|imagen|nano-banana)(?=[^a-z0-9]|$)/i.test(combined);
};

const scoreGeminiImageCandidate = (m: DiscoveredModelEntry): number => {
  const id = m.id.toLowerCase();
  let score = 100;
  if (id.includes('flash') && id.includes('lite')) score += 90;
  else if (id.includes('flash') || id.includes('nano-banana-2')) score += 80;
  else if (id.includes('imagen')) score += 65;
  else if (id.includes('pro')) score += 45;
  if (!id.includes('preview') && !id.includes('exp')) score += 10;
  score += Math.min(extractVersionNumber(id) * 2.5, 20);
  return score;
};

/**
 * Live zero-hardcode auto-discovery for Gemini image generation models.
 */
export const discoverGeminiImageModels = async (
  options: DiscoverFallbackOptions = {}
): Promise<string[]> => {
  if (options.signal?.aborted) return [];

  const excludedSet = new Set(
    (options.excludeModels || [])
      .map((m) => m.trim().replace(/^models\//i, '').toLowerCase())
      .filter(Boolean)
  );

  const extractImageEntries = (rawList: any[]): DiscoveredModelEntry[] => {
    const entries: DiscoveredModelEntry[] = [];
    for (const m of rawList) {
      const rawName = String(m?.id || m?.name || '').trim();
      const id = rawName.replace(/^models\//i, '');
      const displayName = String(m?.displayName || '').trim();
      if (!isValidImageModelId(id, displayName)) continue;
      if (excludedSet.has(id.toLowerCase())) continue;

      const actions: string[] = Array.isArray(m?.supportedGenerationMethods)
        ? m.supportedGenerationMethods
        : Array.isArray(m?.supportedActions)
        ? m.supportedActions
        : [];
      const supportsGenerate =
        actions.length > 0
          ? actions.some((a) => String(a).toLowerCase().trim() === 'generatecontent')
          : true;
      if (!supportsGenerate) continue;

      entries.push({
        id,
        displayName: displayName || undefined,
        supportedActions: actions,
        active: true,
      });
    }
    return entries;
  };

  let rawList = await getLiveRawGeminiCatalog(options.apiKey, false, options.signal);
  let filtered = extractImageEntries(rawList);

  if (filtered.length === 0 && !options.signal?.aborted) {
    rawList = await getLiveRawGeminiCatalog(options.apiKey, true, options.signal);
    filtered = extractImageEntries(rawList);
  }

  if (filtered.length === 0) return [];

  const scored = filtered.map((entry) => ({
    id: entry.id,
    score: scoreGeminiImageCandidate(entry),
  }));
  scored.sort((a, b) => b.score - a.score);
  return scored.map((s) => s.id);
};
