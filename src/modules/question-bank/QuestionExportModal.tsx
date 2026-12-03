import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { LibraryItem, QuestionItem } from '@logic/types';
import {
  exportQuestionSet,
  QuestionExportFormat,
} from '@logic/services/QuestionExportService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { isDemoLibraryId } from '@modules/library/libraryDemoFixtures';

interface QuestionExportModalProps {
  isOpen: boolean;
  questions: QuestionItem[];
  defaultTitle?: string;
  sourceCollections?: LibraryItem[];
  onClose: () => void;
}

const FORMAT_OPTIONS: {
  id: QuestionExportFormat;
  label: string;
  ext: string;
  description: string;
}[] = [
  {
    id: 'pdf',
    label: 'PDF Exam Sheet',
    ext: '.pdf',
    description: 'Printable layout with optional answer key page',
  },
  {
    id: 'docx',
    label: 'Word Document',
    ext: '.docx',
    description: 'Editable exam paper for Microsoft Word & Google Docs',
  },
  {
    id: 'xlsx',
    label: 'Excel Workbook',
    ext: '.xlsx',
    description: 'Structured table ready for bulk LMS / import',
  },
  {
    id: 'csv',
    label: 'CSV Spreadsheet',
    ext: '.csv',
    description: 'Comma-separated file for universal upload',
  },
];

export const QuestionExportModal: React.FC<QuestionExportModalProps> = ({
  isOpen,
  questions,
  defaultTitle = 'Question Bank Exam',
  sourceCollections = [],
  onClose,
}) => {
  const [format, setFormat] = useState<QuestionExportFormat>('pdf');
  const [title, setTitle] = useState<string>(defaultTitle);
  const [includeAnswerKey, setIncludeAnswerKey] = useState<boolean>(true);
  const [includeExplanations, setIncludeExplanations] = useState<boolean>(true);
  const [includeBloomLevel, setIncludeBloomLevel] = useState<boolean>(true);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setTitle(defaultTitle || 'Question Bank Exam');
    }
  }, [isOpen, defaultTitle]);

  if (!isOpen || typeof document === 'undefined') return null;

  const isDemoMode = sourceCollections.some((c) => isDemoLibraryId(c.id));

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode || questions.length === 0 || isExporting) return;

    setIsExporting(true);
    try {
      await exportQuestionSet(questions, {
        format,
        title: title.trim() || 'Question Bank Exam',
        includeAnswerKey,
        includeExplanations: includeAnswerKey ? includeExplanations : false,
        includeBloomLevel,
        sourceCollections,
      });
      showXeenapsToast('success', `Exported ${questions.length} question(s) as ${format.toUpperCase()}.`);
      onClose();
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Export failed.');
    } finally {
      setIsExporting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        data-tour="library-qb-export-modal"
        className="bg-white w-full max-w-lg rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-modal overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-primary tracking-tight">
              Export Questions
            </h3>
            <p className="text-xs text-slate-500 font-medium mt-0.5 tabular-nums">
              {questions.length} question{questions.length === 1 ? '' : 's'} selected
            </p>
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

        <form onSubmit={handleExport} className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-primary">
                Document Title
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Exam or Question Set Title"
                className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                required
              />
            </div>

            <div className="space-y-2">
              <label className="block text-sm font-semibold text-primary">
                Export Format
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FORMAT_OPTIONS.map((opt) => {
                  const selected = format === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFormat(opt.id)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-primary bg-sky-50/70 text-primary'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      <div className="text-sm font-bold">
                        {opt.label}{' '}
                        <span className="text-slate-400 font-mono text-xs font-normal">({opt.ext})</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                        {opt.description}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <label className="block text-sm font-semibold text-primary">
                Included Content
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-300 transition-colors">
                <input
                  type="checkbox"
                  checked={includeAnswerKey}
                  onChange={(e) => setIncludeAnswerKey(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                />
                <div>
                  <span className="block text-sm font-semibold text-primary">
                    Include Answer Key
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Uncheck to export a clean student exam sheet without answers.
                  </span>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-3 rounded-xl border border-slate-200 transition-opacity ${
                  includeAnswerKey
                    ? 'cursor-pointer hover:border-slate-300'
                    : 'opacity-50 cursor-not-allowed'
                }`}
              >
                <input
                  type="checkbox"
                  checked={includeAnswerKey && includeExplanations}
                  disabled={!includeAnswerKey}
                  onChange={(e) => setIncludeExplanations(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                />
                <div>
                  <span className="block text-sm font-semibold text-primary">
                    Include Per-Option Explanations &amp; Evidence
                  </span>
                  <span className="block text-xs text-slate-500 mt-0.5">
                    Include rationale for the correct key, all 4 distractors, and verbatim PDF quote.
                  </span>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 cursor-pointer hover:border-slate-300 transition-colors">
                <input
                  type="checkbox"
                  checked={includeBloomLevel}
                  onChange={(e) => setIncludeBloomLevel(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                />
                <div>
                  <span className="block text-sm font-semibold text-primary">
                    Show Bloom Taxonomy Level &amp; Topic Label
                  </span>
                </div>
              </label>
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
              disabled={questions.length === 0 || isExporting}
              className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
            >
              {isExporting ? 'Exporting...' : `Export ${format.toUpperCase()}`}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};

export default QuestionExportModal;
