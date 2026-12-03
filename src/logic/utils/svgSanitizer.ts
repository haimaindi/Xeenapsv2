import DOMPurify from 'dompurify';
import { ConceptImageTheme } from '../types/types';

const DEFAULT_WIDTH = 960;
const DEFAULT_HEIGHT = 560;

/**
 * Extract raw SVG markup from potential markdown fences or surrounding text.
 */
export const extractRawSvgMarkup = (raw: string): string => {
  const cleaned = String(raw || '')
    .replace(/^```(?:svg|xml|html)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();

  const match = cleaned.match(/<svg[\s\S]*<\/svg>/i);
  return match ? match[0].trim() : cleaned;
};

export const hasEmbeddedRasterImage = (rawSvg: string): boolean =>
  /<image[\s>]/i.test(String(rawSvg || '')) || /data:image\/(?:png|jpeg|jpg|webp|gif)/i.test(String(rawSvg || ''));

/**
 * Sanitize LLM-generated or open-access vector SVG strictly via DOMPurify so it is XSS-safe
 * and free of <foreignObject> or external image links that taint HTML5 Canvas.
 */
export const sanitizeAndNormalizeSvg = (
  rawSvg: string,
  theme: ConceptImageTheme = 'academic-light'
): string => {
  const extracted = extractRawSvgMarkup(rawSvg);
  if (!extracted || !/<svg[\s>]/i.test(extracted)) {
    throw new Error('AI did not return valid SVG markup.');
  }

  const sanitized = DOMPurify.sanitize(extracted, {
    USE_PROFILES: { svg: true, svgFilters: true },
    ADD_ATTR: ['data-beat', 'data-layer'],
    FORBID_TAGS: [
      'script',
      'foreignObject',
      'foreignobject',
      'iframe',
      'object',
      'embed',
      'audio',
      'video',
      'image',
      'a',
    ],
    FORBID_ATTR: [
      'onload',
      'onerror',
      'onclick',
      'onmouseover',
      'onfocus',
      'onmouseenter',
      'xlink:href',
    ],
  });

  if (!sanitized || !/<svg[\s>]/i.test(sanitized)) {
    throw new Error('SVG markup failed security sanitization.');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(sanitized, 'image/svg+xml');
  const parserError = doc.querySelector('parsererror');
  const svgEl = doc.documentElement;

  if (parserError || !svgEl || svgEl.tagName.toLowerCase() !== 'svg') {
    throw new Error('Sanitized SVG could not be parsed as valid XML.');
  }

  // Strip any accidental remote href/src references on remaining elements
  const allEls = svgEl.querySelectorAll('*');
  allEls.forEach((el) => {
    ['href', 'xlink:href', 'src'].forEach((attr) => {
      const val = el.getAttribute(attr);
      if (val && !val.startsWith('#')) {
        el.removeAttribute(attr);
      }
    });
  });

  let minX = 0;
  let minY = 0;
  let vbWidth = DEFAULT_WIDTH;
  let vbHeight = DEFAULT_HEIGHT;
  const viewBox = svgEl.getAttribute('viewBox');

  if (viewBox) {
    const parts = viewBox
      .trim()
      .split(/[\s,]+/)
      .map((n) => Number(n));
    if (
      parts.length === 4 &&
      Number.isFinite(parts[0]) &&
      Number.isFinite(parts[1]) &&
      Number.isFinite(parts[2]) &&
      parts[2] > 0 &&
      Number.isFinite(parts[3]) &&
      parts[3] > 0
    ) {
      minX = parts[0];
      minY = parts[1];
      vbWidth = Math.min(2400, Math.max(200, Math.ceil(parts[2])));
      vbHeight = Math.min(2400, Math.max(160, Math.ceil(parts[3])));
      svgEl.setAttribute('viewBox', `${minX} ${minY} ${vbWidth} ${vbHeight}`);
    }
  } else {
    const wAttr = parseFloat(svgEl.getAttribute('width') || '');
    const hAttr = parseFloat(svgEl.getAttribute('height') || '');
    if (Number.isFinite(wAttr) && wAttr >= 120 && wAttr <= 2400) vbWidth = Math.ceil(wAttr);
    if (Number.isFinite(hAttr) && hAttr >= 120 && hAttr <= 2400) vbHeight = Math.ceil(hAttr);
    svgEl.setAttribute('viewBox', `0 0 ${vbWidth} ${vbHeight}`);
  }

  svgEl.setAttribute('width', String(vbWidth));
  svgEl.setAttribute('height', String(vbHeight));
  svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  // Ensure accessible font stack inside SVG
  const existingStyle = svgEl.getAttribute('style') || '';
  if (!existingStyle.includes('font-family')) {
    svgEl.setAttribute('style', `${existingStyle ? `${existingStyle}; ` : ''}font-family: Inter, system-ui, sans-serif;`);
  }

  // Ensure a clean backdrop rect exists aligned to (minX, minY) if none of the top-level rects already cover it
  const directRects = Array.from(svgEl.children).filter(
    (el) => el.tagName.toLowerCase() === 'rect'
  );
  const hasBackdrop = directRects.some((r) => {
    const wAttr = r.getAttribute('width') || '';
    const hAttr = r.getAttribute('height') || '';
    const rw = parseFloat(wAttr);
    const rh = parseFloat(hAttr);
    return (
      wAttr === '100%' ||
      (Number.isFinite(rw) && rw >= vbWidth * 0.9 && (hAttr === '100%' || (Number.isFinite(rh) && rh >= vbHeight * 0.85)))
    );
  });

  if (!hasBackdrop) {
    const bgHex =
      theme === 'slate-dark'
        ? '#0F172A'
        : theme === 'blueprint-navy'
        ? '#002B49'
        : '#FFFFFF';
    const bgRect = doc.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bgRect.setAttribute('x', String(minX));
    bgRect.setAttribute('y', String(minY));
    bgRect.setAttribute('width', String(vbWidth));
    bgRect.setAttribute('height', String(vbHeight));
    bgRect.setAttribute('fill', bgHex);
    bgRect.setAttribute('rx', '12');
    bgRect.setAttribute('data-layer', 'backdrop');
    svgEl.insertBefore(bgRect, svgEl.firstChild);
  }

  return new XMLSerializer().serializeToString(svgEl);
};
