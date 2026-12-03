import { useEffect, useMemo, useRef, useState } from 'react';
import { LibraryFolder, LibraryItem, LibraryType } from '@logic/types';
import { FolderSortDir, FolderSortKey } from '@logic/services/LibraryFolderService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { showXeenapsToast } from '@logic/utils';
import { DEMO_FOLDERS } from './libraryDemoFixtures';
import { DEMO_LIBRARY_ITEMS } from './useLibraryTourDemo';

export const FOLDER_TOUR_IDS = ['folders-workspace', 'folders-contents'];

const CONTENTS_STEP_IDS = new Set([
  'folders-inside-header',
  'folders-subfolders',
  'folders-picker-modal',
  'folders-items-filters',
  'folders-quick-access',
  'folders-open-collection',
]);

const BASE_DEMO_FOLDERS: LibraryFolder[] = [
  ...DEMO_FOLDERS.map((entry) => entry.folder),
  {
    id: 'demo-folder-2b',
    name: 'Attention Math & Optimization Drills',
    description: 'Practice problem sets and variance scaling derivations.',
    parentId: 'demo-folder-1',
    color: '#7C3AED',
    isPinned: false,
    itemCount: 2,
    subfolderCount: 0,
    createdAt: '2026-11-08T00:00:00.000Z',
    updatedAt: '2026-11-26T00:00:00.000Z',
  },
  {
    id: 'demo-folder-4',
    name: 'Research Ethics & IRB Governance',
    description: 'Protocols, checklists, and grant administration templates.',
    parentId: null,
    color: '#D97706',
    isPinned: false,
    itemCount: 3,
    subfolderCount: 0,
    createdAt: '2026-11-12T00:00:00.000Z',
    updatedAt: '2026-11-27T00:00:00.000Z',
  },
];

// Enrich subfolderCount on parent folder
const ENRICHED_DEMO_FOLDERS: LibraryFolder[] = BASE_DEMO_FOLDERS.map((f) => {
  if (f.id === 'demo-folder-1') {
    return { ...f, subfolderCount: 2, itemCount: 4 };
  }
  return f;
});

type SortConfig = { key: keyof LibraryItem | 'none'; direction: 'asc' | 'desc' | null };

export const useFolderTourDemo = () => {
  const { isActive: isTourOpen, activeTourId, activeStepId, stepVersion } = useGuidedTour();
  const isActive = Boolean(isTourOpen && activeTourId && FOLDER_TOUR_IDS.includes(activeTourId));

  const [demoFolders, setDemoFolders] = useState<LibraryFolder[]>(ENRICHED_DEMO_FOLDERS);
  const [demoItems, setDemoItems] = useState<LibraryItem[]>(() => DEMO_LIBRARY_ITEMS.slice(0, 4));
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [folderSortKey, setFolderSortKey] = useState<FolderSortKey>('updated_at');
  const [folderSortDir, setFolderSortDir] = useState<FolderSortDir>('desc');
  const [localSearch, setLocalSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState<'All' | LibraryType>('All');
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [sortConfig, setSortConfig] = useState<SortConfig>({ key: 'createdAt', direction: 'desc' });
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [isFolderFormOpen, setIsFolderFormOpen] = useState(false);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [openFolderMenuId, setOpenFolderMenuId] = useState<string | null>(null);
  const [demoFolderId, setDemoFolderId] = useState<string | null>(null);

  const runIdRef = useRef(0);

  // Synchronous step preparation before tooltip queries DOM selectors
  useEffect(() => {
    const handlePrepare = (e: Event) => {
      const customEvent = e as CustomEvent<{ stepId?: string }>;
      const nextStepId = customEvent.detail?.stepId;
      if (!nextStepId || !nextStepId.startsWith('folders-')) return;

      const isContents = CONTENTS_STEP_IDS.has(nextStepId);
      setDemoFolderId(isContents ? 'demo-folder-1' : null);
      setViewMode(nextStepId === 'folders-list-preview' ? 'list' : 'grid');
      setIsFolderFormOpen(nextStepId === 'folders-form-modal');
      setIsPickerOpen(nextStepId === 'folders-picker-modal');
      setOpenFolderMenuId(nextStepId === 'folders-card-menu' ? 'demo-folder-1' : null);
      setSelectedItemIds(
        nextStepId === 'folders-quick-access'
          ? [DEMO_LIBRARY_ITEMS[0].id, DEMO_LIBRARY_ITEMS[1].id]
          : []
      );
    };

    window.addEventListener('xeenaps-folder-tour-prepare', handlePrepare);
    return () => window.removeEventListener('xeenaps-folder-tour-prepare', handlePrepare);
  }, []);

  useEffect(() => {
    const runId = ++runIdRef.current;
    const isCancelled = () => runIdRef.current !== runId;

    const pause = (ms: number) =>
      new Promise<boolean>((resolve) => {
        window.setTimeout(() => resolve(!isCancelled()), ms);
      });

    const resetVisualState = () => {
      setDemoFolders(ENRICHED_DEMO_FOLDERS);
      setDemoItems(DEMO_LIBRARY_ITEMS.slice(0, 4));
      setFolderSortKey('updated_at');
      setFolderSortDir('desc');
      setLocalSearch('');
      setAppliedSearch('');
      setActiveFilter('All');
      setOnlyFavorite(false);
      setOnlyBookmarked(false);
      setSortConfig({ key: 'createdAt', direction: 'desc' });
    };

    if (!isActive || !activeStepId) {
      resetVisualState();
      setDemoFolderId(null);
      setViewMode('grid');
      setIsFolderFormOpen(false);
      setIsPickerOpen(false);
      setOpenFolderMenuId(null);
      setSelectedItemIds([]);
      return;
    }

    const isContents = CONTENTS_STEP_IDS.has(activeStepId);
    setDemoFolderId(isContents ? 'demo-folder-1' : null);
    setViewMode(activeStepId === 'folders-list-preview' ? 'list' : 'grid');
    setIsFolderFormOpen(activeStepId === 'folders-form-modal');
    setIsPickerOpen(activeStepId === 'folders-picker-modal');
    setOpenFolderMenuId(activeStepId === 'folders-card-menu' ? 'demo-folder-1' : null);
    setSelectedItemIds(
      activeStepId === 'folders-quick-access'
        ? [DEMO_LIBRARY_ITEMS[0].id, DEMO_LIBRARY_ITEMS[1].id]
        : []
    );

    const animateStep = async () => {
      resetVisualState();

      if (activeStepId === 'folders-search-sort') {
        if (!(await pause(300))) return;
        setLocalSearch('Deep');
        setAppliedSearch('Deep');
        if (!(await pause(650))) return;
        setLocalSearch('');
        setAppliedSearch('');
        setFolderSortKey('name');
        setFolderSortDir('asc');
        return;
      }

      if (activeStepId === 'folders-view-toggle') {
        if (!(await pause(450))) return;
        setViewMode('list');
        if (!(await pause(650))) return;
        setViewMode('grid');
        return;
      }

      if (activeStepId === 'folders-items-filters') {
        if (!(await pause(350))) return;
        setActiveFilter(LibraryType.LITERATURE);
        if (!(await pause(550))) return;
        setOnlyFavorite(true);
        if (!(await pause(550))) return;
        setActiveFilter('All');
        setOnlyFavorite(false);
        return;
      }

      if (activeStepId === 'folders-quick-access') {
        if (!(await pause(350))) return;
        showXeenapsToast(
          'info',
          'Demo preview: Bulk Remove, Copy, Bookmark & Favorite simulated safely.'
        );
      }
    };

    void animateStep();

    return () => {
      runIdRef.current += 1;
    };
  }, [isActive, activeStepId, stepVersion]);

  const currentFolder = useMemo(
    () => (demoFolderId ? demoFolders.find((f) => f.id === demoFolderId) || null : null),
    [demoFolderId, demoFolders]
  );

  const breadcrumbs = useMemo(() => (currentFolder ? [currentFolder] : []), [currentFolder]);

  const visibleFolders = useMemo(() => {
    if (!isActive) return [];
    const targetParent = demoFolderId || null;
    const q = appliedSearch.trim().toLowerCase();

    return demoFolders
      .filter((f) => (f.parentId || null) === targetParent)
      .filter((f) => {
        if (!q) return true;
        return [f.name, f.description || ''].join(' ').toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
        const valA =
          folderSortKey === 'name'
            ? a.name
            : folderSortKey === 'created_at'
            ? a.createdAt
            : a.updatedAt;
        const valB =
          folderSortKey === 'name'
            ? b.name
            : folderSortKey === 'created_at'
            ? b.createdAt
            : b.updatedAt;
        const cmp = String(valA || '').localeCompare(String(valB || ''));
        return folderSortDir === 'asc' ? cmp : -cmp;
      });
  }, [isActive, demoFolders, demoFolderId, appliedSearch, folderSortKey, folderSortDir]);

  const visibleFolderItems = useMemo(() => {
    if (!isActive || !demoFolderId) return [];
    const q = appliedSearch.trim().toLowerCase();
    return demoItems.filter((item) => {
      if (activeFilter !== 'All' && item.type !== activeFilter) return false;
      if (onlyFavorite && !item.isFavorite) return false;
      if (onlyBookmarked && !item.isBookmarked) return false;
      if (!q) return true;
      return [item.title, item.topic, ...(item.authors || [])].join(' ').toLowerCase().includes(q);
    });
  }, [isActive, demoFolderId, demoItems, appliedSearch, activeFilter, onlyFavorite, onlyBookmarked]);

  return {
    isActive,
    activeStepId,
    demoFolderId,
    currentFolder,
    breadcrumbs,
    folders: visibleFolders,
    folderItems: visibleFolderItems,
    memberIds: demoItems.map((i) => i.id),
    viewMode,
    folderSortKey,
    folderSortDir,
    localSearch,
    appliedSearch,
    activeFilter,
    onlyFavorite,
    onlyBookmarked,
    sortConfig,
    selectedItemIds,
    isFolderFormOpen,
    isPickerOpen,
    openFolderMenuId,
  };
};
