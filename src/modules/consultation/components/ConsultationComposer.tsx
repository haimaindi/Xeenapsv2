import React, { useEffect, useRef } from 'react';
import { useViewport } from '@logic/hooks/useViewport';
import {
  ChatBubbleLeftRightIcon,
  MagnifyingGlassIcon,
  PaperAirplaneIcon,
  StopIcon,
} from '@heroicons/react/24/outline';

export type ConsultationComposerMode = 'chat' | 'verbatim';

interface ConsultationComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  isDisabled: boolean;
  mode?: ConsultationComposerMode;
  onModeChange?: (mode: ConsultationComposerMode) => void;
}

export const ConsultationComposer: React.FC<ConsultationComposerProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  isDisabled,
  mode = 'chat',
  onModeChange,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { isMobile } = useViewport();

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (isMobile) {
      el.style.height = '';
      return;
    }
    el.style.height = 'auto';
    const rootFontSize =
      typeof window !== 'undefined'
        ? parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
        : 16;
    const remHeight = Math.min(Math.max(el.scrollHeight / rootFontSize, 2.125), 8);
    el.style.height = `${remHeight}rem`;
  }, [value, isMobile]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && value.trim() && !isDisabled) {
        onSend();
      }
    }
  };

  const isVerbatim = mode === 'verbatim';

  return (
    <div
      data-tour="library-consult-composer"
      className="border-t border-slate-100 bg-white px-3 md:px-6 py-2 md:py-2.5 shrink-0"
    >
      <div className="max-w-5xl mx-auto w-full space-y-1.5 md:space-y-2">
        {onModeChange && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => onModeChange('chat')}
                className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  !isVerbatim
                    ? 'bg-white text-primary shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                <ChatBubbleLeftRightIcon className="w-4 h-4" />
                <span>Ask Consultant</span>
              </button>
              <button
                type="button"
                disabled={isStreaming}
                onClick={() => onModeChange('verbatim')}
                className={`min-h-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                  isVerbatim
                    ? 'bg-primary text-white shadow-sm'
                    : 'text-slate-600 hover:text-primary'
                }`}
              >
                <MagnifyingGlassIcon className="w-4 h-4" />
                <span>Find Verbatim Quotes</span>
              </button>
            </div>
            {isVerbatim && (
              <span className="text-xs text-slate-500">
                Scans document text for exact word-for-word evidence
              </span>
            )}
          </div>
        )}

        <div className="flex items-end gap-2 p-1.5 rounded-xl border border-slate-200 bg-slate-50 focus-within:bg-white focus-within:border-primary focus-within:ring-1 focus-within:ring-primary transition-colors">
          <textarea
            ref={textareaRef}
            rows={isMobile ? 2 : 1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isDisabled}
            placeholder={
              isVerbatim
                ? 'Describe the concept, claim, or evidence to find verbatim quotes...'
                : 'Ask a question...'
            }
            className={`flex-1 bg-transparent px-2.5 text-base text-slate-900 placeholder-slate-400 focus:outline-none resize-none overflow-y-auto leading-snug ${
              isMobile ? 'h-14 max-h-14 py-1.5' : 'py-2 max-h-32'
            }`}
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold transition-colors shrink-0 cursor-pointer"
            >
              <StopIcon className="w-4 h-4" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              disabled={!value.trim() || isDisabled}
              className="min-h-11 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark disabled:opacity-40 text-white text-sm font-semibold transition-colors shrink-0 cursor-pointer"
            >
              {isVerbatim ? (
                <MagnifyingGlassIcon className="w-4 h-4" />
              ) : (
                <PaperAirplaneIcon className="w-4 h-4" />
              )}
              <span>{isVerbatim ? 'Find Quotes' : 'Send'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default ConsultationComposer;
