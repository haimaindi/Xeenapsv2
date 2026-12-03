import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowTopRightOnSquareIcon, PhotoIcon } from '@heroicons/react/24/outline';
import { CollaborationItem, VipAdItem } from '@logic/types';
import { fetchVipAd } from '@logic/services/AdService';
import { fetchCollaborations } from '@logic/services/CollaborationService';
import {
  FormContentArea,
  FormPageContainer,
  FormStickyHeader,
} from '@ui/components/common/FormComponents';
import { UI_TOKENS } from '@ui/styles/tokens';
import {
  parsePromotionKeywords,
  PromotionViewItem,
  toPromotionViewItem,
} from './utils/promotionHelpers';

interface PromotionDetailPageProps {
  source: 'vip' | 'item';
}

interface PromotionLocationState {
  promotionItem?: CollaborationItem | VipAdItem;
}

export const PromotionDetailPage: React.FC<PromotionDetailPageProps> = ({ source }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();

  const stateItem = (location.state as PromotionLocationState | null)?.promotionItem;

  const [item, setItem] = useState<PromotionViewItem | null>(() =>
    stateItem ? toPromotionViewItem(stateItem, source) : null
  );
  const [isLoading, setIsLoading] = useState<boolean>(!stateItem);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (stateItem) {
      setItem(toPromotionViewItem(stateItem, source));
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const loadDetail = async () => {
      setIsLoading(true);
      try {
        if (source === 'vip') {
          const vip = await fetchVipAd();
          if (!cancelled) {
            setItem(vip ? toPromotionViewItem(vip, 'vip') : null);
          }
          return;
        }

        const list = await fetchCollaborations();
        const decodedId = id ? decodeURIComponent(id) : '';
        const matched =
          list.find((entry) => entry.id === decodedId) ||
          list.find((entry) => encodeURIComponent(entry.id) === id);

        if (!cancelled) {
          setItem(matched ? toPromotionViewItem(matched, 'item') : null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void loadDetail();
    return () => {
      cancelled = true;
    };
  }, [stateItem, source, id]);

  const keywords = useMemo(
    () => (item ? parsePromotionKeywords(item.keyword) : []),
    [item]
  );

  const visibleImages = useMemo(
    () => (item?.images || []).filter((url) => !failedImages[url]),
    [item, failedImages]
  );

  const handleBack = () => {
    navigate('/collaboration');
  };

  return (
    <FormPageContainer>
      <FormStickyHeader title="Featured Detail" onBack={handleBack} />

      <FormContentArea>
        {isLoading ? (
          <div className="space-y-4">
            <div className="h-64 rounded-xl skeleton" />
            <div className="h-6 w-2/3 rounded-lg skeleton" />
            <div className="h-24 rounded-xl skeleton" />
          </div>
        ) : !item ? (
          <div className="py-12 text-center space-y-4">
            <PhotoIcon className="w-10 h-10 text-slate-300 mx-auto" />
            <h3 className="text-base font-bold text-primary">Featured Item Not Found</h3>
            <div>
              <button
                type="button"
                onClick={handleBack}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:border-primary hover:bg-slate-50 text-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                <span>Back to Featured</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {visibleImages.length > 0 && (
              <div className="space-y-3">
                {visibleImages.map((imgUrl, idx) => (
                  <div
                    key={`${imgUrl}-${idx}`}
                    className="w-full rounded-xl overflow-hidden border border-slate-100 bg-slate-50"
                  >
                    <img
                      src={imgUrl}
                      alt={item.title || 'Featured Image'}
                      onError={() =>
                        setFailedImages((prev) => ({ ...prev, [imgUrl]: true }))
                      }
                      className="w-full h-auto max-h-screen object-contain mx-auto"
                    />
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3">
              <h1 className="text-xl lg:text-2xl font-bold text-primary tracking-tight">
                {item.title || 'Untitled Featured'}
              </h1>

              {item.campaign && (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                  {item.campaign}
                </p>
              )}

              {keywords.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {keywords.map((kw, idx) => (
                    <span key={`${kw}-${idx}`} className={UI_TOKENS.badge.neutral}>
                      {kw}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {item.ctaLink && (
              <div className="pt-2 border-t border-slate-100 flex items-center justify-start">
                <a
                  href={item.ctaLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
                >
                  <span>{item.ctaButtonString || 'Learn More'}</span>
                  <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                </a>
              </div>
            )}
          </div>
        )}
      </FormContentArea>
    </FormPageContainer>
  );
};

export default PromotionDetailPage;
