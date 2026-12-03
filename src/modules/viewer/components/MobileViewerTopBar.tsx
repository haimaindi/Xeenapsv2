import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  MoreVertical,
  Search,
  X,
} from 'lucide-react';

export interface MobileViewerMenuAction {
  id: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  icon?: React.ReactNode;
}

interface MobileViewerTopBarProps {
  title: string;
  fileTypeLabel: string;
  readerModeNotice: string;
  onClose: () => void;
  isSearchOpen: boolean;
  onToggleSearch: () => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  onSearchKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  searchStatusText: string;
  searchMatchesCount: number;
  isSearching?: boolean;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onCloseSearch: () => void;
  searchPlaceholder: string;
  downloadActions: MobileViewerMenuAction[];
}

export const MobileViewerTopBar: React.FC<MobileViewerTopBarProps> = ({
  title,
  fileTypeLabel,
  readerModeNotice,
  onClose,
  isSearchOpen,
  onToggleSearch,
  searchInputRef,
  searchQuery,
  onSearchQueryChange,
  onSearchKeyDown,
  searchStatusText,
  searchMatchesCount,
  isSearching = false,
  onPrevMatch,
  onNextMatch,
  onCloseSearch,
  searchPlaceholder,
  downloadActions,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [menuOpen]);

  return (
    <header className="bg-neutral-900 border-b border-neutral-800 shrink-0 z-30">
      <div className="h-12 flex items-center justify-between gap-2 px-2.5">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 text-neutral-100 text-xs font-semibold shrink-0 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
          <span>Close</span>
        </button>

        <div className="min-w-0 flex-1 text-center px-1">
          <p className="text-xs font-bold text-neutral-100 truncate" title={title}>
            {title}
          </p>
          <p className="text-xs font-medium text-neutral-400 truncate">
            {fileTypeLabel} · Reader Mode
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0" ref={menuContainerRef}>
          <button
            type="button"
            onClick={onToggleSearch}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
              isSearchOpen
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>Find</span>
          </button>

          <div className="relative">
            <button
              type="button"
              data-tour="library-viewer-export-trigger"
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`relative inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                menuOpen
                  ? 'bg-blue-600 text-white border-blue-500'
                  : 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
              }`}
            >
              <MoreVertical className="w-3.5 h-3.5 shrink-0" />
              <span>Menu</span>
            </button>

            {menuOpen && (
              <div className="fixed right-2.5 top-14 w-72 max-w-xs rounded-2xl bg-neutral-900 border border-neutral-700 shadow-2xl p-3 space-y-3 z-50">
                <div className="rounded-xl bg-neutral-800 border border-neutral-700 px-3 py-2.5">
                  <p className="text-sm font-bold text-neutral-100">Mobile Reader Mode</p>
                  <p className="text-xs text-neutral-300 leading-relaxed mt-1">
                    {readerModeNotice}
                  </p>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-neutral-800">
                  <p className="text-xs font-bold text-neutral-400 px-1">
                    Download &amp; Export
                  </p>
                  <div className="space-y-1">
                    {downloadActions.map((action) => (
                      <button
                        key={action.id}
                        type="button"
                        disabled={action.disabled}
                        onClick={() => {
                          setMenuOpen(false);
                          action.onClick();
                        }}
                        className="w-full min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-left cursor-pointer"
                      >
                        {action.icon}
                        <span className="truncate">{action.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {isSearchOpen && (
        <div className="px-2.5 py-2 bg-neutral-900 border-t border-neutral-800 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                onKeyDown={onSearchKeyDown}
                className="w-full pl-9 pr-3 py-1.5 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-xs text-neutral-100 placeholder-neutral-400 focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="button"
              onClick={onCloseSearch}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-neutral-800 border border-neutral-700 text-neutral-200 text-xs font-semibold shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Done</span>
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-semibold text-neutral-400 truncate">
              {searchStatusText}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onPrevMatch}
                disabled={searchMatchesCount === 0 || isSearching}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 text-xs font-semibold text-neutral-200 cursor-pointer"
              >
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={onNextMatch}
                disabled={searchMatchesCount === 0 || isSearching}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-800 border border-neutral-700 hover:bg-neutral-700 disabled:opacity-40 text-xs font-semibold text-neutral-200 cursor-pointer"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Next</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default MobileViewerTopBar;
