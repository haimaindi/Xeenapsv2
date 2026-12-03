/**
 * SERVERLESS / EXPRESS HANDLER: /api/download-image
 * Proxies external image URLs server-to-server to bypass browser CORS restrictions
 * and returns the image binary with Content-Disposition: attachment for direct device save.
 */

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
];

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/tiff': 'tiff',
  'image/x-icon': 'ico',
};

function sanitizeFilenameBase(raw: string): string {
  const cleaned = (raw || 'image')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^a-z0-9_-]/gi, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .toLowerCase();
  return cleaned.slice(0, 80) || 'image';
}

function inferExtension(contentType: string, sourceUrl: string): string {
  const mime = contentType.split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[mime]) {
    return MIME_TO_EXT[mime];
  }
  const pathMatch = sourceUrl.split('?')[0].match(/\.(jpg|jpeg|png|webp|gif|svg|bmp|avif)$/i);
  if (pathMatch && pathMatch[1]) {
    const ext = pathMatch[1].toLowerCase();
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'jpg';
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const rawUrl = req.method === 'POST' ? req.body?.url : req.query?.url;
  const rawFilename = req.method === 'POST' ? req.body?.filename : req.query?.filename;

  if (!rawUrl || typeof rawUrl !== 'string') {
    return res.status(400).json({ status: 'error', message: 'Image URL is required.' });
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    return res.status(400).json({ status: 'error', message: 'Invalid image URL.' });
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return res.status(400).json({ status: 'error', message: 'Unsupported URL protocol.' });
  }

  if (PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(parsedUrl.hostname))) {
    return res.status(403).json({ status: 'error', message: 'Access to private network addresses is not allowed.' });
  }

  try {
    const upstreamRes = await fetch(parsedUrl.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        'Referer': `${parsedUrl.origin}/`,
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(15000),
    });

    if (!upstreamRes.ok) {
      return res.status(422).json({
        status: 'error',
        message: `Failed to fetch image from upstream server (HTTP ${upstreamRes.status}).`,
      });
    }

    const contentType = (upstreamRes.headers.get('content-type') || 'application/octet-stream').toLowerCase();
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      return res.status(422).json({
        status: 'error',
        message: 'Upstream source did not return an image file.',
      });
    }

    const arrayBuffer = await upstreamRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length === 0) {
      return res.status(422).json({
        status: 'error',
        message: 'Image file is empty.',
      });
    }

    const ext = inferExtension(contentType, parsedUrl.toString());
    const baseName = sanitizeFilenameBase(typeof rawFilename === 'string' ? rawFilename : 'image');
    const finalFilename = `${baseName}.${ext}`;

    const resolvedMime = contentType.startsWith('image/') ? contentType.split(';')[0].trim() : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
    const isInline = req.query?.inline === '1' || req.body?.inline === true;

    res.setHeader('Content-Type', resolvedMime);
    res.setHeader(
      'Content-Disposition',
      `${isInline ? 'inline' : 'attachment'}; filename="${finalFilename}"`
    );
    res.setHeader('Content-Length', String(buffer.length));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Image-Filename', finalFilename);

    return res.status(200).send(buffer);
  } catch (error: any) {
    console.error('[api/download-image] Error:', error?.message || error);
    return res.status(422).json({
      status: 'error',
      message: error?.message || 'Failed to download image.',
    });
  }
}
