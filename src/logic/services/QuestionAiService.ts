import {
  BloomsLevel,
  LibraryItem,
  QuestionGenerationConfig,
  QuestionItem,
  QuestionOption,
} from '@logic/types';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import {
  fetchLibraryFileText,
  hydrateLibraryExplanationFromStorage,
  isValidS3AssetKey,
} from './unifiedStorageService';
import { buildLibraryMetadataContextBlock } from '../utils/documentAiContextUtils';

/**
 * XEENAPS QUESTION AI SERVICE
 * Generates evidence-grounded 5-option MCQs (A-E) strictly aligned with:
 * - Haladyna & Downing Item-Writing Guidelines
 * - NBME Constructed-Response / Vignette Standards for higher-order cognition
 * - Bloom's Taxonomy C1-C6 Cognitive Alignment
 *
 * IMPORTANT: Newly generated questions are returned in LOCAL MEMORY ONLY.
 * They are NEVER automatically written to Supabase until the user explicitly saves them.
 */

const ALL_BLOOM_LEVELS: BloomsLevel[] = [
  BloomsLevel.C1_REMEMBER,
  BloomsLevel.C2_UNDERSTAND,
  BloomsLevel.C3_APPLY,
  BloomsLevel.C4_ANALYZE,
  BloomsLevel.C5_EVALUATE,
  BloomsLevel.C6_CREATE,
];

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E'] as const;

const getLanguageName = (codeOrName: string): string => {
  const found = SUPPORTED_LANGUAGES.find(
    (l) => l.code.toLowerCase() === String(codeOrName || '').toLowerCase() ||
           l.name.toLowerCase() === String(codeOrName || '').toLowerCase()
  );
  return found ? found.name : codeOrName || 'English';
};

const getProviderSafeCharBudget = (provider: string): number => {
  const norm = (provider || '').toLowerCase().trim();
  if (norm === 'gemini') return 95000;
  if (norm === 'glm' || norm === 'zai' || norm === 'zhipu') return 65000;
  if (norm === 'openrouter') return 22000;
  if (norm === 'groq' || norm === 'cerebras') return 11000;
  return 16000;
};

const buildDistributedTextContext = (fullText: string, maxChars: number): string => {
  const trimmed = String(fullText || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= maxChars) return trimmed;

  const sliceCount = 4;
  const sliceLen = Math.floor(maxChars / sliceCount) - 90;
  const step = Math.floor(trimmed.length / sliceCount);
  const segments: string[] = [];

  for (let i = 0; i < sliceCount; i++) {
    const start = Math.min(trimmed.length - sliceLen, i * step);
    const segment = trimmed.slice(Math.max(0, start), Math.max(0, start) + sliceLen).trim();
    if (segment) {
      segments.push(`[Document Slice ${i + 1}/${sliceCount}]:\n${segment}`);
    }
  }
  return segments.join('\n\n');
};

const resolveLibraryContextText = async (
  item: LibraryItem,
  signal?: AbortSignal
): Promise<{ item: LibraryItem; fullText: string; metadataBlock: string }> => {
  let resolvedItem = item;
  if (
    !resolvedItem._explanationHydrated &&
    (isValidS3AssetKey(resolvedItem.explanationJsonId) ||
      isValidS3AssetKey(resolvedItem.insightJsonId))
  ) {
    try {
      const hydrated = await hydrateLibraryExplanationFromStorage(resolvedItem);
      if (hydrated) resolvedItem = hydrated;
    } catch {}
  }

  let fullText = '';
  if (isValidS3AssetKey(resolvedItem.extractedJsonId)) {
    try {
      const res = await fetchLibraryFileText(
        resolvedItem.extractedJsonId,
        resolvedItem.storageNodeUrl,
        signal
      );
      fullText = (res?.fullText || res?.content || '').trim();
    } catch {}
  }

  const metadataBlock = buildLibraryMetadataContextBlock(resolvedItem);
  return { item: resolvedItem, fullText, metadataBlock };
};

/**
 * Computes exact per-level question allocation satisfying:
 * - For 'specific' mode: every selected Bloom level gets at least 1 question.
 * - For 'all' mode: C1..C6 each get at least 1 question (remaining distributed round-robin).
 * - For 'random' mode: AI chooses balanced distribution across C1..C6.
 */
const buildBloomDistributionPlan = (config: QuestionGenerationConfig): {
  planDescription: string;
  targetLevelsList: BloomsLevel[];
} => {
  const clampedCount = Math.min(20, Math.max(1, Math.floor(config.count || 1)));

  if (config.mode === 'random') {
    return {
      planDescription: `Generate ${clampedCount} questions dynamically distributed across Bloom's Taxonomy levels (C1 Remember through C6 Create) based on the depth and richness of the source material.`,
      targetLevelsList: [],
    };
  }

  const baseLevels =
    config.mode === 'all'
      ? ALL_BLOOM_LEVELS
      : config.selectedLevels.length > 0
      ? config.selectedLevels
      : [BloomsLevel.C2_UNDERSTAND];

  const finalCount = Math.max(clampedCount, baseLevels.length);
  const allocation: Record<string, number> = {};
  baseLevels.forEach((lvl) => {
    allocation[lvl] = 1;
  });

  let remaining = finalCount - baseLevels.length;
  let idx = 0;
  while (remaining > 0) {
    const lvl = baseLevels[idx % baseLevels.length];
    allocation[lvl] += 1;
    idx += 1;
    remaining -= 1;
  }

  const summaryParts = baseLevels.map((lvl) => `${lvl}: ${allocation[lvl]} item(s)`);
  const targetLevelsList: BloomsLevel[] = [];
  baseLevels.forEach((lvl) => {
    for (let i = 0; i < allocation[lvl]; i++) {
      targetLevelsList.push(lvl);
    }
  });

  return {
    planDescription: `Exact Bloom Level Distribution (${finalCount} total items): ${summaryParts.join('; ')}.`,
    targetLevelsList,
  };
};

const normalizeBloomFromAi = (raw: string, fallback: BloomsLevel): BloomsLevel => {
  const clean = String(raw || '').trim().toUpperCase();
  if (clean.includes('C1') || clean.includes('REMEMBER')) return BloomsLevel.C1_REMEMBER;
  if (clean.includes('C2') || clean.includes('UNDERSTAND')) return BloomsLevel.C2_UNDERSTAND;
  if (clean.includes('C3') || clean.includes('APPLY')) return BloomsLevel.C3_APPLY;
  if (clean.includes('C4') || clean.includes('ANALYZE')) return BloomsLevel.C4_ANALYZE;
  if (clean.includes('C5') || clean.includes('EVALUATE')) return BloomsLevel.C5_EVALUATE;
  if (clean.includes('C6') || clean.includes('CREATE')) return BloomsLevel.C6_CREATE;
  return fallback;
};

const normalizeAiQuestionItem = (
  raw: any,
  idx: number,
  params: {
    collection: LibraryItem;
    languageName: string;
    customLabel: string;
    fallbackBloom: BloomsLevel;
  }
): QuestionItem | null => {
  const questionText = String(raw?.questionText ?? raw?.question ?? raw?.stem ?? '').trim();
  if (!questionText) return null;

  // Build strict 5 options A..E
  const rawOpts = raw?.options;
  const optionsMap = new Map<string, string>();
  if (Array.isArray(rawOpts)) {
    rawOpts.slice(0, 5).forEach((entry: any, oIdx: number) => {
      const key = String(entry?.key || OPTION_KEYS[oIdx] || 'A').trim().toUpperCase().slice(0, 1);
      const text = String(entry?.text ?? entry?.label ?? entry ?? '').replace(/^[A-E][).:\-]\s+/, '').trim();
      if (OPTION_KEYS.includes(key as any) && text) {
        optionsMap.set(key, text);
      }
    });
  } else if (rawOpts && typeof rawOpts === 'object') {
    for (const k of OPTION_KEYS) {
      if (rawOpts[k]) {
        optionsMap.set(k, String(rawOpts[k]).trim());
      }
    }
  }

  if (optionsMap.size < 5) {
    // Ensure 5 distinct options exist; if partial array provided, fill sequentially
    const fallbackList = Array.isArray(rawOpts)
      ? rawOpts.map((e: any) => String(e?.text ?? e ?? '').trim()).filter(Boolean)
      : [];
    OPTION_KEYS.forEach((k, i) => {
      if (!optionsMap.has(k) && fallbackList[i]) {
        optionsMap.set(k, fallbackList[i]);
      }
    });
  }

  const options: QuestionOption[] = OPTION_KEYS.map((key) => ({
    key,
    text: optionsMap.get(key) || '',
  })).filter((o) => Boolean(o.text));

  if (options.length < 5) {
    return null;
  }

  const rawCorrect = String(raw?.correctAnswer ?? raw?.answerKey ?? 'A')
    .trim()
    .toUpperCase()
    .slice(0, 1);
  const correctAnswer = OPTION_KEYS.includes(rawCorrect as any) ? rawCorrect : 'A';

  const reasoningCorrect = String(
    raw?.reasoningCorrect ?? raw?.correctExplanation ?? ''
  ).trim();

  const rawDistractors =
    raw?.reasoningDistractors && typeof raw.reasoningDistractors === 'object'
      ? raw.reasoningDistractors
      : {};

  const reasoningDistractors: Record<string, string> = {};
  for (const key of OPTION_KEYS) {
    if (key === correctAnswer) continue;
    const rationale = String(
      rawDistractors[key] ??
      rawDistractors[key.toLowerCase()] ??
      raw?.optionExplanations?.[key] ??
      ''
    ).trim();
    reasoningDistractors[key] =
      rationale ||
      `Option ${key} does not align with the supporting evidence in the source document.`;
  }

  const verbatimReference = String(
    raw?.verbatimReference ?? raw?.sourceQuote ?? raw?.evidence ?? ''
  ).trim();

  const rawPage = Number(raw?.evidencePage ?? raw?.pageNumber ?? 0);
  const evidencePage = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : undefined;

  const sourceSection = String(raw?.sourceSection ?? raw?.section ?? '').trim();
  const bloomLevel = normalizeBloomFromAi(raw?.bloomLevel, params.fallbackBloom);

  return {
    id: crypto.randomUUID(),
    collectionId: params.collection.id,
    collectionTitle: params.collection.title || 'Untitled Collection',
    bloomLevel,
    customLabel: String(raw?.customLabel || params.customLabel || `Set ${idx + 1}`).trim(),
    questionText,
    options,
    correctAnswer,
    reasoningCorrect:
      reasoningCorrect ||
      `Option ${correctAnswer} is directly supported by the referenced passage in the source document.`,
    reasoningDistractors,
    verbatimReference,
    evidencePage,
    sourceSection,
    language: params.languageName,
    createdAt: new Date().toISOString(),
  };
};

export const generateQuestionsDraftsWithAi = async (params: {
  collection: LibraryItem;
  config: QuestionGenerationConfig;
  signal?: AbortSignal;
}): Promise<QuestionItem[]> => {
  const { collection, config, signal } = params;
  const languageName = getLanguageName(config.language || 'English');
  const { item: resolvedItem, fullText, metadataBlock } = await resolveLibraryContextText(
    collection,
    signal
  );

  if (!fullText.trim() && !metadataBlock.trim()) {
    throw new Error(
      'Source document has no extracted text or metadata yet. Please verify extraction or add summary content first.'
    );
  }

  const { planDescription, targetLevelsList } = buildBloomDistributionPlan(config);
  const customLabel = (config.customLabel || '').trim();
  const customPrompt = (config.customPrompt || '').trim();

  const systemInstruction = [
    `You are an elite psychometrician and university assessment architect trained in the Haladyna & Downing (2002/2011) Multiple-Choice Item-Writing Guidelines and the NBME Item-Writing Standard.`,
    `CRITICAL OUTPUT CONTRACT:`,
    `- Return ONLY valid JSON matching the schema below, with NO markdown prose outside JSON.`,
    `- All question stems, vignettes, options A-E, reasoningCorrect, and reasoningDistractors MUST be written strictly in ${languageName}.`,
    `- Only "verbatimReference" MUST remain an EXACT, UNTRANSLATED verbatim excerpt copied word-for-word from the source text below so it can be located inside the PDF Viewer.`,
    ``,
    `EVIDENCE-BASED MCQ CONSTRUCTION RULES (MANDATORY):`,
    `1. Five Homogeneous Options (A, B, C, D, E): Every item MUST have exactly 5 options labeled A through E. All 5 options must be roughly similar in length, grammatical structure, and specificity, and belong to the same conceptual category. NEVER use "All of the above" or "None of the above".`,
    `2. Unambiguous Stem & Focus: State a clear, focused problem in the stem. Avoid negative wording unless strictly essential (if used, capitalize NOT/EXCEPT). Avoid absolute cues ("always", "never", "only") or grammatical clues giving away the answer.`,
    `3. Mandatory Scenario / Vignette for C3–C6: For ANY question at Bloom Level C3 (Apply), C4 (Analyze), C5 (Evaluate), or C6 (Create), the questionText MUST open with a realistic, concrete scenario, clinical/experimental case, data setup, or practical dilemma containing ALL information needed to solve the item without irrelevant window dressing, followed by the lead-in question.`,
    `   - C1 Remember: Direct recall/identification of key definitions, terms, thresholds, or facts from the source.`,
    `   - C2 Understand: Conceptual explanation, paraphrasing, classification, or cause-effect interpretation.`,
    `   - C3 Apply: Applying a principle, formula, method, or protocol from the document to a new concrete scenario.`,
    `   - C4 Analyze: Comparing mechanisms, diagnosing flaws/confounders, differentiating patterns, or breaking down evidence in a case.`,
    `   - C5 Evaluate: Judging methodological validity, weighing competing trade-offs, critiquing claims, or prioritizing decisions against evidence.`,
    `   - C6 Create: Designing a new protocol, experimental control, synthesis, or intervention plan grounded in the document's framework.`,
    `4. Psychometric Distractors & Full Per-Option Rationales: Each of the 4 incorrect options MUST represent a plausible misconception, partial truth, wrong mechanism, or boundary error. You MUST populate "reasoningCorrect" for the correct key AND "reasoningDistractors" for ALL FOUR incorrect keys (every key in A-E except correctAnswer), explaining specifically why each option is right or wrong based on real evidence from the document.`,
    `5. Verbatim Evidence Anchor: Every question MUST include "verbatimReference" containing a verbatim sentence or short consecutive phrase (8-35 words) copied directly from the source document text, plus "evidencePage" (integer page number if [Page X] markers are visible, otherwise omit or null) and "sourceSection".`,
    `6. Clean Academic Formatting & Math Notation: Write natural, clean prose without wrapping ordinary terms or foreign loanwords in decorative Markdown *asterisks* (no *burnout*, *fatigue*, *filtering*, etc. unless writing actual emphasis or math). Whenever mathematical formulas, equations, statistical symbols, subscripts/superscripts, or fractions appear, format them cleanly using standard LaTeX delimiters ($...$ for inline, $$...$$ for display).`,
  ].join('\n');

  const buildPromptForProvider = (provider: string): string => {
    const budget = getProviderSafeCharBudget(provider);
    const headerBudget = Math.min(3500, metadataBlock.length);
    const docBudget = Math.max(3000, budget - headerBudget - 2500);
    const contextBody = fullText.trim()
      ? buildDistributedTextContext(fullText, docBudget)
      : metadataBlock;

    return [
      `SOURCE DOCUMENT METADATA:\n${metadataBlock.slice(0, 3500)}`,
      ``,
      `SOURCE DOCUMENT EVIDENCE TEXT:\n${contextBody}`,
      ``,
      `GENERATION REQUIREMENTS:`,
      `- Language for questions, options, & explanations: ${languageName}`,
      `- ${planDescription}`,
      customLabel ? `- Custom Topic/Label to assign: "${customLabel}"` : `- Provide a concise 2-4 word "customLabel" per question reflecting its subtopic.`,
      customPrompt ? `- User Custom Instructions & Focus: ${customPrompt}` : '',
      ``,
      `REQUIRED JSON SCHEMA:`,
      `{`,
      `  "questions": [`,
      `    {`,
      `      "bloomLevel": "C1 Remember | C2 Understand | C3 Apply | C4 Analyze | C5 Evaluate | C6 Create",`,
      `      "customLabel": "Short topical label",`,
      `      "questionText": "Full vignette (for C3-C6) + clear lead-in question stem in ${languageName}",`,
      `      "options": [`,
      `        { "key": "A", "text": "..." },`,
      `        { "key": "B", "text": "..." },`,
      `        { "key": "C", "text": "..." },`,
      `        { "key": "D", "text": "..." },`,
      `        { "key": "E", "text": "..." }`,
      `      ],`,
      `      "correctAnswer": "A|B|C|D|E",`,
      `      "reasoningCorrect": "Detailed explanation of why the correct answer is right based on the source evidence.",`,
      `      "reasoningDistractors": {`,
      `        "<wrong_key_1>": "Why this distractor is incorrect based on the document evidence...",`,
      `        "<wrong_key_2>": "...",`,
      `        "<wrong_key_3>": "...",`,
      `        "<wrong_key_4>": "..."`,
      `      },`,
      `      "verbatimReference": "Exact verbatim quote copied word-for-word from the source text above",`,
      `      "evidencePage": 1,`,
      `      "sourceSection": "Relevant section or heading name"`,
      `    }`,
      `  ]`,
      `}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const rawText = await callUniversalAi({
    systemInstruction,
    prompt: buildPromptForProvider('gemini'),
    promptBuilder: buildPromptForProvider,
    jsonMode: true,
    temperature: 0.45,
    maxTokens: 7800,
    taskComplexity: 'deep',
    signal,
  });

  const parsed = parseAiJsonSafe(rawText || '');
  const rawQuestions = Array.isArray(parsed?.questions)
    ? parsed.questions
    : Array.isArray(parsed)
    ? parsed
    : [];

  const normalized: QuestionItem[] = rawQuestions
    .map((q: any, idx: number) =>
      normalizeAiQuestionItem(q, idx, {
        collection: resolvedItem,
        languageName,
        customLabel,
        fallbackBloom:
          targetLevelsList[idx] ||
          config.selectedLevels[idx % Math.max(1, config.selectedLevels.length)] ||
          BloomsLevel.C2_UNDERSTAND,
      })
    )
    .filter((q: QuestionItem | null): q is QuestionItem => Boolean(q));

  if (normalized.length === 0) {
    throw new Error('AI failed to produce valid 5-option MCQ items. Please try again.');
  }

  return normalized;
};
