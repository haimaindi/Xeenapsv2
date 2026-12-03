import DOMPurify from 'dompurify';

export interface ParsedDocxHeading {
  id: string;
  level: number;
  text: string;
}

export interface ParsedDocxDocument {
  sanitizedHtml: string;
  plainText: string;
  paragraphs: string[];
  headings: ParsedDocxHeading[];
  wordCount: number;
}

export interface ParsedPptxTable {
  rows: string[][];
}

export interface ParsedPptxSlide {
  slideNumber: number;
  title: string;
  paragraphs: string[];
  tables: ParsedPptxTable[];
  images: Array<{ src: string; alt: string }>;
  notes: string;
  fullText: string;
}

export interface ParsedPptxDeck {
  slides: ParsedPptxSlide[];
  totalSlides: number;
  revokeUrls: () => void;
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
};

export const parseDocxArrayBuffer = async (buffer: ArrayBuffer): Promise<ParsedDocxDocument> => {
  const mammothMod = await import('mammoth');
  const mammoth = (mammothMod as any).default || mammothMod;

  const [htmlRes, rawTextRes] = await Promise.all([
    mammoth.convertToHtml({ arrayBuffer: buffer }),
    mammoth.extractRawText({ arrayBuffer: buffer }),
  ]);

  const rawHtml = String(htmlRes?.value || '');
  const cleanHtml = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });

  // Inject deterministic heading anchor IDs & tighten safe external link attributes
  const headings: ParsedDocxHeading[] = [];
  let paragraphs: string[] = [];
  let decoratedHtml = cleanHtml;

  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(cleanHtml, 'text/html');
    const headingEls = doc.body.querySelectorAll('h1, h2, h3, h4');
    headingEls.forEach((el, idx) => {
      const text = (el.textContent || '').trim();
      if (!text) return;
      const id = `xeenaps-docx-heading-${idx}`;
      el.setAttribute('id', id);
      headings.push({
        id,
        level: Number(el.tagName.replace('H', '')) || 2,
        text,
      });
    });

    doc.body.querySelectorAll('a[href]').forEach((anchor) => {
      const href = (anchor.getAttribute('href') || '').trim();
      if (/^(javascript|data|vbscript):/i.test(href)) {
        anchor.removeAttribute('href');
      } else {
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
      }
    });

    const blockEls = doc.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, tr');
    paragraphs = Array.from(blockEls)
      .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    decoratedHtml = doc.body.innerHTML;
  }

  const plainText = String(rawTextRes?.value || paragraphs.join('\n\n')).trim();
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;

  return {
    sanitizedHtml: decoratedHtml,
    plainText,
    paragraphs,
    headings,
    wordCount,
  };
};

const extractTextFromXmlParagraphs = (container: Element | Document): string[] => {
  const paras = container.getElementsByTagName('a:p');
  const lines: string[] = [];
  for (let i = 0; i < paras.length; i++) {
    const tNodes = paras[i].getElementsByTagName('a:t');
    let line = '';
    for (let j = 0; j < tNodes.length; j++) {
      line += tNodes[j].textContent || '';
    }
    const clean = line.replace(/\s+/g, ' ').trim();
    if (clean) lines.push(clean);
  }
  return lines;
};

const resolveRelativeZipPath = (baseDir: string, target: string): string => {
  const cleanTarget = target.replace(/^\/+/, '');
  if (!cleanTarget.includes('..') && cleanTarget.startsWith('ppt/')) {
    return cleanTarget;
  }
  const parts = baseDir.split('/').filter(Boolean);
  for (const segment of cleanTarget.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') {
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  return parts.join('/');
};

export const parsePptxArrayBuffer = async (buffer: ArrayBuffer): Promise<ParsedPptxDeck> => {
  const zipMod = await import('jszip');
  const JSZip = (zipMod as any).default || zipMod;
  const zip = await JSZip.loadAsync(buffer);

  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.replace(/[^0-9]/g, ''), 10) || 0;
      const numB = parseInt(b.replace(/[^0-9]/g, ''), 10) || 0;
      return numA - numB;
    });

  const parser = new DOMParser();
  const createdUrls: string[] = [];
  const mediaCache = new Map<string, string>();

  const getMediaObjectUrl = async (mediaPath: string): Promise<string | null> => {
    if (mediaCache.has(mediaPath)) return mediaCache.get(mediaPath) || null;
    const fileEntry = zip.files[mediaPath];
    if (!fileEntry) return null;
    const ext = mediaPath.split('.').pop()?.toLowerCase() || '';
    const mime = IMAGE_MIME_BY_EXT[ext];
    if (!mime) return null;
    const u8 = await fileEntry.async('uint8array');
    const blob = new Blob([u8 as unknown as BlobPart], { type: mime });
    const objUrl = URL.createObjectURL(blob);
    createdUrls.push(objUrl);
    mediaCache.set(mediaPath, objUrl);
    return objUrl;
  };

  const slides: ParsedPptxSlide[] = [];

  for (let idx = 0; idx < slideFiles.length; idx++) {
    const slidePath = slideFiles[idx];
    const slideNumMatch = slidePath.match(/slide(\d+)\.xml$/i);
    const slideNumber = slideNumMatch ? Number(slideNumMatch[1]) : idx + 1;

    const slideXml = await zip.files[slidePath].async('text');
    const xmlDoc = parser.parseFromString(slideXml, 'application/xml');

    // Parse slide relationships for images and speaker notes
    const relsPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    const relTargets = new Map<string, { target: string; type: string }>();
    if (zip.files[relsPath]) {
      const relsXml = await zip.files[relsPath].async('text');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const relNodes = relsDoc.getElementsByTagName('Relationship');
      for (let r = 0; r < relNodes.length; r++) {
        const id = relNodes[r].getAttribute('Id') || '';
        const target = relNodes[r].getAttribute('Target') || '';
        const type = relNodes[r].getAttribute('Type') || '';
        if (id && target) {
          relTargets.set(id, { target, type });
        }
      }
    }

    // Extract title & body text per shape
    let title = '';
    const paragraphs: string[] = [];
    const spNodes = xmlDoc.getElementsByTagName('p:sp');
    for (let s = 0; s < spNodes.length; s++) {
      const sp = spNodes[s];
      const phEl = sp.getElementsByTagName('p:ph')[0];
      const phType = (phEl?.getAttribute('type') || '').toLowerCase();
      const lines = extractTextFromXmlParagraphs(sp);
      if (lines.length === 0) continue;

      if (!title && (phType === 'title' || phType === 'ctrtitle')) {
        title = lines.join(' ');
      } else {
        paragraphs.push(...lines);
      }
    }

    // Fallback title if first shape had no placeholder type
    if (!title && paragraphs.length > 0 && paragraphs[0].length <= 120) {
      title = paragraphs.shift() || '';
    }

    // Extract tables
    const tables: ParsedPptxTable[] = [];
    const tblNodes = xmlDoc.getElementsByTagName('a:tbl');
    for (let t = 0; t < tblNodes.length; t++) {
      const tbl = tblNodes[t];
      const trNodes = tbl.getElementsByTagName('a:tr');
      const rows: string[][] = [];
      for (let r = 0; r < trNodes.length; r++) {
        const tcNodes = trNodes[r].getElementsByTagName('a:tc');
        const cells: string[] = [];
        for (let c = 0; c < tcNodes.length; c++) {
          const cellLines = extractTextFromXmlParagraphs(tcNodes[c]);
          cells.push(cellLines.join(' '));
        }
        if (cells.some(Boolean)) rows.push(cells);
      }
      if (rows.length > 0) tables.push({ rows });
    }

    // Extract embedded images referenced via a:blip r:embed
    const images: Array<{ src: string; alt: string }> = [];
    const blipNodes = xmlDoc.getElementsByTagName('a:blip');
    const seenMediaPaths = new Set<string>();
    for (let b = 0; b < blipNodes.length; b++) {
      const rId =
        blipNodes[b].getAttribute('r:embed') ||
        blipNodes[b].getAttribute('r:link') ||
        '';
      if (!rId) continue;
      const rel = relTargets.get(rId);
      if (!rel) continue;
      const resolvedMedia = resolveRelativeZipPath('ppt/slides', rel.target);
      if (seenMediaPaths.has(resolvedMedia)) continue;
      seenMediaPaths.add(resolvedMedia);
      const src = await getMediaObjectUrl(resolvedMedia);
      if (src) {
        images.push({
          src,
          alt: `Slide ${slideNumber} Visual`,
        });
      }
    }

    // Extract speaker notes if linked
    let notes = '';
    for (const rel of relTargets.values()) {
      if (rel.type.toLowerCase().includes('notesslide') || rel.target.toLowerCase().includes('notesslide')) {
        const notesPath = resolveRelativeZipPath('ppt/slides', rel.target);
        if (zip.files[notesPath]) {
          const notesXml = await zip.files[notesPath].async('text');
          const notesDoc = parser.parseFromString(notesXml, 'application/xml');
          const noteLines = extractTextFromXmlParagraphs(notesDoc).filter(
            (line) => !/^\d+$/.test(line)
          );
          if (noteLines.length > 0) {
            notes = noteLines.join('\n');
          }
        }
      }
    }

    const fullText = [
      title,
      ...paragraphs,
      ...tables.flatMap((tbl) => tbl.rows.map((r) => r.join(' | '))),
      notes ? `Speaker Notes: ${notes}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    slides.push({
      slideNumber,
      title: title || `Slide ${slideNumber}`,
      paragraphs,
      tables,
      images,
      notes,
      fullText,
    });
  }

  return {
    slides,
    totalSlides: slides.length,
    revokeUrls: () => {
      createdUrls.forEach((u) => {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      });
    },
  };
};

export interface OfficeChunkItem {
  unitNumber: number;
  label: string;
  text: string;
}

export const buildOfficeAiContext = (
  units: OfficeChunkItem[],
  activeUnitNumber: number,
  question: string,
  docTitle: string,
  kind: 'docx' | 'pptx',
  conversationHistory?: Array<{ sender: 'user' | 'ai'; text: string }>
) => {
  const unitWord = kind === 'pptx' ? 'Slide' : 'Section';
  const preamble = `DOCUMENT TITLE: "${docTitle}"\nFORMAT: ${kind.toUpperCase()} (${units.length} ${unitWord}s)\n` +
    (units[0]?.text ? `OPENING CONTEXT:\n${units[0].text.slice(0, 1200)}` : '');

  const activeUnit = units.find((u) => u.unitNumber === activeUnitNumber) || units[0];
  const prevUnit = units.find((u) => u.unitNumber === activeUnitNumber - 1);
  const nextUnit = units.find((u) => u.unitNumber === activeUnitNumber + 1);

  const queryTerms = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);

  const scored = units
    .map((u) => {
      const lower = u.text.toLowerCase();
      let score = u.unitNumber === activeUnitNumber ? 10 : 0;
      for (const term of queryTerms) {
        if (lower.includes(term)) score += 2;
      }
      return { unit: u, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((item) => `[${item.unit.label}]\n${item.unit.text.slice(0, 2200)}`);

  const activeWindow = [prevUnit, activeUnit, nextUnit]
    .filter(Boolean)
    .map((u) => `[${u!.label}]\n${u!.text.slice(0, 2600)}`)
    .join('\n\n');

  const documentContext = [
    activeWindow,
    scored.length > 0 ? `RELEVANT ${unitWord.toUpperCase()} EXCERPTS:\n${scored.join('\n\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 14000);

  const historyLines = (conversationHistory || [])
    .slice(-8)
    .map((m) => `${m.sender === 'user' ? 'User' : 'AI'}: ${m.text}`)
    .join('\n');

  return {
    preamble,
    documentContext,
    surroundingContext: activeWindow.slice(0, 5000),
    conversationHistory: historyLines,
  };
};
