import {
  PublicationAuthor,
  PublicationAuthorRole,
  PublicationItem,
  PublicationStatus,
} from '@logic/types';

export const PUBLICATION_STATUS_OPTIONS: PublicationStatus[] = [
  PublicationStatus.DRAFT,
  PublicationStatus.SUBMITTED,
  PublicationStatus.UNDER_REVIEW,
  PublicationStatus.REVISION,
  PublicationStatus.ACCEPTED,
  PublicationStatus.PUBLISHED,
];

export const PUBLICATION_TYPE_OPTIONS: string[] = [
  'Journal',
  'Book',
  'Book Chapter',
  'Conference Proceeding',
  'Intellectual Property / HKI',
  'Other',
];

export const PUBLICATION_INDEXING_OPTIONS: string[] = [
  'Scopus',
  'SINTA',
  'Web of Science',
  'DOAJ',
  'Google Scholar',
  'Non-Indexed',
];

export const PUBLICATION_RANK_OPTIONS: string[] = [
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'SINTA 1',
  'SINTA 2',
  'SINTA 3',
  'SINTA 4',
  'SINTA 5',
  'SINTA 6',
  'National',
  'International',
];

export const PUBLICATION_DOMAIN_OPTIONS: string[] = [
  'Health & Medicine',
  'Engineering & Technology',
  'Computer Science & AI',
  'Natural Sciences',
  'Social Sciences',
  'Economics & Business',
  'Education',
  'Humanities & Arts',
  'Law & Public Policy',
  'Agriculture & Environment',
];

export const PUBLICATION_AUTHOR_ROLE_OPTIONS: PublicationAuthorRole[] = [
  'First Author',
  'Corresponding Author',
  'Co-Author',
];

export const getPublicationStatusClass = (
  status?: PublicationStatus | string
): string => {
  switch (status) {
    case PublicationStatus.PUBLISHED:
      return 'bg-emerald-50 text-emerald-700 border-emerald-300';
    case PublicationStatus.ACCEPTED:
      return 'bg-indigo-50 text-indigo-700 border-indigo-300';
    case PublicationStatus.REVISION:
      return 'bg-orange-50 text-orange-800 border-orange-300';
    case PublicationStatus.UNDER_REVIEW:
      return 'bg-yellow-50 text-yellow-800 border-yellow-300';
    case PublicationStatus.SUBMITTED:
      return 'bg-sky-50 text-sky-700 border-sky-300';
    case PublicationStatus.REJECTED:
      return 'bg-rose-50 text-rose-700 border-rose-300';
    case PublicationStatus.DRAFT:
    default:
      return 'bg-slate-100 text-slate-700 border-slate-300';
  }
};

export const normalizePublicationUrl = (raw: string): string => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-z0-9.-]+\.[a-z]{2,}/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
};

export const isSafeHttpUrl = (raw: string): boolean => {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

export const getHostDisplayLabel = (url: string): string => {
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'External Link';
  }
};

export const formatFileSizeLabel = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export const formatPublicationDate = (dateStr?: string): string => {
  if (!dateStr) return '-';
  const clean = dateStr.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    const [y, m, d] = clean.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (!isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(dt);
    }
  }
  const dt = new Date(clean);
  if (isNaN(dt.getTime())) return clean;
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
};

export const getOrderedAuthors = (item: Partial<PublicationItem>): PublicationAuthor[] => {
  if (Array.isArray(item.authorList) && item.authorList.length > 0) {
    return [...item.authorList]
      .filter((a) => a && a.name.trim())
      .sort((a, b) => a.order - b.order);
  }
  if (Array.isArray(item.authors) && item.authors.length > 0) {
    return item.authors
      .map((name, idx) => ({
        name: String(name || '').trim(),
        order: idx + 1,
        role: (idx === 0 ? 'First Author' : 'Co-Author') as PublicationAuthorRole,
      }))
      .filter((a) => a.name);
  }
  return [];
};

const formatSingleAuthorApa = (fullName: string): string => {
  const clean = fullName.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean.includes(',')) {
    const [surnamePart, givenPart] = clean.split(',').map((p) => p.trim());
    const initials = (givenPart || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => `${w[0].toUpperCase()}.`)
      .join(' ');
    return initials ? `${surnamePart}, ${initials}` : surnamePart;
  }
  const parts = clean.split(' ');
  if (parts.length === 1) return parts[0];
  const surname = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => `${p[0].toUpperCase()}.`)
    .join(' ');
  return `${surname}, ${initials}`;
};

const formatSingleAuthorVancouver = (fullName: string): string => {
  const clean = fullName.trim().replace(/\s+/g, ' ');
  if (!clean) return '';
  if (clean.includes(',')) {
    const [surnamePart, givenPart] = clean.split(',').map((p) => p.trim());
    const initials = (givenPart || '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0].toUpperCase())
      .join('');
    return initials ? `${surnamePart} ${initials}` : surnamePart;
  }
  const parts = clean.split(' ');
  if (parts.length === 1) return parts[0];
  const surname = parts[parts.length - 1];
  const initials = parts
    .slice(0, -1)
    .map((p) => p[0].toUpperCase())
    .join('');
  return `${surname} ${initials}`;
};

const resolveCitationYear = (item: Partial<PublicationItem>): string => {
  const cleanYear = (item.year || '').trim();
  if (cleanYear) return cleanYear;
  const pubDate = (item.publicationDate || '').trim();
  const yearMatch = pubDate.match(/^(\d{4})/);
  return yearMatch ? yearMatch[1] : 'n.d.';
};

export const formatApaCitation = (item: Partial<PublicationItem>): string => {
  const ordered = getOrderedAuthors(item);
  const apaAuthors = ordered.map((a) => formatSingleAuthorApa(a.name)).filter(Boolean);

  let authorBlock = 'Unknown Author';
  if (apaAuthors.length === 1) {
    authorBlock = apaAuthors[0];
  } else if (apaAuthors.length === 2) {
    authorBlock = `${apaAuthors[0]}, & ${apaAuthors[1]}`;
  } else if (apaAuthors.length > 2 && apaAuthors.length <= 20) {
    authorBlock = `${apaAuthors.slice(0, -1).join(', ')}, & ${apaAuthors[apaAuthors.length - 1]}`;
  } else if (apaAuthors.length > 20) {
    authorBlock = `${apaAuthors.slice(0, 19).join(', ')}, ... ${apaAuthors[apaAuthors.length - 1]}`;
  }

  const year = resolveCitationYear(item);
  const title = (item.title || 'Untitled publication').trim().replace(/\.$/, '');
  const venue = (item.publisherName || '').trim();
  const volume = (item.volume || '').trim();
  const issue = (item.issue || '').trim();
  const pages = (item.pages || '').trim();

  let venueBlock = venue;
  if (volume && issue) {
    venueBlock = venue ? `${venue}, ${volume}(${issue})` : `${volume}(${issue})`;
  } else if (volume) {
    venueBlock = venue ? `${venue}, ${volume}` : volume;
  }
  if (pages) {
    venueBlock = venueBlock ? `${venueBlock}, ${pages}` : pages;
  }

  const cleanDoi = (item.doi || '')
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');
  const linkSuffix = cleanDoi
    ? `https://doi.org/${cleanDoi}`
    : (item.manuscriptLink || '').trim();

  const segments = [
    `${authorBlock} (${year}).`,
    `${title}.`,
    venueBlock ? `${venueBlock}.` : '',
    linkSuffix,
  ].filter(Boolean);

  return segments.join(' ');
};

export const formatVancouverCitation = (item: Partial<PublicationItem>): string => {
  const ordered = getOrderedAuthors(item);
  const vancouverAuthors = ordered
    .map((a) => formatSingleAuthorVancouver(a.name))
    .filter(Boolean);

  let authorBlock = 'Unknown Author';
  if (vancouverAuthors.length > 6) {
    authorBlock = `${vancouverAuthors.slice(0, 6).join(', ')}, et al`;
  } else if (vancouverAuthors.length > 0) {
    authorBlock = vancouverAuthors.join(', ');
  }

  const title = (item.title || 'Untitled publication').trim().replace(/\.$/, '');
  const venue = (item.publisherName || '').trim();
  const year = resolveCitationYear(item);
  const volume = (item.volume || '').trim();
  const issue = (item.issue || '').trim();
  const pages = (item.pages || '').trim();

  let dateVolIssue = year;
  if (volume) {
    dateVolIssue += `;${volume}${issue ? `(${issue})` : ''}`;
  } else if (issue) {
    dateVolIssue += `;(${issue})`;
  }
  if (pages) {
    dateVolIssue += `:${pages}`;
  }

  const cleanDoi = (item.doi || '')
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '');

  const segments = [
    `${authorBlock}.`,
    `${title}.`,
    venue ? `${venue}.` : '',
    `${dateVolIssue}.`,
    cleanDoi ? `doi:${cleanDoi}` : (item.manuscriptLink || '').trim(),
  ].filter(Boolean);

  return segments.join(' ');
};
