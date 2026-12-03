import { ConceptVideoBeat, ConceptVideoScene } from '../../types/types';

interface PauseInterval {
  startSec: number;
  endSec: number;
  centerSec: number;
  durationSec: number;
}

const estimateSpeechWeight = (text: string): number => {
  const clean = String(text || '').trim();
  if (!clean) return 1;
  const words = clean.split(/\s+/).filter(Boolean).length;
  const commas = (clean.match(/[,;:]/g) || []).length;
  const stops = (clean.match(/[.!?]/g) || []).length;
  return Math.max(2, words + commas * 0.4 + stops * 0.85);
};

/**
 * Detect genuine silence / breath pause intervals in decoded audio buffer
 * so scene & beat transitions snap to real pauses in spoken narration.
 */
const detectAudioPauses = (buffer: AudioBuffer): PauseInterval[] => {
  const channel = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const windowSize = Math.max(160, Math.floor(sampleRate * 0.02)); // 20ms windows
  const numWindows = Math.floor(channel.length / windowSize);
  if (numWindows === 0) return [];

  const rmsList = new Float32Array(numWindows);
  let maxRms = 0;
  for (let w = 0; w < numWindows; w++) {
    let sumSq = 0;
    const offset = w * windowSize;
    for (let i = 0; i < windowSize; i++) {
      const v = channel[offset + i];
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / windowSize);
    rmsList[w] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const silenceThreshold = Math.max(0.006, maxRms * 0.085);
  const minPauseWindows = 8; // >= 160ms genuine breath/sentence pause

  const pauses: PauseInterval[] = [];
  let inPause = false;
  let pauseStartIdx = 0;

  for (let w = 0; w < numWindows; w++) {
    const isSilent = rmsList[w] < silenceThreshold;
    if (isSilent && !inPause) {
      inPause = true;
      pauseStartIdx = w;
    } else if (!isSilent && inPause) {
      inPause = false;
      const len = w - pauseStartIdx;
      if (len >= minPauseWindows) {
        const startSec = (pauseStartIdx * windowSize) / sampleRate;
        const endSec = (w * windowSize) / sampleRate;
        pauses.push({
          startSec,
          endSec,
          centerSec: (startSec + endSec) / 2,
          durationSec: endSec - startSec,
        });
      }
    }
  }

  return pauses;
};

const snapBoundaryToPause = (
  targetSec: number,
  minAllowedSec: number,
  maxAllowedSec: number,
  pauses: PauseInterval[]
): number => {
  const maxDrift = 1.65;
  let bestSec = targetSec;
  let bestScore = Infinity;

  for (const p of pauses) {
    if (p.centerSec < minAllowedSec || p.centerSec > maxAllowedSec) continue;
    const dist = Math.abs(p.centerSec - targetSec);
    if (dist > maxDrift) continue;
    const score = dist - Math.min(0.45, p.durationSec * 0.5);
    if (score < bestScore) {
      bestScore = score;
      bestSec = p.centerSec;
    }
  }

  return Math.max(minAllowedSec, Math.min(maxAllowedSec, bestSec));
};

/**
 * Align scenes and sub-scene beats proportionally and snap boundaries
 * to real audio pauses when an audio Blob is available.
 */
export const alignScenesAndBeatsWithAudio = async (
  scenes: ConceptVideoScene[],
  audioBlob?: Blob | null
): Promise<{ scenes: ConceptVideoScene[]; totalDurationSec: number }> => {
  if (!scenes || scenes.length === 0) {
    return { scenes: [], totalDurationSec: 0 };
  }

  let measuredDurationSec: number | null = null;
  let pauses: PauseInterval[] = [];

  if (audioBlob && audioBlob.size > 0 && typeof window !== 'undefined') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      try {
        const buf = await audioBlob.arrayBuffer();
        const decoded = await ctx.decodeAudioData(buf.slice(0));
        if (Number.isFinite(decoded.duration) && decoded.duration > 0) {
          measuredDurationSec = decoded.duration;
          pauses = detectAudioPauses(decoded);
        }
      } catch {
        // Fallback smoothly to estimated duration
      } finally {
        await ctx.close().catch(() => {});
      }
    }
  }

  const fallbackTotal = scenes.reduce(
    (acc, sc) => acc + Math.max(2.5, sc.durationSec || 5),
    0
  );
  const totalSec = measuredDurationSec || fallbackTotal;

  const sceneWeights = scenes.map((sc) => estimateSpeechWeight(sc.narration));
  const totalWeight = sceneWeights.reduce((a, b) => a + b, 0) || 1;

  const rawEnds: number[] = [];
  let accWeight = 0;
  for (let i = 0; i < scenes.length; i++) {
    accWeight += sceneWeights[i];
    rawEnds.push((accWeight / totalWeight) * totalSec);
  }

  const snappedEnds: number[] = [];
  let prevEnd = 0;
  for (let i = 0; i < scenes.length; i++) {
    if (i === scenes.length - 1) {
      snappedEnds.push(totalSec);
      break;
    }
    const minEnd = prevEnd + 1.8;
    const maxEnd = Math.max(minEnd + 0.5, rawEnds[i] + 1.6);
    const aligned =
      pauses.length > 0
        ? snapBoundaryToPause(rawEnds[i], minEnd, Math.min(totalSec - 1.5, maxEnd), pauses)
        : rawEnds[i];
    snappedEnds.push(aligned);
    prevEnd = aligned;
  }

  const alignedScenes = scenes.map((sc, idx) => {
    const startSec = idx === 0 ? 0 : snappedEnds[idx - 1];
    const endSec = snappedEnds[idx];
    const durationSec = Math.max(1.5, endSec - startSec);

    const rawBeats = sc.beats && sc.beats.length > 0 ? sc.beats : [];
    let alignedBeats: ConceptVideoBeat[] | undefined;

    if (rawBeats.length > 0) {
      const beatWeights = rawBeats.map((b) => estimateSpeechWeight(b.narration));
      const beatTotalWeight = beatWeights.reduce((a, b) => a + b, 0) || 1;
      let bCursor = startSec;
      let bWeightAcc = 0;

      alignedBeats = rawBeats.map((beat, bIdx) => {
        bWeightAcc += beatWeights[bIdx];
        const rawBeatEnd = startSec + (bWeightAcc / beatTotalWeight) * durationSec;
        const beatEnd =
          bIdx === rawBeats.length - 1
            ? endSec
            : pauses.length > 0
            ? snapBoundaryToPause(
                rawBeatEnd,
                bCursor + 0.8,
                Math.min(endSec - 0.6, rawBeatEnd + 1.1),
                pauses
              )
            : rawBeatEnd;

        const outBeat: ConceptVideoBeat = {
          ...beat,
          startSec: Math.round(bCursor * 100) / 100,
          endSec: Math.round(beatEnd * 100) / 100,
        };
        bCursor = beatEnd;
        return outBeat;
      });
    }

    return {
      ...sc,
      startSec: Math.round(startSec * 100) / 100,
      endSec: Math.round(endSec * 100) / 100,
      durationSec: Math.round(durationSec * 100) / 100,
      beats: alignedBeats,
    };
  });

  return {
    scenes: alignedScenes,
    totalDurationSec: Math.round(totalSec * 100) / 100,
  };
};

/**
 * Align a single scene's beats strictly against its own decoded AudioBuffer
 * starting at `sceneStartSec`, avoiding cross-scene cumulative drift.
 */
export const alignSingleSceneBeatsWithBuffer = (
  scene: ConceptVideoScene,
  buffer: AudioBuffer,
  sceneStartSec: number,
  trailingGapSec = 0
): ConceptVideoScene => {
  const spokenDur = Math.max(1.2, buffer.duration);
  const spokenEndSec = sceneStartSec + spokenDur;
  const totalSceneEndSec = spokenEndSec + Math.max(0, trailingGapSec);
  const pauses = detectAudioPauses(buffer).map((p) => ({
    startSec: sceneStartSec + p.startSec,
    endSec: sceneStartSec + p.endSec,
    centerSec: sceneStartSec + p.centerSec,
    durationSec: p.durationSec,
  }));

  const rawBeats = scene.beats && scene.beats.length > 0 ? scene.beats : [];
  let alignedBeats: ConceptVideoBeat[] | undefined;

  if (rawBeats.length > 0) {
    const beatWeights = rawBeats.map((b) => estimateSpeechWeight(b.narration));
    const beatTotalWeight = beatWeights.reduce((a, b) => a + b, 0) || 1;
    let bCursor = sceneStartSec;
    let bWeightAcc = 0;

    alignedBeats = rawBeats.map((beat, bIdx) => {
      bWeightAcc += beatWeights[bIdx];
      const rawBeatEnd = sceneStartSec + (bWeightAcc / beatTotalWeight) * spokenDur;
      const beatEnd =
        bIdx === rawBeats.length - 1
          ? spokenEndSec
          : pauses.length > 0
          ? snapBoundaryToPause(
              rawBeatEnd,
              bCursor + 0.75,
              Math.min(spokenEndSec - 0.5, rawBeatEnd + 1.05),
              pauses
            )
          : rawBeatEnd;

      const outBeat: ConceptVideoBeat = {
        ...beat,
        startSec: Math.round(bCursor * 100) / 100,
        endSec: Math.round(beatEnd * 100) / 100,
      };
      bCursor = beatEnd;
      return outBeat;
    });
  }

  return {
    ...scene,
    startSec: Math.round(sceneStartSec * 100) / 100,
    endSec: Math.round(totalSceneEndSec * 100) / 100,
    durationSec: Math.round((totalSceneEndSec - sceneStartSec) * 100) / 100,
    beats: alignedBeats,
  };
};

