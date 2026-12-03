import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  PauseIcon,
  PlayIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { ConceptVideoItem } from '@logic/types';
import {
  CompiledWhiteboardVideo,
  compileConceptVideoToWhiteboard,
} from '@logic/services/whiteboard/whiteboardLayoutEngine';
import {
  findActiveVideoScene,
  renderWhiteboardFrame,
} from '@logic/services/whiteboard/whiteboardStageRenderer';
import { exportWhiteboardVideoToBlob } from '@logic/services/whiteboard/whiteboardVideoExporter';
import { resolveSpeechLocale } from '@logic/services/tts/webSpeechTtsProvider';
import { formatAudioTimestamp } from '@logic/utils/audioSubtitleUtils';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface ConceptVideoPlayerModalProps {
  video: ConceptVideoItem | null;
  resolvedAudioUrl?: string;
  onClose: () => void;
}

const SPEED_OPTIONS = [1, 1.25, 1.5] as const;

export const ConceptVideoPlayerModal: React.FC<ConceptVideoPlayerModalProps> = ({
  video,
  resolvedAudioUrl,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [showSubtitles, setShowSubtitles] = useState(true);
  const [exportPercent, setExportPercent] = useState<number | null>(null);
  const [compiledVideo, setCompiledVideo] = useState<CompiledWhiteboardVideo | null>(null);
  const [isCompilingBoard, setIsCompilingBoard] = useState(false);

  const currentTimeRef = useRef(0);
  const spokenSceneIdRef = useRef<string | null>(null);
  const isPlayingRef = useRef(false);
  isPlayingRef.current = isPlaying;

  const hasAudioFile = Boolean(resolvedAudioUrl);
  const totalDuration = useMemo(
    () => Math.max(1, video?.totalDurationSec || 10),
    [video]
  );

  // Lock body scroll & Escape shortcut
  useEffect(() => {
    if (!video) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [video, onClose]);

  // Reset state & compile deterministic Whiteboard stroke paths when opening a video
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTimeSec(0);
    currentTimeRef.current = 0;
    spokenSceneIdRef.current = null;
    setCompiledVideo(null);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }

    if (!video) {
      setIsCompilingBoard(false);
      return;
    }

    let cancelled = false;
    setIsCompilingBoard(true);
    compileConceptVideoToWhiteboard(video)
      .then((compiled) => {
        if (!cancelled) {
          setCompiledVideo(compiled);
          setIsCompilingBoard(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setIsCompilingBoard(false);
          showXeenapsToast('error', err?.message || 'Failed to prepare whiteboard stage.');
        }
      });

    return () => {
      cancelled = true;
      exportAbortRef.current?.abort();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    };
  }, [video]);

  const drawAtTime = useCallback(
    (timeSec: number) => {
      if (!compiledVideo || !canvasRef.current) return;
      const ctx = canvasRef.current.getContext('2d');
      if (!ctx) return;
      renderWhiteboardFrame(ctx, compiledVideo, timeSec, 1280, 720, { showSubtitles });
    },
    [compiledVideo, showSubtitles]
  );

  // Sync Web Speech per beat/scene when no audio file is attached
  const triggerWebSpeechForTime = useCallback(
    (timeSec: number, forceRestart = false) => {
      if (!video || hasAudioFile) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      const { scene } = findActiveVideoScene(video.scenes, timeSec);

      let targetKey = scene.id;
      let targetText = scene.narration;

      if (scene.beats && scene.beats.length > 0) {
        let beatIdx = scene.beats.length - 1;
        for (let i = 0; i < scene.beats.length; i++) {
          const b = scene.beats[i];
          const bStart = b.startSec ?? scene.startSec;
          const bEnd = b.endSec ?? scene.endSec;
          if (timeSec >= bStart && timeSec < bEnd) {
            beatIdx = i;
            break;
          }
        }
        targetKey = `${scene.id}:${beatIdx}`;
        targetText = scene.beats[beatIdx]?.narration || scene.narration;
      }

      if (!forceRestart && spokenSceneIdRef.current === targetKey) return;

      const sameSceneActive =
        !forceRestart &&
        spokenSceneIdRef.current?.startsWith(`${scene.id}:`) &&
        window.speechSynthesis.speaking;
      if (sameSceneActive) {
        return;
      }

      spokenSceneIdRef.current = targetKey;

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(targetText);
        utterance.lang = resolveSpeechLocale(video.language);
        utterance.rate = playbackRate;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Ignore speech synthesis errors cleanly
      }
    },
    [video, hasAudioFile, playbackRate]
  );

  // Sync audio element playback state & speed
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !hasAudioFile) return;
    audioEl.playbackRate = playbackRate;
    if (isPlaying && compiledVideo) {
      if (audioEl.currentTime >= totalDuration - 0.1) {
        audioEl.currentTime = 0;
        currentTimeRef.current = 0;
        setCurrentTimeSec(0);
      }
      audioEl.play().catch(() => {
        setIsPlaying(false);
      });
    } else {
      audioEl.pause();
    }
  }, [isPlaying, compiledVideo, hasAudioFile, playbackRate, totalDuration]);

  // Cancel Web Speech cleanly when paused
  useEffect(() => {
    if (!isPlaying && !hasAudioFile && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
      spokenSceneIdRef.current = null;
    }
  }, [isPlaying, hasAudioFile]);

  // Main render / animation loop
  useEffect(() => {
    if (!video || !compiledVideo) return;
    drawAtTime(currentTimeRef.current);

    if (!isPlaying) return;

    let rafId = 0;
    let lastPerf = performance.now();

    if (!hasAudioFile) {
      triggerWebSpeechForTime(currentTimeRef.current);
    }

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastPerf) / 1000) * playbackRate;
      lastPerf = now;

      let nextTime = currentTimeRef.current;
      if (hasAudioFile && audioRef.current) {
        nextTime = audioRef.current.currentTime;
        if (audioRef.current.ended || nextTime >= totalDuration) {
          currentTimeRef.current = totalDuration;
          setCurrentTimeSec(totalDuration);
          drawAtTime(totalDuration);
          setIsPlaying(false);
          return;
        }
      } else {
        nextTime = currentTimeRef.current + dtSec;
        if (nextTime >= totalDuration) {
          currentTimeRef.current = totalDuration;
          setCurrentTimeSec(totalDuration);
          drawAtTime(totalDuration);
          setIsPlaying(false);
          return;
        }
        triggerWebSpeechForTime(nextTime);
      }

      currentTimeRef.current = nextTime;
      setCurrentTimeSec(nextTime);
      drawAtTime(nextTime);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    video,
    compiledVideo,
    isPlaying,
    hasAudioFile,
    playbackRate,
    totalDuration,
    drawAtTime,
    triggerWebSpeechForTime,
  ]);

  const handleSeek = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(totalDuration, targetSec));
    currentTimeRef.current = clamped;
    setCurrentTimeSec(clamped);
    spokenSceneIdRef.current = null;
    if (audioRef.current && hasAudioFile) {
      audioRef.current.currentTime = clamped;
    }
    drawAtTime(clamped);
    if (isPlayingRef.current && !hasAudioFile) {
      triggerWebSpeechForTime(clamped, true);
    }
  };

  const handleTogglePlay = () => {
    if (!compiledVideo) return;
    if (currentTimeRef.current >= totalDuration - 0.1) {
      handleSeek(0);
    }
    setIsPlaying((prev) => !prev);
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const nextSpeed = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(nextSpeed);
  };

  const handleExportVideo = async () => {
    if (!video || !compiledVideo || exportPercent !== null) return;
    setIsPlaying(false);
    exportAbortRef.current?.abort();
    const ctrl = new AbortController();
    exportAbortRef.current = ctrl;
    setExportPercent(0);

    try {
      const result = await exportWhiteboardVideoToBlob(
        compiledVideo,
        resolvedAudioUrl,
        (pct) => setExportPercent(pct),
        ctrl.signal
      );

      const safeName =
        video.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 60) || 'explainer-video';
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${safeName}.${result.extension}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showXeenapsToast('success', 'Explainer video exported to your device.');
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showXeenapsToast('error', err?.message || 'Failed to export video.');
      }
    } finally {
      setExportPercent(null);
    }
  };

  if (!video || typeof document === 'undefined') {
    return null;
  }

  const activeSceneInfo = findActiveVideoScene(video.scenes, currentTimeSec);

  return createPortal(
    <div
      className="fixed inset-0 xeenaps-modal-overlay bg-slate-950/95 flex flex-col justify-between p-4 md:p-6 overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label={video.title}
    >
      {hasAudioFile && (
        <audio ref={audioRef} src={resolvedAudioUrl} preload="auto" />
      )}

      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="min-w-0 flex-1 text-white">
          <h3 className="text-sm md:text-base font-bold truncate">{video.title}</h3>
          <p className="text-xs text-slate-300 font-medium truncate">
            {`Scene ${activeSceneInfo.index + 1} of ${video.scenes.length} · ${activeSceneInfo.scene.title}`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportVideo}
            disabled={exportPercent !== null || isCompilingBoard || !compiledVideo}
            className="min-h-11 px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary-dark text-primary text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 shadow-sm"
          >
            {exportPercent !== null ? (
              <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
            )}
            <span>
              {exportPercent !== null ? `Exporting ${exportPercent}%` : 'Export Video'}
            </span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-11 min-w-11 flex items-center justify-center text-white/80 hover:text-white bg-white/10 hover:bg-white/20 rounded-xl transition-colors cursor-pointer"
            title="Close (Esc)"
            aria-label="Close"
          >
            <XMarkIcon className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Main Stage + Scene Strip */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 py-3 overflow-hidden">
        {/* 1280x720 Canvas Stage */}
        <div className="flex-1 min-h-0 flex items-center justify-center">
          <div className="w-full max-w-5xl aspect-video rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-slate-900 relative">
            <canvas
              ref={canvasRef}
              width={1280}
              height={720}
              onClick={handleTogglePlay}
              className="w-full h-full object-contain cursor-pointer block"
            />
            {isCompilingBoard && (
              <div className="absolute inset-0 bg-slate-950/75 flex items-center justify-center gap-2.5 text-white text-xs font-bold">
                <ArrowPathIcon className="w-4 h-4 animate-spin" />
                <span>Preparing whiteboard strokes...</span>
              </div>
            )}
          </div>
        </div>

        {/* Scene Navigator Sidebar */}
        <div className="w-full lg:w-72 bg-slate-900/90 border border-white/10 rounded-2xl p-3 flex flex-col gap-2 overflow-y-auto shrink-0 max-h-40 lg:max-h-full">
          <span className="text-xs font-bold text-slate-300 px-1">
            Scenes
          </span>
          <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-x-visible">
            {video.scenes.map((scene, idx) => {
              const isActive = idx === activeSceneInfo.index;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => handleSeek(scene.startSec)}
                  className={`min-h-11 min-w-44 lg:min-w-0 w-full text-left p-2.5 rounded-xl border transition-colors cursor-pointer shrink-0 ${
                    isActive
                      ? 'bg-primary border-sky-400 text-white'
                      : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="truncate">{`${idx + 1}. ${scene.title}`}</span>
                    <span className="font-mono text-slate-300 shrink-0">
                      {formatAudioTimestamp(scene.startSec)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300/80 line-clamp-1 mt-0.5">
                    {scene.headline}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Controls Bar */}
      <div className="bg-slate-900/90 border border-white/10 rounded-2xl px-4 py-3 space-y-2 shrink-0">
        <input
          type="range"
          min={0}
          max={totalDuration}
          step={0.05}
          value={Math.min(currentTimeSec, totalDuration)}
          onChange={(e) => handleSeek(Number(e.target.value))}
          className="w-full accent-yellow-400 cursor-pointer"
          aria-label="Seek video timeline"
        />

        <div className="flex flex-wrap items-center justify-between gap-3 text-white">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="min-h-11 px-4 py-2 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              {isPlaying ? (
                <>
                  <PauseIcon className="w-4 h-4 shrink-0" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <PlayIcon className="w-4 h-4 fill-current shrink-0" />
                  <span>Play</span>
                </>
              )}
            </button>

            <span className="text-xs font-mono font-semibold text-slate-300">
              {`${formatAudioTimestamp(currentTimeSec)} / ${formatAudioTimestamp(totalDuration)}`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCycleSpeed}
              className="min-h-10 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-bold text-white transition-colors cursor-pointer"
            >
              {`${playbackRate}x`}
            </button>

            <button
              type="button"
              onClick={() => setShowSubtitles((prev) => !prev)}
              className={`min-h-10 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer ${
                showSubtitles
                  ? 'bg-secondary text-primary'
                  : 'bg-white/10 hover:bg-white/20 text-white'
              }`}
            >
              {showSubtitles ? 'Subtitles On' : 'Subtitles Off'}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default ConceptVideoPlayerModal;
