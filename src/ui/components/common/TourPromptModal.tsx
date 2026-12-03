import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';
import { XMarkIcon } from '@heroicons/react/24/outline';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { StandardButton } from '@ui/components/common/ButtonComponents';

export const TourPromptModal: React.FC = () => {
  const { promptState, closePrompt, startTour } = useGuidedTour();
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    setDontShowAgain(false);
  }, [promptState?.tour.tourId, promptState?.mode]);

  useEffect(() => {
    if (!promptState) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closePrompt({ dismissForever: dontShowAgain });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [promptState, closePrompt, dontShowAgain]);

  if (!promptState || typeof document === 'undefined') return null;

  const { tour, mode } = promptState;
  const isReplay = mode === 'replay';

  const modalContent = (
    <div
      className="fixed inset-0 xeenaps-tour-prompt bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 safe-area-shell"
      role="dialog"
      aria-modal="true"
      aria-labelledby="xeenaps-tour-prompt-title"
      onClick={() => closePrompt({ dismissForever: dontShowAgain })}
    >
      <div
        className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl max-h-modal overflow-y-auto overflow-x-hidden p-5 sm:p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <h3
              id="xeenaps-tour-prompt-title"
              className="text-lg font-bold text-primary leading-snug"
            >
              {isReplay ? `Start ${tour.title}?` : tour.title}
            </h3>
          </div>

          <button
            type="button"
            onClick={() => closePrompt({ dismissForever: dontShowAgain })}
            aria-label="Close guide dialog"
            className="min-h-11 min-w-11 -mr-2 -mt-2 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-primary hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed max-w-prose">
          {isReplay
            ? 'Would you like to start the step-by-step walkthrough for this module? It will highlight each key feature and explain how it connects with the rest of your workspace.'
            : tour.subtitle}
        </p>

        {!isReplay && (
          <label className="flex items-center gap-2.5 min-h-11 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => setDontShowAgain(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary shrink-0 cursor-pointer"
            />
            <span className="text-sm text-slate-700 font-medium">
              Don't show this prompt automatically again
            </span>
          </label>
        )}

        <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-1">
          <StandardButton
            variant="secondary"
            onClick={() => closePrompt({ dismissForever: dontShowAgain })}
          >
            {isReplay ? 'Cancel' : 'Maybe Later'}
          </StandardButton>
          <StandardButton
            variant="primary"
            onClick={() => void startTour(tour.tourId)}
          >
            Start Tour
          </StandardButton>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};

export default TourPromptModal;
