import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, MessageSquare, Sparkles } from 'lucide-react';

interface SectionHeadingOption {
  id: string;
  level: number;
  text: string;
}

interface MobileViewerBottomBarProps {
  mode: 'paged' | 'docx';
  unitLabel: string;
  currentUnit: number;
  totalUnits: number;
  loading?: boolean;
  onJumpToUnit: (unit: number) => void;
  docxHeadings?: SectionHeadingOption[];
  docxWordCount?: number;
  annotationsCount: number;
  sidebarOpen: boolean;
  sidebarTab: 'annotations' | 'ai';
  onOpenPanel: (tab: 'annotations' | 'ai') => void;
}

export const MobileViewerBottomBar: React.FC<MobileViewerBottomBarProps> = ({
  mode,
  unitLabel,
  currentUnit,
  totalUnits,
  loading = false,
  onJumpToUnit,
  docxHeadings = [],
  docxWordCount = 0,
  annotationsCount,
  sidebarOpen,
  sidebarTab,
  onOpenPanel,
}) => {
  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpDraft, setJumpDraft] = useState(String(currentUnit));

  const submitJump = () => {
    const parsed = parseInt(jumpDraft, 10);
    if (!isNaN(parsed)) {
      onJumpToUnit(parsed);
    }
    setJumpOpen(false);
  };

  return (
    <div className="shrink-0 bg-neutral-900 border-t border-neutral-800 px-2.5 py-2 z-30 relative">
      {jumpOpen && mode === 'paged' && (
        <div className="mb-2 p-2 rounded-xl bg-neutral-800 border border-neutral-700 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-neutral-300 shrink-0">
            Jump to {unitLabel}
          </span>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={totalUnits || 1}
              value={jumpDraft}
              onChange={(e) => setJumpDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitJump();
              }}
              className="w-16 text-center bg-neutral-900 border border-neutral-600 rounded-lg py-1 text-base font-mono text-neutral-100 focus:outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={submitJump}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
            >
              Go
            </button>
            <button
              type="button"
              onClick={() => setJumpOpen(false)}
              className="px-2.5 py-1.5 rounded-lg bg-neutral-700 text-neutral-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5 min-w-0">
        {mode === 'paged' ? (
          <div className="flex items-center bg-neutral-800 border border-neutral-700 rounded-xl p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onJumpToUnit(currentUnit - 1)}
              disabled={loading || currentUnit <= 1}
              className="inline-flex items-center gap-0.5 px-1.5 sm:px-2 py-1.5 rounded-lg hover:bg-neutral-700 disabled:opacity-35 text-xs font-semibold text-neutral-100 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setJumpDraft(String(currentUnit));
                setJumpOpen((prev) => !prev);
              }}
              className="px-2 py-1 text-xs font-mono font-bold text-neutral-100 hover:text-blue-300 cursor-pointer"
            >
              {currentUnit} / {totalUnits || 1}
            </button>

            <button
              type="button"
              onClick={() => onJumpToUnit(currentUnit + 1)}
              disabled={loading || currentUnit >= totalUnits}
              className="inline-flex items-center gap-0.5 px-1.5 sm:px-2 py-1.5 rounded-lg hover:bg-neutral-700 disabled:opacity-35 text-xs font-semibold text-neutral-100 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : docxHeadings.length > 0 ? (
          <select
            value={currentUnit}
            onChange={(e) => onJumpToUnit(Number(e.target.value))}
            className="min-w-0 flex-1 max-w-44 px-2.5 py-1.5 bg-neutral-800 border border-neutral-700 rounded-xl text-base md:text-xs font-semibold text-neutral-100 focus:outline-none focus:border-blue-500 cursor-pointer"
          >
            {docxHeadings.map((h, i) => (
              <option key={h.id} value={i + 1}>
                {`${'— '.repeat(Math.max(0, h.level - 1))}${h.text}`}
              </option>
            ))}
          </select>
        ) : (
          <span className="px-2.5 py-1.5 rounded-xl bg-neutral-800 border border-neutral-700 text-xs font-semibold text-neutral-300 shrink-0">
            {docxWordCount} words
          </span>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onOpenPanel('annotations')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
              sidebarOpen && sidebarTab === 'annotations'
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Notes ({annotationsCount})</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPanel('ai')}
            aria-label="AI Copilot"
            title="AI Copilot"
            className={`inline-flex items-center justify-center p-2 rounded-xl border transition-colors cursor-pointer ${
              sidebarOpen && sidebarTab === 'ai'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-neutral-800 border-neutral-700 text-emerald-400 hover:bg-neutral-700'
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default MobileViewerBottomBar;
