import { AudioScriptTurn } from '../types/types';

export interface TurnTimingRange {
  startSec: number;
  endSec: number;
}

const estimateTurnSpeechWeight = (text: string, isLastTurn: boolean): number => {
  const cleaned = String(text || '').trim();
  if (!cleaned) return 1;

  const charCount = cleaned.replace(/\s+/g, '').length;
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;
  const sentenceStops = (cleaned.match(/[.!?]+/g) || []).length;
  const softPauses = (cleaned.match(/[,;:—–-]+/g) || []).length;
  const turnSwitchPause = isLastTurn ? 2 : 9;

  return Math.max(8, charCount + wordCount * 1.15 + sentenceStops * 7 + softPauses * 3 + turnSwitchPause);
};

export const computeTurnTimings = (
  turns: AudioScriptTurn[],
  totalDurationSec: number
): TurnTimingRange[] => {
  if (!Array.isArray(turns) || turns.length === 0) return [];

  const safeDuration = Number.isFinite(totalDurationSec) && totalDurationSec > 0
    ? totalDurationSec
    : turns.reduce((acc, t) => acc + Math.max(2, String(t.text || '').split(/\s+/).filter(Boolean).length * 0.42), 0);

  const allHaveExplicitBounds = turns.every(
    (t) =>
      typeof t.startSec === 'number' &&
      typeof t.endSec === 'number' &&
      Number.isFinite(t.startSec) &&
      Number.isFinite(t.endSec) &&
      t.endSec >= t.startSec
  );

  if (allHaveExplicitBounds) {
    const lastEnd = turns[turns.length - 1].endSec || safeDuration;
    const scale = lastEnd > 0 && Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? safeDuration / lastEnd
      : 1;
    return turns.map((t) => ({
      startSec: Number(t.startSec) * scale,
      endSec: Number(t.endSec) * scale,
    }));
  }

  const weights = turns.map((t, idx) =>
    estimateTurnSpeechWeight(t.text, idx === turns.length - 1)
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || 1;

  let cursor = 0;
  return weights.map((w, idx) => {
    const startSec = cursor;
    const isLast = idx === weights.length - 1;
    const slice = isLast ? Math.max(0, safeDuration - cursor) : (w / totalWeight) * safeDuration;
    const endSec = isLast ? safeDuration : cursor + slice;
    cursor = endSec;
    return { startSec, endSec };
  });
};

export const findActiveTurnIndex = (
  timings: TurnTimingRange[],
  currentTimeSec: number
): number => {
  if (!Array.isArray(timings) || timings.length === 0) return -1;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) return -1;

  for (let i = 0; i < timings.length; i++) {
    const range = timings[i];
    if (currentTimeSec >= range.startSec && currentTimeSec < range.endSec) {
      return i;
    }
  }

  const last = timings[timings.length - 1];
  if (last && currentTimeSec >= last.startSec) {
    return timings.length - 1;
  }
  return 0;
};

export const formatAudioTimestamp = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const whole = Math.floor(seconds);
  const hrs = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
};
