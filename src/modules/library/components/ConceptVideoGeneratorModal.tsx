import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FilmIcon,
  SparklesIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  ConceptVideoItem,
  ConceptVideoTheme,
  LibraryItem,
} from '@logic/types';
import { AUDIO_LANGUAGE_OPTIONS } from '@logic/services/audioScriptAiService';
import {
  buildConceptVideoSuggestions,
  ConceptVideoDepth,
  ConceptVideoVoiceMode,
  generateConceptVideoProject,
} from '@logic/services/conceptVideoAiService';
import { useAsyncWorkflow, useGameLoaderState } from '@logic/hooks';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  promptExperimentalAiBetaConfirmation,
  promptTtsFallbackConfirmation,
} from '@logic/utils/confirmUtils';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import {
  deleteFileFromS3Node,
  resolveS3ConfigForFile,
} from '@logic/services/s3StorageService';
import { isValidS3AssetKey } from '@logic/services/unifiedStorageService';
import { FormDropdown } from '@ui/components/common/FormComponents';
import { FullscreenGameLoader } from '@ui/components/common/loaders';

interface ConceptVideoGeneratorModalProps {
  isOpen: boolean;
  item: LibraryItem;
  onClose: () => void;
  onCreatedConceptVideo: (video: ConceptVideoItem) => Promise<void>;
}

const THEME_OPTIONS: Array<{ value: ConceptVideoTheme; label: string }> = [
  { value: 'chalkboard-dark', label: 'Chalkboard Dark' },
  { value: 'academic-light', label: 'Academic Light' },
  { value: 'blueprint-navy', label: 'Blueprint Navy' },
];

const DEPTH_OPTIONS: Array<{ value: ConceptVideoDepth; label: string }> = [
  { value: 'brief', label: 'Quick Brief (4-5 scenes)' },
  { value: 'standard', label: 'Standard Explainer (6-7 scenes)' },
];

const VOICE_OPTIONS: Array<{ value: ConceptVideoVoiceMode; label: string }> = [
  { value: 'ai-voice', label: 'AI Voiceover' },
  { value: 'browser-voice', label: 'Browser Voice' },
];

export const ConceptVideoGeneratorModal: React.FC<ConceptVideoGeneratorModalProps> = ({
  isOpen,
  item,
  onClose,
  onCreatedConceptVideo,
}) => {
  const suggestions = useMemo(() => buildConceptVideoSuggestions(item), [item]);
  const [focusPrompt, setFocusPrompt] = useState<string>('');
  const [language, setLanguage] = useState<string>('Indonesian');
  const [theme, setTheme] = useState<ConceptVideoTheme>('chalkboard-dark');
  const [depth, setDepth] = useState<ConceptVideoDepth>('standard');
  const [voiceMode, setVoiceMode] = useState<ConceptVideoVoiceMode>('ai-voice');
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const { execute: executeWorkflow } = useAsyncWorkflow(600000);
  const gameLoader = useGameLoaderState();

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleGenerate = async () => {
    if (generationStatus) return;

    const confirmed = await promptExperimentalAiBetaConfirmation('video');
    if (!confirmed) return;

    const effectivePrompt = focusPrompt.trim() || suggestions[0];
    if (!focusPrompt.trim()) setFocusPrompt(effectivePrompt);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setGenerationStatus('Analyzing document concepts...');
    gameLoader.startLoader('Analyzing document concepts...');

    await executeWorkflow(
      async (workflowSignal) => {
        const onWorkflowAbort = () => ctrl.abort(workflowSignal.reason);
        if (workflowSignal.aborted) onWorkflowAbort();
        else workflowSignal.addEventListener('abort', onWorkflowAbort, { once: true });

        try {
          const video = await generateConceptVideoProject(item, {
            focusPrompt: effectivePrompt,
            language,
            theme,
            depth,
            voiceMode,
            onStatus: (msg) => {
              if (!ctrl.signal.aborted) {
                setGenerationStatus(msg);
                gameLoader.updateStatus(msg);
              }
            },
            onConfirmTtsFallback: async ({ recommendedProvider, reason }) => {
              gameLoader.pauseForPrompt();
              const approved = await promptTtsFallbackConfirmation({
                recommendedProvider,
                reason,
              });
              if (approved && !ctrl.signal.aborted) {
                const nextMsg =
                  recommendedProvider === 'piper'
                    ? 'Synthesizing voiceover narration...'
                    : 'Aligning browser voiceover scenes...';
                setGenerationStatus(nextMsg);
                gameLoader.resumeFromPrompt(nextMsg);
              }
              return approved;
            },
            signal: ctrl.signal,
          });
          try {
            await onCreatedConceptVideo(video);
          } catch (saveErr) {
            if (video.audioFileId && isValidS3AssetKey(video.audioFileId)) {
              const cfg = resolveS3ConfigForFile({ nodeId: video.audioNodeId, nodeUrl: video.audioStorageNodeUrl });
              await deleteFileFromS3Node(video.audioFileId, cfg, video.audioSizeBytes, video.audioNodeId).catch(() => false);
            }
            throw saveErr;
          }
          return video;
        } finally {
          workflowSignal.removeEventListener('abort', onWorkflowAbort);
        }
      },
      () => {
        if (abortRef.current === ctrl) abortRef.current = null;
        setGenerationStatus(null);
        showXeenapsToast('success', 'Concept explainer video created.');
        gameLoader.markComplete(() => {
          onClose();
        });
      },
      (err: any) => {
        if (abortRef.current === ctrl) abortRef.current = null;
        setGenerationStatus(null);
        gameLoader.cancelLoader();
        if (err?.name === 'AbortError' && err?.message !== 'TIMEOUT') {
          showXeenapsToast('info', 'Explainer video generation cancelled.');
        } else {
          showXeenapsToast('error', formatUserSafeAiError(err));
        }
      }
    );
  };

  const handleCancelGeneration = () => {
    const ctrl = abortRef.current;
    abortRef.current = null;
    setGenerationStatus(null);
    gameLoader.cancelLoader();
    if (ctrl) {
      ctrl.abort(new DOMException('Cancelled by user', 'AbortError'));
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <>
      <div
        className="fixed inset-0 xeenaps-modal-overlay bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl w-full max-w-2xl max-h-modal shadow-xl border border-slate-200 flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="concept-video-modal-title"
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
                <FilmIcon className="w-4 h-4" />
              </div>
              <h3
                id="concept-video-modal-title"
                className="text-base font-bold text-primary tracking-tight truncate"
              >
                Explainer Video Studio
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 min-w-11 flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer shrink-0"
              aria-label="Close"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-6 space-y-5 custom-scrollbar">
            <div className="space-y-2">
              <label
                htmlFor="concept-video-focus-input"
                className="text-sm font-semibold text-primary block"
              >
                Video Focus & Custom Request
              </label>
              <textarea
                id="concept-video-focus-input"
                rows={3}
                value={focusPrompt}
                onChange={(e) => setFocusPrompt(e.target.value)}
                placeholder="Describe specific concepts, objects to illustrate, analogies, methodology steps, or key takeaways..."
                className="w-full min-h-24 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-normal text-slate-800 outline-none focus:border-primary transition-colors resize-y"
              />
              <div className="flex flex-wrap gap-2">
                {suggestions.map((s, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setFocusPrompt(s)}
                    className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-primary text-xs sm:text-sm font-medium text-slate-600 hover:text-primary transition-colors cursor-pointer"
                  >
                    {idx === 0
                      ? 'Core Walkthrough'
                      : idx === 1
                      ? 'Methodology Pipeline'
                      : 'Concepts & Trade-offs'}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-slate-50/50 rounded-xl border border-slate-200 p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <span className="text-sm font-semibold text-primary block">
                    Narration Language
                  </span>
                  <FormDropdown
                    value={language}
                    onChange={setLanguage}
                    options={AUDIO_LANGUAGE_OPTIONS}
                    placeholder="Select language..."
                  />
                </div>

                <div className="space-y-1.5">
                  <span className="text-sm font-semibold text-primary block">
                    Voiceover Engine
                  </span>
                  <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1">
                    {VOICE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setVoiceMode(opt.value)}
                        className={`min-h-10 px-3 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                          voiceMode === opt.value
                            ? 'bg-white text-primary font-semibold shadow-sm'
                            : 'text-slate-600 font-medium hover:text-primary'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-sm font-semibold text-primary block">
                  Video Length & Detail
                </span>
                <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {DEPTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setDepth(opt.value)}
                      className={`min-h-10 px-3 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                        depth === opt.value
                          ? 'bg-white text-primary font-semibold shadow-sm'
                          : 'text-slate-600 font-medium hover:text-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-sm font-semibold text-primary block">
                  Visual Board Theme
                </span>
                <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-1 sm:grid-cols-3 gap-1">
                  {THEME_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setTheme(opt.value)}
                      className={`min-h-10 px-3 py-2 rounded-lg text-xs sm:text-sm transition-all cursor-pointer truncate ${
                        theme === opt.value
                          ? 'bg-white text-primary font-semibold shadow-sm'
                          : 'text-slate-600 font-medium hover:text-primary'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-4 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-600 transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleGenerate}
              disabled={Boolean(generationStatus)}
              className="w-full sm:w-auto min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-50"
            >
              <SparklesIcon className="w-4 h-4 shrink-0" />
              <span>Generate Video</span>
            </button>
          </div>
        </div>
      </div>

      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        isPausedForPrompt={gameLoader.isPausedForPrompt}
        initialGame={gameLoader.preferredGame}
        mode="concept-video"
        statusMessage={gameLoader.statusMessage ?? generationStatus}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelGeneration}
        onClose={gameLoader.closeLoader}
      />
    </>,
    document.body
  );
};

export default ConceptVideoGeneratorModal;
