import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  LanguageIcon,
  CheckIcon,
  SparklesIcon,
} from '@heroicons/react/24/outline';
import { SUPPORTED_LANGUAGES } from '@logic/constants';

export type BrainstormingLanguageModalMode =
  | 'synthesize'
  | 'resynthesize'
  | 'abstract';

interface BrainstormingLanguageModalProps {
  isOpen: boolean;
  mode: BrainstormingLanguageModalMode;
  selectedLanguage: string;
  onSelectLanguage: (langCode: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const BrainstormingLanguageModal: React.FC<BrainstormingLanguageModalProps> = ({
  isOpen,
  mode,
  selectedLanguage,
  onSelectLanguage,
  onClose,
  onConfirm,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const titleText =
    mode === 'abstract'
      ? 'Select Abstract Language'
      : 'Select Synthesis Language';

  const confirmText =
    mode === 'abstract'
      ? 'Generate Abstract'
      : mode === 'resynthesize'
      ? 'Re-synthesize & Search Literature'
      : 'Synthesize & Search Literature';

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden z-50"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="brainstorming-language-modal-title"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between border-b border-slate-100 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <LanguageIcon className="w-5 h-5" />
            </div>
            <h3
              id="brainstorming-language-modal-title"
              className="text-lg font-bold text-primary tracking-tight truncate"
            >
              {titleText}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 inline-flex items-center justify-center"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2">
              <label className="text-sm font-semibold text-primary">
                Target Language
              </label>
              <span className="text-xs text-slate-500 sm:text-right">
                {mode === 'abstract'
                  ? 'Formal academic abstract'
                  : 'Search queries remain English for maximum recall'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SUPPORTED_LANGUAGES.map((lang) => {
                const isSelected = selectedLanguage === lang.code;
                const isDefault = lang.code === 'en';

                return (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onSelectLanguage(lang.code)}
                    className={`min-h-11 p-3 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-1.5 ${
                      isSelected
                        ? 'border-primary bg-sky-50/70 text-primary ring-1 ring-primary'
                        : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span className="text-sm font-semibold truncate">
                        {lang.name}
                      </span>
                      {isSelected && (
                        <CheckIcon className="w-4 h-4 text-primary shrink-0" />
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span className="text-xs text-slate-500 truncate">
                        {lang.subtitle.split('(')[0].trim()}
                      </span>
                      {isDefault && (
                        <span className="px-1.5 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600 text-xs font-medium shrink-0">
                          Default
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {mode === 'resynthesize' && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-800 leading-relaxed">
              Re-synthesizing will update AI concept fields and refresh literature results, while preserving your Observed Gap and selected references.
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="px-4 sm:px-6 py-3.5 grid grid-cols-1 sm:flex sm:items-center sm:justify-end gap-2.5 border-t border-slate-100 bg-slate-50/50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-bold text-sm transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <SparklesIcon className="w-4 h-4 shrink-0" />
            <span>{confirmText}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default BrainstormingLanguageModal;
