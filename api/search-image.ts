/**
 * VERCEL SERVERLESS FUNCTION: /api/search-image
 * Searches web images (via DuckDuckGo vqd/i.js) and academic diagram repositories (Wikimedia Commons)
 * Operates server-to-server to avoid browser CORS restrictions.
 */

export interface ImageSearchResultItem {
  id: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  sourceUrl?: string;
  sourceTitle?: string;
  width?: number;
  height?: number;
  provider: 'duckduckgo' | 'wikimedia' | 'openverse';
}

/**
 * Searches images via DuckDuckGo i.js API
 */
async function searchViaDuckDuckGo(query: string, limit: number = 20): Promise<ImageSearchResultItem[]> {
  try {
    const userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    
    // Step 1: Obtain VQD token from DuckDuckGo
    const tokenUrl = `https://duckduckgo.com/?q=${encodeURIComponent(query)}&ia=images&iax=images`;
    const tokenRes = await fetch(tokenUrl, {
      headers: {
        'User-Agent': userAgent,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: AbortSignal.timeout(7000)
    });

    if (!tokenRes.ok) {
      throw new Error(`Failed to fetch VQD token, status: ${tokenRes.status}`);
    }

    const html = await tokenRes.text();
    const vqdMatch = html.match(/vqd=["']?([\d-]+)["']?/) || 
                     html.match(/vqd=([\d-]+)/) || 
                     html.match(/vqd:\s*["']([\d-]+)["']/);

    const vqd = vqdMatch ? vqdMatch[1] : null;
    if (!vqd) {
      throw new Error('Could not extract DuckDuckGo VQD token');
    }

    // Step 2: Fetch images JSON using VQD token
    const searchUrl = `https://duckduckgo.com/i.js?l=us-en&o=json&q=${encodeURIComponent(query)}&vqd=${vqd}&f=,,,`;
    const imageRes = await fetch(searchUrl, {
      headers: {
        'User-Agent': userAgent,
        'Referer': 'https://duckduckgo.com/',
        'Accept': 'application/json',
      },
      signal: AbortSignal.timeout(7000)
    });

    if (!imageRes.ok) {
      throw new Error(`DuckDuckGo image API returned status ${imageRes.status}`);
    }

    const data: any = await imageRes.json();
    const rawResults = data?.results || [];

    const items: ImageSearchResultItem[] = rawResults.slice(0, limit).map((r: any, idx: number) => ({
      id: `ddg-${Date.now()}-${idx}`,
      title: r.title || query,
      url: r.image || r.thumbnail,
      thumbnailUrl: r.thumbnail || r.image,
      sourceUrl: r.url || '',
      sourceTitle: r.source || '',
      width: r.width ? Number(r.width) : undefined,
      height: r.height ? Number(r.height) : undefined,
      provider: 'duckduckgo' as const,
    }));

    return items;
  } catch (err) {
    console.warn('[search-image] DuckDuckGo scraper warning:', err);
    return [];
  }
}

/**
 * Searches academic & educational diagrams via Wikimedia Commons API
 */
async function searchViaWikimedia(query: string, limit: number = 20): Promise<ImageSearchResultItem[]> {
  try {
    const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${limit}&prop=imageinfo&iiprop=url|size|extmetadata&format=json&origin=*`;
    
    const response = await fetch(endpoint, {
      headers: {
        'User-Agent': 'XeenapsAcademicImageBot/1.0 (mailto:admin@xeenaps.app)'
      },
      signal: AbortSignal.timeout(7000)
    });

    if (!response.ok) return [];

    const data: any = await response.json();
    const pages = data?.query?.pages || {};
    const items: ImageSearchResultItem[] = [];

    Object.keys(pages).forEach((pageId, idx) => {
      const page = pages[pageId];
      const imageInfo = page?.imageinfo?.[0];
      if (imageInfo && imageInfo.url) {
        const extMeta = imageInfo.extmetadata || {};
        const titleClean = (page.title || '').replace(/^File:/i, '').replace(/\.[^/.]+$/, '').replace(/_/g, ' ');
        const desc = extMeta.ImageDescription?.value ? extMeta.ImageDescription.value.replace(/<[^>]+>/g, '').trim() : titleClean;

        items.push({
          id: `wiki-${pageId}-${idx}`,
          title: desc || titleClean || query,
          url: imageInfo.url,
          thumbnailUrl: imageInfo.thumburl || imageInfo.url,
          sourceUrl: imageInfo.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
          sourceTitle: 'Wikimedia Commons',
          width: imageInfo.width ? Number(imageInfo.width) : undefined,
          height: imageInfo.height ? Number(imageInfo.height) : undefined,
          provider: 'wikimedia' as const,
        });
      }
    });

    return items;
  } catch (err) {
    console.warn('[search-image] Wikimedia search warning:', err);
    return [];
  }
}

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  let query = '';
  let limit = 24;
  let source = 'all'; // 'all' | 'ddg' | 'wikimedia'

  if (req.method === 'POST') {
    query = req.body?.query || req.body?.keywords || '';
    if (req.body?.limit) limit = Number(req.body.limit);
    if (req.body?.source) source = String(req.body.source);
  } else if (req.method === 'GET') {
    query = req.query?.query || req.query?.q || '';
    if (req.query?.limit) limit = Number(req.query.limit);
    if (req.query?.source) source = String(req.query.source);
  }

  if (!query || typeof query !== 'string' || !query.trim()) {
    return res.status(400).json({
      status: 'error',
      message: 'Query parameter is required'
    });
  }

  const cleanQuery = query.trim();

  try {
    let results: ImageSearchResultItem[] = [];

    if (source === 'wikimedia') {
      results = await searchViaWikimedia(cleanQuery, limit);
    } else if (source === 'ddg') {
      results = await searchViaDuckDuckGo(cleanQuery, limit);
      if (results.length === 0) {
        results = await searchViaWikimedia(cleanQuery, limit);
      }
    } else {
      // Default 'all': Run both in parallel and merge results
      const [ddgResults, wikiResults] = await Promise.all([
        searchViaDuckDuckGo(cleanQuery, Math.ceil(limit * 0.7)),
        searchViaWikimedia(cleanQuery, Math.ceil(limit * 0.5)),
      ]);

      // Interleave results for rich multimodal presentation
      const merged: ImageSearchResultItem[] = [];
      const maxLen = Math.max(ddgResults.length, wikiResults.length);
      for (let i = 0; i < maxLen; i++) {
        if (ddgResults[i]) merged.push(ddgResults[i]);
        if (wikiResults[i]) merged.push(wikiResults[i]);
      }

      results = merged.slice(0, limit);
    }

    return res.status(200).json({
      status: 'success',
      query: cleanQuery,
      total: results.length,
      candidates: results
    });
  } catch (err: any) {
    console.error('[search-image] Global handler error:', err);
    return res.status(500).json({
      status: 'error',
      message: err?.message || 'Failed to search images'
    });
  }
}
