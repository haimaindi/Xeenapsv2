import { GoogleGenAI } from '@google/genai';

/**
 * VERCEL SERVERLESS FUNCTION: /api/generate-image
 * Handles AI image generation server-to-server.
 * Primary: Google Imagen 3 (@google/genai SDK)
 * Fallback: Pollinations.ai (Free Unlimited REST FLUX.1 Engine)
 */

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let prompt = '';
  let aspectRatio = '1:1';
  let style = 'academic';
  let provider = 'auto'; // 'gemini' | 'pollinations' | 'auto'
  let model = 'gemini-3.1-flash-lite-image';

  if (req.method === 'POST') {
    prompt = req.body?.prompt || '';
    aspectRatio = req.body?.aspectRatio || '1:1';
    style = req.body?.style || 'academic';
    provider = req.body?.provider || 'auto';
    if (req.body?.model && typeof req.body.model === 'string' && req.body.model.trim()) {
      model = req.body.model.trim();
    }
  } else if (req.method === 'GET') {
    prompt = req.query?.prompt || req.query?.p || '';
    aspectRatio = req.query?.aspectRatio || req.query?.ratio || '1:1';
    style = req.query?.style || 'academic';
    provider = req.query?.provider || 'auto';
    if (req.query?.model && typeof req.query.model === 'string' && req.query.model.trim()) {
      model = req.query.model.trim();
    }
  }

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return res.status(400).json({
      status: 'error',
      message: 'Prompt parameter is required'
    });
  }

  const cleanPrompt = prompt.trim();
  const startTime = Date.now();

  // Enhance prompt with style preset
  let enhancedPrompt = cleanPrompt;
  if (style === 'academic') {
    enhancedPrompt = `Clean academic scientific illustration, detailed diagram and vector infographic of ${cleanPrompt}, sharp focus, professional publication quality, high resolution, white background`;
  } else if (style === 'diagram') {
    enhancedPrompt = `Technical schematic diagram, flowchart, architectural breakdown of ${cleanPrompt}, labeled components, clean vector lines, high contrast`;
  } else if (style === 'realistic') {
    enhancedPrompt = `Photorealistic 8k crisp image of ${cleanPrompt}, natural lighting, cinematic depth of field, ultra detailed texture`;
  } else if (style === 'illustration') {
    enhancedPrompt = `Modern digital vector illustration of ${cleanPrompt}, elegant color palette, clean shapes, vibrant and professional design`;
  } else if (style === '3d-render') {
    enhancedPrompt = `3D clay render isometric model of ${cleanPrompt}, studio lighting, smooth textures, octanerender style, high quality`;
  }

  // Dimensions
  let width = 1024;
  let height = 1024;
  if (aspectRatio === '16:9') { width = 1280; height = 720; }
  else if (aspectRatio === '4:3') { width = 1024; height = 768; }
  else if (aspectRatio === '3:2') { width = 1080; height = 720; }
  else if (aspectRatio === '9:16') { width = 720; height = 1280; }

  let rawImageUrl = '';
  let usedProvider = provider;

  let geminiErrorMsg = '';

  // 1. Try Google Gemini Image model if requested or auto
  if (provider === 'gemini' || provider === 'auto') {
    const isPlaceholderKey = (val?: string): boolean => {
      const k = (val || '').trim();
      if (!k || k.length < 12) return true;
      if (/^[A-Z0-9_]+_KEY$/.test(k) || /[_-]api[_-]?key$/i.test(k)) return true;
      return /(^|[_-])your([_-]|$)/i.test(k) || /(placeholder|changeme|replace[_-]?me|insert[_-]?your)/i.test(k.toLowerCase());
    };
    const apiKey =
      [typeof req.body?.apiKey === 'string' ? req.body.apiKey : '', process.env.GEMINI_API_KEY, process.env.VITE_GEMINI_API_KEY]
        .map((v) => (v || '').trim())
        .find((v) => v && !isPlaceholderKey(v)) || '';
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });
        const response = await ai.models.generateContent({
          model,
          contents: {
            parts: [{ text: enhancedPrompt }]
          },
          config: {
            imageConfig: {
              aspectRatio: aspectRatio as any
            }
          }
        });

        const candidate = response.candidates?.[0];
        if (candidate?.content?.parts) {
          for (const part of candidate.content.parts) {
            if (part.inlineData?.data) {
              const mime = part.inlineData.mimeType || 'image/jpeg';
              rawImageUrl = `data:${mime};base64,${part.inlineData.data}`;
              usedProvider = 'gemini';
              break;
            }
          }
        }
      } catch (err: any) {
        geminiErrorMsg = err?.message || 'Gemini Image generation error';
        console.warn('[api/generate-image] Gemini Image error:', geminiErrorMsg);
      }
    } else if (provider === 'gemini') {
      geminiErrorMsg = 'Server API key is not configured.';
    }
  }

  if (!rawImageUrl && provider === 'gemini') {
    return res.status(500).json({
      status: 'error',
      message: geminiErrorMsg || 'Image generation model did not return image data.',
    });
  }

  // 2. Fallback / Direct to Pollinations.ai (Free Unlimited REST FLUX)
  if (!rawImageUrl) {
    const randomSeed = Math.floor(Math.random() * 1000000);
    const encodedPrompt = encodeURIComponent(enhancedPrompt);
    rawImageUrl = `https://image.pollinations.ai/prompt/${encodedPrompt}?width=${width}&height=${height}&seed=${randomSeed}&model=flux&nologo=true`;
    usedProvider = 'pollinations';
  }

  return res.status(200).json({
    status: 'success',
    id: `img-gen-${Date.now()}`,
    imageUrl: rawImageUrl,
    thumbnailUrl: rawImageUrl,
    prompt: cleanPrompt,
    enhancedPrompt,
    provider: usedProvider,
    aspectRatio,
    style,
    width,
    height,
    latencyMs: Date.now() - startTime
  });
}
