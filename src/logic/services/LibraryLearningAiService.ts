import {
  ActiveRecallMode,
  LearningFlashcardItem,
  LearningQuizQuestion,
  LibraryItem,
  MaterialComplexityTier,
  RecallDifficulty,
  RecallScope,
  WeakSectionPointer,
} from '@logic/types';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { callUniversalAi } from './universalAiService';
import {
  fetchLibraryFileText,
  hydrateLibraryExplanationFromStorage,
  isValidS3AssetKey,
} from './unifiedStorageService';
import { assessMaterialComplexity } from '@logic/utils';
import { buildLibraryMetadataContextBlock } from '../utils/documentAiContextUtils';

const getLanguageLabel = (code: string): string => {
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? found.name : code || 'English';
};

const getProviderSafeCharBudget = (provider: string): number => {
  const norm = (provider || '').toLowerCase().trim();
  if (norm === 'gemini') return 90000;
  if (norm === 'glm' || norm === 'zai' || norm === 'zhipu') return 60000;
  if (norm === 'openrouter') return 18000;
  if (norm === 'groq' || norm === 'cerebras') return 9500;
  return 12000;
};

const stripHtml = (input?: string): string => {
  if (!input) return '';
  return String(input)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
};

const isPlaceholderOptionText = (text: string): boolean => {
  const clean = text.trim();
  if (!clean) return true;
  return /^(?:option|pilihan|opsi)\s*[a-e1-5]$/i.test(clean);
};

const extractOptionText = (entry: any): string => {
  if (typeof entry === 'string' || typeof entry === 'number') {
    return String(entry).trim();
  }
  if (entry && typeof entry === 'object') {
    const candidate =
      entry.text ??
      entry.label ??
      entry.value ??
      entry.option ??
      entry.answer ??
      entry.content ??
      '';
    return String(candidate).trim();
  }
  return '';
};

const normalizeQuizOptions = (q: any): string[] => {
  const rawSource = q?.options ?? q?.choices ?? q?.answers ?? [];
  let list: string[] = [];

  if (Array.isArray(rawSource)) {
    list = rawSource.map(extractOptionText);
  } else if (rawSource && typeof rawSource === 'object') {
    list = Object.values(rawSource).map(extractOptionText);
  }

  return list
    .map((s) => s.replace(/^[A-E][).:\-]\s+/, '').trim())
    .filter((s) => !isPlaceholderOptionText(s))
    .slice(0, 4);
};

const parseJsonFromAiResponse = <T>(raw: string): T => {
  const cleaned = String(raw || '').trim();
  if (!cleaned) {
    throw new Error('AI returned an empty response.');
  }
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : cleaned;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const objStart = candidate.indexOf('{');
    const objEnd = candidate.lastIndexOf('}');
    if (objStart !== -1 && objEnd > objStart) {
      return JSON.parse(candidate.slice(objStart, objEnd + 1)) as T;
    }
    throw new Error('Could not parse structured JSON from AI response.');
  }
};

/**
 * Samples representative slices across the full document (start, middle sections, end)
 * so every provider receives balanced topical coverage within its safe token ceiling.
 */
const buildDistributedTextContext = (
  fullText: string,
  maxChars: number
): string => {
  const trimmed = String(fullText || '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= maxChars) return trimmed;

  const sliceCount = 4;
  const sliceLen = Math.floor(maxChars / sliceCount) - 80;
  const step = Math.floor(trimmed.length / sliceCount);
  const segments: string[] = [];

  for (let i = 0; i < sliceCount; i++) {
    const start = Math.min(trimmed.length - sliceLen, i * step);
    const segment = trimmed.slice(Math.max(0, start), Math.max(0, start) + sliceLen).trim();
    if (segment) {
      segments.push(`[Section Slice ${i + 1}/${sliceCount}]:\n${segment}`);
    }
  }
  return segments.join('\n\n');
};

/**
 * Builds an explicit chapter/subtopic outline index map + optional explored-only slice
 * so AI anchors generated questions and weak-section feedback to real document sections.
 */
const buildOutlineContextBlock = (
  item: LibraryItem,
  scope: RecallScope,
  maxChars: number
): { outlineIndex: string; exploredText: string; hasExplored: boolean } => {
  const insight =
    item.explanationInsight || item.supportingReferences?.explanationInsight;
  const modules = insight?.learningModules || [];
  if (modules.length === 0) {
    return { outlineIndex: '', exploredText: '', hasExplored: false };
  }

  const indexLines: string[] = [];
  const narrativeChunks: string[] = [];
  let hasExplored = false;

  modules.forEach((mod, mIdx) => {
    const subs = mod.subsections || [];
    indexLines.push(
      `Module ${mIdx + 1}: ${mod.title}${mod.plainIdea ? ` — ${mod.plainIdea}` : ''}`
    );

    if (subs.length > 0) {
      subs.forEach((sub, sIdx) => {
        const isExplained =
          Boolean(sub.isExplained) || Boolean(sub.narrative && sub.narrative.trim().length > 20);
        if (isExplained) hasExplored = true;
        if (scope === 'full' || isExplained) {
          indexLines.push(`  - Subtopic ${mIdx + 1}.${sIdx + 1}: ${sub.heading}`);
          if (isExplained && sub.narrative) {
            narrativeChunks.push(
              `[${mod.title} > ${sub.heading}]:\n${stripHtml(sub.narrative).slice(0, 1200)}`
            );
          } else if (sub.outlineHint) {
            narrativeChunks.push(`[${mod.title} > ${sub.heading}]: ${sub.outlineHint}`);
          }
        }
      });
    } else {
      const isExplained =
        !mod.isOutlinedOnly && Boolean(mod.content && mod.content.trim().length > 20);
      if (isExplained) hasExplored = true;
      if ((scope === 'full' || isExplained) && mod.content) {
        narrativeChunks.push(`[${mod.title}]:\n${stripHtml(mod.content).slice(0, 1400)}`);
      }
    }
  });

  const outlineIndex = indexLines.join('\n').slice(0, Math.floor(maxChars * 0.25));
  const exploredText = narrativeChunks.join('\n\n').slice(0, Math.floor(maxChars * 0.45));

  return { outlineIndex, exploredText, hasExplored };
};

const resolveSourceMaterialContext = async (params: {
  item: LibraryItem;
  scope: RecallScope;
  signal?: AbortSignal;
}) => {
  const { item, scope, signal } = params;
  let resolvedItem = item;

  if (
    !resolvedItem._explanationHydrated &&
    (isValidS3AssetKey(resolvedItem.explanationJsonId) ||
      isValidS3AssetKey(resolvedItem.insightJsonId))
  ) {
    try {
      resolvedItem = await hydrateLibraryExplanationFromStorage(resolvedItem, { signal });
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    }
  }

  let fullText = '';

  if (resolvedItem.extractedJsonId) {
    try {
      const res = await fetchLibraryFileText(
        resolvedItem.extractedJsonId,
        resolvedItem.storageNodeUrl,
        signal
      );
      fullText = (res.fullText || res.content || '').trim();
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) throw err;
    }
  }

  const complexity = assessMaterialComplexity({
    item: resolvedItem,
    fullTextLength: fullText.length,
    scope,
  });

  const metadataBlock = buildLibraryMetadataContextBlock(resolvedItem);

  const buildContextForProvider = (provider: string): string => {
    const budget = getProviderSafeCharBudget(provider);
    const { outlineIndex, exploredText } = buildOutlineContextBlock(resolvedItem, scope, budget);

    const parts: string[] = [];
    if (metadataBlock) {
      parts.push(`METADATA & OVERVIEW:\n${metadataBlock.slice(0, Math.min(2500, Math.floor(budget * 0.2)))}`);
    }
    if (outlineIndex) {
      parts.push(`TOPIC OUTLINE INDEX (use these exact titles for sourceModuleTitle / sourceSubtopicHeading):\n${outlineIndex}`);
    }
    if (scope === 'explored_only' && exploredText) {
      parts.push(`STUDIED TOPIC EXPLANATIONS:\n${exploredText}`);
    } else if (fullText) {
      const usedChars = parts.join('\n\n').length;
      const remaining = Math.max(2000, budget - usedChars);
      parts.push(`SOURCE CONTENT:\n${buildDistributedTextContext(fullText, remaining)}`);
    } else if (exploredText) {
      parts.push(`TOPIC EXPLANATIONS:\n${exploredText}`);
    }

    return parts.join('\n\n');
  };

  return {
    fullText,
    complexity,
    buildContextForProvider,
  };
};

const matchWeakSectionIndices = (
  item: LibraryItem,
  weakList: WeakSectionPointer[]
): WeakSectionPointer[] => {
  const modules =
    item.explanationInsight?.learningModules ||
    item.supportingReferences?.explanationInsight?.learningModules ||
    [];

  return weakList.map((w) => {
    let moduleIndex: number | undefined = w.moduleIndex;
    let subtopicIndex: number | undefined = w.subtopicIndex;

    if (modules.length > 0 && w.moduleTitle) {
      const targetModLower = w.moduleTitle.toLowerCase();
      const foundModIdx = modules.findIndex(
        (m) =>
          m.title.toLowerCase().includes(targetModLower) ||
          targetModLower.includes(m.title.toLowerCase())
      );
      if (foundModIdx >= 0) {
        moduleIndex = foundModIdx;
        const subs = modules[foundModIdx].subsections || [];
        if (w.subtopicHeading && subs.length > 0) {
          const targetSubLower = w.subtopicHeading.toLowerCase();
          const foundSubIdx = subs.findIndex(
            (s) =>
              s.heading.toLowerCase().includes(targetSubLower) ||
              targetSubLower.includes(s.heading.toLowerCase())
          );
          if (foundSubIdx >= 0) {
            subtopicIndex = foundSubIdx;
          }
        }
      }
    }

    return {
      ...w,
      moduleIndex,
      subtopicIndex,
    };
  });
};

export interface GeneratedQuizResult {
  questions: LearningQuizQuestion[];
  complexityTier: MaterialComplexityTier;
}

export const generateLearningQuizWithAi = async (params: {
  item: LibraryItem;
  mode: 'pretest' | 'quiz';
  difficulty: RecallDifficulty;
  scope: RecallScope;
  language: string;
  customFocus?: string;
  signal?: AbortSignal;
}): Promise<GeneratedQuizResult> => {
  const { item, mode, difficulty, scope, language, customFocus, signal } = params;
  const langName = getLanguageLabel(language);
  const { complexity, buildContextForProvider } = await resolveSourceMaterialContext({
    item,
    scope,
    signal,
  });

  const targetMin = complexity.minQuestions;
  const targetMax = complexity.maxQuestions;
  const targetGuidance =
    mode === 'pretest'
      ? `Assess initial baseline knowledge across the source. Calibrate the exact number of questions between ${targetMin} and ${targetMax} (around ${complexity.recommendedPretestCount} if breadth warrants it) so every major conceptual pillar is sampled once without redundancy.`
      : `Calibrate the exact number of questions between ${targetMin} and ${targetMax} (around ${complexity.recommendedQuizCount} if breadth warrants it) based on conceptual richness and distinct ideas in the material.`;

  const difficultyGuidance =
    mode === 'pretest'
      ? 'Diagnostic mix ranging smoothly from foundational recall (C1-C2) to practical application (C3-C4).'
      : `Target cognitive difficulty level: ${difficulty}. Ensure distractors are plausible and directly test deep understanding rather than trivial keyword matching.`;

  const cleanFocus = customFocus?.trim();
  const focusBlock = cleanFocus
    ? `LEARNER CUSTOM FOCUS REQUEST: Prioritize and tailor the generated questions around this specific user request: "${cleanFocus}". Keep all content strictly grounded in the provided SOURCE MATERIAL; if the requested focus is only partially present, cover what exists in the source without fabricating outside facts.`
    : '';

  const effectiveTargetGuidance = cleanFocus
    ? `The learner provided a custom focus request. If the request asks for a specific number of questions, honor that count (minimum 1, maximum ${targetMax}). Otherwise, generate a focused set of 3 to ${Math.min(8, targetMax)} high-yield questions strictly covering the requested focus without padding or repeating concepts.`
    : `${targetGuidance} Complexity tier detected: ${complexity.tier} (${complexity.rationale}).`;

  const buildQuizPrompt = (provider: string): string => {
    const contextBlock = buildContextForProvider(provider);
    return [
      `TASK: Generate an academic ${mode === 'pretest' ? 'Diagnostic Pre-test' : 'Active Recall Quiz'} from the source material below.`,
      ...(focusBlock ? [focusBlock] : []),
      `CRITICAL LANGUAGE MANDATE:
You MUST write all question stems, all 4 options, explanations, and studySummary strictly in ${langName} (${language}).
Even if the source material or academic papers are in English, formulate every question, distractor, explanation, and study recommendation directly in ${langName}. Do NOT use English unless ${langName} is English.`,
      `QUESTION COUNT CALIBRATION: ${effectiveTargetGuidance}`,
      `DIFFICULTY: ${difficultyGuidance}`,
      `OPTIONS REQUIREMENT: Every question MUST contain an "options" array of 4 full, realistic, non-empty text strings in ${langName}. NEVER use placeholder strings like "Option A". Keep options concise enough that all generated questions fit cleanly in JSON without truncation.`,
      `SECTION ANCHORS: For "sourceModuleTitle", use the thematic section or chapter name (DO NOT repeat the document title "${item.title}"). Include "targetQuote" with a verbatim 5-12 word phrase from the source text where this concept appears.`,
      scope === 'explored_only'
        ? 'SCOPE CONSTRAINT: Strictly test ONLY the studied/explored sections provided below.'
        : 'SCOPE: Cover the full breadth of concepts present in the source material.',
      `SOURCE MATERIAL:\n${contextBlock}`,
      `RETURN STRICT JSON SCHEMA:
{
  "questions": [
    {
      "question": "Clear question text in ${langName}",
      "options": ["Full choice text 1", "Full choice text 2", "Full choice text 3", "Full choice text 4"],
      "correctIndex": 0,
      "explanation": "Concise rationale in ${langName} explaining why the correct answer holds and why key distractors fail.",
      "studySummary": "1-2 clear sentences in ${langName} stating the exact concept or finding the learner should review if they miss this item.",
      "bloomLevel": "C2 Understand",
      "sourceModuleTitle": "Section or chapter title (NOT the document title)",
      "sourceSubtopicHeading": "Specific subtopic or concept heading",
      "targetQuote": "Exact 5-12 word phrase copied verbatim from the source passage"
    }
  ]
}`,
    ].join('\n\n');
  };

  const rawText = await callUniversalAi({
    jsonMode: true,
    temperature: 0.4,
    maxTokens: 4500,
    signal,
    systemInstruction:
      `You are an expert educational assessment architect. Return strictly valid JSON with no markdown commentary outside JSON. Never return placeholder option labels. All questions, options, explanations, and studySummary MUST be strictly in ${langName}.`,
    prompt: buildQuizPrompt('groq'),
    promptBuilder: buildQuizPrompt,
  });

  const parsed = parseJsonFromAiResponse<{ questions?: any[] }>(rawText);
  const rawQuestions = Array.isArray(parsed?.questions) ? parsed.questions : [];
  if (rawQuestions.length === 0) {
    throw new Error('AI failed to generate valid quiz questions.');
  }

  const normalizedTitleLower = (item.title || '').trim().toLowerCase();

  const questions: LearningQuizQuestion[] = rawQuestions
    .map((q, idx): LearningQuizQuestion | null => {
      const opts = normalizeQuizOptions(q);
      if (opts.length < 2) {
        return null;
      }

      const rawIdx = Number(q.correctIndex);
      const correctIndex =
        !Number.isNaN(rawIdx) && rawIdx >= 0 && rawIdx < opts.length ? rawIdx : 0;

      const rawModule = String(q.sourceModuleTitle || '').trim();
      const moduleTitle =
        rawModule && rawModule.toLowerCase() !== normalizedTitleLower
          ? rawModule
          : String(q.sourceSubtopicHeading || item.topic || 'Core Concepts').trim();

      return {
        id: `q_${idx + 1}_${Date.now()}`,
        question: String(q.question || `Question ${idx + 1}`).trim(),
        options: opts,
        correctIndex,
        explanation: String(q.explanation || '').trim(),
        studySummary: q.studySummary ? String(q.studySummary).trim() : undefined,
        bloomLevel: q.bloomLevel ? String(q.bloomLevel) : String(difficulty),
        sourceModuleTitle: moduleTitle,
        sourceSubtopicHeading: q.sourceSubtopicHeading
          ? String(q.sourceSubtopicHeading).trim()
          : undefined,
        targetQuote: q.targetQuote ? String(q.targetQuote).trim() : undefined,
        userSelectedIndex: null,
      };
    })
    .filter((q): q is LearningQuizQuestion => q !== null);

  if (questions.length === 0) {
    throw new Error('AI returned incomplete answer choices. Please try generating again.');
  }

  return {
    questions,
    complexityTier: complexity.tier,
  };
};

export interface GeneratedFlashcardsResult {
  flashcards: LearningFlashcardItem[];
  complexityTier: MaterialComplexityTier;
}

export const generateLearningFlashcardsWithAi = async (params: {
  item: LibraryItem;
  difficulty: RecallDifficulty;
  scope: RecallScope;
  language: string;
  customFocus?: string;
  signal?: AbortSignal;
}): Promise<GeneratedFlashcardsResult> => {
  const { item, difficulty, scope, language, customFocus, signal } = params;
  const langName = getLanguageLabel(language);
  const { complexity, buildContextForProvider } = await resolveSourceMaterialContext({
    item,
    scope,
    signal,
  });

  const cleanFocus = customFocus?.trim();
  const focusBlock = cleanFocus
    ? `LEARNER CUSTOM FOCUS REQUEST: Prioritize and tailor the generated flashcards around this specific user request: "${cleanFocus}". Keep all content strictly grounded in the provided SOURCE MATERIAL; if the requested focus is only partially present, cover what exists in the source without fabricating outside facts.`
    : '';

  const cardCountGuidance = cleanFocus
    ? `The learner provided a custom focus request. If they requested a specific number of cards, honor that count (minimum 1, maximum ${complexity.maxQuestions}). Otherwise, generate 3 to ${Math.min(10, complexity.maxQuestions)} focused cards covering the requested topic without padding.`
    : `Calibrate dynamically between ${complexity.minQuestions + 1} and ${complexity.maxQuestions} cards (around ${complexity.recommendedFlashcardCount} if concepts are dense) matching material complexity (${complexity.tier}). Avoid trivial duplicates.`;

  const buildFlashcardsPrompt = (provider: string): string => {
    const contextBlock = buildContextForProvider(provider);
    return [
      `TASK: Generate active-recall flashcards from the source material.`,
      ...(focusBlock ? [focusBlock] : []),
      `OUTPUT LANGUAGE: Write ALL prompts, hints, and back answers in ${langName}.`,
      `CARD COUNT CALIBRATION: ${cardCountGuidance}`,
      `DEPTH FOCUS: ${difficulty === 'deep' ? 'Mechanism nuances, comparative distinctions, boundary conditions, and methodological trade-offs.' : 'Core definitions, mechanisms, and key findings.'}`,
      `SOURCE MATERIAL:\n${contextBlock}`,
      `RETURN STRICT JSON SCHEMA:
{
  "flashcards": [
    {
      "frontPrompt": "Active recall cue or conceptual question in ${langName}",
      "backAnswer": "Clear, complete answer in ${langName}",
      "hint": "Optional short memory cue in ${langName}",
      "sourceModuleTitle": "Module or section title",
      "sourceSubtopicHeading": "Subtopic or concept anchor"
    }
  ]
}`,
    ].join('\n\n');
  };

  const rawText = await callUniversalAi({
    jsonMode: true,
    temperature: 0.4,
    maxTokens: 3000,
    signal,
    systemInstruction:
      'You are an active-recall flashcard designer. Return strictly valid JSON only.',
    prompt: buildFlashcardsPrompt('groq'),
    promptBuilder: buildFlashcardsPrompt,
  });

  const parsed = parseJsonFromAiResponse<{ flashcards?: any[] }>(rawText);
  const rawCards = Array.isArray(parsed?.flashcards) ? parsed.flashcards : [];
  if (rawCards.length === 0) {
    throw new Error('AI failed to generate flashcards.');
  }

  const flashcards: LearningFlashcardItem[] = rawCards.map((c, idx) => ({
    id: `fc_${idx + 1}_${Date.now()}`,
    frontPrompt: String(c.frontPrompt || '').trim(),
    backAnswer: String(c.backAnswer || '').trim(),
    hint: c.hint ? String(c.hint).trim() : undefined,
    sourceModuleTitle: String(c.sourceModuleTitle || item.topic || 'Core Concepts').trim(),
    sourceSubtopicHeading: c.sourceSubtopicHeading
      ? String(c.sourceSubtopicHeading).trim()
      : undefined,
  }));

  return {
    flashcards,
    complexityTier: complexity.tier,
  };
};

export interface FreeformPromptResult {
  promptText: string;
  guidingFocus: string[];
  complexityTier: MaterialComplexityTier;
}

export const generateFreeformRecallPromptWithAi = async (params: {
  item: LibraryItem;
  mode: 'brain_dump' | 'feynman';
  difficulty: RecallDifficulty;
  scope: RecallScope;
  language: string;
  customFocus?: string;
  signal?: AbortSignal;
}): Promise<FreeformPromptResult> => {
  const { item, mode, difficulty, scope, language, customFocus, signal } = params;
  const langName = getLanguageLabel(language);
  const { complexity, buildContextForProvider } = await resolveSourceMaterialContext({
    item,
    scope,
    signal,
  });

  const modeRole =
    mode === 'brain_dump'
      ? 'Brain Dump (Free Recall): invite the learner to write down everything they remember about the core arguments, mechanisms, and findings from memory without peeking.'
      : 'Feynman Teach-Back: ask the learner to explain the core idea or mechanism in simple, jargon-free language as if teaching an intelligent beginner, including a concrete analogy or example.';

  const cleanFocus = customFocus?.trim();
  const focusBlock = cleanFocus
    ? `LEARNER CUSTOM FOCUS REQUEST: Prioritize and tailor the prompt and guiding checkpoints around this specific user request: "${cleanFocus}". Keep all content strictly grounded in the provided SOURCE MATERIAL; if the requested focus is only partially present, cover what exists in the source without fabricating outside facts.`
    : '';

  const buildFreeformPrompt = (provider: string): string => {
    const contextBlock = buildContextForProvider(provider);
    return [
      `TASK: Create a tailored ${modeRole}`,
      ...(focusBlock ? [focusBlock] : []),
      `OUTPUT LANGUAGE: Write promptText and guidingFocus in ${langName}.`,
      `DEPTH LEVEL: ${difficulty === 'deep' ? 'Deep analytical synthesis and edge cases' : 'Core conceptual structure and main takeaways'}.`,
      `SOURCE MATERIAL:\n${contextBlock}`,
      `RETURN STRICT JSON SCHEMA:
{
  "promptText": "Engaging 2-3 sentence prompt in ${langName} instructing the learner what to recall or teach back.",
  "guidingFocus": ["3 to 5 concise thematic checkpoints the learner should try to address in ${langName}"]
}`,
    ].join('\n\n');
  };

  const rawText = await callUniversalAi({
    jsonMode: true,
    temperature: 0.4,
    maxTokens: 1200,
    signal,
    systemInstruction:
      'You design active recall prompts grounded in academic sources. Return strictly valid JSON only.',
    prompt: buildFreeformPrompt('groq'),
    promptBuilder: buildFreeformPrompt,
  });

  const parsed = parseJsonFromAiResponse<{ promptText?: string; guidingFocus?: string[] }>(
    rawText
  );

  return {
    promptText:
      String(parsed?.promptText || '').trim() ||
      `Explain the core concepts and main findings of "${item.title}" in your own words.`,
    guidingFocus: Array.isArray(parsed?.guidingFocus)
      ? parsed.guidingFocus.map((g) => String(g || '').trim()).filter(Boolean)
      : [],
    complexityTier: complexity.tier,
  };
};

export interface FreeformEvaluationResult {
  score: number;
  coveredPoints: string[];
  missedPoints: string[];
  misconceptions: string[];
  overallFeedback: string;
  strengths: string[];
  weakSections: WeakSectionPointer[];
  nextStepAdvice: string;
  followUpQuestion?: string;
}

export const evaluateFreeformRecallWithAi = async (params: {
  item: LibraryItem;
  mode: 'brain_dump' | 'feynman';
  promptText: string;
  userResponse: string;
  followUpPrompt?: string;
  followUpResponse?: string;
  scope: RecallScope;
  language: string;
  signal?: AbortSignal;
}): Promise<FreeformEvaluationResult> => {
  const {
    item,
    mode,
    promptText,
    userResponse,
    followUpPrompt,
    followUpResponse,
    scope,
    language,
    signal,
  } = params;
  const langName = getLanguageLabel(language);
  const { buildContextForProvider } = await resolveSourceMaterialContext({
    item,
    scope,
    signal,
  });

  const rubricDesc =
    mode === 'brain_dump'
      ? 'Evaluate completeness of recall against major source concepts, factual accuracy, and identification of blind spots.'
      : 'Evaluate conceptual clarity, absence of circular jargon, accuracy of analogies/mechanisms, and logical completeness as a Feynman explanation.';

  const buildEvaluatePrompt = (provider: string): string => {
    const contextBlock = buildContextForProvider(provider);
    return [
      `TASK: Evaluate a learner's ${mode === 'brain_dump' ? 'Brain Dump Free Recall' : 'Feynman Teach-Back'} submission.`,
      `CRITICAL LANGUAGE REQUIREMENT:
The user selected language: ${langName} (${language}).
Every single string in your JSON response MUST be written strictly in ${langName}:
- "coveredPoints": all array items in ${langName}.
- "missedPoints": all array items in ${langName}.
- "misconceptions": all array items in ${langName}.
- "overallFeedback": constructive summary paragraph strictly in ${langName}.
- "strengths": all items in ${langName}.
- "weakSections": each "reason" MUST be written in ${langName}.
- "nextStepAdvice": actionable study steps strictly in ${langName}.
DO NOT output English when ${langName} is not English, even if the source material or student input quotes English terms.`,
      `RUBRIC: ${rubricDesc}`,
      `PROMPT GIVEN TO LEARNER:\n${promptText}`,
      `LEARNER RESPONSE:\n${userResponse}`,
      followUpPrompt && followUpResponse
        ? `FOLLOW-UP PROBE:\n${followUpPrompt}\nLEARNER FOLLOW-UP RESPONSE:\n${followUpResponse}`
        : '',
      `SOURCE MATERIAL:\n${contextBlock}`,
      `RETURN STRICT JSON SCHEMA:
{
  "score": 0,
  "coveredPoints": ["Concept accurately recalled or explained in ${langName}"],
  "missedPoints": ["Important concept or nuance omitted from the submission in ${langName}"],
  "misconceptions": ["Any inaccurate claim or confusion detected (empty array if none) in ${langName}"],
  "overallFeedback": "Constructive 2-4 sentence summary feedback in ${langName}.",
  "strengths": ["1-3 specific strengths shown in ${langName}"],
  "weakSections": [
    {
      "moduleTitle": "Exact/closest Module or Section title (DO NOT repeat document title)",
      "subtopicHeading": "Exact/closest Subtopic heading if applicable",
      "reason": "Clear 1-2 sentence explanation of what concept needs review in ${langName}",
      "targetQuote": "Exact 5-12 word anchor phrase from the source material"
    }
  ],
  "nextStepAdvice": "1-2 actionable next study recommendation in ${langName}."
}`,
    ]
      .filter(Boolean)
      .join('\n\n');
  };

  const rawText = await callUniversalAi({
    jsonMode: true,
    temperature: 0.3,
    maxTokens: 2200,
    signal,
    systemInstruction:
      `You are a rigorous yet encouraging academic learning evaluator. Ground all grading strictly in the source material. Return strictly valid JSON only. All feedback, points, and explanations MUST be written in ${langName}.`,
    prompt: buildEvaluatePrompt('groq'),
    promptBuilder: buildEvaluatePrompt,
  });

  const parsed = parseJsonFromAiResponse<any>(rawText);
  const score = Math.max(0, Math.min(100, Math.round(Number(parsed?.score ?? 0))));
  const weakRaw = Array.isArray(parsed?.weakSections) ? parsed.weakSections : [];
  const normalizedTitleLower = (item.title || '').trim().toLowerCase();
  const weakSections = matchWeakSectionIndices(
    item,
    weakRaw.map((w: any) => {
      const rawMod = String(w?.moduleTitle || '').trim();
      const moduleTitle =
        rawMod && rawMod.toLowerCase() !== normalizedTitleLower
          ? rawMod
          : String(w?.subtopicHeading || item.topic || 'Core Concepts').trim();
      return {
        moduleTitle,
        subtopicHeading: w?.subtopicHeading ? String(w.subtopicHeading).trim() : undefined,
        reason: String(w?.reason || '').trim(),
        targetQuote: w?.targetQuote ? String(w.targetQuote).trim() : undefined,
      };
    })
  );

  return {
    score,
    coveredPoints: Array.isArray(parsed?.coveredPoints)
      ? parsed.coveredPoints.map(String)
      : [],
    missedPoints: Array.isArray(parsed?.missedPoints)
      ? parsed.missedPoints.map(String)
      : [],
    misconceptions: Array.isArray(parsed?.misconceptions)
      ? parsed.misconceptions.map(String)
      : [],
    overallFeedback: String(parsed?.overallFeedback || '').trim(),
    strengths: Array.isArray(parsed?.strengths) ? parsed.strengths.map(String) : [],
    weakSections,
    nextStepAdvice: String(parsed?.nextStepAdvice || '').trim(),
  };
};

export const generateWeakSectionGuidanceForQuiz = (
  item: LibraryItem,
  questions: LearningQuizQuestion[],
  language: string
): {
  weakSections: WeakSectionPointer[];
  overallFeedback: string;
  strengths: string[];
} => {
  const total = questions.length;
  const correct = questions.filter((q) => q.userSelectedIndex === q.correctIndex).length;
  const scorePercent = total > 0 ? Math.round((correct / total) * 100) : 0;

  const wrongQuestions = questions.filter((q) => q.userSelectedIndex !== q.correctIndex);
  const rightQuestions = questions.filter((q) => q.userSelectedIndex === q.correctIndex);
  const normalizedTitleLower = (item.title || '').trim().toLowerCase();

  const grouped = new Map<string, WeakSectionPointer>();
  for (const q of wrongQuestions) {
    const cleanMod =
      q.sourceModuleTitle && q.sourceModuleTitle.trim().toLowerCase() !== normalizedTitleLower
        ? q.sourceModuleTitle.trim()
        : (q.sourceSubtopicHeading || item.topic || 'Core Concepts').trim();
    const key = `${cleanMod}::${q.sourceSubtopicHeading || ''}`;
    if (!grouped.has(key)) {
      const isIndoCheck = language === 'id' || language === 'indonesia' || language === 'indonesian' || language.toLowerCase().startsWith('id');
      const rawGuidance = (q.studySummary || q.explanation || '').trim();
      const guidanceText =
        rawGuidance ||
        (isIndoCheck
          ? 'Konsep pada pertanyaan ini perlu ditinjau kembali untuk memperkuat retensi Anda.'
          : 'Review this concept to reinforce your understanding.');

      grouped.set(key, {
        moduleTitle: cleanMod,
        subtopicHeading: q.sourceSubtopicHeading,
        reason: guidanceText,
        targetQuote: q.targetQuote,
      });
    }
  }

  const weakSections = matchWeakSectionIndices(item, Array.from(grouped.values()));
  const strengths = Array.from(
    new Set(
      rightQuestions
        .map((q) => q.sourceSubtopicHeading || q.sourceModuleTitle)
        .filter(Boolean)
    )
  ).slice(0, 4);

  const isIndo = language === 'id' || language === 'indonesia' || language === 'indonesian' || language.toLowerCase().startsWith('id');
  const overallFeedback =
    wrongQuestions.length === 0
      ? isIndo
        ? `Luar biasa! Anda menjawab seluruh ${total} pertanyaan dengan tepat (${scorePercent}%). Pemahaman Anda pada materi ini sudah sangat solid.`
        : `Excellent work! You answered all ${total} questions accurately (${scorePercent}%), demonstrating solid mastery of the material.`
      : isIndo
      ? `Anda menjawab benar ${correct} dari ${total} soal (${scorePercent}%). Tinjau kembali ${weakSections.length} bagian materi yang ditandai di bawah untuk memperkuat retensi Anda.`
      : `You answered ${correct} out of ${total} questions correctly (${scorePercent}%). Review the ${weakSections.length} flagged section(s) below to close remaining conceptual gaps.`;

  return {
    weakSections,
    overallFeedback,
    strengths,
  };
};
