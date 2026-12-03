import { LiteratureArticle, AcademicSearchParams } from '@logic/types';
import { reconstructInvertedIndexAbstract } from './academicResolverService';
import { buildOpenAlexRequestConfig } from '@logic/utils/academicQueryParser';

export interface AcademicSearchResponse {
  items: LiteratureArticle[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
  oaCount: number;
  source: string;
}

/**
 * CLIENT-SIDE ACADEMIC SEARCH SERVICE
 * Direct integration with OpenAlex API (Primary) & CrossRef (Fallback)
 * 100% Free, Zero Proxy, Zero Scraping, CORS-friendly, Ultra-Fast.
 * Supports:
 * - Target Fields: Title, Abstract, Title & Abstract, Author, Full-Text
 * - Article Types / Methodologies: Meta-Analysis, Systematic Review, RCT, Review, Article, Book, Dissertation
 * - PICO, PEO & SPIDER Frameworks with live Boolean synthesis
 * - Boolean Operators (AND, OR, NOT), Exact Phrases (""), and Truncation (*)
 */
export const searchAcademicPapers = async (
  params: AcademicSearchParams,
  signal?: AbortSignal
): Promise<AcademicSearchResponse> => {
  const {
    query,
    page = 1,
    limit = 15,
    sortBy = 'relevance'
  } = params;

  const config = buildOpenAlexRequestConfig(params);

  // If query and filters are empty, return early
  if (!config.searchQueryText && config.filters.length === 0 && !config.crossRefQuery) {
    return {
      items: [],
      totalCount: 0,
      page,
      limit,
      hasMore: false,
      oaCount: 0,
      source: 'none'
    };
  }

  // 1. PRIMARY ENGINE: OpenAlex API
  try {
    const queryParams = new URLSearchParams();
    if (config.searchQueryText) {
      if (config.isExactSearch) {
        queryParams.set('search.exact', config.searchQueryText);
      } else {
        queryParams.set('search', config.searchQueryText);
      }
    }
    queryParams.set('per_page', String(limit));
    queryParams.set('page', String(page));
    queryParams.set('mailto', 'admin@xeenaps.app'); // Polite pool for max throughput

    if (config.filters.length > 0) {
      queryParams.set('filter', config.filters.join(','));
    }

    if (sortBy === 'publication_date') {
      queryParams.set('sort', 'publication_date:desc');
    } else if (sortBy === 'cited_by_count') {
      queryParams.set('sort', 'cited_by_count:desc');
    }

    const openAlexUrl = `https://api.openalex.org/works?${queryParams.toString()}`;
    const response = await fetch(openAlexUrl, {
      signal,
      headers: {
        Accept: 'application/json'
      }
    });

    if (response.ok) {
      const data = await response.json();
      const meta = data.meta || {};
      const rawResults = Array.isArray(data.results) ? data.results : [];

      const parsedItems: LiteratureArticle[] = rawResults.map((work: any) => {
        const title = work.title || 'Untitled Publication';
        const authors = Array.isArray(work.authorships)
          ? work.authorships
              .map((a: any) => ({ name: a.author?.display_name || 'Anonymous' }))
              .filter((a: any) => Boolean(a.name))
          : [];
        const year = work.publication_year || 0;
        const rawDoi = work.doi ? work.doi.replace(/^https?:\/\/doi\.org\//i, '').trim() : '';
        const venue = work.primary_location?.source?.display_name || work.host_venue?.name || '';
        const citationCount = work.cited_by_count || 0;
        const abstract = reconstructInvertedIndexAbstract(work.abstract_inverted_index);

        const isOpenAccess = Boolean(work.open_access?.is_oa);
        const oaStatus = work.open_access?.oa_status || undefined;
        const pdfUrl = work.best_oa_location?.pdf_url || undefined;
        const oaLandingUrl = work.best_oa_location?.landing_page_url || work.open_access?.oa_url || undefined;
        
        // Priority URL: Direct PDF -> OA Landing Page -> DOI link -> OpenAlex ID
        const resolvedUrl = pdfUrl || oaLandingUrl || (rawDoi ? `https://doi.org/${rawDoi}` : work.id);

        return {
          paperId: work.id,
          title,
          authors,
          year,
          doi: rawDoi,
          venue,
          citationCount,
          abstract,
          isOpenAccess,
          oaStatus,
          pdfUrl,
          oaUrl: oaLandingUrl,
          url: resolvedUrl,
          sourceApi: 'OpenAlex'
        };
      });

      // PARTITIONING: Put Open Access articles first without dropping non-OA results
      const oaList = parsedItems.filter(item => item.isOpenAccess);
      const nonOaList = parsedItems.filter(item => !item.isOpenAccess);
      const prioritizedItems = [...oaList, ...nonOaList];

      const totalCount = meta.count || rawResults.length;
      const hasMore = page * limit < totalCount;

      return {
        items: prioritizedItems,
        totalCount,
        page,
        limit,
        hasMore,
        oaCount: oaList.length,
        source: 'OpenAlex'
      };
    } else {
      throw new Error(`OpenAlex HTTP ${response.status}: ${response.statusText}`);
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    console.warn('[AcademicSearchService] OpenAlex error, switching to CrossRef fallback:', err);
  }

  // 2. FALLBACK ENGINE: CrossRef Works API
  try {
    const crossrefParams = new URLSearchParams();
    const crQuery = config.crossRefQuery || config.searchQueryText || query.trim();

    if (params.searchField === 'title') {
      crossrefParams.set('query.title', crQuery);
    } else if (params.searchField === 'author') {
      crossrefParams.set('query.author', crQuery);
    } else {
      crossrefParams.set('query', crQuery);
    }

    crossrefParams.set('rows', String(limit));
    crossrefParams.set('offset', String((page - 1) * limit));
    crossrefParams.set('mailto', 'admin@xeenaps.app');

    // CrossRef filter parameters
    const crFilters: string[] = [];
    if (params.yearStart && params.yearEnd) {
      crFilters.push(`from-pub-date:${params.yearStart}-01-01`);
      crFilters.push(`until-pub-date:${params.yearEnd}-12-31`);
    } else if (params.yearStart) {
      crFilters.push(`from-pub-date:${params.yearStart}-01-01`);
    } else if (params.yearEnd) {
      crFilters.push(`until-pub-date:${params.yearEnd}-12-31`);
    }

    if (params.openAccessOnly) {
      crFilters.push('has-license:true');
    }

    if (crFilters.length > 0) {
      crossrefParams.set('filter', crFilters.join(','));
    }

    // CrossRef sorting
    if (sortBy === 'publication_date') {
      crossrefParams.set('sort', 'published');
      crossrefParams.set('order', 'desc');
    } else if (sortBy === 'cited_by_count') {
      crossrefParams.set('sort', 'is-referenced-by-count');
      crossrefParams.set('order', 'desc');
    }

    const crUrl = `https://api.crossref.org/works?${crossrefParams.toString()}`;
    const crRes = await fetch(crUrl, { signal });

    if (crRes.ok) {
      const crData = await crRes.json();
      const message = crData.message || {};
      const crItems = Array.isArray(message.items) ? message.items : [];

      const parsedItems: LiteratureArticle[] = crItems.map((item: any) => {
        const title = Array.isArray(item.title) ? item.title[0] : (item.title || 'Untitled Publication');
        const authors = Array.isArray(item.author)
          ? item.author.map((a: any) => ({
              name: [a.given, a.family].filter(Boolean).join(' ') || 'Anonymous'
            }))
          : [];
        const year = item.published?.['date-parts']?.[0]?.[0] || item.issued?.['date-parts']?.[0]?.[0] || 0;
        const doi = item.DOI || '';
        const venue = Array.isArray(item['container-title'])
          ? item['container-title'][0]
          : item.publisher || '';
        const citationCount = item['is-referenced-by-count'] || 0;
        const rawAbstract = item.abstract || '';
        const abstract = rawAbstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        const url = doi ? `https://doi.org/${doi}` : (item.URL || '');

        const hasLicense = Array.isArray(item.license) && item.license.length > 0;
        const pdfLink = Array.isArray(item.link)
          ? item.link.find((l: any) => l['content-type'] === 'application/pdf')?.URL
          : undefined;
        const isOpenAccess = Boolean(hasLicense || pdfLink);

        return {
          paperId: doi ? `cr_${doi}` : `cr_${Math.random().toString(36).substring(2, 9)}`,
          title,
          authors,
          year,
          doi,
          venue,
          citationCount,
          abstract,
          isOpenAccess,
          pdfUrl: pdfLink,
          url: pdfLink || url,
          sourceApi: 'CrossRef'
        };
      });

      const oaList = parsedItems.filter(item => item.isOpenAccess);
      const nonOaList = parsedItems.filter(item => !item.isOpenAccess);
      const prioritizedItems = params.openAccessOnly ? oaList : [...oaList, ...nonOaList];

      const totalCount = message['total-results'] || crItems.length;

      return {
        items: prioritizedItems,
        totalCount,
        page,
        limit,
        hasMore: page * limit < totalCount,
        oaCount: oaList.length,
        source: 'CrossRef (Fallback)'
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    console.error('[AcademicSearchService] All search providers failed:', err);
  }

  return {
    items: [],
    totalCount: 0,
    page,
    limit,
    hasMore: false,
    oaCount: 0,
    source: 'error'
  };
};

/**
 * Resolves a paper directly by DOI via OpenAlex with fallback to CrossRef.
 * Returns a standardized LiteratureArticle or null.
 */
export const fetchPaperByDoi = async (
  rawDoi: string,
  signal?: AbortSignal
): Promise<LiteratureArticle | null> => {
  if (!rawDoi || !rawDoi.trim()) return null;
  const cleanDoi = rawDoi.replace(/^https?:\/\/doi\.org\//i, '').trim();
  if (!cleanDoi) return null;

  // 1. OpenAlex Works API
  try {
    const openAlexUrl = `https://api.openalex.org/works/doi:${cleanDoi}?mailto=admin@xeenaps.app`;
    const res = await fetch(openAlexUrl, { signal, headers: { Accept: 'application/json' } });
    if (res.ok) {
      const work = await res.json();
      const title = work.title || 'Untitled Publication';
      const authors = Array.isArray(work.authorships)
        ? work.authorships
            .map((a: any) => ({ name: a.author?.display_name || 'Anonymous' }))
            .filter((a: any) => Boolean(a.name))
        : [];
      const year = work.publication_year || 0;
      const doi = work.doi ? work.doi.replace(/^https?:\/\/doi\.org\//i, '').trim() : cleanDoi;
      const venue = work.primary_location?.source?.display_name || work.host_venue?.name || '';
      const citationCount = work.cited_by_count || 0;
      const abstract = reconstructInvertedIndexAbstract(work.abstract_inverted_index);
      const isOpenAccess = Boolean(work.open_access?.is_oa);
      const oaStatus = work.open_access?.oa_status || undefined;
      const bestOa = work.best_oa_location || {};
      const pdfUrl = bestOa.pdf_url || (bestOa.is_oa && bestOa.landing_page_url) || work.open_access?.oa_url || undefined;
      const oaUrl = bestOa.landing_page_url || work.open_access?.oa_url || undefined;
      const targetUrl = pdfUrl || oaUrl || `https://doi.org/${cleanDoi}`;

      return {
        paperId: work.id || `openalex_${cleanDoi}`,
        title,
        authors,
        year,
        doi,
        venue,
        citationCount,
        abstract,
        isOpenAccess,
        oaStatus,
        pdfUrl,
        oaUrl,
        url: targetUrl,
        sourceApi: 'OpenAlex'
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  // 2. Fallback: CrossRef
  try {
    const crUrl = `https://api.crossref.org/works/${encodeURIComponent(cleanDoi)}?mailto=admin@xeenaps.app`;
    const crRes = await fetch(crUrl, { signal });
    if (crRes.ok) {
      const crData = await crRes.json();
      const item = crData?.message;
      if (item) {
        const title = Array.isArray(item.title) ? item.title[0] : (item.title || 'Untitled Publication');
        const authors = Array.isArray(item.author)
          ? item.author.map((a: any) => ({
              name: [a.given, a.family].filter(Boolean).join(' ') || 'Anonymous'
            }))
          : [];
        const year = item.published?.['date-parts']?.[0]?.[0] || item.issued?.['date-parts']?.[0]?.[0] || 0;
        const venue = Array.isArray(item['container-title'])
          ? item['container-title'][0]
          : item.publisher || '';
        const citationCount = item['is-referenced-by-count'] || 0;
        const rawAbstract = item.abstract || '';
        const abstract = rawAbstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

        return {
          paperId: `cr_${cleanDoi}`,
          title,
          authors,
          year,
          doi: cleanDoi,
          venue,
          citationCount,
          abstract,
          isOpenAccess: false,
          url: `https://doi.org/${cleanDoi}`,
          sourceApi: 'CrossRef'
        };
      }
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  return null;
};

