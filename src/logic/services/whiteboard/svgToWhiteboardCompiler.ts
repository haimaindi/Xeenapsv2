import type { Font } from 'opentype.js';
import type { RoughGenerator } from 'roughjs/bin/generator';
import { ConceptVideoBeat, ConceptVideoScene } from '../../types/types';
import {
  applyMatrix,
  estimatePathLengthAndSamplesFast,
  IDENTITY_MATRIX,
  Matrix2D,
  multiplyMatrix,
  parseSvgTransformAttr,
  serializeFontPathCommands,
  shapeElementToPathD,
  transformSvgPathData,
} from './svgPathGeometry';

export interface SvgWhiteboardPrimitive {
  beatIndex: number;
  kind: 'stroke-path' | 'fill-path' | 'text-line';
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

export interface CompiledSvgSchedule {
  ops: Array<{
    id: string;
    kind: 'stroke-path' | 'fill-path' | 'text-line';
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
  }>;
}

const parseInlineStyle = (el: Element): Record<string, string> => {
  const map: Record<string, string> = {};
  const raw = el.getAttribute('style') || '';
  raw.split(';').forEach((pair) => {
    const idx = pair.indexOf(':');
    if (idx > 0) {
      map[pair.slice(0, idx).trim().toLowerCase()] = pair.slice(idx + 1).trim();
    }
  });
  return map;
};

const parseCssClassRules = (svgEl: Element): Map<string, Record<string, string>> => {
  const map = new Map<string, Record<string, string>>();
  const styles = svgEl.querySelectorAll('style');
  styles.forEach((st) => {
    const css = st.textContent || '';
    const ruleRe = /([.#a-zA-Z0-9_,\s-]+)\{([^}]+)\}/g;
    let m: RegExpExecArray | null;
    while ((m = ruleRe.exec(css)) !== null) {
      const selectors = m[1].split(',').map((s) => s.trim());
      const props: Record<string, string> = {};
      m[2].split(';').forEach((decl) => {
        const colon = decl.indexOf(':');
        if (colon > 0) {
          props[decl.slice(0, colon).trim().toLowerCase()] = decl.slice(colon + 1).trim();
        }
      });
      for (const sel of selectors) {
        if (sel.startsWith('.')) {
          const cls = sel.slice(1).trim();
          map.set(cls, { ...(map.get(cls) || {}), ...props });
        }
      }
    }
  });
  return map;
};

const resolveGradientColors = (svgEl: Element): Map<string, string> => {
  const map = new Map<string, string>();
  svgEl.querySelectorAll('linearGradient, radialGradient').forEach((grad) => {
    const id = grad.getAttribute('id');
    const stop = grad.querySelector('stop');
    if (!id || !stop) return;
    const st = parseInlineStyle(stop);
    const col = stop.getAttribute('stop-color') || st['stop-color'];
    if (col) map.set(id, col);
  });
  return map;
};

const resolveAttr = (
  el: Element,
  name: string,
  classRules: Map<string, Record<string, string>>,
  inherited?: string
): string | undefined => {
  const inline = parseInlineStyle(el);
  const direct = el.getAttribute(name) || inline[name];
  if (direct) return direct;

  const classAttr = (el.getAttribute('class') || '').trim();
  if (classAttr) {
    for (const cls of classAttr.split(/\s+/)) {
      const ruleVal = classRules.get(cls)?.[name];
      if (ruleVal) return ruleVal;
    }
  }
  return inherited;
};

const normalizeColorValue = (
  raw: string | undefined,
  gradMap: Map<string, string>
): string | undefined => {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent') return undefined;
  const gradMatch = trimmed.match(/^url\(#([^)]+)\)/i);
  if (gradMatch) {
    return gradMap.get(gradMatch[1]);
  }
  return trimmed;
};

/**
 * Compile a sanitized SVG illustration into 1280x720 Whiteboard primitives & timed stroke ops,
 * mapping `data-beat="N"` groups to the matching scene beats while preserving Z-order.
 */
export const compileSvgIllustrationToWhiteboardOps = (options: {
  scene: ConceptVideoScene;
  svgCode: string;
  slots: Array<{ beat: ConceptVideoBeat; startSec: number; endSec: number }>;
  stageBox: { x: number; y: number; width: number; height: number };
  defaultStrokeColor: string;
  defaultTextColor: string;
  font: Font | null;
  rg: RoughGenerator;
  measureCtx: CanvasRenderingContext2D | null;
  contentStart: number;
  contentEnd: number;
}): CompiledSvgSchedule['ops'] => {
  const {
    scene,
    svgCode,
    slots,
    stageBox,
    defaultStrokeColor,
    defaultTextColor,
    font,
    measureCtx,
    contentStart,
    contentEnd,
  } = options;

  if (typeof DOMParser === 'undefined' || !svgCode) return [];

  const parser = new DOMParser();
  const doc = parser.parseFromString(svgCode, 'image/svg+xml');
  const svgEl = doc.documentElement;
  if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') return [];

  const vbRaw = svgEl.getAttribute('viewBox') || '0 0 960 560';
  const vb = vbRaw.trim().split(/[\s,]+/).map(Number);
  const minX = Number.isFinite(vb[0]) ? vb[0] : 0;
  const minY = Number.isFinite(vb[1]) ? vb[1] : 0;
  const vbW = Number.isFinite(vb[2]) && vb[2] > 0 ? vb[2] : 960;
  const vbH = Number.isFinite(vb[3]) && vb[3] > 0 ? vb[3] : 560;

  const scale = Math.min(stageBox.width / vbW, stageBox.height / vbH);
  const drawW = vbW * scale;
  const drawH = vbH * scale;
  const offsetX = stageBox.x + (stageBox.width - drawW) / 2 - minX * scale;
  const offsetY = stageBox.y + (stageBox.height - drawH) / 2 - minY * scale;

  const rootMatrix: Matrix2D = [scale, 0, 0, scale, offsetX, offsetY];
  const classRules = parseCssClassRules(svgEl);
  const gradMap = resolveGradientColors(svgEl);

  const primitives: SvgWhiteboardPrimitive[] = [];
  const MAX_SHAPE_OPS = 220;
  let shapeCount = 0;

  const walk = (
    el: Element,
    accMatrix: Matrix2D,
    inheritedBeat: number,
    inheritedFill: string | undefined,
    inheritedStroke: string | undefined,
    inheritedStrokeWidth: number
  ) => {
    const tag = el.tagName.toLowerCase();
    if (tag === 'defs' || tag === 'style' || tag === 'marker' || tag === 'clippath' || tag === 'mask' || tag === 'title' || tag === 'desc') {
      return;
    }
    if (el.getAttribute('data-layer') === 'backdrop') return;

    const inline = parseInlineStyle(el);
    if (inline.display === 'none' || inline.visibility === 'hidden' || el.getAttribute('opacity') === '0' || inline.opacity === '0') {
      return;
    }

    const beatAttr = el.getAttribute('data-beat');
    const parsedBeat = beatAttr !== null && Number.isFinite(Number(beatAttr))
      ? Math.max(0, Math.floor(Number(beatAttr)))
      : inheritedBeat;

    const localMatrix = parseSvgTransformAttr(el.getAttribute('transform'));
    const combinedMatrix = multiplyMatrix(accMatrix, localMatrix);

    const fillRaw = resolveAttr(el, 'fill', classRules, inheritedFill);
    const strokeRaw = resolveAttr(el, 'stroke', classRules, inheritedStroke);
    const swRaw = resolveAttr(el, 'stroke-width', classRules);
    const sw = swRaw && Number.isFinite(parseFloat(swRaw)) ? parseFloat(swRaw) : inheritedStrokeWidth;

    const resolvedFill = fillRaw === 'none' ? undefined : normalizeColorValue(fillRaw, gradMap);
    const resolvedStroke = strokeRaw === 'none' ? undefined : normalizeColorValue(strokeRaw, gradMap);

    if (tag === 'text') {
      const content = (el.textContent || '').replace(/\s+/g, ' ').trim();
      if (content) {
        const tx = parseFloat(el.getAttribute('x') || '0');
        const ty = parseFloat(el.getAttribute('y') || '0');
        const [gx, gy] = applyMatrix(combinedMatrix, tx, ty);
        const rawSize = parseFloat(resolveAttr(el, 'font-size', classRules) || '14');
        const fontSize = Math.max(12, Math.min(34, Math.round((Number.isFinite(rawSize) ? rawSize : 14) * scale)));
        const anchor = (el.getAttribute('text-anchor') || inline['text-anchor'] || 'start').toLowerCase();
        const align: 'left' | 'center' = anchor === 'middle' ? 'center' : 'left';
        const textColor = resolvedFill || defaultTextColor;
        const fontStr = `${resolveAttr(el, 'font-weight', classRules) === '700' ? '700' : '600'} ${fontSize}px Inter, system-ui, sans-serif`;

        if (font && content.length <= 28 && fontSize >= 18) {
          let adv = font.getAdvanceWidth(content, fontSize);
          let effSize = fontSize;
          if (adv > 460 && adv > 0) {
            effSize = Math.max(14, Math.floor(effSize * (460 / adv)));
            adv = font.getAdvanceWidth(content, effSize);
          }
          const startX = align === 'center' ? gx - adv / 2 : gx;
          const pathD = serializeFontPathCommands(
            font.getPath(content, startX, gy, effSize).commands
          );
          if (pathD && pathD.length > 4) {
            primitives.push({
              beatIndex: parsedBeat,
              kind: 'stroke-path',
              strokeColor: textColor,
              fillColor: textColor,
              strokeWidth: Math.max(1.1, effSize * 0.045),
              pathD,
              weight: Math.max(0.4, content.length * 0.07),
            });
            return;
          }
        }

        const w = measureCtx
          ? ((measureCtx.font = fontStr), measureCtx.measureText(content).width)
          : content.length * fontSize * 0.55;

        primitives.push({
          beatIndex: parsedBeat,
          kind: 'text-line',
          strokeColor: textColor,
          strokeWidth: 1,
          text: content,
          font: fontStr,
          x: gx,
          y: gy - fontSize * 0.82,
          width: w,
          height: fontSize * 1.25,
          align,
          weight: Math.max(0.4, content.length * 0.05),
        });
      }
      return;
    }

    const shapeInfo = shapeElementToPathD(el);
    if (shapeInfo && shapeCount < MAX_SHAPE_OPS) {
      const transformedD = transformSvgPathData(shapeInfo.d, combinedMatrix);
      if (transformedD && transformedD.length > 3) {
        // Ignore outer full-stage background rectangles if an external SVG included one
        const isRootBackdropRect =
          tag === 'rect' &&
          parseFloat(el.getAttribute('width') || '0') >= vbW * 0.9 &&
          parseFloat(el.getAttribute('height') || '0') >= vbH * 0.85;

        if (!isRootBackdropRect) {
          shapeCount += 1;
          const finalStroke = resolvedStroke || resolvedFill || defaultStrokeColor;
          const finalFill = shapeInfo.closed ? resolvedFill : undefined;

          primitives.push({
            beatIndex: parsedBeat,
            kind: finalFill && !resolvedStroke ? 'fill-path' : 'stroke-path',
            strokeColor: finalStroke,
            fillColor: finalFill,
            strokeWidth: Math.max(1.3, Math.min(4.5, sw * scale)),
            pathD: transformedD,
            weight: shapeCount > 60 ? 0.45 : 0.85,
          });
        }
      }
      return;
    }

    for (let c = 0; c < el.children.length; c++) {
      walk(
        el.children[c],
        combinedMatrix,
        parsedBeat,
        fillRaw,
        strokeRaw,
        sw
      );
    }
  };

  walk(svgEl, rootMatrix, 0, undefined, undefined, 1.8);

  if (primitives.length === 0) return [];

  // Group primitives by beatIndex preserving original relative beat order
  const beatMap = new Map<number, SvgWhiteboardPrimitive[]>();
  for (const prim of primitives) {
    const arr = beatMap.get(prim.beatIndex) || [];
    arr.push(prim);
    beatMap.set(prim.beatIndex, arr);
  }

  const orderedBeatKeys = Array.from(beatMap.keys()).sort((a, b) => a - b);
  const totalBeats = Math.max(1, orderedBeatKeys.length);
  const totalContentDur = Math.max(1.2, contentEnd - contentStart);
  const outOps: CompiledSvgSchedule['ops'] = [];

  orderedBeatKeys.forEach((beatKey, orderIdx) => {
    const beatPrims = beatMap.get(beatKey) || [];
    if (beatPrims.length === 0) return;

    let winStart = contentStart + (orderIdx / totalBeats) * totalContentDur;
    let winEnd = contentStart + ((orderIdx + 1) / totalBeats) * totalContentDur;

    if (slots.length > 0) {
      const exactSlot =
        slots.find(
          (s) => s.beat.focusTarget === 'illustration' && (s.beat.focusIndex ?? 0) === beatKey
        ) || slots[Math.min(slots.length - 1, orderIdx)];

      if (exactSlot) {
        winStart = Math.max(contentStart, exactSlot.startSec);
        winEnd = Math.max(winStart + 0.6, Math.min(contentEnd, exactSlot.endSec));
      }
    }

    const totalWin = Math.max(0.5, winEnd - winStart);
    const drawPortion = Math.min(totalWin * 0.9, totalWin);
    const totalWeight = beatPrims.reduce((acc, p) => acc + Math.max(0.2, p.weight), 0) || 1;
    let cursor = winStart;

    beatPrims.forEach((prim, pIdx) => {
      const dur = Math.max(0.08, (Math.max(0.2, prim.weight) / totalWeight) * drawPortion);
      const opStart = cursor;
      const opEnd = Math.min(winEnd - 0.02, cursor + dur);
      cursor = Math.min(winEnd - 0.04, opStart + dur * 0.85);

      if (prim.pathD) {
        const { totalLength, samples } = estimatePathLengthAndSamplesFast(prim.pathD, 16);
        let path2d: Path2D | undefined;
        if (typeof Path2D !== 'undefined') {
          try {
            path2d = new Path2D(prim.pathD);
          } catch {
            path2d = undefined;
          }
        }
        outOps.push({
          id: `${scene.id}_svg_${beatKey}_${pIdx}`,
          kind: prim.kind,
          startSec: opStart,
          endSec: Math.max(opStart + 0.08, opEnd),
          strokeColor: prim.strokeColor,
          fillColor: prim.fillColor,
          strokeWidth: prim.strokeWidth,
          pathD: prim.pathD,
          path2d,
          totalLength,
          samples,
        });
      } else if (prim.text) {
        outOps.push({
          id: `${scene.id}_svg_${beatKey}_${pIdx}`,
          kind: 'text-line',
          startSec: opStart,
          endSec: Math.max(opStart + 0.12, opEnd),
          strokeColor: prim.strokeColor,
          strokeWidth: 1,
          text: prim.text,
          font: prim.font,
          x: prim.x,
          y: prim.y,
          width: prim.width,
          height: prim.height,
          align: prim.align,
        });
      }
    });
  });

  return outOps;
};
