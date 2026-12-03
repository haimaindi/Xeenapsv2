export type TourPlacement = 'top' | 'bottom' | 'left' | 'right' | 'center';

export interface TourStep {
  id: string;
  targetSelector?: string;
  title: string;
  description: string;
  placement?: TourPlacement;
  onBeforeStep?: () => Promise<void> | void;
}

export interface ModuleTourDefinition {
  tourId: string;
  title: string;
  subtitle: string;
  estimatedMinutes: string;
  steps: TourStep[];
}

export interface TourPersistenceState {
  completedTours: Record<string, string>;
  dismissedPrompts: Record<string, boolean>;
}

export type TourPromptMode = 'onboarding' | 'replay';

export interface TourPromptState {
  tour: ModuleTourDefinition;
  mode: TourPromptMode;
}

export interface TourStartOptions {
  returnRoute?: string;
  reopenHubId?: string;
}

export interface ReopenHubRequest {
  hubId: string;
  nonce: number;
  returnRoute?: string;
}

export interface TourSectionCatalogItem {
  id: string;
  orderLabel: string;
  tourId: string;
  title: string;
  description: string;
  estimatedMinutes: string;
  targetRoute: string;
  isAvailable: boolean;
}

export interface TourModuleCatalogItem {
  hubId: string;
  title: string;
  subtitle: string;
  moduleRoute: string;
  estimatedMinutes: string;
  sections: TourSectionCatalogItem[];
}
