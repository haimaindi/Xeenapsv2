import { ConceptImageTheme } from '../../types/types';
import {
  extractRawSvgMarkup,
  hasEmbeddedRasterImage,
  sanitizeAndNormalizeSvg,
} from '../../utils/svgSanitizer';

export interface VectorAnnotationCallout {
  label: string;
  detail?: string;
  side: 'left' | 'right';
}

export interface OpenVectorSearchResult {
  svgCode: string;
  sourceTitle: string;
  sourceUrl?: string;
}

const MAX_EXTERNAL_SVG_BYTES = 165_000;

const buildStagePalette = (theme: ConceptImageTheme) => {
  if (theme === 'slate-dark') {
    return {
      bg: '#0F172A',
      surface: '#1E293B',
      border: '#38BDF8',
      text: '#F8FAFC',
      muted: '#94A3B8',
      accent: '#FED400',
      line: '#7DD3FC',
    };
  }
  if (theme === 'blueprint-navy') {
    return {
      bg: '#002B49',
      surface: '#003B64',
      border: '#FED400',
      text: '#FFFFFF',
      muted: '#BAE6FD',
      accent: '#FED400',
      line: '#38BDF8',
    };
  }
  return {
    bg: '#FFFFFF',
    surface: '#F0F9FF',
    border: '#0284C7',
    text: '#0F172A',
    muted: '#475569',
    accent: '#004A74',
    line: '#0284C7',
  };
};

const fetchSvgTextClean = async (
  svgUrl: string,
  signal?: AbortSignal
): Promise<string | null> => {
  const tryReadSvg = async (url: string): Promise<string | null> => {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (ctype.includes('html') || ctype.includes('json')) return null;
    const text = await res.text();
    if (!text || text.length > MAX_EXTERNAL_SVG_BYTES) return null;
    const extracted = extractRawSvgMarkup(text);
    if (!/<svg[\s>]/i.test(extracted)) return null;
    if (hasEmbeddedRasterImage(extracted)) return null;
    return extracted;
  };

  try {
    const proxied = await tryReadSvg(
      `/api/download-image?url=${encodeURIComponent(svgUrl)}&filename=vector`
    );
    if (proxied) return proxied;
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
  }

  try {
    return await tryReadSvg(svgUrl);
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    return null;
  }
};

const scoreWikimediaSvgCandidate = (title: string, url: string): number => {
  const lowerUrl = url.toLowerCase();
  if (!lowerUrl.endsWith('.svg')) return -100;
  const lowerTitle = title.toLowerCase();
  let score = 10;
  if (/diagram|scheme|anatomy|structure|cross|section|vector|icon|chart/.test(lowerTitle)) {
    score += 4;
  }
  if (/unlabeled|blank|no_text|clean/.test(lowerTitle)) {
    score += 6;
  }
  if (/logo|flag|coat_of_arms|map|locator|icon-?button|symbol/.test(lowerTitle)) {
    score -= 8;
  }
  return score;
};

/**
 * Search Wikimedia Commons strictly for pure-vector `.svg` graphics (zero raster images).
 */
export const findPureVectorSvgFromOpenAccess = async (
  queries: string[],
  signal?: AbortSignal
): Promise<OpenVectorSearchResult | null> => {
  const cleanQueries = queries.map((q) => q.trim()).filter(Boolean).slice(0, 3);
  if (cleanQueries.length === 0) return null;

  for (const rawQ of cleanQueries) {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const wikiQuery = /svg|diagram|vector/i.test(rawQ) ? rawQ : `${rawQ} diagram`;
    const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      `${wikiQuery} filemime:image/svg+xml`
    )}&gsrlimit=12&prop=imageinfo&iiprop=url|size|mime&format=json&origin=*`;

    try {
      const res = await fetch(endpoint, { signal });
      if (!res.ok) continue;
      const data = await res.json().catch(() => null);
      const pages = data?.query?.pages || {};

      const candidates = Object.keys(pages)
        .map((id) => {
          const p = pages[id];
          const info = p?.imageinfo?.[0];
          const url = String(info?.url || '');
          const mime = String(info?.mime || '').toLowerCase();
          const title = String(p?.title || '');
          if (!url || (!url.toLowerCase().endsWith('.svg') && !mime.includes('svg'))) {
            return null;
          }
          return {
            title: title.replace(/^File:/i, '').replace(/\.svg$/i, '').replace(/_/g, ' '),
            url,
            sourceUrl: info?.descriptionurl,
            score: scoreWikimediaSvgCandidate(title, url),
          };
        })
        .filter((c): c is NonNullable<typeof c> => Boolean(c && c.score > 0))
        .sort((a, b) => b.score - a.score);

      for (const cand of candidates.slice(0, 4)) {
        const rawSvg = await fetchSvgTextClean(cand.url, signal);
        if (!rawSvg) continue;

        try {
          const parser = new DOMParser();
          const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
          const elCount = doc.querySelectorAll('path, circle, ellipse, rect, polygon, line').length;
          if (elCount >= 3 && elCount <= 450) {
            return {
              svgCode: rawSvg,
              sourceTitle: cand.title,
              sourceUrl: cand.sourceUrl,
            };
          }
        } catch {
          // Try next candidate
        }
      }
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    }
  }

  return null;
};

/**
 * Embed an external pure-vector SVG inside a standardized 960x560 stage
 * with beat-grouped left/right callout annotations & leader lines.
 */
export const composeAnnotatedOpenSvgOnStage = (
  rawExternalSvg: string,
  options: {
    theme: ConceptImageTheme;
    title: string;
    annotations?: VectorAnnotationCallout[];
  }
): string => {
  const { theme, title, annotations = [] } = options;
  const pal = buildStagePalette(theme);
  const safeInner = sanitizeAndNormalizeSvg(rawExternalSvg, theme);

  const parser = new DOMParser();
  const doc = parser.parseFromString(safeInner, 'image/svg+xml');
  const extSvg = doc.documentElement;

  const vbParts = (extSvg.getAttribute('viewBox') || '0 0 960 560')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const minX = Number.isFinite(vbParts[0]) ? vbParts[0] : 0;
  const minY = Number.isFinite(vbParts[1]) ? vbParts[1] : 0;
  const vbW = Number.isFinite(vbParts[2]) && vbParts[2] > 0 ? vbParts[2] : 960;
  const vbH = Number.isFinite(vbParts[3]) && vbParts[3] > 0 ? vbParts[3] : 560;

  // Strip inserted backdrop rect from external inner SVG so stage backdrop stays unified
  const innerNodes = Array.from(extSvg.childNodes).filter((node) => {
    if (node.nodeType !== 1) return false;
    const el = node as Element;
    return el.getAttribute('data-layer') !== 'backdrop';
  });

  const outDoc = parser.parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 560" width="960" height="560"></svg>`,
    'image/svg+xml'
  );
  const root = outDoc.documentElement;

  const createEl = (tag: string, attrs: Record<string, string | number>) => {
    const el = outDoc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  };

  // Backdrop
  root.appendChild(
    createEl('rect', {
      x: 0,
      y: 0,
      width: 960,
      height: 560,
      rx: 12,
      fill: pal.bg,
      'data-layer': 'backdrop',
    })
  );

  // Subtle title strip
  const titleEl = createEl('text', {
    x: 480,
    y: 42,
    'text-anchor': 'middle',
    fill: pal.accent,
    'font-size': 22,
    'font-weight': 700,
    'data-beat': '0',
  });
  titleEl.textContent = title.slice(0, 64);
  root.appendChild(titleEl);

  // Central stage container for the pure vector asset
  const hasCallouts = annotations.length > 0;
  const targetBoxX = hasCallouts ? 260 : 120;
  const targetBoxY = 72;
  const targetBoxW = hasCallouts ? 440 : 720;
  const targetBoxH = 440;

  const scale = Math.min(targetBoxW / vbW, targetBoxH / vbH);
  const drawW = vbW * scale;
  const drawH = vbH * scale;
  const offsetX = targetBoxX + (targetBoxW - drawW) / 2 - minX * scale;
  const offsetY = targetBoxY + (targetBoxH - drawH) / 2 - minY * scale;

  // Light backing card under vector artwork so dark themes remain legible even on dark-ink Wikimedia SVGs
  if (theme !== 'academic-light') {
    root.appendChild(
      createEl('rect', {
        x: targetBoxX - 12,
        y: targetBoxY - 8,
        width: targetBoxW + 24,
        height: targetBoxH + 16,
        rx: 16,
        fill: '#F8FAFC',
        stroke: pal.border,
        'stroke-width': 2,
        'data-beat': '0',
      })
    );
  }

  const artGroup = createEl('g', {
    'data-layer': 'artwork',
    'data-beat': '0',
    transform: `translate(${offsetX.toFixed(2)}, ${offsetY.toFixed(2)}) scale(${scale.toFixed(4)})`,
  });
  for (const node of innerNodes) {
    artGroup.appendChild(outDoc.importNode(node, true));
  }
  root.appendChild(artGroup);

  // Non-overlapping left & right callout cards grouped by beat
  const leftCalls = annotations.filter((a) => a.side === 'left').slice(0, 3);
  const rightCalls = annotations.filter((a) => a.side === 'right').slice(0, 3);

  const renderCalloutSide = (
    list: VectorAnnotationCallout[],
    side: 'left' | 'right',
    beatBase: number
  ) => {
    if (list.length === 0) return;
    const slotH = 112;
    const gapY = 20;
    const totalH = list.length * slotH + (list.length - 1) * gapY;
    const startY = 86 + (420 - totalH) / 2;

    list.forEach((item, idx) => {
      const boxX = side === 'left' ? 36 : 728;
      const boxW = 196;
      const boxY = startY + idx * (slotH + gapY);
      const anchorX = side === 'left' ? boxX + boxW : boxX;
      const anchorY = boxY + slotH / 2;
      const targetX = side === 'left' ? targetBoxX + 42 : targetBoxX + targetBoxW - 42;
      const targetY = 135 + ((idx + 0.5) / list.length) * 310;

      const g = createEl('g', {
        'data-layer': 'callout',
        'data-beat': String(beatBase + idx),
      });

      g.appendChild(
        createEl('line', {
          x1: anchorX,
          y1: anchorY,
          x2: targetX,
          y2: targetY,
          stroke: pal.line,
          'stroke-width': 2.2,
          'stroke-dasharray': '5 4',
        })
      );
      g.appendChild(
        createEl('circle', {
          cx: targetX,
          cy: targetY,
          r: 5,
          fill: pal.accent,
          stroke: pal.bg,
          'stroke-width': 1.5,
        })
      );
      g.appendChild(
        createEl('rect', {
          x: boxX,
          y: boxY,
          width: boxW,
          height: slotH,
          rx: 10,
          fill: pal.surface,
          stroke: pal.border,
          'stroke-width': 1.8,
        })
      );

      const lblEl = createEl('text', {
        x: boxX + 14,
        y: boxY + 30,
        fill: pal.accent,
        'font-size': 14,
        'font-weight': 700,
      });
      lblEl.textContent = item.label.slice(0, 24);
      g.appendChild(lblEl);

      const words = String(item.detail || '').trim().split(/\s+/).filter(Boolean);
      const lines: string[] = [];
      let cur = '';
      for (const w of words) {
        const cand = cur ? `${cur} ${w}` : w;
        if (cand.length <= 24) cur = cand;
        else {
          if (cur) lines.push(cur);
          cur = w;
          if (lines.length === 2) break;
        }
      }
      if (cur && lines.length < 2) lines.push(cur);

      lines.forEach((ln, lIdx) => {
        const dEl = createEl('text', {
          x: boxX + 14,
          y: boxY + 56 + lIdx * 20,
          fill: pal.muted,
          'font-size': 12,
          'font-weight': 500,
        });
        dEl.textContent = ln;
        g.appendChild(dEl);
      });

      root.appendChild(g);
    });
  };

  renderCalloutSide(leftCalls, 'left', 1);
  renderCalloutSide(rightCalls, 'right', 1 + leftCalls.length);

  return sanitizeAndNormalizeSvg(new XMLSerializer().serializeToString(root), theme);
};
