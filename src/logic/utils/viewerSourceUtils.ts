import { FileFormat, LibraryItem } from '@logic/types';

export type ViewerKind = 'pdf' | 'docx' | 'pptx';

export interface ViewerCandidateClassification {
  supported: boolean;
  initialKind: ViewerKind | 'gdrive_unknown' | null;
  isGoogleDoc: boolean;
  isGoogleSlide: boolean;
  isGoogleDrive: boolean;
  googleId: string | null;
}

const UNSUPPORTED_EXPLICIT_FORMATS = new Set<string>([
  FileFormat.DOC,
  FileFormat.PPT,
  FileFormat.XLSX,
  FileFormat.XLS,
  FileFormat.CSV,
  FileFormat.TXT,
  FileFormat.MD,
  FileFormat.EPUB,
  FileFormat.MP4,
  FileFormat.HTML,
  FileFormat.JSON,
  FileFormat.RTF,
  FileFormat.IMAGE,
  FileFormat.AUDIO,
  FileFormat.VIDEO,
  FileFormat.ARCHIVE,
  'ZIP',
  'RAR',
  'PNG',
  'JPG',
  'JPEG',
  'MP3',
]);

const extractPathExtension = (raw?: string): string => {
  const clean = String(raw || '').trim().toLowerCase().split('?')[0].split('#')[0];
  const match = clean.match(/\.([a-z0-9]{1,12})$/i);
  return match ? match[1] : '';
};

export const parseGoogleWorkspaceUrl = (
  url?: string
): {
  type: 'gdoc' | 'gslide' | 'gsheet' | 'gdrive' | null;
  id: string | null;
} => {
  const raw = String(url || '').trim();
  if (!raw) return { type: null, id: null };

  const gDocMatch = raw.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
  if (gDocMatch?.[1]) return { type: 'gdoc', id: gDocMatch[1] };

  const gSlideMatch = raw.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/i);
  if (gSlideMatch?.[1]) return { type: 'gslide', id: gSlideMatch[1] };

  const gSheetMatch = raw.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);
  if (gSheetMatch?.[1]) return { type: 'gsheet', id: gSheetMatch[1] };

  const gDriveMatch = raw.match(
    /drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]+)/i
  );
  if (gDriveMatch?.[1]) return { type: 'gdrive', id: gDriveMatch[1] };

  return { type: null, id: null };
};

/**
 * Checks whether a LibraryItem is eligible to open inside Xeenaps's Interactive Viewer.
 * Strict allowlist:
 * - PDF (`.pdf`, format PDF)
 * - Word (`.docx`, format DOCX)
 * - PowerPoint (`.pptx`, format PPTX)
 * - Public Google Docs (`docs.google.com/document/d/...`) -> exported to PDF
 * - Public Google Slides (`docs.google.com/presentation/d/...`) -> exported to PDF
 * - Public Google Drive (`drive.google.com/...`) when format is PDF/DOCX/PPTX or uninspected Drive link
 *   (explicitly excluding non-document Drive assets like XLSX, CSV, MP4, IMAGE, AUDIO, ARCHIVE, etc.).
 */
export const classifyViewerCandidate = (
  item?: (Omit<Partial<LibraryItem>, 'format'> & { format?: FileFormat | string }) | null
): ViewerCandidateClassification => {
  if (!item) {
    return {
      supported: false,
      initialKind: null,
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: false,
      googleId: null,
    };
  }

  const fileId = String(item.fileId || '').trim();
  const url = String(item.url || '').trim();
  const hasAnyLinkOrFile = Boolean(fileId || url);
  if (!hasAnyLinkOrFile) {
    return {
      supported: false,
      initialKind: null,
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: false,
      googleId: null,
    };
  }

  const fmt = String(item.format || '').trim().toUpperCase();
  const fileExt = extractPathExtension(fileId);
  const urlExt = extractPathExtension(url);
  const urlLower = url.toLowerCase();

  // 1. Google Docs & Google Slides native links (exported cleanly to PDF via /api/fetch-public-doc)
  const parsedUrl = parseGoogleWorkspaceUrl(url);
  if (parsedUrl.type === 'gdoc') {
    return {
      supported: true,
      initialKind: 'pdf',
      isGoogleDoc: true,
      isGoogleSlide: false,
      isGoogleDrive: false,
      googleId: parsedUrl.id,
    };
  }
  if (parsedUrl.type === 'gslide') {
    return {
      supported: true,
      initialKind: 'pdf',
      isGoogleDoc: false,
      isGoogleSlide: true,
      isGoogleDrive: false,
      googleId: parsedUrl.id,
    };
  }
  if (parsedUrl.type === 'gsheet') {
    return {
      supported: false,
      initialKind: null,
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: false,
      googleId: parsedUrl.id,
    };
  }

  // 2. Direct / Uploaded PDF, DOCX, PPTX detection
  const isPdf =
    fmt === FileFormat.PDF ||
    fileExt === 'pdf' ||
    urlExt === 'pdf' ||
    urlLower.includes('.pdf?');
  if (isPdf) {
    return {
      supported: true,
      initialKind: 'pdf',
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: parsedUrl.type === 'gdrive',
      googleId: parsedUrl.id,
    };
  }

  const isDocx =
    fmt === FileFormat.DOCX ||
    fileExt === 'docx' ||
    urlExt === 'docx' ||
    urlLower.includes('.docx?');
  if (isDocx) {
    return {
      supported: true,
      initialKind: 'docx',
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: parsedUrl.type === 'gdrive',
      googleId: parsedUrl.id,
    };
  }

  const isPptx =
    fmt === FileFormat.PPTX ||
    fileExt === 'pptx' ||
    urlExt === 'pptx' ||
    urlLower.includes('.pptx?');
  if (isPptx) {
    return {
      supported: true,
      initialKind: 'pptx',
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: parsedUrl.type === 'gdrive',
      googleId: parsedUrl.id,
    };
  }

  // 3. Google Drive link (raw Drive URLs don't have extensions; inspect dynamically if not explicitly unsupported)
  const isBareGDriveId =
    Boolean(fileId) &&
    !fileId.includes('.') &&
    !fileId.startsWith('xeenaps_') &&
    !fileId.startsWith('local_') &&
    !fileId.startsWith('err_') &&
    !fileId.startsWith('stored_') &&
    /^[a-zA-Z0-9_-]{20,}$/.test(fileId);

  if (parsedUrl.type === 'gdrive' || isBareGDriveId) {
    if (
      UNSUPPORTED_EXPLICIT_FORMATS.has(fmt) ||
      (fileExt && !['pdf', 'docx', 'pptx'].includes(fileExt))
    ) {
      return {
        supported: false,
        initialKind: null,
        isGoogleDoc: false,
        isGoogleSlide: false,
        isGoogleDrive: true,
        googleId: parsedUrl.id || (isBareGDriveId ? fileId : null),
      };
    }

    return {
      supported: true,
      initialKind: 'gdrive_unknown',
      isGoogleDoc: false,
      isGoogleSlide: false,
      isGoogleDrive: true,
      googleId: parsedUrl.id || (isBareGDriveId ? fileId : null),
    };
  }

  return {
    supported: false,
    initialKind: null,
    isGoogleDoc: false,
    isGoogleSlide: false,
    isGoogleDrive: false,
    googleId: null,
  };
};

export const isItemViewerSupported = (item?: Partial<LibraryItem> | null): boolean => {
  return classifyViewerCandidate(item).supported;
};

const uint8ContainsAscii = (bytes: Uint8Array, needle: string): boolean => {
  if (bytes.length < needle.length) return false;
  const target = new TextEncoder().encode(needle);
  outer: for (let i = 0; i <= bytes.length - target.length; i++) {
    for (let j = 0; j < target.length; j++) {
      if (bytes[i + j] !== target[j]) continue outer;
    }
    return true;
  }
  return false;
};

/**
 * Inspects binary magic bytes (plus optional MIME / filename) to identify PDF, DOCX, or PPTX cleanly.
 */
export const detectBufferViewerKind = (
  buffer: ArrayBuffer,
  fileName?: string,
  contentType?: string
): ViewerKind | null => {
  const bytes = new Uint8Array(buffer);

  // %PDF- magic bytes
  if (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  ) {
    return 'pdf';
  }

  // ZIP / OOXML container (PK\x03\x04)
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    if (uint8ContainsAscii(bytes, 'word/document.xml') || uint8ContainsAscii(bytes, 'word/')) {
      return 'docx';
    }
    if (uint8ContainsAscii(bytes, 'ppt/presentation.xml') || uint8ContainsAscii(bytes, 'ppt/slides/')) {
      return 'pptx';
    }
  }

  const ct = String(contentType || '').toLowerCase();
  const ext = extractPathExtension(fileName);

  if (ct.includes('pdf') || ext === 'pdf') return 'pdf';
  if (
    ct.includes('wordprocessingml.document') ||
    ct.includes('vnd.openxmlformats-officedocument.wordprocessingml') ||
    ext === 'docx'
  ) {
    return 'docx';
  }
  if (
    ct.includes('presentationml.presentation') ||
    ct.includes('vnd.openxmlformats-officedocument.presentationml') ||
    ext === 'pptx'
  ) {
    return 'pptx';
  }

  return null;
};

export const base64ToArrayBuffer = (base64: string): ArrayBuffer => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
};
