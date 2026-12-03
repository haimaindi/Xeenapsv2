import type { Font } from 'opentype.js';
import type { RoughGenerator } from 'roughjs/bin/generator';

export interface MathJaxPathOutput {
  width: number;
  height: number;
  minX: number;
  minY: number;
  paths: Array<{ d: string; fillRule?: string }>;
}

let cachedFontPromise: Promise<Font | null> | null = null;
let cachedRoughGenPromise: Promise<RoughGenerator> | null = null;
let cachedMathJaxPromise: Promise<
  ((tex: string, display?: boolean) => MathJaxPathOutput | null) | null
> | null = null;

/**
 * Lazy-load local PatrickHand TTF font for opentype.js glyph path extraction.
 * Uses local /fonts/ asset to guarantee zero CORS issues offline and during Canvas/WebCodecs export.
 */
export const loadWhiteboardHandFont = async (): Promise<Font | null> => {
  if (cachedFontPromise) return cachedFontPromise;
  cachedFontPromise = (async () => {
    try {
      const opentypeModule = await import('opentype.js');
      const parse =
        opentypeModule.parse ||
        (opentypeModule.default as unknown as typeof opentypeModule)?.parse;
      if (typeof parse !== 'function') return null;

      const res = await fetch('/fonts/PatrickHand-Regular.ttf', {
        cache: 'force-cache',
      });
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return parse(buf);
    } catch (err) {
      console.warn('[WhiteboardAssetLoader] Failed to load handwriting font:', err);
      return null;
    }
  })();
  return cachedFontPromise;
};

/**
 * Lazy-load RoughJS generator for deterministic offscreen stroke geometry.
 */
export const loadRoughGenerator = async (): Promise<RoughGenerator> => {
  if (cachedRoughGenPromise) return cachedRoughGenPromise;
  cachedRoughGenPromise = (async () => {
    const roughModule = await import('roughjs');
    const roughApi =
      roughModule.default && typeof roughModule.default.generator === 'function'
        ? roughModule.default
        : (roughModule as unknown as typeof roughModule.default);
    return roughApi.generator();
  })();
  return cachedRoughGenPromise;
};

import {
  estimatePathLengthAndSamplesFast,
  IDENTITY_MATRIX,
  Matrix2D,
  multiplyMatrix,
  parseSvgTransformAttr,
  transformSvgPathData,
} from './svgPathGeometry';

/**
 * Lazy-load prebuilt MathJax tex-svg runtime from /vendor/mathjax-tex-svg.js (fontCache disabled)
 * so math formulas draw cleanly stroke-by-stroke onto Canvas without bloating Vite/Rollup startup.
 */
export const loadMathJaxPathCompiler = async (): Promise<
  ((tex: string, display?: boolean) => MathJaxPathOutput | null) | null
> => {
  if (cachedMathJaxPromise) return cachedMathJaxPromise;
  cachedMathJaxPromise = (async () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return null;
    }

    try {
      const win = window as unknown as { MathJax?: any };
      if (!win.MathJax?.tex2svg) {
        win.MathJax = {
          svg: { fontCache: 'none' },
          startup: { typeset: false },
        };

        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector(
            'script[data-xeenaps-mathjax="true"]'
          ) as HTMLScriptElement | null;
          if (existing) {
            if (win.MathJax?.tex2svg) {
              resolve();
              return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener(
              'error',
              () => reject(new Error('Failed to load MathJax runtime.')),
              { once: true }
            );
            return;
          }

          const script = document.createElement('script');
          script.src = '/vendor/mathjax-tex-svg.js';
          script.async = true;
          script.dataset.xeenapsMathjax = 'true';
          script.onload = () => resolve();
          script.onerror = () => reject(new Error('Failed to load MathJax runtime.'));
          document.head.appendChild(script);
        });
      }

      if (win.MathJax?.startup?.promise) {
        await win.MathJax.startup.promise;
      }

      if (typeof win.MathJax?.tex2svg !== 'function') {
        return null;
      }

      return (rawTex: string, display = true): MathJaxPathOutput | null => {
        try {
          const cleanedTex = String(rawTex || '')
            .replace(/^\$+|\$+$/g, '')
            .replace(/²/g, '^2')
            .replace(/³/g, '^3')
            .replace(/×/g, '\\times ')
            .replace(/÷/g, '\\div ')
            .replace(/±/g, '\\pm ')
            .replace(/≤/g, '\\le ')
            .replace(/≥/g, '\\ge ')
            .replace(/≠/g, '\\ne ')
            .replace(/≈/g, '\\approx ')
            .replace(/→/g, '\\rightarrow ')
            .replace(/√([a-zA-Z0-9_]+)/g, '\\sqrt{$1}')
            .trim();
          if (!cleanedTex) return null;

          const container = win.MathJax.tex2svg(cleanedTex, { display }) as HTMLElement | null;
          const svgEl = container?.querySelector('svg');
          if (!svgEl) return null;

          const vbRaw = svgEl.getAttribute('viewBox') || '0 0 1000 500';
          const vb = vbRaw.split(/[\s,]+/).map(Number);
          const minX = vb[0] || 0;
          const minY = vb[1] || 0;
          const width = Math.max(1, vb[2] || 1000);
          const height = Math.max(1, vb[3] || 500);

          const paths: Array<{ d: string; fillRule?: string }> = [];

          const walk = (el: Element, accMatrix: Matrix2D) => {
            const localMatrix = parseSvgTransformAttr(el.getAttribute('transform'));
            const combined = multiplyMatrix(accMatrix, localMatrix);
            const tag = el.tagName.toLowerCase();

            if (tag === 'path') {
              const rawD = el.getAttribute('d');
              if (rawD) {
                const transformed = transformSvgPathData(rawD, combined);
                if (transformed) {
                  paths.push({
                    d: transformed,
                    fillRule: el.getAttribute('fill-rule') || undefined,
                  });
                }
              }
            } else if (tag === 'rect') {
              const rx = Number(el.getAttribute('x') || 0);
              const ry = Number(el.getAttribute('y') || 0);
              const rw = Number(el.getAttribute('width') || 0);
              const rh = Number(el.getAttribute('height') || 0);
              if (rw > 0 && rh > 0) {
                const rectD = `M${rx} ${ry} H${rx + rw} V${ry + rh} H${rx} Z`;
                paths.push({ d: transformSvgPathData(rectD, combined) });
              }
            }

            for (let c = 0; c < el.children.length; c++) {
              walk(el.children[c], combined);
            }
          };

          walk(svgEl, IDENTITY_MATRIX);
          if (paths.length === 0) return null;
          return { width, height, minX, minY, paths };
        } catch {
          return null;
        }
      };
    } catch (err) {
      console.warn('[WhiteboardAssetLoader] Failed to initialize MathJax:', err);
      return null;
    }
  })();
  return cachedMathJaxPromise;
};

/**
 * Compute path length and evenly spaced (x, y) anchor samples along an SVG path
 * using fast pure-math polyline geometry without synchronous DOM reflow overhead.
 */
export const computePathLengthAndSamples = (
  d: string,
  sampleCount = 24
): { totalLength: number; samples: Array<{ x: number; y: number }> } => {
  return estimatePathLengthAndSamplesFast(d, sampleCount);
};
