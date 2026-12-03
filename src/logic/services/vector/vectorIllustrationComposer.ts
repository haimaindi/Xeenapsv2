import { ConceptImageTheme } from '../../types/types';
import { sanitizeAndNormalizeSvg } from '../../utils/svgSanitizer';
import { callUniversalAi, parseAiJsonSafe } from '../universalAiService';
import {
  composeAnnotatedOpenSvgOnStage,
  findPureVectorSvgFromOpenAccess,
  VectorAnnotationCallout,
} from './openVectorAssetService';

export interface ComposedVectorIllustration {
  title: string;
  caption: string;
  svgCode: string;
  sourceProvider: 'wikimedia' | 'ai-svg';
  layerLabels: string[];
}

const getThemePaletteCue = (theme: ConceptImageTheme): string => {
  if (theme === 'slate-dark') {
    return 'Use dark slate background (#0F172A), bright high-contrast strokes (#38BDF8, #FED400, #34D399, #FB7185), soft dark fills (#1E293B, #0F172A), and crisp light text (#F8FAFC).';
  }
  if (theme === 'blueprint-navy') {
    return 'Use deep blueprint navy background (#002B49), crisp yellow/cyan blueprint strokes (#FED400, #38BDF8, #FFFFFF), soft blueprint fills (#003B64), and bright white text (#FFFFFF).';
  }
  return 'Use clean white background (#FFFFFF), academic navy/sky/emerald strokes (#004A74, #0284C7, #059669, #D97706), soft pastel fills (#F0F9FF, #ECFDF5, #FEF9C3, #FCE7F3), and dark readable text (#0F172A).';
};

interface VectorPlanResponse {
  strategy?: 'open-vector' | 'procedural-svg';
  title?: string;
  caption?: string;
  wikimediaQueries?: string[];
  annotations?: Array<{
    label?: string;
    detail?: string;
    side?: 'left' | 'right';
  }>;
}

/**
 * Two-pass vector illustration composer (100% non-raster):
 * 1) Plans whether a real-world object (heart, lungs, hand, house, cell, etc.) benefits from
 *    a pure-vector open-access SVG base + contextual callouts, OR a dedicated procedural SVG pass.
 * 2) Generates & sanitizes a layered, beat-grouped 960x560 SVG without competing with story/metadata tokens.
 */
export const composeLayeredVectorIllustration = async (options: {
  subjectPrompt: string;
  sourceContext?: string;
  language?: string;
  theme: ConceptImageTheme;
  desiredLayerCount?: number;
  signal?: AbortSignal;
}): Promise<ComposedVectorIllustration> => {
  const {
    subjectPrompt,
    sourceContext = '',
    language = 'English',
    theme,
    desiredLayerCount = 4,
    signal,
  } = options;

  const planPrompt = `PRIMARY USER VISUAL REQUEST (HIGHEST PRIORITY — FOLLOW EVERY DETAIL):
"${subjectPrompt.trim()}"

TARGET LANGUAGE FOR LABELS: ${language}
SUPPORTING CONTEXT EXCERPT:
${sourceContext.slice(0, 2200)}

Decide the best 100% vector illustration strategy:
- Use "open-vector" ONLY when the user asks for a standard single concrete biological, anatomical, architectural, or mechanical object (e.g. eukaryotic cell, nucleus, mitochondria, heart, lungs, kidney, brain, hand, bone, plant leaf, house, engine, turbine) where a clean Wikimedia SVG diagram matches the exact request AND can be annotated with all requested parts.
- Use "procedural-svg" whenever the user requests a custom composition, specific sub-part highlight/zoom, custom side-by-side visual comparison, custom spatial mechanism, multi-object scene, or bespoke instructional layout where drawing structured SVG primitives ensures every detail of the user's open-text request is faithfully illustrated.
- CRITICAL: Populate "annotations" covering the specific parts, concepts, or elements explicitly mentioned in the PRIMARY USER VISUAL REQUEST first!

Return ONLY valid JSON:
{
  "strategy": "open-vector" | "procedural-svg",
  "title": "Concise title (4-8 words) in ${language}",
  "caption": "1-sentence visual explanation in ${language}",
  "wikimediaQueries": ["2 concise English Wikimedia Commons SVG search queries (e.g. 'human heart anatomy', 'eukaryotic cell')"],
  "annotations": [
    { "label": "Part name (1-3 words) in ${language}", "detail": "Concise 4-8 word role in ${language}", "side": "left" | "right" }
  ]
}`;

  const planRaw = await callUniversalAi({
    provider: 'gemini',
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt: planPrompt,
    systemInstruction:
      'You are a Scientific Vector Visual Planner. Output ONLY valid JSON. Prioritize every concrete object, part, and layout instruction from the user request. Always write title, caption, and annotations in the requested target language, while keeping wikimediaQueries in crisp English.',
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 2048,
    signal,
  });

  const plan = (parseAiJsonSafe(planRaw) || {}) as VectorPlanResponse;
  const resolvedTitle = String(plan.title || subjectPrompt.slice(0, 56)).trim();
  const resolvedCaption = String(plan.caption || subjectPrompt).trim();
  const annotations: VectorAnnotationCallout[] = Array.isArray(plan.annotations)
    ? plan.annotations
        .filter((a) => a && a.label)
        .slice(0, Math.min(6, Math.max(3, desiredLayerCount)))
        .map((a, idx) => ({
          label: String(a.label).trim(),
          detail: a.detail ? String(a.detail).trim() : '',
          side: a.side === 'left' || a.side === 'right' ? a.side : idx % 2 === 0 ? 'left' : 'right',
        }))
    : [];

  // Path A: Try pure-vector open-access SVG first when appropriate
  if (
    plan.strategy === 'open-vector' &&
    Array.isArray(plan.wikimediaQueries) &&
    plan.wikimediaQueries.length > 0
  ) {
    const openSvg = await findPureVectorSvgFromOpenAccess(plan.wikimediaQueries, signal);
    if (openSvg) {
      const composedSvg = composeAnnotatedOpenSvgOnStage(openSvg.svgCode, {
        theme,
        title: resolvedTitle,
        annotations,
      });
      return {
        title: resolvedTitle,
        caption: resolvedCaption,
        svgCode: composedSvg,
        sourceProvider: 'wikimedia',
        layerLabels: annotations.map((a) => a.label),
      };
    }
  }

  // Path B: Dedicated Structured Procedural SVG Pass (semantic back-to-front layers + beat tags)
  const paletteCue = getThemePaletteCue(theme);
  const labelHints =
    annotations.length > 0
      ? annotations.map((a, i) => `Beat ${i + 1}: ${a.label} — ${a.detail || ''}`).join('\n')
      : `Include ${desiredLayerCount} clearly labeled structural parts.`;

  const svgPrompt = `Create a richly detailed, well-proportioned standalone SVG vector illustration (viewBox="0 0 960 560") for:
SUBJECT TITLE: "${resolvedTitle}"
HIGHEST PRIORITY USER CUSTOM REQUEST (EVERY REQUESTED OBJECT, PART, ARRANGEMENT & FOCUS MUST BE FAITHFULLY DRAWN): "${subjectPrompt.trim()}"
LANGUAGE: ${language}

STRUCTURAL PARTS TO DRAW & LABEL:
${labelHints}

SUPPORTING CONTEXT:
${sourceContext.slice(0, 1800)}

STRICT VECTOR DRAWING ARCHITECTURE:
1. ${paletteCue}
2. Draw authentic, recognizable geometric shapes (<ellipse>, <circle>, <path>, <polygon>, <rect>, <line>) representing the exact real objects, parts, or comparisons requested by the user in the center zone (x: 240..720, y: 75..500) — NEVER draw generic empty boxes with arrows when depicting an object (for a cell draw membrane + double-ring nucleus + cristae mitochondria; for a house draw pitched roof + walls + windows + door; for lungs draw trachea + bronchi + left/right lobes; for a heart draw chambers + aorta/vessels; for a hand draw palm + articulated fingers).
3. STRICT LAYER ORDER (back-to-front) & BEAT ATTRIBUTES:
   - Wrap main outer contour/body in <g data-layer="base" data-beat="0">...</g>.
   - Wrap each internal component + its dashed leader line + its margin label card (placed cleanly in left margin x: 32..225 or right margin x: 735..928 so labels NEVER overlap the artwork!) in <g data-layer="detail" data-beat="1">, <g data-beat="2">, etc.
4. Keep EVERY coordinate strictly inside 0..960 x 0..560 with >= 32px outer margin.
5. NEVER use <script>, <foreignObject>, <image>, or external URLs.
6. Return ONLY valid JSON: { "svgCode": "<svg viewBox=\\"0 0 960 560\\" xmlns=\\"http://www.w3.org/2000/svg\\">...</svg>" }`;

  const svgRaw = await callUniversalAi({
    provider: 'gemini',
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt: svgPrompt,
    systemInstruction:
      'You are an expert Technical & Scientific SVG Illustrator. Focus 100% on accurate visual proportions, back-to-front layering, clean margin callouts, and valid standalone SVG XML inside JSON key "svgCode".',
    jsonMode: true,
    temperature: 0.25,
    maxTokens: 6144,
    signal,
  });

  const parsedSvg = parseAiJsonSafe(svgRaw);
  const rawMarkup = String(parsedSvg?.svgCode || parsedSvg?.svg || svgRaw || '').trim();
  const safeSvg = sanitizeAndNormalizeSvg(rawMarkup, theme);

  return {
    title: resolvedTitle,
    caption: resolvedCaption,
    svgCode: safeSvg,
    sourceProvider: 'ai-svg',
    layerLabels: annotations.map((a) => a.label),
  };
};
