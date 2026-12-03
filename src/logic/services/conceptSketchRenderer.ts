import rough from 'roughjs';
import type { Options as RoughOptions } from 'roughjs/bin/core';
import { ConceptChartSpec } from '../types/types';

export interface SketchPalette {
  background: string;
  surface: string;
  border: string;
  titleColor: string;
  textColor: string;
  mutedColor: string;
  primaryColor: string;
  secondaryColor: string;
  gridColor: string;
}

const CHART_ACCENT_COLORS = [
  '#0284C7',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#F43F5E',
  '#06B6D4',
  '#84CC16',
  '#EC4899',
];

const parseStyleAttr = (el: Element): Record<string, string> => {
  const map: Record<string, string> = {};
  const raw = el.getAttribute('style') || '';
  raw.split(';').forEach((pair) => {
    const idx = pair.indexOf(':');
    if (idx > 0) {
      const k = pair.slice(0, idx).trim().toLowerCase();
      const v = pair.slice(idx + 1).trim();
      if (k && v) map[k] = v;
    }
  });
  return map;
};

const resolveGradientColorMap = (svgEl: SVGSVGElement): Map<string, string> => {
  const map = new Map<string, string>();
  const grads = svgEl.querySelectorAll('linearGradient, radialGradient');
  grads.forEach((grad) => {
    const id = grad.getAttribute('id');
    if (!id) return;
    const stop = grad.querySelector('stop');
    if (!stop) return;
    const styles = parseStyleAttr(stop);
    const stopColor = stop.getAttribute('stop-color') || styles['stop-color'];
    if (stopColor) {
      map.set(id, stopColor);
    }
  });
  return map;
};

const getEffectiveStroke = (el: Element, fallback: string): string => {
  const styles = parseStyleAttr(el);
  const raw = el.getAttribute('stroke') || styles.stroke || '';
  if (!raw || raw === 'none' || raw === 'transparent') return fallback;
  return raw;
};

const getEffectiveFill = (
  el: Element,
  gradientMap: Map<string, string>
): string | undefined => {
  const styles = parseStyleAttr(el);
  const raw = el.getAttribute('fill') || styles.fill || '';
  if (!raw || raw === 'none' || raw === 'transparent') return undefined;
  const urlMatch = raw.match(/^url\(#([^)]+)\)/i);
  if (urlMatch) {
    return gradientMap.get(urlMatch[1]) || undefined;
  }
  return raw;
};

const getEffectiveStrokeWidth = (el: Element, fallback = 1.6): number => {
  const styles = parseStyleAttr(el);
  const raw = el.getAttribute('stroke-width') || styles['stroke-width'] || '';
  const num = parseFloat(raw);
  return Number.isFinite(num) && num > 0 ? num : fallback;
};

const getEffectiveDashArray = (el: Element): number[] | undefined => {
  const styles = parseStyleAttr(el);
  const raw = el.getAttribute('stroke-dasharray') || styles['stroke-dasharray'] || '';
  if (!raw || raw === 'none') return undefined;
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  return nums.length > 0 ? nums : undefined;
};

const isInsideDefsOrMarker = (el: Element): boolean => {
  let curr: Element | null = el.parentElement;
  while (curr) {
    const tag = curr.tagName.toLowerCase();
    if (tag === 'defs' || tag === 'marker' || tag === 'clippath' || tag === 'mask') {
      return true;
    }
    curr = curr.parentElement;
  }
  return false;
};

const copyTransformAndMarkers = (src: Element, targetGroup: SVGGElement) => {
  const styles = parseStyleAttr(src);
  const transform = src.getAttribute('transform');
  if (transform) targetGroup.setAttribute('transform', transform);

  const opacity = src.getAttribute('opacity') || styles.opacity;
  if (opacity) targetGroup.setAttribute('opacity', opacity);

  const fillOpacity = src.getAttribute('fill-opacity') || styles['fill-opacity'];
  if (fillOpacity) targetGroup.setAttribute('fill-opacity', fillOpacity);

  const strokeOpacity = src.getAttribute('stroke-opacity') || styles['stroke-opacity'];
  if (strokeOpacity) targetGroup.setAttribute('stroke-opacity', strokeOpacity);

  const markerEnd = src.getAttribute('marker-end');
  const markerStart = src.getAttribute('marker-start');
  if (markerEnd || markerStart) {
    const paths = targetGroup.querySelectorAll('path');
    const lastPath = paths[paths.length - 1];
    const firstPath = paths[0];
    if (markerEnd && lastPath) lastPath.setAttribute('marker-end', markerEnd);
    if (markerStart && firstPath) firstPath.setAttribute('marker-start', markerStart);
  }
};

/**
 * Transform geometric SVG shapes (e.g. Mermaid flowcharts or LLM/open-access vector illustrations)
 * into organic hand-drawn Rough.js paths while keeping labels and layered details readable.
 */
export const applyRoughSketchToSvg = (
  svgString: string,
  palette: SketchPalette
): string => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');
  const svgEl = doc.documentElement as unknown as SVGSVGElement;
  if (!svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
    return svgString;
  }

  const rc = rough.svg(svgEl);
  const gradientMap = resolveGradientColorMap(svgEl);
  let seedCounter = 101;

  // Determine root viewBox size so we don't roughify the outer background canvas rect
  let rootWidth = 1000;
  const vb = svgEl.getAttribute('viewBox');
  if (vb) {
    const parts = vb.trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && Number.isFinite(parts[2])) rootWidth = parts[2];
  }

  const isLayeredIllustration =
    Boolean(svgEl.querySelector('[data-layer], [data-beat]')) ||
    svgEl.querySelectorAll('path, circle, ellipse, polygon').length >= 10;

  const candidates = Array.from(
    svgEl.querySelectorAll('rect, circle, ellipse, polygon, line, path')
  );

  for (const el of candidates) {
    if (isInsideDefsOrMarker(el)) continue;
    const tag = el.tagName.toLowerCase();
    const className = (el.getAttribute('class') || '').toLowerCase();

    // Skip invisible hitboxes / Mermaid edge background rects
    const styles = parseStyleAttr(el);
    if (styles.display === 'none' || styles.visibility === 'hidden') continue;
    if (el.getAttribute('opacity') === '0' || styles.opacity === '0') continue;

    const stroke = getEffectiveStroke(el, palette.primaryColor);
    const fill = getEffectiveFill(el, gradientMap);
    const strokeWidth = getEffectiveStrokeWidth(el, 1.6);
    const strokeLineDash = getEffectiveDashArray(el);

    const isOuterBackdrop =
      el.getAttribute('data-layer') === 'backdrop' ||
      (tag === 'rect' &&
        (el.getAttribute('width') === '100%' ||
          parseFloat(el.getAttribute('width') || '0') >= rootWidth * 0.92) &&
        parseFloat(el.getAttribute('x') || '0') <= 10);

    if (isOuterBackdrop) continue;

    if (
      className.includes('arrowmarker') ||
      (className.includes('label-container') === false &&
        tag === 'rect' &&
        parseFloat(el.getAttribute('width') || '0') === 0)
    ) {
      if (tag === 'rect' && parseFloat(el.getAttribute('width') || '0') === 0) continue;
    }

    seedCounter += 17;
    const baseOpts: RoughOptions = {
      seed: seedCounter,
      roughness: isLayeredIllustration ? (tag === 'path' ? 0.75 : 1.0) : tag === 'path' ? 1.1 : 1.35,
      bowing: isLayeredIllustration ? 0.85 : 1.2,
      stroke,
      strokeWidth,
      fill,
      fillStyle: isLayeredIllustration ? 'solid' : 'hachure',
      fillWeight: 0.65,
      hachureGap: 7,
      hachureAngle: -41,
      disableMultiStroke: isLayeredIllustration,
      ...(strokeLineDash ? { strokeLineDash } : {}),
    };

    let roughNode: SVGGElement | null = null;

    try {
      if (tag === 'rect') {
        const x = parseFloat(el.getAttribute('x') || '0');
        const y = parseFloat(el.getAttribute('y') || '0');
        const w = parseFloat(el.getAttribute('width') || '0');
        const h = parseFloat(el.getAttribute('height') || '0');
        if (w > 2 && h > 2) {
          roughNode = rc.rectangle(x, y, w, h, {
            ...baseOpts,
            fillStyle: isLayeredIllustration || w * h > 40000 ? 'solid' : 'hachure',
          });
        }
      } else if (tag === 'circle') {
        const cx = parseFloat(el.getAttribute('cx') || '0');
        const cy = parseFloat(el.getAttribute('cy') || '0');
        const r = parseFloat(el.getAttribute('r') || '0');
        if (r > 1) {
          roughNode = rc.circle(cx, cy, r * 2, baseOpts);
        }
      } else if (tag === 'ellipse') {
        const cx = parseFloat(el.getAttribute('cx') || '0');
        const cy = parseFloat(el.getAttribute('cy') || '0');
        const rx = parseFloat(el.getAttribute('rx') || '0');
        const ry = parseFloat(el.getAttribute('ry') || '0');
        if (rx > 1 && ry > 1) {
          roughNode = rc.ellipse(cx, cy, rx * 2, ry * 2, baseOpts);
        }
      } else if (tag === 'polygon') {
        const ptsAttr = (el.getAttribute('points') || '').trim();
        const pts: Array<[number, number]> = ptsAttr
          .split(/\s+/)
          .map((pair) => {
            const [px, py] = pair.split(',').map(Number);
            return [px, py] as [number, number];
          })
          .filter(([px, py]) => Number.isFinite(px) && Number.isFinite(py));
        if (pts.length >= 3) {
          roughNode = rc.polygon(pts, baseOpts);
        }
      } else if (tag === 'line') {
        const x1 = parseFloat(el.getAttribute('x1') || '0');
        const y1 = parseFloat(el.getAttribute('y1') || '0');
        const x2 = parseFloat(el.getAttribute('x2') || '0');
        const y2 = parseFloat(el.getAttribute('y2') || '0');
        roughNode = rc.line(x1, y1, x2, y2, {
          ...baseOpts,
          fill: undefined,
        });
      } else if (tag === 'path') {
        const d = (el.getAttribute('d') || '').trim();
        if (d && d.length < 45000) {
          roughNode = rc.path(d, {
            ...baseOpts,
            roughness: d.length > 3500 ? 0.55 : baseOpts.roughness,
          });
        }
      }
    } catch {
      roughNode = null;
    }

    if (roughNode && el.parentNode) {
      copyTransformAndMarkers(el, roughNode);
      el.parentNode.replaceChild(roughNode, el);
    }
  }

  return new XMLSerializer().serializeToString(svgEl);
};

/**
 * Render a hand-drawn Rough.js chart directly onto an offscreen HTML5 Canvas
 * and encode it as a crisp high-DPI PNG Blob.
 */
export const renderSketchChartToPngBlob = async (
  spec: ConceptChartSpec,
  palette: SketchPalette
): Promise<Blob> => {
  const width = 1200;
  const height = 740;
  const scale = 2;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  ctx.scale(scale, scale);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, width, height);

  const rc = rough.canvas(canvas);

  // Title & Header
  ctx.fillStyle = palette.titleColor;
  ctx.font = '700 26px Inter, system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(spec.title.slice(0, 80), 60, 42);

  if (spec.subtitle) {
    ctx.fillStyle = palette.mutedColor;
    ctx.font = '500 15px Inter, system-ui, sans-serif';
    ctx.fillText(spec.subtitle.slice(0, 110), 60, 76);
  }

  // Hand-drawn header divider line
  rc.line(60, 108, width - 60, 108, {
    stroke: palette.border,
    strokeWidth: 1.5,
    roughness: 1.4,
    seed: 7,
  });

  const labels = spec.labels.slice(0, 12);
  const datasets = spec.datasets.slice(0, 4);

  if (spec.chartType === 'doughnut') {
    const cx = width * 0.42;
    const cy = 415;
    const outerRadius = 185;
    const innerRadius = 92;
    const values = (datasets[0]?.values || []).map((v) => Math.max(0, v));
    const total = values.reduce((a, b) => a + b, 0) || 1;

    let startAngle = -Math.PI / 2;
    values.forEach((val, idx) => {
      const sliceAngle = (val / total) * Math.PI * 2;
      const endAngle = startAngle + sliceAngle;
      const color = CHART_ACCENT_COLORS[idx % CHART_ACCENT_COLORS.length];

      rc.arc(cx, cy, outerRadius * 2, outerRadius * 2, startAngle, endAngle, true, {
        fill: color,
        fillStyle: 'hachure',
        fillWeight: 1.4,
        hachureGap: 6,
        stroke: palette.titleColor,
        strokeWidth: 2,
        roughness: 1.3,
        seed: 50 + idx * 11,
      });
      startAngle = endAngle;
    });

    // Inner cutout for doughnut look
    rc.circle(cx, cy, innerRadius * 2, {
      fill: palette.background,
      fillStyle: 'solid',
      stroke: palette.titleColor,
      strokeWidth: 2,
      roughness: 1.2,
      seed: 99,
    });

    // Legend on right
    const legX = width * 0.67;
    let legY = 230;
    labels.forEach((lbl, idx) => {
      const color = CHART_ACCENT_COLORS[idx % CHART_ACCENT_COLORS.length];
      rc.rectangle(legX, legY, 22, 22, {
        fill: color,
        fillStyle: 'hachure',
        stroke: palette.titleColor,
        strokeWidth: 1.5,
        roughness: 1.3,
        seed: 200 + idx,
      });
      ctx.fillStyle = palette.textColor;
      ctx.font = '600 15px Inter, system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const val = values[idx] ?? 0;
      ctx.fillText(
        `${lbl.slice(0, 22)} (${val}${spec.unit || ''})`,
        legX + 34,
        legY + 11
      );
      legY += 38;
    });
  } else {
    // Bar, Line, or Radar (rendered as clean hand-drawn cartesian plot for radar fallback too)
    const plotX = 115;
    const plotY = 155;
    const plotW = width - 195;
    const plotH = 445;

    const allVals = datasets.flatMap((ds) => ds.values);
    const maxVal = Math.max(1, ...allVals.map((v) => Math.abs(v))) * 1.15;

    // Gridlines & Y-ticks
    ctx.font = '500 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let g = 0; g <= 4; g++) {
      const gy = plotY + plotH - (g / 4) * plotH;
      if (g > 0) {
        rc.line(plotX, gy, plotX + plotW, gy, {
          stroke: palette.border,
          strokeWidth: 0.9,
          roughness: 0.9,
          strokeLineDash: [6, 6],
          seed: 300 + g,
        });
      }
      const tickVal = Math.round((maxVal * g) / 4);
      ctx.fillStyle = palette.mutedColor;
      ctx.fillText(`${tickVal}${spec.unit || ''}`, plotX - 14, gy);
    }

    // Hand-drawn X and Y axes
    rc.line(plotX, plotY, plotX, plotY + plotH, {
      stroke: palette.titleColor,
      strokeWidth: 2.2,
      roughness: 1.2,
      seed: 12,
    });
    rc.line(plotX, plotY + plotH, plotX + plotW, plotY + plotH, {
      stroke: palette.titleColor,
      strokeWidth: 2.2,
      roughness: 1.2,
      seed: 13,
    });

    const count = Math.max(1, labels.length);
    const slotW = plotW / count;

    if (spec.chartType === 'line') {
      datasets.forEach((ds, dsIdx) => {
        const color = CHART_ACCENT_COLORS[dsIdx % CHART_ACCENT_COLORS.length];
        const pts: Array<[number, number]> = labels.map((_, idx) => {
          const val = Math.max(0, ds.values[idx] ?? 0);
          return [
            plotX + slotW * idx + slotW / 2,
            plotY + plotH - (val / maxVal) * plotH,
          ];
        });

        rc.linearPath(pts, {
          stroke: color,
          strokeWidth: 3,
          roughness: 1.2,
          seed: 400 + dsIdx * 10,
        });

        pts.forEach(([px, py], idx) => {
          rc.circle(px, py, 13, {
            fill: color,
            fillStyle: 'solid',
            stroke: palette.titleColor,
            strokeWidth: 1.8,
            roughness: 1.2,
            seed: 450 + idx + dsIdx * 20,
          });

          ctx.fillStyle = palette.titleColor;
          ctx.font = '700 13px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`${ds.values[idx] ?? 0}${spec.unit || ''}`, px, py - 12);
        });
      });
    } else {
      // Bar (also handles radar cleanly as grouped sketch bars)
      const dsCount = Math.max(1, datasets.length);
      const groupPad = slotW * 0.16;
      const barW = Math.min(64, (slotW - groupPad * 2) / dsCount);

      labels.forEach((_, lIdx) => {
        datasets.forEach((ds, dsIdx) => {
          const val = Math.max(0, ds.values[lIdx] ?? 0);
          const barH = Math.max(4, (val / maxVal) * plotH);
          const bx = plotX + lIdx * slotW + groupPad + dsIdx * barW;
          const by = plotY + plotH - barH;
          const color =
            dsCount === 1
              ? CHART_ACCENT_COLORS[lIdx % CHART_ACCENT_COLORS.length]
              : CHART_ACCENT_COLORS[dsIdx % CHART_ACCENT_COLORS.length];

          rc.rectangle(bx, by, Math.max(8, barW - 4), barH, {
            fill: color,
            fillStyle: 'hachure',
            fillWeight: 1.2,
            hachureGap: 6,
            stroke: palette.titleColor,
            strokeWidth: 1.8,
            roughness: 1.35,
            seed: 500 + lIdx * 13 + dsIdx * 7,
          });

          ctx.fillStyle = palette.titleColor;
          ctx.font = '700 12px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillText(`${val}${spec.unit || ''}`, bx + (barW - 4) / 2, by - 7);
        });
      });
    }

    // X-axis category labels
    labels.forEach((lbl, idx) => {
      const lx = plotX + slotW * idx + slotW / 2;
      ctx.fillStyle = palette.textColor;
      ctx.font = '600 13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(lbl.slice(0, 16), lx, plotY + plotH + 14);
    });

    // Multi-series legend at bottom
    if (datasets.length > 1) {
      let legX = plotX;
      const legY = height - 62;
      datasets.forEach((ds, idx) => {
        const color = CHART_ACCENT_COLORS[idx % CHART_ACCENT_COLORS.length];
        rc.rectangle(legX, legY, 18, 18, {
          fill: color,
          fillStyle: 'hachure',
          stroke: palette.titleColor,
          strokeWidth: 1.4,
          roughness: 1.2,
          seed: 700 + idx,
        });
        ctx.fillStyle = palette.textColor;
        ctx.font = '600 13px Inter, system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(ds.label.slice(0, 24), legX + 26, legY + 9);
        legX += Math.min(260, ctx.measureText(ds.label.slice(0, 24)).width + 64);
      });
    }
  }

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode sketch chart PNG.'));
      },
      'image/png',
      0.95
    );
  });
};
