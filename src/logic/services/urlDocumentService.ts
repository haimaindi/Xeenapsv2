import { extractTextFromFile, scanForIdentifiers } from './localExtractorService';
import { scrapeWithScrapingAnt, getActiveScrapingAntKey } from './scrapingAntService';

export interface UrlExtractionResult {
  status: 'success' | 'error';
  extractedText: string;
  detectedDoi?: string;
  detectedIsbn?: string;
  detectedIssn?: string;
  detectedPmid?: string;
  detectedArxiv?: string;
  imageView?: string;
  fileName?: string;
  contentType?: string;
  fileBlob?: Blob;
  message?: string;
}

/**
 * Helper to convert base64 string to Uint8Array
 */
const base64ToUint8Array = (base64: string): Uint8Array => {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
};

/**
 * Extracts readable plain text from raw HTML content
 */
const extractTextFromHtml = (html: string): string => {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Remove scripts, styles, iframes, nav, footer, headers
    const elementsToRemove = doc.querySelectorAll('script, style, iframe, noscript, nav, footer, header, svg, form');
    elementsToRemove.forEach(el => el.remove());

    // Prefer main content container if available
    const mainEl = doc.querySelector('main, article, [role="main"], #content, .content, .post-content') || doc.body;
    const text = mainEl ? (mainEl.textContent || '') : (doc.body ? (doc.body.textContent || '') : '');

    // Normalize whitespace
    return text.replace(/\s+/g, ' ').replace(/\n\s*\n/g, '\n\n').trim();
  } catch (err) {
    console.warn('HTML parse error, fallback to regex strip:', err);
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
};

/**
 * Helper to sanitize input URL (extracts src from iframe snippets if pasted)
 */
export const sanitizeInputUrl = (rawInput: string): string => {
  if (!rawInput) return '';
  let trimmed = rawInput.trim();
  const iframeSrcMatch = trimmed.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
  if (iframeSrcMatch && iframeSrcMatch[1]) {
    trimmed = iframeSrcMatch[1].trim();
  }
  return trimmed;
};

/**
 * URL DOCUMENT SERVICE
 * Fetches and parses public documents (Google Docs, Google Slides, Google Drive, OneDrive, direct PDFs/DOCX/PPTX, Web Articles)
 * strictly following the 2-Layer architecture (Native Fetch -> ScrapingAnt Residential).
 */
export const extractFromPublicUrl = async (
  url: string,
  signal?: AbortSignal,
  onProgress?: (percent: number) => void
): Promise<UrlExtractionResult> => {
  if (!url || !url.trim()) {
    return {
      status: 'error',
      extractedText: '',
      message: 'URL tidak boleh kosong.'
    };
  }

  const cleanUrl = sanitizeInputUrl(url);

  try {
    if (onProgress) onProgress(20);

    // LAYER 1: Native Serverless Proxy Endpoint
    const response = await fetch('/api/fetch-public-doc', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ url: cleanUrl }),
      signal
    });

    if (onProgress) onProgress(50);

    if (response.ok) {
      const data = await response.json();

      if (data.status === 'bot_challenge_detected') {
        // LAYER 2: ScrapingAnt Fallback (Residential, browser=false matching user dashboard)
        const activeKey = await getActiveScrapingAntKey();
        if (activeKey && activeKey.key) {
          if (onProgress) onProgress(70);
          const antResult = await scrapeWithScrapingAnt(cleanUrl, {
            apiKey: activeKey.key,
            browser: false,
            proxyType: 'residential',
            signal,
          });

          const isCookieBlock = 
            antResult.extractedText?.includes("Cookies must be enabled") ||
            antResult.extractedText?.includes("Enable cookies for") ||
            antResult.extractedText?.includes("cookies are disabled");

          if (antResult.status === 'success' && antResult.extractedText && !isCookieBlock) {
            if (onProgress) onProgress(100);
            return {
              status: 'success',
              extractedText: antResult.extractedText,
              detectedDoi: antResult.detectedIdentifiers?.doi,
              detectedIsbn: antResult.detectedIdentifiers?.isbn,
              detectedIssn: antResult.detectedIdentifiers?.issn,
              detectedPmid: antResult.detectedIdentifiers?.pmid,
              detectedArxiv: antResult.detectedIdentifiers?.arxivId,
              fileName: `${(antResult.pageTitle || 'scraped_page').slice(0, 30)}.txt`,
              contentType: 'text/plain'
            };
          }
        }
      }

      if (data.status === 'success') {
        // CASE A: Plain text / HTML text returned directly
        if (!data.isBinary && typeof data.text === 'string') {
          const rawText = data.text;
          const isHtml = (data.contentType && data.contentType.includes('html')) || rawText.includes('<html');
          const cleanText = isHtml ? extractTextFromHtml(rawText) : rawText;
          const identifiers = scanForIdentifiers(cleanText);

          if (onProgress) onProgress(100);

          return {
            status: 'success',
            extractedText: cleanText,
            detectedDoi: identifiers.doi,
            detectedIsbn: identifiers.isbn,
            detectedIssn: identifiers.issn,
            detectedPmid: identifiers.pmid,
            detectedArxiv: identifiers.arxivId,
            fileName: data.fileName || 'document.txt',
            contentType: data.contentType || 'text/plain'
          };
        }

        // CASE B: Binary file returned as base64 (PDF, DOCX, PPTX)
        if (data.isBinary && data.base64) {
          const bytes = base64ToUint8Array(data.base64);
          const mimeType = data.contentType || 'application/octet-stream';
          const fileName = data.fileName || 'downloaded_document';
          const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mimeType });
          const file = new File([blob], fileName, { type: mimeType });

          if (onProgress) onProgress(70);

          // Use localExtractorService for 100% full text parsing
          const extraction = await extractTextFromFile(file, (p) => {
            if (onProgress) onProgress(70 + Math.floor(p * 0.28));
          });

          if (onProgress) onProgress(100);

          return {
            status: 'success',
            extractedText: extraction.extractedText || extraction.text || '',
            detectedDoi: extraction.detectedIdentifiers?.doi,
            detectedIsbn: extraction.detectedIdentifiers?.isbn,
            detectedIssn: extraction.detectedIdentifiers?.issn,
            detectedPmid: extraction.detectedIdentifiers?.pmid,
            detectedArxiv: extraction.detectedIdentifiers?.arxivId,
            fileName,
            contentType: mimeType,
            fileBlob: blob
          };
        }
      } else if (data.message) {
        throw new Error(data.message);
      }
    }

    // Direct browser fetch fallback
    try {
      const directRes = await fetch(cleanUrl, { signal });
      if (directRes.ok) {
        const text = await directRes.text();
        const isHtml = text.includes('<html') || text.includes('<!DOCTYPE');
        const cleanText = isHtml ? extractTextFromHtml(text) : text;
        const identifiers = scanForIdentifiers(cleanText);

        if (onProgress) onProgress(100);

        return {
          status: 'success',
          extractedText: cleanText,
          detectedDoi: identifiers.doi,
          detectedIsbn: identifiers.isbn,
          detectedIssn: identifiers.issn,
          detectedPmid: identifiers.pmid,
          detectedArxiv: identifiers.arxivId,
          fileName: 'remote_page.txt'
        };
      }
    } catch (_) {}

    // LAYER 2 Fallback: ScrapingAnt Residential
    try {
      const isCloudStorage = cleanUrl.includes('drive.google.com') || cleanUrl.includes('docs.google.com') || cleanUrl.includes('dropbox.com') || cleanUrl.includes('onedrive.live.com');
      if (!isCloudStorage && cleanUrl.startsWith('http')) {
        const activeKey = await getActiveScrapingAntKey();
        if (activeKey && activeKey.key) {
          if (onProgress) onProgress(70);
          const antResult = await scrapeWithScrapingAnt(cleanUrl, {
            apiKey: activeKey.key,
            browser: false,
            proxyType: 'residential',
            signal,
          });

          const isCookieBlock = 
            antResult.extractedText?.includes("Cookies must be enabled") ||
            antResult.extractedText?.includes("Enable cookies for") ||
            antResult.extractedText?.includes("cookies are disabled");

          if (antResult.status === 'success' && antResult.extractedText && !isCookieBlock) {
            if (onProgress) onProgress(100);
            return {
              status: 'success',
              extractedText: antResult.extractedText,
              detectedDoi: antResult.detectedIdentifiers?.doi,
              detectedIsbn: antResult.detectedIdentifiers?.isbn,
              detectedIssn: antResult.detectedIdentifiers?.issn,
              detectedPmid: antResult.detectedIdentifiers?.pmid,
              detectedArxiv: antResult.detectedIdentifiers?.arxivId,
              fileName: `${(antResult.pageTitle || 'scraped_page').slice(0, 30)}.txt`,
              contentType: 'text/plain'
            };
          }
        }
      }
    } catch (_) {}

    throw new Error('All web extraction methods failed for this URL.');

  } catch (err: any) {
    if (signal?.aborted) {
      return {
        status: 'error',
        extractedText: '',
        message: 'Proses ekstraksi tautan dibatalkan.'
      };
    }

    console.error('extractFromPublicUrl error:', err);
    return {
      status: 'error',
      extractedText: '',
      message: err.message || 'Gagal membaca dokumen dari URL publik.'
    };
  }
};
