import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  SparklesIcon,
  ArrowPathIcon,
  TrashIcon,
  PlusIcon,
  DocumentDuplicateIcon,
  ArrowTopRightOnSquareIcon,
  CheckIcon,
  ChevronDownIcon,
  LinkIcon,
  BookOpenIcon,
  InformationCircleIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { BookOpenCheck } from 'lucide-react';
import { LibraryItem, LiteratureArticle } from '@logic/types';
import { extractCoreTopicWords } from '@logic/services/imageSearchService';
import { searchAcademicPapers } from '@logic/services/academicSearchService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';
import {
  formatReferenceCitationText,
  isDuplicateReference,
  isSameArticleAsLibraryItem,
} from '../utils/libraryReferenceMapper';
import { AddReferenceDoiModal } from './AddReferenceDoiModal';
import { LinkLibraryReferenceModal } from './LinkLibraryReferenceModal';
import { ReferenceSearchCandidatesModal } from './ReferenceSearchCandidatesModal';

interface LibraryReferencesTabProps {
  item: LibraryItem;
  structuredReferences?: LiteratureArticle[];
  legacyStringReferences?: string[];
  keywords: string[];
  onUpdateReferences: (
    newStructured: LiteratureArticle[],
    newLegacyStrings: string[]
  ) => Promise<void>;
  onOpenLibraryItem?: (libraryItemId: string, fallbackUrl?: string) => Promise<void>;
  onUpdateSearchQuery?: (newQuery: string) => Promise<void> | void;
}

const EMPTY_STRUCTURED_REFERENCES: LiteratureArticle[] = [];
const EMPTY_LEGACY_REFERENCES: string[] = [];

export const LibraryReferencesTab: React.FC<LibraryReferencesTabProps> = ({
  item,
  structuredReferences = EMPTY_STRUCTURED_REFERENCES,
  legacyStringReferences = EMPTY_LEGACY_REFERENCES,
  keywords,
  onUpdateReferences,
  onOpenLibraryItem,
  onUpdateSearchQuery,
}) => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState(() => {
    const saved = item.supportingReferences?.queries?.literatureQuery?.trim();
    if (saved) return saved;
    return extractCoreTopicWords(item.topic || item.title, keywords);
  });
  const lastSyncedQueryRef = useRef<string>(
    item.supportingReferences?.queries?.literatureQuery?.trim() || ''
  );
  const lastItemIdRef = useRef<string>(item.id);

  useEffect(() => {
    const saved = item.supportingReferences?.queries?.literatureQuery?.trim() || '';
    if (lastItemIdRef.current !== item.id) {
      lastItemIdRef.current = item.id;
      lastSyncedQueryRef.current = saved;
      setSearchQuery(saved || extractCoreTopicWords(item.topic || item.title, keywords));
      return;
    }
    if (saved && saved !== lastSyncedQueryRef.current) {
      lastSyncedQueryRef.current = saved;
      setSearchQuery(saved);
    }
  }, [item.id, item.supportingReferences?.queries?.literatureQuery, item.topic, item.title, keywords]);

  const [isSearching, setIsSearching] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openingLibraryId, setOpeningLibraryId] = useState<string | null>(null);

  // Add dropdown & modals
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isDoiModalOpen, setIsDoiModalOpen] = useState(false);
  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  const addMenuRef = useRef<HTMLDivElement>(null);
  const addMenuPanelRef = useRef<HTMLDivElement>(null);

  const addMenuPos = useSmartDropdownPosition({
    isOpen: isAddMenuOpen,
    containerRef: addMenuRef,
    menuRef: addMenuPanelRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 14,
    estimatedHeightRem: 7.5,
  });

  // Search preview candidates modal state
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [searchCandidates, setSearchCandidates] = useState<LiteratureArticle[]>([]);
  const [searchPage, setSearchPage] = useState(1);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [isLoadingSearchPage, setIsLoadingSearchPage] = useState(false);
  const [activeModalQuery, setActiveModalQuery] = useState('');

  // Add-to-Library PDF extraction warning modal state
  const [pendingAddRef, setPendingAddRef] = useState<LiteratureArticle | null>(null);

  // Filter out any reference that is the item itself (protect against self-referencing)
  const filterSelfRef = (list: LiteratureArticle[]) =>
    list.filter((ref) => !isSameArticleAsLibraryItem(item, ref));

  // References list state (initial Add Library enrichment gets up to 5; manual additions have no cap)
  const [references, setReferences] = useState<LiteratureArticle[]>(() =>
    filterSelfRef(structuredReferences)
  );

  useEffect(() => {
    const rawIncoming = structuredReferences || EMPTY_STRUCTURED_REFERENCES;
    const incoming = filterSelfRef(rawIncoming);

    // Auto-heal: If database had self-referencing reference stored previously, clean it and sync to Supabase!
    if (rawIncoming.length !== incoming.length) {
      const legacyStrings = incoming.map(formatReferenceCitationText);
      void onUpdateReferences(incoming, legacyStrings);
    }

    setReferences((prev) => {
      if (prev === incoming) return prev;
      if (prev.length === 0 && incoming.length === 0) return prev;
      if (
        prev.length === incoming.length &&
        prev.every((p, idx) => {
          const next = incoming[idx];
          return (
            next &&
            p.libraryItemId === next.libraryItemId &&
            p.paperId === next.paperId &&
            p.doi === next.doi &&
            p.title === next.title &&
            p.url === next.url
          );
        })
      ) {
        return prev;
      }
      return incoming;
    });
  }, [item.id, item.doi, item.title, structuredReferences]);

  useEffect(() => {
    if (!isAddMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setIsAddMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsAddMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAddMenuOpen]);

  const handlePerformResearch = async (overrideQuery?: string, pageToFetch = 1) => {
    const q = (overrideQuery !== undefined ? overrideQuery : searchQuery).trim();
    if (!q) return;

    if (pageToFetch === 1) {
      if (overrideQuery !== undefined) {
        setSearchQuery(q);
      }
      lastSyncedQueryRef.current = q;
      void onUpdateSearchQuery?.(q);
      setIsSearching(true);
    } else {
      setIsLoadingSearchPage(true);
    }

    try {
      const res = await searchAcademicPapers({
        query: q,
        page: pageToFetch,
        limit: 20,
        searchField: 'all',
        sortBy: 'relevance',
      });

      const freshCandidates = res.items.filter(
        (candidate) =>
          !isSameArticleAsLibraryItem(item, candidate) &&
          !isDuplicateReference(references, candidate)
      );

      if (pageToFetch === 1 && res.items.length === 0) {
        showXeenapsToast('info', 'No references found for this query.');
        return;
      }

      if (pageToFetch === 1 && freshCandidates.length === 0 && !res.hasMore) {
        showXeenapsToast('info', 'All matching references from this search are already in your list.');
        return;
      }

      setActiveModalQuery(q);
      setSearchPage(pageToFetch);
      setSearchHasMore(res.hasMore);
      setSearchCandidates(freshCandidates);
      setIsSearchModalOpen(true);
    } catch {
      showXeenapsToast('error', 'Failed to load reference search results.');
    } finally {
      setIsSearching(false);
      setIsLoadingSearchPage(false);
    }
  };

  const handleToggleCandidateReference = async (candidate: LiteratureArticle) => {
    if (isSameArticleAsLibraryItem(item, candidate)) {
      showXeenapsToast('warning', 'Cannot add this item itself as a relevant reference.');
      return;
    }

    const exists = isDuplicateReference(references, candidate);

    if (exists) {
      const candidateDoi = (candidate.doi || '').trim().toLowerCase();
      const candidateId = (candidate.paperId || '').trim().toLowerCase();
      const candidateTitle = (candidate.title || '').trim().toLowerCase();

      const updated = references.filter((existing) => {
        const existingDoi = (existing.doi || '').trim().toLowerCase();
        const existingId = (existing.paperId || '').trim().toLowerCase();
        const existingTitle = (existing.title || '').trim().toLowerCase();
        if (candidateDoi && existingDoi && candidateDoi === existingDoi) return false;
        if (candidateId && existingId && candidateId === existingId) return false;
        if (candidateTitle && existingTitle && candidateTitle === existingTitle) return false;
        return true;
      });

      setReferences(updated);
      const legacyStrings = updated.map(formatReferenceCitationText);
      await onUpdateReferences(updated, legacyStrings);
      showXeenapsToast('info', 'Reference removed from list.');
      return;
    }

    const updated = [candidate, ...references];
    setReferences(updated);
    const legacyStrings = updated.map(formatReferenceCitationText);
    await onUpdateReferences(updated, legacyStrings);
    showXeenapsToast('success', 'Reference added to list.');
  };

  const handleConfirmAddDoi = async (article: LiteratureArticle) => {
    if (isSameArticleAsLibraryItem(item, article)) {
      showXeenapsToast('warning', 'Cannot add this item itself as a relevant reference.');
      return;
    }

    if (isDuplicateReference(references, article)) {
      showXeenapsToast('info', 'This reference is already in the reference list.');
      return;
    }

    const updated = [article, ...references];
    setReferences(updated);

    const legacyStrings = updated.map(formatReferenceCitationText);
    await onUpdateReferences(updated, legacyStrings);
    showXeenapsToast('success', `Added: ${article.title.substring(0, 35)}...`);
  };

  const handleConfirmLinkLibrary = async (selectedArticles: LiteratureArticle[]) => {
    const uniqueNew = selectedArticles.filter(
      (candidate) =>
        !isSameArticleAsLibraryItem(item, candidate) &&
        !isDuplicateReference(references, candidate)
    );

    if (uniqueNew.length === 0) {
      showXeenapsToast('info', 'Selected items are already in the reference list.');
      return;
    }

    const updated = [...uniqueNew, ...references];
    setReferences(updated);

    const legacyStrings = updated.map(formatReferenceCitationText);
    await onUpdateReferences(updated, legacyStrings);
    showXeenapsToast(
      'success',
      uniqueNew.length === 1
        ? 'Linked 1 reference from Library.'
        : `Linked ${uniqueNew.length} references from Library.`
    );
  };

  const handleDeleteReference = async (indexToDelete: number) => {
    const isConfirmed = await showXeenapsDeleteConfirm(1);
    if (!isConfirmed) return;

    const updated = references.filter((_, idx) => idx !== indexToDelete);
    setReferences(updated);

    const legacyStrings = updated.map(formatReferenceCitationText);
    await onUpdateReferences(updated, legacyStrings);

    showXeenapsToast('success', 'Reference removed from list.');
  };

  const handleCopyCitation = (art: LiteratureArticle, idx: number) => {
    const citation = formatReferenceCitationText(art);
    navigator.clipboard.writeText(citation);
    setCopiedId(art.paperId || String(idx));
    showXeenapsToast('success', 'Citation copied.');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleOpenLinkedItem = async (libraryItemId: string, fallbackUrl?: string) => {
    if (!onOpenLibraryItem) {
      if (fallbackUrl) {
        window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
      }
      return;
    }

    setOpeningLibraryId(libraryItemId);
    try {
      await onOpenLibraryItem(libraryItemId, fallbackUrl);
    } finally {
      setOpeningLibraryId(null);
    }
  };

  const handleAddToLibrary = (art: LiteratureArticle) => {
    setPendingAddRef(art);
  };

  const handleProceedMetadataAdd = () => {
    if (!pendingAddRef) return;
    const targetRef = pendingAddRef;
    setPendingAddRef(null);
    navigate('/add', {
      state: {
        prefilledReference: {
          ...targetRef,
          sourceLibraryItemId: item.id,
        },
      },
    });
  };

  const getReferenceExternalUrl = (art: LiteratureArticle): string | undefined => {
    return art.pdfUrl || art.oaUrl || (art.doi ? `https://doi.org/${art.doi}` : art.url);
  };

  useEffect(() => {
    if (!pendingAddRef) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingAddRef(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pendingAddRef]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-sans">
      {/* Search + Add Dropdown Bar (outermost wrapper border transparent) */}
      <div className="p-4 bg-slate-50/80 rounded-2xl border border-transparent space-y-2">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handlePerformResearch();
            }}
            placeholder="Topic or paper title query..."
            className="flex-1 min-h-11 px-4 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-normal text-primary outline-none focus:border-primary transition-colors"
          />

          <div className="flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handlePerformResearch()}
              disabled={isSearching}
              className="flex-1 sm:flex-initial min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isSearching ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <SparklesIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{isSearching ? 'Searching...' : 'Search'}</span>
            </button>

            <div className="relative" ref={addMenuRef}>
              <button
                type="button"
                onClick={() => setIsAddMenuOpen((prev) => !prev)}
                aria-expanded={isAddMenuOpen}
                aria-haspopup="menu"
                className="min-h-11 px-4 py-2.5 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shrink-0"
              >
                <PlusIcon className="w-4 h-4 text-primary shrink-0" />
                <span>Add</span>
                <ChevronDownIcon
                  className={`w-4 h-4 text-slate-500 transition-transform ${
                    isAddMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {isAddMenuOpen && (
                <div
                  ref={addMenuPanelRef}
                  role="menu"
                  className={`absolute ${addMenuPos.horizontalClass} ${addMenuPos.verticalClass} w-56 bg-white rounded-2xl border border-slate-300 shadow-xl p-1.5 z-30 animate-in fade-in zoom-in-95 ${UI_TOKENS.dropdown.scrollFit}`}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsAddMenuOpen(false);
                      setIsDoiModalOpen(true);
                    }}
                    className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-primary hover:bg-slate-100 rounded-xl transition-colors text-left cursor-pointer"
                  >
                    <LinkIcon className="w-4 h-4 text-primary shrink-0" />
                    <span>Add via DOI</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsAddMenuOpen(false);
                      setIsLibraryModalOpen(true);
                    }}
                    className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-primary hover:bg-slate-100 rounded-xl transition-colors text-left cursor-pointer"
                  >
                    <BookOpenIcon className="w-4 h-4 text-primary shrink-0" />
                    <span>Link from Library</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* References List Area */}
      <div className="space-y-4">
        {references.length > 0 ? (
          <div className="space-y-3">
            {references.map((art, idx) => {
              const isLibraryLink = Boolean(art.libraryItemId);
              const readUrl =
                art.pdfUrl || art.oaUrl || (art.doi ? `https://doi.org/${art.doi}` : art.url);
              const isCopied = copiedId === (art.paperId || String(idx));
              const isOpeningThis = Boolean(
                art.libraryItemId && openingLibraryId === art.libraryItemId
              );
              const authorsText =
                art.authors && art.authors.length > 0
                  ? art.authors.map((a) => a.name).join(', ')
                  : 'Unknown Authors';

              return (
                <div
                  key={art.libraryItemId || art.paperId || art.doi || idx}
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-300 shadow-sm hover:border-primary/50 hover:shadow-md transition-all flex flex-col gap-4 group"
                >
                  <div className="flex flex-col sm:flex-row items-start gap-3 sm:gap-4 w-full">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shadow-sm">
                      {idx + 1}
                    </span>

                    <div className="flex-1 min-w-0 space-y-2 w-full">
                      <div className="flex flex-wrap items-center gap-2">
                        {isLibraryLink && (
                          <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-100 text-primary text-xs font-medium">
                            In Library
                          </span>
                        )}

                        {art.year ? (
                          <span className="text-xs font-mono font-medium text-slate-500">
                            Year {art.year}
                          </span>
                        ) : null}

                        {art.citationCount !== undefined && art.citationCount > 0 && (
                          <span className="text-xs font-medium text-slate-500">
                            • {art.citationCount} Citations
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm sm:text-base font-bold text-primary leading-snug break-words">
                        {art.title}
                      </h4>

                      <p className="text-xs sm:text-sm text-slate-600 font-medium break-words">
                        {authorsText}
                      </p>

                      {art.venue && (
                        <p className="text-xs text-primary/70 italic break-words">{art.venue}</p>
                      )}

                      {art.doi && (
                        <p className="text-xs font-mono text-slate-500 break-all">
                          DOI: {art.doi}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Unified Card Action Footer */}
                  <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 w-full">
                    <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                      {!isLibraryLink && (
                        <button
                          type="button"
                          onClick={() => handleAddToLibrary(art)}
                          className="min-h-10 px-3.5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <PlusIcon className="w-4 h-4 shrink-0" />
                          <span>Add to Library</span>
                        </button>
                      )}

                      {isLibraryLink && art.libraryItemId ? (
                        <button
                          type="button"
                          disabled={isOpeningThis}
                          onClick={() => handleOpenLinkedItem(art.libraryItemId!, readUrl)}
                          className="min-h-10 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-60 whitespace-nowrap"
                        >
                          {isOpeningThis ? (
                            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <BookOpenIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{isOpeningThis ? 'Opening...' : 'Open'}</span>
                        </button>
                      ) : (
                        readUrl && (
                          <a
                            href={readUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-10 px-3.5 py-2 rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap"
                          >
                            <span>Open</span>
                            <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                          </a>
                        )
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyCitation(art, idx)}
                        className="min-h-10 px-3.5 py-2 bg-white text-primary hover:bg-slate-50 hover:border-primary rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer border border-slate-300 shadow-sm whitespace-nowrap"
                        title="Copy Full Citation"
                        aria-label="Copy Full Citation"
                      >
                        {isCopied ? (
                          <CheckIcon className="w-4 h-4 text-emerald-600 stroke-2 shrink-0" />
                        ) : (
                          <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                        )}
                        <span>{isCopied ? 'Copied' : 'Copy Citation'}</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteReference(idx)}
                      className="min-h-10 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
                      title="Remove Reference"
                      aria-label="Remove Reference"
                    >
                      <TrashIcon className="w-4 h-4 shrink-0" />
                      <span>Remove</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : legacyStringReferences.length > 0 ? (
          <div className="space-y-3">
            {legacyStringReferences.map((refStr, idx) => {
              const urlMatch = refStr.match(/https?:\/\/[^\s<]+/);
              const url = urlMatch ? urlMatch[0].replace(/[.,;)]+$/, '') : null;

              return (
                <div
                  key={idx}
                  className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-300 flex items-start justify-between gap-3 shadow-sm hover:border-primary/50 hover:bg-slate-50/50 transition-all"
                >
                  <div className="flex gap-3 min-w-0 flex-1">
                    <span className="shrink-0 w-7 h-7 rounded-full bg-primary text-white text-xs font-bold flex items-center justify-center shadow-sm">
                      {idx + 1}
                    </span>
                    <p
                      className="text-xs sm:text-sm font-medium text-primary/80 leading-relaxed break-words"
                      dangerouslySetInnerHTML={{ __html: refStr }}
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {url && (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-11 min-w-11 flex items-center justify-center text-white bg-primary hover:bg-primary-dark rounded-xl transition-colors"
                        title="Open Link"
                        aria-label="Open Link"
                      >
                        <ArrowTopRightOnSquareIcon className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 sm:p-10 text-center bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-300 space-y-3">
            <BookOpenCheck className="w-10 h-10 text-slate-300 mx-auto" />
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-primary">No References Listed Yet</h4>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                Search academic references or click Add to insert a DOI or link existing items from your Library.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handlePerformResearch()}
              disabled={isSearching}
              className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SparklesIcon className="w-4 h-4 shrink-0" />
              <span>Find Relevant References</span>
            </button>
          </div>
        )}
      </div>

      {/* Search Candidates Preview Modal */}
      <ReferenceSearchCandidatesModal
        isOpen={isSearchModalOpen}
        candidates={searchCandidates}
        existingReferences={references}
        query={activeModalQuery}
        currentPage={searchPage}
        hasMore={searchHasMore}
        isLoadingPage={isLoadingSearchPage}
        onClose={() => setIsSearchModalOpen(false)}
        onPageChange={(nextPage) => handlePerformResearch(activeModalQuery, nextPage)}
        onToggleAddReference={handleToggleCandidateReference}
      />

      {/* Add via DOI Modal */}
      <AddReferenceDoiModal
        isOpen={isDoiModalOpen}
        existingReferences={references}
        onClose={() => setIsDoiModalOpen(false)}
        onConfirm={handleConfirmAddDoi}
      />

      {/* Link Existing Library Reference Modal */}
      <LinkLibraryReferenceModal
        isOpen={isLibraryModalOpen}
        currentLibraryItemId={item.id}
        existingReferences={references}
        onClose={() => setIsLibraryModalOpen(false)}
        onConfirm={handleConfirmLinkLibrary}
      />

      {/* PDF Extraction Recommendation Modal before Add to Library */}
      {pendingAddRef &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setPendingAddRef(null)}
            className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="add-library-warning-title"
              className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full flex flex-col max-h-modal overflow-hidden xeenaps-swal-show"
            >
              {/* Pinned Header */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-white">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shrink-0">
                    <ExclamationTriangleIcon className="w-4 h-4" />
                  </div>
                  <h3
                    id="add-library-warning-title"
                    className="text-base font-bold text-primary tracking-tight truncate"
                  >
                    PDF Upload Recommended
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingAddRef(null)}
                  className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
                  aria-label="Close"
                >
                  <XMarkIcon className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3 text-xs sm:text-sm">
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-slate-700 leading-relaxed space-y-1.5">
                  <p className="font-semibold text-amber-900">
                    Open Source, Download PDF &amp; Upload Directly
                  </p>
                  <p className="text-justify">
                    {getReferenceExternalUrl(pendingAddRef)
                      ? 'Click Open Source first to visit the publisher page and download the original PDF file, then upload it directly into Xeenaps. Full-text extraction enables valid Mind Maps, AI Explanations, Q&A, and deeper exploration—rather than saving metadata only without document content.'
                      : 'We recommend downloading the original PDF file first and uploading it directly into Xeenaps. Full-text extraction enables valid Mind Maps, AI Explanations, Q&A, and deeper exploration—rather than saving metadata only without document content.'}
                  </p>
                </div>
              </div>

              {/* Pinned Footer */}
              <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPendingAddRef(null)}
                  className="min-h-11 px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={handleProceedMetadataAdd}
                  className="min-h-11 px-3.5 py-2 bg-white hover:bg-slate-50 text-primary border border-slate-200 rounded-xl font-bold text-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PlusIcon className="w-4 h-4 shrink-0" />
                  <span>Add Metadata Only</span>
                </button>

                {getReferenceExternalUrl(pendingAddRef) && (
                  <button
                    type="button"
                    onClick={() => {
                      const sourceUrl = getReferenceExternalUrl(pendingAddRef);
                      setPendingAddRef(null);
                      if (sourceUrl) {
                        window.open(sourceUrl, '_blank', 'noopener,noreferrer');
                      }
                    }}
                    className="min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowTopRightOnSquareIcon className="w-4 h-4 shrink-0" />
                    <span>Open Source</span>
                  </button>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default LibraryReferencesTab;
