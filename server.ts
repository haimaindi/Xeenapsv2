import express from 'express';
import http from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import type { LiveServerMessage } from '@google/genai';

const lazyHandler = (loader: () => Promise<{ default: (req: any, res: any) => any }>) => {
  let cached: ((req: any, res: any) => any) | null = null;
  return async (req: express.Request, res: express.Response) => {
    if (!cached) {
      const mod = await loader();
      cached = mod.default;
    }
    return cached(req, res);
  };
};

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

/**
 * Shared Server-Side GoogleGenAI Client
 * Standardized with User-Agent header for telemetry
 */
export const getGeminiClient = async (
  apiKey?: string,
  timeoutMs: number = 45000,
  retryAttempts: number = 2,
  apiVersion: string = 'v1beta'
) => {
  const isPlaceholderKey = (val?: string): boolean => {
    const k = (val || '').trim();
    if (!k || k.length < 12) return true;
    if (/^[A-Z0-9_]+_KEY$/.test(k) || /[_-]api[_-]?key$/i.test(k)) return true;
    return /(^|[_-])your([_-]|$)/i.test(k) || /(placeholder|changeme|replace[_-]?me|insert[_-]?your)/i.test(k.toLowerCase());
  };
  const key =
    [apiKey, process.env.GEMINI_API_KEY, process.env.VITE_GEMINI_API_KEY]
      .map((v) => (v || '').trim())
      .find((v) => v && !isPlaceholderKey(v)) || '';
  if (!key) {
    throw new Error('Server API key is not configured. Please check Settings > Secrets.');
  }
  const { GoogleGenAI } = await import('@google/genai');
  return new GoogleGenAI({
    apiKey: key,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      timeout: timeoutMs,
      retryOptions: {
        attempts: Math.max(1, retryAttempts),
        initialDelay: 0.5,
        maxDelay: 1.5,
      },
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
};

/**
 * Prevent reverse proxies / preview gateways from intercepting HTTP 502/503/504
 * and replacing JSON error details with an HTML splash/gateway page (HTTP 200).
 * Upstream 5xx statuses are delivered as HTTP 422 JSON with `upstreamStatus` preserved.
 */
const toGatewaySafeErrorPayload = (rawStatus: number, message: string, extra?: Record<string, any>) => {
  const numeric = Number(rawStatus);
  const upstreamStatus = Number.isFinite(numeric) && numeric >= 400 && numeric <= 599 ? numeric : 500;
  const httpStatus = upstreamStatus >= 500 ? 422 : upstreamStatus;
  return {
    httpStatus,
    body: {
      status: 'error',
      upstreamStatus,
      message,
      ...(extra || {}),
    },
  };
};

// ==========================================
// 0-2. Mount Unified /api/gemini/* Handlers (Dev & Prod)
// ==========================================
app.all('/api/gemini/models', lazyHandler(() => import('./api/gemini/models')));
app.all('/api/gemini/generate', lazyHandler(() => import('./api/gemini/generate')));
app.all('/api/gemini/stream', lazyHandler(() => import('./api/gemini/stream')));

// ==========================================
// 3. POST /api/gemini/generate-image & /api/generate-image (Gemini Imagen)
// ==========================================
app.all(['/api/gemini/generate-image', '/api/generate-image'], async (req, res) => {
  try {
    const { prompt, aspectRatio = '1:1', model, apiKey } = req.body || {};

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ status: 'error', message: 'Prompt parameter is required.' });
    }

    const ai = await getGeminiClient(apiKey);
    const targetModel = model?.trim() || 'gemini-3.1-flash-lite-image';

    const response = await ai.models.generateContent({
      model: targetModel,
      contents: {
        parts: [{ text: prompt.trim() }],
      },
      config: {
        imageConfig: {
          aspectRatio: aspectRatio as any,
        },
      },
    });

    const candidate = response.candidates?.[0];
    let rawImageUrl = '';

    if (candidate?.content?.parts) {
      for (const part of candidate.content.parts) {
        if (part.inlineData?.data) {
          const mime = part.inlineData.mimeType || 'image/jpeg';
          rawImageUrl = `data:${mime};base64,${part.inlineData.data}`;
          break;
        }
      }
    }

    if (!rawImageUrl) {
      return res.status(500).json({
        status: 'error',
        message: 'Image generation model did not return image data.',
      });
    }

    return res.json({
      status: 'success',
      imageUrl: rawImageUrl,
      provider: 'gemini',
      model: targetModel,
      aspectRatio,
    });
  } catch (error: any) {
    console.error('[server/api/gemini/generate-image] Error:', error);
    let errorMessage = error?.message || 'Failed to generate image on server.';
    let status = error?.status || 500;
    try {
      const parsed = typeof errorMessage === 'string' ? JSON.parse(errorMessage) : null;
      if (parsed?.error?.message) {
        errorMessage = parsed.error.message;
        if (parsed.error.code) status = parsed.error.code;
      }
    } catch (_) {}

    return res.status(status).json({
      status: 'error',
      message: errorMessage,
    });
  }
});

// ==========================================
// 3A. Z.AI / GLM-4.7-Flash Proxy with Strict Concurrency = 1 Queue
// ==========================================
let glmQueueTail: Promise<void> = Promise.resolve();
let glmQueuedCount = 0;
let glmActiveInFlight = 0;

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

app.get('/api/glm/queue-status', (_req, res) => {
  return res.json({
    status: 'success',
    active: glmActiveInFlight,
    queued: glmQueuedCount,
    concurrencyLimit: 1,
  });
});

app.all('/api/glm/generate', async (req, res) => {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method Not Allowed' });
  }

  const serverAbort = new AbortController();
  const serverTimeoutMs = 75000;
  const timeoutHandle = setTimeout(() => {
    serverAbort.abort(new Error(`GLM Server Timeout (${serverTimeoutMs / 1000}s)`));
  }, serverTimeoutMs);

  const onClientClose = () => {
    if (!res.writableFinished) {
      serverAbort.abort(new Error('Client closed connection'));
    }
  };
  res.on('close', onClientClose);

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
    clearTimeout(timeoutHandle);
    res.off('close', onClientClose);
    return res.status(400).json({ status: 'error', message: 'Parameter prompt is required.' });
  }

  const resolvedKey = typeof apiKey === 'string' ? apiKey.trim() : '';

  if (!resolvedKey) {
    clearTimeout(timeoutHandle);
    res.off('close', onClientClose);
    return res.status(401).json({
      status: 'error',
      message: 'Active API Key is missing. Please register a key in Settings (API Key Manager).',
    });
  }

  const rawModel = (typeof model === 'string' && model.trim()) ? model.trim() : 'glm-4.7-flash';
  const targetModel = rawModel.toLowerCase();
  const endpoints = resolveGlmChatEndpoints(typeof baseUrl === 'string' ? baseUrl : undefined);
  const enqueuedAt = Date.now();
  const queueAhead = glmActiveInFlight + glmQueuedCount;
  glmQueuedCount += 1;

  const runTask = async () => {
    glmQueuedCount = Math.max(0, glmQueuedCount - 1);
    const queueWaitMs = Date.now() - enqueuedAt;

    if (serverAbort.signal.aborted) {
      return;
    }

    glmActiveInFlight += 1;
    console.log(`[GLM Proxy] Processing request: model="${targetModel}", keyPrefix="${resolvedKey.slice(0, 8)}...", queueAhead=${queueAhead}`);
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

        console.log(`[GLM Proxy] Attempting endpoint: ${endpointUrl} (model: ${targetModel})`);
        const upstreamRes = await fetch(endpointUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resolvedKey}`,
          },
          body: JSON.stringify(payload),
          signal: serverAbort.signal,
        });

        console.log(`[GLM Proxy] Upstream response from ${endpointUrl}: HTTP ${upstreamRes.status} (ok: ${upstreamRes.ok})`);

        if (!upstreamRes.ok) {
          const errorBody = await upstreamRes.json().catch(() => ({}));
          console.warn(`[GLM Proxy] Upstream error from ${endpointUrl}:`, errorBody);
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

        // Adaptive HTTP 400 fallback for models rejecting response_format or thinking config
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

        // If international z.ai returned 401 auth error, allow trying mainland open.bigmodel.cn once
        const isAuthFailure = result.status === 401 || result.status === 403;
        if (!isAuthFailure || epIdx >= endpoints.length - 1 || serverAbort.signal.aborted) {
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

        if (!res.headersSent) {
          return res.status(status).json({
            status: 'error',
            message: formattedMsg,
            endpoint: usedEndpoint,
            queueAhead,
            queueWaitMs,
          });
        }
        return;
      }

      const messageObj = lastResult.data?.choices?.[0]?.message;
      const textOutput = typeof messageObj?.content === 'string' ? messageObj.content.trim() : '';

      if (!textOutput) {
        if (!res.headersSent) {
          const emptyPayload = toGatewaySafeErrorPayload(
            502,
            `Model "${targetModel}" returned an empty response.`
          );
          return res.status(emptyPayload.httpStatus).json(emptyPayload.body);
        }
        return;
      }

      if (!res.headersSent) {
        console.log(`[GLM Proxy] Success from ${usedEndpoint} (model: ${targetModel}, length: ${textOutput.length} chars)`);
        return res.json({
          status: 'success',
          text: textOutput,
          model: targetModel,
          endpoint: usedEndpoint,
          queueAhead,
          queueWaitMs,
        });
      }
    } catch (error: any) {
      console.error('[server/api/glm/generate] Error:', error);
      let errorMessage = error?.message || 'An error occurred while processing the AI request.';
      const status = serverAbort.signal.aborted ? 504 : (error?.status || 500);
      if (serverAbort.signal.aborted && !errorMessage.toLowerCase().includes('timeout')) {
        errorMessage = 'Server Request Timeout';
      }
      if (!res.headersSent) {
        const errPayload = toGatewaySafeErrorPayload(status, errorMessage, {
          queueAhead,
          queueWaitMs: Date.now() - enqueuedAt,
        });
        return res.status(errPayload.httpStatus).json(errPayload.body);
      }
    } finally {
      glmActiveInFlight = Math.max(0, glmActiveInFlight - 1);
    }
  };

  // Serialize execution onto global GLM queue (Concurrency = 1)
  const queuedPromise = glmQueueTail.then(runTask, runTask);
  glmQueueTail = queuedPromise.then(() => undefined, () => undefined);

  try {
    await queuedPromise;
  } finally {
    clearTimeout(timeoutHandle);
    res.off('close', onClientClose);
  }
});


// ==========================================
// 3B. Mount Unified /api/* Serverless Handlers (Dev & Prod)
// ==========================================
app.all('/api/fetch-public-doc', lazyHandler(() => import('./api/fetch-public-doc')));
app.all('/api/search-video', lazyHandler(() => import('./api/search-video')));
app.all('/api/search-image', lazyHandler(() => import('./api/search-image')));
app.all('/api/download-image', lazyHandler(() => import('./api/download-image')));
app.all('/api/generate-podcast', lazyHandler(() => import('./api/generate-podcast')));
app.all('/api/cron-ping', lazyHandler(() => import('./api/cron-ping')));
app.all('/api/db-sync', lazyHandler(() => import('./api/db-sync')));
app.all('/api/auth/session', lazyHandler(() => import('./api/auth/session')));
app.all('/api/db-config', lazyHandler(() => import('./api/db-config')));
app.all('/api/db-migrate', lazyHandler(() => import('./api/db-migrate')));
app.all('/api/neon/query', lazyHandler(() => import('./api/neon/query')));
app.get(['/sw.js', '/registerSW.js'], (req, res, next) => {
  const fileName = req.path.replace(/^\//, '');
  const candidates = [
    path.resolve(__dirname, 'dist', fileName),
    path.resolve(__dirname, 'public', fileName),
  ];
  for (const cand of candidates) {
    if (fs.existsSync(cand)) {
      res.setHeader('Content-Type', 'application/javascript');
      res.setHeader('Service-Worker-Allowed', '/');
      return res.sendFile(cand);
    }
  }
  next();
});

app.all('/api/push-subscribe', lazyHandler(() => import('./api/push-subscribe')));
app.all('/api/push-dispatch', lazyHandler(() => import('./api/push-dispatch')));
app.all('/api/audio/validate', lazyHandler(() => import('./api/audio-validate')));
app.all('/api/gemini/tts', lazyHandler(() => import('./api/gemini-tts')));
app.all('/api/tts/piper', lazyHandler(() => import('./api/tts-piper')));

// ==========================================
// 4. HTTP & WebSocket Server Setup (Gemini Live API)
// ==========================================
const server = http.createServer(app);
server.requestTimeout = 120000;
server.headersTimeout = 65000;
const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (request, socket, head) => {
  const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
  if (url.pathname === '/api/gemini/live' || url.pathname === '/live') {
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  }
});

wss.on('connection', async (clientWs: WebSocket, request) => {
  let session: any = null;
  try {
    const url = new URL(request.url || '', `http://${request.headers.host || 'localhost'}`);
    const apiKeyParam = url.searchParams.get('apiKey');
    const [{ Modality }, ai] = await Promise.all([
      import('@google/genai'),
      getGeminiClient(apiKeyParam || undefined),
    ]);

    session = await ai.live.connect({
      model: 'gemini-3.8-live',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Zephyr' } },
        },
        systemInstruction: 'Anda adalah Asisten Riset Cerdas interaktif di Xeenaps PKM. Jawab secara ringkas, jelas, dan akademis.',
      },
      callbacks: {
        onmessage: (message: LiveServerMessage) => {
          for (const part of message.serverContent?.modelTurn?.parts ?? []) {
            if (part.inlineData?.data && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ audio: part.inlineData.data }));
            }
            if (part.text && clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ text: part.text }));
            }
          }
          if (message.serverContent?.interrupted && clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ interrupted: true }));
          }
        },
        onerror: (error) => {
          console.error('[Gemini Live WS Server Error]:', error);
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(JSON.stringify({ error: error?.message || 'Live AI session error' }));
          }
        },
        onclose: () => {
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.close();
          }
        },
      },
    });

    clientWs.on('message', (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        if (parsed.audio) {
          session.sendRealtimeInput({
            audio: { data: parsed.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (parsed.text) {
          session.sendRealtimeInput({
            text: parsed.text,
          });
        } else if (parsed.video) {
          session.sendRealtimeInput({
            video: { data: parsed.video, mimeType: parsed.mimeType || 'image/jpeg' },
          });
        }
      } catch (e: any) {
        console.warn('[Gemini Live WS incoming message error]:', e?.message);
      }
    });

    clientWs.on('close', () => {
      try {
        session?.close();
      } catch (_) {}
    });
  } catch (err: any) {
    console.error('[Gemini Live Session Connect Error]:', err);
    if (clientWs.readyState === WebSocket.OPEN) {
      clientWs.send(JSON.stringify({ error: err?.message || 'Failed to connect to Live AI session.' }));
      clientWs.close();
    }
  }
});

// ==========================================
// 5. Mount Dev Vite or Static Prod
// ==========================================
const isProd = process.env.NODE_ENV === 'production';

const resolvePort = (): number => {
  const portFlagIdx = process.argv.indexOf('--port');
  if (portFlagIdx !== -1 && process.argv[portFlagIdx + 1]) {
    const cliPort = Number(process.argv[portFlagIdx + 1]);
    if (Number.isFinite(cliPort) && cliPort > 0) return cliPort;
  }
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  const fallbackPort = Number.isFinite(defaultAppPort) && defaultAppPort > 0 ? defaultAppPort : 3000;
  if (!isProd) {
    return fallbackPort;
  }
  const envPort = Number(process.env.PORT);
  if (
    Number.isFinite(envPort) &&
    envPort > 0 &&
    String(envPort) !== String(process.env.NGINX_PORT || '')
  ) {
    return envPort;
  }
  return fallbackPort;
};

const PORT = resolvePort();

process.on('uncaughtException', (err) => {
  console.error('[Xeenaps Server] Uncaught exception:', err);
});

process.on('unhandledRejection', (reason) => {
  console.error('[Xeenaps Server] Unhandled rejection:', reason);
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', mode: isProd ? 'production' : 'development' });
});

async function startServer() {
  let viteServer: any = null;

  if (!isProd) {
    const viteReadyPromise = (async () => {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
        },
        appType: 'spa',
      });
      viteServer = vite;
      return vite;
    })();

    viteReadyPromise.catch((err) => {
      console.error('[Xeenaps Server] Vite initialization failure:', err);
    });

    app.use(async (req, res, next) => {
      try {
        const vite = await viteReadyPromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.on('error', (err: any) => {
    console.error('[Xeenaps Server] HTTP server error:', err);
    if (err?.code === 'EADDRINUSE') {
      process.exit(1);
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Xeenaps Server] Server running on http://0.0.0.0:${PORT} (mode: ${isProd ? 'production' : 'development'})`);
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceExitTimer = setTimeout(() => process.exit(0), 1500);
    forceExitTimer.unref();
    try {
      await viteServer?.close?.();
    } catch (_) {}
    try {
      server.closeAllConnections?.();
      server.close(() => process.exit(0));
    } catch (_) {
      process.exit(0);
    }
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('[Xeenaps Server] Startup failure:', err);
  process.exit(1);
});
