import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Bookmark,
  ExternalLink,
  Plus,
  Trash2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  FileText,
  ArrowLeft,
  ArrowRight,
  BookOpen,
} from 'lucide-react';
import { AcademicSearchField, LiteratureArticle } from '@logic/types';
import {
  fetchSavedLiteraturePaginated,
  deleteSavedLiteratureItem,
  SavedLiteratureItem,
} from '@logic/services/SavedLiteratureService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { CompactDropdown } from '@ui/components/common/FormDropdown';
import { PdfRecommendationModal } from './components/PdfRecommendationModal';
import { CompactActionMenu, CompactActionMenuItem } from './components/CompactActionMenu';

const SEARCH_FIELD_OPTIONS: { label: string; value: AcademicSearchField }[] = [
  { label: 'All Fields', value: 'all' },
  { label: 'Title Only', value: 'title' },
  { label: 'Author Name', value: 'author' },
];

const SORT_OPTIONS: {
  label: string;
  value: 'saved_desc' | 'year_desc' | 'citations_desc' | 'title_asc';
}[] = [
  { label: 'Newest Saved', value: 'saved_desc' },
  { label: 'Newest Year', value: 'year_desc' },
  { label: 'Most Cited', value: 'citations_desc' },
  { label: 'Title (A-Z)', value: 'title_asc' },
];

const PAGE_SIZE_OPTIONS = [
  { label: '10 per page', value: '10' },
  { label: '15 per page', value: '15' },
  { label: '25 per page', value: '25' },
];

interface SavedLiteratureViewProps {
  onNavigateToSearch?: () => void;
  demoMode?: boolean;
  demoItems?: SavedLiteratureItem[];
}

export const SavedLiteratureView: React.FC<SavedLiteratureViewProps> = ({
  onNavigateToSearch,
  demoMode = false,
  demoItems = [],
}) => {
  // Filters & State
  const [searchInput, setSearchInput] = useState('');
  const [searchField, setSearchField] = useState<AcademicSearchField>('all');
  const [yearStart, setYearStart] = useState<string>('');
  const [yearEnd, setYearEnd] = useState<string>('');
  const [sortBy, setSortBy] = useState<
    'saved_desc' | 'year_desc' | 'citations_desc' | 'title_asc'
  >('saved_desc');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Data & Loading
  const [items, setItems] = useState<SavedLiteratureItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [expandedAbstracts, setExpandedAbstracts] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // PDF Add to Library Modal State
  const [pendingAddRef, setPendingAddRef] = useState<LiteratureArticle | null>(null);

  // Fetch logic with Anti-Full-Table-Scan Pagination
  const loadSavedItems = useCallback(
    async (pageToLoad = currentPage) => {
      if (demoMode) {
        const q = searchInput.trim().toLowerCase();
        const yMin = yearStart ? parseInt(yearStart, 10) : undefined;
        const yMax = yearEnd ? parseInt(yearEnd, 10) : undefined;
        const filtered = demoItems
          .filter((item) => {
            if (yMin && (!item.year || item.year < yMin)) return false;
            if (yMax && (!item.year || item.year > yMax)) return false;
            if (!q) return true;
            if (searchField === 'title') return item.title.toLowerCase().includes(q);
            if (searchField === 'author') {
              return (item.authors || []).some((a) => a.name.toLowerCase().includes(q));
            }
            return [
              item.title,
              item.venue || '',
              item.abstract || '',
              ...(item.authors || []).map((a) => a.name),
            ]
              .join(' ')
              .toLowerCase()
              .includes(q);
          })
          .sort((a, b) => {
            if (sortBy === 'year_desc') return (b.year || 0) - (a.year || 0);
            if (sortBy === 'citations_desc') return (b.citationCount || 0) - (a.citationCount || 0);
            if (sortBy === 'title_asc') return a.title.localeCompare(b.title);
            return new Date(b.savedAt).getTime() - new Date(a.savedAt).getTime();
          });
        setItems(filtered);
        setTotalCount(filtered.length);
        setCurrentPage(1);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const response = await fetchSavedLiteraturePaginated({
          page: pageToLoad,
          limit: pageSize,
          search: searchInput.trim(),
          searchField,
          yearStart: yearStart ? parseInt(yearStart, 10) : undefined,
          yearEnd: yearEnd ? parseInt(yearEnd, 10) : undefined,
          sortBy,
        });

        setItems(response.items);
        setTotalCount(response.totalCount);
        setCurrentPage(pageToLoad);
      } catch (err) {
        console.error('[SavedLiteratureView] Error loading saved items:', err);
        showXeenapsToast('error', 'Failed to load saved literature.');
      } finally {
        setIsLoading(false);
      }
    },
    [demoMode, demoItems, currentPage, pageSize, searchInput, searchField, yearStart, yearEnd, sortBy]
  );

  useEffect(() => {
    void loadSavedItems(1);
  }, [demoMode, demoItems, searchInput, searchField, yearStart, yearEnd, sortBy, pageSize]);

  // Listen for real-time changes
  useEffect(() => {
    if (demoMode) return;
    const handleSavedChanged = () => {
      void loadSavedItems(currentPage);
    };
    window.addEventListener('xeenaps_saved_literature_changed', handleSavedChanged);
    return () => {
      window.removeEventListener('xeenaps_saved_literature_changed', handleSavedChanged);
    };
  }, [demoMode, currentPage, loadSavedItems]);

  const handleDeleteItem = async (item: SavedLiteratureItem) => {
    if (demoMode) {
      showXeenapsToast('info', 'Demo preview: Saved shortlist stays intact during the tour.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    const id = item.paperId || item.doi || item.title;
    const ok = await deleteSavedLiteratureItem(id);
    if (ok) {
      showXeenapsToast('info', 'Removed from saved literature.');
      void loadSavedItems(currentPage);
    }
  };

  const handleCopyCitation = (art: SavedLiteratureItem) => {
    const authorList =
      art.authors && art.authors.length > 0
        ? art.authors.map((a) => a.name).join(', ')
        : 'Anonymous';
    const yearStr = art.year > 0 ? art.year : 'n.d.';
    const doiStr = art.doi ? ` https://doi.org/${art.doi}` : '';
    const citation = `${authorList} (${yearStr}). '${art.title}'. ${art.venue || 'Global Literature'}.${doiStr}`;

    void navigator.clipboard.writeText(citation);
    setCopiedId(art.paperId);
    showXeenapsToast('success', 'Citation copied to clipboard.');
    setTimeout(() => setCopiedId(null), 2000);
  };

  const toggleAbstract = (paperId: string) => {
    setExpandedAbstracts((prev) => ({
      ...prev,
      [paperId]: !prev[paperId],
    }));
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div data-tour="find-lit-saved-workspace" className="space-y-4">
      {/* Search & Filter Controls Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 md:p-5 space-y-3.5 sm:space-y-4 shadow-sm">
        {/* Search Input Row */}
        <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
          <div className="sm:w-44 md:w-48 shrink-0">
            <CompactDropdown
              options={SEARCH_FIELD_OPTIONS}
              value={searchField}
              onChange={(val) => setSearchField(val as AcademicSearchField)}
              placeholder="All Fields"
            />
          </div>

          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search in saved literature (title, author, venue, abstract)..."
              className="w-full min-h-11 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-colors"
            />
          </div>
        </div>

        {/* Filters & Sorting Bar: Grid on Mobile (< sm), Flex on sm+ */}
        <div className="pt-3.5 border-t border-slate-100 grid grid-cols-2 sm:flex sm:flex-wrap items-center justify-between gap-2.5 sm:gap-3 text-sm">
          {/* Year Range */}
          <div className="col-span-2 sm:w-auto min-h-11 flex items-center gap-2 text-slate-800 bg-slate-50/80 px-3 py-1.5 rounded-xl border border-slate-200 font-medium">
            <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="font-semibold text-slate-700 text-sm shrink-0">Year</span>
            <input
              type="number"
              value={yearStart}
              onChange={(e) => setYearStart(e.target.value)}
              placeholder="From"
              className="w-full min-w-0 sm:w-20 min-h-9 px-2 py-1 bg-white border border-slate-200 rounded-lg text-center font-mono text-base text-slate-800 focus:outline-none focus:border-primary"
            />
            <span className="text-slate-400 shrink-0">-</span>
            <input
              type="number"
              value={yearEnd}
              onChange={(e) => setYearEnd(e.target.value)}
              placeholder="To"
              className="w-full min-w-0 sm:w-20 min-h-9 px-2 py-1 bg-white border border-slate-200 rounded-lg text-center font-mono text-base text-slate-800 focus:outline-none focus:border-primary"
            />
          </div>

          {/* Sort Option */}
          <div className="col-span-1 sm:w-44 min-w-0">
            <CompactDropdown
              options={SORT_OPTIONS}
              value={sortBy}
              onChange={(val) =>
                setSortBy(
                  val as 'saved_desc' | 'year_desc' | 'citations_desc' | 'title_asc'
                )
              }
              placeholder="Sort by"
            />
          </div>

          {/* Items Per Page */}
          <div className="col-span-1 sm:w-36 min-w-0">
            <CompactDropdown
              options={PAGE_SIZE_OPTIONS}
              value={String(pageSize)}
              onChange={(val) => setPageSize(Number(val))}
              placeholder="Per page"
            />
          </div>

          <div className="col-span-2 sm:w-auto sm:ml-auto text-slate-500 text-sm font-medium flex items-center justify-end">
            <span>
              Total Saved:{' '}
              <span className="font-bold text-primary tabular-nums">
                {totalCount.toLocaleString()}
              </span>{' '}
              articles
            </span>
          </div>
        </div>
      </div>

      {/* Results List */}
      <div className="space-y-3.5">
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-sm">
            <div className="w-8 h-8 border-2 border-primary/20 border-t-primary rounded-full animate-spin mx-auto mb-3" />
            <h3 className="text-sm font-bold text-primary">Loading Saved Literature...</h3>
          </div>
        ) : items.length > 0 ? (
          items.map((article: SavedLiteratureItem) => {
            const isOpen = expandedAbstracts[article.paperId];
            const authorText =
              article.authors && article.authors.length > 0
                ? article.authors.map((a) => a.name).join(', ')
                : 'Unknown Authors';

            const targetUrl =
              article.pdfUrl ||
              article.oaUrl ||
              (article.doi ? `https://doi.org/${article.doi}` : article.url);

            const mobileActionItems: CompactActionMenuItem[] = [
              {
                id: 'copy-citation',
                label: copiedId === article.paperId ? 'Copied Citation' : 'Copy Citation',
                icon:
                  copiedId === article.paperId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  ),
                onClick: () => handleCopyCitation(article),
              },
              ...(article.doi
                ? [
                    {
                      id: 'open-doi',
                      label: 'Open DOI',
                      icon: <ExternalLink className="w-3.5 h-3.5" />,
                      href: `https://doi.org/${article.doi}`,
                    },
                  ]
                : []),
              {
                id: 'remove-saved',
                label: 'Remove',
                icon: <Trash2 className="w-3.5 h-3.5" />,
                tone: 'danger',
                onClick: () => void handleDeleteItem(article),
              },
            ];

            return (
              <div
                key={article.paperId}
                className={`bg-white rounded-2xl border transition-colors p-3.5 sm:p-4 md:p-5 shadow-sm ${
                  article.isOpenAccess ? 'border-emerald-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3 md:gap-4">
                  <div className="flex-1 space-y-2 min-w-0">
                    {/* Top Metadata Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      {article.isOpenAccess && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Open Access
                        </span>
                      )}

                      {article.year > 0 && (
                        <span className="text-xs font-mono font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-lg">
                          {article.year}
                        </span>
                      )}

                      {article.citationCount > 0 && (
                        <span className="text-xs font-semibold text-primary bg-sky-50 px-2 py-0.5 rounded-lg border border-sky-100 tabular-nums">
                          {article.citationCount} Citations
                        </span>
                      )}

                      {article.venue && (
                        <span className="text-xs text-slate-500 font-medium truncate max-w-full sm:max-w-xs md:max-w-md">
                          {article.venue}
                        </span>
                      )}
                    </div>

                    {/* Article Title */}
                    <h2 className="text-base font-bold text-slate-900 leading-snug break-words">
                      {article.title}
                    </h2>

                    {/* Authors List */}
                    <p className="text-sm text-slate-600 font-medium line-clamp-1">
                      {authorText}
                    </p>

                    {/* Abstract preview & toggle */}
                    {article.abstract && (
                      <div className="text-xs text-slate-600 bg-slate-50/70 p-3 rounded-xl border border-slate-100">
                        <p className={isOpen ? 'leading-relaxed' : 'line-clamp-2 leading-relaxed'}>
                          {article.abstract}
                        </p>
                        {article.abstract.length > 160 && (
                          <button
                            type="button"
                            onClick={() => toggleAbstract(article.paperId)}
                            className="text-xs text-primary hover:underline font-semibold mt-1 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {isOpen ? (
                              <>
                                <span>Hide Abstract</span>
                                <ChevronUp className="w-3.5 h-3.5" />
                              </>
                            ) : (
                              <>
                                <span>Read More</span>
                                <ChevronDown className="w-3.5 h-3.5" />
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Desktop Actions Column */}
                  <div className="hidden md:flex md:flex-col md:items-end justify-start gap-2 shrink-0">
                    {targetUrl && (
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span>Open</span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setPendingAddRef(article)}
                      className="px-3 py-1.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Add to Library</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDeleteItem(article)}
                      className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      title="Remove from saved list"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      <span>Remove</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyCitation(article)}
                      className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-primary hover:bg-slate-50 rounded-xl transition-colors inline-flex items-center gap-1 cursor-pointer"
                      title="Copy Harvard Citation"
                    >
                      {copiedId === article.paperId ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600 font-semibold">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Citation</span>
                        </>
                      )}
                    </button>

                    {article.doi && (
                      <a
                        href={`https://doi.org/${article.doi}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-slate-400 hover:text-primary underline font-mono truncate max-w-xs"
                        title={`DOI: ${article.doi}`}
                      >
                        DOI: {article.doi}
                      </a>
                    )}
                  </div>

                  {/* Mobile / Compact Action Row */}
                  <div className="flex md:hidden items-center gap-2 pt-2.5 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setPendingAddRef(article)}
                      className="flex-1 min-w-0 min-h-11 px-3 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4 shrink-0" />
                      <span className="truncate">Add to Library</span>
                    </button>

                    {targetUrl && (
                      <a
                        href={targetUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ExternalLink className="w-4 h-4 shrink-0" />
                        <span>Open</span>
                      </a>
                    )}

                    <CompactActionMenu label="Actions" items={mobileActionItems} />
                  </div>
                </div>
              </div>
            );
          })
        ) : searchInput || yearStart || yearEnd ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 sm:p-12 text-center shadow-sm">
            <FileText className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-bold text-slate-700">No Matching Saved Articles</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              No saved articles matched your search query or year range filters.
            </p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-8 sm:p-12 text-center">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-3">
              <Bookmark className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-primary">No Saved Literature Yet</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
              When searching academic literature in Find Literature, click "Save" on articles you want to keep here for temporary review and collection.
            </p>
            {onNavigateToSearch && (
              <button
                type="button"
                onClick={onNavigateToSearch}
                className="mt-4 min-h-11 inline-flex items-center gap-2 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
                <span>Search Literature</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Anti-Full-Table-Scan Pagination Bar */}
      {totalCount > pageSize && (
        <div className="flex items-center justify-between gap-2 bg-white rounded-2xl border border-slate-200 px-3.5 sm:px-5 py-3 shadow-sm text-sm">
          <button
            type="button"
            disabled={currentPage <= 1 || isLoading}
            onClick={() => void loadSavedItems(currentPage - 1)}
            className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Previous</span>
          </button>

          <span className="font-semibold text-slate-600 tabular-nums whitespace-nowrap text-xs sm:text-sm">
            Page <span className="text-primary font-bold">{currentPage}</span> of{' '}
            <span className="text-primary font-bold">{totalPages}</span>
          </span>

          <button
            type="button"
            disabled={currentPage >= totalPages || isLoading}
            onClick={() => void loadSavedItems(currentPage + 1)}
            className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <span>Next</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      )}

      {/* PDF Recommendation Modal before Add to Library */}
      <PdfRecommendationModal
        article={pendingAddRef}
        onClose={() => setPendingAddRef(null)}
        demoMode={demoMode}
      />
    </div>
  );
};

export default SavedLiteratureView;
