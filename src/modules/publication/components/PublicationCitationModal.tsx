import React, { useEffect, useState } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { PublicationItem } from '@logic/types';
import { showXeenapsToast } from '@logic/utils';
import {
  formatApaCitation,
  formatVancouverCitation,
} from '../utils/publicationHelpers';

interface PublicationCitationModalProps {
  publication: PublicationItem | null;
  onClose: () => void;
}

export const PublicationCitationModal: React.FC<PublicationCitationModalProps> = ({
  publication,
  onClose,
}) => {
  const [copiedFormat, setCopiedFormat] = useState<'APA' | 'VANCOUVER' | null>(null);

  useEffect(() => {
    if (!publication) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [publication, onClose]);

  if (!publication) return null;

  const apaText = formatApaCitation(publication);
  const vancouverText = formatVancouverCitation(publication);

  const handleCopy = async (format: 'APA' | 'VANCOUVER', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFormat(format);
      showXeenapsToast('success', `${format} citation copied to clipboard.`);
      window.setTimeout(() => setCopiedFormat(null), 2000);
    } catch {
      showXeenapsToast('error', 'Failed to copy citation.');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full overflow-hidden max-h-modal flex flex-col"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <h3 className="text-lg font-bold text-primary">Generate Citation</h3>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center gap-1.5 min-h-11 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
          >
            <XMarkIcon className="w-4 h-4 shrink-0" />
            <span>Close</span>
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-primary">APA (7th Edition)</span>
              <button
                type="button"
                onClick={() => void handleCopy('APA', apaText)}
                className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
              >
                {copiedFormat === 'APA' ? 'Copied' : 'Copy APA'}
              </button>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed select-all break-words">
              {apaText}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-bold text-primary">Vancouver</span>
              <button
                type="button"
                onClick={() => void handleCopy('VANCOUVER', vancouverText)}
                className="inline-flex items-center justify-center min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors cursor-pointer"
              >
                {copiedFormat === 'VANCOUVER' ? 'Copied' : 'Copy Vancouver'}
              </button>
            </div>
            <p className="text-sm text-slate-700 leading-relaxed select-all break-words">
              {vancouverText}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PublicationCitationModal;
