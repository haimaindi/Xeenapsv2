import React from 'react';

export interface StandardButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'dangerSolid';
  size?: 'md' | 'compact';
  icon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export const StandardButton: React.FC<StandardButtonProps> = ({
  variant = 'primary',
  size = 'md',
  icon,
  children,
  className = '',
  type = 'button',
  ...props
}) => {
  const variantClasses: Record<NonNullable<StandardButtonProps['variant']>, string> = {
    primary: 'bg-primary hover:bg-primary-dark text-white font-bold shadow-sm',
    secondary: 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold',
    outline: 'border border-slate-200 bg-white hover:border-primary text-primary font-semibold',
    danger: 'border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 font-semibold',
    dangerSolid: 'bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm',
  };

  const sizeClasses: Record<NonNullable<StandardButtonProps['size']>, string> = {
    md: 'min-h-11 px-4 py-2 rounded-xl text-sm',
    compact: 'min-h-10 px-3.5 py-2 rounded-xl text-sm',
  };

  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap ${sizeClasses[size]} ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};

interface StandardPrimaryButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  icon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit' | 'reset';
}

export const StandardPrimaryButton: React.FC<StandardPrimaryButtonProps> = ({
  children,
  onClick,
  icon,
  disabled = false,
  className = '',
  type = 'button'
}) => {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#004A74] text-[#FED400] rounded-2xl text-[10px] font-black uppercase tracking-widest shadow-md hover:bg-[#003859] hover:shadow-lg active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shrink-0 ${className}`}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </button>
  );
};

interface StandardFilterButtonProps {
  children: React.ReactNode;
  isActive: boolean;
  onClick: () => void;
  className?: string;
  title?: string;
}

export const StandardFilterButton: React.FC<StandardFilterButtonProps> = ({
  children,
  isActive,
  onClick,
  className = '',
  title
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`min-h-10 px-3.5 sm:px-4 py-2 rounded-xl text-2xs sm:text-xs font-black uppercase tracking-wider transition-all duration-200 active:scale-95 shrink-0 select-none ${
        isActive
          ? 'bg-primary text-white shadow-sm border border-primary'
          : 'bg-white text-gray-500 border border-gray-100 hover:border-gray-200 hover:bg-gray-50'
      } ${className}`}
    >
      {children}
    </button>
  );
};

interface StandardQuickAccessBarProps {
  isVisible: boolean;
  selectedCount: number;
  children: React.ReactNode;
  className?: string;
  'data-tour'?: string;
}

export const StandardQuickAccessBar: React.FC<StandardQuickAccessBarProps> = ({
  isVisible,
  selectedCount,
  children,
  className = '',
  'data-tour': dataTour,
}) => {
  if (!isVisible) return null;

  return (
    <div
      data-tour={dataTour}
      className={`fixed bottom-24 md:bottom-20 left-1/2 -translate-x-1/2 z-50 bg-primary text-white px-6 py-2.5 rounded-full shadow-2xl flex flex-col items-center justify-center gap-1 animate-in fade-in slide-in-from-bottom-5 duration-300 border border-white/10 ${className}`}
    >
      <span className="text-xs font-normal text-white text-center whitespace-nowrap leading-none">
        {selectedCount} Selected
      </span>
      <div className="flex items-center justify-center gap-2">
        {children}
      </div>
    </div>
  );
};

interface StandardQuickActionButtonProps {
  variant?: 'primary' | 'warning' | 'danger' | 'neutral';
  onClick?: () => void;
  children: React.ReactNode;
  title?: string;
  className?: string;
}

export const StandardQuickActionButton: React.FC<StandardQuickActionButtonProps> = ({
  variant = 'neutral',
  onClick,
  children,
  title,
  className = ''
}) => {
  const variantStyles = {
    primary: 'hover:bg-white/20 text-white',
    warning: 'hover:bg-amber-500/20 text-secondary',
    danger: 'hover:bg-rose-500/20 text-rose-300',
    neutral: 'hover:bg-white/10 text-white'
  };

  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className={`min-h-11 min-w-11 lg:min-h-10 lg:min-w-10 p-2 rounded-full transition-all duration-200 active:scale-90 flex items-center justify-center ${variantStyles[variant]} ${className}`}
    >
      {children}
    </button>
  );
};
