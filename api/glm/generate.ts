/**
 * VERCEL SERVERLESS FUNCTION: /api/glm/generate
 * Mirrors server.ts GLM proxy for Vercel production deployments so Z.AI / BigModel requests
 * execute cleanly without 404/HTML SPA fallback.
 */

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

const resolveGlmChatEndpoints = (customBaseUrl?: string): string[] => {
  const raw = (customBaseUrl || '').trim();
  const formatEndpoint = (base: string) => {
    const cleaned = base.replace(/\/+$/, '');
    return cleaned.endsWith('/chat/completions') ? cleaned : `${cleaned}/chat/completions`;
  };
  if (raw) {
    return [formatEndpoint(raw)];
  }
  return [
    'https://api.z.ai/api/paas/v4/chat/completions',
    'https://open.bigmodel.cn/api/paas/v4/chat/completions',
  ];
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  const {
    prompt,
    model,
    systemInstruction,
    jsonMode,
    temperature,
    maxTokens,
    apiKey,
    baseUrl,
  } = req.body || {};

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({ status: 'error', message: 'Parameter prompt is required.' });
  }

  const envKey =
    process.env.ZAI_API_KEY ||
    process.env.GLM_API_KEY ||
    process.env.ZHIPU_API_KEY ||
    '';
  const resolvedKey = (typeof apiKey === 'string' ? apiKey.trim() : '') || envKey.trim();

  if (!resolvedKey) {
    return res.status(401).json({
      status: 'error',
      message: 'Active API Key is missing. Please register a key in Settings (API Key Manager).',
    });
  }

  const rawModel = typeof model === 'string' && model.trim() ? model.trim() : 'glm-4.7-flash';
  const targetModel = rawModel.toLowerCase();
  const endpoints = resolveGlmChatEndpoints(typeof baseUrl === 'string' ? baseUrl : undefined);
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => {
    controller.abort(new Error('GLM Server Timeout'));
  }, 55000);

  try {
    const executeEndpoint = async (
      endpointUrl: string,
      useStrictJson: boolean,
      disableThinking: boolean
    ): Promise<{ ok: boolean; status: number; statusText: string; data?: any; errorBody?: any }> => {
      const messages: Array<{ role: string; content: string }> = [];
      if (systemInstruction) {
        messages.push({
          role: 'system',
          content: useStrictJson
            ? String(systemInstruction)
            : jsonMode
            ? `${String(systemInstruction)}\n\nIMPORTANT: Output ONLY a valid raw JSON object. Do not wrap in markdown code blocks or add commentary.`
            : String(systemInstruction),
        });
      } else if (!useStrictJson && jsonMode) {
        messages.push({
          role: 'system',
          content: 'Output ONLY a valid raw JSON object. Do not wrap in markdown code blocks or add commentary.',
        });
      }

      messages.push({ role: 'user', content: prompt });

      const payload: any = {
        model: targetModel,
        messages,
        temperature: temperature !== undefined ? temperature : 0.2,
        max_tokens: maxTokens || 8192,
      };

      if (useStrictJson && jsonMode) {
        payload.response_format = { type: 'json_object' };
      }
      if (disableThinking) {
        payload.thinking = { type: 'disabled' };
      }

      const upstreamRes = await fetch(endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${resolvedKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (!upstreamRes.ok) {
        const errorBody = await upstreamRes.json().catch(() => ({}));
        return {
          ok: false,
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          errorBody,
        };
      }

      const data = await upstreamRes.json();
      return {
        ok: true,
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        data,
      };
    };

    let lastResult: { ok: boolean; status: number; statusText: string; data?: any; errorBody?: any } | null = null;
    let usedEndpoint = endpoints[0];

    for (let epIdx = 0; epIdx < endpoints.length; epIdx++) {
      usedEndpoint = endpoints[epIdx];
      let strictJson = Boolean(jsonMode);
      let disableThinking = Boolean(jsonMode);

      let result = await executeEndpoint(usedEndpoint, strictJson, disableThinking);

      if (!result.ok && result.status === 400) {
        const errMsg = String(result.errorBody?.error?.message || result.errorBody?.msg || '').toLowerCase();
        if (errMsg.includes('thinking') || errMsg.includes('response_format') || errMsg.includes('json') || errMsg.includes('invalid')) {
          if (disableThinking) {
            disableThinking = false;
            result = await executeEndpoint(usedEndpoint, strictJson, false);
          }
          if (!result.ok && result.status === 400 && strictJson) {
            strictJson = false;
            result = await executeEndpoint(usedEndpoint, false, false);
          }
        }
      }

      lastResult = result;
      if (result.ok) break;

      const isAuthFailure = result.status === 401 || result.status === 403;
      if (!isAuthFailure || epIdx >= endpoints.length - 1 || controller.signal.aborted) {
        break;
      }
    }

    if (!lastResult || !lastResult.ok) {
      const status = lastResult?.status || 502;
      const rawErrMsg =
        lastResult?.errorBody?.error?.message ||
        lastResult?.errorBody?.msg ||
        lastResult?.errorBody?.message ||
        lastResult?.statusText ||
        'GLM upstream error';
      const businessCode = lastResult?.errorBody?.error?.code || lastResult?.errorBody?.code;
      const formattedMsg = businessCode ? `[${businessCode}] ${rawErrMsg}` : rawErrMsg;
      const errPayload = toGatewaySafeErrorPayload(status, formattedMsg);
      return res.status(errPayload.httpStatus).json(errPayload.body);
    }

    const messageObj = lastResult.data?.choices?.[0]?.message;
    const textOutput = typeof messageObj?.content === 'string' ? messageObj.content.trim() : '';

    if (!textOutput) {
      const emptyPayload = toGatewaySafeErrorPayload(502, `Model "${targetModel}" returned an empty response.`);
      return res.status(emptyPayload.httpStatus).json(emptyPayload.body);
    }

    return res.status(200).json({
      status: 'success',
      text: textOutput,
      model: targetModel,
      endpoint: usedEndpoint,
    });
  } catch (error: any) {
    const status = controller.signal.aborted ? 504 : error?.status || 500;
    const msg = controller.signal.aborted
      ? 'Server Request Timeout'
      : error?.message || 'An error occurred while processing the AI request.';
    const errPayload = toGatewaySafeErrorPayload(status, msg);
    return res.status(errPayload.httpStatus).json(errPayload.body);
  } finally {
    clearTimeout(timeoutHandle);
  }
}
