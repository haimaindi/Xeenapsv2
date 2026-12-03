import React, { useEffect } from 'react';
import ReactDOM from 'react-dom';
// @ts-ignore
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRightIcon,
  CheckCircleIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { useGuidedTour } from '@logic/context/GuidedTourContext';
import { getTourModuleByHubId } from '@logic/constants/tourCatalog';
import { TourSectionCatalogItem } from '@logic/types';
import { StandardButton } from '@ui/components/common/ButtonComponents';
import { UI_TOKENS } from '@ui/styles/tokens';

interface ModuleTourHubModalProps {
  hubId: string;
  isOpen: boolean;
  onClose: () => void;
}

export const ModuleTourHubModal: React.FC<ModuleTourHubModalProps> = ({
  hubId,
  isOpen,
  onClose,
}) => {
  const { startTour, isTourCompleted } = useGuidedTour();
  const navigate = useNavigate();
  const location = useLocation();

  const moduleCatalog = getTourModuleByHubId(hubId);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !moduleCatalog || typeof document === 'undefined') return null;

  const returnRoute = location.pathname;

  const handleSelectSection = (section: TourSectionCatalogItem) => {
    if (!section.isAvailable) return;
    onClose();

    if (location.pathname !== section.targetRoute) {
      navigate(section.targetRoute, {
        state: {
          startTourId: section.tourId,
          tourReturnRoute: returnRoute,
          tourReopenHubId: moduleCatalog.hubId,
        },
      });
      return;
    }

    void startTour(section.tourId, {
      returnRoute,
      reopenHubId: moduleCatalog.hubId,
    });
  };

  const completedCount = moduleCatalog.sections.filter(
    (s) => s.isAvailable && isTourCompleted(s.tourId)
  ).length;

  const modalContent = (
    <div
      className="fixed inset-0 xeenaps-tour-prompt bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 safe-area-shell"
      role="dialog"
      aria-modal="true"
      aria-labelledby="xeenaps-module-tour-hub-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl border border-slate-200 shadow-2xl max-h-modal flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={UI_TOKENS.modal.header}>
          <div className="min-w-0 space-y-1">
            <h3
              id="xeenaps-module-tour-hub-title"
              className="text-lg font-bold text-primary leading-snug"
            >
              {moduleCatalog.title} Guided Tours
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              {moduleCatalog.subtitle} All tours run with safe offline demo data and return here upon Finish.
            </p>
            <div className="flex items-center gap-2 text-xs text-slate-500 pt-0.5 tabular-nums">
              <span>
                {completedCount} of {moduleCatalog.sections.length} completed
              </span>
              <span aria-hidden="true">·</span>
              <span>{moduleCatalog.estimatedMinutes}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${moduleCatalog.title} tour list`}
            className="min-h-11 min-w-11 -mr-2 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-primary hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 px-4 sm:px-6">
          {moduleCatalog.sections.map((section) => {
            const completed =
              section.isAvailable && isTourCompleted(section.tourId);

            return (
              <div
                key={section.id}
                className="py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-xs font-mono font-bold text-slate-400 tabular-nums shrink-0">
                      {section.orderLabel}.
                    </span>
                    <h4
                      className={`text-sm sm:text-base font-bold leading-snug ${
                        section.isAvailable ? 'text-primary' : 'text-slate-400'
                      }`}
                    >
                      {section.title}
                    </h4>
                  </div>

                  <p
                    className={`text-xs sm:text-sm leading-relaxed max-w-prose ${
                      section.isAvailable ? 'text-slate-600' : 'text-slate-400'
                    }`}
                  >
                    {section.description}
                  </p>

                  <div className="flex items-center gap-2 text-xs text-slate-500 pt-0.5">
                    <span>{section.estimatedMinutes}</span>
                    {completed && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                          <CheckCircleIcon className="w-3.5 h-3.5 shrink-0" />
                          <span>Completed</span>
                        </span>
                      </>
                    )}
                    {!section.isAvailable && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-400 font-medium">
                          Coming soon
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="shrink-0 flex sm:justify-end">
                  {section.isAvailable ? (
                    <StandardButton
                      variant={completed ? 'outline' : 'primary'}
                      size="compact"
                      onClick={() => handleSelectSection(section)}
                      icon={<ArrowRightIcon className="w-4 h-4" />}
                      className="w-full sm:w-auto"
                    >
                      {completed ? 'Replay' : 'Start Tour'}
                    </StandardButton>
                  ) : (
                    <StandardButton
                      variant="secondary"
                      size="compact"
                      disabled
                      className="w-full sm:w-auto"
                    >
                      Planned
                    </StandardButton>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className={UI_TOKENS.modal.footer}>
          <StandardButton variant="secondary" onClick={onClose}>
            Close
          </StandardButton>
        </div>
      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
};

export default ModuleTourHubModal;
