import { CollaborationItem, VipAdItem } from '@logic/types';
import { normalizePromotionUrl } from '@logic/services/promotionSheetParser';

export type PromotionSortMode = 'default' | 'title_asc' | 'title_desc';

export interface PromotionViewItem {
  id: string;
  source: 'vip' | 'item';
  category: string;
  title: string;
  campaign: string;
  keyword: string;
  images: string[];
  ctaButtonString: string;
  ctaLink: string;
}

export const toPromotionViewItem = (
  raw: CollaborationItem | VipAdItem,
  source: 'vip' | 'item'
): PromotionViewItem => {
  const images = Array.isArray(raw.images) && raw.images.length > 0
    ? raw.images
    : ('imageUrl' in raw && raw.imageUrl ? [raw.imageUrl] : []);

  return {
    id: raw.id || 'featured',
    source,
    category: (raw.category || '').trim(),
    title: (raw.title || '').trim(),
    campaign: (raw.campaign || '').trim(),
    keyword: (raw.keyword || '').trim(),
    images,
    ctaButtonString: (raw.ctaButtonString || '').trim(),
    ctaLink: normalizePromotionUrl(raw.ctaLink || ''),
  };
};

export const parsePromotionKeywords = (rawKeyword: string): string[] => {
  return (rawKeyword || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
};

export const extractPromotionCategories = (items: CollaborationItem[]): string[] => {
  const seen = new Set<string>();
  const categories: string[] = [];

  for (const item of items) {
    const cat = (item.category || '').trim();
    if (!cat) continue;
    const key = cat.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      categories.push(cat);
    }
  }

  return categories.sort((a, b) => a.localeCompare(b));
};

export const filterAndSortPromotions = (
  items: CollaborationItem[],
  searchQuery: string,
  selectedCategories: string[],
  sortMode: PromotionSortMode
): CollaborationItem[] => {
  const query = searchQuery.trim().toLowerCase();
  const categorySet = new Set(selectedCategories.map((c) => c.trim().toLowerCase()));

  const filtered = items.filter((item) => {
    if (categorySet.size > 0) {
      const itemCat = (item.category || '').trim().toLowerCase();
      if (!categorySet.has(itemCat)) {
        return false;
      }
    }

    if (!query) return true;

    const haystack = [
      item.title || '',
      item.campaign || '',
      item.category || '',
      item.keyword || '',
    ]
      .join(' ')
      .toLowerCase();

    return haystack.includes(query);
  });

  if (sortMode === 'title_asc') {
    return [...filtered].sort((a, b) => (a.title || '').localeCompare(b.title || ''));
  }

  if (sortMode === 'title_desc') {
    return [...filtered].sort((a, b) => (b.title || '').localeCompare(a.title || ''));
  }

  // Default: preserve top-to-bottom row order from spreadsheet
  return filtered;
};
