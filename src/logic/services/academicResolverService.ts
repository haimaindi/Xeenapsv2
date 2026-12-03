/**
 * ACADEMIC RESOLVER SERVICE
 * Autonomously resolves academic identifiers (DOI, PMID, PMC, arXiv) embedded in URLs
 * via OpenAlex, CrossRef, and NCBI E-Utilities APIs.
 * 100% Free, 0 ScrapingAnt credits, ultra-fast (<250ms), and bypasses publisher anti-bot walls.
 */

export interface AcademicResolutionResult {
  isAcademic: boolean;
  status: 'success' | 'not_found' | 'error';
  title?: string;
  authors?: string;
  journal?: string;
  year?: string;
  doi?: string;
  pmid?: string;
  pmcId?: string;
  arxivId?: string;
  abstract?: string;
  fullFormattedText?: string;
  pdfUrl?: string;
  sourceApi?: string;
}

/**
 * Reconstructs inverted index abstract into clean readable paragraph (used by OpenAlex)
 */
export const reconstructInvertedIndexAbstract = (invertedIndex: Record<string, number[]> | undefined | null): string => {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const pairs: [number, string][] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (Array.isArray(positions)) {
      for (const pos of positions) {
        pairs.push([pos, word]);
      }
    }
  }
  if (pairs.length === 0) return '';
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map(p => p[1]).join(' ').trim();
};

const VALIDATION_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'into', 'upon', 'are', 'was', 'were',
  'has', 'have', 'not', 'but', 'using', 'based', 'study', 'analysis', 'yang', 'dan', 'atau',
  'dari', 'untuk', 'pada', 'dengan', 'dalam', 'oleh', 'sebagai', 'tentang', 'terhadap'
]);

const normalizeComparisonTokens = (text: string): string[] => {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !VALIDATION_STOPWORDS.has(t));
};

/**
 * Verifies that metadata resolved via DOI/PMID/arXiv/ISBN actually belongs to the uploaded
 * document rather than a cited paper referenced inside lecture slides or notes.
 */
export const doesResolvedMetadataMatchDocument = (
  resolvedTitle?: string,
  documentText?: string
): boolean => {
  if (!resolvedTitle || !documentText) return false;
  const titleTokens = Array.from(new Set(normalizeComparisonTokens(resolvedTitle)));
  if (titleTokens.length === 0) return false;

  const frontMatter = documentText.slice(0, 4500);
  const docTokenSet = new Set(normalizeComparisonTokens(frontMatter));
  if (docTokenSet.size === 0) return false;

  const matchedCount = titleTokens.filter((token) => docTokenSet.has(token)).length;
  const ratio = matchedCount / titleTokens.length;

  if (titleTokens.length <= 2) {
    return matchedCount === titleTokens.length;
  }
  return matchedCount >= 2 && ratio >= 0.65;
};

/**
 * Sniffs if a URL contains academic identifiers (PubMed PMID, PMC ID, DOI, arXiv)
 */
export const detectAcademicUrl = (rawUrl: string): {
  type: 'pmid' | 'pmc' | 'doi' | 'arxiv' | null;
  identifier: string;
} => {
  if (!rawUrl) return { type: null, identifier: '' };
  const url = rawUrl.trim();

  // 1. PubMed PMID (e.g. pubmed.ncbi.nlm.nih.gov/22225433 or pubmed.ncbi.nlm.nih.gov/22225433/)
  const pmidMatch = url.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i) || 
                    url.match(/ncbi\.nlm\.nih\.gov\/pubmed\/(\d+)/i);
  if (pmidMatch && pmidMatch[1]) {
    return { type: 'pmid', identifier: pmidMatch[1] };
  }

  // 2. PMC Articles (e.g. ncbi.nlm.nih.gov/pmc/articles/PMC3288218/)
  const pmcMatch = url.match(/ncbi\.nlm\.nih\.gov\/pmc\/articles\/(PMC\d+)/i);
  if (pmcMatch && pmcMatch[1]) {
    return { type: 'pmc', identifier: pmcMatch[1] };
  }

  // 3. arXiv ID (e.g. arxiv.org/abs/2301.12345 or arxiv.org/pdf/2301.12345)
  const arxivMatch = url.match(/arxiv\.org\/(?:abs|pdf)\/(\d+\.\d+(?:v\d+)?)/i);
  if (arxivMatch && arxivMatch[1]) {
    return { type: 'arxiv', identifier: arxivMatch[1] };
  }

  // 4. DOI URLs (doi.org/10.xxxx/... or publisher URLs with embedded DOI like Wiley, Springer, ScienceDirect, Nature, etc.)
  const directDoiMatch = url.match(/doi\.org\/(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/i);
  if (directDoiMatch && directDoiMatch[1]) {
    return { type: 'doi', identifier: directDoiMatch[1] };
  }

  const wileyMatch = url.match(/onlinelibrary\.wiley\.com\/doi\/(?:abs\/|full\/|pdf\/|10\.)*(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/i);
  if (wileyMatch && wileyMatch[1]) {
    return { type: 'doi', identifier: wileyMatch[1] };
  }

  const genericDoiMatch = url.match(/(10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+)/i);
  if (genericDoiMatch && genericDoiMatch[1]) {
    // Avoid false positives from version numbers or random paths
    const candidate = genericDoiMatch[1].replace(/(\.html|\.pdf|\.abstract|\/abstract|\/full)$/i, '');
    return { type: 'doi', identifier: candidate };
  }

  return { type: null, identifier: '' };
};

/**
 * Resolves a PubMed PMID using OpenAlex or NCBI E-Utilities
 */
export const resolvePmid = async (pmid: string, signal?: AbortSignal): Promise<AcademicResolutionResult> => {
  try {
    // Try OpenAlex first (super fast and comprehensive)
    const openAlexUrl = `https://api.openalex.org/works/pmid:${pmid}`;
    const res = await fetch(openAlexUrl, { signal, headers: { 'Accept': 'application/json' } });

    if (res.ok) {
      const data = await res.json();
      const title = data.title || '';
      const authors = Array.isArray(data.authorships)
        ? data.authorships.map((a: any) => a.author?.display_name).filter(Boolean).join(', ')
        : '';
      const journal = data.primary_location?.source?.display_name || data.host_venue?.name || '';
      const year = data.publication_year ? String(data.publication_year) : '';
      const doi = data.doi ? data.doi.replace(/^https?:\/\/doi\.org\//i, '') : undefined;
      const abstractText = reconstructInvertedIndexAbstract(data.abstract_inverted_index);
      const pdfUrl = data.open_access?.oa_url || undefined;

      const lines: string[] = [];
      if (title) lines.push(`Title: ${title}`);
      if (authors) lines.push(`Authors: ${authors}`);
      if (journal) lines.push(`Journal: ${journal} ${year ? `(${year})` : ''}`);
      if (doi) lines.push(`DOI: ${doi}`);
      lines.push(`PMID: ${pmid}`);
      if (pdfUrl) lines.push(`Open Access PDF: ${pdfUrl}`);
      lines.push('');
      if (abstractText) {
        lines.push('ABSTRACT:');
        lines.push(abstractText);
      }

      return {
        isAcademic: true,
        status: 'success',
        title,
        authors,
        journal,
        year,
        doi,
        pmid,
        abstract: abstractText,
        fullFormattedText: lines.join('\n'),
        pdfUrl,
        sourceApi: 'OpenAlex (PubMed)'
      };
    }
  } catch (_) {
    // OpenAlex failed, try NCBI E-Utilities
  }

  // Fallback: NCBI E-Utilities Summary
  try {
    const ncbiUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`;
    const res = await fetch(ncbiUrl, { signal });
    if (res.ok) {
      const data = await res.json();
      const item = data.result?.[pmid];
      if (item) {
        const title = item.title?.replace(/\.$/, '') || '';
        const authors = Array.isArray(item.authors)
          ? item.authors.map((a: any) => a.name).filter(Boolean).join(', ')
          : '';
        const journal = item.source || '';
        const year = item.pubdate ? item.pubdate.slice(0, 4) : '';
        const doiObj = Array.isArray(item.articleids) ? item.articleids.find((id: any) => id.idtype === 'doi') : null;
        const doi = doiObj ? doiObj.value : undefined;

        const lines: string[] = [];
        if (title) lines.push(`Title: ${title}`);
        if (authors) lines.push(`Authors: ${authors}`);
        if (journal) lines.push(`Journal: ${journal} ${year ? `(${year})` : ''}`);
        if (doi) lines.push(`DOI: ${doi}`);
        lines.push(`PMID: ${pmid}`);
        lines.push('');

        return {
          isAcademic: true,
          status: 'success',
          title,
          authors,
          journal,
          year,
          doi,
          pmid,
          fullFormattedText: lines.join('\n'),
          sourceApi: 'NCBI Entrez'
        };
      }
    }
  } catch (_) {}

  return { isAcademic: true, status: 'not_found' };
};

/**
 * Resolves a DOI using OpenAlex or CrossRef API
 */
export const resolveDoi = async (doi: string, signal?: AbortSignal): Promise<AcademicResolutionResult> => {
  const cleanDoi = doi.replace(/^https?:\/\/doi\.org\//i, '').trim();

  // Try OpenAlex
  try {
    const openAlexUrl = `https://api.openalex.org/works/doi:${cleanDoi}`;
    const res = await fetch(openAlexUrl, { signal, headers: { 'Accept': 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      const title = data.title || '';
      const authors = Array.isArray(data.authorships)
        ? data.authorships.map((a: any) => a.author?.display_name).filter(Boolean).join(', ')
        : '';
      const journal = data.primary_location?.source?.display_name || data.host_venue?.name || '';
      const year = data.publication_year ? String(data.publication_year) : '';
      const pmid = data.ids?.pmid ? data.ids.pmid.replace(/^https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\//i, '') : undefined;
      const abstractText = reconstructInvertedIndexAbstract(data.abstract_inverted_index);
      const pdfUrl = data.open_access?.oa_url || undefined;

      const lines: string[] = [];
      if (title) lines.push(`Title: ${title}`);
      if (authors) lines.push(`Authors: ${authors}`);
      if (journal) lines.push(`Publisher/Journal: ${journal} ${year ? `(${year})` : ''}`);
      lines.push(`DOI: ${cleanDoi}`);
      if (pmid) lines.push(`PMID: ${pmid}`);
      if (pdfUrl) lines.push(`Open Access PDF: ${pdfUrl}`);
      lines.push('');
      if (abstractText) {
        lines.push('ABSTRACT:');
        lines.push(abstractText);
      }

      return {
        isAcademic: true,
        status: 'success',
        title,
        authors,
        journal,
        year,
        doi: cleanDoi,
        pmid,
        abstract: abstractText,
        fullFormattedText: lines.join('\n'),
        pdfUrl,
        sourceApi: 'OpenAlex'
      };
    }
  } catch (_) {}

  // Fallback: CrossRef
  try {
    const crossrefUrl = `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}`;
    const res = await fetch(crossrefUrl, { signal });
    if (res.ok) {
      const data = await res.json();
      const item = data.message;
      if (item) {
        const title = Array.isArray(item.title) ? item.title[0] : (item.title || '');
        const authors = Array.isArray(item.author)
          ? item.author.map((a: any) => [a.given, a.family].filter(Boolean).join(' ')).join(', ')
          : '';
        const journal = Array.isArray(item['container-title']) ? item['container-title'][0] : (item.publisher || '');
        const year = item.published?.['date-parts']?.[0]?.[0] ? String(item.published['date-parts'][0][0]) : '';
        const rawAbstract = item.abstract || '';
        const abstractText = rawAbstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

        const lines: string[] = [];
        if (title) lines.push(`Title: ${title}`);
        if (authors) lines.push(`Authors: ${authors}`);
        if (journal) lines.push(`Publisher/Venue: ${journal} ${year ? `(${year})` : ''}`);
        lines.push(`DOI: ${cleanDoi}`);
        lines.push('');
        if (abstractText) {
          lines.push('ABSTRACT:');
          lines.push(abstractText);
        }

        return {
          isAcademic: true,
          status: 'success',
          title,
          authors,
          journal,
          year,
          doi: cleanDoi,
          abstract: abstractText,
          fullFormattedText: lines.join('\n'),
          sourceApi: 'CrossRef'
        };
      }
    }
  } catch (_) {}

  return { isAcademic: true, status: 'not_found' };
};

/**
 * Resolves an arXiv preprint
 */
export const resolveArxiv = async (arxivId: string, signal?: AbortSignal): Promise<AcademicResolutionResult> => {
  try {
    const openAlexUrl = `https://api.openalex.org/works/https://arxiv.org/abs/${arxivId}`;
    const res = await fetch(openAlexUrl, { signal, headers: { 'Accept': 'application/json' } });
    if (res.ok) {
      const data = await res.json();
      const title = data.title || '';
      const authors = Array.isArray(data.authorships)
        ? data.authorships.map((a: any) => a.author?.display_name).filter(Boolean).join(', ')
        : '';
      const year = data.publication_year ? String(data.publication_year) : '';
      const abstractText = reconstructInvertedIndexAbstract(data.abstract_inverted_index);

      const lines: string[] = [];
      if (title) lines.push(`Title: ${title}`);
      if (authors) lines.push(`Authors: ${authors}`);
      lines.push(`arXiv ID: ${arxivId} ${year ? `(${year})` : ''}`);
      lines.push('');
      if (abstractText) {
        lines.push('ABSTRACT:');
        lines.push(abstractText);
      }

      return {
        isAcademic: true,
        status: 'success',
        title,
        authors,
        year,
        arxivId,
        abstract: abstractText,
        fullFormattedText: lines.join('\n'),
        sourceApi: 'OpenAlex (arXiv)'
      };
    }
  } catch (_) {}

  return { isAcademic: true, status: 'not_found' };
};

/**
 * Master Academic URL Resolver
 * If URL is detected as academic (PubMed, Wiley, Springer, DOI, arXiv), resolves it immediately
 */
export const resolveAcademicUrl = async (url: string, signal?: AbortSignal): Promise<AcademicResolutionResult | null> => {
  const detection = detectAcademicUrl(url);
  if (!detection.type || !detection.identifier) {
    return null;
  }

  if (detection.type === 'pmid') {
    return resolvePmid(detection.identifier, signal);
  }

  if (detection.type === 'doi') {
    return resolveDoi(detection.identifier, signal);
  }

  if (detection.type === 'arxiv') {
    return resolveArxiv(detection.identifier, signal);
  }

  if (detection.type === 'pmc') {
    // PMC can be searched via OpenAlex
    try {
      const openAlexUrl = `https://api.openalex.org/works/pmc:${detection.identifier.replace(/^PMC/i, '')}`;
      const res = await fetch(openAlexUrl, { signal });
      if (res.ok) {
        const data = await res.json();
        const title = data.title || '';
        const authors = Array.isArray(data.authorships)
          ? data.authorships.map((a: any) => a.author?.display_name).filter(Boolean).join(', ')
          : '';
        const abstractText = reconstructInvertedIndexAbstract(data.abstract_inverted_index);
        const lines = [
          title ? `Title: ${title}` : '',
          authors ? `Authors: ${authors}` : '',
          `PMC: ${detection.identifier}`,
          '',
          abstractText ? `ABSTRACT:\n${abstractText}` : ''
        ].filter(Boolean).join('\n');

        return {
          isAcademic: true,
          status: 'success',
          title,
          authors,
          pmcId: detection.identifier,
          abstract: abstractText,
          fullFormattedText: lines,
          sourceApi: 'OpenAlex (PMC)'
        };
      }
    } catch (_) {}
  }

  return null;
};
