import React, { useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LibraryItem } from '@logic/types';
import { UI_TOKENS } from '@ui/styles/tokens';
import {
  XMarkIcon,
  SparklesIcon,
  ArrowPathIcon,
  CheckIcon,
} from '@heroicons/react/24/outline';

export interface ExtractedMetadataSnapshot extends Partial<LibraryItem> {
  literatureQuery?: string;
  youtubeQuery?: string;
  imageQuery?: string;
  keyqueries?: string[];
  keywords?: string[];
  labels?: string[];
  doi?: string;
  issn?: string;
  isbn?: string;
  pmid?: string;
  arxivId?: string;
  bibcode?: string;
  journalName?: string;
}

interface MetadataComparisonConfirmModalProps {
  isOpen: boolean;
  existingItem: LibraryItem;
  extractedMetadata: ExtractedMetadataSnapshot | null;
  onKeepExisting: () => void;
  onReplaceWithLatest: () => void;
  onCancel: () => void;
}

interface ComparisonRow {
  label: string;
  currentValue: string;
  latestValue: string;
  hasConflict: boolean;
}

const stripHtml = (val?: string): string =>
  String(val || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const formatVal = (val: unknown): string => {
  if (Array.isArray(val)) {
    return val.map((v) => String(v || '').trim()).filter(Boolean).join(', ');
  }
  return stripHtml(String(val || ''));
};

export const MetadataComparisonConfirmModal: React.FC<MetadataComparisonConfirmModalProps> = ({
  isOpen,
  existingItem,
  extractedMetadata,
  onKeepExisting,
  onReplaceWithLatest,
  onCancel,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onCancel]);

  const rows: ComparisonRow[] = useMemo(() => {
    if (!extractedMetadata) return [];

    const existingJournal =
      existingItem.journalName || existingItem.pubInfo?.journal || '';
    const existingDoi = existingItem.doi || existingItem.identifiers?.doi || '';
    const existingKeywords = existingItem.tags?.keywords || [];
    const existingLabels = existingItem.tags?.labels || [];
    const existingRefsCount =
      existingItem.supportingReferences?.structuredReferences?.length ||
      existingItem.supportingReferences?.references?.length ||
      0;
    const newRefsCount =
      extractedMetadata.supportingReferences?.structuredReferences?.length ||
      extractedMetadata.supportingReferences?.references?.length ||
      0;

    const candidates: Array<{ label: string; cur: string; next: string }> = [
      { label: 'Title', cur: formatVal(existingItem.title), next: formatVal(extractedMetadata.title) },
      { label: 'Authors', cur: formatVal(existingItem.authors), next: formatVal(extractedMetadata.authors) },
      { label: 'Category', cur: formatVal(existingItem.category), next: formatVal(extractedMetadata.category) },
      { label: 'Topic', cur: formatVal(existingItem.topic), next: formatVal(extractedMetadata.topic) },
      { label: 'Sub-Topic', cur: formatVal(existingItem.subTopic), next: formatVal(extractedMetadata.subTopic) },
      { label: 'Year', cur: formatVal(existingItem.year), next: formatVal(extractedMetadata.year) },
      { label: 'Publisher', cur: formatVal(existingItem.publisher), next: formatVal(extractedMetadata.publisher) },
      { label: 'Journal', cur: formatVal(existingJournal), next: formatVal(extractedMetadata.journalName) },
      { label: 'DOI', cur: formatVal(existingDoi), next: formatVal(extractedMetadata.doi) },
      {
        label: 'Abstract / Summary',
        cur: formatVal(existingItem.abstract).slice(0, 180),
        next: formatVal(extractedMetadata.abstract).slice(0, 180),
      },
      { label: 'Keywords', cur: formatVal(existingKeywords), next: formatVal(extractedMetadata.keywords) },
      { label: 'Labels', cur: formatVal(existingLabels), next: formatVal(extractedMetadata.labels) },
      {
        label: 'Supporting References',
        cur: existingRefsCount > 0 ? `${existingRefsCount} references` : '',
        next: newRefsCount > 0 ? `${newRefsCount} new references` : '',
      },
    ];

    return candidates
      .filter((c) => c.next && c.cur.toLowerCase() !== c.next.toLowerCase())
      .map((c) => ({
        label: c.label,
        currentValue: c.cur || 'Empty',
        latestValue: c.next,
        hasConflict: Boolean(c.cur),
      }));
  }, [existingItem, extractedMetadata]);

  if (!isOpen || !extractedMetadata || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="metadata-comparison-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-modal flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className={UI_TOKENS.modal.header}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
              <SparklesIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 id="metadata-comparison-modal-title" className={UI_TOKENS.typography.h4}>
                Extracted Metadata Review
              </h3>
              <p className="text-xs text-slate-500">
                Choose whether to retain your existing metadata or replace it with the latest analysis.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className={UI_TOKENS.button.icon}
            aria-label="Close"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-3 bg-slate-50/40">
          <div className="p-3.5 rounded-2xl bg-sky-50/70 border border-sky-200 text-xs text-slate-700 leading-relaxed">
            New document content has been analyzed. Selecting <strong>Keep Existing Metadata</strong> preserves all fields you already entered while still filling empty gaps and updating your hidden search index. Selecting <strong>Replace with Latest</strong> updates metadata and recommendations from this new extraction.
          </div>

          {rows.length === 0 ? (
            <div className="p-4 rounded-2xl bg-white border border-slate-200 text-xs text-slate-600 text-center">
              All extracted metadata matches your existing entry. Hidden search keyqueries and extracted text will be updated safely.
            </div>
          ) : (
            <div className="space-y-2.5">
              {rows.map((row) => (
                <div
                  key={row.label}
                  className="bg-white rounded-2xl border border-slate-200 p-3.5 space-y-2 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-primary">
                      {row.label}
                    </span>
                    <span
                      className={
                        row.hasConflict ? UI_TOKENS.badge.secondary : UI_TOKENS.badge.success
                      }
                    >
                      {row.hasConflict ? 'Existing vs New' : 'New Field'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                      <p className="text-xs font-semibold text-slate-500 mb-1">
                        Current Metadata
                      </p>
                      <p className="text-slate-700 leading-relaxed break-words">
                        {row.currentValue}
                      </p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-sky-50/60 border border-sky-200">
                      <p className="text-xs font-semibold text-primary mb-1">
                        Latest Extraction
                      </p>
                      <p className="text-slate-800 font-medium leading-relaxed break-words">
                        {row.latestValue}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 bg-white flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className={UI_TOKENS.button.ghost}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onKeepExisting}
            className={UI_TOKENS.button.outline}
          >
            <CheckIcon className="w-4 h-4 shrink-0" />
            <span>Keep Existing Metadata</span>
          </button>
          <button
            type="button"
            onClick={onReplaceWithLatest}
            className={UI_TOKENS.button.primary}
          >
            <ArrowPathIcon className="w-4 h-4 shrink-0" />
            <span>Replace with Latest</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default MetadataComparisonConfirmModal;
