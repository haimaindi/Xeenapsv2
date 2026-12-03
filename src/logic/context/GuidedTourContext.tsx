import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ModuleTourDefinition,
  ReopenHubRequest,
  TourPersistenceState,
  TourPromptMode,
  TourPromptState,
  TourStartOptions,
} from '@logic/types';
import { getModuleTourById } from '@logic/constants/tourRegistry';
import { getDefaultHubOptionsForTour } from '@logic/constants/tourCatalog';

const TOUR_STORAGE_KEY = 'xeenaps_guided_tours_v1';

const DEFAULT_PERSISTENCE: TourPersistenceState = {
  completedTours: {},
  dismissedPrompts: {},
};

const readPersistence = (): TourPersistenceState => {
  if (typeof window === 'undefined') return DEFAULT_PERSISTENCE;
  try {
    const raw = window.localStorage.getItem(TOUR_STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTENCE;
    const parsed = JSON.parse(raw) as Partial<TourPersistenceState>;
    return {
      completedTours:
        parsed.completedTours && typeof parsed.completedTours === 'object'
          ? parsed.completedTours
          : {},
      dismissedPrompts:
        parsed.dismissedPrompts && typeof parsed.dismissedPrompts === 'object'
          ? parsed.dismissedPrompts
          : {},
    };
  } catch {
    return DEFAULT_PERSISTENCE;
  }
};

const writePersistence = (state: TourPersistenceState): void => {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOUR_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private mode errors
  }
};

const blurActiveFormControl = (): void => {
  if (typeof document === 'undefined') return;
  const active = document.activeElement as HTMLElement | null;
  if (
    active &&
    typeof active.blur === 'function' &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT')
  ) {
    active.blur();
  }
};

const hasBlockingDialogOpen = (): boolean => {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector('[role="dialog"][aria-modal="true"], .swal2-container')
  );
};

const isStepTargetAvailable = (selector?: string): boolean => {
  if (!selector) return true;
  if (typeof document === 'undefined') return false;
  const el = document.querySelector(selector) as HTMLElement | null;
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

interface GuidedTourContextValue {
  activeTour: ModuleTourDefinition | null;
  currentStepIndex: number;
  isActive: boolean;
  activeTourId: string | null;
  startingTourId: string | null;
  activeStepId: string | null;
  stepVersion: number;
  promptState: TourPromptState | null;
  reopenHubRequest: ReopenHubRequest | null;
  clearReopenHubRequest: () => void;
  isTourCompleted: (tourId: string) => boolean;
  isPromptDismissed: (tourId: string) => boolean;
  requestTourPrompt: (tourId: string, mode?: TourPromptMode) => void;
  closePrompt: (options?: { dismissForever?: boolean }) => void;
  startTour: (tourId: string, options?: TourStartOptions) => Promise<void>;
  nextStep: () => Promise<void>;
  prevStep: () => Promise<void>;
  replayStep: () => Promise<void>;
  skipTour: () => void;
  finishTour: () => void;
  resetTour: (tourId: string) => void;
}

const GuidedTourContext = createContext<GuidedTourContextValue | undefined>(
  undefined
);

export const GuidedTourProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [persistence, setPersistence] =
    useState<TourPersistenceState>(readPersistence);
  const [activeTour, setActiveTour] = useState<ModuleTourDefinition | null>(
    null
  );
  const [startingTourId, setStartingTourId] = useState<string | null>(null);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [stepVersion, setStepVersion] = useState<number>(0);
  const [promptState, setPromptState] = useState<TourPromptState | null>(null);
  const [reopenHubRequest, setReopenHubRequest] =
    useState<ReopenHubRequest | null>(null);

  const activeTourRef = useRef<ModuleTourDefinition | null>(null);
  activeTourRef.current = activeTour;
  const currentStepIndexRef = useRef<number>(0);
  currentStepIndexRef.current = currentStepIndex;
  const transitionLockRef = useRef<boolean>(false);
  const tourOriginRef = useRef<TourStartOptions | null>(null);
  const prevPathnameRef = useRef<string>(location.pathname);

  const clearReopenHubRequest = useCallback(() => {
    setReopenHubRequest(null);
  }, []);

  const updatePersistence = useCallback(
    (updater: (prev: TourPersistenceState) => TourPersistenceState) => {
      setPersistence((prev) => {
        const next = updater(prev);
        writePersistence(next);
        return next;
      });
    },
    []
  );

  // Close active tour or prompt when navigating to a different route unless a new route tour is starting
  useEffect(() => {
    if (prevPathnameRef.current === location.pathname) {
      return;
    }
    prevPathnameRef.current = location.pathname;
    if (transitionLockRef.current) {
      return;
    }
    setActiveTour(null);
    setCurrentStepIndex(0);
    setPromptState(null);
    tourOriginRef.current = null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('xeenaps-tour-ui-control', { detail: { action: 'reset-all' } })
      );
    }
  }, [location.pathname]);

  const isTourCompleted = useCallback(
    (tourId: string) => Boolean(persistence.completedTours[tourId]),
    [persistence.completedTours]
  );

  const isPromptDismissed = useCallback(
    (tourId: string) => Boolean(persistence.dismissedPrompts[tourId]),
    [persistence.dismissedPrompts]
  );

  const resolveRunnableStep = useCallback(
    async (
      tour: ModuleTourDefinition,
      startIndex: number,
      direction: 1 | -1
    ): Promise<number | null> => {
      let idx = startIndex;
      while (idx >= 0 && idx < tour.steps.length) {
        const step = tour.steps[idx];
        if (step.onBeforeStep) {
          await step.onBeforeStep();
          await new Promise((resolve) => window.setTimeout(resolve, 60));
        }
        if (isStepTargetAvailable(step.targetSelector)) {
          return idx;
        }
        idx += direction;
      }
      return null;
    },
    []
  );

  const startTour = useCallback(
    async (tourId: string, options?: TourStartOptions) => {
      const tour = getModuleTourById(tourId);
      if (!tour || tour.steps.length === 0) return;

      blurActiveFormControl();
      setPromptState(null);
      setReopenHubRequest(null);

      const fallbackOrigin = getDefaultHubOptionsForTour(tourId);
      const effectiveOrigin: TourStartOptions | null =
        options && (options.returnRoute || options.reopenHubId)
          ? {
              returnRoute: options.returnRoute ?? fallbackOrigin?.returnRoute,
              reopenHubId: options.reopenHubId ?? fallbackOrigin?.reopenHubId,
            }
          : fallbackOrigin || null;

      tourOriginRef.current = effectiveOrigin;
      transitionLockRef.current = true;
      setStartingTourId(tourId);
      try {
        // Yield so conditionally mounted views (e.g. from AccessModeRouteGuard) commit before querying selectors
        await new Promise((resolve) => window.setTimeout(resolve, 120));
        let firstIdx = await resolveRunnableStep(tour, 0, 1);
        if (firstIdx === null && tour.steps[0]?.targetSelector) {
          await new Promise((resolve) => window.setTimeout(resolve, 250));
          firstIdx = await resolveRunnableStep(tour, 0, 1);
        }
        setActiveTour(tour);
        setCurrentStepIndex(firstIdx ?? 0);
      } finally {
        setStartingTourId(null);
        transitionLockRef.current = false;
      }
    },
    [resolveRunnableStep]
  );

  const requestTourPrompt = useCallback(
    (tourId: string, mode: TourPromptMode = 'onboarding') => {
      const tour = getModuleTourById(tourId);
      if (!tour || tour.steps.length === 0) return;

      if (mode === 'onboarding') {
        if (
          persistence.completedTours[tourId] ||
          persistence.dismissedPrompts[tourId] ||
          activeTourRef.current ||
          hasBlockingDialogOpen()
        ) {
          return;
        }
      }

      blurActiveFormControl();
      setActiveTour(null);
      setPromptState({ tour, mode });
    },
    [persistence.completedTours, persistence.dismissedPrompts]
  );

  const closePrompt = useCallback(
    (options?: { dismissForever?: boolean }) => {
      setPromptState((prev) => {
        if (prev && options?.dismissForever) {
          const targetTourId = prev.tour.tourId;
          updatePersistence((p) => ({
            ...p,
            dismissedPrompts: {
              ...p.dismissedPrompts,
              [targetTourId]: true,
            },
          }));
        }
        return null;
      });
    },
    [updatePersistence]
  );

  const finishTour = useCallback(() => {
    const tour = activeTourRef.current;
    if (tour) {
      updatePersistence((prev) => ({
        ...prev,
        completedTours: {
          ...prev.completedTours,
          [tour.tourId]: new Date().toISOString(),
        },
      }));
    }

    const origin = tourOriginRef.current;
    tourOriginRef.current = null;
    setStartingTourId(null);
    setActiveTour(null);
    setCurrentStepIndex(0);

    if (origin?.reopenHubId) {
      setReopenHubRequest({
        hubId: origin.reopenHubId,
        nonce: Date.now(),
        ...(origin.returnRoute ? { returnRoute: origin.returnRoute } : {}),
      });
    }
    if (origin?.returnRoute && origin.returnRoute !== location.pathname) {
      navigate(origin.returnRoute, { replace: true });
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('xeenaps-tour-ui-control', { detail: { action: 'reset-all' } })
      );
    }
  }, [location.pathname, navigate, updatePersistence]);

  const skipTour = useCallback(() => {
    tourOriginRef.current = null;
    setStartingTourId(null);
    setActiveTour(null);
    setCurrentStepIndex(0);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('xeenaps-tour-ui-control', { detail: { action: 'reset-all' } })
      );
    }
  }, []);

  const nextStep = useCallback(async () => {
    const tour = activeTourRef.current;
    if (!tour || transitionLockRef.current) return;

    const currentIdx = currentStepIndexRef.current;
    if (currentIdx >= tour.steps.length - 1) {
      finishTour();
      return;
    }

    blurActiveFormControl();
    transitionLockRef.current = true;
    try {
      const nextIdx = await resolveRunnableStep(tour, currentIdx + 1, 1);
      if (nextIdx === null) {
        finishTour();
      } else {
        setCurrentStepIndex(nextIdx);
      }
    } finally {
      transitionLockRef.current = false;
    }
  }, [finishTour, resolveRunnableStep]);

  const prevStep = useCallback(async () => {
    const tour = activeTourRef.current;
    if (!tour || transitionLockRef.current) return;

    const currentIdx = currentStepIndexRef.current;
    if (currentIdx <= 0) return;

    blurActiveFormControl();
    transitionLockRef.current = true;
    try {
      const prevIdx = await resolveRunnableStep(tour, currentIdx - 1, -1);
      if (prevIdx !== null) {
        setCurrentStepIndex(prevIdx);
        setStepVersion((v) => v + 1);
      }
    } finally {
      transitionLockRef.current = false;
    }
  }, [resolveRunnableStep]);

  const replayStep = useCallback(async () => {
    const tour = activeTourRef.current;
    if (!tour || transitionLockRef.current) return;

    const currentIdx = currentStepIndexRef.current;
    const step = tour.steps[currentIdx];
    if (!step) return;

    blurActiveFormControl();
    transitionLockRef.current = true;
    try {
      if (step.onBeforeStep) {
        await step.onBeforeStep();
        await new Promise((resolve) => window.setTimeout(resolve, 60));
      }
      setStepVersion((v) => v + 1);
    } finally {
      transitionLockRef.current = false;
    }
  }, []);

  const resetTour = useCallback(
    (tourId: string) => {
      updatePersistence((prev) => {
        const nextCompleted = { ...prev.completedTours };
        const nextDismissed = { ...prev.dismissedPrompts };
        delete nextCompleted[tourId];
        delete nextDismissed[tourId];
        return {
          completedTours: nextCompleted,
          dismissedPrompts: nextDismissed,
        };
      });
    },
    [updatePersistence]
  );

  const isActive = Boolean(activeTour);
  const activeTourId = activeTour?.tourId ?? null;
  const activeStepId = activeTour?.steps[currentStepIndex]?.id ?? null;

  const value = useMemo<GuidedTourContextValue>(
    () => ({
      activeTour,
      currentStepIndex,
      isActive,
      activeTourId,
      startingTourId,
      activeStepId,
      stepVersion,
      promptState,
      reopenHubRequest,
      clearReopenHubRequest,
      isTourCompleted,
      isPromptDismissed,
      requestTourPrompt,
      closePrompt,
      startTour,
      nextStep,
      prevStep,
      replayStep,
      skipTour,
      finishTour,
      resetTour,
    }),
    [
      activeTour,
      currentStepIndex,
      isActive,
      activeTourId,
      startingTourId,
      activeStepId,
      stepVersion,
      promptState,
      reopenHubRequest,
      clearReopenHubRequest,
      isTourCompleted,
      isPromptDismissed,
      requestTourPrompt,
      closePrompt,
      startTour,
      nextStep,
      prevStep,
      replayStep,
      skipTour,
      finishTour,
      resetTour,
    ]
  );

  return (
    <GuidedTourContext.Provider value={value}>
      {children}
    </GuidedTourContext.Provider>
  );
};

export const useGuidedTour = (): GuidedTourContextValue => {
  const ctx = useContext(GuidedTourContext);
  if (!ctx) {
    throw new Error('useGuidedTour must be used within a GuidedTourProvider');
  }
  return ctx;
};
