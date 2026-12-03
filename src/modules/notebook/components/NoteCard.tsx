import React from 'react';
import { BookOpen, FileText, Paperclip, Pin, Trash2 } from 'lucide-react';
import { NoteItem } from '@logic/types';
import { formatShortNoteDate, getNoteThemeStyle } from '../utils/noteMediaUtils';

interface NoteCardProps {
  note: NoteItem;
  viewMode: 'grid' | 'list';
  showCollectionLabel?: boolean;
  onOpen: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onDelete: (note: NoteItem) => void;
}

export const NoteCard: React.FC<NoteCardProps> = ({
  note,
  viewMode,
  showCollectionLabel = true,
  onOpen,
  onTogglePin,
  onDelete,
}) => {
  const theme = getNoteThemeStyle(note.noteColor);
  const tags = Array.isArray(note.tags) ? note.tags.slice(0, 3) : [];
  const attachCount = Number(note.attachmentsCount ?? 0);
  const dateLabel = formatShortNoteDate(note.updatedAt || note.createdAt);

  if (viewMode === 'list') {
    return (
      <div
        onClick={() => onOpen(note)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(note);
          }
        }}
        className={`group rounded-xl border px-3.5 py-2.5 transition-colors cursor-pointer flex items-center justify-between gap-4 ${theme.cardClass}`}
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full border shrink-0 ${theme.swatchClass}`} />
            <h3 className="text-sm font-bold text-primary truncate">
              {note.label || 'Untitled Note'}
            </h3>
            {showCollectionLabel && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs text-slate-400 truncate max-w-xs shrink-0">
                <span aria-hidden="true">·</span>
                <span className="truncate">
                  {note.collectionId ? note.collectionTitle || 'Linked Library' : 'Standalone'}
                </span>
              </span>
            )}
          </div>

          {note.previewText && (
            <p className="text-xs text-slate-600 line-clamp-1 pl-4">
              {note.previewText}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {attachCount > 0 && (
            <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500">
              <Paperclip className="w-3.5 h-3.5" />
              <span>{attachCount}</span>
            </span>
          )}
          <span className="hidden sm:inline text-xs font-mono text-slate-400">
            {dateLabel}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(note);
            }}
            className={`min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
              note.isFavorite
                ? 'bg-primary text-white'
                : 'text-slate-400 hover:text-primary hover:bg-white/80'
            }`}
            title={note.isFavorite ? 'Unpin Note' : 'Pin Note'}
          >
            <Pin className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(note);
            }}
            className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            title="Delete Note"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={() => onOpen(note)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(note);
        }
      }}
      className={`group rounded-xl border p-3.5 transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${theme.cardClass}`}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 pt-0.5">
            {showCollectionLabel ? (
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 min-w-0">
                {note.collectionId ? (
                  <>
                    <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">{note.collectionTitle || 'Linked Library'}</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">Standalone</span>
                  </>
                )}
              </div>
            ) : (
              <span className="text-xs font-mono text-slate-400">
                {dateLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(note);
              }}
              className={`min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                note.isFavorite
                  ? 'bg-primary text-white'
                  : 'text-slate-400 xeenaps-hover-reveal hover:text-primary hover:bg-white/80'
              }`}
              title={note.isFavorite ? 'Unpin Note' : 'Pin Note'}
            >
              <Pin className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onDelete(note);
              }}
              className="min-h-10 min-w-10 inline-flex items-center justify-center rounded-xl text-slate-400 xeenaps-hover-reveal hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
              title="Delete Note"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <h3 className="text-sm font-bold text-primary leading-snug line-clamp-2">
            {note.label || 'Untitled Note'}
          </h3>
          {note.previewText ? (
            <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
              {note.previewText}
            </p>
          ) : (
            <p className="text-xs text-slate-400 italic">
              Empty note — click to open...
            </p>
          )}
        </div>
      </div>

      <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2 text-xs text-slate-400">
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          {showCollectionLabel && (
            <span className="font-mono shrink-0">{dateLabel}</span>
          )}
          {tags.length > 0 && (
            <span className="truncate text-slate-500">
              {showCollectionLabel ? '· ' : ''}
              {tags.map((t) => `#${t}`).join(' ')}
            </span>
          )}
        </div>

        {attachCount > 0 && (
          <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 shrink-0">
            <Paperclip className="w-3 h-3" />
            <span>{attachCount}</span>
          </span>
        )}
      </div>
    </div>
  );
};

export default NoteCard;
