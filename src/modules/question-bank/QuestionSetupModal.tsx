import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckIcon, XMarkIcon } from '@heroicons/react/24/outline';
import {
  BloomsLevel,
  QuestionBloomSelectionMode,
  QuestionGenerationConfig,
} from '@logic/types';
import { SUPPORTED_LANGUAGES } from '@logic/constants';
import { FormDropdown } from '@ui/components/common/FormDropdown';

const BLOOM_LEVEL_META: {
  level: BloomsLevel;
  code: string;
  label: string;
  hint: string;
}[] = [
  { level: BloomsLevel.C1_REMEMBER, code: 'C1', label: 'Remember', hint: 'Fact recall & terminology' },
  { level: BloomsLevel.C2_UNDERSTAND, code: 'C2', label: 'Understand', hint: 'Conceptual interpretation' },
  { level: BloomsLevel.C3_APPLY, code: 'C3', label: 'Apply', hint: 'Case vignette & execution' },
  { level: BloomsLevel.C4_ANALYZE, code: 'C4', label: 'Analyze', hint: 'Vignette & root-cause analysis' },
  { level: BloomsLevel.C5_EVALUATE, code: 'C5', label: 'Evaluate', hint: 'Vignette & critical judgment' },
  { level: BloomsLevel.C6_CREATE, code: 'C6', label: 'Create', hint: 'Vignette & experimental design' },
];

interface QuestionSetupModalProps {
  isOpen?: boolean;
  mode?: 'generate' | 'simulate';
  sourceTitle?: string;
  questionPoolCount?: number;
  isGenerating?: boolean;
  onClose: () => void;
  onGenerateAi?: (config: QuestionGenerationConfig) => Promise<void> | void;
  onStart?: (options?: { scoreEnabled: boolean; shuffle: boolean }) => void;
}

export const QuestionSetupModal: React.FC<QuestionSetupModalProps> = ({
  isOpen = true,
  mode = 'generate',
  sourceTitle = '',
  questionPoolCount = 0,
  isGenerating = false,
  onClose,
  onGenerateAi,
  onStart,
}) => {
  const [bloomMode, setBloomMode] = useState<QuestionBloomSelectionMode>('specific');
  const [selectedLevels, setSelectedLevels] = useState<BloomsLevel[]>([
    BloomsLevel.C2_UNDERSTAND,
    BloomsLevel.C3_APPLY,
  ]);
  const [count, setCount] = useState<number>(3);
  const [language, setLanguage] = useState<string>('en');
  const [customLabel, setCustomLabel] = useState<string>('');
  const [customPrompt, setCustomPrompt] = useState<string>('');

  // Simulation setup state
  const [scoreEnabled, setScoreEnabled] = useState<boolean>(true);
  const [shuffleOrder, setShuffleOrder] = useState<boolean>(false);

  const languageOptions = useMemo(
    () =>
      SUPPORTED_LANGUAGES.map((lang) => ({
        label: lang.name,
        value: lang.code,
      })),
    []
  );

  const minQuestions = useMemo(() => {
    if (bloomMode === 'all') return 6;
    if (bloomMode === 'random') return 1;
    return Math.max(1, selectedLevels.length);
  }, [bloomMode, selectedLevels.length]);

  useEffect(() => {
    setCount((prev) => Math.min(20, Math.max(minQuestions, prev)));
  }, [minQuestions]);

  if (!isOpen || typeof document === 'undefined') return null;

  const toggleLevel = (lvl: BloomsLevel) => {
    setBloomMode('specific');
    setSelectedLevels((prev) => {
      if (prev.includes(lvl)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== lvl);
      }
      return [...prev, lvl];
    });
  };

  const handleSelectMode = (nextMode: QuestionBloomSelectionMode) => {
    setBloomMode(nextMode);
    if (nextMode === 'all') {
      setSelectedLevels(BLOOM_LEVEL_META.map((b) => b.level));
    }
  };

  const handleGenerateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onGenerateAi || isGenerating) return;

    const effectiveCount = Math.min(20, Math.max(minQuestions, count));
    await onGenerateAi({
      mode: bloomMode,
      selectedLevels:
        bloomMode === 'all'
          ? BLOOM_LEVEL_META.map((b) => b.level)
          : bloomMode === 'random'
          ? []
          : selectedLevels,
      count: effectiveCount,
      language,
      customPrompt: customPrompt.trim(),
      customLabel: customLabel.trim(),
    });
  };

  const handleSimulateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onStart?.({ scoreEnabled, shuffle: shuffleOrder });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 md:p-6"
      onClick={isGenerating ? undefined : onClose}
    >
      <div
        data-tour="library-qb-setup-modal"
        className={`bg-white w-full rounded-2xl border border-slate-200 shadow-xl flex flex-col max-h-modal overflow-hidden ${
          mode === 'generate' ? 'max-w-2xl' : 'max-w-md'
        }`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 md:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0 rounded-t-2xl bg-white">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-primary tracking-tight">
                {mode === 'generate' ? 'Generate Exam Questions' : 'Configure Exam Simulation'}
              </h3>
              {sourceTitle && (
                <p className="text-xs text-slate-500 font-medium truncate mt-0.5">
                  {sourceTitle}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isGenerating}
              className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
              aria-label="Close"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          {mode === 'simulate' ? (
            <form onSubmit={handleSimulateSubmit} className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-4">
                <p className="text-sm text-slate-600 leading-relaxed">
                  Prepare CBT simulation for{' '}
                  <span className="font-bold text-primary tabular-nums">
                    {questionPoolCount}
                  </span>{' '}
                  selected question{questionPoolCount === 1 ? '' : 's'}.
                </p>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-primary/50 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={scoreEnabled}
                    onChange={(e) => setScoreEnabled(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-primary">
                      Calculate Feedback Score
                    </span>
                    <span className="block text-xs text-slate-500 mt-0.5">
                      Show accuracy percentage and Bloom breakdown when you finish the simulation.
                    </span>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 hover:border-primary/50 cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={shuffleOrder}
                    onChange={(e) => setShuffleOrder(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-slate-300 text-primary focus:ring-primary"
                  />
                  <div>
                    <span className="block text-sm font-semibold text-primary">
                      Shuffle Question Order
                    </span>
                    <span className="block text-xs text-slate-500 mt-0.5">
                      Randomize question sequence for realistic exam readiness check.
                    </span>
                  </div>
                </label>
              </div>

              <div className="shrink-0 px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 rounded-b-2xl">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={questionPoolCount === 0}
                  className="min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  Start Simulation
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleGenerateSubmit} className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-y-auto p-5 md:p-6 space-y-4">
                {/* Bloom Preset Strategy */}
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <label className="block text-sm font-semibold text-primary">
                      Bloom&apos;s Taxonomy Preset
                    </label>
                    <div className="w-full sm:w-auto flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleSelectMode('specific')}
                        className={`flex-1 sm:flex-none min-h-11 px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          bloomMode === 'specific'
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-primary/50'
                        }`}
                      >
                        Custom Select
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectMode('all')}
                        className={`flex-1 sm:flex-none min-h-11 px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          bloomMode === 'all'
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-primary/50'
                        }`}
                      >
                        All (C1–C6)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectMode('random')}
                        className={`flex-1 sm:flex-none min-h-11 px-3 py-1.5 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                          bloomMode === 'random'
                            ? 'bg-primary text-white border-primary'
                            : 'bg-white text-slate-600 border-slate-200 hover:border-primary/50'
                        }`}
                      >
                        Random AI
                      </button>
                    </div>
                  </div>

                  {bloomMode !== 'random' ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {BLOOM_LEVEL_META.map((item) => {
                        const isSelected =
                          bloomMode === 'all' || selectedLevels.includes(item.level);
                        return (
                          <button
                            key={item.code}
                            type="button"
                            onClick={() => toggleLevel(item.level)}
                            className={`flex items-start gap-2.5 p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-primary bg-sky-50/70 text-primary'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                            }`}
                          >
                            <div
                              className={`w-4 h-4 mt-0.5 rounded flex items-center justify-center border shrink-0 ${
                                isSelected
                                  ? 'bg-primary border-primary text-white'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {isSelected && <CheckIcon className="w-3 h-3 stroke-2" />}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold leading-tight">
                                {item.code} · {item.label}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5 leading-snug">
                                {item.hint}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 text-sm text-slate-600 leading-relaxed">
                      AI will automatically balance cognitive levels across C1–C6 based on the concepts and evidence density of this source document.
                    </div>
                  )}
                </div>

                {/* Count & Language */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-sm font-semibold text-primary">
                        Number of Questions
                      </label>
                      <span className="text-xs font-medium text-slate-500 tabular-nums">
                        Min {minQuestions} · Max 20
                      </span>
                    </div>
                    <input
                      type="number"
                      min={minQuestions}
                      max={20}
                      value={count}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (Number.isNaN(val)) {
                          setCount(minQuestions);
                        } else {
                          setCount(Math.min(20, Math.max(minQuestions, val)));
                        }
                      }}
                      className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-semibold text-slate-800 tabular-nums focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                    />
                    <p className="text-xs text-slate-500 leading-snug">
                      {bloomMode === 'specific' && selectedLevels.length > 1
                        ? `Minimum ${minQuestions} questions ensures every selected level appears at least once.`
                        : bloomMode === 'all'
                        ? 'Minimum 6 questions covers all levels C1 through C6.'
                        : 'Choose between 1 and 20 MCQ items per batch.'}
                    </p>
                  </div>

                  <FormDropdown
                    label="Output Language"
                    options={languageOptions}
                    value={language}
                    onChange={(val) => setLanguage(val)}
                    allowCustom={false}
                    isMulti={false}
                    disabled={isGenerating}
                    placeholder="Select language"
                  />
                </div>

                {/* Optional Custom Label */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-primary">
                    Topic Label <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    placeholder="e.g. Midterm Prep · Chapter 3 Pathophysiology"
                    className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors"
                  />
                </div>

                {/* Custom Prompt */}
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-primary">
                    Custom Instructions / Prompt <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <textarea
                    rows={3}
                    value={customPrompt}
                    onChange={(e) => setCustomPrompt(e.target.value)}
                    placeholder="Specify focus topics, clinical/practical context, or specific sections to emphasize..."
                    className="w-full px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl text-base font-normal text-slate-800 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 transition-colors resize-y"
                  />
                </div>

                {/* Pedagogy & Draft Notice */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 text-sm text-slate-600 leading-relaxed">
                  Every generated item includes 5 options (A–E), realistic scenarios/vignettes for C3–C6, full per-option explanations grounded in document evidence, and verbatim PDF citations. Questions stay in local memory for simulation &amp; review until you save them.
                </div>
              </div>

              <div className="shrink-0 px-5 md:px-6 py-3.5 border-t border-slate-200 bg-slate-50/70 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 rounded-b-2xl">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isGenerating}
                  className="w-full sm:w-auto min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-xl font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isGenerating}
                  className="w-full sm:w-auto min-h-11 px-5 py-2 bg-primary hover:bg-primary-dark text-white rounded-xl font-bold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {isGenerating ? 'Generating Questions...' : `Generate ${count} Questions`}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>,
    document.body
  );
};

export default QuestionSetupModal;
