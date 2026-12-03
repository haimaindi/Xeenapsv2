/**
 * LOCAL EXTRACTOR SERVICE
 * Extracts readable text from PDF/DOCX/PPTX/TXT files locally in browser
 * and scans the text for academic identifiers (DOI, ISBN, ISSN, PMID, arXiv ID).
 */

export interface LocalExtractionResult {
  text: string;
  extractedText: string;
  detectedIdentifiers: {
    doi?: string;
    isbn?: string;
    issn?: string;
    pmid?: string;
    arxivId?: string;
    imageView?: string;
  };
  pageCount?: number;
  wordCount?: number;
}

const CITATION_CONTEXT_PATTERN = /\b(?:references?|bibliography|daftar\s+pustaka|works\s+cited|referensi|cited\s+from|adapted\s+from|retrieved\s+from|source\s*:|sumber\s*:|et\s+al\.?)\b/i;

const isLikelyInlineCitation = (text: string, matchIndex: number): boolean => {
  const lookback = text.slice(Math.max(0, matchIndex - 140), matchIndex);
  if (CITATION_CONTEXT_PATTERN.test(lookback)) return true;
  // Numbered / bulleted reference entry immediately before the match
  if (/(?:^|\n)\s*(?:\[\d{1,3}\]|\d{1,3}\.)\s+[^\n]{15,}$/.test(lookback)) return true;
  return false;
};

const extractDocumentLeadingSlice = (text: string, maxChars: number = 3500): string => {
  const slice = text.slice(0, maxChars);
  // Stop before a Bibliography/References section if it begins after the title/intro block
  const refSectionMatch = slice.slice(400).match(/\n\s*(?:references|bibliography|daftar\s+pustaka|works\s+cited|referensi)\b/i);
  if (refSectionMatch && typeof refSectionMatch.index === 'number') {
    return slice.slice(0, 400 + refSectionMatch.index);
  }
  return slice;
};

/**
 * Helper to scan extracted text and detect academic identifiers using precise regex patterns.
 * When `headerOnly: true` is used (e.g. uploaded PDF/DOCX/PPTX files), scanning is constrained
 * to the front-matter region and skips inline reference citations so lecture materials or notes
 * citing papers do not get misidentified as those cited papers.
 */
export const scanForIdentifiers = (
  text: string,
  options?: { headerOnly?: boolean }
) => {
  const result: {
    doi?: string;
    isbn?: string;
    issn?: string;
    pmid?: string;
    arxivId?: string;
  } = {};

  if (!text) return result;

  const targetText = options?.headerOnly ? extractDocumentLeadingSlice(text) : text;

  // 1. DOI Detection: matches 10.xxxx/yyyy pattern, skipping bibliography/inline citations
  const doiRegexGlobal = /\b(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)\b/g;
  for (const match of targetText.matchAll(doiRegexGlobal)) {
    const idx = match.index ?? 0;
    const candidate = match[1].replace(/[.,;)\]]+$/, '');
    // Reject obvious pure numeric date/ratio fragments like 10.2024/05
    if (/^10\.\d{4}\/\d{1,4}(?:\/\d{1,4})?$/.test(candidate)) continue;
    if (options?.headerOnly && isLikelyInlineCitation(targetText, idx)) continue;
    result.doi = candidate;
    break;
  }

  // 2. ISBN Detection (requires explicit ISBN prefix to avoid false matches on phone numbers/IDs)
  const isbnRegex = /\bISBN(?:-13|-10)?\s*[:#]?\s*((?:97[89][-\s]?)?(?:\d[-\s]?){9,12}[\dXx])\b/i;
  const isbnMatch = targetText.match(isbnRegex);
  if (isbnMatch) {
    result.isbn = isbnMatch[1].replace(/[-\s]/g, '');
  }

  // 3. ISSN Detection (e.g., ISSN 1234-567X)
  const issnRegex = /\bISSN[:\s]+(\d{4}-\d{3}[\dXx])\b/i;
  const issnMatch = targetText.match(issnRegex);
  if (issnMatch) {
    result.issn = issnMatch[1];
  }

  // 4. PMID Detection
  const pmidRegex = /\b(?:PMID[:\s]+)(\d+)\b/i;
  const pmidMatch = targetText.match(pmidRegex);
  if (pmidMatch) {
    result.pmid = pmidMatch[1];
  }

  // 5. arXiv ID Detection (e.g., arXiv:1706.03762)
  const arxivRegex = /\barXiv[:\s]+(\d{4}\.\d{4,5}(?:v\d+)?)\b/i;
  const arxivMatch = targetText.match(arxivRegex);
  if (arxivMatch) {
    result.arxivId = arxivMatch[1];
  }

  return result;
};

export const extractTextFromFile = async (
  file: File,
  onProgress?: (progress: number) => void
): Promise<LocalExtractionResult> => {
  try {
    let content = '';
    let pageCount = 1;
    const fileExtension = file.name.split('.').pop()?.toLowerCase();

    if (onProgress) onProgress(10);

    if (fileExtension === 'pdf') {
      const [pdfjsLib, workerMod] = await Promise.all([
        import('pdfjs-dist'),
        // @ts-ignore
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
      ]);
      const pdfWorkerUrl = workerMod.default;
      if (!pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
      }

      const arrayBuffer = await file.arrayBuffer();
      if (onProgress) onProgress(30);

      const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      const pdf = await loadingTask.promise;
      pageCount = pdf.numPages;

      let extractedPdfText = '';
      // Unlimited PDF page extraction: parses all pages from 1 to pageCount with page markers
      for (let i = 1; i <= pageCount; i++) {
        const page = await pdf.getPage(i);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item: any) => item.str)
          .join(' ')
          .trim();
        
        extractedPdfText += `[PAGE ${i}]\n${pageText}\n\n`;
        if (onProgress) onProgress(Math.min(95, 30 + Math.floor((i / pageCount) * 65)));
      }
      content = extractedPdfText;

    } else if (fileExtension === 'docx') {
      const mammothMod = await import('mammoth');
      const mammoth = (mammothMod as any).default || mammothMod;
      const arrayBuffer = await file.arrayBuffer();
      if (onProgress) onProgress(50);
      
      const res = await mammoth.extractRawText({ arrayBuffer });
      content = res.value || '';
      pageCount = 1;

    } else if (fileExtension === 'pptx') {
      const zipMod = await import('jszip');
      const JSZip = (zipMod as any).default || zipMod;
      const arrayBuffer = await file.arrayBuffer();
      if (onProgress) onProgress(30);
      
      const zip = await JSZip.loadAsync(arrayBuffer);
      const slideFiles = Object.keys(zip.files).filter(
        name => name.startsWith('ppt/slides/slide') && name.endsWith('.xml')
      );

      // Sort slide files numerically
      slideFiles.sort((a, b) => {
        const numA = parseInt(a.replace(/[^0-9]/g, ''), 10);
        const numB = parseInt(b.replace(/[^0-9]/g, ''), 10);
        return numA - numB;
      });

      pageCount = slideFiles.length;
      let pptxText = '';
      const parser = new DOMParser();

      for (let idx = 0; idx < slideFiles.length; idx++) {
        const slideXmlText = await zip.files[slideFiles[idx]].async('text');
        const xmlDoc = parser.parseFromString(slideXmlText, 'application/xml');
        const paragraphs = xmlDoc.getElementsByTagName('a:p');
        
        for (let i = 0; i < paragraphs.length; i++) {
          const textNodes = paragraphs[i].getElementsByTagName('a:t');
          let paraText = '';
          for (let j = 0; j < textNodes.length; j++) {
            paraText += textNodes[j].textContent || '';
          }
          if (paraText.trim()) {
            pptxText += paraText + '\n';
          }
        }
        if (onProgress) onProgress(Math.min(90, 30 + Math.floor((idx / slideFiles.length) * 55)));
      }
      content = pptxText;

    } else if (file.type.includes('text') || fileExtension === 'txt' || fileExtension === 'md') {
      // Plain text files
      content = await file.text();
      pageCount = 1;
    } else {
      // Stored asset files (non-readable text)
      content = `[Stored asset files: ${file.name}]`;
      pageCount = 1;
    }

    if (onProgress) onProgress(100);

    const wordCount = content ? content.trim().split(/\s+/).filter(Boolean).length : 0;
    const detectedIdentifiers = scanForIdentifiers(content, { headerOnly: true });

    return {
      text: content,
      extractedText: content,
      detectedIdentifiers,
      pageCount,
      wordCount
    };
  } catch (err) {
    console.error("Local extraction error:", err);
    if (onProgress) onProgress(100);
    return {
      text: '',
      extractedText: '',
      detectedIdentifiers: {},
      pageCount: 0,
      wordCount: 0
    };
  }
};
