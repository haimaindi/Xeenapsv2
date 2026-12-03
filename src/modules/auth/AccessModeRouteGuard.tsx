import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ExternalLink, Lock, Play } from 'lucide-react';
import { AccessMode } from '@logic/services/AccessService';
import {
  GATED_MODULES_META,
  GatedModuleKey,
  getAccessModeLabel,
  hasModuleAccess,
} from '@logic/utils/accessModeUtils';
import {
  fetchLandingConfig,
  getCachedLandingConfig,
} from '@logic/services/landingConfigService';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import {
  getDnaGateModuleKey,
  useModuleEntranceReady,
} from '@ui/components/common/loaders/ModuleEntranceGate';
import ModuleTourHubModal from '@ui/components/common/ModuleTourHubModal';
import { preloadRouteModule } from '@logic/utils/routePreloader';

interface AccessModeRouteGuardProps {
  moduleKey: GatedModuleKey;
  accessMode: AccessMode;
  children: React.ReactNode;
}

export const AccessModeRouteGuard: React.FC<AccessModeRouteGuardProps> = ({
  moduleKey,
  accessMode,
  children,
}) => {
  const location = useLocation();
  const {
    activeTourId,
    startingTourId,
    reopenHubRequest,
    clearReopenHubRequest,
  } = useGuidedTour();

  const meta = GATED_MODULES_META[moduleKey];
  const allowed = hasModuleAccess(moduleKey, accessMode);

  const incomingState = (location.state as { startTourId?: string } | null) || null;
  const effectiveTourId =
    activeTourId || startingTourId || incomingState?.startTourId || null;
  const isModuleTourPreview = Boolean(
    effectiveTourId && meta.tourIds.includes(effectiveTourId)
  );

  const [isTourHubOpen, setIsTourHubOpen] = useState(false);
  const [upgradeUrl, setUpgradeUrl] = useState<string>(
    () => getCachedLandingConfig().upgradeUrl
  );

  const dnaModuleKey = getDnaGateModuleKey(location.pathname);
  const markModuleReady = useModuleEntranceReady(dnaModuleKey || 'library');

  // Immediately clear DNA entrance curtain when showing the locked Upgrade card
  useEffect(() => {
    if (!allowed && !isModuleTourPreview && dnaModuleKey) {
      markModuleReady();
    }
  }, [allowed, isModuleTourPreview, dnaModuleKey, markModuleReady]);

  // Keep Landing!C4 Upgrade URL preloaded for synchronous PWA/desktop anchor clicks
  // and warm the module chunk so clicking Tour renders immediately
  useEffect(() => {
    if (allowed) return;
    preloadRouteModule(meta.mainRoute);
    let active = true;
    void fetchLandingConfig().then((cfg) => {
      if (active && cfg?.upgradeUrl) {
        setUpgradeUrl(cfg.upgradeUrl);
      }
    });
    return () => {
      active = false;
    };
  }, [allowed, meta.mainRoute]);

  // Reopen the module's Tour Hub modal when a demo tour initiated from this locked view completes
  useEffect(() => {
    if (allowed || isModuleTourPreview) return;
    if (
      reopenHubRequest?.hubId === meta.hubId &&
      (!reopenHubRequest.returnRoute ||
        reopenHubRequest.returnRoute === location.pathname)
    ) {
      setIsTourHubOpen(true);
      clearReopenHubRequest();
    }
  }, [
    allowed,
    isModuleTourPreview,
    reopenHubRequest,
    meta.hubId,
    location.pathname,
    clearReopenHubRequest,
  ]);

  if (allowed || isModuleTourPreview) {
    return <>{children}</>;
  }

  return (
    <div className="w-full min-h-[62vh] flex items-center justify-center px-4 py-8">
      <ModuleTourHubModal
        hubId={meta.hubId}
        isOpen={isTourHubOpen}
        onClose={() => setIsTourHubOpen(false)}
      />

      <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                {meta.requiredPlanLabel} Plan
              </span>
              <span>Current: {getAccessModeLabel(accessMode)}</span>
            </div>

            <h1 className="text-xl font-bold text-primary tracking-tight leading-snug">
              {meta.title}
            </h1>
          </div>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed">
          {meta.description}
        </p>

        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 leading-relaxed">
          This module is locked in the <span className="font-semibold text-slate-800">{getAccessModeLabel(accessMode)}</span> tier. Launch an interactive Tour to preview how {meta.title} works, or Upgrade to unlock full access.
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() => setIsTourHubOpen(true)}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-secondary hover:bg-secondary-dark text-primary text-sm font-bold shadow-sm transition-all active:scale-95 flex-1 cursor-pointer"
          >
            <Play className="w-4 h-4 shrink-0" />
            <span>Tour</span>
          </button>

          <a
            href={upgradeUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              void fetchLandingConfig(true).then((cfg) => {
                if (cfg?.upgradeUrl) {
                  setUpgradeUrl(cfg.upgradeUrl);
                }
              });
            }}
            className="inline-flex items-center justify-center gap-2 min-h-11 px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-dark text-white text-sm font-semibold shadow-sm transition-colors flex-1 cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 shrink-0" />
            <span>Upgrade</span>
          </a>
        </div>
      </div>
    </div>
  );
};

export default AccessModeRouteGuard;
