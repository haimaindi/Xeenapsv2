import React, { useMemo, useState } from 'react';
import { ConsultationSession, VerbatimEvidenceQuote } from '@logic/types';
import {
  PlusIcon,
  MagnifyingGlassIcon,
  StarIcon,
  PencilIcon,
  TrashIcon,
  CheckIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  StarIcon as StarSolidIcon,
  BookmarkIcon as BookmarkSolidIcon,
} from '@heroicons/react/24/solid';

interface ConsultationSidebarProps {
  sessions: ConsultationSession[];
  totalSessionsCount?: number;
  activeSessionId: string | null;
  isLoadingSessions: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onNewChat: () => void;
  onSelectSession: (session: ConsultationSession) => void;
  onRenameSession: (session: ConsultationSession, newTitle: string) => Promise<void>;
  onToggleFavorite: (session: ConsultationSession) => Promise<void>;
  onDeleteSession: (session: ConsultationSession) => Promise<void>;
  isMobileDrawerOpen: boolean;
  onCloseMobileDrawer: () => void;
  pinnedQuotes?: VerbatimEvidenceQuote[];
  onTogglePinQuote?: (quote: VerbatimEvidenceQuote) => void;
  onInspectPinnedQuote?: (quote: VerbatimEvidenceQuote) => void;
  onVerifyInPdf?: (quote: string, pageHint?: number, topic?: string) => void;
  canVerifyPdf?: boolean;
  activeTab?: 'history' | 'pinned';
  onTabChange?: (tab: 'history' | 'pinned') => void;
  /** When true, renders directly inside the mobile/tablet full-width panel container instead of aside/drawer */
  renderAsMobilePanel?: boolean;
  dataTour?: string;
}

export const ConsultationSidebar: React.FC<ConsultationSidebarProps> = ({
  sessions,
  totalSessionsCount,
  activeSessionId,
  isLoadingSessions,
  searchQuery,
  onSearchChange,
  onNewChat,
  onSelectSession,
  onRenameSession,
  onToggleFavorite,
  onDeleteSession,
  onCloseMobileDrawer,
  pinnedQuotes = [],
  onTogglePinQuote,
  onInspectPinnedQuote,
  activeTab,
  onTabChange,
  renderAsMobilePanel = false,
  dataTour,
}) => {
  const [localTab, setLocalTab] = useState<'history' | 'pinned'>('history');
  const currentTab = activeTab ?? localTab;

  const handleTabChange = (tab: 'history' | 'pinned') => {
    if (onTabChange) onTabChange(tab);
    setLocalTab(tab);
  };

  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editTitleValue, setEditTitleValue] = useState<string>('');

  const filteredPinnedQuotes = useMemo(() => {
    if (!searchQuery.trim()) return pinnedQuotes;
    const q = searchQuery.toLowerCase();
    return pinnedQuotes.filter(
      (pq) =>
        pq.quote.toLowerCase().includes(q) ||
        (typeof pq.pageNumber === 'number' && `page ${pq.pageNumber}`.includes(q))
    );
  }, [pinnedQuotes, searchQuery]);

  const handleStartRename = (e: React.MouseEvent, session: ConsultationSession) => {
    e.stopPropagation();
    setEditingSessionId(session.id);
    setEditTitleValue(session.title);
  };

  const handleCommitRename = async (
    e: React.MouseEvent | React.FormEvent,
    session: ConsultationSession
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const trimmed = editTitleValue.trim();
    if (trimmed && trimmed !== session.title) {
      await onRenameSession(session, trimmed);
    }
    setEditingSessionId(null);
  };

  const handleCancelRename = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingSessionId(null);
  };

  const panelBody = (
    <div
      className={`flex flex-col h-full bg-slate-50 ${
        renderAsMobilePanel ? 'w-full' : 'border-r border-slate-200'
      }`}
    >
      {/* Top Action + Search */}
      <div className="p-3 border-b border-slate-200 space-y-2.5 bg-white shrink-0">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobileDrawer();
            }}
            className="flex-1 min-h-11 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors shadow-sm cursor-pointer"
          >
            <PlusIcon className="w-4 h-4 shrink-0" />
            <span>New Consultation</span>
          </button>

          {renderAsMobilePanel && (
            <button
              type="button"
              onClick={onCloseMobileDrawer}
              className="min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-semibold transition-colors cursor-pointer shrink-0"
            >
              Back to Chat
            </button>
          )}
        </div>

        <div className="relative">
          <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={
              currentTab === 'history' ? 'Search chat history...' : 'Search pinned quotes...'
            }
            className="w-full min-h-11 pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-colors"
          />
        </div>
      </div>

      {/* Segmented Toggle Bar: Saved History & Pinned Quote */}
      <div className="p-2.5 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
          <button
            type="button"
            onClick={() => handleTabChange('history')}
            className={`flex-1 min-h-10 py-1.5 px-2 text-center text-xs font-semibold rounded-lg transition-all cursor-pointer truncate ${
              currentTab === 'history'
                ? 'bg-white text-primary shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Saved History ({totalSessionsCount ?? sessions.length})
          </button>
          <button
            type="button"
            onClick={() => handleTabChange('pinned')}
            className={`flex-1 min-h-10 py-1.5 px-2 text-center text-xs font-semibold rounded-lg transition-all cursor-pointer truncate ${
              currentTab === 'pinned'
                ? 'bg-white text-primary shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pinned Quote ({pinnedQuotes.length})
          </button>
        </div>
      </div>

      {/* Items List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
        {currentTab === 'history' ? (
          isLoadingSessions ? (
            <div className="py-8 text-center text-sm text-slate-400">
              Loading chat history...
            </div>
          ) : sessions.length === 0 ? (
            <div className="py-10 px-4 text-center">
              <p className="text-sm font-medium text-slate-500">
                {searchQuery ? 'No matching chat history' : 'No saved sessions yet'}
              </p>
            </div>
          ) : (
            sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const isEditing = editingSessionId === session.id;

              return (
                <div
                  key={session.id}
                  onClick={() => {
                    if (!isEditing) {
                      onSelectSession(session);
                      onCloseMobileDrawer();
                    }
                  }}
                  className={`group flex items-center justify-between gap-2 px-3 py-2 min-h-11 rounded-xl border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white border-primary/40 text-primary font-semibold shadow-sm'
                      : 'bg-white/60 lg:bg-transparent border-slate-200/70 lg:border-transparent hover:bg-white hover:border-slate-200 text-slate-700'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => handleCommitRename(e, session)}
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1.5 w-full"
                    >
                      <input
                        type="text"
                        value={editTitleValue}
                        onChange={(e) => setEditTitleValue(e.target.value)}
                        autoFocus
                        className="flex-1 min-w-0 min-h-10 px-2.5 py-1 rounded-lg border border-primary bg-white text-base font-normal text-slate-900 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg bg-primary text-white hover:bg-primary-dark cursor-pointer shrink-0"
                        title="Save"
                      >
                        <CheckIcon className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelRename}
                        className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
                        title="Cancel"
                      >
                        <XMarkIcon className="w-4 h-4" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-sm" title={session.title}>
                          {session.title}
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <div className="xeenaps-hover-reveal flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => handleStartRename(e, session)}
                            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-primary hover:bg-slate-100 cursor-pointer transition-colors"
                            title="Rename Session"
                          >
                            <PencilIcon className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onDeleteSession(session);
                            }}
                            className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors"
                            title="Delete Session"
                          >
                            <TrashIcon className="w-4 h-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onToggleFavorite(session);
                          }}
                          className={`min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer transition-opacity ${
                            session.isFavorite ? 'opacity-100' : 'xeenaps-hover-reveal'
                          }`}
                          title={session.isFavorite ? 'Unpin Favorite' : 'Favorite Session'}
                        >
                          {session.isFavorite ? (
                            <StarSolidIcon className="w-4 h-4 text-amber-500" />
                          ) : (
                            <StarIcon className="w-4 h-4 text-slate-400 hover:text-amber-500" />
                          )}
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )
        ) : filteredPinnedQuotes.length === 0 ? (
          <div className="py-10 px-4 text-center">
            <p className="text-sm font-medium text-slate-500">
              {searchQuery ? 'No matching pinned quotes' : 'No pinned quotes yet'}
            </p>
            {!searchQuery && (
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                Pin evidence quotes in Verbatim mode to see them here.
              </p>
            )}
          </div>
        ) : (
          filteredPinnedQuotes.map((pq) => (
            <div
              key={pq.id}
              onClick={() => onInspectPinnedQuote?.(pq)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onInspectPinnedQuote?.(pq);
                }
              }}
              className="group flex items-start justify-between gap-2 px-3 py-2.5 min-h-11 rounded-xl border border-slate-200/70 lg:border-transparent bg-white/70 lg:bg-transparent hover:bg-white hover:border-slate-200 transition-colors cursor-pointer text-slate-700"
            >
              <div className="min-w-0 flex-1 text-left space-y-1">
                <p
                  className="text-sm italic leading-snug line-clamp-2 break-words"
                  title={
                    pq.pageNumber
                      ? `"${pq.quote}" (Page ${pq.pageNumber})`
                      : `"${pq.quote}"`
                  }
                >
                  &ldquo;{pq.quote}&rdquo;
                </p>
                {typeof pq.pageNumber === 'number' && pq.pageNumber > 0 && (
                  <span className="inline-block text-xs text-slate-400 font-medium tabular-nums">
                    Page {pq.pageNumber}
                  </span>
                )}
              </div>

              {onTogglePinQuote && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onTogglePinQuote(pq);
                  }}
                  className="min-h-9 min-w-9 inline-flex items-center justify-center rounded-lg text-primary hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-colors shrink-0"
                  title="Unpin quote"
                  aria-label="Unpin quote"
                >
                  <BookmarkSolidIcon className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );

  if (renderAsMobilePanel) {
    return panelBody;
  }

  return (
    <aside
      data-tour={dataTour}
      className="hidden lg:flex lg:w-72 flex-col shrink-0 h-full overflow-hidden"
    >
      {panelBody}
    </aside>
  );
};

export default ConsultationSidebar;
