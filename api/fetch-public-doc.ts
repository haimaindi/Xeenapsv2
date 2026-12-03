/**
 * VERCEL SERVERLESS FUNCTION: /api/fetch-public-doc
 * Fetches public documents from Google Drive, Google Docs, Google Slides,
 * Microsoft OneDrive (Embed-to-Download & Shares API with Iframe Sniffer),
 * TeraBox API Resolver, Dropbox, and direct public web links / HTML articles.
 * Bypasses browser-side CORS restrictions by executing server-to-server.
 */

function decodeHtmlEntities(str: string): string {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function extractWebMetadata(html: string): string {
  let metaInfo = '';

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    metaInfo += `WEBSITE_TITLE: ${decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim())}\n`;
  }

  const metaMappings = [
    { name: 'citation_doi', label: 'PRIMARY_DOI' },
    { name: 'dc.identifier', label: 'PRIMARY_DOI' },
    { name: 'prism.doi', label: 'PRIMARY_DOI' },
    { name: 'doi', label: 'PRIMARY_DOI' },
    { name: 'citation_title', label: 'WEBSITE_TITLE' },
    { name: 'citation_author', label: 'WEBSITE_AUTHOR' },
    { name: 'citation_publisher', label: 'WEBSITE_PUBLISHER' },
    { name: 'citation_journal_title', label: 'WEBSITE_JOURNAL' },
    { name: 'citation_publication_date', label: 'WEBSITE_PUB_DATE' },
    { name: 'citation_abstract', label: 'ABSTRACT' },
    { name: 'og:title', label: 'WEBSITE_TITLE' },
    { name: 'og:site_name', label: 'WEBSITE_PUBLISHER' },
    { property: 'og:title', label: 'WEBSITE_TITLE' },
    { property: 'og:site_name', label: 'WEBSITE_PUBLISHER' }
  ];

  metaMappings.forEach(map => {
    const attr = map.name ? `name=["']${map.name}["']` : `property=["']${map.property}["']`;
    const regex1 = new RegExp(`<meta[^>]*${attr}[^>]*content=["']([^"']+)["']`, 'i');
    const regex2 = new RegExp(`<meta[^>]*content=["']([^"']+)["'][^>]*${attr}`, 'i');

    const match = html.match(regex1) || html.match(regex2);
    if (match && match[1] && !metaInfo.includes(`${map.label}:`)) {
      metaInfo += `${map.label}: ${decodeHtmlEntities(match[1].trim())}\n`;
    }
  });

  return metaInfo;
}

function cleanHtmlToText(html: string): string {
  if (!html) return '';
  const metadata = extractWebMetadata(html);

  const body = html
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<noscript\b[^<]*(?:(?!<\/noscript>)<[^<]*)*<\/noscript>/gi, '')
    .replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '')
    .replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '')
    .replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '')
    .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
    .replace(/<(?:h[1-6]|p|div|tr|li|blockquote)[^>]*>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\r\n|\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n\s*\n+/g, '\n\n')
    .trim();

  return metadata ? `${metadata}\n\n${body}` : body;
}

function isBlocked(text: string, html: string): boolean {
  if (!text || text.length < 200) return true;
  const criticalBlocked = [
    "access denied", "cloudflare", "security check", "captcha", "bot detection", "robot check",
    "cookies must be enabled", "enable cookies", "cookies are disabled", "please enable cookies",
    "enable javascript and cookies"
  ];
  const textLower = text.toLowerCase();
  const htmlLower = (html || '').toLowerCase();
  if (text.length < 2000) {
    return criticalBlocked.some(keyword => textLower.includes(keyword) || htmlLower.includes(keyword));
  }
  return criticalBlocked.some(keyword => textLower.includes(keyword));
}

async function resolveAcademicFallback(url: string): Promise<string | null> {
  try {
    let doiMatch = url.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i);
    let pmidMatch = url.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i) || url.match(/\/pmid\/(\d+)/i);
    let pmcMatch = url.match(/PMC(\d+)/i) || url.match(/pmc\.ncbi\.nlm\.nih\.gov\/articles\/(\d+)/i);

    // 1. PMC (PubMed Central) Resolver
    if (pmcMatch) {
      const pmcNumericId = pmcMatch[1];
      const pmcId = `PMC${pmcNumericId}`;
      const ncbiUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pmc&id=${pmcNumericId}&retmode=json`;
      const res = await fetch(ncbiUrl);
      if (res.ok) {
        const data: any = await res.json();
        const item = data?.result?.[pmcNumericId];
        if (item) {
          const title = (item.title || '').replace(/\.$/, '');
          const authors = (item.authors || []).map((a: any) => a.name).join(', ');
          const journal = item.fulljournalname || item.source || '';
          const pubdate = item.pubdate || '';
          let doi = '';
          const articleIds = item.articleids || [];
          const doiObj = articleIds.find((idObj: any) => idObj.idtype === 'doi');
          if (doiObj) doi = doiObj.value;

          // If DOI is found, attempt to retrieve full abstract via OpenAlex
          let abstract = '';
          if (doi) {
            try {
              const oaRes = await fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, {
                headers: { 'User-Agent': 'mailto:admin@xeenaps.app' }
              });
              if (oaRes.ok) {
                const oaItem: any = await oaRes.json();
                if (oaItem.abstract_inverted_index) {
                  const words: { word: string; pos: number }[] = [];
                  Object.entries(oaItem.abstract_inverted_index).forEach(([word, positions]: [string, any]) => {
                    positions.forEach((pos: number) => words.push({ word, pos }));
                  });
                  words.sort((a, b) => a.pos - b.pos);
                  abstract = words.map(w => w.word).join(' ');
                }
              }
            } catch (_) {}
          }

          let formatted = `WEBSITE_TITLE: ${title}\nPRIMARY_PMC: ${pmcId}\n`;
          if (doi) formatted += `PRIMARY_DOI: ${doi}\n`;
          if (authors) formatted += `WEBSITE_AUTHOR: ${authors}\n`;
          if (journal) formatted += `WEBSITE_PUBLISHER: ${journal}\n`;
          if (pubdate) formatted += `WEBSITE_PUB_DATE: ${pubdate}\n`;
          if (abstract) formatted += `\nABSTRACT:\n${abstract}`;
          return formatted;
        }
      }
    }

    if (doiMatch) {
      const doi = doiMatch[0].replace(/#.*$/, '').replace(/\?.*$/, '').replace(/&.*$/, '');
      const openAlexUrl = `https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`;
      const res = await fetch(openAlexUrl, {
        headers: { 'User-Agent': 'mailto:admin@xeenaps.app' }
      });
      if (res.ok) {
        const item: any = await res.json();
        const title = item.title || '';
        const authors = (item.authorships || []).map((a: any) => a.author?.display_name).filter(Boolean).join(', ');
        const journal = item.primary_location?.source?.display_name || item.host_venue?.display_name || '';
        const year = item.publication_year ? String(item.publication_year) : '';
        let abstract = '';
        if (item.abstract_inverted_index) {
          const words: { word: string; pos: number }[] = [];
          Object.entries(item.abstract_inverted_index).forEach(([word, positions]: [string, any]) => {
            positions.forEach((pos: number) => words.push({ word, pos }));
          });
          words.sort((a, b) => a.pos - b.pos);
          abstract = words.map(w => w.word).join(' ');
        }
        let formatted = `WEBSITE_TITLE: ${title}\nPRIMARY_DOI: ${doi}\n`;
        if (authors) formatted += `WEBSITE_AUTHOR: ${authors}\n`;
        if (journal) formatted += `WEBSITE_PUBLISHER: ${journal}\n`;
        if (year) formatted += `WEBSITE_PUB_DATE: ${year}\n`;
        if (abstract) formatted += `\nABSTRACT:\n${abstract}`;
        return formatted;
      }
    } else if (pmidMatch) {
      const pmid = pmidMatch[1];
      const ncbiUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`;
      const res = await fetch(ncbiUrl);
      if (res.ok) {
        const data: any = await res.json();
        const item = data?.result?.[pmid];
        if (item) {
          const title = (item.title || '').replace(/\.$/, '');
          const authors = (item.authors || []).map((a: any) => a.name).join(', ');
          const journal = item.fulljournalname || item.source || '';
          const pubdate = item.pubdate || '';
          let doi = '';
          const articleIds = item.articleids || [];
          const doiObj = articleIds.find((idObj: any) => idObj.idtype === 'doi');
          if (doiObj) doi = doiObj.value;

          let formatted = `WEBSITE_TITLE: ${title}\nPRIMARY_PMID: ${pmid}\n`;
          if (doi) formatted += `PRIMARY_DOI: ${doi}\n`;
          if (authors) formatted += `WEBSITE_AUTHOR: ${authors}\n`;
          if (journal) formatted += `WEBSITE_PUBLISHER: ${journal}\n`;
          if (pubdate) formatted += `WEBSITE_PUB_DATE: ${pubdate}\n`;
          return formatted;
        }
      }
    }
  } catch (err) {
    console.warn('Academic fallback warning:', err);
  }
  return null;
}

function sanitizeUrl(rawInput: string): string {
  if (!rawInput) return '';
  let trimmed = rawInput.trim();
  const iframeMatch = trimmed.match(/<iframe\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/i);
  if (iframeMatch && iframeMatch[1]) {
    trimmed = iframeMatch[1].trim();
  }
  return trimmed;
}

function isBlockedPrivateHost(hostname: string): boolean {
  const host = (hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return true;
  }
  // IPv4 private / loopback / link-local ranges
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  if (host.startsWith('fe80:') || host.startsWith('fc') || host.startsWith('fd')) {
    return true;
  }
  return false;
}

function validateExternalHttpUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (isBlockedPrivateHost(parsed.hostname)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function resolveOneDriveUrl(url: string): string {
  // If it's an embed URL, directly convert to download
  if (url.includes('onedrive.live.com/embed') || url.includes('onedrive.live.com/embed.aspx')) {
    return url.replace('/embed.aspx', '/download.aspx').replace('/embed', '/download');
  }
  if (url.includes('onedrive.live.com/view') || url.includes('onedrive.live.com/view.aspx')) {
    return url.replace('/view.aspx', '/download.aspx').replace('/view', '/download');
  }
  if (url.includes('resid=') && url.includes('authkey=') && url.includes('onedrive.live.com')) {
    return url.replace(/\/(embed|view)(\.aspx)?/, '/download$2');
  }
  // Otherwise use Microsoft Graph Shares API
  const b64 = Buffer.from(url).toString('base64')
    .replace(/=+$/, '')
    .replace(/\//g, '_')
    .replace(/\+/g, '-');
  return `https://api.onedrive.com/v1.0/shares/u!${b64}/root/content`;
}

function detectBinaryMimeFromMagicBytes(
  buffer: Buffer,
  currentContentType: string,
  currentFileName: string
): { contentType: string; fileName: string } {
  let contentType = currentContentType || 'application/octet-stream';
  let fileName = currentFileName || 'document';

  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    contentType = 'application/pdf';
    if (!fileName.toLowerCase().endsWith('.pdf')) {
      fileName = `${fileName.replace(/\.[^.]+$/, '')}.pdf`;
    }
    return { contentType, fileName };
  }

  if (buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04) {
    if (buffer.includes('word/document.xml') || buffer.includes('word/')) {
      contentType = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      if (!fileName.toLowerCase().endsWith('.docx')) {
        fileName = `${fileName.replace(/\.[^.]+$/, '')}.docx`;
      }
      return { contentType, fileName };
    }
    if (buffer.includes('ppt/presentation.xml') || buffer.includes('ppt/slides/')) {
      contentType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      if (!fileName.toLowerCase().endsWith('.pptx')) {
        fileName = `${fileName.replace(/\.[^.]+$/, '')}.pptx`;
      }
      return { contentType, fileName };
    }
  }

  return { contentType, fileName };
}

function isGoogleLoginOrRestrictedHtml(html: string): boolean {
  const lower = (html || '').toLowerCase();
  return (
    lower.includes('accounts.google.com/servicelogin') ||
    lower.includes('accounts.google.com/v3/signin') ||
    lower.includes('you need access') ||
    lower.includes('request access')
  );
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let targetUrl = '';
  let exportFormat = 'original';
  if (req.method === 'POST') {
    targetUrl = req.body?.url || '';
    exportFormat = String(req.body?.exportFormat || 'original').toLowerCase();
  } else if (req.method === 'GET') {
    targetUrl = req.query?.url || '';
    exportFormat = String(req.query?.exportFormat || 'original').toLowerCase();
  }

  if (!targetUrl || typeof targetUrl !== 'string') {
    return res.status(400).json({ status: 'error', message: 'Missing target URL' });
  }

  targetUrl = sanitizeUrl(targetUrl);
  const validatedUrl = validateExternalHttpUrl(targetUrl);
  if (!validatedUrl) {
    return res.status(400).json({ status: 'error', message: 'Invalid or disallowed URL scheme/host.' });
  }
  targetUrl = validatedUrl;

  // Classify URL for the Three-Tier Policy
  const gDocMatch = targetUrl.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  const gSlideMatch = targetUrl.match(/docs\.google\.com\/presentation\/d\/([a-zA-Z0-9_-]+)/);
  const gSheetMatch = targetUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  const gDriveMatch = targetUrl.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:[^#]*&)?id=)([a-zA-Z0-9_-]+)/);

  const isCloudStorage = gDocMatch || gSlideMatch || gSheetMatch || gDriveMatch ||
    targetUrl.includes('1drv.ms') || targetUrl.includes('onedrive.live.com') || targetUrl.includes('sharepoint.com') ||
    targetUrl.includes('dropbox.com') ||
    targetUrl.includes('terabox.com') || targetUrl.includes('1024terabox.com') || targetUrl.includes('terabox.app') || targetUrl.includes('1024tera.com') || targetUrl.includes('teraboxlink.com') || targetUrl.includes('terasharelink.com');

  const hasDirectFileExtension = /\.(pdf|docx|pptx|txt|md|csv)(?:\?|$)/i.test(targetUrl);

  const isDocumentFile = isCloudStorage || hasDirectFileExtension;

  const doiMatch = targetUrl.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i);
  const pmidMatch = targetUrl.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i) || targetUrl.match(/\/pmid\/(\d+)/i);
  const pmcMatch = targetUrl.match(/PMC(\d+)/i) || targetUrl.match(/pmc\.ncbi\.nlm\.nih\.gov\/articles\/(\d+)/i);
  const isAcademic = doiMatch || pmidMatch || pmcMatch;

  // TIER B: Academic Identifiers (skip when caller specifically requested PDF viewer stream)
  if (isAcademic && exportFormat !== 'pdf') {
    const academicText = await resolveAcademicFallback(targetUrl);
    return res.status(200).json({
      status: 'success',
      isBinary: false,
      contentType: 'text/html',
      fileName: 'academic_metadata.txt',
      text: academicText || ''
    });
  }

  // TIER C: General Web URL / Articles (NO scraping, NO ScrapingAnt, fetch Title only as convenience)
  if (!isDocumentFile) {
    try {
      const titleRes = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html'
        }
      });
      if (titleRes.ok) {
        const html = await titleRes.text();
        const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch && titleMatch[1]) {
          const cleanTitle = decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, '').trim());
          return res.status(200).json({
            status: 'success',
            isBinary: false,
            contentType: 'text/html',
            fileName: 'web_metadata.txt',
            text: `WEBSITE_TITLE: ${cleanTitle}`
          });
        }
      }
    } catch (e) {
      console.warn('Fast title fetch failed for general web page:', e);
    }

    return res.status(200).json({
      status: 'success',
      isBinary: false,
      contentType: 'text/html',
      fileName: 'web_metadata.txt',
      text: ''
    });
  }

  // TIER A: Cloud Storage or Direct File Links (Full Extraction or PDF Viewer Export)
  let fetchUrl = targetUrl;
  let detectedType = 'application/octet-stream';
  let suggestedFileName = 'document';

  if (gDocMatch) {
    if (exportFormat === 'pdf') {
      fetchUrl = `https://docs.google.com/document/d/${gDocMatch[1]}/export?format=pdf`;
      detectedType = 'application/pdf';
      suggestedFileName = `gdoc_${gDocMatch[1]}.pdf`;
    } else {
      fetchUrl = `https://docs.google.com/document/d/${gDocMatch[1]}/export?format=txt`;
      detectedType = 'text/plain';
      suggestedFileName = `gdoc_${gDocMatch[1]}.txt`;
    }
  } else if (gSlideMatch) {
    if (exportFormat === 'pdf') {
      fetchUrl = `https://docs.google.com/presentation/d/${gSlideMatch[1]}/export/pdf`;
      detectedType = 'application/pdf';
      suggestedFileName = `gslides_${gSlideMatch[1]}.pdf`;
    } else {
      fetchUrl = `https://docs.google.com/presentation/d/${gSlideMatch[1]}/export/pptx`;
      detectedType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
      suggestedFileName = `gslides_${gSlideMatch[1]}.pptx`;
    }
  } else if (gSheetMatch) {
    fetchUrl = `https://docs.google.com/spreadsheets/d/${gSheetMatch[1]}/export?format=csv`;
    detectedType = 'text/csv';
    suggestedFileName = `gsheet_${gSheetMatch[1]}.csv`;
  } else if (gDriveMatch) {
    fetchUrl = `https://drive.google.com/uc?export=download&id=${gDriveMatch[1]}&confirm=t`;
    suggestedFileName = `gdrive_${gDriveMatch[1]}`;
  } 
  else if (targetUrl.includes('1drv.ms') || targetUrl.includes('onedrive.live.com') || targetUrl.includes('sharepoint.com')) {
    fetchUrl = resolveOneDriveUrl(targetUrl);
    suggestedFileName = 'onedrive_document';
  }
  else if (targetUrl.includes('dropbox.com')) {
    fetchUrl = targetUrl.replace('dl=0', 'dl=1');
    if (!fetchUrl.includes('dl=1')) {
      fetchUrl += (fetchUrl.includes('?') ? '&' : '?') + 'dl=1';
    }
  }
  else if (
    targetUrl.includes('terabox.com') ||
    targetUrl.includes('1024terabox.com') ||
    targetUrl.includes('terabox.app') ||
    targetUrl.includes('1024tera.com') ||
    targetUrl.includes('teraboxlink.com') ||
    targetUrl.includes('terasharelink.com')
  ) {
    const surlMatch = targetUrl.match(/(?:s\/|\bsurl=)(1?[a-zA-Z0-9_-]+)/);
    if (surlMatch) {
      const rawSurl = surlMatch[1];
      const cleanSurl = rawSurl.startsWith('1') ? rawSurl.substring(1) : rawSurl;
      
      try {
        const teraApiUrl = `https://www.1024tera.com/share/list?app_id=250528&shorturl=${cleanSurl}&root=1`;
        const teraRes = await fetch(teraApiUrl, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Referer': targetUrl
          }
        });
        if (teraRes.ok) {
          const teraData = await teraRes.json();
          const fileItem = teraData?.list?.[0];
          if (fileItem && fileItem.dlink) {
            const safeDlink = validateExternalHttpUrl(String(fileItem.dlink));
            if (safeDlink) {
              fetchUrl = safeDlink;
              suggestedFileName = fileItem.server_filename || 'terabox_document';
            }
          }
        }
      } catch (e) {
        console.warn('TeraBox API resolver warning:', e);
      }
    }
  }

  const fetchUpstream = async (urlToFetch: string) =>
    fetch(urlToFetch, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Referer': 'https://scholar.google.com/',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9,id;q=0.8',
        'Upgrade-Insecure-Requests': '1',
      },
      redirect: 'follow'
    });

  try {
    let upstreamRes = await fetchUpstream(fetchUrl);

    if (!upstreamRes.ok) {
      return res.status(upstreamRes.status).json({
        status: 'error',
        message:
          upstreamRes.status === 401 || upstreamRes.status === 403
            ? 'This document link is private or restricted. Please set sharing to "Anyone with the link" to view or extract it.'
            : `Failed to download document from public link (HTTP ${upstreamRes.status} ${upstreamRes.statusText})`
      });
    }

    let contentType = upstreamRes.headers.get('content-type') || detectedType;
    let contentDisposition = upstreamRes.headers.get('content-disposition') || '';
    let arrayBuffer = await upstreamRes.arrayBuffer();
    let buffer = Buffer.from(arrayBuffer);

    // Handle Google Drive large-file interstitial confirmation HTML by retrying via usercontent direct endpoint
    if (gDriveMatch && contentType.includes('text/html')) {
      const htmlPreview = buffer.toString('utf-8');
      if (isGoogleLoginOrRestrictedHtml(htmlPreview)) {
        return res.status(403).json({
          status: 'error',
          message: 'This Google Drive file is private or restricted. Please enable "Anyone with the link" access.'
        });
      }

      if (htmlPreview.includes('download-form') || htmlPreview.includes('confirm=') || htmlPreview.includes('uc-download-link')) {
        const usercontentUrl = `https://drive.usercontent.google.com/download?id=${gDriveMatch[1]}&export=download&confirm=t`;
        const retryRes = await fetchUpstream(usercontentUrl);
        if (retryRes.ok) {
          upstreamRes = retryRes;
          contentType = retryRes.headers.get('content-type') || detectedType;
          contentDisposition = retryRes.headers.get('content-disposition') || '';
          arrayBuffer = await retryRes.arrayBuffer();
          buffer = Buffer.from(arrayBuffer);
        }
      }
    }

    const filenameMatch = contentDisposition.match(/filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/);
    if (filenameMatch && filenameMatch[1]) {
      suggestedFileName = filenameMatch[1].replace(/['"]/g, '').trim();
    }

    if (contentType.includes('text/html')) {
      const rawHtml = buffer.toString('utf-8');
      if ((gDocMatch || gSlideMatch || gDriveMatch) && isGoogleLoginOrRestrictedHtml(rawHtml)) {
        return res.status(403).json({
          status: 'error',
          message: 'This Google file is private or requires sign-in. Please change sharing to "Anyone with the link".'
        });
      }
      const cleanedText = cleanHtmlToText(rawHtml);
      
      return res.status(200).json({
        status: 'success',
        isBinary: false,
        contentType: 'text/html',
        fileName: suggestedFileName,
        text: cleanedText
      });
    }

    if (contentType.includes('text/plain') || contentType.includes('text/csv')) {
      const textContent = buffer.toString('utf-8');
      return res.status(200).json({
        status: 'success',
        isBinary: false,
        contentType,
        fileName: suggestedFileName,
        text: textContent
      });
    }

    const detectedBinary = detectBinaryMimeFromMagicBytes(buffer, contentType, suggestedFileName);

    return res.status(200).json({
      status: 'success',
      isBinary: true,
      contentType: detectedBinary.contentType,
      fileName: detectedBinary.fileName,
      base64: buffer.toString('base64'),
      size: buffer.length
    });

  } catch (err: any) {
    console.error('Fetch public doc error:', err);
    return res.status(500).json({
      status: 'error',
      message: err.message || 'An error occurred while fetching the document from the public URL.'
    });
  }
}
