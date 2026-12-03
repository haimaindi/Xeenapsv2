import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  Lock,
  Microscope,
  ShieldCheck,
} from 'lucide-react';
import { BRAND_ASSETS } from '@ui/styles/assets';
import { UI_TOKENS } from '@ui/styles/tokens';
import { InlineSpinner } from '@ui/components/common/loaders';
import {
  getCurrentSessionStatus,
  SessionStatus,
  verifyAccessPassword,
} from '@logic/services/AccessService';
import {
  fetchLandingConfig,
  getCachedLandingConfig,
} from '@logic/services/landingConfigService';
import { showXeenapsToast } from '@logic/utils/toastUtils';

interface LoginViewProps {
  onLogin: (status?: SessionStatus) => void;
}

const PLATFORM_PILLARS = [
  {
    icon: BookOpen,
    title: 'Curated Library & Active Study',
    description: 'Organize sources, read actively with linked notes, and track mastery.',
  },
  {
    icon: Microscope,
    title: 'Literature Review & Research',
    description: 'Run structured synthesis workflows, evidence tracing, and project logs.',
  },
  {
    icon: GraduationCap,
    title: 'Teaching & Academic CV',
    description: 'Manage course plans, portfolios, and publication-ready CVs in one place.',
  },
] as const;

const LoginView: React.FC<LoginViewProps> = ({ onLogin }) => {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [maindiLogoUrl, setMaindiLogoUrl] = useState<string>(
    () => getCachedLandingConfig().maindiLogoUrl || BRAND_ASSETS.MAINDI_LOGO
  );

  useEffect(() => {
    let active = true;
    void fetchLandingConfig()
      .then((cfg) => {
        if (active && cfg?.maindiLogoUrl) {
          setMaindiLogoUrl(cfg.maindiLogoUrl);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = password.trim();
    if (!trimmed) {
      const msg = 'Please enter your access key to continue.';
      setErrorMessage(msg);
      showXeenapsToast('warning', msg);
      return;
    }

    setErrorMessage('');
    setIsVerifying(true);
    try {
      const isValid = await verifyAccessPassword(password);
      if (isValid) {
        const status = getCurrentSessionStatus();
        showXeenapsToast(
          'success',
          status.role === 'developer' ? 'Developer access granted.' : 'Access granted.'
        );
        onLogin(status);
      } else {
        const msg = 'Incorrect access key. Please verify and try again.';
        setErrorMessage(msg);
        showXeenapsToast('error', msg);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="min-h-dvh w-full bg-primary lg:bg-white lg:grid lg:grid-cols-12 font-sans text-primary">
      {/* Desktop / Wide Viewport PWA Brand Architecture Panel */}
      <aside className="hidden lg:flex lg:col-span-7 bg-primary text-white relative overflow-hidden flex-col justify-between p-10 pr-16 xl:p-14 xl:pr-24">
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full text-white pointer-events-none"
        >
          <defs>
            <pattern
              id="xeenaps-arch-grid"
              width="48"
              height="48"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.06"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#xeenaps-arch-grid)" />
        </svg>

        {/* Top Lockup */}
        <header className="relative z-10 flex items-center justify-between gap-4 border-b border-white/15 pb-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center p-1.5 shadow-sm shrink-0">
              <img
                src={BRAND_ASSETS.LOGO_ICON}
                alt="Xeenaps"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-lg font-extrabold tracking-tight text-white leading-none">
                Xeenaps
              </span>
              <span className="block text-xs font-medium text-sky-100 mt-1">
                Personal Learning Environment
              </span>
            </div>
          </div>
        </header>

        {/* Core Editorial Value Proposition */}
        <div className="relative z-10 max-w-2xl my-auto py-10 space-y-8">
          <div className="space-y-3">
            <h1 className="text-4xl xl:text-5xl font-black tracking-tight text-white leading-tight">
              Welcome to Xeenaps
            </h1>
            <p className="text-lg xl:text-xl font-medium text-sky-100 leading-relaxed max-w-xl">
              Your Smart Personal Learning Platform for focused reading, academic synthesis, research execution, and scholarly growth.
            </p>
          </div>

          <div className="border-t border-white/15 pt-7 grid grid-cols-1 xl:grid-cols-3 gap-6">
            {PLATFORM_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div key={pillar.title} className="space-y-2">
                  <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-secondary">
                    <Icon className="w-4 h-4 shrink-0" />
                  </div>
                  <h2 className="text-sm font-bold text-white leading-snug">
                    {pillar.title}
                  </h2>
                  <p className="text-xs text-sky-100/90 leading-relaxed">
                    {pillar.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Brand Provenance */}
        <footer className="relative z-10 border-t border-white/15 pt-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <img
              src={maindiLogoUrl}
              alt="Maindi"
              referrerPolicy="no-referrer"
              onError={(e) => {
                const img = e.currentTarget;
                if (img.src !== BRAND_ASSETS.MAINDI_LOGO) {
                  img.src = BRAND_ASSETS.MAINDI_LOGO;
                }
              }}
              className="w-6 h-6 rounded object-contain shrink-0"
            />
            <span className="text-sm font-semibold text-white">
              Xeenaps by Maindi
            </span>
          </div>
          <span className="text-xs font-medium text-sky-100/80">
            Private Scholar Workspace
          </span>
        </footer>

        {/* Vertical Animated Water-Wave Seam on Wide Screens (Blue -> Right Panel) */}
        <div
          aria-hidden="true"
          className="hidden lg:block absolute inset-y-0 right-0 w-14 overflow-hidden pointer-events-none select-none z-20"
        >
          <svg
            viewBox="0 0 60 1200"
            preserveAspectRatio="none"
            className="xeenaps-wave-track-v-slow absolute inset-x-0 top-0 w-full"
          >
            <path
              d="M 60 0 L 38 0 C 38 95, 6 205, 6 300 C 6 395, 38 505, 38 600 C 38 695, 6 805, 6 900 C 6 995, 38 1105, 38 1200 L 60 1200 Z"
              fill="#f8fafc"
              fillOpacity="0.14"
            />
          </svg>

          <svg
            viewBox="0 0 60 1200"
            preserveAspectRatio="none"
            className="xeenaps-wave-track-v-reverse absolute inset-x-0 top-0 w-full"
          >
            <path
              d="M 60 0 L 14 0 C 14 110, 46 190, 46 300 C 46 410, 14 490, 14 600 C 14 710, 46 790, 46 900 C 46 1010, 14 1090, 14 1200 L 60 1200 Z"
              fill="#f8fafc"
              fillOpacity="0.28"
            />
          </svg>

          <svg
            viewBox="0 0 60 1200"
            preserveAspectRatio="none"
            className="xeenaps-wave-track-v absolute inset-x-0 top-0 w-full"
          >
            <path
              d="M 60 0 L 35 0 C 27 55, 22 95, 22 150 C 22 205, 27 245, 35 300 C 43 355, 48 395, 48 450 C 48 505, 43 545, 35 600 C 27 655, 22 695, 22 750 C 22 805, 27 845, 35 900 C 43 955, 48 995, 48 1050 C 48 1105, 43 1145, 35 1200 L 60 1200 Z"
              fill="#f8fafc"
            />
          </svg>
        </div>
      </aside>

      {/* Access Gate Column (Compact Blue Native Mobile + Clean Desktop PWA Sign-In Panel) */}
      <main className="min-h-dvh lg:min-h-0 lg:col-span-5 bg-primary lg:bg-slate-50 relative overflow-y-auto overflow-x-hidden flex flex-col lg:justify-between p-5 sm:p-8 lg:p-10 xl:p-14 safe-area-shell">
        {/* Subtle Architectural Hairline Grid on Mobile Blue Canvas */}
        <svg
          aria-hidden="true"
          className="lg:hidden absolute inset-0 w-full h-full text-white pointer-events-none"
        >
          <defs>
            <pattern
              id="xeenaps-mobile-arch-grid"
              width="40"
              height="40"
              patternUnits="userSpaceOnUse"
            >
              <path
                d="M 40 0 L 0 0 0 40"
                fill="none"
                stroke="currentColor"
                strokeOpacity="0.06"
                strokeWidth="1"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#xeenaps-mobile-arch-grid)" />
        </svg>

        {/* Center Access Workspace */}
        <div className="relative z-10 w-full max-w-sm lg:max-w-md mx-auto my-auto py-2 lg:py-0 space-y-5 lg:space-y-6">
          {/* Compact Mobile Header Lockup */}
          <div className="lg:hidden flex flex-col items-center text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-white p-2 shadow-md flex items-center justify-center">
              <img
                src={BRAND_ASSETS.LOGO_ICON}
                alt="Xeenaps"
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-black tracking-tight text-white leading-tight">
                Welcome to Xeenaps
              </h1>
              <p className="text-xs sm:text-sm font-medium text-sky-100">
                Your Smart Personal Learning Platform
              </p>
            </div>
          </div>

          {/* Access Card + Seamless Animated Water Wave Bottom on Mobile */}
          <div className="drop-shadow-lg lg:drop-shadow-none">
            <section
              aria-label="Workspace access"
              className="bg-white border-t border-x border-white/20 lg:border lg:border-slate-200 rounded-t-2xl lg:rounded-2xl px-5 pt-5 pb-2 sm:px-6 sm:pt-6 sm:pb-2 lg:p-8 lg:shadow-sm space-y-5 lg:space-y-6"
            >
              {/* Desktop Detailed Header */}
              <div className="hidden lg:block space-y-2">
                <div className="w-11 h-11 rounded-xl bg-sky-50 border border-sky-100 text-primary flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <h2 className="text-xl font-bold text-primary tracking-tight pt-1">
                  Access Is Required
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  This workspace is private. Enter your personal access key below to unlock your collections, notes, and research environment.
                </p>
              </div>

              {/* Compact Mobile Header */}
              <div className="lg:hidden space-y-0.5 text-center">
                <h2 className="text-base font-bold text-primary tracking-tight">
                  Access Required
                </h2>
                <p className="text-xs text-slate-500">
                  Enter your access key to continue.
                </p>
              </div>

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="xeenaps-access-key"
                    className="block text-sm font-semibold text-primary"
                  >
                    Access Key
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                      <Lock className="w-4 h-4 text-slate-400" />
                    </div>
                    <input
                      id="xeenaps-access-key"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errorMessage) setErrorMessage('');
                      }}
                      autoComplete="current-password"
                      aria-invalid={Boolean(errorMessage)}
                      className={`${UI_TOKENS.input.base} pl-10 pr-12 ${
                        errorMessage
                          ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500'
                          : ''
                      }`}
                      placeholder="Enter access key"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide access key' : 'Show access key'}
                      className="absolute inset-y-0 right-0 min-w-11 flex items-center justify-center text-slate-400 hover:text-primary transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {errorMessage && (
                    <p role="alert" className="text-xs font-medium text-rose-600 pt-0.5">
                      {errorMessage}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={isVerifying}
                  className={`${UI_TOKENS.button.primary} w-full min-h-12 cursor-pointer`}
                >
                  {isVerifying ? (
                    <>
                      <InlineSpinner size="sm" tone="white" />
                      <span>Verifying...</span>
                    </>
                  ) : (
                    <>
                      <span>Unlock Workspace</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </>
                  )}
                </button>
              </form>

              {/* Desktop Card Footer */}
              <div className="hidden lg:flex pt-4 border-t border-slate-200/80 items-center justify-between gap-2 text-xs text-slate-500">
                <span>Authorized sessions only</span>
                <div className="flex items-center gap-1.5 font-semibold text-primary">
                  <img
                    src={maindiLogoUrl}
                    alt="Maindi"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (img.src !== BRAND_ASSETS.MAINDI_LOGO) {
                        img.src = BRAND_ASSETS.MAINDI_LOGO;
                      }
                    }}
                    className="w-4 h-4 rounded object-contain shrink-0"
                  />
                  <span>Xeenaps by Maindi</span>
                </div>
              </div>
            </section>

            {/* Animated Moving Water-Wave Boundary on Mobile (Seamless White -> Deep Blue) */}
            <div
              aria-hidden="true"
              className="lg:hidden relative w-full h-12 overflow-hidden pointer-events-none select-none"
            >
              <svg
                viewBox="0 0 1200 60"
                preserveAspectRatio="none"
                className="xeenaps-wave-track-slow absolute inset-y-0 left-0 h-full"
              >
                <path
                  d="M 0 0 L 0 22 C 95 22, 205 56, 300 56 C 395 56, 505 22, 600 22 C 695 22, 805 56, 900 56 C 995 56, 1105 22, 1200 22 L 1200 0 Z"
                  fill="#ffffff"
                  fillOpacity="0.16"
                />
              </svg>

              <svg
                viewBox="0 0 1200 60"
                preserveAspectRatio="none"
                className="xeenaps-wave-track-reverse absolute inset-y-0 left-0 h-full"
              >
                <path
                  d="M 0 0 L 0 18 C 110 18, 190 50, 300 50 C 410 50, 490 18, 600 18 C 710 18, 790 50, 900 50 C 1010 50, 1090 18, 1200 18 L 1200 0 Z"
                  fill="#ffffff"
                  fillOpacity="0.34"
                />
              </svg>

              <svg
                viewBox="0 0 1200 60"
                preserveAspectRatio="none"
                className="xeenaps-wave-track absolute inset-y-0 left-0 h-full"
              >
                <path
                  d="M 0 0 L 0 26 C 55 18, 95 10, 150 10 C 205 10, 245 18, 300 26 C 355 34, 395 42, 450 42 C 505 42, 545 34, 600 26 C 655 18, 695 10, 750 10 C 805 10, 845 18, 900 26 C 955 34, 995 42, 1050 42 C 1105 42, 1145 34, 1200 26 L 1200 0 Z"
                  fill="#ffffff"
                />
              </svg>
            </div>
          </div>

          {/* Single Clean Mobile Attribution Raised Comfortably Below the Water Wave */}
          <footer className="lg:hidden pt-3 flex items-center justify-center gap-2 text-xs font-semibold text-sky-100">
            <div className="w-5 h-5 rounded bg-white p-0.5 flex items-center justify-center shrink-0 shadow-sm">
              <img
                src={maindiLogoUrl}
                alt="Maindi"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (img.src !== BRAND_ASSETS.MAINDI_LOGO) {
                    img.src = BRAND_ASSETS.MAINDI_LOGO;
                  }
                }}
                className="w-full h-full object-contain"
              />
            </div>
            <span>Xeenaps by Maindi</span>
          </footer>
        </div>

        {/* Desktop Right Panel Footer */}
        <footer className="hidden lg:flex relative z-10 pt-4 border-t border-slate-200/80 items-center justify-end gap-3 text-xs text-slate-500">
          <span className="text-slate-400">Encrypted Access</span>
        </footer>
      </main>
    </div>
  );
};

export default LoginView;
