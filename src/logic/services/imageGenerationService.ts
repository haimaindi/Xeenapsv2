import { 
  ImageGenerationParams, 
  GeneratedImageResult, 
  ImageAspectRatios, 
  ImageStylePreset,
  GalleryImageItem
} from '../types/types';
import { uploadBase64ToS3 } from './s3StorageService';
import { getGeminiImageModel } from './aiModelConfigService';
import {
  getOrderedKeyCandidates,
  isKeyAuthCooledDown,
  markKeyAuthInvalid,
  clearKeyAuthCooldown,
  isKeyModelCooledDown,
  markKeyModelCooldown,
  clearKeyModelCooldown,
  isGlobalModelUnavailable,
  markGlobalModelUnavailable,
  recordModelSuccessTelemetry,
  clearModelSuccessTelemetry,
} from './aiKeyRosterService';
import {
  discoverGeminiImageModels,
  isPermanentAuthError,
  isGlobalModelUnavailableError,
  isRateLimitOrCapacityError,
  isFreeTierZeroQuotaError,
  isProxyHtmlOrGatewayError,
} from './aiModelDiscoveryService';

/**
 * XEENAPS AI IMAGE GENERATION SERVICE
 * Dual / Triple Engine AI Image Generator for Academic & Visual Synthesis.
 * Primary: Google Imagen / Gemini Image (@google/genai SDK) with 2-Layer Model + Multi-Key Roster
 * Fallback 1: Pollinations.ai (Free Unlimited REST FLUX.1 Engine)
 * Fallback 2: Hugging Face Inference API
 */

/**
 * Build rich enhanced prompt based on academic style preset
 */
export const enhancePromptWithStyle = (prompt: string, style?: ImageStylePreset): string => {
  const cleanPrompt = prompt.trim();
  if (!style || style === 'academic') {
    return `Clean academic scientific illustration, detailed diagram and vector infographic of ${cleanPrompt}, sharp focus, professional publication quality, high resolution, white clean background`;
  }
  if (style === 'diagram') {
    return `Technical schematic diagram, flowchart, architectural breakdown of ${cleanPrompt}, labeled components, clean vector lines, high contrast, academic paper style`;
  }
  if (style === 'realistic') {
    return `Photorealistic 8k crisp image of ${cleanPrompt}, natural lighting, cinematic depth of field, ultra detailed texture, photorealism`;
  }
  if (style === 'illustration') {
    return `Modern digital vector illustration of ${cleanPrompt}, elegant color palette, clean shapes, vibrant and professional design`;
  }
  if (style === '3d-render') {
    return `3D clay render isometric model of ${cleanPrompt}, studio lighting, smooth textures, octanerender style, high quality`;
  }
  if (style === 'cyberpunk') {
    return `Futuristic neon cyberpunk visual representation of ${cleanPrompt}, dark background, glowing blue and amber accents, high tech concept art`;
  }
  return cleanPrompt;
};

/**
 * Dimensions mapping by Aspect Ratio
 */
export const getDimensionsByRatio = (ratio?: ImageAspectRatios): { width: number; height: number } => {
  switch (ratio) {
    case '16:9':
      return { width: 1280, height: 720 };
    case '4:3':
      return { width: 1024, height: 768 };
    case '3:2':
      return { width: 1080, height: 720 };
    case '9:16':
      return { width: 720, height: 1280 };
    case '1:1':
    default:
      return { width: 1024, height: 1024 };
  }
};

/**
 * Generate Image via AI Horde (Stable Horde Crowdsourced Engine)
 * Falls back to anonymous API key '0000000000' if no custom key provided.
 */
export const generateAiHordeImage = async (
  prompt: string,
  width: number = 512,
  height: number = 512,
  apiKey?: string,
  onProgress?: (msg: string) => void
): Promise<string> => {
  const hordeApiKey = (apiKey && apiKey.trim()) ? apiKey.trim() : '0000000000';
  
  if (onProgress) onProgress('Mengirim tugas ke jaringan AI Horde...');

  // 1. Submit Generation Request
  const submitRes = await fetch('https://stablehorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': hordeApiKey,
      'Client-Agent': 'Xeenaps:1.0:scholar@xeenaps.com'
    },
    body: JSON.stringify({
      prompt,
      params: {
        steps: 20,
        width: Math.min(width, 768),
        height: Math.min(height, 768),
        cfg_scale: 7
      },
      nsfw: false,
      censor_nsfw: true
    })
  });

  if (!submitRes.ok) {
    const errText = await submitRes.text().catch(() => '');
    throw new Error(`AI Horde submit gagal (HTTP ${submitRes.status}): ${errText}`);
  }

  const submitData = await submitRes.json();
  const taskId = submitData.id;
  if (!taskId) {
    throw new Error('AI Horde tidak mengembalikan ID antrean tugas.');
  }

  // 2. Poll Status (Max 60 detik / 15 iterasi)
  const maxAttempts = 15;
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, 4000));

    const checkRes = await fetch(`https://stablehorde.net/api/v2/generate/check/${taskId}`);
    if (checkRes.ok) {
      const checkData = await checkRes.json();
      
      if (checkData.done) {
        // 3. Fetch Finished Image
        const statusRes = await fetch(`https://stablehorde.net/api/v2/generate/status/${taskId}`);
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          const firstGen = statusData.generations?.[0];
          if (firstGen?.img) {
            const raw = firstGen.img;
            if (raw.startsWith('http')) return raw;
            return `data:image/webp;base64,${raw}`;
          }
        }
        throw new Error('AI Horde selesai namun data gambar tidak ditemukan.');
      } else if (checkData.faulted) {
        throw new Error('AI Horde task mengalami kesalahan (faulted).');
      } else {
        const queuePos = checkData.queue_position !== undefined ? ` (Antrean #${checkData.queue_position})` : '';
        if (onProgress) {
          onProgress(`Memproses di GPU sukarelawan Horde${queuePos}...`);
        }
      }
    }
  }

  throw new Error('AI Horde antrean memakan waktu terlalu lama. Silakan coba sesaat lagi.');
};

/**
 * Generate Image via Pollinations.ai (Unlimited Free REST API FLUX Engine)
 */
export const generatePollinationsImage = async (
  enhancedPrompt: string,
  width: number,
  height: number,
  seed?: number
): Promise<string> => {
  const randomSeed = seed || Math.floor(Math.random() * 1000000);
  const encodedPrompt = encodeURIComponent(enhancedPrompt);
  
  // Direct Pollinations REST endpoint with Flux model (No CORS-blocking HEAD request)
  return `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${width}&height=${height}&seed=${randomSeed}&model=flux&nologo=true`;
};

/**
 * Generate Image via Google Gemini AI SDK (@google/genai)
 * Dynamic 2-Layer orchestration: Spreadsheet / Local Model + Live Auto-Discovery per Key -> Multi-Key Roster Failover
 */
export const generateGoogleImagenImage = async (
  enhancedPrompt: string,
  aspectRatio: ImageAspectRatios = '1:1',
  apiKey?: string
): Promise<string> => {
  const modelToUse = (await getGeminiImageModel())?.trim();

  if (!modelToUse) {
    throw new Error('Nama model GeminiImage di Spreadsheet (Kolom B) belum diisi/kosong. Harap isi Kolom B pada baris GeminiImage di Spreadsheet terlebih dahulu.');
  }

  const keysToTry: string[] = [];
  if (apiKey?.trim()) {
    keysToTry.push(apiKey.trim());
  }

  const orderedRoster = await getOrderedKeyCandidates('gemini', 'admin-01', undefined, modelToUse).catch(() => []);
  for (const item of orderedRoster) {
    const clean = item.key_value?.trim();
    if (clean && !keysToTry.includes(clean)) {
      keysToTry.push(clean);
    }
  }

  if (keysToTry.length === 0) {
    throw new Error('Gemini API Key tidak ditemukan di Roster maupun environment.');
  }

  let sdkRatio = '1:1';
  if (aspectRatio === '16:9') sdkRatio = '16:9';
  if (aspectRatio === '4:3') sdkRatio = '4:3';
  if (aspectRatio === '3:2') sdkRatio = '3:2';
  if (aspectRatio === '9:16') sdkRatio = '9:16';

  const hasHealthyKey = keysToTry.some((k) => !isKeyAuthCooledDown('gemini', k));
  let lastError: Error | null = null;

  const trySingleImageModel = async (currentKey: string, targetModel: string): Promise<{ imageUrl?: string; authInvalid: boolean }> => {
    const startedAt = Date.now();
    try {
      const res = await fetch('/api/generate-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: enhancedPrompt,
          aspectRatio: sdkRatio,
          model: targetModel,
          provider: 'gemini',
          apiKey: currentKey || undefined,
        }),
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      const rawText = await res.text();
      if (contentType.includes('text/html') || rawText.trim().startsWith('<')) {
        throw new Error(`PROXY_HTML_RESPONSE: Endpoint returned HTML instead of JSON (HTTP ${res.status}).`);
      }

      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }

      if (!res.ok) {
        throw new Error(data?.message || `HTTP ${res.status}`);
      }

      if (data?.imageUrl) {
        clearKeyAuthCooldown('gemini', currentKey);
        clearKeyModelCooldown('gemini', currentKey, targetModel);
        recordModelSuccessTelemetry('gemini', targetModel, Date.now() - startedAt);
        return { imageUrl: data.imageUrl, authInvalid: false };
      }

      throw new Error('Google Gemini tidak mengembalikan data gambar.');
    } catch (err: any) {
      lastError = err;
      const errMsg = err?.message || String(err);
      if (isPermanentAuthError(errMsg)) {
        markKeyAuthInvalid('gemini', currentKey);
        return { authInvalid: true };
      }
      if (!isProxyHtmlOrGatewayError(errMsg)) {
        if (isGlobalModelUnavailableError(errMsg)) {
          markGlobalModelUnavailable('gemini', targetModel);
          clearModelSuccessTelemetry('gemini', targetModel);
        } else if (isFreeTierZeroQuotaError(errMsg)) {
          markKeyModelCooldown('gemini', currentKey, targetModel, 6 * 60 * 60 * 1000);
        } else if (isRateLimitOrCapacityError(errMsg)) {
          markKeyModelCooldown('gemini', currentKey, targetModel, 60 * 1000);
        } else {
          markKeyModelCooldown('gemini', currentKey, targetModel, 30 * 1000);
        }
      }
      return { authInvalid: false };
    }
  };

  for (let i = 0; i < keysToTry.length; i++) {
    const currentKey = keysToTry[i];
    if (hasHealthyKey && isKeyAuthCooledDown('gemini', currentKey)) {
      continue;
    }

    let keyAbortedByAuth = false;

    // Layer 1A: Primary configured model on current key
    if (!isGlobalModelUnavailable('gemini', modelToUse) && !isKeyModelCooledDown('gemini', currentKey, modelToUse)) {
      const primaryAttempt = await trySingleImageModel(currentKey, modelToUse);
      if (primaryAttempt.imageUrl) return primaryAttempt.imageUrl;
      if (primaryAttempt.authInvalid) keyAbortedByAuth = true;
    }

    if (keyAbortedByAuth) {
      continue;
    }

    // Layer 1B: Live Image Auto-Discovery fallback on same key
    const discoveredImageModels = await discoverGeminiImageModels({
      apiKey: currentKey,
      excludeModels: [modelToUse],
    }).catch(() => []);

    for (const candidateModel of discoveredImageModels.slice(0, 4)) {
      if (isGlobalModelUnavailable('gemini', candidateModel) || isKeyModelCooledDown('gemini', currentKey, candidateModel)) {
        continue;
      }
      const fallbackAttempt = await trySingleImageModel(currentKey, candidateModel);
      if (fallbackAttempt.imageUrl) return fallbackAttempt.imageUrl;
      if (fallbackAttempt.authInvalid) {
        keyAbortedByAuth = true;
        break;
      }
    }

    if (!keyAbortedByAuth) {
      console.warn(
        `[ImageGenService] Gemini key roster attempt ${i + 1}/${keysToTry.length} exhausted image models (primary: ${modelToUse}):`,
        lastError?.message || lastError
      );
    }
  }

  throw lastError || new Error(`Google Gemini Image Generation gagal dengan model ${modelToUse}.`);
};

/**
 * Main Unified Image Generation Entrypoint
 */
export const generateAiImage = async (
  params: ImageGenerationParams
): Promise<GeneratedImageResult> => {
  const startTime = Date.now();
  const {
    prompt,
    aspectRatio = '1:1',
    style = 'academic',
    provider = 'auto',
    apiKey,
    seed,
    saveToS3 = true
  } = params;

  if (!prompt || !prompt.trim()) {
    return {
      status: 'error',
      id: `err-${Date.now()}`,
      imageUrl: '',
      prompt: '',
      provider: 'none',
      aspectRatio,
      message: 'Prompt deskripsi gambar tidak boleh kosong.'
    };
  }

  const enhancedPrompt = enhancePromptWithStyle(prompt, style);
  const { width, height } = getDimensionsByRatio(aspectRatio);
  const resultId = `img-gen-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

  let rawImageUrl = '';
  let usedProvider = provider;

  // 1. Try Google Imagen if requested or auto
  if (provider === 'gemini' || provider === 'auto') {
    try {
      rawImageUrl = await generateGoogleImagenImage(enhancedPrompt, aspectRatio, apiKey);
      usedProvider = 'gemini';
    } catch (geminiError: any) {
      console.warn('[ImageGenService] Gemini Imagen failed:', geminiError?.message);
      
      // If Gemini model is empty in spreadsheet or strictly requested gemini provider
      if (geminiError?.message?.includes('Spreadsheet') || provider === 'gemini') {
        return {
          status: 'error',
          id: resultId,
          imageUrl: '',
          prompt,
          provider: 'gemini',
          aspectRatio,
          message: geminiError?.message || 'Gagal menghasilkan gambar via Gemini AI.'
        };
      }
    }
  }

  // 2. Try AI Horde if explicitly requested or fallback
  if (provider === 'horde') {
    try {
      rawImageUrl = await generateAiHordeImage(enhancedPrompt, width, height, apiKey);
      usedProvider = 'horde';
    } catch (hordeErr: any) {
      return {
        status: 'error',
        id: resultId,
        imageUrl: '',
        prompt,
        provider: 'horde',
        aspectRatio,
        message: `Gagal menghasilkan gambar via AI Horde: ${hordeErr?.message || 'Error'}`
      };
    }
  }

  // 3. Try Pollinations if requested or auto fallback
  if (!rawImageUrl && (provider === 'pollinations' || provider === 'auto')) {
    try {
      rawImageUrl = await generatePollinationsImage(enhancedPrompt, width, height, seed);
      usedProvider = 'pollinations';
    } catch (polErr: any) {
      // If pollinations fails in auto mode, try AI Horde as last resort
      if (provider === 'auto') {
        try {
          rawImageUrl = await generateAiHordeImage(enhancedPrompt, width, height, apiKey);
          usedProvider = 'horde';
        } catch (_) {}
      }

      if (!rawImageUrl) {
        return {
          status: 'error',
          id: resultId,
          imageUrl: '',
          prompt,
          provider: 'pollinations',
          aspectRatio,
          message: `Gagal menghasilkan gambar: ${polErr?.message || 'Error'}`
        };
      }
    }
  }

  let finalUrl = rawImageUrl;
  let s3NodeUrl: string | undefined;
  let s3NodeId: string | undefined;
  let s3FileId: string | undefined;
  let s3SizeBytes: number | undefined;

  // 3. Upload to Tigris S3 Storage Node if image is Base64 and saveToS3 is true
  if (saveToS3 && rawImageUrl.startsWith('data:image/')) {
    try {
      const uploadRes = await uploadBase64ToS3(
        rawImageUrl,
        `ai_generated_${resultId}.jpg`,
        'image/jpeg'
      );
      if (uploadRes.success && uploadRes.url) {
        finalUrl = uploadRes.url;
        s3NodeUrl = uploadRes.encodedNodeUrl || uploadRes.nodeUrl;
        s3NodeId = uploadRes.nodeId;
        s3FileId = uploadRes.fileId;
        s3SizeBytes = uploadRes.sizeBytes;
      }
    } catch (s3Err) {
      console.warn('[ImageGenService] S3 Upload warning (using direct data URL):', s3Err);
    }
  }

  const latencyMs = Date.now() - startTime;

  return {
    status: 'success',
    id: resultId,
    imageUrl: finalUrl,
    thumbnailUrl: finalUrl,
    prompt,
    provider: usedProvider,
    aspectRatio,
    style,
    width,
    height,
    fileId: s3FileId,
    nodeId: s3NodeId,
    s3NodeUrl,
    sizeBytes: s3SizeBytes,
    latencyMs
  };
};

/**
 * Helper to convert GeneratedImageResult into GalleryImageItem for Library / Dual Coding Attachment
 */
export const convertGeneratedToGalleryItem = (result: GeneratedImageResult): GalleryImageItem => {
  return {
    id: result.id,
    fileId: result.fileId,
    nodeId: result.nodeId,
    storageNodeUrl: result.s3NodeUrl,
    sizeBytes: result.sizeBytes,
    url: result.imageUrl,
    thumbnailUrl: result.thumbnailUrl || result.imageUrl,
    title: `AI Generated: ${result.prompt.slice(0, 60)}${result.prompt.length > 60 ? '...' : ''}`,
    sourceUrl: 'https://xeenaps.app/ai-studio/image-gen',
    sourceTitle: `AI Generated (${result.provider})`,
    width: result.width,
    height: result.height,
    provider: `ai-${result.provider}`,
    isPinned: true
  };
};

export default {
  enhancePromptWithStyle,
  getDimensionsByRatio,
  generatePollinationsImage,
  generateGoogleImagenImage,
  generateAiImage,
  convertGeneratedToGalleryItem
};
