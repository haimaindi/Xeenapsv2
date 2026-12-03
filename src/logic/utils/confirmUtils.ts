
import Swal from 'sweetalert2';
import { XEENAPS_SWAL_CONFIG } from './swalUtils';

/**
 * showXeenapsDeleteConfirm
 * Reusable confirmation dialog for delete operations.
 * Features: High-contrast red styling for danger zone awareness.
 */
export const showXeenapsDeleteConfirm = async (count: number) => {
  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    iconColor: '#ef4444',
    title: 'Confirm Delete',
    text: `Are you sure you want to permanently delete ${count} selected item(s)? This action cannot be undone.`,
    showCancelButton: true,
    confirmButtonText: 'Delete Permanently',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      confirmButton: 'bg-rose-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-rose-700 transition-colors border-none outline-none focus:ring-2 focus:ring-rose-600/20 cursor-pointer'
    }
  });
  return result.isConfirmed;
};

export type UnsavedConsultationDecision = 'save' | 'discard' | 'cancel';

/**
 * promptUnsavedConsultationAction
 * 3-way confirmation dialog before navigating away, switching sessions, or closing an unsaved draft chat.
 */
export const promptUnsavedConsultationAction = async (
  customMessage?: string
): Promise<UnsavedConsultationDecision> => {
  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    title: 'Unsaved Chat Session',
    text:
      customMessage ||
      'You have unsaved messages in the current chat session. Would you like to save it to history or discard it?',
    showDenyButton: true,
    showCancelButton: true,
    confirmButtonText: 'Save Session',
    denyButtonText: 'Discard',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      confirmButton:
        'bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-primary-dark transition-colors border-none outline-none cursor-pointer',
      denyButton:
        'bg-rose-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-rose-700 transition-colors border-none outline-none cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer',
    },
  });

  if (result.isConfirmed) return 'save';
  if (result.isDenied) return 'discard';
  return 'cancel';
};

/**
 * promptTtsFallbackConfirmation
 * Confirmation dialog shown only after all Gemini TTS Spreadsheet models,
 * live free-tier TTS models, and API keys are exhausted.
 */
export const promptTtsFallbackConfirmation = async (options: {
  recommendedProvider: 'piper' | 'webspeech';
  reason?: string;
}): Promise<boolean> => {
  const isPiper = options.recommendedProvider === 'piper';
  const engineTitle = isPiper
    ? 'Use Local Piper Neural TTS?'
    : 'Use Browser Web Speech Fallback?';
  const engineSummary = isPiper
    ? 'All Gemini TTS models and API keys are currently unavailable. Continue generating downloadable WAV audio using your configured local Piper neural engine?'
    : 'All Gemini TTS models and API keys are currently exhausted or unavailable (and no local Piper daemon is active). Continue using Browser Web Speech API (the most reliable zero-quota fallback with multi-language interactive playback)?';

  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    title: engineTitle,
    text: options.reason ? `${options.reason} — ${engineSummary}` : engineSummary,
    showCancelButton: true,
    confirmButtonText: isPiper ? 'Use Piper TTS' : 'Use Web Speech',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      confirmButton:
        'bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-primary-dark transition-colors border-none outline-none cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer',
    },
  });

  return result.isConfirmed;
};

export type AudioSeriesDecision = 'series' | 'single' | 'cancel';

export interface AudioSeriesPromptEpisode {
  partNumber: number;
  title: string;
  focusSummary: string;
}

const escapeHtml = (raw: string): string =>
  String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/**
 * promptAudioSeriesConfirmation
 * Industry-standard confirmation before synthesizing long/complex materials into a sequential multi-episode audio series.
 */
export const promptAudioSeriesConfirmation = async (options: {
  reason: string;
  estimatedTotalMinutes: string;
  episodes: AudioSeriesPromptEpisode[];
}): Promise<AudioSeriesDecision> => {
  const episodeRows = options.episodes
    .map(
      (ep) =>
        `<div class="text-left p-2.5 rounded-xl bg-slate-50 border border-slate-200">` +
        `<div class="text-xs font-bold text-primary">Part ${ep.partNumber}: ${escapeHtml(ep.title)}</div>` +
        `<div class="text-xs text-slate-600 mt-0.5 leading-snug">${escapeHtml(ep.focusSummary)}</div>` +
        `</div>`
    )
    .join('');

  const html = `
    <div class="text-left space-y-3 text-xs text-slate-600">
      <p class="leading-relaxed">${escapeHtml(options.reason)}</p>
      <div class="space-y-1.5 max-h-52 overflow-y-auto pr-1">${episodeRows}</div>
      <p class="text-slate-500 leading-relaxed">
        Each part will be generated sequentially and saved immediately (~${escapeHtml(options.estimatedTotalMinutes)} total) so audio remains crisp and reliable without TTS timeouts.
      </p>
    </div>
  `;

  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'info',
    title: 'Multi-Part Audio Series Recommended',
    html,
    showDenyButton: true,
    showCancelButton: true,
    confirmButtonText: `Generate Series (${options.episodes.length} Parts)`,
    denyButtonText: 'Condense into 1 Audio',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      popup: 'rounded-2xl border border-slate-200 shadow-xl p-6 bg-white max-w-lg w-full',
      confirmButton:
        'bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-primary-dark transition-colors border-none outline-none cursor-pointer',
      denyButton:
        'bg-white border border-slate-300 text-primary px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-50 transition-colors outline-none cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer',
    },
  });

  if (result.isConfirmed) return 'series';
  if (result.isDenied) return 'single';
  return 'cancel';
};

export type ExperimentalAiFeatureType = 'image' | 'audio' | 'video';

/**
 * promptExperimentalAiBetaConfirmation
 * Displays a clear English Beta/experimental notice before starting Image, Audio, or Video AI generation.
 */
export const promptExperimentalAiBetaConfirmation = async (
  feature: ExperimentalAiFeatureType
): Promise<boolean> => {
  const featureLabel =
    feature === 'image'
      ? 'Concept Visual Generation'
      : feature === 'audio'
      ? 'AI Audio Briefing Generation'
      : 'Explainer Video Generation';

  const html = `
    <div class="text-left space-y-2.5 text-xs text-slate-600 leading-relaxed">
      <p>
        <strong class="text-primary">${escapeHtml(featureLabel)}</strong> is currently in
        <strong class="text-primary">Beta (Experimental Stage)</strong>.
      </p>
      <p>
        Depending on document complexity, service availability, and prompt specificity, generation may occasionally fail, encounter errors, or produce imperfect visual, layout, or audio quality.
      </p>
    </div>
  `;

  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'info',
    title: 'Experimental Feature Notice (Beta)',
    html,
    showCancelButton: true,
    confirmButtonText: 'Proceed & Generate',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      popup: 'rounded-2xl border border-slate-200 shadow-xl p-6 bg-white max-w-md w-full',
      confirmButton:
        'bg-primary text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-primary-dark transition-colors border-none outline-none cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer',
    },
  });

  return result.isConfirmed;
};

/**
 * confirmDiscardUnsavedChanges
 * Confirms discarding dirty draft changes when closing a modal with unsaved edits.
 */
export const confirmDiscardUnsavedChanges = async (
  customMessage?: string
): Promise<boolean> => {
  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    title: 'Unsaved Changes',
    text:
      customMessage ||
      'You have unsaved changes. Are you sure you want to discard them and close?',
    showCancelButton: true,
    confirmButtonText: 'Discard Changes',
    cancelButtonText: 'Keep Editing',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      confirmButton:
        'bg-rose-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-rose-700 transition-colors border-none outline-none cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 transition-colors border-none outline-none cursor-pointer',
    },
  });

  return result.isConfirmed;
};

/**
 * confirmLogout
 * Calm enterprise confirmation dialog before terminating the active session.
 */
export const confirmLogout = async (): Promise<boolean> => {
  const result = await Swal.fire({
    ...XEENAPS_SWAL_CONFIG,
    icon: 'warning',
    iconColor: '#e11d48',
    title: 'Confirm Logout',
    text: 'Are you sure you want to log out of your current session?',
    showCancelButton: true,
    confirmButtonText: 'Log Out',
    cancelButtonText: 'Cancel',
    customClass: {
      ...XEENAPS_SWAL_CONFIG.customClass,
      confirmButton:
        'bg-rose-600 text-white min-h-11 lg:min-h-10 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-rose-700 active:scale-95 transition-all border-none outline-none focus:ring-2 focus:ring-rose-600/20 cursor-pointer',
      cancelButton:
        'bg-slate-100 text-slate-600 min-h-11 lg:min-h-10 px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-slate-200 active:scale-95 transition-all border-none outline-none cursor-pointer',
    },
  });

  return result.isConfirmed;
};

