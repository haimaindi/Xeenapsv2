import React, { useState, useEffect } from 'react';
import Sidebar from './Sidebar';
import Header from './Header';
import { BRAND_ASSETS } from '@ui/styles/assets';
import { UI_TOKENS } from '@ui/styles/tokens';
import { AccessMode } from '@logic/services/AccessService';

interface LayoutWrapperProps {
  children: React.ReactNode;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  onRefresh: () => Promise<void>;
  isLoading?: boolean;
  isMobileSidebarOpen?: boolean;
  setIsMobileSidebarOpen?: (open: boolean) => void;
  devUnlocked?: boolean;
  accessMode?: AccessMode;
}

/**
 * Standard Application Layout Wrapper
 * Ensures uniform presentation across all modules (AGENTS.md standard)
 */
export const LayoutWrapper: React.FC<LayoutWrapperProps> = ({
  children,
  searchQuery,
  setSearchQuery,
  onRefresh,
  isLoading = false,
  isMobileSidebarOpen: controlledOpen,
  setIsMobileSidebarOpen: setControlledOpen,
  devUnlocked = false,
  accessMode = 'pro',
}) => {
  const [internalOpen, setInternalOpen] = useState(false);
  const isMobileOpen = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setMobileOpen = setControlledOpen || setInternalOpen;

  useEffect(() => {
    const forceCloseSidebar = () => {
      setMobileOpen(false);
    };

    const handleReentry = () => {
      if (document.visibilityState === 'visible') {
        forceCloseSidebar();
      }
    };

    const handleTourControl = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'open-mobile-sidebar') {
        setMobileOpen(true);
      } else if (action === 'close-mobile-sidebar' || action === 'reset-all') {
        setMobileOpen(false);
      }
    };

    window.addEventListener('visibilitychange', handleReentry);
    window.addEventListener('pageshow', handleReentry);
    window.addEventListener('focus', handleReentry);
    window.addEventListener('blur', forceCloseSidebar);
    window.addEventListener('xeenaps-tour-ui-control', handleTourControl);

    return () => {
      window.removeEventListener('visibilitychange', handleReentry);
      window.removeEventListener('pageshow', handleReentry);
      window.removeEventListener('focus', handleReentry);
      window.removeEventListener('blur', forceCloseSidebar);
      window.removeEventListener('xeenaps-tour-ui-control', handleTourControl);
    };
  }, [setMobileOpen]);

  return (
    <div className={`${UI_TOKENS.layout.mainContainer} ${isLoading ? 'pointer-events-none select-none' : ''}`}>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          className={UI_TOKENS.layout.mobileBackdrop}
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Main Sidebar */}
      <Sidebar
        isMobileOpen={isMobileOpen}
        onMobileClose={() => setMobileOpen(false)}
        devUnlocked={devUnlocked}
        accessMode={accessMode}
      />

      {/* Content Area */}
      <main className={UI_TOKENS.layout.contentArea}>
        <Header
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          onRefresh={onRefresh}
        />

        <div className={UI_TOKENS.layout.sectionSpacing}>
          {children}
        </div>
      </main>

      {/* Mobile Floating Toggle Button */}
      <button
        type="button"
        data-tour="mobile-sidebar-toggle"
        onClick={() => setMobileOpen(!isMobileOpen)}
        className={`fixed bottom-6 right-6 lg:hidden ${isMobileOpen ? 'z-50' : 'z-20'} w-16 h-16 bg-transparent flex items-center justify-center p-1 transition-all duration-300 rounded-full outline-none focus:outline-none hover:scale-110 active:scale-95 ${
          !isMobileOpen ? 'animate-xeenaps-bounce' : ''
        } ${isLoading ? 'opacity-50 grayscale' : ''}`}
        aria-label="Toggle navigation menu"
      >
        <img
          src={BRAND_ASSETS.LOGO_ICON}
          className={`w-full h-full object-contain transition-all duration-700 ease-in-out ${
            isMobileOpen ? 'rotate-[360deg] scale-100 brightness-110' : 'rotate-0 opacity-100'
          }`}
          alt="Toggle Sidebar"
        />
      </button>
    </div>
  );
};

export default LayoutWrapper;
