import { useEffect, useState } from 'react';
import { XEENAPS_LOGO_ICON_PATH } from './gameLoaderConfig';

let cachedTransparentDataUrl: string | null = null;
let pendingPromise: Promise<string> | null = null;

export const createTransparentLogoCanvas = (img: HTMLImageElement): HTMLCanvasElement => {
  const size = 160;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  ctx.drawImage(img, 0, 0, size, size);
  try {
    const imgData = ctx.getImageData(0, 0, size, size);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      const chroma = maxC - minC;

      // Pure white & neutral near-white pixels -> fully transparent
      if (chroma < 28 && minC > 205) {
        data[i + 3] = 0;
      } else if (chroma < 46 && minC > 175) {
        const alphaFactor = Math.max(0, Math.min(1, (205 - minC) / 30));
        data[i + 3] = Math.round(data[i + 3] * alphaFactor);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {
    // Fallback if pixel read is blocked
  }
  return off;
};

export const loadTransparentLogoDataUrl = (): Promise<string> => {
  if (cachedTransparentDataUrl) {
    return Promise.resolve(cachedTransparentDataUrl);
  }
  if (pendingPromise) {
    return pendingPromise;
  }
  if (typeof window === 'undefined') {
    return Promise.resolve(XEENAPS_LOGO_ICON_PATH);
  }

  pendingPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = createTransparentLogoCanvas(img);
        const dataUrl = canvas.toDataURL('image/png');
        cachedTransparentDataUrl = dataUrl;
        resolve(dataUrl);
      } catch {
        resolve(XEENAPS_LOGO_ICON_PATH);
      }
    };
    img.onerror = () => resolve(XEENAPS_LOGO_ICON_PATH);
    img.src = XEENAPS_LOGO_ICON_PATH;
  });

  return pendingPromise;
};

export const useTransparentLogoSrc = (): string => {
  const [src, setSrc] = useState<string>(
    () => cachedTransparentDataUrl || XEENAPS_LOGO_ICON_PATH
  );

  useEffect(() => {
    if (cachedTransparentDataUrl) {
      setSrc(cachedTransparentDataUrl);
      return;
    }
    let mounted = true;
    void loadTransparentLogoDataUrl().then((resolved) => {
      if (mounted) setSrc(resolved);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return src;
};
