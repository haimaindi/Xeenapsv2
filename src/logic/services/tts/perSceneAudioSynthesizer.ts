import { ConceptVideoScene } from '../../types/types';
import {
  alignScenesAndBeatsWithAudio,
  alignSingleSceneBeatsWithBuffer,
} from '../whiteboard/audioBeatAligner';
import { edgeTtsProvider } from './edgeTtsProvider';
import { geminiTtsProvider } from './geminiTtsProvider';
import { piperTtsProvider } from './piperTtsProvider';
import { synthesizeWithTtsFallback } from './ttsOrchestratorService';
import { TtsProviderId, TtsSynthesisRequest } from './types';

export interface PerSceneAudioResult {
  provider: TtsProviderId;
  audioBlob?: Blob;
  mimeType?: string;
  scenes: ConceptVideoScene[];
  totalDurationSec: number;
}

const SCENE_GAP_SEC = 0.35;

const isAbortError = (err: any, signal?: AbortSignal): boolean => {
  if (signal?.aborted) return true;
  if (err?.name === 'AbortError') return true;
  const msg = String(err?.message || '').toLowerCase();
  return msg.includes('cancelled by user') || msg === 'aborted';
};

const resampleToMonoBuffer = async (
  buffer: AudioBuffer,
  targetRate: number
): Promise<AudioBuffer> => {
  if (
    buffer.sampleRate === targetRate &&
    buffer.numberOfChannels === 1
  ) {
    return buffer;
  }

  if (typeof OfflineAudioContext !== 'undefined') {
    const targetFrames = Math.max(1, Math.ceil(buffer.duration * targetRate));
    const offline = new OfflineAudioContext(1, targetFrames, targetRate);
    const src = offline.createBufferSource();
    src.buffer = buffer;
    src.connect(offline.destination);
    src.start(0);
    return offline.startRendering();
  }

  return buffer;
};

const encodeMonoBuffersToWavBlob = (
  buffers: AudioBuffer[],
  sampleRate: number,
  gapSeconds: number
): Blob => {
  const gapFrames = Math.max(0, Math.round(sampleRate * gapSeconds));
  const totalFrames =
    buffers.reduce((acc, b) => acc + b.length, 0) +
    Math.max(0, buffers.length - 1) * gapFrames;

  const byteLength = 44 + totalFrames * 2;
  const arrayBuffer = new ArrayBuffer(byteLength);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + totalFrames * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, totalFrames * 2, true);

  let writeOffset = 44;
  buffers.forEach((buf, idx) => {
    const ch = buf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) {
      const clamped = Math.max(-1, Math.min(1, ch[i]));
      const intVal = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
      view.setInt16(writeOffset, intVal, true);
      writeOffset += 2;
    }
    if (idx < buffers.length - 1 && gapFrames > 0) {
      writeOffset += gapFrames * 2;
    }
  });

  return new Blob([arrayBuffer], { type: 'audio/wav' });
};

/**
 * Synthesize narration per scene, measure exact AudioBuffer duration of every scene,
 * align sub-scene beats strictly inside each scene's own buffer, and concatenate into
 * one seamless audio track with ZERO cross-scene cumulative sync drift.
 */
export const synthesizePerSceneAlignedAudio = async (options: {
  scenes: ConceptVideoScene[];
  language: string;
  style?: string;
  allowEdgeFallback?: boolean;
  onConfirmFallback?: TtsSynthesisRequest['onConfirmFallback'];
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}): Promise<PerSceneAudioResult> => {
  const {
    scenes,
    language,
    style = 'Solo Briefing',
    allowEdgeFallback = true,
    onConfirmFallback,
    onStatus,
    signal,
  } = options;

  if (scenes.length === 0) {
    return { provider: 'webspeech', scenes: [], totalDurationSec: 0 };
  }

  let activeProvider: TtsProviderId | null = null;
  let fallbackConfirmedOnce = false;
  const sceneBlobs: Blob[] = [];

  for (let i = 0; i < scenes.length; i++) {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const scene = scenes[i];
    onStatus?.(`Synthesizing narration (scene ${i + 1}/${scenes.length})...`);

    const req: TtsSynthesisRequest = {
      language,
      style,
      turns: [{ speaker: 'Speaker 1', text: scene.narration, voiceName: 'Kore' }],
      speakerCount: 1,
      signal,
      allowEdgeFallback,
      onConfirmFallback: fallbackConfirmedOnce
        ? undefined
        : async (info) => {
            if (!onConfirmFallback) return true;
            const approved = await onConfirmFallback(info);
            if (approved) fallbackConfirmedOnce = true;
            return approved;
          },
    };

    let res;
    if (activeProvider === 'edge') {
      try {
        res = await edgeTtsProvider.synthesize(req);
      } catch (err) {
        if (isAbortError(err, signal)) throw err;
        res = await synthesizeWithTtsFallback(req);
      }
    } else if (activeProvider === 'piper') {
      try {
        res = await piperTtsProvider.synthesize(req);
      } catch (err) {
        if (isAbortError(err, signal)) throw err;
        res = await synthesizeWithTtsFallback(req);
      }
    } else if (activeProvider === 'gemini') {
      try {
        res = await geminiTtsProvider.synthesize(req);
      } catch (err) {
        if (isAbortError(err, signal)) throw err;
        res = await synthesizeWithTtsFallback(req);
      }
    } else {
      res = await synthesizeWithTtsFallback(req);
    }

    activeProvider = res.provider;

    if (res.provider === 'webspeech' || !res.audioBlob || res.audioBlob.size < 64) {
      const aligned = await alignScenesAndBeatsWithAudio(scenes, null);
      return {
        provider: 'webspeech',
        scenes: aligned.scenes,
        totalDurationSec: aligned.totalDurationSec,
      };
    }

    sceneBlobs.push(res.audioBlob);
  }

  // Decode every scene buffer individually so each scene's start/end & beats have exact 0-drift timestamps
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      : null;

  if (!AudioCtx) {
    const aligned = await alignScenesAndBeatsWithAudio(scenes, null);
    return {
      provider: activeProvider || 'gemini',
      audioBlob: sceneBlobs[0],
      mimeType: sceneBlobs[0]?.type || 'audio/wav',
      scenes: aligned.scenes,
      totalDurationSec: aligned.totalDurationSec,
    };
  }

  const ctx = new AudioCtx();
  try {
    const rawDecoded: AudioBuffer[] = [];
    for (const blob of sceneBlobs) {
      const arr = await blob.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr.slice(0));
      rawDecoded.push(buf);
    }

    const targetSampleRate = rawDecoded[0]?.sampleRate || 24000;
    const monoBuffers: AudioBuffer[] = [];
    for (const raw of rawDecoded) {
      monoBuffers.push(await resampleToMonoBuffer(raw, targetSampleRate));
    }

    let cursorSec = 0;
    const alignedScenes: ConceptVideoScene[] = scenes.map((sc, idx) => {
      const buf = monoBuffers[idx];
      const gapAfter = idx < scenes.length - 1 ? SCENE_GAP_SEC : 0;
      const alignedScene = alignSingleSceneBeatsWithBuffer(sc, buf, cursorSec, gapAfter);
      cursorSec += buf.duration + gapAfter;
      return alignedScene;
    });

    const concatenatedWav = encodeMonoBuffersToWavBlob(
      monoBuffers,
      targetSampleRate,
      SCENE_GAP_SEC
    );

    const totalDurationSec =
      alignedScenes[alignedScenes.length - 1]?.endSec ||
      Math.round(cursorSec * 100) / 100;

    return {
      provider: activeProvider || 'gemini',
      audioBlob: concatenatedWav,
      mimeType: 'audio/wav',
      scenes: alignedScenes,
      totalDurationSec: Math.round(totalDurationSec * 100) / 100,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
};
