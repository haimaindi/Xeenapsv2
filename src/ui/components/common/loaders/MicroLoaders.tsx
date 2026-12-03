import React from 'react';
import { X, UploadCloud, CheckCircle2 } from 'lucide-react';
import { getProgressWidthClass } from './types';

export interface InlineSpinnerProps {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  tone?: 'primary' | 'white' | 'slate' | 'rose';
  label?: string;
  className?: string;
}

export const InlineSpinner: React.FC<InlineSpinnerProps> = ({
  size = 'sm',
  tone = 'primary',
  label,
  className = '',
}) => {
  const sizeClass =
    size === 'xs'
      ? 'w-3.5 h-3.5 border-2'
      : size === 'md'
        ? 'w-5 h-5 border-2'
        : size === 'lg'
          ? 'w-7 h-7 border-2'
          : 'w-4 h-4 border-2';

  const toneClass =
    tone === 'white'
      ? 'border-white/30 border-t-white'
      : tone === 'slate'
        ? 'border-slate-200 border-t-slate-600'
        : tone === 'rose'
          ? 'border-rose-200 border-t-rose-600'
          : 'border-primary/20 border-t-primary';

  const labelToneClass =
    tone === 'white'
      ? 'text-white'
      : tone === 'slate'
        ? 'text-slate-600'
        : tone === 'rose'
          ? 'text-rose-600'
          : 'text-primary';

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <span
        aria-hidden="true"
        className={`inline-block rounded-full animate-spin shrink-0 ${sizeClass} ${toneClass}`}
      />
      {label && (
        <span className={`text-xs font-semibold ${labelToneClass}`}>
          {label}
        </span>
      )}
    </span>
  );
};

export interface LoadingButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'dangerSolid';
  size?: 'md' | 'compact';
  isLoading?: boolean;
  loadingText?: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const LoadingButton: React.FC<LoadingButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  loadingText,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}) => {
  const variantClass =
    variant === 'secondary'
      ? 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold'
      : variant === 'outline'
        ? 'border border-slate-200 bg-white hover:border-primary text-primary font-semibold'
        : variant === 'danger'
          ? 'border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 font-semibold'
          : variant === 'dangerSolid'
            ? 'bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm'
            : 'bg-primary hover:bg-primary-dark text-white font-bold shadow-sm';

  const sizeClass =
    size === 'compact'
      ? 'h-10 px-3.5 py-2 rounded-xl text-sm'
      : 'h-11 px-4 py-2 rounded-xl text-sm';

  const spinnerTone =
    variant === 'primary' || variant === 'dangerSolid'
      ? 'white'
      : variant === 'danger'
        ? 'rose'
        : variant === 'secondary'
          ? 'slate'
          : 'primary';

  return (
    <button
      type={type}
      disabled={Boolean(disabled || isLoading)}
      aria-busy={isLoading}
      className={`inline-flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed whitespace-nowrap ${sizeClass} ${variantClass} ${className}`}
      {...props}
    >
      {isLoading ? (
        <InlineSpinner size="sm" tone={spinnerTone} />
      ) : (
        icon && <span className="shrink-0">{icon}</span>
      )}
      <span>{isLoading && loadingText ? loadingText : children}</span>
    </button>
  );
};

export interface FieldVerificationLoaderProps {
  isLoading: boolean;
  label?: string;
  verifiedLabel?: string;
  isVerified?: boolean;
  className?: string;
}

export const FieldVerificationLoader: React.FC<FieldVerificationLoaderProps> = ({
  isLoading,
  label = 'Verifying field value...',
  verifiedLabel,
  isVerified = false,
  className = '',
}) => {
  if (!isLoading && !isVerified) return null;

  return (
    <div className={`flex items-center gap-1.5 text-xs pt-1 ${className}`}>
      {isLoading ? (
        <InlineSpinner size="xs" tone="primary" label={label} />
      ) : (
        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{verifiedLabel || 'Verified'}</span>
        </span>
      )}
    </div>
  );
};

export interface UploadProgressBlockProps {
  stage: 'preparing' | 'uploading' | 'processing';
  fileName?: string;
  progress?: number;
  className?: string;
}

export const UploadProgressBlock: React.FC<UploadProgressBlockProps> = ({
  stage,
  fileName,
  progress = 0,
  className = '',
}) => {
  const statusCopy =
    stage === 'preparing'
      ? 'Uploading & Preparing File...'
      : stage === 'uploading'
        ? 'Uploading File to Storage...'
        : 'Processing Content...';

  const progressWidth = getProgressWidthClass(progress);

  return (
    <div
      className={`w-full rounded-xl border border-slate-200 bg-slate-50/70 p-6 flex flex-col items-center justify-center text-center space-y-3 ${className}`}
    >
      <div className="w-10 h-10 rounded-xl bg-white border border-slate-200 flex items-center justify-center shadow-sm">
        {stage === 'preparing' ? (
          <InlineSpinner size="sm" tone="primary" />
        ) : (
          <UploadCloud className="w-5 h-5 text-primary animate-pulse" />
        )}
      </div>

      <div className="space-y-1 max-w-sm">
        <p className="text-sm font-semibold text-primary">{statusCopy}</p>
        {fileName && (
          <p className="text-xs text-slate-500 break-words font-medium">
            {fileName}
          </p>
        )}
      </div>

      {stage !== 'preparing' && (
        <div className="w-full max-w-xs space-y-1.5">
          <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full rounded-full bg-primary transition-all duration-300 ${progressWidth}`}
            />
          </div>
          <p className="text-xs font-mono text-slate-500 tabular-nums">
            {Math.max(0, Math.min(100, Math.round(progress)))}%
          </p>
        </div>
      )}
    </div>
  );
};

export interface AiTaskInlineCardProps {
  title: string;
  stepMessage: string;
  stepIndex?: number;
  totalSteps?: number;
  onCancel?: () => void;
  className?: string;
}

export const AiTaskInlineCard: React.FC<AiTaskInlineCardProps> = ({
  title,
  stepMessage,
  stepIndex,
  totalSteps,
  onCancel,
  className = '',
}) => {
  const hasSteps =
    typeof stepIndex === 'number' &&
    typeof totalSteps === 'number' &&
    totalSteps > 0;
  const percent = hasSteps ? Math.round(((stepIndex + 1) / totalSteps) * 100) : 0;
  const widthClass = hasSteps ? getProgressWidthClass(percent) : 'w-1/3';

  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0">
            <InlineSpinner size="sm" tone="primary" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-sm font-bold text-primary truncate">{title}</p>
              {hasSteps && (
                <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                  Step {Math.min(stepIndex + 1, totalSteps)} / {totalSteps}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {stepMessage}
            </p>
          </div>
        </div>

        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50 hover:text-primary transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        )}
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div
          className={`h-full rounded-full bg-primary transition-all duration-300 ${
            hasSteps ? widthClass : 'xeenaps-progress-sweep w-1/3'
          }`}
        />
      </div>
    </div>
  );
};
