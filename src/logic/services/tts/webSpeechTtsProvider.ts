import { AudioScriptTurn } from '../../types/types';
import { TtsProvider, TtsSynthesisRequest, TtsSynthesisResult } from './types';

const LANGUAGE_BCP47_MAP: Record<string, string> = {
  Indonesian: 'id-ID',
  English: 'en-US',
  Japanese: 'ja-JP',
  French: 'fr-FR',
  German: 'de-DE',
  Spanish: 'es-ES',
  Arabic: 'ar-SA',
};

export const resolveSpeechLocale = (language?: string): string => {
  if (!language) return 'en-US';
  return LANGUAGE_BCP47_MAP[language] || 'en-US';
};

export const webSpeechTtsProvider: TtsProvider = {
  id: 'webspeech',
  label: 'Browser Web Speech',
  async synthesize(request: TtsSynthesisRequest): Promise<TtsSynthesisResult> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw new Error('Browser Web Speech API is unavailable.');
    }
    return {
      provider: 'webspeech',
      turns: request.turns,
      modelUsed: 'browser-speech-synthesis',
    };
  },
};

export const speakScriptViaWebSpeech = (
  turns: AudioScriptTurn[],
  language: string | undefined,
  callbacks: {
    onTurnChange?: (index: number) => void;
    onComplete?: () => void;
    onError?: (err: string) => void;
  }
): (() => void) => {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || turns.length === 0) {
    callbacks.onError?.('Web Speech synthesis is not supported in this browser.');
    return () => {};
  }

  const synth = window.speechSynthesis;
  synth.cancel();

  let cancelled = false;
  const targetLang = resolveSpeechLocale(language);
  const langPrefix = targetLang.split('-')[0].toLowerCase();
  const availableVoices = synth.getVoices();
  const matchingVoices = availableVoices.filter((v) =>
    v.lang.toLowerCase().startsWith(langPrefix)
  );

  const uniqueSpeakers = Array.from(new Set(turns.map((t) => t.speaker)));
  const pitchOffsets = [1.0, 0.88, 1.12, 0.94];

  const speakAt = (idx: number) => {
    if (cancelled || idx >= turns.length) {
      if (!cancelled) callbacks.onComplete?.();
      return;
    }

    const turn = turns[idx];
    callbacks.onTurnChange?.(idx);

    const utterance = new SpeechSynthesisUtterance(turn.text);
    utterance.lang = targetLang;
    const spkIndex = Math.max(0, uniqueSpeakers.indexOf(turn.speaker));

    if (matchingVoices.length > 0) {
      utterance.voice = matchingVoices[spkIndex % matchingVoices.length];
    }
    utterance.pitch = pitchOffsets[spkIndex % pitchOffsets.length];
    utterance.rate = 1.0;

    utterance.onend = () => {
      if (!cancelled) {
        speakAt(idx + 1);
      }
    };
    utterance.onerror = () => {
      if (!cancelled) {
        speakAt(idx + 1);
      }
    };

    synth.speak(utterance);
  };

  speakAt(0);

  return () => {
    cancelled = true;
    try {
      synth.cancel();
    } catch {}
  };
};
