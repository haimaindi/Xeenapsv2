export interface AudioValidationResult {
  valid: boolean;
  mimeType?: string;
  resolvedUrl?: string;
  reason?: string;
}

const QUICK_REJECT_HOSTS = [
  'youtube.com',
  'youtu.be',
  'vimeo.com',
  'dailymotion.com',
  'tiktok.com',
];

const QUICK_REJECT_EXT = /\.(html?|php|pdf|docx?|xlsx?|pptx?|png|jpe?g|gif|webp|svg|mp4|mov|mkv|avi|zip|rar)(?:[?#].*)?$/i;

export const validateAudioLink = async (
  rawUrl: string,
  signal?: AbortSignal
): Promise<AudioValidationResult> => {
  const cleanUrl = String(rawUrl || '').trim();
  if (!cleanUrl) {
    return { valid: false, reason: 'Please enter an audio URL.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(cleanUrl);
  } catch {
    return { valid: false, reason: 'Invalid URL format. Use https:// or http://.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Only HTTP and HTTPS audio links are supported.' };
  }

  const host = parsed.hostname.toLowerCase();
  if (QUICK_REJECT_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`))) {
    return {
      valid: false,
      reason: 'Video platform links are not supported in the Audio tab. Use a direct audio file link.',
    };
  }

  if (QUICK_REJECT_EXT.test(parsed.pathname)) {
    return {
      valid: false,
      reason: 'This link points to a non-audio file or webpage and was rejected.',
    };
  }

  try {
    const res = await fetch('/api/audio/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: cleanUrl }),
      signal,
    });
    const data = await res.json().catch(() => null);
    if (!data || typeof data.valid !== 'boolean') {
      return { valid: false, reason: 'Audio verification failed to return a valid response.' };
    }
    return data as AudioValidationResult;
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    return { valid: false, reason: err?.message || 'Unable to verify audio link.' };
  }
};
