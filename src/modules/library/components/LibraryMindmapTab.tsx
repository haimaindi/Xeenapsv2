import React, { useState, useEffect, useRef, useMemo } from 'react';
import { SparklesIcon, ArrowPathIcon } from '@heroicons/react/24/outline';
import Swal from 'sweetalert2';
import { LibraryItem } from '@logic/types';
import {
  MindmapCitationMetadata,
  MindmapCustomNodeData,
  MindmapExportData,
  MindmapHierarchyItem,
} from '@logic/types/mindmapTypes';
import { fetchLibraryFileText } from '@logic/services/unifiedStorageService';
import { generateMindmapHierarchyFromText, generateFallbackMindmap } from '@logic/services/mindmapAiService';
import { convertHierarchyToExportData } from '@logic/utils/mindmapLayoutUtils';
import MindmapCanvas from '@modules/sandbox/components/MindmapCanvas';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import { XEENAPS_SWAL_CONFIG } from '@logic/utils/swalUtils';
import { useAsyncWorkflow, useGameLoaderState } from '@logic/hooks';
import { FullscreenGameLoader } from '@ui/components/common/loaders';
import { MindmapTabSkeleton } from './LibraryDetailSkeletons';

interface LibraryMindmapTabProps {
  item: LibraryItem;
  onUpdateMindmap?: (updatedMindmap: MindmapExportData) => Promise<boolean | void>;
  onOpenContentManager?: () => void;
  onDirtyChange?: (isDirty: boolean) => void;
  onRegisterSaveHandler?: (saveFn: (() => Promise<boolean>) | null) => void;
  onOpenPdfReader?: (node: MindmapCustomNodeData) => void;
  isPdfAvailable?: boolean;
  isLoadingMindmap?: boolean;
}

export const LibraryMindmapTab: React.FC<LibraryMindmapTabProps> = ({
  item,
  onUpdateMindmap,
  onDirtyChange,
  onRegisterSaveHandler,
  onOpenPdfReader,
  isPdfAvailable = true,
  isLoadingMindmap = false,
}) => {
  const [extractedText, setExtractedText] = useState<string>('');
  const [isLoadingText, setIsLoadingText] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [mindmapPhase, setMindmapPhase] = useState<string | null>(null);
  const [isCanvasDirty, setIsCanvasDirty] = useState<boolean>(false);
  const [generationNonce, setGenerationNonce] = useState<number>(0);
  const [currentMindmap, setCurrentMindmap] = useState<MindmapExportData | null>(
    item.mindmap_data || item.mindmapData || null
  );
  const [generatedHierarchy, setGeneratedHierarchy] = useState<MindmapHierarchyItem | null>(null);
  const workflow = useAsyncWorkflow(150000);
  const gameLoader = useGameLoaderState();
  const isMountedRef = useRef<boolean>(true);
  const generateAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      generateAbortRef.current?.abort();
    };
  }, []);

  // Sync state if item prop changes
  useEffect(() => {
    setCurrentMindmap(item.mindmap_data || item.mindmapData || null);
  }, [item.id, item.mindmap_data, item.mindmapData]);

  // Build bibliographic citation metadata for PPTX final slide export
  const citationMeta: MindmapCitationMetadata = useMemo(
    () => ({
      title: item.title,
      authors: Array.isArray(item.authors) ? item.authors : [],
      year: item.year,
      fullDate: item.fullDate,
      publisher: item.publisher,
      journal: item.journalName || item.pubInfo?.journal,
      volume: item.volume || item.pubInfo?.vol,
      issue: item.issue || item.pubInfo?.issue,
      pages: item.pages || item.pubInfo?.pages,
      doi: item.doi || item.identifiers?.doi,
      url: item.url,
      bibHarvard: item.bibHarvard,
      category: item.category,
      topic: item.topic,
    }),
    [item]
  );

  // Load extraction text from remote storage if extractedJsonId exists, fallback to item abstract/summary
  useEffect(() => {
    let isMounted = true;

    const loadExtractionSource = async () => {
      if (item.extractedJsonId && !item.id.startsWith('demo-lib-')) {
        setIsLoadingText(true);
        try {
          const remoteData = await fetchLibraryFileText(item.extractedJsonId, item.storageNodeUrl);
          if (isMounted) {
            if (remoteData && remoteData.fullText) {
              const rawFull = String(remoteData.fullText).trim();
              if (rawFull.startsWith('{')) {
                try {
                  const parsedWrap = JSON.parse(rawFull);
                  setExtractedText(String(parsedWrap?.fullText || parsedWrap?.content || rawFull).trim());
                } catch {
                  setExtractedText(rawFull);
                }
              } else {
                setExtractedText(rawFull);
              }
            } else if (typeof remoteData === 'string') {
              setExtractedText(remoteData);
            } else if (remoteData) {
              setExtractedText(JSON.stringify(remoteData));
            }
          }
        } catch {
          if (isMounted) {
            const fallbackSummary = [item.abstract, item.summary, item.mainInfo]
              .filter(Boolean)
              .join('\n\n');
            setExtractedText(fallbackSummary);
          }
        } finally {
          if (isMounted) {
            setIsLoadingText(false);
          }
        }
      } else {
        const localText = [item.abstract, item.summary, item.mainInfo]
          .filter(Boolean)
          .join('\n\n');
        setExtractedText(localText);
      }
    };

    loadExtractionSource();

    return () => {
      isMounted = false;
    };
  }, [item.extractedJsonId, item.storageNodeUrl, item.abstract, item.summary, item.mainInfo]);

  // Handle dirty propagation
  const handleCanvasDirtyChange = React.useCallback((dirty: boolean) => {
    setIsCanvasDirty(dirty);
    onDirtyChange?.(dirty);
  }, [onDirtyChange]);

  // Handle persistence to Supabase via callback
  const handlePersistMindmap = React.useCallback(async (data: MindmapExportData): Promise<boolean> => {
    setCurrentMindmap(data);
    if (onUpdateMindmap) {
      try {
        const res = await onUpdateMindmap(data);
        return res !== false;
      } catch {
        return false;
      }
    }
    return true;
  }, [onUpdateMindmap]);

  // Handle generating/regenerating Mindmap with Gemini AI + immediate DB auto-save
  const handleGenerateMindmap = async () => {
    if (isCanvasDirty) {
      const confirmOverwrite = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        icon: 'warning',
        title: 'Discard Unsaved Edits?',
        text: 'Regenerating the Mind Map will overwrite your unsaved canvas edits.',
        showCancelButton: true,
        showDenyButton: true,
        showConfirmButton: false,
        denyButtonText: 'Discard & Regenerate',
        cancelButtonText: 'Cancel',
      });
      if (!confirmOverwrite.isDenied) {
        return;
      }
    }

    const textToProcess =
      extractedText.trim() || [item.abstract, item.summary, item.mainInfo].filter(Boolean).join('\n\n');

    if (!textToProcess) {
      showXeenapsToast('warning', 'Extracted manuscript text is not available yet. Please complete extraction first.');
      return;
    }

    generateAbortRef.current?.abort();
    const abortCtrl = new AbortController();
    generateAbortRef.current = abortCtrl;

    setIsGenerating(true);
    setMindmapPhase(null);
    gameLoader.startLoader(null);
    showXeenapsToast('info', 'Synthesizing extracted content into a visual Mind Map with AI...');

    await workflow.execute(
      async (workflowSignal) => {
        const onWorkflowAbort = () => abortCtrl.abort(workflowSignal.reason);
        if (workflowSignal.aborted) onWorkflowAbort();
        else workflowSignal.addEventListener('abort', onWorkflowAbort, { once: true });

        try {
          return await generateMindmapHierarchyFromText(
            textToProcess,
            item.title,
            undefined,
            abortCtrl.signal
          );
        } finally {
          workflowSignal.removeEventListener('abort', onWorkflowAbort);
        }
      },
      async (hierarchy) => {
        if (!isMountedRef.current || abortCtrl.signal.aborted) return;
        setMindmapPhase('Building visual canvas layout...');
        gameLoader.updateStatus('Building visual canvas layout...');
        const activeEdgeType = currentMindmap?.edgeType || 'smoothstep';
        const exportData = convertHierarchyToExportData(hierarchy, item.title, activeEdgeType);

        setGeneratedHierarchy(null);
        setCurrentMindmap(exportData);
        setGenerationNonce((prev) => prev + 1);
        setIsCanvasDirty(false);
        onDirtyChange?.(false);
        (window as any).xeenapsIsDirty = false;

        setMindmapPhase('Saving Mind Map to database...');
        gameLoader.updateStatus('Saving Mind Map to database...');
        const savedOk = await handlePersistMindmap(exportData);
        if (!isMountedRef.current) return;
        if (generateAbortRef.current === abortCtrl) {
          generateAbortRef.current = null;
        }
        setIsGenerating(false);
        setMindmapPhase(null);
        gameLoader.markComplete();

        if (savedOk) {
          showXeenapsToast('success', 'Visual Mind Map generated and saved to database!');
        } else {
          showXeenapsToast('warning', 'Mind Map generated, but database sync failed. Click Save to retry.');
        }
      },
      async (err) => {
        if (!isMountedRef.current) return;
        const isManualAbort =
          (err?.name === 'AbortError' && err?.message !== 'TIMEOUT') ||
          (abortCtrl.signal.aborted &&
            err?.message !== 'TIMEOUT' &&
            abortCtrl.signal.reason !== 'TIMEOUT');
        if (isManualAbort) {
          if (generateAbortRef.current === abortCtrl) {
            generateAbortRef.current = null;
          }
          setIsGenerating(false);
          setMindmapPhase(null);
          gameLoader.cancelLoader();
          return;
        }
        setMindmapPhase('Building structured outline fallback...');
        gameLoader.updateStatus('Building structured outline fallback...');
        const fallback = generateFallbackMindmap(item.title, textToProcess);
        const activeEdgeType = currentMindmap?.edgeType || 'smoothstep';
        const fallbackExport = convertHierarchyToExportData(fallback, item.title, activeEdgeType);

        setGeneratedHierarchy(null);
        setCurrentMindmap(fallbackExport);
        setGenerationNonce((prev) => prev + 1);
        setIsCanvasDirty(false);
        onDirtyChange?.(false);
        (window as any).xeenapsIsDirty = false;

        setMindmapPhase('Saving Mind Map to database...');
        gameLoader.updateStatus('Saving Mind Map to database...');
        const savedOk = await handlePersistMindmap(fallbackExport);
        if (!isMountedRef.current) return;
        if (generateAbortRef.current === abortCtrl) {
          generateAbortRef.current = null;
        }
        setIsGenerating(false);
        setMindmapPhase(null);
        gameLoader.markComplete();

        if (savedOk) {
          showXeenapsToast('info', 'Mind Map generated using structured outline fallback and saved!');
        } else {
          showXeenapsToast('warning', 'Fallback Mind Map generated, but database sync failed.');
        }
      }
    );
  };

  const handleCancelMindmapGeneration = () => {
    const ctrl = generateAbortRef.current;
    generateAbortRef.current = null;
    setIsGenerating(false);
    setMindmapPhase(null);
    gameLoader.cancelLoader();
    if (ctrl) {
      ctrl.abort(new DOMException('Cancelled by user', 'AbortError'));
      showXeenapsToast('info', 'Mind Map generation cancelled.');
    }
  };

  const hasSavedMindmap = !!(currentMindmap && currentMindmap.nodes && currentMindmap.nodes.length > 0);
  const hasMindmap = hasSavedMindmap || Boolean(generatedHierarchy);

  return (
    <div className="space-y-4">
      {!hasMindmap ? (
        isLoadingMindmap ? (
          <MindmapTabSkeleton />
        ) : (
          <div className="flex items-center justify-center py-16">
            <button
              type="button"
              disabled={isGenerating || isLoadingText}
              onClick={handleGenerateMindmap}
              className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  <span>Generating Mind Map...</span>
                </>
              ) : (
                <>
                  <SparklesIcon className="w-4 h-4 shrink-0" />
                  <span>Generate Mind Map</span>
                </>
              )}
            </button>
          </div>
        )
      ) : (
        <>
          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={isGenerating || isLoadingText}
              onClick={handleGenerateMindmap}
              className="min-h-11 px-4 py-2.5 bg-primary hover:bg-primary-dark disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  <span>Regenerating Mind Map...</span>
                </>
              ) : (
                <>
                  <SparklesIcon className="w-4 h-4 shrink-0" />
                  <span>Regenerate Mind Map</span>
                </>
              )}
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
            <MindmapCanvas
              key={`${item.id}-${generationNonce}`}
              initialHierarchy={generatedHierarchy}
              initialSavedData={currentMindmap}
              documentTitle={item.title}
              extractedText={extractedText}
              citationMeta={citationMeta}
              isGenerating={isGenerating}
              isPdfAvailable={isPdfAvailable}
              onPersistMindmap={handlePersistMindmap}
              onDirtyChange={handleCanvasDirtyChange}
              onRegisterSaveHandler={onRegisterSaveHandler}
              onOpenPdfReader={onOpenPdfReader}
            />
          </div>
        </>
      )}
      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        initialGame={gameLoader.preferredGame}
        mode="mindmap"
        statusMessage={gameLoader.statusMessage ?? mindmapPhase}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelMindmapGeneration}
        onClose={gameLoader.closeLoader}
      />
    </div>
  );
};

export default LibraryMindmapTab;
