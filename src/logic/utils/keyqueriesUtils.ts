export const KEYQUERIES_MAX_CHARS = 400;

export interface KeyqueryDedupContext {
  title?: string;
  authors?: string[];
  year?: string;
  topic?: string;
  subTopic?: string;
  publisher?: string;
  journalName?: string;
  category?: string;
  doi?: string;
  issn?: string;
  isbn?: string;
  pmid?: string;
  arxivId?: string;
  bibcode?: string;
  keywords?: string[];
  labels?: string[];
}

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'into',
  'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'via', 'was',
  'were', 'which', 'with', 'using', 'based', 'study', 'studies', 'research',
  'paper', 'article', 'analysis', 'effect', 'effects', 'role', 'impact',
  'dan', 'yang', 'untuk', 'pada', 'dari', 'dalam', 'dengan', 'oleh', 'ke',
  'di', 'adalah', 'sebagai', 'terhadap', 'melalui', 'studi', 'penelitian',
]);

const tokenizeWords = (text: string): string[] => {
  return String(text || '')
    .toLowerCase()
    .replace(/&amp;|&quot;|&lt;|&gt;|&#39;/gi, ' ')
    .split(/[^a-z0-9\u00C0-\u024F-]+/i)
    .map((w) => w.replace(/^-+|-+$/g, '').trim())
    .filter((w) => w.length >= 2);
};

const collectExistingWordSet = (ctx: KeyqueryDedupContext): Set<string> => {
  const existingWords = new Set<string>();
  const rawSources: string[] = [
    ctx.title || '',
    ...(Array.isArray(ctx.authors) ? ctx.authors : []),
    ctx.year || '',
    ctx.topic || '',
    ctx.subTopic || '',
    ctx.publisher || '',
    ctx.journalName || '',
    ctx.category || '',
    ctx.doi || '',
    ctx.issn || '',
    ctx.isbn || '',
    ctx.pmid || '',
    ctx.arxivId || '',
    ctx.bibcode || '',
    ...(Array.isArray(ctx.keywords) ? ctx.keywords : []),
    ...(Array.isArray(ctx.labels) ? ctx.labels : []),
  ];

  for (const src of rawSources) {
    for (const word of tokenizeWords(src)) {
      existingWords.add(word);
    }
  }
  return existingWords;
};

/**
 * Normalizes AI-generated keyqueries, removes every word/term already present in
 * searchable metadata (title, authors, keywords, labels, topic, etc.) or repeated
 * across terms, and strictly enforces a 400-character total length cap.
 */
export const sanitizeAndDeduplicateKeyqueries = (
  rawKeyqueries: unknown,
  context: KeyqueryDedupContext = {},
  maxChars: number = KEYQUERIES_MAX_CHARS
): string[] => {
  const rawList: string[] = Array.isArray(rawKeyqueries)
    ? rawKeyqueries.map((v) => String(v ?? '').trim()).filter(Boolean)
    : typeof rawKeyqueries === 'string'
      ? rawKeyqueries
          .split(/[,;\n]+/)
          .map((v) => v.trim())
          .filter(Boolean)
      : [];

  if (rawList.length === 0) return [];

  const blockedWords = collectExistingWordSet(context);
  const seenOutputWords = new Set<string>();
  const result: string[] = [];
  let currentJoinedLength = 0;

  for (const rawEntry of rawList) {
    const words = tokenizeWords(rawEntry);
    const uniqueWordsForEntry: string[] = [];

    for (const word of words) {
      if (STOPWORDS.has(word)) continue;
      if (blockedWords.has(word)) continue;
      if (seenOutputWords.has(word)) continue;
      seenOutputWords.add(word);
      uniqueWordsForEntry.push(word);
    }

    if (uniqueWordsForEntry.length === 0) continue;

    const cleanTerm = uniqueWordsForEntry.join(' ');
    const separatorLen = result.length > 0 ? 1 : 0;
    if (currentJoinedLength + separatorLen + cleanTerm.length > maxChars) {
      // Try fitting as many whole words from this entry as remain within maxChars
      const partialWords: string[] = [];
      let runningLen = currentJoinedLength + separatorLen;
      for (const word of uniqueWordsForEntry) {
        const wordSep = partialWords.length > 0 ? 1 : 0;
        if (runningLen + wordSep + word.length > maxChars) break;
        partialWords.push(word);
        runningLen += wordSep + word.length;
      }
      if (partialWords.length > 0) {
        result.push(partialWords.join(' '));
      }
      break;
    }

    result.push(cleanTerm);
    currentJoinedLength += separatorLen + cleanTerm.length;
  }

  return result;
};
