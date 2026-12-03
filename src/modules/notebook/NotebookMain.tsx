import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// @ts-ignore
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  LayoutGrid,
  List,
  NotebookPen,
  PanelLeft,
  Pin,
  Plus,
} from 'lucide-react';
import { LibraryItem, NoteItem } from '@logic/types';
import { fetchLibraryItemByIdFromSupabase } from '@logic/services/LibrarySupabaseService';
import {
  deleteNoteComplete,
  fetchNotesPaginated,
  toggleNoteFavorite,
} from '@logic/services/NoteService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { useSmartDropdownPosition } from '@logic/hooks';
import { UI_TOKENS } from '@ui/styles/tokens';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import {
  DEMO_LIBRARY_NOTES,
  DEMO_NOTE_EDITOR_DRAFT,
  isDemoLibraryId,
} from '@modules/library/libraryDemoFixtures';
import { DEMO_LIBRARY_ITEMS } from '@modules/library/useLibraryTourDemo';
import { NOTEBOOK_TOUR_IDS, useNotebookTourDemo } from './useNotebookTourDemo';
import { NoteCard } from './components/NoteCard';
import { NotebookFilterTab, NotebookSidebar } from './components/NotebookSidebar';
import { NoteEditorPage } from './NoteEditorPage';

interface NotebookRouteState {
  item?: LibraryItem;
  returnPath?: string;
  returnState?: any;
  originSource?: string;
  startTourId?: string;
}

const NOTES_PAGE_LIMIT = 36;
const ALL_NOTEBOOK_TOUR_IDS = [...NOTEBOOK_TOUR_IDS, 'library-notes'];

export const NotebookMain: React.FC<{
  libraryItems?: LibraryItem[];
  isMobileSidebarOpen?: boolean;
  collectionId?: string;
  onBackToLibrary?: () => void;
}> = ({
  libraryItems = [],
  collectionId: propCollectionId,
  onBackToLibrary,
}) => {
  const { id: routeCollectionId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const initialRouteState = (location.state as NotebookRouteState | null) || null;

  const effectiveCollectionId = (routeCollectionId || propCollectionId || '').trim();
  const isLibraryScoped = Boolean(effectiveCollectionId);
  const isDemoItem = isDemoLibraryId(effectiveCollectionId);
  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(ALL_NOTEBOOK_TOUR_IDS);
  const tourDemo = useNotebookTourDemo();
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [showDemoNoteEditor, setShowDemoNoteEditor] = useState(false);

  useEffect(() => {
    const handleResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'notebook') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const returnMetaRef = useRef<{
    returnPath?: string;
    returnState?: any;
    originSource?: string;
  }>({
    returnPath: initialRouteState?.returnPath,
    returnState: initialRouteState?.returnState,
    originSource: initialRouteState?.originSource,
  });

  useEffect(() => {
    const incoming = location.state as NotebookRouteState | null;
    if (incoming?.returnPath) {
      returnMetaRef.current = {
        returnPath: incoming.returnPath,
        returnState: incoming.returnState,
        originSource: incoming.originSource,
      };
    }
  }, [location.state]);

  useEffect(() => {
    const handleNotesTourPrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const stepId = customEvent.detail?.stepId;
      if (!stepId || !stepId.startsWith('library-notes-')) return;
      setShowDemoNoteEditor(stepId === 'library-notes-editor');
    };

    window.addEventListener('xeenaps-library-notes-tour-prepare', handleNotesTourPrepare);
    return () => {
      window.removeEventListener('xeenaps-library-notes-tour-prepare', handleNotesTourPrepare);
    };
  }, []);

  const initialMatchedCollection = useMemo(() => {
    if (!effectiveCollectionId) return null;
    if (isDemoLibraryId(effectiveCollectionId)) {
      return DEMO_LIBRARY_ITEMS[0];
    }
    if (
      initialRouteState?.item &&
      initialRouteState.item.id === effectiveCollectionId
    ) {
      return initialRouteState.item;
    }
    return libraryItems.find((i) => i.id === effectiveCollectionId) || null;
  }, [effectiveCollectionId, initialRouteState, libraryItems]);

  const [linkedCollection, setLinkedCollection] = useState<LibraryItem | null>(
    initialMatchedCollection
  );

  useEffect(() => {
    if (!effectiveCollectionId) {
      setLinkedCollection(null);
      return;
    }
    if (isDemoLibraryId(effectiveCollectionId)) {
      setLinkedCollection(DEMO_LIBRARY_ITEMS[0]);
      return;
    }
    if (initialMatchedCollection) {
      setLinkedCollection(initialMatchedCollection);
      return;
    }
    let cancelled = false;
    void fetchLibraryItemByIdFromSupabase(effectiveCollectionId).then((fetched) => {
      if (!cancelled && fetched) {
        setLinkedCollection(fetched);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveCollectionId, initialMatchedCollection]);

  const [filterTab, setFilterTab] = useState<NotebookFilterTab>('all');
  const [collectionFilterId, setCollectionFilterId] = useState<string>('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortOption, setSortOption] = useState<'updated_desc' | 'created_desc' | 'label_asc'>(
    'updated_desc'
  );
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
  const viewMenuRef = useRef<HTMLDivElement>(null);
  const viewMenuPanelRef = useRef<HTMLDivElement>(null);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  const viewMenuPos = useSmartDropdownPosition({
    isOpen: isViewMenuOpen,
    containerRef: viewMenuRef,
    menuRef: viewMenuPanelRef,
    preferredAlignX: 'right',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 9,
    estimatedHeightRem: 6.5,
  });

  useEffect(() => {
    if (!isViewMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (viewMenuRef.current && !viewMenuRef.current.contains(e.target as Node)) {
        setIsViewMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsViewMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isViewMenuOpen]);

  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(true);
  const [hasInitialFetchDone, setHasInitialFetchDone] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 240);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (isLibraryScoped) {
      setFilterTab('all');
      setCollectionFilterId('');
    }
  }, [isLibraryScoped]);

  const queryParams = useMemo(() => {
    let scopeId = effectiveCollectionId;
    let onlyFavorites = false;

    if (isLibraryScoped) {
      scopeId = effectiveCollectionId;
      onlyFavorites = filterTab === 'pinned';
    } else {
      if (filterTab === 'pinned') {
        onlyFavorites = true;
        scopeId = collectionFilterId || '';
      } else if (filterTab === 'standalone') {
        scopeId = '__INDEPENDENT__';
      } else if (filterTab === 'linked') {
        scopeId = collectionFilterId || '__LINKED__';
      } else {
        scopeId = collectionFilterId || '';
      }
    }

    const sortKey =
      sortOption === 'label_asc'
        ? 'label'
        : sortOption === 'created_desc'
        ? 'created_at'
        : 'updated_at';
    const sortDir = sortOption === 'label_asc' ? 'asc' : 'desc';

    return { scopeId, onlyFavorites, sortKey, sortDir };
  }, [effectiveCollectionId, isLibraryScoped, filterTab, collectionFilterId, sortOption]);

  const loadNotes = useCallback(
    async (targetPage: number, append: boolean) => {
      if (isDemoLibraryId(effectiveCollectionId)) {
        const q = debouncedSearch.trim().toLowerCase();
        const filtered = DEMO_LIBRARY_NOTES.filter((note) => {
          if (filterTab === 'pinned' && !note.isFavorite) return false;
          if (!q) return true;
          return [note.label, note.previewText, ...(note.tags || [])]
            .join(' ')
            .toLowerCase()
            .includes(q);
        }).sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
          if (sortOption === 'label_asc') {
            return a.label.localeCompare(b.label);
          }
          if (sortOption === 'created_desc') {
            return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
          }
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        });
        setNotes(filtered);
        setTotalCount(filtered.length);
        setPage(1);
        setIsLoading(false);
        setIsLoadingMore(false);
        if (!append) setHasInitialFetchDone(true);
        return;
      }
      if (append) setIsLoadingMore(true);
      else setIsLoading(true);

      try {
        const res = await fetchNotesPaginated(
          targetPage,
          NOTES_PAGE_LIMIT,
          debouncedSearch,
          queryParams.scopeId,
          queryParams.sortKey,
          queryParams.sortDir,
          queryParams.onlyFavorites
        );

        setTotalCount(res.totalCount);
        setPage(targetPage);
        setNotes((prev) => {
          if (!append) return res.items;
          const seen = new Set(prev.map((n) => n.id));
          const merged = [...prev];
          for (const item of res.items) {
            if (!seen.has(item.id)) merged.push(item);
          }
          return merged;
        });
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
        if (!append) setHasInitialFetchDone(true);
      }
    },
    [effectiveCollectionId, debouncedSearch, filterTab, sortOption, queryParams]
  );

  useEffect(() => {
    void loadNotes(1, false);
  }, [loadNotes]);

  const markModuleReady = useModuleEntranceReady('notebook');
  useEffect(() => {
    if (!isLibraryScoped && (hasInitialFetchDone || tourDemo.isActive)) {
      markModuleReady();
    }
  }, [isLibraryScoped, hasInitialFetchDone, tourDemo.isActive, markModuleReady]);

  const handleBack = () => {
    if (onBackToLibrary) {
      onBackToLibrary();
      return;
    }

    if (isDemoItem) {
      navigate(returnMetaRef.current.returnPath || '/library', { replace: true });
      return;
    }

    const { returnPath, returnState, originSource } = returnMetaRef.current;

    if (originSource === 'external_detail' && linkedCollection) {
      navigate('/library', {
        state: {
          openItem: linkedCollection,
          openItemId: linkedCollection.id,
          fromPath: returnPath,
          fromState: returnState,
        },
        replace: true,
      });
      return;
    }

    const targetPath =
      returnPath === '/library' ||
      returnPath.startsWith('/library?') ||
      returnPath === '/favorite' ||
      returnPath === '/bookmark'
        ? returnPath
        : '/library';

    if (linkedCollection) {
      navigate(targetPath, {
        state: {
          ...(returnState && typeof returnState === 'object' ? returnState : {}),
          openItem: linkedCollection,
          openItemId: linkedCollection.id,
        },
        replace: true,
      });
      return;
    }

    navigate(targetPath, { replace: true });
  };

  const handleCreateNewNote = () => {
    if (isDemoItem || tourDemo.isActive) {
      setShowDemoNoteEditor(true);
      return;
    }
    const targetPath = isLibraryScoped
      ? `/library/${effectiveCollectionId}/notes/new`
      : '/notebook/new';

    navigate(targetPath, {
      state: {
        collectionTitle: linkedCollection?.title || '',
        returnPath: returnMetaRef.current.returnPath,
        returnState: returnMetaRef.current.returnState,
        originSource: returnMetaRef.current.originSource,
      },
    });
  };

  const handleOpenExistingNote = (note: NoteItem) => {
    if (isDemoItem || tourDemo.isActive) {
      setShowDemoNoteEditor(true);
      return;
    }
    const targetPath = isLibraryScoped
      ? `/library/${effectiveCollectionId}/notes/${note.id}`
      : `/notebook/${note.id}`;

    navigate(targetPath, {
      state: {
        note,
        collectionTitle: linkedCollection?.title || note.collectionTitle || '',
        returnPath: returnMetaRef.current.returnPath,
        returnState: returnMetaRef.current.returnState,
        originSource: returnMetaRef.current.originSource,
      },
    });
  };

  const handleCardDelete = async (note: NoteItem) => {
    if (isDemoItem || tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Sample notes stay untouched during the tour.');
      return;
    }
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;
    const ok = await deleteNoteComplete(note);
    if (!ok) {
      showXeenapsToast('error', 'Failed to delete note.');
      return;
    }
    setNotes((prev) => prev.filter((n) => n.id !== note.id));
    setTotalCount((c) => Math.max(0, c - 1));
    showXeenapsToast('success', 'Note deleted.');
  };

  const handleTogglePin = async (note: NoteItem) => {
    if (isDemoItem || tourDemo.isActive) {
      setNotes((prev) =>
        prev.map((n) => (n.id === note.id ? { ...n, isFavorite: !n.isFavorite } : n))
      );
      showXeenapsToast('info', 'Demo preview: Note pin toggled locally.');
      return;
    }
    const res = await toggleNoteFavorite(note);
    setNotes((prev) =>
      prev
        .map((n) => (n.id === note.id ? res.item : n))
        .sort((a, b) => {
          if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
        })
    );
    showXeenapsToast('success', res.item.isFavorite ? 'Note pinned.' : 'Note unpinned.');
  };

  const effectiveNotes = tourDemo.isActive ? tourDemo.notes : notes;
  const effectiveFilterTab = tourDemo.isActive ? tourDemo.filterTab : filterTab;
  const effectiveCollectionFilterId = tourDemo.isActive
    ? tourDemo.collectionFilterId
    : collectionFilterId;
  const effectiveSearchInput = tourDemo.isActive ? tourDemo.searchInput : searchInput;
  const effectiveSortOption = tourDemo.isActive ? tourDemo.sortOption : sortOption;
  const effectiveViewMode = tourDemo.isActive ? tourDemo.viewMode : viewMode;
  const effectiveTotalCount = tourDemo.isActive ? tourDemo.notes.length : totalCount;
  const effectiveIsLoading = tourDemo.isActive ? false : isLoading;
  const effectiveLibraryItems =
    tourDemo.isActive && libraryItems.length === 0 ? DEMO_LIBRARY_ITEMS : libraryItems;
  const effectiveShowDemoEditor = showDemoNoteEditor || tourDemo.showDemoEditor;
  const effectiveIsMobileDrawerOpen =
    isMobileDrawerOpen ||
    (isMobileViewport &&
      tourDemo.isActive &&
      (tourDemo.activeStepId === 'notebook-sidebar-nav' ||
        tourDemo.activeStepId === 'notebook-library-scope'));

  const pinnedNotes = useMemo(
    () => effectiveNotes.filter((n) => n.isFavorite),
    [effectiveNotes]
  );

  const regularNotes = useMemo(
    () => effectiveNotes.filter((n) => !n.isFavorite),
    [effectiveNotes]
  );

  const showSplitSections =
    effectiveFilterTab !== 'pinned' && pinnedNotes.length > 0 && regularNotes.length > 0;

  if (effectiveShowDemoEditor) {
    return (
      <>
        <NoteEditorPage
          libraryItems={effectiveLibraryItems}
          demoCollectionId={effectiveCollectionId || 'demo-lib-1'}
          demoNote={tourDemo.isActive ? tourDemo.editorDraft.note : DEMO_NOTE_EDITOR_DRAFT.note}
          demoContent={tourDemo.isActive ? tourDemo.editorDraft.content : DEMO_NOTE_EDITOR_DRAFT.content}
          onBackOverride={() => setShowDemoNoteEditor(false)}
        />
        <ModuleTourHubModal
          hubId="notebook"
          isOpen={isTourHubOpen}
          onClose={() => setIsTourHubOpen(false)}
        />
      </>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col space-y-4">
      {/* Top Page Header (open & flush like AllQuestion.tsx) */}
      <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-2.5 shrink-0">
        <div className="order-1 flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial">
          {isLibraryScoped && (
            <button
              type="button"
              onClick={handleBack}
              className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:border-primary text-primary rounded-xl font-semibold text-sm transition-colors shrink-0 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Back</span>
            </button>
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-lg font-extrabold text-primary tracking-tight truncate">
                {isLibraryScoped ? 'Collection Notes' : 'Notebook'}
              </h1>
              {!isLibraryScoped && (
                <TourTriggerButton
                  tourId="notebook-workspace"
                  onClick={() => setIsTourHubOpen(true)}
                  ariaLabel="Open Notebook guided tours"
                />
              )}
            </div>
            {isLibraryScoped && (
              <p className="hidden sm:block text-xs text-slate-500 font-medium truncate mt-0.5">
                {linkedCollection?.title || 'Loading collection...'}
              </p>
            )}
          </div>
        </div>

        <span className="hidden md:inline md:order-2 md:ml-auto text-xs font-medium text-slate-500 tabular-nums mr-1 shrink-0">
          {effectiveTotalCount} {effectiveTotalCount === 1 ? 'Note' : 'Notes'}
        </span>

        <div
          data-tour="notebook-toolbar-actions"
          className="order-2 md:order-3 basis-full md:basis-auto flex flex-wrap items-center justify-between md:justify-end gap-2 shrink-0"
        >
          <button
            type="button"
            onClick={() => setIsMobileDrawerOpen(true)}
            className="md:hidden min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold shrink-0 cursor-pointer"
          >
            <PanelLeft className="w-4 h-4 shrink-0" />
            <span>Notes Menu</span>
          </button>

          <div ref={viewMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsViewMenuOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isViewMenuOpen}
              className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:border-primary text-primary text-sm font-semibold transition-colors cursor-pointer"
              title="Switch view mode"
            >
              {effectiveViewMode === 'grid' ? (
                <LayoutGrid className="w-4 h-4 shrink-0" />
              ) : (
                <List className="w-4 h-4 shrink-0" />
              )}
              <span>{effectiveViewMode === 'grid' ? 'Grid' : 'List'}</span>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  isViewMenuOpen ? 'rotate-180 text-primary' : ''
                }`}
              />
            </button>

            {isViewMenuOpen && (
              <div
                ref={viewMenuPanelRef}
                role="listbox"
                className={`absolute ${viewMenuPos.horizontalClass} ${viewMenuPos.verticalClass} w-36 z-30 bg-white border border-slate-200 rounded-xl shadow-lg py-1 overflow-x-hidden ${UI_TOKENS.dropdown.scrollFit}`}
              >
                <button
                  type="button"
                  role="option"
                  aria-selected={effectiveViewMode === 'grid'}
                  onClick={() => {
                    if (!tourDemo.isActive) setViewMode('grid');
                    setIsViewMenuOpen(false);
                  }}
                  className={`w-full min-h-11 px-3.5 py-2 flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer ${
                    effectiveViewMode === 'grid'
                      ? 'bg-sky-50/70 text-primary font-semibold'
                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <LayoutGrid className="w-4 h-4 shrink-0" />
                    <span>Grid</span>
                  </span>
                  {effectiveViewMode === 'grid' && <Check className="w-4 h-4 text-primary shrink-0" />}
                </button>
                <button
                  type="button"
                  role="option"
                  aria-selected={effectiveViewMode === 'list'}
                  onClick={() => {
                    if (!tourDemo.isActive) setViewMode('list');
                    setIsViewMenuOpen(false);
                  }}
                  className={`w-full min-h-11 px-3.5 py-2 flex items-center justify-between gap-2 text-sm transition-colors cursor-pointer ${
                    effectiveViewMode === 'list'
                      ? 'bg-sky-50/70 text-primary font-semibold'
                      : 'text-slate-700 hover:bg-slate-50 font-medium'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <List className="w-4 h-4 shrink-0" />
                    <span>List</span>
                  </span>
                  {effectiveViewMode === 'list' && <Check className="w-4 h-4 text-primary shrink-0" />}
                </button>
              </div>
            )}
          </div>

          {isLibraryScoped && (
            <TourTriggerButton tourId="library-notes" capsuleAlign="left" />
          )}

          <button
            type="button"
            data-tour="library-notes-new-btn"
            onClick={handleCreateNewNote}
            className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold shadow-sm transition-colors cursor-pointer ml-auto md:ml-0"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Note</span>
          </button>
        </div>
      </div>

      {isLibraryScoped && (
        <div className="sm:hidden px-3.5 py-1.5 rounded-xl border border-slate-200 bg-white flex items-center gap-1.5 text-xs text-slate-600">
          <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="truncate font-medium">
            {linkedCollection?.title || 'Loading collection...'}
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0 flex bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
        <NotebookSidebar
          isLibraryScoped={isLibraryScoped}
          filterTab={effectiveFilterTab}
          onSelectTab={(nextTab) => {
            if (tourDemo.isActive) return;
            setFilterTab(nextTab);
            if (nextTab === 'standalone') {
              setCollectionFilterId('');
            }
          }}
          searchInput={effectiveSearchInput}
          onSearchChange={(val) => {
            if (!tourDemo.isActive) setSearchInput(val);
          }}
          sortOption={effectiveSortOption}
          onSortChange={(val) => {
            if (!tourDemo.isActive) setSortOption(val);
          }}
          collectionFilterId={effectiveCollectionFilterId}
          onCollectionFilterChange={(val) => {
            if (!tourDemo.isActive) setCollectionFilterId(val);
          }}
          libraryItems={effectiveLibraryItems}
          totalCount={effectiveTotalCount}
          pinnedCount={pinnedNotes.length}
          onNewNote={handleCreateNewNote}
          isMobileDrawerOpen={effectiveIsMobileDrawerOpen}
          onCloseMobileDrawer={() => setIsMobileDrawerOpen(false)}
        />

        <main
          data-tour="library-notes-list"
          className="flex-1 min-w-0 overflow-y-auto p-4 md:p-5 bg-white"
        >
          {effectiveIsLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-40 rounded-xl border border-slate-100 bg-slate-100 animate-pulse"
                />
              ))}
            </div>
          ) : effectiveNotes.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/40 py-14 px-6 text-center space-y-3">
              <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center text-primary mx-auto">
                <NotebookPen className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h3 className="text-sm font-bold text-primary">
                  {debouncedSearch
                    ? 'No Matching Notes Found'
                    : isLibraryScoped
                    ? 'No Notes for This Collection Yet'
                    : 'Your Notebook Is Empty'}
                </h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {debouncedSearch
                    ? 'Try adjusting your search keywords or clearing active filters.'
                    : 'Write structured notes with headings, checklists, toggle sections, image links, video embeds, and attachments.'}
                </p>
              </div>
              <div className="pt-1 flex items-center justify-center gap-2">
                {debouncedSearch && (
                  <button
                    type="button"
                    onClick={() => setSearchInput('')}
                    className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-sm font-bold transition-colors cursor-pointer"
                  >
                    Clear Search
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleCreateNewNote}
                  className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white hover:bg-primary-dark text-sm font-bold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Note</span>
                </button>
              </div>
            </div>
          ) : showSplitSections ? (
            <div data-tour="notebook-cards-grid" className="space-y-5">
              <section className="space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                  <Pin className="w-3.5 h-3.5" />
                  <span>Pinned ({pinnedNotes.length})</span>
                </div>
                <div
                  className={
                    effectiveViewMode === 'grid'
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                      : 'space-y-2'
                  }
                >
                  {pinnedNotes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      viewMode={effectiveViewMode}
                      showCollectionLabel={!isLibraryScoped}
                      onOpen={handleOpenExistingNote}
                      onTogglePin={(n) => void handleTogglePin(n)}
                      onDelete={(n) => void handleCardDelete(n)}
                    />
                  ))}
                </div>
              </section>

              <section className="space-y-2.5">
                <div className="text-xs font-bold text-slate-500">
                  Notes ({regularNotes.length})
                </div>
                <div
                  className={
                    effectiveViewMode === 'grid'
                      ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                      : 'space-y-2'
                  }
                >
                  {regularNotes.map((note) => (
                    <NoteCard
                      key={note.id}
                      note={note}
                      viewMode={effectiveViewMode}
                      showCollectionLabel={!isLibraryScoped}
                      onOpen={handleOpenExistingNote}
                      onTogglePin={(n) => void handleTogglePin(n)}
                      onDelete={(n) => void handleCardDelete(n)}
                    />
                  ))}
                </div>
              </section>
            </div>
          ) : (
            <div
              data-tour="notebook-cards-grid"
              className={
                effectiveViewMode === 'grid'
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5'
                  : 'space-y-2'
              }
            >
              {effectiveNotes.map((note) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  viewMode={effectiveViewMode}
                  showCollectionLabel={!isLibraryScoped}
                  onOpen={handleOpenExistingNote}
                  onTogglePin={(n) => void handleTogglePin(n)}
                  onDelete={(n) => void handleCardDelete(n)}
                />
              ))}
            </div>
          )}

          {!effectiveIsLoading && !tourDemo.isActive && effectiveNotes.length < effectiveTotalCount && (
            <div className="flex justify-center pt-5">
              <button
                type="button"
                onClick={() => void loadNotes(page + 1, true)}
                disabled={isLoadingMore}
                className="min-h-11 px-5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-bold text-primary shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
              >
                {isLoadingMore ? 'Loading more notes...' : 'Load More Notes'}
              </button>
            </div>
          )}
        </main>
      </div>

      <ModuleTourHubModal
        hubId="notebook"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />
    </div>
  );
};

export default NotebookMain;
