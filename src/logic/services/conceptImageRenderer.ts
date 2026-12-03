import Chart from 'chart.js/auto';
import {
  ConceptChartSpec,
  ConceptImageStyle,
  ConceptImageTheme,
} from '../types/types';
import {
  applyRoughSketchToSvg,
  renderSketchChartToPngBlob,
} from './conceptSketchRenderer';

export interface ThemePalette {
  background: string;
  surface: string;
  border: string;
  titleColor: string;
  textColor: string;
  mutedColor: string;
  primaryColor: string;
  secondaryColor: string;
  gridColor: string;
  mermaidThemeVariables: Record<string, string>;
}

export const getConceptThemePalette = (theme: ConceptImageTheme): ThemePalette => {
  if (theme === 'slate-dark') {
    return {
      background: '#0F172A',
      surface: '#1E293B',
      border: '#334155',
      titleColor: '#F8FAFC',
      textColor: '#E2E8F0',
      mutedColor: '#94A3B8',
      primaryColor: '#38BDF8',
      secondaryColor: '#FED400',
      gridColor: 'rgba(148, 163, 184, 0.16)',
      mermaidThemeVariables: {
        background: '#0F172A',
        primaryColor: '#1E293B',
        primaryTextColor: '#F8FAFC',
        primaryBorderColor: '#38BDF8',
        lineColor: '#7DD3FC',
        secondaryColor: '#0F172A',
        tertiaryColor: '#1E293B',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '14px',
      },
    };
  }

  if (theme === 'blueprint-navy') {
    return {
      background: '#002B49',
      surface: '#003B64',
      border: '#0E5A8A',
      titleColor: '#FFFFFF',
      textColor: '#E0F2FE',
      mutedColor: '#BAE6FD',
      primaryColor: '#FED400',
      secondaryColor: '#38BDF8',
      gridColor: 'rgba(186, 230, 253, 0.16)',
      mermaidThemeVariables: {
        background: '#002B49',
        primaryColor: '#003B64',
        primaryTextColor: '#FFFFFF',
        primaryBorderColor: '#FED400',
        lineColor: '#7DD3FC',
        secondaryColor: '#004A74',
        tertiaryColor: '#002B49',
        fontFamily: 'Inter, system-ui, sans-serif',
        fontSize: '14px',
      },
    };
  }

  return {
    background: '#FFFFFF',
    surface: '#F8FAFC',
    border: '#CBD5E1',
    titleColor: '#004A74',
    textColor: '#1E293B',
    mutedColor: '#64748B',
    primaryColor: '#004A74',
    secondaryColor: '#FED400',
    gridColor: 'rgba(15, 23, 42, 0.08)',
    mermaidThemeVariables: {
      background: '#FFFFFF',
      primaryColor: '#F0F9FF',
      primaryTextColor: '#004A74',
      primaryBorderColor: '#004A74',
      lineColor: '#0284C7',
      secondaryColor: '#FEF9C3',
      tertiaryColor: '#F8FAFC',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '14px',
    },
  };
};

let mermaidRenderCounter = 0;

import { sanitizeAndNormalizeSvg } from '../utils/svgSanitizer';
import { loadMermaidRuntime } from '../utils/mermaidLoader';

export const renderIllustrationSvg = (
  svgCode: string,
  theme: ConceptImageTheme,
  style: ConceptImageStyle = 'publication'
): string => {
  const palette = getConceptThemePalette(theme);
  const safeSvg = sanitizeAndNormalizeSvg(svgCode, theme);
  if (style === 'sketch') {
    return applyRoughSketchToSvg(safeSvg, palette);
  }
  return safeSvg;
};

export const renderMermaidDiagramToSvg = async (
  code: string,
  theme: ConceptImageTheme,
  style: ConceptImageStyle = 'publication'
): Promise<string> => {
  const [mermaid, palette] = await Promise.all([
    loadMermaidRuntime(),
    Promise.resolve(getConceptThemePalette(theme)),
  ]);
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    htmlLabels: false,
    themeVariables: palette.mermaidThemeVariables,
    flowchart: {
      htmlLabels: false,
      useMaxWidth: false,
      curve: 'basis',
      padding: 18,
    },
    sequence: {
      useMaxWidth: false,
    },
  });

  mermaidRenderCounter += 1;
  const renderId = `xeenaps_mmd_${Date.now()}_${mermaidRenderCounter}`;
  const { svg } = await mermaid.render(renderId, code);
  if (style === 'sketch') {
    return applyRoughSketchToSvg(svg, palette);
  }
  return svg;
};

const utf8ToBase64 = (str: string): string => {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

export const svgStringToPngBlob = async (
  svgString: string,
  theme: ConceptImageTheme,
  title?: string
): Promise<Blob> => {
  const palette = getConceptThemePalette(theme);
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, 'image/svg+xml');
  const svgEl = doc.documentElement;

  let width = 1000;
  let height = 650;

  const viewBoxAttr = svgEl.getAttribute('viewBox');
  if (viewBoxAttr) {
    const parts = viewBoxAttr
      .trim()
      .split(/[\s,]+/)
      .map((n) => Number(n));
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      width = Math.ceil(parts[2]);
      height = Math.ceil(parts[3]);
    }
  } else {
    const wAttr = parseFloat(svgEl.getAttribute('width') || '');
    const hAttr = parseFloat(svgEl.getAttribute('height') || '');
    if (Number.isFinite(wAttr) && wAttr > 0) width = Math.ceil(wAttr);
    if (Number.isFinite(hAttr) && hAttr > 0) height = Math.ceil(hAttr);
  }

  svgEl.setAttribute('width', String(width));
  svgEl.setAttribute('height', String(height));
  if (!svgEl.getAttribute('xmlns')) {
    svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }

  const serialized = new XMLSerializer().serializeToString(svgEl);
  const dataUri = `data:image/svg+xml;base64,${utf8ToBase64(serialized)}`;

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to rasterize SVG diagram.'));
    image.src = dataUri;
  });

  const pad = 48;
  const headerHeight = title ? 56 : 0;
  const scale = 2;
  const canvasWidth = Math.max(800, width + pad * 2);
  const canvasHeight = Math.max(480, height + pad * 2 + headerHeight);

  const canvas = document.createElement('canvas');
  canvas.width = canvasWidth * scale;
  canvas.height = canvasHeight * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is unavailable.');
  }

  ctx.scale(scale, scale);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  if (title) {
    ctx.fillStyle = palette.titleColor;
    ctx.font = '700 20px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(title.slice(0, 90), pad, pad / 2 + 22);

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, pad / 2 + 44);
    ctx.lineTo(canvasWidth - pad, pad / 2 + 44);
    ctx.stroke();
  }

  const drawX = Math.max(pad, (canvasWidth - width) / 2);
  const drawY = pad + headerHeight;
  ctx.drawImage(img, drawX, drawY, width, height);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode PNG image.'));
      },
      'image/png',
      0.95
    );
  });
};

const CHART_SERIES_COLORS = [
  { bg: 'rgba(2, 132, 199, 0.78)', border: '#0284C7' },
  { bg: 'rgba(16, 185, 129, 0.78)', border: '#059669' },
  { bg: 'rgba(245, 158, 11, 0.78)', border: '#D97706' },
  { bg: 'rgba(139, 92, 246, 0.78)', border: '#7C3AED' },
];

const DOUGHNUT_SLICE_COLORS = [
  '#0284C7',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#F43F5E',
  '#06B6D4',
  '#84CC16',
  '#EC4899',
];

export const renderChartToPngBlob = async (
  spec: ConceptChartSpec,
  theme: ConceptImageTheme,
  style: ConceptImageStyle = 'publication'
): Promise<Blob> => {
  const palette = getConceptThemePalette(theme);
  if (style === 'sketch') {
    return renderSketchChartToPngBlob(spec, palette);
  }
  const width = 1200;
  const height = 740;

  const chartCanvas = document.createElement('canvas');
  chartCanvas.width = 1080;
  chartCanvas.height = 520;

  const isDoughnut = spec.chartType === 'doughnut';
  const datasets = spec.datasets.map((ds, idx) => {
    const c = CHART_SERIES_COLORS[idx % CHART_SERIES_COLORS.length];
    return {
      label: ds.label,
      data: ds.values,
      backgroundColor: isDoughnut
        ? spec.labels.map((_, lIdx) => DOUGHNUT_SLICE_COLORS[lIdx % DOUGHNUT_SLICE_COLORS.length])
        : spec.chartType === 'line'
        ? c.border
        : c.bg,
      borderColor: isDoughnut ? palette.background : c.border,
      borderWidth: 2,
      tension: 0.3,
      fill: false,
      borderRadius: spec.chartType === 'bar' ? 6 : 0,
    };
  });

  const chartInstance = new Chart(chartCanvas, {
    type: spec.chartType,
    data: {
      labels: spec.labels,
      datasets,
    },
    options: {
      responsive: false,
      animation: false,
      devicePixelRatio: 2,
      plugins: {
        ...({ datalabels: { display: false } } as Record<string, unknown>),
        legend: {
          display: spec.datasets.length > 1 || isDoughnut,
          position: 'bottom',
          labels: {
            color: palette.textColor,
            font: { family: 'Inter, system-ui, sans-serif', size: 13, weight: 600 },
            padding: 16,
          },
        },
        title: {
          display: false,
        },
      },
      scales:
        spec.chartType === 'doughnut'
          ? undefined
          : spec.chartType === 'radar'
          ? {
              r: {
                grid: { color: palette.gridColor },
                angleLines: { color: palette.gridColor },
                pointLabels: {
                  color: palette.textColor,
                  font: { family: 'Inter, system-ui, sans-serif', size: 13, weight: 600 },
                },
                ticks: { color: palette.mutedColor, backdropColor: 'transparent' },
              },
            }
          : {
              x: {
                grid: { color: palette.gridColor },
                ticks: {
                  color: palette.textColor,
                  font: { family: 'Inter, system-ui, sans-serif', size: 13, weight: 500 },
                },
              },
              y: {
                grid: { color: palette.gridColor },
                ticks: {
                  color: palette.textColor,
                  font: { family: 'Inter, system-ui, sans-serif', size: 13, weight: 500 },
                  callback: (val) => (spec.unit ? `${val}${spec.unit}` : String(val)),
                },
              },
            },
    },
  });

  try {
    const outCanvas = document.createElement('canvas');
    outCanvas.width = width * 2;
    outCanvas.height = height * 2;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D context is unavailable.');
    }

    ctx.scale(2, 2);
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = palette.titleColor;
    ctx.font = '700 26px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(spec.title.slice(0, 80), 60, 62);

    if (spec.subtitle) {
      ctx.fillStyle = palette.mutedColor;
      ctx.font = '500 15px Inter, system-ui, sans-serif';
      ctx.fillText(spec.subtitle.slice(0, 110), 60, 92);
    }

    ctx.strokeStyle = palette.border;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(60, 114);
    ctx.lineTo(width - 60, 114);
    ctx.stroke();

    ctx.drawImage(chartCanvas, 60, 140, 1080, 520);

    return await new Promise<Blob>((resolve, reject) => {
      outCanvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to encode chart PNG.'));
        },
        'image/png',
        0.95
      );
    });
  } finally {
    chartInstance.destroy();
  }
};

let cachedSafeFontCss: string | null = null;

const blobToBase64DataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to encode font resource.'));
    };
    reader.onerror = () => reject(new Error('Failed to read font resource.'));
    reader.readAsDataURL(blob);
  });

/**
 * Collect @font-face CSS from accessible same-origin stylesheets (such as bundled KaTeX fonts)
 * and inline their font binary data URLs, bypassing cross-origin stylesheets (Google Fonts / CDNs)
 * that otherwise force html-to-image to fall back to skipFonts: true and strip math glyphs.
 */
const buildSafeFontEmbedCss = async (): Promise<string> => {
  if (cachedSafeFontCss !== null) return cachedSafeFontCss;

  const fontFaceRules: string[] = [];
  const sheets = Array.from(document.styleSheets || []);

  for (const sheet of sheets) {
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // Cross-origin stylesheet (e.g. fonts.googleapis.com) — skip safely
      continue;
    }
    if (!rules) continue;

    const baseHref = sheet.href || window.location.href;
    for (const rule of Array.from(rules)) {
      if (rule.type !== CSSRule.FONT_FACE_RULE) continue;
      let cssText = rule.cssText;
      const urlMatches = Array.from(cssText.matchAll(/url\((['"]?)([^)'"]+)\1\)/g));

      for (const m of urlMatches) {
        const rawUrl = m[2];
        if (!rawUrl || rawUrl.startsWith('data:')) continue;
        try {
          const resolvedUrl = new URL(rawUrl, baseHref).href;
          if (!resolvedUrl.startsWith(window.location.origin)) continue;
          const res = await fetch(resolvedUrl);
          if (!res.ok) continue;
          const fontBlob = await res.blob();
          const dataUrl = await blobToBase64DataUrl(fontBlob);
          cssText = cssText.replace(m[0], `url("${dataUrl}")`);
        } catch {
          // Keep original rule URL if individual font fetch fails
        }
      }
      fontFaceRules.push(cssText);
    }
  }

  cachedSafeFontCss = fontFaceRules.join('\n');
  return cachedSafeFontCss;
};

export const rasterizeElementToPngBlob = async (
  element: HTMLElement,
  backgroundColor: string
): Promise<Blob> => {
  const { toPng } = await import('html-to-image');
  let dataUrl: string;
  try {
    const fontEmbedCSS = await buildSafeFontEmbedCss();
    dataUrl = await toPng(element, {
      backgroundColor,
      pixelRatio: 2,
      cacheBust: true,
      fontEmbedCSS,
    });
  } catch {
    dataUrl = await toPng(element, {
      backgroundColor,
      pixelRatio: 2,
      skipFonts: true,
    });
  }
  const res = await fetch(dataUrl);
  return await res.blob();
};
