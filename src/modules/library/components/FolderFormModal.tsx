import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Folder, X } from 'lucide-react';
import { LibraryFolder } from '@logic/types';
import { UI_TOKENS } from '@ui/styles/tokens';

const FOLDER_COLOR_OPTIONS = [
  { label: 'Navy', value: '#004A74' },
  { label: 'Sky', value: '#0284C7' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Amber', value: '#D97706' },
  { label: 'Violet', value: '#7C3AED' },
  { label: 'Slate', value: '#475569' },
];

interface FolderFormModalProps {
  isOpen: boolean;
  editingFolder?: LibraryFolder | null;
  parentFolderName?: string | null;
  isSubmitting?: boolean;
  onClose: () => void;
  onSubmit: (values: { name: string; description: string; color: string }) => Promise<void>;
}

const FolderFormModal: React.FC<FolderFormModalProps> = ({
  isOpen,
  editingFolder,
  parentFolderName,
  isSubmitting = false,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#004A74');

  useEffect(() => {
    if (!isOpen) return;
    if (editingFolder) {
      setName(editingFolder.name || '');
      setDescription(editingFolder.description || '');
      setColor(editingFolder.color || '#004A74');
    } else {
      setName('');
      setDescription('');
      setColor('#004A74');
    }
  }, [isOpen, editingFolder]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSubmitting) return;
    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      color,
    });
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className={UI_TOKENS.modal.backdrop} style={{ zIndex: 1100 }} onClick={onClose}>
      <div
        data-tour="folders-form-modal"
        className={`${UI_TOKENS.modal.container} max-w-md`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={UI_TOKENS.modal.header}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-sky-50 shrink-0" style={{ color }}>
              <Folder className="w-4 h-4" fill={color} />
            </div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-primary">
                {editingFolder ? 'Edit Folder' : 'Create New Folder'}
              </h3>
              {parentFolderName && !editingFolder && (
                <p className="text-xs text-slate-500 font-medium truncate">
                  Inside: {parentFolderName}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={UI_TOKENS.button.icon}
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className={UI_TOKENS.modal.body}>
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">Folder Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Course Materials A"
                className={UI_TOKENS.input.base}
                required
                autoFocus
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">
                Description <span className="text-slate-400 font-normal">(Optional)</span>
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short note about this folder's scope or course..."
                className={UI_TOKENS.input.textarea}
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-primary">Folder Accent Color</label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {FOLDER_COLOR_OPTIONS.map((opt) => {
                  const selected = color === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setColor(opt.value)}
                      title={opt.label}
                      className={`w-11 h-11 rounded-xl border-2 transition-all flex items-center justify-center cursor-pointer active:scale-95 ${
                        selected
                          ? 'border-slate-900 scale-105 shadow-sm'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: opt.value }}
                      aria-label={opt.label}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/50 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5">
            <button type="button" onClick={onClose} className={UI_TOKENS.button.outline}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || isSubmitting}
              className={UI_TOKENS.button.primary}
            >
              {isSubmitting ? 'Saving...' : editingFolder ? 'Save Changes' : 'Create Folder'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default FolderFormModal;
