export interface IndexedPdfPage {
  pageNumber: number;
  rawText: string;
  normalizedText: string;
  normToRawStart: number[];
  normToRawEnd: number[];
}

export interface PdfChatHistoryTurn {
  sender: 'user' | 'ai';
  text: string;
}

export interface HighlightSurroundingContextResult {
  preamble: string;
  surroundingContext: string;
  matchedOnPage: boolean;
  coveredPages: number[];
}

export interface CopilotHybridContextResult {
  preamble: string;
  documentContext: string;
  conversationHistory: string;
  strategy: 'full_document' | 'hybrid_bm25';
  activePageText: string;
}

const FULL_DOCUMENT_CHAR_THRESHOLD = 28000;
const PREAMBLE_CHAR_LIMIT = 1800;
const DEFAULT_BEFORE_CHARS = 2500;
const DEFAULT_AFTER_CHARS = 2500;
const ACTIVE_PAGE_MAX_CHARS = 6500;
const CHUNK_CHAR_SIZE = 1000;
const CHUNK_CHAR_OVERLAP = 160;
const MAX_RETRIEVED_CHUNKS = 5;
const MAX_HISTORY_TURNS = 6;
const MAX_HISTORY_MSG_CHARS = 700;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old',
  'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use',
  'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know', 'want', 'been',
  'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long',
  'make', 'many', 'more', 'only', 'over', 'such', 'take', 'than', 'them', 'well', 'were',
  'what', 'which', 'their', 'about', 'would', 'there', 'could', 'other', 'into', 'also',
  'these', 'those', 'between', 'through', 'using', 'based', 'study', 'paper', 'article',
  'page', 'section', 'figure', 'table', 'explain', 'please', 'tell',
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'adalah', 'ini', 'itu',
  'atau', 'juga', 'oleh', 'akan', 'bisa', 'dapat', 'dalam', 'sebagai', 'tidak', 'ada',
  'apa', 'bagaimana', 'mengapa', 'kenapa', 'siapa', 'kapan', 'dimana', 'tolong', 'jelaskan',
  'maksud', 'tentang', 'halaman', 'bagian', 'sebutkan', 'tersebut', 'bahwa', 'karena'
]);

const expandLigature = (ch: string): string => {
  switch (ch) {
    case '\uFB00':
      return 'ff';
    case '\uFB01':
      return 'fi';
    case '\uFB02':
      return 'fl';
    case '\uFB03':
      return 'ffi';
    case '\uFB04':
      return 'ffl';
    case '\uFB05':
      return 'ft';
    case '\uFB06':
      return 'st';
    default:
      return ch;
  }
};

const isUnicodeLetter = (ch: string): boolean => /\p{L}/u.test(ch);
const isUnicodeAlphaNum = (ch: string): boolean => /[\p{L}\p{N}]/u.test(ch);

const normalizeTextWithMap = (
  rawText: string
): {
  normalizedText: string;
  normToRawStart: number[];
  normToRawEnd: number[];
} => {
  const normChars: string[] = [];
  const normToRawStart: number[] = [];
  const normToRawEnd: number[] = [];
  let lastWasSpace = true;

  let i = 0;
  while (i < rawText.length) {
    const ch = rawText[i];

    // Skip soft hyphen
    if (ch === '\u00AD') {
      i += 1;
      continue;
    }

    // Rejoin line-break hyphenated words: letter + '-' + spaces + letter
    if (ch === '-' && i > 0 && isUnicodeLetter(rawText[i - 1])) {
      let j = i + 1;
      while (j < rawText.length && rawText[j] === ' ') {
        j += 1;
      }
      if (j > i + 1 && j < rawText.length && isUnicodeLetter(rawText[j])) {
        i = j;
        continue;
      }
    }

    const expanded = expandLigature(ch).toLowerCase();
    for (let k = 0; k < expanded.length; k++) {
      const subCh = expanded[k];
      if (isUnicodeAlphaNum(subCh)) {
        normChars.push(subCh);
        normToRawStart.push(i);
        normToRawEnd.push(i + 1);
        lastWasSpace = false;
      } else if (!lastWasSpace && normChars.length > 0) {
        normChars.push(' ');
        normToRawStart.push(i);
        normToRawEnd.push(i + 1);
        lastWasSpace = true;
      }
    }

    i += 1;
  }

  while (normChars.length > 0 && normChars[normChars.length - 1] === ' ') {
    normChars.pop();
    normToRawStart.pop();
    normToRawEnd.pop();
  }

  return {
    normalizedText: normChars.join(''),
    normToRawStart,
    normToRawEnd,
  };
};

export const normalizePdfSnippet = (text: string): string => {
  const collapsed = String(text || '').replace(/[ \t\r\n\u00A0]+/g, ' ').trim();
  return normalizeTextWithMap(collapsed).normalizedText;
};

export const buildIndexedPdfPage = (pageNumber: number, rawItemsText: string): IndexedPdfPage => {
  const rawText = String(rawItemsText || '').replace(/[ \t\r\n\u00A0]+/g, ' ').trim();
  const { normalizedText, normToRawStart, normToRawEnd } = normalizeTextWithMap(rawText);
  return {
    pageNumber,
    rawText,
    normalizedText,
    normToRawStart,
    normToRawEnd,
  };
};

export const getOrIndexPdfPage = async (
  pdfDoc: any,
  cache: Map<number, IndexedPdfPage>,
  pageNumber: number
): Promise<IndexedPdfPage> => {
  const cached = cache.get(pageNumber);
  if (cached) return cached;

  if (!pdfDoc) {
    return buildIndexedPdfPage(pageNumber, '');
  }

  try {
    const page = await pdfDoc.getPage(pageNumber);
    const content = await page.getTextContent();
    const rawItemsText = Array.isArray(content?.items)
      ? content.items.map((it: any) => (typeof it?.str === 'string' ? it.str : '')).join(' ')
      : '';
    const indexed = buildIndexedPdfPage(pageNumber, rawItemsText);
    cache.set(pageNumber, indexed);
    return indexed;
  } catch {
    return buildIndexedPdfPage(pageNumber, '');
  }
};

export const ensureAllPagesIndexed = async (
  pdfDoc: any,
  cache: Map<number, IndexedPdfPage>,
  shouldAbort?: () => boolean
): Promise<void> => {
  if (!pdfDoc) return;
  const totalPages = Math.max(1, Number(pdfDoc.numPages || 1));

  for (let p = 1; p <= totalPages; p++) {
    if (shouldAbort?.()) return;
    if (!cache.has(p)) {
      await getOrIndexPdfPage(pdfDoc, cache, p);
      if (p % 4 === 0) {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
      }
    }
  }
};

const snapStartToWordBoundary = (text: string, startIndex: number): string => {
  if (startIndex <= 0) return text;
  let idx = startIndex;
  // Advance past partial word at left edge unless already at whitespace
  if (text[idx - 1] && !/\s/.test(text[idx - 1])) {
    const nextSpace = text.indexOf(' ', idx);
    if (nextSpace !== -1 && nextSpace - idx < 32) {
      idx = nextSpace + 1;
    }
  }
  return text.slice(idx).trimStart();
};

const snapEndToWordBoundary = (text: string, endIndex: number): string => {
  if (endIndex >= text.length) return text;
  let idx = endIndex;
  if (text[idx] && !/\s/.test(text[idx])) {
    const prevSpace = text.lastIndexOf(' ', idx);
    if (prevSpace !== -1 && idx - prevSpace < 32) {
      idx = prevSpace;
    }
  }
  return text.slice(0, idx).trimEnd();
};

/**
 * Tier 1 Static Prefix: Document Title + Total Pages + Pages 1(-2) Abstract/Opening
 * Placed consistently at the front of prompts so implicit prefix caching applies seamlessly.
 */
export const buildDocumentPreamble = async (
  pdfDoc: any,
  cache: Map<number, IndexedPdfPage>,
  docTitle?: string
): Promise<string> => {
  if (!pdfDoc) return '';
  const totalPages = Math.max(1, Number(pdfDoc.numPages || 1));

  const page1 = await getOrIndexPdfPage(pdfDoc, cache, 1);
  let openingText = page1.rawText;
  let pagesCoveredLabel = 'Page 1';

  if (totalPages >= 2 && openingText.length < 1200) {
    const page2 = await getOrIndexPdfPage(pdfDoc, cache, 2);
    if (page2.rawText) {
      openingText = `${openingText}\n[Page 2]: ${page2.rawText}`.trim();
      pagesCoveredLabel = 'Pages 1-2';
    }
  }

  const trimmedOpening =
    openingText.length > PREAMBLE_CHAR_LIMIT
      ? `${snapEndToWordBoundary(openingText, PREAMBLE_CHAR_LIMIT)}...`
      : openingText;

  return [
    `DOCUMENT TITLE: "${(docTitle || 'Scientific Document').trim()}"`,
    `TOTAL PAGES: ${totalPages}`,
    `DOCUMENT OPENING / ABSTRACT (${pagesCoveredLabel}):`,
    trimmedOpening || '(No readable text detected on opening pages)',
  ].join('\n');
};

const findNormalizedRange = (
  pageNorm: string,
  needleNorm: string
): { normStart: number; normEnd: number } | null => {
  if (!pageNorm || !needleNorm) return null;

  const exactIdx = pageNorm.indexOf(needleNorm);
  if (exactIdx !== -1) {
    return { normStart: exactIdx, normEnd: exactIdx + needleNorm.length };
  }

  // Fallback anchor matching (handles slight selection truncation across columns/symbols)
  const words = needleNorm.split(' ').filter((w) => w.length >= 2);
  if (words.length >= 3) {
    for (const winSize of [6, 5, 4, 3]) {
      if (words.length < winSize) continue;
      for (let i = 0; i <= words.length - winSize; i++) {
        const startAnchor = words.slice(i, i + winSize).join(' ');
        const startIdx = pageNorm.indexOf(startAnchor);
        if (startIdx !== -1) {
          let endIdx = startIdx + startAnchor.length;
          // Try extending to the tail anchor if possible
          if (words.length > i + winSize) {
            const tailWords = words.slice(Math.max(i + 1, words.length - winSize)).join(' ');
            const tailIdx = pageNorm.indexOf(tailWords, startIdx);
            if (tailIdx !== -1 && tailIdx - startIdx <= needleNorm.length * 1.6 + 200) {
              endIdx = tailIdx + tailWords.length;
            }
          }
          return { normStart: startIdx, normEnd: endIdx };
        }
      }
    }
  }

  // Last resort: longest significant token (>= 5 chars)
  const longestWord = [...words].sort((a, b) => b.length - a.length)[0];
  if (longestWord && longestWord.length >= 5) {
    const tokenIdx = pageNorm.indexOf(longestWord);
    if (tokenIdx !== -1) {
      return { normStart: tokenIdx, normEnd: tokenIdx + longestWord.length };
    }
  }

  return null;
};

/**
 * Extracts ~2,500 chars BEFORE and ~2,500 chars AFTER the highlighted passage,
 * seamlessly crossing into previous and next page boundaries when near top/bottom margins.
 */
export const extractCrossPageSurroundingWindow = async (
  pdfDoc: any,
  cache: Map<number, IndexedPdfPage>,
  currentPage: number,
  selectedText: string,
  docTitle?: string,
  beforeChars: number = DEFAULT_BEFORE_CHARS,
  afterChars: number = DEFAULT_AFTER_CHARS
): Promise<HighlightSurroundingContextResult> => {
  const preamble = await buildDocumentPreamble(pdfDoc, cache, docTitle);
  if (!pdfDoc) {
    return {
      preamble,
      surroundingContext: '',
      matchedOnPage: false,
      coveredPages: [currentPage],
    };
  }

  const totalPages = Math.max(1, Number(pdfDoc.numPages || 1));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const activeIndexed = await getOrIndexPdfPage(pdfDoc, cache, safePage);
  const normNeedle = normalizePdfSnippet(selectedText);
  const coveredPages = new Set<number>([safePage]);

  const matchRange = normNeedle ? findNormalizedRange(activeIndexed.normalizedText, normNeedle) : null;

  if (
    matchRange &&
    activeIndexed.normToRawStart.length > 0 &&
    matchRange.normStart < activeIndexed.normToRawStart.length &&
    matchRange.normEnd - 1 < activeIndexed.normToRawEnd.length
  ) {
    const rawStart = activeIndexed.normToRawStart[matchRange.normStart];
    const rawEnd = activeIndexed.normToRawEnd[Math.max(matchRange.normStart, matchRange.normEnd - 1)];

    // 1. Collect BEFORE window (up to beforeChars, bridging to previous pages if near top margin)
    const sliceBeforeStart = Math.max(0, rawStart - beforeChars);
    let currentBeforeText =
      sliceBeforeStart > 0
        ? snapStartToWordBoundary(activeIndexed.rawText.slice(0, rawStart), sliceBeforeStart)
        : activeIndexed.rawText.slice(0, rawStart).trim();

    let remainingBefore = beforeChars - currentBeforeText.length;
    const prevPageSegments: string[] = [];
    for (let p = safePage - 1; p >= Math.max(1, safePage - 2) && remainingBefore > 120; p--) {
      const prevPage = await getOrIndexPdfPage(pdfDoc, cache, p);
      if (!prevPage.rawText) continue;
      coveredPages.add(p);
      const takeStart = Math.max(0, prevPage.rawText.length - remainingBefore);
      const prevSlice =
        takeStart > 0
          ? snapStartToWordBoundary(prevPage.rawText, takeStart)
          : prevPage.rawText;
      if (prevSlice) {
        prevPageSegments.unshift(`[Page ${p} (continued onto Page ${p + 1})]:\n${prevSlice}`);
        remainingBefore -= prevSlice.length;
      }
    }

    // 2. Matched snippet in active raw text
    const matchedRawSnippet = activeIndexed.rawText.slice(rawStart, rawEnd).trim();

    // 3. Collect AFTER window (up to afterChars, bridging to next pages if near bottom margin)
    const sliceAfterEnd = Math.min(activeIndexed.rawText.length, rawEnd + afterChars);
    const afterRawSlice = activeIndexed.rawText.slice(rawEnd, sliceAfterEnd);
    const currentAfterText =
      sliceAfterEnd < activeIndexed.rawText.length
        ? snapEndToWordBoundary(afterRawSlice, afterRawSlice.length)
        : afterRawSlice.trim();

    let remainingAfter = afterChars - currentAfterText.length;
    const nextPageSegments: string[] = [];
    for (let p = safePage + 1; p <= Math.min(totalPages, safePage + 2) && remainingAfter > 120; p++) {
      const nextPage = await getOrIndexPdfPage(pdfDoc, cache, p);
      if (!nextPage.rawText) continue;
      coveredPages.add(p);
      const nextSlice =
        nextPage.rawText.length > remainingAfter
          ? snapEndToWordBoundary(nextPage.rawText, remainingAfter)
          : nextPage.rawText;
      if (nextSlice) {
        nextPageSegments.push(`[Page ${p} (continued from Page ${p - 1})]:\n${nextSlice}`);
        remainingAfter -= nextSlice.length;
      }
    }

    const activeSection = [
      `[Page ${safePage} — Immediate Surrounding Passage]:`,
      currentBeforeText ? `${currentBeforeText} ` : '',
      `<<HIGHLIGHTED PASSAGE: ${matchedRawSnippet || selectedText.trim()}>>`,
      currentAfterText ? ` ${currentAfterText}` : '',
    ]
      .join('')
      .trim();

    return {
      preamble,
      surroundingContext: [...prevPageSegments, activeSection, ...nextPageSegments].filter(Boolean).join('\n\n'),
      matchedOnPage: true,
      coveredPages: Array.from(coveredPages).sort((a, b) => a - b),
    };
  }

  // Fallback when exact quote wasn't matched on page (e.g., area/non-contiguous selection)
  const fallbackSegments: string[] = [];
  if (safePage > 1) {
    const prevPage = await getOrIndexPdfPage(pdfDoc, cache, safePage - 1);
    if (prevPage.rawText) {
      coveredPages.add(safePage - 1);
      const prevTailStart = Math.max(0, prevPage.rawText.length - 1200);
      const prevTail = prevTailStart > 0 ? snapStartToWordBoundary(prevPage.rawText, prevTailStart) : prevPage.rawText;
      fallbackSegments.push(`[Page ${safePage - 1} (trailing context)]:\n${prevTail}`);
    }
  }

  const activeText =
    activeIndexed.rawText.length > ACTIVE_PAGE_MAX_CHARS
      ? `${snapEndToWordBoundary(activeIndexed.rawText, ACTIVE_PAGE_MAX_CHARS)}...`
      : activeIndexed.rawText;
  fallbackSegments.push(`[Page ${safePage} (active page)]:\n${activeText || '(No readable text detected on this page)'}`);

  if (safePage < totalPages) {
    const nextPage = await getOrIndexPdfPage(pdfDoc, cache, safePage + 1);
    if (nextPage.rawText) {
      coveredPages.add(safePage + 1);
      const nextHead =
        nextPage.rawText.length > 1200
          ? snapEndToWordBoundary(nextPage.rawText, 1200)
          : nextPage.rawText;
      fallbackSegments.push(`[Page ${safePage + 1} (leading context)]:\n${nextHead}`);
    }
  }

  return {
    preamble,
    surroundingContext: fallbackSegments.join('\n\n'),
    matchedOnPage: false,
    coveredPages: Array.from(coveredPages).sort((a, b) => a - b),
  };
};

const tokenizeForBm25 = (text: string): string[] => {
  const matches = normalizePdfSnippet(text).match(/[\p{L}\p{N}]{2,}/gu) || [];
  return matches.filter((tok) => !STOPWORDS.has(tok));
};

interface DocumentChunk {
  pageNumber: number;
  chunkIndexOnPage: number;
  text: string;
  tokens: string[];
  tf: Map<string, number>;
}

const chunkPageText = (page: IndexedPdfPage): DocumentChunk[] => {
  const raw = page.rawText;
  if (!raw) return [];

  const chunks: DocumentChunk[] = [];
  let start = 0;
  let chunkIdx = 0;

  while (start < raw.length) {
    const hardEnd = Math.min(raw.length, start + CHUNK_CHAR_SIZE);
    const slice =
      hardEnd < raw.length
        ? snapEndToWordBoundary(raw.slice(start, hardEnd), hardEnd - start)
        : raw.slice(start).trim();

    if (slice) {
      const tokens = tokenizeForBm25(slice);
      const tf = new Map<string, number>();
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) || 0) + 1);
      }
      chunks.push({
        pageNumber: page.pageNumber,
        chunkIndexOnPage: chunkIdx,
        text: slice,
        tokens,
        tf,
      });
      chunkIdx += 1;
    }

    if (hardEnd >= raw.length) break;
    const step = Math.max(200, CHUNK_CHAR_SIZE - CHUNK_CHAR_OVERLAP);
    const nextStartRaw = start + step;
    const snapped = snapStartToWordBoundary(raw, nextStartRaw);
    const actualOffset = raw.length - snapped.length;
    start = actualOffset > start ? actualOffset : nextStartRaw;
  }

  return chunks;
};

export const formatConversationHistory = (
  history: PdfChatHistoryTurn[] = []
): string => {
  const recent = history
    .filter((m) => m && m.text && m.text.trim().length > 0)
    .slice(-MAX_HISTORY_TURNS);

  if (recent.length === 0) return '';

  return recent
    .map((turn) => {
      const clean = turn.text.trim();
      const clipped =
        clean.length > MAX_HISTORY_MSG_CHARS
          ? `${clean.slice(0, MAX_HISTORY_MSG_CHARS)}...`
          : clean;
      const role = turn.sender === 'user' ? 'User' : 'Assistant';
      return `${role}: ${clipped}`;
    })
    .join('\n\n');
};

/**
 * Hybrid 3-Tier Context Builder for AI Copilot & Non-Highlight Custom Questions:
 * - Short/medium docs (<= 28K chars): passes full ordered [Page X] text with active-page anchor.
 * - Long docs (> 28K chars): combines Static Preamble + Active Page (+/- neighbor if sparse)
 *   + Client-Side BM25 Top-K cross-page semantic excerpts + Sliding Chat Memory.
 */
export const buildCopilotHybridContext = async (
  pdfDoc: any,
  cache: Map<number, IndexedPdfPage>,
  currentPage: number,
  question: string,
  docTitle?: string,
  chatHistory: PdfChatHistoryTurn[] = []
): Promise<CopilotHybridContextResult> => {
  const preamble = await buildDocumentPreamble(pdfDoc, cache, docTitle);
  const conversationHistory = formatConversationHistory(chatHistory);

  if (!pdfDoc) {
    return {
      preamble,
      documentContext: '',
      conversationHistory,
      strategy: 'full_document',
      activePageText: '',
    };
  }

  await ensureAllPagesIndexed(pdfDoc, cache);

  const totalPages = Math.max(1, Number(pdfDoc.numPages || 1));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const activePageEntry = await getOrIndexPdfPage(pdfDoc, cache, safePage);

  let totalDocChars = 0;
  const allPages: IndexedPdfPage[] = [];
  for (let p = 1; p <= totalPages; p++) {
    const entry = await getOrIndexPdfPage(pdfDoc, cache, p);
    allPages.push(entry);
    totalDocChars += entry.rawText.length;
  }

  // Case 1: Full-Document Fidelity for short & standard academic papers (<= 28K chars)
  if (totalDocChars > 0 && totalDocChars <= FULL_DOCUMENT_CHAR_THRESHOLD) {
    const fullPagesBlock = allPages
      .filter((p) => p.rawText.length > 0)
      .map((p) =>
        p.pageNumber === safePage
          ? `[Page ${p.pageNumber} — CURRENTLY VIEWED BY USER]:\n${p.rawText}`
          : `[Page ${p.pageNumber}]:\n${p.rawText}`
      )
      .join('\n\n');

    return {
      preamble,
      documentContext: fullPagesBlock,
      conversationHistory,
      strategy: 'full_document',
      activePageText: activePageEntry.rawText,
    };
  }

  // Case 2: Hybrid 3-Tier BM25 Retrieval for long documents (> 28K chars)
  const localSections: string[] = [];
  if (activePageEntry.rawText.length < 900 && safePage > 1) {
    const prev = await getOrIndexPdfPage(pdfDoc, cache, safePage - 1);
    if (prev.rawText) {
      const tail = prev.rawText.length > 1000 ? snapStartToWordBoundary(prev.rawText, prev.rawText.length - 1000) : prev.rawText;
      localSections.push(`[Page ${safePage - 1} (context before active page)]:\n${tail}`);
    }
  }

  const clippedActive =
    activePageEntry.rawText.length > ACTIVE_PAGE_MAX_CHARS
      ? `${snapEndToWordBoundary(activePageEntry.rawText, ACTIVE_PAGE_MAX_CHARS)}...`
      : activePageEntry.rawText;
  localSections.push(
    `[Page ${safePage} — CURRENTLY VIEWED BY USER]:\n${clippedActive || '(No readable text detected on active page)'}`
  );

  if (activePageEntry.rawText.length < 900 && safePage < totalPages) {
    const next = await getOrIndexPdfPage(pdfDoc, cache, safePage + 1);
    if (next.rawText) {
      const head = next.rawText.length > 1000 ? snapEndToWordBoundary(next.rawText, 1000) : next.rawText;
      localSections.push(`[Page ${safePage + 1} (context after active page)]:\n${head}`);
    }
  }

  // Build BM25 corpus across non-active pages (plus active page chunks if active page was clipped)
  const activeWasClipped = activePageEntry.rawText.length > ACTIVE_PAGE_MAX_CHARS;
  const candidateChunks: DocumentChunk[] = [];
  for (const p of allPages) {
    if (p.pageNumber === safePage && !activeWasClipped) continue;
    candidateChunks.push(...chunkPageText(p));
  }

  // Augment short/follow-up queries with recent user utterances so follow-ups still anchor BM25
  const recentUserTurns = chatHistory
    .filter((t) => t.sender === 'user')
    .slice(-2)
    .map((t) => t.text)
    .join(' ');
  const queryText = tokenizeForBm25(question).length < 3 ? `${question} ${recentUserTurns}` : question;
  const queryTokens = Array.from(new Set(tokenizeForBm25(queryText)));

  const selectedChunks: DocumentChunk[] = [];
  if (candidateChunks.length > 0 && queryTokens.length > 0) {
    const N = candidateChunks.length;
    const avgDl =
      candidateChunks.reduce((sum, ch) => sum + ch.tokens.length, 0) / Math.max(1, N);

    const df = new Map<string, number>();
    for (const qTok of queryTokens) {
      let count = 0;
      for (const ch of candidateChunks) {
        if ((ch.tf.get(qTok) || 0) > 0) count += 1;
      }
      df.set(qTok, count);
    }

    const k1 = 1.5;
    const b = 0.75;
    const scored = candidateChunks
      .map((chunk) => {
        let score = 0;
        const dl = Math.max(1, chunk.tokens.length);
        for (const qTok of queryTokens) {
          const termFreq = chunk.tf.get(qTok) || 0;
          if (termFreq === 0) continue;
          const docFreq = df.get(qTok) || 0;
          const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
          const normTf = (termFreq * (k1 + 1)) / (termFreq + k1 * (1 - b + (b * dl) / Math.max(1, avgDl)));
          score += idf * normTf;
        }
        return { chunk, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, bScore) => bScore.score - a.score);

    // Pick diverse top chunks (at most 2 chunks per page so evidence spans the document)
    const perPageCount = new Map<number, number>();
    for (const item of scored) {
      if (selectedChunks.length >= MAX_RETRIEVED_CHUNKS) break;
      const pCount = perPageCount.get(item.chunk.pageNumber) || 0;
      if (pCount >= 2) continue;
      selectedChunks.push(item.chunk);
      perPageCount.set(item.chunk.pageNumber, pCount + 1);
    }

    selectedChunks.sort((a, bChunk) =>
      a.pageNumber !== bChunk.pageNumber
        ? a.pageNumber - bChunk.pageNumber
        : a.chunkIndexOnPage - bChunk.chunkIndexOnPage
    );
  }

  const retrievedSection =
    selectedChunks.length > 0
      ? [
          'MOST RELEVANT EXCERPTS ACROSS OTHER DOCUMENT PAGES:',
          ...selectedChunks.map((ch) => `[Page ${ch.pageNumber}]: ${ch.text}`),
        ].join('\n\n')
      : '';

  return {
    preamble,
    documentContext: [localSections.join('\n\n'), retrievedSection].filter(Boolean).join('\n\n'),
    conversationHistory,
    strategy: 'hybrid_bm25',
    activePageText: activePageEntry.rawText,
  };
};
