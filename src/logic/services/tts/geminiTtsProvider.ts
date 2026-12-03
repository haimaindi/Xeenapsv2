import { TtsProvider, TtsSynthesisRequest, TtsSynthesisResult } from './types';
import { getGeminiTtsModels } from '../aiModelConfigService';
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
  getModelHealthBonusMap,
} from '../aiKeyRosterService';
import {
  discoverGeminiTtsModels,
  isFreeTierZeroQuotaError,
  isGlobalModelUnavailableError,
  isHighDemandOrOverloadError,
  isPermanentAuthError,
  isProxyGenerationDisabledError,
  isProxyHtmlOrGatewayError,
  isRateLimitOrCapacityError,
  isValidTtsModelId,
  markGeminiClientProxyBlocked,
  resolveGeminiTtsModelId,
  shouldUseGeminiServerProxy,
} from '../aiModelDiscoveryService';
import { AudioScriptTurn } from '../../types/types';

const GEMINI_PREBUILT_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;
const TTS_ATTEMPT_TIMEOUT_MS = 65000;
const FREE_TIER_ZERO_COOLDOWN_MS = 6 * 60 * 60 * 1000;

const parseSampleRateFromMime = (mimeType?: string): number => {
  if (!mimeType) return 24000;
  const match = mimeType.match(/rate=(\d+)/i);
  const parsed = match ? Number(match[1]) : 24000;
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000 ? parsed : 24000;
};

const ensureWavBlobFromBytes = (bytes: Uint8Array, mimeType?: string): Blob => {
  const isRiffWave =
    bytes.length >= 44 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x41 && // A
    bytes[10] === 0x56 && // V
    bytes[11] === 0x45; // E

  if (isRiffWave) {
    return new Blob([bytes.buffer as ArrayBuffer], { type: 'audio/wav' });
  }

  const numChannels = 1;
  const sampleRate = parseSampleRateFromMime(mimeType);
  const bitsPerSample = 16;
  const blockAlign = numChannels * (bitsPerSample / 8);
  const byteRate = sampleRate * blockAlign;

  const wavBuffer = new ArrayBuffer(44 + bytes.length);
  const view = new DataView(wavBuffer);
  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + bytes.length, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, bytes.length, true);

  new Uint8Array(wavBuffer, 44).set(bytes);
  return new Blob([wavBuffer], { type: 'audio/wav' });
};

const base64ToUint8Array = (b64: string): Uint8Array => {
  const binaryStr = atob(b64);
  const len = binaryStr.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }
  return bytes;
};

const mergeAndClampTurnsForSingleCall = (turns: AudioScriptTurn[]): AudioScriptTurn[] => {
  const cleaned = turns
    .map((t) => ({
      speaker: String(t.speaker || 'Speaker 1').trim() || 'Speaker 1',
      text: String(t.text || '').trim(),
      voiceName: t.voiceName,
    }))
    .filter((t) => Boolean(t.text));

  if (cleaned.length === 0) return [];

  const uniqueSpeakers = Array.from(new Set(cleaned.map((t) => t.speaker)));
  const clamped =
    uniqueSpeakers.length > 2
      ? cleaned.map((t) => ({
          ...t,
          speaker: t.speaker === uniqueSpeakers[0] ? uniqueSpeakers[0] : uniqueSpeakers[1],
        }))
      : cleaned;

  const merged: AudioScriptTurn[] = [];
  for (const t of clamped) {
    const prev = merged[merged.length - 1];
    if (prev && prev.speaker === t.speaker) {
      prev.text = `${prev.text} ${t.text}`.trim();
    } else {
      merged.push({ ...t });
    }
  }
  return merged;
};

const buildSpeakerVoiceMap = (turns: AudioScriptTurn[]): Record<string, string> => {
  const map: Record<string, string> = {};
  let idx = 0;
  for (const t of turns) {
    if (!map[t.speaker]) {
      const requested =
        t.voiceName && GEMINI_PREBUILT_VOICES.includes(t.voiceName as any)
          ? t.voiceName
          : GEMINI_PREBUILT_VOICES[idx % GEMINI_PREBUILT_VOICES.length];
      map[t.speaker] = requested;
      idx += 1;
    }
  }
  return map;
};

const createAttemptSignal = (
  timeoutMs: number,
  parentSignal?: AbortSignal
): { signal: AbortSignal; cleanup: () => void; wasTimedOutByAttempt: () => boolean } => {
  const controller = new AbortController();
  let timedOut = false;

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
    timedOut = true;
    controller.abort(new Error(`TIMEOUT (${Math.round(timeoutMs / 1000)}s)`));
  }, timeoutMs);

  return {
    signal: controller.signal,
    wasTimedOutByAttempt: () => timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (parentSignal) {
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    },
  };
};

const synthesizeViaServerProxy = async (
  apiKey: string | undefined,
  modelId: string,
  turns: AudioScriptTurn[],
  speakerCount: number,
  language: string,
  style: string,
  parentSignal?: AbortSignal
): Promise<Blob> => {
  const attempt = createAttemptSignal(TTS_ATTEMPT_TIMEOUT_MS, parentSignal);
  try {
    const res = await fetch('/api/gemini/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        turns,
        speakerCount,
        language,
        style,
        model: modelId,
        apiKey,
      }),
      signal: attempt.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('audio/')) {
      const rawBuf = new Uint8Array(await res.arrayBuffer());
      if (rawBuf.length > 0) {
        return ensureWavBlobFromBytes(rawBuf, contentType);
      }
      throw new Error('TTS returned empty audio stream.');
    }

    const rawText = await res.text().catch(() => '');
    const trimmedText = rawText.trim();
    if (contentType.includes('text/html') || trimmedText.startsWith('<')) {
      throw new Error(`PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON (HTTP ${res.status}).`);
    }

    let errPayload: any = {};
    try {
      errPayload = trimmedText ? JSON.parse(trimmedText) : {};
    } catch {
      errPayload = {};
    }
    const msg = errPayload?.message || `TTS HTTP ${errPayload?.upstreamStatus || res.status}`;
    throw new Error(msg);
  } catch (err: any) {
    if (attempt.wasTimedOutByAttempt()) {
      throw new Error(`TTS request timed out after ${Math.round(TTS_ATTEMPT_TIMEOUT_MS / 1000)}s`);
    }
    throw err;
  } finally {
    attempt.cleanup();
  }
};

const synthesizeViaDirectGeminiRest = async (
  apiKey: string,
  modelId: string,
  turns: AudioScriptTurn[],
  language?: string,
  style?: string,
  parentSignal?: AbortSignal
): Promise<Blob> => {
  const attempt = createAttemptSignal(TTS_ATTEMPT_TIMEOUT_MS, parentSignal);
  const sanitizedTurns = turns.map((t) => ({
    ...t,
    speaker: String(t.speaker || 'Speaker 1').replace(/[:\r\n]+/g, ' ').trim() || 'Speaker 1',
    text: String(t.text || '')
      .replace(/^(?:Host|Expert|Narrator|Speaker\s*\d+|Pembicara\s*\d+)\s*:\s*/i, '')
      .trim(),
  }));
  const voiceMap = buildSpeakerVoiceMap(sanitizedTurns);
  const uniqueSpeakers = Object.keys(voiceMap);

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

  const modelSupportsSpeechMetadata = !/^gemini-2\.5-/i.test(modelId.trim());

  const singleSpeechConfig = {
    voiceConfig: {
      prebuiltVoiceConfig: {
        voiceName: voiceMap[uniqueSpeakers[0]] || 'Kore',
      },
    },
  };

  const multiSpeechConfig =
    uniqueSpeakers.length > 1
      ? {
          multiSpeakerVoiceConfig: {
            speakerVoiceConfigs: [uniqueSpeakers[0], uniqueSpeakers[1]].map((spk) => ({
              speaker: spk,
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: voiceMap[spk] || 'Kore',
                },
              },
            })),
          },
        }
      : singleSpeechConfig;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    modelId
  )}:generateContent`;

  const isSpeechMetadataErr = (err: any): boolean => {
    const msg = String(err?.message || '').toLowerCase();
    return (
      err?.status === 400 &&
      (msg.includes('speech metadata') ||
        msg.includes('speechmetadata') ||
        msg.includes('speech_metadata'))
    );
  };

  const isMultiSpeakerErr = (err: any): boolean => {
    const msg = String(err?.message || '').toLowerCase();
    return (
      err?.status === 400 &&
      (msg.includes('multispeaker') ||
        msg.includes('multi_speaker') ||
        msg.includes('multi-speaker') ||
        msg.includes('speakervoiceconfigs') ||
        msg.includes('speaker_voice_configs'))
    );
  };

  const postTtsRest = async (partsPayload: any[], speechConfigPayload: any) => {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: partsPayload }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: speechConfigPayload,
        },
      }),
      signal: attempt.signal,
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg =
        data?.error?.message ||
        `Gemini TTS REST HTTP ${res.status} (${res.statusText || 'Error'})`;
      const err: any = new Error(errMsg);
      err.status = res.status;
      throw err;
    }
    return data;
  };

  try {
    let data: any;
    if (uniqueSpeakers.length <= 1) {
      const textPayload = sanitizedTurns.map((t) => t.text).join('\n\n');
      if (modelSupportsSpeechMetadata) {
        try {
          data = await postTtsRest(
            [{ text: textPayload, speechMetadata: { style: nativePronunciationCue } }],
            singleSpeechConfig
          );
        } catch (err: any) {
          if (!isSpeechMetadataErr(err)) throw err;
          data = await postTtsRest([{ text: textPayload }], singleSpeechConfig);
        }
      } else {
        data = await postTtsRest([{ text: textPayload }], singleSpeechConfig);
      }
    } else {
      const [s1, s2] = uniqueSpeakers;
      const runLegacyMulti = async () => {
        const legacyHeader = isIndonesian
          ? `Bacakan dialog berikut dalam Bahasa Indonesia yang fasih dengan pelafalan asli Indonesia, tanpa membacakan nama pembicara "${s1}" atau "${s2}":`
          : `TTS the following conversation in fluent native ${targetLanguage} pronunciation without speaking speaker labels "${s1}" or "${s2}" aloud:`;
        const transcript = `${legacyHeader}\n${sanitizedTurns
          .map((t) => `${t.speaker}: ${t.text}`)
          .join('\n')}`;
        try {
          return await postTtsRest([{ text: transcript }], multiSpeechConfig);
        } catch (legacyErr: any) {
          if (!isMultiSpeakerErr(legacyErr)) throw legacyErr;
          return await postTtsRest(
            [{ text: sanitizedTurns.map((t) => t.text).join('\n\n') }],
            singleSpeechConfig
          );
        }
      };

      if (!modelSupportsSpeechMetadata) {
        data = await runLegacyMulti();
      } else {
        const multiParts = sanitizedTurns.map((t) => ({
          text: t.text,
          speechMetadata: {
            speaker: t.speaker,
            style: nativePronunciationCue,
          },
        }));
        try {
          data = await postTtsRest(multiParts, multiSpeechConfig);
        } catch (multiErr: any) {
          if (isSpeechMetadataErr(multiErr)) {
            data = await runLegacyMulti();
          } else if (isMultiSpeakerErr(multiErr)) {
            data = await postTtsRest(
              [{ text: sanitizedTurns.map((t) => t.text).join('\n\n') }],
              singleSpeechConfig
            );
          } else {
            throw multiErr;
          }
        }
      }
    }

    const candidates = data?.candidates;
    if (Array.isArray(candidates)) {
      for (const cand of candidates) {
        const parts = cand?.content?.parts;
        if (!Array.isArray(parts)) continue;
        for (const part of parts) {
          if (part?.inlineData?.data) {
            const bytes = base64ToUint8Array(String(part.inlineData.data));
            if (bytes.length > 0) {
              return ensureWavBlobFromBytes(bytes, part.inlineData.mimeType);
            }
          }
        }
      }
    }

    throw new Error(`TTS model "${modelId}" returned empty audio payload.`);
  } catch (err: any) {
    if (attempt.wasTimedOutByAttempt()) {
      throw new Error(`TTS request timed out after ${Math.round(TTS_ATTEMPT_TIMEOUT_MS / 1000)}s`);
    }
    throw err;
  } finally {
    attempt.cleanup();
  }
};

export const geminiTtsProvider: TtsProvider = {
  id: 'gemini',
  label: 'Gemini TTS',
  async synthesize(request: TtsSynthesisRequest): Promise<TtsSynthesisResult> {
    const normalizedTurns = mergeAndClampTurnsForSingleCall(request.turns || []);
    if (normalizedTurns.length === 0) {
      throw new Error('No speakable script turns provided.');
    }

    const sheetTtsModels = await getGeminiTtsModels(request.signal).catch(() => []);
    const validSheetModels = sheetTtsModels.filter((m) => isValidTtsModelId(m));
    const rosterKeys = await getOrderedKeyCandidates(
      'gemini',
      'admin-01',
      request.signal,
      validSheetModels[0]
    ).catch(() => []);

    const candidates: Array<{ keyValue?: string; label: string }> = rosterKeys.map((k, idx) => ({
      keyValue: k.key_value,
      label: k.label || `Gemini Key #${idx + 1}`,
    }));

    if (candidates.length === 0 && shouldUseGeminiServerProxy()) {
      candidates.push({ keyValue: undefined, label: 'Server ENV Key' });
    }

    if (candidates.length === 0) {
      throw new Error('No active Gemini API key found in database roster.');
    }

    const hasHealthyKey = candidates.some(
      (c) => !c.keyValue || !isKeyAuthCooledDown('gemini', c.keyValue)
    );
    const deferredHighDemand: Array<{ keyValue?: string; modelId: string }> = [];
    let lastErr: any = null;

    const executeSynthesis = async (keyValue: string | undefined, modelId: string): Promise<Blob> => {
      if (keyValue && !shouldUseGeminiServerProxy()) {
        try {
          return await synthesizeViaDirectGeminiRest(
            keyValue,
            modelId,
            normalizedTurns,
            request.language,
            request.style,
            request.signal
          );
        } catch (directErr: any) {
          if (isProxyGenerationDisabledError(directErr)) {
            markGeminiClientProxyBlocked();
            return await synthesizeViaServerProxy(
              keyValue,
              modelId,
              normalizedTurns,
              request.speakerCount,
              request.language,
              request.style,
              request.signal
            );
          }
          throw directErr;
        }
      }

      return await synthesizeViaServerProxy(
        keyValue,
        modelId,
        normalizedTurns,
        request.speakerCount,
        request.language,
        request.style,
        request.signal
      );
    };

    const classifyFailure = (keyValue: string | undefined, modelId: string, err: any): boolean => {
      lastErr = err;
      const errMsg = err?.message || String(err);

      if (isPermanentAuthError(errMsg)) {
        if (keyValue) markKeyAuthInvalid('gemini', keyValue);
        return true; // key invalid -> fail-fast to next key
      }

      if (isProxyHtmlOrGatewayError(errMsg)) {
        return false; // transient gateway interruption -> don't blacklist model
      }

      if (isGlobalModelUnavailableError(errMsg)) {
        markGlobalModelUnavailable('gemini', modelId);
        clearModelSuccessTelemetry('gemini', modelId);
        return false;
      }

      if (isFreeTierZeroQuotaError(errMsg)) {
        if (keyValue) {
          markKeyModelCooldown('gemini', keyValue, modelId, FREE_TIER_ZERO_COOLDOWN_MS);
        }
        return false;
      }

      if (isHighDemandOrOverloadError(errMsg)) {
        if (keyValue) {
          markKeyModelCooldown('gemini', keyValue, modelId, 60 * 1000);
        }
        markGlobalModelHighDemand('gemini', modelId, 60 * 1000);
        clearModelSuccessTelemetry('gemini', modelId);
        return false;
      }

      if (isRateLimitOrCapacityError(errMsg)) {
        if (keyValue) {
          markKeyModelCooldown('gemini', keyValue, modelId, 60 * 1000);
        }
        return false;
      }

      if (keyValue) {
        markKeyModelCooldown('gemini', keyValue, modelId, 30 * 1000);
      }
      return false;
    };

    for (const candidate of candidates) {
      if (request.signal?.aborted) {
        throw request.signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      if (hasHealthyKey && candidate.keyValue && isKeyAuthCooledDown('gemini', candidate.keyValue)) {
        continue;
      }

      let keyInvalid = false;
      const triedOnKey: string[] = [];

      const runModelAttempt = async (modelId: string): Promise<TtsSynthesisResult | null> => {
        if (!triedOnKey.some((m) => m.toLowerCase() === modelId.toLowerCase())) {
          triedOnKey.push(modelId);
        }
        if (request.signal?.aborted) {
          throw request.signal.reason ?? new DOMException('Aborted', 'AbortError');
        }

        const startedAt = Date.now();
        try {
          const blob = await executeSynthesis(candidate.keyValue, modelId);
          if (candidate.keyValue) {
            clearKeyAuthCooldown('gemini', candidate.keyValue);
            clearKeyModelCooldown('gemini', candidate.keyValue, modelId);
          }
          clearGlobalModelHighDemand('gemini', modelId);
          recordModelSuccessTelemetry('gemini', modelId, Date.now() - startedAt);
          return {
            provider: 'gemini',
            audioBlob: blob,
            mimeType: 'audio/wav',
            modelUsed: modelId,
            turns: normalizedTurns,
          };
        } catch (err: any) {
          const msg = String(err?.message || '').toLowerCase();
          const isExternalAbort =
            request.signal?.aborted || (err?.name === 'AbortError' && !msg.includes('timed out'));
          if (isExternalAbort) throw err;

          keyInvalid = classifyFailure(candidate.keyValue, modelId, err);
          return null;
        }
      };

      // Layer 1A: Spreadsheet GeminiTTS ordered roster (deprioritize soft high-demand on secondary order without skipping fresh keys)
      const resolvedSheetModels: string[] = [];
      for (const sheetModel of validSheetModels) {
        const resolvedModel = await resolveGeminiTtsModelId(
          sheetModel,
          candidate.keyValue,
          request.signal
        ).catch(() => sheetModel);

        const targetModel = resolvedModel || sheetModel;
        if (
          !targetModel ||
          resolvedSheetModels.some((m) => m.toLowerCase() === targetModel.toLowerCase()) ||
          triedOnKey.some((m) => m.toLowerCase() === targetModel.toLowerCase())
        ) {
          continue;
        }
        resolvedSheetModels.push(targetModel);
      }

      const eligibleSheetTts = resolvedSheetModels.filter((targetModel) => {
        if (isGlobalModelUnavailable('gemini', targetModel)) return false;
        if (candidate.keyValue && isKeyModelCooledDown('gemini', candidate.keyValue, targetModel)) {
          return false;
        }
        return true;
      });
      const orderedSheetTts = [
        ...eligibleSheetTts.filter((m) => !isGlobalModelHighDemand('gemini', m)),
        ...eligibleSheetTts.filter((m) => isGlobalModelHighDemand('gemini', m)),
      ];

      for (const targetModel of orderedSheetTts) {
        if (isGlobalModelHighDemand('gemini', targetModel)) {
          deferredHighDemand.push({ keyValue: candidate.keyValue, modelId: targetModel });
        }
        const okRes = await runModelAttempt(targetModel);
        if (okRes) return okRes;
        if (keyInvalid) break;
      }

      if (keyInvalid) continue;

      // Layer 1B: Pure live zero-hardcode TTS auto-discovery (Multi-Modal Generative free-tier TTS models)
      const discoveredTts = await discoverGeminiTtsModels({
        apiKey: candidate.keyValue,
        excludeModels: [...resolvedSheetModels, ...triedOnKey],
        deprioritizedModels: getHighDemandModelsForProvider('gemini'),
        healthBoostMap: getModelHealthBonusMap('gemini'),
        signal: request.signal,
      });

      const eligibleDiscoveredTts = discoveredTts.filter((modelId) => {
        if (isGlobalModelUnavailable('gemini', modelId)) return false;
        if (candidate.keyValue && isKeyModelCooledDown('gemini', candidate.keyValue, modelId)) {
          return false;
        }
        return true;
      });
      const orderedDiscoveredTts = [
        ...eligibleDiscoveredTts.filter((m) => !isGlobalModelHighDemand('gemini', m)),
        ...eligibleDiscoveredTts.filter((m) => isGlobalModelHighDemand('gemini', m)),
      ];

      for (const modelId of orderedDiscoveredTts) {
        if (isGlobalModelHighDemand('gemini', modelId)) {
          deferredHighDemand.push({ keyValue: candidate.keyValue, modelId });
        }
        const okRes = await runModelAttempt(modelId);
        if (okRes) return okRes;
        if (keyInvalid) break;
      }
    }

    // Layer 1C: Quick reserve retry pass across distinct deferred candidates before confirmation fallback
    const seenReservePairs = new Set<string>();
    const reserveCandidates = deferredHighDemand.filter((item) => {
      const pairKey = `${item.keyValue || 'env'}:${item.modelId.toLowerCase()}`;
      if (seenReservePairs.has(pairKey)) return false;
      seenReservePairs.add(pairKey);
      return true;
    });

    for (const reserve of reserveCandidates.slice(0, 3)) {
      if (request.signal?.aborted) {
        throw request.signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      if (reserve.keyValue && isKeyAuthCooledDown('gemini', reserve.keyValue)) continue;
      if (isGlobalModelUnavailable('gemini', reserve.modelId)) continue;
      try {
        const startedAt = Date.now();
        const blob = await executeSynthesis(reserve.keyValue, reserve.modelId);
        clearGlobalModelHighDemand('gemini', reserve.modelId);
        recordModelSuccessTelemetry('gemini', reserve.modelId, Date.now() - startedAt);
        return {
          provider: 'gemini',
          audioBlob: blob,
          mimeType: 'audio/wav',
          modelUsed: reserve.modelId,
          turns: normalizedTurns,
        };
      } catch (err: any) {
        lastErr = err;
      }
    }

    throw lastErr || new Error('No compatible Gemini TTS model with available quota was found.');
  },
};
