import React from 'react';

export interface DnaLoaderProps {
  size?: 'sm' | 'md' | 'lg';
  orientation?: 'vertical' | 'horizontal';
  tone?: 'primary' | 'white' | 'slate';
  rungs?: 8 | 10 | 12;
  showRungs?: boolean;
  label?: string;
  subLabel?: string;
  className?: string;
}

const DELAY_CLASSES = [
  'xeenaps-dna-delay-0',
  'xeenaps-dna-delay-1',
  'xeenaps-dna-delay-2',
  'xeenaps-dna-delay-3',
  'xeenaps-dna-delay-4',
  'xeenaps-dna-delay-5',
  'xeenaps-dna-delay-6',
  'xeenaps-dna-delay-7',
  'xeenaps-dna-delay-8',
  'xeenaps-dna-delay-9',
  'xeenaps-dna-delay-10',
  'xeenaps-dna-delay-11',
];

export const DnaLoader: React.FC<DnaLoaderProps> = ({
  size = 'md',
  orientation = 'vertical',
  tone = 'primary',
  rungs = 12,
  showRungs = true,
  label,
  subLabel,
  className = '',
}) => {
  const dotClass =
    size === 'sm'
      ? 'w-1.5 h-1.5'
      : size === 'lg'
        ? 'w-2.5 h-2.5'
        : 'w-2 h-2';

  const rungContainerClass =
    orientation === 'vertical'
      ? size === 'sm'
        ? 'w-8 h-1.5'
        : size === 'lg'
          ? 'w-12 h-2.5'
          : 'w-10 h-2'
      : size === 'sm'
        ? 'h-8 w-1.5'
        : size === 'lg'
          ? 'h-12 w-2.5'
          : 'h-10 w-2';

  const stackGapClass =
    size === 'sm' ? 'gap-1' : size === 'lg' ? 'gap-1.5' : 'gap-1';

  const dotColorClass =
    tone === 'white'
      ? 'bg-white'
      : tone === 'slate'
        ? 'bg-slate-600'
        : 'bg-primary';

  const dotSecondaryColorClass =
    tone === 'white'
      ? 'bg-white/80'
      : tone === 'slate'
        ? 'bg-slate-500'
        : 'bg-primary-light';

  const bondColorClass =
    tone === 'white'
      ? 'bg-white/30'
      : tone === 'slate'
        ? 'bg-slate-300'
        : 'bg-primary/20';

  const labelToneClass =
    tone === 'white'
      ? 'text-white'
      : tone === 'slate'
        ? 'text-slate-700'
        : 'text-primary';

  const subLabelToneClass =
    tone === 'white' ? 'text-white/75' : 'text-slate-500';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label || 'Loading'}
      className={`inline-flex flex-col items-center justify-center gap-3 ${className}`}
    >
      <div
        aria-hidden="true"
        className={`flex items-center justify-center ${
          orientation === 'vertical' ? 'flex-col' : 'flex-row'
        } ${stackGapClass}`}
      >
        {Array.from({ length: rungs }).map((_, idx) => {
          const delayClass = DELAY_CLASSES[idx % DELAY_CLASSES.length];
          const animA = orientation === 'vertical' ? 'xeenaps-dna-v-a' : 'xeenaps-dna-h-a';
          const animB = orientation === 'vertical' ? 'xeenaps-dna-v-b' : 'xeenaps-dna-h-b';
          const animRung =
            orientation === 'vertical' ? 'xeenaps-dna-rung-v' : 'xeenaps-dna-rung-h';

          return (
            <div
              key={`dna-rung-${idx}`}
              className={`relative flex items-center justify-center ${rungContainerClass}`}
            >
              {showRungs && (
                <span
                  className={`absolute rounded-full ${bondColorClass} ${animRung} ${delayClass} ${
                    orientation === 'vertical' ? 'w-2/3 h-0.5' : 'h-2/3 w-0.5'
                  }`}
                />
              )}
              <span
                className={`absolute rounded-full ${dotColorClass} ${dotClass} ${animA} ${delayClass}`}
              />
              <span
                className={`absolute rounded-full ${dotSecondaryColorClass} ${dotClass} ${animB} ${delayClass}`}
              />
            </div>
          );
        })}
      </div>

      {(label || subLabel) && (
        <div className="text-center space-y-0.5">
          {label && (
            <p className={`text-sm font-bold tracking-tight ${labelToneClass}`}>
              {label}
            </p>
          )}
          {subLabel && (
            <p className={`text-xs ${subLabelToneClass}`}>
              {subLabel}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
