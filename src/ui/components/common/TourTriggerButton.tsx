import React from 'react';
import { useGuidedTour } from '@logic/context/GuidedTourContext';

interface TourTriggerButtonProps {
  tourId: string;
  className?: string;
  onClick?: () => void;
  capsuleAlign?: 'right' | 'left';
  ariaLabel?: string;
}

/**
 * Circular Info Trigger Button beside module headings or action bars.
 * Visual circle uses brand yellow background with solid primary 'i' icon and reveals a "Tour" capsule from behind on hover.
 */
export const TourTriggerButton: React.FC<TourTriggerButtonProps> = ({
  tourId,
  className = '',
  onClick,
  capsuleAlign = 'right',
  ariaLabel = 'Open module interactive tour',
}) => {
  const { requestTourPrompt } = useGuidedTour();

  const capsuleAlignClasses =
    capsuleAlign === 'left'
      ? 'right-1/2 rounded-l-full group-hover:pr-3.5 sm:group-hover:pr-4 group-hover:pl-2.5 group-focus-visible:pr-3.5 sm:group-focus-visible:pr-4 group-focus-visible:pl-2.5'
      : 'left-1/2 rounded-r-full group-hover:pl-3.5 sm:group-hover:pl-4 group-hover:pr-2.5 group-focus-visible:pl-3.5 sm:group-focus-visible:pl-4 group-focus-visible:pr-2.5';

  return (
    <button
      type="button"
      onClick={() => (onClick ? onClick() : requestTourPrompt(tourId, 'replay'))}
      aria-label={ariaLabel}
      className={`group relative inline-flex items-center justify-center min-h-9 min-w-9 rounded-full shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-secondary/60 cursor-pointer ${className}`}
    >
      {/* Capsule emerging from behind the circle on hover/focus */}
      <span
        aria-hidden="true"
        className={`absolute top-1/2 -translate-y-1/2 z-0 h-5 sm:h-6 inline-flex items-center overflow-hidden bg-primary text-white text-xs font-bold tracking-wide whitespace-nowrap shadow-sm max-w-0 pl-0 pr-0 opacity-0 pointer-events-none group-hover:max-w-24 group-hover:opacity-100 group-hover:pointer-events-auto group-focus-visible:max-w-24 group-focus-visible:opacity-100 transition-all duration-300 ease-out ${capsuleAlignClasses}`}
      >
        Tour
      </span>

      {/* Opaque white backing masks the capsule's left edge while letting yellow hover become semi-transparent */}
      <span className="relative z-10 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white shrink-0 flex items-center justify-center shadow-sm">
        <span className="w-full h-full rounded-full bg-secondary group-hover:bg-secondary/65 group-active:scale-95 flex items-center justify-center transition-all duration-200 text-primary">
          <svg
            viewBox="0 0 24 24"
            fill="currentColor"
            className="w-3.5 h-3.5 sm:w-4 sm:h-4"
            aria-hidden="true"
          >
            <circle cx="12" cy="6.5" r="2" />
            <rect x="10.25" y="10.5" width="3.5" height="9" rx="1.75" />
          </svg>
        </span>
      </span>
    </button>
  );
};

export default TourTriggerButton;
