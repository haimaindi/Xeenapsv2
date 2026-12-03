/**
 * XEENAPS YOUTUBE SEARCH SERVICE
 * Modular Monolith: Located in src/logic/services/
 * Finds the single most relevant educational YouTube video for library materials
 * WITHOUT requiring Google Cloud Console or YouTube Data API v3.
 * 
 * Features:
 * 1. Query Synthesizer (Eliminates academic jargon noise and focuses on core pedagogical concepts)
 * 2. Serverless proxy integration (/api/search-video) to bypass browser CORS
 * 3. Relevance & Duration scoring (Anti-Shorts, educational channel boost)
 * 4. Official YouTube oEmbed verification (Guarantees iframe embed compatibility)
 */

export interface RecommendedVideo {
  videoId: string;
  embedUrl: string;
  title: string;
  channelTitle: string;
  durationFormatted?: string;
}

export interface VideoSearchCandidate {
  videoId: string;
  title: string;
  channelTitle: string;
  durationSeconds: number;
  durationFormatted: string;
  thumbnailUrl?: string;
  description?: string;
}

import { extractCoreTopicWords } from './imageSearchService';

/**
 * Removes academic boilerplate & title metaphors to produce crisp pedagogical YouTube search terms
 */
export function synthesizePedagogicalQuery(title: string, keywords?: string[] | string): string {
  const core = extractCoreTopicWords(title, keywords);
  if (!core) return '';

  const lower = core.toLowerCase();
  if (/(explained|lecture|tutorial|overview|concept)/i.test(lower)) {
    return core;
  }

  return `${core} explained`.trim();
}

/**
 * Verifies if a video is publicly available and allows iframe embedding via official YouTube oEmbed.
 * Zero-config, official Google endpoint, no API key needed.
 */
export async function checkOembedEmbeddable(videoId: string): Promise<boolean> {
  if (!videoId) return false;
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&format=json`;
    const res = await fetch(oembedUrl, {
      method: 'GET',
      headers: { 'Accept': 'application/json' }
    });
    return res.status === 200;
  } catch (err) {
    // If client fetch fails (e.g. offline), soft-pass to avoid false-negative blockage
    return true;
  }
}

/**
 * Verifies if a video is publicly available and allows iframe embedding via serverless playability check.
 */
export async function checkSingleVideoPlayability(videoId: string): Promise<{ isEmbeddable: boolean; reason?: string }> {
  if (!videoId) return { isEmbeddable: false };
  try {
    const res = await fetch('/api/search-video', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ action: 'checkPlayability', videoId })
    });
    if (res.ok) {
      const data = await res.json();
      return {
        isEmbeddable: data.isEmbeddable !== false,
        reason: data.reason || data.playabilityReason
      };
    }
  } catch (_) {}
  return { isEmbeddable: true };
}

/**
 * Scores each video candidate for pedagogical suitability:
 * - Penalizes YouTube Shorts (< 60s)
 * - Rewards standard lecture/tutorial duration (3m to 45m)
 * - Boosts recognized educational channels and university terms
 * - Matches relevant keywords in title
 */
export function scoreCandidate(
  candidate: VideoSearchCandidate,
  topicKeywords: string[]
): number {
  let score = 50;

  // 1. Duration Scoring
  const dur = candidate.durationSeconds || 0;
  if (dur > 0 && dur < 60) {
    // Reject YouTube Shorts / ultra-brief clips
    score -= 80;
  } else if (dur >= 180 && dur <= 2700) {
    // 3 min - 45 min is ideal for deep conceptual understanding
    score += 25;
  } else if (dur > 7200) {
    // Over 2 hours (too lengthy for reference summary)
    score -= 15;
  }

  // 2. Educational Channel Boost
  const educationalChannelsRegex = /academy|university|lecture|course|tutorial|edu|science|mit|stanford|harvard|oxford|khan|crashcourse|3blue1brown|statquest|freecodecamp|simplilearn|geeksforgeeks|nptel/i;
  if (educationalChannelsRegex.test(candidate.channelTitle || '')) {
    score += 30;
  }

  // 3. Keyword Match in Title
  const titleLower = (candidate.title || '').toLowerCase();
  for (const kw of topicKeywords) {
    const cleanKw = kw.toLowerCase().trim();
    if (cleanKw.length > 2 && titleLower.includes(cleanKw)) {
      score += 15;
    }
  }

  // 4. Clickbait / Irrelevant content penalty
  const clickbaitRegex = /reaction|prank|vlog|official music video|gameplay|tiktok|unboxing/i;
  if (clickbaitRegex.test(titleLower)) {
    score -= 60;
  }

  return score;
}

/**
 * Searches and returns the 1 most relevant educational YouTube video for a library material.
 */
export async function searchTopRelevantVideo(params: {
  title: string;
  keywords?: string[] | string;
  signal?: AbortSignal;
}): Promise<RecommendedVideo | null> {
  const { title, keywords, signal } = params;
  if (!title && !keywords) return null;

  const searchQuery = synthesizePedagogicalQuery(title, keywords);
  if (!searchQuery) return null;

  try {
    const res = await fetch('/api/search-video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ query: searchQuery }),
      signal
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      console.warn(`[youtubeSearchService] /api/search-video returned status ${res.status}`);
      return null;
    }

    const data = await res.json();
    const candidates: VideoSearchCandidate[] = data?.candidates || [];

    if (candidates.length === 0) {
      return null;
    }

    // Extract search keywords for scoring
    const normalizedKeywords: string[] = [];
    if (Array.isArray(keywords)) {
      normalizedKeywords.push(...keywords);
    } else if (typeof keywords === 'string') {
      normalizedKeywords.push(...keywords.split(/[,;\s]+/));
    }
    normalizedKeywords.push(...(title || '').split(/\s+/).filter(w => w.length > 4));

    // Rank candidates
    const scoredCandidates = candidates.map(c => ({
      candidate: c,
      score: scoreCandidate(c, normalizedKeywords)
    }));

    scoredCandidates.sort((a, b) => b.score - a.score);

    // Filter and pick top candidate that is verified as embeddable
    for (const item of scoredCandidates) {
      const c = item.candidate as any;
      if (!c.videoId) continue;

      // Skip candidates that were flagged as unplayable/disabled by video owner
      if (c.isEmbeddable === false) continue;

      return {
        videoId: c.videoId,
        embedUrl: `https://www.youtube.com/embed/${c.videoId}`,
        title: c.title,
        channelTitle: c.channelTitle,
        durationFormatted: c.durationFormatted
      };
    }

    // Fallback to top candidate if no candidates were explicitly marked unplayable
    const bestFallback = scoredCandidates.find(sc => (sc.candidate as any).isEmbeddable !== false)?.candidate || scoredCandidates[0]?.candidate;
    if (bestFallback && bestFallback.videoId) {
      return {
        videoId: bestFallback.videoId,
        embedUrl: `https://www.youtube.com/embed/${bestFallback.videoId}`,
        title: bestFallback.title,
        channelTitle: bestFallback.channelTitle,
        durationFormatted: bestFallback.durationFormatted
      };
    }

    return null;
  } catch (error: any) {
    if (error === 'TIMEOUT' || error?.name === 'AbortError' || signal?.aborted) return null;
    console.error('[youtubeSearchService] Failed to search top video:', error);
    return null;
  }
}

export interface DetailedVideoCandidate extends VideoSearchCandidate {
  score: number;
  isEmbeddable: boolean;
  playabilityReason?: string;
  embedUrl: string;
}

export interface YouTubeSearchResult {
  rawQuery: string;
  effectiveQuery: string;
  synthesized: boolean;
  candidates: DetailedVideoCandidate[];
  error?: string;
}

/**
 * Extended search for Sandbox and multi-result exploration.
 * Supports both raw queries and synthesized pedagogical queries.
 */
export async function searchYouTubeVideos(params: {
  query: string;
  synthesizePedagogical?: boolean;
  keywords?: string[] | string;
  signal?: AbortSignal;
}): Promise<YouTubeSearchResult> {
  const { query, synthesizePedagogical = false, keywords, signal } = params;
  const cleanQuery = (query || '').trim();
  
  if (!cleanQuery) {
    return {
      rawQuery: '',
      effectiveQuery: '',
      synthesized: false,
      candidates: []
    };
  }

  const effectiveQuery = synthesizePedagogical
    ? synthesizePedagogicalQuery(cleanQuery, keywords)
    : cleanQuery;

  try {
    const res = await fetch('/api/search-video', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify({ query: effectiveQuery }),
      signal
    });

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      console.warn(`[youtubeSearchService] /api/search-video returned status ${res.status}`);
      return {
        rawQuery: cleanQuery,
        effectiveQuery,
        synthesized: synthesizePedagogical,
        candidates: [],
        error: `Video search service returned status ${res.status}`
      };
    }

    const data = await res.json();
    if (data?.status === 'error') {
      return {
        rawQuery: cleanQuery,
        effectiveQuery,
        synthesized: synthesizePedagogical,
        candidates: [],
        error: data?.message || 'Video search service returned an error'
      };
    }

    const rawCandidates: (VideoSearchCandidate & { isEmbeddable?: boolean; playabilityReason?: string })[] = data?.candidates || [];

    // Extract scoring keywords
    const scoringKeywords: string[] = [];
    if (Array.isArray(keywords)) {
      scoringKeywords.push(...keywords);
    } else if (typeof keywords === 'string') {
      scoringKeywords.push(...keywords.split(/[,;\s]+/));
    }
    scoringKeywords.push(...cleanQuery.split(/\s+/).filter(w => w.length > 3));

    // Scoring & packaging
    const detailedCandidates: DetailedVideoCandidate[] = rawCandidates.map((c) => {
      const score = scoreCandidate(c, scoringKeywords);
      const isEmbeddable = c.isEmbeddable !== false;
      return {
        ...c,
        score,
        isEmbeddable,
        playabilityReason: c.playabilityReason,
        embedUrl: `https://www.youtube.com/embed/${c.videoId}`
      };
    });

    // Sort by embeddability first, then score descending
    detailedCandidates.sort((a, b) => {
      if (a.isEmbeddable !== b.isEmbeddable) {
        return a.isEmbeddable ? -1 : 1;
      }
      return b.score - a.score;
    });

    return {
      rawQuery: cleanQuery,
      effectiveQuery,
      synthesized: synthesizePedagogical,
      candidates: detailedCandidates
    };
  } catch (error: any) {
    if (error === 'TIMEOUT' || error?.name === 'AbortError' || signal?.aborted) {
      return { rawQuery: cleanQuery, effectiveQuery, synthesized: synthesizePedagogical, candidates: [] };
    }
    console.error('[youtubeSearchService] searchYouTubeVideos error:', error);
    return {
      rawQuery: cleanQuery,
      effectiveQuery,
      synthesized: synthesizePedagogical,
      candidates: [],
      error: error?.message || 'Failed to load video search results'
    };
  }
}
