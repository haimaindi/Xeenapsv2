import { TtsProvider, TtsSynthesisRequest, TtsSynthesisResult } from './types';

export const piperTtsProvider: TtsProvider = {
  id: 'piper',
  label: 'Piper Local TTS',
  async synthesize(request: TtsSynthesisRequest): Promise<TtsSynthesisResult> {
    const res = await fetch('/api/tts/piper', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        turns: request.turns,
        language: request.language,
      }),
      signal: request.signal,
    });

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('audio/')) {
      const blob = await res.blob();
      if (blob.size > 44) {
        return {
          provider: 'piper',
          audioBlob: blob,
          mimeType: 'audio/wav',
          modelUsed: 'piper-local',
          turns: request.turns,
        };
      }
    }

    const errJson = await res.json().catch(() => ({}));
    throw new Error(errJson?.message || 'Local Piper TTS is unavailable.');
  },
};
