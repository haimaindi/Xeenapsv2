import { callUniversalAi } from './universalAiService';
import { LANGUAGE_CONFIG_MAP } from './explanationInsightService';
import { showXeenapsToast } from '../utils/toastUtils';

export interface TranslateAbstractParams {
  originalAbstract: string;
  targetLanguageCode: string;
  provider?: string;
  signal?: AbortSignal;
}

const stripHtmlForCheck = (html: string): string => {
  return (html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim();
};

const cleanAndSanitizeTranslation = (raw: string): string => {
  if (!raw) return '';
  let cleaned = raw.trim();

  // Strip accidental markdown code fences
  cleaned = cleaned
    .replace(/^```(?:html|markdown|text)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  // Strip dangerous script/style tags or inline event handlers
  cleaned = cleaned
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/\son\w+=(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  return cleaned;
};

/**
 * Translates an abstract/brief summary strictly from its Original version into the target academic language.
 * Fallback Strategy:
 * 1. Try Groq first (with full multi-key roster rotation & model discovery).
 * 2. If all Groq keys in the roster fail or exhaust quota, cascade strictly to OpenRouter (with full multi-key roster rotation).
 * 3. If OpenRouter roster also fails/exhausts, show toast "Kuota harian abis" and throw error.
 */
export const translateAbstractText = async ({
  originalAbstract,
  targetLanguageCode,
  signal,
}: TranslateAbstractParams): Promise<string> => {
  const plainText = stripHtmlForCheck(originalAbstract);
  if (!plainText) {
    throw new Error('Original abstract is empty and cannot be translated.');
  }

  const langConfig = LANGUAGE_CONFIG_MAP[targetLanguageCode] || LANGUAGE_CONFIG_MAP.en;

  const systemInstruction = [
    'You are a rigorous academic scientific translator.',
    `Target Language: ${langConfig.name} (${langConfig.localName}).`,
    langConfig.instruction,
    'Rules:',
    '1. Translate accurately and faithfully from the provided Original text without inventing facts, omitting details, or adding commentary.',
    '2. Preserve basic HTML inline/paragraph tags (such as <p>, <br>, <b>, <strong>, <i>, <em>, <ul>, <li>) if present in the input.',
    '3. Return ONLY the translated abstract text itself—no intro remarks, no explanations, and no markdown code fences.',
  ].join('\n');

  const prompt = [
    `Translate the following Original Abstract / Brief Summary into ${langConfig.name} (${langConfig.localName}):`,
    '',
    originalAbstract,
  ].join('\n');

  let rawResponse = '';

  try {
    rawResponse = await callUniversalAi({
      provider: 'groq',
      allowedProviders: ['groq', 'openrouter'],
      strictOrder: true,
      prompt,
      systemInstruction,
      temperature: 0.2,
      signal,
    });
  } catch (err: any) {
    const isManualAbort =
      signal?.aborted && !String(signal.reason || '').toUpperCase().includes('TIMEOUT');
    if (isManualAbort) {
      throw err;
    }

    console.error('[AbstractTranslationService] Translation rosters exhausted or failed.', err);
    await showXeenapsToast('error', 'Daily quota exhausted. Please try again later.');
    throw new Error('Daily quota exhausted');
  }

  const result = cleanAndSanitizeTranslation(rawResponse);
  if (!stripHtmlForCheck(result)) {
    throw new Error('Translation service returned an empty response.');
  }

  return result;
};

