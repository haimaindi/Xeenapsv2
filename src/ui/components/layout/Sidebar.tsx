import React, { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Settings,
  Search,
  Key,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Folder,
  Microscope,
  LayoutGrid,
  Handshake,
  LibraryBig,
  FileSearch,
  BrainCog,
  BookUp,
  School,
  ListTodo,
  NotebookPen,
  CircleUserRound,
  BookOpen,
  FileUser,
  Award,
  Youtube,
  Image as ImageIcon,
  FileText,
  Activity,
  Wand2,
  Languages,
  Database,
  Bell,
  Layers,
  HardDrive,
  KeyRound,
} from 'lucide-react';
import { BRAND_ASSETS } from '../../styles/assets';
import { UI_TOKENS } from '../../styles/tokens';
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from '../../../logic/utils/swalUtils';
import { preloadRouteModule } from '../../../logic/utils/routePreloader';
import {
  fetchLandingConfig,
  getCachedLandingConfig,
} from '../../../logic/services/landingConfigService';
import { AccessMode } from '../../../logic/services/AccessService';
import { isSidebarPathAccessible } from '../../../logic/utils/accessModeUtils';

interface SidebarProps {
  isMobileOpen?: boolean;
  onMobileClose?: () => void;
  devUnlocked?: boolean;
  accessMode?: AccessMode;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isMobileOpen = false,
  onMobileClose,
  devUnlocked = false,
  accessMode = 'pro',
}) => {
  const [isDesktopExpanded, setIsDesktopExpanded] = useState(true);
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [sandboxMenuOpen, setSandboxMenuOpen] = useState(false);
  const [landingConfig, setLandingConfig] = useState(() => getCachedLandingConfig());
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    void fetchLandingConfig().then((cfg) => {
      if (active) setLandingConfig(cfg);
    });
    return () => {
      active = false;
    };
  }, []);

  const navItemsBlock1 = [
    { name: 'Dashboard', path: '/dashboard', icon: LayoutGrid },
    { name: 'Featured', path: '/collaboration', icon: Handshake },
    { name: 'Library', path: '/library', icon: LibraryBig },
    { name: 'Folders', path: '/folders', icon: Folder },
  ];

  const navItemsBlock2 = [
    { name: 'Brainstorming', path: '/brainstorming', icon: BrainCog },
    { name: 'Research', path: '/research', icon: Microscope },
    { name: 'Publication', path: '/publication', icon: BookUp },
    { name: 'Teaching', path: '/teaching', icon: School },
    { name: 'Question Bank', path: '/questions', icon: ListTodo },
    { name: 'Activities', path: '/activities', icon: Award },
    { name: 'Notebook', path: '/notebook', icon: NotebookPen },
    { name: 'CV Generator', path: '/cv-architect', icon: FileUser },
  ];

  const isExpanded = isMobileOpen || isDesktopExpanded;

  // Sync sidebar width to a rem CSS variable
  useEffect(() => {
    const updateOffset = () => {
      const isDesktop = window.innerWidth >= 1024;
      const offset = isDesktop ? (isDesktopExpanded ? '13rem' : '0rem') : '0rem';
      document.documentElement.style.setProperty('--sidebar-offset', offset);
    };
    const handleTourControl = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'expand-desktop-sidebar') {
        setIsDesktopExpanded(true);
      }
    };
    updateOffset();
    window.addEventListener('resize', updateOffset);
    window.addEventListener('xeenaps-tour-ui-control', handleTourControl);
    return () => {
      window.removeEventListener('resize', updateOffset);
      window.removeEventListener('xeenaps-tour-ui-control', handleTourControl);
    };
  }, [isDesktopExpanded]);

  const handleSafeClick = async (e: React.MouseEvent, targetPath?: string) => {
    if ((window as any).xeenapsIsDirty) {
      e.preventDefault();
      e.stopPropagation();

      const confirmHandler = (window as any).xeenapsConfirmLeaveIfDirty;
      if (typeof confirmHandler === 'function') {
        const ok = await confirmHandler();
        if (ok) {
          (window as any).xeenapsIsDirty = false;
          if (targetPath) {
            navigate(targetPath);
          }
          if (onMobileClose) onMobileClose();
        }
        return;
      }

      const result = await Swal.fire({
        ...XEENAPS_SWAL_CONFIG,
        title: 'Unsaved Changes',
        text: 'You have unsaved changes. Are you sure you want to leave?',
        showCancelButton: true,
        confirmButtonText: 'Discard & Leave',
        cancelButtonText: 'Cancel',
        confirmButtonColor: '#ef4444',
      });
      if (result.isConfirmed) {
        (window as any).xeenapsIsDirty = false;
        if (targetPath) {
          navigate(targetPath);
        }
        if (onMobileClose) onMobileClose();
      }
    } else {
      if (onMobileClose) onMobileClose();
    }
  };

  const handleRefreshExploreInBackground = () => {
    if (onMobileClose) onMobileClose();
    void fetchLandingConfig(true)
      .then((freshConfig) => {
        if (freshConfig) {
          setLandingConfig(freshConfig);
        }
      })
      .catch(() => {});
  };

  const renderUpgradeBadge = () => (
    <span className="ml-auto shrink-0 rounded-md bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[0.625rem] font-semibold leading-none text-amber-800 whitespace-nowrap">
      Upgrade
    </span>
  );

  const isSandboxActive =
    location.pathname === '/connection-test' || location.pathname.startsWith('/sandbox');
  const isSettingActive =
    location.pathname === '/setting' || location.pathname.startsWith('/settings');

  return (
    <aside
      className={`fixed lg:sticky top-0 left-0 h-dvh z-50 transition-all duration-500 ease-in-out shrink-0 ${
        isDesktopExpanded ? UI_TOKENS.sidebar.containerWidth : 'w-0'
      } ${isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
    >
      {/* Sliding Sidebar Container */}
      <div
        className={`relative ${UI_TOKENS.sidebar.containerWidth} h-full transition-transform duration-500 ease-in-out ${
          isExpanded ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Desktop Toggle Button Sticking to Sidebar Boundary */}
        <button
          type="button"
          onClick={() => setIsDesktopExpanded(!isDesktopExpanded)}
          className="absolute top-1/2 -translate-y-1/2 left-full z-50 hidden lg:flex items-center justify-center w-7 h-12 bg-primary text-secondary rounded-r-xl shadow-lg border-y border-r border-white/20 hover:bg-primary-dark hover:w-8 transition-all duration-300 outline-none cursor-pointer"
          title={isDesktopExpanded ? 'Hide Sidebar' : 'Expand Sidebar'}
          aria-label="Toggle Sidebar"
        >
          {isDesktopExpanded ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
        </button>

        {/* Main Sidebar Panel */}
        <div data-tour="app-sidebar" className={UI_TOKENS.sidebar.panel}>
          {/* Top: Logo Section */}
          <div className="sidebar-safe-top shrink-0">
            <div className={UI_TOKENS.sidebar.brandWrap}>
              <img
                src={landingConfig.xeenapsLogoUrl || BRAND_ASSETS.LOGO_FULL}
                className={UI_TOKENS.sidebar.brandImg}
                alt="Xeenaps"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.src !== BRAND_ASSETS.LOGO_FULL) {
                    img.src = BRAND_ASSETS.LOGO_FULL;
                  }
                }}
              />
            </div>
          </div>

          {/* Menu Area */}
          <nav className="flex-1 min-h-0 mt-1 lg:mt-2 px-2.5 space-y-1 overflow-y-auto overflow-x-hidden sidebar-scroll">
            <div data-tour="sidebar-nav-core" className="space-y-1">
            {/* Block 1: Dashboard, Featured, Library, Folders */}
            {navItemsBlock1.map((item) => {
              const isActive =
                location.pathname.startsWith(item.path) &&
                (item.path !== '/' || location.pathname === '/');
              const hasAccess = isSidebarPathAccessible(item.path, accessMode);

              return (
                <NavLink
                  key={item.name}
                  to={item.path}
                  onMouseEnter={() => preloadRouteModule(item.path)}
                  onPointerDown={() => preloadRouteModule(item.path)}
                  onFocus={() => preloadRouteModule(item.path)}
                  onClick={(e) => handleSafeClick(e, item.path)}
                  className={`${UI_TOKENS.sidebar.navItemBase} ${
                    isActive ? UI_TOKENS.sidebar.navItemActive : UI_TOKENS.sidebar.navItemIdle
                  } ${!hasAccess ? 'opacity-70 hover:opacity-95' : ''}`}
                >
                  <div className="shrink-0 flex items-center justify-center w-7 group-hover:scale-110 transition-transform duration-300">
                    <item.icon size={18} strokeWidth={isActive ? 2.5 : 2} />
                  </div>
                  <div className="ml-2.5 flex-1 min-w-0 flex items-center justify-between gap-1.5 overflow-hidden">
                    <span className="truncate whitespace-nowrap">{item.name}</span>
                    {!hasAccess && renderUpgradeBadge()}
                  </div>
                  {!isActive && (
                    <div className="absolute bottom-0 left-10 right-0 h-0.5 bg-secondary transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
                  )}
                </NavLink>
              );
            })}

            {/* Find Literature Direct Link */}
            {(() => {
              const isFindLitActive =
                location.pathname === '/find-article' ||
                location.pathname === '/find-literature';
              const hasFindLitAccess = isSidebarPathAccessible('/find-article', accessMode);
              return (
                <NavLink
                  to="/find-article"
                  onMouseEnter={() => preloadRouteModule('/find-article')}
                  onPointerDown={() => preloadRouteModule('/find-article')}
                  onFocus={() => preloadRouteModule('/find-article')}
                  onClick={(e) => handleSafeClick(e, '/find-article')}
                  className={`${UI_TOKENS.sidebar.navItemBase} ${
                    isFindLitActive ? UI_TOKENS.sidebar.navItemActive : UI_TOKENS.sidebar.navItemIdle
                  } ${!hasFindLitAccess ? 'opacity-70 hover:opacity-95' : ''}`}
                >
                  <div className="shrink-0 flex items-center justify-center w-7 group-hover:scale-110 transition-transform duration-300">
                    <FileSearch size={18} strokeWidth={isFindLitActive ? 2.5 : 2} />
                  </div>
                  <div className="ml-2.5 flex-1 min-w-0 flex items-center justify-between gap-1.5 overflow-hidden">
                    <span className="truncate whitespace-nowrap">Find Literature</span>
                    {!hasFindLitAccess && renderUpgradeBadge()}
                  </div>
                  {!isFindLitActive && (
                    <div className="absolute bottom-0 left-10 right-0 h-0.5 bg-secondary transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
                  )}
                </NavLink>
              );
            })()}

            </div>

            <div data-tour="sidebar-nav-workflow" className="space-y-1">
            {/* Literature Review Link */}
            {(() => {
              const isLitRevActive = location.pathname.startsWith('/research/literature-review');
              const hasLitRevAccess = isSidebarPathAccessible(
                '/research/literature-review',
                accessMode
              );
              return (
                <NavLink
                  to="/research/literature-review"
                  onMouseEnter={() => preloadRouteModule('/research/literature-review')}
                  onPointerDown={() => preloadRouteModule('/research/literature-review')}
                  onFocus={() => preloadRouteModule('/research/literature-review')}
                  onClick={(e) => handleSafeClick(e, '/research/literature-review')}
                  className={`${UI_TOKENS.sidebar.navItemBase} ${
                    isLitRevActive ? UI_TOKENS.sidebar.navItemActive : UI_TOKENS.sidebar.navItemIdle
                  } ${!hasLitRevAccess ? 'opacity-70 hover:opacity-95' : ''}`}
                >
                  <div className="shrink-0 flex items-center justify-center w-7 group-hover:scale-110 transition-transform duration-300">
                    <BookOpen size={18} strokeWidth={isLitRevActive ? 2.5 : 2} />
                  </div>
                  <div className="ml-2.5 flex-1 min-w-0 flex items-center justify-between gap-1.5 overflow-hidden">
                    <span className="truncate whitespace-nowrap">Literature Review</span>
                    {!hasLitRevAccess && renderUpgradeBadge()}
                  </div>
                  {!isLitRevActive && (
                    <div className="absolute bottom-0 left-10 right-0 h-0.5 bg-secondary transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
                  )}
                </NavLink>
              );
            })()}

            {/* Block 2 */}
            {navItemsBlock2.map((item) => {
              const isResearchRoute =
                item.path === '/research'
                  ? (location.pathname === '/research' ||
                      location.pathname.startsWith('/research/')) &&
                    !location.pathname.startsWith('/research/literature-review') &&
                    !location.pathname.startsWith('/research/brainstorming') &&
                    !location.pathname.startsWith('/research/publication')
                  : false;
              const isActive =
                item.path === '/research'
                  ? isResearchRoute
                  : item.path === '/brainstorming'
                  ? location.pathname.startsWith('/brainstorming') ||
                    location.pathname.startsWith('/research/brainstorming')
                  : item.path === '/publication'
                  ? location.pathname.startsWith('/publication') ||
                    location.pathname.startsWith('/research/publication')
                  : location.pathname.startsWith(item.path) &&
                    (item.path !== '/' || location.pathname === '/');
              const hasAccess = isSidebarPathAccessible(item.path, accessMode);

              return (
                <NavLink
                  key={item.name}
                  to={item.path}
                  onMouseEnter={() => preloadRouteModule(item.path)}
                  onPointerDown={() => preloadRouteModule(item.path)}
                  onFocus={() => preloadRouteModule(item.path)}
                  onClick={(e) => handleSafeClick(e, item.path)}
                  className={`${UI_TOKENS.sidebar.navItemBase} ${
                    isActive ? UI_TOKENS.sidebar.navItemActive : UI_TOKENS.sidebar.navItemIdle
                  } ${!hasAccess ? 'opacity-70 hover:opacity-95' : ''}`}
                >
                  <div className="shrink-0 flex items-center justify-center w-7 group-hover:scale-110 transition-transform duration-300">
                    <item.icon size={18} strokeWidth={isActive ? 2.5 : 2} />
                  </div>
                  <div className="ml-2.5 flex-1 min-w-0 flex items-center justify-between gap-1.5 overflow-hidden">
                    <span className="truncate whitespace-nowrap">{item.name}</span>
                    {!hasAccess && renderUpgradeBadge()}
                  </div>
                  {!isActive && (
                    <div className="absolute bottom-0 left-10 right-0 h-0.5 bg-secondary transform scale-x-0 group-hover:scale-x-100 transition-transform duration-300 origin-left" />
                  )}
                </NavLink>
              );
            })}

            </div>

            {/* Developer-Only Dropdowns: Sandbox & Setting */}
            {devUnlocked && (
              <>
                {/* Sandbox Dropdown */}
                <div className="relative pt-1">
                  <button
                    type="button"
                    onClick={() => setSandboxMenuOpen(!sandboxMenuOpen)}
                    className={`${UI_TOKENS.sidebar.navItemBase} ${
                      sandboxMenuOpen || isSandboxActive
                        ? 'bg-secondary/20 text-slate-950'
                        : UI_TOKENS.sidebar.navItemIdle
                    }`}
                  >
                    <div className="shrink-0 flex items-center justify-center w-7 group-hover:scale-110 transition-transform duration-300">
                      <Activity size={18} strokeWidth={isSandboxActive ? 2.5 : 2} />
                    </div>
                    <div className="flex-1 ml-2.5 flex items-center justify-between overflow-hidden">
                      <span className="whitespace-nowrap">Sandbox</span>
                      <ChevronDown
                        size={16}
                        className={`transition-transform duration-300 ${
                          sandboxMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {sandboxMenuOpen && (
                    <div className="space-y-0.5 mt-1">
                      <NavLink
                        to="/sandbox"
                        end
                        onClick={(e) => handleSafeClick(e, '/sandbox')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <LayoutGrid size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Sandbox Hub</span>
                      </NavLink>
                      <NavLink
                        to="/connection-test"
                        onClick={(e) => handleSafeClick(e, '/connection-test')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/connection-test'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Activity size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Connection Test</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/extraction"
                        onClick={(e) => handleSafeClick(e, '/sandbox/extraction')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/extraction'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <FileText size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Extraction Test</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/pdf-viewer"
                        onClick={(e) => handleSafeClick(e, '/sandbox/pdf-viewer')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/pdf-viewer'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <BookOpen size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">PDF Viewer</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/academic-search"
                        onClick={(e) => handleSafeClick(e, '/sandbox/academic-search')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/academic-search'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Search size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Academic Search</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/youtube-search"
                        onClick={(e) => handleSafeClick(e, '/sandbox/youtube-search')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/youtube-search'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Youtube size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">YouTube Search</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/image-search"
                        onClick={(e) => handleSafeClick(e, '/sandbox/image-search')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/image-search'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <ImageIcon size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Image Search</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/image-gen"
                        onClick={(e) => handleSafeClick(e, '/sandbox/image-gen')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/image-gen'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Wand2 size={15} className="mr-2 shrink-0 text-amber-600" />
                        <span className="whitespace-nowrap">Image Generation</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/translation"
                        onClick={(e) => handleSafeClick(e, '/sandbox/translation')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/translation'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Languages size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Translation Test</span>
                      </NavLink>
                      <NavLink
                        to="/sandbox/loaders"
                        onClick={(e) => handleSafeClick(e, '/sandbox/loaders')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/sandbox/loaders'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Layers size={15} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Loader & Skeleton</span>
                      </NavLink>
                    </div>
                  )}
                </div>

                {/* Setting Dropdown */}
                <div className="relative pt-1">
                  <button
                    type="button"
                    onClick={() => setSettingsMenuOpen(!settingsMenuOpen)}
                    className={`${UI_TOKENS.sidebar.navItemBase} ${
                      settingsMenuOpen || isSettingActive
                        ? UI_TOKENS.sidebar.navItemActive
                        : UI_TOKENS.sidebar.navItemIdle
                    }`}
                  >
                    <div className="shrink-0 flex items-center justify-center w-7 group-hover:rotate-45 transition-transform duration-500">
                      <Settings size={18} strokeWidth={isSettingActive ? 2.5 : 2} />
                    </div>
                    <div className="flex-1 ml-2.5 flex items-center justify-between overflow-hidden">
                      <span className="whitespace-nowrap">Setting</span>
                      <ChevronDown
                        size={16}
                        className={`transition-transform duration-300 ${
                          settingsMenuOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {settingsMenuOpen && (
                    <div className="space-y-0.5 mt-1">
                      <NavLink
                        to="/profile"
                        onClick={(e) => handleSafeClick(e, '/profile')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/profile'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <CircleUserRound size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Profile</span>
                      </NavLink>
                      <NavLink
                        to="/setting"
                        onClick={(e) => handleSafeClick(e, '/setting')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/setting'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Settings size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Control Center</span>
                      </NavLink>
                      <NavLink
                        to="/settings/api-keys"
                        onClick={(e) => handleSafeClick(e, '/settings/api-keys')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/settings/api-keys'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Key size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">API Key</span>
                      </NavLink>
                      <NavLink
                        to="/settings/database-sync"
                        onClick={(e) => handleSafeClick(e, '/settings/database-sync')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/settings/database-sync'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Database size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Database Sync</span>
                      </NavLink>
                      <NavLink
                        to="/settings/push-notifications"
                        onClick={(e) => handleSafeClick(e, '/settings/push-notifications')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/settings/push-notifications'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <Bell size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Push Notification</span>
                      </NavLink>
                      <NavLink
                        to="/settings/capacity"
                        onClick={(e) => handleSafeClick(e, '/settings/capacity')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/settings/capacity'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <HardDrive size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Storage Nodes</span>
                      </NavLink>
                      <NavLink
                        to="/settings/access"
                        onClick={(e) => handleSafeClick(e, '/settings/access')}
                        className={`${UI_TOKENS.sidebar.subNavItemBase} ${
                          location.pathname === '/settings/access'
                            ? UI_TOKENS.sidebar.subNavItemActive
                            : UI_TOKENS.sidebar.subNavItemIdle
                        }`}
                      >
                        <KeyRound size={16} className="mr-2 shrink-0" />
                        <span className="whitespace-nowrap">Access Mode</span>
                      </NavLink>
                    </div>
                  )}
                </div>
              </>
            )}
          </nav>

          {/* Compact Proportional Bottom Area: Explore Maindi */}
          <div data-tour="sidebar-nav-footer" className="shrink-0 flex flex-col sidebar-safe-bottom">
            <div className="border-t border-white/20 mx-3.5" />
            <div className="px-2.5 pt-2">
              <a
                href={landingConfig.exploreMaindiUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleRefreshExploreInBackground}
                className="w-full min-h-10 group flex items-center px-2.5 py-1.5 rounded-xl transition-all duration-300 transform active:scale-95 text-white/95 hover:bg-white/10 hover:text-secondary outline-none text-sm font-bold cursor-pointer"
              >
                <div className="shrink-0 flex items-center justify-center w-7 group-hover:scale-110 transition-transform duration-300">
                  <img
                    src={landingConfig.maindiLogoUrl || BRAND_ASSETS.MAINDI_LOGO}
                    className="w-5 h-5 object-contain rounded-sm"
                    alt="Maindi"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.src !== BRAND_ASSETS.MAINDI_LOGO) {
                        img.src = BRAND_ASSETS.MAINDI_LOGO;
                      }
                    }}
                  />
                </div>
                <div className="ml-2.5 overflow-hidden">
                  <span className="whitespace-nowrap">Explore Maindi</span>
                </div>
              </a>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
