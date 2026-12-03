import { ReviewPrismaStats, ReviewScreeningItem } from '@logic/types';

export interface ParsedCitationCandidate {
  title: string;
  authors: string[];
  year: string;
  journalName: string;
  doi: string;
  pmid: string;
  arxivId: string;
  url: string;
  abstract: string;
  keywords: string[];
  entryType?: string;
  publisher?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  issn?: string;
  isbn?: string;
}

const cleanDoi = (raw?: string): string => {
  return String(raw || '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
};

const extractYear = (raw?: string): string => {
  const match = String(raw || '').match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : String(raw || '').trim().slice(0, 8);
};

const isIssnLike = (val: string): boolean => /^\d{4}-\d{3}[\dXx]$/.test(val.trim());

export const parseRisContent = (content: string): ParsedCitationCandidate[] => {
  const lines = String(content || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const records: ParsedCitationCandidate[] = [];
  let current: (ParsedCitationCandidate & { _sp?: string; _ep?: string }) | null = null;
  let lastTag = '';

  const startNew = (entryType = ''): ParsedCitationCandidate & { _sp?: string; _ep?: string } => ({
    title: '',
    authors: [],
    year: '',
    journalName: '',
    doi: '',
    pmid: '',
    arxivId: '',
    url: '',
    abstract: '',
    keywords: [],
    entryType,
    publisher: '',
    volume: '',
    issue: '',
    pages: '',
    issn: '',
    isbn: '',
    _sp: '',
    _ep: '',
  });

  const finalizeRecord = (rec: ParsedCitationCandidate & { _sp?: string; _ep?: string }) => {
    const sp = (rec._sp || '').trim();
    const ep = (rec._ep || '').trim();
    if (!rec.pages && (sp || ep)) {
      rec.pages = sp && ep && sp !== ep ? `${sp}-${ep}` : sp || ep;
    }
    const { _sp, _ep, ...cleanRecord } = rec;
    if (cleanRecord.title.trim()) {
      records.push(cleanRecord);
    }
  };

  for (const line of lines) {
    const tagMatch = line.match(/^([A-Z0-9]{2})\s*-\s*(.*)$/);
    if (tagMatch) {
      const tag = tagMatch[1];
      const val = tagMatch[2].trim();
      lastTag = tag;

      if (tag === 'TY') {
        if (current) finalizeRecord(current);
        current = startNew(val);
        continue;
      }
      if (!current) current = startNew();

      if (tag === 'ER') {
        finalizeRecord(current);
        current = null;
        lastTag = '';
        continue;
      }

      if ((tag === 'TI' || tag === 'T1') && !current.title) {
        current.title = val;
      } else if (tag === 'AU' || tag === 'A1' || tag === 'A2') {
        if (val) current.authors.push(val);
      } else if (tag === 'PY' || tag === 'Y1') {
        if (!current.year) current.year = extractYear(val);
      } else if (tag === 'JO' || tag === 'JF' || tag === 'T2' || tag === 'JA') {
        if (!current.journalName) current.journalName = val;
      } else if (tag === 'PB') {
        if (!current.publisher) current.publisher = val;
      } else if (tag === 'VL') {
        if (!current.volume) current.volume = val;
      } else if (tag === 'IS') {
        if (!current.issue) current.issue = val;
      } else if (tag === 'SP') {
        if (!current._sp) current._sp = val;
      } else if (tag === 'EP') {
        if (!current._ep) current._ep = val;
      } else if (tag === 'SN' && val) {
        const cleanedSn = val.split(/[,\s;]+/)[0]?.trim() || val;
        if (isIssnLike(cleanedSn)) {
          if (!current.issn) current.issn = cleanedSn;
        } else if (!current.isbn) {
          current.isbn = val;
        }
      } else if (tag === 'DO') {
        if (!current.doi) current.doi = cleanDoi(val);
      } else if (tag === 'AN' && /^\d+$/.test(val)) {
        if (!current.pmid) current.pmid = val;
      } else if (tag === 'UR' || tag === 'L1') {
        if (!current.url) current.url = val;
      } else if (tag === 'AB' || tag === 'N2') {
        current.abstract = current.abstract ? `${current.abstract} ${val}` : val;
      } else if (tag === 'KW') {
        if (val) current.keywords.push(val);
      }
    } else if (current && lastTag && line.trim()) {
      const cont = line.trim();
      if (lastTag === 'TI' || lastTag === 'T1') current.title = `${current.title} ${cont}`.trim();
      else if (lastTag === 'AB' || lastTag === 'N2') current.abstract = `${current.abstract} ${cont}`.trim();
    }
  }

  if (current) {
    finalizeRecord(current);
  }
  return records;
};

const cleanBibtexValue = (raw: string): string => {
  return String(raw || '')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

const parseBibtexEntryFields = (body: string): Record<string, string> => {
  const fields: Record<string, string> = {};
  const len = body.length;
  let i = 0;

  // Skip citation key up to the first top-level comma
  let depth = 0;
  let inQuotes = false;
  while (i < len) {
    const ch = body[i];
    if (ch === '"' && body[i - 1] !== '\\') inQuotes = !inQuotes;
    else if (!inQuotes) {
      if (ch === '{') depth++;
      else if (ch === '}' && depth > 0) depth--;
      else if (ch === ',' && depth === 0) {
        i++;
        break;
      }
    }
    i++;
  }

  while (i < len) {
    while (i < len && /[\s,]/.test(body[i])) i++;
    if (i >= len) break;

    const keyStart = i;
    while (i < len && /[a-zA-Z0-9_-]/.test(body[i])) i++;
    const key = body.slice(keyStart, i).trim().toLowerCase();
    if (!key) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(body[i])) i++;
    if (body[i] !== '=') {
      while (i < len && body[i] !== ',') i++;
      continue;
    }
    i++; // skip '='

    const valueParts: string[] = [];
    let expectingMore = true;

    while (expectingMore && i < len) {
      while (i < len && /\s/.test(body[i])) i++;
      if (i >= len) break;

      if (body[i] === '{') {
        let braceDepth = 1;
        i++;
        const start = i;
        while (i < len && braceDepth > 0) {
          if (body[i] === '{' && body[i - 1] !== '\\') braceDepth++;
          else if (body[i] === '}' && body[i - 1] !== '\\') braceDepth--;
          if (braceDepth > 0) i++;
        }
        valueParts.push(body.slice(start, i));
        if (body[i] === '}') i++;
      } else if (body[i] === '"') {
        i++;
        const start = i;
        let braceDepth = 0;
        while (i < len) {
          if (body[i] === '{' && body[i - 1] !== '\\') braceDepth++;
          else if (body[i] === '}' && body[i - 1] !== '\\' && braceDepth > 0) braceDepth--;
          else if (body[i] === '"' && body[i - 1] !== '\\' && braceDepth === 0) break;
          i++;
        }
        valueParts.push(body.slice(start, i));
        if (body[i] === '"') i++;
      } else {
        const start = i;
        while (i < len && body[i] !== ',' && body[i] !== '#' && !/\s/.test(body[i])) i++;
        valueParts.push(body.slice(start, i));
      }

      while (i < len && /\s/.test(body[i])) i++;
      if (body[i] === '#') {
        i++;
        expectingMore = true;
      } else {
        expectingMore = false;
      }
    }

    const combined = cleanBibtexValue(valueParts.join(' '));
    if (combined && !fields[key]) {
      fields[key] = combined;
    }
  }

  return fields;
};

export const parseBibtexContent = (content: string): ParsedCitationCandidate[] => {
  const text = String(content || '');
  const records: ParsedCitationCandidate[] = [];
  const len = text.length;
  let i = 0;

  while (i < len) {
    const atIdx = text.indexOf('@', i);
    if (atIdx === -1) break;

    let cursor = atIdx + 1;
    while (cursor < len && /\s/.test(text[cursor])) cursor++;
    const typeStart = cursor;
    while (cursor < len && /[a-zA-Z]/.test(text[cursor])) cursor++;
    const entryType = text.slice(typeStart, cursor).toLowerCase();

    while (cursor < len && /\s/.test(text[cursor])) cursor++;
    const openChar = text[cursor];
    if (!entryType || (openChar !== '{' && openChar !== '(')) {
      i = atIdx + 1;
      continue;
    }

    const closeChar = openChar === '{' ? '}' : ')';
    let depth = 1;
    let inQuotes = false;
    cursor++;
    const bodyStart = cursor;

    while (cursor < len && depth > 0) {
      const ch = text[cursor];
      if (ch === '"' && text[cursor - 1] !== '\\') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === openChar) depth++;
        else if (ch === closeChar) depth--;
      }
      if (depth > 0) cursor++;
    }

    const body = text.slice(bodyStart, cursor);
    i = cursor + 1;

    if (entryType === 'comment' || entryType === 'preamble' || entryType === 'string') {
      continue;
    }

    const fields = parseBibtexEntryFields(body);
    const title = fields.title || '';
    if (!title) continue;

    const rawAuthors = fields.author || '';
    const authors = rawAuthors
      ? rawAuthors.split(/\s+and\s+/i).map((a) => a.trim()).filter(Boolean)
      : [];
    const rawKeywords = fields.keywords || '';
    const keywords = rawKeywords
      ? rawKeywords.split(/[;,]/).map((k) => k.trim()).filter(Boolean)
      : [];

    records.push({
      title,
      authors,
      year: extractYear(fields.year),
      journalName: fields.journal || fields.booktitle || '',
      doi: cleanDoi(fields.doi),
      pmid: fields.pmid || '',
      arxivId: fields.eprint || '',
      url: fields.url || '',
      abstract: fields.abstract || '',
      keywords,
      entryType,
      publisher: fields.publisher || fields.organization || fields.school || '',
      volume: fields.volume || '',
      issue: fields.number || fields.issue || '',
      pages: fields.pages ? fields.pages.replace(/--+/g, '-') : '',
      issn: fields.issn || '',
      isbn: fields.isbn || '',
    });
  }

  return records;
};

const parseCsvRows = (rawCsv: string): string[][] => {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  const text = String(rawCsv || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        currentRow.push(currentCell.trim());
        currentCell = '';
      } else if (ch === '\n') {
        currentRow.push(currentCell.trim());
        if (currentRow.some((c) => c.length > 0)) rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      } else {
        currentCell += ch;
      }
    }
  }
  currentRow.push(currentCell.trim());
  if (currentRow.some((c) => c.length > 0)) rows.push(currentRow);
  return rows;
};

export const parseCsvCitationContent = (content: string): ParsedCitationCandidate[] => {
  const rows = parseCsvRows(content);
  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.toLowerCase().trim());

  const findColIdx = (candidates: string[]): number =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const titleIdx = findColIdx(['title', 'article title', 'document title']);
  if (titleIdx === -1) return [];
  const authorIdx = findColIdx(['author', 'authors']);
  const yearIdx = findColIdx(['year', 'pub year', 'publication year', 'py']);
  const journalIdx = findColIdx(['journal', 'source title', 'venue', 'publication']);
  const doiIdx = findColIdx(['doi']);
  const abstractIdx = findColIdx(['abstract', 'summary']);
  const keywordsIdx = findColIdx(['keyword', 'keywords', 'author keywords']);
  const urlIdx = findColIdx(['url', 'link']);

  const records: ParsedCitationCandidate[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const title = String(row[titleIdx] || '').trim();
    if (!title) continue;

    const rawAuthors = authorIdx >= 0 ? row[authorIdx] || '' : '';
    const authors = rawAuthors
      ? rawAuthors.split(/[;|]/).map((a) => a.trim()).filter(Boolean)
      : [];
    const rawKeywords = keywordsIdx >= 0 ? row[keywordsIdx] || '' : '';
    const keywords = rawKeywords
      ? rawKeywords.split(/[;|,]/).map((k) => k.trim()).filter(Boolean)
      : [];

    records.push({
      title,
      authors,
      year: yearIdx >= 0 ? extractYear(row[yearIdx]) : '',
      journalName: journalIdx >= 0 ? String(row[journalIdx] || '').trim() : '',
      doi: doiIdx >= 0 ? cleanDoi(row[doiIdx]) : '',
      pmid: '',
      arxivId: '',
      url: urlIdx >= 0 ? String(row[urlIdx] || '').trim() : '',
      abstract: abstractIdx >= 0 ? String(row[abstractIdx] || '').trim() : '',
      keywords,
      entryType: '',
      publisher: '',
      volume: '',
      issue: '',
      pages: '',
      issn: '',
      isbn: '',
    });
  }
  return records;
};

export const exportReviewItemsToRis = (items: ReviewScreeningItem[]): string => {
  return items
    .map((item) => {
      const lines: string[] = ['TY  - JOUR', `TI  - ${item.title}`];
      (item.authors || []).forEach((a) => lines.push(`AU  - ${a}`));
      if (item.year) lines.push(`PY  - ${item.year}`);
      if (item.journalName) lines.push(`JO  - ${item.journalName}`);
      if (item.doi) lines.push(`DO  - ${item.doi}`);
      if (item.url) lines.push(`UR  - ${item.url}`);
      if (item.abstract) lines.push(`AB  - ${item.abstract.replace(/\s+/g, ' ')}`);
      (item.keywords || []).forEach((k) => lines.push(`KW  - ${k}`));
      lines.push('ER  - ');
      return lines.join('\n');
    })
    .join('\n\n');
};

export const exportReviewItemsToBibtex = (items: ReviewScreeningItem[]): string => {
  return items
    .map((item, idx) => {
      const firstAuthor = (item.authors?.[0] || 'anon')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 12);
      const citeKey = `${firstAuthor || 'ref'}${item.year || 'nd'}_${idx + 1}`;
      const fields = [
        `  title = {${item.title}}`,
        item.authors?.length ? `  author = {${item.authors.join(' and ')}}` : '',
        item.year ? `  year = {${item.year}}` : '',
        item.journalName ? `  journal = {${item.journalName}}` : '',
        item.doi ? `  doi = {${item.doi}}` : '',
        item.url ? `  url = {${item.url}}` : '',
        item.abstract ? `  abstract = {${item.abstract.replace(/[{}]/g, '').replace(/\s+/g, ' ')}}` : '',
      ].filter(Boolean);
      return `@article{${citeKey},\n${fields.join(',\n')}\n}`;
    })
    .join('\n\n');
};

const normalizeTitleForDedupe = (title: string): string =>
  String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const computeTokenDiceSimilarity = (a: string, b: string): number => {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const tokensA = new Set(a.split(' ').filter((w) => w.length > 2));
  const tokensB = new Set(b.split(' ').filter((w) => w.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let overlap = 0;
  tokensA.forEach((t) => {
    if (tokensB.has(t)) overlap++;
  });
  return (2 * overlap) / (tokensA.size + tokensB.size);
};

/**
 * Deterministic Rayyan-grade duplicate detector (0 AI tokens).
 */
export const detectDuplicateReviewItems = (
  items: ReviewScreeningItem[]
): Array<{ id: string; isDuplicate: boolean; duplicateOfId: string }> => {
  const seenDois = new Map<string, string>();
  const keptRecords: Array<{ id: string; normTitle: string; year: string }> = [];
  const updates: Array<{ id: string; isDuplicate: boolean; duplicateOfId: string }> = [];

  for (const item of items) {
    const normDoi = cleanDoi(item.doi).toLowerCase();
    const normTitle = normalizeTitleForDedupe(item.title);
    let duplicateOfId = '';

    if (normDoi) {
      const existing = seenDois.get(normDoi);
      if (existing && existing !== item.id) {
        duplicateOfId = existing;
      } else if (!existing) {
        seenDois.set(normDoi, item.id);
      }
    }

    if (!duplicateOfId && normTitle.length >= 12) {
      for (const kept of keptRecords) {
        const sim = computeTokenDiceSimilarity(normTitle, kept.normTitle);
        const yearCompatible = !item.year || !kept.year || item.year === kept.year;
        if (sim >= 0.9 || (sim >= 0.84 && yearCompatible && normTitle.length > 25)) {
          duplicateOfId = kept.id;
          break;
        }
      }
    }

    if (!duplicateOfId) {
      keptRecords.push({ id: item.id, normTitle, year: item.year || '' });
    }

    const isDup = Boolean(duplicateOfId);
    if (item.isDuplicate !== isDup || (item.duplicateOfId || '') !== duplicateOfId) {
      updates.push({ id: item.id, isDuplicate: isDup, duplicateOfId });
    }
  }

  return updates;
};

export const computePrismaStats = (items: ReviewScreeningItem[]): ReviewPrismaStats => {
  let duplicatesFlagged = 0;
  let undecidedCount = 0;
  let maybeCount = 0;
  let excludedCount = 0;
  let includedCount = 0;
  let fullTextReadyCount = 0;
  let abstractOnlyCount = 0;
  const reasonCounts = new Map<string, number>();

  for (const item of items) {
    if (item.isDuplicate) duplicatesFlagged++;
    if (item.screeningStatus === 'Include') {
      includedCount++;
      if (item.pdfEligibility === 'upload_pdf' || item.pdfEligibility === 'gdrive_pdf') {
        fullTextReadyCount++;
      } else {
        abstractOnlyCount++;
      }
    } else if (item.screeningStatus === 'Exclude') {
      excludedCount++;
      const reason = String(item.exclusionReason || '').trim() || 'Unspecified reason';
      reasonCounts.set(reason, (reasonCounts.get(reason) || 0) + 1);
    } else if (item.screeningStatus === 'Maybe') {
      maybeCount++;
    } else {
      undecidedCount++;
    }
  }

  const exclusionBreakdown = Array.from(reasonCounts.entries())
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalIdentified: items.length,
    duplicatesFlagged,
    screenedCount: items.length - undecidedCount,
    undecidedCount,
    maybeCount,
    excludedCount,
    includedCount,
    fullTextReadyCount,
    abstractOnlyCount,
    exclusionBreakdown,
  };
};
