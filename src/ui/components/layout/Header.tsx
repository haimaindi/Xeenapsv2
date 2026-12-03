import React, { useState, useEffect, useRef, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { CheckIcon } from '@heroicons/react/24/outline';
import {
  AlertTriangle,
  Bell,
  CircleUserRound,
  HardDrive,
  Info,
  LogOut,
  RotateCw,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import Swal from 'sweetalert2';
import { BRAND_ASSETS } from '../../styles/assets';
import { UI_TOKENS } from '../../styles/tokens';
import { fetchProfileFromSupabase } from '../../../logic/services/ProfileSupabaseService';
import {
  sanitizeAcademicName,
  resolveProfilePhotoUrl,
  isTigrisProfileNodeUrl,
} from '../../../logic/services/ProfileService';
import { fetchNotifications, NotificationData } from '../../../logic/services/NotificationService';
import { logoutSession } from '../../../logic/services/AccessService';
import { fetchRegisteredStorageNodes } from '../../../logic/services/s3StorageService';
import {
  AggregateStorageSummary,
  computeAggregateStorageSummary,
} from '../../../logic/services/storageQuotaService';
import { XEENAPS_SWAL_CONFIG } from '../../../logic/utils/swalUtils';
import { confirmLogout } from '../../../logic/utils/confirmUtils';

interface HeaderProps {
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  onRefresh?: () => Promise<void>;
}

let profileCache = {
  name: "",
  photo: "",
  isLoaded: false
};

const Header: React.FC<HeaderProps> = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [isInitialLoading, setIsInitialLoading] = useState(!profileCache.isLoaded);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationData>({ todos: [], learningDue: [] });
  const [storageSummary, setStorageSummary] = useState<AggregateStorageSummary | null>(null);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const profileMenuPanelRef = useRef<HTMLDivElement>(null);

  const [profileMenuCoords, setProfileMenuCoords] = useState<{
    topRem: number;
    rightRem: number;
  } | null>(null);

  const updateProfileMenuPosition = useCallback(() => {
    if (!profileMenuRef.current) return;
    const rect = profileMenuRef.current.getBoundingClientRect();
    const rootFontSize =
      parseFloat(window.getComputedStyle(document.documentElement).fontSize) || 16;
    const topRem = (rect.bottom + 6) / rootFontSize;
    const rightRem = (window.innerWidth - rect.right) / rootFontSize;
    setProfileMenuCoords({ topRem, rightRem });
  }, []);

  const [userProfile, setUserProfile] = useState<{ name: string; photo: string }>({
    name: profileCache.name || "Xeenaps User",
    photo: profileCache.photo || BRAND_ASSETS.USER_DEFAULT
  });

  const extractCleanName = (fullName: string): string => {
    return sanitizeAcademicName(fullName);
  };

  const loadProfile = async (forceRefresh = false) => {
    if (profileCache.isLoaded && !forceRefresh) {
      setIsInitialLoading(false);
      return;
    }
    const profile = await fetchProfileFromSupabase();
    if (profile) {
      const displayName = extractCleanName(profile.fullName);
      const resolvedPhoto = await resolveProfilePhotoUrl(profile);
      const displayPhoto = resolvedPhoto || BRAND_ASSETS.USER_DEFAULT;
      profileCache = { name: displayName, photo: displayPhoto, isLoaded: true };
      setUserProfile({ name: displayName, photo: displayPhoto });
    } else {
      profileCache.isLoaded = true;
    }
    setIsInitialLoading(false);
  };

  const loadNotifications = async () => {
    const data = await fetchNotifications();
    setNotifications(data);
  };

  const loadStorageSummary = useCallback(async () => {
    try {
      const nodes = await fetchRegisteredStorageNodes();
      setStorageSummary(computeAggregateStorageSummary(nodes));
    } catch {
      // Ignore silent header storage indicator errors
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    void loadNotifications();
    void loadStorageSummary();

    const interval = setInterval(loadNotifications, 60000 * 5); // Default polling 5 minutes

    const handleProfileUpdate = (e: any) => {
      const profileData = e.detail;
      if (!profileData) return;
      const newName = extractCleanName(profileData.fullName || "");
      const immediatePhoto = profileData.photoUrl || BRAND_ASSETS.USER_DEFAULT;
      profileCache = { name: newName, photo: immediatePhoto, isLoaded: true };
      setUserProfile({ name: newName, photo: immediatePhoto });
      if (
        isTigrisProfileNodeUrl(profileData.photoNodeUrl) &&
        profileData.photoFileId
      ) {
        void resolveProfilePhotoUrl(profileData).then((resolved) => {
          if (resolved) {
            profileCache = { name: newName, photo: resolved, isLoaded: true };
            setUserProfile({ name: newName, photo: resolved });
          }
        });
      }
    };

    const handleInstantPhoto = (e: any) => {
      const newPhoto = e.detail || BRAND_ASSETS.USER_DEFAULT;
      profileCache = { ...profileCache, photo: newPhoto, isLoaded: true };
      setUserProfile((prev) => ({ ...prev, photo: newPhoto }));
    };

    const handleRefreshSignal = () => {
      void loadNotifications();
    };

    const handleQuotaSignal = () => {
      void loadStorageSummary();
    };

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if ((target as HTMLElement | null)?.closest?.('.xeenaps-tour-popover')) {
        return;
      }
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(target) &&
        profileMenuPanelRef.current &&
        !profileMenuPanelRef.current.contains(target)
      ) {
        setIsProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false);
      }
    };

    const handleTourControl = (event: Event) => {
      const action = (event as CustomEvent<{ action?: string }>).detail?.action;
      if (action === 'open-profile-menu') {
        setIsProfileMenuOpen(true);
      } else if (action === 'close-profile-menu' || action === 'reset-all') {
        setIsProfileMenuOpen(false);
      }
    };

    window.addEventListener('xeenaps-profile-updated', handleProfileUpdate);
    window.addEventListener('xeenaps-instant-photo', handleInstantPhoto);
    window.addEventListener('xeenaps-notif-refresh', handleRefreshSignal);
    window.addEventListener('xeenaps-storage-quota-updated', handleQuotaSignal);
    window.addEventListener('xeenaps-tour-ui-control', handleTourControl);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('xeenaps-profile-updated', handleProfileUpdate);
      window.removeEventListener('xeenaps-instant-photo', handleInstantPhoto);
      window.removeEventListener('xeenaps-notif-refresh', handleRefreshSignal);
      window.removeEventListener('xeenaps-storage-quota-updated', handleQuotaSignal);
      window.removeEventListener('xeenaps-tour-ui-control', handleTourControl);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      clearInterval(interval);
    };
  }, [loadStorageSummary]);

  useEffect(() => {
    if (!isProfileMenuOpen) return;
    updateProfileMenuPosition();
    const handleUpdate = () => updateProfileMenuPosition();
    window.addEventListener('resize', handleUpdate);
    window.addEventListener('scroll', handleUpdate, true);
    return () => {
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('scroll', handleUpdate, true);
    };
  }, [isProfileMenuOpen, updateProfileMenuPosition]);

  const confirmNavigationIfDirty = async (): Promise<boolean> => {
    if (!(window as any).xeenapsIsDirty) return true;
    const confirmHandler = (window as any).xeenapsConfirmLeaveIfDirty;
    if (typeof confirmHandler === 'function') {
      const ok = Boolean(await confirmHandler());
      if (ok) {
        (window as any).xeenapsIsDirty = false;
      }
      return ok;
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
      return true;
    }
    return false;
  };

  const handleRefreshClick = async () => {
    setIsProfileMenuOpen(false);
    if (!(await confirmNavigationIfDirty())) return;
    profileCache = { name: "", photo: "", isLoaded: false };
    window.location.reload();
  };

  const handleProfileClick = async () => {
    setIsProfileMenuOpen(false);
    if (await confirmNavigationIfDirty()) {
      navigate('/profile');
    }
  };

  const handleNotificationsClick = async () => {
    setIsProfileMenuOpen(false);
    if (!(await confirmNavigationIfDirty())) return;
    navigate('/notifications');
  };

  const handleAppTourClick = async () => {
    setIsProfileMenuOpen(false);
    if (!(await confirmNavigationIfDirty())) return;
    navigate('/app-tour');
  };

  const handleCapacityClick = async () => {
    setIsProfileMenuOpen(false);
    if (!(await confirmNavigationIfDirty())) return;
    navigate('/capacity');
  };

  const handleLogoutClick = async () => {
    setIsProfileMenuOpen(false);
    if (!(await confirmNavigationIfDirty())) return;
    const confirmed = await confirmLogout();
    if (confirmed) {
      await logoutSession();
      window.location.reload();
    }
  };

  const totalNotifCount =
    notifications.todos.length +
    (notifications.learningDue?.length || 0);
  const placeholderUrl = BRAND_ASSETS.USER_DEFAULT;

  const isStorageRed = storageSummary?.statusLevel === 'red';
  const isStorageYellow = storageSummary?.statusLevel === 'yellow';

  return (
    <header
      data-tour="header-bar"
      className={UI_TOKENS.header.bar}
    >
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <span className="text-2xs sm:text-xs uppercase font-medium tracking-wider text-primary opacity-90 shrink-0">
          WELCOME,
        </span>
        {isInitialLoading ? (
          <div className="h-5 w-28 sm:w-32 skeleton rounded-md" />
        ) : (
          <h1 className="text-sm md:text-base font-bold text-primary leading-tight truncate pr-1 sm:pr-2">
            {userProfile.name}!
          </h1>
        )}
      </div>

      <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
        {storageSummary && (
          <button
            type="button"
            data-tour="header-capacity"
            onClick={() => void handleCapacityClick()}
            title={`Storage used: ${storageSummary.usedPercentage}% (${storageSummary.remainingPercentage}% remaining)`}
            className={`inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 rounded-xl border transition-all cursor-pointer shrink-0 ${
              isStorageRed
                ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                : isStorageYellow
                ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            <div className="w-8 sm:w-12 h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isStorageRed
                    ? 'bg-rose-500'
                    : isStorageYellow
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.max(2, storageSummary.usedPercentage))}%` }}
              />
            </div>
            <span className="text-2xs font-bold tabular-nums">
              {storageSummary.usedPercentage}%
            </span>
          </button>
        )}

        <div className="relative" ref={profileMenuRef}>
          <button
            type="button"
            data-tour="header-profile-trigger"
            onClick={() => setIsProfileMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={isProfileMenuOpen}
            aria-label="Account menu"
            className="min-h-11 min-w-11 lg:min-h-10 lg:min-w-10 inline-flex items-center justify-center rounded-full focus:outline-none p-1 hover:bg-slate-50 active:scale-95 transition-all relative group cursor-pointer"
          >
            <div className="relative">
              <div className="w-8 h-8 rounded-full border-2 border-secondary p-0.5 group-hover:border-primary transition-colors duration-300 overflow-hidden shadow-sm bg-white">
                <img
                  src={userProfile.photo || placeholderUrl}
                  alt="User Profile"
                  className="w-full h-full object-cover rounded-full bg-slate-50 group-hover:scale-110 transition-transform duration-500"
                />
              </div>
              {isStorageRed && (
                <span
                  title="Storage capacity critical"
                  className="absolute -top-1 -left-1 w-4 h-4 rounded-full bg-white border border-rose-200 flex items-center justify-center shadow-sm"
                >
                  <AlertTriangle className="w-2.5 h-2.5 text-rose-600" />
                </span>
              )}
              {totalNotifCount > 0 && (
                <span
                  title={`${totalNotifCount} pending notifications`}
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white border border-white flex items-center justify-center shadow-sm"
                >
                  <Bell className="w-2.5 h-2.5 fill-current" />
                </span>
              )}
            </div>
          </button>
        </div>

        {isProfileMenuOpen && typeof document !== 'undefined' && ReactDOM.createPortal(
          <div
            ref={profileMenuPanelRef}
            data-tour="header-profile-menu"
            role="menu"
            aria-label="Account options"
            style={{
              position: 'fixed',
              top: profileMenuCoords ? `${profileMenuCoords.topRem.toFixed(3)}rem` : '3.5rem',
              right: profileMenuCoords ? `${profileMenuCoords.rightRem.toFixed(3)}rem` : '1rem',
            }}
            className="fixed w-64 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden xeenaps-profile-menu-portal animate-in fade-in zoom-in-95"
          >
            <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50/70">
              <p className="text-sm font-bold text-primary truncate">
                {userProfile.name}
              </p>
            </div>
            <div className={UI_TOKENS.header.profileMenuScroll}>
              {/* 1. Profile */}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleProfileClick()}
                className={`group w-full min-h-11 text-left px-3.5 py-2 text-sm font-semibold flex items-center justify-between gap-2.5 rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  location.pathname === '/profile'
                    ? 'bg-sky-50 text-primary hover:bg-primary hover:text-white'
                    : 'text-slate-700 hover:bg-primary hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <CircleUserRound className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  <span className="truncate">Profile</span>
                </span>
                {location.pathname === '/profile' && (
                  <CheckIcon className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                )}
              </button>

              {/* 2. Notification */}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleNotificationsClick()}
                className={`group w-full min-h-11 text-left px-3.5 py-2 text-sm font-semibold flex items-center justify-between gap-2 rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  location.pathname === '/notifications'
                    ? 'bg-sky-50 text-primary hover:bg-primary hover:text-white'
                    : 'text-slate-700 hover:bg-primary hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  <span className="truncate">Notification</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span
                    className={`px-2 py-0.5 rounded-md text-2xs font-bold tabular-nums ${
                      totalNotifCount > 0
                        ? 'bg-rose-600 text-white group-hover:bg-white group-hover:text-rose-600'
                        : 'bg-slate-100 text-slate-600 group-hover:bg-white/20 group-hover:text-white'
                    }`}
                  >
                    {totalNotifCount}
                  </span>
                  {location.pathname === '/notifications' && (
                    <CheckIcon className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  )}
                </span>
              </button>

              {/* 3. App Tour */}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleAppTourClick()}
                className={`group w-full min-h-11 text-left px-3.5 py-2 text-sm font-semibold flex items-center justify-between gap-2.5 rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  location.pathname === '/app-tour'
                    ? 'bg-sky-50 text-primary hover:bg-primary hover:text-white'
                    : 'text-slate-700 hover:bg-primary hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Info className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  <span className="truncate">App Tour</span>
                </span>
                {location.pathname === '/app-tour' && (
                  <CheckIcon className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                )}
              </button>

              {/* 4. Capacity */}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCapacityClick()}
                className={`group w-full min-h-11 text-left px-3.5 py-2 text-sm font-semibold flex items-center justify-between gap-2 rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                  location.pathname === '/capacity'
                    ? 'bg-sky-50 text-primary hover:bg-primary hover:text-white'
                    : 'text-slate-700 hover:bg-primary hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <HardDrive className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  <span className="truncate">Capacity</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {storageSummary && (
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-2xs font-bold tabular-nums ${
                        isStorageRed
                          ? 'bg-rose-100 text-rose-700 group-hover:bg-rose-500 group-hover:text-white'
                          : isStorageYellow
                          ? 'bg-amber-100 text-amber-800 group-hover:bg-amber-500 group-hover:text-white'
                          : 'bg-emerald-50 text-emerald-700 group-hover:bg-white/20 group-hover:text-white'
                      }`}
                    >
                      {(isStorageRed || isStorageYellow) && (
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                      )}
                      <span>{storageSummary.remainingPercentage}% left</span>
                    </span>
                  )}
                  {location.pathname === '/capacity' && (
                    <CheckIcon className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  )}
                </span>
              </button>

              {/* 5. Reload */}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleRefreshClick()}
                className="group w-full min-h-11 text-left px-3.5 py-2 text-sm font-semibold flex items-center justify-between gap-2.5 rounded-xl transition-all whitespace-nowrap text-slate-700 hover:bg-primary hover:text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <RotateCw className="w-4 h-4 text-primary group-hover:text-white shrink-0 transition-colors" />
                  <span className="truncate">Reload</span>
                </span>
              </button>

              <div className="h-px bg-slate-100 my-1 mx-1.5" />

              {/* 6. Logout */}
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleLogoutClick()}
                className="group w-full min-h-11 text-left px-3.5 py-2 text-sm font-semibold flex items-center justify-between gap-2.5 rounded-xl transition-all whitespace-nowrap text-rose-600 hover:bg-rose-600 hover:text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <LogOut className="w-4 h-4 text-rose-600 group-hover:text-white shrink-0 transition-colors" />
                  <span className="truncate">Logout</span>
                </span>
              </button>
            </div>
          </div>,
          document.body
        )}
      </div>
    </header>
  );
};

export default Header;
