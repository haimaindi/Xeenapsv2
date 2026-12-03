import React from 'react';
import {
  BookOpen,
  FileText,
  FolderOpen,
  Pin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { LibraryItem } from '@logic/types';
import { CompactDropdown } from '@ui/components/common/FormDropdown';

export type NotebookFilterTab = 'all' | 'pinned' | 'linked' | 'standalone';

interface NotebookSidebarProps {
  isLibraryScoped: boolean;
  filterTab: NotebookFilterTab;
  onSelectTab: (tab: NotebookFilterTab) => void;
  searchInput: string;
  onSearchChange: (value: string) => void;
  sortOption: 'updated_desc' | 'created_desc' | 'label_asc';
  onSortChange: (value: 'updated_desc' | 'created_desc' | 'label_asc') => void;
  collectionFilterId: string;
  onCollectionFilterChange: (value: string) => void;
  libraryItems: LibraryItem[];
  totalCount: number;
  pinnedCount: number;
  onNewNote: () => void;
  isMobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
}

export const NotebookSidebar: React.FC<NotebookSidebarProps> = ({
  isLibraryScoped,
  filterTab,
  onSelectTab,
  searchInput,
  onSearchChange,
  sortOption,
  onSortChange,
  collectionFilterId,
  onCollectionFilterChange,
  libraryItems,
  totalCount,
  pinnedCount,
  onNewNote,
  isMobileDrawerOpen,
  onCloseMobileDrawer,
}) => {
  const [isMobileViewport, setIsMobileViewport] = React.useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  React.useEffect(() => {
    const handleResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const collectionDropdownOptions = React.useMemo(() => {
    const opts = [{ label: 'All Linked Libraries', value: '__ALL__' }];
    for (const lib of libraryItems) {
      if (lib?.id && lib?.title) {
        opts.push({ label: lib.title, value: lib.id });
      }
    }
    return opts;
  }, [libraryItems]);

  const sortDropdownOptions = React.useMemo(
    () => [
      { label: 'Recently Updated', value: 'updated_desc' },
      { label: 'Newest Created', value: 'created_desc' },
      { label: 'Title (A-Z)', value: 'label_asc' },
    ],
    []
  );

  const navItems: {
    id: NotebookFilterTab;
    label: string;
    icon: React.ReactNode;
    count?: number;
  }[] = isLibraryScoped
    ? [
        {
          id: 'all',
          label: 'All Collection Notes',
          icon: <FolderOpen className="w-3.5 h-3.5 shrink-0" />,
          count: filterTab === 'all' ? totalCount : undefined,
        },
        {
          id: 'pinned',
          label: 'Pinned',
          icon: <Pin className="w-3.5 h-3.5 shrink-0" />,
          count: pinnedCount > 0 ? pinnedCount : undefined,
        },
      ]
    : [
        {
          id: 'all',
          label: 'All Notes',
          icon: <FolderOpen className="w-3.5 h-3.5 shrink-0" />,
          count: filterTab === 'all' ? totalCount : undefined,
        },
        {
          id: 'pinned',
          label: 'Pinned',
          icon: <Pin className="w-3.5 h-3.5 shrink-0" />,
          count: pinnedCount > 0 ? pinnedCount : undefined,
        },
        {
          id: 'linked',
          label: 'Library Linked',
          icon: <BookOpen className="w-3.5 h-3.5 shrink-0" />,
        },
        {
          id: 'standalone',
          label: 'Standalone',
          icon: <FileText className="w-3.5 h-3.5 shrink-0" />,
        },
      ];

  const renderSidebarContent = (isVisibleInstance: boolean) => (
    <div className="flex flex-col h-full bg-slate-50 border-r border-slate-200">
      <div className="p-2.5 border-b border-slate-200 space-y-2 bg-white">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onCloseMobileDrawer();
              onNewNote();
            }}
            className="flex-1 min-h-11 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>New Note</span>
          </button>

          <button
            type="button"
            onClick={onCloseMobileDrawer}
            className="md:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-primary hover:bg-slate-100 transition-colors cursor-pointer"
            title="Close Panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search notes..."
            className="w-full min-h-11 pl-9 pr-9 py-2 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-colors"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 min-h-9 min-w-9 inline-flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
        <div
          data-tour={isVisibleInstance ? 'notebook-sidebar-nav' : undefined}
          className="space-y-1"
        >
          <div className="px-2 py-1 text-xs font-semibold text-slate-500">
            Views
          </div>
          {navItems.map((item) => {
            const isActive = filterTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  onCloseMobileDrawer();
                }}
                className={`w-full min-h-11 flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-white text-primary border border-slate-200 shadow-sm'
                    : 'text-slate-600 border border-transparent hover:bg-white/70 hover:text-primary'
                }`}
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className="text-xs font-mono text-slate-400 shrink-0">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div
          data-tour={isVisibleInstance ? 'notebook-library-scope' : undefined}
          className="space-y-4"
        >
          <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
            <div className="px-1 text-xs font-semibold text-slate-500">
              Sort By
            </div>
            <CompactDropdown
              options={sortDropdownOptions}
              value={sortOption}
              onChange={(val) =>
                onSortChange(val as 'updated_desc' | 'created_desc' | 'label_asc')
              }
              placeholder="Sort notes..."
            />
          </div>

          {!isLibraryScoped && filterTab !== 'standalone' && libraryItems.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-200/80">
              <div className="px-1 text-xs font-semibold text-slate-500">
                Library Scope
              </div>
              <CompactDropdown
                options={collectionDropdownOptions}
                value={collectionFilterId || '__ALL__'}
                onChange={(val) =>
                  onCollectionFilterChange(val === '__ALL__' ? '' : val)
                }
                placeholder="All Linked Libraries"
                showSearch={true}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside
        data-tour={!isMobileViewport ? 'library-notes-sidebar' : undefined}
        className="hidden md:flex md:w-56 lg:w-64 flex-col shrink-0 h-full overflow-hidden"
      >
        {renderSidebarContent(!isMobileViewport)}
      </aside>

      {isMobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex bg-slate-900/40 backdrop-blur-sm"
          onClick={onCloseMobileDrawer}
        >
          <div
            data-tour={isMobileViewport ? 'library-notes-sidebar' : undefined}
            className="w-72 max-w-full h-full bg-slate-50 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarContent(isMobileViewport)}
          </div>
        </div>
      )}
    </>
  );
};

export default NotebookSidebar;
