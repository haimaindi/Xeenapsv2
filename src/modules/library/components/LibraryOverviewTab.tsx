import React, { useEffect, useRef, useState } from 'react';
import {
  HashtagIcon,
  TagIcon,
  BookOpenIcon,
  ClockIcon,
  ArrowPathIcon,
  DocumentTextIcon,
  LanguageIcon,
  CheckIcon,
  ChevronDownIcon,
} from '@heroicons/react/24/outline';
import { LibraryItem, PubInfo, Identifiers } from '@logic/types';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';
import { OverviewTabSkeleton } from './LibraryDetailSkeletons';

interface LibraryOverviewTabProps {
  currentItem: LibraryItem;
  pubInfo: PubInfo;
  identifiers: Identifiers;
  tags: { keywords?: string[]; labels?: string[] };
  displayDate: string | null;
  authorsText: string;
  formatTimeMeta: (dateStr: string) => string;
  isLoading?: boolean;
  isSyncing?: boolean;
  onOpenContentManager: () => void;
  activeAbstractLanguage: string;
  onSelectAbstractLanguage: (langCode: string) => void;
  isTranslatingAbstract?: boolean;
  translatingTargetLabel?: string;
  onTranslateAbstract: (langCode: string) => void;
}

export const LibraryOverviewTab: React.FC<LibraryOverviewTabProps> = ({
  currentItem,
  pubInfo,
  identifiers,
  tags,
  displayDate,
  authorsText,
  formatTimeMeta,
  isLoading,
  isSyncing,
  onOpenContentManager,
  activeAbstractLanguage,
  onSelectAbstractLanguage,
  isTranslatingAbstract = false,
  translatingTargetLabel,
  onTranslateAbstract,
}) => {
  const [openMenu, setOpenMenu] = useState<'view' | 'translate' | null>(null);
  const viewContainerRef = useRef<HTMLDivElement>(null);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const translateContainerRef = useRef<HTMLDivElement>(null);
  const translateMenuRef = useRef<HTMLDivElement>(null);

  const isViewMenuOpen = openMenu === 'view';
  const isTranslateMenuOpen = openMenu === 'translate';

  const viewMenuPosition = useSmartDropdownPosition({
    isOpen: isViewMenuOpen,
    containerRef: viewContainerRef,
    menuRef: viewMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 13,
    estimatedHeightRem: 14,
  });

  const translateMenuPosition = useSmartDropdownPosition({
    isOpen: isTranslateMenuOpen,
    containerRef: translateContainerRef,
    menuRef: translateMenuRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 13,
    estimatedHeightRem: 15,
  });

  useEffect(() => {
    if (!openMenu) return;
    const handleOutsideClick = () => setOpenMenu(null);
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('click', handleOutsideClick);
    window.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('click', handleOutsideClick);
      window.removeEventListener('keydown', handleEscape);
    };
  }, [openMenu]);

  const abstractTranslations = currentItem.supportingReferences?.abstractTranslations || {};
  const translatedLanguageOptions = SUPPORTED_LANGUAGES.filter((lang) =>
    Boolean(abstractTranslations[lang.code])
  );
  const activeLanguageLabel =
    activeAbstractLanguage === 'original'
      ? 'Original'
      : SUPPORTED_LANGUAGES.find((l) => l.code === activeAbstractLanguage)?.name ||
        activeAbstractLanguage;

  const hasOriginalAbstract = Boolean(
    currentItem.abstract && currentItem.abstract.replace(/<[^>]+>/g, '').trim()
  );

  const displayedAbstractHtml =
    activeAbstractLanguage !== 'original' && abstractTranslations[activeAbstractLanguage]
      ? abstractTranslations[activeAbstractLanguage]
      : currentItem.abstract || 'No abstract content found.';

  const hasPublicationInfo = Boolean(
    displayDate ||
      currentItem.publisher ||
      pubInfo.journal ||
      pubInfo.vol ||
      pubInfo.issue ||
      pubInfo.pages ||
      Object.values(identifiers).some((v) => Boolean(v))
  );

  if (isLoading && !isSyncing) {
    return <OverviewTabSkeleton />;
  }

  return (
    <div className="space-y-4">
      {/* 1. Header Metadata Card */}
      <header className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="px-2.5 py-1 bg-primary text-white text-xs font-semibold rounded-lg">
                  {currentItem.type}
                </span>
                {currentItem.category && (
                  <span className="px-2.5 py-1 bg-sky-50 text-primary border border-sky-100 text-xs font-semibold rounded-lg">
                    {currentItem.category}
                  </span>
                )}
                {currentItem.topic && (
                  <span className="px-2.5 py-1 bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold rounded-lg">
                    {currentItem.topic}
                  </span>
                )}
                {currentItem.subTopic && (
                  <span className="px-2.5 py-1 bg-slate-50 text-slate-600 border border-slate-200 text-xs font-medium rounded-lg">
                    {currentItem.subTopic}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenContentManager}
                className="min-h-11 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white border border-slate-200 text-primary hover:bg-slate-50 hover:border-primary rounded-xl text-sm font-semibold shadow-sm transition-colors shrink-0 cursor-pointer"
              >
                <DocumentTextIcon className="w-4 h-4 shrink-0" />
                <span>Extracted Content</span>
              </button>
            </div>

            <div className="space-y-1.5">
              <h1 className="text-xl md:text-2xl font-bold text-primary leading-snug break-words">
                {currentItem.title}
              </h1>

              <p className="text-sm font-semibold text-slate-700">
                {authorsText === 'N/A' ? 'Unknown' : authorsText}
              </p>
            </div>

            {/* Year, Publisher, Journal & Identifiers metadata */}
            {hasPublicationInfo && (
              <div className="bg-slate-50/70 rounded-xl p-3.5 border border-slate-100 space-y-2">
                {displayDate && (
                  <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                    <span className="text-xs font-semibold text-slate-500 w-24 shrink-0">
                      Year
                    </span>
                    <p className="text-xs font-medium font-mono text-slate-800">{displayDate}</p>
                  </div>
                )}

                {currentItem.publisher && (
                  <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                    <span className="text-xs font-semibold text-slate-500 w-24 shrink-0">
                      Publisher
                    </span>
                    <p className="text-xs font-medium text-slate-800">{currentItem.publisher}</p>
                  </div>
                )}

                {(pubInfo.journal || pubInfo.vol || pubInfo.issue || pubInfo.pages) && (
                  <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-4">
                    <span className="text-xs font-semibold text-slate-500 w-24 shrink-0">
                      Publication
                    </span>
                    <p className="text-xs font-semibold text-primary">
                      {[
                        pubInfo.journal,
                        pubInfo.vol ? `Vol. ${pubInfo.vol}` : '',
                        pubInfo.issue ? `No. ${pubInfo.issue}` : '',
                        pubInfo.pages ? `pp. ${pubInfo.pages}` : '',
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  </div>
                )}

                {Object.values(identifiers).some((v) => Boolean(v)) && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-4">
                    <span className="text-xs font-semibold text-slate-500 w-24 shrink-0">
                      Identifiers
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {identifiers.doi && (
                        <span className="text-xs font-mono text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 break-all">
                          DOI: {identifiers.doi}
                        </span>
                      )}
                      {identifiers.issn && (
                        <span className="text-xs font-mono text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 break-all">
                          ISSN: {identifiers.issn}
                        </span>
                      )}
                      {identifiers.isbn && (
                        <span className="text-xs font-mono text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 break-all">
                          ISBN: {identifiers.isbn}
                        </span>
                      )}
                      {identifiers.pmid && (
                        <span className="text-xs font-mono text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 break-all">
                          PMID: {identifiers.pmid}
                        </span>
                      )}
                      {identifiers.arxiv && (
                        <span className="text-xs font-mono text-slate-700 bg-white px-2 py-0.5 rounded-md border border-slate-200 break-all">
                          arXiv: {identifiers.arxiv}
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Timestamps Footer */}
            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
              <div className="flex items-center gap-1.5">
                <ClockIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Created: {formatTimeMeta(currentItem.createdAt)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ArrowPathIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Updated: {formatTimeMeta(currentItem.updatedAt)}</span>
              </div>
            </div>
          </>
        </header>
      {/* 2. Keywords & Labels Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
          <h3 className="text-xs font-bold text-primary flex items-center gap-1.5">
            <HashtagIcon className="w-4 h-4 text-primary/70 shrink-0" />
            <span>Keywords</span>
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {tags.keywords && tags.keywords.length > 0 ? (
              tags.keywords.map((k: string) => (
                <span
                  key={k}
                  className="px-2.5 py-1 bg-sky-50 border border-sky-100 rounded-lg text-xs font-medium text-primary"
                >
                  {k}
                </span>
              ))
            ) : (
              <p className="text-xs text-slate-400">No keywords.</p>
            )}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
          <h3 className="text-xs font-bold text-primary flex items-center gap-1.5">
            <TagIcon className="w-4 h-4 text-primary/70 shrink-0" />
            <span>Labels</span>
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {tags.labels && tags.labels.length > 0 ? (
              tags.labels.map((l: string) => (
                <span
                  key={l}
                  className="px-2.5 py-1 bg-slate-100 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                >
                  {l}
                </span>
              ))
            ) : (
              <p className="text-xs text-slate-400">No labels.</p>
            )}
          </div>
        </div>
      </section>

      {/* 3. Abstract / Brief Summary Section */}
      <section className="bg-white p-5 md:p-6 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-sm font-bold text-primary flex items-center gap-1.5">
            <BookOpenIcon className="w-4 h-4 text-primary/70 shrink-0" />
            <span>Abstract / Brief Summary</span>
          </h3>

          {!(isLoading && !isSyncing) && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {translatedLanguageOptions.length > 0 && (
                <div className="relative shrink-0" ref={viewContainerRef}>
                  <button
                    type="button"
                    disabled={isTranslatingAbstract}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenu(isViewMenuOpen ? null : 'view');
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
                            onSelectAbstractLanguage('original');
                            setOpenMenu(null);
                          }}
                          className={`w-full text-left min-h-11 sm:min-h-10 px-3 py-2 text-sm font-semibold rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                            activeAbstractLanguage === 'original'
                              ? 'bg-sky-50 text-primary'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>Original</span>
                          {activeAbstractLanguage === 'original' && (
                            <CheckIcon className="w-4 h-4 text-primary shrink-0" />
                          )}
                        </button>
                        {translatedLanguageOptions.map((lang) => {
                          const isActive = activeAbstractLanguage === lang.code;
                          return (
                            <button
                              key={lang.code}
                              type="button"
                              onClick={() => {
                                onSelectAbstractLanguage(lang.code);
                                setOpenMenu(null);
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

              <div className="relative shrink-0" ref={translateContainerRef}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpenMenu(isTranslateMenuOpen ? null : 'translate');
                  }}
                  disabled={isTranslatingAbstract || !hasOriginalAbstract}
                  className="min-h-11 sm:min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-primary hover:bg-sky-50 hover:border-primary rounded-xl text-sm font-semibold transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isTranslatingAbstract ? (
                    <>
                      <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                      <span>Translating...</span>
                    </>
                  ) : (
                    <>
                      <LanguageIcon className="w-4 h-4 shrink-0" />
                      <span>Translate</span>
                    </>
                  )}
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
                        const isSaved = Boolean(abstractTranslations[lang.code]);
                        return (
                          <button
                            key={lang.code}
                            type="button"
                            onClick={() => {
                              setOpenMenu(null);
                              onTranslateAbstract(lang.code);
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
          )}
        </div>

        {isTranslatingAbstract && (
          <div className="flex items-center gap-2 px-3.5 py-2.5 bg-sky-50/70 border border-sky-100 rounded-xl text-xs sm:text-sm font-medium text-primary">
            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            <span>
              Translating Original abstract{translatingTargetLabel ? ` to ${translatingTargetLabel}` : ''}...
            </span>
          </div>
        )}

        {isLoading && !isSyncing ? (
          <div className="space-y-2">
            <div className="h-4 w-full skeleton rounded-md" />
            <div className="h-4 w-full skeleton rounded-md" />
            <div className="h-4 w-3/4 skeleton rounded-md" />
          </div>
        ) : (
          <div
            className="text-sm sm:text-base leading-relaxed text-slate-700 whitespace-pre-wrap text-justify break-words"
            dangerouslySetInnerHTML={{
              __html: displayedAbstractHtml,
            }}
          />
        )}
      </section>
    </div>
  );
};

export default LibraryOverviewTab;
