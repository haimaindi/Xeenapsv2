export interface PageTextSlice {
  pageNumber: number | null;
  text: string;
  normText: string;
}

export interface VerbatimVerificationMatch {
  verified: boolean;
  pageNumber: number | null;
}

/**
 * Normalizes extracted text and candidate quotes for deterministic evidence comparison.
 * Strips [PAGE N] markers, soft hyphens, line-break hyphens, and punctuation while collapsing spaces.
 */
export const normalizeVerbatimComparisonText = (text: string): string => {
  return String(text || '')
    .replace(/\u00AD/g, '')
    .replace(/\[page\s+\d+\]/gi, ' ')
    .replace(/(\p{L})-\s+(\p{L})/gu, '$1$2')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

/**
 * Splits extracted document text containing `[PAGE N]` markers into indexed per-page slices.
 * Documents without `[PAGE N]` markers are preserved as a single `pageNumber: null` slice.
 */
export const splitExtractedTextByPages = (fullText: string): PageTextSlice[] => {
  const raw = String(fullText || '').trim();
  if (!raw) return [];

  const markerRegex = /\[PAGE\s+(\d+)\]/gi;
  const matches: Array<{ pageNumber: number; headerStart: number; contentStart: number }> = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(raw)) !== null) {
    const pageNum = parseInt(m[1], 10);
    if (Number.isFinite(pageNum) && pageNum > 0) {
      matches.push({
        pageNumber: pageNum,
        headerStart: m.index,
        contentStart: m.index + m[0].length,
      });
    }
  }

  if (matches.length === 0) {
    return [
      {
        pageNumber: null,
        text: raw,
        normText: normalizeVerbatimComparisonText(raw),
      },
    ];
  }

  const slices: PageTextSlice[] = [];
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const nextStart = i + 1 < matches.length ? matches[i + 1].headerStart : raw.length;
    const body = raw.slice(cur.contentStart, nextStart).trim();
    if (!body) continue;
    slices.push({
      pageNumber: cur.pageNumber,
      text: body,
      normText: normalizeVerbatimComparisonText(body),
    });
  }

  return slices;
};

/**
 * Groups page slices sequentially into batches that respect a character budget
 * so every page of large PDFs can be scanned without silent truncation.
 */
export const chunkPageSlicesByCharBudget = (
  slices: PageTextSlice[],
  maxCharsPerBatch: number = 260000
): PageTextSlice[][] => {
  if (!Array.isArray(slices) || slices.length === 0) return [];
  const budget = Math.max(8000, maxCharsPerBatch);
  const batches: PageTextSlice[][] = [];
  let currentBatch: PageTextSlice[] = [];
  let currentChars = 0;

  for (const slice of slices) {
    const headerLen = slice.pageNumber ? `[PAGE ${slice.pageNumber}]\n`.length : 0;
    const sliceLen = slice.text.length + headerLen + 4;

    if (currentBatch.length > 0 && currentChars + sliceLen > budget) {
      batches.push(currentBatch);
      currentBatch = [];
      currentChars = 0;
    }

    if (sliceLen > budget && currentBatch.length === 0) {
      // Single very large slice (e.g., unpaginated DOCX/URL text): split into overlapping sub-slices
      let start = 0;
      const overlap = 400;
      while (start < slice.text.length) {
        const end = Math.min(slice.text.length, start + budget);
        const partText = slice.text.slice(start, end).trim();
        if (partText) {
          batches.push([
            {
              pageNumber: slice.pageNumber,
              text: partText,
              normText: normalizeVerbatimComparisonText(partText),
            },
          ]);
        }
        if (end >= slice.text.length) break;
        start = Math.max(start + 1, end - overlap);
      }
      continue;
    }

    currentBatch.push(slice);
    currentChars += sliceLen;
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
};

const scoreQuoteInNormalizedText = (normQuote: string, normHaystack: string): number => {
  if (!normQuote || !normHaystack) return 0;
  if (normHaystack.includes(normQuote)) {
    return 1000;
  }

  const words = normQuote.split(' ').filter(Boolean);
  if (words.length < 4) {
    return 0;
  }

  for (const windowSize of [5, 4, 3]) {
    if (words.length < windowSize) continue;
    let hits = 0;
    const totalWindows = words.length - windowSize + 1;
    for (let i = 0; i <= words.length - windowSize; i++) {
      const gram = words.slice(i, i + windowSize).join(' ');
      if (normHaystack.includes(gram)) hits++;
    }
    const ratio = totalWindows > 0 ? hits / totalWindows : 0;
    if (ratio >= 0.7) {
      return 700 + ratio * 250;
    }
  }

  return 0;
};

/**
 * Deterministically verifies whether an AI-returned quote appears verbatim in the source text
 * and snaps `pageNumber` to the actual matching page when `[PAGE N]` markers exist.
 */
export const verifyAndLocateVerbatimQuote = (
  rawQuote: string,
  claimedPage: number | null | undefined,
  fullText: string,
  precomputedSlices?: PageTextSlice[]
): VerbatimVerificationMatch => {
  const normQuote = normalizeVerbatimComparisonText(rawQuote);
  if (!normQuote || normQuote.length < 12) {
    return { verified: false, pageNumber: claimedPage ?? null };
  }

  const slices =
    precomputedSlices && precomputedSlices.length > 0
      ? precomputedSlices
      : splitExtractedTextByPages(fullText);

  if (slices.length === 0) {
    const normFull = normalizeVerbatimComparisonText(fullText);
    const fullScore = scoreQuoteInNormalizedText(normQuote, normFull);
    return {
      verified: fullScore >= 700,
      pageNumber: claimedPage ?? null,
    };
  }

  // 1. Check claimed page first for fast confirmation
  if (typeof claimedPage === 'number' && claimedPage > 0) {
    const claimedSlice = slices.find((s) => s.pageNumber === claimedPage);
    if (claimedSlice) {
      const score = scoreQuoteInNormalizedText(normQuote, claimedSlice.normText);
      if (score >= 700) {
        return { verified: true, pageNumber: claimedPage };
      }
    }
  }

  // 2. Scan all pages to snap to the true page where the verbatim text resides
  let bestPage: number | null = claimedPage ?? null;
  let bestScore = 0;

  for (const slice of slices) {
    const score = scoreQuoteInNormalizedText(normQuote, slice.normText);
    if (score >= 1000) {
      return { verified: true, pageNumber: slice.pageNumber };
    }
    if (score > bestScore) {
      bestScore = score;
      bestPage = slice.pageNumber;
    }
  }

  if (bestScore >= 700) {
    return { verified: true, pageNumber: bestPage };
  }

  // 3. Cross-page boundary fallback (quote spans end of page N to start of page N+1)
  for (let i = 0; i < slices.length - 1; i++) {
    const combinedNorm = `${slices[i].normText} ${slices[i + 1].normText}`.trim();
    const score = scoreQuoteInNormalizedText(normQuote, combinedNorm);
    if (score >= 700) {
      return { verified: true, pageNumber: slices[i].pageNumber };
    }
  }

  return { verified: false, pageNumber: claimedPage ?? null };
};
