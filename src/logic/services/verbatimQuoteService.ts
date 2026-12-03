import { LibraryItem, TracerReference, VerbatimEvidenceQuote } from '@logic/types';
import {
  chunkPageSlicesByCharBudget,
  normalizeVerbatimComparisonText,
  splitExtractedTextByPages,
  verifyAndLocateVerbatimQuote,
} from '@logic/utils';
import { buildLibraryMetadataContextBlock } from '../utils/documentAiContextUtils';
import { fetchLibraryFileText } from './unifiedStorageService';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';

export interface VerbatimQuoteSearchResult {
  quotes: VerbatimEvidenceQuote[];
  contextMode: 'extracted_full' | 'metadata_only';
  rawScannedCount: number;
}

export interface MultiReferenceVerbatimSearchResult {
  reference: TracerReference;
  item: LibraryItem;
  quotes: VerbatimEvidenceQuote[];
  contextMode: 'extracted_full' | 'metadata_only';
  error?: string;
}

const createSafeQuoteId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `vq_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
};

const formatSlicesForPrompt = (
  slices: Array<{ pageNumber: number | null; text: string }>
): string => {
  return slices
    .map((slice) =>
      slice.pageNumber !== null
        ? `[PAGE ${slice.pageNumber}]\n${slice.text}`
        : slice.text
    )
    .join('\n\n');
};

const buildVerbatimExtractorSystemInstruction = (title: string): string => {
  return [
    `You are an Academic Evidence & Verbatim Extraction Specialist analyzing "${title || 'Research Document'}".`,
    'Your sole task is to locate and copy EXACT verbatim sentences or passages from the provided source text that directly address or provide evidence for the user query.',
    'STRICT NON-FABRICATION RULES:',
    '1. Copy EVERY quote WORD-FOR-WORD directly from the source text. Do NOT paraphrase, alter wording, fix grammar, or invent text.',
    '2. Return ALL relevant verbatim passages found in the provided section — do NOT artificially cap or stop at 3 or 5 results if more genuinely relevant passages exist.',
    '3. Keep each extracted quote self-contained and clear (typically 1 to 3 consecutive sentences so it serves as solid academic evidence).',
    '4. Whenever `[PAGE N]` markers exist above a passage, record that exact integer `pageNumber`. If no page markers exist, set `pageNumber` to null.',
    '5. Never fabricate quotes. If the provided section contains no relevant evidence, return `{ "quotes": [] }`.',
    '6. Respond ONLY with valid raw JSON matching: { "quotes": [ { "quote": "...", "pageNumber": 1, "relevanceReason": "..." } ] }.',
  ].join('\n');
};

/**
 * Searches a single LibraryItem exhaustively for verbatim evidence matching the user's request.
 * Strictly routes through Gemini (`allowedProviders: ['gemini'], strictOrder: true`).
 */
export const searchVerbatimQuotesForCollection = async (params: {
  item: LibraryItem;
  fullText?: string;
  query: string;
  signal?: AbortSignal;
}): Promise<VerbatimQuoteSearchResult> => {
  const { item, query, signal } = params;
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    return { quotes: [], contextMode: 'metadata_only', rawScannedCount: 0 };
  }

  let sourceText = String(params.fullText || '').trim();
  if (!sourceText && item.extractedJsonId) {
    try {
      const res = await fetchLibraryFileText(
        item.extractedJsonId,
        item.storageNodeUrl,
        signal
      );
      sourceText = String(res.fullText || res.content || '').trim();
    } catch (err: any) {
      if (err?.name === 'AbortError' || signal?.aborted) {
        throw err;
      }
      console.warn('[VerbatimQuoteService] Failed loading extracted text, falling back to metadata/abstract:', err);
    }
  }

  const hasExtractedFull = sourceText.length > 0;
  const effectiveCorpus = hasExtractedFull
    ? sourceText
    : buildLibraryMetadataContextBlock(item);

  if (!effectiveCorpus.trim()) {
    return { quotes: [], contextMode: 'metadata_only', rawScannedCount: 0 };
  }

  const pageSlices = splitExtractedTextByPages(effectiveCorpus);
  const batches = chunkPageSlicesByCharBudget(pageSlices, 250000);
  const systemInstruction = buildVerbatimExtractorSystemInstruction(item.title);

  const candidates: VerbatimEvidenceQuote[] = [];
  const seenNormalizedQuotes = new Set<string>();
  let rawScannedCount = 0;

  for (let bIdx = 0; bIdx < batches.length; bIdx++) {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }

    const batchSlices = batches[bIdx];
    const batchBody = formatSlicesForPrompt(batchSlices);
    const pageSpanHint =
      batchSlices[0]?.pageNumber !== null &&
      batchSlices[batchSlices.length - 1]?.pageNumber !== null
        ? `Pages ${batchSlices[0].pageNumber}–${batchSlices[batchSlices.length - 1].pageNumber}`
        : `Section ${bIdx + 1}/${batches.length}`;

    const prompt = [
      `DOCUMENT TITLE: ${item.title || 'Untitled Document'}`,
      `SEGMENT: ${pageSpanHint} (Batch ${bIdx + 1} of ${batches.length})`,
      `USER REQUEST / EVIDENCE TOPIC:\n${cleanQuery}`,
      `SOURCE TEXT:\n${batchBody}`,
      'Extract ALL verbatim passages from the SOURCE TEXT above that answer or substantiate the USER REQUEST. Return JSON only: { "quotes": [ { "quote": "...", "pageNumber": number | null, "relevanceReason": "brief note in query language explaining why this quote is relevant" } ] }.',
    ].join('\n\n');

    const rawAiOutput = await callUniversalAi({
      provider: 'gemini',
      allowedProviders: ['gemini'],
      strictOrder: true,
      taskComplexity: 'deep',
      prompt,
      systemInstruction,
      jsonMode: true,
      temperature: 0.1,
      maxTokens: 8192,
      signal,
    });

    const parsed = parseAiJsonSafe(rawAiOutput);
    const rawQuotes: any[] = Array.isArray(parsed?.quotes)
      ? parsed.quotes
      : Array.isArray(parsed)
        ? parsed
        : [];

    for (const entry of rawQuotes) {
      if (!entry || typeof entry !== 'object') continue;
      const rawQuoteText = String(entry.quote || entry.text || '').trim();
      if (!rawQuoteText || rawQuoteText.length < 15) continue;
      rawScannedCount += 1;

      const claimedPage =
        typeof entry.pageNumber === 'number' && Number.isFinite(entry.pageNumber)
          ? Math.round(entry.pageNumber)
          : typeof entry.page === 'number' && Number.isFinite(entry.page)
            ? Math.round(entry.page)
            : null;

      const verification = verifyAndLocateVerbatimQuote(
        rawQuoteText,
        claimedPage,
        effectiveCorpus,
        pageSlices
      );

      // Strictly discard unverified / hallucinated quotes
      if (!verification.verified) continue;

      const normKey = normalizeVerbatimComparisonText(rawQuoteText);
      if (!normKey || seenNormalizedQuotes.has(normKey)) continue;
      seenNormalizedQuotes.add(normKey);

      candidates.push({
        id: createSafeQuoteId(),
        quote: rawQuoteText,
        pageNumber: verification.pageNumber,
        verified: true,
        relevanceReason: String(entry.relevanceReason || entry.reason || '').trim() || undefined,
        sourceQuery: cleanQuery,
        createdAt: new Date().toISOString(),
      });
    }
  }

  candidates.sort((a, b) => {
    const pa = typeof a.pageNumber === 'number' ? a.pageNumber : Number.MAX_SAFE_INTEGER;
    const pb = typeof b.pageNumber === 'number' ? b.pageNumber : Number.MAX_SAFE_INTEGER;
    return pa - pb;
  });

  return {
    quotes: candidates,
    contextMode: hasExtractedFull ? 'extracted_full' : 'metadata_only',
    rawScannedCount,
  };
};

/**
 * Scans multiple attached Research references using Gemini-only verbatim extraction.
 */
export const searchVerbatimQuotesAcrossCollections = async (params: {
  references: Array<{ reference: TracerReference; item: LibraryItem }>;
  query: string;
  onProgress?: (completed: number, total: number, currentTitle: string) => void;
  signal?: AbortSignal;
}): Promise<MultiReferenceVerbatimSearchResult[]> => {
  const { references, query, onProgress, signal } = params;
  const total = references.length;
  if (total === 0) return [];

  const results: MultiReferenceVerbatimSearchResult[] = new Array(total);
  let completed = 0;
  let nextIdx = 0;
  const concurrency = Math.min(2, total);

  const runWorker = async () => {
    while (nextIdx < total) {
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      const idx = nextIdx;
      nextIdx += 1;
      const target = references[idx];
      onProgress?.(completed, total, target.item.title || 'Reference');

      try {
        const res = await searchVerbatimQuotesForCollection({
          item: target.item,
          query,
          signal,
        });
        results[idx] = {
          reference: target.reference,
          item: target.item,
          quotes: res.quotes,
          contextMode: res.contextMode,
        };
      } catch (err: any) {
        if (err?.name === 'AbortError' || signal?.aborted) {
          throw err;
        }
        results[idx] = {
          reference: target.reference,
          item: target.item,
          quotes: [],
          contextMode: 'metadata_only',
          error: err?.message || 'Failed to scan this reference.',
        };
      } finally {
        completed += 1;
        onProgress?.(completed, total, target.item.title || 'Reference');
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => runWorker()));
  return results;
};
