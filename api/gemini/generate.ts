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

const createGeminiClient = (apiKey?: string, timeoutMs: number = 45000) => {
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

export default async function geminiGenerateHandler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  const requestedTimeout = Number(req.body?.timeoutMs);
  const serverTimeoutMs =
    Number.isFinite(requestedTimeout) && requestedTimeout >= 10000
      ? Math.min(55000, Math.round(requestedTimeout))
      : 55000;
  const serverAbort = new AbortController();
  const timeoutHandle = setTimeout(() => {
    serverAbort.abort(new Error(`Server Request Timeout (${Math.round(serverTimeoutMs / 1000)}s)`));
  }, serverTimeoutMs);

  const onClientClose = () => {
    if (!res.writableFinished && !res.writableEnded) {
      serverAbort.abort(new Error('Client closed connection'));
    }
  };
  res.on?.('close', onClientClose);
  req.on?.('aborted', onClientClose);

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

    const sdkTimeoutMs = Math.max(10000, Math.min(45000, serverTimeoutMs));
    const ai = createGeminiClient(apiKey, sdkTimeoutMs);
    const targetModel = await resolveGeminiModelId(model, apiKey);
    console.log(`[server/api/gemini/generate] Trying model "${targetModel}" (requested: "${model || 'default'}")`);

    const configPayload: any = {
      abortSignal: serverAbort.signal,
    };
    if (systemInstruction) {
      configPayload.systemInstruction = systemInstruction;
    }
    if (jsonMode) {
      configPayload.responseMimeType = 'application/json';
    }
    if (temperature !== undefined) {
      configPayload.temperature = temperature;
    }
    if (maxTokens) {
      configPayload.maxOutputTokens = maxTokens;
    }
    if (config && typeof config === 'object') {
      Object.assign(configPayload, config);
    }

    const response = await ai.models.generateContent({
      model: targetModel,
      contents: contents || prompt,
      config: configPayload,
    });

    const parts: any[] = Array.isArray((response as any)?.candidates?.[0]?.content?.parts)
      ? (response as any).candidates[0].content.parts
      : [];
    const primaryParts = parts
      .filter((p) => p && typeof p.text === 'string' && !p.thought)
      .map((p) => p.text)
      .join('')
      .trim();
    const textOutput = primaryParts || (response?.text ?? '').trim();

    if (!textOutput) {
      console.warn(`[server/api/gemini/generate] Empty response from model "${targetModel}"`);
      const emptyPayload = toGatewaySafeErrorPayload(
        502,
        `Model "${targetModel}" returned an empty response.`
      );
      return res.status(emptyPayload.httpStatus).json(emptyPayload.body);
    }

    console.log(`[server/api/gemini/generate] Success with model "${targetModel}"`);
    return res.status(200).json({
      status: 'success',
      text: textOutput,
      model: targetModel,
    });
  } catch (error: any) {
    let errorMessage = error?.message || 'An error occurred while processing the AI request.';
    const abortReason = String(
      (serverAbort.signal as any).reason?.message || (serverAbort.signal as any).reason || ''
    );
    const isClientClosedAbort =
      serverAbort.signal.aborted && abortReason.toLowerCase().includes('client closed');
    const isAbortError =
      error?.name === 'AbortError' ||
      errorMessage.toLowerCase().includes('operation was aborted');

    if (!isClientClosedAbort) {
      console.error('[server/api/gemini/generate] Error:', error);
    }

    let status = Number(error?.status) || 500;
    if (isClientClosedAbort) {
      status = 499;
      errorMessage = 'Client closed connection before AI response completed.';
    } else if (serverAbort.signal.aborted || isAbortError) {
      status = 504;
      if (!errorMessage.toLowerCase().includes('timeout')) {
        errorMessage = abortReason || 'Server Request Timeout (55s)';
      }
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
  } finally {
    clearTimeout(timeoutHandle);
    res.off?.('close', onClientClose);
    req.off?.('aborted', onClientClose);
  }
}
