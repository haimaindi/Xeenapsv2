import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon, LanguageIcon, CheckIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { SUPPORTED_LANGUAGES } from '@logic/constants';

export type ExplanationLanguageModalMode =
  | 'generate'
  | 'regenerate'
  | 'outline'
  | 'outline_recreate'
  | 'chapter'
  | 'chapter_reexplain'
  | 'subchapter'
  | 'subchapter_reexplain'
  | 'preferences';

interface ExplanationLanguageModalProps {
  isOpen: boolean;
  mode: ExplanationLanguageModalMode;
  selectedLanguage: string;
  onSelectLanguage: (langCode: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const ExplanationLanguageModal: React.FC<ExplanationLanguageModalProps> = ({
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
    mode === 'preferences'
      ? 'Set Default Explanation Language'
      : 'Select Explanation Language';

  const confirmText =
    mode === 'preferences'
      ? 'Apply Language'
      : mode === 'outline'
      ? 'Create Learning Outline'
      : mode === 'outline_recreate'
      ? 'Recreate Outline'
      : mode === 'chapter'
      ? 'Explain Full Chapter'
      : mode === 'chapter_reexplain'
      ? 'Re-explain Full Chapter'
      : mode === 'subchapter'
      ? 'Explain Topic'
      : mode === 'regenerate' || mode === 'subchapter_reexplain'
      ? 'Reexplain'
      : 'Explain Now';

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden"
      onClick={onClose}
    >
      <div
        className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="explanation-language-modal-title"
      >
        {/* Pinned Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3 border-b border-slate-100 shrink-0 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <LanguageIcon className="w-4 h-4" />
            </div>
            <h3
              id="explanation-language-modal-title"
              className="text-base font-bold text-primary tracking-tight truncate"
            >
              {titleText}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-sm font-semibold text-primary">
                Target Language
              </label>
              <span className="text-xs text-slate-500 text-right">
                {mode === 'preferences' ? 'Default for next explanations' : 'Structured academic explanation'}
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
                    className={`min-h-11 p-3 rounded-xl border text-left transition-colors cursor-pointer flex flex-col justify-between gap-1 ${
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
                      <span className="text-xs text-slate-400 truncate">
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

          {(mode === 'regenerate' || mode === 'subchapter_reexplain' || mode === 'chapter_reexplain') && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-800 text-justify leading-relaxed">
              Re-explaining will replace the current explanation and clear any existing section translations.
            </div>
          )}

          {mode === 'outline_recreate' && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-800 text-justify leading-relaxed">
              Recreating the learning outline will replace all existing chapters, sub-topic explanations, and mastery progress. Quick Digest, Executive Summary, Critical Evaluation, and Key Terms remain intact.
            </div>
          )}
        </div>

        {/* Pinned Footer */}
        <div className="px-4 sm:px-6 py-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 border-t border-slate-100 bg-slate-50/50 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-11 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-bold text-sm transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="w-full sm:w-auto min-h-11 px-5 py-2.5 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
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

export default ExplanationLanguageModal;
