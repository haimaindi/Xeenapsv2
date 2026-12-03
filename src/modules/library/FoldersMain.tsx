import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LibraryFolder, LibraryItem, LibraryType } from '@logic/types';
import {
  FolderSortKey,
  FolderSortDir,
  fetchLibraryFoldersPaginated,
  fetchLibraryFolderById,
  fetchFolderBreadcrumbs,
  fetchFolderItemIds,
  fetchFolderItemsPaginated,
  createLibraryFolder,
  updateLibraryFolder,
  deleteLibraryFolder,
  removeItemsFromFolder,
} from '@logic/services/LibraryFolderService';
import { patchLibraryItemMetadataInSupabase } from '@logic/services/LibrarySupabaseService';
import { getPageFetchLimit } from '@logic/services/fetchingCenter';
import { useAsyncWorkflow } from '@logic/hooks/useAsyncWorkflow';
import { useOptimisticUpdate } from '@logic/hooks/useOptimisticUpdate';
import { useSmartDropdownPosition } from '@logic/hooks';
import {
  Folder,
  FolderPlus,
  FolderMinus,
  Plus,
  LayoutGrid,
  List,
  ChevronRight,
  ChevronLeft,
  Pin,
  Pencil,
  Trash2,
  MoreVertical,
  Eye,
  Bookmark,
  Star,
  Check,
  SlidersHorizontal,
  ChevronUp,
  ChevronDown,
  ArrowUpDown,
} from 'lucide-react';
import {
  BookmarkIcon,
  StarIcon,
  AdjustmentsHorizontalIcon,
  PlusIcon,
  EyeIcon,
  CheckIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ArrowsUpDownIcon,
  FolderPlusIcon,
} from '@heroicons/react/24/outline';
import {
  BookmarkIcon as BookmarkSolid,
  StarIcon as StarSolid,
} from '@heroicons/react/24/solid';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { CompactDropdown } from '@ui/components/common/FormDropdown';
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
  ElegantTooltip,
} from '@ui/components/common/TableComponents';
import {
  StandardQuickAccessBar,
  StandardQuickActionButton,
  StandardFilterButton,
} from '@ui/components/common/ButtonComponents';
import { TableSkeletonRows, CardGridSkeleton } from '@ui/components/common/LoadingComponents';
import { LibraryDetailShellSkeleton } from './components/LibraryDetailSkeletons';
import { useModuleEntranceReady } from '@ui/components/common/loaders';
import { lazyWithRetry } from '@logic/utils/lazyWithRetry';
import { UI_TOKENS } from '@ui/styles/tokens';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { showXeenapsAlert, showXeenapsConfirm } from '@logic/utils/swalUtils';
import FolderFormModal from './components/FolderFormModal';
import AddToFolderModal from './components/AddToFolderModal';
import FolderLibraryPickerModal from './components/FolderLibraryPickerModal';
import TourTriggerButton from '@ui/components/common/TourTriggerButton';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { useRouteTourStarter } from '@logic/hooks/useRouteTourStarter';
import { FOLDER_TOUR_IDS, useFolderTourDemo } from './useFolderTourDemo';

const LibraryDetailView = lazyWithRetry(() => import('./LibraryDetailView'));

interface FoldersMainProps {
  onRefresh: () => Promise<void>;
  globalSearch: string;
  isMobileSidebarOpen: boolean;
}

type SortConfig = { key: keyof LibraryItem | 'none'; direction: 'asc' | 'desc' | null };
type FolderSortPreset =
  | 'updated_at:desc'
  | 'updated_at:asc'
  | 'created_at:desc'
  | 'created_at:asc'
  | 'name:asc'
  | 'name:desc';

const FOLDER_SORT_OPTIONS: { label: string; value: FolderSortPreset }[] = [
  { label: 'Last Edited (Newest)', value: 'updated_at:desc' },
  { label: 'Last Edited (Oldest)', value: 'updated_at:asc' },
  { label: 'Created Date (Newest)', value: 'created_at:desc' },
  { label: 'Created Date (Oldest)', value: 'created_at:asc' },
  { label: 'Name (A–Z)', value: 'name:asc' },
  { label: 'Name (Z–A)', value: 'name:desc' },
];

const FoldersMain: React.FC<FoldersMainProps> = ({
  onRefresh,
  globalSearch,
  isMobileSidebarOpen,
}) => {
  const { folderId } = useParams<{ folderId?: string }>();
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const workflow = useAsyncWorkflow(30000);
  const { performUpdate } = useOptimisticUpdate<LibraryItem>();

  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [foldersHasMore, setFoldersHasMore] = useState(false);
  const [folderPage, setFolderPage] = useState(1);
  const [folderSortKey, setFolderSortKey] = useState<FolderSortKey>('updated_at');
  const [folderSortDir, setFolderSortDir] = useState<FolderSortDir>('desc');

  const [currentFolder, setCurrentFolder] = useState<LibraryFolder | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<LibraryFolder[]>([]);
  const [isFoldersLoading, setIsFoldersLoading] = useState(true);
  const [hasWorkspaceBooted, setHasWorkspaceBooted] = useState(false);
  const [hasItemsBooted, setHasItemsBooted] = useState(() => !folderId);
  const [openFolderMenuId, setOpenFolderMenuId] = useState<string | null>(null);

  // Search & Filter states
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'createdAt', direction: 'desc' });
  const [showSortMenu, setShowSortMenu] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const sortDropdownMenuRef = useRef<HTMLDivElement>(null);
  const sortMenuPosition = useSmartDropdownPosition({
    isOpen: showSortMenu,
    containerRef: sortMenuRef,
    menuRef: sortDropdownMenuRef,
    preferredAlignX: 'left',
    preferredAlignY: 'bottom',
    estimatedWidthRem: 13,
    estimatedHeightRem: 20,
  });

  // Folder Items states (when inside a folder)
  const [folderItems, setFolderItems] = useState<LibraryItem[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [isItemsLoading, setIsItemsLoading] = useState(false);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [selectedLibraryItem, setSelectedLibraryItem] = useState<LibraryItem | null>(null);

  // Modals
  const [isFolderFormOpen, setIsFolderFormOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<LibraryFolder | null>(null);
  const [isFolderSubmitting, setIsFolderSubmitting] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isCopyToFolderOpen, setIsCopyToFolderOpen] = useState(false);
  const [isTourHubOpen, setIsTourHubOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );

  const { reopenHubRequest, clearReopenHubRequest } = useGuidedTour();
  useRouteTourStarter(FOLDER_TOUR_IDS);
  const tourDemo = useFolderTourDemo();

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (reopenHubRequest?.hubId === 'folders') {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [reopenHubRequest, clearReopenHubRequest]);

  const itemsPerPage = getPageFetchLimit('Library');
  const filters: ('All' | LibraryType)[] = [
    'All',
    LibraryType.LITERATURE,
    LibraryType.TASK,
    LibraryType.PERSONAL,
    LibraryType.OTHER,
  ];

  // Reset pagination & selections when changing folder
  useEffect(() => {
    setFolderPage(1);
    setCurrentPage(1);
    setSelectedItemIds([]);
    setSelectedLibraryItem(null);
    setOpenFolderMenuId(null);
    setShowSortMenu(false);
    setActiveFilter('All');
    setOnlyFavorite(false);
    setOnlyBookmarked(false);
    setLocalSearch('');
    setAppliedSearch('');
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [folderId]);

  useEffect(() => {
    if (globalSearch && !appliedSearch) {
      setLocalSearch(globalSearch);
      setAppliedSearch(globalSearch);
    }
  }, [globalSearch]);

  // Close folder card dropdown on outside click
  useEffect(() => {
    if (!openFolderMenuId) return;
    const handleDocClick = () => setOpenFolderMenuId(null);
    document.addEventListener('click', handleDocClick);
    return () => document.removeEventListener('click', handleDocClick);
  }, [openFolderMenuId]);

  // Close mobile sort menu on outside click
  useEffect(() => {
    if (!showSortMenu) return;
    const handleDocClick = (e: MouseEvent) => {
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setShowSortMenu(false);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [showSortMenu]);

  const loadFolderWorkspace = useCallback(async () => {
    setIsFoldersLoading(true);
    try {
      if (!folderId) {
        const res = await fetchLibraryFoldersPaginated({
          parentId: null,
          search: appliedSearch,
          page: folderPage,
          limit: itemsPerPage,
          sortKey: folderSortKey,
          sortDir: folderSortDir,
        });
        setCurrentFolder(null);
        setBreadcrumbs([]);
        setFolders(res.folders);
        setFoldersHasMore(res.hasMore);
        setMemberIds([]);
      } else {
        const [folderMeta, trail, childRes, ids] = await Promise.all([
          fetchLibraryFolderById(folderId),
          fetchFolderBreadcrumbs(folderId),
          fetchLibraryFoldersPaginated({
            parentId: folderId,
            search: appliedSearch,
            page: folderPage,
            limit: itemsPerPage,
            sortKey: folderSortKey,
            sortDir: folderSortDir,
          }),
          fetchFolderItemIds(folderId),
        ]);
        setCurrentFolder(folderMeta);
        setBreadcrumbs(trail);
        setFolders(childRes.folders);
        setFoldersHasMore(childRes.hasMore);
        setMemberIds(ids);
      }
    } finally {
      setIsFoldersLoading(false);
      setHasWorkspaceBooted(true);
    }
  }, [folderId, appliedSearch, folderPage, itemsPerPage, folderSortKey, folderSortDir]);

  useEffect(() => {
    void loadFolderWorkspace();
  }, [loadFolderWorkspace]);

  const loadFolderItems = useCallback(() => {
    if (!folderId) {
      setFolderItems([]);
      setHasMore(false);
      setIsItemsLoading(false);
      setHasItemsBooted(true);
      return;
    }

    workflow.execute(
      async () => {
        setIsItemsLoading(true);
        const sortKey = sortConfig.key === 'none' ? 'createdAt' : sortConfig.key;
        const sortDir = sortConfig.direction || 'desc';
        const res = await fetchFolderItemsPaginated(
          folderId,
          currentPage,
          itemsPerPage,
          appliedSearch,
          activeFilter,
          sortKey,
          sortDir,
          { onlyFavorite, onlyBookmarked }
        );
        setFolderItems(res.items);
        setHasMore(res.hasMore);
      },
      () => {
        setIsItemsLoading(false);
        setHasItemsBooted(true);
      },
      () => {
        setIsItemsLoading(false);
        setHasItemsBooted(true);
      }
    );
  }, [
    folderId,
    currentPage,
    itemsPerPage,
    appliedSearch,
    activeFilter,
    onlyFavorite,
    onlyBookmarked,
    sortConfig.key,
    sortConfig.direction,
    workflow.execute,
  ]);

  useEffect(() => {
    loadFolderItems();
  }, [loadFolderItems]);

  const markModuleReady = useModuleEntranceReady('folders');
  useEffect(() => {
    if (hasWorkspaceBooted && hasItemsBooted) {
      markModuleReady();
    }
  }, [hasWorkspaceBooted, hasItemsBooted, markModuleReady]);

  // Listen for cross-component library/folder events
  useEffect(() => {
    const handleMembershipChanged = () => {
      void loadFolderWorkspace();
      if (folderId) loadFolderItems();
    };
    const handleItemDeleted = (e: any) => {
      const deletedId = e?.detail;
      if (deletedId) {
        setFolderItems((prev) => prev.filter((i) => i.id !== deletedId));
        setSelectedItemIds((prev) => prev.filter((id) => id !== deletedId));
      }
      void loadFolderWorkspace();
    };
    window.addEventListener('xeenaps-folder-membership-updated', handleMembershipChanged);
    window.addEventListener('xeenaps-folder-updated', handleMembershipChanged);
    window.addEventListener('xeenaps-library-deleted', handleItemDeleted);
    return () => {
      window.removeEventListener('xeenaps-folder-membership-updated', handleMembershipChanged);
      window.removeEventListener('xeenaps-folder-updated', handleMembershipChanged);
      window.removeEventListener('xeenaps-library-deleted', handleItemDeleted);
    };
  }, [folderId, loadFolderWorkspace, loadFolderItems]);

  const handleSearchTrigger = () => {
    setAppliedSearch(localSearch);
    setFolderPage(1);
    setCurrentPage(1);
  };

  const handleFolderSortPresetChange = (val: string) => {
    const [key, dir] = val.split(':') as [FolderSortKey, FolderSortDir];
    if (key && dir) {
      setFolderSortKey(key);
      setFolderSortDir(dir);
      setFolderPage(1);
    }
  };

  const handleFolderColumnSort = (key: FolderSortKey) => {
    if (folderSortKey === key) {
      setFolderSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setFolderSortKey(key);
      setFolderSortDir(key === 'name' ? 'asc' : 'desc');
    }
    setFolderPage(1);
  };

  const getFolderSortIcon = (key: FolderSortKey) => {
    if (folderSortKey !== key) return <ArrowUpDown className="w-3 h-3 text-slate-300" />;
    return folderSortDir === 'asc' ? (
      <ChevronUp className="w-3 h-3 text-primary" />
    ) : (
      <ChevronDown className="w-3 h-3 text-primary" />
    );
  };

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
    if (sortConfig.direction === 'asc') return <ChevronUpIcon className="w-3.5 h-3.5 text-primary stroke-2 shrink-0" />;
    if (sortConfig.direction === 'desc') return <ChevronDownIcon className="w-3.5 h-3.5 text-primary stroke-2 shrink-0" />;
    return <ArrowsUpDownIcon className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
  };

  const effectiveFolderId = tourDemo.isActive ? tourDemo.demoFolderId || undefined : folderId;
  const displayedViewMode = tourDemo.isActive ? tourDemo.viewMode : viewMode;
  const displayedFolders = tourDemo.isActive ? tourDemo.folders : folders;
  const displayedFoldersLoading = tourDemo.isActive ? false : isFoldersLoading;
  const displayedCurrentFolder = tourDemo.isActive ? tourDemo.currentFolder : currentFolder;
  const displayedBreadcrumbs = tourDemo.isActive ? tourDemo.breadcrumbs : breadcrumbs;
  const displayedFolderItems = tourDemo.isActive ? tourDemo.folderItems : folderItems;
  const displayedItemsLoading = tourDemo.isActive ? false : isItemsLoading;
  const displayedSelectedItemIds = tourDemo.isActive ? tourDemo.selectedItemIds : selectedItemIds;
  const displayedLocalSearch = tourDemo.isActive ? tourDemo.localSearch : localSearch;
  const displayedAppliedSearch = tourDemo.isActive ? tourDemo.appliedSearch : appliedSearch;
  const displayedActiveFilter = tourDemo.isActive ? tourDemo.activeFilter : activeFilter;
  const displayedOnlyFavorite = tourDemo.isActive ? tourDemo.onlyFavorite : onlyFavorite;
  const displayedOnlyBookmarked = tourDemo.isActive ? tourDemo.onlyBookmarked : onlyBookmarked;
  const displayedSortConfig = tourDemo.isActive ? tourDemo.sortConfig : sortConfig;
  const displayedOpenFolderMenuId = tourDemo.isActive ? tourDemo.openFolderMenuId : openFolderMenuId;
  const displayedIsFolderFormOpen = tourDemo.isActive ? tourDemo.isFolderFormOpen : isFolderFormOpen;
  const displayedIsPickerOpen = tourDemo.isActive ? tourDemo.isPickerOpen : isPickerOpen;
  const displayedMemberIds = tourDemo.isActive ? tourDemo.memberIds : memberIds;

  const handleCreateOrEditFolder = async (values: {
    name: string;
    description: string;
    color: string;
  }) => {
    if (tourDemo.isActive) {
      showXeenapsToast('info', 'Demo preview: Folder changes are not saved during the tour.');
      return;
    }
    setIsFolderSubmitting(true);
    try {
      if (editingFolder) {
        const updated = await updateLibraryFolder(editingFolder.id, values);
        if (updated) {
          showXeenapsToast('success', `Folder "${updated.name}" updated.`);
          setIsFolderFormOpen(false);
          setEditingFolder(null);
          await loadFolderWorkspace();
        } else {
          showXeenapsToast('error', 'Failed to update folder.');
        }
      } else {
        const created = await createLibraryFolder({
          ...values,
          parentId: folderId || null,
        });
        if (created) {
          showXeenapsToast('success', `Folder "${created.name}" created.`);
          setIsFolderFormOpen(false);
          await loadFolderWorkspace();
        } else {
          showXeenapsToast('error', 'Failed to create folder.');
        }
      }
    } finally {
      setIsFolderSubmitting(false);
    }
  };

  const handleTogglePinFolder = async (folder: LibraryFolder) => {
    if (tourDemo.isActive) return;
    setOpenFolderMenuId(null);
    const updated = await updateLibraryFolder(folder.id, { isPinned: !folder.isPinned });
    if (updated) {
      showXeenapsToast('success', updated.isPinned ? 'Folder pinned.' : 'Folder unpinned.');
      await loadFolderWorkspace();
    }
  };

  const handleDeleteFolder = async (folder: LibraryFolder) => {
    if (tourDemo.isActive) return;
    setOpenFolderMenuId(null);
    const res = await showXeenapsConfirm(
      'Delete Folder?',
      `Delete folder "${folder.name}"? All collections inside this folder will remain safely in your Library.`,
      'Delete Folder'
    );
    if (!res.isConfirmed) return;

    const ok = await deleteLibraryFolder(folder.id);
    if (ok) {
      showXeenapsToast('success', `Folder "${folder.name}" deleted.`);
      if (folderId === folder.id) {
        navigate(folder.parentId ? `/folders/${folder.parentId}` : '/folders', { replace: true });
      } else {
        await loadFolderWorkspace();
      }
    } else {
      showXeenapsToast('error', 'Failed to delete folder.');
    }
  };

  const toggleSelectAllItems = () => {
    if (tourDemo.isActive) return;
    if (selectedItemIds.length === folderItems.length && folderItems.length > 0) {
      setSelectedItemIds([]);
    } else {
      setSelectedItemIds(folderItems.map((i) => i.id));
    }
  };

  const toggleSelectItem = (id: string) => {
    if (tourDemo.isActive) return;
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const { anyUnbookmarked, anyUnfavorited } = useMemo(() => {
    const selected = displayedFolderItems.filter((i) => displayedSelectedItemIds.includes(i.id));
    return {
      anyUnbookmarked: selected.some((i) => !i.isBookmarked),
      anyUnfavorited: selected.some((i) => !i.isFavorite),
    };
  }, [displayedSelectedItemIds, displayedFolderItems]);

  const handleRemoveSelectedFromFolder = async () => {
    if (tourDemo.isActive) return;
    if (!folderId || selectedItemIds.length === 0) return;
    const count = selectedItemIds.length;
    const confirmRes = await showXeenapsConfirm(
      'Remove from Folder?',
      `Remove ${count} selected item(s) from "${currentFolder?.name || 'this folder'}"? They will remain in your Library.`,
      'Remove from Folder'
    );
    if (!confirmRes.isConfirmed) return;

    const idsToRemove = [...selectedItemIds];
    setSelectedItemIds([]);
    const ok = await removeItemsFromFolder(folderId, idsToRemove);
    if (ok) {
      showXeenapsToast('success', `Removed ${count} item(s) from folder.`);
      await loadFolderWorkspace();
      loadFolderItems();
    } else {
      showXeenapsToast('error', 'Failed to remove items from folder.');
    }
  };

  const handleBatchAction = async (property: 'isBookmarked' | 'isFavorite') => {
    if (tourDemo.isActive) return;
    if (selectedItemIds.length === 0) return;
    const selectedItems = folderItems.filter((i) => selectedItemIds.includes(i.id));
    const newValue = selectedItems.some((i) => !i[property]);
    const dbField = property === 'isBookmarked' ? 'isbookmarked' : 'isfavorite';

    await performUpdate(
      folderItems,
      setFolderItems,
      selectedItemIds,
      (item) => ({ ...item, [property]: newValue }),
      async (updatedItem) => {
        const ok = await patchLibraryItemMetadataInSupabase(updatedItem.id, {
          [dbField]: newValue,
        });
        if (!ok) throw new Error('Update failed');
        return true;
      },
      () => {
        showXeenapsAlert({
          icon: 'error',
          title: 'Sync Failed',
          text: 'Background update failed.',
        });
      }
    );
  };

  const formatFolderDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '-';
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${d.getDate().toString().padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
    } catch {
      return '-';
    }
  };

  const formatDateTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return '-';
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return `${d.getDate().toString().padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
    } catch {
      return '-';
    }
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

  const folderSortPresetValue: FolderSortPreset = tourDemo.isActive
    ? (`${tourDemo.folderSortKey}:${tourDemo.folderSortDir}` as FolderSortPreset)
    : (`${folderSortKey}:${folderSortDir}` as FolderSortPreset);

  return (
    <div
      ref={containerRef}
      className="flex flex-col h-full overflow-y-auto custom-scrollbar pr-1 relative"
    >
      <ModuleTourHubModal
        hubId="folders"
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      {selectedLibraryItem && !tourDemo.isActive && (
        <React.Suspense fallback={<LibraryDetailShellSkeleton />}>
          <LibraryDetailView
            item={selectedLibraryItem}
            onClose={() => setSelectedLibraryItem(null)}
            isLoading={false}
            isMobileSidebarOpen={isMobileSidebarOpen}
            onRefresh={async () => {
              await onRefresh();
              await loadFolderWorkspace();
              loadFolderItems();
            }}
            onUpdateOptimistic={(updatedItem) => {
              setFolderItems((prev) =>
                prev
                  .map((i) => (i.id === updatedItem.id ? updatedItem : i))
                  .filter(
                    (i) =>
                      (!onlyFavorite || i.isFavorite) &&
                      (!onlyBookmarked || i.isBookmarked)
                  )
              );
              window.dispatchEvent(
                new CustomEvent('xeenaps-library-updated', { detail: updatedItem })
              );
            }}
            onDeleteOptimistic={(id) => {
              setFolderItems((prev) => prev.filter((i) => i.id !== id));
            }}
          />
        </React.Suspense>
      )}

      <FolderFormModal
        isOpen={displayedIsFolderFormOpen}
        editingFolder={tourDemo.isActive ? null : editingFolder}
        parentFolderName={displayedCurrentFolder?.name || null}
        isSubmitting={isFolderSubmitting}
        onClose={() => {
          if (tourDemo.isActive) return;
          setIsFolderFormOpen(false);
          setEditingFolder(null);
        }}
        onSubmit={handleCreateOrEditFolder}
      />

      {effectiveFolderId && (
        <FolderLibraryPickerModal
          isOpen={displayedIsPickerOpen}
          folderId={effectiveFolderId}
          folderName={displayedCurrentFolder?.name || 'Folder'}
          existingMemberIds={displayedMemberIds}
          demoMode={tourDemo.isActive}
          onClose={() => {
            if (!tourDemo.isActive) setIsPickerOpen(false);
          }}
          onSuccess={() => {
            if (tourDemo.isActive) return;
            void loadFolderWorkspace();
            loadFolderItems();
          }}
        />
      )}

      <AddToFolderModal
        isOpen={!tourDemo.isActive && isCopyToFolderOpen}
        itemIds={selectedItemIds}
        mode="add"
        excludeFolderId={folderId}
        onClose={() => setIsCopyToFolderOpen(false)}
        onSuccess={() => {
          void loadFolderWorkspace();
        }}
      />

      {/* TOP NATIVE APP BAR & ACTIONS WHEN INSIDE A FOLDER OR SUBFOLDER */}
      {effectiveFolderId && (
        <div data-tour="folders-inside-header" className="mb-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2 min-h-11 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => {
                  if (tourDemo.isActive) return;
                  navigate(
                    displayedCurrentFolder?.parentId
                      ? `/folders/${displayedCurrentFolder.parentId}`
                      : '/folders'
                  );
                }}
                className="inline-flex items-center gap-1.5 min-h-11 sm:min-h-10 px-2.5 sm:px-3 py-2 rounded-xl text-sm font-semibold text-primary hover:bg-slate-100 active:scale-95 transition-all shrink-0 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4 shrink-0" />
                <span>Back</span>
              </button>

              <div className="flex items-center gap-1 min-w-0 flex-1 text-sm font-medium text-slate-500 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) navigate('/folders');
                  }}
                  className="hover:text-primary transition-colors cursor-pointer shrink-0 py-1"
                >
                  Folders
                </button>
                {displayedBreadcrumbs.map((crumb, idx) => {
                  const isLast = idx === displayedBreadcrumbs.length - 1;
                  return (
                    <React.Fragment key={crumb.id}>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {isLast ? (
                        <span className="font-bold text-primary truncate">
                          {crumb.name}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            if (!tourDemo.isActive) navigate(`/folders/${crumb.id}`);
                          }}
                          className="hover:text-primary transition-colors truncate max-w-28 sm:max-w-44 cursor-pointer py-1"
                        >
                          {crumb.name}
                        </button>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            {displayedCurrentFolder && (
              <div className="flex items-center gap-2 shrink-0">
                <TourTriggerButton
                  tourId="folders-contents"
                  capsuleAlign="left"
                  ariaLabel="Open Folders guided tours"
                  onClick={() => {
                    if (!tourDemo.isActive) setIsTourHubOpen(true);
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setEditingFolder(displayedCurrentFolder);
                    setIsFolderFormOpen(true);
                  }}
                  aria-label="Edit Folder"
                  title="Edit Folder"
                  className="inline-flex items-center justify-center gap-2 min-h-11 min-w-11 sm:min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-primary text-sm font-semibold hover:bg-slate-50 active:scale-95 transition-all shrink-0 cursor-pointer"
                >
                  <Pencil className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteFolder(displayedCurrentFolder)}
                  aria-label="Delete Folder"
                  title="Delete Folder"
                  className="inline-flex items-center justify-center gap-2 min-h-11 min-w-11 sm:min-w-0 px-3 py-2 rounded-xl border border-slate-200 bg-white text-rose-600 text-sm font-semibold hover:bg-rose-50 hover:border-rose-200 active:scale-95 transition-all shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Delete</span>
                </button>
              </div>
            )}
          </div>

          <div className={`grid gap-2 ${displayedBreadcrumbs.length < 2 ? 'grid-cols-2 sm:flex sm:items-center sm:justify-end' : 'grid-cols-1 sm:flex sm:items-center sm:justify-end'}`}>
            {displayedBreadcrumbs.length < 2 && (
              <button
                type="button"
                onClick={() => {
                  if (tourDemo.isActive) return;
                  setEditingFolder(null);
                  setIsFolderFormOpen(true);
                }}
                className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-sm font-bold shadow-sm active:scale-95 transition-all cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>New Subfolder</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!tourDemo.isActive) setIsPickerOpen(true);
              }}
              className="inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold shadow-sm active:scale-95 transition-all cursor-pointer whitespace-nowrap"
            >
              <FolderPlus className="w-4 h-4 shrink-0" />
              <span>Add Collections</span>
            </button>
          </div>
        </div>
      )}

      {/* SEARCH & ACTION BAR */}
      <div
        data-tour="folders-search-bar"
        className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between shrink-0 mb-4"
      >
        <SmartSearchBox
          value={displayedLocalSearch}
          onChange={(val) => {
            if (!tourDemo.isActive) setLocalSearch(val);
          }}
          onSearch={() => {
            if (!tourDemo.isActive) handleSearchTrigger();
          }}
          placeholder={
            effectiveFolderId
              ? 'Search collections inside this folder...'
              : 'Search folder name or description...'
          }
        />

        {(displayedFolders.length > 0 || !effectiveFolderId) && (
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end shrink-0">
            <div className="flex-1 min-w-0 sm:flex-none sm:w-52">
              <CompactDropdown
                options={FOLDER_SORT_OPTIONS}
                value={folderSortPresetValue}
                onChange={(val) => {
                  if (!tourDemo.isActive) handleFolderSortPresetChange(val);
                }}
                placeholder="Sort folders..."
              />
            </div>

            {!effectiveFolderId && (
              <div
                data-tour="folders-view-toggle"
                className="flex items-center gap-1 p-1 min-h-11 bg-slate-100 rounded-xl shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setViewMode('grid');
                  }}
                  className={`min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    displayedViewMode === 'grid'
                      ? 'bg-white text-primary shadow-sm'
                      : 'text-slate-500 hover:text-primary'
                  }`}
                  aria-label="Grid view"
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span>Grid</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!tourDemo.isActive) setViewMode('list');
                  }}
                  className={`min-h-9 px-3 py-1.5 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    displayedViewMode === 'list'
                      ? 'bg-white text-primary shadow-sm'
                      : 'text-slate-500 hover:text-primary'
                  }`}
                  aria-label="List view"
                >
                  <List className="w-4 h-4" />
                  <span>List</span>
                </button>
              </div>
            )}

            {!effectiveFolderId && (
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
                <TourTriggerButton
                  tourId="folders-workspace"
                  capsuleAlign="left"
                  ariaLabel="Open Folders guided tours"
                  onClick={() => {
                    if (!tourDemo.isActive) setIsTourHubOpen(true);
                  }}
                />
                <button
                  type="button"
                  data-tour="folders-new-btn"
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setEditingFolder(null);
                    setIsFolderFormOpen(true);
                  }}
                  className="flex-1 sm:flex-initial min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl text-sm font-bold shadow-sm active:scale-95 transition-all inline-flex items-center justify-center gap-2 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>New Folder</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* FOLDERS SECTION (Root folders or Subfolders inside current folder) */}
      {(displayedFolders.length > 0 || !effectiveFolderId) && (
        <div
          data-tour={effectiveFolderId ? 'folders-subfolders-section' : 'folders-collection-area'}
          className="mb-6"
        >
          {effectiveFolderId && displayedFolders.length > 0 && (
            <p className="text-sm font-bold text-slate-600 mb-3">Subfolders</p>
          )}

          {displayedFoldersLoading ? (
            <CardGridSkeleton count={effectiveFolderId ? 3 : 6} />
          ) : displayedFolders.length === 0 ? (
            !effectiveFolderId && (
              <div className="py-20 text-center flex flex-col items-center justify-center space-y-3 bg-white border border-slate-100 rounded-3xl shadow-sm">
                <div className="p-4 bg-slate-50 rounded-full text-slate-300">
                  <Folder className="w-8 h-8" />
                </div>
                <div>
                  <p className="text-base font-bold text-slate-700">
                    {displayedAppliedSearch ? 'No Matching Folders Found' : 'No Folders Yet'}
                  </p>
                  <p className="text-sm text-slate-500 mt-1 px-4">
                    {displayedAppliedSearch
                      ? 'Try adjusting your search keywords or clearing filters.'
                      : 'Group related articles (e.g. "Course Materials A") into clean folders without duplicating files.'}
                  </p>
                </div>
                {!displayedAppliedSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      if (tourDemo.isActive) return;
                      setEditingFolder(null);
                      setIsFolderFormOpen(true);
                    }}
                    className={UI_TOKENS.button.primary}
                  >
                    <Plus className="w-4 h-4" />
                    <span>Create First Folder</span>
                  </button>
                )}
              </div>
            )
          ) : displayedViewMode === 'grid' || effectiveFolderId ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 lg:gap-4">
                {displayedFolders.map((folder, folderIdx) => {
                  const folderColor = folder.color || '#004A74';
                  return (
                    <div
                      key={folder.id}
                      onClick={() => {
                        if (!tourDemo.isActive) navigate(`/folders/${folder.id}`);
                      }}
                      className="group relative bg-white border border-slate-200/80 rounded-2xl p-3.5 sm:p-4 shadow-sm hover:shadow-md hover:border-primary/40 active:border-primary/40 transition-all cursor-pointer flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                          <div
                            className="p-2 sm:p-2.5 rounded-xl bg-slate-50 shrink-0"
                            style={{ color: folderColor }}
                          >
                            <Folder className="w-5 h-5" fill={folderColor} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <h3 className="text-base font-bold text-primary truncate group-hover:underline">
                                {folder.name}
                              </h3>
                              {folder.isPinned && (
                                <Pin className="w-4 h-4 text-amber-500 shrink-0" />
                              )}
                            </div>
                            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                              {folder.itemCount || 0} item(s)
                              {(folder.subfolderCount || 0) > 0
                                ? ` · ${folder.subfolderCount} folder(s)`
                                : ''}
                            </p>
                          </div>
                        </div>

                        <div
                          className="relative shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (tourDemo.isActive) return;
                              setOpenFolderMenuId((prev) =>
                                prev === folder.id ? null : folder.id
                              );
                            }}
                            className="min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-primary hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
                            aria-label="Folder options"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {displayedOpenFolderMenuId === folder.id && (
                            <div
                              data-tour={folderIdx === 0 ? 'folders-card-menu' : undefined}
                              className="absolute right-0 mt-1 w-48 bg-white rounded-2xl shadow-xl border border-slate-100 p-1.5 z-40"
                            >
                              <button
                                type="button"
                                onClick={() => void handleTogglePinFolder(folder)}
                                className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 rounded-xl text-left cursor-pointer"
                              >
                                <Pin className="w-4 h-4 text-amber-500 shrink-0" />
                                <span>{folder.isPinned ? 'Unpin Folder' : 'Pin Folder'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (tourDemo.isActive) return;
                                  setOpenFolderMenuId(null);
                                  setEditingFolder(folder);
                                  setIsFolderFormOpen(true);
                                }}
                                className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 rounded-xl text-left cursor-pointer"
                              >
                                <Pencil className="w-4 h-4 text-primary shrink-0" />
                                <span>Rename / Edit</span>
                              </button>
                              <div className="h-px bg-slate-100 my-1" />
                              <button
                                type="button"
                                onClick={() => void handleDeleteFolder(folder)}
                                className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 text-sm font-semibold text-rose-600 hover:bg-rose-50 rounded-xl text-left cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4 shrink-0" />
                                <span>Delete Folder</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {folder.description && (
                        <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                          {folder.description}
                        </p>
                      )}

                      <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-100">
                        <span className="truncate">
                          Edited {formatFolderDate(folder.updatedAt)} · Created {formatFolderDate(folder.createdAt)}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-primary transition-colors shrink-0 ml-1" />
                      </div>
                    </div>
                  );
                })}
              </div>

              {!tourDemo.isActive && (folderPage > 1 || foldersHasMore) && (
                <div className="mt-4 rounded-2xl overflow-hidden border border-slate-200 bg-white">
                  <StandardTableFooter
                    hasMore={foldersHasMore}
                    itemCount={displayedFolders.length}
                    currentPage={folderPage}
                    itemsPerPage={itemsPerPage}
                    onPageChange={setFolderPage}
                  />
                </div>
              )}
            </>
          ) : (
            <StandardTableContainer>
              <StandardTableWrapper>
                <thead>
                  <tr>
                    <StandardTh
                      width="20rem"
                      onClick={() => handleFolderColumnSort('name')}
                      isActiveSort={folderSortKey === 'name'}
                    >
                      Folder Name {getFolderSortIcon('name')}
                    </StandardTh>
                    <StandardTh>Description</StandardTh>
                    <StandardTh width="8rem" align="center">Collections</StandardTh>
                    <StandardTh
                      width="9rem"
                      align="center"
                      onClick={() => handleFolderColumnSort('updated_at')}
                      isActiveSort={folderSortKey === 'updated_at'}
                    >
                      Last Edited {getFolderSortIcon('updated_at')}
                    </StandardTh>
                    <StandardTh
                      width="9rem"
                      align="center"
                      onClick={() => handleFolderColumnSort('created_at')}
                      isActiveSort={folderSortKey === 'created_at'}
                    >
                      Created {getFolderSortIcon('created_at')}
                    </StandardTh>
                    <StandardTh width="7rem" align="right">Actions</StandardTh>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {displayedFolders.map((folder) => (
                    <StandardTr
                      key={folder.id}
                      onClick={() => {
                        if (!tourDemo.isActive) navigate(`/folders/${folder.id}`);
                      }}
                      className="cursor-pointer"
                    >
                      <StandardTd isActiveSort={folderSortKey === 'name'}>
                        <div className="flex items-center gap-2.5">
                          <Folder
                            className="w-4 h-4 shrink-0"
                            style={{ color: folder.color || '#004A74' }}
                            fill={folder.color || '#004A74'}
                          />
                          <span className="font-bold text-primary truncate">{folder.name}</span>
                          {folder.isPinned && (
                            <Pin className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                        </div>
                      </StandardTd>
                      <StandardTd>
                        <span className="text-xs text-slate-500 line-clamp-1">
                          {folder.description || '-'}
                        </span>
                      </StandardTd>
                      <StandardTd className="text-center tabular-nums">
                        {folder.itemCount || 0}
                      </StandardTd>
                      <StandardTd
                        isActiveSort={folderSortKey === 'updated_at'}
                        className="text-center text-slate-500 whitespace-nowrap"
                      >
                        {formatFolderDate(folder.updatedAt)}
                      </StandardTd>
                      <StandardTd
                        isActiveSort={folderSortKey === 'created_at'}
                        className="text-center text-slate-400 whitespace-nowrap"
                      >
                        {formatFolderDate(folder.createdAt)}
                      </StandardTd>
                      <StandardTd onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void handleTogglePinFolder(folder)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-amber-500 hover:bg-slate-100 cursor-pointer"
                            title={folder.isPinned ? 'Unpin' : 'Pin'}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (tourDemo.isActive) return;
                              setEditingFolder(folder);
                              setIsFolderFormOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-primary hover:bg-slate-100 cursor-pointer"
                            title="Edit Folder"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteFolder(folder)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete Folder"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </StandardTd>
                    </StandardTr>
                  ))}
                </tbody>
              </StandardTableWrapper>
              {!tourDemo.isActive && (
                <StandardTableFooter
                  hasMore={foldersHasMore}
                  itemCount={displayedFolders.length}
                  currentPage={folderPage}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setFolderPage}
                />
              )}
            </StandardTableContainer>
          )}
        </div>
      )}

      {/* FOLDER ITEMS SECTION (Identical UI/UX to LibraryMain) */}
      {effectiveFolderId && (
        <div className="flex-1 flex flex-col">
          <div
            data-tour="folders-items-filters"
            className="flex items-center justify-between gap-2 shrink-0 relative z-30 mb-4"
          >
            <div className="flex flex-nowrap items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {filters.map((filter) => (
                <StandardFilterButton
                  key={filter}
                  isActive={displayedActiveFilter === filter}
                  onClick={() => {
                    if (tourDemo.isActive) return;
                    setActiveFilter(filter);
                    setCurrentPage(1);
                  }}
                >
                  {filter}
                </StandardFilterButton>
              ))}
            </div>
            <div className="hidden lg:flex items-center gap-2 shrink-0 ml-auto pb-1">
              <StandardFilterButton
                isActive={displayedOnlyFavorite}
                onClick={() => {
                  if (tourDemo.isActive) return;
                  setOnlyFavorite((prev) => !prev);
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5"
                title="Filter Favorites"
              >
                {displayedOnlyFavorite ? (
                  <StarSolid className="w-3.5 h-3.5 text-secondary shrink-0" />
                ) : (
                  <StarIcon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Favorite</span>
              </StandardFilterButton>
              <StandardFilterButton
                isActive={displayedOnlyBookmarked}
                onClick={() => {
                  if (tourDemo.isActive) return;
                  setOnlyBookmarked((prev) => !prev);
                  setCurrentPage(1);
                }}
                className="inline-flex items-center gap-1.5"
                title="Filter Bookmarks"
              >
                {displayedOnlyBookmarked ? (
                  <BookmarkSolid className="w-3.5 h-3.5 text-secondary shrink-0" />
                ) : (
                  <BookmarkIcon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>Bookmark</span>
              </StandardFilterButton>
            </div>
          </div>

          <div className="lg:hidden flex items-center justify-between sm:justify-start gap-2.5 sm:gap-3 px-0.5 py-1 shrink-0 mb-4 relative z-30">
            <div className="relative shrink-0" ref={sortMenuRef}>
              <button
                type="button"
                onClick={() => setShowSortMenu(!showSortMenu)}
                className={`min-h-11 flex items-center gap-2 px-3 py-2 rounded-xl border transition-all active:scale-95 cursor-pointer ${
                  showSortMenu
                    ? 'bg-primary border-primary text-white shadow-md'
                    : 'bg-white border-gray-100 text-primary shadow-sm'
                }`}
              >
                <AdjustmentsHorizontalIcon className="w-4 h-4 stroke-2" />
                <span className="text-sm font-semibold">Sort</span>
              </button>
              {showSortMenu && (
                <div
                  ref={sortDropdownMenuRef}
                  className={`absolute ${sortMenuPosition.horizontalClass} ${sortMenuPosition.verticalClass} w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 z-40 p-2 ${UI_TOKENS.dropdown.scrollFit}`}
                >
                  <p className="text-xs font-bold text-slate-500 px-3 py-2 border-b border-gray-50 mb-1">
                    Sort By
                  </p>
                  {['title', 'authors', 'publisher', 'year', 'category', 'topic', 'subTopic', 'createdAt'].map(
                    (k) => (
                      <button
                        type="button"
                        key={k}
                        onClick={() => {
                          handleSort(k as keyof LibraryItem);
                          setShowSortMenu(false);
                        }}
                        className={`w-full min-h-11 text-left px-3 py-2 rounded-xl text-sm font-semibold transition-all flex items-center justify-between cursor-pointer ${
                          sortConfig.key === k
                            ? 'bg-primary/10 text-primary'
                            : 'text-slate-600 hover:bg-gray-50'
                        }`}
                      >
                        <span className="capitalize">{k}</span>
                        {sortConfig.key === k &&
                          (sortConfig.direction === 'asc' ? (
                            <ChevronUpIcon className="w-3.5 h-3.5 stroke-2" />
                          ) : (
                            <ChevronDownIcon className="w-3.5 h-3.5 stroke-2" />
                          ))}
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
            <div className="w-px h-4 bg-gray-200 shrink-0" />
            <button
              type="button"
              onClick={toggleSelectAllItems}
              className={`min-h-11 px-2.5 text-sm font-semibold transition-all active:scale-95 shrink-0 cursor-pointer ${
                selectedItemIds.length === folderItems.length && folderItems.length > 0
                  ? 'text-red-500'
                  : 'text-primary'
              }`}
            >
              {selectedItemIds.length === folderItems.length && folderItems.length > 0
                ? 'Deselect All'
                : 'Select All'}
            </button>
            <div className="w-px h-4 bg-gray-200 shrink-0" />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setOnlyFavorite((prev) => !prev);
                  setCurrentPage(1);
                }}
                title="Filter Favorites"
                aria-label="Filter Favorites"
                className={`min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl border transition-all active:scale-95 cursor-pointer ${
                  onlyFavorite
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-gray-100 text-slate-600'
                }`}
              >
                {onlyFavorite ? (
                  <StarSolid className="w-4 h-4 text-secondary" />
                ) : (
                  <StarIcon className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setOnlyBookmarked((prev) => !prev);
                  setCurrentPage(1);
                }}
                title="Filter Bookmarks"
                aria-label="Filter Bookmarks"
                className={`min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl border transition-all active:scale-95 cursor-pointer ${
                  onlyBookmarked
                    ? 'bg-primary border-primary text-white'
                    : 'bg-white border-gray-100 text-slate-600'
                }`}
              >
                {onlyBookmarked ? (
                  <BookmarkSolid className="w-4 h-4 text-secondary" />
                ) : (
                  <BookmarkIcon className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          <StandardQuickAccessBar
            data-tour="folders-quick-access"
            isVisible={displayedSelectedItemIds.length > 0}
            selectedCount={displayedSelectedItemIds.length}
            className={tourDemo.isActive ? 'xeenaps-tour-popover pointer-events-none' : ''}
          >
            <StandardQuickActionButton
              variant="danger"
              title="Remove from Folder"
              onClick={handleRemoveSelectedFromFolder}
            >
              <FolderMinus className="w-5 h-5" />
            </StandardQuickActionButton>
            <StandardQuickActionButton
              variant="primary"
              title="Copy to Another Folder"
              onClick={() => {
                if (!tourDemo.isActive) setIsCopyToFolderOpen(true);
              }}
            >
              <FolderPlusIcon className="w-5 h-5" />
            </StandardQuickActionButton>
            <StandardQuickActionButton
              variant="primary"
              title={
                anyUnbookmarked
                  ? 'Bookmark selected items'
                  : 'Remove bookmark from selected items'
              }
              onClick={() => void handleBatchAction('isBookmarked')}
            >
              {anyUnbookmarked ? (
                <BookmarkIcon className="w-5 h-5" />
              ) : (
                <BookmarkSolid className="w-5 h-5 text-secondary" />
              )}
            </StandardQuickActionButton>
            <StandardQuickActionButton
              variant="warning"
              title={
                anyUnfavorited
                  ? 'Favorite selected items'
                  : 'Remove favorite from selected items'
              }
              onClick={() => void handleBatchAction('isFavorite')}
            >
              {anyUnfavorited ? (
                <StarIcon className="w-5 h-5" />
              ) : (
                <StarSolid className="w-5 h-5 text-secondary" />
              )}
            </StandardQuickActionButton>
          </StandardQuickAccessBar>

          {/* Desktop Table View (Matches LibraryMain) */}
          <div className="hidden lg:block mt-4">
            <StandardTableContainer>
              <StandardTableWrapper>
                <thead>
                  <tr>
                    <th className="sticky left-0 z-30 px-2 py-3.5 w-12 bg-slate-50 border-b border-slate-200 border-r border-slate-200/70 shadow-sm text-center">
                      <div className="flex items-center justify-center">
                        <StandardCheckbox
                          onChange={toggleSelectAllItems}
                          checked={
                            displayedFolderItems.length > 0 &&
                            displayedSelectedItemIds.length === displayedFolderItems.length
                          }
                        />
                      </div>
                    </th>
                    {tableColumns.map((col) => (
                      <StandardTh
                        key={col.key}
                        onClick={() => {
                          if (!tourDemo.isActive) handleSort(col.key);
                        }}
                        isActiveSort={displayedSortConfig.key === col.key}
                        width={col.width}
                        align="center"
                        className={`px-2 py-3.5 text-center ${
                          col.key === 'title'
                            ? 'sticky left-12 z-20 border-r border-gray-100/50 shadow-sm'
                            : ''
                        }`}
                      >
                        {col.label} {getSortIcon(col.key)}
                      </StandardTh>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {displayedItemsLoading ? (
                    <TableSkeletonRows count={8} />
                  ) : displayedFolderItems.length === 0 ? (
                    <tr key="empty">
                      <td
                        colSpan={tableColumns.length + 1}
                        className="px-6 py-24 text-center"
                      >
                        <div className="flex flex-col items-center justify-center space-y-2">
                          <div className="p-4 bg-gray-50 rounded-full">
                            <PlusIcon className="w-8 h-8 text-gray-300" />
                          </div>
                          <p className="text-base font-bold text-slate-600">
                            No Collection Found
                          </p>
                          {!displayedAppliedSearch &&
                            displayedActiveFilter === 'All' &&
                            !displayedOnlyFavorite &&
                            !displayedOnlyBookmarked && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!tourDemo.isActive) setIsPickerOpen(true);
                                }}
                                className={`${UI_TOKENS.button.primary} mt-2`}
                              >
                                <FolderPlus className="w-4 h-4" />
                                <span>Add Collections</span>
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    displayedFolderItems.map((item, idx) => (
                      <StandardTr
                        key={item.id}
                        data-tour={!isMobile && idx === 0 ? 'folders-first-collection' : undefined}
                        className="cursor-pointer"
                        onClick={() => {
                          if (!tourDemo.isActive) setSelectedLibraryItem(item);
                        }}
                      >
                        <td
                          className="px-2 py-3 sticky left-0 z-20 border-r border-gray-100/50 bg-white group-hover:bg-sky-50 shadow-sm text-center"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-center">
                            <StandardCheckbox
                              checked={displayedSelectedItemIds.includes(item.id)}
                              onChange={() => toggleSelectItem(item.id)}
                            />
                          </div>
                        </td>

                        <StandardTd
                          isActiveSort={displayedSortConfig.key === 'title'}
                          className="px-2.5 py-3 sticky left-12 z-20 border-r border-gray-100/50 bg-white group-hover:bg-sky-50 shadow-sm"
                        >
                          <ElegantTooltip text={item.title}>
                            <div className="flex items-start gap-1.5 group/title w-full">
                              <div className="flex-1 min-w-0">
                                <div className="line-clamp-2 break-words">
                                  <span className="inline-flex items-center gap-1 mr-1 align-middle shrink-0">
                                    {item.isBookmarked && (
                                      <BookmarkSolid className="w-3.5 h-3.5 text-primary" />
                                    )}
                                    {item.isFavorite && (
                                      <StarSolid className="w-3.5 h-3.5 text-secondary" />
                                    )}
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

                        <StandardTd isActiveSort={displayedSortConfig.key === 'authors'} className="px-2 py-3 text-center">
                          <ElegantTooltip text={item.authors?.join(', ') || ''}>
                            <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2 break-words">
                              {item.authors?.join(', ') || '-'}
                            </div>
                          </ElegantTooltip>
                        </StandardTd>

                        <StandardTd isActiveSort={displayedSortConfig.key === 'publisher'} className="px-2 py-3 text-center">
                          <ElegantTooltip text={item.publisher}>
                            <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2 break-words">
                              {item.publisher || '-'}
                            </div>
                          </ElegantTooltip>
                        </StandardTd>

                        <StandardTd isActiveSort={displayedSortConfig.key === 'year'} className="px-2 py-3 text-xs text-gray-600 font-mono font-normal text-center">
                          <div className="line-clamp-2 break-words">
                            {item.year || '-'}
                          </div>
                        </StandardTd>

                        <StandardTd isActiveSort={displayedSortConfig.key === 'category'} className="px-2 py-3 text-xs text-gray-600 font-normal text-center">
                          <ElegantTooltip text={item.category || '-'}>
                            <div className="line-clamp-2 break-words">
                              {item.category || '-'}
                            </div>
                          </ElegantTooltip>
                        </StandardTd>

                        <StandardTd isActiveSort={displayedSortConfig.key === 'topic'} className="px-2 py-3 text-center">
                          <ElegantTooltip text={item.topic || 'undefined'}>
                            <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2 break-words">
                              {item.topic || 'undefined'}
                            </div>
                          </ElegantTooltip>
                        </StandardTd>

                        <StandardTd isActiveSort={displayedSortConfig.key === 'subTopic'} className="px-2 py-3 text-center">
                          <ElegantTooltip text={item.subTopic || 'undefined'}>
                            <div className="text-xs text-gray-600 font-normal text-center w-full line-clamp-2 break-words">
                              {item.subTopic || 'undefined'}
                            </div>
                          </ElegantTooltip>
                        </StandardTd>

                        <StandardTd isActiveSort={displayedSortConfig.key === 'createdAt'} className="px-2 py-3 text-center">
                          <div className="text-xs text-gray-600 font-normal text-center whitespace-nowrap line-clamp-2 break-words">
                            {formatDateTime(item.createdAt)}
                          </div>
                        </StandardTd>
                      </StandardTr>
                    ))
                  )}
                </tbody>
              </StandardTableWrapper>
              {!tourDemo.isActive && (
                <StandardTableFooter
                  hasMore={hasMore}
                  itemCount={displayedFolderItems.length}
                  currentPage={currentPage}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                />
              )}
            </StandardTableContainer>
          </div>

          {/* Mobile & Tablet Card View (Matches LibraryMain) */}
          <div className="lg:hidden mt-4">
            {displayedItemsLoading ? (
              <CardGridSkeleton count={8} />
            ) : displayedFolderItems.length === 0 ? (
              <div className="py-20 text-center flex flex-col items-center justify-center space-y-3 bg-white border border-gray-100 rounded-3xl shadow-sm mx-1">
                <div className="p-4 bg-gray-50 rounded-full">
                  <PlusIcon className="w-8 h-8 text-gray-300" />
                </div>
                <p className="text-base font-bold text-slate-600">
                  No Collection Found
                </p>
                {!displayedAppliedSearch &&
                  displayedActiveFilter === 'All' &&
                  !displayedOnlyFavorite &&
                  !displayedOnlyBookmarked && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!tourDemo.isActive) setIsPickerOpen(true);
                      }}
                      className={UI_TOKENS.button.primary}
                    >
                      <FolderPlus className="w-4 h-4" />
                      <span>Add Collections</span>
                    </button>
                  )}
              </div>
            ) : (
              <StandardGridContainer>
                {displayedFolderItems.map((item, idx) => (
                  <StandardItemCard
                    key={item.id}
                    data-tour={isMobile && idx === 0 ? 'folders-first-collection' : undefined}
                    isSelected={displayedSelectedItemIds.includes(item.id)}
                    onClick={() => {
                      if (!tourDemo.isActive) setSelectedLibraryItem(item);
                    }}
                  >
                    <div className="absolute top-4 right-4 flex gap-1.5 z-10">
                      {item.isBookmarked && (
                        <BookmarkSolid className="w-4 h-4 text-primary drop-shadow-sm" />
                      )}
                      {item.isFavorite && (
                        <StarSolid className="w-4 h-4 text-secondary drop-shadow-sm" />
                      )}
                    </div>
                    <div
                      className="flex items-center gap-2.5 mb-2 pr-12"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSelectItem(item.id)}
                        aria-label={`Select ${item.title}`}
                        className="min-h-11 min-w-11 -ml-2 inline-flex items-center justify-center cursor-pointer"
                      >
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                            displayedSelectedItemIds.includes(item.id)
                              ? 'bg-primary border-primary text-white'
                              : 'bg-white border-primary shadow-sm'
                          }`}
                        >
                          {displayedSelectedItemIds.includes(item.id) && (
                            <CheckIcon className="w-3 h-3 stroke-2" />
                          )}
                        </span>
                      </button>
                      <span className="text-xs font-semibold bg-primary text-white px-2.5 py-0.5 rounded-full line-clamp-1">
                        {item.category || 'General'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-primary opacity-90 line-clamp-2 break-words">
                        {item.topic || 'Unspecified Topic'}
                      </span>
                    </div>
                    <div className="mb-2">
                      <span className="text-xs font-medium text-slate-400 line-clamp-2 break-words">
                        {item.subTopic || 'General'}
                      </span>
                    </div>
                    <div className="flex items-start gap-2 mb-3">
                      <div className="flex-1 min-w-0">
                        <h3 className="text-base font-bold text-primary leading-snug line-clamp-2 break-words">
                          {item.title}
                        </h3>
                      </div>
                    </div>
                    <p className="text-sm font-medium text-slate-600 italic mb-1 line-clamp-2 break-words">
                      {item.authors?.join(', ') || 'Unknown Author'}
                    </p>
                    <p className="text-xs text-slate-400 mb-4 line-clamp-2 break-words">
                      {item.publisher || '-'}
                    </p>
                    <div className="h-px bg-gray-100 mb-3" />
                    <div className="flex items-center justify-between text-slate-500">
                      <span className="text-xs font-mono font-bold text-primary">
                        {item.year || '-'}
                      </span>
                      <span className="text-xs font-medium">
                        {formatDateTime(item.createdAt)}
                      </span>
                    </div>
                  </StandardItemCard>
                ))}
              </StandardGridContainer>
            )}
            {!tourDemo.isActive && (currentPage > 1 || hasMore) && (
              <div className="pt-8">
                <StandardTableFooter
                  hasMore={hasMore}
                  itemCount={displayedFolderItems.length}
                  currentPage={currentPage}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FoldersMain;
