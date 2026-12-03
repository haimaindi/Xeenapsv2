import {
  ExplanationInsightData,
  ExplanationLearningModule,
  ExplanationLearningSubsection,
  ExplanationPostTestQuestion,
  ExplanationTermItem,
  ExplanationTriage,
  ExplanationTriageLabel,
} from '@logic/types';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { LANGUAGE_CONFIG_MAP } from './explanationInsightService';
import { showXeenapsToast } from '../utils/toastUtils';

/**
 * EXPLANATION TRANSLATION SERVICE
 * Granular per-section academic translator for Explanation Tab blocks:
 * - Quick Digest (triage)
 * - Executive Summary (IMRAD / Core Synthesis / legacy HTML)
 * - Critical Evaluation (strengths, weaknesses, limitations)
 * - Key Terms & Concepts (terminologyDecoder)
 * - Individual Chapter / Topic & Sub-Topic
 *
 * Cascade Policy (Matches Translation Rule):
 * 1. Groq (multi-key roster rotation)
 * 2. OpenRouter (multi-key roster rotation)
 * 3. Toast "Kuota harian abis" when all rosters fail/exhaust
 */

const runTranslationAi = async (
  prompt: string,
  systemInstruction: string,
  jsonMode: boolean,
  signal?: AbortSignal
): Promise<string> => {
  try {
    const raw = await callUniversalAi({
      provider: 'groq',
      allowedProviders: ['groq', 'openrouter'],
      strictOrder: true,
      prompt,
      systemInstruction,
      jsonMode,
      temperature: 0.2,
      maxTokens: 4096,
      signal,
    });

    if (!raw || !raw.trim()) {
      throw new Error('Translation service returned an empty response.');
    }

    return raw.trim();
  } catch (err: any) {
    const isManualAbort =
      signal?.aborted && !String(signal.reason || '').toUpperCase().includes('TIMEOUT');
    if (isManualAbort) {
      throw err;
    }

    console.error('[ExplanationTranslationService] Translation rosters exhausted or failed.', err);
    await showXeenapsToast('error', 'Daily quota exhausted. Please try again later.');
    throw new Error('Daily quota exhausted');
  }
};

const parseTranslationJsonSafe = (raw: string): any => {
  return parseAiJsonSafe(raw);
};

const cleanHtmlTranslation = (raw: string): string => {
  return (raw || '')
    .trim()
    .replace(/^```(?:html|markdown|text)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .trim();
};

const buildJsonTranslationSystemInstruction = (targetLangCode: string): string => {
  const lang = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;
  return [
    'You are a rigorous academic scientific translator.',
    `Target Language: ${lang.name} (${lang.localName}).`,
    lang.instruction,
    'Strict Rules:',
    '1. Translate ONLY the human-readable text values inside the JSON into the target language accurately and faithfully.',
    '2. Keep ALL JSON keys and array lengths identical.',
    '3. Preserve ALL HTML tags and class attributes intact (e.g. <mark class="bg-amber-100 text-amber-950 px-1 rounded font-semibold">, <strong>, <p>, <h4>) and ALL LaTeX formulas intact (e.g. $p < 0.05$, $\\beta$).',
    '4. Return ONLY valid raw JSON without markdown code fences or commentary.',
  ].join('\n');
};

const buildHtmlTranslationSystemInstruction = (targetLangCode: string): string => {
  const lang = LANGUAGE_CONFIG_MAP[targetLangCode] || LANGUAGE_CONFIG_MAP.en;
  return [
    'You are a rigorous academic scientific translator.',
    `Target Language: ${lang.name} (${lang.localName}).`,
    lang.instruction,
    'Strict Rules:',
    '1. Translate accurately and faithfully without omitting facts or adding commentary.',
    '2. Preserve ALL HTML tags, attributes, semantic <mark class="..."> highlights, <strong>, headings, lists, and ALL LaTeX formulas ($...$) intact.',
    '3. Return ONLY the translated text/HTML itself—no intro remarks and no markdown code fences.',
  ].join('\n');
};

const resolveTriageSourceLabels = (triage: ExplanationTriage): ExplanationTriageLabel[] => {
  if (Array.isArray(triage.labels)) {
    return triage.labels;
  }
  const legacy: ExplanationTriageLabel[] = [];
  if (triage.studyType) {
    legacy.push({ text: triage.studyType, bgColor: 'primary' });
  }
  if (triage.methodologyLabel) {
    legacy.push({ text: triage.methodologyLabel, bgColor: 'sky' });
  }
  if (triage.sampleOrScope && triage.sampleOrScope !== 'N/A') {
    legacy.push({ text: triage.sampleOrScope, bgColor: 'slate' });
  }
  return legacy;
};

export const translateExplanationTriage = async (
  triage: ExplanationTriage,
  targetLangCode: string,
  signal?: AbortSignal
): Promise<ExplanationTriage> => {
  const sourceLabels = resolveTriageSourceLabels(triage);
  const systemInstruction = buildJsonTranslationSystemInstruction(targetLangCode);
  const payload = {
    coreTakeaway: triage.coreTakeaway,
    labelTexts: sourceLabels.map((lbl) => lbl.text),
    mainLimitation: triage.mainLimitation,
    relevanceNote: triage.relevanceNote,
  };
  const prompt = `Translate the JSON string values below:\n${JSON.stringify(payload)}`;
  const raw = await runTranslationAi(prompt, systemInstruction, true, signal);
  const parsed = parseTranslationJsonSafe(raw);

  const translatedTexts: any[] = Array.isArray(parsed?.labelTexts) ? parsed.labelTexts : [];
  const nextLabels: ExplanationTriageLabel[] = sourceLabels.map((orig, idx) => ({
    text: String(translatedTexts[idx] || orig.text).trim(),
    bgColor: orig.bgColor,
  }));

  return {
    coreTakeaway: String(parsed?.coreTakeaway || triage.coreTakeaway).trim(),
    labels: nextLabels,
    mainLimitation: String(parsed?.mainLimitation || triage.mainLimitation).trim(),
    relevanceNote: String(parsed?.relevanceNote || triage.relevanceNote).trim(),
  };
};

export const translateExplanationExecutiveSummary = async (
  insight: ExplanationInsightData | undefined,
  legacySummary: string | undefined,
  targetLangCode: string,
  signal?: AbortSignal
): Promise<{
  imrad?: ExplanationInsightData['imrad'];
  coreSynthesis?: ExplanationInsightData['coreSynthesis'];
  rawExecutiveSummary: string;
}> => {
  if (insight?.imrad) {
    const systemInstruction = buildJsonTranslationSystemInstruction(targetLangCode);
    const prompt = `Translate the JSON string values below:\n${JSON.stringify(insight.imrad)}`;
    const raw = await runTranslationAi(prompt, systemInstruction, true, signal);
    const parsed = parseTranslationJsonSafe(raw);

    const nextImrad = {
      introduction: String(parsed?.introduction || insight.imrad.introduction).trim(),
      methods: String(parsed?.methods || insight.imrad.methods).trim(),
      results: String(parsed?.results || insight.imrad.results).trim(),
      discussion: String(parsed?.discussion || insight.imrad.discussion).trim(),
    };

    const rawExecutiveSummary = `
      <div class="space-y-4">
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Introduction</h4><p>${nextImrad.introduction}</p></div>
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Methods</h4><p>${nextImrad.methods}</p></div>
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Results</h4><p>${nextImrad.results}</p></div>
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Discussion</h4><p>${nextImrad.discussion}</p></div>
      </div>
    `.trim();

    return { imrad: nextImrad, rawExecutiveSummary };
  }

  if (insight?.coreSynthesis) {
    const systemInstruction = buildJsonTranslationSystemInstruction(targetLangCode);
    const prompt = `Translate the JSON string values below:\n${JSON.stringify(insight.coreSynthesis)}`;
    const raw = await runTranslationAi(prompt, systemInstruction, true, signal);
    const parsed = parseTranslationJsonSafe(raw);

    const nextCore = {
      background: String(parsed?.background || insight.coreSynthesis.background).trim(),
      coreArguments: String(parsed?.coreArguments || insight.coreSynthesis.coreArguments).trim(),
      conclusion: String(parsed?.conclusion || insight.coreSynthesis.conclusion).trim(),
    };

    const rawExecutiveSummary = `
      <div class="space-y-4">
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Background</h4><p>${nextCore.background}</p></div>
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Core Arguments</h4><p>${nextCore.coreArguments}</p></div>
        <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Conclusion</h4><p>${nextCore.conclusion}</p></div>
      </div>
    `.trim();

    return { coreSynthesis: nextCore, rawExecutiveSummary };
  }

  const systemInstruction = buildHtmlTranslationSystemInstruction(targetLangCode);
  const raw = await runTranslationAi(
    `Translate the following Executive Summary:\n\n${legacySummary || ''}`,
    systemInstruction,
    false,
    signal
  );
  return { rawExecutiveSummary: cleanHtmlTranslation(raw) };
};

export const translateExplanationCriticalAppraisal = async (
  appraisal: ExplanationInsightData['criticalAppraisal'],
  targetLangCode: string,
  signal?: AbortSignal
): Promise<ExplanationInsightData['criticalAppraisal']> => {
  const systemInstruction = buildJsonTranslationSystemInstruction(targetLangCode);
  const prompt = `Translate the JSON string arrays below:\n${JSON.stringify(appraisal)}`;
  const raw = await runTranslationAi(prompt, systemInstruction, true, signal);
  const parsed = parseTranslationJsonSafe(raw);

  return {
    strengths: Array.isArray(parsed?.strengths)
      ? parsed.strengths.map((s: any) => String(s || '').trim()).filter(Boolean)
      : appraisal.strengths,
    weaknesses: Array.isArray(parsed?.weaknesses)
      ? parsed.weaknesses.map((s: any) => String(s || '').trim()).filter(Boolean)
      : appraisal.weaknesses,
    limitations: Array.isArray(parsed?.limitations)
      ? parsed.limitations.map((s: any) => String(s || '').trim()).filter(Boolean)
      : appraisal.limitations,
  };
};

export const translateExplanationTerminology = async (
  terms: ExplanationTermItem[],
  targetLangCode: string,
  signal?: AbortSignal
): Promise<ExplanationTermItem[]> => {
  const systemInstruction = buildJsonTranslationSystemInstruction(targetLangCode);
  const prompt = `Translate the JSON array below (keep technical terms accurate and translate plainMeaning and contextInPaper):\n${JSON.stringify({ items: terms })}`;
  const raw = await runTranslationAi(prompt, systemInstruction, true, signal);
  const parsed = parseTranslationJsonSafe(raw);
  const translatedList = Array.isArray(parsed?.items) ? parsed.items : Array.isArray(parsed) ? parsed : null;

  if (!translatedList) return terms;

  return terms.map((orig, idx) => {
    const item = translatedList[idx];
    return {
      term: String(item?.term || orig.term).trim(),
      plainMeaning: String(item?.plainMeaning || orig.plainMeaning).trim(),
      contextInPaper: String(item?.contextInPaper || orig.contextInPaper).trim(),
    };
  });
};

export const translateExplanationSubchapter = async (
  sub: ExplanationLearningSubsection,
  targetLangCode: string,
  signal?: AbortSignal
): Promise<ExplanationLearningSubsection> => {
  const hasNarrative = Boolean(sub.narrative && sub.narrative.trim().length > 20);
  const sourcePostTest = Array.isArray(sub.postTest) ? sub.postTest : [];
  const jsonSys = buildJsonTranslationSystemInstruction(targetLangCode);
  const metaPayload = {
    heading: sub.heading,
    outlineHint: sub.outlineHint || '',
    ...(sourcePostTest.length > 0
      ? {
          postTest: sourcePostTest.map((q) => ({
            question: q.question,
            options: q.options,
            explanation: q.explanation || '',
          })),
        }
      : {}),
  };

  const metaRaw = await runTranslationAi(
    `Translate the JSON string values below (preserve array lengths strictly):\n${JSON.stringify(metaPayload)}`,
    jsonSys,
    true,
    signal
  );
  const parsedMeta = parseTranslationJsonSafe(metaRaw);

  let translatedNarrative = sub.narrative;
  if (hasNarrative) {
    const htmlSys = buildHtmlTranslationSystemInstruction(targetLangCode);
    const narrativeRaw = await runTranslationAi(
      `Translate the following academic sub-chapter explanation:\n\n${sub.narrative}`,
      htmlSys,
      false,
      signal
    );
    translatedNarrative = cleanHtmlTranslation(narrativeRaw);
  }

  let translatedPostTest: ExplanationPostTestQuestion[] | undefined = sub.postTest;
  if (sourcePostTest.length > 0) {
    const rawTranslatedQuiz: any[] = Array.isArray(parsedMeta?.postTest) ? parsedMeta.postTest : [];
    translatedPostTest = sourcePostTest.map((origQ, qIdx) => {
      const trQ = rawTranslatedQuiz[qIdx];
      const trOptions = Array.isArray(trQ?.options) ? trQ.options : [];
      return {
        question: String(trQ?.question || origQ.question).trim(),
        options: origQ.options.map((origOpt, oIdx) => String(trOptions[oIdx] || origOpt).trim()),
        correctIndex: origQ.correctIndex,
        ...(origQ.explanation || trQ?.explanation
          ? { explanation: String(trQ?.explanation || origQ.explanation || '').trim() }
          : {}),
      };
    });
  }

  return {
    ...sub,
    heading: String(parsedMeta?.heading || sub.heading).trim(),
    outlineHint: sub.outlineHint ? String(parsedMeta?.outlineHint || sub.outlineHint).trim() : undefined,
    narrative: translatedNarrative,
    postTest: translatedPostTest,
  };
};

export const translateExplanationChapter = async (
  mod: ExplanationLearningModule,
  targetLangCode: string,
  signal?: AbortSignal
): Promise<ExplanationLearningModule> => {
  const jsonSys = buildJsonTranslationSystemInstruction(targetLangCode);
  const headerPayload = {
    title: mod.title,
    plainIdea: mod.plainIdea || '',
    coreTakeaways: mod.coreTakeaways || [],
  };

  const headerRaw = await runTranslationAi(
    `Translate the JSON string values below:\n${JSON.stringify(headerPayload)}`,
    jsonSys,
    true,
    signal
  );
  const parsedHeader = parseTranslationJsonSafe(headerRaw);

  let nextContent = mod.content;
  if (mod.content && mod.content.trim()) {
    const htmlSys = buildHtmlTranslationSystemInstruction(targetLangCode);
    const contentRaw = await runTranslationAi(
      `Translate the following academic chapter explanation:\n\n${mod.content}`,
      htmlSys,
      false,
      signal
    );
    nextContent = cleanHtmlTranslation(contentRaw);
  }

  let nextSubsections = mod.subsections;
  if (Array.isArray(mod.subsections) && mod.subsections.length > 0) {
    const updatedSubs: ExplanationLearningSubsection[] = [];
    for (const sub of mod.subsections) {
      if (signal?.aborted) break;
      const translatedSub = await translateExplanationSubchapter(sub, targetLangCode, signal);
      updatedSubs.push(translatedSub);
    }
    if (updatedSubs.length === mod.subsections.length) {
      nextSubsections = updatedSubs;
    }
  }

  return {
    ...mod,
    title: String(parsedHeader?.title || mod.title).trim(),
    plainIdea: mod.plainIdea ? String(parsedHeader?.plainIdea || mod.plainIdea).trim() : undefined,
    coreTakeaways: Array.isArray(parsedHeader?.coreTakeaways)
      ? parsedHeader.coreTakeaways.map((t: any) => String(t || '').trim()).filter(Boolean)
      : mod.coreTakeaways,
    content: nextContent,
    subsections: nextSubsections,
  };
};
