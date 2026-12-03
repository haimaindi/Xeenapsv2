import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation } from 'react-router-dom';
import { DnaLoader } from './DnaLoader';

export type DnaGateModuleKey =
  | 'library'
  | 'featured'
  | 'folders'
  | 'find-literature'
  | 'brainstorming'
  | 'research'
  | 'literature-review'
  | 'publication'
  | 'activities'
  | 'question-bank'
  | 'notebook'
  | 'teaching';

export function getDnaGateModuleKey(pathname: string): DnaGateModuleKey | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (
    normalized === '/library' ||
    normalized === '/favorite' ||
    normalized === '/bookmark'
  ) {
    return 'library';
  }
  if (normalized === '/collaboration') {
    return 'featured';
  }
  if (normalized === '/folders' || normalized.startsWith('/folders/')) {
    return 'folders';
  }
  if (normalized === '/find-article' || normalized === '/find-literature') {
    return 'find-literature';
  }
  if (normalized === '/brainstorming') {
    return 'brainstorming';
  }
  if (normalized === '/research') {
    return 'research';
  }
  if (normalized === '/research/literature-review') {
    return 'literature-review';
  }
  if (normalized === '/publication') {
    return 'publication';
  }
  if (normalized === '/activities') {
    return 'activities';
  }
  if (normalized === '/questions') {
    return 'question-bank';
  }
  if (normalized === '/notebook') {
    return 'notebook';
  }
  if (normalized === '/teaching') {
    return 'teaching';
  }
  return null;
}

interface ModuleEntranceContextValue {
  markModuleReady: (moduleKey: DnaGateModuleKey) => void;
}

const ModuleEntranceContext = createContext<ModuleEntranceContextValue | null>(
  null
);

export const useModuleEntranceReady = (moduleKey: DnaGateModuleKey) => {
  const ctx = useContext(ModuleEntranceContext);
  return useCallback(() => {
    ctx?.markModuleReady(moduleKey);
  }, [ctx, moduleKey]);
};

export interface ModuleEntranceGateProps {
  revealDelayMs?: number;
  children: React.ReactNode;
}

export const ModuleEntranceGate: React.FC<ModuleEntranceGateProps> = ({
  revealDelayMs = 0,
  children,
}) => {
  const { pathname } = useLocation();
  const routeModuleKey = getDnaGateModuleKey(pathname);

  const [trackedModuleKey, setTrackedModuleKey] =
    useState<DnaGateModuleKey | null>(routeModuleKey);
  const [gateSessionId, setGateSessionId] = useState<number>(() =>
    routeModuleKey ? 1 : 0
  );
  const [readySessionId, setReadySessionId] = useState<number>(0);
  const [revealedSessionId, setRevealedSessionId] = useState<number>(0);
  const [fadingSessionId, setFadingSessionId] = useState<number>(0);
  const [closedSessionId, setClosedSessionId] = useState<number>(0);

  if (routeModuleKey !== trackedModuleKey) {
    setTrackedModuleKey(routeModuleKey);
    if (routeModuleKey) {
      setGateSessionId((prev) => prev + 1);
    }
  }

  const activeSessionRef = useRef<{
    key: DnaGateModuleKey | null;
    sessionId: number;
  }>({
    key: trackedModuleKey,
    sessionId: gateSessionId,
  });
  activeSessionRef.current = {
    key: trackedModuleKey,
    sessionId: gateSessionId,
  };

  const markModuleReady = useCallback((moduleKey: DnaGateModuleKey) => {
    const active = activeSessionRef.current;
    if (active.key === moduleKey && active.sessionId > 0) {
      setReadySessionId(active.sessionId);
    }
  }, []);

  const contextValue = useMemo(
    () => ({ markModuleReady }),
    [markModuleReady]
  );

  const effectiveRevealDelayMs = revealDelayMs;
  const isGateRequired = Boolean(trackedModuleKey && gateSessionId > 0);
  const isDataReady = readySessionId === gateSessionId;
  const isLoaderRevealed =
    effectiveRevealDelayMs <= 0 || revealedSessionId === gateSessionId;
  const isFadingOut = fadingSessionId === gateSessionId;
  const isClosed = closedSessionId === gateSessionId;
  const isCurtainVisible = isGateRequired && !isClosed;

  // Delay revealing the DNA loader only if an explicit positive revealDelayMs is configured
  useEffect(() => {
    if (
      !isGateRequired ||
      isClosed ||
      isDataReady ||
      isLoaderRevealed ||
      effectiveRevealDelayMs <= 0
    ) {
      return;
    }

    const currentSession = gateSessionId;
    const revealTimer = window.setTimeout(() => {
      setRevealedSessionId(currentSession);
    }, effectiveRevealDelayMs);

    return () => window.clearTimeout(revealTimer);
  }, [
    isGateRequired,
    isClosed,
    isDataReady,
    isLoaderRevealed,
    effectiveRevealDelayMs,
    gateSessionId,
  ]);

  // If module resolved before DNA loader was even shown, open immediately
  useEffect(() => {
    if (!isGateRequired || !isDataReady || isLoaderRevealed || isClosed) {
      return;
    }

    setClosedSessionId(gateSessionId);
  }, [isGateRequired, isDataReady, isLoaderRevealed, isClosed, gateSessionId]);

  // If DNA loader was shown, fade out crisply once ready
  useEffect(() => {
    if (
      !isGateRequired ||
      !isDataReady ||
      !isLoaderRevealed ||
      isFadingOut ||
      isClosed
    ) {
      return;
    }

    setFadingSessionId(gateSessionId);
  }, [
    isGateRequired,
    isDataReady,
    isLoaderRevealed,
    isFadingOut,
    isClosed,
    gateSessionId,
  ]);

  useEffect(() => {
    if (!isGateRequired || !isFadingOut || isClosed) {
      return;
    }

    const currentSession = gateSessionId;
    const closeTimer = window.setTimeout(() => {
      setClosedSessionId(currentSession);
    }, 90);

    return () => window.clearTimeout(closeTimer);
  }, [isGateRequired, isFadingOut, isClosed, gateSessionId]);

  return (
    <ModuleEntranceContext.Provider value={contextValue}>
      <div
        className={
          isCurtainVisible
            ? 'max-h-96 overflow-hidden opacity-0 pointer-events-none select-none'
            : 'w-full h-full'
        }
      >
        {children}
      </div>

      {isCurtainVisible && (
        <div
          role={isLoaderRevealed ? 'status' : undefined}
          aria-live={isLoaderRevealed ? 'polite' : undefined}
          aria-label={isLoaderRevealed ? 'Loading' : undefined}
          className={`absolute inset-0 z-20 flex items-center justify-center bg-white transition-opacity duration-100 ${
            isFadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          {isLoaderRevealed && (
            <DnaLoader
              size="lg"
              orientation="horizontal"
              tone="primary"
              rungs={12}
              showRungs={true}
            />
          )}
        </div>
      )}
    </ModuleEntranceContext.Provider>
  );
};
