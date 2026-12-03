import { getSupabase } from '../libs/supabaseClient';
import { AppApiKeyItem, ScrapingAntUsageInfo, ScrapingAntScrapeResult } from '../types/types';
import { scanForIdentifiers } from './localExtractorService';

const LOCAL_STORAGE_CACHE_KEY = 'xeenaps_scrapingant_keys_cache';
const LOCAL_ACTIVE_KEY_ID = 'xeenaps_active_scrapingant_key_id';

/**
 * Clean readable plain text and extract metadata from raw HTML content
 */
export const cleanHtmlContent = (html: string): { title: string; text: string } => {
  if (!html) return { title: '', text: '' };

  let metaInfo = '';
  let extractedTitle = '';

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Extract title
    extractedTitle = doc.querySelector('title')?.textContent?.trim() || 
                     doc.querySelector('h1')?.textContent?.trim() || 
                     '';

    if (extractedTitle) {
      metaInfo += `WEBSITE_TITLE: ${extractedTitle}\n`;
    }

    // Extract academic and standard metadata tags
    const metaMappings = [
      { name: 'citation_doi', label: 'PRIMARY_DOI' },
      { name: 'dc.identifier', label: 'PRIMARY_DOI' },
      { name: 'prism.doi', label: 'PRIMARY_DOI' },
      { name: 'doi', label: 'PRIMARY_DOI' },
      { name: 'citation_title', label: 'WEBSITE_TITLE' },
      { name: 'citation_author', label: 'WEBSITE_AUTHOR' },
      { name: 'citation_publisher', label: 'WEBSITE_PUBLISHER' },
      { name: 'citation_journal_title', label: 'WEBSITE_JOURNAL' },
      { name: 'citation_publication_date', label: 'WEBSITE_PUB_DATE' },
      { name: 'citation_abstract', label: 'ABSTRACT' },
      { name: 'og:title', label: 'WEBSITE_TITLE' },
      { name: 'og:site_name', label: 'WEBSITE_PUBLISHER' },
      { property: 'og:title', label: 'WEBSITE_TITLE' },
      { property: 'og:site_name', label: 'WEBSITE_PUBLISHER' }
    ];

    metaMappings.forEach(map => {
      const sel = map.name ? `meta[name="${map.name}"]` : `meta[property="${map.property}"]`;
      const el = doc.querySelector(sel);
      const content = el?.getAttribute('content')?.trim();
      if (content && !metaInfo.includes(`${map.label}:`)) {
        metaInfo += `${map.label}: ${content}\n`;
        if (map.label === 'WEBSITE_TITLE' && !extractedTitle) {
          extractedTitle = content;
        }
      }
    });

    // Remove noise elements
    const elementsToRemove = doc.querySelectorAll('script, style, iframe, noscript, nav, footer, header, svg, form, aside, .advertisement, .ad, .cookie-banner, .popup');
    elementsToRemove.forEach(el => el.remove());

    // Prefer semantic content container if available
    const mainEl = doc.querySelector('article, main, [role="main"], #content, .content, .post-content, .entry-content') || doc.body;
    const rawText = mainEl ? (mainEl.textContent || '') : (doc.body ? (doc.body.textContent || '') : '');

    // Normalize spacing
    const bodyText = rawText
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n\s*\n+/g, '\n\n')
      .trim();

    const fullText = metaInfo ? `${metaInfo}\n\n${bodyText}` : bodyText;
    return { title: extractedTitle, text: fullText };
  } catch {
    // Regex fallback
    const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
    const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : '';

    const text = html
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n\s*\n\s*\n+/g, '\n\n')
      .trim();

    return { title, text };
  }
};

/**
 * Fetch all registered ScrapingAnt API keys from Supabase
 */
export const fetchScrapingAntKeys = async (userId: string = 'admin-01'): Promise<AppApiKeyItem[]> => {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('app_api_keys')
        .select('*')
        .eq('provider', 'scrapingant')
        .eq('created_by', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        const mapped: AppApiKeyItem[] = data.map((item: any) => ({
          id: item.id,
          provider: item.provider,
          key_value: item.key_value,
          label: item.label,
          is_active: item.is_active ?? true,
          notes: item.notes || '',
          quota_cache: item.quota_cache || undefined,
          created_at: item.created_at,
          updated_at: item.updated_at,
          created_by: item.created_by,
        }));

        try {
          localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(mapped));
        } catch (_) {}

        return mapped;
      }
    } catch (err) {
      console.warn('[ScrapingAntService] Error fetching keys from Supabase, fallback to cache:', err);
    }
  }

  // LocalStorage Fallback
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}

  return [];
};

/**
 * Save new or update existing ScrapingAnt API key in Supabase
 */
export const saveScrapingAntKey = async (
  keyData: {
    id?: string;
    key_value: string;
    label: string;
    notes?: string;
    is_active?: boolean;
  },
  userId: string = 'admin-01'
): Promise<{ success: boolean; error?: string; item?: AppApiKeyItem }> => {
  if (!keyData.key_value?.trim() || !keyData.label?.trim()) {
    return { success: false, error: 'API Key dan Label wajib diisi' };
  }

  const cleanKey = keyData.key_value.trim();
  const cleanLabel = keyData.label.trim();
  const supabase = getSupabase();

  if (supabase) {
    try {
      const payload: any = {
        provider: 'scrapingant',
        key_value: cleanKey,
        label: cleanLabel,
        notes: keyData.notes?.trim() || '',
        is_active: keyData.is_active ?? true,
        updated_at: new Date().toISOString(),
        updated_by: userId,
        updated_timezone: 'Asia/Jakarta',
      };

      if (keyData.id) {
        payload.id = keyData.id;
      } else {
        payload.created_at = new Date().toISOString();
        payload.created_by = userId;
        payload.created_timezone = 'Asia/Jakarta';
      }

      const { data, error } = await supabase
        .from('app_api_keys')
        .upsert(payload)
        .select()
        .single();

      if (error) {
        console.error('[ScrapingAntService] Upsert error:', error);
        return { success: false, error: error.message };
      }

      return { success: true, item: data };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Gagal menyimpan kunci ke Supabase' };
    }
  }

  // LocalStorage Mock/Fallback Save
  const fallbackItem: AppApiKeyItem = {
    id: keyData.id || crypto.randomUUID(),
    provider: 'scrapingant',
    key_value: cleanKey,
    label: cleanLabel,
    notes: keyData.notes || '',
    is_active: keyData.is_active ?? true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: userId,
  };

  try {
    const existing = await fetchScrapingAntKeys(userId);
    const updated = existing.filter(k => k.id !== fallbackItem.id);
    updated.unshift(fallbackItem);
    localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(updated));
    return { success: true, item: fallbackItem };
  } catch (e: any) {
    return { success: false, error: e?.message || 'Gagal menyimpan ke cache lokal' };
  }
};

/**
 * Delete a ScrapingAnt API key from Supabase
 */
export const deleteScrapingAntKey = async (id: string, userId: string = 'admin-01'): Promise<boolean> => {
  const supabase = getSupabase();
  if (supabase) {
    try {
      const { error } = await supabase
        .from('app_api_keys')
        .delete()
        .eq('id', id)
        .eq('created_by', userId);

      if (!error) {
        // Also clean local cache
        const existing = await fetchScrapingAntKeys(userId);
        const filtered = existing.filter(k => k.id !== id);
        localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(filtered));
        return true;
      }
    } catch (e) {
      console.warn('[ScrapingAntService] Supabase delete error:', e);
    }
  }

  // Local storage cleanup
  try {
    const existing = await fetchScrapingAntKeys(userId);
    const filtered = existing.filter(k => k.id !== id);
    localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(filtered));
    return true;
  } catch {
    return false;
  }
};

/**
 * Set active ScrapingAnt key (deactivates other keys if needed)
 */
export const setActiveScrapingAntKey = async (id: string, userId: string = 'admin-01'): Promise<boolean> => {
  const supabase = getSupabase();
  try {
    localStorage.setItem(LOCAL_ACTIVE_KEY_ID, id);

    if (supabase) {
      // Set all keys for this provider to inactive first, then activate the target
      await supabase
        .from('app_api_keys')
        .update({ is_active: false })
        .eq('provider', 'scrapingant')
        .eq('created_by', userId);

      await supabase
        .from('app_api_keys')
        .update({ is_active: true })
        .eq('id', id)
        .eq('created_by', userId);
    }

    return true;
  } catch (e) {
    console.warn('[ScrapingAntService] Set active key error:', e);
    return false;
  }
};

/**
 * Get active ScrapingAnt API Key string
 */
export const getActiveScrapingAntKey = async (userId: string = 'admin-01'): Promise<{ key: string; id: string; label: string } | null> => {
  const keys = await fetchScrapingAntKeys(userId);
  if (!keys || keys.length === 0) return null;

  const savedActiveId = localStorage.getItem(LOCAL_ACTIVE_KEY_ID);
  if (savedActiveId) {
    const found = keys.find(k => k.id === savedActiveId);
    if (found && found.key_value) {
      return { key: found.key_value, id: found.id, label: found.label };
    }
  }

  const activeKey = keys.find(k => k.is_active);
  if (activeKey && activeKey.key_value) {
    return { key: activeKey.key_value, id: activeKey.id, label: activeKey.label };
  }

  // Fallback to first available key
  const first = keys[0];
  return { key: first.key_value, id: first.id, label: first.label };
};

/**
 * Check ScrapingAnt API credits usage and subscription details
 * Endpoint: https://api.scrapingant.com/v2/usage
 */
export const checkScrapingAntUsage = async (apiKey: string): Promise<ScrapingAntUsageInfo> => {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('API Key ScrapingAnt belum disediakan');
  }

  const cleanKey = apiKey.trim();
  const url = `https://api.scrapingant.com/v2/usage?x-api-key=${encodeURIComponent(cleanKey)}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'Accept': 'application/json',
      'x-api-key': cleanKey,
    }
  });

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      throw new Error('Kredensial ScrapingAnt tidak valid (Unauthorized 401). Periksa kembali API Key Anda.');
    }
    throw new Error(`Gagal memeriksa kuota ScrapingAnt (HTTP ${response.status} ${response.statusText})`);
  }

  const data = await response.json();
  const planTotal = Number(data.plan_total_credits || data.total_credits || 0);
  const remained = Number(data.remained_credits || data.remaining_credits || 0);
  const used = Math.max(0, planTotal - remained);
  const percentage = planTotal > 0 ? Math.round((used / planTotal) * 100) : 0;

  return {
    plan_name: data.plan_name || 'Free Tier',
    start_date: data.start_date,
    end_date: data.end_date,
    plan_total_credits: planTotal,
    remained_credits: remained,
    used_credits: used,
    percentage,
  };
};

/**
 * Default safe JavaScript snippet to auto-click cookie consent and disclaimer modals
 */
const DEFAULT_AUTO_CONSENT_JS = `
try {
  var selectors = [
    '#accept', '#accept-all', '#onetrust-accept-btn-handler',
    'button[id*="cookie"]', 'button[class*="cookie"]', 'button[id*="consent"]',
    'button[class*="consent"]', '.btn-agree', '.accept-all', '#didomi-notice-agree-button',
    'button[aria-label*="Accept"]', 'button[title*="Accept"]', '.cc-allow', '.cc-dismiss'
  ];
  for (var i = 0; i < selectors.length; i++) {
    var el = document.querySelector(selectors[i]);
    if (el && typeof el.click === 'function') {
      el.click();
      break;
    }
  }
} catch(e) {}
`;

/**
 * Helper to Base64 encode JavaScript snippet safely in browser / node
 */
const encodeJsSnippet = (jsCode: string): string => {
  try {
    return btoa(unescape(encodeURIComponent(jsCode.trim())));
  } catch {
    return btoa(jsCode.trim());
  }
};

/**
 * Helper to resolve academic metadata from NCBI/OpenAlex/CrossRef when scraper is blocked or gated
 */
const resolveAcademicScrapeFallback = async (
  cleanUrl: string,
  startTime: number
): Promise<ScrapingAntScrapeResult | null> => {
  try {
    const pmcMatch = cleanUrl.match(/PMC(\d+)/i) || cleanUrl.match(/pmc\.ncbi\.nlm\.nih\.gov\/articles\/(\d+)/i);
    const doiMatch = cleanUrl.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/i);
    const pmidMatch = cleanUrl.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i) || cleanUrl.match(/\/pmid\/(\d+)/i);

    // 1. PMC (PubMed Central) Resolver
    if (pmcMatch) {
      const pmcNumericId = pmcMatch[1];
      const pmcId = `PMC${pmcNumericId}`;
      const ncbiUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pmc&id=${pmcNumericId}&retmode=json`;
      const res = await fetch(ncbiUrl);
      if (res.ok) {
        const data: any = await res.json();
        const item = data?.result?.[pmcNumericId];
        if (item) {
          const title = (item.title || '').replace(/\.$/, '');
          const authors = (item.authors || []).map((a: any) => a.name).join(', ');
          const journal = item.fulljournalname || item.source || '';
          const pubdate = item.pubdate || '';
          let doi = '';
          const articleIds = item.articleids || [];
          const doiObj = articleIds.find((idObj: any) => idObj.idtype === 'doi');
          if (doiObj) doi = doiObj.value;

          let abstract = '';
          if (doi) {
            try {
              const oaRes = await fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, {
                headers: { 'User-Agent': 'mailto:admin@xeenaps.app' }
              });
              if (oaRes.ok) {
                const oaItem: any = await oaRes.json();
                if (oaItem.abstract_inverted_index) {
                  const words: { word: string; pos: number }[] = [];
                  Object.entries(oaItem.abstract_inverted_index).forEach(([word, positions]: [string, any]) => {
                    positions.forEach((pos: number) => words.push({ word, pos }));
                  });
                  words.sort((a, b) => a.pos - b.pos);
                  abstract = words.map(w => w.word).join(' ');
                }
              }
            } catch (_) {}
          }

          let formatted = `WEBSITE_TITLE: ${title}\nPRIMARY_PMC: ${pmcId}\n`;
          if (doi) formatted += `PRIMARY_DOI: ${doi}\n`;
          if (authors) formatted += `WEBSITE_AUTHOR: ${authors}\n`;
          if (journal) formatted += `WEBSITE_PUBLISHER: ${journal}\n`;
          if (pubdate) formatted += `WEBSITE_PUB_DATE: ${pubdate}\n`;
          if (abstract) formatted += `\nABSTRACT:\n${abstract}`;

          return {
            status: 'success',
            html: formatted,
            text: formatted,
            extractedText: formatted,
            creditsCost: 0,
            latencyMs: Date.now() - startTime,
            pageTitle: title,
            detectedIdentifiers: { pmid: pmcId, doi: doi || undefined },
            wordCount: formatted.split(/\s+/).filter(Boolean).length
          };
        }
      }
    }

    // 2. DOI Resolver
    if (doiMatch) {
      const doi = doiMatch[0].replace(/#.*$/, '').replace(/\?.*$/, '').replace(/&.*$/, '');
      const openAlexRes = await fetch(`https://api.openalex.org/works/https://doi.org/${encodeURIComponent(doi)}`, {
        headers: { 'User-Agent': 'mailto:admin@xeenaps.app' }
      });
      if (openAlexRes.ok) {
        const item: any = await openAlexRes.json();
        const title = item.title || '';
        const authors = (item.authorships || []).map((a: any) => a.author?.display_name).filter(Boolean).join(', ');
        const journal = item.primary_location?.source?.display_name || item.host_venue?.display_name || '';
        const year = item.publication_year ? String(item.publication_year) : '';
        let abstract = '';
        if (item.abstract_inverted_index) {
          const words: { word: string; pos: number }[] = [];
          Object.entries(item.abstract_inverted_index).forEach(([word, positions]: [string, any]) => {
            positions.forEach((pos: number) => words.push({ word, pos }));
          });
          words.sort((a, b) => a.pos - b.pos);
          abstract = words.map(w => w.word).join(' ');
        }
        let formatted = `WEBSITE_TITLE: ${title}\nPRIMARY_DOI: ${doi}\n`;
        if (authors) formatted += `WEBSITE_AUTHOR: ${authors}\n`;
        if (journal) formatted += `WEBSITE_PUBLISHER: ${journal}\n`;
        if (year) formatted += `WEBSITE_PUB_DATE: ${year}\n`;
        if (abstract) formatted += `\nABSTRACT:\n${abstract}`;

        return {
          status: 'success',
          html: formatted,
          text: formatted,
          extractedText: formatted,
          creditsCost: 0,
          latencyMs: Date.now() - startTime,
          pageTitle: title,
          detectedIdentifiers: { doi },
          wordCount: formatted.split(/\s+/).filter(Boolean).length
        };
      }
    }

    // 3. PMID Resolver
    if (pmidMatch) {
      const pmid = pmidMatch[1];
      const ncbiRes = await fetch(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`);
      if (ncbiRes.ok) {
        const data: any = await ncbiRes.json();
        const item = data?.result?.[pmid];
        if (item) {
          const title = (item.title || '').replace(/\.$/, '');
          const authors = (item.authors || []).map((a: any) => a.name).join(', ');
          const journal = item.fulljournalname || item.source || '';
          const pubdate = item.pubdate || '';
          let doi = '';
          const articleIds = item.articleids || [];
          const doiObj = articleIds.find((idObj: any) => idObj.idtype === 'doi');
          if (doiObj) doi = doiObj.value;

          let formatted = `WEBSITE_TITLE: ${title}\nPRIMARY_PMID: ${pmid}\n`;
          if (doi) formatted += `PRIMARY_DOI: ${doi}\n`;
          if (authors) formatted += `WEBSITE_AUTHOR: ${authors}\n`;
          if (journal) formatted += `WEBSITE_PUBLISHER: ${journal}\n`;
          if (pubdate) formatted += `WEBSITE_PUB_DATE: ${pubdate}\n`;

          return {
            status: 'success',
            html: formatted,
            text: formatted,
            extractedText: formatted,
            creditsCost: 0,
            latencyMs: Date.now() - startTime,
            pageTitle: title,
            detectedIdentifiers: { pmid, doi: doi || undefined },
            wordCount: formatted.split(/\s+/).filter(Boolean).length
          };
        }
      }
    }
  } catch (err) {
    console.warn('[resolveAcademicScrapeFallback] Warning:', err);
  }
  return null;
};
export const scrapeWithScrapingAnt = async (
  targetUrl: string,
  options?: {
    apiKey?: string;
    browser?: boolean;
    proxyType?: 'datacenter' | 'residential';
    proxyCountry?: string;
    timeout?: number;
    waitForSelector?: string;
    jsSnippet?: string;
    cookies?: string;
    signal?: AbortSignal;
  }
): Promise<ScrapingAntScrapeResult> => {
  if (!targetUrl || !targetUrl.trim()) {
    return {
      status: 'error',
      text: '',
      extractedText: '',
      message: 'URL target tidak boleh kosong.'
    };
  }

  let apiKey = options?.apiKey?.trim();
  if (!apiKey) {
    const active = await getActiveScrapingAntKey();
    if (!active || !active.key) {
      return {
        status: 'error',
        text: '',
        extractedText: '',
        message: 'Kunci API ScrapingAnt belum dikonfigurasi. Silakan tambahkan API Key di menu Pengaturan terlebih dahulu.'
      };
    }
    apiKey = active.key;
  }

  const cleanUrl = targetUrl.trim();
  const browser = options?.browser ?? false;
  const proxyType = options?.proxyType || 'residential';
  const timeoutSec = options?.timeout || 35;

  const startTime = Date.now();

  try {
    const queryParams = new URLSearchParams({
      url: cleanUrl,
      'x-api-key': apiKey,
      browser: browser ? 'true' : 'false',
      proxy_type: proxyType,
      timeout: String(timeoutSec),
    });

    if (browser) {
      queryParams.append('return_page_source', 'true');

      // Auto-click consent / verification snippet
      const rawSnippet = options?.jsSnippet || DEFAULT_AUTO_CONSENT_JS;
      if (rawSnippet) {
        queryParams.append('js_snippet', encodeJsSnippet(rawSnippet));
      }

      // Wait for selector if specified or default body ready
      if (options?.waitForSelector) {
        queryParams.append('wait_for_selector', options.waitForSelector);
      }
    }

    // Auto-preset for NCBI / PubMed cookie gate
    let effectiveCookies = options?.cookies || '';
    if (cleanUrl.includes('ncbi.nlm.nih.gov') || cleanUrl.includes('pubmed')) {
      effectiveCookies = effectiveCookies 
        ? `${effectiveCookies};ncbi_app=pmc;ncbi_sid=1` 
        : 'ncbi_app=pmc;ncbi_sid=1';
    }

    if (effectiveCookies) {
      queryParams.append('cookies', effectiveCookies);
    }

    if (options?.proxyCountry) {
      queryParams.append('proxy_country', options.proxyCountry);
    }

    const endpoint = `https://api.scrapingant.com/v2/general?${queryParams.toString()}`;

    const response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,text/plain,*/*',
      },
      signal: options?.signal,
    });

    const latencyMs = Date.now() - startTime;
    const creditsCostHeader = response.headers.get('ant-credits-cost');
    const creditsCost = creditsCostHeader ? Number(creditsCostHeader) : (browser ? 10 : 1);

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      
      // AUTO SELF-HEALING: If HTTP 423 (Akamai/Target Bot Barrier) and we used datacenter proxy, auto-retry with residential proxy
      if (response.status === 423 && proxyType === 'datacenter' && !options?.signal?.aborted) {
        console.warn('[ScrapingAntService] Target site detected datacenter browser (423). Auto-retrying with residential proxy...');
        return scrapeWithScrapingAnt(cleanUrl, {
          ...options,
          proxyType: 'residential',
          proxyCountry: options?.proxyCountry || 'us',
        });
      }

      // If blocked or error, attempt academic fallback
      const academicRes = await resolveAcademicScrapeFallback(cleanUrl, startTime);
      if (academicRes) {
        return academicRes;
      }

      if (response.status === 401 || response.status === 403) {
        throw new Error('API Key ScrapingAnt tidak valid atau kuota kredit telah habis.');
      }
      if (response.status === 422) {
        throw new Error('Target URL tidak valid atau tidak dapat diakses oleh ScrapingAnt.');
      }
      throw new Error(`ScrapingAnt mengembalikan error (HTTP ${response.status}): ${errText || response.statusText}`);
    }

    const rawHtml = await response.text();
    const { title, text: extractedText } = cleanHtmlContent(rawHtml);

    // Detect PMC / NCBI / Cloudflare Cookie Gate Screen
    const isCookieGate = 
      extractedText.includes("Cookies must be enabled") ||
      extractedText.includes("Enable cookies for") ||
      extractedText.includes("cookies are disabled") ||
      (extractedText.length < 500 && (extractedText.includes("bot detection") || extractedText.includes("access denied")));

    if (isCookieGate) {
      const academicRes = await resolveAcademicScrapeFallback(cleanUrl, startTime);
      if (academicRes) {
        return academicRes;
      }
    }

    const identifiers = scanForIdentifiers(extractedText);
    const wordCount = extractedText.trim().split(/\s+/).filter(Boolean).length;

    return {
      status: 'success',
      html: rawHtml,
      text: extractedText,
      extractedText,
      creditsCost,
      latencyMs,
      pageTitle: title,
      detectedIdentifiers: {
        doi: identifiers.doi,
        isbn: identifiers.isbn,
        issn: identifiers.issn,
        pmid: identifiers.pmid,
        arxivId: identifiers.arxivId,
      },
      wordCount,
    };
  } catch (err: any) {
    if (options?.signal?.aborted) {
      return {
        status: 'error',
        text: '',
        extractedText: '',
        message: 'Proses scraping dibatalkan.'
      };
    }

    console.error('[ScrapingAntService] Scrape error:', err);
    return {
      status: 'error',
      text: '',
      extractedText: '',
      latencyMs: Date.now() - startTime,
      message: err.message || 'Gagal melakukan scraping dengan ScrapingAnt.'
    };
  }
};
