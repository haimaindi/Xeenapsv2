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

const createGeminiClient = (apiKey?: string, timeoutMs: number = 12000) => {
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

export default async function geminiModelsHandler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  try {
    const { apiKey } = req.body || {};
    const ai = createGeminiClient(apiKey, 12000);
    const pager = await ai.models.list({ config: { pageSize: 100 } });
    const models: Array<{
      id: string;
      displayName?: string;
      supportedActions?: string[];
      inputTokenLimit?: number;
      outputTokenLimit?: number;
    }> = [];

    for await (const m of pager) {
      const rawName = String(m?.name || '').trim();
      const id = rawName.replace(/^models\//i, '');
      if (!id) continue;
      models.push({
        id,
        displayName: m?.displayName,
        supportedActions: m?.supportedActions || (m as any)?.supportedGenerationMethods,
        inputTokenLimit: m?.inputTokenLimit,
        outputTokenLimit: m?.outputTokenLimit,
      });
      if (models.length >= 400) break;
    }

    return res.status(200).json({
      status: 'success',
      models,
    });
  } catch (error: any) {
    console.error('[server/api/gemini/models] Error:', error);
    let errMsg = error?.message || 'Failed to retrieve model catalog.';
    let status = Number(error?.status) || 500;
    try {
      const parsed = typeof errMsg === 'string' ? JSON.parse(errMsg) : null;
      if (parsed?.error?.message) {
        errMsg = parsed.error.message;
        if (parsed.error.code) status = Number(parsed.error.code);
      }
    } catch (_) {}

    const errPayload = toGatewaySafeErrorPayload(status, errMsg);
    return res.status(errPayload.httpStatus).json(errPayload.body);
  }
}
