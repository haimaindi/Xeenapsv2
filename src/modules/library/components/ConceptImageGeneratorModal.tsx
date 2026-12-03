import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  ArrowsPointingOutIcon,
  CodeBracketIcon,
  SparklesIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import {
  ConceptImageEngineMode,
  ConceptImageSpec,
  ConceptImageStyle,
  ConceptImageTheme,
  GalleryImageItem,
  LibraryItem,
} from '@logic/types';
import {
  buildConceptImageSuggestions,
  generateConceptImageSpec,
} from '@logic/services/conceptImageAiService';
import {
  getConceptThemePalette,
  rasterizeElementToPngBlob,
  renderChartToPngBlob,
  renderIllustrationSvg,
  renderMermaidDiagramToSvg,
  svgStringToPngBlob,
} from '@logic/services/conceptImageRenderer';
import {
  ensureStorageNodesHydrated,
  uploadFileToS3Node,
  deleteFileFromS3Node,
  resolveS3ConfigForFile,
} from '@logic/services/s3StorageService';
import { isValidS3AssetKey } from '@logic/services/unifiedStorageService';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { promptExperimentalAiBetaConfirmation } from '@logic/utils/confirmUtils';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { useAsyncWorkflow, useGameLoaderState } from '@logic/hooks';
import { FullscreenGameLoader } from '@ui/components/common/loaders';
import { ConceptInfographicCard } from './ConceptInfographicCard';

interface ConceptImageGeneratorModalProps {
  isOpen: boolean;
  item: LibraryItem;
  onClose: () => void;
  onSaveGeneratedImage: (newImage: GalleryImageItem) => Promise<void>;
}

const ENGINE_OPTIONS: Array<{ value: ConceptImageEngineMode; label: string }> = [
  { value: 'auto', label: 'Auto Pick' },
  { value: 'diagram', label: 'Diagram / Flow' },
  { value: 'illustration', label: 'Illustration (SVG)' },
  { value: 'infographic', label: 'Infographic Card' },
  { value: 'chart', label: 'Data Chart' },
];

const STYLE_OPTIONS: Array<{ value: ConceptImageStyle; label: string }> = [
  { value: 'publication', label: 'Publication' },
  { value: 'sketch', label: 'Hand-Drawn' },
];

const THEME_OPTIONS: Array<{ value: ConceptImageTheme; label: string }> = [
  { value: 'academic-light', label: 'Academic Light' },
  { value: 'blueprint-navy', label: 'Blueprint Navy' },
  { value: 'slate-dark', label: 'Slate Dark' },
];

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to encode image preview.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image blob.'));
    reader.readAsDataURL(blob);
  });

export const ConceptImageGeneratorModal: React.FC<ConceptImageGeneratorModalProps> = ({
  isOpen,
  item,
  onClose,
  onSaveGeneratedImage,
}) => {
  const suggestions = useMemo(() => buildConceptImageSuggestions(item), [item]);
  const [prompt, setPrompt] = useState<string>('');
  const [engineMode, setEngineMode] = useState<ConceptImageEngineMode>('auto');
  const [visualStyle, setVisualStyle] = useState<ConceptImageStyle>('publication');
  const [theme, setTheme] = useState<ConceptImageTheme>('academic-light');
  const [generationStatus, setGenerationStatus] = useState<string | null>(null);
  const [generatedSpec, setGeneratedSpec] = useState<ConceptImageSpec | null>(null);
  const [editableMermaid, setEditableMermaid] = useState<string>('');
  const [editableSvg, setEditableSvg] = useState<string>('');
  const [showCodeEditor, setShowCodeEditor] = useState<boolean>(false);
  const [renderedSvg, setRenderedSvg] = useState<string>('');
  const [renderedBlobUrl, setRenderedBlobUrl] = useState<string>('');
  const [renderedBlob, setRenderedBlob] = useState<Blob | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isFullPreviewOpen, setIsFullPreviewOpen] = useState<boolean>(false);

  const infographicRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const { execute: executeWorkflow } = useAsyncWorkflow(180000);
  const gameLoader = useGameLoaderState();

  useEffect(() => {
    if (!isOpen) {
      setIsFullPreviewOpen(false);
      return;
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isFullPreviewOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation?.();
        setIsFullPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isFullPreviewOpen]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (renderedBlobUrl) {
        URL.revokeObjectURL(renderedBlobUrl);
      }
    };
  }, [renderedBlobUrl]);

  const applyBlobPreview = (blob: Blob) => {
    setRenderedBlob(blob);
    setRenderedBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(blob);
    });
  };

  // Client-side render whenever generatedSpec, theme, visualStyle, or editable code changes
  useEffect(() => {
    let cancelled = false;
    const renderClientVisual = async () => {
      if (!generatedSpec) return;
      setRenderError(null);

      try {
        if (generatedSpec.engine === 'illustration') {
          const rawSvg = (editableSvg || generatedSpec.svgCode || '').trim();
          if (!rawSvg) return;
          const svg = renderIllustrationSvg(rawSvg, theme, visualStyle);
          if (cancelled) return;
          setRenderedSvg(svg);
          const pngBlob = await svgStringToPngBlob(svg, theme, generatedSpec.title);
          if (!cancelled) applyBlobPreview(pngBlob);
          return;
        }

        if (generatedSpec.engine === 'diagram') {
          const code = (editableMermaid || generatedSpec.mermaidCode || '').trim();
          if (!code) return;
          const svg = await renderMermaidDiagramToSvg(code, theme, visualStyle);
          if (cancelled) return;
          setRenderedSvg(svg);
          const pngBlob = await svgStringToPngBlob(svg, theme, generatedSpec.title);
          if (!cancelled) applyBlobPreview(pngBlob);
          return;
        }

        if (generatedSpec.engine === 'chart' && generatedSpec.chart) {
          const pngBlob = await renderChartToPngBlob(generatedSpec.chart, theme, visualStyle);
          if (!cancelled) applyBlobPreview(pngBlob);
          return;
        }

        if (generatedSpec.engine === 'infographic' && generatedSpec.infographic) {
          // Wait one animation frame for React + KaTeX DOM mount
          await new Promise((r) => setTimeout(r, 80));
          if (cancelled || !infographicRef.current) return;
          const palette = getConceptThemePalette(theme);
          const pngBlob = await rasterizeElementToPngBlob(
            infographicRef.current,
            palette.background
          );
          if (!cancelled) applyBlobPreview(pngBlob);
        }
      } catch (err: any) {
        if (!cancelled) {
          setRenderError(err?.message || 'Client-side rendering encountered an issue.');
        }
      }
    };

    renderClientVisual();
    return () => {
      cancelled = true;
    };
  }, [generatedSpec, theme, visualStyle, editableMermaid, editableSvg]);

  const handleGenerate = async () => {
    if (generationStatus) return;

    const confirmed = await promptExperimentalAiBetaConfirmation('image');
    if (!confirmed) return;

    const effectivePrompt = prompt.trim() || suggestions[0];
    if (!prompt.trim()) setPrompt(effectivePrompt);

    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    setGenerationStatus('Reading source document context...');
    setRenderError(null);
    gameLoader.startLoader('Reading source document context...');

    await executeWorkflow(
      async (workflowSignal) => {
        const onWorkflowAbort = () => ctrl.abort(workflowSignal.reason);
        if (workflowSignal.aborted) onWorkflowAbort();
        else workflowSignal.addEventListener('abort', onWorkflowAbort, { once: true });

        try {
          const spec = await generateConceptImageSpec(item, {
            prompt: effectivePrompt,
            mode: engineMode,
            theme,
            style: visualStyle,
            onStatus: (s) => {
              if (!ctrl.signal.aborted) {
                setGenerationStatus(s);
                gameLoader.updateStatus(s);
              }
            },
            signal: ctrl.signal,
          });
          return spec;
        } finally {
          workflowSignal.removeEventListener('abort', onWorkflowAbort);
        }
      },
      (spec) => {
        if (abortRef.current === ctrl) abortRef.current = null;
        setGenerationStatus(null);
        setGeneratedSpec(spec);
        setEditableMermaid(spec.mermaidCode || '');
        setEditableSvg(spec.svgCode || '');
        setShowCodeEditor(false);
        gameLoader.markComplete();
        showXeenapsToast('success', 'Concept visual rendered on your device.');
      },
      (err: any) => {
        if (abortRef.current === ctrl) abortRef.current = null;
        setGenerationStatus(null);
        gameLoader.cancelLoader();
        if (err?.name === 'AbortError' && err?.message !== 'TIMEOUT') {
          showXeenapsToast('info', 'Concept visual generation cancelled.');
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

  const handleDownloadPng = async () => {
    if (!generatedSpec) return;
    let blobToSave = renderedBlob;
    if (!blobToSave && generatedSpec.engine === 'infographic' && infographicRef.current) {
      const palette = getConceptThemePalette(theme);
      blobToSave = await rasterizeElementToPngBlob(
        infographicRef.current,
        palette.background
      );
    }
    if (!blobToSave) {
      showXeenapsToast('error', 'Rendered image is not ready yet.');
      return;
    }

    const safeName =
      generatedSpec.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 60) || 'concept-visual';
    const url = URL.createObjectURL(blobToSave);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const handleSaveToLibrary = async () => {
    if (!generatedSpec || isSaving) return;
    setIsSaving(true);
    try {
      let blobToUpload = renderedBlob;
      if (!blobToUpload && generatedSpec.engine === 'infographic' && infographicRef.current) {
        const palette = getConceptThemePalette(theme);
        blobToUpload = await rasterizeElementToPngBlob(
          infographicRef.current,
          palette.background
        );
      }
      if (!blobToUpload) {
        throw new Error('Rendered PNG is not ready to save.');
      }

      const safeBase =
        generatedSpec.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 48) || 'concept-visual';

      await ensureStorageNodesHydrated().catch(() => {});
      const file = new File([blobToUpload], `${safeBase}-${Date.now()}.png`, {
        type: 'image/png',
      });
      const uploadRes = await uploadFileToS3Node(file);

      let finalUrl = '';
      let fileId: string | undefined;
      let nodeId: string | undefined;
      let storageNodeUrl: string | undefined;
      let sizeBytes: number | undefined;

      if (
        uploadRes.status === 'success' &&
        uploadRes.fileId &&
        !uploadRes.fileId.startsWith('local_') &&
        !uploadRes.fileId.startsWith('err_') &&
        uploadRes.publicOrPresignedUrl &&
        !uploadRes.publicOrPresignedUrl.startsWith('blob:')
      ) {
        finalUrl = uploadRes.publicOrPresignedUrl;
        fileId = uploadRes.fileId;
        nodeId = uploadRes.nodeId;
        storageNodeUrl = uploadRes.storageNodeUrl;
        sizeBytes = uploadRes.sizeBytes ?? file.size;
      } else {
        if (uploadRes.publicOrPresignedUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(uploadRes.publicOrPresignedUrl);
        }
        finalUrl = await blobToDataUrl(blobToUpload);
      }

      const newGalleryItem: GalleryImageItem = {
        id: `cvis_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        url: finalUrl,
        thumbnailUrl: finalUrl,
        title: generatedSpec.title,
        sourceTitle: `Client-Rendered (${generatedSpec.engine})`,
        provider: `client-${generatedSpec.engine}`,
        isPinned: true,
        fileId,
        nodeId,
        storageNodeUrl,
        sizeBytes,
      };

      try {
        await onSaveGeneratedImage(newGalleryItem);
      } catch (saveErr) {
        if (fileId && isValidS3AssetKey(fileId)) {
          const cfg = resolveS3ConfigForFile({ nodeId, nodeUrl: storageNodeUrl });
          await deleteFileFromS3Node(fileId, cfg, sizeBytes, nodeId).catch(() => false);
        }
        throw saveErr;
      }
      showXeenapsToast('success', 'Concept visual saved to Library gallery.');
      onClose();
    } catch (err: any) {
      showXeenapsToast('error', err?.message || 'Failed to save concept visual.');
    } finally {
      setIsSaving(false);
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
          className="bg-white rounded-2xl w-full max-w-5xl max-h-modal shadow-xl border border-slate-200 flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="concept-image-modal-title"
        >
          {/* Header */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0 gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
                <SparklesIcon className="w-4 h-4" />
              </div>
              <h3
                id="concept-image-modal-title"
                className="text-base font-bold text-primary tracking-tight truncate"
              >
                Concept Visual Studio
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
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-6 custom-scrollbar">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Pane: Calm Configuration Form */}
              <div className="lg:col-span-5 bg-slate-50/50 rounded-xl border border-slate-200 p-4 space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor="concept-image-prompt-input"
                    className="text-sm font-semibold text-primary block"
                  >
                    Visual Prompt & Custom Request
                  </label>
                  <textarea
                    id="concept-image-prompt-input"
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Describe exact objects, anatomy, mechanisms, labels, comparisons, or diagrams to visualize..."
                    className="w-full min-h-24 px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-normal text-slate-800 outline-none focus:border-primary transition-colors resize-y"
                  />
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((s, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPrompt(s)}
                        className="min-h-10 px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:border-primary text-xs sm:text-sm font-medium text-slate-600 hover:text-primary transition-colors text-left cursor-pointer"
                      >
                        {idx === 0
                          ? 'Methodology Workflow'
                          : idx === 1
                          ? 'Framework Infographic'
                          : 'Key Findings Comparison'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3 pt-1 border-t border-slate-200/80">
                  <div>
                    <span className="text-sm font-semibold text-primary block mb-1.5">
                      Visual Renderer Engine
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {ENGINE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setEngineMode(opt.value)}
                          className={`min-h-10 px-2.5 py-1.5 rounded-xl text-xs sm:text-sm border transition-colors cursor-pointer ${
                            engineMode === opt.value
                              ? 'bg-white text-primary border-primary font-semibold shadow-sm'
                              : 'bg-white text-slate-600 border-slate-200 font-medium hover:border-slate-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-sm font-semibold text-primary block mb-1.5">
                      Visual Style
                    </span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-2 gap-1">
                      {STYLE_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setVisualStyle(opt.value)}
                          className={`min-h-10 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm transition-all cursor-pointer ${
                            visualStyle === opt.value
                              ? 'bg-white text-primary font-semibold shadow-sm'
                              : 'text-slate-600 font-medium hover:text-primary'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-sm font-semibold text-primary block mb-1.5">
                      Color Theme
                    </span>
                    <div className="bg-slate-100 p-1 rounded-xl grid grid-cols-3 gap-1">
                      {THEME_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setTheme(opt.value)}
                          className={`min-h-10 px-2 py-1.5 rounded-lg text-xs sm:text-sm transition-all cursor-pointer truncate ${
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

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={Boolean(generationStatus)}
                  className="w-full min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <SparklesIcon className="w-4 h-4 shrink-0" />
                  <span>{generatedSpec ? 'Regenerate Visual' : 'Generate Visual'}</span>
                </button>
              </div>

              {/* Right Pane: Live Client-Side Preview Stage */}
              <div className="lg:col-span-7 rounded-xl border border-slate-200 bg-white flex flex-col overflow-hidden">
                {generatedSpec ? (
                  <>
                    <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <h4 className="text-sm font-bold text-primary truncate">
                          {generatedSpec.title}
                        </h4>
                        <p className="text-xs text-slate-500 line-clamp-2">
                          {generatedSpec.caption}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setIsFullPreviewOpen(true)}
                          disabled={generatedSpec.engine !== 'infographic' && !renderedBlobUrl}
                          className="min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-primary inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                          title="Open Full Preview"
                        >
                          <ArrowsPointingOutIcon className="w-4 h-4 shrink-0" />
                          <span>Full Preview</span>
                        </button>

                        {(generatedSpec.engine === 'diagram' ||
                          generatedSpec.engine === 'illustration') && (
                          <button
                            type="button"
                            onClick={() => setShowCodeEditor((prev) => !prev)}
                            className="min-h-10 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-primary inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <CodeBracketIcon className="w-4 h-4 shrink-0" />
                            <span>
                              {showCodeEditor
                                ? generatedSpec.engine === 'illustration'
                                  ? 'Hide SVG Code'
                                  : 'Hide Diagram Code'
                                : generatedSpec.engine === 'illustration'
                                ? 'Edit SVG Code'
                                : 'Edit Diagram Code'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {showCodeEditor && generatedSpec.engine === 'diagram' && (
                      <div className="p-3 border-b border-slate-200 bg-slate-900 space-y-2">
                        <span className="text-xs font-semibold text-slate-300 block">
                          Mermaid Syntax
                        </span>
                        <textarea
                          rows={6}
                          value={editableMermaid}
                          onChange={(e) => setEditableMermaid(e.target.value)}
                          className="w-full min-h-24 p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-base font-mono text-sky-200 outline-none focus:border-sky-400"
                        />
                      </div>
                    )}

                    {showCodeEditor && generatedSpec.engine === 'illustration' && (
                      <div className="p-3 border-b border-slate-200 bg-slate-900 space-y-2">
                        <span className="text-xs font-semibold text-slate-300 block">
                          Vector SVG Markup
                        </span>
                        <textarea
                          rows={6}
                          value={editableSvg}
                          onChange={(e) => setEditableSvg(e.target.value)}
                          className="w-full min-h-24 p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-base font-mono text-sky-200 outline-none focus:border-sky-400"
                        />
                      </div>
                    )}

                    {renderError && (
                      <div className="m-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                        {renderError}
                      </div>
                    )}

                    <div className="p-4 bg-slate-50/60 flex items-center justify-center overflow-auto min-h-80">
                      {generatedSpec.engine === 'infographic' && generatedSpec.infographic ? (
                        <div
                          className="w-full max-w-3xl cursor-zoom-in"
                          onClick={() => setIsFullPreviewOpen(true)}
                          title="Click to open full preview"
                        >
                          <ConceptInfographicCard
                            spec={generatedSpec.infographic}
                            theme={theme}
                            visualStyle={visualStyle}
                            cardRef={infographicRef}
                          />
                        </div>
                      ) : renderedBlobUrl ? (
                        <img
                          src={renderedBlobUrl}
                          alt={generatedSpec.title}
                          onClick={() => setIsFullPreviewOpen(true)}
                          title="Click to open full preview"
                          className="max-w-full max-h-96 object-contain rounded-xl shadow-sm cursor-zoom-in hover:opacity-95 transition-opacity"
                        />
                      ) : renderedSvg ? (
                        <div className="text-xs text-slate-500 py-8">Preparing preview...</div>
                      ) : (
                        <div className="flex items-center gap-2 py-8 text-xs text-slate-500">
                          <ArrowPathIcon className="w-4 h-4 animate-spin text-primary" />
                          <span>Rendering visual...</span>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="p-8 bg-slate-50/40 flex flex-col items-center justify-center text-center min-h-80 space-y-2.5">
                    <div className="w-11 h-11 rounded-2xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center">
                      <SparklesIcon className="w-5 h-5" />
                    </div>
                    <h4 className="text-sm font-bold text-primary">
                      Visual Preview Canvas
                    </h4>
                    <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
                      Enter a custom visual prompt or select a quick template on the left, then click Generate Visual to preview and refine your graphic.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto min-h-11 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-600 transition-colors cursor-pointer"
            >
              Close
            </button>

            {generatedSpec && (
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  disabled={!renderedBlob}
                  className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                  <span>Download PNG</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveToLibrary}
                  disabled={isSaving || !renderedBlob}
                  className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors inline-flex items-center justify-center cursor-pointer shadow-sm disabled:opacity-50"
                >
                  <span>{isSaving ? 'Saving...' : 'Pin to Library'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Fullscreen Preview Lightbox Before Pinning / Saving */}
      {isFullPreviewOpen && generatedSpec && (
        <div
          className="fixed inset-0 xeenaps-modal-overlay bg-slate-950/95 flex flex-col justify-between p-4 md:p-6 select-none overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`Full preview: ${generatedSpec.title}`}
        >
          <div className="flex items-start justify-between gap-3 w-full shrink-0">
            <div className="min-w-0 flex-1">
              <h4 className="text-sm md:text-base font-bold text-white truncate">
                {generatedSpec.title}
              </h4>
              {generatedSpec.caption && (
                <p className="text-xs text-slate-300 line-clamp-1 mt-0.5">
                  {generatedSpec.caption}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setIsFullPreviewOpen(false)}
              className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors cursor-pointer backdrop-blur-sm shrink-0"
              title="Close (Esc)"
              aria-label="Close full preview"
            >
              <XMarkIcon className="w-6 h-6" />
            </button>
          </div>

          <div
            className="flex-1 min-h-0 flex items-center justify-center p-2 md:p-6 overflow-hidden"
            onClick={() => setIsFullPreviewOpen(false)}
          >
            <div
              className="w-full h-full flex items-center justify-center overflow-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {renderedBlobUrl ? (
                <img
                  src={renderedBlobUrl}
                  alt={generatedSpec.title}
                  className="max-w-full max-h-full object-contain rounded-xl shadow-2xl bg-white"
                />
              ) : generatedSpec.engine === 'infographic' && generatedSpec.infographic ? (
                <div className="w-full max-w-4xl">
                  <ConceptInfographicCard
                    spec={generatedSpec.infographic}
                    theme={theme}
                    visualStyle={visualStyle}
                  />
                </div>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 w-full shrink-0 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsFullPreviewOpen(false)}
              className="w-full sm:w-auto min-h-11 px-4 py-2 bg-white/15 hover:bg-white/25 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer backdrop-blur-sm"
            >
              Back to Studio
            </button>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={!renderedBlob}
                className="min-h-11 px-4 py-2 bg-white/15 hover:bg-white/25 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer backdrop-blur-sm disabled:opacity-50"
              >
                <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                <span>Download PNG</span>
              </button>
              <button
                type="button"
                onClick={handleSaveToLibrary}
                disabled={isSaving || !renderedBlob}
                className="min-h-11 px-4 py-2 bg-primary hover:bg-primary-dark text-white text-sm font-bold rounded-xl transition-colors inline-flex items-center justify-center cursor-pointer shadow-sm disabled:opacity-50"
              >
                <span>{isSaving ? 'Saving...' : 'Pin to Library'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        initialGame={gameLoader.preferredGame}
        mode="concept-image"
        statusMessage={gameLoader.statusMessage ?? generationStatus}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelGeneration}
        onClose={gameLoader.closeLoader}
      />
    </>,
    document.body
  );
};

export default ConceptImageGeneratorModal;
