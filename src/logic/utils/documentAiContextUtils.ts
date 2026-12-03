import { LibraryItem } from '@logic/types';
import { formatConversationHistory, PdfChatHistoryTurn } from '../../modules/pdf-reader/utils/pdfAiContextUtils';

export interface DocumentContextSourceResult {
  fullText: string;
  contextMode: 'extracted_full' | 'metadata_only';
  metadataBlock: string;
}

export interface DocumentHybridContextResult {
  preamble: string;
  documentContext: string;
  conversationHistory: string;
  strategy: 'full_document' | 'hybrid_bm25' | 'metadata_only';
  contextMode: 'extracted_full' | 'metadata_only';
}

const FULL_DOCUMENT_CHAR_THRESHOLD = 28000;
const PREAMBLE_CHAR_LIMIT = 1800;
const CHUNK_CHAR_SIZE = 1000;
const CHUNK_CHAR_OVERLAP = 160;
const MAX_RETRIEVED_CHUNKS = 5;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was',
  'one', 'our', 'out', 'day', 'get', 'has', 'him', 'his', 'how', 'man', 'new', 'now', 'old',
  'see', 'two', 'way', 'who', 'boy', 'did', 'its', 'let', 'put', 'say', 'she', 'too', 'use',
  'that', 'with', 'have', 'this', 'will', 'your', 'from', 'they', 'know', 'want', 'been',
  'good', 'much', 'some', 'time', 'very', 'when', 'come', 'here', 'just', 'like', 'long',
  'make', 'many', 'more', 'only', 'over', 'such', 'take', 'than', 'them', 'well', 'were',
  'what', 'which', 'their', 'about', 'would', 'there', 'could', 'other', 'into', 'also',
  'these', 'those', 'between', 'through', 'using', 'based', 'study', 'paper', 'article',
  'section', 'figure', 'table', 'explain', 'please', 'tell',
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'pada', 'adalah', 'ini', 'itu',
  'atau', 'juga', 'oleh', 'akan', 'bisa', 'dapat', 'dalam', 'sebagai', 'tidak', 'ada',
  'apa', 'bagaimana', 'mengapa', 'kenapa', 'siapa', 'kapan', 'dimana', 'tolong', 'jelaskan',
  'maksud', 'tentang', 'bagian', 'sebutkan', 'tersebut', 'bahwa', 'karena'
]);

const tokenizeText = (text: string): string[] => {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !STOPWORDS.has(tok));
};

const stripHtmlTags = (input?: string): string => {
  if (!input) return '';
  return String(input)
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .trim();
};

export const buildLibraryMetadataContextBlock = (item: LibraryItem): string => {
  const lines: string[] = [];
  if (item.title) lines.push(`Title: ${item.title}`);
  if (Array.isArray(item.authors) && item.authors.length > 0) {
    lines.push(`Authors: ${item.authors.join(', ')}`);
  }
  const metaParts: string[] = [];
  if (item.year) metaParts.push(`Year: ${item.year}`);
  if (item.type) metaParts.push(`Type: ${item.type}`);
  if (item.category) metaParts.push(`Category: ${item.category}`);
  if (item.topic) metaParts.push(`Topic: ${item.topic}`);
  if (item.subTopic) metaParts.push(`Sub-Topic: ${item.subTopic}`);
  if (item.source) metaParts.push(`Source: ${item.source}`);
  if (item.format) metaParts.push(`Format: ${item.format}`);
  if (metaParts.length > 0) lines.push(`Classification: ${metaParts.join(' | ')}`);

  if (item.journalName || item.pubInfo?.journal) {
    lines.push(`Venue/Journal: ${item.journalName || item.pubInfo?.journal}`);
  }
  if (item.publisher) lines.push(`Publisher: ${item.publisher}`);
  if (item.doi || item.identifiers?.doi) {
    lines.push(`DOI: ${item.doi || item.identifiers?.doi}`);
  }
  const keywords = item.tags?.keywords || [];
  if (Array.isArray(keywords) && keywords.length > 0) {
    lines.push(`Keywords: ${keywords.join(', ')}`);
  }

  const cleanAbstract = stripHtmlTags(item.abstract);
  if (cleanAbstract) lines.push(`Abstract:\n${cleanAbstract}`);

  const cleanSummary = stripHtmlTags(item.summary);
  if (cleanSummary) lines.push(`Brief Summary:\n${cleanSummary}`);

  const cleanMainInfo = stripHtmlTags(item.mainInfo);
  if (cleanMainInfo) lines.push(`Key Overview / Takeaways:\n${cleanMainInfo}`);

  const cleanMethod = stripHtmlTags(item.researchMethodology);
  if (cleanMethod) lines.push(`Research Methodology:\n${cleanMethod}`);

  return lines.join('\n\n');
};

interface TextChunk {
  index: number;
  text: string;
  tokens: string[];
  tf: Map<string, number>;
}

const chunkDocumentText = (fullText: string): TextChunk[] => {
  const chunks: TextChunk[] = [];
  if (!fullText || !fullText.trim()) return chunks;

  let start = 0;
  let idx = 0;
  while (start < fullText.length) {
    const rawEnd = Math.min(fullText.length, start + CHUNK_CHAR_SIZE);
    let end = rawEnd;
    if (rawEnd < fullText.length) {
      const spaceIdx = fullText.lastIndexOf(' ', rawEnd);
      if (spaceIdx > start + Math.floor(CHUNK_CHAR_SIZE * 0.5)) {
        end = spaceIdx;
      }
    }

    const slice = fullText.slice(start, end).trim();
    if (slice) {
      const tokens = tokenizeText(slice);
      const tf = new Map<string, number>();
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) || 0) + 1);
      }
      chunks.push({ index: idx, text: slice, tokens, tf });
      idx += 1;
    }

    if (end >= fullText.length) break;
    const nextStart = Math.max(start + 1, end - CHUNK_CHAR_OVERLAP);
    const forwardSpace = fullText.indexOf(' ', nextStart);
    start = forwardSpace !== -1 && forwardSpace < end ? forwardSpace + 1 : nextStart;
  }

  return chunks;
};

/**
 * Shared Hybrid 3-Tier Context Engine for Extracted Text & Metadata Fallback
 * (mirrors pdfAiContextUtils prefix-caching preamble + BM25 Top-K + Sliding History)
 */
export const buildDocumentTextHybridContext = (
  item: LibraryItem,
  fullText: string,
  question: string,
  chatHistory: PdfChatHistoryTurn[] = []
): DocumentHybridContextResult => {
  const metadataBlock = buildLibraryMetadataContextBlock(item);
  const conversationHistory = formatConversationHistory(chatHistory);
  const trimmedFull = String(fullText || '').trim();

  if (!trimmedFull) {
    return {
      preamble: [
        `DOCUMENT TITLE: "${item.title || 'Untitled Collection'}"`,
        'CONTEXT SCOPE: Metadata, Abstract & Brief Summary Only (Full document text not yet extracted)',
      ].join('\n'),
      documentContext: metadataBlock || `Title: ${item.title || 'Untitled Collection'}`,
      conversationHistory,
      strategy: 'metadata_only',
      contextMode: 'metadata_only',
    };
  }

  const openingSlice = trimmedFull.slice(0, PREAMBLE_CHAR_LIMIT);
  const preamble = [
    `DOCUMENT TITLE: "${item.title || 'Untitled Collection'}"`,
    `DOCUMENT SOURCE: ${item.source || 'LIBRARY'} | FORMAT: ${item.format || 'TEXT'}`,
    `OPENING CONTEXT / ABSTRACT FRAMING:\n${openingSlice}${trimmedFull.length > PREAMBLE_CHAR_LIMIT ? '...' : ''}`,
  ].join('\n');

  // Case 1: Short/medium document (<= 28K chars) -> Full fidelity
  if (trimmedFull.length <= FULL_DOCUMENT_CHAR_THRESHOLD) {
    const contextParts = [
      metadataBlock ? `DOCUMENT METADATA & SUMMARY:\n${metadataBlock}` : '',
      `FULL EXTRACTED CONTENT:\n${trimmedFull}`,
    ].filter(Boolean);

    return {
      preamble,
      documentContext: contextParts.join('\n\n'),
      conversationHistory,
      strategy: 'full_document',
      contextMode: 'extracted_full',
    };
  }

  // Case 2: Long document (> 28K chars) -> Hybrid Preamble + BM25 Top-K Chunks + Metadata
  const chunks = chunkDocumentText(trimmedFull);
  const recentUserTurns = chatHistory
    .filter((t) => t.sender === 'user')
    .slice(-2)
    .map((t) => t.text)
    .join(' ');
  const queryText = tokenizeText(question).length < 3 ? `${question} ${recentUserTurns}` : question;
  const queryTokens = Array.from(new Set(tokenizeText(queryText)));

  const selectedChunks: TextChunk[] = [];
  if (chunks.length > 0 && queryTokens.length > 0) {
    const N = chunks.length;
    const avgDl = chunks.reduce((sum, c) => sum + c.tokens.length, 0) / Math.max(1, N);

    const df = new Map<string, number>();
    for (const qTok of queryTokens) {
      let count = 0;
      for (const ch of chunks) {
        if ((ch.tf.get(qTok) || 0) > 0) count += 1;
      }
      df.set(qTok, count);
    }

    const k1 = 1.5;
    const b = 0.75;
    const scored = chunks
      .map((chunk) => {
        let score = 0;
        const dl = Math.max(1, chunk.tokens.length);
        for (const qTok of queryTokens) {
          const tf = chunk.tf.get(qTok) || 0;
          if (tf === 0) continue;
          const docFreq = df.get(qTok) || 0;
          const idf = Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5));
          const normTf = (tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * dl) / Math.max(1, avgDl)));
          score += idf * normTf;
        }
        return { chunk, score };
      })
      .filter((entry) => entry.score > 0)
      .sort((a, bScore) => bScore.score - a.score);

    for (const entry of scored) {
      if (selectedChunks.length >= MAX_RETRIEVED_CHUNKS) break;
      selectedChunks.push(entry.chunk);
    }
    selectedChunks.sort((a, bChunk) => a.index - bChunk.index);
  }

  // Always fallback to top leading chunks if query was completely generic (e.g. "summarize everything")
  if (selectedChunks.length === 0 && chunks.length > 0) {
    selectedChunks.push(...chunks.slice(0, Math.min(3, chunks.length)));
  }

  const retrievedText = selectedChunks
    .map((ch) => `[Excerpt #${ch.index + 1}]:\n${ch.text}`)
    .join('\n\n');

  const docParts = [
    metadataBlock ? `DOCUMENT METADATA & SUMMARY:\n${metadataBlock}` : '',
    retrievedText ? `MOST RELEVANT EXCERPTS FROM EXTRACTED DOCUMENT:\n${retrievedText}` : '',
  ].filter(Boolean);

  return {
    preamble,
    documentContext: docParts.join('\n\n'),
    conversationHistory,
    strategy: 'hybrid_bm25',
    contextMode: 'extracted_full',
  };
};
