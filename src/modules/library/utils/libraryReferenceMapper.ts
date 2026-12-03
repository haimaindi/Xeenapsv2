import { LibraryItem, LiteratureArticle } from '@logic/types';

export const normalizeDoiValue = (rawDoi?: string): string => {
  if (!rawDoi) return '';
  return rawDoi.replace(/^https?:\/\/doi\.org\//i, '').trim();
};

export const mapLibraryItemToLiteratureArticle = (libItem: LibraryItem): LiteratureArticle => {
  const cleanDoi = normalizeDoiValue(libItem.doi || libItem.identifiers?.doi);
  const parsedYear = parseInt(String(libItem.year || ''), 10);
  const year = Number.isFinite(parsedYear) && parsedYear > 0 ? parsedYear : 0;
  const venue =
    libItem.journalName ||
    libItem.pubInfo?.journal ||
    libItem.publisher ||
    libItem.category ||
    '';
  const fallbackUrl =
    (libItem.url || '').trim() || (cleanDoi ? `https://doi.org/${cleanDoi}` : '');

  return {
    paperId: `lib_${libItem.id}`,
    libraryItemId: libItem.id,
    title: libItem.title || 'Untitled Collection',
    authors: Array.isArray(libItem.authors)
      ? libItem.authors.filter(Boolean).map((name) => ({ name }))
      : [],
    year,
    doi: cleanDoi,
    isbn: libItem.isbn || libItem.identifiers?.isbn || undefined,
    url: fallbackUrl,
    venue,
    citationCount: 0,
    abstract: libItem.abstract || '',
    sourceApi: 'Library',
  };
};

export const isSameArticleAsLibraryItem = (
  item?: {
    id?: string;
    doi?: string;
    title?: string;
    identifiers?: { doi?: string };
  } | null,
  candidate?: LiteratureArticle | null
): boolean => {
  if (!item || !candidate) return false;

  const itemLibraryId = (item.id || '').trim();
  if (
    itemLibraryId &&
    candidate.libraryItemId &&
    candidate.libraryItemId === itemLibraryId
  ) {
    return true;
  }

  const rawItemDoi = item.doi || item.identifiers?.doi;
  const itemDoi = normalizeDoiValue(rawItemDoi).toLowerCase();
  const candDoi = normalizeDoiValue(candidate.doi).toLowerCase();
  if (itemDoi && candDoi && itemDoi === candDoi) {
    return true;
  }

  const itemTitle = (item.title || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  const candTitle = (candidate.title || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
  if (itemTitle && candTitle && itemTitle.length >= 8 && itemTitle === candTitle) {
    return true;
  }

  return false;
};

export const isDuplicateReference = (
  existingList: LiteratureArticle[],
  candidate: LiteratureArticle
): boolean => {
  const candLibraryId = (candidate.libraryItemId || '').trim();
  const candPaperId = (candidate.paperId || '').trim();
  const candDoi = normalizeDoiValue(candidate.doi).toLowerCase();
  const candTitle = (candidate.title || '').trim().toLowerCase();

  return existingList.some((existing) => {
    if (candLibraryId && existing.libraryItemId && existing.libraryItemId === candLibraryId) {
      return true;
    }
    if (candPaperId && existing.paperId && existing.paperId === candPaperId) {
      return true;
    }
    const existingDoi = normalizeDoiValue(existing.doi).toLowerCase();
    if (candDoi && existingDoi && candDoi === existingDoi) {
      return true;
    }
    const existingTitle = (existing.title || '').trim().toLowerCase();
    if (candTitle && existingTitle && candTitle === existingTitle) {
      return true;
    }
    return false;
  });
};

export const formatReferenceCitationText = (art: LiteratureArticle): string => {
  const authorsStr =
    art.authors && art.authors.length > 0
      ? art.authors
          .map((a) => a.name)
          .slice(0, 3)
          .join(', ') + (art.authors.length > 3 ? ' et al.' : '')
      : 'Anonymous';
  const yearStr = art.year ? `(${art.year})` : '';
  const venueStr = art.venue ? `${art.venue}.` : '';
  const doiStr = art.doi ? `DOI: https://doi.org/${art.doi}` : '';
  return `${authorsStr} ${yearStr}. ${art.title}. ${venueStr} ${doiStr}`.trim();
};
