import React, { useEffect } from 'react';
import ReactDOM from 'react-dom';
import { Smartphone } from 'lucide-react';
import { useViewport } from '@logic/hooks/useViewport';
import { BRAND_ASSETS } from '@ui/styles/assets';
import { UI_TOKENS } from '@ui/styles/tokens';

/**
 * Universal Portrait Orientation Guard for small touch mobile devices.
 * Renders as a non-destructive top-level portal overlay so underlying routes
 * and active form states remain intact when rotating back to portrait.
 */
export const PortraitOrientationGuard: React.FC = () => {
  const { isSmallMobileLandscape } = useViewport();

  useEffect(() => {
    if (!isSmallMobileLandscape || typeof document === 'undefined') return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isSmallMobileLandscape]);

  if (!isSmallMobileLandscape || typeof document === 'undefined') {
    return null;
  }

  return ReactDOM.createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="xeenaps-portrait-guard-title"
      className={UI_TOKENS.orientationGuard.backdrop}
    >
      <div className={UI_TOKENS.orientationGuard.card}>
        <div className={UI_TOKENS.orientationGuard.iconWrap}>
          <Smartphone className="w-7 h-7 rotate-icon" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 mb-1">
            <img
              src={BRAND_ASSETS.LOGO_ICON}
              alt="Xeenaps"
              referrerPolicy="no-referrer"
              className="w-4 h-4 object-contain shrink-0"
            />
            <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">
              Xeenaps Mobile
            </span>
          </div>
          <h2
            id="xeenaps-portrait-guard-title"
            className={UI_TOKENS.orientationGuard.title}
          >
            Portrait Mode Required
          </h2>
          <p className={UI_TOKENS.orientationGuard.description}>
            Please rotate your phone upright to portrait mode to continue using Xeenaps without layout clipping.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default PortraitOrientationGuard;
