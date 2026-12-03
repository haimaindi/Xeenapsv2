import type { Font } from 'opentype.js';
import type { RoughGenerator } from 'roughjs/bin/generator';
import {
  ConceptVideoBeat,
  ConceptVideoItem,
  ConceptVideoScene,
  ConceptVideoTheme,
} from '../../types/types';
import {
  computePathLengthAndSamples,
  loadMathJaxPathCompiler,
  loadRoughGenerator,
  loadWhiteboardHandFont,
} from './whiteboardAssetLoader';
import {
  serializeFontPathCommands,
  transformSvgPathData,
} from './svgPathGeometry';
import { compileSvgIllustrationToWhiteboardOps } from './svgToWhiteboardCompiler';

export interface WhiteboardPalette {
  background: string;
  boardPaper: string;
  surface: string;
  border: string;
  inkPrimary: string;
  inkSecondary: string;
  inkMuted: string;
  accentBlue: string;
  accentAmber: string;
  accentGreen: string;
  accentViolet: string;
  accentRose: string;
  gridDot: string;
  captionBg: string;
  captionText: string;
  isDark: boolean;
}

export const getWhiteboardPalette = (theme: ConceptVideoTheme): WhiteboardPalette => {
  if (theme === 'academic-light') {
    return {
      background: '#F8FAFC',
      boardPaper: '#FFFFFF',
      surface: '#F1F5F9',
      border: '#334155',
      inkPrimary: '#0F172A',
      inkSecondary: '#004A74',
      inkMuted: '#475569',
      accentBlue: '#0284C7',
      accentAmber: '#D97706',
      accentGreen: '#059669',
      accentViolet: '#7C3AED',
      accentRose: '#E11D48',
      gridDot: 'rgba(15, 23, 42, 0.08)',
      captionBg: 'rgba(15, 23, 42, 0.90)',
      captionText: '#FFFFFF',
      isDark: false,
    };
  }
  if (theme === 'blueprint-navy') {
    return {
      background: '#00223B',
      boardPaper: '#002B49',
      surface: '#003B64',
      border: '#7DD3FC',
      inkPrimary: '#FFFFFF',
      inkSecondary: '#FED400',
      inkMuted: '#BAE6FD',
      accentBlue: '#38BDF8',
      accentAmber: '#FED400',
      accentGreen: '#34D399',
      accentViolet: '#C4B5FD',
      accentRose: '#FB7185',
      gridDot: 'rgba(125, 211, 252, 0.14)',
      captionBg: 'rgba(0, 14, 28, 0.92)',
      captionText: '#FFFFFF',
      isDark: true,
    };
  }
  // chalkboard-dark
  return {
    background: '#111827',
    boardPaper: '#182232',
    surface: '#1F2937',
    border: '#94A3B8',
    inkPrimary: '#F8FAFC',
    inkSecondary: '#FED400',
    inkMuted: '#CBD5E1',
    accentBlue: '#38BDF8',
    accentAmber: '#FED400',
    accentGreen: '#34D399',
    accentViolet: '#A78BFA',
    accentRose: '#FB7185',
    gridDot: 'rgba(226, 232, 240, 0.09)',
    captionBg: 'rgba(6, 10, 18, 0.92)',
    captionText: '#FFFFFF',
    isDark: true,
  };
};

const pickAccentColor = (palette: WhiteboardPalette, accent?: string): string => {
  if (accent === 'emerald') return palette.accentGreen;
  if (accent === 'amber') return palette.accentAmber;
  if (accent === 'violet') return palette.accentViolet;
  if (accent === 'rose') return palette.accentRose;
  return palette.accentBlue;
};

export type WhiteboardOpKind = 'stroke-path' | 'fill-path' | 'text-line';

export interface WhiteboardOp {
  id: string;
  kind: WhiteboardOpKind;
  startSec: number;
  endSec: number;
  strokeColor: string;
  fillColor?: string;
  strokeWidth: number;
  pathD?: string;
  path2d?: Path2D;
  totalLength?: number;
  samples?: Array<{ x: number; y: number }>;
  text?: string;
  font?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  align?: 'left' | 'center';
}

export interface CompiledWhiteboardScene {
  scene: ConceptVideoScene;
  index: number;
  ops: WhiteboardOp[];
}

export interface CompiledWhiteboardVideo {
  video: ConceptVideoItem;
  palette: WhiteboardPalette;
  scenes: CompiledWhiteboardScene[];
}

interface PendingPrimitive {
  kind: WhiteboardOpKind;
  strokeColor: string;
  fillColor?: string;
  strokeWidth: number;
  pathD?: string;
  text?: string;
  font?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  align?: 'left' | 'center';
  weight: number;
}

const createMeasureCtx = (): CanvasRenderingContext2D | null => {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  return c.getContext('2d');
};

const wrapTextWords = (
  ctx: CanvasRenderingContext2D | null,
  text: string,
  font: string,
  maxWidth: number,
  maxLines: number
): string[] => {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  if (ctx) ctx.font = font;

  const lines: string[] = [];
  let current = '';
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    const width = ctx ? ctx.measureText(candidate).width : candidate.length * 9;
    if (width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
};

const buildSvgPath2D = (d: string): Path2D | undefined => {
  if (typeof Path2D === 'undefined') return undefined;
  try {
    return new Path2D(d);
  } catch {
    return undefined;
  }
};

const schedulePrimitivesIntoWindow = (
  sceneId: string,
  prefix: string,
  primitives: PendingPrimitive[],
  winStartSec: number,
  winEndSec: number
): WhiteboardOp[] => {
  if (primitives.length === 0) return [];
  const totalWindow = Math.max(0.45, winEndSec - winStartSec);
  const drawPortion = Math.min(totalWindow * 0.88, totalWindow);
  const totalWeight = primitives.reduce((acc, p) => acc + Math.max(0.2, p.weight), 0) || 1;

  let cursor = winStartSec;
  return primitives.map((prim, idx) => {
    const dur = Math.max(0.025, (Math.max(0.15, prim.weight) / totalWeight) * drawPortion);
    const opStart = cursor;
    const opEnd = Math.min(winEndSec - 0.015, cursor + dur);
    cursor = Math.min(winEndSec - 0.03, opStart + dur * 0.88);

    if (prim.pathD) {
      const { totalLength, samples } = computePathLengthAndSamples(prim.pathD, 20);
      return {
        id: `${sceneId}_${prefix}_${idx}`,
        kind: prim.kind,
        startSec: opStart,
        endSec: Math.max(opStart + 0.12, opEnd),
        strokeColor: prim.strokeColor,
        fillColor: prim.fillColor,
        strokeWidth: prim.strokeWidth,
        pathD: prim.pathD,
        path2d: buildSvgPath2D(prim.pathD),
        totalLength,
        samples,
      };
    }

    return {
      id: `${sceneId}_${prefix}_${idx}`,
      kind: 'text-line',
      startSec: opStart,
      endSec: Math.max(opStart + 0.16, opEnd),
      strokeColor: prim.strokeColor,
      strokeWidth: prim.strokeWidth,
      text: prim.text,
      font: prim.font,
      x: prim.x,
      y: prim.y,
      width: prim.width,
      height: prim.height,
      align: prim.align,
    };
  });
};

const addRoughDrawablePaths = (
  out: PendingPrimitive[],
  rg: RoughGenerator,
  drawable: ReturnType<RoughGenerator['rectangle']>,
  strokeColor: string,
  fillColor?: string,
  defaultWeight = 1.1
) => {
  const pathsInfo = rg.toPaths(drawable);
  for (const pInfo of pathsInfo) {
    if (!pInfo.d) continue;
    const isFill = pInfo.fill && pInfo.fill !== 'none';
    out.push({
      kind: isFill ? 'fill-path' : 'stroke-path',
      strokeColor: pInfo.stroke && pInfo.stroke !== 'none' ? pInfo.stroke : strokeColor,
      fillColor: isFill ? fillColor || pInfo.fill : undefined,
      strokeWidth: pInfo.strokeWidth || 2.2,
      pathD: pInfo.d,
      weight: isFill ? defaultWeight * 0.65 : defaultWeight,
    });
  }
};

const addHandArrowPrimitives = (
  out: PendingPrimitive[],
  rg: RoughGenerator,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  seed: number
) => {
  addRoughDrawablePaths(
    out,
    rg,
    rg.line(x1, y1, x2, y2, { stroke: color, strokeWidth: 2.5, roughness: 1.4, seed }),
    color,
    undefined,
    0.7
  );
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const headLen = 12;
  const ax1 = x2 - headLen * Math.cos(angle - Math.PI / 6);
  const ay1 = y2 - headLen * Math.sin(angle - Math.PI / 6);
  const ax2 = x2 - headLen * Math.cos(angle + Math.PI / 6);
  const ay2 = y2 - headLen * Math.sin(angle + Math.PI / 6);
  addRoughDrawablePaths(
    out,
    rg,
    rg.linearPath(
      [
        [ax1, ay1],
        [x2, y2],
        [ax2, ay2],
      ],
      { stroke: color, strokeWidth: 2.5, roughness: 1.1, seed: seed + 1 }
    ),
    color,
    undefined,
    0.45
  );
};

/**
 * Convert short handwritten headings/labels into opentype.js SVG vector `<path>` outlines
 * grouped word-by-word so the marker hand traces real calligraphic strokes.
 */
const addHandTextPrimitives = (
  out: PendingPrimitive[],
  font: Font | null,
  ctx: CanvasRenderingContext2D | null,
  text: string,
  x: number,
  baselineY: number,
  fontSize: number,
  color: string,
  align: 'left' | 'center' = 'left',
  weightScale = 1,
  maxWidth = 1080
) => {
  const clean = String(text || '').trim();
  if (!clean) return;

  if (!font) {
    const fallbackFont = `700 ${fontSize}px Inter, system-ui, sans-serif`;
    const w = ctx ? ((ctx.font = fallbackFont), ctx.measureText(clean).width) : clean.length * fontSize * 0.52;
    out.push({
      kind: 'text-line',
      strokeColor: color,
      strokeWidth: 1,
      text: clean,
      font: fallbackFont,
      x,
      y: baselineY - fontSize * 0.8,
      width: Math.min(maxWidth, w),
      height: fontSize * 1.15,
      align,
      weight: Math.max(0.6, clean.length * 0.08 * weightScale),
    });
    return;
  }

  let effectiveSize = fontSize;
  let totalAdvance = font.getAdvanceWidth(clean, effectiveSize);
  if (totalAdvance > maxWidth && totalAdvance > 0) {
    effectiveSize = Math.max(14, Math.floor(effectiveSize * (maxWidth / totalAdvance)));
    totalAdvance = font.getAdvanceWidth(clean, effectiveSize);
  }

  let cursorX = align === 'center' ? x - totalAdvance / 2 : x;
  const glyphs = font.stringToGlyphs(clean);
  const scale = effectiveSize / (font.unitsPerEm || 1000);

  for (let gIdx = 0; gIdx < glyphs.length; gIdx++) {
    const glyph = glyphs[gIdx];
    const ch = clean[gIdx] || '';
    const adv = (glyph.advanceWidth || 0) * scale;
    const kerning =
      gIdx > 0 ? font.getKerningValue(glyphs[gIdx - 1], glyph) * scale : 0;
    cursorX += kerning;

    if (ch.trim().length > 0) {
      const pathObj = glyph.getPath(cursorX, baselineY, effectiveSize);
      const d = serializeFontPathCommands(pathObj.commands);
      if (d && d.length > 4) {
        out.push({
          kind: 'stroke-path',
          strokeColor: color,
          fillColor: color,
          strokeWidth: Math.max(1.15, effectiveSize * 0.04),
          pathD: d,
          weight: Math.max(0.15, 0.22 * weightScale),
        });
      }
    }
    cursorX += adv;
  }
};

const addBodyTextLines = (
  out: PendingPrimitive[],
  ctx: CanvasRenderingContext2D | null,
  text: string,
  x: number,
  topY: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  maxLines: number,
  color: string,
  align: 'left' | 'center' = 'left',
  weightPerLine = 0.85
) => {
  const font = `500 ${fontSize}px Inter, system-ui, sans-serif`;
  const lines = wrapTextWords(ctx, text, font, maxWidth, maxLines);
  lines.forEach((line, idx) => {
    const w = ctx ? ((ctx.font = font), ctx.measureText(line).width) : line.length * fontSize * 0.5;
    out.push({
      kind: 'text-line',
      strokeColor: color,
      strokeWidth: 1,
      text: line,
      font,
      x,
      y: topY + idx * lineHeight,
      width: w,
      height: lineHeight,
      align,
      weight: weightPerLine,
    });
  });
};

const buildBeatSlots = (scene: ConceptVideoScene): Array<{
  beat: ConceptVideoBeat;
  startSec: number;
  endSec: number;
}> => {
  const sceneStart = scene.startSec;
  const sceneEnd = Math.max(sceneStart + 1.5, scene.endSec || sceneStart + scene.durationSec || 5);
  const beats = scene.beats && scene.beats.length > 0 ? scene.beats : null;
  if (!beats) return [];

  return beats.map((b, idx) => {
    if (b.startSec !== undefined && b.endSec !== undefined && b.endSec > b.startSec) {
      return { beat: b, startSec: b.startSec, endSec: b.endSec };
    }
    const fracA = idx / beats.length;
    const fracB = (idx + 1) / beats.length;
    const dur = sceneEnd - sceneStart;
    return {
      beat: b,
      startSec: sceneStart + fracA * dur,
      endSec: sceneStart + fracB * dur,
    };
  });
};

const findBeatSlotForTarget = (
  scene: ConceptVideoScene,
  slots: Array<{ beat: ConceptVideoBeat; startSec: number; endSec: number }>,
  target: ConceptVideoBeat['focusTarget'],
  index: number,
  fallbackFracStart: number,
  fallbackFracEnd: number
): { startSec: number; endSec: number } => {
  const sceneStart = scene.startSec;
  const sceneDur = Math.max(1.5, scene.endSec - sceneStart);

  if (slots.length > 0) {
    const exact = slots.find(
      (s) => s.beat.focusTarget === target && (s.beat.focusIndex ?? 0) === index
    );
    if (exact) return { startSec: exact.startSec, endSec: exact.endSec };

    const byTarget = slots.filter((s) => s.beat.focusTarget === target);
    if (byTarget.length > 0) {
      const picked = byTarget[index % byTarget.length];
      return { startSec: picked.startSec, endSec: picked.endSec };
    }
  }

  return {
    startSec: sceneStart + fallbackFracStart * sceneDur,
    endSec: sceneStart + fallbackFracEnd * sceneDur,
  };
};

/**
 * Compile an entire ConceptVideoItem into deterministic 1280x720 Whiteboard Stroke Ops.
 * Supports both new Beat-based storyboards and legacy v1 ConceptVideoItems cleanly.
 */
export const compileConceptVideoToWhiteboard = async (
  video: ConceptVideoItem
): Promise<CompiledWhiteboardVideo> => {
  const [font, rg, mjCompiler] = await Promise.all([
    loadWhiteboardHandFont(),
    loadRoughGenerator(),
    loadMathJaxPathCompiler(),
  ]);

  const ctx = createMeasureCtx();
  const palette = getWhiteboardPalette(video.theme);
  const width = 1280;
  const height = 720;
  const padX = 72;

  const compiledScenes: CompiledWhiteboardScene[] = video.scenes.map((scene, sIdx) => {
    const ops: WhiteboardOp[] = [];
    const sceneStart = scene.startSec;
    const sceneEnd = Math.max(sceneStart + 1.5, scene.endSec || sceneStart + scene.durationSec || 5);
    const sceneDur = sceneEnd - sceneStart;
    const slots = buildBeatSlots(scene);

    // 1. Header Banner (Badge + Headline + Hand-Drawn Underline) drawn smoothly at scene start
    const headerWinEnd = Math.min(sceneEnd - 0.5, sceneStart + Math.min(1.05, sceneDur * 0.14));
    const headerPrims: PendingPrimitive[] = [];

    if (scene.badge) {
      const badgeText = scene.badge.toUpperCase().slice(0, 32);
      const measuredBadgeW = font
        ? font.getAdvanceWidth(badgeText, 15)
        : badgeText.length * 9;
      const badgeW = Math.min(width - padX * 2, Math.max(150, measuredBadgeW + 34));
      addRoughDrawablePaths(
        headerPrims,
        rg,
        rg.rectangle(padX, 62, badgeW, 30, {
          stroke: palette.accentAmber,
          fill: palette.surface,
          fillStyle: 'solid',
          strokeWidth: 1.8,
          roughness: 1.25,
          seed: 100 + sIdx,
        }),
        palette.accentAmber,
        palette.surface,
        0.7
      );
      addHandTextPrimitives(
        headerPrims,
        font,
        ctx,
        badgeText,
        padX + 16,
        82,
        15,
        palette.accentAmber,
        'left',
        0.5,
        badgeW - 28
      );
    }

    const headY = scene.badge ? 128 : 102;
    const isTitleHook = scene.layout === 'title-hook';

    if (!isTitleHook) {
      const maxHeadW = width - padX * 2;
      const measuredHeadW = font
        ? Math.min(maxHeadW, font.getAdvanceWidth(scene.headline, 36))
        : Math.min(maxHeadW, scene.headline.length * 19);
      const underlineW = Math.max(260, Math.min(maxHeadW, measuredHeadW + 18));

      addHandTextPrimitives(
        headerPrims,
        font,
        ctx,
        scene.headline,
        padX,
        headY,
        36,
        palette.inkPrimary,
        'left',
        0.9,
        maxHeadW
      );
      addRoughDrawablePaths(
        headerPrims,
        rg,
        rg.line(padX, headY + 14, padX + underlineW, headY + 14, {
          stroke: palette.accentBlue,
          strokeWidth: 3,
          roughness: 1.35,
          seed: 200 + sIdx,
        }),
        palette.accentBlue,
        undefined,
        0.55
      );
    }

    ops.push(
      ...schedulePrimitivesIntoWindow(scene.id, 'hdr', headerPrims, sceneStart, headerWinEnd)
    );

    // Begin Beat 0 strokes promptly right as the header wraps up
    const contentStart = Math.max(sceneStart + 0.18, headerWinEnd - 0.3);
    const contentEnd = Math.max(contentStart + 0.8, sceneEnd - 0.15);
    const bodyTopY = headY + 34;

    // 2. Layout-Specific Deterministic Stroke Choreography
    if (scene.layout === 'title-hook') {
      const hookMainPrims: PendingPrimitive[] = [];
      addRoughDrawablePaths(
        hookMainPrims,
        rg,
        rg.rectangle(104, 146, width - 208, 370, {
          stroke: palette.accentBlue,
          strokeWidth: 2.5,
          roughness: 1.6,
          seed: 310 + sIdx,
        }),
        palette.accentBlue,
        undefined,
        1.2
      );

      const hookWords = String(scene.headline || '').trim().split(/\s+/);
      const mid = Math.ceil(hookWords.length / 2);
      const hookLines =
        hookWords.length > 6
          ? [hookWords.slice(0, mid).join(' '), hookWords.slice(mid).join(' ')]
          : [scene.headline];

      hookLines.forEach((ln, lIdx) => {
        addHandTextPrimitives(
          hookMainPrims,
          font,
          ctx,
          ln,
          width / 2,
          258 + lIdx * 62,
          44,
          palette.inkPrimary,
          'center',
          1.1,
          width - 280
        );
      });

      addRoughDrawablePaths(
        hookMainPrims,
        rg,
        rg.line(width / 2 - 190, 355, width / 2 + 190, 355, {
          stroke: palette.accentAmber,
          strokeWidth: 3.4,
          roughness: 1.5,
          seed: 311 + sIdx,
        }),
        palette.accentAmber,
        undefined,
        0.65
      );

      const hookMainEnd = slots[0]
        ? Math.max(contentStart + 0.8, Math.min(contentEnd, slots[0].endSec))
        : Math.max(contentStart + 0.8, contentStart + sceneDur * 0.45);
      ops.push(
        ...schedulePrimitivesIntoWindow(scene.id, 'hook_main', hookMainPrims, contentStart, hookMainEnd)
      );

      if (scene.subtitle) {
        const subPrims: PendingPrimitive[] = [];
        addBodyTextLines(
          subPrims,
          ctx,
          scene.subtitle,
          width / 2,
          384,
          820,
          21,
          30,
          3,
          palette.inkMuted,
          'center',
          1.0
        );
        const subSlot = slots.length >= 2 ? slots[1] : null;
        const subStart = subSlot
          ? Math.max(contentStart, subSlot.startSec)
          : Math.min(contentEnd - 0.6, hookMainEnd - 0.15);
        const subEnd = subSlot
          ? Math.max(subStart + 0.7, Math.min(contentEnd, subSlot.endSec))
          : Math.min(contentEnd, subStart + sceneDur * 0.32);
        ops.push(
          ...schedulePrimitivesIntoWindow(scene.id, 'hook_sub', subPrims, subStart, subEnd)
        );
      }

      if (scene.highlightTerms && scene.highlightTerms.length > 0) {
        const terms = scene.highlightTerms.slice(0, 4);
        const pillW = 210;
        const gap = 16;
        const startX = (width - (terms.length * pillW + (terms.length - 1) * gap)) / 2;
        const termsSlot =
          slots.length >= 3 ? slots[2] : slots.length === 2 ? slots[1] : null;
        const termsStart = termsSlot
          ? Math.max(contentStart + 0.3, termsSlot.startSec)
          : Math.min(contentEnd - 0.7, contentStart + sceneDur * 0.58);
        const termsEnd = termsSlot
          ? Math.max(termsStart + 0.7, Math.min(contentEnd, termsSlot.endSec))
          : contentEnd;

        terms.forEach((term, tIdx) => {
          const tPrims: PendingPrimitive[] = [];
          const px = startX + tIdx * (pillW + gap);
          addRoughDrawablePaths(
            tPrims,
            rg,
            rg.rectangle(px, 534, pillW, 42, {
              stroke: palette.accentGreen,
              strokeWidth: 1.8,
              roughness: 1.3,
              seed: 350 + tIdx,
            }),
            palette.accentGreen,
            undefined,
            0.55
          );
          addHandTextPrimitives(
            tPrims,
            font,
            ctx,
            term,
            px + pillW / 2,
            561,
            17,
            palette.inkSecondary,
            'center',
            0.5,
            pillW - 20
          );
          const sliceDur = Math.max(0.45, (termsEnd - termsStart) / terms.length);
          const pStart = termsStart + tIdx * sliceDur;
          const pEnd = Math.min(termsEnd, pStart + sliceDur);
          ops.push(
            ...schedulePrimitivesIntoWindow(scene.id, `hook_term_${tIdx}`, tPrims, pStart, pEnd)
          );
        });
      }
    } else if (scene.layout === 'concept-cards') {
      const cards = (scene.cards || []).slice(0, 4);
      const cols = cards.length <= 2 ? Math.max(1, cards.length) : 2;
      const rows = Math.ceil(Math.max(1, cards.length) / cols);
      const gapX = 28;
      const gapY = 22;
      const availW = width - padX * 2;
      const cardW = (availW - gapX * (cols - 1)) / cols;
      const cardH = rows === 1 ? 300 : 196;

      cards.forEach((card, idx) => {
        const win = findBeatSlotForTarget(
          scene,
          slots,
          'cards',
          idx,
          0.16 + (idx / Math.max(1, cards.length)) * 0.8,
          0.16 + ((idx + 1) / Math.max(1, cards.length)) * 0.8
        );
        const cStart = Math.max(contentStart, win.startSec);
        const cEnd = Math.max(cStart + 0.9, win.endSec);

        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = padX + col * (cardW + gapX);
        const cy = bodyTopY + 8 + row * (cardH + gapY);
        const accent = pickAccentColor(palette, card.accent);

        const cPrims: PendingPrimitive[] = [];
        addRoughDrawablePaths(
          cPrims,
          rg,
          rg.rectangle(cx, cy, cardW, cardH, {
            stroke: accent,
            strokeWidth: 2.3,
            roughness: 1.45,
            seed: 400 + idx + sIdx * 10,
          }),
          accent,
          undefined,
          1.0
        );
        addRoughDrawablePaths(
          cPrims,
          rg,
          rg.circle(cx + 30, cy + 32, 28, {
            stroke: accent,
            strokeWidth: 2,
            roughness: 1.3,
            seed: 420 + idx,
          }),
          accent,
          undefined,
          0.55
        );
        addHandTextPrimitives(
          cPrims,
          font,
          ctx,
          String(idx + 1),
          cx + 30,
          cy + 39,
          19,
          accent,
          'center',
          0.35
        );
        addHandTextPrimitives(
          cPrims,
          font,
          ctx,
          card.title,
          cx + 56,
          cy + 40,
          24,
          palette.inkPrimary,
          'left',
          0.85,
          cardW - 76
        );
        addBodyTextLines(
          cPrims,
          ctx,
          card.detail,
          cx + 24,
          cy + 68,
          cardW - 48,
          18,
          25,
          rows === 1 ? 7 : 4,
          palette.inkMuted,
          'left'
        );

        ops.push(
          ...schedulePrimitivesIntoWindow(scene.id, `card_${idx}`, cPrims, cStart, cEnd)
        );
      });
    } else if (scene.layout === 'process-flow') {
      const steps = (scene.steps || []).slice(0, 5);
      const count = Math.max(1, steps.length);
      const gap = 36;
      const availW = width - padX * 2;
      const boxW = (availW - gap * (count - 1)) / count;
      const boxY = bodyTopY + 38;
      const boxH = 310;

      steps.forEach((step, idx) => {
        const win = findBeatSlotForTarget(
          scene,
          slots,
          'steps',
          idx,
          0.16 + (idx / count) * 0.8,
          0.16 + ((idx + 1) / count) * 0.8
        );
        const sStart = Math.max(contentStart, win.startSec);
        const sEnd = Math.max(sStart + 0.9, win.endSec);

        const bx = padX + idx * (boxW + gap);
        const sPrims: PendingPrimitive[] = [];
        const nodeColor = idx % 2 === 0 ? palette.accentBlue : palette.accentAmber;

        addRoughDrawablePaths(
          sPrims,
          rg,
          rg.rectangle(bx, boxY, boxW, boxH, {
            stroke: nodeColor,
            strokeWidth: 2.2,
            roughness: 1.4,
            seed: 500 + idx,
          }),
          nodeColor,
          undefined,
          0.95
        );
        addRoughDrawablePaths(
          sPrims,
          rg,
          rg.circle(bx + boxW / 2, boxY + 38, 36, {
            stroke: nodeColor,
            strokeWidth: 2.2,
            roughness: 1.3,
            seed: 520 + idx,
          }),
          nodeColor,
          undefined,
          0.55
        );
        addHandTextPrimitives(
          sPrims,
          font,
          ctx,
          String(idx + 1),
          bx + boxW / 2,
          boxY + 46,
          22,
          palette.inkPrimary,
          'center',
          0.35
        );
        addHandTextPrimitives(
          sPrims,
          font,
          ctx,
          step.label,
          bx + boxW / 2,
          boxY + 94,
          21,
          palette.inkPrimary,
          'center',
          0.75,
          boxW - 22
        );
        addBodyTextLines(
          sPrims,
          ctx,
          step.detail,
          bx + 16,
          boxY + 122,
          boxW - 32,
          16,
          23,
          7,
          palette.inkMuted,
          'left'
        );

        if (idx < count - 1) {
          addHandArrowPrimitives(
            sPrims,
            rg,
            bx + boxW + 4,
            boxY + boxH / 2,
            bx + boxW + gap - 4,
            boxY + boxH / 2,
            palette.accentAmber,
            560 + idx
          );
        }

        ops.push(
          ...schedulePrimitivesIntoWindow(scene.id, `step_${idx}`, sPrims, sStart, sEnd)
        );
      });
    } else if (scene.layout === 'formula-focus' && scene.formula) {
      const fWin = findBeatSlotForTarget(scene, slots, 'formula', 0, 0.16, 0.65);
      const fStart = Math.max(contentStart, fWin.startSec);
      const fEnd = Math.max(fStart + 1.4, fWin.endSec);

      const formulaPrims: PendingPrimitive[] = [];
      const boxX = padX;
      const boxY = bodyTopY + 6;
      const boxW = width - padX * 2;
      const boxH = 190;

      addRoughDrawablePaths(
        formulaPrims,
        rg,
        rg.rectangle(boxX, boxY, boxW, boxH, {
          stroke: palette.accentAmber,
          strokeWidth: 2.5,
          roughness: 1.5,
          seed: 700 + sIdx,
        }),
        palette.accentAmber,
        undefined,
        0.9
      );

      // Try authentic MathJax SVG path compilation first
      const mj = mjCompiler ? mjCompiler(scene.formula.expression, true) : null;
      if (mj && mj.paths.length > 0) {
        const scale = Math.min(
          0.12,
          (boxW - 64) / mj.width,
          (boxH - 46) / mj.height
        );
        const drawW = mj.width * scale;
        const drawH = mj.height * scale;
        const originX = boxX + (boxW - drawW) / 2 - mj.minX * scale;
        const originY = boxY + (boxH - drawH) / 2 - mj.minY * scale;

        for (const mp of mj.paths) {
          const transformedD = transformSvgPathData(mp.d, [scale, 0, 0, scale, originX, originY]);
          formulaPrims.push({
            kind: 'stroke-path',
            strokeColor: palette.accentAmber,
            fillColor: palette.accentAmber,
            strokeWidth: 1.4,
            pathD: transformedD,
            weight: 0.45,
          });
        }
      } else {
        addHandTextPrimitives(
          formulaPrims,
          font,
          ctx,
          scene.formula.expression,
          width / 2,
          boxY + boxH / 2 + 12,
          36,
          palette.accentAmber,
          'center',
          1.2,
          boxW - 56
        );
      }

      ops.push(
        ...schedulePrimitivesIntoWindow(scene.id, 'formula', formulaPrims, fStart, fEnd)
      );

      const explainSlot = slots.length >= 2 ? slots[1] : null;
      const noteStart = explainSlot
        ? Math.max(contentStart, explainSlot.startSec)
        : Math.max(fEnd - 0.25, contentStart + sceneDur * 0.42);
      const noteEnd = explainSlot
        ? Math.max(noteStart + 0.8, Math.min(contentEnd, explainSlot.endSec))
        : contentEnd;

      const explainPrims: PendingPrimitive[] = [];
      addBodyTextLines(
        explainPrims,
        ctx,
        scene.formula.explanation,
        padX,
        boxY + boxH + 18,
        boxW,
        19,
        26,
        2,
        palette.inkPrimary,
        'left'
      );
      ops.push(
        ...schedulePrimitivesIntoWindow(scene.id, 'fexplain', explainPrims, noteStart, noteEnd)
      );

      const parts = (scene.formula.parts || []).slice(0, 4);
      if (parts.length > 0) {
        const colW = (boxW - 20 * (parts.length - 1)) / parts.length;
        parts.forEach((part, pIdx) => {
          const partWin = findBeatSlotForTarget(
            scene,
            slots,
            'formula',
            pIdx + 1,
            0.46 + (pIdx / parts.length) * 0.5,
            0.46 + ((pIdx + 1) / parts.length) * 0.5
          );
          const pStart = Math.max(contentStart, partWin.startSec);
          const pEnd = Math.max(pStart + 0.65, Math.min(contentEnd, partWin.endSec));

          const partPrims: PendingPrimitive[] = [];
          const px = padX + pIdx * (colW + 20);
          const py = boxY + boxH + 82;
          addRoughDrawablePaths(
            partPrims,
            rg,
            rg.rectangle(px, py, colW, 120, {
              stroke: palette.accentBlue,
              strokeWidth: 1.8,
              roughness: 1.35,
              seed: 740 + pIdx,
            }),
            palette.accentBlue,
            undefined,
            0.7
          );
          addHandTextPrimitives(
            partPrims,
            font,
            ctx,
            part.symbol,
            px + 14,
            py + 34,
            24,
            palette.accentAmber,
            'left',
            0.4,
            colW - 28
          );
          addBodyTextLines(
            partPrims,
            ctx,
            part.meaning,
            px + 14,
            py + 50,
            colW - 28,
            15,
            20,
            3,
            palette.inkMuted,
            'left'
          );

          ops.push(
            ...schedulePrimitivesIntoWindow(scene.id, `fpart_${pIdx}`, partPrims, pStart, pEnd)
          );
        });
      }
    } else if (scene.layout === 'comparison' && scene.comparison) {
      const colW = (width - padX * 2 - 44) / 2;
      const colH = 380;
      const leftX = padX;
      const rightX = padX + colW + 44;

      const leftWin = findBeatSlotForTarget(scene, slots, 'comparison', 0, 0.16, 0.56);
      const rightWin = findBeatSlotForTarget(scene, slots, 'comparison', 1, 0.52, 0.96);

      const leftPrims: PendingPrimitive[] = [];
      addRoughDrawablePaths(
        leftPrims,
        rg,
        rg.rectangle(leftX, bodyTopY + 8, colW, colH, {
          stroke: palette.accentBlue,
          strokeWidth: 2.3,
          roughness: 1.4,
          seed: 810 + sIdx,
        }),
        palette.accentBlue
      );
      addHandTextPrimitives(
        leftPrims,
        font,
        ctx,
        scene.comparison.leftTitle,
        leftX + 24,
        bodyTopY + 52,
        28,
        palette.accentBlue,
        'left',
        0.8,
        colW - 48
      );
      addRoughDrawablePaths(
        leftPrims,
        rg,
        rg.line(leftX + 20, bodyTopY + 66, leftX + colW - 20, bodyTopY + 66, {
          stroke: palette.accentBlue,
          strokeWidth: 2,
          roughness: 1.3,
          seed: 811,
        }),
        palette.accentBlue
      );
      scene.comparison.leftPoints.slice(0, 4).forEach((pt, idx) => {
        addBodyTextLines(
          leftPrims,
          ctx,
          `• ${pt}`,
          leftX + 24,
          bodyTopY + 86 + idx * 66,
          colW - 48,
          17,
          23,
          2,
          palette.inkPrimary,
          'left'
        );
      });

      const rightPrims: PendingPrimitive[] = [];
      addHandTextPrimitives(
        rightPrims,
        font,
        ctx,
        'VS',
        leftX + colW + 22,
        bodyTopY + colH / 2 + 12,
        24,
        palette.accentAmber,
        'center',
        0.4
      );
      addRoughDrawablePaths(
        rightPrims,
        rg,
        rg.rectangle(rightX, bodyTopY + 8, colW, colH, {
          stroke: palette.accentGreen,
          strokeWidth: 2.3,
          roughness: 1.4,
          seed: 820 + sIdx,
        }),
        palette.accentGreen
      );
      addHandTextPrimitives(
        rightPrims,
        font,
        ctx,
        scene.comparison.rightTitle,
        rightX + 24,
        bodyTopY + 52,
        28,
        palette.accentGreen,
        'left',
        0.8,
        colW - 48
      );
      addRoughDrawablePaths(
        rightPrims,
        rg,
        rg.line(rightX + 20, bodyTopY + 66, rightX + colW - 20, bodyTopY + 66, {
          stroke: palette.accentGreen,
          strokeWidth: 2,
          roughness: 1.3,
          seed: 821,
        }),
        palette.accentGreen
      );
      scene.comparison.rightPoints.slice(0, 4).forEach((pt, idx) => {
        addBodyTextLines(
          rightPrims,
          ctx,
          `• ${pt}`,
          rightX + 24,
          bodyTopY + 86 + idx * 66,
          colW - 48,
          17,
          23,
          2,
          palette.inkPrimary,
          'left'
        );
      });

      ops.push(
        ...schedulePrimitivesIntoWindow(
          scene.id,
          'cmp_left',
          leftPrims,
          Math.max(contentStart, leftWin.startSec),
          Math.max(contentStart + 1.0, leftWin.endSec)
        ),
        ...schedulePrimitivesIntoWindow(
          scene.id,
          'cmp_right',
          rightPrims,
          Math.max(contentStart + 0.5, rightWin.startSec),
          Math.max(contentStart + 1.5, Math.min(contentEnd, rightWin.endSec))
        )
      );
    } else if (scene.layout === 'chart-insight' && scene.chart) {
      const chartWin = findBeatSlotForTarget(scene, slots, 'chart', 0, 0.16, 0.94);
      const cStart = Math.max(contentStart, chartWin.startSec);
      const cEnd = Math.max(cStart + 1.4, Math.min(contentEnd, chartWin.endSec));

      const chartPrims: PendingPrimitive[] = [];
      const chartX = padX + 48;
      const chartY = bodyTopY + 24;
      const chartW = width - padX * 2 - 76;
      const chartH = 290;

      addHandTextPrimitives(
        chartPrims,
        font,
        ctx,
        scene.chart.title,
        chartX,
        chartY + 8,
        22,
        palette.inkSecondary,
        'left',
        0.65,
        chartW
      );

      const axTop = chartY + 34;
      const axBottom = axTop + chartH - 36;
      const axLeft = chartX;
      const axRight = chartX + chartW;

      addRoughDrawablePaths(
        chartPrims,
        rg,
        rg.line(axLeft, axTop, axLeft, axBottom, {
          stroke: palette.border,
          strokeWidth: 2.2,
          roughness: 1.2,
          seed: 901,
        }),
        palette.border
      );
      addRoughDrawablePaths(
        chartPrims,
        rg,
        rg.line(axLeft, axBottom, axRight, axBottom, {
          stroke: palette.border,
          strokeWidth: 2.2,
          roughness: 1.2,
          seed: 902,
        }),
        palette.border
      );

      const vals = scene.chart.values;
      const maxVal = Math.max(1, ...vals.map((v) => Math.abs(v)));
      const slotW = (axRight - axLeft - 24) / Math.max(1, vals.length);

      if (scene.chart.chartType === 'line') {
        const pts: Array<[number, number]> = vals.map((val, i) => {
          const px = axLeft + 18 + i * slotW + slotW / 2;
          const py = axBottom - (Math.max(0, val) / maxVal) * (axBottom - axTop - 24);
          return [px, py];
        });
        addRoughDrawablePaths(
          chartPrims,
          rg,
          rg.linearPath(pts, {
            stroke: palette.accentAmber,
            strokeWidth: 3.2,
            roughness: 1.1,
            seed: 910,
          }),
          palette.accentAmber
        );
        pts.forEach(([px, py], idx) => {
          addRoughDrawablePaths(
            chartPrims,
            rg,
            rg.circle(px, py, 14, {
              stroke: palette.accentBlue,
              fill: palette.accentAmber,
              fillStyle: 'solid',
              strokeWidth: 2,
              roughness: 1.0,
              seed: 920 + idx,
            }),
            palette.accentBlue,
            palette.accentAmber,
            0.4
          );
          const lbl = scene.chart?.labels[idx] || '';
          const valStr = `${vals[idx]}${scene.chart?.unit || ''}`;
          addHandTextPrimitives(
            chartPrims,
            font,
            ctx,
            valStr,
            px,
            py - 14,
            16,
            palette.accentAmber,
            'center',
            0.35
          );
          addBodyTextLines(
            chartPrims,
            ctx,
            lbl,
            px,
            axBottom + 10,
            slotW - 8,
            15,
            20,
            2,
            palette.inkPrimary,
            'center'
          );
        });
      } else {
        vals.forEach((val, idx) => {
          const bh = Math.max(12, (Math.max(0, val) / maxVal) * (axBottom - axTop - 28));
          const bw = Math.min(82, slotW * 0.62);
          const bx = axLeft + 16 + idx * slotW + (slotW - bw) / 2;
          const by = axBottom - bh;
          const barColor =
            idx % 3 === 0
              ? palette.accentBlue
              : idx % 3 === 1
              ? palette.accentAmber
              : palette.accentGreen;

          addRoughDrawablePaths(
            chartPrims,
            rg,
            rg.rectangle(bx, by, bw, bh, {
              stroke: barColor,
              fill: barColor,
              fillStyle: 'hachure',
              hachureAngle: -41,
              hachureGap: 8,
              strokeWidth: 2.1,
              roughness: 1.35,
              seed: 930 + idx,
            }),
            barColor,
            undefined,
            1.1
          );
          addHandTextPrimitives(
            chartPrims,
            font,
            ctx,
            `${val}${scene.chart?.unit || ''}`,
            bx + bw / 2,
            by - 10,
            17,
            barColor,
            'center',
            0.35
          );
          addBodyTextLines(
            chartPrims,
            ctx,
            scene.chart?.labels[idx] || '',
            bx + bw / 2,
            axBottom + 10,
            slotW - 6,
            15,
            20,
            2,
            palette.inkPrimary,
            'center'
          );
        });
      }

      ops.push(...schedulePrimitivesIntoWindow(scene.id, 'chart', chartPrims, cStart, cEnd));
    } else {
      let renderedIllustration = false;
      if (scene.layout === 'illustration-board' && scene.illustration?.svgCode) {
        const stageTop = bodyTopY + 4;
        const stageHeight = Math.max(260, height - stageTop - 108);
        const compiledSvgOps = compileSvgIllustrationToWhiteboardOps({
          scene,
          svgCode: scene.illustration.svgCode,
          slots,
          stageBox: {
            x: padX,
            y: stageTop,
            width: width - padX * 2,
            height: stageHeight,
          },
          defaultStrokeColor: palette.inkPrimary,
          defaultTextColor: palette.inkPrimary,
          font,
          rg,
          measureCtx: ctx,
          contentStart,
          contentEnd,
        });
        if (compiledSvgOps.length > 0) {
          ops.push(...compiledSvgOps);
          renderedIllustration = true;
        }
      }

      if (!renderedIllustration) {
        // summary-takeaway & safe fallback
        const takeaways = (
          scene.takeaways && scene.takeaways.length > 0
            ? scene.takeaways
            : scene.illustration?.layerLabels && scene.illustration.layerLabels.length > 0
            ? scene.illustration.layerLabels
            : scene.subtitle
            ? [scene.subtitle]
            : [scene.narration]
        ).slice(0, 4);

      const itemW = width - padX * 2;
      let cursorY = bodyTopY + 6;

      takeaways.forEach((text, idx) => {
        const win = findBeatSlotForTarget(
          scene,
          slots,
          'takeaways',
          idx,
          0.16 + (idx / takeaways.length) * 0.8,
          0.16 + ((idx + 1) / takeaways.length) * 0.8
        );
        const tStart = Math.max(contentStart, win.startSec);
        const tEnd = Math.max(tStart + 0.9, win.endSec);

        const tPrims: PendingPrimitive[] = [];
        const cardH = 78;
        const borderCol = idx === 0 ? palette.accentAmber : palette.border;

        addRoughDrawablePaths(
          tPrims,
          rg,
          rg.rectangle(padX, cursorY, itemW, cardH, {
            stroke: borderCol,
            strokeWidth: idx === 0 ? 2.4 : 1.8,
            roughness: 1.4,
            seed: 610 + idx,
          }),
          borderCol
        );

        addRoughDrawablePaths(
          tPrims,
          rg,
          rg.circle(padX + 36, cursorY + cardH / 2, 34, {
            stroke: palette.accentAmber,
            strokeWidth: 2.2,
            roughness: 1.3,
            seed: 640 + idx,
          }),
          palette.accentAmber
        );
        addHandTextPrimitives(
          tPrims,
          font,
          ctx,
          String(idx + 1),
          padX + 36,
          cursorY + cardH / 2 + 8,
          22,
          palette.inkPrimary,
          'center',
          0.35
        );

        addBodyTextLines(
          tPrims,
          ctx,
          text,
          padX + 74,
          cursorY + 14,
          itemW - 96,
          18,
          25,
          2,
          palette.inkPrimary,
          'left'
        );

        ops.push(
          ...schedulePrimitivesIntoWindow(
            scene.id,
            `takeaway_${idx}`,
            tPrims,
            tStart,
            tEnd
          )
        );
        cursorY += cardH + 14;
        });
      }
    }

    return { scene, index: sIdx, ops };
  });

  return {
    video,
    palette,
    scenes: compiledScenes,
  };
};
