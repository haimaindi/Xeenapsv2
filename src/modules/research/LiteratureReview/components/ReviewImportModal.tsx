import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Upload, X, FileSpreadsheet } from 'lucide-react';
import {
  ParsedCitationCandidate,
  parseBibtexContent,
  parseCsvCitationContent,
  parseRisContent,
} from '@logic/utils/reviewCitationFileParser';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { StandardButton } from '@ui/components/common/ButtonComponents';

interface ReviewImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportCandidates: (
    candidates: ParsedCitationCandidate[],
    sourceOrigin: 'import_ris' | 'import_bib' | 'import_csv',
    runDedupe: boolean
  ) => void;
}

export const ReviewImportModal: React.FC<ReviewImportModalProps> = ({
  isOpen,
  onClose,
  onImportCandidates,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [sourceOrigin, setSourceOrigin] = useState<'import_ris' | 'import_bib' | 'import_csv'>(
    'import_ris'
  );
  const [candidates, setCandidates] = useState<ParsedCitationCandidate[]>([]);
  const [autoDedupe, setAutoDedupe] = useState(true);

  const handleFileSelected = async (file: File) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (!ext || !['ris', 'bib', 'bibtex', 'csv'].includes(ext)) {
      showXeenapsToast('warning', 'Supported formats: .ris, .bib, or .csv citation exports.');
      return;
    }
    const text = await file.text();
    let parsed: ParsedCitationCandidate[] = [];
    let origin: 'import_ris' | 'import_bib' | 'import_csv' = 'import_ris';

    if (ext === 'ris') {
      parsed = parseRisContent(text);
      origin = 'import_ris';
    } else if (ext === 'bib' || ext === 'bibtex') {
      parsed = parseBibtexContent(text);
      origin = 'import_bib';
    } else {
      parsed = parseCsvCitationContent(text);
      origin = 'import_csv';
    }

    setFileName(file.name);
    setSourceOrigin(origin);
    setCandidates(parsed);
    if (parsed.length === 0) {
      showXeenapsToast('warning', 'No valid citation records detected in the uploaded file.');
    }
  };

  const handleImport = () => {
    if (candidates.length === 0) return;
    onImportCandidates(candidates, sourceOrigin, autoDedupe);
    showXeenapsToast(
      'success',
      `Staged ${candidates.length} citation record(s) into screening queue.`
    );
    setCandidates([]);
    setFileName('');
    onClose();
  };

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
      <div className="w-full max-w-xl bg-white rounded-2xl border border-slate-200 shadow-xl overflow-hidden flex flex-col xeenaps-modal-fit">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="w-4 h-4 text-primary shrink-0" />
            <h3 className="text-base font-bold text-primary tracking-tight truncate">
              Bulk Import Citations (.ris / .bib / .csv)
            </h3>
          </div>
          <StandardButton
            variant="secondary"
            size="compact"
            onClick={onClose}
            icon={<X className="w-4 h-4 shrink-0" />}
          >
            Close
          </StandardButton>
        </div>

        <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
          <p className="text-xs font-normal text-slate-600 leading-relaxed">
            Bulk exports from Scopus, PubMed, Web of Science, or OpenAlex stay isolated inside this review project for screening without cluttering your Library.
          </p>

          <label className="flex flex-col items-center justify-center text-center p-6 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/80 hover:border-primary hover:bg-sky-50/40 transition-colors cursor-pointer">
            <Upload className="w-5 h-5 text-primary mb-2" />
            <span className="text-sm font-bold text-primary break-words">
              {fileName || 'Upload Citation File (.ris, .bib, .csv)'}
            </span>
            <span className="text-xs text-slate-500 mt-1">
              Click to select file from your computer
            </span>
            <input
              ref={inputRef}
              type="file"
              accept=".ris,.bib,.bibtex,.csv"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void handleFileSelected(f);
              }}
            />
          </label>

          {candidates.length > 0 && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-primary tabular-nums">
                  Parsed {candidates.length} candidate record(s)
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoDedupe}
                    onChange={(e) => setAutoDedupe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 accent-primary"
                  />
                  <span>Run duplicate scan automatically</span>
                </label>
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {candidates.slice(0, 5).map((c, idx) => (
                  <div
                    key={idx}
                    className="text-xs text-slate-700 bg-white p-2 rounded-lg border border-slate-100 truncate"
                  >
                    <span className="font-mono font-normal tabular-nums text-slate-400 mr-1.5">
                      {c.year || 'n.d.'}
                    </span>
                    {c.title}
                  </div>
                ))}
                {candidates.length > 5 && (
                  <p className="text-xs text-slate-500 font-normal tabular-nums">
                    +{candidates.length - 5} more records ready for screening
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
            <StandardButton variant="secondary" size="md" onClick={onClose}>
              Cancel
            </StandardButton>
            <StandardButton
              variant="primary"
              size="md"
              disabled={candidates.length === 0}
              onClick={handleImport}
            >
              {`Stage ${candidates.length > 0 ? `${candidates.length} ` : ''}Records`}
            </StandardButton>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ReviewImportModal;
