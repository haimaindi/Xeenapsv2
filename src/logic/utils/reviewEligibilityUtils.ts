import { LibraryItem, LibraryStudyCard, ReviewPdfEligibility } from '@logic/types';

export const isGoogleDriveFileUrl = (url?: string): boolean => {
  const clean = String(url || '').trim().toLowerCase();
  if (!clean) return false;
  if (clean.includes('docs.google.com/')) return false;
  return (
    clean.includes('drive.google.com/file/') ||
    clean.includes('drive.google.com/open?id=') ||
    clean.includes('drive.google.com/uc?')
  );
};

/**
 * Enforces user rule:
 * Only Uploaded PDFs and public Google Drive PDF links (with extracted full text)
 * are eligible as full-text Library sources for Literature Review.
 */
export const getReviewPdfEligibility = (item?: Partial<LibraryItem> | null): ReviewPdfEligibility | null => {
  if (!item) return null;
  const hasExtractedText = Boolean(String(item.extractedJsonId || '').trim());
  if (!hasExtractedText) return null;

  const fmt = String(item.format || '').trim().toUpperCase();
  const source = String(item.source || '').trim().toUpperCase();
  const fileIdLower = String(item.fileId || '').trim().toLowerCase();
  const urlLower = String(item.url || '').trim().toLowerCase();

  if (urlLower.includes('docs.google.com/')) return null;

  const explicitlyNonPdfFormat = fmt !== '' && fmt !== 'PDF' && fmt !== 'URL';
  if (explicitlyNonPdfFormat) return null;

  const isGDrive = isGoogleDriveFileUrl(item.url);
  if (isGDrive) {
    if (fmt === 'PDF' || fmt === 'URL' || fmt === '') {
      return 'gdrive_pdf';
    }
    return null;
  }

  const isUploadPdf =
    (source === 'FILE' || Boolean(fileIdLower)) &&
    (fmt === 'PDF' || fileIdLower.endsWith('.pdf'));

  if (isUploadPdf) {
    return 'upload_pdf';
  }

  return null;
};

export const isLibraryItemReviewPdfEligible = (item?: Partial<LibraryItem> | null): boolean => {
  return getReviewPdfEligibility(item) !== null;
};

/**
 * Zero-AI deterministic cleaner for extracted PDF full text.
 * Preserves [PAGE N] markers and body sentences verbatim while removing
 * trailing References/Bibliography sections and repeated running headers/footers.
 */
export const cleanAcademicTextDeterministic = (
  rawText: string
): { cleanedText: string; detachedReferencesChars: number } => {
  if (!rawText || !rawText.trim()) {
    return { cleanedText: '', detachedReferencesChars: 0 };
  }

  let normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/([A-Za-z])-\n([a-z])/g, '$1$2');

  // Remove repeated short lines appearing across >=4 pages (running headers/footers)
  const lines = normalized.split('\n');
  const lineFreq = new Map<string, number>();
  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed.length >= 8 &&
      trimmed.length <= 120 &&
      !/^\[PAGE\s+\d+\]$/i.test(trimmed)
    ) {
      lineFreq.set(trimmed, (lineFreq.get(trimmed) || 0) + 1);
    }
  }

  const repeatedBoilerplate = new Set<string>();
  lineFreq.forEach((count, text) => {
    if (count >= 4) {
      repeatedBoilerplate.add(text);
    }
  });

  if (repeatedBoilerplate.size > 0) {
    normalized = lines
      .filter((line) => !repeatedBoilerplate.has(line.trim()))
      .join('\n');
  }

  // Detach trailing References / Bibliography only in the second half of the paper
  const halfIndex = Math.floor(normalized.length * 0.5);
  const tailSlice = normalized.slice(halfIndex);
  const refHeadingRegex =
    /(?:^|\n)\s*(?:\d+(?:\.\d+)?\.?\s+)?(?:REFERENCES|BIBLIOGRAPHY|WORKS CITED|LITERATURE CITED|REFERENCE LIST|DAFTAR PUSTAKA)\s*(?:\n|$)/i;
  const match = tailSlice.match(refHeadingRegex);

  let detachedReferencesChars = 0;
  if (match && typeof match.index === 'number') {
    const cutIdx = halfIndex + match.index;
    const removedPart = normalized.slice(cutIdx);
    // Safety guard: ensure we don't accidentally strip appendices if references look tiny,
    // still trim the bibliography tail cleanly.
    if (removedPart.length > 200) {
      detachedReferencesChars = removedPart.length;
      normalized = normalized.slice(0, cutIdx).trim();
    }
  }

  normalized = normalized.replace(/\n{3,}/g, '\n\n').trim();
  return { cleanedText: normalized, detachedReferencesChars };
};

const normalizeMatchText = (text: string): string => {
  return String(text || '')
    .toLowerCase()
    .replace(/\[page\s+\d+\]/gi, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const extractPageSectionFromText = (sourceText: string, pageNumber?: number | null): string => {
  if (!sourceText || !pageNumber || pageNumber < 1) return '';
  const marker = `[PAGE ${pageNumber}]`;
  const idx = sourceText.indexOf(marker);
  if (idx === -1) return '';
  const nextMarker = `[PAGE ${pageNumber + 1}]`;
  const nextIdx = sourceText.indexOf(nextMarker, idx + marker.length);
  if (nextIdx !== -1) {
    return sourceText.slice(idx, nextIdx);
  }
  return sourceText.slice(idx, idx + 8000);
};

/**
 * Programmatically checks whether an AI-extracted quote actually appears in the raw S3 text.
 */
export const verifyEvidenceQuoteInText = (
  quote: string,
  pageNumber: number | null | undefined,
  sourceText: string
): boolean => {
  const normQuote = normalizeMatchText(quote);
  if (!normQuote || normQuote.length < 12 || !sourceText) return false;

  const checkAgainst = (haystackRaw: string): boolean => {
    const normHaystack = normalizeMatchText(haystackRaw);
    if (!normHaystack) return false;
    if (normHaystack.includes(normQuote)) return true;

    const words = normQuote.split(' ').filter(Boolean);
    if (words.length < 5) return false;

    const windowSize = Math.min(5, words.length);
    let hits = 0;
    let totalWindows = 0;
    for (let i = 0; i <= words.length - windowSize; i++) {
      const gram = words.slice(i, i + windowSize).join(' ');
      totalWindows++;
      if (normHaystack.includes(gram)) hits++;
    }
    return totalWindows > 0 && hits / totalWindows >= 0.65;
  };

  const pageSlice = extractPageSectionFromText(sourceText, pageNumber);
  if (pageSlice && checkAgainst(pageSlice)) {
    return true;
  }
  return checkAgainst(sourceText);
};

export const buildStudyCardCompactSummary = (
  card: Partial<LibraryStudyCard>,
  meta: { title: string; authors?: string[]; year?: string }
): string => {
  const firstAuthor = meta.authors?.[0] || 'Unknown';
  const authorLabel =
    meta.authors && meta.authors.length > 1 ? `${firstAuthor} et al.` : firstAuthor;
  const citationHead = `${authorLabel} (${meta.year || 'n.d.'})`;
  const findingsText = Array.isArray(card.keyFindings)
    ? card.keyFindings.slice(0, 3).join('; ')
    : '';

  return [
    `${citationHead} - "${meta.title}"`,
    card.studyDesign ? `Design: ${card.studyDesign}` : '',
    card.methodology ? `Method: ${card.methodology}` : '',
    card.sampleScope ? `Sample: ${card.sampleScope}` : '',
    card.contextCountry ? `Context: ${card.contextCountry}` : '',
    findingsText ? `Findings: ${findingsText}` : '',
    card.limitations && card.limitations.length > 0
      ? `Limitations: ${card.limitations.slice(0, 2).join('; ')}`
      : '',
  ]
    .filter(Boolean)
    .join(' | ');
};
