import { ConceptVideoScene } from '../../types/types';
import {
  CompiledWhiteboardScene,
  CompiledWhiteboardVideo,
  WhiteboardOp,
  WhiteboardPalette,
} from './whiteboardLayoutEngine';

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

const easeInOutQuad = (t: number): number =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

export const findActiveWhiteboardScene = (
  scenes: CompiledWhiteboardScene[],
  currentTimeSec: number
): { compiled: CompiledWhiteboardScene; index: number } => {
  if (!scenes || scenes.length === 0) {
    throw new Error('No whiteboard scenes available.');
  }
  const t = Math.max(0, currentTimeSec);
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i].scene;
    if (t >= sc.startSec && t < sc.endSec) {
      return { compiled: scenes[i], index: i };
    }
  }
  const lastIdx = scenes.length - 1;
  if (t >= scenes[lastIdx].scene.startSec) {
    return { compiled: scenes[lastIdx], index: lastIdx };
  }
  return { compiled: scenes[0], index: 0 };
};

export const findActiveVideoScene = (
  scenes: ConceptVideoScene[],
  currentTimeSec: number
): { scene: ConceptVideoScene; index: number } => {
  if (!scenes || scenes.length === 0) {
    throw new Error('No scenes available.');
  }
  const t = Math.max(0, currentTimeSec);
  for (let i = 0; i < scenes.length; i++) {
    const sc = scenes[i];
    if (t >= sc.startSec && t < sc.endSec) {
      return { scene: sc, index: i };
    }
  }
  const lastIdx = scenes.length - 1;
  if (t >= scenes[lastIdx].startSec) {
    return { scene: scenes[lastIdx], index: lastIdx };
  }
  return { scene: scenes[0], index: 0 };
};

const samplePointAlongOp = (
  op: WhiteboardOp,
  progress: number
): { x: number; y: number } => {
  const p = clamp01(progress);
  if (op.kind === 'text-line') {
    const baseX = op.x ?? 72;
    const baseY = (op.y ?? 200) + (op.height ?? 20) * 0.68;
    const w = op.width ?? 180;
    const startX = op.align === 'center' ? baseX - w / 2 : baseX;
    const waveFreq = Math.max(4, (op.text?.length || 10) * 0.45);
    const waveOffset = p > 0.02 && p < 0.98 ? Math.sin(p * Math.PI * waveFreq) * 4 : 0;
    return { x: startX + w * p, y: baseY + waveOffset };
  }

  const samples = op.samples;
  if (!samples || samples.length === 0) {
    return { x: 640, y: 360 };
  }
  if (samples.length === 1) return samples[0];

  const scaled = p * (samples.length - 1);
  const idx = Math.min(samples.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = samples[idx];
  const b = samples[idx + 1];
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
  };
};

/**
 * Draw an expressive vector marker/hand icon right at the active drawing tip (penX, penY).
 */
const drawMarkerHandCursor = (
  ctx: CanvasRenderingContext2D,
  penX: number,
  penY: number,
  palette: WhiteboardPalette,
  nibColor: string
) => {
  ctx.save();
  ctx.translate(penX, penY);

  ctx.fillStyle = nibColor;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.arc(0, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.rotate(-0.42);

  // Marker nib
  ctx.fillStyle = nibColor;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(10, 4);
  ctx.lineTo(6, 11);
  ctx.closePath();
  ctx.fill();

  // Marker barrel
  ctx.fillStyle = palette.isDark ? '#E2E8F0' : '#FFFFFF';
  ctx.strokeStyle = '#1E293B';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(7, 3, 66, 14, 4);
  ctx.fill();
  ctx.stroke();

  // Accent cap stripe on marker
  ctx.fillStyle = nibColor;
  ctx.fillRect(14, 4, 14, 12);

  // Stylized minimalist hand gripping the marker barrel
  ctx.fillStyle = '#FDBA74';
  ctx.strokeStyle = '#7C2D12';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(28, -2, 34, 24, 10);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
};

const getActiveWhiteboardCaption = (
  scene: ConceptVideoScene,
  currentTimeSec: number
): string => {
  const beats = scene.beats;
  if (beats && beats.length > 0) {
    for (let i = 0; i < beats.length; i++) {
      const b = beats[i];
      if (
        b.startSec !== undefined &&
        b.endSec !== undefined &&
        currentTimeSec >= b.startSec &&
        currentTimeSec < b.endSec
      ) {
        return b.narration;
      }
    }
    const lastBeat = beats[beats.length - 1];
    if (lastBeat?.narration && currentTimeSec >= (lastBeat.startSec ?? scene.startSec)) {
      return lastBeat.narration;
    }
  }

  const clean = String(scene.narration || '').trim();
  if (!clean) return '';
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return clean;

  const sceneDur = Math.max(0.5, scene.endSec - scene.startSec || scene.durationSec || 5);
  const progress = clamp01((currentTimeSec - scene.startSec) / sceneDur);
  const totalChars = sentences.reduce((acc, s) => acc + s.length, 0) || 1;
  let acc = 0;
  for (let i = 0; i < sentences.length; i++) {
    acc += sentences[i].length / totalChars;
    if (progress <= acc || i === sentences.length - 1) {
      return sentences[i];
    }
  }
  return sentences[sentences.length - 1];
};

/**
 * Pure deterministic time-driven renderer f(timeSec) for the Whiteboard Stage.
 * Safe for real-time 60fps Canvas playback, scrubbing, pausing, and faster-than-realtime MP4 export.
 */
export const renderWhiteboardFrame = (
  ctx: CanvasRenderingContext2D,
  compiledVideo: CompiledWhiteboardVideo,
  currentTimeSec: number,
  width = 1280,
  height = 720,
  options?: { showSubtitles?: boolean }
) => {
  const { palette, video, scenes } = compiledVideo;
  const { compiled, index } = findActiveWhiteboardScene(scenes, currentTimeSec);
  const scene = compiled.scene;
  const totalProgress = clamp01(currentTimeSec / Math.max(1, video.totalDurationSec));

  // 1. Board Backdrop & Dot Grid
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = palette.boardPaper;
  ctx.strokeStyle = palette.gridDot;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(18, 16, width - 36, height - 32, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = palette.gridDot;
  for (let gx = 48; gx < width - 36; gx += 44) {
    for (let gy = 56; gy < height - 48; gy += 44) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  // 2. Top Progress Rail & Breadcrumb Header
  ctx.fillStyle = palette.gridDot;
  ctx.fillRect(0, 0, width, 4);
  ctx.fillStyle = palette.accentAmber;
  ctx.fillRect(0, 0, width * totalProgress, 4);

  ctx.fillStyle = palette.inkMuted;
  ctx.font = '600 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(video.title.slice(0, 68), 72, 38);

  const counterLabel = `SCENE ${index + 1} / ${scenes.length}`;
  ctx.font = '700 12px Inter, system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(counterLabel, width - 72, 38);

  // 3. Replay & Animate Whiteboard Operations up to currentTimeSec
  let activePen: { x: number; y: number; color: string } | null = null;
  let prevCompletedOp: WhiteboardOp | null = null;
  let nextUpcomingOp: WhiteboardOp | null = null;

  for (const op of compiled.ops) {
    if (currentTimeSec < op.startSec) {
      if (!nextUpcomingOp) nextUpcomingOp = op;
      continue;
    }

    const dur = Math.max(0.05, op.endSec - op.startSec);
    const p = clamp01((currentTimeSec - op.startSec) / dur);

    if (op.kind === 'fill-path' && op.path2d) {
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.75 * p;
      ctx.fillStyle = op.fillColor || op.strokeColor;
      ctx.fill(op.path2d);
      ctx.restore();
      if (p >= 1) prevCompletedOp = op;
      continue;
    }

    if (op.kind === 'stroke-path' && op.path2d) {
      const len = Math.max(1, op.totalLength || 100);
      ctx.save();
      ctx.strokeStyle = op.strokeColor;
      ctx.lineWidth = op.strokeWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (p < 1) {
        ctx.setLineDash([len * p, len + 12]);
        ctx.stroke(op.path2d);
        if (op.fillColor && p > 0.42) {
          ctx.globalAlpha = Math.min(1, (p - 0.42) / 0.58);
          ctx.fillStyle = op.fillColor;
          ctx.fill(op.path2d);
        }
        const pt = samplePointAlongOp(op, p);
        activePen = { x: pt.x, y: pt.y, color: op.strokeColor };
      } else {
        ctx.setLineDash([]);
        ctx.stroke(op.path2d);
        if (op.fillColor) {
          ctx.fillStyle = op.fillColor;
          ctx.fill(op.path2d);
        }
        prevCompletedOp = op;
      }
      ctx.restore();
      continue;
    }

    if (op.kind === 'text-line' && op.text && op.font) {
      ctx.save();
      ctx.font = op.font;
      ctx.fillStyle = op.strokeColor;
      ctx.textAlign = op.align || 'left';
      ctx.textBaseline = 'top';

      const baseX = op.x ?? 72;
      const baseY = op.y ?? 200;
      const lineW = (op.width ?? 300) + 16;
      const lineH = op.height ?? 26;
      const leftBound = op.align === 'center' ? baseX - lineW / 2 : baseX - 4;

      if (p < 1) {
        ctx.beginPath();
        ctx.rect(leftBound, baseY - 4, lineW * p, lineH + 10);
        ctx.clip();
        ctx.fillText(op.text, baseX, baseY);

        const pt = samplePointAlongOp(op, p);
        activePen = { x: pt.x, y: pt.y, color: palette.accentBlue };
      } else {
        ctx.fillText(op.text, baseX, baseY);
        prevCompletedOp = op;
      }
      ctx.restore();
    }
  }

  // Smoothly move marker hand between strokes during short gaps
  if (!activePen && prevCompletedOp && nextUpcomingOp) {
    const gap = nextUpcomingOp.startSec - prevCompletedOp.endSec;
    if (gap > 0 && gap <= 1.2 && currentTimeSec < scene.endSec - 0.25) {
      const moveFrac = easeInOutQuad((currentTimeSec - prevCompletedOp.endSec) / gap);
      const fromPt = samplePointAlongOp(prevCompletedOp, 1);
      const toPt = samplePointAlongOp(nextUpcomingOp, 0);
      activePen = {
        x: fromPt.x + (toPt.x - fromPt.x) * moveFrac,
        y: fromPt.y + (toPt.y - fromPt.y) * moveFrac,
        color: nextUpcomingOp.strokeColor,
      };
    }
  }

  if (activePen) {
    drawMarkerHandCursor(ctx, activePen.x, activePen.y, palette, activePen.color);
  }

  // 4. Synchronized Spoken Subtitles Bar
  if (options?.showSubtitles !== false && scene.narration) {
    const caption = getActiveWhiteboardCaption(scene, currentTimeSec);
    if (caption) {
      const barW = width - 160;
      const barH = 72;
      const barX = 80;
      const barY = height - barH - 22;

      ctx.fillStyle = palette.captionBg;
      ctx.beginPath();
      ctx.roundRect(barX, barY, barW, barH, 14);
      ctx.fill();

      ctx.fillStyle = palette.captionText;
      ctx.font = '600 17px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      const words = caption.split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        const test = cur ? `${cur} ${w}` : w;
        if (ctx.measureText(test).width <= barW - 48) {
          cur = test;
        } else {
          if (cur) lines.push(cur);
          cur = w;
          if (lines.length === 2) break;
        }
      }
      if (cur && lines.length < 2) lines.push(cur);
      lines.forEach((ln, idx) => {
        ctx.fillText(ln, width / 2, barY + 14 + idx * 24);
      });
    }
  }
};
