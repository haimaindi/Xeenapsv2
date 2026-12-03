import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  AcademicCapIcon,
  XMarkIcon,
  DocumentDuplicateIcon,
  ArrowPathIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';
import { LibraryItem } from '@logic/types';
import { FormDropdown } from '@ui/components/common/FormComponents';
import {
  CITATION_LANGUAGE_OPTIONS,
  CITATION_STYLE_OPTIONS,
} from '@logic/services/csl/cslDefinitions';
import { generateDeterministicCitations } from '@logic/services/csl/cslEngineService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface CitationModalProps {
  item: LibraryItem;
  onClose: () => void;
  initialPage?: string | number | null;
  quoteText?: string;
}

export const CitationModal: React.FC<CitationModalProps> = ({
  item,
  onClose,
  initialPage,
  quoteText,
}) => {
  const [style, setStyle] = useState<string>('Harvard');
  const [language, setLanguage] = useState<string>('English');
  const [pageLocator, setPageLocator] = useState<string>(
    initialPage !== undefined && initialPage !== null ? String(initialPage) : ''
  );

  const hasQuoteContext = Boolean(quoteText?.trim()) || (initialPage !== undefined && initialPage !== null);

  const [editableParenthetical, setEditableParenthetical] = useState<string>('');
  const [editableNarrative, setEditableNarrative] = useState<string>('');
  const [editableBibliography, setEditableBibliography] = useState<string>('');
  const [copiedKey, setCopiedKey] = useState<'parenthetical' | 'narrative' | 'bibliography' | 'quoteWithCitation' | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bibRef = useRef<HTMLDivElement>(null);

  const computeCitations = useCallback(() => {
    try {
      setErrorMsg(null);
      const data = generateDeterministicCitations(item, style, language, {
        pageLocator: pageLocator.trim() || undefined,
      });
      setEditableParenthetical(data.parenthetical);
      setEditableNarrative(data.narrative);
      setEditableBibliography(data.bibliography);
      if (bibRef.current) {
        bibRef.current.innerHTML = data.bibliography;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to generate citation for this record.');
    }
  }, [item, style, language, pageLocator]);

  useEffect(() => {
    computeCitations();
  }, [computeCitations]);

  useEffect(() => {
    if (bibRef.current && editableBibliography) {
      if (bibRef.current.innerHTML !== editableBibliography) {
        bibRef.current.innerHTML = editableBibliography;
      }
    }
  }, [editableBibliography]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const copyToClipboard = async (
    key: 'parenthetical' | 'narrative' | 'bibliography' | 'quoteWithCitation',
    text: string,
    isHtml: boolean = false
  ) => {
    try {
      if (isHtml && typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        const plainText = text
          .replace(/<[^>]*>/g, '')
          .replace(/&#38;/g, '&')
          .replace(/&amp;/g, '&');
        const blobHtml = new Blob([text], { type: 'text/html' });
        const blobText = new Blob([plainText], { type: 'text/plain' });
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': blobHtml,
            'text/plain': blobText,
          }),
        ]);
        showXeenapsToast('success', 'Rich-text bibliographic citation copied.');
      } else {
        const plain = text.replace(/<[^>]*>/g, '').replace(/&#38;/g, '&').replace(/&amp;/g, '&');
        await navigator.clipboard.writeText(plain);
        showXeenapsToast('success', 'Citation copied to clipboard.');
      }
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      const plain = text.replace(/<[^>]*>/g, '').replace(/&#38;/g, '&').replace(/&amp;/g, '&');
      await navigator.clipboard.writeText(plain).catch(() => {});
      showXeenapsToast('success', 'Citation copied as plain text.');
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay flex items-center justify-center p-4 md:p-6 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-200 font-sans"
      onClick={onClose}
    >
      <div
        data-tour="library-cite-modal"
        className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden max-h-full"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between gap-4 bg-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-primary text-secondary rounded-xl flex items-center justify-center shadow-sm shrink-0">
              <AcademicCapIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-primary truncate">Citation Generator</h3>
              <p className="text-xs font-medium text-slate-500 truncate">
                CSL 1.0.2 Standard Formatter
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
            aria-label="Close"
            title="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-5">
          {/* Style & Language Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600 block">Citation Style</label>
              <FormDropdown
                value={style}
                onChange={(v) => setStyle(v)}
                options={CITATION_STYLE_OPTIONS}
                placeholder="Select style..."
                allowCustom={false}
                showSearch={false}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600 block">Locale Language</label>
              <FormDropdown
                value={language}
                onChange={(v) => setLanguage(v)}
                options={CITATION_LANGUAGE_OPTIONS}
                placeholder="Select language..."
                allowCustom={false}
                showSearch={false}
              />
            </div>
          </div>

          {hasQuoteContext && (
            <div className="p-4 rounded-2xl bg-sky-50/70 border border-sky-200/80 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-600 block">
                    Page Locator (Optional)
                  </label>
                  <input
                    type="text"
                    value={pageLocator}
                    onChange={(e) => setPageLocator(e.target.value)}
                    placeholder="e.g. 12 or 12-13"
                    className="w-full min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-base font-normal text-primary placeholder:text-slate-400 focus:outline-none focus:border-primary"
                  />
                </div>
                {quoteText?.trim() && (
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        copyToClipboard(
                          'quoteWithCitation',
                          `"${quoteText.trim()}" ${editableParenthetical}`.trim(),
                          false
                        )
                      }
                      className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold transition-colors cursor-pointer shadow-sm"
                    >
                      {copiedKey === 'quoteWithCitation' ? (
                        <CheckIcon className="w-4 h-4 text-emerald-300" />
                      ) : (
                        <DocumentDuplicateIcon className="w-4 h-4" />
                      )}
                      <span>
                        {copiedKey === 'quoteWithCitation'
                          ? 'Quote + Citation Copied'
                          : 'Copy Quote + Citation'}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              {quoteText?.trim() && (
                <p className="text-xs text-slate-700 italic leading-relaxed bg-white/90 p-3 rounded-xl border border-sky-100">
                  &ldquo;{quoteText.trim()}&rdquo;
                </p>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Parenthetical Citation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">In-Text (Parenthetical)</span>
              <button
                type="button"
                onClick={() => copyToClipboard('parenthetical', editableParenthetical, false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                {copiedKey === 'parenthetical' ? (
                  <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'parenthetical' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <textarea
              rows={2}
              value={editableParenthetical}
              onChange={(e) => setEditableParenthetical(e.target.value)}
              className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-normal text-primary leading-relaxed focus:bg-white focus:border-primary transition-colors outline-none resize-none"
            />
          </div>

          {/* Narrative Citation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">In Narrative Citation</span>
              <button
                type="button"
                onClick={() => copyToClipboard('narrative', editableNarrative, false)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold transition-colors cursor-pointer"
              >
                {copiedKey === 'narrative' ? (
                  <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'narrative' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <textarea
              rows={2}
              value={editableNarrative}
              onChange={(e) => setEditableNarrative(e.target.value)}
              className="w-full p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-base font-normal text-primary leading-relaxed focus:bg-white focus:border-primary transition-colors outline-none resize-none"
            />
          </div>

          {/* Bibliography (Rich Text) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-600">
                Bibliographic Citation (Rich Text)
              </span>
              <button
                type="button"
                onClick={() =>
                  copyToClipboard(
                    'bibliography',
                    bibRef.current ? bibRef.current.innerHTML : editableBibliography,
                    true
                  )
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-semibold transition-colors cursor-pointer shadow-sm"
              >
                {copiedKey === 'bibliography' ? (
                  <CheckIcon className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'bibliography' ? 'Copied' : 'Copy Rich Text'}</span>
              </button>
            </div>
            <div
              contentEditable
              suppressContentEditableWarning
              ref={bibRef}
              onInput={(e) => setEditableBibliography(e.currentTarget.innerHTML)}
              className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-primary leading-relaxed focus:bg-white focus:border-primary transition-colors outline-none h-28 overflow-y-auto"
            />
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={computeCitations}
            className="min-h-11 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-sm font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <ArrowPathIcon className="w-4 h-4 shrink-0" />
            <span>Reset Format</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default CitationModal;
