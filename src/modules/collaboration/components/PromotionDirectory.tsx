import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { SparklesIcon } from '@heroicons/react/24/outline';
import { CollaborationItem, VipAdItem } from '@logic/types';
import { fetchCollaborations } from '@logic/services/CollaborationService';
import { fetchVipAd } from '@logic/services/AdService';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import {
  extractPromotionCategories,
  filterAndSortPromotions,
  PromotionSortMode,
} from '../utils/promotionHelpers';
import { PromotionVipBanner } from './PromotionVipBanner';
import { PromotionFilterBar } from './PromotionFilterBar';
import { PromotionCard } from './PromotionCard';

export const PromotionDirectory: React.FC = () => {
  const navigate = useNavigate();

  const [vipAd, setVipAd] = useState<VipAdItem | null>(null);
  const [items, setItems] = useState<CollaborationItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [sortMode, setSortMode] = useState<PromotionSortMode>('default');

  const loadPromotions = useCallback(async () => {
    setIsLoading(true);
    try {
      const [vipData, collabData] = await Promise.all([
        fetchVipAd(),
        fetchCollaborations(),
      ]);
      setVipAd(vipData);
      setItems(collabData);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPromotions();
  }, [loadPromotions]);

  const markModuleReady = useModuleEntranceReady('featured');
  useEffect(() => {
    if (!isLoading) {
      markModuleReady();
    }
  }, [isLoading, markModuleReady]);

  const categories = useMemo(() => extractPromotionCategories(items), [items]);

  const visibleItems = useMemo(
    () => filterAndSortPromotions(items, searchQuery, selectedCategories, sortMode),
    [items, searchQuery, selectedCategories, sortMode]
  );

  const handleAddCategory = (category: string) => {
    setSelectedCategories((prev) =>
      prev.some((c) => c.toLowerCase() === category.toLowerCase())
        ? prev
        : [...prev, category]
    );
  };

  const handleRemoveCategory = (category: string) => {
    setSelectedCategories((prev) =>
      prev.filter((c) => c.toLowerCase() !== category.toLowerCase())
    );
  };

  const handleOpenVipDetail = (ad: VipAdItem) => {
    const targetId = encodeURIComponent(ad.id || 'featured');
    navigate(`/collaboration/vip/${targetId}`, {
      state: { promotionItem: ad },
    });
  };

  const handleOpenItemDetail = (item: CollaborationItem) => {
    const targetId = encodeURIComponent(item.id || 'detail');
    navigate(`/collaboration/item/${targetId}`, {
      state: { promotionItem: item },
    });
  };

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    selectedCategories.length > 0 ||
    sortMode !== 'default';

  return (
    <div className="w-full max-w-6xl mx-auto py-2 sm:py-3 space-y-3.5 sm:space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg md:text-xl lg:text-2xl font-extrabold text-primary tracking-tight">
          Featured
        </h1>
      </div>

      {!isLoading && vipAd && (
        <PromotionVipBanner vipAd={vipAd} onSelect={handleOpenVipDetail} />
      )}

      <PromotionFilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        categories={categories}
        selectedCategories={selectedCategories}
        onAddCategory={handleAddCategory}
        onRemoveCategory={handleRemoveCategory}
        sortMode={sortMode}
        onSortChange={setSortMode}
      />

      {isLoading ? (
        <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={`featured-skel-${i}`}
              className="bg-white border border-slate-200/80 rounded-2xl overflow-hidden shadow-sm"
            >
              <div className="aspect-video w-full bg-slate-100" />
              <div className="p-2.5 sm:p-4 space-y-2">
                <div className="w-16 h-4 bg-slate-100 rounded-full" />
                <div className="w-full h-3.5 bg-slate-100 rounded" />
                <div className="w-2/3 h-3 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="bg-white border border-slate-200/80 rounded-2xl px-6 py-10 sm:py-14 text-center space-y-3 shadow-sm">
          <SparklesIcon className="w-10 h-10 text-slate-300 mx-auto" />
          <h2 className="text-base font-bold text-primary">
            {items.length === 0 ? 'No Featured Items' : 'No Matching Featured Items'}
          </h2>
          {hasActiveFilter && (
            <div>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategories([]);
                  setSortMode('default');
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-primary hover:bg-slate-50 text-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Reset Filters</span>
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:gap-4">
          {visibleItems.map((item) => (
            <PromotionCard
              key={item.id}
              item={item}
              onSelect={handleOpenItemDetail}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default PromotionDirectory;
