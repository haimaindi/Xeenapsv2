/**
 * XEENAPS TRANSLATION SERVICE
 * Compliant with modular architecture and DRY principles.
 * Strategy: Multi-Engine Fallback (100% Free, Zero Token Cost, High Reliability)
 * 1. Google Translate GTX (Highly stable, no CORS issues, Google global infra)
 * 2. Lingva API Primary (lingva.ml)
 * 3. Lingva API Mirror
 */

export interface TranslationOptions {
  text: string;
  sourceLang: string; // e.g. "en", "auto"
  targetLang: string; // e.g. "id", "es", "ja"
}

export interface TranslationResult {
  translatedText: string;
  engineUsed: 'Google-GTX' | 'Lingva-Primary' | 'Lingva-Mirror' | 'Error';
  success: boolean;
  error?: string;
}

// Supported languages in Xeenaps
export const SUPPORTED_LANGUAGES = [
  { code: 'auto', name: 'Auto Detect (Deteksi Otomatis)' },
  { code: 'en', name: 'English (Inggris)' },
  { code: 'id', name: 'Indonesian (Indonesia)' },
  { code: 'ms', name: 'Malay (Melayu)' },
  { code: 'ar', name: 'Arabic (Arab)' },
  { code: 'ja', name: 'Japanese (Jepang)' },
  { code: 'zh', name: 'Chinese Simple (Tionghoa Sederhana)' },
  { code: 'de', name: 'German (Jerman)' },
  { code: 'fr', name: 'French (Prancis)' },
  { code: 'es', name: 'Spanish (Spanyol)' },
  { code: 'ru', name: 'Russian (Rusia)' },
  { code: 'ko', name: 'Korean (Korea)' },
  { code: 'nl', name: 'Dutch (Belanda)' },
  { code: 'it', name: 'Italian (Italia)' },
];

/**
 * Utility to split text into chunks of maximum length to prevent URL limit issues (GET restrictions)
 */
const splitTextIntoChunks = (text: string, maxLength: number = 1200): string[] => {
  if (text.length <= maxLength) return [text];
  
  const chunks: string[] = [];
  let currentChunk = '';
  
  // Split by sentences or newlines to preserve context
  const parts = text.split(/([.!?\n]+)/);
  
  for (const part of parts) {
    if ((currentChunk + part).length > maxLength) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk);
      }
      if (part.length > maxLength) {
        // Hard split if a single part is extremely long
        let subText = part;
        while (subText.length > 0) {
          chunks.push(subText.substring(0, maxLength));
          subText = subText.substring(maxLength);
        }
        currentChunk = '';
      } else {
        currentChunk = part;
      }
    } else {
      currentChunk += part;
    }
  }
  
  if (currentChunk.trim()) {
    chunks.push(currentChunk);
  }
  
  return chunks;
};

/**
 * Clean up extra characters/newlines standard in PDF copy-pastes
 */
export const sanitizePdfTextForTranslation = (text: string): string => {
  if (!text) return '';
  return text
    .replace(/\r?\n/g, ' ') // replace newlines with space
    .replace(/\s+/g, ' ')   // replace multiple spaces with single space
    .trim();
};

/**
 * Engine 1: Google Translate GTX (Chrome Extension API Endpoint)
 */
const translateWithGoogleGtx = async (text: string, source: string, target: string): Promise<string> => {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${source}&tl=${target}&dt=t&q=${encodeURIComponent(text)}`;
  
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Google GTX Translate returned HTTP ${response.status}`);
  }
  
  const data = await response.json();
  if (data && data[0]) {
    // Merge all translated segments
    return data[0].map((item: any) => item[0] || '').join('');
  }
  
  throw new Error('Google GTX response format invalid');
};

/**
 * Engine 2: Lingva Translate Primary
 */
const translateWithLingvaPrimary = async (text: string, source: string, target: string): Promise<string> => {
  const url = `https://lingva.ml/api/v1/${source}/${target}/${encodeURIComponent(text)}`;
  
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) }); // 6s timeout to prevent hanging
  if (!response.ok) {
    throw new Error(`Lingva Primary returned HTTP ${response.status}`);
  }
  
  const data = await response.json();
  if (data && data.translation) {
    return data.translation;
  }
  
  throw new Error('Lingva response format invalid');
};

/**
 * Engine 3: Lingva Translate Mirror (Backup instance)
 */
const translateWithLingvaMirror = async (text: string, source: string, target: string): Promise<string> => {
  // alternative mirror
  const url = `https://translate.plausibility.cloud/api/v1/${source}/${target}/${encodeURIComponent(text)}`;
  
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) }); // 6s timeout
  if (!response.ok) {
    throw new Error(`Lingva Mirror returned HTTP ${response.status}`);
  }
  
  const data = await response.json();
  if (data && data.translation) {
    return data.translation;
  }
  
  throw new Error('Lingva Mirror response format invalid');
};

/**
 * High-level translation handler with transparent failover strategy
 */
export const translateText = async (options: TranslationOptions): Promise<TranslationResult> => {
  const { text, sourceLang, targetLang } = options;
  
  if (!text || !text.trim()) {
    return { translatedText: '', engineUsed: 'Error', success: false, error: 'Teks kosong' };
  }

  const cleanText = sanitizePdfTextForTranslation(text);
  const chunks = splitTextIntoChunks(cleanText, 1000);
  
  try {
    // --- 1. TRY GOOGLE GTX (JANGKAR UTAMA) ---
    const translatedChunks = await Promise.all(
      chunks.map(chunk => translateWithGoogleGtx(chunk, sourceLang, targetLang))
    );
    return {
      translatedText: translatedChunks.join(' '),
      engineUsed: 'Google-GTX',
      success: true
    };
  } catch (errorGtx: any) {
    console.warn('[Translation Service] Google GTX failed, trying Lingva Primary...', errorGtx);
    
    try {
      // --- 2. TRY LINGVA PRIMARY FALLBACK ---
      const translatedChunks = await Promise.all(
        chunks.map(chunk => translateWithLingvaPrimary(chunk, sourceLang, targetLang))
      );
      return {
        translatedText: translatedChunks.join(' '),
        engineUsed: 'Lingva-Primary',
        success: true
      };
    } catch (errorLingva: any) {
      console.warn('[Translation Service] Lingva Primary failed, trying Lingva Mirror...', errorLingva);
      
      try {
        // --- 3. TRY LINGVA MIRROR FALLBACK ---
        const translatedChunks = await Promise.all(
          chunks.map(chunk => translateWithLingvaMirror(chunk, sourceLang, targetLang))
        );
        return {
          translatedText: translatedChunks.join(' '),
          engineUsed: 'Lingva-Mirror',
          success: true
        };
      } catch (errorMirror: any) {
        console.error('[Translation Service] All translation engines failed', errorMirror);
        return {
          translatedText: '',
          engineUsed: 'Error',
          success: false,
          error: `Gagal menerjemahkan teks: Semua engine (Google & Lingva) tidak merespons.`
        };
      }
    }
  }
};
