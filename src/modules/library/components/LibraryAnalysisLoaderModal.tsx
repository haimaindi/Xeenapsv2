import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { DnaLoader } from '@ui/components/common/loaders';

interface LibraryAnalysisLoaderModalProps {
  isOpen: boolean;
  onCancel: () => void;
}

const LOOPING_TEXTS = ['Analyzing..', 'Thinking..', 'Processing..'];

export const LibraryAnalysisLoaderModal: React.FC<LibraryAnalysisLoaderModalProps> = ({
  isOpen,
  onCancel,
}) => {
  const [textIndex, setTextIndex] = useState(0);

  useEffect(() => {
    if (!isOpen) {
      setTextIndex(0);
      return;
    }
    const interval = setInterval(() => {
      setTextIndex((prev) => (prev + 1) % LOOPING_TEXTS.length);
    }, 1600);

    return () => clearInterval(interval);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Content Analysis"
    >
      <div
        data-tour="library-form-loader"
        className="relative bg-white rounded-2xl p-6 sm:p-7 max-w-sm w-full shadow-2xl border border-slate-200/90 flex flex-col items-center justify-center text-center gap-5"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Small Horizontal DNA Loader */}
        <div className="flex items-center justify-center pt-1">
          <DnaLoader
            size="sm"
            orientation="horizontal"
            tone="primary"
            rungs={10}
            showRungs={true}
          />
        </div>

        {/* Looping Status Text (No Body Text) */}
        <div className="min-h-[28px] flex items-center justify-center">
          <p className="text-base font-bold text-primary tracking-wide transition-all duration-300">
            {LOOPING_TEXTS[textIndex]}
          </p>
        </div>

        {/* Cancel Button */}
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center justify-center px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition-all cursor-pointer shadow-sm active:scale-95 focus:outline-none focus:ring-2 focus:ring-rose-400/50"
        >
          <span>Cancel</span>
        </button>
      </div>
    </div>,
    document.body
  );
};

export default LibraryAnalysisLoaderModal;
