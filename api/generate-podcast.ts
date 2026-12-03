/**
 * VERCEL SERVERLESS FUNCTION: /api/generate-podcast
 * Generates natural-sounding audio briefing from dialogue turns.
 * Primary: Microsoft Edge Neural TTS via edge-tts-ts.
 * Automatic Fallback: Chunked Google Speech Synthesis MP3 stream when Edge WS returns 403/unavailable.
 * Outputs a single combined audio/mpeg MP3 buffer.
 */
import { Communicate } from 'edge-tts-ts';

const LANGUAGE_TO_TL_MAP: Record<string, string> = {
  indonesian: 'id',
  indonesia: 'id',
  id: 'id',
  english: 'en',
  en: 'en',
  japanese: 'ja',
  ja: 'ja',
  french: 'fr',
  fr: 'fr',
  german: 'de',
  de: 'de',
  spanish: 'es',
  es: 'es',
  arabic: 'ar',
  ar: 'ar',
};

const inferTlCode = (language?: string, voiceId?: string): string => {
  const normLang = String(language || '').trim().toLowerCase();
  if (normLang && LANGUAGE_TO_TL_MAP[normLang]) {
    return LANGUAGE_TO_TL_MAP[normLang];
  }
  const v = String(voiceId || '').trim().toLowerCase();
  const prefix = v.split('-')[0];
  if (prefix && LANGUAGE_TO_TL_MAP[prefix]) {
    return LANGUAGE_TO_TL_MAP[prefix];
  }
  return 'en';
};

const sanitizeSpeechText = (raw: string): string => {
  return String(raw || '')
    .replace(/[*_`#<>]/g, ' ')
    .replace(/\[[^\]]{1,24}\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const splitIntoShortSpeechChunks = (text: string, maxLen: number = 175): string[] => {
  const clean = sanitizeSpeechText(text);
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const chunks: string[] = [];
  const sentences = clean.split(/(?<=[.!?。！？])\s+/);
  let current = '';

  const pushWordSplit = (longStr: string) => {
    const words = longStr.split(/\s+/);
    let buf = '';
    for (const w of words) {
      if (!w) continue;
      if (w.length > maxLen) {
        if (buf) {
          chunks.push(buf);
          buf = '';
        }
        for (let i = 0; i < w.length; i += maxLen) {
          chunks.push(w.slice(i, i + maxLen));
        }
        continue;
      }
      const next = buf ? `${buf} ${w}` : w;
      if (next.length > maxLen) {
        if (buf) chunks.push(buf);
        buf = w;
      } else {
        buf = next;
      }
    }
    if (buf) chunks.push(buf);
  };

  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;
    if (s.length > maxLen) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      // Try splitting on clauses first
      const clauses = s.split(/(?<=[,;:])\s+/);
      let clauseBuf = '';
      for (const cl of clauses) {
        if (cl.length > maxLen) {
          if (clauseBuf) {
            chunks.push(clauseBuf);
            clauseBuf = '';
          }
          pushWordSplit(cl);
        } else {
          const next = clauseBuf ? `${clauseBuf} ${cl}` : cl;
          if (next.length > maxLen) {
            if (clauseBuf) chunks.push(clauseBuf);
            clauseBuf = cl;
          } else {
            clauseBuf = next;
          }
        }
      }
      if (clauseBuf) chunks.push(clauseBuf);
      continue;
    }

    const candidate = current ? `${current} ${s}` : s;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current);
      current = s;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);

  return chunks;
};

const synthesizeEdgeTurn = async (text: string, voiceId: string): Promise<Buffer> => {
  const communicate = new Communicate(text, { voice: voiceId });
  const chunks: Buffer[] = [];
  const streamPromise = (async () => {
    for await (const chunk of communicate.stream()) {
      if (chunk.type === 'audio' && chunk.data) {
        chunks.push(Buffer.from(chunk.data));
      }
    }
  })();

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Edge TTS turn timed out')), 15000)
  );

  await Promise.race([streamPromise, timeoutPromise]);
  if (chunks.length === 0) {
    throw new Error('Edge TTS returned empty audio stream.');
  }
  return Buffer.concat(chunks);
};

const synthesizeGoogleTtsChunk = async (
  chunkText: string,
  tl: string,
  abortSignal?: AbortSignal
): Promise<Buffer> => {
  const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(
    chunkText
  )}&tl=${encodeURIComponent(tl)}&client=tw-ob`;

  let lastErr: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (abortSignal?.aborted) {
      throw abortSignal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('Google TTS chunk timeout')), 12000);
    const onAbort = () => ctrl.abort(abortSignal?.reason);
    abortSignal?.addEventListener('abort', onAbort, { once: true });

    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0',
          'Accept': 'audio/mpeg, audio/*;q=0.9, */*;q=0.8',
        },
        signal: ctrl.signal,
      });

      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const arr = await resp.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 128) {
        throw new Error('Empty audio chunk');
      }
      return buf;
    } catch (err) {
      lastErr = err;
    } finally {
      clearTimeout(timer);
      abortSignal?.removeEventListener('abort', onAbort);
    }
  }
  throw lastErr || new Error('Failed to synthesize chunk via Google TTS.');
};

const synthesizeViaChunkedGoogleTts = async (
  dialogue: Array<{ text: string; voice?: string }>,
  language?: string,
  abortSignal?: AbortSignal
): Promise<Buffer> => {
  const chunkJobs: Array<{ text: string; tl: string }> = [];
  for (const turn of dialogue) {
    const clean = sanitizeSpeechText(turn?.text || '');
    if (!clean) continue;
    const tl = inferTlCode(language, turn?.voice);
    const parts = splitIntoShortSpeechChunks(clean, 175);
    for (const part of parts) {
      chunkJobs.push({ text: part, tl });
    }
  }

  if (chunkJobs.length === 0) {
    throw new Error('No speakable text chunks found.');
  }

  const results: Buffer[] = new Array(chunkJobs.length);
  const CONCURRENCY = 4;

  for (let i = 0; i < chunkJobs.length; i += CONCURRENCY) {
    if (abortSignal?.aborted) {
      throw abortSignal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const batch = chunkJobs.slice(i, i + CONCURRENCY);
    const bufs = await Promise.all(
      batch.map((job) => synthesizeGoogleTtsChunk(job.text, job.tl, abortSignal))
    );
    bufs.forEach((b, offset) => {
      results[i + offset] = b;
    });
  }

  return Buffer.concat(results);
};

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method not allowed' });
  }

  const abortCtrl = new AbortController();
  const onClose = () => {
    if (!res.writableFinished && !res.writableEnded) {
      abortCtrl.abort(new Error('Client disconnected'));
    }
  };
  res.on('close', onClose);
  req.on('aborted', onClose);

  try {
    const rawDialogue = req.body?.dialogue;
    const language = req.body?.language;
    if (!rawDialogue || !Array.isArray(rawDialogue) || rawDialogue.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Missing or empty dialogue array' });
    }

    const dialogue = rawDialogue
      .map((t: any) => ({
        text: sanitizeSpeechText(t?.text || ''),
        voice: String(t?.voice || '').trim() || undefined,
      }))
      .filter((t: any) => Boolean(t.text));

    if (dialogue.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Dialogue contains no speakable text' });
    }

    const audioBuffers: Buffer[] = [];
    let edgeFailed = false;

    for (const turn of dialogue) {
      if (abortCtrl.signal.aborted) {
        throw abortCtrl.signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      const voiceId = turn.voice || (inferTlCode(language) === 'id' ? 'id-ID-GadisNeural' : 'en-US-JennyNeural');
      try {
        const buf = await synthesizeEdgeTurn(turn.text, voiceId);
        audioBuffers.push(buf);
      } catch (edgeErr: any) {
        console.warn('[generate-podcast] Edge TTS unavailable, switching to fallback stream:', edgeErr?.message || edgeErr);
        edgeFailed = true;
        break;
      }
    }

    let combinedAudio: Buffer;
    let engineUsed = 'edge-tts';

    if (edgeFailed || audioBuffers.length === 0) {
      combinedAudio = await synthesizeViaChunkedGoogleTts(dialogue, language, abortCtrl.signal);
      engineUsed = 'google-tts';
    } else {
      combinedAudio = Buffer.concat(audioBuffers);
    }

    if (!combinedAudio || combinedAudio.length === 0) {
      return res.status(500).json({
        status: 'error',
        message: 'Failed to synthesize speech for dialogue turns',
      });
    }

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', combinedAudio.length);
    res.setHeader('X-TTS-Engine', engineUsed);
    return res.status(200).send(combinedAudio);
  } catch (error: any) {
    console.error('[Podcast Gen Error]:', error);
    if (!res.headersSent) {
      return res.status(500).json({
        status: 'error',
        message: error?.message || 'Failed to synthesize audio stream.',
      });
    }
  } finally {
    res.off('close', onClose);
    req.off('aborted', onClose);
  }
}
