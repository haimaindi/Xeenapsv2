import React, { useState } from 'react';
import { PhotoIcon } from '@heroicons/react/24/outline';
import { CollaborationItem } from '@logic/types';

interface PromotionCardProps {
  item: CollaborationItem;
  onSelect: (item: CollaborationItem) => void;
}

export const PromotionCard: React.FC<PromotionCardProps> = ({
  item,
  onSelect,
}) => {
  const [imageError, setImageError] = useState(false);
  const thumbnailUrl = item.images?.[0] || '';

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      className="group w-full min-w-0 text-left bg-white rounded-lg sm:rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md hover:border-primary/40 overflow-hidden transition-all flex flex-col cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
    >
      <div className="aspect-video w-full bg-slate-100 border-b border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
        {thumbnailUrl && !imageError ? (
          <img
            src={thumbnailUrl}
            alt={item.title || 'Featured Thumbnail'}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <PhotoIcon className="w-6 h-6 sm:w-10 sm:h-10 text-slate-300" />
        )}
      </div>

      <div className="p-1.5 sm:p-3 lg:p-4 flex-1 flex flex-col gap-0.5 sm:gap-1.5 min-w-0 w-full">
        {item.category && (
          <span className="text-2xs md:text-xs font-semibold text-sky-700 leading-tight truncate block">
            {item.category}
          </span>
        )}

        <h3 className="text-xs lg:text-sm font-bold text-primary group-hover:underline leading-tight sm:leading-snug line-clamp-2 break-words">
          {item.title || 'Untitled Featured'}
        </h3>

        {item.campaign && (
          <p className="text-2xs md:text-xs text-slate-500 leading-tight sm:leading-relaxed line-clamp-2 break-words">
            {item.campaign}
          </p>
        )}
      </div>
    </button>
  );
};

export default PromotionCard;
