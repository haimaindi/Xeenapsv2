import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckIcon, ChevronDownIcon, PlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';

export interface DropdownOption {
  label: string;
  value: string;
}

export interface FormDropdownProps {
  label?: string;
  options: (string | DropdownOption)[];
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  allowCustom?: boolean;
  showSearch?: boolean;
  isMulti?: boolean;
  multiValues?: string[];
  onAddMulti?: (val: string) => void;
  onRemoveMulti?: (val: string) => void;
  variant?: 'form' | 'compact';
  triggerClassName?: string;
  ariaLabel?: string;
  menuAutoWidth?: boolean;
  /** @deprecated FormDropdown uses native Profile scale by default; use CompactDropdown for toolbars. */
  nativeScale?: boolean;
}

const normalizeOption = (opt: string | DropdownOption): DropdownOption =>
  typeof opt === 'string' ? { label: opt, value: opt } : opt;

const EMPTY_MULTI_VALUES: string[] = [];

export const FormDropdown: React.FC<FormDropdownProps> = ({
  label,
  options,
  value,
  onChange,
  placeholder = 'Select an option',
  className = '',
  disabled = false,
  allowCustom = false,
  showSearch = false,
  isMulti = false,
  multiValues = EMPTY_MULTI_VALUES,
  onAddMulti,
  onRemoveMulti,
  variant = 'form',
  triggerClassName = '',
  ariaLabel,
  menuAutoWidth = false,
}) => {
  const isCompact = variant === 'compact';
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const typeaheadBufferRef = useRef<string>('');
  const typeaheadTimerRef = useRef<number | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [query, setQuery] = useState<string>('');
  const [isFiltering, setIsFiltering] = useState<boolean>(false);

  const dropdownPos = useSmartDropdownPosition({
    isOpen,
    containerRef,
    menuRef: listRef,
    preferredAlignX: 'left',
    preferredAlignY: 'bottom',
    estimatedWidthRem: isCompact || menuAutoWidth ? 13 : 16,
    estimatedHeightRem: 15,
  });

  const normalizedOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: DropdownOption[] = [];
    for (const raw of options) {
      const item = normalizeOption(raw);
      if (typeof raw === 'string' && !raw.trim()) continue;
      const key = item.value.trim().toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(item);
    }
    if (!isMulti && !allowCustom && value && !seen.has(value.trim().toLowerCase())) {
      list.unshift({ label: value, value });
    }
    return list;
  }, [options, value, isMulti, allowCustom]);

  const activeInputText = allowCustom && !isMulti ? value || '' : query;

  const filteredOptions = useMemo(() => {
    const searchTerm = (allowCustom && !isMulti ? (isFiltering ? query : '') : query)
      .trim()
      .toLowerCase();

    if (!searchTerm) return normalizedOptions;

    const startsWithMatches: DropdownOption[] = [];
    const containsMatches: DropdownOption[] = [];

    for (const opt of normalizedOptions) {
      const lbl = opt.label.toLowerCase();
      const val = opt.value.toLowerCase();
      if (lbl.startsWith(searchTerm) || val.startsWith(searchTerm)) {
        startsWithMatches.push(opt);
      } else if (lbl.includes(searchTerm) || val.includes(searchTerm)) {
        containsMatches.push(opt);
      }
    }

    return [...startsWithMatches, ...containsMatches];
  }, [normalizedOptions, query, isFiltering, allowCustom, isMulti]);

  const trimmedTypedValue = (allowCustom && !isMulti ? value || '' : query).trim();
  const hasExactOptionMatch = useMemo(() => {
    const lower = trimmedTypedValue.toLowerCase();
    return normalizedOptions.some(
      (opt) => opt.value.toLowerCase() === lower || opt.label.toLowerCase() === lower
    );
  }, [normalizedOptions, trimmedTypedValue]);

  const alreadySelectedMulti = useMemo(() => {
    const lower = trimmedTypedValue.toLowerCase();
    return multiValues.some((v) => v.toLowerCase() === lower);
  }, [multiValues, trimmedTypedValue]);

  const showCustomAddRow =
    allowCustom &&
    trimmedTypedValue.length > 0 &&
    !hasExactOptionMatch &&
    (!isMulti || !alreadySelectedMulti);

  const totalNavigableCount = filteredOptions.length + (showCustomAddRow ? 1 : 0);

  const openMenu = (withFiltering: boolean = false) => {
    if (disabled) return;
    dropdownPos.recalculate();
    setIsOpen(true);
    setIsFiltering(withFiltering);

    if (!isMulti && !allowCustom) {
      const selectedIdx = normalizedOptions.findIndex((o) => o.value === value);
      setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    } else if (!allowCustom) {
      setActiveIndex(filteredOptions.length > 0 ? 0 : -1);
    } else {
      setActiveIndex(-1);
    }
  };

  const closeMenu = () => {
    setIsOpen(false);
    setIsFiltering(false);
    setActiveIndex(-1);
    if (isMulti || !allowCustom) {
      setQuery('');
    }
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        closeMenu();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMulti, allowCustom]);

  useEffect(() => {
    if (isOpen && activeIndex >= 0 && optionRefs.current[activeIndex]) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [activeIndex, isOpen]);

  useEffect(() => {
    return () => {
      if (typeaheadTimerRef.current !== null) {
        window.clearTimeout(typeaheadTimerRef.current);
      }
    };
  }, []);

  const selectedLabel = useMemo(() => {
    const match = normalizedOptions.find((o) => o.value === value);
    if (match) return match.label;
    return value || '';
  }, [normalizedOptions, value]);

  const handleSelectOption = (optValue: string) => {
    if (isMulti) {
      const exists = multiValues.some((v) => v.toLowerCase() === optValue.toLowerCase());
      if (exists) {
        onRemoveMulti?.(optValue);
      } else {
        onAddMulti?.(optValue);
      }
      setQuery('');
      setIsFiltering(false);
      if (allowCustom) {
        inputRef.current?.focus();
      }
      return;
    }

    onChange(optValue);
    closeMenu();
  };

  const handleCommitCustomValue = () => {
    if (!trimmedTypedValue) return;
    if (isMulti) {
      if (!alreadySelectedMulti) {
        onAddMulti?.(trimmedTypedValue);
      }
      setQuery('');
      setIsFiltering(false);
      setActiveIndex(-1);
      inputRef.current?.focus();
    } else {
      onChange(trimmedTypedValue);
      closeMenu();
    }
  };

  const handleTypeaheadJump = (char: string) => {
    if (typeaheadTimerRef.current !== null) {
      window.clearTimeout(typeaheadTimerRef.current);
    }
    typeaheadBufferRef.current += char.toLowerCase();
    typeaheadTimerRef.current = window.setTimeout(() => {
      typeaheadBufferRef.current = '';
    }, 650);

    const search = typeaheadBufferRef.current;
    const list = isOpen ? filteredOptions : normalizedOptions;

    let matchIdx = list.findIndex((opt) => opt.label.toLowerCase().startsWith(search));
    if (matchIdx === -1 && search.length === 1) {
      matchIdx = list.findIndex((opt) => opt.label.toLowerCase().includes(search));
    }

    if (matchIdx >= 0) {
      if (!isOpen) {
        openMenu(false);
      }
      setActiveIndex(matchIdx);
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(false);
      } else if (totalNavigableCount > 0) {
        setActiveIndex((prev) => (prev + 1) % totalNavigableCount);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(false);
      } else if (totalNavigableCount > 0) {
        setActiveIndex((prev) => (prev <= 0 ? totalNavigableCount - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Home' && isOpen && totalNavigableCount > 0) {
      e.preventDefault();
      setActiveIndex(0);
      return;
    }

    if (e.key === 'End' && isOpen && totalNavigableCount > 0) {
      e.preventDefault();
      setActiveIndex(totalNavigableCount - 1);
      return;
    }

    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(false);
      } else if (activeIndex >= 0 && activeIndex < filteredOptions.length) {
        handleSelectOption(filteredOptions[activeIndex].value);
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        closeMenu();
      }
      return;
    }

    if (e.key === 'Tab') {
      closeMenu();
      return;
    }

    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      handleTypeaheadJump(e.key);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(false);
      } else if (totalNavigableCount > 0) {
        setActiveIndex((prev) => (prev + 1) % totalNavigableCount);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        openMenu(false);
      } else if (totalNavigableCount > 0) {
        setActiveIndex((prev) => (prev <= 0 ? totalNavigableCount - 1 : prev - 1));
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      if (isOpen && activeIndex >= 0 && activeIndex < filteredOptions.length) {
        handleSelectOption(filteredOptions[activeIndex].value);
      } else if (showCustomAddRow) {
        handleCommitCustomValue();
      } else if (isOpen && filteredOptions.length > 0 && activeIndex === -1) {
        handleSelectOption(filteredOptions[0].value);
      } else {
        closeMenu();
      }
      return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        closeMenu();
      }
      return;
    }

    if (e.key === 'Tab') {
      closeMenu();
    }
  };

  const renderDropdownMenu = () => {
    if (!isOpen || disabled) return null;

    return (
      <div
        ref={listRef}
        role="listbox"
        aria-multiselectable={isMulti || undefined}
        className={`absolute z-40 bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden ${
          isCompact || menuAutoWidth
            ? `${dropdownPos.horizontalClass} min-w-full w-max max-w-xs`
            : 'left-0 right-0'
        } ${dropdownPos.verticalClass}`}
      >
        {showSearch && !allowCustom && (
          <div className="p-2 border-b border-slate-100 bg-slate-50/70">
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              placeholder="Search..."
              autoFocus
              className={`w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-primary ${
                isCompact ? 'min-h-11 sm:min-h-10 text-sm font-normal' : 'min-h-11 text-base font-normal'
              }`}
            />
          </div>
        )}

        <div className={`max-h-56 overflow-y-auto py-1 ${UI_TOKENS.dropdown.scrollFit}`}>
          {filteredOptions.length === 0 && !showCustomAddRow ? (
            <div className={`px-3.5 py-2.5 text-slate-400 text-center ${isCompact ? 'text-xs' : 'text-sm'}`}>
              No matching options
            </div>
          ) : (
            <>
              {filteredOptions.map((opt, idx) => {
                const isSelected = isMulti
                  ? multiValues.some((v) => v.toLowerCase() === opt.value.toLowerCase())
                  : value === opt.value;
                const isHighlighted = idx === activeIndex;

                return (
                  <button
                    key={opt.value}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectOption(opt.value)}
                    className={`w-full text-left px-3.5 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isCompact ? 'min-h-11 sm:min-h-10 text-sm' : 'min-h-11 text-base'
                    } ${
                      isHighlighted
                        ? 'bg-slate-100 text-primary'
                        : isSelected
                          ? 'bg-sky-50/70 text-primary'
                          : 'text-slate-700 hover:bg-slate-50'
                    } ${isSelected ? 'font-semibold' : isCompact ? 'font-medium' : 'font-normal'}`}
                  >
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <CheckIcon className="w-4 h-4 text-primary shrink-0" />}
                  </button>
                );
              })}

              {showCustomAddRow && (
                <button
                  ref={(el) => {
                    optionRefs.current[filteredOptions.length] = el;
                  }}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseEnter={() => setActiveIndex(filteredOptions.length)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleCommitCustomValue}
                  className={`w-full text-left px-3.5 py-2 flex items-center gap-2 border-t border-slate-100 transition-colors cursor-pointer ${
                    isCompact ? 'min-h-11 sm:min-h-10 text-sm' : 'min-h-11 text-base'
                  } ${
                    activeIndex === filteredOptions.length
                      ? 'bg-slate-100 text-primary font-semibold'
                      : 'text-primary font-semibold hover:bg-slate-50'
                  }`}
                >
                  <PlusIcon className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {isMulti ? `Add "${trimmedTypedValue}"` : `Use "${trimmedTypedValue}"`}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div ref={containerRef} className={`space-y-1.5 min-w-0 ${className}`}>
      {label && (
        <label className={`block font-semibold text-primary ${isCompact ? 'text-xs' : 'text-sm'}`}>
          {label}
        </label>
      )}

      <div className="relative">
        {allowCustom ? (
          <div
            className={`flex items-center w-full rounded-xl border transition-all ${
              isCompact ? 'min-h-11 sm:min-h-10' : 'min-h-11'
            } ${
              disabled ? 'opacity-50 pointer-events-none' : ''
            } ${
              isOpen
                ? 'bg-white border-primary ring-2 ring-primary/10'
                : 'bg-slate-50/80 border-slate-200 hover:border-slate-300 focus-within:bg-white focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/10'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-expanded={isOpen}
              aria-autocomplete="list"
              value={activeInputText}
              onFocus={() => {
                if (!isOpen) openMenu(false);
              }}
              onChange={(e) => {
                const nextVal = e.target.value;
                setQuery(nextVal);
                setIsFiltering(true);
                if (!isMulti) {
                  onChange(nextVal);
                }
                if (!isOpen) {
                  openMenu(true);
                } else {
                  setActiveIndex(-1);
                }
              }}
              onKeyDown={handleInputKeyDown}
              placeholder={placeholder}
              disabled={disabled}
              className={`w-full min-w-0 bg-transparent pl-3.5 pr-1 py-2 text-slate-800 placeholder:text-slate-400 placeholder:font-normal focus:outline-none ${
                isCompact ? 'text-sm font-medium' : 'text-base font-normal'
              }`}
            />
            <button
              type="button"
              tabIndex={-1}
              aria-label="Toggle options"
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (isOpen) {
                  closeMenu();
                } else {
                  openMenu(false);
                  inputRef.current?.focus();
                }
              }}
              className={`inline-flex items-center justify-center text-slate-400 hover:text-primary transition-colors shrink-0 cursor-pointer ${
                isCompact ? 'min-h-11 min-w-11 sm:min-h-10 sm:min-w-10' : 'min-h-11 min-w-11'
              }`}
            >
              <ChevronDownIcon
                className={`w-4 h-4 transition-transform duration-150 ${isOpen ? 'rotate-180 text-primary' : ''}`}
              />
            </button>
          </div>
        ) : (
          <button
            ref={triggerRef}
            type="button"
            role="combobox"
            aria-label={ariaLabel}
            aria-expanded={isOpen}
            disabled={disabled}
            onClick={() => (isOpen ? closeMenu() : openMenu(false))}
            onKeyDown={handleTriggerKeyDown}
            className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
              isCompact ? 'min-h-11 sm:min-h-10 text-sm font-medium' : 'min-h-11 text-base font-normal'
            } ${
              triggerClassName
                ? `${triggerClassName} focus:outline-none ${isOpen ? 'ring-2 ring-primary/15' : 'focus:ring-2 focus:ring-primary/15'}`
                : isOpen
                ? 'bg-white border-primary ring-2 ring-primary/10'
                : 'bg-slate-50/80 border-slate-200 hover:border-slate-300 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10'
            }`}
          >
            <span
              className={`truncate ${
                selectedLabel && !isMulti
                  ? triggerClassName
                    ? 'text-current'
                    : 'text-slate-800'
                  : 'text-slate-400 font-normal'
              }`}
            >
              {isMulti ? placeholder : selectedLabel || placeholder}
            </span>
            <ChevronDownIcon
              className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                triggerClassName ? 'text-current opacity-80' : 'text-slate-400'
              } ${
                isOpen ? `rotate-180 ${triggerClassName ? '' : 'text-primary'}` : ''
              }`}
            />
          </button>
        )}

        {renderDropdownMenu()}
      </div>

      {isMulti && multiValues.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {multiValues.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-sky-50 text-primary border border-sky-100 text-xs font-medium rounded-lg"
            >
              <span>{v}</span>
              {onRemoveMulti && (
                <button
                  type="button"
                  onClick={() => onRemoveMulti(v)}
                  disabled={disabled}
                  aria-label={`Remove ${v}`}
                  className="text-primary/70 hover:text-rose-600 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XMarkIcon className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

export type CompactDropdownProps = Omit<FormDropdownProps, 'variant' | 'nativeScale'>;

export const CompactDropdown: React.FC<CompactDropdownProps> = (props) => (
  <FormDropdown {...props} variant="compact" />
);
