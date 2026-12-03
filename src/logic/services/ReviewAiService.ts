import {
  LibraryItem,
  LibraryStudyCard,
  ReviewBlueprintSectionPoint,
  ReviewEvidenceQuote,
  ReviewProject,
  ReviewScreeningItem,
  ReviewThemeGroup,
} from '@logic/types';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import {
  buildStudyCardCompactSummary,
  cleanAcademicTextDeterministic,
  verifyEvidenceQuoteInText,
} from '../utils/reviewEligibilityUtils';

const COMPACT_ROUTING_CHAR_LIMIT = 11500;

const PROVIDER_CHAR_BUDGET: Record<string, number> = {
  gemini: 220000,
  openrouter: 18000,
  groq: 12000,
};

const resolveReviewAiRouting = (
  promptLength: number
): { provider: string; allowedProviders: string[]; strictOrder: boolean } => {
  if (promptLength <= COMPACT_ROUTING_CHAR_LIMIT) {
    return {
      provider: 'groq',
      allowedProviders: ['groq', 'openrouter', 'gemini'],
      strictOrder: true,
    };
  }
  return {
    provider: 'gemini',
    allowedProviders: ['gemini'],
    strictOrder: true,
  };
};

const buildBoundedTextContext = (text: string, provider: string): string => {
  const maxChars = PROVIDER_CHAR_BUDGET[provider.toLowerCase()] || 18000;
  if (text.length <= maxChars) return text;
  const third = Math.floor(maxChars / 3);
  const head = text.slice(0, third);
  const midStart = Math.max(third, Math.floor((text.length - third) / 2));
  const mid = text.slice(midStart, midStart + third);
  const tail = text.slice(Math.max(0, text.length - third));
  return `${head}\n\n[...MIDDLE SECTION TRUNCATED FOR CONTEXT BUDGET...]\n\n${mid}\n\n[...LATER SECTION...]\n\n${tail}`;
};

const toNullableString = (val: any): string | null => {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s || /^(null|none|n\/a|not reported|unknown)$/i.test(s)) return null;
  return s;
};

const toCleanStringArray = (val: any): string[] => {
  if (!Array.isArray(val)) return [];
  return val.map((item) => String(item || '').trim()).filter(Boolean);
};

export interface ExtractStudyCardParams {
  reviewItem: ReviewScreeningItem;
  libraryItem?: LibraryItem | null;
  rawSourceText?: string;
  centralQuestion?: string;
  existingCardId?: string;
  signal?: AbortSignal;
}

export const extractStudyCardWithAi = async (
  params: ExtractStudyCardParams
): Promise<LibraryStudyCard> => {
  const { reviewItem, libraryItem, rawSourceText, centralQuestion, existingCardId, signal } = params;
  const title = libraryItem?.title || reviewItem.title;
  const authors = (libraryItem?.authors?.length ? libraryItem.authors : reviewItem.authors) || [];
  const year = libraryItem?.year || reviewItem.year || '';
  const abstractText = libraryItem?.abstract || reviewItem.abstract || '';

  const { cleanedText } = cleanAcademicTextDeterministic(rawSourceText || '');
  const isFullText = cleanedText.length >= 600;
  const coverageType = isFullText ? 'full_text' : 'abstract_only';

  const sourcePayloadForProvider = (provider: string): string => {
    const contextBody = isFullText
      ? buildBoundedTextContext(cleanedText, provider)
      : `ABSTRACT ONLY:\n${abstractText || '(No abstract provided)'}`;

    return `You are a strict systematic review data extractor. Extract ONLY facts explicitly stated in the provided text.

CRITICAL CREDIBILITY RULES:
1. NEVER guess, infer, or invent missing facts. If a detail is not explicitly stated, set its field value to null (or [] for arrays).
2. Keep every extraction forensic, concise, and empirical.
3. For evidenceQuotes, provide 2-4 verbatim short sentences/clauses copied directly from the text with their exact [PAGE N] integer if visible (or null if abstract-only / no marker).

${centralQuestion ? `REVIEW FOCUS QUESTION: ${centralQuestion}\n` : ''}
DOCUMENT METADATA:
- Title: ${title}
- Authors: ${authors.join(', ') || 'Unknown'}
- Year: ${year || 'n.d.'}
- Coverage Mode: ${coverageType}

SOURCE TEXT:
${contextBody}

Respond strictly in valid JSON with this exact schema:
{
  "confidenceLevel": "high" | "medium" | "low",
  "researchQuestion": string | null,
  "studyDesign": string | null,
  "methodology": string | null,
  "sampleScope": string | null,
  "contextCountry": string | null,
  "variablesOrIntervention": string | null,
  "keyFindings": string[],
  "limitations": string[],
  "futureResearch": string | null,
  "qualityAppraisal": string | null,
  "evidenceQuotes": [
    { "quote": string, "pageNumber": number | null }
  ]
}`;
  };

  const fullPromptPreview = sourcePayloadForProvider('gemini');
  const routing = resolveReviewAiRouting(fullPromptPreview.length);

  const rawResponse = await callUniversalAi({
    provider: routing.provider,
    allowedProviders: routing.allowedProviders,
    strictOrder: routing.strictOrder,
    prompt: sourcePayloadForProvider(routing.provider),
    promptBuilder: (p) => sourcePayloadForProvider(p),
    systemInstruction:
      'You are a systematic literature review extraction engine. Output valid JSON only. Never hallucinate data.',
    jsonMode: true,
    temperature: 0.1,
    maxTokens: 2500,
    taskComplexity: routing.provider === 'gemini' ? 'deep' : 'standard',
    signal,
  });

  const parsed = parseAiJsonSafe(rawResponse) || {};
  const rawQuotes = Array.isArray(parsed.evidenceQuotes) ? parsed.evidenceQuotes : [];
  const verifiedQuotes: ReviewEvidenceQuote[] = rawQuotes
    .map((q: any) => {
      const quoteText = String(q?.quote || '').trim();
      if (!quoteText) return null;
      const pageNum =
        typeof q?.pageNumber === 'number' && Number.isFinite(q.pageNumber) && q.pageNumber > 0
          ? Math.round(q.pageNumber)
          : null;
      const verified = isFullText
        ? verifyEvidenceQuoteInText(quoteText, pageNum, rawSourceText || cleanedText)
        : verifyEvidenceQuoteInText(quoteText, null, abstractText);
      return { quote: quoteText, pageNumber: pageNum, verified };
    })
    .filter((q: ReviewEvidenceQuote | null): q is ReviewEvidenceQuote => q !== null);

  const nowIso = new Date().toISOString();
  const card: LibraryStudyCard = {
    id: existingCardId || crypto.randomUUID(),
    libraryItemId: reviewItem.libraryItemId || '',
    reviewItemId: reviewItem.libraryItemId ? '' : reviewItem.id,
    coverageType,
    confidenceLevel:
      parsed.confidenceLevel === 'high' || parsed.confidenceLevel === 'low'
        ? parsed.confidenceLevel
        : isFullText
          ? 'high'
          : 'medium',
    extractionStatus: 'done',
    extractionError: '',
    manualLocked: false,
    researchQuestion: toNullableString(parsed.researchQuestion),
    studyDesign: toNullableString(parsed.studyDesign),
    methodology: toNullableString(parsed.methodology),
    sampleScope: toNullableString(parsed.sampleScope),
    contextCountry: toNullableString(parsed.contextCountry),
    variablesOrIntervention: toNullableString(parsed.variablesOrIntervention),
    keyFindings: toCleanStringArray(parsed.keyFindings),
    limitations: toCleanStringArray(parsed.limitations),
    futureResearch: toNullableString(parsed.futureResearch),
    qualityAppraisal: toNullableString(parsed.qualityAppraisal),
    evidenceQuotes: verifiedQuotes,
    compactSummary: '',
    aiProvider: routing.provider,
    aiModel: '',
    extractedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  card.compactSummary = buildStudyCardCompactSummary(card, { title, authors, year });
  return card;
};

export interface ClusterProposal {
  name: string;
  description: string;
  reviewItemIds: string[];
}

export const clusterReviewThemesWithAi = async (params: {
  project: ReviewProject;
  includedItems: ReviewScreeningItem[];
  cardByItemId: Map<string, LibraryStudyCard>;
  signal?: AbortSignal;
}): Promise<ClusterProposal[]> => {
  const { project, includedItems, cardByItemId, signal } = params;
  if (includedItems.length === 0) return [];

  const validIds = new Set(includedItems.map((i) => i.id));
  const digests = includedItems.map((item) => {
    const card = cardByItemId.get(item.id);
    const shortFinding = card?.keyFindings?.[0] || item.abstract?.slice(0, 160) || '';
    const method = card?.methodology || card?.studyDesign || 'Unspecified';
    return `[ID:${item.id}] ${item.title} (${item.year || 'n.d.'}) | Method: ${method} | Core: ${shortFinding}`;
  });

  // Multi-pass clustering if > 80 items so each prompt stays lightweight and within 45s timeout
  const batchSize = 80;
  const rawThemeBuckets: ClusterProposal[] = [];

  for (let i = 0; i < digests.length; i += batchSize) {
    const chunkDigests = digests.slice(i, i + batchSize);
    const prompt = `Group these ${chunkDigests.length} studies into 3 to 7 coherent thematic clusters for a ${project.reviewType} Review.
Review Title: ${project.title}
Focus Question: ${project.centralQuestion || 'General thematic synthesis'}

RULES:
- Every [ID:...] MUST be assigned to exactly one theme.
- NEVER invent IDs that are not listed below.
- Theme names must be concise, academic, and distinct.

STUDIES:
${chunkDigests.join('\n')}

Respond strictly in valid JSON:
{
  "themes": [
    {
      "name": string,
      "description": string,
      "reviewItemIds": string[]
    }
  ]
}`;

    const clusterRouting = resolveReviewAiRouting(prompt.length);
    const raw = await callUniversalAi({
      provider: clusterRouting.provider,
      allowedProviders: clusterRouting.allowedProviders,
      strictOrder: clusterRouting.strictOrder,
      prompt,
      systemInstruction: 'You are a systematic review taxonomy architect. Return valid JSON only.',
      jsonMode: true,
      temperature: 0.2,
      maxTokens: 3500,
      signal,
    });
    const parsed = parseAiJsonSafe(raw);
    const list = Array.isArray(parsed?.themes) ? parsed.themes : [];
    for (const t of list) {
      const name = String(t?.name || '').trim();
      if (!name) continue;
      const ids = Array.isArray(t?.reviewItemIds)
        ? t.reviewItemIds.map((x: any) => String(x).trim()).filter((id: string) => validIds.has(id))
        : [];
      rawThemeBuckets.push({
        name,
        description: String(t?.description || '').trim(),
        reviewItemIds: ids,
      });
    }
  }

  // Merge duplicate theme names across multi-pass batches
  const mergedMap = new Map<string, ClusterProposal>();
  const assignedIds = new Set<string>();

  for (const bucket of rawThemeBuckets) {
    const key = bucket.name.toLowerCase();
    const existing = mergedMap.get(key) || {
      name: bucket.name,
      description: bucket.description,
      reviewItemIds: [],
    };
    for (const id of bucket.reviewItemIds) {
      if (!assignedIds.has(id)) {
        assignedIds.add(id);
        existing.reviewItemIds.push(id);
      }
    }
    mergedMap.set(key, existing);
  }

  // Assign any stragglers to "General / Unassigned"
  const unassigned = includedItems.map((i) => i.id).filter((id) => !assignedIds.has(id));
  if (unassigned.length > 0) {
    mergedMap.set('unassigned-general', {
      name: 'Additional & Cross-Cutting Studies',
      description: 'Studies pending manual theme assignment or spanning multiple themes.',
      reviewItemIds: unassigned,
    });
  }

  return Array.from(mergedMap.values()).filter((t) => t.reviewItemIds.length > 0);
};

export interface ThemeBlueprintResult {
  consensusPoints: string[];
  contradictionPoints: string[];
  methodologyGaps: string[];
  blueprintOutline: ReviewBlueprintSectionPoint[];
  synthesisNarrative: string;
  citedItemIds: string[];
}

const formatStudyForBlueprintBatch = (
  item: ReviewScreeningItem,
  card?: LibraryStudyCard
): string => {
  const firstAuthor = item.authors?.[0] || 'Unknown';
  const citeLabel = `${firstAuthor} (${item.year || 'n.d.'})`;
  return [
    `STUDY_ID: ${item.id} | CITE_AS: ${citeLabel}`,
    `Title: ${item.title}`,
    `Coverage: ${card?.coverageType || 'abstract_only'}`,
    card?.studyDesign ? `Design: ${card.studyDesign}` : '',
    card?.methodology ? `Methodology: ${card.methodology}` : '',
    card?.sampleScope ? `Sample: ${card.sampleScope}` : '',
    card?.contextCountry ? `Context: ${card.contextCountry}` : '',
    card?.keyFindings?.length ? `Findings: ${card.keyFindings.join(' ; ')}` : item.abstract ? `Abstract: ${item.abstract.slice(0, 450)}` : '',
    card?.limitations?.length ? `Limitations: ${card.limitations.join(' ; ')}` : '',
    card?.qualityAppraisal ? `Quality: ${card.qualityAppraisal}` : '',
  ]
    .filter(Boolean)
    .join('\n');
};

/**
 * Hierarchical Map-Reduce Blueprint Generator:
 * Bounds each AI call to max 15 studies to guarantee completion within Vercel's 45s timeout
 * and protect free-tier token quotas. Enforces strict ID whitelist.
 */
export const generateThemeBlueprintWithAi = async (params: {
  project: ReviewProject;
  theme: ReviewThemeGroup;
  themeItems: ReviewScreeningItem[];
  cardByItemId: Map<string, LibraryStudyCard>;
  signal?: AbortSignal;
}): Promise<ThemeBlueprintResult> => {
  const { project, theme, themeItems, cardByItemId, signal } = params;
  if (themeItems.length === 0) {
    return {
      consensusPoints: [],
      contradictionPoints: [],
      methodologyGaps: [],
      blueprintOutline: [],
      synthesisNarrative: '',
      citedItemIds: [],
    };
  }

  const whitelistedIds = new Set(themeItems.map((i) => i.id));
  const batchSize = 15;
  const mapResults: ThemeBlueprintResult[] = [];

  for (let i = 0; i < themeItems.length; i += batchSize) {
    const batch = themeItems.slice(i, i + batchSize);
    const studyBlocks = batch
      .map((item) => formatStudyForBlueprintBatch(item, cardByItemId.get(item.id)))
      .join('\n---\n');

    const prompt = `Build an evidence-backed ${project.reviewType} Review blueprint for Theme "${theme.name}".
Review Focus: ${project.centralQuestion || project.title}
Theme Description: ${theme.description || 'N/A'}

STRICT CREDIBILITY GUARDRAILS:
1. Cite ONLY STUDY_ID values explicitly present in the studies below. Never fabricate sources or claims.
2. In your points and synthesis, reference studies cleanly like "(Author, Year) [ID:STUDY_ID]".
3. Highlight both consensus (converging findings) AND contradictions/tensions (diverging results & why methods/contexts differ).
4. Highlight concrete methodological gaps and limitations without inventing unseen facts.
5. Output structured blueprint outline + concise synthesis notes that help the researcher write rigorously.

STUDIES (${batch.length}):
${studyBlocks}

Respond strictly in valid JSON:
{
  "consensusPoints": string[],
  "contradictionPoints": string[],
  "methodologyGaps": string[],
  "blueprintOutline": [
    {
      "heading": string,
      "bulletPoints": string[],
      "citedItemIds": string[]
    }
  ],
  "synthesisNarrative": string,
  "citedItemIds": string[]
}`;

    const batchRouting = resolveReviewAiRouting(prompt.length);
    const raw = await callUniversalAi({
      provider: batchRouting.provider,
      allowedProviders: batchRouting.allowedProviders,
      strictOrder: batchRouting.strictOrder,
      prompt,
      systemInstruction:
        'You are a rigorous systematic review synthesis assistant. Stay strictly grounded in the supplied JSON evidence cards.',
      jsonMode: true,
      temperature: 0.2,
      maxTokens: 3500,
      taskComplexity: batchRouting.provider === 'gemini' ? 'deep' : 'standard',
      signal,
    });

    const parsed = parseAiJsonSafe(raw) || {};
    const filterValidIds = (arr: any): string[] =>
      Array.isArray(arr)
        ? Array.from(new Set(arr.map((x: any) => String(x).trim()).filter((id) => whitelistedIds.has(id))))
        : [];

    const outline: ReviewBlueprintSectionPoint[] = Array.isArray(parsed.blueprintOutline)
      ? parsed.blueprintOutline
          .map((sec: any) => ({
            heading: String(sec?.heading || '').trim(),
            bulletPoints: toCleanStringArray(sec?.bulletPoints),
            citedItemIds: filterValidIds(sec?.citedItemIds),
          }))
          .filter((sec: ReviewBlueprintSectionPoint) => Boolean(sec.heading))
      : [];

    mapResults.push({
      consensusPoints: toCleanStringArray(parsed.consensusPoints),
      contradictionPoints: toCleanStringArray(parsed.contradictionPoints),
      methodologyGaps: toCleanStringArray(parsed.methodologyGaps),
      blueprintOutline: outline,
      synthesisNarrative: String(parsed.synthesisNarrative || '').trim(),
      citedItemIds: filterValidIds(parsed.citedItemIds),
    });
  }

  if (mapResults.length === 1) {
    return mapResults[0];
  }

  // Reduce step: merge chunk outputs for large themes (>15 studies)
  const reducePrompt = `Consolidate these ${mapResults.length} batch blueprint summaries for Theme "${theme.name}" (${project.reviewType} Review) into ONE cohesive, deduplicated synthesis blueprint.
Preserve ONLY existing [ID:...] references and whitelisted STUDY_IDs. Never drop contradictions or gaps.

BATCH SUMMARIES:
${JSON.stringify(mapResults, null, 2)}

Respond strictly in valid JSON with the exact schema:
{
  "consensusPoints": string[],
  "contradictionPoints": string[],
  "methodologyGaps": string[],
  "blueprintOutline": [
    {
      "heading": string,
      "bulletPoints": string[],
      "citedItemIds": string[]
    }
  ],
  "synthesisNarrative": string,
  "citedItemIds": string[]
}`;

  const reduceRouting = resolveReviewAiRouting(reducePrompt.length);
  const reducedRaw = await callUniversalAi({
    provider: reduceRouting.provider,
    allowedProviders: reduceRouting.allowedProviders,
    strictOrder: reduceRouting.strictOrder,
    prompt: reducePrompt,
    systemInstruction: 'Merge systematic review batch blueprints cleanly without inventing citations.',
    jsonMode: true,
    temperature: 0.2,
    maxTokens: 3800,
    signal,
  });

  const reduced = parseAiJsonSafe(reducedRaw) || {};
  const filterValidIds = (arr: any): string[] =>
    Array.isArray(arr)
      ? Array.from(new Set(arr.map((x: any) => String(x).trim()).filter((id) => whitelistedIds.has(id))))
      : [];

  return {
    consensusPoints: toCleanStringArray(reduced.consensusPoints),
    contradictionPoints: toCleanStringArray(reduced.contradictionPoints),
    methodologyGaps: toCleanStringArray(reduced.methodologyGaps),
    blueprintOutline: Array.isArray(reduced.blueprintOutline)
      ? reduced.blueprintOutline
          .map((sec: any) => ({
            heading: String(sec?.heading || '').trim(),
            bulletPoints: toCleanStringArray(sec?.bulletPoints),
            citedItemIds: filterValidIds(sec?.citedItemIds),
          }))
          .filter((sec: ReviewBlueprintSectionPoint) => Boolean(sec.heading))
      : [],
    synthesisNarrative: String(reduced.synthesisNarrative || '').trim(),
    citedItemIds: filterValidIds(reduced.citedItemIds),
  };
};
