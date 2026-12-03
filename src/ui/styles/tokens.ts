/**
 * XEENAPS DESIGN SYSTEM TOKENS
 * Source of Truth for all styling and UI across Xeenaps.
 * Strict rules:
 * 1. Unit basis: REM (no pixels)
 * 2. Pure Tailwind Utility classes
 * 3. No arbitrary brackets or inline variables
 */

export const UI_TOKENS = {
  // Brand Colors (Tailwind Utility mapping)
  color: {
    primaryText: 'text-primary',
    primaryBg: 'bg-primary',
    primaryBorder: 'border-primary',
    primaryHoverBg: 'hover:bg-primary-dark',
    secondaryText: 'text-secondary',
    secondaryBg: 'bg-secondary',
    secondaryBorder: 'border-secondary',
    secondaryHoverBg: 'hover:bg-secondary-dark',
    background: 'bg-white',
    surface: 'bg-slate-50',
    surfaceHover: 'hover:bg-slate-100',
    textMain: 'text-primary',
    textMuted: 'text-slate-500',
    borderLight: 'border-slate-100',
    borderMedium: 'border-slate-200',
  },

  // Typography
  typography: {
    h1: 'text-2xl lg:text-3xl font-black text-primary tracking-tight',
    h2: 'text-xl lg:text-2xl font-bold text-primary tracking-tight',
    h3: 'text-lg lg:text-xl font-bold text-primary',
    h4: 'text-base font-bold text-primary',
    body: 'text-sm text-slate-600 leading-relaxed',
    bodyBold: 'text-sm font-semibold text-primary',
    caption: 'text-xs text-slate-400 font-medium tracking-wide',
    subtitle: 'text-xs text-slate-500 font-semibold',
  },

  // Interactive Elements (Buttons, Inputs)
  button: {
    primary: 'inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl font-bold text-sm bg-primary text-white hover:bg-primary-dark transition-all shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed',
    secondary: 'inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl font-bold text-sm bg-secondary text-primary hover:bg-secondary-dark transition-all shadow-sm active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed',
    outline: 'inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl font-bold text-sm bg-white text-primary border border-slate-200 hover:bg-slate-50 transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed',
    ghost: 'inline-flex items-center justify-center gap-2 min-h-11 px-3 py-2 rounded-xl font-semibold text-sm text-slate-600 hover:text-primary hover:bg-slate-100 transition-all active:scale-95',
    danger: 'inline-flex items-center justify-center gap-2 min-h-11 px-4 py-2.5 rounded-xl font-bold text-sm bg-rose-600 text-white hover:bg-rose-700 transition-all shadow-sm active:scale-95',
    icon: 'inline-flex items-center justify-center min-h-11 min-w-11 p-2 rounded-xl text-slate-500 hover:text-primary hover:bg-slate-100 transition-all active:scale-95',
  },

  input: {
    base: 'w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all',
    search: 'w-full min-h-11 pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-base text-slate-900 placeholder-slate-400 focus:outline-none focus:bg-white focus:border-primary transition-all',
    textarea: 'w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base text-slate-900 placeholder-slate-400 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all resize-y',
    select: 'w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-base text-slate-900 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary transition-all',
  },

  // Surfaces & Containers
  card: {
    base: 'bg-white rounded-2xl border border-slate-100 shadow-sm p-4 lg:p-6 transition-all',
    interactive: 'bg-white rounded-2xl border border-slate-100 shadow-sm p-4 lg:p-6 hover:shadow-md hover:border-slate-200 transition-all cursor-pointer',
    flat: 'bg-slate-50 rounded-2xl border border-slate-100 p-4 lg:p-6',
  },

  badge: {
    primary: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-sky-50 text-primary border border-sky-100',
    secondary: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-100',
    success: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100',
    neutral: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200',
    danger: 'inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-100',
  },

  modal: {
    backdrop: 'fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 transition-all',
    container: 'bg-white rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-100 w-full max-h-modal overflow-y-auto overflow-x-hidden relative',
    header: 'px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2',
    body: 'p-4 sm:p-6 space-y-4',
    footer: 'px-4 py-3.5 sm:px-6 sm:py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-2.5 sm:gap-3',
  },

  layout: {
    mainContainer: 'flex min-h-dvh bg-white text-primary safe-area-shell',
    contentArea: 'flex-1 flex flex-col px-3 md:px-5 lg:px-6 relative min-w-0 bg-white',
    sectionSpacing: 'mt-3 lg:mt-4 pb-12 relative bg-white flex-1',
    mobileBackdrop: 'fixed inset-0 bg-black/20 backdrop-blur-sm xeenaps-sidebar-backdrop lg:hidden transition-opacity duration-500',
  },

  sidebar: {
    panel: 'w-full h-full flex flex-col rounded-r-3xl lg:rounded-r-3xl overflow-hidden sidebar-brand-gradient sidebar-panel-shadow',
    containerWidth: 'w-52',
    brandWrap: 'relative h-14 lg:h-16 flex items-center justify-center overflow-hidden px-3 py-1.5',
    brandImg: 'w-full h-full object-contain',
    navItemBase: 'relative w-full min-h-11 group flex items-center px-2.5 py-2 rounded-xl transition-all duration-300 transform active:scale-95 overflow-hidden text-sm font-semibold',
    navItemActive: 'bg-secondary text-slate-950 shadow-md',
    navItemIdle: 'text-slate-900 hover:bg-secondary/10 hover:text-slate-950',
    subNavItemBase: 'w-full min-h-11 flex items-center py-2 pl-7 pr-2.5 rounded-lg transition-all text-sm',
    subNavItemActive: 'text-slate-950 bg-secondary/20 font-bold',
    subNavItemIdle: 'text-slate-900 hover:text-slate-950 hover:bg-secondary/10 font-medium',
  },

  header: {
    bar: 'sticky top-0 xeenaps-app-header w-full py-2 bg-white/95 backdrop-blur-md flex items-center justify-between gap-2 border-b border-slate-100 px-1',
    profileMenuScroll: 'xeenaps-profile-menu-scroll overflow-y-auto p-1.5 space-y-0.5',
  },

  dropdown: {
    scrollFit: 'xeenaps-dropdown-scroll-fit',
  },

  orientationGuard: {
    backdrop: 'fixed inset-0 xeenaps-portrait-guard-overlay bg-primary text-white flex items-center justify-center p-5 safe-area-shell select-none overflow-y-auto',
    card: 'w-full max-w-md bg-white text-primary rounded-2xl border border-slate-200 shadow-2xl px-6 py-5 flex items-center gap-4',
    iconWrap: 'w-14 h-14 rounded-2xl bg-sky-50 border border-sky-100 flex items-center justify-center shrink-0 text-primary',
    title: 'text-base font-extrabold text-primary tracking-tight leading-snug',
    description: 'text-xs text-slate-600 leading-relaxed mt-1',
  },
} as const;
