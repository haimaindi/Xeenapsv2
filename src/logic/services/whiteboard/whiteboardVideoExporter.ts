import { CompiledWhiteboardVideo } from './whiteboardLayoutEngine';
import { renderWhiteboardFrame } from './whiteboardStageRenderer';

export interface ExportWhiteboardVideoResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
}

const decodeOptionalAudio = async (
  resolvedAudioUrl?: string,
  signal?: AbortSignal
): Promise<AudioBuffer | null> => {
  if (!resolvedAudioUrl) return null;
  try {
    const res = await fetch(resolvedAudioUrl, { signal });
    if (!res.ok) return null;
    const raw = await res.arrayBuffer();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    try {
      return await ctx.decodeAudioData(raw.slice(0));
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch (err) {
    if (signal?.aborted) throw err;
    console.warn('[WhiteboardExporter] Audio track skipped during export:', err);
    return null;
  }
};

const supportsFastWebCodecsMp4 = async (
  hasAudio: boolean,
  sampleRate: number,
  numberOfChannels: number
): Promise<{ videoCodec: string; audioCodec?: 'aac' | 'opus' } | null> => {
  if (
    typeof VideoEncoder === 'undefined' ||
    typeof VideoFrame === 'undefined' ||
    typeof VideoEncoder.isConfigSupported !== 'function'
  ) {
    return null;
  }

  const videoCandidates = ['avc1.42001f', 'avc1.4d002a', 'avc1.640028'];
  let chosenVideoCodec: string | null = null;
  for (const vc of videoCandidates) {
    try {
      const sup = await VideoEncoder.isConfigSupported({
        codec: vc,
        width: 1280,
        height: 720,
        bitrate: 3_500_000,
        framerate: 30,
      });
      if (sup.supported) {
        chosenVideoCodec = vc;
        break;
      }
    } catch {}
  }
  if (!chosenVideoCodec) return null;

  if (!hasAudio) {
    return { videoCodec: chosenVideoCodec };
  }

  if (
    typeof AudioEncoder === 'undefined' ||
    typeof AudioData === 'undefined' ||
    typeof AudioEncoder.isConfigSupported !== 'function'
  ) {
    return null;
  }

  try {
    const aacSup = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels,
      bitrate: 128_000,
    });
    if (aacSup.supported) {
      return { videoCodec: chosenVideoCodec, audioCodec: 'aac' };
    }
  } catch {}

  try {
    const opusSup = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels,
      bitrate: 128_000,
    });
    if (opusSup.supported) {
      return { videoCodec: chosenVideoCodec, audioCodec: 'opus' };
    }
  } catch {}

  return null;
};

const exportViaWebCodecsMp4 = async (
  compiled: CompiledWhiteboardVideo,
  decodedAudio: AudioBuffer | null,
  durationSec: number,
  codecInfo: { videoCodec: string; audioCodec?: 'aac' | 'opus' },
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ExportWhiteboardVideoResult> => {
  const { Muxer, ArrayBufferTarget } = await import('mp4-muxer');

  const width = 1280;
  const height = 720;
  const fps = 30;
  const totalFrames = Math.max(1, Math.ceil(durationSec * fps));

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    fastStart: 'in-memory',
    video: {
      codec: 'avc',
      width,
      height,
      frameRate: fps,
    },
    ...(decodedAudio && codecInfo.audioCodec
      ? {
          audio: {
            codec: codecInfo.audioCodec,
            numberOfChannels: Math.min(2, decodedAudio.numberOfChannels),
            sampleRate:
              codecInfo.audioCodec === 'opus' ? 48000 : decodedAudio.sampleRate,
          },
        }
      : {}),
  });

  let encodeError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: codecInfo.videoCodec,
    width,
    height,
    bitrate: 3_500_000,
    framerate: fps,
  });

  let audioEncoder: AudioEncoder | null = null;
  if (decodedAudio && codecInfo.audioCodec) {
    const channels = Math.min(2, decodedAudio.numberOfChannels);
    const targetRate =
      codecInfo.audioCodec === 'opus' ? 48000 : decodedAudio.sampleRate;

    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (err) => {
        encodeError = err instanceof Error ? err : new Error(String(err));
      },
    });
    audioEncoder.configure({
      codec: codecInfo.audioCodec === 'aac' ? 'mp4a.40.2' : 'opus',
      sampleRate: targetRate,
      numberOfChannels: channels,
      bitrate: 128_000,
    });

    let sourceBuf = decodedAudio;
    if (decodedAudio.sampleRate !== targetRate && typeof OfflineAudioContext !== 'undefined') {
      const offline = new OfflineAudioContext(
        channels,
        Math.ceil(decodedAudio.duration * targetRate),
        targetRate
      );
      const src = offline.createBufferSource();
      src.buffer = decodedAudio;
      src.connect(offline.destination);
      src.start(0);
      sourceBuf = await offline.startRendering();
    }

    const totalSamples = sourceBuf.length;
    const chunkSamples = 4096;
    const ch0 = sourceBuf.getChannelData(0);
    const ch1 = channels > 1 ? sourceBuf.getChannelData(1) : ch0;

    for (let offset = 0; offset < totalSamples; offset += chunkSamples) {
      if (signal?.aborted) {
        throw new DOMException('Cancelled by user', 'AbortError');
      }
      const len = Math.min(chunkSamples, totalSamples - offset);
      const planar = new Float32Array(len * channels);
      planar.set(ch0.subarray(offset, offset + len), 0);
      if (channels > 1) {
        planar.set(ch1.subarray(offset, offset + len), len);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: targetRate,
        numberOfChannels: channels,
        numberOfFrames: len,
        timestamp: Math.round((offset / targetRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  for (let frameIdx = 0; frameIdx < totalFrames; frameIdx++) {
    if (signal?.aborted) {
      videoEncoder.close();
      audioEncoder?.close();
      throw new DOMException('Cancelled by user', 'AbortError');
    }
    if (encodeError) {
      throw encodeError;
    }

    const tSec = Math.min(durationSec, frameIdx / fps);
    renderWhiteboardFrame(ctx, compiled, tSec, width, height, { showSubtitles: true });

    const timestampUs = Math.round((frameIdx / fps) * 1_000_000);
    const frame = new VideoFrame(canvas, {
      timestamp: timestampUs,
      duration: Math.round(1_000_000 / fps),
    });

    videoEncoder.encode(frame, { keyFrame: frameIdx % (fps * 2) === 0 });
    frame.close();

    if (frameIdx % 12 === 0 || videoEncoder.encodeQueueSize > 8) {
      onProgress?.(Math.min(95, Math.round((frameIdx / totalFrames) * 95)));
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();

  if (audioEncoder) {
    await audioEncoder.flush();
    audioEncoder.close();
  }

  if (encodeError) {
    throw encodeError;
  }

  muxer.finalize();
  onProgress?.(100);

  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  if (blob.size === 0) throw new Error('Generated MP4 file was empty.');

  return {
    blob,
    mimeType: 'video/mp4',
    extension: 'mp4',
  };
};

const pickSupportedRecorderMime = (): {
  mimeType: string;
  extension: 'mp4' | 'webm';
} => {
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c;
    }
  }
  return { mimeType: 'video/webm', extension: 'webm' };
};

const exportViaMediaRecorderFallback = async (
  compiled: CompiledWhiteboardVideo,
  decodedAudio: AudioBuffer | null,
  durationSec: number,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ExportWhiteboardVideoResult> => {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video export is not supported in this browser.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');

  const videoStream = canvas.captureStream(30);
  const combinedStream = new MediaStream(videoStream.getVideoTracks());

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  if (decodedAudio) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = decodedAudio;
    audioSource.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
  }

  const { mimeType, extension } = pickSupportedRecorderMime();
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 3_500_000,
  });

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  renderWhiteboardFrame(ctx, compiled, 0, 1280, 720, { showSubtitles: true });

  const stoppedPromise = new Promise<void>((resolve, reject) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => reject(new Error('Failed during client-side video encoding.'));
  });

  if (audioCtx && audioCtx.state === 'suspended') {
    await audioCtx.resume().catch(() => {});
  }

  recorder.start(250);
  const startMs = performance.now();
  if (audioSource) audioSource.start(0);

  let finished = false;
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      finished = true;
      reject(new DOMException('Cancelled by user', 'AbortError'));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });

    const intervalId = window.setInterval(() => {
      if (finished) {
        window.clearInterval(intervalId);
        return;
      }
      const elapsedSec = (performance.now() - startMs) / 1000;
      const clampedSec = Math.min(durationSec, elapsedSec);
      renderWhiteboardFrame(ctx, compiled, clampedSec, 1280, 720, { showSubtitles: true });
      onProgress?.(Math.min(99, Math.round((clampedSec / durationSec) * 100)));

      if (elapsedSec >= durationSec) {
        finished = true;
        window.clearInterval(intervalId);
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }
    }, 1000 / 30);
  }).finally(() => {
    try {
      audioSource?.stop();
    } catch {}
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {}
    }
  });

  await stoppedPromise.catch(() => {});
  if (audioCtx) await audioCtx.close().catch(() => {});
  combinedStream.getTracks().forEach((t) => t.stop());
  onProgress?.(100);

  const blob = new Blob(chunks, { type: mimeType });
  if (blob.size === 0) throw new Error('Recorded video file was empty.');

  return { blob, mimeType, extension };
};

/**
 * Export compiled Whiteboard video strictly client-side.
 * Uses faster-than-realtime WebCodecs + mp4-muxer when available, falling back cleanly to MediaRecorder.
 */
export const exportWhiteboardVideoToBlob = async (
  compiled: CompiledWhiteboardVideo,
  resolvedAudioUrl?: string,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ExportWhiteboardVideoResult> => {
  const decodedAudio = await decodeOptionalAudio(resolvedAudioUrl, signal);
  const durationSec = Math.max(
    4,
    compiled.video.totalDurationSec || 10,
    decodedAudio?.duration || 0
  );

  const codecSupport = await supportsFastWebCodecsMp4(
    Boolean(decodedAudio),
    decodedAudio?.sampleRate || 44100,
    Math.min(2, decodedAudio?.numberOfChannels || 1)
  );

  if (codecSupport) {
    try {
      return await exportViaWebCodecsMp4(
        compiled,
        decodedAudio,
        durationSec,
        codecSupport,
        onProgress,
        signal
      );
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
      console.warn('[WhiteboardExporter] WebCodecs MP4 failed, falling back to MediaRecorder:', err);
    }
  }

  return exportViaMediaRecorderFallback(
    compiled,
    decodedAudio,
    durationSec,
    onProgress,
    signal
  );
};
