import { TtsSynthesisRequest, TtsSynthesisResult } from './types';
import { geminiTtsProvider } from './geminiTtsProvider';
import { edgeTtsProvider } from './edgeTtsProvider';
import { piperTtsProvider } from './piperTtsProvider';
import { webSpeechTtsProvider } from './webSpeechTtsProvider';
import { formatUserSafeAiError } from '../../utils/aiErrorUtils';

const isAbortFailure = (err: any, signal?: AbortSignal): boolean => {
  if (signal?.aborted) return true;
  if (err?.name === 'AbortError') return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('cancelled by user') || msg === 'aborted';
};

const checkPiperReadiness = async (signal?: AbortSignal): Promise<boolean> => {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1500);
    const onAbort = () => controller.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const res = await fetch('/api/tts/piper', {
        method: 'GET',
        signal: controller.signal,
      });
      if (!res.ok) return false;
      const data = await res.json().catch(() => null);
      return Boolean(data?.available);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  } catch {
    return false;
  }
};

export const synthesizeWithTtsFallback = async (
  request: TtsSynthesisRequest
): Promise<TtsSynthesisResult> => {
  if (request.signal?.aborted) {
    throw request.signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  let geminiError: any = null;

  // Tier 1: Gemini TTS (Spreadsheet GeminiTTS roster -> Live Multi-Modal Free-Tier Auto-Discovery -> API Key Roster Rotation)
  try {
    return await geminiTtsProvider.synthesize(request);
  } catch (err) {
    if (isAbortFailure(err, request.signal)) throw err;
    geminiError = err;
    console.warn('[TTS Orchestrator] All Gemini TTS keys/models unavailable:', (err as any)?.message || err);
  }

  // Optional silent Tier 1.5: Edge Neural MP3 TTS (used by Explainer Video pipeline when enabled)
  if (request.allowEdgeFallback) {
    try {
      return await edgeTtsProvider.synthesize(request);
    } catch (edgeErr) {
      if (isAbortFailure(edgeErr, request.signal)) throw edgeErr;
      console.warn('[TTS Orchestrator] Edge Neural TTS fallback unavailable:', (edgeErr as any)?.message || edgeErr);
    }
  }

  // Tier 2: Determine best working local/browser fallback (Piper if server binary/HTTP configured, otherwise Web Speech API)
  const piperAvailable = await checkPiperReadiness(request.signal);
  const recommendedProvider: 'piper' | 'webspeech' = piperAvailable ? 'piper' : 'webspeech';
  const safeReason = formatUserSafeAiError(
    geminiError,
    'All Gemini TTS API keys and free-tier models are currently exhausted or unavailable.'
  );

  // Ask explicit user confirmation before executing fallback synthesis
  if (request.onConfirmFallback) {
    const approved = await request.onConfirmFallback({
      recommendedProvider,
      reason: safeReason,
    });
    if (!approved) {
      throw new DOMException('Cancelled by user', 'AbortError');
    }
  }

  if (recommendedProvider === 'piper') {
    try {
      return await piperTtsProvider.synthesize(request);
    } catch (piperErr) {
      if (isAbortFailure(piperErr, request.signal)) throw piperErr;
      // If Piper unexpectedly fails after confirmation, use Web Speech cleanly
      return await webSpeechTtsProvider.synthesize(request);
    }
  }

  try {
    return await webSpeechTtsProvider.synthesize(request);
  } catch {
    throw geminiError || new Error('Speech synthesis is temporarily unavailable.');
  }
};
