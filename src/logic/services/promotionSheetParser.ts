/**
 * Shared CSV Parser & Normalizer for Promotion Sheets (Collaboration & VIP).
 * Keeps CSV parsing, dynamic header mapping, and URL normalization DRY.
 */

export interface ParsedPromotionRow {
  id: string;
  status: string;
  category: string;
  collaboratorName: string;
  startDate: string;
  duration: string;
  endDate: string;
  title: string;
  campaign: string;
  keyword: string;
  images: string[];
  ctaButtonString: string;
  ctaLink: string;
}

/**
 * Quote-aware & multiline-aware CSV parser (RFC 4180 compliant).
 */
export const parseCsvMatrix = (csvText: string): string[][] => {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (ch === '"') {
      if (inQuotes && next === '"') {
        currentCell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && next === '\n') {
        i++;
      }
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
};

const normalizeHeaderKey = (header: string): string =>
  header.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Normalize external CTA links so bare domains (e.g. www.google.com) open safely in new tab.
 */
export const normalizePromotionUrl = (rawUrl: string): string => {
  const clean = (rawUrl || '').trim();
  if (!clean) return '';

  const lower = clean.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:')
  ) {
    return '';
  }

  if (lower.startsWith('http://') || lower.startsWith('https://')) {
    return clean;
  }

  return `https://${clean.replace(/^\/+/, '')}`;
};

const splitImageUrls = (rawImageCell: string): string[] => {
  return (rawImageCell || '')
    .split(/[;\n]+/)
    .map((url) => url.trim())
    .filter((url) => url.length > 0 && !url.toLowerCase().startsWith('javascript:'));
};

export const isHtmlLoginResponse = (body: string): boolean => {
  const trimmed = (body || '').trim().toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.includes('<html');
};

/**
 * Parses spreadsheet CSV text preserving top-to-bottom order and filtering strictly to Status === 'ACTIVE'.
 */
export const parseActivePromotionRows = (csvText: string): ParsedPromotionRow[] => {
  if (!csvText || isHtmlLoginResponse(csvText)) {
    return [];
  }

  const matrix = parseCsvMatrix(csvText);
  if (matrix.length < 2) {
    return [];
  }

  const headers = matrix[0].map(normalizeHeaderKey);
  const findCol = (aliases: string[], fallbackIndex: number): number => {
    const matched = headers.findIndex((h) => aliases.includes(h));
    return matched !== -1 ? matched : fallbackIndex;
  };

  const idxNo = findCol(['no', 'id'], 0);
  const idxStatus = findCol(['status'], 1);
  const idxCategory = findCol(['category'], 2);
  const idxCollaborator = findCol(['collaboratorname', 'collaborator'], 3);
  const idxStartDate = findCol(['startdate'], 4);
  const idxDuration = findCol(['duration'], 5);
  const idxEndDate = findCol(['enddate'], 6);
  const idxTitle = findCol(['title'], 7);
  const idxCampaign = findCol(['campaign', 'description', 'event'], 8);
  const idxKeyword = findCol(['keyword', 'keywords'], 9);
  const idxImage = findCol(['image', 'images', 'imageurl'], 10);
  const idxCtaButtonString = findCol(['ctabuttonstring', 'ctabutton', 'buttontext', 'buttonstring'], 11);
  const idxCtaLink = findCol(['ctalink', 'link', 'url'], 12);

  const activeRows: ParsedPromotionRow[] = [];

  for (let rowIndex = 1; rowIndex < matrix.length; rowIndex++) {
    const cols = matrix[rowIndex];
    const rawStatus = (cols[idxStatus] || '').trim();
    if (rawStatus.toUpperCase() !== 'ACTIVE') {
      continue;
    }

    const rawNo = (cols[idxNo] || '').trim();
    const id = rawNo || `row-${rowIndex}`;

    activeRows.push({
      id,
      status: rawStatus,
      category: (cols[idxCategory] || '').trim(),
      collaboratorName: (cols[idxCollaborator] || '').trim(),
      startDate: (cols[idxStartDate] || '').trim(),
      duration: (cols[idxDuration] || '').trim(),
      endDate: (cols[idxEndDate] || '').trim(),
      title: (cols[idxTitle] || '').trim(),
      campaign: (cols[idxCampaign] || '').trim(),
      keyword: (cols[idxKeyword] || '').trim(),
      images: splitImageUrls(cols[idxImage] || ''),
      ctaButtonString: (cols[idxCtaButtonString] || '').trim(),
      ctaLink: normalizePromotionUrl(cols[idxCtaLink] || ''),
    });
  }

  return activeRows;
};
