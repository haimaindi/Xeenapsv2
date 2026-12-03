import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from '@heroicons/react/24/outline';
import { CheckCircle2, Gamepad2, Play, Volume2, VolumeX } from 'lucide-react';
import {
  FLAPPY_BEST_SCORE_KEY,
  GAME_LOADER_STATUS_MESSAGES,
  GAME_LOADER_TITLES,
  GameLoaderMode,
  LoaderGameType,
  playGameTone,
  readPreferredLoaderGame,
  readStoredBestScore,
  savePreferredLoaderGame,
  SNAKE_BEST_SCORE_KEY,
} from './gameLoaderConfig';
import { FlappyLogoCanvas } from './FlappyLogoCanvas';
import { SnakeFullscreenCanvas } from './SnakeFullscreenCanvas';

export interface FullscreenGameLoaderProps {
  isOpen: boolean;
  isProcessComplete?: boolean;
  isPausedForPrompt?: boolean;
  initialGame?: LoaderGameType;
  mode?: GameLoaderMode;
  title?: string;
  statusMessage?: string | null;
  completeTitle?: string;
  completeMessage?: string;
  onGameChange?: (game: LoaderGameType) => void;
  onCancel?: () => void;
  onClose: () => void;
}

export const FullscreenGameLoader: React.FC<FullscreenGameLoaderProps> = ({
  isOpen,
  isProcessComplete = false,
  isPausedForPrompt = false,
  initialGame,
  mode = 'insights',
  title,
  statusMessage,
  completeTitle = 'Process Complete!',
  completeMessage = 'Your request has finished. The game is paused—would you like to continue playing or close now?',
  onGameChange,
  onCancel,
  onClose,
}) => {
  const [activeGame, setActiveGame] = useState<LoaderGameType>(() =>
    readPreferredLoaderGame(initialGame || 'flappy')
  );
  const [messageIndex, setMessageIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState<number>(() => {
    const resolved = readPreferredLoaderGame(initialGame || 'flappy');
    return readStoredBestScore(
      resolved === 'flappy' ? FLAPPY_BEST_SCORE_KEY : SNAKE_BEST_SCORE_KEY
    );
  });
  const [muted, setMuted] = useState(false);
  const [showCancelWarning, setShowCancelWarning] = useState(false);
  const [showCompletePrompt, setShowCompletePrompt] = useState(false);

  const prevIsOpenRef = useRef(false);
  const prevCompleteRef = useRef(false);

  // Sync open/reset lifecycle
  useEffect(() => {
    const justOpened = isOpen && !prevIsOpenRef.current;
    prevIsOpenRef.current = isOpen;

    if (!isOpen) {
      setShowCancelWarning(false);
      setShowCompletePrompt(false);
      prevCompleteRef.current = false;
      return;
    }

    if (justOpened) {
      const nextGame = initialGame || readPreferredLoaderGame('flappy');
      setActiveGame(nextGame);
      setScore(0);
      setBestScore(
        readStoredBestScore(
          nextGame === 'flappy' ? FLAPPY_BEST_SCORE_KEY : SNAKE_BEST_SCORE_KEY
        )
      );
      setShowCancelWarning(false);
      setShowCompletePrompt(Boolean(isProcessComplete));
      prevCompleteRef.current = Boolean(isProcessComplete);
    }
  }, [isOpen, initialGame, isProcessComplete]);

  // Detect process completion transition: immediately pause game & show confirmation
  useEffect(() => {
    if (!isOpen) return;
    const justCompleted = isProcessComplete && !prevCompleteRef.current;
    prevCompleteRef.current = isProcessComplete;

    if (justCompleted) {
      setShowCancelWarning(false);
      setShowCompletePrompt(true);
      playGameTone('complete', muted);
    }
  }, [isOpen, isProcessComplete, muted]);

  // Looping status message rotation while process is still running
  useEffect(() => {
    if (!isOpen || isProcessComplete) return;
    setMessageIndex(0);
    const messages = GAME_LOADER_STATUS_MESSAGES[mode];
    if (messages.length <= 1) return;

    const timer = window.setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % messages.length);
    }, 2400);

    return () => window.clearInterval(timer);
  }, [isOpen, mode, isProcessComplete]);

  // Capture-phase Escape key handling so underlying modals never close accidentally
  useEffect(() => {
    if (!isOpen || isPausedForPrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation?.();
      if (showCompletePrompt) {
        setShowCompletePrompt(false);
        return;
      }
      if (isProcessComplete) {
        onClose();
        return;
      }
      if (onCancel) {
        setShowCancelWarning((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, isPausedForPrompt, isProcessComplete, showCompletePrompt, onCancel, onClose]);

  const handleSwitchGame = (
    nextGame: LoaderGameType,
    e?: React.MouseEvent<HTMLButtonElement>
  ) => {
    e?.currentTarget.blur();
    if (nextGame === activeGame) return;
    setActiveGame(nextGame);
    savePreferredLoaderGame(nextGame);
    onGameChange?.(nextGame);
    setScore(0);
    setBestScore(
      readStoredBestScore(
        nextGame === 'flappy' ? FLAPPY_BEST_SCORE_KEY : SNAKE_BEST_SCORE_KEY
      )
    );
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  const messages = GAME_LOADER_STATUS_MESSAGES[mode];
  const currentLoopMessage = isProcessComplete
    ? 'Process complete · Ready whenever you are'
    : statusMessage || messages[messageIndex % messages.length];
  const modalTitle = isProcessComplete
    ? completeTitle
    : title || GAME_LOADER_TITLES[mode];

  const isGamePaused =
    showCancelWarning || showCompletePrompt || isPausedForPrompt;

  return createPortal(
    <div
      className={`fixed inset-0 w-screen h-dvh xeenaps-modal-overlay bg-white flex flex-col overflow-hidden safe-area-shell ${
        isPausedForPrompt ? 'opacity-0 pointer-events-none' : ''
      }`}
      role="dialog"
      aria-modal={!isPausedForPrompt}
      aria-hidden={isPausedForPrompt}
      aria-label={modalTitle}
    >
      {/* Compact Responsive Top HUD Bar: Score Left, Game Switcher & Mute Top-Right */}
      <header className="shrink-0 bg-white border-b border-slate-200 px-3 py-2 sm:px-5 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4 z-10">
        {/* Left: Score & Best Readout */}
        <div className="flex items-center gap-1.5 text-xs text-slate-500 font-medium tabular-nums whitespace-nowrap shrink-0">
          <span>
            Score <strong className="text-primary">{score}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Best <strong className="text-slate-700">{bestScore}</strong>
          </span>
        </div>

        {/* Right: Segmented Game Switcher + Mute Toggle */}
        <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 shrink-0">
          <div
            className="flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 bg-slate-100 rounded-xl shrink-0"
            role="tablist"
            aria-label="Choose mini-game"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeGame === 'flappy'}
              onClick={(e) => handleSwitchGame('flappy', e)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeGame === 'flappy'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Flappy Logo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeGame === 'snake'}
              onClick={(e) => handleSwitchGame('snake', e)}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                activeGame === 'snake'
                  ? 'bg-white text-primary shadow-sm'
                  : 'text-slate-600 hover:text-primary'
              }`}
            >
              Snake
            </button>
          </div>

          {/* Mute / Unmute Toggle */}
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setMuted((prev) => !prev);
            }}
            aria-label={muted ? 'Unmute game sound' : 'Mute game sound'}
            title={muted ? 'Unmute game sound' : 'Mute game sound'}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-primary flex items-center justify-center transition cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Full-Viewport Game Stage */}
      <main className="relative flex-1 min-h-0 w-full overflow-hidden">
        {activeGame === 'flappy' ? (
          <FlappyLogoCanvas
            isPaused={isGamePaused}
            muted={muted}
            onScoreChange={setScore}
            onBestScoreChange={setBestScore}
          />
        ) : (
          <SnakeFullscreenCanvas
            isPaused={isGamePaused}
            muted={muted}
            onScoreChange={setScore}
            onBestScoreChange={setBestScore}
          />
        )}

        {/* Process Complete Confirmation Overlay (Game Automatically Paused) */}
        {showCompletePrompt && (
          <div
            className="absolute inset-0 z-20 bg-slate-900/45 backdrop-blur-sm p-4 flex items-center justify-center"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="loader-complete-title"
          >
            <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600 mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>

              <div className="space-y-1.5">
                <h4
                  id="loader-complete-title"
                  className="text-base font-bold text-primary"
                >
                  {completeTitle}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {completeMessage}
                </p>
              </div>

              <div className="flex items-center justify-center gap-3 text-xs text-slate-500 font-medium tabular-nums pt-0.5">
                <span>
                  Current Score <strong className="text-primary">{score}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Best <strong className="text-slate-700">{bestScore}</strong>
                </span>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCompletePrompt(false)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-primary hover:bg-slate-50 transition cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Keep Playing</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center gap-1.5 min-h-11 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-dark transition cursor-pointer shadow-sm whitespace-nowrap"
                >
                  <Gamepad2 className="w-4 h-4" />
                  <span>Close & Continue</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Cancel Active Process Warning Overlay (Game Automatically Paused) */}
        {showCancelWarning && onCancel && (
          <div
            className="absolute inset-0 z-30 bg-slate-900/45 backdrop-blur-sm p-4 flex items-center justify-center"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="loader-cancel-warning-title"
          >
            <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 shadow-2xl p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 mx-auto">
                <ExclamationTriangleIcon className="w-6 h-6" />
              </div>

              <div className="space-y-1.5">
                <h4
                  id="loader-cancel-warning-title"
                  className="text-base font-bold text-primary"
                >
                  Cancel Active Process?
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Cancelling now will immediately abort the ongoing process and discard unfinished work.
                </p>
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCancelWarning(false)}
                  className="min-h-11 px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer whitespace-nowrap"
                >
                  Continue Waiting
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowCancelWarning(false);
                    onCancel();
                  }}
                  className="min-h-11 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition cursor-pointer shadow-sm whitespace-nowrap"
                >
                  Yes, Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Bottom Status & Action Bar: Full-Width Process Info Left, Red Cancel / Close Right */}
      <footer className="shrink-0 bg-white border-t border-slate-200 px-3 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3 z-10">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              isProcessComplete
                ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                : 'bg-sky-50 border-sky-100 text-primary'
            }`}
          >
            {isProcessComplete ? (
              <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
            ) : (
              <ArrowPathIcon className="w-4 h-4 sm:w-5 sm:h-5 animate-spin" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="text-xs sm:text-sm font-bold text-primary tracking-tight leading-snug">
              {modalTitle}
            </h3>
            <p className="text-xs text-slate-600 font-medium leading-snug">
              {currentLoopMessage}
            </p>
          </div>
        </div>

        {isProcessComplete ? (
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="min-h-10 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary-dark transition cursor-pointer shadow-sm whitespace-nowrap shrink-0"
          >
            Close
          </button>
        ) : (
          onCancel && (
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                setShowCancelWarning(true);
              }}
              className="min-h-10 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition cursor-pointer shadow-sm whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          )
        )}
      </footer>
    </div>,
    document.body
  );
};

export default FullscreenGameLoader;
