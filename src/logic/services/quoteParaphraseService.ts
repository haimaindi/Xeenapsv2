import { LANGUAGE_CONFIG_MAP } from './explanationInsightService';
import { callUniversalAi } from './universalAiService';

export type ParaphraseStyleId =
  | 'academic_formal'
  | 'concise_synthesis'
  | 'critical_analytical'
  | 'plain_clear'
  | 'narrative_flow'
  | 'custom';

export interface ParaphraseStyleOption {
  id: ParaphraseStyleId;
  label: string;
  description: string;
  guidance: string;
}

export const PARAPHRASE_STYLE_OPTIONS: ParaphraseStyleOption[] = [
  {
    id: 'academic_formal',
    label: 'Academic Formal',
    description: 'Scholarly manuscript tone suitable for journal articles and theses.',
    guidance:
      'Rewrite in polished, formal scholarly prose using precise academic vocabulary while preserving all empirical claims, variables, quantities, and logical relationships.',
  },
  {
    id: 'concise_synthesis',
    label: 'Concise Synthesis',
    description: 'Tight, high-density summary sentence ready for literature synthesis.',
    guidance:
      'Condense into a crisp, high-signal academic synthesis statement without losing critical evidence, metrics, or causal nuance.',
  },
  {
    id: 'critical_analytical',
    label: 'Critical & Analytical',
    description: 'Highlights methodological significance, nuance, and analytical framing.',
    guidance:
      'Paraphrase with an analytical scholarly framing that foregrounds the mechanism, empirical implication, and boundary conditions stated in the quote.',
  },
  {
    id: 'plain_clear',
    label: 'Clear & Accessible',
    description: 'Straightforward academic prose free of unnecessary jargon.',
    guidance:
      'Express the exact meaning clearly and directly in accessible academic prose while maintaining conceptual rigor and factual accuracy.',
  },
  {
    id: 'narrative_flow',
    label: 'Manuscript Flow',
    description: 'Smooth transitional phrasing suited for seamless body-paragraph integration.',
    guidance:
      'Craft a cohesive paraphrase with natural transitional flow suitable for integrating directly into a literature review paragraph.',
  },
  {
    id: 'custom',
    label: 'Custom Instruction',
    description: 'Follow your own custom tone, length, or rhetorical instructions.',
    guidance:
      'Follow the user custom instruction closely while remaining strictly faithful to the source quote meaning.',
  },
];

export interface QuoteParaphraseParams {
  quote: string;
  referenceTitle?: string;
  authors?: string[];
  year?: string;
  targetLanguageCode: string;
  styleId: ParaphraseStyleId;
  customPrompt?: string;
  preferredProvider?: 'groq' | 'openrouter';
  signal?: AbortSignal;
}

export interface QuoteParaphraseResult {
  paraphrasedText: string;
  providerUsed: 'groq' | 'openrouter';
  languageLabel: string;
  styleLabel: string;
}

const cleanParaphraseOutput = (raw: string): string => {
  return String(raw || '')
    .trim()
    .replace(/^```(?:markdown|text|json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/^["']([\s\S]*)["']$/, '$1')
    .trim();
};

/**
 * Paraphrases a verified verbatim evidence quote strictly using Groq and OpenRouter
 * (never Gemini or GLM), matching Xeenaps' translation provider architecture.
 */
export const paraphraseEvidenceQuote = async (
  params: QuoteParaphraseParams
): Promise<QuoteParaphraseResult> => {
  const {
    quote,
    referenceTitle,
    authors,
    year,
    targetLanguageCode,
    styleId,
    customPrompt,
    preferredProvider = 'groq',
    signal,
  } = params;

  const cleanQuote = String(quote || '').trim();
  if (!cleanQuote) {
    throw new Error('Original quote text is empty.');
  }

  const langCfg =
    LANGUAGE_CONFIG_MAP[String(targetLanguageCode || 'en').toLowerCase().trim()] ||
    LANGUAGE_CONFIG_MAP.en;
  const styleOption =
    PARAPHRASE_STYLE_OPTIONS.find((s) => s.id === styleId) ||
    PARAPHRASE_STYLE_OPTIONS[0];

  const systemInstruction = [
    'You are an expert Academic Research Paraphraser and Multilingual Scholarly Editor.',
    `Target Output Language: ${langCfg.name} (${langCfg.localName}).`,
    `Selected Writing Style: ${styleOption.label} — ${styleOption.guidance}`,
    'STRICT ACADEMIC INTEGRITY RULES:',
    '1. Paraphrase ONLY the meaning, arguments, metrics, and evidence present in the original verbatim quote.',
    '2. Do NOT add new facts, fabricated statistics, external citations, or speculative claims absent from the source quote.',
    '3. Avoid superficial word-swapping; genuinely restructure syntax and phrasing in natural academic prose.',
    '4. Preserve technical terms, statistical values, units, and variable names accurately.',
    '5. Output ONLY the paraphrased passage itself with no preamble, no quotation marks wrapper, and no commentary.',
  ].join('\n');

  const metaHints = [
    referenceTitle ? `Source Title: ${referenceTitle}` : '',
    authors && authors.length > 0 ? `Authors: ${authors.join(', ')}` : '',
    year ? `Year: ${year}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const promptParts = [
    metaHints ? `SOURCE CONTEXT (for terminology disambiguation only):\n${metaHints}` : '',
    `TARGET LANGUAGE: ${langCfg.name} (${langCfg.localName})`,
    `STYLE PRESET: ${styleOption.label}`,
    customPrompt && customPrompt.trim()
      ? `CUSTOM USER INSTRUCTION:\n${customPrompt.trim()}`
      : '',
    `ORIGINAL VERBATIM QUOTE:\n"${cleanQuote}"`,
    'Write the paraphrased output now:',
  ].filter(Boolean);

  const prompt = promptParts.join('\n\n');

  const providerOrder: Array<'groq' | 'openrouter'> =
    preferredProvider === 'openrouter'
      ? ['openrouter', 'groq']
      : ['groq', 'openrouter'];

  let lastError: any = null;
  for (const prov of providerOrder) {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    try {
      const raw = await callUniversalAi({
        provider: prov,
        allowedProviders: [prov],
        strictOrder: true,
        prompt,
        systemInstruction,
        jsonMode: false,
        temperature: 0.35,
        maxTokens: 2048,
        signal,
      });

      const cleaned = cleanParaphraseOutput(raw);
      if (cleaned) {
        return {
          paraphrasedText: cleaned,
          providerUsed: prov,
          languageLabel: langCfg.name,
          styleLabel: styleOption.label,
        };
      }
    } catch (err: any) {
      if (
        signal?.aborted &&
        !String(signal.reason || '').toUpperCase().includes('TIMEOUT')
      ) {
        throw err;
      }
      lastError = err;
      console.warn(`[QuoteParaphraseService] Provider ${prov} failed, trying fallback:`, err);
    }
  }

  throw lastError || new Error('Unable to generate paraphrase right now. Please try again later.');
};
