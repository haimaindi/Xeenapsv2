import {
  ConceptChartSpec,
  ConceptImageEngineMode,
  ConceptImageSpec,
  ConceptImageStyle,
  ConceptImageTheme,
  ConceptInfographicSpec,
  LibraryItem,
} from '../types/types';
import { fetchPreparedSourceForAudio } from './audioScriptAiService';
import { buildSmartSourceExcerpt } from './explanationInsightService';
import { buildLibraryMetadataContextBlock } from '../utils/documentAiContextUtils';
import { sanitizeAndNormalizeSvg } from '../utils/svgSanitizer';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { composeLayeredVectorIllustration } from './vector/vectorIllustrationComposer';
import { loadMermaidRuntime } from '../utils/mermaidLoader';

export interface GenerateConceptImageOptions {
  prompt: string;
  mode: ConceptImageEngineMode;
  theme: ConceptImageTheme;
  style?: ConceptImageStyle;
  language?: string;
  onStatus?: (status: string) => void;
  signal?: AbortSignal;
}

export const buildConceptImageSuggestions = (item: LibraryItem): string[] => {
  const shortTopic = (item.topic || item.title || 'this study').trim().slice(0, 60);
  return [
    `Create a clear step-by-step workflow diagram of the methodology and core process in ${shortTopic}`,
    `Create a structured concept infographic summarizing the main framework, key mechanisms, and takeaways`,
    `Create a comparative visual breakdown of key variables, findings, or conceptual trade-offs`,
  ];
};

const sanitizeMermaidCode = (raw: string): string => {
  return String(raw || '')
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
};

const ensureValidMermaidSyntax = async (
  code: string,
  signal?: AbortSignal
): Promise<string> => {
  const cleaned = sanitizeMermaidCode(code);
  if (!cleaned) {
    throw new Error('AI returned an empty Mermaid diagram.');
  }

  const mermaid = await loadMermaidRuntime();
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    htmlLabels: false,
    flowchart: { htmlLabels: false },
  });

  try {
    await mermaid.parse(cleaned);
    return cleaned;
  } catch (parseErr: any) {
    const errMsg = String(parseErr?.message || parseErr || 'Invalid Mermaid syntax');
    const repairPrompt = `Fix the following Mermaid diagram syntax error so it parses cleanly in Mermaid v11.
Rules:
1. Wrap any node label containing spaces, parentheses, colons, slashes, or punctuation inside double quotes, e.g. A["Step 1: Data Input (Raw)"].
2. Never use unescaped double quotes inside node labels; use single quotes or parentheses instead.
3. Keep the exact meaning and academic concepts intact.
4. Return ONLY valid JSON: { "mermaidCode": "..." }

Syntax error reported:
${errMsg}

Broken Mermaid code:
${cleaned}`;

    const repairedRaw = await callUniversalAi({
      provider: 'gemini',
      allowedProviders: ['gemini'],
      strictOrder: true,
      prompt: repairPrompt,
      systemInstruction:
        'You are a Mermaid v11 syntax repair assistant. Return ONLY valid JSON with key "mermaidCode".',
      jsonMode: true,
      temperature: 0.1,
      maxTokens: 4096,
      signal,
    });

    const repairedParsed = parseAiJsonSafe(repairedRaw);
    const repairedCode = sanitizeMermaidCode(repairedParsed?.mermaidCode || repairedRaw);
    await mermaid.parse(repairedCode);
    return repairedCode;
  }
};

const normalizeInfographicSpec = (
  raw: any,
  fallbackTitle: string
): ConceptInfographicSpec => {
  const validLayouts = ['pillars', 'steps', 'comparison', 'equation', 'table'] as const;
  const layout = validLayouts.includes(raw?.layout) ? raw.layout : 'pillars';
  const validAccents = ['sky', 'emerald', 'amber', 'violet', 'rose'] as const;

  const items = Array.isArray(raw?.items)
    ? raw.items
        .filter((it: any) => it && (it.label || it.detail))
        .slice(0, 6)
        .map((it: any, idx: number) => ({
          label: String(it.label || `Concept ${idx + 1}`).trim(),
          detail: String(it.detail || '').trim(),
          accent: validAccents.includes(it.accent)
            ? it.accent
            : validAccents[idx % validAccents.length],
        }))
    : [];

  const tableHeaders = Array.isArray(raw?.tableHeaders)
    ? raw.tableHeaders.map((h: any) => String(h || '').trim()).filter(Boolean).slice(0, 5)
    : undefined;

  const tableRows = Array.isArray(raw?.tableRows)
    ? raw.tableRows
        .filter((r: any) => Array.isArray(r) && r.length > 0)
        .slice(0, 8)
        .map((r: any[]) =>
          r.slice(0, tableHeaders?.length || 5).map((cell: any) => String(cell ?? '').trim())
        )
    : undefined;

  return {
    layout,
    badge: raw?.badge ? String(raw.badge).trim() : 'Concept Visual',
    headline: String(raw?.headline || fallbackTitle).trim(),
    subtitle: raw?.subtitle ? String(raw.subtitle).trim() : undefined,
    items,
    leftTitle: raw?.leftTitle ? String(raw.leftTitle).trim() : undefined,
    leftPoints: Array.isArray(raw?.leftPoints)
      ? raw.leftPoints.map((p: any) => String(p || '').trim()).filter(Boolean).slice(0, 6)
      : undefined,
    rightTitle: raw?.rightTitle ? String(raw.rightTitle).trim() : undefined,
    rightPoints: Array.isArray(raw?.rightPoints)
      ? raw.rightPoints.map((p: any) => String(p || '').trim()).filter(Boolean).slice(0, 6)
      : undefined,
    formula: raw?.formula ? String(raw.formula).trim() : undefined,
    formulaParts: Array.isArray(raw?.formulaParts)
      ? raw.formulaParts
          .filter((p: any) => p && (p.symbol || p.meaning))
          .slice(0, 6)
          .map((p: any) => ({
            symbol: String(p.symbol || '').trim(),
            meaning: String(p.meaning || '').trim(),
          }))
      : undefined,
    tableHeaders,
    tableRows,
    footerNote: raw?.footerNote ? String(raw.footerNote).trim() : undefined,
  };
};

const normalizeChartSpec = (raw: any, fallbackTitle: string): ConceptChartSpec => {
  const validTypes = ['bar', 'line', 'radar', 'doughnut'] as const;
  const chartType = validTypes.includes(raw?.chartType) ? raw.chartType : 'bar';
  const labels: string[] = Array.isArray(raw?.labels)
    ? raw.labels.map((l: any) => String(l || '').trim()).filter(Boolean).slice(0, 12)
    : [];

  const datasets = Array.isArray(raw?.datasets)
    ? raw.datasets
        .filter((ds: any) => ds && Array.isArray(ds.values))
        .slice(0, 4)
        .map((ds: any, idx: number) => ({
          label: String(ds.label || `Series ${idx + 1}`).trim(),
          values: ds.values
            .slice(0, labels.length || 12)
            .map((v: any) => {
              const num = Number(v);
              return Number.isFinite(num) ? num : 0;
            }),
        }))
    : [];

  if (labels.length === 0 || datasets.length === 0) {
    throw new Error('AI did not return valid numeric chart series from the document.');
  }

  return {
    chartType,
    title: String(raw?.title || fallbackTitle).trim(),
    subtitle: raw?.subtitle ? String(raw.subtitle).trim() : undefined,
    unit: raw?.unit ? String(raw.unit).trim() : undefined,
    labels,
    datasets,
  };
};

export const generateConceptImageSpec = async (
  item: LibraryItem,
  options: GenerateConceptImageOptions
): Promise<ConceptImageSpec> => {
  const { prompt, mode, theme, style = 'publication', language, onStatus, signal } = options;
  const trimmedPrompt = prompt.trim();
  if (!trimmedPrompt) {
    throw new Error('Please describe the concept visual you want to create.');
  }

  onStatus?.('Reading source document context...');
  const rawFullText = await fetchPreparedSourceForAudio(item, signal).catch(() => '');
  const fallbackMetaText = [item.abstract, item.summary, item.mainInfo, item.researchMethodology]
    .filter(Boolean)
    .join('\n\n');
  const combinedSource = (rawFullText || fallbackMetaText || item.title || '').trim();

  const anchorWords = trimmedPrompt
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 14);
  const groundedExcerpt = buildSmartSourceExcerpt(combinedSource, 'gemini', anchorWords);
  const metadataBlock = buildLibraryMetadataContextBlock(item);

  if (mode === 'illustration') {
    onStatus?.('Composing pure-vector layered illustration...');
    const composed = await composeLayeredVectorIllustration({
      subjectPrompt: trimmedPrompt,
      sourceContext: `${metadataBlock}\n\n${groundedExcerpt}`,
      language: language || undefined,
      theme,
      desiredLayerCount: 5,
      signal,
    });
    return {
      engine: 'illustration',
      title: composed.title,
      caption: composed.caption,
      theme,
      style,
      svgCode: composed.svgCode,
      sourceProvider: composed.sourceProvider,
    };
  }

  onStatus?.('Structuring visual concept architecture...');

  const svgThemePaletteCue =
    theme === 'slate-dark'
      ? 'Use dark slate background (#0F172A), bright high-contrast strokes (#38BDF8, #FED400, #34D399), and crisp light text (#F8FAFC).'
      : theme === 'blueprint-navy'
      ? 'Use deep blueprint navy background (#002B49), crisp yellow/cyan blueprint strokes (#FED400, #38BDF8, #FFFFFF), and bright white text (#FFFFFF).'
      : 'Use clean white background (#FFFFFF), academic navy/sky strokes (#004A74, #0284C7, #059669), soft pastel fills (#F0F9FF, #ECFDF5, #FEF9C3), and dark readable text (#0F172A).';

  const modeInstruction =
    mode === 'diagram'
      ? 'You MUST output engine="diagram" with valid Mermaid v11 code in "mermaidCode".'
      : mode === 'infographic'
      ? 'You MUST output engine="infographic" with a structured "infographic" object.'
      : mode === 'chart'
      ? 'You MUST output engine="chart" with a structured "chart" object containing strictly grounded numeric values from the document (or relative conceptual scores clearly labeled as conceptual index).'
      : 'Choose the single best engine ("diagram", "infographic", "chart", or "illustration"): use "illustration" whenever the request asks to depict real-world objects, anatomy, organs, cells, organelles, body parts, buildings/houses, hardware/devices, physical mechanisms, or spatial models where drawn shapes and labeled parts are essential; use "diagram" for abstract workflows, algorithms, pipelines, or sequences; use "infographic" for frameworks, multi-pillar summaries, comparisons, tables, or equation breakdowns; use "chart" when quantitative data or comparative metrics are central.';

  const systemInstruction = [
    'You are a Scientific Visual Architect who designs clean, publication-grade concept graphics rendered purely client-side via code.',
    modeInstruction,
    'PRIMARY USER REQUEST & GROUNDING RULES:',
    '1. USER REQUEST IS TOP PRIORITY: Directly and faithfully fulfill everything requested in USER VISUAL REQUEST (specific objects, biological/anatomical structures, custom labels, visual style, comparisons, sections, or focus topics). Use the Library Document metadata and excerpt to enrich accuracy and terminology—NEVER override, ignore, or dilute the user request into a generic paper overview.',
    '2. Ground document claims, labels, formulas, and empirical metrics strictly in the provided Library Document metadata and excerpt (or standard textbook structural accuracy when illustrating concrete physical/biological components requested by the user). Never fabricate empirical study measurements.',
    '3. Keep text crisp and scannable so the rendered graphic stays clean and uncluttered.',
    language
      ? `4. Write all titles, labels, captions, and descriptions in ${language}.`
      : '4. Match the language of the user prompt (default to English if mixed).',
    '5. For engine="diagram" (Mermaid v11):',
    '   - Prefer "flowchart TD" or "flowchart LR" or "sequenceDiagram" or "stateDiagram-v2" or "timeline".',
    '   - ALWAYS wrap node labels inside double quotes: A["Short Clear Label"]. Never leave parentheses or colons unquoted.',
    '   - Keep node labels concise (3-8 words each) and structure 6-14 well-connected nodes.',
    '   - Do NOT include style/classDef lines with dark fills that hurt readability; keep Mermaid structural and clean.',
    '6. For engine="infographic":',
    '   - Choose layout from "pillars" | "steps" | "comparison" | "equation" | "table".',
    '   - For "equation", provide valid LaTeX in "formula" (without outer $ delimiters) and explain each symbol in "formulaParts".',
    '   - For "comparison", populate "leftTitle", "leftPoints", "rightTitle", "rightPoints".',
    '   - For "table", populate "tableHeaders" (2-5 columns) and "tableRows" (3-7 crisp rows matching header count).',
    '   - For "pillars" or "steps", populate 3-6 concise items in "items" with "label", "detail", and "accent" ("sky"|"emerald"|"amber"|"violet"|"rose").',
    '7. For engine="illustration" (Custom Vector SVG):',
    '   - Output pure, valid standalone SVG markup in "svgCode" with viewBox="0 0 960 560".',
    `   - ${svgThemePaletteCue}`,
    '   - Design well-proportioned geometric vectors (<rect>, <circle>, <ellipse>, <path>, <line>, <polygon>, <text>, <defs>/<marker>) illustrating the actual scientific mechanism, layered anatomy, spatial model, or conceptual relationship with clear callout labels and directional arrows.',
    '   - Keep all text strictly inside the 960x560 bounds with generous padding (at least 36px margin), never overlap text over shapes without readable contrast, and NEVER use <script>, <foreignObject>, or external <image> tags.',
    '8. Return ONLY valid JSON matching the requested schema. No markdown fences.',
  ].join('\n');

  const userPrompt = `PRIMARY USER VISUAL REQUEST (FULFILL THIS SPECIFICALLY AS THE CENTRAL SUBJECT):
"${trimmedPrompt}"

LIBRARY DOCUMENT METADATA (CONTEXTUAL REFERENCE):
${metadataBlock}

GROUNDED SOURCE EXCERPT:
${groundedExcerpt}

REQUIRED JSON OUTPUT SCHEMA:
{
  "engine": "diagram" | "infographic" | "chart" | "illustration",
  "title": "Concise visual title (5-10 words)",
  "caption": "1-2 sentence explanation of what this visual illustrates from the source",
  "mermaidCode": "Required when engine is 'diagram'. Valid Mermaid v11 syntax.",
  "svgCode": "Required when engine is 'illustration'. Standalone <svg viewBox=\\"0 0 960 560\\" ...>...</svg> markup.",
  "infographic": {
    "layout": "pillars" | "steps" | "comparison" | "equation" | "table",
    "badge": "Short category tag",
    "headline": "Main infographic headline",
    "subtitle": "1-sentence context",
    "items": [{ "label": "...", "detail": "...", "accent": "sky" }],
    "leftTitle": "...",
    "leftPoints": ["..."],
    "rightTitle": "...",
    "rightPoints": ["..."],
    "formula": "LaTeX formula without $ delimiters (for equation layout)",
    "formulaParts": [{ "symbol": "x", "meaning": "..." }],
    "tableHeaders": ["Dimension", "Method A", "Method B"],
    "tableRows": [["Accuracy", "High", "Moderate"]],
    "footerNote": "Source grounding note"
  },
  "chart": {
    "chartType": "bar" | "line" | "radar" | "doughnut",
    "title": "...",
    "subtitle": "...",
    "unit": "%",
    "labels": ["A", "B", "C"],
    "datasets": [{ "label": "Metric", "values": [10, 20, 30] }]
  }
}`;

  const rawResult = await callUniversalAi({
    provider: 'gemini',
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt: userPrompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 8192,
    signal,
  });

  const parsed = parseAiJsonSafe(rawResult);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI returned an invalid visual specification.');
  }

  const resolvedEngine: 'diagram' | 'infographic' | 'chart' | 'illustration' =
    mode !== 'auto'
      ? mode
      : parsed.engine === 'diagram' ||
        parsed.engine === 'infographic' ||
        parsed.engine === 'chart' ||
        parsed.engine === 'illustration'
      ? parsed.engine
      : parsed.svgCode
      ? 'illustration'
      : parsed.mermaidCode
      ? 'diagram'
      : parsed.chart
      ? 'chart'
      : 'infographic';

  const title = String(parsed.title || item.title || 'Concept Visual').trim();
  const caption = String(parsed.caption || trimmedPrompt).trim();

  if (resolvedEngine === 'illustration') {
    onStatus?.('Composing pure-vector layered illustration...');
    const composed = await composeLayeredVectorIllustration({
      subjectPrompt: trimmedPrompt,
      sourceContext: `${metadataBlock}\n\n${groundedExcerpt}`,
      language: language || undefined,
      theme,
      desiredLayerCount: 5,
      signal,
    }).catch(() => null);

    if (composed) {
      return {
        engine: 'illustration',
        title: composed.title || title,
        caption: composed.caption || caption,
        theme,
        style,
        svgCode: composed.svgCode,
        sourceProvider: composed.sourceProvider,
      };
    }

    onStatus?.('Sanitizing & rendering custom SVG illustration...');
    const rawSvg = String(parsed.svgCode || parsed.svg || '').trim();
    const safeSvg = sanitizeAndNormalizeSvg(rawSvg, theme);
    return {
      engine: 'illustration',
      title,
      caption,
      theme,
      style,
      svgCode: safeSvg,
      sourceProvider: 'ai-svg',
    };
  }

  if (resolvedEngine === 'diagram') {
    onStatus?.('Validating diagram syntax & layout...');
    const validMermaid = await ensureValidMermaidSyntax(parsed.mermaidCode, signal);
    return {
      engine: 'diagram',
      title,
      caption,
      theme,
      style,
      mermaidCode: validMermaid,
    };
  }

  if (resolvedEngine === 'chart') {
    onStatus?.('Preparing client-side chart renderer...');
    const chartSpec = normalizeChartSpec(parsed.chart, title);
    return {
      engine: 'chart',
      title,
      caption,
      theme,
      style,
      chart: chartSpec,
    };
  }

  onStatus?.('Preparing client-side visual renderer...');
  const infographicSpec = normalizeInfographicSpec(parsed.infographic, title);
  return {
    engine: 'infographic',
    title,
    caption,
    theme,
    style,
    infographic: infographicSpec,
  };
};
