import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowPathIcon,
  PlusIcon,
  PlayIcon,
  StopIcon,
  SpeakerWaveIcon,
  DocumentDuplicateIcon,
  TrashIcon,
  SparklesIcon,
  DocumentTextIcon,
  ArrowDownTrayIcon,
  XMarkIcon,
  ExclamationCircleIcon,
} from '@heroicons/react/24/outline';
import { AudioTrackItem, LibraryItem } from '@logic/types';
import { validateAudioLink } from '@logic/services/audioLinkValidationService';
import {
  AUDIO_LANGUAGE_OPTIONS,
  AUDIO_SPEAKER_OPTIONS,
  AudioSeriesPlan,
  AudioStyleOption,
  analyzeAudioSourceComplexity,
  fetchPreparedSourceForAudio,
  generateAudioScriptForItem,
  getAudioStyleOptions,
  getDefaultAudioStyle,
  normalizeAudioStyleForSpeakerCount,
  planAudioSeriesForItem,
} from '@logic/services/audioScriptAiService';
import { synthesizeWithTtsFallback } from '@logic/services/tts/ttsOrchestratorService';
import { speakScriptViaWebSpeech } from '@logic/services/tts/webSpeechTtsProvider';
import { compressAudioBlobClientSide } from '@logic/services/audioCompressionService';
import {
  createPresignedGetUrl,
  deleteFileFromS3Node,
  ensureStorageNodesHydrated,
  resolveS3ConfigForFile,
  uploadFileToS3Node,
} from '@logic/services/s3StorageService';
import { parseStorageNodeCell } from '@logic/services/storageManifestService';
import { useAsyncWorkflow, useGameLoaderState } from '@logic/hooks';
import { showXeenapsToast } from '@logic/utils/toastUtils';
import {
  promptAudioSeriesConfirmation,
  promptExperimentalAiBetaConfirmation,
  promptTtsFallbackConfirmation,
  showXeenapsDeleteConfirm,
} from '@logic/utils/confirmUtils';
import {
  computeTurnTimings,
  findActiveTurnIndex,
  formatAudioTimestamp,
} from '@logic/utils/audioSubtitleUtils';
import { formatUserSafeAiError } from '@logic/utils/aiErrorUtils';
import { FormAutoTextarea, FormDropdown, FormField } from '@ui/components/common/FormComponents';
import { FullscreenGameLoader } from '@ui/components/common/loaders';

interface LibraryAudioTabProps {
  item: LibraryItem;
  savedAudios?: AudioTrackItem[];
  onUpdateAudios: (newAudios: AudioTrackItem[], activeAudioUrl?: string) => Promise<void>;
}

const deriveLinkTitle = (rawUrl: string): string => {
  try {
    const parsed = new URL(rawUrl);
    const lastSeg = parsed.pathname.split('/').filter(Boolean).pop();
    if (lastSeg) {
      return decodeURIComponent(lastSeg).replace(/\.[^.]+$/, '').slice(0, 80) || parsed.hostname;
    }
    return parsed.hostname;
  } catch {
    return 'External Audio Track';
  }
};

const EMPTY_AUDIO_TRACKS: AudioTrackItem[] = [];

const abortAwareDelay = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const insertGeneratedTrack = (
  currentList: AudioTrackItem[],
  newTrack: AudioTrackItem
): AudioTrackItem[] => {
  if (!newTrack.seriesId) {
    return [newTrack, ...currentList];
  }
  const sameSeriesIndices = currentList
    .map((t, idx) => (t.seriesId === newTrack.seriesId ? idx : -1))
    .filter((idx) => idx >= 0);

  if (sameSeriesIndices.length === 0) {
    return [newTrack, ...currentList];
  }

  const lastSeriesIdx = sameSeriesIndices[sameSeriesIndices.length - 1];
  const next = [...currentList];
  next.splice(lastSeriesIdx + 1, 0, newTrack);
  return next;
};

export const LibraryAudioTab: React.FC<LibraryAudioTabProps> = ({
  item,
  savedAudios = EMPTY_AUDIO_TRACKS,
  onUpdateAudios,
}) => {
  const [audioList, setAudioList] = useState<AudioTrackItem[]>(savedAudios || EMPTY_AUDIO_TRACKS);
  const audioListRef = useRef<AudioTrackItem[]>(savedAudios || EMPTY_AUDIO_TRACKS);
  const [resolvedUrls, setResolvedUrls] = useState<Record<string, string>>({});

  // Add external link state
  const [isAddLinkOpen, setIsAddLinkOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('');
  const [linkTitleInput, setLinkTitleInput] = useState('');
  const [isValidatingLink, setIsValidatingLink] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);

  // Generate AI Audio controls
  const [speakerCount, setSpeakerCount] = useState<number>(2);
  const [language, setLanguage] = useState<string>('Indonesian');
  const [style, setStyle] = useState<AudioStyleOption>(() => getDefaultAudioStyle(2));
  const [customInstructions, setCustomInstructions] = useState<string>('');
  const [generationPhase, setGenerationPhase] = useState<string | null>(null);
  const [downloadingTrackId, setDownloadingTrackId] = useState<string | null>(null);
  const generateAbortRef = useRef<AbortController | null>(null);
  const { execute: executeAudioWorkflow } = useAsyncWorkflow(600000);
  const gameLoader = useGameLoaderState();

  // Script, subtitle sync & Web Speech playback state
  const [expandedScriptId, setExpandedScriptId] = useState<string | null>(null);
  const [playingSpeechId, setPlayingSpeechId] = useState<string | null>(null);
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [audioDurations, setAudioDurations] = useState<Record<string, number>>({});
  const [activeTurnIdx, setActiveTurnIdx] = useState<number>(-1);
  const stopWebSpeechRef = useRef<(() => void) | null>(null);
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});
  const transcriptContainerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const turnLineRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const availableStyleOptions = useMemo(
    () => getAudioStyleOptions(speakerCount),
    [speakerCount]
  );

  useEffect(() => {
    audioListRef.current = audioList;
  }, [audioList]);

  useEffect(() => {
    const incoming = savedAudios || [];
    setAudioList((prev) => {
      if (prev.length === 0 && incoming.length === 0) return prev;
      if (
        prev.length === incoming.length &&
        prev.every((p, idx) => p.id === incoming[idx]?.id && p.url === incoming[idx]?.url && p.fileId === incoming[idx]?.fileId)
      ) {
        return prev;
      }
      return incoming;
    });
  }, [item.id, savedAudios]);

  // Refresh presigned URLs for Tigris S3 stored audio tracks
  useEffect(() => {
    let cancelled = false;
    const refreshUrls = async () => {
      if (audioList.some((t) => t.fileId && !t.fileId.startsWith('local_') && !t.fileId.startsWith('err_'))) {
        await ensureStorageNodesHydrated().catch(() => {});
      }
      if (cancelled) return;
      const nextMap: Record<string, string> = {};
      for (const track of audioList) {
        if (track.fileId && !track.fileId.startsWith('local_') && !track.fileId.startsWith('err_')) {
          try {
            const parsedMeta = parseStorageNodeCell(track.storageNodeUrl);
            const effectiveNodeId = track.nodeId || parsedMeta.nodeId;
            const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMeta.url || track.storageNodeUrl || track.fileId });
            const signed = await createPresignedGetUrl(track.fileId, 3600, cfg);
            if (signed) {
              nextMap[track.id] = signed;
              continue;
            }
          } catch {
            // Fallback to existing url
          }
        }
        if (track.url) {
          nextMap[track.id] = track.url;
        }
      }
      if (!cancelled) {
        setResolvedUrls(nextMap);
      }
    };
    refreshUrls();
    return () => {
      cancelled = true;
    };
  }, [audioList]);

  useEffect(() => {
    if (!generationPhase) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [generationPhase]);

  useEffect(() => {
    return () => {
      generateAbortRef.current?.abort();
      stopWebSpeechRef.current?.();
      Object.values(audioRefs.current).forEach((el) => {
        if (el && !el.paused) {
          try {
            el.pause();
          } catch {}
        }
      });
    };
  }, []);

  // Auto-scroll active subtitle line strictly inside the expanded transcript container
  useEffect(() => {
    if (!expandedScriptId || activeTurnIdx < 0) return;
    const isTrackActive =
      playingAudioId === expandedScriptId || playingSpeechId === expandedScriptId;
    if (!isTrackActive) return;

    const container = transcriptContainerRefs.current[expandedScriptId];
    const lineEl = turnLineRefs.current[`${expandedScriptId}_${activeTurnIdx}`];
    if (!container || !lineEl) return;

    const containerRect = container.getBoundingClientRect();
    const lineRect = lineEl.getBoundingClientRect();
    const relativeTop = lineRect.top - containerRect.top + container.scrollTop;
    const targetTop = Math.max(
      0,
      relativeTop - container.clientHeight / 2 + lineEl.clientHeight / 2
    );

    container.scrollTo({
      top: targetTop,
      behavior: 'smooth',
    });
  }, [activeTurnIdx, expandedScriptId, playingAudioId, playingSpeechId]);

  const handleSaveExternalAudioLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawUrl = linkUrlInput.trim();
    if (!rawUrl) {
      setLinkError('Audio URL is required.');
      return;
    }

    setLinkError(null);
    setIsValidatingLink(true);
    try {
      const check = await validateAudioLink(rawUrl);
      if (!check.valid) {
        const reason = check.reason || 'Link rejected because it does not point to an audio file.';
        setLinkError(reason);
        showXeenapsToast('error', reason);
        return;
      }

      const finalUrl = check.resolvedUrl || rawUrl;
      const duplicate = audioList.some(
        (a) => a.url && a.url.trim().toLowerCase() === finalUrl.toLowerCase()
      );
      if (duplicate) {
        setLinkError('This audio link is already saved in your library.');
        return;
      }

      const newTrack: AudioTrackItem = {
        id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: linkTitleInput.trim() || deriveLinkTitle(finalUrl),
        url: finalUrl,
        mimeType: check.mimeType || 'audio/mpeg',
        sourceType: 'link',
        ttsProvider: 'external',
        createdAt: new Date().toISOString(),
      };

      const nextList = [newTrack, ...audioList];
      setAudioList(nextList);
      await onUpdateAudios(nextList, finalUrl);
      setLinkUrlInput('');
      setLinkTitleInput('');
      setIsAddLinkOpen(false);
      showXeenapsToast('success', 'Audio link validated and saved.');
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify audio URL.';
      setLinkError(msg);
      showXeenapsToast('error', msg);
    } finally {
      setIsValidatingLink(false);
    }
  };

  const handleGenerateAiAudio = async () => {
    if (!item.extractedJsonId || generationPhase) return;

    const confirmed = await promptExperimentalAiBetaConfirmation('audio');
    if (!confirmed) return;

    generateAbortRef.current?.abort();
    const abortCtrl = new AbortController();
    generateAbortRef.current = abortCtrl;

    let savedEpisodeCount = 0;
    let intendedEpisodeCount = 1;
    gameLoader.startLoader('Preparing document material...');

    await executeAudioWorkflow(
      async (workflowSignal) => {
        const onWorkflowAbort = () => abortCtrl.abort(workflowSignal.reason);
        if (workflowSignal.aborted) onWorkflowAbort();
        else workflowSignal.addEventListener('abort', onWorkflowAbort, { once: true });

        try {
          const trimmedInstructions = customInstructions.trim();
          const activeStyle = normalizeAudioStyleForSpeakerCount(style, speakerCount);

          setGenerationPhase('Preparing document material...');
          gameLoader.updateStatus('Preparing document material...');
          const preparedSourceText = await fetchPreparedSourceForAudio(item, abortCtrl.signal);
          const complexity = analyzeAudioSourceComplexity(
            preparedSourceText,
            item,
            trimmedInstructions
          );

          let episodesToRun: Array<{
            partNumber?: number;
            totalParts?: number;
            episodeTitle?: string;
            episodeFocus?: string;
            targetMinWords: number;
            targetMaxWords: number;
          }> = [
            {
              targetMinWords: complexity.estimatedSingleWordsMin,
              targetMaxWords: complexity.estimatedSingleWordsMax,
            },
          ];

          if (complexity.needsSeriesPlanning) {
            setGenerationPhase('Analyzing material depth and episode pacing...');
            gameLoader.updateStatus('Analyzing material depth and episode pacing...');
            const plan: AudioSeriesPlan = await planAudioSeriesForItem({
              item,
              sourceText: preparedSourceText,
              complexity,
              speakerCount,
              language,
              style: activeStyle,
              customInstructions: trimmedInstructions || undefined,
              signal: abortCtrl.signal,
            });

            if (plan.requiresSeries && plan.episodes.length > 1) {
              gameLoader.pauseForPrompt();
              const decision = await promptAudioSeriesConfirmation({
                reason: plan.reason,
                estimatedTotalMinutes: plan.estimatedTotalMinutes,
                episodes: plan.episodes,
              });

              if (decision === 'cancel' || abortCtrl.signal.aborted) {
                throw new DOMException('Cancelled by user', 'AbortError');
              }

              gameLoader.resumeFromPrompt('Writing spoken script...');
              if (decision === 'series') {
                episodesToRun = plan.episodes.map((ep) => ({
                  partNumber: ep.partNumber,
                  totalParts: plan.episodes.length,
                  episodeTitle: ep.title,
                  episodeFocus: ep.focusSummary,
                  targetMinWords: ep.targetMinWords,
                  targetMaxWords: ep.targetMaxWords,
                }));
              }
            }
          }

          intendedEpisodeCount = episodesToRun.length;
          const seriesId =
            episodesToRun.length > 1
              ? `ser_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
              : undefined;

          let previousEpisodeSummary = '';

          for (let epIdx = 0; epIdx < episodesToRun.length; epIdx++) {
            const ep = episodesToRun[epIdx];
            if (epIdx > 0) {
              const prepMsg = `Part ${epIdx + 1}/${episodesToRun.length} • Preparing next episode...`;
              setGenerationPhase(prepMsg);
              gameLoader.updateStatus(prepMsg);
              await abortAwareDelay(1200, abortCtrl.signal);
            }

            const phasePrefix =
              episodesToRun.length > 1
                ? `Part ${ep.partNumber}/${ep.totalParts} • `
                : '';

            const scriptMsg = `${phasePrefix}Writing spoken script...`;
            setGenerationPhase(scriptMsg);
            gameLoader.updateStatus(scriptMsg);
            const script = await generateAudioScriptForItem(item, {
              speakerCount,
              language,
              style: activeStyle,
              customInstructions: trimmedInstructions || undefined,
              preparedSourceText,
              targetMinWords: ep.targetMinWords,
              targetMaxWords: ep.targetMaxWords,
              seriesContext:
                seriesId && ep.partNumber && ep.totalParts && ep.episodeTitle && ep.episodeFocus
                  ? {
                      partNumber: ep.partNumber,
                      totalParts: ep.totalParts,
                      episodeTitle: ep.episodeTitle,
                      episodeFocus: ep.episodeFocus,
                      previousEpisodeSummary: previousEpisodeSummary || undefined,
                    }
                  : undefined,
              signal: abortCtrl.signal,
            });

            previousEpisodeSummary = `${script.title}: ${script.turns
              .slice(-2)
              .map((t) => t.text)
              .join(' ')
              .slice(0, 260)}`;

            const synthMsg = `${phasePrefix}Synthesizing speech...`;
            setGenerationPhase(synthMsg);
            gameLoader.updateStatus(synthMsg);
            const synthResult = await synthesizeWithTtsFallback({
              turns: script.turns,
              speakerCount,
              language,
              style: activeStyle,
              signal: abortCtrl.signal,
              onConfirmFallback: async (choice) => {
                if (abortCtrl.signal.aborted) return false;
                gameLoader.pauseForPrompt();
                const approved = await promptTtsFallbackConfirmation(choice);
                if (approved && !abortCtrl.signal.aborted) {
                  const nextMsg = `${phasePrefix}${
                    choice.recommendedProvider === 'piper'
                      ? 'Synthesizing via Piper neural TTS...'
                      : 'Preparing interactive Web Speech track...'
                  }`;
                  setGenerationPhase(nextMsg);
                  gameLoader.resumeFromPrompt(nextMsg);
                }
                return approved;
              },
            });

            let storedUrl = '';
            let storedFileId: string | undefined;
            let storedNodeId: string | undefined;
            let storedNodeUrl: string | undefined;
            let storedSizeBytes: number | undefined;
            let resolvedMime =
              synthResult.mimeType || (synthResult.audioBlob ? 'audio/wav' : undefined);

            if (synthResult.audioBlob) {
              const compressMsg = `${phasePrefix}Compressing audio...`;
              setGenerationPhase(compressMsg);
              gameLoader.updateStatus(compressMsg);
              const compressed = await compressAudioBlobClientSide(
                synthResult.audioBlob,
                resolvedMime
              );
              const uploadBlob = compressed.blob;
              resolvedMime = compressed.mimeType || resolvedMime || 'audio/mpeg';

              const uploadMsg = `${phasePrefix}Uploading audio to storage...`;
              setGenerationPhase(uploadMsg);
              gameLoader.updateStatus(uploadMsg);
              await ensureStorageNodesHydrated();
              const safeBase = (script.title || item.title || 'audio-briefing')
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 44);
              const ext =
                resolvedMime.includes('mpeg') || resolvedMime.includes('mp3')
                  ? 'mp3'
                  : resolvedMime.includes('ogg')
                    ? 'ogg'
                    : resolvedMime.includes('webm')
                      ? 'webm'
                      : resolvedMime.includes('mp4') || resolvedMime.includes('aac')
                        ? 'm4a'
                        : 'wav';
              const partSuffix = ep.partNumber ? `-p${ep.partNumber}` : '';
              const audioFile = new File(
                [uploadBlob],
                `${safeBase || 'audio'}${partSuffix}-${Date.now()}.${ext}`,
                { type: resolvedMime }
              );
              const uploadRes = await uploadFileToS3Node(audioFile);

              if (
                uploadRes.status !== 'success' ||
                !uploadRes.fileId ||
                uploadRes.fileId.startsWith('local_') ||
                uploadRes.fileId.startsWith('err_') ||
                !uploadRes.publicOrPresignedUrl ||
                uploadRes.publicOrPresignedUrl.startsWith('blob:')
              ) {
                if (uploadRes.publicOrPresignedUrl?.startsWith('blob:')) {
                  URL.revokeObjectURL(uploadRes.publicOrPresignedUrl);
                }
                throw new Error(
                  'Failed to upload generated audio to S3 storage. Please verify your storage node credentials.'
                );
              }

              storedUrl = uploadRes.publicOrPresignedUrl;
              storedFileId = uploadRes.fileId;
              storedNodeUrl = uploadRes.storageNodeUrl;
              storedNodeId = uploadRes.nodeId;
              storedSizeBytes = uploadRes.sizeBytes ?? audioFile.size;
            } else if (synthResult.provider !== 'webspeech') {
              throw new Error('Speech synthesis did not return an audio file.');
            }

            const saveMsg = `${phasePrefix}Saving episode...`;
            setGenerationPhase(saveMsg);
            gameLoader.updateStatus(saveMsg);
            const newTrack: AudioTrackItem = {
              id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              title: script.title || `${activeStyle} Audio`,
              url: storedUrl,
              fileId: storedFileId,
              nodeId: storedNodeId,
              storageNodeUrl: storedNodeUrl,
              sizeBytes: storedSizeBytes,
              mimeType: resolvedMime,
              sourceType: 'generated',
              ttsProvider: synthResult.provider,
              speakerCount,
              language,
              style: activeStyle,
              customInstructions: trimmedInstructions || undefined,
              seriesId,
              partNumber: ep.partNumber,
              totalParts: ep.totalParts,
              scriptTitle: script.title,
              scriptTurns: synthResult.turns,
              createdAt: new Date().toISOString(),
            };

            const prevList = audioListRef.current;
            const nextList = insertGeneratedTrack(prevList, newTrack);
            audioListRef.current = nextList;
            setAudioList(nextList);
            setResolvedUrls((prev) => ({ ...prev, [newTrack.id]: storedUrl }));
            try {
              await onUpdateAudios(
                nextList,
                storedUrl || nextList.find((t) => t.url)?.url || ''
              );
              savedEpisodeCount += 1;
            } catch (dbErr) {
              audioListRef.current = prevList;
              setAudioList(prevList);
              if (storedFileId) {
                const rollbackCfg = resolveS3ConfigForFile({ nodeId: storedNodeId, nodeUrl: storedNodeUrl || storedFileId });
                await deleteFileFromS3Node(storedFileId, rollbackCfg, storedSizeBytes, storedNodeId).catch(() => false);
              }
              throw dbErr;
            }
          }

          return savedEpisodeCount;
        } finally {
          workflowSignal.removeEventListener('abort', onWorkflowAbort);
          if (generateAbortRef.current === abortCtrl) {
            generateAbortRef.current = null;
            setGenerationPhase(null);
          }
        }
      },
      () => {
        gameLoader.markComplete();
        showXeenapsToast(
          'success',
          intendedEpisodeCount > 1
            ? `AI audio series (${savedEpisodeCount} parts) generated and saved to storage.`
            : 'AI audio generated and saved to storage.'
        );
      },
      (err: any) => {
        gameLoader.cancelLoader();
        const partialNote =
          savedEpisodeCount > 0
            ? ` ${savedEpisodeCount} completed part(s) were safely saved.`
            : '';
        if (err?.name === 'AbortError' || err === 'USER_CANCEL') {
          showXeenapsToast('info', `Audio generation cancelled.${partialNote}`);
        } else if (err?.message === 'TIMEOUT') {
          showXeenapsToast(
            'error',
            `Audio generation timed out.${partialNote || ' Please try again.'}`
          );
        } else {
          showXeenapsToast('error', `${formatUserSafeAiError(err)}${partialNote}`);
        }
      }
    );
  };

  const handleCancelGeneration = () => {
    const ctrl = generateAbortRef.current;
    generateAbortRef.current = null;
    setGenerationPhase(null);
    gameLoader.cancelLoader();
    if (ctrl) {
      ctrl.abort(new DOMException('Cancelled by user', 'AbortError'));
      showXeenapsToast('info', 'Audio generation cancelled.');
    }
  };

  const pauseAllAudioElements = (exceptTrackId?: string) => {
    Object.entries(audioRefs.current).forEach(([id, el]) => {
      if (id !== exceptTrackId && el && !el.paused) {
        try {
          el.pause();
        } catch {}
      }
    });
  };

  const syncAudioTurnPosition = (track: AudioTrackItem, el: HTMLAudioElement) => {
    const turns = track.scriptTurns || [];
    if (turns.length === 0) return;
    const duration =
      Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : audioDurations[track.id] || track.durationSeconds || 0;
    const timings = computeTurnTimings(turns, duration);
    const nextIdx = findActiveTurnIndex(timings, el.currentTime);
    setActiveTurnIdx((prev) => (prev === nextIdx ? prev : nextIdx));
  };

  const handleSeekToTurn = (track: AudioTrackItem, turnIdx: number) => {
    const turns = track.scriptTurns || [];
    const el = audioRefs.current[track.id];
    if (!el || turns.length === 0) return;

    const duration =
      Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : audioDurations[track.id] || track.durationSeconds || 0;
    const timings = computeTurnTimings(turns, duration);
    const targetRange = timings[turnIdx];
    if (!targetRange) return;

    stopWebSpeechRef.current?.();
    stopWebSpeechRef.current = null;
    setPlayingSpeechId(null);
    pauseAllAudioElements(track.id);

    setPlayingAudioId(track.id);
    setActiveTurnIdx(turnIdx);
    el.currentTime = Math.max(0, targetRange.startSec + 0.02);
    el.play().catch(() => {});
  };

  const handleToggleWebSpeech = (track: AudioTrackItem) => {
    pauseAllAudioElements();
    setPlayingAudioId(null);

    if (playingSpeechId === track.id) {
      stopWebSpeechRef.current?.();
      stopWebSpeechRef.current = null;
      setPlayingSpeechId(null);
      setActiveTurnIdx(-1);
      return;
    }

    stopWebSpeechRef.current?.();
    const turns = track.scriptTurns || [];
    if (turns.length === 0) {
      showXeenapsToast('warning', 'No transcript lines available to speak.');
      return;
    }

    setPlayingSpeechId(track.id);
    setExpandedScriptId(track.id);
    stopWebSpeechRef.current = speakScriptViaWebSpeech(turns, track.language, {
      onTurnChange: (idx) => setActiveTurnIdx(idx),
      onComplete: () => {
        setPlayingSpeechId(null);
        setActiveTurnIdx(-1);
        stopWebSpeechRef.current = null;
      },
      onError: (msg) => {
        setPlayingSpeechId(null);
        setActiveTurnIdx(-1);
        stopWebSpeechRef.current = null;
        showXeenapsToast('error', msg);
      },
    });
  };

  const handleDeleteTrack = async (track: AudioTrackItem) => {
    const confirmed = await showXeenapsDeleteConfirm(1);
    if (!confirmed) return;

    if (playingSpeechId === track.id) {
      stopWebSpeechRef.current?.();
      stopWebSpeechRef.current = null;
      setPlayingSpeechId(null);
      setActiveTurnIdx(-1);
    }

    if (playingAudioId === track.id) {
      const activeEl = audioRefs.current[track.id];
      if (activeEl && !activeEl.paused) {
        try {
          activeEl.pause();
        } catch {}
      }
      setPlayingAudioId(null);
      setActiveTurnIdx(-1);
    }

    const prevList = audioList;
    const nextList = prevList.filter((a) => a.id !== track.id);
    const nextActive = nextList.find((a) => a.url)?.url || '';
    setAudioList(nextList);
    try {
      await onUpdateAudios(nextList, nextActive);
      showXeenapsToast('success', 'Audio track deleted.');

      if (track.fileId && !track.fileId.startsWith('local_') && !track.fileId.startsWith('err_')) {
        await ensureStorageNodesHydrated().catch(() => {});
        const parsedMeta = parseStorageNodeCell(track.storageNodeUrl);
        const effectiveNodeId = track.nodeId || parsedMeta.nodeId;
        const effectiveSize = track.sizeBytes ?? parsedMeta.sizeBytes;
        const cfg = resolveS3ConfigForFile({ nodeId: effectiveNodeId, nodeUrl: parsedMeta.url || track.storageNodeUrl || track.fileId });
        await deleteFileFromS3Node(track.fileId, cfg, effectiveSize, effectiveNodeId).catch(() => false);
      }
    } catch {
      setAudioList(prevList);
    }
  };

  const resolveAudioDownloadExtension = (mimeHint?: string, urlHint?: string): string => {
    const m = (mimeHint || '').toLowerCase();
    const u = (urlHint || '').toLowerCase().split('?')[0];
    if (m.includes('mpeg') || m.includes('mp3') || u.endsWith('.mp3')) return 'mp3';
    if (m.includes('ogg') || u.endsWith('.ogg')) return 'ogg';
    if (m.includes('webm') || u.endsWith('.webm')) return 'webm';
    if (m.includes('mp4') || m.includes('aac') || u.endsWith('.m4a') || u.endsWith('.mp4')) return 'm4a';
    return 'wav';
  };

  const handleDownloadTrack = async (track: AudioTrackItem, targetUrl: string) => {
    if (!targetUrl || downloadingTrackId === track.id) return;
    setDownloadingTrackId(track.id);
    const safeTitle =
      track.title.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').slice(0, 72) ||
      'audio-briefing';

    try {
      const response = await fetch(targetUrl);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const blob = await response.blob();
      const ext = resolveAudioDownloadExtension(blob.type || track.mimeType, targetUrl);
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `${safeTitle}.${ext}`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    } catch {
      const ext = resolveAudioDownloadExtension(track.mimeType, targetUrl);
      const fallbackLink = document.createElement('a');
      fallbackLink.href = targetUrl;
      fallbackLink.download = `${safeTitle}.${ext}`;
      fallbackLink.rel = 'noopener noreferrer';
      fallbackLink.style.display = 'none';
      document.body.appendChild(fallbackLink);
      fallbackLink.click();
      document.body.removeChild(fallbackLink);
    } finally {
      setDownloadingTrackId((prev) => (prev === track.id ? null : prev));
    }
  };

  const getTrackSourceBadge = (track: AudioTrackItem): string => {
    if (track.sourceType === 'link') return 'External Audio Link';
    if (track.ttsProvider === 'webspeech') return 'Interactive Voice Script';
    return 'Generated Audio';
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300 font-sans">
      {/* Studio & Link Toolbar */}
      <div className="p-5 bg-slate-50 rounded-2xl border border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary text-secondary flex items-center justify-center shadow-sm shrink-0">
              <SpeakerWaveIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-primary">AI Audio Briefing</h3>
              <p className="text-xs text-slate-500">
                Configure speakers, language, and communication style
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setIsAddLinkOpen((prev) => !prev);
              setLinkError(null);
            }}
            className="min-h-11 px-4 py-2 bg-white border border-slate-300 hover:border-primary text-primary hover:bg-slate-50 rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
          >
            {isAddLinkOpen ? (
              <XMarkIcon className="w-4 h-4 shrink-0" />
            ) : (
              <PlusIcon className="w-4 h-4 shrink-0" />
            )}
            <span>{isAddLinkOpen ? 'Close Link Form' : 'Add Audio Link'}</span>
          </button>
        </div>

        {/* External Audio Link Drawer */}
        {isAddLinkOpen && (
          <form
            onSubmit={handleSaveExternalAudioLink}
            className="p-4 bg-white rounded-xl border border-slate-200 space-y-3"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="text-sm font-semibold text-slate-600 block">Audio URL</label>
                <input
                  type="url"
                  value={linkUrlInput}
                  onChange={(e) => {
                    setLinkUrlInput(e.target.value);
                    if (linkError) setLinkError(null);
                  }}
                  placeholder="https://example.com/lecture.mp3"
                  className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-normal text-primary outline-none focus:bg-white focus:border-primary transition-colors"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-semibold text-slate-600 block">
                  Track Title (Optional)
                </label>
                <input
                  type="text"
                  value={linkTitleInput}
                  onChange={(e) => setLinkTitleInput(e.target.value)}
                  placeholder="Episode title..."
                  className="w-full min-h-11 px-3.5 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-base font-normal text-primary outline-none focus:bg-white focus:border-primary transition-colors"
                />
              </div>
            </div>

            {linkError && (
              <div className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-700">
                <ExclamationCircleIcon className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{linkError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setIsAddLinkOpen(false);
                  setLinkError(null);
                }}
                className="min-h-11 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-600 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isValidatingLink}
                className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isValidatingLink ? (
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <PlusIcon className="w-4 h-4 shrink-0" />
                )}
                <span>{isValidatingLink ? 'Verifying Audio...' : 'Verify & Save Link'}</span>
              </button>
            </div>
          </form>
        )}

        {/* AI Generation Configuration */}
        <div className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
            <FormDropdown
              label="Speakers"
              value={String(speakerCount)}
              onChange={(val) => {
                const nextCount = Number(val) <= 1 ? 1 : 2;
                setSpeakerCount(nextCount);
                setStyle((prevStyle) =>
                  normalizeAudioStyleForSpeakerCount(prevStyle, nextCount)
                );
              }}
              options={AUDIO_SPEAKER_OPTIONS.map((opt) => ({
                label: opt.label,
                value: String(opt.value),
              }))}
              allowCustom={false}
              isMulti={false}
              disabled={Boolean(generationPhase) || !item.extractedJsonId}
            />

            <FormDropdown
              label="Language"
              value={language}
              onChange={(val) => setLanguage(val)}
              options={AUDIO_LANGUAGE_OPTIONS}
              allowCustom={false}
              isMulti={false}
              disabled={Boolean(generationPhase) || !item.extractedJsonId}
            />

            <FormDropdown
              label="Communication Style"
              value={style}
              onChange={(val) => setStyle(val as AudioStyleOption)}
              options={availableStyleOptions}
              allowCustom={false}
              isMulti={false}
              disabled={Boolean(generationPhase) || !item.extractedJsonId}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-end">
            <div className="lg:col-span-9">
              <FormField label="Focus & Script Instructions (Optional)">
                <FormAutoTextarea
                  value={customInstructions}
                  onChange={setCustomInstructions}
                  disabled={Boolean(generationPhase) || !item.extractedJsonId}
                  placeholder="Optional: Ask AI to emphasize specific sections, practical examples, or customize the script flow..."
                />
              </FormField>
            </div>

            <div className="lg:col-span-3 flex items-center">
              <button
                type="button"
                onClick={handleGenerateAiAudio}
                disabled={Boolean(generationPhase) || !item.extractedJsonId}
                title={!item.extractedJsonId ? 'Extract document text first to create AI audio' : undefined}
                className="w-full min-h-11 px-4 py-2.5 bg-secondary hover:bg-secondary-dark text-primary text-sm font-bold rounded-xl shadow-sm transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-secondary"
              >
                <SparklesIcon className="w-4 h-4 shrink-0" />
                <span>Create Audio</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Audio List */}
      <div className="space-y-3">
        {audioList.length > 0 ? (
          <div className="space-y-3">
            {audioList.map((track) => {
              const playbackUrl = resolvedUrls[track.id] || track.url || '';
              const isScriptExpanded = expandedScriptId === track.id;
              const isSpeaking = playingSpeechId === track.id;
              const isAudioPlayingTrack = playingAudioId === track.id;
              const isTrackActive = isSpeaking || isAudioPlayingTrack;
              const hasScript = Array.isArray(track.scriptTurns) && track.scriptTurns.length > 0;
              const knownDuration = audioDurations[track.id] || track.durationSeconds || 0;
              const turnTimings =
                hasScript && playbackUrl && knownDuration > 0
                  ? computeTurnTimings(track.scriptTurns || [], knownDuration)
                  : [];

              return (
                <div
                  key={track.id}
                  className="bg-white rounded-2xl border border-slate-300 p-4 shadow-sm space-y-3 transition-all hover:border-primary/40"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-primary truncate">{track.title}</h4>
                        <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-xs font-semibold">
                          {getTrackSourceBadge(track)}
                        </span>
                        {track.partNumber && track.totalParts && track.totalParts > 1 && (
                          <span className="px-2 py-0.5 rounded-lg bg-sky-50 border border-sky-200 text-primary text-xs font-semibold">
                            Part {track.partNumber}/{track.totalParts}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        {track.speakerCount && (
                          <span>
                            {track.speakerCount === 1
                              ? '1 Speaker'
                              : `${track.speakerCount} Speakers`}
                          </span>
                        )}
                        {track.language && <span>{track.language}</span>}
                        {track.style && <span>{track.style}</span>}
                        <span>{new Date(track.createdAt).toLocaleDateString()}</span>
                      </div>
                      {track.customInstructions && (
                        <p className="text-xs text-slate-500 line-clamp-2">
                          Focus: {track.customInstructions}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {hasScript && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedScriptId(isScriptExpanded ? null : track.id)
                          }
                          className="min-h-10 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-primary transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <DocumentTextIcon className="w-4 h-4 shrink-0" />
                          <span>{isScriptExpanded ? 'Hide Script' : 'Transcript'}</span>
                        </button>
                      )}

                      {playbackUrl && (
                        <button
                          type="button"
                          onClick={() => handleDownloadTrack(track, playbackUrl)}
                          disabled={downloadingTrackId === track.id}
                          className="min-h-10 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-primary transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          {downloadingTrackId === track.id ? (
                            <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                          )}
                          <span>{downloadingTrackId === track.id ? 'Downloading...' : 'Download'}</span>
                        </button>
                      )}

                      {track.sourceType === 'link' && playbackUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(playbackUrl);
                            showXeenapsToast('success', 'Audio URL copied.');
                          }}
                          className="min-h-10 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-primary transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <DocumentDuplicateIcon className="w-4 h-4 shrink-0" />
                          <span>Copy URL</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteTrack(track)}
                        className="min-h-10 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white text-xs sm:text-sm font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <TrashIcon className="w-4 h-4 shrink-0" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Audio Player */}
                  {playbackUrl ? (
                    <audio
                      ref={(el) => {
                        audioRefs.current[track.id] = el;
                      }}
                      controls
                      preload="metadata"
                      src={playbackUrl}
                      className="w-full"
                      onLoadedMetadata={(e) => {
                        const dur = e.currentTarget.duration;
                        if (Number.isFinite(dur) && dur > 0) {
                          setAudioDurations((prev) =>
                            prev[track.id] === dur ? prev : { ...prev, [track.id]: dur }
                          );
                        }
                      }}
                      onPlay={(e) => {
                        stopWebSpeechRef.current?.();
                        stopWebSpeechRef.current = null;
                        setPlayingSpeechId(null);
                        pauseAllAudioElements(track.id);
                        setPlayingAudioId(track.id);
                        syncAudioTurnPosition(track, e.currentTarget);
                      }}
                      onTimeUpdate={(e) => {
                        if (playingAudioId === track.id || !e.currentTarget.paused) {
                          if (playingAudioId !== track.id) setPlayingAudioId(track.id);
                          syncAudioTurnPosition(track, e.currentTarget);
                        }
                      }}
                      onSeeked={(e) => {
                        if (playingAudioId === track.id || !e.currentTarget.paused) {
                          syncAudioTurnPosition(track, e.currentTarget);
                        }
                      }}
                      onEnded={() => {
                        setPlayingAudioId((prev) => (prev === track.id ? null : prev));
                        setActiveTurnIdx(-1);
                      }}
                    />
                  ) : hasScript ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <span className="text-xs sm:text-sm font-medium text-slate-600">
                        Browser voice playback ready for this script
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleWebSpeech(track)}
                        className={`min-h-11 px-4 py-2 rounded-xl text-sm font-bold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                          isSpeaking
                            ? 'bg-rose-600 hover:bg-rose-700 text-white'
                            : 'bg-primary hover:bg-primary-dark text-white'
                        }`}
                      >
                        {isSpeaking ? (
                          <StopIcon className="w-4 h-4 shrink-0" />
                        ) : (
                          <PlayIcon className="w-4 h-4 shrink-0" />
                        )}
                        <span>{isSpeaking ? 'Stop Speaking' : 'Play Voice'}</span>
                      </button>
                    </div>
                  ) : null}

                  {/* Collapsible Transcript */}
                  {isScriptExpanded && hasScript && (
                    <div
                      ref={(el) => {
                        transcriptContainerRefs.current[track.id] = el;
                      }}
                      className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 max-h-72 overflow-y-auto custom-scrollbar"
                    >
                      {(track.scriptTurns || []).map((turn, tIdx) => {
                        const isActiveLine = isTrackActive && activeTurnIdx === tIdx;
                        const turnTiming = turnTimings[tIdx];
                        const canSeekAudio = Boolean(playbackUrl && turnTiming);

                        return (
                          <div
                            key={tIdx}
                            ref={(el) => {
                              turnLineRefs.current[`${track.id}_${tIdx}`] = el;
                            }}
                            onClick={
                              canSeekAudio ? () => handleSeekToTurn(track, tIdx) : undefined
                            }
                            className={`p-3 rounded-xl text-xs sm:text-sm leading-relaxed transition-colors ${
                              canSeekAudio ? 'cursor-pointer' : ''
                            } ${
                              isActiveLine
                                ? 'bg-primary text-white shadow-sm'
                                : canSeekAudio
                                  ? 'bg-white border border-slate-200 text-slate-700 hover:border-primary/40 hover:bg-sky-50/40'
                                  : 'bg-white border border-slate-200 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-0.5">
                              <span
                                className={`font-bold ${
                                  isActiveLine ? 'text-secondary' : 'text-primary'
                                }`}
                              >
                                {turn.speaker}:
                              </span>
                              {turnTiming && (
                                <span
                                  className={`font-mono text-xs ${
                                    isActiveLine ? 'text-white/80' : 'text-slate-400'
                                  }`}
                                >
                                  {formatAudioTimestamp(turnTiming.startSec)}
                                </span>
                              )}
                            </div>
                            <p>{turn.text}</p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 text-center bg-slate-50 rounded-2xl border-2 border-dashed border-slate-300 space-y-2">
            <SpeakerWaveIcon className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-xs font-semibold text-slate-500">
              No audio tracks added or generated for this document yet.
            </p>
          </div>
        )}
      </div>

      <FullscreenGameLoader
        isOpen={gameLoader.isLoaderOpen}
        isProcessComplete={gameLoader.isProcessComplete}
        isPausedForPrompt={gameLoader.isPausedForPrompt}
        initialGame={gameLoader.preferredGame}
        mode="audio"
        statusMessage={gameLoader.statusMessage ?? generationPhase}
        onGameChange={gameLoader.setPreferredGame}
        onCancel={handleCancelGeneration}
        onClose={gameLoader.closeLoader}
      />
    </div>
  );
};

export default LibraryAudioTab;
