import { AudioScriptTurn } from '../../types/types';
import { TtsProvider, TtsSynthesisRequest, TtsSynthesisResult } from './types';

interface VoicePair {
  primary: string;
  secondary: string;
}

const LANGUAGE_VOICE_MAP: Record<string, VoicePair> = {
  indonesian: { primary: 'id-ID-GadisNeural', secondary: 'id-ID-ArdiNeural' },
  english: { primary: 'en-US-JennyNeural', secondary: 'en-US-GuyNeural' },
  japanese: { primary: 'ja-JP-NanamiNeural', secondary: 'ja-JP-KeitaNeural' },
  french: { primary: 'fr-FR-DeniseNeural', secondary: 'fr-FR-HenriNeural' },
  german: { primary: 'de-DE-KatjaNeural', secondary: 'de-DE-ConradNeural' },
  spanish: { primary: 'es-ES-ElviraNeural', secondary: 'es-ES-AlvaroNeural' },
  arabic: { primary: 'ar-SA-ZariyahNeural', secondary: 'ar-SA-HamedNeural' },
};

const EDGE_TTS_TIMEOUT_MS = 120000;

const resolveLanguageVoices = (language?: string): VoicePair => {
  const key = String(language || 'english').trim().toLowerCase();
  return LANGUAGE_VOICE_MAP[key] || LANGUAGE_VOICE_MAP.english;
};

const mergeAdjacentSameSpeakerTurns = (turns: AudioScriptTurn[]): AudioScriptTurn[] => {
  const merged: AudioScriptTurn[] = [];
  for (const raw of turns) {
    const text = String(raw?.text || '').trim();
    const speaker = String(raw?.speaker || 'Narrator').trim() || 'Narrator';
    if (!text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.speaker === speaker) {
      prev.text = `${prev.text} ${text}`.trim();
    } else {
      merged.push({ ...raw, speaker, text });
    }
  }
  return merged;
};

export const edgeTtsProvider: TtsProvider = {
  id: 'edge',
  label: 'Neural MP3 TTS',
  async synthesize(request: TtsSynthesisRequest): Promise<TtsSynthesisResult> {
    const normalizedTurns = mergeAdjacentSameSpeakerTurns(request.turns || []);
    if (normalizedTurns.length === 0) {
      throw new Error('No speakable script turns provided.');
    }

    const voices = resolveLanguageVoices(request.language);
    const speakersOrder: string[] = [];
    const dialoguePayload = normalizedTurns.map((t) => {
      if (!speakersOrder.includes(t.speaker)) {
        speakersOrder.push(t.speaker);
      }
      const spkIdx = speakersOrder.indexOf(t.speaker);
      const voice = spkIdx % 2 === 0 ? voices.primary : voices.secondary;
      return {
        speaker: t.speaker,
        text: t.text,
        voice,
      };
    });

    const controller = new AbortController();
    let timedOut = false;
    const onParentAbort = () => {
      controller.abort(request.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };

    if (request.signal) {
      if (request.signal.aborted) {
        onParentAbort();
      } else {
        request.signal.addEventListener('abort', onParentAbort, { once: true });
      }
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error('Neural MP3 TTS synthesis timed out.'));
    }, EDGE_TTS_TIMEOUT_MS);

    try {
      const res = await fetch('/api/generate-podcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dialogue: dialoguePayload,
          language: request.language,
        }),
        signal: controller.signal,
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && contentType.includes('audio/')) {
        const blob = await res.blob();
        if (blob.size > 128) {
          return {
            provider: 'edge',
            audioBlob: blob,
            mimeType: 'audio/mpeg',
            modelUsed: res.headers.get('x-tts-engine') || 'edge-neural-tts',
            turns: normalizedTurns,
          };
        }
        throw new Error('Neural TTS returned an empty audio buffer.');
      }

      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson?.message || `Neural MP3 TTS HTTP ${res.status}`);
    } catch (err: any) {
      if (timedOut) {
        throw new Error('Audio synthesis timed out.');
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (request.signal) {
        request.signal.removeEventListener('abort', onParentAbort);
      }
    }
  },
};
