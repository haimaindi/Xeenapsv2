/**
 * Sanitizes technical AI errors for user-facing toasts and dialogs
 * so internal AI platform/provider names and raw proxy traces are never exposed.
 */
export const formatUserSafeAiError = (
  rawError: unknown,
  fallbackMessage: string = 'Unable to complete this request. Please try again.'
): string => {
  const rawMsg =
    typeof rawError === 'string'
      ? rawError
      : (rawError as any)?.message
      ? String((rawError as any).message)
      : '';

  const trimmed = rawMsg.trim();
  if (!trimmed) return fallbackMessage;

  const lower = trimmed.toLowerCase();

  if (
    trimmed === 'Daily translation quota exhausted' ||
    trimmed === 'Kuota harian abis' ||
    lower.includes('daily quota') ||
    lower.includes('daily translation quota')
  ) {
    return 'Daily quota exhausted. Please try again later.';
  }

  if (
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests') ||
    lower.includes('quota') ||
    lower.includes('resource_exhausted') ||
    lower.includes('status 429') ||
    lower.includes('status 402')
  ) {
    return 'Service capacity limit reached temporarily. Please wait a moment and try again.';
  }

  if (
    lower.includes('tidak ada kunci api aktif') ||
    lower.includes('no active api key') ||
    lower.includes('api_key_invalid') ||
    lower.includes('invalid api key')
  ) {
    return 'No active API key is configured. Please check Settings.';
  }

  if (
    lower.includes('proxy_html_response') ||
    lower.includes('returned html instead of json') ||
    lower.includes('proxy_generation_disabled') ||
    lower.includes('generatecontent is not supported')
  ) {
    return 'Server connection experienced a temporary interruption. Please try again shortly.';
  }

  if (lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable') || lower.includes('overloaded')) {
    return 'The AI service is currently experiencing high demand. Please try again in a moment.';
  }

  if (lower.includes('timeout') || lower.includes('timed out') || lower.includes('504')) {
    return 'Processing timed out. Please try again.';
  }

  if (lower.includes('failed to parse ai json')) {
    return 'The generated response format was incomplete. Please try again.';
  }

  // Strip provider prefixes and mask any internal provider platform names or upstream URLs
  let sanitized = trimmed
    .replace(/\[(?:GEMINI|GROQ|GROQSMART|OPENROUTER|GLM|ZAI|ZHIPU|CEREBRAS)\]\s*:\s*/gi, '')
    .replace(/\b(?:Gemini|GroqSmart|Groq|OpenRouter|Open Router|Z\.AI|Zhipu|Cerebras|GLM)\s*(?:Server\s*Error|Server\s*Proxy|request|endpoint)?\s*(?:\(\d+\))?\s*:?\s*/gi, '')
    .replace(/https?:\/\/[^\s)]+/gi, 'server')
    .replace(/\s*\|\s*/g, ' — ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!sanitized || sanitized.length < 4) {
    return fallbackMessage;
  }

  return sanitized;
};
