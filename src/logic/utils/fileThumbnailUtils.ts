export interface RenderedFileThumbnail {
  url: string;
  width: number;
  height: number;
  kind: 'image' | 'pdf';
}

const pdfThumbCache = new Map<string, RenderedFileThumbnail>();
const fileDataUrlCache = new WeakMap<File, Promise<string | null>>();

export const readFileAsDataUrl = (file: File): Promise<string | null> => {
  const existing = fileDataUrlCache.get(file);
  if (existing) return existing;

  const promise = new Promise<string | null>((resolve) => {
    if (typeof FileReader === 'undefined') {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });

  fileDataUrlCache.set(file, promise);
  return promise;
};

export const isImageFileHint = (mimeType?: string, fileName?: string, url?: string): boolean => {
  const mime = (mimeType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  const href = (url || '').toLowerCase();
  return (
    mime.startsWith('image/') ||
    href.startsWith('data:image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(name) ||
    /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(href)
  );
};

export const isPdfFileHint = (mimeType?: string, fileName?: string, url?: string): boolean => {
  const mime = (mimeType || '').toLowerCase();
  const name = (fileName || '').toLowerCase();
  const href = (url || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime.includes('pdf') ||
    /\.pdf(\?|$)/i.test(name) ||
    /\.pdf(\?|$)/i.test(href)
  );
};

export const renderPdfFirstPageThumbnail = async (
  source: File | string,
  cacheKey?: string,
  targetMaxWidth: number = 560
): Promise<RenderedFileThumbnail | null> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;

  const resolvedKey =
    cacheKey ||
    (typeof source === 'string'
      ? source
      : `file:${source.name}:${source.size}:${source.lastModified}`);

  const cached = pdfThumbCache.get(resolvedKey);
  if (cached) return cached;

  try {
    const [pdfjsLib, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);

    const pdfWorkerUrl = (workerMod as any)?.default || workerMod;
    if (pdfWorkerUrl && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    }

    let loadingTask: any;
    if (typeof source !== 'string') {
      const buffer = await source.arrayBuffer();
      loadingTask = pdfjsLib.getDocument({ data: buffer });
    } else if (source.startsWith('blob:') || source.startsWith('data:')) {
      const resp = await fetch(source);
      const buffer = await resp.arrayBuffer();
      loadingTask = pdfjsLib.getDocument({ data: buffer });
    } else {
      try {
        const resp = await fetch(source);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const buffer = await resp.arrayBuffer();
        loadingTask = pdfjsLib.getDocument({ data: buffer });
      } catch {
        loadingTask = pdfjsLib.getDocument({ url: source, withCredentials: false });
      }
    }

    const pdf = await loadingTask.promise;
    try {
      const page = await pdf.getPage(1);
      const baseViewport = page.getViewport({ scale: 1 });
      const rawW = Math.max(1, baseViewport.width);
      const scale = Math.min(2, Math.max(0.5, targetMaxWidth / rawW));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));

      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      const dataUrl = canvas.toDataURL('image/png');
      const result: RenderedFileThumbnail = {
        url: dataUrl,
        width: canvas.width,
        height: canvas.height,
        kind: 'pdf',
      };
      pdfThumbCache.set(resolvedKey, result);
      return result;
    } finally {
      try {
        await pdf.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  } catch {
    return null;
  }
};
