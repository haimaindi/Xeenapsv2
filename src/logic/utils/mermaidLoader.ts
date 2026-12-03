export interface MermaidRuntime {
  initialize: (config: Record<string, any>) => void;
  parse: (text: string) => Promise<any> | any;
  render: (id: string, text: string) => Promise<{ svg: string }>;
}

let cachedMermaidPromise: Promise<MermaidRuntime> | null = null;

/**
 * Lazy-load prebuilt Mermaid runtime from /vendor/mermaid.min.js
 * so diagram parsing & rendering works in-browser without bloating Vite/Rollup startup or build memory.
 */
export const loadMermaidRuntime = async (): Promise<MermaidRuntime> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('Mermaid rendering is only supported in the browser.');
  }

  const win = window as unknown as { mermaid?: MermaidRuntime };
  if (win.mermaid && typeof win.mermaid.render === 'function') {
    return win.mermaid;
  }

  if (cachedMermaidPromise) {
    return cachedMermaidPromise;
  }

  cachedMermaidPromise = new Promise<MermaidRuntime>((resolve, reject) => {
    const resolveLoaded = () => {
      if (win.mermaid && typeof win.mermaid.render === 'function') {
        resolve(win.mermaid);
      } else {
        cachedMermaidPromise = null;
        reject(new Error('Mermaid runtime failed to initialize global instance.'));
      }
    };

    const existing = document.querySelector(
      'script[data-xeenaps-mermaid="true"]'
    ) as HTMLScriptElement | null;

    if (existing) {
      if (win.mermaid && typeof win.mermaid.render === 'function') {
        resolve(win.mermaid);
        return;
      }
      existing.addEventListener('load', resolveLoaded, { once: true });
      existing.addEventListener(
        'error',
        () => {
          cachedMermaidPromise = null;
          reject(new Error('Failed to load Mermaid runtime script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = '/vendor/mermaid.min.js';
    script.async = true;
    script.dataset.xeenapsMermaid = 'true';
    script.onload = resolveLoaded;
    script.onerror = () => {
      cachedMermaidPromise = null;
      reject(new Error('Failed to load Mermaid runtime script.'));
    };
    document.head.appendChild(script);
  });

  return cachedMermaidPromise;
};
