import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { GraduationCap, Play, Sparkles, X } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { LibraryItem } from '@logic/types';
import { assessMaterialComplexity } from '@logic/utils';
import { FormDropdown } from '@ui/components/common/FormDropdown';

interface FirstOpenPretestModalProps {
  isOpen: boolean;
  item: LibraryItem;
  defaultLanguage: string;
  isProcessing: boolean;
  onStartPretest: (language: string) => void;
  onSkip: () => void;
}

export const FirstOpenPretestModal: React.FC<FirstOpenPretestModalProps> = ({
  isOpen,
  item,
  defaultLanguage,
  isProcessing,
  onStartPretest,
  onSkip,
}) => {
  const [selectedLanguage, setSelectedLanguage] = useState<string>(defaultLanguage || 'en');

  useEffect(() => {
    if (isOpen) {
      setSelectedLanguage(defaultLanguage || 'en');
    }
  }, [isOpen, defaultLanguage]);

  const languageOptions = useMemo(
    () =>
      SUPPORTED_LANGUAGES.map((lang) => ({
        label: `${lang.name} — ${lang.subtitle}`,
        value: lang.code,
      })),
    []
  );

  if (!isOpen || typeof document === 'undefined') return null;

  const complexity = assessMaterialComplexity({
    item,
    fullTextLength: item.abstract?.length ? item.abstract.length * 8 : 15000,
    scope: 'full',
  });

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isProcessing) onSkip();
      }}
    >
      <div
        data-tour="library-first-open-modal"
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-xl overflow-visible animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70 rounded-t-2xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
              <GraduationCap className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-primary tracking-tight truncate">
              Baseline Diagnostic Pre-test
            </h2>
          </div>
          <button
            type="button"
            onClick={onSkip}
            disabled={isProcessing}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer disabled:opacity-50"
          >
            <X className="w-3.5 h-3.5" />
            <span>Close</span>
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            Check your baseline familiarity with{' '}
            <span className="font-semibold text-slate-900">{item.title}</span> before studying.
            Your baseline score and answer key are saved under{' '}
            <span className="font-semibold text-primary">Performance</span>.
          </p>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 text-xs text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Assessment Format</span>
              <span className="font-medium text-slate-900 tabular-nums">
                Mixed Diagnostic · {complexity.minQuestions}–{complexity.maxQuestions} items
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-700">Material Calibration</span>
              <span className="font-medium text-slate-900 capitalize">
                {complexity.tier} complexity
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-primary">
              Question &amp; Explanation Language
            </label>
            <FormDropdown
              options={languageOptions}
              value={selectedLanguage}
              onChange={(val) => setSelectedLanguage(val)}
              disabled={isProcessing}
              placeholder="Select language"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 rounded-b-2xl flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={onSkip}
            disabled={isProcessing}
            className="w-full sm:w-auto px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            Skip for Now
          </button>
          <button
            type="button"
            onClick={() => onStartPretest(selectedLanguage)}
            disabled={isProcessing}
            className="w-full sm:w-auto px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {isProcessing ? (
              <>
                <Sparkles className="w-3.5 h-3.5 animate-spin" />
                <span>Generating Pre-test...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Start Pre-test</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
