import { GoogleGenAI } from '@google/genai';

const isPlaceholderKey = (val?: string): boolean => {
  const k = (val || '').trim();
  if (!k || k.length < 12) return true;
  if (/^[A-Z0-9_]+_KEY$/.test(k) || /[_-]api[_-]?key$/i.test(k)) return true;
  return /(^|[_-])your([_-]|$)/i.test(k) || /(placeholder|changeme|replace[_-]?me|insert[_-]?your)/i.test(k.toLowerCase());
};

const pickValidKey = (...candidates: Array<string | undefined>): string => {
  for (const c of candidates) {
    const clean = (c || '').trim();
    if (clean && !isPlaceholderKey(clean)) return clean;
  }
  return '';
};

const createGeminiClient = (apiKey?: string, timeoutMs: number = 115000) => {
  const key = pickValidKey(apiKey, process.env.GEMINI_API_KEY, process.env.VITE_GEMINI_API_KEY);
  if (!key) {
    throw new Error('Server API key is not configured. Please check Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey: key,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: timeoutMs,
      retryOptions: { attempts: 1 },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

const extractModelSlugInput = (model?: string): string => {
  const trimmed = (model || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    const match = trimmed.match(/\/models\/([^/:?#]+)/i);
    if (match?.[1]) return match[1].trim();
  }
  return trimmed.replace(/^models\//i, '').replace(/:(?:generateContent|streamGenerateContent)$/i, '').trim();
};

const normalizeModelName = (model?: string): string => {
  const cleaned = extractModelSlugInput(model);
  if (!cleaned) return 'gemini-flash-latest';
  if (/[\sA-Z]/.test(cleaned)) {
    return cleaned
      .toLowerCase()
      .replace(/[\s_]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
  }
  return cleaned;
};

const geminiModelCatalogCache = new Map<
  string,
  { fetchedAt: number; entries: Array<{ id: string; displayName: string }> }
>();
const GEMINI_CATALOG_TTL_MS = 10 * 60 * 1000;

const canonicalModelToken = (val: string): string =>
  val.toLowerCase().replace(/^models\//i, '').replace(/[^a-z0-9]/g, '');

const resolveGeminiModelId = async (rawModel?: string, apiKeyHint?: string): Promise<string> => {
  const raw = extractModelSlugInput(rawModel);
  const slugModel = normalizeModelName(raw);
  if (!raw) return slugModel;

  const needsCatalogLookup = /[\sA-Z]/.test(raw);
  if (!needsCatalogLookup) {
    return slugModel;
  }

  const cacheKey = (apiKeyHint || process.env.GEMINI_API_KEY || 'default').slice(0, 12);
  let cached = geminiModelCatalogCache.get(cacheKey);
  if (!cached || Date.now() - cached.fetchedAt > GEMINI_CATALOG_TTL_MS) {
    try {
      const discoveryClient = createGeminiClient(apiKeyHint, 10000);
      const pager = await discoveryClient.models.list({ config: { pageSize: 100 } });
      const entries: Array<{ id: string; displayName: string }> = [];
      for await (const m of pager) {
        const id = String(m?.name || '').trim().replace(/^models\//i, '');
        if (!id) continue;
        entries.push({ id, displayName: String(m?.displayName || '').trim() });
        if (entries.length >= 400) break;
      }
      if (entries.length > 0) {
        cached = { fetchedAt: Date.now(), entries };
        geminiModelCatalogCache.set(cacheKey, cached);
      }
    } catch {
      return slugModel;
    }
  }

  if (cached?.entries?.length) {
    const targetToken = canonicalModelToken(raw);
    const exactId = cached.entries.find((e) => e.id.toLowerCase() === slugModel.toLowerCase());
    if (exactId) return exactId.id;

    const exactDisplay = cached.entries.find(
      (e) =>
        e.displayName.toLowerCase() === raw.toLowerCase() ||
        canonicalModelToken(e.displayName) === targetToken
    );
    if (exactDisplay) return exactDisplay.id;

    const tokenIdMatch = cached.entries.find((e) => canonicalModelToken(e.id) === targetToken);
    if (tokenIdMatch) return tokenIdMatch.id;
  }

  return slugModel;
};

const toGatewaySafeErrorPayload = (rawStatus: number, message: string) => {
  const numeric = Number(rawStatus);
  const upstreamStatus = Number.isFinite(numeric) && numeric >= 400 && numeric <= 599 ? numeric : 500;
  const httpStatus = upstreamStatus >= 500 ? 422 : upstreamStatus;
  return {
    httpStatus,
    body: {
      status: 'error',
      upstreamStatus,
      message,
    },
  };
};

export default async function geminiStreamHandler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  const serverAbort = new AbortController();
  const serverTimeoutMs = 105000;
  const timeoutHandle = setTimeout(() => {
    serverAbort.abort(new Error(`Gemini Stream Timeout (${Math.round(serverTimeoutMs / 1000)}s)`));
  }, serverTimeoutMs);

  const onClientClose = () => {
    if (!res.writableFinished && !res.writableEnded) {
      serverAbort.abort(new Error('Client closed connection'));
    }
  };
  res.on?.('close', onClientClose);
  req.on?.('aborted', onClientClose);

  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let targetModel = '';

  const safeWriteSse = (payloadStr: string): boolean => {
    if (res.writableEnded || res.destroyed || serverAbort.signal.aborted) {
      return false;
    }
    try {
      res.write(payloadStr);
      return true;
    } catch {
      return false;
    }
  };

  try {
    const {
      prompt,
      model,
      systemInstruction,
      jsonMode,
      temperature,
      maxTokens,
      contents,
      config,
      apiKey,
    } = req.body || {};

    if (!prompt && !contents) {
      return res.status(400).json({ status: 'error', message: 'Parameter prompt or contents is required.' });
    }

    const ai = createGeminiClient(apiKey, serverTimeoutMs + 10000);

    // Open SSE stream immediately and emit periodic heartbeats while model lookup & upstream connect happen
    // so client TTFB/idle watchdogs do not prematurely abort valid long-running requests.
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    safeWriteSse(`data: ${JSON.stringify({ heartbeat: true })}\n\n`);

    heartbeatTimer = setInterval(() => {
      safeWriteSse(`data: ${JSON.stringify({ heartbeat: true })}\n\n`);
    }, 10000);

    targetModel = await resolveGeminiModelId(model, apiKey);
    if (serverAbort.signal.aborted) {
      return;
    }
    safeWriteSse(`data: ${JSON.stringify({ model: targetModel, heartbeat: true })}\n\n`);
    console.log(`[server/api/gemini/stream] Trying stream model "${targetModel}" (requested: "${model || 'default'}")`);

    const configPayload: any = {
      abortSignal: serverAbort.signal,
    };
    if (systemInstruction) configPayload.systemInstruction = systemInstruction;
    if (jsonMode) configPayload.responseMimeType = 'application/json';
    if (temperature !== undefined) configPayload.temperature = temperature;
    if (maxTokens) configPayload.maxOutputTokens = maxTokens;
    if (config && typeof config === 'object') Object.assign(configPayload, config);

    const streamResponse = await ai.models.generateContentStream({
      model: targetModel,
      contents: contents || prompt,
      config: configPayload,
    });
    console.log(`[server/api/gemini/stream] Stream opened with model "${targetModel}"`);

    for await (const chunk of streamResponse) {
      if (serverAbort.signal.aborted || res.writableEnded || res.destroyed) break;
      const parts: any[] = Array.isArray((chunk as any)?.candidates?.[0]?.content?.parts)
        ? (chunk as any).candidates[0].content.parts
        : [];
      let textPiece = '';
      if (parts.length > 0) {
        const nonThought = parts
          .filter((p) => p && typeof p.text === 'string' && !p.thought)
          .map((p) => p.text)
          .join('');
        textPiece = nonThought;
      } else {
        try {
          textPiece = chunk.text || '';
        } catch {
          textPiece = '';
        }
      }

      if (textPiece) {
        safeWriteSse(`data: ${JSON.stringify({ text: textPiece })}\n\n`);
      } else {
        safeWriteSse(`data: ${JSON.stringify({ heartbeat: true })}\n\n`);
      }
    }

    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }

    if (!serverAbort.signal.aborted && !res.writableEnded && !res.destroyed) {
      safeWriteSse('data: [DONE]\n\n');
      res.end();
    } else if (!res.writableEnded && !res.destroyed) {
      res.end();
    }
  } catch (error: any) {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }

    let errorMessage = error?.message || 'AI streaming request failed.';
    const abortReason = String(
      (serverAbort.signal as any).reason?.message || (serverAbort.signal as any).reason || ''
    );
    const isAbortError =
      error?.name === 'AbortError' ||
      errorMessage.toLowerCase().includes('operation was aborted');
    const isClientClosedAbort =
      (serverAbort.signal.aborted && abortReason.toLowerCase().includes('client closed')) ||
      (isAbortError &&
        Boolean(
          res.destroyed ||
            req.destroyed ||
            (res as any).closed ||
            (req as any).aborted ||
            res.socket?.destroyed
        ));
    const isTimeoutAbort =
      (serverAbort.signal.aborted && abortReason.toLowerCase().includes('timeout')) ||
      (isAbortError && !isClientClosedAbort);

    if (isClientClosedAbort) {
      if (!res.writableEnded && !res.destroyed) {
        res.end();
      }
      return;
    }

    let status =
      Number(error?.status) ||
      (isTimeoutAbort || serverAbort.signal.aborted ? 504 : 500);
    if (isTimeoutAbort) {
      if (!errorMessage.toLowerCase().includes('timeout')) {
        errorMessage =
          abortReason || `Gemini Stream Timeout (${Math.round(serverTimeoutMs / 1000)}s)`;
      }
      console.warn(
        `[server/api/gemini/stream] Stream timed out (${targetModel || 'unknown'}): ${errorMessage}`
      );
    } else {
      console.error('[server/api/gemini/stream] Error:', error);
    }

    try {
      const parsed = typeof errorMessage === 'string' ? JSON.parse(errorMessage) : null;
      if (parsed?.error?.message) {
        errorMessage = parsed.error.message;
        if (parsed.error.code) status = Number(parsed.error.code);
      }
    } catch (_) {}

    if (!res.headersSent) {
      const errPayload = toGatewaySafeErrorPayload(status, errorMessage);
      return res.status(errPayload.httpStatus).json(errPayload.body);
    }
    if (!res.writableEnded && !res.destroyed) {
      try {
        res.write(`data: ${JSON.stringify({ error: { message: errorMessage, code: status } })}\n\n`);
        res.end();
      } catch {
        // Ignore write-after-close failures
      }
    }
  } finally {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
    }
    clearTimeout(timeoutHandle);
    res.off?.('close', onClientClose);
    req.off?.('aborted', onClientClose);
  }
}
