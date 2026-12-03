import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowPathIcon,
  CheckIcon,
  DocumentDuplicateIcon,
  SparklesIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import {
  PARAPHRASE_STYLE_OPTIONS,
  ParaphraseStyleId,
  paraphraseEvidenceQuote,
} from '@logic/services/quoteParaphraseService';
import { LibraryItem, TracerSavedQuote } from '@logic/types';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { DropdownOption, FormDropdown } from '@ui/components/common/FormComponents';

interface QuoteParaphraseModalProps {
  quote: TracerSavedQuote;
  referenceItem?: LibraryItem;
  onSave: (updatedQuote: TracerSavedQuote) => void;
  onClose: () => void;
}

const resolveInitialLanguageCode = (rawLang?: string): string => {
  const clean = String(rawLang || '').trim().toLowerCase();
  if (!clean) return 'en';
  const match = SUPPORTED_LANGUAGES.find(
    (l) => l.code.toLowerCase() === clean || l.name.toLowerCase() === clean
  );
  return match ? match.code : 'en';
};

const resolveInitialStyleId = (rawStyle?: string): ParaphraseStyleId => {
  const clean = String(rawStyle || '').trim() as ParaphraseStyleId;
  if (PARAPHRASE_STYLE_OPTIONS.some((opt) => opt.id === clean)) {
    return clean;
  }
  return 'academic_formal';
};

export const QuoteParaphraseModal: React.FC<QuoteParaphraseModalProps> = ({
  quote,
  referenceItem,
  onSave,
  onClose,
}) => {
  const [languageCode, setLanguageCode] = useState<string>(() =>
    resolveInitialLanguageCode(quote.lang)
  );
  const [styleId, setStyleId] = useState<ParaphraseStyleId>(() =>
    resolveInitialStyleId(quote.paraphraseStyle)
  );
  const [customPrompt, setCustomPrompt] = useState<string>(quote.paraphrasePrompt || '');
  const [draftParaphrase, setDraftParaphrase] = useState<string>(quote.enhancedText || '');
  const [lastProviderUsed, setLastProviderUsed] = useState<'groq' | 'openrouter'>(
    quote.paraphraseProvider === 'openrouter' ? 'openrouter' : 'groq'
  );
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedResult, setCopiedResult] = useState<boolean>(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Freeze entire app cursor/interactions & block Escape while paraphrasing is running
  useEffect(() => {
    if (!isGenerating || typeof document === 'undefined') return;
    document.body.classList.add('cursor-wait');
    const blockEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', blockEscape, true);
    return () => {
      document.body.classList.remove('cursor-wait');
      window.removeEventListener('keydown', blockEscape, true);
    };
  }, [isGenerating]);

  const selectedLanguageOption = useMemo(
    () =>
      SUPPORTED_LANGUAGES.find((l) => l.code === languageCode) ||
      SUPPORTED_LANGUAGES[0],
    [languageCode]
  );

  const languageOptions = useMemo<DropdownOption[]>(
    () =>
      SUPPORTED_LANGUAGES.map((lang) => ({
        label: `${lang.name} — ${lang.subtitle}`,
        value: lang.code,
      })),
    []
  );

  const selectedStyleOption = useMemo(
    () =>
      PARAPHRASE_STYLE_OPTIONS.find((s) => s.id === styleId) ||
      PARAPHRASE_STYLE_OPTIONS[0],
    [styleId]
  );

  const handleGenerate = async () => {
    if (isGenerating) return;
    if (styleId === 'custom' && !customPrompt.trim()) {
      setErrorMsg('Please enter custom instructions when using Custom Instruction style.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsGenerating(true);
    setErrorMsg(null);

    try {
      const result = await paraphraseEvidenceQuote({
        quote: quote.originalText,
        referenceTitle: referenceItem?.title,
        authors: referenceItem?.authors,
        year: referenceItem?.year,
        targetLanguageCode: languageCode,
        styleId,
        customPrompt: customPrompt.trim() || undefined,
        preferredProvider: 'groq',
        signal: controller.signal,
      });

      setDraftParaphrase(result.paraphrasedText);
      setLastProviderUsed(result.providerUsed);
      showXeenapsToast('success', 'Paraphrase generated.');
    } catch (err: any) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        return;
      }
      setErrorMsg(formatUserSafeAiError(err));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsGenerating(false);
    }
  };

  const handleCopyResult = async () => {
    if (isGenerating) return;
    const clean = draftParaphrase.trim();
    if (!clean) return;
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedResult(true);
      showXeenapsToast('success', 'Paraphrase copied to clipboard.');
      setTimeout(() => setCopiedResult(false), 1500);
    } catch {
      showXeenapsToast('error', 'Unable to copy text.');
    }
  };

  const handleSaveParaphrase = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGenerating) return;
    const clean = draftParaphrase.trim();
    if (!clean) {
      showXeenapsToast('warning', 'Generate or write a paraphrase before saving.');
      return;
    }

    onSave({
      ...quote,
      enhancedText: clean,
      lang: selectedLanguageOption.name,
      paraphraseStyle: styleId,
      paraphrasePrompt: customPrompt.trim() || undefined,
      paraphraseProvider: lastProviderUsed,
    });
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={() => {
        if (!isGenerating) onClose();
      }}
      aria-busy={isGenerating}
      className={`fixed inset-0 xeenaps-modal-overlay bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto ${
        isGenerating ? 'cursor-wait' : ''
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl xeenaps-modal-fit overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div
          className={`px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 ${
            isGenerating ? 'pointer-events-none select-none' : ''
          }`}
        >
          <div className="min-w-0">
            <h3 className="text-base font-bold text-primary tracking-tight">
              Academic Quote Paraphraser
            </h3>
            <p className="text-xs text-slate-500 truncate">
              {referenceItem?.title || 'Paraphrase verified evidence across styles and languages'}
            </p>
          </div>
          <button
            type="button"
            disabled={isGenerating}
            onClick={() => {
              if (!isGenerating) onClose();
            }}
            aria-label="Close paraphrase modal"
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <XMarkIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Body + Pinned Footer */}
        <form
          onSubmit={handleSaveParaphrase}
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        >
          <div
            className={`flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5 ${
              isGenerating ? 'pointer-events-none select-none' : ''
            }`}
          >
            {/* Original Verbatim Context */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-600">
                  Original Verbatim Evidence
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {typeof quote.pageNumber === 'number' && quote.pageNumber > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-primary text-xs font-semibold">
                      Page {quote.pageNumber}
                    </span>
                  )}
                  {quote.verified && (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                      Verified Verbatim
                    </span>
                  )}
                </div>
              </div>
              <blockquote className="text-sm text-slate-700 italic leading-relaxed border-l-2 border-primary pl-3">
                "{quote.originalText}"
              </blockquote>
            </div>

            {/* Target Output Language */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-primary">
                Target Output Language
              </label>
              <FormDropdown
                ariaLabel="Target Output Language"
                value={languageCode}
                disabled={isGenerating}
                onChange={setLanguageCode}
                options={languageOptions}
                allowCustom={false}
              />
            </div>

            {/* Style Presets */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-primary">
                Writing Style Preset
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {PARAPHRASE_STYLE_OPTIONS.map((opt) => {
                  const active = styleId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setStyleId(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'bg-sky-50 border-primary ring-1 ring-primary/20'
                          : 'bg-white border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs font-bold text-primary">{opt.label}</p>
                      <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                        {opt.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Prompt */}
            <div className="space-y-1.5">
              <label
                htmlFor="paraphrase-custom-prompt"
                className="block text-xs font-bold text-primary"
              >
                Custom Instruction {styleId === 'custom' ? '(Required)' : '(Optional)'}
              </label>
              <textarea
                id="paraphrase-custom-prompt"
                rows={2}
                value={customPrompt}
                disabled={isGenerating}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder={
                  styleId === 'custom'
                    ? 'Describe exact tone, length, voice, or emphasis...'
                    : `Add optional guidance to customize "${selectedStyleOption.label}"...`
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary resize-y disabled:opacity-60"
              />
            </div>

            {/* Generate Trigger */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isGenerating}
                onClick={() => void handleGenerate()}
                className="inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-90 disabled:cursor-wait shadow-sm"
              >
                {isGenerating ? (
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <SparklesIcon className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {isGenerating
                    ? 'Generating Paraphrase...'
                    : draftParaphrase.trim()
                      ? 'Regenerate Paraphrase'
                      : 'Generate Paraphrase'}
                </span>
              </button>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* Editable Output */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="paraphrase-result-editor"
                  className="text-xs font-bold text-primary"
                >
                  Paraphrased Output (Editable)
                </label>
                {draftParaphrase.trim() && (
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => void handleCopyResult()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {copiedResult ? (
                      <CheckIcon className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <DocumentDuplicateIcon className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedResult ? 'Copied' : 'Copy'}</span>
                  </button>
                )}
              </div>
              <textarea
                id="paraphrase-result-editor"
                rows={5}
                disabled={isGenerating}
                value={draftParaphrase}
                onChange={(e) => setDraftParaphrase(e.target.value)}
                placeholder="Click Generate Paraphrase above or edit the academic paraphrase here..."
                className="w-full px-3.5 py-3 rounded-xl border border-slate-200 bg-white text-base text-slate-800 leading-relaxed focus:outline-none focus:border-primary resize-y disabled:opacity-60"
              />
            </div>
          </div>

          {/* Pinned Footer */}
          <div
            className={`shrink-0 px-5 sm:px-6 py-4 border-t border-slate-100 bg-slate-50/70 flex items-center justify-end gap-2 ${
              isGenerating ? 'pointer-events-none select-none' : ''
            }`}
          >
            <button
              type="button"
              disabled={isGenerating}
              onClick={() => {
                if (!isGenerating) onClose();
              }}
              className="min-h-11 px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!draftParaphrase.trim() || isGenerating}
              className="min-h-11 px-5 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Save Paraphrase
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default QuoteParaphraseModal;
