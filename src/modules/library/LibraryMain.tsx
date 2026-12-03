import React, { useState, useMemo, useEffect, useRef } from 'react';
// @ts-ignore
import { useNavigate, useLocation } from 'react-router-dom';
import { LibraryItem, LibraryType } from '@logic/types';
import {
  fetchLibraryPaginatedFromSupabase,
  fetchLibraryItemByIdFromSupabase,
  deleteLibraryItemCompletely,
  patchLibraryItemMetadataInSupabase,
} from '@logic/services/LibrarySupabaseService';
import { getPageFetchLimit } from '@logic/services/fetchingCenter';
import { useAsyncWorkflow } from '@logic/hooks/useAsyncWorkflow';
import { useOptimisticUpdate } from '@logic/hooks/useOptimisticUpdate';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';
import { 
  TrashIcon, 
  BookmarkIcon, 
  StarIcon, 
  PlusIcon, 
  ChevronUpIcon, 
  ChevronDownIcon, 
  ArrowsUpDownIcon,
  AdjustmentsHorizontalIcon,
  CheckIcon,
  EyeIcon,
  FolderPlusIcon,
  ArrowUpTrayIcon
} from '@heroicons/react/24/outline';
import { 
  BookmarkIcon as BookmarkSolid, 
  StarIcon as StarSolid
} from '@heroicons/react/24/solid';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { 
  StandardTableContainer, 
  StandardTableWrapper, 
  StandardTh, 
  StandardTr, 
  StandardTd, 
  StandardTableFooter, 
  StandardCheckbox,
  StandardGridContainer,
  StandardItemCard,
  ElegantTooltip
} from '@ui/components/common/TableComponents';
import { 
  StandardQuickAccessBar, 
  StandardQuickActionButton, 
  StandardFilterButton 
} from '@ui/components/common/ButtonComponents';
import { TableSkeletonRows, CardGridSkeleton } from '@ui/components/common/LoadingComponents';
import { LibraryDetailShellSkeleton } from './components/LibraryDetailSkeletons';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import AddToFolderModal from './components/AddToFolderModal';
import LibraryCitationImportModal from './components/LibraryCitationImportModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import LibraryTourHubModal from './components/LibraryTourHubModal';
import { useLibraryTourDemo } from './useLibraryTourDemo';
import { LIBRARY_TOUR_SECTIONS } from './libraryTour';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { showXeenapsAlert } from '@logic/utils/swalUtils';
import { showXeenapsDeleteConfirm } from '@logic/utils/confirmUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';

const LibraryDetailView = lazyWithRetry(() => import('./LibraryDetailView'));

interface LibraryMainProps {
  items: LibraryItem[];
  isLoading: boolean;
  onRefresh: () => Promise<void>;
  globalSearch: string;
  isMobileSidebarOpen: boolean;
}

type SortConfig = { key: keyof LibraryItem | 'none'; direction: 'asc' | 'desc' | null; };

const LibraryMain: React.FC<LibraryMainProps> = ({ items, isLoading: isGlobalLoading, onRefresh, globalSearch, isMobileSidebarOpen }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);
  const workflow = useAsyncWorkflow(30000);
  const { performUpdate, performDelete } = useOptimisticUpdate<LibraryItem>();
  const [serverItems, setServerItems] = useState<LibraryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isInternalLoading, setIsInternalLoading] = useState(false);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState(false);
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [onlyFavorite, setOnlyFavorite] = useState<boolean>(() => {
    const params = new URLSearchParams(location.search);
    return params.get('favorite') === '1' || location.pathname === '/favorite';
  });
  const [onlyBookmarked, setOnlyBookmarked] = useState<boolean>(() => {
    const params = new URLSearchParams(location.search);
    return params.get('bookmark') === '1' || location.pathname === '/bookmark';
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'createdAt', direction: 'desc' });
  const [isMobile, setIsMobile] = useState(window.innerWidth < 1024);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const sortContainerRef = useRef<HTMLDivElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const sortMenuPosition = useSmartDropdownPosition({
    isOpen: showSortMenu,
    containerRef: sortContainerRef,
    menuRef: sortMenuRef,
    preferredAlignX: 'left',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 13,
    estimatedHeightRem: 20,
  });
  const [showAddToFolderModal, setShowAddToFolderModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showTourHub, setShowTourHub] = useState(false);
  const [refreshNonce, setRefreshNonce] = useState(0);
  const tourDemo = useLibraryTourDemo();
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  const libraryMainTourIds = useMemo(
    () =>
      LIBRARY_TOUR_SECTIONS.map((s) => s.tourId).filter(
        (tourId) =>
          tourId !== 'library-add' &&
          tourId !== 'library-performance' &&
          tourId !== 'library-notes'
      ),
    []
  );
  useRouteTourStarter(libraryMainTourIds);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'library') {
      setShowTourHub(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);
  
  const [selectedItem, setSelectedItem] = useState<LibraryItem | null>(null);
  const [autoOpenPerformance, setAutoOpenPerformance] = useState<boolean>(
    () => !!(location.state as any)?.openLearning
  );
  const [isTransitioning, setIsTransitioning] = useState(
    () => !!((location.state as any)?.openItem || (location.state as any)?.openItemId)
  );
  
  // LOGIC LOCKS: Mencegah tabrakan render saat sanitasi state
  const isSanitizing = useRef(false);
  const prevPathname = useRef(location.pathname);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const itemsPerPage = getPageFetchLimit('Library');
  const filters: ('All' | LibraryType)[] = ['All', LibraryType.LITERATURE, LibraryType.TASK, LibraryType.PERSONAL, LibraryType.OTHER];
  
  useEffect(() => {
    if (globalSearch && !appliedSearch) {
      setLocalSearch(globalSearch);
      setAppliedSearch(globalSearch);
    }
  }, [globalSearch]);

  // Sync Favorite/Bookmark filter state when URL search params change (e.g. redirect from /favorite or Back navigation)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const nextFav = params.get('favorite') === '1' || location.pathname === '/favorite';
    const nextBook = params.get('bookmark') === '1' || location.pathname === '/bookmark';
    setOnlyFavorite((prev) => (prev !== nextFav ? nextFav : prev));
    setOnlyBookmarked((prev) => (prev !== nextBook ? nextBook : prev));
  }, [location.search, location.pathname]);

  // RESET VIEW LOGIC: Diperbaiki agar deterministik dan mengabaikan navigasi sanitasi
  useEffect(() => {
    const state = location.state as any;
    const pathChanged = prevPathname.current !== location.pathname;

    if (pathChanged) {
      // Navigasi ke halaman lain (Dashboard, Settings, dll)
      setSelectedItem(null);
      if (containerRef.current) {
        containerRef.current.scrollTop = 0;
      }
    } 
    else {
      // Path masih sama, periksa apakah ada item di state atau sedang dalam proses sanitasi
      if (!state?.openItem && !state?.openItemId && !isTransitioning) {
        if (isSanitizing.current) {
          // Navigasi ini adalah hasil dari pembersihan state internal (sanitasi)
          // Berhasil dibersihkan, lepaskan kunci untuk navigasi berikutnya
          isSanitizing.current = false;
        } else {
          // Tidak ada item di state dan tidak sedang sanitasi, berarti user ingin menutup modal (e.g. Back button)
          setSelectedItem(null);
          setAutoOpenPerformance(false);
        }
      }
    }
    
    prevPathname.current = location.pathname;
  }, [location.pathname, location.key, isTransitioning]);

  // DATA RE-HYDRATION LOGIC: Mengaktifkan kunci sanitasi sebelum navigasi 'replace'
  useEffect(() => {
    const state = location.state as any;
    let cancelled = false;
    if (state?.openItem || state?.openItemId) {
      setAutoOpenPerformance(Boolean(state?.openLearning));
      const targetId = state?.openItem?.id || state?.openItemId;
      const partialItem = state?.openItem;
      const fullItem = items.find(i => i.id === targetId) || 
                       serverItems.find(i => i.id === targetId);
      
      if (fullItem && partialItem) {
        const baseMerged =
          partialItem._detailHydrated && !fullItem._detailHydrated
            ? { ...fullItem, ...partialItem }
            : { ...partialItem, ...fullItem };
        const mergedWithExplanation: LibraryItem =
          partialItem._explanationHydrated && !fullItem._explanationHydrated
            ? {
                ...baseMerged,
                summary: partialItem.summary || baseMerged.summary,
                strength: partialItem.strength || baseMerged.strength,
                weakness: partialItem.weakness || baseMerged.weakness,
                researchMethodology:
                  partialItem.researchMethodology || baseMerged.researchMethodology,
                unfamiliarTerminology:
                  partialItem.unfamiliarTerminology || baseMerged.unfamiliarTerminology,
                quickTipsForYou:
                  partialItem.quickTipsForYou || baseMerged.quickTipsForYou,
                explanationJsonId:
                  partialItem.explanationJsonId || baseMerged.explanationJsonId,
                explanationInsight:
                  partialItem.explanationInsight || baseMerged.explanationInsight,
                supportingReferences: {
                  ...(baseMerged.supportingReferences || { references: [] }),
                  ...((partialItem.explanationInsight ||
                    partialItem.supportingReferences?.explanationInsight)
                    ? {
                        explanationInsight:
                          partialItem.explanationInsight ||
                          partialItem.supportingReferences?.explanationInsight,
                      }
                    : {}),
                },
                _explanationHydrated: true,
              }
            : baseMerged;
        setSelectedItem(mergedWithExplanation);
      } else if (fullItem) {
        setSelectedItem(fullItem);
      } else if (partialItem) {
        setSelectedItem(partialItem);
      } else if (state?.openItemId) {
        void fetchLibraryItemByIdFromSupabase(state.openItemId).then((fetched) => {
          if (!cancelled && fetched) {
            setSelectedItem(fetched);
          }
        });
      }
      
      const timer = setTimeout(() => {
        // PRESERVE METADATA: Ambil semua state kecuali openItem/openItemId/openLearning/openQuestions
        const { openItem, openItemId, openLearning, openQuestions, ...rest } = state;
        
        // AKTIFKAN KUNCI: Beritahu logic reset untuk mengabaikan navigasi pembersihan ini
        isSanitizing.current = true;
        
        // Simpan sisa metadata (returnToTracerProject, fromPath, dll)
        navigate(location.pathname, { replace: true, state: rest });
        setIsTransitioning(false);
      }, 800); 
      
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
  }, [location.state, navigate, location.pathname, items, serverItems]);

  useEffect(() => {
    workflow.execute(
      async (signal) => {
        setIsInternalLoading(true);
        const pathPart = location.pathname.substring(1); 
        const sortKey = sortConfig.key === 'none' ? 'createdAt' : sortConfig.key;
        const sortDir = sortConfig.direction || 'desc';
        
        // SWITCHED FROM GAS TO SUPABASE LOOKAHEAD FETCHING
        const result = await fetchLibraryPaginatedFromSupabase(
          currentPage,
          itemsPerPage,
          appliedSearch,
          activeFilter,
          pathPart,
          sortKey,
          sortDir,
          undefined,
          undefined,
          undefined,
          { onlyFavorite, onlyBookmarked }
        );
        setServerItems(result.items);
        setHasMore(result.hasMore);
      },
      () => {
        setIsInternalLoading(false);
        setHasInitialFetchDone(true);
      },
      () => {
        setIsInternalLoading(false);
        setHasInitialFetchDone(true);
      }
    );
  }, [currentPage, appliedSearch, activeFilter, onlyFavorite, onlyBookmarked, location.pathname, itemsPerPage, sortConfig.key, sortConfig.direction, refreshNonce]);

  const markModuleReady = useModuleEntranceReady('library');
  useEffect(() => {
    if (hasInitialFetchDone && !isGlobalLoading) {
      markModuleReady();
    }
  }, [hasInitialFetchDone, isGlobalLoading, markModuleReady]);

  const handleSearchTrigger = () => { setAppliedSearch(localSearch); setCurrentPage(1); };
  
  const handleSort = (key: keyof LibraryItem) => {
    let direction: 'asc' | 'desc' | null = 'asc';
    if (sortConfig.key === key) {
      if (sortConfig.direction === 'asc') direction = 'desc';
      else if (sortConfig.direction === 'desc') direction = null;
    }
    setSortConfig({ key: direction ? key : 'none', direction });
    setCurrentPage(1); 
  };

  const getSortIcon = (key: keyof LibraryItem) => {
    if (sortConfig.key !== key) return <ArrowsUpDownIcon className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
    if (sortConfig.direction === 'asc') return <ChevronUpIcon className="w-3.5 h-3.5 text-primary stroke-[2.5] shrink-0" />;
    if (sortConfig.direction === 'desc') return <ChevronDownIcon className="w-3.5 h-3.5 text-primary stroke-[2.5] shrink-0" />;
    return <ArrowsUpDownIcon className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === serverItems.length && serverItems.length > 0) setSelectedIds([]);
    else setSelectedIds(serverItems.map(item => item.id));
  };

  const toggleSelectItem = (id: string) => setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);

  const { anyUnbookmarked, anyUnfavorited } = useMemo(() => {
    const selectedItemsForIcons = serverItems.filter(i => selectedIds.includes(i.id));
    return { anyUnbookmarked: selectedItemsForIcons.some(i => !i.isBookmarked), anyUnfavorited: selectedItemsForIcons.some(i => !i.isFavorite) };
  }, [selectedIds, serverItems]);

  const handleBatchDelete = async () => {
    if (selectedIds.length === 0) return;
    const confirmed = await showXeenapsDeleteConfirm(selectedIds.length);
    if (!confirmed) return;
    const idsToDelete = [...selectedIds];
    const itemsSnapshot = [...serverItems];
    setSelectedIds([]);

    // OPTIMISTIC DELETE ON SUPABASE + S3 + CACHE CLEANUP
    const allDeleted = await performDelete(itemsSnapshot, setServerItems, idsToDelete, async (id) => {
       const targetItem = itemsSnapshot.find((i) => i.id === id);
       const success = await deleteLibraryItemCompletely(id, targetItem);
       if (!success) {
         throw new Error(`Failed to delete item ${id} from database.`);
       }
       // DISPATCH EVENT: Notify App.tsx to update global state for Dashboard consistency
       window.dispatchEvent(new CustomEvent('xeenaps-library-deleted', { detail: id }));
       return true;
    }, () => {
      showXeenapsAlert({ icon: 'error', title: 'SYNC FAILED', text: 'Error deleting from server.' });
    });

    if (allDeleted) {
      showXeenapsToast('success', 'Bulk deletion processed successfully');
    }
  };

  const handleBatchAction = async (property: 'isBookmarked' | 'isFavorite') => {
    if (selectedIds.length === 0) return;
    const selectedItems = serverItems.filter(i => selectedIds.includes(i.id));
    const anyFalse = selectedItems.some(i => !i[property]);
    const newValue = anyFalse;
    const dbField = property === 'isBookmarked' ? 'isbookmarked' : 'isfavorite';

    await performUpdate(serverItems, setServerItems, selectedIds, (item) => ({ ...item, [property]: newValue }), async (updatedItem) => {
      const ok = await patchLibraryItemMetadataInSupabase(updatedItem.id, { [dbField]: newValue });
      if (!ok) {
        throw new Error(`Failed to update item ${updatedItem.id} in database.`);
      }
      return true;
    }, () => {
      showXeenapsAlert({ icon: 'error', title: 'SYNC FAILED', text: 'Background update failed.' });
    });
  };

  const handleDetailUpdate = (updatedItem: LibraryItem) => {
    setServerItems(prev => {
      const mapped = prev.map(i => i.id === updatedItem.id ? updatedItem : i);
      return mapped.filter(i => (!onlyFavorite || i.isFavorite) && (!onlyBookmarked || i.isBookmarked));
    });
    window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: updatedItem }));
  };

  const updateUrlFilterParams = (nextFav: boolean, nextBook: boolean) => {
    const params = new URLSearchParams(location.search);
    if (nextFav) params.set('favorite', '1');
    else params.delete('favorite');
    if (nextBook) params.set('bookmark', '1');
    else params.delete('bookmark');
    const queryStr = params.toString();
    navigate(`${location.pathname}${queryStr ? `?${queryStr}` : ''}`, {
      replace: true,
      state: location.state,
    });
  };

  const handleToggleFavoriteFilter = () => {
    const next = !onlyFavorite;
    setOnlyFavorite(next);
    setCurrentPage(1);
    updateUrlFilterParams(next, onlyBookmarked);
  };

  const handleToggleBookmarkFilter = () => {
    const next = !onlyBookmarked;
    setOnlyBookmarked(next);
    setCurrentPage(1);
    updateUrlFilterParams(onlyFavorite, next);
  };

  const handleDetailDelete = (id: string) => {
    setServerItems(prev => prev.filter(i => i.id !== id));
  };

  const formatDateTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '-';
      const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
      return `${d.getDate().toString().padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    } catch { return '-'; }
  };

  const tableColumns: { key: keyof LibraryItem; label: string; width?: string }[] = [
    { key: 'title', label: 'Title', width: '20rem' },
    { key: 'authors', label: 'Author(s)', width: '13rem' },
    { key: 'publisher', label: 'Publisher', width: '13rem' },
    { key: 'year', label: 'Year', width: '5rem' },
    { key: 'category', label: 'Category', width: '9.5rem' },
    { key: 'topic', label: 'Topic', width: '9.5rem' },
    { key: 'subTopic', label: 'Sub Topic', width: '10rem' },
    { key: 'createdAt', label: 'Created At', width: '9.5rem' },
  ];

  const displayItems = tourDemo.isActive ? tourDemo.items : serverItems;
  const displayHasMore = tourDemo.isActive ? false : hasMore;
  const displayIsLoading = tourDemo.isActive ? false : (isInternalLoading || isGlobalLoading);
  const displayLocalSearch = tourDemo.isActive ? tourDemo.localSearch : localSearch;
  const displayActiveFilter = tourDemo.isActive ? tourDemo.activeFilter : activeFilter;
  const displayOnlyFavorite = tourDemo.isActive ? tourDemo.onlyFavorite : onlyFavorite;
  const displayOnlyBookmarked = tourDemo.isActive ? tourDemo.onlyBookmarked : onlyBookmarked;
  const displaySortConfig = tourDemo.isActive ? tourDemo.sortConfig : sortConfig;
  const displaySelectedIds = tourDemo.isActive ? tourDemo.selectedIds : selectedIds;
  const displayCurrentPage = tourDemo.isActive ? 1 : currentPage;

  const { displayAnyUnbookmarked, displayAnyUnfavorited } = useMemo(() => {
    const selectedItemsForIcons = displayItems.filter(i => displaySelectedIds.includes(i.id));
    return {
      displayAnyUnbookmarked: selectedItemsForIcons.some(i => !i.isBookmarked),
      displayAnyUnfavorited: selectedItemsForIcons.some(i => !i.isFavorite),
    };
  }, [displayItems, displaySelectedIds]);

  const getDisplaySortIcon = (key: keyof LibraryItem) => {
    if (displaySortConfig.key !== key) return <ArrowsUpDownIcon className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
    if (displaySortConfig.direction === 'asc') return <ChevronUpIcon className="w-3.5 h-3.5 text-primary stroke-[2.5] shrink-0" />;
    if (displaySortConfig.direction === 'desc') return <ChevronDownIcon className="w-3.5 h-3.5 text-primary stroke-[2.5] shrink-0" />;
    return <ArrowsUpDownIcon className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
  };

  const clampStyle = { 
    display: '-webkit-box', 
    WebkitLineClamp: 2, 
    WebkitBoxOrient: 'vertical', 
    overflow: 'hidden',
    wordBreak: 'break-word'
  } as React.CSSProperties;

  const activeDetailItem = tourDemo.isActive ? tourDemo.demoDetailItem : selectedItem;
  const displayShowSortMenu = tourDemo.isActive ? tourDemo.showMobileSortMenu : showSortMenu;

  return (
    <div ref={containerRef} className="flex flex-col h-full overflow-y-auto custom-scrollbar pr-1 relative">
      {activeDetailItem && (
        <React.Suspense fallback={<LibraryDetailShellSkeleton />}>
          <LibraryDetailView 
            item={activeDetailItem} 
            onClose={() => {
              if (tourDemo.isActive) return;
              setSelectedItem(null);
              setAutoOpenPerformance(false);
            }} 
            isLoading={tourDemo.isActive ? false : isGlobalLoading}
            isMobileSidebarOpen={isMobileSidebarOpen}
            onRefresh={onRefresh}
            onUpdateOptimistic={tourDemo.isActive ? undefined : handleDetailUpdate}
            onDeleteOptimistic={tourDemo.isActive ? undefined : handleDetailDelete}
            autoOpenPerformance={tourDemo.isActive ? false : autoOpenPerformance}
            tourDemoState={
              tourDemo.isActive
                ? { isActive: true, activeStepId: tourDemo.activeStepId }
                : undefined
            }
          />
        </React.Suspense>
      )}

      <AddToFolderModal
        isOpen={showAddToFolderModal}
        itemIds={selectedIds}
        mode="add"
        onClose={() => setShowAddToFolderModal(false)}
        onSuccess={() => setSelectedIds([])}
      />

      <LibraryCitationImportModal
        isOpen={tourDemo.isActive ? tourDemo.showDemoImportModal : showImportModal}
        demoMode={tourDemo.isActive && tourDemo.showDemoImportModal}
        existingItems={tourDemo.isActive ? tourDemo.items : items}
        onClose={() => {
          if (!tourDemo.isActive) setShowImportModal(false);
        }}
        onImported={() => {
          if (tourDemo.isActive) return;
          setCurrentPage(1);
          setRefreshNonce((prev) => prev + 1);
        }}
      />

      <LibraryTourHubModal
        isOpen={showTourHub}
        onClose={() => setShowTourHub(false)}
      />

      <div className={`flex-1 flex flex-col transition-opacity duration-300 ${isTransitioning ? 'opacity-0 invisible' : 'opacity-100 visible'}`}>
        <div className="flex flex-col lg:flex-row gap-4 items-center justify-between shrink-0 mb-4">
          <SmartSearchBox 
            data-tour="library-search"
            value={displayLocalSearch} 
            onChange={(val) => {
              if (!tourDemo.isActive) setLocalSearch(val);
            }} 
            onSearch={() => {
              if (!tourDemo.isActive) handleSearchTrigger();
            }} />
          <div className="w-full lg:w-auto flex items-center gap-2.5 shrink-0">
            <TourTriggerButton
              tourId="library-general"
              capsuleAlign="left"
              ariaLabel="Open Library guided tours"
              onClick={() => {
                if (!tourDemo.isActive) setShowTourHub(true);
              }}
            />
            <div className="flex-1 lg:flex-none flex items-center gap-2.5">
              <button
                type="button"
                data-tour="library-import-btn"
                onClick={() => {
                  if (!tourDemo.isActive) setShowImportModal(true);
                }}
                className={`flex-1 lg:flex-none px-4 py-2.5 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                  tourDemo.highlightImportBtn ? 'ring-2 ring-secondary bg-sky-50 border-primary' : ''
                }`}
              >
                <ArrowUpTrayIcon className="w-4 h-4 shrink-0" />
                <span>Import</span>
              </button>
              <button
                type="button"
                data-tour="library-add-btn"
                onClick={() => {
                  if (!tourDemo.isActive) navigate('/add');
                }}
                className={`flex-1 lg:flex-none px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-xs font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 ${
                  tourDemo.highlightAddBtn ? 'ring-2 ring-secondary bg-primary-dark' : ''
                }`}
              >
                <PlusIcon className="w-4 h-4 shrink-0" />
                <span>Add Collection</span>
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 shrink-0 relative z-30 mb-4">
          <div data-tour="library-type-filters" className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {filters.map(filter => (
              <StandardFilterButton key={filter} isActive={displayActiveFilter === filter} onClick={() => { if (!tourDemo.isActive) { setActiveFilter(filter); setCurrentPage(1); } }}>{filter}</StandardFilterButton>
            ))}
          </div>
          <div data-tour={isMobile ? undefined : 'library-status-filters'} className="hidden lg:flex items-center gap-2 shrink-0 ml-auto pb-1">
            <StandardFilterButton
              isActive={displayOnlyFavorite}
              onClick={() => { if (!tourDemo.isActive) handleToggleFavoriteFilter(); }}
              className="inline-flex items-center gap-1.5"
              title="Filter Favorites"
            >
              {displayOnlyFavorite ? (
                <StarSolid className="w-3.5 h-3.5 text-secondary shrink-0" />
              ) : (
                <StarIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Favorite</span>
            </StandardFilterButton>
            <StandardFilterButton
              isActive={displayOnlyBookmarked}
              onClick={() => { if (!tourDemo.isActive) handleToggleBookmarkFilter(); }}
              className="inline-flex items-center gap-1.5"
              title="Filter Bookmarks"
            >
              {displayOnlyBookmarked ? (
                <BookmarkSolid className="w-3.5 h-3.5 text-secondary shrink-0" />
              ) : (
                <BookmarkIcon className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Bookmark</span>
            </StandardFilterButton>
          </div>
        </div>

        <div className="lg:hidden flex items-center justify-start flex-wrap gap-3 px-1 py-1 shrink-0 mb-4 relative z-30">
          <div data-tour={isMobile ? 'library-sort' : undefined} className="relative shrink-0" ref={sortContainerRef}>
            <button onClick={() => { if (!tourDemo.isActive) setShowSortMenu(!showSortMenu); }} className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-all ${displayShowSortMenu ? 'bg-primary border-primary text-white shadow-md' : 'bg-white border-gray-100 text-primary shadow-sm'}`}><AdjustmentsHorizontalIcon className="w-4 h-4 stroke-2" /><span className="text-xs font-bold uppercase tracking-wider">Sort</span></button>
            {displayShowSortMenu && (
              <div
                ref={sortMenuRef}
                className={`absolute ${sortMenuPosition.horizontalClass} ${sortMenuPosition.verticalClass} w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 z-40 p-2 animate-in fade-in zoom-in-95 ${UI_TOKENS.dropdown.scrollFit}`}
              >
                <p className="text-xs font-bold uppercase tracking-wider text-gray-400 px-3 py-2 border-b border-gray-50 mb-1">Sort By</p>
                {['title', 'authors', 'publisher', 'year', 'category', 'topic', 'subTopic', 'createdAt'].map((k) => (
                  <button key={k} onClick={() => { if (!tourDemo.isActive) { handleSort(k as keyof LibraryItem); setShowSortMenu(false); } }} className={`w-full text-left px-3 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-between ${displaySortConfig.key === k ? 'bg-primary/10 text-primary' : 'text-gray-500 hover:bg-gray-50'}`}><span>{k}</span>{displaySortConfig.key === k && (displaySortConfig.direction === 'asc' ? <ChevronUpIcon className="w-3 h-3 stroke-2" /> : <ChevronDownIcon className="w-3 h-3 stroke-2" />)}</button>
                ))}
              </div>
            )}
          </div>
          <div className="w-px h-4 bg-gray-200 shrink-0" />
          <button onClick={() => { if (!tourDemo.isActive) toggleSelectAll(); }} className={`text-xs font-bold uppercase tracking-wider transition-all shrink-0 ${displaySelectedIds.length === displayItems.length && displayItems.length > 0 ? 'text-red-500' : 'text-primary'}`}>{displaySelectedIds.length === displayItems.length && displayItems.length > 0 ? 'Deselect All' : 'Select All'}</button>
          <div className="w-px h-4 bg-gray-200 shrink-0" />
          <div data-tour={isMobile ? 'library-status-filters' : undefined} className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { if (!tourDemo.isActive) handleToggleFavoriteFilter(); }}
              title="Filter Favorites"
              className={`p-2 rounded-xl border transition-all ${displayOnlyFavorite ? 'bg-primary border-primary text-white' : 'bg-white border-gray-100 text-slate-600'}`}
            >
              {displayOnlyFavorite ? <StarSolid className="w-4 h-4 text-secondary" /> : <StarIcon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => { if (!tourDemo.isActive) handleToggleBookmarkFilter(); }}
              title="Filter Bookmarks"
              className={`p-2 rounded-xl border transition-all ${displayOnlyBookmarked ? 'bg-primary border-primary text-white' : 'bg-white border-gray-100 text-slate-600'}`}
            >
              {displayOnlyBookmarked ? <BookmarkSolid className="w-4 h-4 text-secondary" /> : <BookmarkIcon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <StandardQuickAccessBar
          data-tour="library-quick-access"
          isVisible={displaySelectedIds.length > 0}
          selectedCount={displaySelectedIds.length}
          className={tourDemo.isActive ? 'xeenaps-tour-popover pointer-events-none' : ''}
        >
          <StandardQuickActionButton
            variant="danger"
            onClick={() => { if (!tourDemo.isActive) void handleBatchDelete(); }}
            title="Delete selected items"
            className={tourDemo.highlightQuickAction === 'delete' ? 'ring-2 ring-secondary scale-105' : ''}
          >
            <TrashIcon className="w-5 h-5" />
          </StandardQuickActionButton>
          <StandardQuickActionButton
            variant="primary"
            onClick={() => { if (!tourDemo.isActive) setShowAddToFolderModal(true); }}
            title="Add selected items to folder"
            className={tourDemo.highlightQuickAction === 'folder' ? 'ring-2 ring-secondary scale-105' : ''}
          >
            <FolderPlusIcon className="w-5 h-5" />
          </StandardQuickActionButton>
          <StandardQuickActionButton
            variant="primary"
            onClick={() => { if (!tourDemo.isActive) void handleBatchAction('isBookmarked'); }}
            title={displayAnyUnbookmarked ? "Bookmark selected items" : "Remove bookmark from selected items"}
            className={tourDemo.highlightQuickAction === 'bookmark' ? 'ring-2 ring-secondary scale-105' : ''}
          >
            {displayAnyUnbookmarked ? <BookmarkIcon className="w-5 h-5" /> : <BookmarkSolid className="w-5 h-5 text-[#FED400]" />}
          </StandardQuickActionButton>
          <StandardQuickActionButton
            variant="warning"
            onClick={() => { if (!tourDemo.isActive) void handleBatchAction('isFavorite'); }}
            title={displayAnyUnfavorited ? "Favorite selected items" : "Remove favorite from selected items"}
            className={tourDemo.highlightQuickAction === 'favorite' ? 'ring-2 ring-secondary scale-105' : ''}
          >
            {displayAnyUnfavorited ? <StarIcon className="w-5 h-5" /> : <StarSolid className="w-5 h-5 text-[#FED400]" />}
          </StandardQuickActionButton>
        </StandardQuickAccessBar>

        <div data-tour={isMobile ? undefined : 'library-list'} className="hidden lg:block mt-4">
          <StandardTableContainer>
            <StandardTableWrapper>
              <thead data-tour={isMobile ? undefined : 'library-sort'}>
                <tr>
                  <th className="sticky left-0 z-30 px-2 py-3.5 w-12 bg-slate-50 border-b border-slate-200 border-r border-slate-200/70 shadow-sm text-center">
                    <div className="flex items-center justify-center">
                      <StandardCheckbox onChange={() => { if (!tourDemo.isActive) toggleSelectAll(); }} checked={displayItems.length > 0 && displaySelectedIds.length === displayItems.length} />
                    </div>
                  </th>
                  {tableColumns.map(col => (
                    <StandardTh 
                      key={col.key} 
                      onClick={() => { if (!tourDemo.isActive) handleSort(col.key); }} 
                      isActiveSort={displaySortConfig.key === col.key} 
                      width={col.width}
                      align="center"
                      className={`px-2 py-3.5 text-center ${col.key === 'title' ? 'sticky left-12 z-20 border-r border-gray-100/50 shadow-sm' : ''}`}
                    >
                      {col.label} {getDisplaySortIcon(col.key)}
                    </StandardTh>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {displayIsLoading ? <TableSkeletonRows count={8} /> : displayItems.length === 0 ? <tr key="empty"><td colSpan={tableColumns.length + 1} className="px-6 py-24 text-center"><div className="flex flex-col items-center justify-center space-y-2"><div className="p-4 bg-gray-50 rounded-full"><PlusIcon className="w-8 h-8 text-gray-300" /></div><p className="text-sm font-bold text-gray-400 uppercase tracking-widest">No Collection Found</p></div></td></tr> : displayItems.map((item, idx) => (
                  <StandardTr
                    key={item.id}
                    data-tour={!isMobile && idx === 0 ? 'library-first-item' : undefined}
                    className={`cursor-pointer ${tourDemo.highlightFirstItem && idx === 0 ? 'ring-2 ring-inset ring-secondary bg-sky-50/70' : ''}`}
                    isSelected={displaySelectedIds.includes(item.id)}
                    onClick={() => { if (!tourDemo.isActive) setSelectedItem(item); }}
                  >
                    <td className="px-2 py-3 sticky left-0 z-20 border-r border-gray-100/50 bg-white group-hover:bg-[#f0f7fa] shadow-sm text-center" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center">
                        <StandardCheckbox checked={displaySelectedIds.includes(item.id)} onChange={() => { if (!tourDemo.isActive) toggleSelectItem(item.id); }} />
                      </div>
                    </td>
                    
                    <StandardTd isActiveSort={displaySortConfig.key === 'title'} className="px-2.5 py-3 sticky left-12 z-20 border-r border-gray-100/50 bg-white group-hover:bg-[#f0f7fa] shadow-sm">
                      <ElegantTooltip text={item.title}>
                        <div className="flex items-start gap-1.5 group/title w-full">
                          <div className="flex-1 min-w-0">
                            <div style={clampStyle}>
                              <span className="inline-flex items-center gap-1 mr-1 align-middle shrink-0">
                                {item.isBookmarked && <BookmarkSolid className="w-3.5 h-3.5 text-primary" />}
                                {item.isFavorite && <StarSolid className="w-3.5 h-3.5 text-secondary" />}
                              </span>
                              <span className="text-xs font-bold text-primary group-hover/title:underline leading-snug transition-all">
                                {item.title}
                              </span>
                            </div>
                          </div>
                          <EyeIcon className="w-3.5 h-3.5 text-gray-300 group-hover/title:text-primary opacity-0 group-hover/title:opacity-100 transition-all shrink-0 mt-0.5" />
                        </div>
                      </ElegantTooltip>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'authors'} className="px-2 py-3 text-center">
                      <ElegantTooltip text={item.authors?.join(', ') || ''}>
                        <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2" style={clampStyle}>
                          {item.authors?.join(', ') || '-'}
                        </div>
                      </ElegantTooltip>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'publisher'} className="px-2 py-3 text-center">
                      <ElegantTooltip text={item.publisher}>
                        <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2" style={clampStyle}>
                          {item.publisher || '-'}
                        </div>
                      </ElegantTooltip>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'year'} className="px-2 py-3 text-xs text-gray-600 font-mono font-normal text-center">
                      <div className="line-clamp-2" style={clampStyle}>{item.year || '-'}</div>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'category'} className="px-2 py-3 text-xs text-gray-600 font-normal text-center">
                      <ElegantTooltip text={item.category || '-'}>
                        <div className="line-clamp-2" style={clampStyle}>{item.category || '-'}</div>
                      </ElegantTooltip>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'topic'} className="px-2 py-3 text-center">
                      <ElegantTooltip text={item.topic || 'undefined'}>
                        <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2" style={clampStyle}>
                          {item.topic || 'undefined'}
                        </div>
                      </ElegantTooltip>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'subTopic'} className="px-2 py-3 text-center">
                      <ElegantTooltip text={item.subTopic || 'undefined'}>
                        <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2" style={clampStyle}>
                          {item.subTopic || 'undefined'}
                        </div>
                      </ElegantTooltip>
                    </StandardTd>

                    <StandardTd isActiveSort={displaySortConfig.key === 'createdAt'} className="px-2 py-3 text-center">
                      <div className="text-xs text-gray-600 font-normal text-center whitespace-nowrap line-clamp-2" style={clampStyle}>{formatDateTime(item.createdAt)}</div>
                    </StandardTd>
                  </StandardTr>
                ))}
              </tbody>
            </StandardTableWrapper>
            <StandardTableFooter hasMore={displayHasMore} itemCount={displayItems.length} currentPage={displayCurrentPage} itemsPerPage={itemsPerPage} onPageChange={(p: number) => { if (!tourDemo.isActive) setCurrentPage(p); }} />
          </StandardTableContainer>
        </div>

        <div data-tour={isMobile ? 'library-list' : undefined} className="lg:hidden mt-4">
          {displayIsLoading ? <CardGridSkeleton count={8} /> : displayItems.length === 0 ? <div className="py-24 text-center flex flex-col items-center justify-center space-y-2 bg-white border border-gray-100/50 rounded-[2rem] shadow-sm mx-1"><div className="p-4 bg-gray-50 rounded-full"><PlusIcon className="w-8 h-8 text-gray-300" /></div><p className="text-sm font-bold text-gray-400 uppercase tracking-widest">No Collection Found</p></div> : (
            <StandardGridContainer>
              {displayItems.map((item, idx) => (
                <StandardItemCard
                  key={item.id}
                  data-tour={isMobile && idx === 0 ? 'library-first-item' : undefined}
                  className={tourDemo.highlightFirstItem && idx === 0 ? 'ring-2 ring-secondary' : ''}
                  isSelected={displaySelectedIds.includes(item.id)}
                  onClick={() => { if (!tourDemo.isActive) setSelectedItem(item); }}
                >
                  <div className="absolute top-4 right-4 flex gap-1.5 z-10">{item.isBookmarked && <BookmarkSolid className="w-4 h-4 text-[#004A74] drop-shadow-sm" />}{item.isFavorite && <StarSolid className="w-4 h-4 text-[#FED400] drop-shadow-sm" />}</div>
                  <div className="flex items-center gap-3 mb-2 pr-12" onClick={(e) => e.stopPropagation()}><button onClick={() => { if (!tourDemo.isActive) toggleSelectItem(item.id); }} className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${displaySelectedIds.includes(item.id) ? 'bg-[#004A74] border-[#004A74] text-white' : 'bg-white border-[#004A74] shadow-sm'}`}>{displaySelectedIds.includes(item.id) && <CheckIcon className="w-3 h-3 stroke-[4]" />}</button><span className="text-[8px] font-black uppercase tracking-widest bg-[#004A74] text-white px-2 py-0.5 rounded-full line-clamp-1">{item.category || 'GENERAL'}</span></div>
                  <div className="flex items-center justify-between"><span className="text-[10px] font-black uppercase tracking-widest text-[#004A74] opacity-80" style={clampStyle}>{item.topic || 'undefined'}</span></div>
                  <div className="mt-[-4px] mb-2"><span className="text-[9px] font-bold text-gray-400 uppercase tracking-tighter" style={clampStyle}>{item.subTopic || 'undefined'}</span></div>
                  <div className="flex items-start gap-2 mb-3"><div className="flex-1 min-w-0"><h3 className="text-sm font-bold text-[#004A74] leading-tight" style={clampStyle}>{item.title}</h3></div></div>
                  <p className="text-xs font-medium text-gray-500 italic mb-1" style={clampStyle}>{item.authors?.join(', ') || 'Unknown Author'}</p>
                  <p className="text-[11px] text-gray-400 mb-4" style={clampStyle}>{item.publisher || '-'}</p>
                  <div className="h-px bg-gray-50 mb-3" /><div className="flex items-center justify-between text-gray-400"><span className="text-xs font-mono font-black text-[#004A74]">{item.year || '-'}</span><span className="text-[9px] font-bold uppercase tracking-tight">{formatDateTime(item.createdAt)}</span></div>
                </StandardItemCard>
              ))}
            </StandardGridContainer>
          )}
          {(displayCurrentPage > 1 || displayHasMore) && <div className="pt-8"><StandardTableFooter hasMore={displayHasMore} itemCount={displayItems.length} currentPage={displayCurrentPage} itemsPerPage={itemsPerPage} onPageChange={(p: number) => { if (!tourDemo.isActive) setCurrentPage(p); }} /></div>}
        </div>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; height: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(0, 74, 116, 0.1); border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(0, 74, 116, 0.2); }
      `}</style>
    </div>
  );
};

export default LibraryMain;
