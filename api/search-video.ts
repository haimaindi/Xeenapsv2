/**
 * VERCEL SERVERLESS FUNCTION: /api/search-video
 * Searches YouTube for relevant educational videos without requiring Google Cloud Console / YouTube Data API v3.
 * Uses YouTube InnerTube API with web scraper fallback.
 * Operates server-to-server to avoid browser CORS restrictions.
 */

export interface VideoSearchResultItem {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSeconds: number;
  durationFormatted: string;
  thumbnailUrl?: string;
  description?: string;
  isEmbeddable?: boolean;
  playabilityReason?: string;
}

function parseDurationToSeconds(durationStr: string): number {
  if (!durationStr) return 0;
  const parts = durationStr.split(':').map(p => parseInt(p, 10));
  if (parts.some(isNaN)) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

/**
 * Checks if a video allows playback inside embedded iframes on third-party websites.
 * Uses official YouTube oEmbed first (immune to datacenter IP LOGIN_REQUIRED bot blocks),
 * with careful InnerTube fallback that ignores generic datacenter bot challenges.
 */
async function checkPlayabilityStatus(videoId: string): Promise<{ isEmbeddable: boolean; reason?: string }> {
  if (!videoId) return { isEmbeddable: false, reason: 'Invalid video ID' };

  // 1. Official YouTube oEmbed check (200 = public & embeddable; 401/403 = owner disabled embed; 404/400 = unavailable)
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`;
    const oembedRes = await fetch(oembedUrl, {
      method: 'GET',
      headers: {
        'Accept': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
      },
      signal: AbortSignal.timeout(4000)
    });

    if (oembedRes.status === 200) {
      return { isEmbeddable: true };
    }
    if (oembedRes.status === 401 || oembedRes.status === 403) {
      return {
        isEmbeddable: false,
        reason: 'Playback on other websites has been disabled by the video owner'
      };
    }
    if (oembedRes.status === 404 || oembedRes.status === 400) {
      return {
        isEmbeddable: false,
        reason: 'Video is private or unavailable'
      };
    }
  } catch {
    // Fall through to InnerTube check on oEmbed timeout/network blip
  }

  // 2. Fallback InnerTube player check (guarding against datacenter IP LOGIN_REQUIRED bot checks)
  try {
    const endpoint = 'https://www.youtube.com/youtubei/v1/player?prettyPrint=false';
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'X-YouTube-Client-Name': '1',
        'X-YouTube-Client-Version': '2.20250401.00.00',
        'Origin': 'https://www.youtube.com',
        'Referer': 'https://www.youtube.com/'
      },
      body: JSON.stringify({
        context: {
          client: {
            hl: 'en',
            gl: 'US',
            clientName: 'WEB_EMBEDDED_PLAYER',
            clientVersion: '1.20250401.01.00',
            originalUrl: `https://www.youtube.com/watch?v=${videoId}`
          },
          thirdParty: {
            embedUrl: 'https://www.google.com'
          }
        },
        videoId
      }),
      signal: AbortSignal.timeout(4500)
    });

    if (!response.ok) return { isEmbeddable: true };
    const data: any = await response.json();
    const playability = data?.playabilityStatus;
    if (!playability) return { isEmbeddable: true };

    const status = (playability.status || '').toUpperCase();
    const reason = String(playability.reason || playability.messages?.[0] || '');
    const reasonLower = reason.toLowerCase();
    const playableInEmbed = playability.playableInEmbed !== false;

    // Ignore Cloud Run / datacenter IP bot challenge unless playableInEmbed is explicitly false
    const isBotChallenge =
      status === 'LOGIN_REQUIRED' &&
      (reasonLower.includes('not a bot') ||
        reasonLower.includes('confirm you') ||
        reasonLower.includes('sign in')) &&
      playability.playableInEmbed !== false;

    if (isBotChallenge) {
      return { isEmbeddable: true };
    }

    if (status === 'UNPLAYABLE' || status === 'ERROR' || !playableInEmbed) {
      return {
        isEmbeddable: false,
        reason: reason || 'Playback on other websites has been disabled by the video owner'
      };
    }

    return { isEmbeddable: true };
  } catch {
    return { isEmbeddable: true };
  }
}

function extractTextFromRunsOrSimple(node: any): string {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (typeof node.content === 'string') return node.content;
  if (typeof node.simpleText === 'string') return node.simpleText;
  if (Array.isArray(node.runs)) {
    return node.runs.map((r: any) => r?.text || '').join('').trim();
  }
  return '';
}

function extractVideosFromYouTubeJson(root: any): VideoSearchResultItem[] {
  const results: VideoSearchResultItem[] = [];
  const seenIds = new Set<string>();
  const visited = new Set<any>();

  const pushVideo = (item: VideoSearchResultItem) => {
    if (!item.videoId || item.videoId.length !== 11 || seenIds.has(item.videoId)) return;
    seenIds.add(item.videoId);
    results.push(item);
  };

  const walk = (node: any, depth = 0) => {
    if (!node || typeof node !== 'object' || depth > 28 || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (const el of node) walk(el, depth + 1);
      return;
    }

    // Skip YouTube Shorts shelves
    if (node.reelShelfRenderer || node.shortsLockupViewModel) {
      return;
    }

    // 1. Classic desktop videoRenderer
    const vr = node.videoRenderer;
    if (vr && vr.videoId) {
      const videoId = String(vr.videoId);
      const title = extractTextFromRunsOrSimple(vr.title);
      const channelTitle =
        extractTextFromRunsOrSimple(vr.ownerText) ||
        extractTextFromRunsOrSimple(vr.shortBylineText) ||
        extractTextFromRunsOrSimple(vr.longBylineText);
      const durationFormatted = extractTextFromRunsOrSimple(vr.lengthText);
      const durationSeconds = parseDurationToSeconds(durationFormatted);
      const thumbs = vr.thumbnail?.thumbnails;
      const thumbnailUrl =
        (Array.isArray(thumbs) && thumbs.length > 0 ? thumbs[thumbs.length - 1]?.url : '') ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
      const description =
        extractTextFromRunsOrSimple(vr.detailedMetadataSnippets?.[0]?.snippetText) ||
        extractTextFromRunsOrSimple(vr.descriptionSnippet);

      if (title) {
        pushVideo({
          videoId,
          title,
          channelTitle,
          durationSeconds,
          durationFormatted,
          thumbnailUrl,
          description
        });
      }
      return;
    }

    // 2. Modern lockupViewModel (YouTube 2024/2025+ search card format)
    const lv = node.lockupViewModel;
    if (lv && lv.contentId && lv.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const videoId = String(lv.contentId);
      const meta = lv.metadata?.lockupMetadataViewModel;
      const title = extractTextFromRunsOrSimple(meta?.title);
      const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];
      let channelTitle = '';
      if (Array.isArray(rows) && rows.length > 0) {
        channelTitle = extractTextFromRunsOrSimple(rows[0]?.metadataParts?.[0]?.text);
      }

      let durationFormatted = '';
      const overlays = lv.contentImage?.thumbnailViewModel?.overlays || [];
      for (const ov of overlays) {
        const badgeText =
          ov?.thumbnailBottomOverlayViewModel?.badges?.[0]?.thumbnailBadgeViewModel?.text ||
          ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text;
        if (typeof badgeText === 'string' && /\d+:\d+/.test(badgeText)) {
          durationFormatted = badgeText.trim();
          break;
        }
      }

      const durationSeconds = parseDurationToSeconds(durationFormatted);
      const sources = lv.contentImage?.thumbnailViewModel?.image?.sources;
      const thumbnailUrl =
        (Array.isArray(sources) && sources.length > 0 ? sources[sources.length - 1]?.url : '') ||
        `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      if (title) {
        pushVideo({
          videoId,
          title,
          channelTitle,
          durationSeconds,
          durationFormatted,
          thumbnailUrl,
          description: ''
        });
      }
      return;
    }

    for (const key of Object.keys(node)) {
      if (key === 'responseContext' || key === 'topbar' || key === 'trackingParams') continue;
      walk(node[key], depth + 1);
    }
  };

  walk(root, 0);
  return results;
}

async function searchViaInnerTube(query: string): Promise<VideoSearchResultItem[]> {
  const endpoint = 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false';
  const headers = {
    'Content-Type': 'application/json',
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'X-YouTube-Client-Name': '1',
    'X-YouTube-Client-Version': '2.20250401.00.00',
    'Origin': 'https://www.youtube.com',
    'Referer': 'https://www.youtube.com/'
  };

  const body = {
    context: {
      client: {
        hl: 'en',
        gl: 'US',
        clientName: 'WEB',
        clientVersion: '2.20250401.00.00'
      }
    },
    query
  };

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) {
    throw new Error(`InnerTube returned status ${response.status}`);
  }

  const data: any = await response.json();
  return extractVideosFromYouTubeJson(data);
}

function extractBalancedJsonAfterMarker(html: string, markerRegex: RegExp): string | null {
  const match = markerRegex.exec(html);
  if (!match) return null;
  const startIdx = html.indexOf('{', match.index);
  if (startIdx === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = startIdx; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0) {
        return html.slice(startIdx, i + 1);
      }
    }
  }
  return null;
}

async function searchViaHtmlFallback(query: string): Promise<VideoSearchResultItem[]> {
  const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=en&gl=US`;
  const response = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      'Cookie': 'SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg; CONSENTS=YES+cb.20210328-17-p0.en+FX+667;'
    },
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) {
    throw new Error(`YouTube HTML fallback returned status ${response.status}`);
  }

  const html = await response.text();
  const jsonStr =
    extractBalancedJsonAfterMarker(html, /var\s+ytInitialData\s*=\s*\{/) ||
    extractBalancedJsonAfterMarker(html, /window\[["']ytInitialData["']\]\s*=\s*\{/);

  if (!jsonStr) return [];

  try {
    const data = JSON.parse(jsonStr);
    return extractVideosFromYouTubeJson(data);
  } catch {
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

  // Handle single video playability check
  const action = req.body?.action || req.query?.action;
  const singleVideoId = req.body?.videoId || req.query?.videoId;
  if (action === 'checkPlayability' && singleVideoId) {
    const playability = await checkPlayabilityStatus(String(singleVideoId));
    return res.status(200).json({
      status: 'success',
      videoId: singleVideoId,
      ...playability
    });
  }

  let query = '';
  if (req.method === 'POST') {
    query = req.body?.query || req.body?.keywords || '';
  } else if (req.method === 'GET') {
    query = req.query?.query || req.query?.q || '';
  }

  if (!query || typeof query !== 'string' || !query.trim()) {
    return res.status(400).json({
      status: 'error',
      message: 'Query parameter is required'
    });
  }

  const cleanQuery = query.trim();

  try {
    let videos: VideoSearchResultItem[] = [];
    let primaryErr: any = null;

    try {
      videos = await searchViaInnerTube(cleanQuery);
    } catch (innerErr) {
      primaryErr = innerErr;
      console.warn('[search-video] InnerTube failed, falling back to HTML parser:', innerErr);
    }

    if (videos.length === 0) {
      try {
        videos = await searchViaHtmlFallback(cleanQuery);
      } catch (htmlErr) {
        if (primaryErr) {
          throw htmlErr;
        }
        console.warn('[search-video] HTML fallback failed:', htmlErr);
      }
    }

    // Parallel playability check for top candidates
    const topCandidates = videos.slice(0, 12);
    const verifiedCandidates = await Promise.all(
      topCandidates.map(async (v) => {
        if (!v.videoId) return { ...v, isEmbeddable: false };
        const playability = await checkPlayabilityStatus(v.videoId);
        return {
          ...v,
          isEmbeddable: playability.isEmbeddable,
          playabilityReason: playability.reason
        };
      })
    );

    return res.status(200).json({
      status: 'success',
      query: cleanQuery,
      total: videos.length,
      candidates: verifiedCandidates
    });
  } catch (err: any) {
    console.error('[search-video] Global handler error:', err);
    return res.status(502).json({
      status: 'error',
      message: err?.message || 'Failed to search YouTube video'
    });
  }
}

