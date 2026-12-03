import { getAiModelListByKey } from './aiModelConfigService';
import {
  getOrderedKeyCandidates,
  isKeyAuthCooledDown,
  markKeyAuthInvalid,
  clearKeyAuthCooldown,
  isKeyModelCooledDown,
  markKeyModelCooldown,
  clearKeyModelCooldown,
  isGlobalModelUnavailable,
  markGlobalModelUnavailable,
  isGlobalModelHighDemand,
  markGlobalModelHighDemand,
  clearGlobalModelHighDemand,
  getHighDemandModelsForProvider,
  recordModelSuccessTelemetry,
  clearModelSuccessTelemetry,
  isModelRecentlyHealthy,
  getModelHealthBonusMap,
} from './aiKeyRosterService';
import {
  DiscoveryProvider,
  isModelFailureError,
  isGlobalModelUnavailableError,
  isFreeTierZeroQuotaError,
  isHighDemandOrOverloadError,
  isPermanentAuthError,
  isRateLimitOrCapacityError,
  isPayloadTooLargeError,
  discoverFallbackModels,
  resolveGeminiModelIdClient,
  isValidTextModelId,
  shouldUseGeminiServerProxy,
  markGeminiClientProxyBlocked,
  isProxyGenerationDisabledError,
  isProxyHtmlOrGatewayError,
} from './aiModelDiscoveryService';

/**
 * XEENAPS UNIVERSAL AI DISPATCHER SERVICE
 * Centralized Single Execution Gateway for all AI interactions in Xeenaps.
 * 2-Layer Resilience Architecture:
 * - Layer 1 (Per Key): Ordered Google Spreadsheet model roster (top-to-bottom) -> Live Model Auto-Discovery roster
 * - Layer 2 (Cross Keys): Active API key roster rotation when all Layer 1 models on a key exhaust (or fail-fast on invalid auth)
 * - Cross-provider cascade with strict per-attempt timeouts covering full JSON body reads
 */

export interface UniversalAiRequestOptions {
  provider?: string;            // 'gemini' | 'groq' | 'openrouter' | 'glm' | 'cerebras'
  allowedProviders?: string[];  // Optional strict allowlist & cascade order override
  strictOrder?: boolean;        // If true, preserve provider order strictly instead of reordering by session cooldown
  preferredModels?: string[];   // Optional ordered preferred models tried ahead of Spreadsheet models
  prompt: string;
  promptBuilder?: (provider: string) => string; // Optional per-provider dynamic prompt builder during cascade
  systemInstruction?: string;
  jsonMode?: boolean;
  signal?: AbortSignal;
  temperature?: number;
  maxTokens?: number;
  taskComplexity?: 'standard' | 'deep';
  onStreamChunk?: (delta: string) => void; // Optional live SSE delta callback (or single completion emit on fallback)
}

export interface GlmQueueStatus {
  active: number;
  queued: number;
  concurrencyLimit: number;
}

export const getGlmQueueStatus = async (): Promise<GlmQueueStatus | null> => {
  try {
    const res = await fetch('/api/glm/queue-status', { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    if (!data) return null;
    return {
      active: Number(data.active) || 0,
      queued: Number(data.queued) || 0,
      concurrencyLimit: Number(data.concurrencyLimit) || 1,
    };
  } catch {
    return null;
  }
};

const PROVIDER_COOLDOWN_MS = 20 * 1000; // 20s short session cooldown for exhausted providers
const providerCooldownUntil: Record<string, number> = {};

/**
 * Helper to clean and isolate JSON block from raw model output
 */
export const extractCleanJson = (raw: string): string => {
  if (!raw || !raw.trim()) return '';
  const trimmed = raw.trim();
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    return trimmed.substring(start, end + 1);
  }
  const arrStart = trimmed.indexOf('[');
  const arrEnd = trimmed.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd !== -1 && arrEnd > arrStart) {
    return trimmed.substring(arrStart, arrEnd + 1);
  }
  return trimmed;
};

const repairJsonStringSyntax = (jsonText: string): string => {
  let out = '';
  let inString = false;
  let i = 0;

  while (i < jsonText.length) {
    const ch = jsonText[i];

    if (!inString) {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inString = false;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '\\') {
      const next = jsonText[i + 1];
      if (!next) {
        out += '\\\\';
        i += 1;
        continue;
      }
      if (
        next === '"' ||
        next === '\\' ||
        next === '/' ||
        next === 'b' ||
        next === 'f' ||
        next === 'n' ||
        next === 'r' ||
        next === 't'
      ) {
        out += ch + next;
        i += 2;
        continue;
      }
      if (next === 'u') {
        const hex = jsonText.slice(i + 2, i + 6);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          out += ch + next + hex;
          i += 6;
          continue;
        }
      }
      out += '\\\\' + next;
      i += 2;
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      i += 1;
      continue;
    }
    if (ch === '\r') {
      out += '\\r';
      i += 1;
      continue;
    }
    if (ch === '\t') {
      out += '\\t';
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out.replace(/,(\s*[}\]])/g, '$1');
};

export const parseAiJsonSafe = (rawAiOutput: string): any => {
  const cleanJson = extractCleanJson(rawAiOutput);
  try {
    return JSON.parse(cleanJson);
  } catch {
    const unfenced = extractCleanJson(rawAiOutput.replace(/```json|```/gi, '').trim());
    try {
      return JSON.parse(unfenced);
    } catch {
      const repaired = repairJsonStringSyntax(unfenced);
      return JSON.parse(repaired);
    }
  }
};

/**
 * Create an isolated per-attempt AbortController with its own timeout budget,
 * covering BOTH HTTP headers and full body/JSON reading without letting one provider's
 * timeout poison subsequent cascade providers.
 */
const createAttemptSignal = (
  timeoutMs: number,
  parentSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void; wasTimedOutByAttempt: () => boolean } => {
  const controller = new AbortController();
  let timedOutByAttempt = false;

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
    timedOutByAttempt = true;
    controller.abort(new Error(`TIMEOUT (${Math.round(timeoutMs / 1000)}s)`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    wasTimedOutByAttempt: () => timedOutByAttempt,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
};

/**
 * Watchdog controller for SSE streaming calls:
 * - Enforces a fast TTFB stall deadline (aborts hung models in ~16s instead of 45–95s)
 * - Switches to an inter-chunk idle deadline once first bytes/events arrive
 * - Respects an absolute total timeout ceiling and immediate external user cancellation
 */
const createStreamWatchdogSignal = (
  ttfbTimeoutMs: number,
  idleTimeoutMs: number,
  totalTimeoutMs: number,
  parentSignal?: AbortSignal
): {
  signal: AbortSignal;
  notifyActivity: () => void;
  cleanup: () => void;
  getTimeoutReason: () => string | null;
} => {
  const controller = new AbortController();
  let timeoutReason: string | null = null;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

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

  const armStallTimer = (ms: number, label: string) => {
    if (stallTimer) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      timeoutReason = label;
      controller.abort(new Error(label));
    }, ms);
  };

  armStallTimer(
    ttfbTimeoutMs,
    `Gemini request TIMEOUT (504) after ${Math.round(ttfbTimeoutMs / 1000)}s (TTFB stall)`
  );

  const totalTimer = setTimeout(() => {
    timeoutReason = `Gemini request TIMEOUT (504) after ${Math.round(totalTimeoutMs / 1000)}s`;
    controller.abort(new Error(timeoutReason));
  }, totalTimeoutMs);

  return {
    signal: controller.signal,
    notifyActivity: () => {
      armStallTimer(
        idleTimeoutMs,
        `Gemini stream TIMEOUT (504) after ${Math.round(idleTimeoutMs / 1000)}s (idle stall)`
      );
    },
    getTimeoutReason: () => timeoutReason,
    cleanup: () => {
      if (stallTimer) clearTimeout(stallTimer);
      clearTimeout(totalTimer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
};

const resolveEffectivePrompt = (provider: string, options: UniversalAiRequestOptions): string => {
  if (typeof options.promptBuilder === 'function') {
    const built = options.promptBuilder(provider);
    if (built && built.trim()) return built;
  }
  return options.prompt;
};

const resolveProviderTimeoutMs = (
  provider: string,
  options: UniversalAiRequestOptions,
  effectivePrompt?: string
): number => {
  const promptLen = effectivePrompt?.length ?? options.prompt?.length ?? 0;
  const isLongGeneration = (options.maxTokens ?? 0) >= 4096 || promptLen > 12000;
  if (provider === 'gemini') return isLongGeneration ? 95000 : 55000;
  if (provider === 'glm') return isLongGeneration ? 85000 : 55000;
  if (provider === 'openrouter') return isLongGeneration ? 55000 : 30000;
  return isLongGeneration ? 55000 : 30000;
};

const resolveRequiredContextWindow = (
  options: UniversalAiRequestOptions,
  effectivePrompt?: string
): number | undefined => {
  const promptChars = (effectivePrompt?.length ?? options.prompt?.length ?? 0) + (options.systemInstruction?.length ?? 0);
  if (promptChars > 18000 || (options.maxTokens ?? 0) >= 4096) return 32768;
  if (promptChars > 6000) return 16384;
  return undefined;
};

const isManualNonTimeoutAbort = (signal?: AbortSignal): boolean => {
  if (!signal || !signal.aborted) return false;
  const reasonStr = String(signal.reason || '').toUpperCase();
  return !reasonStr.includes('TIMEOUT');
};

const abortableDelay = (ms: number, signal?: AbortSignal): Promise<void> => {
  if (signal?.aborted) {
    return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
};

/**
 * Safely read and parse a fetch Response as JSON, explicitly detecting HTML proxy/SPA/gateway error pages
 * before JSON.parse throws an opaque "Unexpected token '<'" error.
 */
const parseJsonResponseSafely = async (
  res: Response
): Promise<{ data: any | null; rawText: string; isHtml: boolean }> => {
  const rawText = await res.text();
  const trimmed = rawText.trim();
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(trimmed) ||
    /^<html[\s>]/i.test(trimmed) ||
    trimmed.startsWith('<');

  if (!trimmed || isHtml) {
    return { data: null, rawText, isHtml };
  }

  try {
    return { data: JSON.parse(trimmed), rawText, isHtml: false };
  } catch {
    return { data: null, rawText, isHtml: false };
  }
};

/**
 * Execute Gemini model call using Hybrid Production/Preview strategy:
 * - Vercel Production / Direct hosts: calls Google Generative Language REST API directly client-side
 *   to completely bypass Vercel's 10s serverless proxy timeout limit.
 * - AI Studio Preview host (or when PROXY_GENERATION_DISABLED is detected): routes transparently
 *   through the local Express /api/gemini/generate endpoint while preserving full AbortSignal control.
 */
const executeGeminiCall = async (
  apiKey: string,
  modelName: string,
  options: UniversalAiRequestOptions,
  effectivePrompt: string,
  attemptOverrides?: { timeoutMs?: number; forceUnary?: boolean }
): Promise<{ text: string; resolvedModel: string }> => {
  const cleanKey = apiKey?.trim();
  if (!cleanKey) {
    throw new Error('Gemini API Error (401): Active API Key is missing.');
  }

  if (isManualNonTimeoutAbort(options.signal)) {
    throw options.signal?.reason || new DOMException('Aborted', 'AbortError');
  }

  const resolvedModel =
    (await resolveGeminiModelIdClient(modelName, cleanKey, options.signal)) ||
    modelName.trim().replace(/^models\//i, '');

  if (isManualNonTimeoutAbort(options.signal)) {
    throw options.signal?.reason || new DOMException('Aborted', 'AbortError');
  }

  const timeoutMs =
    attemptOverrides?.timeoutMs || resolveProviderTimeoutMs('gemini', options, effectivePrompt);
  const canUseSseStream =
    !attemptOverrides?.forceUnary && typeof ReadableStream !== 'undefined';

  type GeminiAttemptResult = {
    ok: boolean;
    status: number;
    statusText: string;
    data?: any;
    streamText?: string;
    streamModel?: string;
    rawText: string;
    isHtml: boolean;
    viaProxy: boolean;
    fromStream?: boolean;
  };

  const readGeminiSseResponse = async (
    res: Response,
    watchdog: ReturnType<typeof createStreamWatchdogSignal>,
    viaProxy: boolean
  ): Promise<GeminiAttemptResult> => {
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const isHtmlHeader = contentType.includes('text/html');

    if (isHtmlHeader) {
      const rawText = await res.text().catch(() => '');
      return {
        ok: false,
        status: res.status,
        statusText: res.statusText,
        rawText,
        isHtml: true,
        viaProxy,
      };
    }

    if (!res.ok) {
      const parsed = await parseJsonResponseSafely(res);
      const effectiveStatus = viaProxy
        ? Number(parsed.data?.upstreamStatus) || res.status
        : res.status;
      return {
        ok: false,
        status: effectiveStatus,
        statusText: res.statusText,
        data: parsed.data,
        rawText: parsed.rawText,
        isHtml: parsed.isHtml,
        viaProxy,
      };
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const parsed = await parseJsonResponseSafely(res);
      const effectiveStatus = viaProxy
        ? Number(parsed.data?.upstreamStatus) || res.status
        : res.status;
      return {
        ok: res.ok && effectiveStatus < 400,
        status: effectiveStatus,
        statusText: res.statusText,
        data: parsed.data,
        rawText: parsed.rawText,
        isHtml: parsed.isHtml,
        viaProxy,
      };
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let primaryText = '';
    let fallbackText = '';
    let streamModel = resolvedModel;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      watchdog.notifyActivity();
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() || '';

      for (const evt of events) {
        const lines = evt.split(/\r?\n/);
        for (const line of lines) {
          const clean = line.trim();
          if (!clean || clean.startsWith(':')) continue;
          if (!clean.startsWith('data:')) continue;
          const dataStr = clean.replace(/^data:\s*/, '').trim();
          if (!dataStr || dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr);
            if (parsed?.error) {
              const errCode = Number(parsed.error.code || parsed.error.status || 502);
              const errMsg =
                parsed.error.message ||
                (typeof parsed.error === 'string' ? parsed.error : JSON.stringify(parsed.error));
              return {
                ok: false,
                status: Number.isFinite(errCode) ? errCode : 502,
                statusText: 'Stream Error',
                data: { error: { message: errMsg, code: errCode } },
                rawText: errMsg,
                isHtml: false,
                viaProxy,
              };
            }

            if (typeof parsed?.model === 'string' && parsed.model.trim()) {
              streamModel = parsed.model.trim();
            }

            if (parsed?.heartbeat) continue;

            if (typeof parsed?.text === 'string' && parsed.text) {
              primaryText += parsed.text;
              fallbackText += parsed.text;
              options.onStreamChunk?.(parsed.text);
            } else {
              const parts: any[] = Array.isArray(parsed?.candidates?.[0]?.content?.parts)
                ? parsed.candidates[0].content.parts
                : [];
              let nonThoughtDelta = '';
              for (const part of parts) {
                if (part && typeof part.text === 'string') {
                  fallbackText += part.text;
                  if (!part.thought) {
                    primaryText += part.text;
                    nonThoughtDelta += part.text;
                  }
                }
              }
              if (nonThoughtDelta) {
                options.onStreamChunk?.(nonThoughtDelta);
              }
            }
          } catch {
            // Incomplete JSON chunk across SSE packets; safe to ignore until complete frame
          }
        }
      }
    }

    const combined = (primaryText || fallbackText).trim();
    return {
      ok: true,
      status: res.status,
      statusText: res.statusText,
      streamText: combined,
      streamModel,
      rawText: combined,
      isHtml: false,
      viaProxy,
      fromStream: true,
    };
  };

  const performServerProxyAttempt = async (
    useJsonMime: boolean,
    useSystemInstructionField: boolean
  ): Promise<GeminiAttemptResult> => {
    const maxProxyRetries = 1;
    for (let retryIdx = 0; retryIdx <= maxProxyRetries; retryIdx++) {
      const effectiveTextPrompt =
        !useSystemInstructionField && options.systemInstruction
          ? `${options.systemInstruction}\n\n${effectivePrompt}`
          : effectivePrompt;

      if (canUseSseStream) {
        const isGemmaTarget = resolvedModel.toLowerCase().startsWith('gemma');
        const ttfbMs = isGemmaTarget ? 12000 : effectivePrompt.length > 18000 ? 28000 : 22000;
        const watchdog = createStreamWatchdogSignal(ttfbMs, 25000, timeoutMs, options.signal);
        try {
          const res = await fetch('/api/gemini/stream', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: effectiveTextPrompt,
              model: resolvedModel,
              systemInstruction:
                useSystemInstructionField && options.systemInstruction?.trim()
                  ? options.systemInstruction.trim()
                  : undefined,
              jsonMode: useJsonMime && Boolean(options.jsonMode),
              temperature: options.temperature,
              maxTokens: options.maxTokens,
              apiKey: cleanKey,
            }),
            signal: watchdog.signal,
          });

          const sseResult = await readGeminiSseResponse(res, watchdog, true);
          if (sseResult.isHtml) {
            if (retryIdx < maxProxyRetries && !options.signal?.aborted) {
              console.warn(
                `[UniversalAiService] Received transient HTML proxy response (HTTP ${res.status}), retrying once...`
              );
              watchdog.cleanup();
              await abortableDelay(850, options.signal);
              continue;
            }
            throw new Error(
              `PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON (HTTP ${res.status}). Temporary gateway interruption.`
            );
          }
          return sseResult;
        } catch (err: any) {
          const watchdogReason = watchdog.getTimeoutReason();
          if (watchdogReason) {
            throw new Error(watchdogReason);
          }
          if (err === 'TIMEOUT' || String(err?.message || err).includes('TIMEOUT')) {
            throw new Error('TIMEOUT (504)');
          }
          throw err;
        } finally {
          watchdog.cleanup();
        }
      }

      const attempt = createAttemptSignal(timeoutMs, options.signal);
      try {
        const res = await fetch('/api/gemini/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: effectiveTextPrompt,
            model: resolvedModel,
            systemInstruction:
              useSystemInstructionField && options.systemInstruction?.trim()
                ? options.systemInstruction.trim()
                : undefined,
            jsonMode: useJsonMime && Boolean(options.jsonMode),
            temperature: options.temperature,
            maxTokens: options.maxTokens,
            timeoutMs,
            apiKey: cleanKey,
          }),
          signal: attempt.signal,
        });

        const parsed = await parseJsonResponseSafely(res);
        if (parsed.isHtml) {
          if (retryIdx < maxProxyRetries && !options.signal?.aborted) {
            console.warn(
              `[UniversalAiService] Received transient HTML proxy response (HTTP ${res.status}), retrying once...`
            );
            attempt.cleanup();
            await abortableDelay(850, options.signal);
            continue;
          }
          throw new Error(
            `PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON (HTTP ${res.status}). Temporary gateway interruption.`
          );
        }

        const effectiveStatus = Number(parsed.data?.upstreamStatus) || res.status;
        return {
          ok: res.ok && effectiveStatus < 400,
          status: effectiveStatus,
          statusText: res.statusText,
          data: parsed.data,
          rawText: parsed.rawText,
          isHtml: parsed.isHtml,
          viaProxy: true,
        };
      } catch (err: any) {
        if (attempt.wasTimedOutByAttempt()) {
          throw new Error(`Gemini request TIMEOUT (504) after ${Math.round(timeoutMs / 1000)}s`);
        }
        if (err === 'TIMEOUT' || String(err?.message || err).includes('TIMEOUT')) {
          throw new Error('TIMEOUT (504)');
        }
        throw err;
      } finally {
        attempt.cleanup();
      }
    }

    throw new Error('PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON.');
  };

  const performDirectAttempt = async (
    useJsonMime: boolean,
    useSystemInstructionField: boolean
  ): Promise<GeminiAttemptResult> => {
    const requestBody: any = {
      contents: [
        {
          role: 'user',
          parts: [
            {
              text:
                !useSystemInstructionField && options.systemInstruction
                  ? `${options.systemInstruction}\n\n${effectivePrompt}`
                  : effectivePrompt,
            },
          ],
        },
      ],
    };

    if (useSystemInstructionField && options.systemInstruction && options.systemInstruction.trim()) {
      requestBody.systemInstruction = {
        parts: [{ text: options.systemInstruction.trim() }],
      };
    }

    const generationConfig: any = {};
    if (useJsonMime && options.jsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }
    if (options.temperature !== undefined) {
      generationConfig.temperature = options.temperature;
    }
    if (options.maxTokens) {
      generationConfig.maxOutputTokens = options.maxTokens;
    }
    if (Object.keys(generationConfig).length > 0) {
      requestBody.generationConfig = generationConfig;
    }

    if (canUseSseStream) {
      const isGemmaTarget = resolvedModel.toLowerCase().startsWith('gemma');
      const ttfbMs = isGemmaTarget ? 12000 : effectivePrompt.length > 18000 ? 28000 : 22000;
      const watchdog = createStreamWatchdogSignal(ttfbMs, 25000, timeoutMs, options.signal);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:streamGenerateContent?alt=sse`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': cleanKey,
            },
            body: JSON.stringify(requestBody),
            signal: watchdog.signal,
          }
        );

        const sseResult = await readGeminiSseResponse(res, watchdog, false);
        const errDetail =
          sseResult.data?.error?.message || sseResult.data?.message || sseResult.rawText || '';
        if (!sseResult.ok && isProxyGenerationDisabledError(errDetail)) {
          markGeminiClientProxyBlocked();
          watchdog.cleanup();
          return await performServerProxyAttempt(useJsonMime, useSystemInstructionField);
        }
        return sseResult;
      } catch (err: any) {
        if (isProxyGenerationDisabledError(err)) {
          markGeminiClientProxyBlocked();
          watchdog.cleanup();
          return await performServerProxyAttempt(useJsonMime, useSystemInstructionField);
        }
        const watchdogReason = watchdog.getTimeoutReason();
        if (watchdogReason) {
          throw new Error(watchdogReason);
        }
        if (err === 'TIMEOUT' || String(err?.message || err).includes('TIMEOUT')) {
          throw new Error('TIMEOUT (504)');
        }
        throw err;
      } finally {
        watchdog.cleanup();
      }
    }

    const attempt = createAttemptSignal(timeoutMs, options.signal);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(resolvedModel)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': cleanKey,
          },
          body: JSON.stringify(requestBody),
          signal: attempt.signal,
        }
      );

      const parsed = await parseJsonResponseSafely(res);
      const errDetail = parsed.data?.error?.message || parsed.data?.message || parsed.rawText || '';
      if (!res.ok && isProxyGenerationDisabledError(errDetail)) {
        markGeminiClientProxyBlocked();
        attempt.cleanup();
        return await performServerProxyAttempt(useJsonMime, useSystemInstructionField);
      }

      return {
        ok: res.ok,
        status: res.status,
        statusText: res.statusText,
        data: parsed.data,
        rawText: parsed.rawText,
        isHtml: parsed.isHtml,
        viaProxy: false,
      };
    } catch (err: any) {
      if (isProxyGenerationDisabledError(err)) {
        markGeminiClientProxyBlocked();
        attempt.cleanup();
        return await performServerProxyAttempt(useJsonMime, useSystemInstructionField);
      }
      if (attempt.wasTimedOutByAttempt()) {
        throw new Error(`Gemini request TIMEOUT (504) after ${Math.round(timeoutMs / 1000)}s`);
      }
      if (err === 'TIMEOUT' || String(err?.message || err).includes('TIMEOUT')) {
        throw new Error('TIMEOUT (504)');
      }
      throw err;
    } finally {
      attempt.cleanup();
    }
  };

  const performGeminiAttempt = async (
    useJsonMime: boolean,
    useSystemInstructionField: boolean
  ): Promise<GeminiAttemptResult> => {
    if (shouldUseGeminiServerProxy()) {
      return await performServerProxyAttempt(useJsonMime, useSystemInstructionField);
    }
    return await performDirectAttempt(useJsonMime, useSystemInstructionField);
  };

  let useJsonMime = Boolean(options.jsonMode) && !resolvedModel.toLowerCase().startsWith('gemma');
  let useSystemField = Boolean(options.systemInstruction);

  let result = await performGeminiAttempt(useJsonMime, useSystemField);

  // Adaptive HTTP 400 fallback for models rejecting responseMimeType or systemInstruction (e.g. Gemma/experimental)
  if (!result.ok && result.status === 400 && (useJsonMime || useSystemField)) {
    const errMsg = String(result.data?.error?.message || result.data?.message || result.rawText || '').toLowerCase();
    const isInteractionsOnly = errMsg.includes('interactions api');
    const mimeRejected =
      useJsonMime &&
      (errMsg.includes('json mode') ||
        errMsg.includes('responsemimetype') ||
        errMsg.includes('response_mime_type') ||
        errMsg.includes('developer instruction'));
    const sysRejected =
      useSystemField &&
      (errMsg.includes('developer instruction') || errMsg.includes('system instruction'));

    if (!isInteractionsOnly && (mimeRejected || sysRejected)) {
      if (mimeRejected) useJsonMime = false;
      if (sysRejected) useSystemField = false;
      result = await performGeminiAttempt(useJsonMime, useSystemField);
    }
  }

  if (result.status === 429 || result.status === 402) {
    const msg = result.data?.error?.message || result.data?.message ? ` (${result.data?.error?.message || result.data?.message})` : '';
    throw new Error(`RATE_LIMIT: Status ${result.status} returned by Gemini API${msg}`);
  }

  if (!result.ok) {
    const errDetail =
      result.data?.error?.message ||
      result.data?.message ||
      result.rawText.slice(0, 180) ||
      result.statusText;
    throw new Error(`Gemini API Error (${result.status}): ${errDetail}`);
  }

  let text = '';
  if (result.fromStream) {
    text = String(result.streamText || '').trim();
  } else if (result.viaProxy) {
    text = String(result.data?.text || '').trim();
  } else {
    const parts: any[] = Array.isArray(result.data?.candidates?.[0]?.content?.parts)
      ? result.data.candidates[0].content.parts
      : [];
    const primaryText = parts
      .filter((p) => p && typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();
    const fallbackText = parts
      .filter((p) => p && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    text = primaryText || fallbackText;
  }

  if (!text) {
    throw new Error(`Gemini API Error: Empty response returned by model "${resolvedModel}".`);
  }

  return { text, resolvedModel: result.streamModel || result.data?.model || resolvedModel };
};

/**
 * Execute Z.AI / GLM-4.7-Flash call via server-side /api/glm/generate (strict Concurrency = 1 queue)
 */
const executeGlmCall = async (
  apiKey: string,
  modelName: string,
  options: UniversalAiRequestOptions,
  effectivePrompt: string
): Promise<string> => {
  const maxProxyRetries = 1;

  for (let retryIdx = 0; retryIdx <= maxProxyRetries; retryIdx++) {
    const timeoutMs = resolveProviderTimeoutMs('glm', options, effectivePrompt);
    const attempt = createAttemptSignal(timeoutMs, options.signal);

    try {
      const res = await fetch('/api/glm/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: effectivePrompt,
          model: modelName,
          systemInstruction: options.systemInstruction,
          jsonMode: options.jsonMode,
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          apiKey: apiKey?.trim() || undefined,
        }),
        signal: attempt.signal,
      });

      const parsed = await parseJsonResponseSafely(res);
      const effectiveStatus = Number(parsed.data?.upstreamStatus) || res.status;

      if (effectiveStatus === 429 || effectiveStatus === 402) {
        throw new Error(`RATE_LIMIT: Status ${effectiveStatus} returned by GLM proxy (${parsed.data?.message || 'GLM concurrency/quota limit'})`);
      }

      if (parsed.isHtml) {
        if (retryIdx < maxProxyRetries && !options.signal?.aborted) {
          console.warn(`[UniversalAiService] Received transient HTML proxy response from GLM endpoint (HTTP ${res.status}), retrying once...`);
          await abortableDelay(850, options.signal);
          continue;
        }
        throw new Error(
          `PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON (HTTP ${res.status}). Temporary gateway interruption.`
        );
      }

      if (!res.ok) {
        const errDetail = parsed.data?.message || parsed.rawText.slice(0, 180) || res.statusText;
        throw new Error(`GLM Server Error (${effectiveStatus}): ${errDetail}`);
      }

      if (!parsed.data) {
        throw new Error(`GLM Server Error: Invalid JSON response returned by proxy (HTTP ${res.status}).`);
      }

      const text = (parsed.data?.text || '').trim();
      if (!text) {
        throw new Error(`GLM Server Error: Empty response returned by model "${modelName}".`);
      }
      return text;
    } catch (err: any) {
      if (attempt.wasTimedOutByAttempt()) {
        throw new Error(`GLM request TIMEOUT after ${Math.round(timeoutMs / 1000)}s`);
      }
      if (err === 'TIMEOUT' || String(err?.message || err).includes('TIMEOUT')) {
        throw new Error('TIMEOUT');
      }
      throw err;
    } finally {
      attempt.cleanup();
    }
  }

  throw new Error('PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON.');
};

/**
 * Execute OpenAI-compatible chat completion call (Groq / OpenRouter)
 * Enforces full-lifecycle per-attempt timeout covering BOTH headers AND res.json() body read.
 */
const executeOpenAiCompatibleCall = async (
  endpointUrl: string,
  apiKey: string,
  modelName: string,
  options: UniversalAiRequestOptions,
  effectivePrompt: string,
  extraHeaders?: Record<string, string>,
  overrideTimeoutMs?: number
): Promise<string> => {
  const isGroq = endpointUrl.includes('api.groq.com');
  const isOpenRouter = endpointUrl.includes('openrouter.ai');
  const isGptOss = modelName.toLowerCase().includes('gpt-oss');
  const providerKey = isOpenRouter ? 'openrouter' : 'groq';
  const timeoutMs =
    overrideTimeoutMs || resolveProviderTimeoutMs(providerKey, options, effectivePrompt);

  const performAttempt = async (
    useStrictJsonFormat: boolean,
    reasoningMode: 'none' | 'disabled' | 'off'
  ): Promise<{ ok: boolean; status: number; statusText: string; data?: any; errorBody?: any }> => {
    const attempt = createAttemptSignal(timeoutMs, options.signal);
    const messages: any[] = [];

    if (options.systemInstruction) {
      messages.push({
        role: 'system',
        content: useStrictJsonFormat
          ? options.systemInstruction
          : options.jsonMode
          ? `${options.systemInstruction}\n\nIMPORTANT: Output ONLY a valid raw JSON object. Do not wrap in markdown code blocks or add commentary.`
          : options.systemInstruction,
      });
    } else if (!useStrictJsonFormat && options.jsonMode) {
      messages.push({
        role: 'system',
        content: 'Output ONLY a valid raw JSON object. Do not wrap in markdown code blocks or add commentary.',
      });
    }

    messages.push({
      role: 'user',
      content: effectivePrompt,
    });

    const payload: any = {
      model: modelName,
      messages,
      temperature: options.temperature !== undefined ? options.temperature : 0.2,
    };

    if (options.maxTokens) {
      payload.max_tokens = options.maxTokens;
    } else if (isOpenRouter) {
      payload.max_tokens = 4096;
    }

    if (reasoningMode !== 'off') {
      if (isGroq && isGptOss && options.jsonMode) {
        payload.include_reasoning = false;
        payload.reasoning_effort = 'low';
      } else if (isOpenRouter) {
        // Minimize or disable hidden reasoning on free models so tokens go into message.content
        payload.reasoning =
          reasoningMode === 'none'
            ? { effort: options.jsonMode ? 'none' : 'low', exclude: true }
            : { enabled: false, exclude: true };
      }
    }

    if (useStrictJsonFormat && options.jsonMode) {
      payload.response_format = { type: 'json_object' };
    }

    try {
      const res = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey.trim()}`,
          ...(extraHeaders || {}),
        },
        body: JSON.stringify(payload),
        signal: attempt.signal,
      });

      const parsed = await parseJsonResponseSafely(res);

      if (parsed.isHtml) {
        return {
          ok: false,
          status: res.status || 502,
          statusText: res.statusText,
          errorBody: { error: { message: `${providerKey.toUpperCase()} endpoint returned HTML instead of JSON (HTTP ${res.status}).` } },
        };
      }

      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          statusText: res.statusText,
          errorBody: parsed.data || { error: { message: parsed.rawText.slice(0, 180) || res.statusText } },
        };
      }

      return {
        ok: true,
        status: res.status,
        statusText: res.statusText,
        data: parsed.data,
      };
    } catch (err: any) {
      if (attempt.wasTimedOutByAttempt()) {
        throw new Error(`${providerKey.toUpperCase()} request TIMEOUT after ${Math.round(timeoutMs / 1000)}s`);
      }
      if (err === 'TIMEOUT' || String(err?.message || err).includes('TIMEOUT')) {
        throw new Error('TIMEOUT');
      }
      throw err;
    } finally {
      attempt.cleanup();
    }
  };

  let strictJson = Boolean(options.jsonMode);
  let reasoningMode: 'none' | 'disabled' | 'off' = 'none';
  let result = await performAttempt(strictJson, reasoningMode);

  // Adaptive HTTP 400 fallback for models rejecting response_format or reasoning controls
  if (!result.ok && result.status === 400) {
    const errMsg = String(result.errorBody?.error?.message || '').toLowerCase();
    const errCode = String(result.errorBody?.error?.code || '').toLowerCase();

    const isJsonFormatRejected =
      strictJson &&
      (errMsg.includes('failed to validate json') ||
        errCode === 'json_validate_failed' ||
        errMsg.includes('response_format') ||
        errMsg.includes('json_object') ||
        errMsg.includes('structured') ||
        errMsg.includes('not supported') ||
        errMsg.includes('provider returned error'));

    const isReasoningParamRejected =
      errMsg.includes('reasoning') || errMsg.includes('effort') || errMsg.includes('unrecognized') || errMsg.includes('unknown field');

    if (isJsonFormatRejected || isReasoningParamRejected) {
      console.warn(
        `[UniversalAiService] Parameter rejected on ${modelName} (${errCode || 400}), retrying with compatible fallback...`
      );
      if (isJsonFormatRejected) strictJson = false;
      if (isReasoningParamRejected) {
        reasoningMode = isOpenRouter ? 'disabled' : 'off';
      }
      result = await performAttempt(strictJson, reasoningMode);

      if (!result.ok && result.status === 400 && isOpenRouter && reasoningMode === 'disabled') {
        result = await performAttempt(strictJson, 'off');
      }
    }
  }

  if (result.status === 429 || result.status === 402) {
    throw new Error(`RATE_LIMIT: Status ${result.status} returned by ${endpointUrl}`);
  }

  if (!result.ok) {
    throw new Error(
      `AI Service Error (${result.status}): ${result.errorBody?.error?.message || result.statusText}`
    );
  }

  const messageObj = result.data?.choices?.[0]?.message;
  const textContent = typeof messageObj?.content === 'string' ? messageObj.content : '';

  if (!textContent || !textContent.trim()) {
    throw new Error(`AI Service Error: Model "${modelName}" returned an empty response.`);
  }

  return textContent;
};

/**
 * 2-Layer Provider Orchestrator:
 * - Layer 2 (Outer): Iterates through active API keys (Key #1 first until all its models exhaust/fail, then Key #2).
 *   * Invalid auth keys (401/403/API_KEY_INVALID) fail-fast immediately to the next key without wasting model calls or discovery.
 * - Layer 1 (Inner, per Key):
 *   * 1A: Iterates top-to-bottom through ordered Spreadsheet models for that provider, skipping globally dead models (404)
 *         and (key, model) pairs currently in session cooldown (429/413/503).
 *   * 1B: If all Spreadsheet models on that key are exhausted/cooled/failed, runs live model auto-discovery and iterates
 *         across up to `discoveryLimit` compatible fallback models (continuing on 429/413/503/404 too!).
 */
const formatMaskedKeyLabel = (rawLabel: string | undefined, provider: string, idx: number, keyVal: string): string => {
  const base = rawLabel?.trim() || `${provider.toUpperCase()} Key #${idx + 1}`;
  const suffix = keyVal && keyVal.length >= 4 ? `…${keyVal.slice(-4)}` : '';
  return suffix ? `${base} (${suffix})` : base;
};

const executeWithTwoLayerRoster = async (
  discoveryProvider: DiscoveryProvider,
  sheetModels: string[],
  options: UniversalAiRequestOptions,
  effectivePrompt: string,
  executeAttempt: (apiKey: string, modelName: string) => Promise<{ text: string; resolvedModel?: string }>,
  discoveryLimit: number = 8,
  probeAttempt?: (apiKey: string, modelName: string, probeSignal: AbortSignal) => Promise<void>
): Promise<string> => {
  const validTextSheetModels = sheetModels.filter((m) => {
    const ok = isValidTextModelId(discoveryProvider, m);
    if (!ok) {
      console.warn(
        `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Skipping non-text Spreadsheet model "${m}".`
      );
    }
    return ok;
  });
  const keys = await getOrderedKeyCandidates(
    discoveryProvider,
    'admin-01',
    options.signal,
    validTextSheetModels[0]
  );
  let lastError: any = null;
  let totalAttemptsMade = 0;
  let hasHealthyUnauthCooledKey = keys.some((k) => !isKeyAuthCooledDown(discoveryProvider, k.key_value));
  const deferredHighDemandCandidates: Array<{ keyIdx: number; keyLabel: string; apiKey: string; model: string }> = [];
  const failedHighDemandModelsInRun = new Set<string>();

  for (let keyIdx = 0; keyIdx < keys.length; keyIdx++) {
    const keyInfo = keys[keyIdx];
    const keyLabel = formatMaskedKeyLabel(keyInfo.label, discoveryProvider, keyIdx, keyInfo.key_value);

    if (options.signal?.aborted) {
      if (isManualNonTimeoutAbort(options.signal)) {
        throw options.signal.reason || new DOMException('Aborted', 'AbortError');
      }
      throw lastError || new Error('TIMEOUT');
    }

    if (hasHealthyUnauthCooledKey && isKeyAuthCooledDown(discoveryProvider, keyInfo.key_value)) {
      console.log(
        `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Skipping auth-cooled key "${keyLabel}" (${keyIdx + 1}/${keys.length}).`
      );
      continue;
    }

    let keyAbortedByAuth = false;
    const triedModelsOnKey: string[] = [];

    const classifyAndRecordModelError = (targetModel: string, err: any, contextTag: string): void => {
      lastError = err;
      const msg = err?.message || String(err);

      if (isPermanentAuthError(msg)) {
        markKeyAuthInvalid(discoveryProvider, keyInfo.key_value);
        keyAbortedByAuth = true;
        console.warn(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" invalid/unauthorized (${msg.slice(0, 90)}). Fail-fast to next API key...`
        );
        return;
      }

      if (isProxyHtmlOrGatewayError(msg)) {
        console.warn(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Gateway/Proxy interruption on "${targetModel}" with "${keyLabel}"${contextTag} (${msg.slice(0, 90)}). Skipping model cooldown.`
        );
        return;
      }

      if (isGlobalModelUnavailableError(msg)) {
        markGlobalModelUnavailable(discoveryProvider, targetModel);
        clearModelSuccessTelemetry(discoveryProvider, targetModel);
        console.warn(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Model "${targetModel}" unavailable/not found globally${contextTag} (${msg.slice(0, 90)}). Moving to next model...`
        );
        return;
      }

      if (isFreeTierZeroQuotaError(msg)) {
        markKeyModelCooldown(discoveryProvider, keyInfo.key_value, targetModel, 6 * 60 * 60 * 1000);
        console.warn(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" + model "${targetModel}" has zero free-tier quota${contextTag}. Cooled down; moving to next model...`
        );
        return;
      }

      if (isHighDemandOrOverloadError(msg)) {
        failedHighDemandModelsInRun.add(targetModel.trim().replace(/^models\//i, '').toLowerCase());
        markKeyModelCooldown(discoveryProvider, keyInfo.key_value, targetModel, 60 * 1000);
        markGlobalModelHighDemand(discoveryProvider, targetModel, 3 * 60 * 1000);
        clearModelSuccessTelemetry(discoveryProvider, targetModel);
        console.warn(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Model "${targetModel}" high-demand/timeout${contextTag} (${msg.slice(0, 90)}). Temporarily deprioritized across keys; moving to next model...`
        );
        return;
      }

      if (isRateLimitOrCapacityError(msg) || isPayloadTooLargeError(msg) || isModelFailureError(msg)) {
        markKeyModelCooldown(discoveryProvider, keyInfo.key_value, targetModel, 60 * 1000);
        console.warn(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" + model "${targetModel}" limited/unavailable${contextTag} (${msg.slice(0, 90)}). Moving to next model...`
        );
        return;
      }

      markKeyModelCooldown(discoveryProvider, keyInfo.key_value, targetModel, 30 * 1000);
      console.warn(
        `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" + model "${targetModel}" failed${contextTag} (${msg.slice(0, 90)}). Moving to next model...`
      );
    };

    const tryModelOnKey = async (
      targetModel: string,
      sourceTag: 'Spreadsheet' | 'Auto-Discovery' | 'High-Demand Reserve',
      stepInfo: string
    ): Promise<string | null> => {
      if (!triedModelsOnKey.some((m) => m.toLowerCase() === targetModel.toLowerCase())) {
        triedModelsOnKey.push(targetModel);
      }

      if (options.signal?.aborted) {
        if (isManualNonTimeoutAbort(options.signal)) {
          throw options.signal.reason || new DOMException('Aborted', 'AbortError');
        }
        throw lastError || new Error('TIMEOUT');
      }

      console.log(
        `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" (${keyIdx + 1}/${keys.length}) -> Trying ${sourceTag} model "${targetModel}" (${stepInfo})...`
      );
      totalAttemptsMade++;
      const attemptStart = Date.now();

      try {
        const res = await executeAttempt(keyInfo.key_value, targetModel);
        const elapsedMs = Date.now() - attemptStart;
        const finalModel = res.resolvedModel || targetModel;
        clearKeyAuthCooldown(discoveryProvider, keyInfo.key_value);
        clearKeyModelCooldown(discoveryProvider, keyInfo.key_value, targetModel);
        clearKeyModelCooldown(discoveryProvider, keyInfo.key_value, finalModel);
        clearGlobalModelHighDemand(discoveryProvider, targetModel);
        clearGlobalModelHighDemand(discoveryProvider, finalModel);
        recordModelSuccessTelemetry(discoveryProvider, finalModel, elapsedMs);

        console.log(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Success with Key "${keyLabel}" + model "${finalModel}" in ${(elapsedMs / 1000).toFixed(1)}s.`
        );
        return res.text;
      } catch (err: any) {
        if (isManualNonTimeoutAbort(options.signal) || (err?.name === 'AbortError' && !String(err?.message || '').toLowerCase().includes('timeout'))) {
          throw err;
        }
        classifyAndRecordModelError(targetModel, err, '');
        return null;
      }
    };

    // LAYER 1A: Try valid text Spreadsheet models top-to-bottom on current key (key-scoped cooldowns only; deprioritize but don't cross-key skip high-demand models)
    const rawHealthySheet = validTextSheetModels.filter((m) => {
      if (isGlobalModelUnavailable(discoveryProvider, m)) {
        console.log(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Fast-skip globally unavailable model "${m}".`
        );
        return false;
      }
      if (isKeyModelCooledDown(discoveryProvider, keyInfo.key_value, m)) {
        console.log(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Fast-skip cooled pair ("${keyLabel}", "${m}").`
        );
        return false;
      }
      return true;
    });
    const activeSheetQueue = [
      ...rawHealthySheet.filter((m) => !isGlobalModelHighDemand(discoveryProvider, m)),
      ...rawHealthySheet.filter((m) => isGlobalModelHighDemand(discoveryProvider, m)),
    ];

    for (let mIdx = 0; mIdx < activeSheetQueue.length; mIdx++) {
      const candidate = activeSheetQueue[mIdx];
      const text = await tryModelOnKey(candidate, 'Spreadsheet', `${mIdx + 1}/${activeSheetQueue.length}`);
      if (text !== null) return text;
      if (keyAbortedByAuth) break;
    }

    if (keyAbortedByAuth) {
      continue;
    }

    // LAYER 1B: True Live Auto-Discovery loop on the SAME valid key
    if (!options.signal?.aborted) {
      console.log(
        `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" running live model auto-discovery...`
      );
      const discovered = await discoverFallbackModels(discoveryProvider, {
        apiKey: keyInfo.key_value,
        excludeModels: [...sheetModels, ...triedModelsOnKey],
        deprioritizedModels: getHighDemandModelsForProvider(discoveryProvider),
        healthBoostMap: getModelHealthBonusMap(discoveryProvider),
        jsonMode: options.jsonMode,
        minContextWindow: resolveRequiredContextWindow(options, effectivePrompt),
        taskComplexity: options.taskComplexity,
        signal: options.signal,
      });

      const eligibleDiscovery = discovered.filter(
        (m) =>
          !isGlobalModelUnavailable(discoveryProvider, m) &&
          !isKeyModelCooledDown(discoveryProvider, keyInfo.key_value, m)
      );
      const nonHighDemandDiscovery = eligibleDiscovery.filter(
        (m) => !isGlobalModelHighDemand(discoveryProvider, m)
      );
      const softHighDemandDiscovery = eligibleDiscovery.filter((m) =>
        isGlobalModelHighDemand(discoveryProvider, m)
      );

      let orderedCandidates: string[];
      if (discoveryProvider === 'gemini') {
        const nonHighDemandGemini = nonHighDemandDiscovery.filter(
          (m) => !m.toLowerCase().startsWith('gemma')
        );
        const nonHighDemandGemma = nonHighDemandDiscovery.filter((m) =>
          m.toLowerCase().startsWith('gemma')
        );
        const softFreshInRun = softHighDemandDiscovery.filter(
          (m) => !failedHighDemandModelsInRun.has(m.trim().replace(/^models\//i, '').toLowerCase())
        );
        orderedCandidates = [...nonHighDemandGemini, ...softFreshInRun, ...nonHighDemandGemma];
        if (orderedCandidates.length === 0) {
          orderedCandidates = softHighDemandDiscovery;
        }
      } else {
        orderedCandidates =
          nonHighDemandDiscovery.length > 0 ? nonHighDemandDiscovery : softHighDemandDiscovery;
      }
      const healthyDiscovery = orderedCandidates.slice(0, discoveryLimit);

      for (const m of softHighDemandDiscovery) {
        if (!deferredHighDemandCandidates.some((d) => d.apiKey === keyInfo.key_value && d.model === m)) {
          deferredHighDemandCandidates.push({ keyIdx, keyLabel, apiKey: keyInfo.key_value, model: m });
        }
      }

      if (healthyDiscovery.length > 0) {
        console.log(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Live auto-discovery candidates for "${keyLabel}": [${healthyDiscovery.join(', ')}]`
        );
      }

      const shouldRunWaveProbe =
        Boolean(probeAttempt) &&
        healthyDiscovery.length >= 2 &&
        discoveryProvider !== 'gemini' &&
        discoveryProvider !== 'glm' &&
        !isModelRecentlyHealthy(discoveryProvider, healthyDiscovery[0]);

      if (shouldRunWaveProbe && probeAttempt) {
        const remainingQueue = [...healthyDiscovery];
        while (remainingQueue.length > 0 && !keyAbortedByAuth && !options.signal?.aborted) {
          const wave = remainingQueue.splice(0, 3);
          if (wave.length === 1) {
            const text = await tryModelOnKey(
              wave[0],
              'Auto-Discovery',
              `${healthyDiscovery.indexOf(wave[0]) + 1}/${healthyDiscovery.length}`
            );
            if (text !== null) return text;
            continue;
          }

          console.log(
            `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Fast-probing wave [${wave.join(', ')}] on "${keyLabel}"...`
          );

          const waveController = new AbortController();
          const onParentAbort = () => {
            waveController.abort(options.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
          };
          if (options.signal) {
            if (options.signal.aborted) {
              onParentAbort();
            } else {
              options.signal.addEventListener('abort', onParentAbort, { once: true });
            }
          }

          let winnerModel: string | null = null;
          try {
            winnerModel = await Promise.any(
              wave.map(async (candidate) => {
                if (!triedModelsOnKey.some((m) => m.toLowerCase() === candidate.toLowerCase())) {
                  triedModelsOnKey.push(candidate);
                }
                const probeStart = Date.now();
                try {
                  await probeAttempt(keyInfo.key_value, candidate, waveController.signal);
                  const probeLatency = Date.now() - probeStart;
                  recordModelSuccessTelemetry(discoveryProvider, candidate, probeLatency);
                  if (!waveController.signal.aborted) {
                    waveController.abort('PROBE_WINNER_FOUND');
                  }
                  return candidate;
                } catch (probeErr: any) {
                  if (
                    waveController.signal.reason === 'PROBE_WINNER_FOUND' ||
                    waveController.signal.reason === 'KEY_AUTH_INVALID'
                  ) {
                    throw probeErr;
                  }
                  if (isManualNonTimeoutAbort(options.signal)) {
                    if (!waveController.signal.aborted) {
                      waveController.abort(options.signal?.reason ?? probeErr);
                    }
                    throw probeErr;
                  }
                  classifyAndRecordModelError(candidate, probeErr, ' (probe)');
                  if (keyAbortedByAuth && !waveController.signal.aborted) {
                    waveController.abort('KEY_AUTH_INVALID');
                  }
                  throw probeErr;
                }
              })
            );
          } catch {
            if (isManualNonTimeoutAbort(options.signal)) {
              throw options.signal?.reason || new DOMException('Aborted', 'AbortError');
            }
          } finally {
            if (options.signal) {
              options.signal.removeEventListener('abort', onParentAbort);
            }
          }

          if (keyAbortedByAuth) break;

          if (winnerModel) {
            const text = await tryModelOnKey(
              winnerModel,
              'Auto-Discovery',
              `verified ${healthyDiscovery.indexOf(winnerModel) + 1}/${healthyDiscovery.length}`
            );
            if (text !== null) return text;
          }
        }
      } else {
        for (let dIdx = 0; dIdx < healthyDiscovery.length; dIdx++) {
          const candidate = healthyDiscovery[dIdx];
          const text = await tryModelOnKey(candidate, 'Auto-Discovery', `${dIdx + 1}/${healthyDiscovery.length}`);
          if (text !== null) return text;
          if (keyAbortedByAuth) break;
        }
      }
    }

    if (keyIdx < keys.length - 1) {
      console.warn(
        `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Key "${keyLabel}" exhausted healthy Layer 1 models. Moving to Layer 2 next API key...`
      );
    }
  }

  // Last-resort pass: if ALL healthy models across ALL keys were exhausted or skipped due to soft high-demand cooldown,
  // probe unique deferred high-demand models once before giving up so transient spikes recover cleanly.
  if (!options.signal?.aborted && deferredHighDemandCandidates.length > 0) {
    const seenDeferred = new Set<string>();
    const uniqueDeferred = deferredHighDemandCandidates.filter((item) => {
      if (isKeyAuthCooledDown(discoveryProvider, item.apiKey)) return false;
      const sig = `${item.apiKey.slice(-6)}:${item.model.toLowerCase()}`;
      if (seenDeferred.has(sig)) return false;
      seenDeferred.add(sig);
      return true;
    }).slice(0, 5);

    for (const reserve of uniqueDeferred) {
      if (options.signal?.aborted) break;
      const reserveStart = Date.now();
      try {
        console.log(
          `[UniversalAiService] [${discoveryProvider.toUpperCase()}] Probing High-Demand Reserve "${reserve.model}" on Key "${reserve.keyLabel}"...`
        );
        const probeRes = await executeAttempt(reserve.apiKey, reserve.model);
        const finalModel = probeRes.resolvedModel || reserve.model;
        clearKeyAuthCooldown(discoveryProvider, reserve.apiKey);
        clearKeyModelCooldown(discoveryProvider, reserve.apiKey, reserve.model);
        clearGlobalModelHighDemand(discoveryProvider, reserve.model);
        clearGlobalModelHighDemand(discoveryProvider, finalModel);
        recordModelSuccessTelemetry(discoveryProvider, finalModel, Date.now() - reserveStart);
        return probeRes.text;
      } catch (probeErr: any) {
        if (isManualNonTimeoutAbort(options.signal)) {
          throw probeErr;
        }
        lastError = probeErr;
      }
    }
  }

  if (totalAttemptsMade === 0 && !options.signal?.aborted) {
    const firstValidKey = keys.find((k) => !isKeyAuthCooledDown(discoveryProvider, k.key_value)) || keys[0];
    if (firstValidKey) {
      const liveFirst =
        validTextSheetModels.find((m) => !isGlobalModelUnavailable(discoveryProvider, m)) ||
        (await discoverFallbackModels(discoveryProvider, {
          apiKey: firstValidKey.key_value,
          healthBoostMap: getModelHealthBonusMap(discoveryProvider),
          jsonMode: options.jsonMode,
          taskComplexity: options.taskComplexity,
          signal: options.signal,
        }))[0];
      if (liveFirst) {
        const reserveStart = Date.now();
        try {
          console.log(
            `[UniversalAiService] [${discoveryProvider.toUpperCase()}] All pairs in session cooldown; probing "${liveFirst}" on Key "${firstValidKey.label}"...`
          );
          const probeRes = await executeAttempt(firstValidKey.key_value, liveFirst);
          const finalModel = probeRes.resolvedModel || liveFirst;
          clearKeyAuthCooldown(discoveryProvider, firstValidKey.key_value);
          clearKeyModelCooldown(discoveryProvider, firstValidKey.key_value, liveFirst);
          clearGlobalModelHighDemand(discoveryProvider, liveFirst);
          clearGlobalModelHighDemand(discoveryProvider, finalModel);
          recordModelSuccessTelemetry(discoveryProvider, finalModel, Date.now() - reserveStart);
          return probeRes.text;
        } catch (probeErr: any) {
          if (isManualNonTimeoutAbort(options.signal)) {
            throw probeErr;
          }
          lastError = probeErr;
        }
      }
    }
  }

  if (isManualNonTimeoutAbort(options.signal)) {
    throw options.signal?.reason || new DOMException('Aborted', 'AbortError');
  }

  throw (
    lastError ||
    new Error(`RATE_LIMIT: Quota or capacity limit reached across all configured keys and models.`)
  );
};

/**
 * Provider-specific runners implementing 2-Layer (Spreadsheet Roster -> True Live Auto-Discovery -> Next API Key)
 */
const runGemini = async (options: UniversalAiRequestOptions, effectivePrompt: string): Promise<string> => {
  const rawSheetModels = await getAiModelListByKey('Gemini', [], options.signal);
  const sheetModels =
    Array.isArray(options.preferredModels) && options.preferredModels.length > 0
      ? Array.from(new Set([...options.preferredModels.map((m) => m.trim()).filter(Boolean), ...rawSheetModels]))
      : rawSheetModels;
  return await executeWithTwoLayerRoster(
    'gemini',
    sheetModels,
    options,
    effectivePrompt,
    async (apiKey, targetModel) => await executeGeminiCall(apiKey, targetModel, options, effectivePrompt),
    12
  );
};

const runGlm = async (options: UniversalAiRequestOptions, effectivePrompt: string): Promise<string> => {
  const zhipuModels = await getAiModelListByKey('Zhipu', [], options.signal);
  const glmModels = zhipuModels.length > 0 ? zhipuModels : await getAiModelListByKey('GLM', [], options.signal);
  return await executeWithTwoLayerRoster(
    'glm',
    glmModels,
    options,
    effectivePrompt,
    async (apiKey, targetModel) => ({
      text: await executeGlmCall(apiKey, targetModel, options, effectivePrompt),
      resolvedModel: targetModel,
    }),
    3
  );
};

const runGroq = async (options: UniversalAiRequestOptions, effectivePrompt: string): Promise<string> => {
  const sheetModels = await getAiModelListByKey('Groq', [], options.signal);
  return await executeWithTwoLayerRoster(
    'groq',
    sheetModels,
    options,
    effectivePrompt,
    async (apiKey, targetModel) => ({
      text: await executeOpenAiCompatibleCall(
        'https://api.groq.com/openai/v1/chat/completions',
        apiKey,
        targetModel,
        options,
        effectivePrompt
      ),
      resolvedModel: targetModel,
    }),
    8,
    async (apiKey, targetModel, probeSignal) => {
      await executeOpenAiCompatibleCall(
        'https://api.groq.com/openai/v1/chat/completions',
        apiKey,
        targetModel,
        {
          prompt: 'Reply with OK',
          maxTokens: 8,
          temperature: 0,
          jsonMode: false,
          signal: probeSignal,
        },
        'Reply with OK',
        undefined,
        5500
      );
    }
  );
};

const runOpenRouter = async (options: UniversalAiRequestOptions, effectivePrompt: string): Promise<string> => {
  const sheetModels = await getAiModelListByKey('OpenRouter', ['openrouter/free'], options.signal);
  const headers = {
    'HTTP-Referer': 'https://xeenaps.app',
    'X-Title': 'Xeenaps PKM',
  };
  return await executeWithTwoLayerRoster(
    'openrouter',
    sheetModels,
    options,
    effectivePrompt,
    async (apiKey, targetModel) => ({
      text: await executeOpenAiCompatibleCall(
        'https://openrouter.ai/api/v1/chat/completions',
        apiKey,
        targetModel,
        options,
        effectivePrompt,
        headers
      ),
      resolvedModel: targetModel,
    }),
    4,
    async (apiKey, targetModel, probeSignal) => {
      await executeOpenAiCompatibleCall(
        'https://openrouter.ai/api/v1/chat/completions',
        apiKey,
        targetModel,
        {
          prompt: 'Reply with OK',
          maxTokens: 8,
          temperature: 0,
          jsonMode: false,
          signal: probeSignal,
        },
        'Reply with OK',
        headers,
        5500
      );
    }
  );
};

const runCerebras = async (options: UniversalAiRequestOptions, effectivePrompt: string): Promise<string> => {
  const sheetModels = await getAiModelListByKey('Cerebras', ['llama3.3-70b'], options.signal);
  return await executeWithTwoLayerRoster(
    'cerebras',
    sheetModels,
    options,
    effectivePrompt,
    async (apiKey, targetModel) => ({
      text: await executeOpenAiCompatibleCall(
        'https://api.cerebras.ai/v1/chat/completions',
        apiKey,
        targetModel,
        options,
        effectivePrompt
      ),
      resolvedModel: targetModel,
    }),
    3,
    async (apiKey, targetModel, probeSignal) => {
      await executeOpenAiCompatibleCall(
        'https://api.cerebras.ai/v1/chat/completions',
        apiKey,
        targetModel,
        {
          prompt: 'Reply with OK',
          maxTokens: 8,
          temperature: 0,
          jsonMode: false,
          signal: probeSignal,
        },
        'Reply with OK',
        undefined,
        5500
      );
    }
  );
};

/**
 * Core Universal AI Function:
 * Enforces automatic cascading sequence with health-aware ordering:
 * healthy preferred provider first -> remaining healthy providers -> recently cooled-down providers as last resort.
 * Re-evaluates promptBuilder per provider so each LLM receives its optimal safe context window.
 */
export const callUniversalAi = async (
  options: UniversalAiRequestOptions
): Promise<string> => {
  const hasBasePrompt = Boolean(options.prompt && options.prompt.trim());
  if (!hasBasePrompt && typeof options.promptBuilder !== 'function') {
    return '';
  }

  // 1. Resolve starting provider preference (Default: 'gemini')
  let preferredProvider = (
    options.provider ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('xeenaps_preferred_ai_provider') : null) ||
    'gemini'
  ).toLowerCase().trim();

  if (preferredProvider === 'zai' || preferredProvider === 'zhipu') {
    preferredProvider = 'glm';
  } else if (preferredProvider === 'groqsmart') {
    preferredProvider = 'groq';
  }

  // 2. Build base cascade sequence: either strict allowlist or preferred provider first + [gemini, glm, groq, openrouter]
  const normalizeProv = (p: string) => {
    const norm = (p || '').toLowerCase().trim();
    if (norm === 'zai' || norm === 'zhipu') return 'glm';
    if (norm === 'groqsmart') return 'groq';
    return norm;
  };

  let baseSequence: string[] = [];
  if (Array.isArray(options.allowedProviders) && options.allowedProviders.length > 0) {
    for (const p of options.allowedProviders) {
      const norm = normalizeProv(p);
      if (norm && !baseSequence.includes(norm)) {
        baseSequence.push(norm);
      }
    }
  } else {
    const fullOrder = ['gemini', 'glm', 'groq', 'openrouter'];
    baseSequence = [preferredProvider];
    for (const prov of fullOrder) {
      if (!baseSequence.includes(prov)) {
        baseSequence.push(prov);
      }
    }
  }

  // 3. Health-aware ordering: prioritize providers not in session cooldown, unless strictOrder is requested
  const now = Date.now();
  const cascadeSequence = options.strictOrder
    ? baseSequence
    : [
        ...baseSequence.filter((p) => (providerCooldownUntil[p] || 0) <= now),
        ...baseSequence.filter((p) => (providerCooldownUntil[p] || 0) > now),
      ];

  let firstError: any = null;
  const providerErrors: string[] = [];

  for (let idx = 0; idx < cascadeSequence.length; idx++) {
    const provider = cascadeSequence[idx];
    // Stop immediately if external caller explicitly cancelled or global workflow deadline expired
    if (options.signal?.aborted) {
      if (isManualNonTimeoutAbort(options.signal)) {
        throw options.signal.reason || new DOMException('Aborted', 'AbortError');
      }
      if (providerErrors.length > 0) {
        throw new Error(providerErrors.join(' | '));
      }
      throw new Error('TIMEOUT');
    }

    const effectivePrompt = resolveEffectivePrompt(provider, options);
    if (!effectivePrompt || !effectivePrompt.trim()) {
      continue;
    }

    let emittedStreamChunks = false;
    const attemptOptions: UniversalAiRequestOptions = options.onStreamChunk
      ? {
          ...options,
          onStreamChunk: (delta: string) => {
            if (delta) {
              emittedStreamChunks = true;
              options.onStreamChunk?.(delta);
            }
          },
        }
      : options;

    try {
      let result = '';
      if (provider === 'gemini') {
        result = await runGemini(attemptOptions, effectivePrompt);
      } else if (provider === 'glm') {
        result = await runGlm(attemptOptions, effectivePrompt);
      } else if (provider === 'groq') {
        result = await runGroq(attemptOptions, effectivePrompt);
      } else if (provider === 'openrouter') {
        result = await runOpenRouter(attemptOptions, effectivePrompt);
      } else if (provider === 'cerebras') {
        result = await runCerebras(attemptOptions, effectivePrompt);
      }

      if (result && result.trim()) {
        delete providerCooldownUntil[provider];
        if (options.onStreamChunk && !emittedStreamChunks) {
          options.onStreamChunk(result);
        }
        return result;
      }
    } catch (err: any) {
      if (isManualNonTimeoutAbort(options.signal)) {
        throw err;
      }
      const msg = err?.message || String(err);
      if (!isProxyHtmlOrGatewayError(msg)) {
        providerCooldownUntil[provider] = Date.now() + PROVIDER_COOLDOWN_MS;
      }
      const hasNextProvider = idx < cascadeSequence.length - 1;
      console.warn(
        hasNextProvider
          ? `[UniversalAiService] Provider "${provider}" exhausted or failed, cascading to next:`
          : `[UniversalAiService] Provider "${provider}" failed (no fallback provider in allowlist):`,
        msg
      );
      if (!firstError) firstError = err;
      providerErrors.push(`[${provider.toUpperCase()}]: ${msg}`);
    }
  }

  if (providerErrors.length > 0) {
    throw new Error(providerErrors.join(' | '));
  }

  throw firstError || new Error('All AI services failed to process the request.');
};
