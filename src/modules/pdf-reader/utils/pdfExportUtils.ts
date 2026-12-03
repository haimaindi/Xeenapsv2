import { PDFDocument, StandardFonts, rgb, LineCapStyle, PDFPage, PDFName, PDFFont, PDFString, PDFImage } from 'pdf-lib';
import { PdfAnnotation, NormalizedRect, AnnotationAttachment } from '@logic/types';

export interface CommentItemSummary {
  id: string;
  title?: string;
  content: string;
  isLegacy?: boolean;
}

interface RichSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  code?: boolean;
}

interface RichBlock {
  kind: 'heading' | 'blockquote' | 'bullet' | 'paragraph' | 'spacer';
  spans: RichSpan[];
  level?: number;
}

interface SourceLinkTarget {
  annotIndex: number;
  annot: PdfAnnotation;
  sourcePage: PDFPage;
  linkRects: Array<{ x: number; y: number; width: number; height: number }>;
  primaryRect: { x: number; y: number; width: number; height: number };
}

const sanitizeBaseFileName = (title: string): string => {
  const clean = (title || 'document')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return clean ? clean.slice(0, 80) : 'document';
};

const toWinAnsiSafe = (input: string): string => {
  return String(input || '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\xA1-\xFF\n]/g, ' ')
    .replace(/[ \t]+\n/g, '\n');
};

const parseHexChannels = (hex?: string): { r: number; g: number; b: number } => {
  const fallback = { r: 254, g: 212, b: 0 };
  if (!hex) return fallback;
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
};

const getRelativeLuminance = (hex?: string): number => {
  const { r, g, b } = parseHexChannels(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

export const getContrastTextColor = (hex?: string): string => {
  return getRelativeLuminance(hex) > 0.3 ? '#0A0A0A' : '#FFFFFF';
};

const getContrastPdfRgbColor = (hex?: string) => {
  return getRelativeLuminance(hex) > 0.3 ? rgb(0.06, 0.09, 0.16) : rgb(1, 1, 1);
};

const hexToRgbColor = (hex?: string) => {
  const { r, g, b } = parseHexChannels(hex);
  return rgb(r / 255, g / 255, b / 255);
};

const stripMarkdownSyntax = (text: string): string => {
  return String(text || '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(^|\s)\*([^*]+)\*(?=\s|$|[.,!?;:])/g, '$1$2')
    .replace(/(^|\s)_([^_]+)_(?=\s|$|[.,!?;:])/g, '$1$2');
};

export const htmlToReadableLines = (raw: string): string[] => {
  if (!raw || !raw.trim()) return [];

  let text = raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n* ')
    .replace(/<\/li>/gi, '')
    .replace(/<blockquote[^>]*>/gi, '\n> ')
    .replace(/<\/blockquote>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  if (typeof window !== 'undefined' && text.includes('&')) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, 'text/html');
    text = doc.body.textContent || text;
  }

  return toWinAnsiSafe(stripMarkdownSyntax(text))
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, idx, arr) => line.trim().length > 0 || (idx > 0 && arr[idx - 1].trim().length > 0));
};

const parseInlineMarkdownToSpans = (
  text: string,
  baseStyle: { bold?: boolean; italic?: boolean; underline?: boolean; code?: boolean } = {}
): RichSpan[] => {
  const safe = toWinAnsiSafe(text);
  if (!safe) return [];

  const spans: RichSpan[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(safe)) !== null) {
    if (match.index > lastIndex) {
      spans.push({ text: safe.slice(lastIndex, match.index), ...baseStyle });
    }
    const tok = match[0];
    if (tok.startsWith('**') && tok.endsWith('**')) {
      spans.push(...parseInlineMarkdownToSpans(tok.slice(2, -2), { ...baseStyle, bold: true }));
    } else if (tok.startsWith('__') && tok.endsWith('__')) {
      spans.push(...parseInlineMarkdownToSpans(tok.slice(2, -2), { ...baseStyle, underline: true }));
    } else if (tok.startsWith('`') && tok.endsWith('`')) {
      spans.push({ text: tok.slice(1, -1), ...baseStyle, code: true });
    } else if ((tok.startsWith('*') && tok.endsWith('*')) || (tok.startsWith('_') && tok.endsWith('_'))) {
      spans.push(...parseInlineMarkdownToSpans(tok.slice(1, -1), { ...baseStyle, italic: true }));
    } else {
      spans.push({ text: tok, ...baseStyle });
    }
    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < safe.length) {
    spans.push({ text: safe.slice(lastIndex), ...baseStyle });
  }

  return spans;
};

const collectInlineSpansFromDom = (
  node: Node,
  style: { bold?: boolean; italic?: boolean; underline?: boolean; code?: boolean } = {}
): RichSpan[] => {
  if (node.nodeType === Node.TEXT_NODE) {
    const val = node.textContent || '';
    if (!val) return [];
    return parseInlineMarkdownToSpans(val, style);
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return [];
  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === 'br') return [{ text: '\n', ...style }];

  const nextStyle = { ...style };
  if (tag === 'strong' || tag === 'b') nextStyle.bold = true;
  if (tag === 'em' || tag === 'i') nextStyle.italic = true;
  if (tag === 'u') nextStyle.underline = true;
  if (tag === 'code' || tag === 'pre') nextStyle.code = true;

  const out: RichSpan[] = [];
  el.childNodes.forEach((child) => {
    out.push(...collectInlineSpansFromDom(child, nextStyle));
  });
  return out;
};

const parseRichContentToBlocks = (raw: string): RichBlock[] => {
  if (!raw || !raw.trim()) return [];
  const trimmed = raw.trim();
  const hasHtml = /<[a-z][\s\S]*>/i.test(trimmed);

  if (hasHtml && typeof window !== 'undefined' && typeof DOMParser !== 'undefined') {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(trimmed, 'text/html');
      const blocks: RichBlock[] = [];

      const flushInlineBuffer = (buffer: RichSpan[], kind: RichBlock['kind'] = 'paragraph', level?: number) => {
        const cleaned: RichSpan[] = [];
        let currentLine: RichSpan[] = [];
        for (const sp of buffer) {
          const parts = sp.text.split('\n');
          parts.forEach((part, idx) => {
            if (part) currentLine.push({ ...sp, text: part });
            if (idx < parts.length - 1) {
              if (currentLine.length > 0) {
                blocks.push({ kind, spans: currentLine, level });
              }
              currentLine = [];
            }
          });
        }
        if (currentLine.length > 0) {
          blocks.push({ kind, spans: currentLine, level });
        }
        return cleaned;
      };

      let inlineBuffer: RichSpan[] = [];
      const flushBuffer = () => {
        if (inlineBuffer.length > 0) {
          flushInlineBuffer(inlineBuffer, 'paragraph');
          inlineBuffer = [];
        }
      };

      const visitBlockNode = (node: Node) => {
        if (node.nodeType === Node.TEXT_NODE) {
          const t = node.textContent || '';
          if (t.trim()) {
            inlineBuffer.push(...parseInlineMarkdownToSpans(t));
          }
          return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return;
        const el = node as HTMLElement;
        const tag = el.tagName.toLowerCase();

        if (tag === 'blockquote') {
          flushBuffer();
          const spans = collectInlineSpansFromDom(el, { italic: true });
          if (spans.length > 0) flushInlineBuffer(spans, 'blockquote');
          return;
        }
        if (/^h[1-6]$/.test(tag)) {
          flushBuffer();
          const level = parseInt(tag.slice(1), 10);
          const spans = collectInlineSpansFromDom(el, { bold: true });
          if (spans.length > 0) flushInlineBuffer(spans, 'heading', level);
          return;
        }
        if (tag === 'ul' || tag === 'ol') {
          flushBuffer();
          Array.from(el.children).forEach((li) => {
            const spans = collectInlineSpansFromDom(li);
            if (spans.length > 0) flushInlineBuffer(spans, 'bullet');
          });
          return;
        }
        if (tag === 'li') {
          flushBuffer();
          const spans = collectInlineSpansFromDom(el);
          if (spans.length > 0) flushInlineBuffer(spans, 'bullet');
          return;
        }
        if (tag === 'p' || tag === 'div' || tag === 'pre') {
          flushBuffer();
          const hasChildBlock = Array.from(el.children).some((c) =>
            ['p', 'div', 'ul', 'ol', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(
              c.tagName.toLowerCase()
            )
          );
          if (hasChildBlock) {
            el.childNodes.forEach(visitBlockNode);
          } else {
            const spans = collectInlineSpansFromDom(el, tag === 'pre' ? { code: true } : {});
            if (spans.length > 0) flushInlineBuffer(spans, 'paragraph');
          }
          return;
        }
        if (tag === 'br') {
          flushBuffer();
          return;
        }
        inlineBuffer.push(...collectInlineSpansFromDom(el));
      };

      doc.body.childNodes.forEach(visitBlockNode);
      flushBuffer();
      if (blocks.length > 0) return blocks;
    } catch {
      // Fallback to markdown line parser below
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const blocks: RichBlock[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (!line.trim()) {
      if (blocks.length > 0 && blocks[blocks.length - 1].kind !== 'spacer') {
        blocks.push({ kind: 'spacer', spans: [] });
      }
      continue;
    }
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        kind: 'heading',
        level: headingMatch[1].length,
        spans: parseInlineMarkdownToSpans(headingMatch[2], { bold: true }),
      });
      continue;
    }
    if (line.trimStart().startsWith('> ')) {
      blocks.push({
        kind: 'blockquote',
        spans: parseInlineMarkdownToSpans(line.trimStart().slice(2), { italic: true }),
      });
      continue;
    }
    const bulletMatch = line.match(/^\s*(?:[-*]|\u2022)\s+(.+)$/);
    if (bulletMatch) {
      blocks.push({
        kind: 'bullet',
        spans: parseInlineMarkdownToSpans(bulletMatch[1]),
      });
      continue;
    }
    const numMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
    if (numMatch) {
      blocks.push({
        kind: 'paragraph',
        spans: [{ text: `${numMatch[1]} `, bold: true }, ...parseInlineMarkdownToSpans(numMatch[2])],
      });
      continue;
    }
    blocks.push({
      kind: 'paragraph',
      spans: parseInlineMarkdownToSpans(line),
    });
  }
  return blocks;
};

export const getAnnotationCommentItems = (annot: PdfAnnotation): CommentItemSummary[] => {
  const attachments = annot.attachments || [];
  const commentAttachments = attachments.filter((a) => a.type === 'comment' && a.content && a.content.trim());
  const items: CommentItemSummary[] = [];

  const legacyComment = (annot.comment || '').trim();
  const isLegacyMirrored =
    legacyComment.length > 0 &&
    commentAttachments.some((a) => (a.content || '').trim() === legacyComment);

  if (legacyComment && !isLegacyMirrored) {
    items.push({
      id: `legacy_${annot.id}`,
      content: legacyComment,
      isLegacy: true,
    });
  }

  commentAttachments.forEach((att) => {
    items.push({
      id: att.id,
      title: att.title,
      content: (att.content || '').trim(),
      isLegacy: false,
    });
  });

  return items;
};

export const getAnnotationMediaItems = (annot: PdfAnnotation): AnnotationAttachment[] => {
  return (annot.attachments || []).filter((a) => a.type !== 'comment');
};

export const getPdfBytesFromSource = async (source: File | string | ArrayBuffer): Promise<Uint8Array> => {
  if (source instanceof File) {
    return new Uint8Array(await source.arrayBuffer());
  }
  if (source instanceof ArrayBuffer) {
    return new Uint8Array(source.slice(0));
  }
  if (typeof source === 'string') {
    const res = await fetch(source);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Failed to fetch PDF file.`);
    }
    return new Uint8Array(await res.arrayBuffer());
  }
  throw new Error('Unsupported PDF source.');
};

const triggerBlobDownload = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadOriginalPdfFile = async (
  source: File | string | ArrayBuffer,
  title: string
): Promise<void> => {
  const bytes = await getPdfBytesFromSource(source);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/pdf',
  });
  triggerBlobDownload(blob, `${sanitizeBaseFileName(title)}.pdf`);
};

export const exportAnnotationsMarkdownFile = (annotations: PdfAnnotation[], title: string): void => {
  let md = `# Document Annotations Summary: ${title}\n\n`;
  md += `*Exported on: ${new Date().toLocaleDateString('en-US')}*\n\n---\n\n`;

  annotations.forEach((annot, idx) => {
    md += `### ${idx + 1}. Page ${annot.pageNumber} (${annot.type.toUpperCase()})\n`;
    if (annot.selectedText) {
      md += `> "${annot.selectedText}"\n\n`;
    }

    const commentItems = getAnnotationCommentItems(annot);
    commentItems.forEach((item, cIdx) => {
      const plainLines = htmlToReadableLines(item.content).join('\n');
      const heading = item.title ? `**Note (${item.title}):**` : commentItems.length > 1 ? `**Note ${cIdx + 1}:**` : '**Note:**';
      md += `${heading}\n${plainLines}\n\n`;
    });

    const mediaItems = getAnnotationMediaItems(annot);
    if (mediaItems.length > 0) {
      md += `**Attachments:**\n`;
      mediaItems.forEach((att) => {
        md += `- [${att.type.toUpperCase()}] ${att.title || att.url || att.type} (${att.url || ''})\n`;
      });
      md += `\n`;
    }
  });

  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  triggerBlobDownload(blob, `annotations_${sanitizeBaseFileName(title)}.md`);
};

const getVisibleBox = (page: PDFPage) => {
  try {
    return page.getCropBox() || page.getMediaBox();
  } catch {
    return page.getMediaBox();
  }
};

const mapNormalizedPointToPdf = (page: PDFPage, nx: number, ny: number): { x: number; y: number } => {
  const box = getVisibleBox(page);
  const angle = ((page.getRotation().angle % 360) + 360) % 360;

  if (angle === 90) {
    return { x: box.x + ny * box.width, y: box.y + nx * box.height };
  }
  if (angle === 180) {
    return { x: box.x + (1 - nx) * box.width, y: box.y + ny * box.height };
  }
  if (angle === 270) {
    return { x: box.x + (1 - ny) * box.width, y: box.y + (1 - nx) * box.height };
  }
  return { x: box.x + nx * box.width, y: box.y + (1 - ny) * box.height };
};

const mapNormalizedRectToPdf = (
  page: PDFPage,
  rect: NormalizedRect
): { x: number; y: number; width: number; height: number } => {
  const p1 = mapNormalizedPointToPdf(page, rect.x, rect.y);
  const p2 = mapNormalizedPointToPdf(page, rect.x + rect.width, rect.y + rect.height);
  return {
    x: Math.min(p1.x, p2.x),
    y: Math.min(p1.y, p2.y),
    width: Math.max(1, Math.abs(p2.x - p1.x)),
    height: Math.max(1, Math.abs(p2.y - p1.y)),
  };
};

const addInternalLinkAnnotation = (
  pdfDoc: PDFDocument,
  sourcePage: PDFPage,
  rect: { x: number; y: number; width: number; height: number },
  targetPage: PDFPage,
  targetX: number,
  targetY: number
) => {
  try {
    const linkAnnot = pdfDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
      Border: [0, 0, 0],
      Dest: [targetPage.ref, PDFName.of('XYZ'), targetX, targetY, null],
    });
    const linkRef = pdfDoc.context.register(linkAnnot);
    sourcePage.node.addAnnot(linkRef);
  } catch {
    // Non-fatal fallback if an external PDF restricts annotation mutation
  }
};

const addExternalUriLinkAnnotation = (
  pdfDoc: PDFDocument,
  page: PDFPage,
  rect: { x: number; y: number; width: number; height: number },
  rawUrl: string
) => {
  const cleanUrl = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(cleanUrl)) return;
  try {
    const uriAnnot = pdfDoc.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [rect.x, rect.y, rect.x + rect.width, rect.y + rect.height],
      Border: [0, 0, 0],
      A: {
        Type: 'Action',
        S: 'URI',
        URI: PDFString.of(cleanUrl),
      },
    });
    const linkRef = pdfDoc.context.register(uriAnnot);
    page.node.addAnnot(linkRef);
  } catch {
    // Non-fatal fallback
  }
};

const extractYoutubeVideoId = (url: string): string | null => {
  if (!url) return null;
  const match = url.trim().match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|shorts\/|watch\?v=|watch\?.+&v=))([\w-]{11})/);
  return match ? match[1] : null;
};

const hasPngMagicBytes = (bytes: Uint8Array): boolean => {
  return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
};

const hasJpegMagicBytes = (bytes: Uint8Array): boolean => {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
};

const convertImageBlobToPngBytes = async (blob: Blob): Promise<Uint8Array | null> => {
  if (typeof document === 'undefined') return null;
  try {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(blob);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, bitmap.width);
        canvas.height = Math.max(1, bitmap.height);
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
          if (pngBlob) {
            return new Uint8Array(await pngBlob.arrayBuffer());
          }
        } else {
          bitmap.close();
        }
      } catch {
        // Fallback to HTMLImageElement loader below
      }
    }

    const objectUrl = URL.createObjectURL(blob);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const imageEl = new Image();
        imageEl.onload = () => resolve(imageEl);
        imageEl.onerror = () => reject(new Error('Image decode failed'));
        imageEl.src = objectUrl;
      });
      const width = img.naturalWidth || img.width || 640;
      const height = img.naturalHeight || img.height || 360;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const pngBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!pngBlob) return null;
      return new Uint8Array(await pngBlob.arrayBuffer());
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
};

const fetchAndEmbedImageInPdf = async (pdfDoc: PDFDocument, imageUrl: string): Promise<PDFImage | null> => {
  const cleanUrl = String(imageUrl || '').trim();
  if (!cleanUrl) return null;

  const tryFetchResponse = async (targetUrl: string): Promise<Response | null> => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(targetUrl, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return res;
    } catch {
      // Ignore network/CORS error so caller can try fallback
    }
    return null;
  };

  let res = await tryFetchResponse(cleanUrl);
  if (!res && /^https?:\/\//i.test(cleanUrl) && typeof window !== 'undefined') {
    const proxyUrl = `/api/download-image?url=${encodeURIComponent(cleanUrl)}&filename=annotation_media`;
    res = await tryFetchResponse(proxyUrl);
  }
  if (!res) return null;

  try {
    const blob = await res.blob();
    if (!blob || blob.size === 0) return null;
    const rawBytes = new Uint8Array(await blob.arrayBuffer());

    if (hasPngMagicBytes(rawBytes)) {
      return await pdfDoc.embedPng(rawBytes);
    }
    if (hasJpegMagicBytes(rawBytes)) {
      return await pdfDoc.embedJpg(rawBytes);
    }

    const pngBytes = await convertImageBlobToPngBytes(blob);
    if (pngBytes && hasPngMagicBytes(pngBytes)) {
      return await pdfDoc.embedPng(pngBytes);
    }
  } catch {
    return null;
  }
  return null;
};

const wrapTextToWidth = (text: string, font: PDFFont, size: number, maxWidth: number): string[] => {
  const safe = toWinAnsiSafe(text);
  if (!safe.trim()) return [];
  const words = safe.split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  const pushWordHardWrapped = (word: string) => {
    let chunk = '';
    for (const ch of word) {
      const candidate = chunk + ch;
      if (font.widthOfTextAtSize(candidate, size) > maxWidth && chunk.length > 0) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = candidate;
      }
    }
    if (chunk) currentLine = chunk;
  };

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (font.widthOfTextAtSize(testLine, size) <= maxWidth) {
      currentLine = testLine;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = '';
      }
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        pushWordHardWrapped(word);
      } else {
        currentLine = word;
      }
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
};

interface PositionedWordRun {
  word: string;
  trailingSpace: boolean;
  font: PDFFont;
  underline?: boolean;
  code?: boolean;
}

const layoutRichSpansIntoLines = (
  spans: RichSpan[],
  fontSize: number,
  maxWidth: number,
  fonts: {
    regular: PDFFont;
    bold: PDFFont;
    italic: PDFFont;
    boldItalic: PDFFont;
    mono: PDFFont;
  }
): PositionedWordRun[][] => {
  const tokens: PositionedWordRun[] = [];
  const pickFont = (sp: RichSpan) => {
    if (sp.code) return fonts.mono;
    if (sp.bold && sp.italic) return fonts.boldItalic;
    if (sp.bold) return fonts.bold;
    if (sp.italic) return fonts.italic;
    return fonts.regular;
  };

  for (const sp of spans) {
    const safe = toWinAnsiSafe(sp.text);
    if (!safe) continue;
    const font = pickFont(sp);
    const parts = safe.split(/(\s+)/);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part || /^\s+$/.test(part)) continue;
      const hasTrailingSpace = i + 1 < parts.length && /^\s+$/.test(parts[i + 1]);
      tokens.push({
        word: part,
        trailingSpace: hasTrailingSpace,
        font,
        underline: sp.underline,
        code: sp.code,
      });
    }
  }

  if (tokens.length === 0) return [];

  const lines: PositionedWordRun[][] = [];
  let currentLine: PositionedWordRun[] = [];
  let currentW = 0;

  for (const tok of tokens) {
    const spaceW = tok.trailingSpace ? tok.font.widthOfTextAtSize(' ', fontSize) : 0;
    const wordW = tok.font.widthOfTextAtSize(tok.word, fontSize);
    const totalW = wordW + spaceW;

    if (currentLine.length > 0 && currentW + wordW > maxWidth) {
      lines.push(currentLine);
      currentLine = [];
      currentW = 0;
    }

    if (wordW > maxWidth && currentLine.length === 0) {
      let chunk = '';
      for (const ch of tok.word) {
        const next = chunk + ch;
        if (tok.font.widthOfTextAtSize(next, fontSize) > maxWidth && chunk.length > 0) {
          lines.push([{ ...tok, word: chunk, trailingSpace: false }]);
          chunk = ch;
        } else {
          chunk = next;
        }
      }
      if (chunk) {
        currentLine.push({ ...tok, word: chunk });
        currentW = tok.font.widthOfTextAtSize(chunk + (tok.trailingSpace ? ' ' : ''), fontSize);
      }
    } else {
      currentLine.push(tok);
      currentW += totalW;
    }
  }

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines;
};

export const downloadAnnotatedPdfFile = async (
  source: File | string | ArrayBuffer,
  annotations: PdfAnnotation[],
  title: string
): Promise<void> => {
  const originalBytes = await getPdfBytesFromSource(source);
  const pdfDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);
  const fontBoldItalic = await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique);
  const fontMono = await pdfDoc.embedFont(StandardFonts.Courier);

  const pages = pdfDoc.getPages();
  const sourceTargets: SourceLinkTarget[] = [];

  annotations.forEach((annot, idx) => {
    const pageIndex = annot.pageNumber - 1;
    if (pageIndex < 0 || pageIndex >= pages.length) return;
    const page = pages[pageIndex];
    const color = hexToRgbColor(annot.color);
    const badgeTextColor = getContrastPdfRgbColor(annot.color);

    const comments = getAnnotationCommentItems(annot);
    const media = getAnnotationMediaItems(annot);
    const hasAppendixDetails = Boolean(annot.selectedText) || comments.length > 0 || media.length > 0;
    const noteNumber = idx + 1;
    const clickableRects: Array<{ x: number; y: number; width: number; height: number }> = [];

    if (annot.type === 'draw' && annot.points && annot.points.length > 1) {
      const thickness = Math.max(1, (annot.strokeWidth || 3) * 0.75);
      for (let i = 1; i < annot.points.length; i++) {
        const start = mapNormalizedPointToPdf(page, annot.points[i - 1].x, annot.points[i - 1].y);
        const end = mapNormalizedPointToPdf(page, annot.points[i].x, annot.points[i].y);
        page.drawLine({
          start,
          end,
          thickness,
          color,
          opacity: 0.92,
          lineCap: LineCapStyle.Round,
        });
      }

      const normMinX = Math.max(0, Math.min(...annot.points.map((p) => p.x)) - 0.005);
      const normMaxX = Math.min(1, Math.max(...annot.points.map((p) => p.x)) + 0.005);
      const normMinY = Math.max(0, Math.min(...annot.points.map((p) => p.y)) - 0.005);
      const normMaxY = Math.min(1, Math.max(...annot.points.map((p) => p.y)) + 0.005);
      const drawBbox = mapNormalizedRectToPdf(page, {
        x: normMinX,
        y: normMinY,
        width: Math.max(0.02, normMaxX - normMinX),
        height: Math.max(0.02, normMaxY - normMinY),
      });
      clickableRects.push(drawBbox);

      if (hasAppendixDetails) {
        const anchor = mapNormalizedPointToPdf(page, annot.points[0].x, annot.points[0].y);
        const label = `#${noteNumber}`;
        const badgeWidth = fontBold.widthOfTextAtSize(label, 7.5) + 7;
        const badgeRect = {
          x: Math.max(4, anchor.x - 2),
          y: Math.max(4, anchor.y + 4),
          width: badgeWidth,
          height: 11.5,
        };
        page.drawRectangle({
          ...badgeRect,
          color,
          borderColor: badgeTextColor,
          borderWidth: 0.6,
        });
        page.drawText(label, {
          x: badgeRect.x + 3.5,
          y: badgeRect.y + 2.8,
          size: 7.5,
          font: fontBold,
          color: badgeTextColor,
        });
        clickableRects.push(badgeRect);
      }
    } else if (annot.type === 'area' && annot.rects[0]) {
      const pdfRect = mapNormalizedRectToPdf(page, annot.rects[0]);
      page.drawRectangle({
        x: pdfRect.x,
        y: pdfRect.y,
        width: pdfRect.width,
        height: pdfRect.height,
        color,
        opacity: 0.14,
        borderColor: color,
        borderWidth: 1.6,
        borderOpacity: 0.95,
      });
      clickableRects.push(pdfRect);

      if (hasAppendixDetails) {
        const label = `#${noteNumber}`;
        const badgeWidth = fontBold.widthOfTextAtSize(label, 7.5) + 7;
        const badgeRect = {
          x: pdfRect.x,
          y: pdfRect.y + pdfRect.height + 2,
          width: badgeWidth,
          height: 11.5,
        };
        page.drawRectangle({
          ...badgeRect,
          color,
          borderColor: badgeTextColor,
          borderWidth: 0.6,
        });
        page.drawText(label, {
          x: badgeRect.x + 3.5,
          y: badgeRect.y + 2.8,
          size: 7.5,
          font: fontBold,
          color: badgeTextColor,
        });
        clickableRects.push(badgeRect);
      }
    } else if (annot.rects && annot.rects.length > 0) {
      annot.rects.forEach((rect) => {
        const pdfRect = mapNormalizedRectToPdf(page, rect);
        if (annot.type === 'underline') {
          page.drawRectangle({
            x: pdfRect.x,
            y: pdfRect.y,
            width: pdfRect.width,
            height: 1.6,
            color,
            opacity: 0.92,
          });
        } else {
          page.drawRectangle({
            x: pdfRect.x,
            y: pdfRect.y,
            width: pdfRect.width,
            height: pdfRect.height,
            color,
            opacity: 0.3,
          });
        }
        clickableRects.push(pdfRect);
      });

      if (hasAppendixDetails && (comments.length > 0 || media.length > 0)) {
        const firstRect = mapNormalizedRectToPdf(page, annot.rects[0]);
        const label = `#${noteNumber}`;
        const badgeWidth = fontBold.widthOfTextAtSize(label, 7) + 6;
        const badgeRect = {
          x: Math.max(4, firstRect.x - badgeWidth - 3),
          y: firstRect.y + Math.max(0, (firstRect.height - 10.5) / 2),
          width: badgeWidth,
          height: 10.5,
        };
        page.drawRectangle({
          ...badgeRect,
          color,
          borderColor: badgeTextColor,
          borderWidth: 0.6,
        });
        page.drawText(label, {
          x: badgeRect.x + 3,
          y: badgeRect.y + 2.4,
          size: 7,
          font: fontBold,
          color: badgeTextColor,
        });
        clickableRects.push(badgeRect);
      }
    }

    if (hasAppendixDetails && clickableRects.length > 0) {
      sourceTargets.push({
        annotIndex: noteNumber,
        annot,
        sourcePage: page,
        linkRects: clickableRects,
        primaryRect: clickableRects[0],
      });
    }
  });

  // Append structured interactive Appendix Pages for Notes, Quotes, Links, Images & Videos
  if (sourceTargets.length > 0) {
    const pageWidth = 595.28;
    const pageHeight = 841.89;
    const marginX = 48;
    const contentWidth = pageWidth - marginX * 2;
    const bottomMargin = 48;

    let appendixPage = pdfDoc.addPage([pageWidth, pageHeight]);
    let cursorY = pageHeight - 52;

    const ensureSpace = (neededHeight: number) => {
      if (cursorY - neededHeight < bottomMargin) {
        appendixPage = pdfDoc.addPage([pageWidth, pageHeight]);
        cursorY = pageHeight - 52;
      }
    };

    // Appendix Header
    appendixPage.drawText(toWinAnsiSafe('Research Notes & Attachments Summary'), {
      x: marginX,
      y: cursorY,
      size: 16,
      font: fontBold,
      color: rgb(0, 0.29, 0.455),
    });
    cursorY -= 17;

    const titleLines = wrapTextToWidth(
      `${title}  |  Exported ${new Date().toLocaleDateString('en-US')}  (Click any highlight or badge in document to jump here)`,
      fontRegular,
      9,
      contentWidth
    );
    for (const line of titleLines) {
      appendixPage.drawText(line, {
        x: marginX,
        y: cursorY,
        size: 9,
        font: fontRegular,
        color: rgb(0.39, 0.45, 0.54),
      });
      cursorY -= 12.5;
    }

    cursorY -= 6;
    appendixPage.drawLine({
      start: { x: marginX, y: cursorY },
      end: { x: pageWidth - marginX, y: cursorY },
      thickness: 1,
      color: rgb(0.88, 0.91, 0.94),
    });
    cursorY -= 18;

    const fonts = {
      regular: fontRegular,
      bold: fontBold,
      italic: fontItalic,
      boldItalic: fontBoldItalic,
      mono: fontMono,
    };

    for (const item of sourceTargets) {
      const { annotIndex, annot, sourcePage, linkRects, primaryRect } = item;
      ensureSpace(64);
      const accent = hexToRgbColor(annot.color);
      const contrastText = getContrastPdfRgbColor(annot.color);

      const targetAppendixPage = appendixPage;
      const targetAppendixY = cursorY;

      // Wire clickable forward links on all annotation rects & #N badges on original PDF page
      linkRects.forEach((srcRect) => {
        addInternalLinkAnnotation(
          pdfDoc,
          sourcePage,
          srcRect,
          targetAppendixPage,
          0,
          Math.min(pageHeight, targetAppendixY + 18)
        );
      });

      const typeLabel =
        annot.type === 'area'
          ? 'Area Box'
          : annot.type === 'draw'
          ? 'Freehand'
          : annot.type.charAt(0).toUpperCase() + annot.type.slice(1);

      // Colored Type Pill Badge matching user's annotation marker color + contrast text
      const pillText = `#${annotIndex} ${typeLabel}`;
      const pillWidth = fontBold.widthOfTextAtSize(pillText, 8.5) + 12;
      const pillRect = {
        x: marginX,
        y: cursorY - 2,
        width: pillWidth,
        height: 15,
      };
      appendixPage.drawRectangle({
        ...pillRect,
        color: accent,
      });
      appendixPage.drawText(pillText, {
        x: pillRect.x + 6,
        y: cursorY + 2,
        size: 8.5,
        font: fontBold,
        color: contrastText,
      });

      // Back-to-page interactive link label
      const pageJumpText = `Page ${annot.pageNumber}  ->  Jump to Page`;
      const jumpWidth = fontBold.widthOfTextAtSize(pageJumpText, 9);
      const jumpRect = {
        x: marginX + pillWidth + 10,
        y: cursorY - 2,
        width: jumpWidth + 8,
        height: 15,
      };
      appendixPage.drawText(pageJumpText, {
        x: marginX + pillWidth + 10,
        y: cursorY + 2,
        size: 9,
        font: fontBold,
        color: rgb(0, 0.29, 0.455),
      });

      // Bidirectional click back from appendix badge/label to source annotation position
      addInternalLinkAnnotation(
        pdfDoc,
        appendixPage,
        {
          x: pillRect.x,
          y: pillRect.y,
          width: pillWidth + 10 + jumpRect.width,
          height: 16,
        },
        sourcePage,
        Math.max(0, primaryRect.x - 36),
        primaryRect.y + primaryRect.height + 36
      );

      cursorY -= 18;

      // Quoted Text
      if (annot.selectedText) {
        const quoteLines = wrapTextToWidth(`"${annot.selectedText}"`, fontItalic, 9.5, contentWidth - 18);
        for (const qLine of quoteLines) {
          ensureSpace(14);
          appendixPage.drawLine({
            start: { x: marginX + 6, y: cursorY - 2 },
            end: { x: marginX + 6, y: cursorY + 9 },
            thickness: 1.5,
            color: accent,
          });
          appendixPage.drawText(qLine, {
            x: marginX + 14,
            y: cursorY,
            size: 9.5,
            font: fontItalic,
            color: rgb(0.28, 0.33, 0.41),
          });
          cursorY -= 13;
        }
        cursorY -= 4;
      }

      // Rich Text Notes (proper bold, italic, underline, code, blockquote, bullet lists)
      const comments = getAnnotationCommentItems(annot);
      for (let cIdx = 0; cIdx < comments.length; cIdx++) {
        const cItem = comments[cIdx];
        ensureSpace(16);
        const noteHeading = cItem.title
          ? `Note - ${toWinAnsiSafe(cItem.title)}:`
          : comments.length > 1
          ? `Note ${cIdx + 1}:`
          : 'Note:';

        appendixPage.drawText(noteHeading, {
          x: marginX + 10,
          y: cursorY,
          size: 9.5,
          font: fontBold,
          color: rgb(0, 0.29, 0.455),
        });
        cursorY -= 13.5;

        const blocks = parseRichContentToBlocks(cItem.content);
        for (const block of blocks) {
          if (block.kind === 'spacer') {
            cursorY -= 5;
            continue;
          }

          const isQuote = block.kind === 'blockquote';
          const isBullet = block.kind === 'bullet';
          const isHeading = block.kind === 'heading';
          const fontSize = isHeading ? (block.level && block.level <= 2 ? 11 : 10) : 9.5;
          const lineHeight = isHeading ? 15 : 13.5;
          const indentX = isQuote ? marginX + 20 : isBullet ? marginX + 22 : marginX + 14;
          const availW = pageWidth - marginX - indentX;

          const laidOutLines = layoutRichSpansIntoLines(block.spans, fontSize, availW, fonts);
          for (let lIdx = 0; lIdx < laidOutLines.length; lIdx++) {
            ensureSpace(lineHeight + 2);
            if (isQuote) {
              appendixPage.drawRectangle({
                x: marginX + 14,
                y: cursorY - 3,
                width: contentWidth - 14,
                height: lineHeight,
                color: rgb(0.95, 0.97, 1),
              });
              appendixPage.drawLine({
                start: { x: marginX + 14, y: cursorY - 3 },
                end: { x: marginX + 14, y: cursorY + lineHeight - 3 },
                thickness: 2,
                color: rgb(0, 0.29, 0.455),
              });
            }
            if (isBullet && lIdx === 0) {
              appendixPage.drawCircle({
                x: marginX + 15,
                y: cursorY + 3,
                size: 1.8,
                color: rgb(0, 0.29, 0.455),
              });
            }

            let drawX = indentX;
            const tokens = laidOutLines[lIdx];
            for (const tok of tokens) {
              const wordW = tok.font.widthOfTextAtSize(tok.word, fontSize);
              const spaceW = tok.trailingSpace ? tok.font.widthOfTextAtSize(' ', fontSize) : 0;

              if (tok.code) {
                appendixPage.drawRectangle({
                  x: drawX - 1.5,
                  y: cursorY - 2,
                  width: wordW + 3,
                  height: fontSize + 2.5,
                  color: rgb(0.93, 0.95, 0.97),
                });
              }

              appendixPage.drawText(tok.word, {
                x: drawX,
                y: cursorY,
                size: fontSize,
                font: tok.font,
                color: isHeading
                  ? rgb(0, 0.29, 0.455)
                  : isQuote
                  ? rgb(0.24, 0.31, 0.41)
                  : tok.code
                  ? rgb(0.1, 0.2, 0.35)
                  : rgb(0.12, 0.16, 0.23),
              });

              if (tok.underline) {
                appendixPage.drawLine({
                  start: { x: drawX, y: cursorY - 1.5 },
                  end: { x: drawX + wordW, y: cursorY - 1.5 },
                  thickness: 0.7,
                  color: rgb(0.12, 0.16, 0.23),
                });
              }

              drawX += wordW + spaceW;
            }
            cursorY -= lineHeight;
          }
          if (isHeading || isQuote) cursorY -= 2;
        }
        cursorY -= 4;
      }

      // Attachments (Link / Image / Video)
      const mediaItems = getAnnotationMediaItems(annot);
      if (mediaItems.length > 0) {
        ensureSpace(16);
        appendixPage.drawText('Attachments:', {
          x: marginX + 10,
          y: cursorY,
          size: 9.5,
          font: fontBold,
          color: rgb(0.02, 0.47, 0.34),
        });
        cursorY -= 14;

        for (const att of mediaItems) {
          const attUrl = (att.url || '').trim();
          const attTitle = toWinAnsiSafe(att.title || '');
          const kindLabel = att.type === 'image' ? 'Image' : att.type === 'video' ? 'Video' : 'Link';

          let embeddedPreview: PDFImage | null = null;
          let isVideoPreview = false;

          if (att.type === 'image' && attUrl) {
            embeddedPreview = await fetchAndEmbedImageInPdf(pdfDoc, attUrl);
          } else if (att.type === 'video' && attUrl) {
            const ytId = extractYoutubeVideoId(attUrl);
            if (ytId) {
              embeddedPreview =
                (await fetchAndEmbedImageInPdf(pdfDoc, `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`)) ||
                (await fetchAndEmbedImageInPdf(pdfDoc, `https://img.youtube.com/vi/${ytId}/mqdefault.jpg`));
              isVideoPreview = Boolean(embeddedPreview);
            }
          }

          const isHttpUrl = /^https?:\/\//i.test(attUrl);
          const isDataUri = /^data:/i.test(attUrl);

          // Explicit bold type indicator (always visible so reader knows whether attachment is Image, Video, or Link)
          const headerText = embeddedPreview
            ? attTitle
              ? `${kindLabel}: ${attTitle}`
              : `${kindLabel}:`
            : attTitle
            ? `${kindLabel} (Raw Link) - ${attTitle}:`
            : `${kindLabel} (Raw Link):`;

          const headerLines = wrapTextToWidth(headerText, fontBold, 9, contentWidth - 18);
          for (const hLine of headerLines) {
            ensureSpace(12.5);
            const hWidth = fontBold.widthOfTextAtSize(hLine, 9);
            appendixPage.drawText(hLine, {
              x: marginX + 14,
              y: cursorY,
              size: 9,
              font: fontBold,
              color:
                att.type === 'image'
                  ? rgb(0.02, 0.47, 0.34)
                  : att.type === 'video'
                  ? rgb(0.75, 0.12, 0.24)
                  : rgb(0.12, 0.25, 0.45),
            });
            if (isHttpUrl && embeddedPreview) {
              addExternalUriLinkAnnotation(
                pdfDoc,
                appendixPage,
                { x: marginX + 14, y: cursorY - 2, width: hWidth, height: 11 },
                attUrl
              );
            }
            cursorY -= 12.5;
          }

          // Embed Image or Video Thumbnail Preview when available (clickable directly to source URL, no raw URL clutter below)
          if (embeddedPreview) {
            const maxW = 240;
            const maxH = 135;
            const scaleRatio = Math.min(maxW / embeddedPreview.width, maxH / embeddedPreview.height, 1);
            const drawW = embeddedPreview.width * scaleRatio;
            const drawH = embeddedPreview.height * scaleRatio;
            ensureSpace(drawH + 12);

            const boxX = marginX + 14;
            const boxY = cursorY - drawH;

            appendixPage.drawRectangle({
              x: boxX - 2,
              y: boxY - 2,
              width: drawW + 4,
              height: drawH + 4,
              color: isVideoPreview ? rgb(0.06, 0.09, 0.14) : rgb(0.97, 0.98, 0.99),
              borderColor: isVideoPreview ? rgb(0.75, 0.12, 0.24) : rgb(0.82, 0.86, 0.91),
              borderWidth: 0.9,
            });

            appendixPage.drawImage(embeddedPreview, {
              x: boxX,
              y: boxY,
              width: drawW,
              height: drawH,
            });

            if (isVideoPreview) {
              const badgeText = 'VIDEO PREVIEW - CLICK TO WATCH';
              const badgeW = Math.min(drawW - 8, fontBold.widthOfTextAtSize(badgeText, 7) + 12);
              const badgeX = boxX + Math.max(0, (drawW - badgeW) / 2);
              const badgeY = boxY + 6;
              appendixPage.drawRectangle({
                x: badgeX,
                y: badgeY,
                width: badgeW,
                height: 14,
                color: rgb(0.86, 0.15, 0.15),
                opacity: 0.92,
              });
              appendixPage.drawText(badgeText, {
                x: badgeX + 6,
                y: badgeY + 4,
                size: 7,
                font: fontBold,
                color: rgb(1, 1, 1),
              });
            }

            if (isHttpUrl) {
              addExternalUriLinkAnnotation(
                pdfDoc,
                appendixPage,
                { x: boxX - 2, y: boxY - 2, width: drawW + 4, height: drawH + 4 },
                attUrl
              );
            }

            cursorY -= drawH + 8;
          } else if (attUrl) {
            if (isDataUri) {
              ensureSpace(12);
              appendixPage.drawText('(Inline embedded image preview unavailable)', {
                x: marginX + 14,
                y: cursorY,
                size: 8.5,
                font: fontItalic,
                color: rgb(0.45, 0.51, 0.6),
              });
              cursorY -= 12;
            } else {
              // Clickable raw URL line (for Links or when image/video embed preview could not be fetched)
              const urlLines = wrapTextToWidth(attUrl, fontRegular, 8.5, contentWidth - 20);
              for (const uLine of urlLines) {
                ensureSpace(12);
                const textW = fontRegular.widthOfTextAtSize(uLine, 8.5);
                appendixPage.drawText(uLine, {
                  x: marginX + 14,
                  y: cursorY,
                  size: 8.5,
                  font: fontRegular,
                  color: rgb(0.15, 0.39, 0.92),
                });
                appendixPage.drawLine({
                  start: { x: marginX + 14, y: cursorY - 1.2 },
                  end: { x: marginX + 14 + textW, y: cursorY - 1.2 },
                  thickness: 0.5,
                  color: rgb(0.15, 0.39, 0.92),
                });
                addExternalUriLinkAnnotation(
                  pdfDoc,
                  appendixPage,
                  { x: marginX + 14, y: cursorY - 2, width: textW, height: 11 },
                  attUrl
                );
                cursorY -= 11.5;
              }
              cursorY -= 3;
            }
          }
        }
      }

      cursorY -= 8;
      ensureSpace(10);
      appendixPage.drawLine({
        start: { x: marginX, y: cursorY },
        end: { x: pageWidth - marginX, y: cursorY },
        thickness: 0.6,
        color: rgb(0.91, 0.93, 0.96),
      });
      cursorY -= 14;
    }
  }

  const annotatedBytes = await pdfDoc.save();
  const blob = new Blob(
    [annotatedBytes.buffer.slice(annotatedBytes.byteOffset, annotatedBytes.byteOffset + annotatedBytes.byteLength) as ArrayBuffer],
    { type: 'application/pdf' }
  );
  triggerBlobDownload(blob, `${sanitizeBaseFileName(title)}_annotated.pdf`);
};
