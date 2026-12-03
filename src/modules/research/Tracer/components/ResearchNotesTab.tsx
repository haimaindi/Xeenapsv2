import React, { useMemo, useState } from 'react';
// @ts-ignore
import { useNavigate } from 'react-router-dom';
import { ResearchVaultItem, TracerLog } from '@logic/types';
import { deleteProjectNote } from '@logic/services/TracerService';
import { showXeenapsDeleteConfirm, showXeenapsToast } from '@logic/utils';
import { SmartSearchBox } from '@ui/components/common/SearchComponents';
import { formatDateTimeDisplay, stripHtmlTags } from '../utils/researchHelpers';

interface ResearchNotesTabProps {
  projectId: string;
  projectLabel?: string;
  notes: TracerLog[];
  isLoading: boolean;
  onNotesChange: (nextNotes: TracerLog[]) => void;
  isDemoMode?: boolean;
}

export const ResearchNotesTab: React.FC<ResearchNotesTabProps> = ({
  projectId,
  projectLabel = '',
  notes,
  isLoading,
  onNotesChange,
  isDemoMode = false,
}) => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...notes]
      .sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt))
      .filter((n) => {
        if (!q) return true;
        const plain = stripHtmlTags(n.description || '').toLowerCase();
        return (
          (n.title || '').toLowerCase().includes(q) ||
          plain.includes(q)
        );
      });
  }, [notes, searchQuery]);

  const handleOpenCreatePage = () => {
    navigate(`/research/${projectId}/notes/new`, {
      state: { projectLabel },
    });
  };

  const handleOpenEditPage = (note: TracerLog) => {
    navigate(`/research/${projectId}/notes/${note.id}`, {
      state: { note, projectLabel },
    });
  };

  const handleDeleteNote = async (note: TracerLog) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (isDemoMode) {
      onNotesChange(notes.filter((n) => n.id !== note.id));
      showXeenapsToast('success', 'Demo note deleted.');
      return;
    }

    const ok = await deleteProjectNote(note.id, note.vault_items as ResearchVaultItem[]);
    if (ok) {
      onNotesChange(notes.filter((n) => n.id !== note.id));
      showXeenapsToast('success', 'Note deleted.');
    } else {
      showXeenapsToast('error', 'Failed to delete note.');
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div
        data-tour="research-notes-toolbar"
        className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3"
      >
        <div className="w-full sm:flex-1 sm:min-w-0">
          <SmartSearchBox
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search notes by title, supervision feedback, or findings..."
          />
        </div>

        <button
          type="button"
          onClick={handleOpenCreatePage}
          className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
        >
          Add Note
        </button>
      </div>

      {/* Notes Timeline */}
      <div
        data-tour="research-notes-timeline"
        className="bg-white border border-slate-200/90 rounded-2xl shadow-sm overflow-hidden"
      >
        {isLoading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-20 bg-slate-100 rounded-xl" />
            ))}
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <p className="text-base font-bold text-primary">
              {notes.length === 0
                ? 'No research notes recorded yet'
                : 'No notes match your search'}
            </p>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Log supervision meetings, analytical ideas, field observations, or manuscript revision logs chronologically.
            </p>
            {notes.length === 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handleOpenCreatePage}
                  className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer"
                >
                  Write First Note
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredNotes.map((note) => {
              const plain = stripHtmlTags(note.description || '');
              const attCount = note.vault_items?.length || 0;

              return (
                <div
                  key={note.id}
                  onClick={() => handleOpenEditPage(note)}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono tabular-nums font-medium text-slate-600">
                        {formatDateTimeDisplay(note.date || note.createdAt)}
                      </span>
                      {attCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {attCount} {attCount === 1 ? 'attachment' : 'attachments'}
                          </span>
                        </>
                      )}
                    </div>

                    <h4 className="text-base font-bold text-primary leading-snug">
                      {note.title || 'Untitled Note'}
                    </h4>

                    {plain && (
                      <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                        {plain}
                      </p>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-2 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenEditPage(note)}
                      className="min-h-10 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-primary text-sm font-semibold cursor-pointer"
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteNote(note)}
                      className="min-h-10 px-3.5 py-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-sm font-semibold cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default ResearchNotesTab;
