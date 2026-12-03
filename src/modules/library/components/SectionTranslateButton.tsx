import React, { useEffect, useRef } from 'react';
import {
  ArrowPathIcon,
  CheckIcon,
  ChevronDownIcon,
  LanguageIcon,
  PencilSquareIcon,
} from '@heroicons/react/24/outline';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';

interface SectionTranslateButtonProps {
  sectionKey: string;
  activeLanguage?: string;
  savedLanguageCodes?: string[];
  onSelectLanguage?: (sectionKey: string, langCode: string) => void;
  translatingSection: string | null;
  openTranslationMenu: string | null;
  setOpenTranslationMenu: (menuKey: string | null) => void;
  onTranslate: (sectionKey: string, langCode: string) => void;
  onEdit?: () => void;
  disableActions?: boolean;
}

const EMPTY_LANGUAGE_CODES: string[] = [];

export const SectionTranslateButton: React.FC<SectionTranslateButtonProps> = ({
  sectionKey,
  activeLanguage = 'original',
  savedLanguageCodes = EMPTY_LANGUAGE_CODES,
  onSelectLanguage,
  translatingSection,
  openTranslationMenu,
  setOpenTranslationMenu,
  onTranslate,
  onEdit,
  disableActions = false,
}) => {
  const isTranslatingThis = translatingSection === sectionKey;
  const isBusy = Boolean(translatingSection) || disableActions;

  const viewMenuKey = `view:${sectionKey}`;
  const translateMenuKey = `translate:${sectionKey}`;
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
    estimatedWidthRem: 12,
    estimatedHeightRem: 14,
  });

  const translateMenuPosition = useSmartDropdownPosition({
    isOpen: isTranslateMenuOpen,
    containerRef: translateContainerRef,
    menuRef: translateMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 13,
    estimatedHeightRem: 16,
  });

  useEffect(() => {
    if (!isViewMenuOpen && !isTranslateMenuOpen) return;
    const handleOutsideClick = () => {
      setOpenTranslationMenu(null);
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [isViewMenuOpen, isTranslateMenuOpen, setOpenTranslationMenu]);

  const savedLanguageOptions = SUPPORTED_LANGUAGES.filter((lang) =>
    savedLanguageCodes.includes(lang.code)
  );

  const activeLanguageLabel =
    activeLanguage === 'original'
      ? 'Original'
      : SUPPORTED_LANGUAGES.find((l) => l.code === activeLanguage)?.name || activeLanguage;

  return (
    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
      {/* Compact View Switcher Dropdown (shown when 1+ saved translations exist) */}
      {savedLanguageOptions.length > 0 && onSelectLanguage && (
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
              <div className={`max-h-56 overflow-y-auto custom-scrollbar space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}>
                <button
                  type="button"
                  onClick={() => {
                    onSelectLanguage(sectionKey, 'original');
                    setOpenTranslationMenu(null);
                  }}
                  className={`w-full min-h-11 text-left px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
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
                        onSelectLanguage(sectionKey, lang.code);
                        setOpenTranslationMenu(null);
                      }}
                      className={`w-full min-h-11 text-left px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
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
          disabled={isBusy}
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
            <div className={`max-h-56 overflow-y-auto custom-scrollbar space-y-0.5 ${UI_TOKENS.dropdown.scrollFit}`}>
              {SUPPORTED_LANGUAGES.map((lang) => {
                const isSaved = savedLanguageCodes.includes(lang.code);
                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onTranslate(sectionKey, lang.code)}
                    className="w-full min-h-11 sm:min-h-10 text-left px-3 py-2 text-sm font-semibold text-primary hover:bg-sky-50 rounded-lg transition-colors flex items-center justify-between gap-2 cursor-pointer"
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

      {/* Edit Action Button */}
      {onEdit && (
        <button
          type="button"
          disabled={isBusy}
          onClick={(e) => {
            e.stopPropagation();
            setOpenTranslationMenu(null);
            onEdit();
          }}
          className="min-h-11 sm:min-h-10 px-3 py-1.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer border bg-white text-slate-700 border-slate-200 hover:border-primary hover:text-primary hover:bg-slate-50 disabled:opacity-50"
        >
          <PencilSquareIcon className="w-4 h-4 shrink-0" />
          <span>Edit</span>
        </button>
      )}
    </div>
  );
};

export default SectionTranslateButton;
