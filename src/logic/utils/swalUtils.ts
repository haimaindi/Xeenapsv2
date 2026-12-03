import Swal, { SweetAlertOptions, SweetAlertCustomClass } from 'sweetalert2';

export const XEENAPS_SWAL_CUSTOM_CLASS: SweetAlertCustomClass = {
  popup: 'rounded-2xl border border-slate-200 shadow-xl p-5 sm:p-6 bg-white max-h-full overflow-y-auto',
  title: 'text-primary font-bold text-base tracking-tight pb-1 w-full',
  htmlContainer: 'text-slate-600 font-normal text-sm leading-relaxed mt-1',
  actions: 'gap-2 mt-5',
  confirmButton: 'bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-primary-dark transition-colors border-none outline-none focus:ring-2 focus:ring-primary/20 cursor-pointer',
  denyButton: 'bg-rose-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-rose-700 transition-colors border-none outline-none focus:ring-2 focus:ring-rose-500/20 cursor-pointer',
  cancelButton: 'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer'
};

/**
 * XEENAPS SWEETALERT2 CONFIGURATION
 * Calm, minimalist, enterprise-grade dialog styling aligned with Xeenaps design system.
 */
export const XEENAPS_SWAL_CONFIG = {
  backdrop: 'rgba(15, 23, 42, 0.4)',
  showClass: {
    popup: 'xeenaps-swal-show',
  },
  hideClass: {
    popup: 'xeenaps-swal-hide',
  },
  customClass: XEENAPS_SWAL_CUSTOM_CLASS,
  buttonsStyling: false,
} satisfies SweetAlertOptions;

/**
 * Standard Alert Helper
 */
export const showXeenapsAlert = (options: SweetAlertOptions) => {
  return Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    ...options
  });
};

/**
 * Standard Confirmation Helper
 */
export const showXeenapsConfirm = (title: string, text: string, confirmText: string = 'Proceed') => {
  return Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    title,
    text,
    showCancelButton: true,
    confirmButtonText: confirmText,
    cancelButtonText: 'Cancel'
  });
};
