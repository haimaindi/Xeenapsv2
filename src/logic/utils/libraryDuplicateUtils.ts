import { FileFormat, LibraryItem } from '@logic/types';

export const LIBRARY_CATEGORY_OPTIONS: string[] = [
  'Algorithm',
  'Blog Post',
  'Book',
  'Book Chapter',
  'Business Report',
  'Case Report',
  'Case Series',
  'Checklist',
  'Checklist Model',
  'Clinical Guideline',
  'Conference Paper',
  'Course Module',
  'Dataset',
  'Dissertation',
  'Exam Bank',
  'Form',
  'Framework',
  'Guideline (Non-Clinical)',
  'Idea Draft',
  'Image',
  'Infographic',
  'Journal Entry',
  'Lecture Note',
  'Magazine Article',
  'Manual',
  'Meeting Note',
  'Memo',
  'Meta-analysis',
  'Mindmap',
  'Model',
  'Newspaper Article',
  'Original Research',
  'Podcast',
  'Policy Brief',
  'Preprint',
  'Presentation Slide',
  'Proceedings',
  'Project Document',
  'Proposal',
  'Protocol',
  'Rapid Review',
  'Reflection',
  'Review Article',
  'Scoping Review',
  'Standard Operating Procedure (SOP)',
  'Study Guide',
  'Syllabus',
  'Summary',
  'Systematic Review',
  'Teaching Material',
  'Technical Report',
  'Template',
  'Thesis',
  'Toolkit',
  'Video',
  'Web Article',
  'Webpage Snapshot',
  'White Paper',
  'Working Paper',
  'Other',
];

export const normalizeDoi = (raw?: string): string => {
  const cleaned = String(raw || '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .replace(/[.,;)\]]+$/, '')
    .trim()
    .toLowerCase();
  if (!cleaned) return '';
  const match = cleaned.match(/10\.\d{4,9}\/[-._;()/:a-z0-9]+/i);
  return match ? match[0].toLowerCase() : cleaned;
};

export const extractGoogleDriveFileId = (raw?: string): string => {
  const value = String(raw || '').trim();
  if (!value) return '';
  const match = value.match(
    /(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^\s#]*\bid=)|docs\.google\.com\/(?:document|spreadsheets|presentation|forms)\/d\/)([a-zA-Z0-9_-]{20,})/i
  );
  return match && match[1] ? match[1] : '';
};

export const extractYouTubeVideoKey = (raw?: string): string => {
  const value = String(raw || '').trim();
  if (!value) return '';
  const match = value.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/i
  );
  return match && match[1] ? match[1] : '';
};

export const canonicalizeLibraryUrl = (raw?: string): string => {
  const value = String(raw || '').trim();
  if (!value) return '';

  const gdriveId = extractGoogleDriveFileId(value);
  if (gdriveId) return `gdrive:${gdriveId}`;

  const ytId = extractYouTubeVideoKey(value);
  if (ytId) return `yt:${ytId}`;

  if (/doi\.org\//i.test(value)) {
    const doi = normalizeDoi(value);
    if (doi) return `doi:${doi}`;
  }

  try {
    const parsed = new URL(value);
    const trackingParams = ['usp', 'fbclid', 'gclid', 'ref', 'mc_cid', 'mc_eid'];
    trackingParams.forEach((param) => parsed.searchParams.delete(param));
    Array.from(parsed.searchParams.keys()).forEach((key) => {
      if (key.toLowerCase().startsWith('utm_')) {
        parsed.searchParams.delete(key);
      }
    });
    parsed.hash = '';
    const pathname = parsed.pathname.replace(/\/+$/, '') || '';
    const searchStr = parsed.searchParams.toString();
    return `${parsed.hostname.toLowerCase()}${pathname}${searchStr ? `?${searchStr}` : ''}`;
  } catch {
    return value.toLowerCase().replace(/\/+$/, '');
  }
};

export const normalizeCitationTitle = (raw?: string): string => {
  return String(raw || '')
    .toLowerCase()
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const extractFileExtension = (fileName?: string): string => {
  const trimmed = String(fileName || '').trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) return '';
  return trimmed.slice(lastDot + 1).toLowerCase();
};

export const resolveFileFormatFromExtension = (ext?: string): FileFormat => {
  const cleanExt = String(ext || '').trim().toLowerCase().replace(/^\./, '');
  if (!cleanExt) return FileFormat.OTHER;

  const formatMap: Record<string, FileFormat> = {
    pdf: FileFormat.PDF,
    docx: FileFormat.DOCX,
    doc: FileFormat.DOC,
    md: FileFormat.MD,
    txt: FileFormat.TXT,
    rtf: FileFormat.RTF,
    html: FileFormat.HTML,
    htm: FileFormat.HTML,
    json: FileFormat.JSON,
    pptx: FileFormat.PPTX,
    ppt: FileFormat.PPT,
    xlsx: FileFormat.XLSX,
    xls: FileFormat.XLS,
    csv: FileFormat.CSV,
    epub: FileFormat.EPUB,
    mp4: FileFormat.MP4,
    webm: FileFormat.VIDEO,
    mov: FileFormat.VIDEO,
    mkv: FileFormat.VIDEO,
    avi: FileFormat.VIDEO,
    wmv: FileFormat.VIDEO,
    flv: FileFormat.VIDEO,
    png: FileFormat.IMAGE,
    jpg: FileFormat.IMAGE,
    jpeg: FileFormat.IMAGE,
    webp: FileFormat.IMAGE,
    gif: FileFormat.IMAGE,
    svg: FileFormat.IMAGE,
    bmp: FileFormat.IMAGE,
    tif: FileFormat.IMAGE,
    tiff: FileFormat.IMAGE,
    ico: FileFormat.IMAGE,
    heic: FileFormat.IMAGE,
    heif: FileFormat.IMAGE,
    mp3: FileFormat.AUDIO,
    wav: FileFormat.AUDIO,
    ogg: FileFormat.AUDIO,
    m4a: FileFormat.AUDIO,
    aac: FileFormat.AUDIO,
    flac: FileFormat.AUDIO,
    wma: FileFormat.AUDIO,
    opus: FileFormat.AUDIO,
    zip: FileFormat.ARCHIVE,
    rar: FileFormat.ARCHIVE,
    '7z': FileFormat.ARCHIVE,
    tar: FileFormat.ARCHIVE,
    gz: FileFormat.ARCHIVE,
  };

  if (formatMap[cleanExt]) return formatMap[cleanExt];
  if (/^[a-z0-9]{1,16}$/.test(cleanExt)) {
    return cleanExt.toUpperCase() as FileFormat;
  }
  return FileFormat.OTHER;
};

export const mapCitationTypeToCategory = (entryType?: string): string => {
  const raw = String(entryType || '').trim().toLowerCase();
  if (!raw) return 'Original Research';

  const mapping: Record<string, string> = {
    // BibTeX entry types
    article: 'Original Research',
    book: 'Book',
    booklet: 'Book',
    inbook: 'Book Chapter',
    incollection: 'Book Chapter',
    inproceedings: 'Conference Paper',
    conference: 'Conference Paper',
    proceedings: 'Proceedings',
    phdthesis: 'Dissertation',
    mastersthesis: 'Thesis',
    techreport: 'Technical Report',
    manual: 'Manual',
    unpublished: 'Working Paper',
    misc: 'Web Article',
    online: 'Web Article',
    electronic: 'Web Article',
    dataset: 'Dataset',
    // RIS TY tags
    jour: 'Original Research',
    ejour: 'Original Research',
    cpaper: 'Conference Paper',
    conf: 'Conference Paper',
    chap: 'Book Chapter',
    thes: 'Thesis',
    rprt: 'Technical Report',
    elec: 'Web Article',
    web: 'Web Article',
    blog: 'Blog Post',
    mgzn: 'Magazine Article',
    news: 'Newspaper Article',
    data: 'Dataset',
    gen: 'Other',
    unpb: 'Working Paper',
    prep: 'Preprint',
  };

  return mapping[raw] || 'Original Research';
};

export type DuplicateMatchReason = 'Title' | 'DOI' | 'Link' | 'Google Drive File';

export interface LibraryDuplicateMatch {
  item: LibraryItem;
  reasons: DuplicateMatchReason[];
}

export const findLibraryDuplicates = (params: {
  title?: string;
  doi?: string;
  url?: string;
  targetFormat: FileFormat;
  existingItems: LibraryItem[];
  excludeItemId?: string;
}): LibraryDuplicateMatch[] => {
  const normTitle = normalizeCitationTitle(params.title);
  const normDoi = normalizeDoi(params.doi || (params.url && /10\.\d{4,9}\//i.test(params.url) ? params.url : ''));
  const canonUrl = canonicalizeLibraryUrl(params.url);
  const matches: LibraryDuplicateMatch[] = [];

  for (const existing of params.existingItems) {
    if (params.excludeItemId && existing.id === params.excludeItemId) continue;

    const existingFormat = String(existing.format || FileFormat.OTHER).toUpperCase();
    const targetFmt = String(params.targetFormat || FileFormat.OTHER).toUpperCase();

    // User rule: If the FileFormat differs (e.g., URL/DOCX summary vs PDF full text), do NOT treat as duplicate.
    if (existingFormat !== targetFmt) continue;

    const reasons: DuplicateMatchReason[] = [];

    const existingDoi = normalizeDoi(existing.doi || existing.identifiers?.doi);
    if (normDoi && existingDoi && normDoi === existingDoi) {
      reasons.push('DOI');
    }

    const existingCanonUrl = canonicalizeLibraryUrl(existing.url || existing.fileId);
    if (canonUrl && existingCanonUrl && canonUrl === existingCanonUrl) {
      if (canonUrl.startsWith('gdrive:')) {
        reasons.push('Google Drive File');
      } else if (!canonUrl.startsWith('doi:')) {
        reasons.push('Link');
      } else if (!reasons.includes('DOI')) {
        reasons.push('DOI');
      }
    }

    const existingTitle = normalizeCitationTitle(existing.title);
    if (normTitle && existingTitle && normTitle.length >= 4 && normTitle === existingTitle) {
      reasons.push('Title');
    }

    if (reasons.length > 0) {
      matches.push({ item: existing, reasons });
    }
  }

  return matches;
};

export interface BatchDuplicateCheckResult {
  status: 'ready' | 'already_in_library' | 'duplicate_in_file';
  reasons: string[];
  matchedItem?: LibraryItem;
  differentFormatItem?: LibraryItem;
}

export const classifyBatchImportDuplicate = (params: {
  title: string;
  doi?: string;
  url?: string;
  targetFormat: FileFormat;
  existingItems: LibraryItem[];
  seenBatchKeys: {
    titles: Set<string>;
    dois: Set<string>;
    urls: Set<string>;
  };
}): BatchDuplicateCheckResult => {
  const normTitle = normalizeCitationTitle(params.title);
  const normDoi = normalizeDoi(params.doi);
  const canonUrl = canonicalizeLibraryUrl(params.url);

  // 1. Check same-format matches in Library DB
  const sameFormatMatches = findLibraryDuplicates({
    title: params.title,
    doi: params.doi,
    url: params.url,
    targetFormat: params.targetFormat,
    existingItems: params.existingItems,
  });

  if (sameFormatMatches.length > 0) {
    return {
      status: 'already_in_library',
      reasons: sameFormatMatches[0].reasons,
      matchedItem: sameFormatMatches[0].item,
    };
  }

  // 2. Check intra-file duplicates
  const intraReasons: string[] = [];
  if (normDoi && params.seenBatchKeys.dois.has(normDoi)) intraReasons.push('DOI');
  if (canonUrl && params.seenBatchKeys.urls.has(canonUrl)) intraReasons.push('Link');
  if (normTitle && normTitle.length >= 4 && params.seenBatchKeys.titles.has(normTitle)) intraReasons.push('Title');

  if (normDoi) params.seenBatchKeys.dois.add(normDoi);
  if (canonUrl) params.seenBatchKeys.urls.add(canonUrl);
  if (normTitle && normTitle.length >= 4) params.seenBatchKeys.titles.add(normTitle);

  if (intraReasons.length > 0) {
    return {
      status: 'duplicate_in_file',
      reasons: intraReasons,
    };
  }

  // 3. Informational notice if a different format (e.g., PDF full-text) exists in DB
  let differentFormatItem: LibraryItem | undefined;
  for (const existing of params.existingItems) {
    const existingDoi = normalizeDoi(existing.doi || existing.identifiers?.doi);
    const existingCanonUrl = canonicalizeLibraryUrl(existing.url || existing.fileId);
    const existingTitle = normalizeCitationTitle(existing.title);

    const isIdentityMatch =
      Boolean(normDoi && existingDoi && normDoi === existingDoi) ||
      Boolean(canonUrl && existingCanonUrl && canonUrl === existingCanonUrl) ||
      Boolean(normTitle && existingTitle && normTitle.length >= 4 && normTitle === existingTitle);

    if (isIdentityMatch) {
      differentFormatItem = existing;
      break;
    }
  }

  return {
    status: 'ready',
    reasons: [],
    differentFormatItem,
  };
};
