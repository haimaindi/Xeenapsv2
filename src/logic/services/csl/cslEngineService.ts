import CSL, { CslItem, CslName } from 'citeproc';
import { LibraryItem, PubInfo, Identifiers, SourceType } from '../../types/types';
import {
  CSL_LOCALES,
  CSL_STYLES,
  LANGUAGE_TO_LOCALE,
  SupportedCitationLanguage,
  SupportedCitationStyle,
} from './cslDefinitions';

export interface GenerateCitationOptions {
  pageLocator?: string | number | null;
}

export interface GeneratedCitationResult {
  parenthetical: string;
  narrative: string;
  bibliography: string;
  engine: 'csl-deterministic';
  style: SupportedCitationStyle;
  language: SupportedCitationLanguage;
  elapsedMs: number;
}

const CORPORATE_AUTHOR_REGEX =
  /\b(university|institute|institution|organization|organisation|association|society|ministry|department|council|committee|commission|agency|foundation|corporation|corp\.?|inc\.?|ltd\.?|group|consortium|center|centre|laboratory|lab|who|unesco|unicef|oecd|ieee|acm)\b/i;

const NARRATIVE_AND_TERM: Record<string, string> = {
  'en-US': 'and',
  'id-ID': 'dan',
  'fr-FR': 'et',
  'de-DE': 'und',
  'nl-NL': 'en',
};

const ET_AL_TERM: Record<string, string> = {
  'en-US': 'et al.',
  'id-ID': 'dkk.',
  'fr-FR': 'et al.',
  'de-DE': 'et al.',
  'nl-NL': 'et al.',
};

const parseJsonSafe = <T,>(raw: any, fallback: T): T => {
  if (!raw) return fallback;
  if (typeof raw === 'object') return raw as T;
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
};

export const parseAuthorToCslName = (rawName: string): CslName | null => {
  const clean = String(rawName || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return null;

  // Treat clear institutional / single-word acronym names as literal
  if (CORPORATE_AUTHOR_REGEX.test(clean) || (!clean.includes(',') && !clean.includes(' ') && clean === clean.toUpperCase() && clean.length > 1)) {
    return { literal: clean };
  }

  // "Family, Given [Middle]" format
  if (clean.includes(',')) {
    const [familyPart, ...rest] = clean.split(',');
    const family = familyPart.trim();
    const given = rest.join(',').trim();
    if (family && given) {
      return { family, given };
    }
    if (family) {
      return { literal: family };
    }
  }

  const tokens = clean.split(' ').filter(Boolean);
  if (tokens.length === 1) {
    return { family: tokens[0] };
  }

  // Handle common surname particles (e.g. van der Berg, de Vries, bin Ahmad)
  const particles = new Set(['van', 'von', 'der', 'den', 'de', 'del', 'della', 'la', 'le', 'du', 'da', 'dos', 'das', 'al', 'bin', 'binti']);
  let splitIdx = tokens.length - 1;
  while (splitIdx > 1 && particles.has(tokens[splitIdx - 1].toLowerCase())) {
    splitIdx -= 1;
  }

  const given = tokens.slice(0, splitIdx).join(' ');
  const family = tokens.slice(splitIdx).join(' ');
  return { given, family };
};

const parseDateParts = (fullDate?: string, year?: string): CslItem['issued'] | undefined => {
  const rawFull = String(fullDate || '').trim();
  const rawYear = String(year || '').trim();

  if (rawFull) {
    // ISO YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = rawFull.match(/^(\d{4})(?:[-/](\d{1,2})(?:[-/](\d{1,2}))?)?/);
    if (isoMatch) {
      const y = Number(isoMatch[1]);
      const m = isoMatch[2] ? Number(isoMatch[2]) : undefined;
      const d = isoMatch[3] ? Number(isoMatch[3]) : undefined;
      if (y >= 1000 && y <= 2999) {
        const parts: number[] = [y];
        if (m && m >= 1 && m <= 12) {
          parts.push(m);
          if (d && d >= 1 && d <= 31) parts.push(d);
        }
        return { 'date-parts': [parts] };
      }
    }
  }

  const yearMatch = (rawYear || rawFull).match(/\b(1[0-9]{3}|2[0-9]{3})\b/);
  if (yearMatch) {
    return { 'date-parts': [[Number(yearMatch[1])]] };
  }

  return undefined;
};

const resolveCslType = (item: LibraryItem, pubInfo: PubInfo, identifiers: Identifiers): string => {
  const journal = (item.journalName || pubInfo.journal || '').trim();
  const isbn = (item.isbn || identifiers.isbn || '').trim();
  const issn = (item.issn || identifiers.issn || '').trim();
  const catTopic = `${item.category || ''} ${item.topic || ''}`.toLowerCase();

  if (catTopic.includes('thesis') || catTopic.includes('dissertation') || catTopic.includes('skripsi')) {
    return 'thesis';
  }
  if (catTopic.includes('conference') || catTopic.includes('proceedings') || catTopic.includes('symposium')) {
    return 'paper-conference';
  }
  if (journal || issn || item.pmid || identifiers.pmid) {
    return 'article-journal';
  }
  if (item.source === SourceType.BOOK || isbn) {
    return 'book';
  }
  if (item.source === SourceType.LINK && !item.doi && !identifiers.doi) {
    return 'webpage';
  }
  return 'article-journal';
};

export const mapLibraryItemToCsl = (item: LibraryItem): CslItem => {
  const pubInfo = parseJsonSafe<PubInfo>(item.pubInfo, {});
  const identifiers = parseJsonSafe<Identifiers>(item.identifiers, {});

  const rawAuthors: string[] = Array.isArray(item.authors)
    ? item.authors
    : typeof item.authors === 'string'
      ? String(item.authors)
          .split(/;|,\s+(?=[A-Z][a-z])/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const parsedAuthors = rawAuthors
    .map(parseAuthorToCslName)
    .filter((a): a is CslName => Boolean(a));

  const containerTitle = (item.journalName || pubInfo.journal || '').trim();
  const volume = (item.volume || pubInfo.vol || '').trim();
  const issue = (item.issue || pubInfo.issue || '').trim();
  const page = (item.pages || pubInfo.pages || '').trim();
  const doi = (item.doi || identifiers.doi || '').trim().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  const isbn = (item.isbn || identifiers.isbn || '').trim();
  const issn = (item.issn || identifiers.issn || '').trim();
  const pmid = (item.pmid || identifiers.pmid || '').trim();
  const issued = parseDateParts(item.fullDate, item.year);
  const cslType = resolveCslType(item, pubInfo, identifiers);

  const cslItem: CslItem = {
    id: item.id || 'item-1',
    type: cslType,
    title: (item.title || 'Untitled Document').trim(),
  };

  if (parsedAuthors.length > 0) cslItem.author = parsedAuthors;
  if (issued) cslItem.issued = issued;
  if (containerTitle) cslItem['container-title'] = containerTitle;
  if (volume) cslItem.volume = volume;
  if (issue) cslItem.issue = issue;
  if (page) cslItem.page = page;
  if (item.publisher?.trim()) cslItem.publisher = item.publisher.trim();
  if (doi) cslItem.DOI = doi;
  if (isbn) cslItem.ISBN = isbn;
  if (issn) cslItem.ISSN = issn;
  if (pmid) cslItem.PMID = pmid;
  if (item.url?.trim() && /^https?:\/\//i.test(item.url.trim())) {
    cslItem.URL = item.url.trim();
  }

  return cslItem;
};

const stripHtmlTags = (html: string): string =>
  html.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#38;/g, '&').trim();

const formatShortNarrativeAuthors = (authors: CslName[] | undefined, localeKey: string, fallbackTitle: string): string => {
  if (!authors || authors.length === 0) {
    return fallbackTitle;
  }
  const surname = (a: CslName) => (a.literal || a.family || a.given || '').trim();
  const names = authors.map(surname).filter(Boolean);
  if (names.length === 0) return fallbackTitle;
  if (names.length === 1) return names[0];
  const andWord = NARRATIVE_AND_TERM[localeKey] || 'and';
  if (names.length === 2) return `${names[0]} ${andWord} ${names[1]}`;
  const etAlWord = ET_AL_TERM[localeKey] || 'et al.';
  return `${names[0]} ${etAlWord}`;
};

const cleanBibEntryHtml = (rawEntryHtml: string): string => {
  return String(rawEntryHtml || '')
    .replace(/<\/?div[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/\.\./g, '.')
    .trim();
};

const normalizeStyleName = (style: string): SupportedCitationStyle => {
  const s = (style || '').trim().toLowerCase();
  if (s.includes('apa')) return 'APA 7th Edition';
  if (s.includes('ieee')) return 'IEEE';
  if (s.includes('chicago')) return 'Chicago';
  if (s.includes('vancouver')) return 'Vancouver';
  if (s.includes('mla')) return 'MLA 9th Edition';
  return 'Harvard';
};

const normalizeLanguageName = (language: string): SupportedCitationLanguage => {
  const l = (language || '').trim().toLowerCase();
  if (l.startsWith('indones') || l === 'id') return 'Indonesian';
  if (l.startsWith('fren') || l === 'fr') return 'French';
  if (l.startsWith('germ') || l === 'de') return 'German';
  if (l.startsWith('dutc') || l === 'nl') return 'Dutch';
  return 'English';
};

export const generateDeterministicCitations = (
  item: LibraryItem,
  styleName: string = 'Harvard',
  languageName: string = 'English',
  options?: GenerateCitationOptions
): GeneratedCitationResult => {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const style = normalizeStyleName(styleName);
  const language = normalizeLanguageName(languageName);
  const localeKey = LANGUAGE_TO_LOCALE[language] || 'en-US';
  const styleXml = CSL_STYLES[style];
  const cslItem = mapLibraryItemToCsl(item);
  const cleanLocator =
    options?.pageLocator !== undefined && options?.pageLocator !== null
      ? String(options.pageLocator).trim()
      : '';

  const EngineCtor: typeof CSL.Engine = (CSL as any)?.Engine || (CSL as any)?.default?.Engine;
  if (!EngineCtor) {
    throw new Error('CSL Engine module unavailable.');
  }

  const sys = {
    retrieveLocale: (lang: string) => CSL_LOCALES[lang] || CSL_LOCALES[localeKey] || CSL_LOCALES['en-US'],
    retrieveItem: () => cslItem,
  };

  const engine = new EngineCtor(sys, styleXml, localeKey, true);
  engine.updateItems([cslItem.id]);

  const locatorClusterFields = cleanLocator
    ? { id: cslItem.id, locator: cleanLocator, label: 'page' }
    : { id: cslItem.id };

  // 1. Parenthetical Citation
  const rawParenthetical = engine.makeCitationCluster([locatorClusterFields]) || '';
  const parenthetical = stripHtmlTags(rawParenthetical);

  // 2. Narrative Citation
  const isNumericStyle = style === 'IEEE' || style === 'Vancouver';
  let narrative = '';
  if (isNumericStyle) {
    const shortAuthors = formatShortNarrativeAuthors(
      cslItem.author,
      localeKey,
      cslItem.title || 'Untitled'
    );
    narrative = `${shortAuthors} ${parenthetical}`.trim();
  } else {
    const authorOnly = stripHtmlTags(engine.makeCitationCluster([{ id: cslItem.id, 'author-only': true }]) || '');
    const suppressAuthor = stripHtmlTags(
      engine.makeCitationCluster([{ ...locatorClusterFields, 'suppress-author': true }]) || ''
    );
    const andWord = NARRATIVE_AND_TERM[localeKey] || 'and';
    const narrativeAuthor = authorOnly
      .replace(/\s+&\s+/g, ` ${andWord} `)
      .trim();

    if (narrativeAuthor && suppressAuthor) {
      const hasOuterParens = suppressAuthor.startsWith('(') && suppressAuthor.endsWith(')');
      const yearPart = hasOuterParens ? suppressAuthor : `(${suppressAuthor})`;
      narrative = `${narrativeAuthor} ${yearPart}`;
    } else {
      narrative = parenthetical;
    }
  }

  // 3. Rich-Text Bibliography
  const bibResult = engine.makeBibliography();
  const rawEntries = bibResult && Array.isArray(bibResult[1]) ? bibResult[1] : [];
  const bibliography = cleanBibEntryHtml(rawEntries[0] || cslItem.title || '');

  const elapsedMs = Math.max(
    1,
    Math.round(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) * 100) / 100
  );

  return {
    parenthetical,
    narrative,
    bibliography,
    engine: 'csl-deterministic',
    style,
    language,
    elapsedMs,
  };
};
