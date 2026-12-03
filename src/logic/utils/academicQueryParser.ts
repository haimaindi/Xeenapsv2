import { 
  AcademicSearchParams, 
  AcademicSearchField, 
  AcademicArticleType, 
  PicoQueryCriteria, 
  SpiderQueryCriteria,
  PeoQueryCriteria
} from '@logic/types';

/**
 * Common English wildcard replacements for '?' single-character wildcard
 */
const COMMON_WILDCARDS: Record<string, string> = {
  'wom?n': '(woman OR women)',
  'm?n': '(man OR men)',
  'behavio?r': '(behavior OR behaviour)',
  'colo?r': '(color OR colour)',
  'pediatric?': '(pediatric OR paediatric)',
  'orthopedic?': '(orthopedic OR orthopaedic)',
  'an?esthesia': '(anesthesia OR anaesthesia)',
  'tum?r': '(tumor OR tumour)',
  'organi?ation': '(organization OR organisation)',
  'analy?e': '(analyze OR analyse)'
};

/**
 * Expands wildcard expressions like '?' and cleans rogue characters
 */
export function expandWildcards(query: string): string {
  if (!query) return '';
  let processed = query.trim();

  // Replace known single-character wildcards
  for (const [pattern, replacement] of Object.entries(COMMON_WILDCARDS)) {
    const escaped = pattern.replace(/\?/g, '\\?');
    processed = processed.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), replacement);
  }

  // Generic single-char wildcard fallback (removes rogue ? if inside standard words)
  processed = processed.replace(/([a-zA-Z]{3,})\?([a-zA-Z]{2,})/g, '$1$2');

  return processed;
}

/**
 * Synthesizes a structured Boolean search query from PICO criteria
 * Format: ((Population) AND (Intervention) AND (Comparison) AND (Outcome))
 */
export function buildPicoQueryString(pico?: PicoQueryCriteria): string {
  if (!pico) return '';
  const parts: string[] = [];

  const wrapIfNeeded = (val?: string) => {
    if (!val) return '';
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('(') && trimmed.endsWith(')')) return trimmed;
    return `(${trimmed})`;
  };

  if (pico.population?.trim()) parts.push(wrapIfNeeded(pico.population));
  if (pico.intervention?.trim()) parts.push(wrapIfNeeded(pico.intervention));
  if (pico.comparison?.trim()) parts.push(wrapIfNeeded(pico.comparison));
  if (pico.outcome?.trim()) parts.push(wrapIfNeeded(pico.outcome));

  return parts.join(' AND ');
}

/**
 * Synthesizes a structured Boolean search query from SPIDER criteria
 * Format: ((Sample) AND (Phenomenon) AND (Design) AND (Evaluation) AND (ResearchType))
 */
export function buildSpiderQueryString(spider?: SpiderQueryCriteria): string {
  if (!spider) return '';
  const parts: string[] = [];

  const wrapIfNeeded = (val?: string) => {
    if (!val) return '';
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('(') && trimmed.endsWith(')')) return trimmed;
    return `(${trimmed})`;
  };

  if (spider.sample?.trim()) parts.push(wrapIfNeeded(spider.sample));
  if (spider.phenomenon?.trim()) parts.push(wrapIfNeeded(spider.phenomenon));
  if (spider.design?.trim()) parts.push(wrapIfNeeded(spider.design));
  if (spider.evaluation?.trim()) parts.push(wrapIfNeeded(spider.evaluation));
  if (spider.researchType?.trim()) parts.push(wrapIfNeeded(spider.researchType));

  return parts.join(' AND ');
}

/**
 * Synthesizes a structured Boolean search query from PEO criteria
 * Format: ((Population) AND (Exposure) AND (Outcome))
 */
export function buildPeoQueryString(peo?: PeoQueryCriteria): string {
  if (!peo) return '';
  const parts: string[] = [];

  const wrapIfNeeded = (val?: string) => {
    if (!val) return '';
    const trimmed = val.trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('(') && trimmed.endsWith(')')) return trimmed;
    return `(${trimmed})`;
  };

  if (peo.population?.trim()) parts.push(wrapIfNeeded(peo.population));
  if (peo.exposure?.trim()) parts.push(wrapIfNeeded(peo.exposure));
  if (peo.outcome?.trim()) parts.push(wrapIfNeeded(peo.outcome));

  return parts.join(' AND ');
}

export interface ParsedInlineQuery {
  rawQuery: string;
  cleanGlobalQuery: string;
  titleFilter?: string;
  authorFilter?: string;
  abstractFilter?: string;
  hasBoolean: boolean;
}

/**
 * Formats a search term for OpenAlex filter fields (such as title.search: or abstract.search:).
 * Translates Boolean OR to pipe '|' and removes superfluous outer brackets.
 * NOTE: DO NOT call encodeURIComponent here to avoid Double URL Encoding!
 */
export function formatFilterFieldTerm(term: string): string {
  let cleaned = term.trim();
  // Strip outer wrapping parenthesis: (A OR B) -> A OR B
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    cleaned = cleaned.substring(1, cleaned.length - 1).trim();
  }
  // OpenAlex filter syntax uses pipe '|' for OR
  cleaned = cleaned.replace(/\s+OR\s+/gi, '|');
  return cleaned;
}

/**
 * Parses user input queries to detect inline field targeting like 'title:(...)', 'author:(...)', 'abstract:(...)'
 */
export function parseInlineFieldQueries(rawInput: string): ParsedInlineQuery {
  let query = rawInput.trim();
  let titleFilter: string | undefined;
  let authorFilter: string | undefined;
  let abstractFilter: string | undefined;

  // 1. Detect title:(...) or title:"..." or title:term
  const titleMatch = query.match(/\btitle:\s*(?:\(([^)]+)\)|"([^"]+)"|(\S+))/i);
  if (titleMatch) {
    const rawVal = titleMatch[1] || titleMatch[2] || titleMatch[3] || '';
    titleFilter = formatFilterFieldTerm(rawVal);
    query = query.replace(titleMatch[0], '').trim();
  }

  // 2. Detect author:(...) or author:"..." or author:term
  const authorMatch = query.match(/\bauthor:\s*(?:\(([^)]+)\)|"([^"]+)"|(\S+))/i);
  if (authorMatch) {
    const rawVal = authorMatch[1] || authorMatch[2] || authorMatch[3] || '';
    authorFilter = formatFilterFieldTerm(rawVal);
    query = query.replace(authorMatch[0], '').trim();
  }

  // 3. Detect abstract:(...) or abstract:"..." or abstract:term
  const abstractMatch = query.match(/\babstract:\s*(?:\(([^)]+)\)|"([^"]+)"|(\S+))/i);
  if (abstractMatch) {
    const rawVal = abstractMatch[1] || abstractMatch[2] || abstractMatch[3] || '';
    abstractFilter = formatFilterFieldTerm(rawVal);
    query = query.replace(abstractMatch[0], '').trim();
  }

  // Clean trailing/leading boolean operators left behind after extraction
  query = query
    .replace(/^\s*(?:AND|OR|NOT)\s+/i, '')
    .replace(/\s+(?:AND|OR|NOT)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const hasBoolean = /\b(AND|OR|NOT)\b/.test(rawInput);

  return {
    rawQuery: rawInput,
    cleanGlobalQuery: query,
    titleFilter,
    authorFilter,
    abstractFilter,
    hasBoolean
  };
}

/**
 * Builds OpenAlex and CrossRef URL parameters according to selected target fields,
 * document types, PICO/SPIDER criteria, and boolean operators.
 */
export function buildOpenAlexRequestConfig(params: AcademicSearchParams): {
  searchQueryText?: string;
  isExactSearch: boolean;
  filters: string[];
  crossRefQuery: string;
} {
  let baseQuery = params.query.trim();

  // If in PICO, PEO, or SPIDER mode, prioritize structured criteria if provided
  if (params.searchMode === 'pico' && params.pico) {
    const picoStr = buildPicoQueryString(params.pico);
    if (picoStr) baseQuery = picoStr;
  } else if (params.searchMode === 'peo' && params.peo) {
    const peoStr = buildPeoQueryString(params.peo);
    if (peoStr) baseQuery = peoStr;
  } else if (params.searchMode === 'spider' && params.spider) {
    const spiderStr = buildSpiderQueryString(params.spider);
    if (spiderStr) baseQuery = spiderStr;
  }

  // Expand wildcards
  baseQuery = expandWildcards(baseQuery);

  // Check if query has truncation wildcard * or ?
  const hasWildcard = /[*?]/.test(baseQuery);

  // Parse any inline field syntax typed by user (e.g. title:(), author:())
  const inline = parseInlineFieldQueries(baseQuery);
  const activeSearchField = params.searchField || 'all';
  const filters: string[] = [];

  // 1. Open Access Filter
  if (params.openAccessOnly) {
    filters.push('is_oa:true');
  }

  // 2. Publication Year Filter
  if (params.yearStart && params.yearEnd) {
    filters.push(`publication_year:${params.yearStart}-${params.yearEnd}`);
  } else if (params.yearStart) {
    filters.push(`publication_year:>${params.yearStart - 1}`);
  } else if (params.yearEnd) {
    filters.push(`publication_year:<${params.yearEnd + 1}`);
  }

  // 3. Document / Article Types & Methodological Hedges
  const selectedTypes = params.articleTypes || [];
  const validTypes = selectedTypes.filter(t => t !== 'all');
  
  if (validTypes.length > 0) {
    // Official OpenAlex Physical Document Types
    const openAlexDocTypeMap: Record<string, string> = {
      'article': 'article',
      'book': 'book|book-chapter',
      'dissertation': 'dissertation',
      'review': 'review'
    };

    // Methodological Search Hedges (Study Designs)
    // NOTE: We do not restrict type:review for meta-analyses, because many top meta-analyses are published as type:article!
    const methodHedges: Record<string, string> = {
      'meta-analysis': '("meta-analysis" OR "meta analysis")',
      'systematic-review': '("systematic review" OR "systematic literature review")',
      'rct': '("randomized controlled trial" OR "randomised controlled trial" OR RCT)'
    };

    const docTypeFilters: string[] = [];
    const activeMethodHedges: string[] = [];

    validTypes.forEach(t => {
      if (openAlexDocTypeMap[t]) {
        docTypeFilters.push(openAlexDocTypeMap[t]);
      }
      if (methodHedges[t]) {
        activeMethodHedges.push(methodHedges[t]);
      }
    });

    if (docTypeFilters.length > 0) {
      const uniqueTypes = Array.from(new Set(docTypeFilters));
      filters.push(`type:${uniqueTypes.join('|')}`);
    }

    if (activeMethodHedges.length > 0) {
      const hedgeClause = activeMethodHedges.length === 1 
        ? activeMethodHedges[0] 
        : `(${activeMethodHedges.join(' OR ')})`;
      baseQuery = baseQuery ? `(${baseQuery}) AND ${hedgeClause}` : hedgeClause;
    }
  }

  // 4. Target Field Strategy (OpenAlex Filters)
  let searchQueryText: string | undefined = undefined;
  let isExactSearch = hasWildcard;

  // Handle inline-extracted filters first if present
  if (inline.titleFilter) {
    const isFieldWildcard = /[*?]/.test(inline.titleFilter);
    filters.push(`${isFieldWildcard ? 'title.search.exact' : 'title.search'}:${inline.titleFilter}`);
  }
  if (inline.authorFilter) {
    filters.push(`raw_author_name.search:${inline.authorFilter}`);
  }
  if (inline.abstractFilter) {
    const isFieldWildcard = /[*?]/.test(inline.abstractFilter);
    filters.push(`${isFieldWildcard ? 'abstract.search.exact' : 'abstract.search'}:${inline.abstractFilter}`);
  }

  const queryToUse = inline.cleanGlobalQuery || baseQuery;

  if (queryToUse) {
    const termHasWildcard = /[*?]/.test(queryToUse);
    const formattedTerm = formatFilterFieldTerm(queryToUse);

    if (activeSearchField === 'title' && !inline.titleFilter) {
      filters.push(`${termHasWildcard ? 'title.search.exact' : 'title.search'}:${formattedTerm}`);
    } else if (activeSearchField === 'abstract' && !inline.abstractFilter) {
      filters.push(`${termHasWildcard ? 'abstract.search.exact' : 'abstract.search'}:${formattedTerm}`);
    } else if (activeSearchField === 'title_abstract') {
      filters.push(`${termHasWildcard ? 'default.search.exact' : 'default.search'}:${formattedTerm}`);
    } else if (activeSearchField === 'author' && !inline.authorFilter) {
      filters.push(`raw_author_name.search:${formattedTerm}`);
    } else {
      // General search across full text / all metadata
      searchQueryText = queryToUse;
      isExactSearch = termHasWildcard;
    }
  }

  const cleanCrossRefQuery = (baseQuery || '')
    .replace(/\b(AND|OR|NOT)\b/g, ' ')
    .replace(/[()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    searchQueryText,
    isExactSearch,
    filters,
    crossRefQuery: cleanCrossRefQuery || baseQuery
  };
}
