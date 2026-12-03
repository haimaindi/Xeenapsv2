import React from 'react';
import { MagnifyingGlassIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useTypewriter } from '@logic/hooks/useTypewriter';

interface SmartSearchBoxProps {
  value: string;
  onChange: (val: string) => void;
  onSearch?: (val: string) => void;
  placeholder?: string;
  phrases?: string[];
  className?: string;
  'data-tour'?: string;
}

const DEFAULT_PHRASES = [
  "Search collection title...",
  "Search author or publisher...",
  "Search category or topic...",
  "Search research keyword..."
];

export const SmartSearchBox: React.FC<SmartSearchBoxProps> = ({
  value,
  onChange,
  onSearch,
  placeholder,
  phrases = DEFAULT_PHRASES,
  className = '',
  'data-tour': dataTour,
}) => {
  const animatedPlaceholder = useTypewriter({
    phrases,
    typingSpeed: 70,
    deletingSpeed: 35,
    pauseDuration: 2200,
    enabled: !placeholder && !value
  });

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onSearch) {
      onSearch(value);
    }
  };

  const currentPlaceholder = placeholder ?? animatedPlaceholder;

  return (
    <div data-tour={dataTour} className={`relative flex-1 w-full max-w-2xl ${className}`}>
      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
        <MagnifyingGlassIcon className="w-4 h-4 stroke-2" />
      </div>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={currentPlaceholder}
        className="w-full min-h-11 lg:min-h-10 pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base md:text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-0 focus:bg-white focus:border-primary transition-colors"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            if (onSearch) onSearch('');
          }}
          className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          aria-label="Clear search"
        >
          <XMarkIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
