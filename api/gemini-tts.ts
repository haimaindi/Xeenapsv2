import { GoogleGenAI } from '@google/genai';

const GEMINI_PREBUILT_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;

interface TtsTurnInput {
  speaker: string;
  text: string;
  voiceName?: string;
}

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

const createGeminiTtsClient = (apiKey?: string, timeoutMs: number = 85000) => {
  const resolvedKey = pickValidKey(apiKey, process.env.GEMINI_API_KEY, process.env.VITE_GEMINI_API_KEY);
  if (!resolvedKey) {
    throw new Error('Server AI key is not configured.');
  }
  return new GoogleGenAI({
    apiKey: resolvedKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: timeoutMs,
      retryOptions: { attempts: 1 },
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
};

const parseSampleRateFromMime = (mimeType?: string): number => {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d+)/i);
  const parsed = match ? Number(match[1]) : 24000;
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000 ? parsed : 24000;
};

const ensureWavBuffer = (buf: Buffer, mimeType?: string): Buffer => {
  if (!buf || buf.length === 0) return Buffer.alloc(0);
  if (
    buf.length >= 44 &&
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WAVE'
  ) {
    return buf;
  }

  const numChannels = 1;
  const sampleRate = parseSampleRateFromMime(mimeType);
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;

  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + buf.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // Linear PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(buf.length, 40);

  return Buffer.concat([header, buf]);
};

const extractAudioPayloadFromResponse = (
  response: any
): { buffer: Buffer; mimeType: string } | null => {
  const candidates = response?.candidates;
  if (!Array.isArray(candidates)) return null;
  for (const cand of candidates) {
    const parts = cand?.content?.parts;
    if (!Array.isArray(parts)) continue;
    for (const part of parts) {
      if (part?.inlineData?.data) {
        return {
          buffer: Buffer.from(String(part.inlineData.data), 'base64'),
          mimeType: String(part.inlineData.mimeType || 'audio/L16;codec=pcm;rate=24000'),
        };
      }
    }
  }
  return null;
};

const mergeConsecutiveSameSpeakerTurns = (turns: TtsTurnInput[]): TtsTurnInput[] => {
  const merged: TtsTurnInput[] = [];
  for (const turn of turns) {
    const cleanText = String(turn.text || '').trim();
    const cleanSpeaker = String(turn.speaker || 'Speaker 1').trim();
    if (!cleanText) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.speaker === cleanSpeaker) {
      prev.text = `${prev.text} ${cleanText}`.trim();
    } else {
      merged.push({ speaker: cleanSpeaker, text: cleanText, voiceName: turn.voiceName });
    }
  }
  return merged;
};

const buildSpeakerVoiceMap = (turns: TtsTurnInput[]): Record<string, string> => {
  const map: Record<string, string> = {};
  let idx = 0;
  for (const turn of turns) {
    if (!map[turn.speaker]) {
      const requested =
        turn.voiceName && GEMINI_PREBUILT_VOICES.includes(turn.voiceName as any)
          ? turn.voiceName
          : GEMINI_PREBUILT_VOICES[idx % GEMINI_PREBUILT_VOICES.length];
      map[turn.speaker] = requested;
      idx += 1;
    }
  }
  return map;
};

export default async function geminiTtsHandler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ status: 'error', message: 'Method not allowed.' });
  }

  const abortCtrl = new AbortController();
  const timeoutHandle = setTimeout(() => {
    abortCtrl.abort(new Error('TTS request timed out (90s).'));
  }, 90000);

  const onClose = () => {
    if (!res.writableFinished && !res.writableEnded) {
      abortCtrl.abort(new Error('Client closed connection.'));
    }
  };
  res.on('close', onClose);
  req.on('aborted', onClose);

  try {
    const {
      turns,
      model,
      apiKey,
      language,
      style,
    } = req.body || {};

    if (!Array.isArray(turns) || turns.length === 0) {
      return res.status(400).json({ status: 'error', message: 'Audio script turns are required.' });
    }

    const targetModel = String(model || '')
      .trim()
      .replace(/^models\//i, '');
    if (!targetModel) {
      return res.status(400).json({ status: 'error', message: 'TTS model parameter is required.' });
    }

    // Enforce clean speaker labels and at most 2 distinct speakers so synthesis succeeds in 1 API call -> 1 audio file
    let normalizedTurns = mergeConsecutiveSameSpeakerTurns(
      turns.map((t: any) => ({
        ...t,
        speaker: String(t?.speaker || 'Speaker 1')
          .replace(/[:\r\n]+/g, ' ')
          .trim() || 'Speaker 1',
        text: String(t?.text || '')
          .replace(/^(?:Host|Expert|Narrator|Speaker\s*\d+|Pembicara\s*\d+)\s*:\s*/i, '')
          .trim(),
      }))
    );
    if (normalizedTurns.length === 0) {
      return res.status(400).json({ status: 'error', message: 'No speakable text provided.' });
    }

    const distinctInitialSpeakers = Array.from(new Set(normalizedTurns.map((t) => t.speaker)));
    if (distinctInitialSpeakers.length > 2) {
      const primarySpeaker = distinctInitialSpeakers[0];
      const secondarySpeaker = distinctInitialSpeakers[1];
      normalizedTurns = mergeConsecutiveSameSpeakerTurns(
        normalizedTurns.map((t) => ({
          ...t,
          speaker: t.speaker === primarySpeaker ? primarySpeaker : secondarySpeaker,
        }))
      );
    }

    const voiceMap = buildSpeakerVoiceMap(normalizedTurns);
    const uniqueSpeakers = Object.keys(voiceMap);
    const ai = createGeminiTtsClient(apiKey, 85000);

    const targetLanguage = String(language || 'Indonesian').trim() || 'Indonesian';
    const targetStyle = String(style || 'Casual Chat').trim();
    const isGossipOrLively = /gossip|debate|banter|chat/i.test(targetStyle);
    const isIndonesian =
      /^indonesian$/i.test(targetLanguage) || /bahasa\s+indonesia/i.test(targetLanguage);
    const nativePronunciationCue = isIndonesian
      ? `Penutur asli Indonesia, pelafalan dan intonasi Bahasa Indonesia yang fasih dan alami tanpa logat bahasa Inggris; pembawaan ${
          isGossipOrLively ? 'ekspresif, hidup, dan akrab' : 'jelas dan memikat'
        } bergaya ${targetStyle}`
      : `Fluent native ${targetLanguage} speaker with authentic ${targetLanguage} pronunciation and natural ${
          isGossipOrLively ? 'expressive, animated' : 'clear, engaging'
        } intonation; style: ${targetStyle}`;

    const modelSupportsSpeechMetadata = !/^gemini-2\.5-/i.test(targetModel);

    const isSpeechMetadataRejection = (err: any): boolean => {
      const msg = String(err?.message || '').toLowerCase();
      return (
        Number(err?.status) === 400 &&
        (msg.includes('speech metadata') ||
          msg.includes('speechmetadata') ||
          msg.includes('speech_metadata'))
      );
    };

    const isMultiSpeakerRejection = (err: any): boolean => {
      const msg = String(err?.message || '').toLowerCase();
      return (
        Number(err?.status) === 400 &&
        (msg.includes('multispeaker') ||
          msg.includes('multi_speaker') ||
          msg.includes('multi-speaker') ||
          msg.includes('speakervoiceconfigs') ||
          msg.includes('speaker_voice_configs'))
      );
    };

    const runSingleSpeakerTts = async (textPayload: string, voiceName: string) => {
      const singleConfig = {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
        abortSignal: abortCtrl.signal,
      } as any;

      if (modelSupportsSpeechMetadata) {
        try {
          return await ai.models.generateContent({
            model: targetModel,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: textPayload,
                    speechMetadata: { style: nativePronunciationCue },
                  },
                ],
              },
            ],
            config: singleConfig,
          });
        } catch (err: any) {
          if (!isSpeechMetadataRejection(err)) throw err;
        }
      }

      return ai.models.generateContent({
        model: targetModel,
        contents: [{ role: 'user', parts: [{ text: textPayload }] }],
        config: singleConfig,
      });
    };

    let response: any;
    if (uniqueSpeakers.length <= 1) {
      const voiceName = voiceMap[uniqueSpeakers[0]] || 'Kore';
      const combinedText = normalizedTurns.map((t) => t.text).join('\n\n');
      response = await runSingleSpeakerTts(combinedText, voiceName);
    } else {
      const [s1, s2] = uniqueSpeakers;
      const speakerVoiceConfigPayload = {
        multiSpeakerVoiceConfig: {
          speakerVoiceConfigs: [
            { speaker: s1, voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceMap[s1] } } },
            { speaker: s2, voiceConfig: { prebuiltVoiceConfig: { voiceName: voiceMap[s2] } } },
          ],
        },
      };

      const runMultiSpeaker = async (partsPayload: any[]) =>
        ai.models.generateContent({
          model: targetModel,
          contents: [{ role: 'user', parts: partsPayload }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: speakerVoiceConfigPayload,
            abortSignal: abortCtrl.signal,
          } as any,
        });

      const runLegacyMultiSpeaker = async () => {
        const legacyHeader = isIndonesian
          ? `Bacakan dialog berikut dalam Bahasa Indonesia yang fasih dengan pelafalan asli Indonesia, tanpa membacakan nama pembicara "${s1}" atau "${s2}":`
          : `TTS the following conversation in fluent native ${targetLanguage} pronunciation without speaking speaker labels "${s1}" or "${s2}" aloud:`;
        const transcript = `${legacyHeader}\n${normalizedTurns
          .map((t) => `${t.speaker}: ${t.text}`)
          .join('\n')}`;
        try {
          return await runMultiSpeaker([{ text: transcript }]);
        } catch (legacyErr: any) {
          if (!isMultiSpeakerRejection(legacyErr)) throw legacyErr;
          const combinedFallbackText = normalizedTurns.map((t) => t.text).join('\n\n');
          return await runSingleSpeakerTts(combinedFallbackText, voiceMap[s1] || 'Kore');
        }
      };

      if (!modelSupportsSpeechMetadata) {
        response = await runLegacyMultiSpeaker();
      } else {
        // Gemini 3.8+ TTS: speechMetadata.speaker carries speaker identity, so "text" stays pure spoken prose (no "Host:"/"Expert:" spoken aloud!)
        const multiSpeakerParts = normalizedTurns.map((t) => ({
          text: t.text,
          speechMetadata: {
            speaker: t.speaker,
            style: nativePronunciationCue,
          },
        }));

        try {
          response = await runMultiSpeaker(multiSpeakerParts);
        } catch (multiErr: any) {
          if (isSpeechMetadataRejection(multiErr)) {
            response = await runLegacyMultiSpeaker();
          } else if (isMultiSpeakerRejection(multiErr)) {
            const combinedFallbackText = normalizedTurns.map((t) => t.text).join('\n\n');
            response = await runSingleSpeakerTts(combinedFallbackText, voiceMap[s1] || 'Kore');
          } else {
            throw multiErr;
          }
        }
      }
    }

    const payload = extractAudioPayloadFromResponse(response);
    if (!payload || payload.buffer.length === 0) {
      return res.status(422).json({
        status: 'error',
        upstreamStatus: 502,
        message: `TTS model "${targetModel}" returned empty audio data.`,
      });
    }

    const wavBuffer = ensureWavBuffer(payload.buffer, payload.mimeType);
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', wavBuffer.length);
    res.setHeader('X-TTS-Model', targetModel);
    return res.status(200).send(wavBuffer);
  } catch (error: any) {
    console.error(`[server/api/gemini/tts] Error (model=${req.body?.model || 'unknown'}):`, error);
    let errorMessage = error?.message || 'Gemini TTS synthesis failed.';
    let rawStatus = Number(error?.status) || 500;
    try {
      const parsed = typeof errorMessage === 'string' ? JSON.parse(errorMessage) : null;
      if (parsed?.error?.message) {
        errorMessage = parsed.error.message;
        if (parsed.error.code) rawStatus = Number(parsed.error.code);
      }
    } catch {}

    const httpStatus = rawStatus >= 500 ? 422 : rawStatus >= 400 ? rawStatus : 422;
    if (!res.headersSent) {
      return res.status(httpStatus).json({
        status: 'error',
        upstreamStatus: rawStatus,
        message: errorMessage,
      });
    }
  } finally {
    clearTimeout(timeoutHandle);
    res.off('close', onClose);
    req.off('aborted', onClose);
  }
}
