import { useCallback, useRef, useState } from 'react';
import {
  LoaderGameType,
  readPreferredLoaderGame,
  savePreferredLoaderGame,
} from '@ui/components/common/loaders';

export interface GameLoaderController {
  isLoaderOpen: boolean;
  isProcessComplete: boolean;
  isPausedForPrompt: boolean;
  statusMessage: string | null;
  preferredGame: LoaderGameType;
  setPreferredGame: (game: LoaderGameType) => void;
  startLoader: (initialStatus?: string | null) => void;
  updateStatus: (nextStatus: string | null) => void;
  pauseForPrompt: () => void;
  resumeFromPrompt: (nextStatus?: string | null) => void;
  markComplete: (onAfterClose?: () => void) => void;
  closeLoader: () => void;
  cancelLoader: () => void;
}

/**
 * Shared controller for FullscreenGameLoader lifecycle:
 * separates process running/prompt-pause/completion from modal close
 * so completed processes pause the game and wait for user confirmation.
 */
export function useGameLoaderState(
  defaultGame: LoaderGameType = 'flappy'
): GameLoaderController {
  const [isLoaderOpen, setIsLoaderOpen] = useState(false);
  const [isProcessComplete, setIsProcessComplete] = useState(false);
  const [isPausedForPrompt, setIsPausedForPrompt] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [preferredGame, setPreferredGameState] = useState<LoaderGameType>(() =>
    readPreferredLoaderGame(defaultGame)
  );

  const afterCloseCallbackRef = useRef<(() => void) | null>(null);

  const setPreferredGame = useCallback((game: LoaderGameType) => {
    setPreferredGameState(game);
    savePreferredLoaderGame(game);
  }, []);

  const startLoader = useCallback((initialStatus: string | null = null) => {
    afterCloseCallbackRef.current = null;
    setIsProcessComplete(false);
    setIsPausedForPrompt(false);
    setStatusMessage(initialStatus);
    setIsLoaderOpen(true);
  }, []);

  const updateStatus = useCallback((nextStatus: string | null) => {
    setStatusMessage(nextStatus);
  }, []);

  const pauseForPrompt = useCallback(() => {
    setIsPausedForPrompt(true);
  }, []);

  const resumeFromPrompt = useCallback((nextStatus?: string | null) => {
    setIsPausedForPrompt(false);
    if (nextStatus !== undefined) {
      setStatusMessage(nextStatus);
    }
  }, []);

  const markComplete = useCallback((onAfterClose?: () => void) => {
    afterCloseCallbackRef.current = onAfterClose || null;
    setIsPausedForPrompt(false);
    setStatusMessage(null);
    setIsProcessComplete(true);
  }, []);

  const closeLoader = useCallback(() => {
    const pendingCallback = afterCloseCallbackRef.current;
    afterCloseCallbackRef.current = null;
    setIsLoaderOpen(false);
    setIsProcessComplete(false);
    setIsPausedForPrompt(false);
    setStatusMessage(null);
    if (pendingCallback) {
      pendingCallback();
    }
  }, []);

  const cancelLoader = useCallback(() => {
    afterCloseCallbackRef.current = null;
    setIsLoaderOpen(false);
    setIsProcessComplete(false);
    setIsPausedForPrompt(false);
    setStatusMessage(null);
  }, []);

  return {
    isLoaderOpen,
    isProcessComplete,
    isPausedForPrompt,
    statusMessage,
    preferredGame,
    setPreferredGame,
    startLoader,
    updateStatus,
    pauseForPrompt,
    resumeFromPrompt,
    markComplete,
    closeLoader,
    cancelLoader,
  };
}

export default useGameLoaderState;
