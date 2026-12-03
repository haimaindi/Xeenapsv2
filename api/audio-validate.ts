import dns from 'dns/promises';
import net from 'net';

const AUDIO_EXTENSIONS_REGEX = /\.(mp3|wav|ogg|opus|flac|m4a|aac|weba|oga|webm)(?:[?#].*)?$/i;
const NON_AUDIO_EXTENSIONS_REGEX = /\.(html?|php|asp|aspx|jsp|pdf|docx?|xlsx?|pptx?|txt|csv|json|xml|zip|rar|7z|png|jpe?g|gif|webp|svg|ico|mp4|mov|mkv|avi|wmv)(?:[?#].*)?$/i;
const NON_AUDIO_PAGE_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'youtu.be',
  'vimeo.com',
  'dailymotion.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com',
  'x.com',
  'twitter.com',
];

const isPrivateOrLoopbackIp = (ip: string): boolean => {
  const clean = ip.replace(/^::ffff:/i, '').toLowerCase();
  if (clean === '127.0.0.1' || clean === '0.0.0.0' || clean === '::1' || clean === '::') {
    return true;
  }
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(clean)) {
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe80:') || clean.startsWith('ff')) return true;
    return false;
  }
  return true;
};

const assertSafePublicUrl = async (rawUrl: string): Promise<URL> => {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Invalid URL format.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS audio URLs are supported.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Local or private network URLs are not permitted.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrLoopbackIp(host)) {
      throw new Error('Private or loopback IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.lookup(host, { all: true }).catch(() => []);
  if (!records || records.length === 0) {
    throw new Error('Could not resolve audio host.');
  }
  for (const rec of records) {
    if (isPrivateOrLoopbackIp(rec.address)) {
      throw new Error('Target host resolves to a private network address.');
    }
  }

  return parsed;
};

const hasAudioMagicBytes = (buf: Uint8Array): string | null => {
  if (!buf || buf.length < 4) return null;
  // ID3 tag (MP3)
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return 'audio/mpeg';
  // MPEG ADTS/MP3 frame sync
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return 'audio/mpeg';
  // RIFF....WAVE
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x41 && buf[10] === 0x56 && buf[11] === 0x45
  ) {
    return 'audio/wav';
  }
  // OggS
  if (buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return 'audio/ogg';
  // fLaC
  if (buf[0] === 0x66 && buf[1] === 0x4c && buf[2] === 0x61 && buf[3] === 0x43) return 'audio/flac';
  // ISO BMFF (M4A / AAC / MP4)
  if (
    buf.length >= 12 &&
    buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70
  ) {
    const brand = String.fromCharCode(buf[8], buf[9], buf[10], buf[11]).toUpperCase();
    if (brand.startsWith('M4A') || brand.startsWith('M4B')) return 'audio/mp4';
  }
  return null;
};

const isAudioContentType = (rawType: string): boolean => {
  const mime = rawType.split(';')[0].trim().toLowerCase();
  if (!mime) return false;
  if (mime.startsWith('audio/')) return true;
  if (mime === 'application/ogg' || mime === 'application/x-ogg') return true;
  return false;
};

const isExplicitlyNonAudioContentType = (rawType: string): boolean => {
  const mime = rawType.split(';')[0].trim().toLowerCase();
  if (!mime) return false;
  if (mime.startsWith('text/')) return true;
  if (mime.startsWith('image/')) return true;
  if (mime.startsWith('video/')) return true;
  if (
    mime === 'application/pdf' ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    mime === 'application/xhtml+xml' ||
    mime === 'application/zip'
  ) {
    return true;
  }
  return false;
};

export default async function audioValidateHandler(req: any, res: any) {
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ valid: false, reason: 'Method not allowed.' });
  }

  try {
    const rawUrl = String(req.body?.url || '').trim();
    if (!rawUrl) {
      return res.status(400).json({ valid: false, reason: 'Audio URL is required.' });
    }

    const parsed = await assertSafePublicUrl(rawUrl);
    const hostname = parsed.hostname.toLowerCase();

    if (NON_AUDIO_PAGE_HOSTS.some((blocked) => hostname === blocked || hostname.endsWith(`.${blocked}`))) {
      return res.status(200).json({
        valid: false,
        reason: 'Video or social webpage URLs are not audio files. Please provide a direct audio link (.mp3, .wav, .ogg, .m4a, etc.).',
      });
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(new Error('Validation timed out.')), 9000);

    const fetchWithSafeRedirects = async (
      startUrl: string,
      method: 'HEAD' | 'GET',
      extraHeaders: Record<string, string> = {}
    ): Promise<{ res: Response; finalUrl: string }> => {
      let currentUrl = startUrl;
      for (let hop = 0; hop < 4; hop++) {
        await assertSafePublicUrl(currentUrl);
        const resp = await fetch(currentUrl, {
          method,
          redirect: 'manual',
          headers: {
            'User-Agent': 'Xeenaps-Audio-Validator/1.0',
            ...extraHeaders,
          },
          signal: controller.signal,
        });
        if (resp.status >= 300 && resp.status < 400) {
          const loc = resp.headers.get('location');
          try {
            await resp.body?.cancel();
          } catch {}
          if (!loc) {
            return { res: resp, finalUrl: currentUrl };
          }
          currentUrl = new URL(loc, currentUrl).toString();
          continue;
        }
        return { res: resp, finalUrl: currentUrl };
      }
      throw new Error('Too many redirects while checking audio link.');
    };

    try {
      let contentType = '';
      let finalUrl = parsed.toString();
      let headOk = false;

      try {
        const { res: headRes, finalUrl: resolvedHeadUrl } = await fetchWithSafeRedirects(
          parsed.toString(),
          'HEAD'
        );
        finalUrl = resolvedHeadUrl;
        contentType = headRes.headers.get('content-type') || '';
        headOk = headRes.ok;

        if (headRes.ok && isAudioContentType(contentType)) {
          return res.json({
            valid: true,
            mimeType: contentType.split(';')[0].trim().toLowerCase(),
            resolvedUrl: finalUrl,
          });
        }
        if (headRes.ok && isExplicitlyNonAudioContentType(contentType)) {
          return res.json({
            valid: false,
            mimeType: contentType.split(';')[0].trim().toLowerCase(),
            reason: `URL returned non-audio content (${contentType.split(';')[0].trim()}).`,
          });
        }
      } catch {
        // Proceed to Range GET inspection
      }

      // Range GET fallback to inspect headers and first 1KB magic bytes
      const { res: rangeRes, finalUrl: resolvedGetUrl } = await fetchWithSafeRedirects(
        parsed.toString(),
        'GET',
        { Range: 'bytes=0-1023' }
      );

      finalUrl = resolvedGetUrl;
      contentType = rangeRes.headers.get('content-type') || contentType;

      if (!rangeRes.ok && rangeRes.status !== 206) {
        try {
          await rangeRes.body?.cancel();
        } catch {}
        return res.json({
          valid: false,
          reason: `Unable to access audio URL (HTTP ${rangeRes.status}).`,
        });
      }

      if (isExplicitlyNonAudioContentType(contentType)) {
        try {
          await rangeRes.body?.cancel();
        } catch {}
        return res.json({
          valid: false,
          mimeType: contentType.split(';')[0].trim().toLowerCase(),
          reason: `URL is not an audio stream (detected ${contentType.split(';')[0].trim()}).`,
        });
      }

      if (isAudioContentType(contentType)) {
        try {
          await rangeRes.body?.cancel();
        } catch {}
        return res.json({
          valid: true,
          mimeType: contentType.split(';')[0].trim().toLowerCase(),
          resolvedUrl: finalUrl,
        });
      }

      // Inspect leading bytes for octet-stream or missing Content-Type
      const reader = rangeRes.body?.getReader();
      let sniffBuf = new Uint8Array(0);
      if (reader) {
        const chunk = await reader.read();
        if (chunk.value) {
          sniffBuf = chunk.value.slice(0, 1024);
        }
        try {
          await reader.cancel();
        } catch {}
      }

      const magicMime = hasAudioMagicBytes(sniffBuf);
      if (magicMime) {
        return res.json({
          valid: true,
          mimeType: magicMime,
          resolvedUrl: finalUrl,
        });
      }

      // Last check: explicit audio extension and non-HTML signature
      const cleanPath = new URL(finalUrl).pathname;
      if (
        AUDIO_EXTENSIONS_REGEX.test(cleanPath) &&
        !NON_AUDIO_EXTENSIONS_REGEX.test(cleanPath) &&
        (headOk || rangeRes.ok || rangeRes.status === 206)
      ) {
        const headText = new TextDecoder().decode(sniffBuf.slice(0, 64)).trim().toLowerCase();
        if (!headText.startsWith('<!doctype') && !headText.startsWith('<html')) {
          return res.json({
            valid: true,
            mimeType: 'audio/mpeg',
            resolvedUrl: finalUrl,
          });
        }
      }

      return res.json({
        valid: false,
        reason: 'The provided link was rejected because no valid audio format was detected.',
      });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (err: any) {
    return res.status(200).json({
      valid: false,
      reason: err?.message || 'Unable to verify audio URL.',
    });
  }
}
