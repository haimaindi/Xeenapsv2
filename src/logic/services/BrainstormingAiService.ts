import { BrainstormingItem, BrainstormingPillar } from '@logic/types';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { LANGUAGE_CONFIG_MAP } from './explanationInsightService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

export interface BrainstormingSynthesisResult {
  sessionLabel?: string;
  explorationAngles: string[];
  problemFraming: string;
  titleProposals: string[];
  keyVariables: string[];
  investigationQuestions: string[];
  methodologyOptions: string;
  targetedPopulation: string;
  discussionPillars: BrainstormingPillar[];
  strategicKeywords: string[];
  openalexQueries: string[];
}

const sanitizeStringArray = (raw: any, maxItems?: number): string[] => {
  if (!Array.isArray(raw)) return [];
  const list = raw.map((item) => String(item || '').replace(/—/g, '-').trim()).filter(Boolean);
  return typeof maxItems === 'number' ? list.slice(0, maxItems) : list;
};

const sanitizeDiscussionPillars = (raw: any): BrainstormingPillar[] => {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      pillarHeading: String(item.pillarHeading || item.pillar_heading || item.heading || '')
        .replace(/—/g, '-')
        .trim(),
      keyPoints: sanitizeStringArray(item.keyPoints || item.key_points, 5),
    }))
    .filter((p) => Boolean(p.pillarHeading))
    .slice(0, 5);
};

/**
 * Synthesizes early research concepts, universal Discussion Pillars (3-5),
 * and real-time OpenAlex search queries using Universal AI Dispatcher.
 * GUARDRAIL: NEVER generates or fills `observedGap` / `researchGap` (User-Owned).
 */
export const synthesizeBrainstormingConcept = async (
  input: {
    roughIdea: string;
    observedGap: string;
    existingLabel?: string;
  },
  targetLangCode: string = 'en',
  signal?: AbortSignal
): Promise<BrainstormingSynthesisResult> => {
  const langConfig = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;
  const hasGap = Boolean(input.observedGap.trim());
  const hasRoughIdea = Boolean(input.roughIdea.trim());

  const systemInstruction = [
    'You are an expert Senior Academic Research Strategist & Methodologist.',
    `Target Language for ALL concept fields: ${langConfig.name} (${langConfig.localName}).`,
    langConfig.instruction,
    'CRITICAL GUARDRAILS:',
    '1. USER-OWNED GAP: NEVER invent, fabricate, or return a "researchGap" or "observedGap" field. If Observed Gap is empty, focus exploration angles on mapping conceptual directions and open questions so the user can investigate real literature first.',
    '2. EVIDENCE-GROUNDED OPENALEX QUERIES: Do NOT invent or cite academic papers, authors, or DOIs. Instead, generate 3 clean English search queries in "openalexQueries" optimized for OpenAlex REST API (/works?search=...): keep each query concise (2 to 3 core academic concepts with simple Boolean AND/OR syntax—never over-constrain with 4+ chained AND terms that return too few hits, and never use non-English words unless proper nouns). Include two focused queries and one broader conceptual query.',
    '3. UNIVERSAL DISCUSSION PILLARS: ALWAYS generate 3 to 5 structured "discussionPillars" in EVERY scenario (whether only Rough Idea is provided or Observed Gap is also provided). Each pillar must contain "pillarHeading" and 3-4 concise "keyPoints".',
    '4. NO EM-DASHES: Never use the long dash character "—". Use standard hyphens "-" instead.',
    '5. OUTPUT FORMAT: Return ONLY valid raw JSON matching the schema.',
  ].join('\n');

  const prompt = `ANALYZE THE USER'S EARLY RESEARCH INPUT AND SYNTHESIZE A STRUCTURED EXPLORATION FRAMEWORK.

INPUT:
- Existing Session Label: ${input.existingLabel?.trim() || '(Empty - please suggest a short 3-6 word label in sessionLabel)'}
- Rough Idea: ${hasRoughIdea ? input.roughIdea.trim() : '(Not provided)'}
- User Observed Gap: ${hasGap ? input.observedGap.trim() : '(Empty - User-Owned; DO NOT fabricate a gap)'}

SCENARIO MODE: ${hasGap ? 'SHARPENING PROBLEM FRAMING AROUND USER-OBSERVED GAP' : 'EARLY EXPLORATION FROM ROUGH IDEA (OPEN ANGLES)'}

REQUIRED JSON SCHEMA:
{
  "sessionLabel": "Concise 3-6 word session label in ${langConfig.name}",
  "explorationAngles": [
    "Angle or framing point 1 in ${langConfig.name}",
    "Angle or framing point 2 in ${langConfig.name}",
    "Angle or framing point 3 in ${langConfig.name}"
  ],
  "problemFraming": "Cohesive academic framing paragraph in ${langConfig.name} (${hasGap ? 'sharpened around the user observed gap' : 'framing the phenomenon and investigative urgency without inventing a fake literature gap'})",
  "titleProposals": [
    "Tentative academic title proposal 1 in ${langConfig.name}",
    "Tentative academic title proposal 2 in ${langConfig.name}",
    "Tentative academic title proposal 3 in ${langConfig.name}"
  ],
  "keyVariables": ["Variable/Construct 1", "Variable/Construct 2", "Variable/Construct 3", "Variable/Construct 4"],
  "investigationQuestions": [
    "Primary research question 1 in ${langConfig.name}",
    "Primary research question 2 in ${langConfig.name}",
    "Primary research question 3 in ${langConfig.name}"
  ],
  "methodologyOptions": "Clear, structured study design and analytical methodology options in ${langConfig.name}",
  "targetedPopulation": "Recommended target cohort, subjects, or data sources in ${langConfig.name}",
  "discussionPillars": [
    {
      "pillarHeading": "Sub-topic / Pillar 1 heading in ${langConfig.name}",
      "keyPoints": ["Core point 1", "Core point 2", "Core point 3"]
    },
    {
      "pillarHeading": "Sub-topic / Pillar 2 heading in ${langConfig.name}",
      "keyPoints": ["Core point 1", "Core point 2", "Core point 3"]
    },
    {
      "pillarHeading": "Sub-topic / Pillar 3 heading in ${langConfig.name}",
      "keyPoints": ["Core point 1", "Core point 2", "Core point 3"]
    }
  ],
  "strategicKeywords": ["Keyword 1", "Keyword 2", "Keyword 3", "Keyword 4", "Keyword 5"],
  "openalexQueries": [
    "Focused English academic OpenAlex query 1 (e.g. core concept AND target domain)",
    "Focused English academic OpenAlex query 2 (e.g. variable A AND variable B)",
    "Broader high-recall English academic query 3 (e.g. main phenomenon OR umbrella domain)"
  ]
}`;

  const rawResponse = await callUniversalAi({
    provider: 'gemini',
    prompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.35,
    maxTokens: 4096,
    signal,
  });

  if (!rawResponse || !rawResponse.trim()) {
    throw new Error('AI synthesis returned an empty response.');
  }

  const parsed = parseAiJsonSafe(rawResponse);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('AI synthesis returned malformed JSON.');
  }

  const discussionPillars = sanitizeDiscussionPillars(parsed.discussionPillars || parsed.discussion_pillars);
  const titleProposals = sanitizeStringArray(parsed.titleProposals || parsed.title_proposals, 3);
  const investigationQuestions = sanitizeStringArray(
    parsed.investigationQuestions || parsed.investigation_questions,
    5
  );
  const explorationAngles = sanitizeStringArray(
    parsed.explorationAngles || parsed.exploration_angles,
    5
  );
  const keyVariables = sanitizeStringArray(parsed.keyVariables || parsed.key_variables, 8);
  const strategicKeywords = sanitizeStringArray(
    parsed.strategicKeywords || parsed.strategic_keywords || parsed.keywords,
    8
  );
  const openalexQueries = sanitizeStringArray(
    parsed.openalexQueries || parsed.openalex_queries,
    3
  );

  return {
    sessionLabel: String(parsed.sessionLabel || parsed.session_label || '')
      .replace(/—/g, '-')
      .trim(),
    explorationAngles,
    problemFraming: String(parsed.problemFraming || parsed.problem_framing || parsed.problemStatement || '')
      .replace(/—/g, '-')
      .trim(),
    titleProposals,
    keyVariables,
    investigationQuestions,
    methodologyOptions: String(
      parsed.methodologyOptions || parsed.methodology_options || parsed.methodology || ''
    )
      .replace(/—/g, '-')
      .trim(),
    targetedPopulation: String(
      parsed.targetedPopulation || parsed.targeted_population || parsed.population || ''
    )
      .replace(/—/g, '-')
      .trim(),
    discussionPillars,
    strategicKeywords,
    openalexQueries,
  };
};

/**
 * Per-field academic translator matching the Explanation Tab cascade (Groq -> OpenRouter).
 */
export const translateBrainstormingFieldText = async (
  text: string,
  targetLangCode: string,
  signal?: AbortSignal
): Promise<string> => {
  const clean = (text || '').trim();
  if (!clean) return '';

  const langConfig = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;
  const systemInstruction = [
    'You are a rigorous academic scientific translator.',
    `Target Language: ${langConfig.name} (${langConfig.localName}).`,
    langConfig.instruction,
    'Strict Rules:',
    '1. Translate ONLY the provided text faithfully while preserving academic precision, bullet structure, and line breaks.',
    '2. Do NOT add commentary, quotes, markdown fences, or introductory remarks.',
    '3. Return ONLY the translated text.',
  ].join('\n');

  const prompt = `TRANSLATE THIS ACADEMIC TEXT TO ${langConfig.name.toUpperCase()}:\n\n${clean}`;

  try {
    const raw = await callUniversalAi({
      provider: 'groq',
      allowedProviders: ['groq', 'openrouter'],
      strictOrder: true,
      prompt,
      systemInstruction,
      jsonMode: false,
      temperature: 0.2,
      maxTokens: 2048,
      signal,
    });

    if (!raw || !raw.trim()) {
      throw new Error('Empty translation response.');
    }

    return raw
      .trim()
      .replace(/^```(?:text|markdown)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
  } catch (err: any) {
    const isManualAbort =
      signal?.aborted && !String(signal.reason || '').toUpperCase().includes('TIMEOUT');
    if (isManualAbort) throw err;

    console.error('[BrainstormingAiService] Translation failed:', err);
    await showXeenapsToast('error', 'Translation failed or quota exhausted. Please try again.');
    throw err;
  }
};

/**
 * Generates a cohesive tentative academic abstract in the chosen language.
 */
export const generateBrainstormingAbstract = async (
  item: BrainstormingItem,
  targetLangCode: string = 'en',
  signal?: AbortSignal
): Promise<string> => {
  const langConfig = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;
  const pillarsText =
    item.discussionPillars && item.discussionPillars.length > 0
      ? item.discussionPillars
          .map((p) => `${p.pillarHeading}: ${(p.keyPoints || []).join('; ')}`)
          .join(' | ')
      : (item.pillars || []).join(', ');

  const prompt = `ACT AS A SENIOR ACADEMIC WRITER.
COMPOSE A CONCISE, FORMAL ACADEMIC ABSTRACT (MAX 250 WORDS) IN ${langConfig.name.toUpperCase()} BASED ON THESE RESEARCH ELEMENTS:

TITLE: ${item.proposedTitle || item.titleProposals?.[0] || item.label}
PROBLEM FRAMING: ${item.problemStatement}
USER OBSERVED GAP: ${item.researchGap || '(Not specified yet)'}
INVESTIGATION QUESTIONS: ${item.researchQuestion || (item.investigationQuestions || []).join(' ')}
METHODOLOGY: ${item.methodology}
POPULATION / SCOPE: ${item.population}
DISCUSSION PILLARS: ${pillarsText}

STRICT RULES:
1. ${langConfig.instruction}
2. Return ONLY plain academic prose (no headings like "Abstract:", no markdown symbols, no long dash "—").
3. Do NOT fabricate empirical results; frame as a proposed study abstract if empirical data has not been collected.`;

  const raw = await callUniversalAi({
    provider: 'gemini',
    prompt,
    jsonMode: false,
    temperature: 0.35,
    maxTokens: 1024,
    signal,
  });

  if (!raw || !raw.trim()) {
    throw new Error('Abstract generation returned empty response.');
  }

  return raw.trim().replace(/—/g, '-');
};

export type BrainstormingFieldKey =
  | 'problemStatement'
  | 'titleProposals'
  | 'proposedTitle'
  | 'explorationAngles'
  | 'keyVariables'
  | 'investigationQuestions'
  | 'methodology'
  | 'population'
  | 'discussionPillars'
  | 'keywords';

/**
 * Regenerates or generates a single specific field in the Concept Synthesis section
 * based on all the other filled fields in the brainstorming session.
 * GUARDRAIL: Never fabricates or fills the user-owned Observed Gap.
 */
export const regenerateBrainstormingField = async (
  fieldKey: BrainstormingFieldKey,
  item: BrainstormingItem,
  targetLangCode: string = 'en',
  signal?: AbortSignal
): Promise<any> => {
  const langConfig = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;

  const contextParts: string[] = [];
  if (item.label?.trim()) contextParts.push(`Session Label: ${item.label.trim()}`);
  if (item.roughIdea?.trim()) contextParts.push(`Rough Idea / Topic: ${item.roughIdea.trim()}`);
  if (item.researchGap?.trim()) contextParts.push(`User Observed Gap: ${item.researchGap.trim()}`);
  if (item.proposedTitle?.trim()) contextParts.push(`Proposed Title: ${item.proposedTitle.trim()}`);
  if ((item.titleProposals || []).length > 0)
    contextParts.push(`Title Proposals: ${(item.titleProposals || []).join(' | ')}`);
  if ((item.explorationAngles || []).length > 0)
    contextParts.push(`Exploration Angles: ${(item.explorationAngles || []).join('; ')}`);
  if (item.problemStatement?.trim())
    contextParts.push(`Problem Framing: ${item.problemStatement.trim()}`);
  if ((item.keyVariables || []).length > 0)
    contextParts.push(`Key Variables: ${(item.keyVariables || []).join(', ')}`);
  if (item.researchQuestion?.trim())
    contextParts.push(`Research Questions: ${item.researchQuestion.trim()}`);
  if (item.methodology?.trim())
    contextParts.push(`Methodology Options: ${item.methodology.trim()}`);
  if (item.population?.trim())
    contextParts.push(`Population / Scope: ${item.population.trim()}`);
  if ((item.discussionPillars || []).length > 0) {
    const pSummary = (item.discussionPillars || [])
      .map((p) => `${p.pillarHeading}: ${(p.keyPoints || []).join('; ')}`)
      .join(' | ');
    contextParts.push(`Discussion Pillars: ${pSummary}`);
  }
  if ((item.keywords || []).length > 0)
    contextParts.push(`Keywords: ${(item.keywords || []).join(', ')}`);

  const fieldInstructions: Record<BrainstormingFieldKey, { description: string; schema: string }> = {
    problemStatement: {
      description: `Synthesize a rigorous, coherent academic Problem Framing paragraph in ${langConfig.name} resolving conceptual tensions, contextual urgency, and empirical relevance.`,
      schema: `{"result": "Single cohesive paragraph in ${langConfig.name}"}`,
    },
    titleProposals: {
      description: `Generate 2 to 3 tentative academic title options in ${langConfig.name} that capture the core constructs and methodological scope.`,
      schema: `{"result": ["Title Option 1", "Title Option 2", "Title Option 3"]}`,
    },
    proposedTitle: {
      description: `Generate a single compelling, formal academic working title in ${langConfig.name}.`,
      schema: `{"result": "Single academic working title in ${langConfig.name}"}`,
    },
    explorationAngles: {
      description: `Generate 3 to 5 multi-perspective exploration angles in ${langConfig.name} outlining distinctive investigative lenses or tensions.`,
      schema: `{"result": ["Angle 1", "Angle 2", "Angle 3"]}`,
    },
    keyVariables: {
      description: `Identify 4 to 8 essential academic variables, constructs, or analytical dimensions in ${langConfig.name}.`,
      schema: `{"result": ["Construct 1", "Construct 2", "Construct 3", "Construct 4"]}`,
    },
    investigationQuestions: {
      description: `Formulate 3 to 4 clear, academically rigorous research questions in ${langConfig.name}.`,
      schema: `{"result": ["Primary Research Question 1?", "Research Question 2?", "Research Question 3?"]}`,
    },
    methodology: {
      description: `Synthesize concrete, robust methodology and research design options in ${langConfig.name} (e.g. mixed methods, experimental design, qualitative discourse analysis, survey instruments).`,
      schema: `{"result": "Structured methodology options text in ${langConfig.name}"}`,
    },
    population: {
      description: `Define the targeted population, sampling framework, contextual boundary, or empirical dataset in ${langConfig.name}.`,
      schema: `{"result": "Targeted population / scope description in ${langConfig.name}"}`,
    },
    discussionPillars: {
      description: `Formulate 3 to 5 structured discussion pillars in ${langConfig.name}. Each pillar must have a clear heading and 3 to 4 key analytical points.`,
      schema: `{"result": [{"pillarHeading": "Pillar Heading 1", "keyPoints": ["Point 1", "Point 2", "Point 3"]}, {"pillarHeading": "Pillar Heading 2", "keyPoints": ["Point 1", "Point 2"]}]}`,
    },
    keywords: {
      description: `Extract 5 to 8 strategic academic index keywords in ${langConfig.name}.`,
      schema: `{"result": ["Keyword 1", "Keyword 2", "Keyword 3", "Keyword 4", "Keyword 5"]}`,
    },
  };

  const targetConfig = fieldInstructions[fieldKey];

  const systemInstruction = [
    'You are a Distinguished Academic Research Strategist and Senior Methodologist.',
    `Target Language: ${langConfig.name} (${langConfig.localName}).`,
    langConfig.instruction,
    'CRITICAL RULES:',
    '1. Base your synthesis strictly on the provided research context elements.',
    '2. USER-OWNED GAP: NEVER fabricate or invent an Observed Gap. Work with whatever context is available.',
    '3. NO EM-DASHES: Never use the long dash character "—". Use standard hyphens "-" instead.',
    '4. Output ONLY valid raw JSON matching the required schema.',
  ].join('\n');

  const prompt = `REGENERATE SPECIFIC FIELD: "${fieldKey}"
${targetConfig.description}

EXISTING RESEARCH CONTEXT:
${contextParts.length > 0 ? contextParts.join('\n') : '(Minimal context available)'}

REQUIRED JSON SCHEMA:
${targetConfig.schema}`;

  const rawResponse = await callUniversalAi({
    provider: 'gemini',
    prompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.35,
    maxTokens: 2048,
    signal,
  });

  if (!rawResponse || !rawResponse.trim()) {
    throw new Error(`AI generation for "${fieldKey}" returned an empty response.`);
  }

  const parsed = parseAiJsonSafe(rawResponse);
  if (!parsed || parsed.result === undefined) {
    throw new Error(`AI generation for "${fieldKey}" returned malformed JSON.`);
  }

  if (fieldKey === 'discussionPillars') {
    return sanitizeDiscussionPillars(parsed.result);
  }

  if (
    fieldKey === 'titleProposals' ||
    fieldKey === 'explorationAngles' ||
    fieldKey === 'keyVariables' ||
    fieldKey === 'investigationQuestions' ||
    fieldKey === 'keywords'
  ) {
    return sanitizeStringArray(parsed.result);
  }

  return String(parsed.result).replace(/—/g, '-').trim();
};

