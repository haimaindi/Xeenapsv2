import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowPathIcon,
  CheckIcon,
  ChevronDownIcon,
  ClipboardDocumentIcon,
  LanguageIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { showXeenapsToast } from '@logic/utils';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';

interface BrainstormingFieldToolbarProps {
  fieldKey: string;
  label: string;
  required?: boolean;
  originalText: string;
  savedTranslations?: Record<string, string>;
  activeLanguage?: string;
  translatingField: string | null;
  openTranslationMenu: string | null;
  setOpenTranslationMenu: (menuKey: string | null) => void;
  onSelectLanguage: (fieldKey: string, langCode: string) => void;
  onTranslateField: (fieldKey: string, langCode: string) => void;
  disableActions?: boolean;
  showAiRegenerate?: boolean;
  isRegeneratingAi?: boolean;
  onRegenerateAi?: () => void;
}

export const BrainstormingFieldToolbar: React.FC<BrainstormingFieldToolbarProps> = ({
  fieldKey,
  label,
  required = false,
  originalText,
  savedTranslations = {},
  activeLanguage = 'original',
  translatingField,
  openTranslationMenu,
  setOpenTranslationMenu,
  onSelectLanguage,
  onTranslateField,
  disableActions = false,
  showAiRegenerate = false,
  isRegeneratingAi = false,
  onRegenerateAi,
}) => {
  const [copied, setCopied] = useState(false);

  const isTranslatingThis = translatingField === fieldKey;
  const isBusy = Boolean(translatingField) || Boolean(isRegeneratingAi) || disableActions;

  const viewMenuKey = `view:${fieldKey}`;
  const translateMenuKey = `translate:${fieldKey}`;
  const isViewMenuOpen = openTranslationMenu === viewMenuKey;
  const isTranslateMenuOpen = openTranslationMenu === translateMenuKey;

  const viewContainerRef = useRef<HTMLDivElement>(null);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const translateContainerRef = useRef<HTMLDivElement>(null);
  const translateMenuRef = useRef<HTMLDivElement>(null);

  const viewMenuPosition = useSmartDropdownPosition({
    isOpen: isViewMenuOpen,
    containerRef: viewContainerRef,
    menuRef: viewMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 11,
    estimatedHeightRem: 14,
  });

  const translateMenuPosition = useSmartDropdownPosition({
    isOpen: isTranslateMenuOpen,
    containerRef: translateContainerRef,
    menuRef: translateMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 12,
    estimatedHeightRem: 15,
  });

  useEffect(() => {
    if (!isViewMenuOpen && !isTranslateMenuOpen) return;
    const handleOutsideClick = () => {
      setOpenTranslationMenu(null);
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [isViewMenuOpen, isTranslateMenuOpen, setOpenTranslationMenu]);

  const savedCodes = Object.keys(savedTranslations || {}).filter(
    (code) => code !== 'original' && Boolean(savedTranslations[code]?.trim())
  );
  const hasOriginal = Boolean(savedTranslations?.original?.trim());
  const hasAnySaved = savedCodes.length > 0 || (hasOriginal && activeLanguage !== 'original');

  const savedLanguageOptions = SUPPORTED_LANGUAGES.filter((lang) =>
    savedCodes.includes(lang.code)
  );

  const activeLanguageLabel =
    activeLanguage === 'original'
      ? 'Original'
      : SUPPORTED_LANGUAGES.find((l) => l.code === activeLanguage)?.name || activeLanguage;

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const textToCopy = (originalText || '').trim();
    if (!textToCopy) {
      showXeenapsToast('warning', `${label} is empty.`);
      return;
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      showXeenapsToast('success', `${label} copied to clipboard.`);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      showXeenapsToast('error', 'Failed to copy text to clipboard.');
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-sm font-semibold text-primary">
          {label} {required && <span className="text-rose-500">*</span>}
        </label>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {/* Per-Field AI Generate / Regenerate Button */}
          {showAiRegenerate && onRegenerateAi && (
            <button
              type="button"
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation();
                onRegenerateAi();
              }}
              title={`Generate or regenerate ${label} with AI based on other session fields`}
              className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border bg-white text-primary border-slate-200 hover:border-primary hover:bg-sky-50 disabled:opacity-50"
            >
              {isRegeneratingAi ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0 text-primary" />
              ) : (
                <SparklesIcon className="w-4 h-4 shrink-0 text-primary" />
              )}
              <span>{isRegeneratingAi ? 'Generating...' : 'AI Generate'}</span>
            </button>
          )}

          {/* Copy to Clipboard Button */}
          <button
            type="button"
            disabled={isBusy}
            onClick={(e) => void handleCopy(e)}
            className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border bg-white text-slate-700 border-slate-200 hover:border-primary hover:text-primary hover:bg-slate-50 disabled:opacity-50"
          >
            {copied ? (
              <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <ClipboardDocumentIcon className="w-4 h-4 shrink-0" />
            )}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {/* Language Switcher Dropdown (Shown when original is stashed or translations exist) */}
          {hasAnySaved && (
            <div className="relative shrink-0" ref={viewContainerRef}>
              <button
                type="button"
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenTranslationMenu(isViewMenuOpen ? null : viewMenuKey);
                }}
                className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200 disabled:opacity-50"
              >
                <span>{activeLanguageLabel}</span>
                <ChevronDownIcon className="w-4 h-4 shrink-0" />
              </button>

              {isViewMenuOpen && (
                <div
                  ref={viewMenuRef}
                  onClick={(e) => e.stopPropagation()}
                  className={`absolute ${viewMenuPosition.horizontalClass} ${viewMenuPosition.verticalClass} w-52 bg-white rounded-xl shadow-lg border border-slate-200 p-1.5 z-40 font-sans`}
                >
                  <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                    <p className="text-xs font-semibold text-slate-500">
                      Switch Language Version
                    </p>
                  </div>
                  <div className={`max-h-56 overflow-y-auto space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelectLanguage(fieldKey, 'original');
                        setOpenTranslationMenu(null);
                      }}
                      className={`w-full text-left min-h-11 sm:min-h-10 px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                        activeLanguage === 'original'
                          ? 'bg-sky-50 text-primary'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span>Original</span>
                      {activeLanguage === 'original' && (
                        <CheckIcon className="w-4 h-4 text-primary shrink-0" />
                      )}
                    </button>
                    {savedLanguageOptions.map((lang) => {
                      const isActive = activeLanguage === lang.code;
                      return (
                        <button
                          key={lang.code}
                          type="button"
                          onClick={() => {
                            onSelectLanguage(fieldKey, lang.code);
                            setOpenTranslationMenu(null);
                          }}
                          className={`w-full text-left min-h-11 sm:min-h-10 px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                            isActive
                              ? 'bg-sky-50 text-primary'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{lang.name}</span>
                          {isActive && (
                            <CheckIcon className="w-4 h-4 text-primary shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Translate Action Button */}
          <div className="relative shrink-0" ref={translateContainerRef}>
            <button
              type="button"
              disabled={isBusy || !originalText.trim()}
              onClick={(e) => {
                e.stopPropagation();
                setOpenTranslationMenu(isTranslateMenuOpen ? null : translateMenuKey);
              }}
              className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border bg-white text-primary border-slate-200 hover:border-primary hover:bg-sky-50 disabled:opacity-50"
            >
              {isTranslatingThis ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <LanguageIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{isTranslatingThis ? 'Translating...' : 'Translate'}</span>
            </button>

            {isTranslateMenuOpen && (
              <div
                ref={translateMenuRef}
                onClick={(e) => e.stopPropagation()}
                className={`absolute ${translateMenuPosition.horizontalClass} ${translateMenuPosition.verticalClass} w-52 bg-white rounded-xl shadow-lg border border-slate-200 p-1.5 z-40 font-sans`}
              >
                <div className="px-2.5 py-1.5 border-b border-slate-100 mb-1">
                  <p className="text-xs font-semibold text-slate-500">
                    Translate to
                  </p>
                </div>
                <div className={`max-h-56 overflow-y-auto space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}>
                  {SUPPORTED_LANGUAGES.map((lang) => {
                    const isSaved = savedCodes.includes(lang.code);
                    return (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => {
                          setOpenTranslationMenu(null);
                          onTranslateField(fieldKey, lang.code);
                        }}
                        className="w-full text-left min-h-11 sm:min-h-10 px-3 py-2 text-sm font-semibold text-primary hover:bg-sky-50 rounded-lg transition-colors flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span className="truncate">{lang.name}</span>
                        {isSaved && (
                          <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-primary text-xs font-semibold shrink-0">
                            Saved
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BrainstormingFieldToolbar;

