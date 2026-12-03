import React, { useState } from 'react';
import { VipAdItem } from '@logic/types';

interface PromotionVipBannerProps {
  vipAd: VipAdItem;
  onSelect: (vipAd: VipAdItem) => void;
}

export const PromotionVipBanner: React.FC<PromotionVipBannerProps> = ({
  vipAd,
  onSelect,
}) => {
  const [hasError, setHasError] = useState(false);

  if (!vipAd.imageUrl || hasError) return null;

  return (
    <button
      type="button"
      onClick={() => onSelect(vipAd)}
      aria-label={vipAd.title || 'Open Featured Spotlight'}
      className="group relative w-full aspect-banner block rounded-2xl overflow-hidden shadow-md ring-2 ring-amber-300/75 hover:ring-amber-400 hover:shadow-lg transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
    >
      <img
        src={vipAd.imageUrl}
        alt={vipAd.title || 'Featured Spotlight'}
        onError={() => setHasError(true)}
        className="w-full h-full object-cover block"
      />
      <span
        aria-hidden="true"
        className="vip-shimmer-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2"
      />
    </button>
  );
};

export default PromotionVipBanner;
