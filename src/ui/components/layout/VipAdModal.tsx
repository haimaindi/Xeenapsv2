import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { VipAdItem } from '@logic/types';
import { UI_TOKENS } from '@ui/styles/tokens';

interface VipAdModalProps {
  data?: VipAdItem | null;
  adItem?: VipAdItem | null;
  isOpen?: boolean;
  onClose: () => void;
}

export const VipAdModal: React.FC<VipAdModalProps> = ({
  data,
  adItem,
  isOpen = true,
  onClose,
}) => {
  const navigate = useNavigate();
  const [imageError, setImageError] = useState(false);

  const ad = data || adItem;
  if (!isOpen || !ad || !ad.imageUrl || imageError) return null;

  const handleOpenDetail = () => {
    const targetId = encodeURIComponent(ad.id || 'featured');
    onClose();
    navigate(`/collaboration/vip/${targetId}`, {
      state: { promotionItem: ad },
    });
  };

  const modalContent = (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-md z-[9999] flex items-center justify-center p-4 transition-all select-none"
      role="dialog"
      aria-modal="true"
      aria-label={ad.title || 'Featured Spotlight'}
    >
      <div
        className="relative w-full max-w-3xl rounded-2xl overflow-hidden shadow-2xl bg-slate-950 z-10"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-900 text-white border border-white/30 backdrop-blur-sm text-xs font-semibold shadow-lg transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-white/50"
          aria-label="Close VIP Banner"
        >
          <XMarkIcon className="w-4 h-4" />
          <span>Close</span>
        </button>

        <button
          type="button"
          onClick={handleOpenDetail}
          aria-label={ad.title || 'Featured Spotlight'}
          className="relative block w-full aspect-banner overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary"
        >
          <img
            src={ad.imageUrl}
            alt={ad.title || 'Featured Spotlight'}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover block"
          />
          <span
            aria-hidden="true"
            className="vip-shimmer-sheen pointer-events-none absolute inset-y-0 left-0 w-1/2 z-10"
          />
        </button>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};

export default VipAdModal;

