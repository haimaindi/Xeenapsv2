import { SPREADSHEET_CONFIG } from '@ui/styles/assets';
import { CollaborationItem } from '@logic/types';
import { parseActivePromotionRows } from './promotionSheetParser';

/**
 * Service to fetch and parse Collaboration (Regular Promotion) data from public Google Sheet CSV.
 * Preserves top-to-bottom row order and includes rows strictly where Status === "ACTIVE".
 */
export const fetchCollaborations = async (): Promise<CollaborationItem[]> => {
  try {
    const separator = SPREADSHEET_CONFIG.COLLABORATION_CSV.includes('?') ? '&' : '?';
    const response = await fetch(`${SPREADSHEET_CONFIG.COLLABORATION_CSV}${separator}_t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error('Failed to fetch collaborations');
    }

    const csvText = await response.text();
    const rows = parseActivePromotionRows(csvText);

    return rows.map((row) => ({
      id: row.id,
      status: row.status,
      category: row.category,
      collaboratorName: row.collaboratorName,
      startDate: row.startDate,
      duration: row.duration,
      endDate: row.endDate,
      title: row.title,
      campaign: row.campaign,
      keyword: row.keyword,
      images: row.images,
      ctaButtonString: row.ctaButtonString,
      ctaLink: row.ctaLink,
    }));
  } catch (error) {
    console.error('Failed to fetch collaboration data', error);
    return [];
  }
};
