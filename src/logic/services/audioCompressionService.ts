export interface ClientAudioCompressionResult {
  blob: Blob;
  mimeType: string;
  compressed: boolean;
  originalBytes: number;
  finalBytes: number;
}

const TARGET_SPEECH_KBPS = 64;
const MP3_FRAME_BLOCK = 1152;
const YIELD_FRAME_INTERVAL = 80;
const SUPPORTED_MP3_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000] as const;

const yieldToMainThread = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

const parsePcm16Wav = (
  buffer: ArrayBuffer
): { sampleRate: number; channels: number; pcmBytes: Uint8Array } | null => {
  if (buffer.byteLength < 44) return null;
  const view = new DataView(buffer);

  const readFourCc = (offset: number): string =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );

  if (readFourCc(0) !== 'RIFF' || readFourCc(8) !== 'WAVE') {
    return null;
  }

  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataLength = 0;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readFourCc(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && chunkSize >= 16 && bodyStart + 16 <= buffer.byteLength) {
      audioFormat = view.getUint16(bodyStart, true);
      channels = view.getUint16(bodyStart + 2, true);
      sampleRate = view.getUint32(bodyStart + 4, true);
      bitsPerSample = view.getUint16(bodyStart + 14, true);
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataLength = Math.min(chunkSize, Math.max(0, buffer.byteLength - bodyStart));
      break;
    }

    // RIFF chunks are word-aligned (even byte boundary)
    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (
    audioFormat !== 1 ||
    bitsPerSample !== 16 ||
    channels < 1 ||
    channels > 2 ||
    sampleRate < 8000 ||
    dataOffset < 0 ||
    dataLength < 2
  ) {
    return null;
  }

  return {
    sampleRate,
    channels,
    pcmBytes: new Uint8Array(buffer, dataOffset, dataLength),
  };
};

const extractMonoInt16FromWav = (parsed: {
  sampleRate: number;
  channels: number;
  pcmBytes: Uint8Array;
}): Int16Array => {
  const { channels, pcmBytes } = parsed;
  const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
  const totalFrames = Math.floor(pcmBytes.byteLength / (2 * channels));
  const mono = new Int16Array(totalFrames);

  if (channels === 1) {
    for (let i = 0; i < totalFrames; i++) {
      mono[i] = view.getInt16(i * 2, true);
    }
  } else {
    for (let i = 0; i < totalFrames; i++) {
      const left = view.getInt16(i * 4, true);
      const right = view.getInt16(i * 4 + 2, true);
      mono[i] = Math.round((left + right) / 2);
    }
  }

  return mono;
};

const nearestSupportedMp3Rate = (rate: number): number => {
  let best: number = SUPPORTED_MP3_RATES[5]; // 24000
  let bestDiff = Math.abs(rate - best);
  for (const candidate of SUPPORTED_MP3_RATES) {
    const diff = Math.abs(rate - candidate);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
};

const decodeAnyAudioToMonoInt16 = async (
  buffer: ArrayBuffer
): Promise<{ sampleRate: number; samples: Int16Array }> => {
  const AudioCtx =
    window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web AudioContext is unavailable in this browser.');
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(buffer.slice(0));
    const targetRate = SUPPORTED_MP3_RATES.includes(decoded.sampleRate as any)
      ? decoded.sampleRate
      : nearestSupportedMp3Rate(decoded.sampleRate);

    let workingBuffer = decoded;
    if (targetRate !== decoded.sampleRate && typeof OfflineAudioContext !== 'undefined') {
      const targetFrames = Math.max(1, Math.ceil(decoded.duration * targetRate));
      const offline = new OfflineAudioContext(1, targetFrames, targetRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      workingBuffer = await offline.startRendering();
    }

    const numChannels = workingBuffer.numberOfChannels;
    const len = workingBuffer.length;
    const mono = new Int16Array(len);
    const channelArrays = Array.from({ length: numChannels }, (_, idx) =>
      workingBuffer.getChannelData(idx)
    );

    for (let i = 0; i < len; i++) {
      let sum = 0;
      for (let c = 0; c < numChannels; c++) {
        sum += channelArrays[c][i];
      }
      const avg = Math.max(-1, Math.min(1, sum / numChannels));
      mono[i] = avg < 0 ? Math.round(avg * 0x8000) : Math.round(avg * 0x7fff);
    }

    return { sampleRate: workingBuffer.sampleRate, samples: mono };
  } finally {
    await ctx.close().catch(() => {});
  }
};

const encodeMonoInt16ToMp3Blob = async (
  samples: Int16Array,
  sampleRate: number,
  kbps: number = TARGET_SPEECH_KBPS
): Promise<Blob> => {
  const safeRate = SUPPORTED_MP3_RATES.includes(sampleRate as any)
    ? sampleRate
    : nearestSupportedMp3Rate(sampleRate);
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const encoder = new Mp3Encoder(1, safeRate, kbps);
  const mp3Parts: Uint8Array[] = [];

  let blockCount = 0;
  for (let i = 0; i < samples.length; i += MP3_FRAME_BLOCK) {
    const slice = samples.subarray(i, Math.min(i + MP3_FRAME_BLOCK, samples.length));
    const encoded = encoder.encodeBuffer(slice);
    if (encoded && encoded.length > 0) {
      mp3Parts.push(new Uint8Array(encoded));
    }
    blockCount += 1;
    if (blockCount % YIELD_FRAME_INTERVAL === 0) {
      await yieldToMainThread();
    }
  }

  const tail = encoder.flush();
  if (tail && tail.length > 0) {
    mp3Parts.push(new Uint8Array(tail));
  }

  const totalBytes = mp3Parts.reduce((acc, part) => acc + part.byteLength, 0);
  const merged = new Uint8Array(totalBytes);
  let cursor = 0;
  for (const part of mp3Parts) {
    merged.set(part, cursor);
    cursor += part.byteLength;
  }

  return new Blob([merged.buffer], { type: 'audio/mpeg' });
};

/**
 * Compress generated TTS audio (typically large uncompressed 24kHz PCM WAV)
 * into a compact 64kbps mono MP3 100% client-side before uploading directly to Tigris S3,
 * eliminating server load and reducing storage consumption by ~80-85%.
 */
export const compressAudioBlobClientSide = async (
  sourceBlob: Blob,
  mimeTypeHint?: string,
  targetKbps: number = TARGET_SPEECH_KBPS
): Promise<ClientAudioCompressionResult> => {
  const originalBytes = sourceBlob.size;
  const fallbackMime = (mimeTypeHint || sourceBlob.type || 'audio/wav').toLowerCase();

  // Already MP3 -> skip redundant compression when using default bitrate
  if ((fallbackMime.includes('mpeg') || fallbackMime.includes('mp3')) && targetKbps >= TARGET_SPEECH_KBPS) {
    return {
      blob: sourceBlob,
      mimeType: 'audio/mpeg',
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
    };
  }

  try {
    const arrayBuf = await sourceBlob.arrayBuffer();
    const parsedWav = parsePcm16Wav(arrayBuf);

    let sampleRate: number;
    let monoSamples: Int16Array;

    if (parsedWav) {
      sampleRate = parsedWav.sampleRate;
      monoSamples = extractMonoInt16FromWav(parsedWav);
    } else {
      const decoded = await decodeAnyAudioToMonoInt16(arrayBuf);
      sampleRate = decoded.sampleRate;
      monoSamples = decoded.samples;
    }

    if (monoSamples.length === 0) {
      return {
        blob: sourceBlob,
        mimeType: fallbackMime,
        compressed: false,
        originalBytes,
        finalBytes: originalBytes,
      };
    }

    const mp3Blob = await encodeMonoInt16ToMp3Blob(monoSamples, sampleRate, targetKbps);
    if (mp3Blob.size > 0 && mp3Blob.size < originalBytes) {
      return {
        blob: mp3Blob,
        mimeType: 'audio/mpeg',
        compressed: true,
        originalBytes,
        finalBytes: mp3Blob.size,
      };
    }

    return {
      blob: sourceBlob,
      mimeType: fallbackMime,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
    };
  } catch (err) {
    console.warn('[AudioCompressionService] Falling back to uncompressed audio blob:', err);
    return {
      blob: sourceBlob,
      mimeType: fallbackMime,
      compressed: false,
      originalBytes,
      finalBytes: originalBytes,
    };
  }
};
