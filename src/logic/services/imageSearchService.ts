/**
 * XEENAPS DUAL CODING IMAGE SEARCH SERVICE
 * Modular Monolith: Located in src/logic/services/
 * 
 * Provides high-relevance visual search for educational/academic concepts,
 * diagrams, and scientific figures to support Dual Coding Theory.
 * 
 * Architecture:
 * 1. Query Synthesizer: Filters academic jargon and extracts crisp visual subject terms.
 * 2. Server-to-Server Proxy (/api/search-image) to bypass browser CORS & hotlink shields.
 * 3. Direct Browser-side Wikimedia Commons fallback (CORS-friendly native open API).
 * 4. Image Pinning & Attachment helpers for permanent Library item retention.
 */

export interface ImageCandidate {
  id: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  sourceUrl?: string;
  sourceTitle?: string;
  width?: number;
  height?: number;
  provider: 'duckduckgo' | 'wikimedia' | 'openverse' | 'custom';
  isPinned?: boolean;
}

export interface ImageSearchResult {
  rawQuery: string;
  effectiveQuery: string;
  synthesized: boolean;
  total: number;
  candidates: ImageCandidate[];
}

/**
 * Extracts a concise 2-4 word core academic topic by stripping study-type wrappers and metaphors
 */
export function extractCoreTopicWords(title: string, keywords?: string[] | string): string {
  let cleanTitle = (title || '').trim();

  let kwList: string[] = [];
  if (Array.isArray(keywords)) {
    kwList = keywords.map((k) => String(k).trim()).filter(Boolean);
  } else if (typeof keywords === 'string' && keywords.trim()) {
    kwList = keywords.split(/[,;\n]+/).map((k) => k.trim()).filter(Boolean);
  }

  // Handle subtitle dividers: prefer the more descriptive half if short, or inspect both
  if (cleanTitle.includes(':')) {
    const parts = cleanTitle.split(':').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const first = parts[0];
      const second = parts.slice(1).join(' ');
      const studyWrapperRe = /^(?:a\s+|an\s+)?(?:meta-analysis|systematic|scoping|rapid|comparative|empirical|exploratory|qualitative|quantitative)\b/i;
      // If second half is a study wrapper, try first half; if first half is long/poetic and we have a strong keyword, prefer keyword later
      cleanTitle = studyWrapperRe.test(second) ? first : (second.length <= 50 ? second : first);
    }
  }

  // Strip academic boilerplate & methodology prefixes
  const noisePatterns = [
    /^(?:a\s+|an\s+|the\s+)?(?:meta-analysis|meta\s+analysis|systematic\s+(?:literature\s+)?review|scoping\s+review|rapid\s+review|narrative\s+review|comparative\s+(?:study|analysis)|empirical\s+(?:investigation|evaluation|study)|case\s+(?:study|report|series))\s+(?:on|of|into|about|regarding)\s+/i,
    /^(?:design\s+and\s+)?implementation\s+(?:and\s+evaluation\s+)?(?:of|on)\s+/i,
    /^(?:an\s+)?in-depth\s+(?:study|exploration)\s+(?:of|on)\s+/i,
    /^(?:the\s+)?(?:relation|relationship|association|impact|effect|effects|role|influence|determinants|moderating\s+factors)\s+(?:between|of|on)\s+/i,
    /^(?:analysis|evaluation|investigation|assessment|overview|review)\s+of\s+/i,
    /^(?:towards|toward|on\s+the|development\s+of|understanding)\s+/i,
  ];

  let prev = '';
  while (prev !== cleanTitle) {
    prev = cleanTitle;
    for (const pattern of noisePatterns) {
      cleanTitle = cleanTitle.replace(pattern, '').trim();
    }
  }

  // Cut trailing clause after comma/conjunction if still long
  if (cleanTitle.includes(',')) {
    cleanTitle = cleanTitle.split(',')[0].trim();
  }

  // If cleanTitle is still long (> 5 words) and we have keywords, prioritize top 1-2 concise keywords
  const cleanWords = cleanTitle.replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (kwList.length > 0 && (cleanWords.length > 5 || cleanWords.length === 0)) {
    return kwList.slice(0, 2).join(' ').trim();
  }

  const coreTitle = cleanWords.slice(0, 4).join(' ').trim();
  if (coreTitle) return coreTitle;

  return kwList.slice(0, 2).join(' ').trim();
}

/**
 * Transforms paper titles / topic keywords into concise visual-optimized query strings
 */
export function synthesizeVisualQuery(
  title: string,
  keywords?: string[] | string,
  mode: 'diagram' | 'general' | 'photo' = 'diagram'
): string {
  const core = extractCoreTopicWords(title, keywords);
  if (!core) return '';

  if (mode === 'diagram') {
    const lower = core.toLowerCase();
    const hasVisualCue = /(diagram|model|framework|architecture|flowchart|chart|schema|map|concept)/i.test(lower);
    if (!hasVisualCue) {
      return `${core} diagram`.trim();
    }
  }

  return core.trim();
}

/**
 * Direct browser fallback to Wikimedia Commons Open REST API
 */
async function fallbackSearchWikimedia(query: string, limit: number = 20): Promise<ImageCandidate[]> {
  try {
    const endpoint = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=${limit}&prop=imageinfo&iiprop=url|size|extmetadata&format=json&origin=*`;
    
    const res = await fetch(endpoint);
    if (!res.ok) return [];

    const data = await res.json();
    const pages = data?.query?.pages || {};
    const items: ImageCandidate[] = [];

    Object.keys(pages).forEach((pageId, idx) => {
      const page = pages[pageId];
      const imageInfo = page?.imageinfo?.[0];
      if (imageInfo && imageInfo.url) {
        const extMeta = imageInfo.extmetadata || {};
        const titleClean = (page.title || '').replace(/^File:/i, '').replace(/\.[^/.]+$/, '').replace(/_/g, ' ');
        const desc = extMeta.ImageDescription?.value ? extMeta.ImageDescription.value.replace(/<[^>]+>/g, '').trim() : titleClean;

        items.push({
          id: `wiki-fb-${pageId}-${idx}`,
          title: desc || titleClean || query,
          url: imageInfo.url,
          thumbnailUrl: imageInfo.thumburl || imageInfo.url,
          sourceUrl: imageInfo.descriptionurl || `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`,
          sourceTitle: 'Wikimedia Commons',
          width: imageInfo.width ? Number(imageInfo.width) : undefined,
          height: imageInfo.height ? Number(imageInfo.height) : undefined,
          provider: 'wikimedia'
        });
      }
    });

    return items;
  } catch (err) {
    console.warn('[imageSearchService] Browser Wikimedia fallback error:', err);
    return [];
  }
}

/**
 * Main Image Search function
 */
export async function searchImages(options: {
  query: string;
  keywords?: string[] | string;
  limit?: number;
  source?: 'all' | 'ddg' | 'wikimedia';
  synthesizeVisual?: boolean;
  signal?: AbortSignal;
}): Promise<ImageSearchResult> {
  const { query, keywords, limit = 24, source = 'all', synthesizeVisual = false, signal } = options;
  const rawQuery = (query || '').trim();

  if (!rawQuery) {
    return {
      rawQuery: '',
      effectiveQuery: '',
      synthesized: false,
      total: 0,
      candidates: []
    };
  }

  const effectiveQuery = synthesizeVisual ? synthesizeVisualQuery(rawQuery, keywords) : rawQuery;
  const isSynthesized = effectiveQuery !== rawQuery;

  try {
    const response = await fetch('/api/search-image', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({
        query: effectiveQuery,
        limit,
        source
      }),
      signal
    });

    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('application/json')) {
      const data = await response.json();
      const rawCandidates = data?.candidates || [];
      if (rawCandidates.length > 0) {
        return {
          rawQuery,
          effectiveQuery,
          synthesized: isSynthesized,
          total: data.total || rawCandidates.length,
          candidates: rawCandidates
        };
      }
    }

    if (signal?.aborted) {
      return { rawQuery, effectiveQuery, synthesized: isSynthesized, total: 0, candidates: [] };
    }

    // Fallback: Direct Wikimedia browser query if proxy is unready or empty
    const fallbackResults = await fallbackSearchWikimedia(effectiveQuery, limit);
    return {
      rawQuery,
      effectiveQuery,
      synthesized: isSynthesized,
      total: fallbackResults.length,
      candidates: fallbackResults
    };
  } catch (err: any) {
    if (err === 'TIMEOUT' || err?.name === 'AbortError' || signal?.aborted) {
      return { rawQuery, effectiveQuery, synthesized: isSynthesized, total: 0, candidates: [] };
    }
    console.warn('[imageSearchService] Primary API error, attempting direct fallback:', err);
    const fallbackResults = await fallbackSearchWikimedia(effectiveQuery, limit);
    return {
      rawQuery,
      effectiveQuery,
      synthesized: isSynthesized,
      total: fallbackResults.length,
      candidates: fallbackResults
    };
  }
}
