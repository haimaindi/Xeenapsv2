import React from 'react';
import { useTransparentLogoSrc } from './transparentLogo';

export interface LogoFlipLoaderProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  subLabel?: string;
  className?: string;
}

export const LogoFlipLoader: React.FC<LogoFlipLoaderProps> = ({
  size = 'md',
  label,
  subLabel,
  className = '',
}) => {
  const logoSrc = useTransparentLogoSrc();
  const iconSizeClass =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
        ? 'w-14 h-14'
        : 'w-10 h-10';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={`inline-flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <div className="flex items-center justify-center p-1">
        <img
          src={logoSrc}
          alt="Xeenaps"
          className={`${iconSizeClass} object-contain xeenaps-logo-flip select-none`}
        />
      </div>

      {(label || subLabel) && (
        <div className="text-center space-y-0.5">
          {label && (
            <p className="text-sm font-bold text-primary tracking-tight">{label}</p>
          )}
          {subLabel && (
            <p className="text-xs text-slate-500">{subLabel}</p>
          )}
        </div>
      )}
    </div>
  );
};

export interface LogoDashLoaderProps {
  size?: 'sm' | 'md' | 'lg';
  showStageGuides?: boolean;
  stageStyle?: 'box' | 'ground' | 'clean';
  onLoopIteration?: () => void;
  label?: string;
  subLabel?: string;
  className?: string;
}

export const LogoDashLoader: React.FC<LogoDashLoaderProps> = ({
  size = 'md',
  showStageGuides = true,
  stageStyle,
  onLoopIteration,
  label,
  subLabel,
  className = '',
}) => {
  const logoSrc = useTransparentLogoSrc();
  const resolvedStageStyle = stageStyle ?? (showStageGuides ? 'box' : 'clean');

  const stageClass =
    size === 'sm'
      ? 'w-48 h-24'
      : size === 'lg'
        ? 'w-64 h-32'
        : 'w-56 h-28';

  const iconClass =
    size === 'sm'
      ? 'w-7 h-7'
      : size === 'lg'
        ? 'w-11 h-11'
        : 'w-9 h-9';

  const shadowClass =
    size === 'sm'
      ? 'w-6 h-1'
      : size === 'lg'
        ? 'w-10 h-1.5'
        : 'w-8 h-1';

  const stageGuideClass =
    resolvedStageStyle === 'box'
      ? 'border-t border-dashed border-slate-300 border-b-2 border-b-primary/30 bg-white rounded-lg'
      : resolvedStageStyle === 'ground'
        ? 'border-b-2 border-b-primary/25'
        : '';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={`inline-flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <div
        aria-hidden="true"
        className={`relative overflow-hidden flex flex-col items-center justify-end pb-2.5 ${stageClass} ${stageGuideClass}`}
      >
        <div
          className="xeenaps-logo-dash-rig"
          onAnimationIteration={(e) => {
            if (
              e.target === e.currentTarget &&
              e.animationName === 'xeenaps-logo-dash-rig'
            ) {
              onLoopIteration?.();
            }
          }}
        >
          <img
            src={logoSrc}
            alt="Xeenaps"
            className={`${iconClass} object-contain xeenaps-logo-dash-spin select-none`}
          />
        </div>
        <span
          className={`${shadowClass} rounded-full bg-primary/20 mt-0.5 xeenaps-logo-dash-shadow`}
        />
      </div>

      {(label || subLabel) && (
        <div className="text-center space-y-0.5">
          {label && (
            <p className="text-sm font-bold text-primary tracking-tight">{label}</p>
          )}
          {subLabel && (
            <p className="text-xs text-slate-500">{subLabel}</p>
          )}
        </div>
      )}
    </div>
  );
};
