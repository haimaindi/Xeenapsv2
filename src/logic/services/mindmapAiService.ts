import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { MindmapHierarchyItem, MindmapNodeColor } from '@logic/types/mindmapTypes';
import {
  LANGUAGE_CONFIG_MAP,
  buildSmartSourceExcerpt,
} from './explanationInsightService';

const COLOR_PALETTE: MindmapNodeColor[] = ['sky', 'emerald', 'amber', 'violet', 'rose'];

const normalizePageNumber = (val: any): number | undefined => {
  const num = Number(val);
  if (Number.isFinite(num) && num >= 1) {
    return Math.floor(num);
  }
  return undefined;
};

const sanitizeSourceQuote = (val: any): string | undefined => {
  if (typeof val !== 'string') return undefined;
  const clean = val.replace(/\s+/g, ' ').trim();
  return clean.length >= 8 ? clean.slice(0, 220) : undefined;
};

const assignColorsAndMetadata = (
  node: MindmapHierarchyItem,
  inheritedColor?: MindmapNodeColor,
  usedIds: Set<string> = new Set(),
  depth: number = 0,
  pathHint: string = 'node'
): void => {
  const rawNode = node as any;
  if ('canExpand' in rawNode) delete rawNode.canExpand;
  if ('canExpandAi' in rawNode) delete rawNode.canExpandAi;

  const baseId = String(node.id || `${pathHint}-d${depth}`)
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  let uniqueId = baseId || `node_${depth}_${usedIds.size + 1}`;
  let suffix = 2;
  while (usedIds.has(uniqueId)) {
    uniqueId = `${baseId}_${suffix}`;
    suffix += 1;
  }
  node.id = uniqueId;
  usedIds.add(uniqueId);

  if (typeof node.pageNumber !== 'undefined') {
    node.pageNumber = normalizePageNumber(node.pageNumber);
  }
  if (typeof node.sourceQuote !== 'undefined') {
    node.sourceQuote = sanitizeSourceQuote(node.sourceQuote);
  }

  if (inheritedColor && !node.color) {
    node.color = inheritedColor;
  }
  if (Array.isArray(node.children)) {
    node.children.forEach((child, index) => {
      const nextColor = inheritedColor || COLOR_PALETTE[index % COLOR_PALETTE.length];
      child.color = nextColor;
      assignColorsAndMetadata(child, nextColor, usedIds, depth + 1, `${uniqueId}_${index + 1}`);
    });
  }
};

/**
 * Single-pass holistic, deeply comprehensive, asymmetric mind map generation via Gemini.
 * Flexibly adapts branch counts, child counts, and nesting depths (2 to 4+ levels)
 * to capture every major concept, sub-argument, empirical detail, method, finding,
 * limitation, and implication present in the extracted document text without uniform truncation.
 */
export const generateMindmapHierarchyFromText = async (
  rawText: string,
  documentTitle?: string,
  _provider?: string,
  signal?: AbortSignal
): Promise<MindmapHierarchyItem> => {
  const activeProvider = 'gemini';
  const preparedText = buildSmartSourceExcerpt(rawText, activeProvider);

  const systemInstruction = [
    'You are an Academic Knowledge Architect & Holistic Mind Mapping Expert.',
    'Analyze the entire extracted document text carefully and synthesize a comprehensive, holistic, multi-level Mind Map in pure JSON format.',
    'CORE GROUNDING & COMPLETENESS RULES:',
    '1. Stay strictly faithful to facts, claims, methods, statistics, concepts, mechanisms, and conclusions explicitly stated in the provided document text. Never fabricate or extrapolate outside claims.',
    '2. Capture ALL substantive themes, sections, methodologies, arguments, empirical results, comparisons, limitations, and implications covered in the document — do NOT leave out important sections.',
    '3. FLEXIBLE & ASYMMETRIC STRUCTURE (DO NOT FORCE UNIFORM COUNTS OR UNIFORM DEPTH):',
    '   - Adapt the number of Main Branches (Level 1) naturally to match the breadth of the document (typically 4 to 8+ main branches as needed to cover all key pillars completely).',
    '   - Adapt both the number of children AND the depth per branch organically based on richness of information in the source text.',
    '   - Dense, detail-rich branches (e.g., Methodology, Experimental Results, Key Mechanisms, Policy Implications) SHOULD go 3 to 4+ levels deep and include as many sub-branches as needed (e.g., 3 to 6+ children where warranted).',
    '   - Concise or brief branches (e.g., Scope or Brief Limitations) can stay at 2 levels with fewer children. Never pad shallow topics and never force every branch to have the same number of children or levels.',
    '4. RICH NODE DETAILS: Give every node a concise, clear title ("label", 3–8 words), an informative academic "category", and a substantive "description" (1–2 clear, fact-dense sentences summarizing the specific finding, concept, or mechanism from the source text).',
    '5. PDF GROUNDING: Whenever [PAGE N] markers appear in the text, record the exact integer "pageNumber" where that topic appears and an exact verbatim "sourceQuote" (6 to 16 consecutive words copied verbatim from that passage so the PDF reader can jump to and highlight it).',
    '6. Match the language of the document text cleanly (defaulting to English for structural labels if mixed or English).',
    '7. Every node must have a unique string "id". Return ONLY valid JSON with no markdown fences or extra commentary.',
  ].join('\n');

  const prompt = `SYNTHESIZE THE FOLLOWING DOCUMENT INTO A HOLISTIC, DEEPLY COMPREHENSIVE, FLEXIBLE MULTI-LEVEL MIND MAP JSON:
Document Title: ${documentTitle || 'Academic Document'}

Document Text:
${preparedText}

Illustrative Asymmetric JSON Shape (adapt branch count, child count, and depth 2–4+ freely to cover the entire document):
{
  "id": "root-1",
  "label": "Core Thesis / Document Title",
  "category": "Core Concept",
  "description": "Concise 1-2 sentence holistic synthesis strictly grounded in the source text.",
  "pageNumber": 1,
  "sourceQuote": "exact short phrase copied verbatim from source text",
  "children": [
    {
      "id": "b1",
      "label": "Comprehensive Pillar (e.g., Methodology & Model Architecture)",
      "category": "Methodology",
      "description": "Informative summary of the framework and rationale stated in the paper.",
      "pageNumber": 2,
      "sourceQuote": "exact short phrase from page 2",
      "children": [
        {
          "id": "b1-c1",
          "label": "Detailed Sub-component A",
          "category": "Mechanism",
          "description": "Specific mechanism, dataset, or variable configuration from the text.",
          "pageNumber": 3,
          "sourceQuote": "exact short phrase from page 3",
          "children": [
            {
              "id": "b1-c1-g1",
              "label": "Granular Parameter / Empirical Evidence",
              "category": "Evidence",
              "description": "Concrete quantitative or qualitative detail supporting this sub-component.",
              "pageNumber": 3,
              "sourceQuote": "exact short phrase from page 3"
            }
          ]
        }
      ]
    },
    {
      "id": "b2",
      "label": "Concise Pillar (e.g., Study Scope & Boundaries)",
      "category": "Scope",
      "description": "Clear summary of boundaries explicitly defined in the source.",
      "pageNumber": 1,
      "sourceQuote": "exact short phrase from page 1",
      "children": [
        {
          "id": "b2-c1",
          "label": "Specific Scope Boundary",
          "category": "Detail",
          "description": "Exact boundary or exclusion criterion described in the paper.",
          "pageNumber": 1,
          "sourceQuote": "exact short phrase from page 1"
        }
      ]
    }
  ]
}`;

  const rawResult = await callUniversalAi({
    provider: activeProvider,
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 16384,
    signal,
  });

  const parsed = parseAiJsonSafe(rawResult) as MindmapHierarchyItem;

  if (!parsed || !parsed.label || !Array.isArray(parsed.children) || parsed.children.length === 0) {
    throw new Error('AI returned an incomplete Mind Map JSON structure.');
  }

  parsed.color = 'primary';
  assignColorsAndMetadata(parsed, undefined, new Set<string>(), 0, 'root');

  return parsed;
};

export const generateFallbackMindmap = (title: string, rawText?: string): MindmapHierarchyItem => {
  const words = rawText ? rawText.trim().split(/\s+/).slice(0, 15).join(' ') : 'Integrated Document Analysis';

  return {
    id: `root-${Date.now()}`,
    label: title || 'Document Knowledge Synthesis',
    category: 'Core Concept',
    description: words ? `${words}...` : 'Structured core concept outline',
    color: 'primary',
    pageNumber: 1,
    children: [
      {
        id: `branch-1-${Date.now()}`,
        label: '1. Background & Problem',
        category: 'Context',
        description: 'Research motivation and identified gaps in the literature.',
        color: 'sky',
        pageNumber: 1,
        children: [
          {
            id: `leaf-1-1-${Date.now()}`,
            label: 'Key Research Drivers',
            category: 'Detail',
            color: 'sky',
            pageNumber: 1,
          },
          {
            id: `leaf-1-2-${Date.now()}`,
            label: 'Literature Gap Identification',
            category: 'Detail',
            color: 'sky',
            pageNumber: 1,
          }
        ]
      },
      {
        id: `branch-2-${Date.now()}`,
        label: '2. Theoretical Basis & Methods',
        category: 'Methodology',
        description: 'Theoretical framework and data collection approach.',
        color: 'emerald',
        pageNumber: 1,
        children: [
          {
            id: `leaf-2-1-${Date.now()}`,
            label: 'Analytical / Experimental Design',
            category: 'Method',
            color: 'emerald',
            pageNumber: 1,
          },
          {
            id: `leaf-2-2-${Date.now()}`,
            label: 'Validation & Performance Metrics',
            category: 'Method',
            color: 'emerald',
            pageNumber: 1,
          }
        ]
      },
      {
        id: `branch-3-${Date.now()}`,
        label: '3. Key Findings & Analysis',
        category: 'Results',
        description: 'Primary outcomes and empirical observations from the study.',
        color: 'amber',
        pageNumber: 1,
        children: [
          {
            id: `leaf-3-1-${Date.now()}`,
            label: 'Model Accuracy & Efficiency',
            category: 'Finding',
            color: 'amber',
            pageNumber: 1,
          },
          {
            id: `leaf-3-2-${Date.now()}`,
            label: 'Core Variable Relationships',
            category: 'Finding',
            color: 'amber',
            pageNumber: 1,
          }
        ]
      },
      {
        id: `branch-4-${Date.now()}`,
        label: '4. Implications & Recommendations',
        category: 'Conclusion',
        description: 'Practical impact and directions for future research.',
        color: 'violet',
        pageNumber: 1,
        children: [
          {
            id: `leaf-4-1-${Date.now()}`,
            label: 'Practical Field Application',
            category: 'Application',
            color: 'violet',
            pageNumber: 1,
          },
          {
            id: `leaf-4-2-${Date.now()}`,
            label: 'Future Research Directions',
            category: 'Future Work',
            color: 'violet',
            pageNumber: 1,
          }
        ]
      }
    ]
  };
};

/**
 * Brief, zero-hallucination AI Explain for a single Mindmap node description,
 * strictly grounded ONLY in the document's extracted text.
 */
export const explainMindmapNodeFromText = async (params: {
  nodeLabel: string;
  nodeCategory?: string;
  currentDescription?: string;
  documentTitle?: string;
  extractedText: string;
  targetLanguageCode?: string;
  signal?: AbortSignal;
}): Promise<{ explanation: string; pageNumber?: number; sourceQuote?: string }> => {
  const cleanSource = (params.extractedText || '').trim();
  if (!cleanSource) {
    throw new Error('Extracted text is not available for grounded explanation.');
  }

  const activeProvider = 'gemini';
  const anchorWords = `${params.nodeLabel} ${params.nodeCategory || ''} ${params.currentDescription || ''}`
    .split(/\s+/)
    .filter((w) => w.length >= 4);
  const groundedExcerpt = buildSmartSourceExcerpt(cleanSource, activeProvider, anchorWords);
  const langConfig =
    LANGUAGE_CONFIG_MAP[params.targetLanguageCode || 'en'] || LANGUAGE_CONFIG_MAP.en;

  const systemInstruction = [
    'You are a strictly grounded Academic Document Analyst.',
    langConfig.instruction,
    'CRITICAL ANTI-BIAS & GROUNDING RULES:',
    '1. Answer ONLY using facts explicitly stated in the provided Extracted Document Text.',
    '2. Do NOT extrapolate, generalize, assume, or bring in external knowledge not present in the Extracted Document Text.',
    '3. Keep "explanation" concise and clear: 2 to 3 crisp sentences directly explaining the topic in the context of the source text.',
    '4. If the Extracted Document Text does NOT contain information about this topic, state clearly that the source text does not cover it.',
    '5. If [PAGE N] markers appear, include the matching integer "pageNumber" and a verbatim "sourceQuote" (6 to 16 consecutive words copied verbatim from that passage).',
    '6. Return ONLY valid JSON with keys: {"explanation": "...", "pageNumber": number|null, "sourceQuote": "..."|null}.',
  ].join('\n');

  const prompt = `EXPLAIN THIS MIND MAP CARD BRIEFLY BASED STRICTLY ON THE EXTRACTED TEXT:
Document Title: ${params.documentTitle || 'Academic Document'}
Card Category: ${params.nodeCategory || 'Topic'}
Card Topic: "${params.nodeLabel}"
${params.currentDescription ? `Existing Card Note: "${params.currentDescription}"` : ''}

Extracted Document Text (SOLE ALLOWED SOURCE OF TRUTH):
${groundedExcerpt}

Required JSON Output:
{
  "explanation": "Concise 2-3 sentence explanation strictly grounded in the extracted text above.",
  "pageNumber": 1,
  "sourceQuote": "verbatim phrase from the matching passage"
}`;

  const rawResult = await callUniversalAi({
    provider: activeProvider,
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.1,
    signal: params.signal,
  });

  const parsed = parseAiJsonSafe(rawResult);
  const explanation = String(parsed?.explanation || '').trim();
  if (!explanation) {
    throw new Error('AI returned an empty explanation.');
  }

  return {
    explanation,
    pageNumber: normalizePageNumber(parsed?.pageNumber),
    sourceQuote: sanitizeSourceQuote(parsed?.sourceQuote),
  };
};

/**
 * Translate a single Mindmap node's Original description using the same cascade policy as Explanation Tab.
 */
export const translateMindmapNodeDescription = async (
  originalText: string,
  targetLangCode: string,
  signal?: AbortSignal
): Promise<string> => {
  const trimmed = (originalText || '').trim();
  if (!trimmed) {
    throw new Error('No description text available to translate.');
  }

  const lang = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;
  const systemInstruction = [
    'You are a rigorous academic scientific translator.',
    `Target Language: ${lang.name} (${lang.localName}).`,
    lang.instruction,
    'Strict Rules:',
    '1. Translate accurately and concisely without adding outside claims or commentary.',
    '2. Preserve scientific terms, numbers, and symbols intact.',
    '3. Return ONLY the translated text without quotes, preamble, or markdown fences.',
  ].join('\n');

  const raw = await callUniversalAi({
    provider: 'groq',
    allowedProviders: ['groq', 'openrouter', 'gemini'],
    strictOrder: true,
    prompt: `Translate the following mind map card description:\n\n${trimmed}`,
    systemInstruction,
    jsonMode: false,
    temperature: 0.2,
    maxTokens: 1024,
    signal,
  });

  const cleaned = (raw || '').trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) {
    throw new Error('Translation returned empty content.');
  }
  return cleaned;
};
