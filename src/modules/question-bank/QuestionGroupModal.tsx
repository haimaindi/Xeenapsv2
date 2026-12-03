import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { QuestionFolder } from '@logic/types';

const GROUP_COLOR_OPTIONS = [
  { label: 'Navy', value: '#004A74', bgClass: 'bg-primary' },
  { label: 'Sky', value: '#0284C7', bgClass: 'bg-sky-600' },
  { label: 'Emerald', value: '#059669', bgClass: 'bg-emerald-600' },
  { label: 'Amber', value: '#D97706', bgClass: 'bg-amber-600' },
  { label: 'Violet', value: '#7C3AED', bgClass: 'bg-violet-600' },
  { label: 'Slate', value: '#475569', bgClass: 'bg-slate-600' },
];

const getGroupColorBgClass = (colorValue: string): string =>
  GROUP_COLOR_OPTIONS.find((opt) => opt.value === colorValue)?.bgClass || 'bg-primary';

interface QuestionGroupModalProps {
  isOpen: boolean;
  editingGroup?: QuestionFolder | null;
  isSubmitting?: boolean;
  demoMode?: boolean;
  onClose: () => void;
  onSubmit: (values: { name: string; description: string; color: string }) => Promise<void>;
}

export const QuestionGroupModal: React.FC<QuestionGroupModalProps> = ({
  isOpen,
  editingGroup,
  isSubmitting = false,
  demoMode = false,
  onClose,
  onSubmit,
}) => {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#004A74');

  useEffect(() => {
    if (!isOpen) return;
    if (editingGroup) {
      setName(editingGroup.name || '');
      setDescription(editingGroup.description || '');
      setColor(editingGroup.color || '#004A74');
    } else if (demoMode) {
      setName('Midterm Exam Pool — Neural Networks');
      setDescription('Bloom C2–C5 diagnostic items covering attention mechanisms and complexity.');
      setColor('#004A74');
    } else {
      setName('');
      setDescription('');
      setColor('#004A74');
    }
  }, [isOpen, editingGroup, demoMode]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || isSubmitting) return;
    await onSubmit({
      name: name.trim(),
      description: description.trim(),
      color,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={demoMode ? undefined : onClose}
    >
      <div
        data-tour="qb-group-modal"
        className="bg-white w-full max-w-md rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${getGroupColorBgClass(color)}`}
            />
            <h3 className="text-base font-bold text-primary tracking-tight truncate">
              {editingGroup ? 'Edit Question Group' : 'New Question Group'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">Group Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Final Exam Pool — Pharmacology"
                className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                required
                autoFocus={!demoMode}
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
                placeholder="Course name, exam scope, or competency targets..."
                className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors resize-y"
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-primary">Group Accent Color</label>
              <div className="flex items-center gap-2.5 flex-wrap">
                {GROUP_COLOR_OPTIONS.map((opt) => {
                  const selected = color === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setColor(opt.value)}
                      className={`w-11 h-11 rounded-xl border-2 transition-colors cursor-pointer ${opt.bgClass} ${
                        selected
                          ? 'border-slate-900 ring-2 ring-primary/20 ring-offset-1'
                          : 'border-transparent hover:border-slate-300'
                      }`}
                      aria-label={opt.label}
                    />
                  );
                })}
              </div>
            </div>
          </div>

          <div className="px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim() || isSubmitting}
              className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isSubmitting ? 'Saving...' : editingGroup ? 'Save Changes' : 'Create Group'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default QuestionGroupModal;
