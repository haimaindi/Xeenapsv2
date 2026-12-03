import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  XMarkIcon,
  MagnifyingGlassIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  LinkIcon,
} from '@heroicons/react/24/outline';
import { LiteratureArticle } from '@logic/types';
import { fetchPaperByDoi } from '@logic/services/academicSearchService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  isDuplicateReference,
  normalizeDoiValue,
} from '../utils/libraryReferenceMapper';

interface AddReferenceDoiModalProps {
  isOpen: boolean;
  existingReferences: LiteratureArticle[];
  onClose: () => void;
  onConfirm: (article: LiteratureArticle) => Promise<void> | void;
}

export const AddReferenceDoiModal: React.FC<AddReferenceDoiModalProps> = ({
  isOpen,
  existingReferences,
  onClose,
  onConfirm,
}) => {
  const [doiInput, setDoiInput] = useState('');
  const [isResolving, setIsResolving] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [previewArticle, setPreviewArticle] = useState<LiteratureArticle | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isSavingRef = useRef(isSaving);
  isSavingRef.current = isSaving;
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        abortControllerRef.current?.abort();
        setDoiInput('');
        setPreviewArticle(null);
        setErrorMessage(null);
        setIsResolving(false);
        setIsSaving(false);
      }
      return;
    }

    wasOpenRef.current = true;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSavingRef.current) {
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      abortControllerRef.current?.abort();
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const handleResolveDoi = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = normalizeDoiValue(doiInput);
    if (!clean) {
      setErrorMessage('Please enter a valid DOI number or doi.org link.');
      setPreviewArticle(null);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsResolving(true);
    setErrorMessage(null);
    setPreviewArticle(null);

    try {
      const resolved = await fetchPaperByDoi(clean, controller.signal);
      if (controller.signal.aborted) return;

      if (resolved) {
        setPreviewArticle(resolved);
      } else {
        setErrorMessage('DOI could not be found. Please check the DOI and try again.');
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      setErrorMessage('Failed to resolve DOI metadata. Please check your connection and try again.');
    } finally {
      if (!controller.signal.aborted) {
        setIsResolving(false);
      }
    }
  };

  const isDuplicate = previewArticle
    ? isDuplicateReference(existingReferences, previewArticle)
    : false;

  const handleConfirmAdd = async () => {
    if (!previewArticle || isDuplicate || isSaving) return;
    setIsSaving(true);
    try {
      await onConfirm(previewArticle);
      onClose();
    } catch {
      showXeenapsToast('error', 'Failed to add reference.');
    } finally {
      setIsSaving(false);
    }
  };

  const authorsText =
    previewArticle?.authors && previewArticle.authors.length > 0
      ? previewArticle.authors.map((a) => a.name).join(', ')
      : 'Unknown Authors';

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => {
        if (!isSaving) onClose();
      }}
    >
      <div
        className="bg-white w-full max-w-xl rounded-2xl border border-slate-300 shadow-xl p-4 sm:p-5 md:p-6 space-y-4 max-h-modal overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-doi-modal-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <LinkIcon className="w-4 h-4" />
            </div>
            <h3
              id="add-doi-modal-title"
              className="text-base font-bold text-primary tracking-tight truncate"
            >
              Add Reference via DOI
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="min-h-11 min-w-11 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* DOI Input Form */}
        <form onSubmit={handleResolveDoi} className="space-y-2">
          <label
            htmlFor="doi-modal-input"
            className="block text-sm font-semibold text-primary"
          >
            DOI or DOI Link
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              id="doi-modal-input"
              type="text"
              value={doiInput}
              onChange={(e) => {
                setDoiInput(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="e.g. 10.1038/s41586-020-2649-2 or https://doi.org/..."
              className="flex-1 min-h-11 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-mono font-normal text-primary outline-none focus:border-primary transition-colors"
              autoFocus
            />
            <button
              type="submit"
              disabled={isResolving || !doiInput.trim()}
              className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {isResolving ? (
                <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
              ) : (
                <MagnifyingGlassIcon className="w-4 h-4 shrink-0" />
              )}
              <span>{isResolving ? 'Resolving...' : 'Find DOI'}</span>
            </button>
          </div>
        </form>

        {/* Error State */}
        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-2.5 text-xs text-rose-700">
            <ExclamationTriangleIcon className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Resolving Skeleton */}
        {isResolving && (
          <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2.5 animate-pulse">
            <div className="h-3 w-24 bg-slate-200 rounded" />
            <div className="h-4 w-5/6 bg-slate-200 rounded" />
            <div className="h-3 w-2/3 bg-slate-200 rounded" />
            <div className="h-3 w-1/2 bg-slate-200 rounded" />
          </div>
        )}

        {/* Preview Card */}
        {previewArticle && !isResolving && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-primary">
                Reference Preview
              </span>
            </div>

            <div className="p-4 rounded-2xl border border-slate-300 bg-slate-50/60 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {previewArticle.year ? (
                  <span className="text-xs font-mono font-medium text-slate-600">
                    Year {previewArticle.year}
                  </span>
                ) : null}
                {previewArticle.citationCount > 0 && (
                  <span className="text-xs font-medium text-slate-600">
                    • {previewArticle.citationCount} Citations
                  </span>
                )}
                {previewArticle.isOpenAccess && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                    Open Access
                  </span>
                )}
              </div>

              <h4 className="text-sm font-bold text-primary leading-snug">
                {previewArticle.title}
              </h4>

              <p className="text-xs text-slate-600 font-medium leading-relaxed">
                {authorsText}
              </p>

              {previewArticle.venue && (
                <p className="text-xs text-primary/80 italic">
                  {previewArticle.venue}
                </p>
              )}

              {previewArticle.doi && (
                <p className="text-xs font-mono text-slate-500 break-all">
                  DOI: {previewArticle.doi}
                </p>
              )}

              {previewArticle.abstract && (
                <p className="text-xs text-slate-500 leading-relaxed line-clamp-3 pt-1 border-t border-slate-200">
                  {previewArticle.abstract}
                </p>
              )}
            </div>

            {isDuplicate && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2 text-xs text-amber-800">
                <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>This reference is already in your Relevant References list.</span>
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmAdd}
            disabled={!previewArticle || isDuplicate || isResolving || isSaving}
            className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isSaving && (
              <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            )}
            <span>{isSaving ? 'Adding...' : 'Confirm'}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default AddReferenceDoiModal;
