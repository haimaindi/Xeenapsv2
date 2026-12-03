import React, { useCallback, useEffect, useRef } from 'react';

export interface FormAutoTextareaProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export const FormAutoTextarea: React.FC<FormAutoTextareaProps> = ({
  value,
  onChange,
  placeholder = '',
  disabled = false,
  className = '',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const adjustHeight = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const rootFontSize =
      parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    el.style.height = `${(el.scrollHeight / rootFontSize).toFixed(4)}rem`;
  }, []);

  useEffect(() => {
    adjustHeight();
  }, [value, adjustHeight]);

  useEffect(() => {
    window.addEventListener('resize', adjustHeight);
    return () => window.removeEventListener('resize', adjustHeight);
  }, [adjustHeight]);

  return (
    <textarea
      ref={textareaRef}
      rows={1}
      value={value}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => {
        const sanitized = e.target.value.replace(/\r?\n/g, ' ');
        onChange(sanitized);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
        }
      }}
      className={`w-full px-3.5 py-2.5 bg-slate-50/80 rounded-xl border border-slate-200 text-base md:text-sm font-semibold text-primary placeholder-slate-400 leading-snug focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-all resize-none overflow-hidden disabled:opacity-50 ${className}`}
    />
  );
};
