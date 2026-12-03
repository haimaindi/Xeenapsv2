import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useGuidedTour } from '@logic/context/GuidedTourContext';

interface RouteTourState {
  startTourId?: string;
  tourReturnRoute?: string;
  tourReopenHubId?: string;
  [key: string]: unknown;
}

export const useRouteTourStarter = (
  allowedTourIds: string[],
  enabled = true
): void => {
  const location = useLocation();
  const navigate = useNavigate();
  const { startTour } = useGuidedTour();
  const lastHandledKeyRef = useRef<string>('');

  useEffect(() => {
    if (!enabled) return;
    const state = (location.state as RouteTourState | null) || null;
    const incomingTourId = state?.startTourId;
    if (!incomingTourId || !allowedTourIds.includes(incomingTourId)) {
      return;
    }

    const dedupeKey = `${location.key || location.pathname}:${incomingTourId}`;
    if (lastHandledKeyRef.current === dedupeKey) {
      return;
    }
    lastHandledKeyRef.current = dedupeKey;

    const { startTourId: _omitId, tourReturnRoute, tourReopenHubId, ...restState } = state;

    navigate(location.pathname + location.search, {
      replace: true,
      state: Object.keys(restState).length > 0 ? restState : undefined,
    });

    void startTour(incomingTourId, {
      ...(tourReturnRoute ? { returnRoute: String(tourReturnRoute) } : {}),
      ...(tourReopenHubId ? { reopenHubId: String(tourReopenHubId) } : {}),
    });
  }, [enabled, location.key, location.pathname, location.search, location.state, allowedTourIds, navigate, startTour]);
};
