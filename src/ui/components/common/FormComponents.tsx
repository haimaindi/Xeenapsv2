import React from 'react';
import { ChevronLeftIcon } from '@heroicons/react/24/outline';

export const FormPageContainer: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = ''
}) => {
  return (
    <div className={`w-full max-w-6xl mx-auto py-3 space-y-4 ${className}`}>
      {children}
    </div>
  );
};

export const FormStickyHeader: React.FC<{
  title: string;
  titleExtra?: React.ReactNode;
  subtitle?: string;
  onBack?: () => void | Promise<void>;
  actions?: React.ReactNode;
  rightElement?: React.ReactNode;
  className?: string;
}> = ({ title, titleExtra, subtitle, onBack, actions, rightElement, className = '' }) => {
  return (
    <div className={`bg-white py-2.5 border-b border-slate-100 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${className}`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-primary hover:bg-slate-100 transition-colors text-xs font-bold shrink-0 cursor-pointer"
          >
            <ChevronLeftIcon className="w-4 h-4" strokeWidth={2.5} />
            <span>Back</span>
          </button>
        )}
        <div className="min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <h2 className="text-lg font-extrabold text-primary tracking-tight truncate">{title}</h2>
            {titleExtra}
          </div>
          {subtitle && (
            <p className="text-xs font-medium text-slate-400">{subtitle}</p>
          )}
        </div>
      </div>
      {(actions || rightElement) && (
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">{actions || rightElement}</div>
      )}
    </div>
  );
};

export const FormContentArea: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = ''
}) => {
  return (
    <div className={`bg-white border border-slate-200/80 rounded-2xl p-4 md:p-6 shadow-sm space-y-5 ${className}`}>
      {children}
    </div>
  );
};

export const FormField: React.FC<{
  label: string;
  required?: boolean;
  error?: boolean | string;
  children: React.ReactNode;
  className?: string;
  nativeScale?: boolean;
}> = ({ label, required = false, error, children, className = '' }) => {
  return (
    <div className={`space-y-1.5 min-w-0 ${className}`}>
      <label className="block text-sm font-semibold text-primary">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {typeof error === 'string' && error && (
        <p className="text-xs font-medium text-rose-500 mt-1">{error}</p>
      )}
    </div>
  );
};

export interface FormInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  surface?: 'card' | 'inset';
  className?: string;
}

export const FormInput: React.FC<FormInputProps> = ({
  surface = 'card',
  className = '',
  ...props
}) => {
  const surfaceClass = surface === 'inset' ? 'bg-white' : 'bg-slate-50/70';
  return (
    <input
      className={`w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 ${surfaceClass} focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal transition-all disabled:opacity-50 ${className}`}
      {...props}
    />
  );
};

export interface FormTextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  surface?: 'card' | 'inset';
  className?: string;
}

export const FormTextarea: React.FC<FormTextareaProps> = ({
  surface = 'card',
  className = '',
  ...props
}) => {
  const surfaceClass = surface === 'inset' ? 'bg-white' : 'bg-slate-50/70';
  return (
    <textarea
      className={`w-full min-w-0 min-h-24 px-3.5 py-2.5 rounded-xl border border-slate-200 ${surfaceClass} focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 focus:outline-none text-base font-normal text-slate-800 placeholder:text-slate-400 placeholder:font-normal leading-relaxed transition-all disabled:opacity-50 ${className}`}
      {...props}
    />
  );
};

export const FormSectionCard: React.FC<{
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ title, actions, children, className = '' }) => {
  return (
    <div className={`bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 lg:p-6 shadow-sm space-y-4 sm:space-y-5 ${className}`}>
      {(title || actions) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3 sm:pb-4">
          {title && (
            <h3 className="text-lg font-bold text-primary leading-snug">
              {title}
            </h3>
          )}
          {actions}
        </div>
      )}
      {children}
    </div>
  );
};

export { CompactDropdown, FormDropdown } from './FormDropdown';
export type { CompactDropdownProps, DropdownOption, FormDropdownProps } from './FormDropdown';
export { FormAutoTextarea } from './FormAutoTextarea';
export type { FormAutoTextareaProps } from './FormAutoTextarea';
