import { SPREADSHEET_CONFIG } from '@ui/styles/assets';
import { VipAdItem } from '@logic/types';
import { parseActivePromotionRows } from './promotionSheetParser';

/**
 * Fetches the top-most ACTIVE row from the VIP Promotion sheet.
 */
export const fetchVipAd = async (): Promise<VipAdItem | null> => {
  try {
    const separator = SPREADSHEET_CONFIG.VIP_ADS_CSV.includes('?') ? '&' : '?';
    const response = await fetch(`${SPREADSHEET_CONFIG.VIP_ADS_CSV}${separator}_t=${Date.now()}`, {
      cache: 'no-store',
    });

    if (!response.ok) {
      return null;
    }

    const csvText = await response.text();
    const activeRows = parseActivePromotionRows(csvText);

    // VIP rule: take strictly the top-most 1 row with Status === "ACTIVE" and at least 1 image
    const topVip = activeRows.find((row) => row.images.length > 0);
    if (!topVip) {
      return null;
    }

    return {
      id: topVip.id,
      status: topVip.status,
      category: topVip.category,
      title: topVip.title,
      campaign: topVip.campaign,
      keyword: topVip.keyword,
      images: topVip.images,
      imageUrl: topVip.images[0] || '',
      ctaButtonString: topVip.ctaButtonString,
      ctaLink: topVip.ctaLink,
    };
  } catch (error) {
    console.error('Failed to fetch VIP promotion data:', error);
    return null;
  }
};
