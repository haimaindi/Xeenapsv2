import { AudioScriptTurn, LibraryItem } from '../types/types';
import { fetchLibraryFileText } from './unifiedStorageService';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { buildLibraryMetadataContextBlock } from '../utils/documentAiContextUtils';
import { buildSmartSourceExcerpt } from './explanationInsightService';

export type AudioSingleStyleOption =
  | 'Solo Briefing'
  | 'Academic Lecture'
  | 'Storytelling Narrative'
  | 'Deep Dive Analysis'
  | 'Exam & Thesis Prep';

export type AudioDuoStyleOption =
  | 'Casual Chat'
  | 'Research Gossip'
  | 'Critical Debate'
  | 'Curious Inquiry'
  | 'Case Study Brainstorm';

export type AudioStyleOption = AudioSingleStyleOption | AudioDuoStyleOption;

export const AUDIO_SPEAKER_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 1, label: '1 Speaker (Monologue)' },
  { value: 2, label: '2 Speakers (Dialogue)' },
];

export const AUDIO_LANGUAGE_OPTIONS: string[] = [
  'Indonesian',
  'English',
  'Japanese',
  'French',
  'German',
  'Spanish',
  'Arabic',
];

export const AUDIO_SINGLE_STYLE_OPTIONS: AudioSingleStyleOption[] = [
  'Solo Briefing',
  'Academic Lecture',
  'Storytelling Narrative',
  'Deep Dive Analysis',
  'Exam & Thesis Prep',
];

export const AUDIO_DUO_STYLE_OPTIONS: AudioDuoStyleOption[] = [
  'Casual Chat',
  'Research Gossip',
  'Critical Debate',
  'Curious Inquiry',
  'Case Study Brainstorm',
];

export const AUDIO_STYLE_OPTIONS: AudioStyleOption[] = [
  ...AUDIO_DUO_STYLE_OPTIONS,
  ...AUDIO_SINGLE_STYLE_OPTIONS,
];

export const getAudioStyleOptions = (speakerCount: number): AudioStyleOption[] =>
  Number(speakerCount) <= 1 ? AUDIO_SINGLE_STYLE_OPTIONS : AUDIO_DUO_STYLE_OPTIONS;

export const getDefaultAudioStyle = (speakerCount: number): AudioStyleOption =>
  Number(speakerCount) <= 1 ? AUDIO_SINGLE_STYLE_OPTIONS[0] : AUDIO_DUO_STYLE_OPTIONS[0];

export const normalizeAudioStyleForSpeakerCount = (
  currentStyle: string | undefined,
  speakerCount: number
): AudioStyleOption => {
  const validOptions = getAudioStyleOptions(speakerCount);
  if (currentStyle && validOptions.includes(currentStyle as AudioStyleOption)) {
    return currentStyle as AudioStyleOption;
  }
  return getDefaultAudioStyle(speakerCount);
};

const GEMINI_VOICE_ROSTER = ['Kore', 'Puck'] as const;

const getSpeakerProfiles = (
  count: number
): Array<{ name: string; role: string; voiceName: string }> => {
  if (count <= 1) {
    return [
      {
        name: 'Speaker 1',
        role: 'Lucid, charismatic solo presenter guiding the listener smoothly through the material.',
        voiceName: GEMINI_VOICE_ROSTER[0],
      },
    ];
  }
  return [
    {
      name: 'Speaker 1',
      role: 'Equal peer co-presenter who brings sharp observations, relatable reactions, lively pacing, and vivid analogies.',
      voiceName: GEMINI_VOICE_ROSTER[0],
    },
    {
      name: 'Speaker 2',
      role: 'Equal peer co-presenter who adds complementary perspectives, witty or insightful follow-ups, nuances, and concrete evidence.',
      voiceName: GEMINI_VOICE_ROSTER[1],
    },
  ];
};

const describeStyleRule = (style: AudioStyleOption, speakerCount: number): string => {
  const isSingle = speakerCount <= 1;
  if (isSingle) {
    switch (style) {
      case 'Academic Lecture':
        return 'Authoritative yet captivating scholarly monologue by Speaker 1: progress cleanly from core research puzzle to theoretical grounding, methodology, empirical evidence, and broader significance.';
      case 'Storytelling Narrative':
        return 'Vivid narrative storytelling by Speaker 1: weave the central research tension, discovery journey, surprising turning points, and real-world human impact into a gripping spoken story.';
      case 'Deep Dive Analysis':
        return 'Investigative analytical breakdown by Speaker 1: peel back hidden mechanisms beneath surface conclusions, dissect counterintuitive data patterns, and explain nuances clearly.';
      case 'Exam & Thesis Prep':
        return 'High-retention study review by Speaker 1: spotlight core definitions, key frameworks, empirical benchmarks, methodological caveats, and likely thesis defense or exam traps.';
      case 'Solo Briefing':
      default:
        return 'High-signal NotebookLM-style solo briefing by Speaker 1: crisp rhythm, zero filler, immediate hook, clear analogies, and memorable practical takeaways.';
    }
  }

  switch (style) {
    case 'Research Gossip':
      return 'Animated, playful "intellectual tea-spilling" peer chatter between Speaker 1 and Speaker 2: candid reactions ("Seriusan datanya begitu?!", "Wait—look at the twist they found..."), unpacking surprising findings, academic drama, counterintuitive outliers, and hidden caveats like two sharp friends gossiping excitedly over coffee while staying 100% faithful to the paper facts.';
    case 'Critical Debate':
      return 'Spirited yet constructive peer debate between Speaker 1 and Speaker 2: Speaker 1 champions the core thesis and breakthrough evidence while Speaker 2 stress-tests assumptions, edge cases, sample biases, and alternative interpretations until they reach a sharp balanced synthesis.';
    case 'Curious Inquiry':
      return 'Dynamic peer discovery dialogue between Speaker 1 and Speaker 2: both peers bounce genuine "wait, why did that happen?", "what if...", and "let us check the numbers" questions back and forth, building intuition together collaboratively without any rigid host-versus-expert hierarchy.';
    case 'Case Study Brainstorm':
      return 'Energetic two-practitioner workshop between Speaker 1 and Speaker 2: constantly translate abstract findings and metrics into concrete real-world workflows, "imagine applying this in practice..." scenarios, trade-offs, and actionable playbooks.';
    case 'Casual Chat':
    default:
      return 'Relaxed, witty two-friend coffee conversation between Speaker 1 and Speaker 2: warm everyday analogies, spontaneous short reactions, effortless turn-taking, and equal intellectual chemistry.';
  }
};

export interface AudioSourceComplexityAnalysis {
  bodyWordCount: number;
  estimatedSingleWordsMin: number;
  estimatedSingleWordsMax: number;
  tier: 'compact' | 'concise' | 'standard' | 'extended' | 'series-candidate';
  needsSeriesPlanning: boolean;
}

export interface AudioSeriesEpisodePlan {
  partNumber: number;
  title: string;
  focusSummary: string;
  targetMinWords: number;
  targetMaxWords: number;
}

export interface AudioSeriesPlan {
  requiresSeries: boolean;
  reason: string;
  estimatedTotalMinutes: string;
  episodes: AudioSeriesEpisodePlan[];
}

export interface GeneratedAudioScript {
  title: string;
  turns: AudioScriptTurn[];
}

const stripTrailingReferencesForWordCount = (rawText: string): string => {
  const clean = String(rawText || '').trim();
  if (!clean) return '';
  const refMarker = clean.search(/\n\s*(?:references|bibliography|daftar pustaka|works cited)\s*\n/i);
  if (refMarker > clean.length * 0.45) {
    return clean.slice(0, refMarker).trim();
  }
  return clean;
};

export const fetchPreparedSourceForAudio = async (
  item: LibraryItem,
  signal?: AbortSignal
): Promise<string> => {
  if (!item.extractedJsonId) return '';
  const fetched = await fetchLibraryFileText(
    item.extractedJsonId,
    item.storageNodeUrl,
    signal
  ).catch(() => ({ fullText: '', content: '' }));
  return typeof fetched === 'string'
    ? fetched
    : String(fetched?.fullText || fetched?.content || '');
};

export const analyzeAudioSourceComplexity = (
  sourceText: string,
  item: LibraryItem,
  customInstructions?: string
): AudioSourceComplexityAnalysis => {
  const effectiveBody = stripTrailingReferencesForWordCount(
    sourceText?.trim() || `${item.abstract || ''} ${item.summary || ''} ${item.mainInfo || ''}`
  );
  const bodyWordCount = effectiveBody.split(/\s+/).filter(Boolean).length;
  const instructions = (customInstructions || '').trim();
  const asksExhaustive =
    /(?:comprehensive|exhaustive|complete|every\s+chapter|every\s+section|all\s+details|deep\s+series|seluruh\s+bab|secara\s+lengkap|semua\s+bagian|mendalam\s+semua|rinci\s+semuanya)/i.test(
      instructions
    );

  if (bodyWordCount < 450) {
    return {
      bodyWordCount,
      estimatedSingleWordsMin: 220,
      estimatedSingleWordsMax: 340,
      tier: 'compact',
      needsSeriesPlanning: false,
    };
  }

  if (bodyWordCount < 1400) {
    return {
      bodyWordCount,
      estimatedSingleWordsMin: 330,
      estimatedSingleWordsMax: 470,
      tier: 'concise',
      needsSeriesPlanning: false,
    };
  }

  if (bodyWordCount < 4200 && !asksExhaustive) {
    return {
      bodyWordCount,
      estimatedSingleWordsMin: 460,
      estimatedSingleWordsMax: 640,
      tier: 'standard',
      needsSeriesPlanning: false,
    };
  }

  if (bodyWordCount < 6200 && !(asksExhaustive && bodyWordCount >= 3000)) {
    return {
      bodyWordCount,
      estimatedSingleWordsMin: 580,
      estimatedSingleWordsMax: 760,
      tier: 'extended',
      needsSeriesPlanning: false,
    };
  }

  return {
    bodyWordCount,
    estimatedSingleWordsMin: 580,
    estimatedSingleWordsMax: 760,
    tier: 'series-candidate',
    needsSeriesPlanning: true,
  };
};

export const planAudioSeriesForItem = async (params: {
  item: LibraryItem;
  sourceText: string;
  complexity: AudioSourceComplexityAnalysis;
  speakerCount: number;
  language: string;
  style: AudioStyleOption;
  customInstructions?: string;
  signal?: AbortSignal;
}): Promise<AudioSeriesPlan> => {
  const { item, sourceText, complexity, speakerCount, language, style, customInstructions, signal } =
    params;

  if (!complexity.needsSeriesPlanning) {
    return {
      requiresSeries: false,
      reason: 'Material fits cleanly within a single audio episode.',
      estimatedTotalMinutes: '3–5 min',
      episodes: [
        {
          partNumber: 1,
          title: item.title || 'Audio Briefing',
          focusSummary: 'Complete overview of core findings and implications',
          targetMinWords: complexity.estimatedSingleWordsMin,
          targetMaxWords: complexity.estimatedSingleWordsMax,
        },
      ],
    };
  }

  const metadataContext = buildLibraryMetadataContextBlock(item);
  const fullDocumentPayload = sourceText?.trim()
    ? `DOCUMENT METADATA:\n${metadataContext}\n\nFULL EXTRACTED DOCUMENT CONTENT (~${complexity.bodyWordCount} words):\n${sourceText.trim()}`
    : `DOCUMENT METADATA:\n${metadataContext}`;

  const systemInstruction = [
    `You are a senior audio curriculum & podcast producer.`,
    `Evaluate whether the provided document (~${complexity.bodyWordCount} words) is complex/dense enough that forcing it into ONE single ~5-minute TTS audio would sacrifice crucial depth, OR if splitting it into a sequential 2-to-4 episode series produces a far better listener experience.`,
    `CRITICAL TTS ENGINEERING LIMIT:`,
    `- One TTS synthesis call safely holds ~450 to 700 spoken words (~3 to 4.5 minutes).`,
    `- Therefore: if faithful coverage needs <= 720 spoken words, set "requiresSeries": false.`,
    `- If faithful coverage truly spans multiple dense chapters, distinct experiments, or rich theoretical+empirical sections requiring > 850 spoken words, set "requiresSeries": true and design 2 to 4 logically sequenced episodes (NOT exceeding 4 parts).`,
    `- Episode titles and focus summaries MUST be written in ${language} and tailored to ${speakerCount}-speaker "${style}" style.`,
    customInstructions ? `- Respect user request: "${customInstructions}"` : '',
    `Return ONLY raw JSON:`,
    `{"requiresSeries":true,"reason":"Concise 1-sentence reason","estimatedTotalMinutes":"8-11 min","episodes":[{"partNumber":1,"title":"Episode title","focusSummary":"What Part 1 covers","targetWords":520}]}`,
  ]
    .filter(Boolean)
    .join('\n');

  const promptBuilder = (providerKey: string): string =>
    buildSmartSourceExcerpt(fullDocumentPayload, providerKey);

  try {
    const raw = await callUniversalAi({
      provider: 'gemini',
      allowedProviders: ['gemini'],
      strictOrder: true,
      prompt: promptBuilder('gemini'),
      promptBuilder,
      systemInstruction,
      jsonMode: true,
      temperature: 0.25,
      maxTokens: 2048,
      signal,
    });

    const parsed = parseAiJsonSafe(raw);
    const rawEpisodes = Array.isArray(parsed?.episodes) ? parsed.episodes : [];
    const normalizedEpisodes: AudioSeriesEpisodePlan[] = rawEpisodes
      .slice(0, 4)
      .map((ep: any, idx: number) => {
        const w = Math.max(420, Math.min(680, Number(ep?.targetWords) || 540));
        return {
          partNumber: idx + 1,
          title: String(ep?.title || `Part ${idx + 1}`).trim(),
          focusSummary: String(ep?.focusSummary || '').trim() || `Core section ${idx + 1}`,
          targetMinWords: Math.max(380, w - 80),
          targetMaxWords: Math.min(720, w + 90),
        };
      });

    if (Boolean(parsed?.requiresSeries) && normalizedEpisodes.length >= 2) {
      return {
        requiresSeries: true,
        reason:
          String(parsed?.reason || '').trim() ||
          `This dense ${complexity.bodyWordCount.toLocaleString()}-word source covers multiple core sections best delivered as a ${normalizedEpisodes.length}-part audio series.`,
        estimatedTotalMinutes:
          String(parsed?.estimatedTotalMinutes || '').trim() ||
          `${normalizedEpisodes.length * 3}–${normalizedEpisodes.length * 4} min`,
        episodes: normalizedEpisodes,
      };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
  }

  return {
    requiresSeries: false,
    reason: 'Material fits cleanly within one extended audio briefing.',
    estimatedTotalMinutes: '4–5 min',
    episodes: [
      {
        partNumber: 1,
        title: item.title || 'Audio Briefing',
        focusSummary: 'Comprehensive single-episode synthesis',
        targetMinWords: complexity.estimatedSingleWordsMin,
        targetMaxWords: complexity.estimatedSingleWordsMax,
      },
    ],
  };
};

export interface AudioSeriesGenerationContext {
  partNumber: number;
  totalParts: number;
  episodeTitle: string;
  episodeFocus: string;
  previousEpisodeSummary?: string;
}

export const generateAudioScriptForItem = async (
  item: LibraryItem,
  options: {
    speakerCount: number;
    language: string;
    style: AudioStyleOption;
    customInstructions?: string;
    preparedSourceText?: string;
    targetMinWords?: number;
    targetMaxWords?: number;
    seriesContext?: AudioSeriesGenerationContext;
    signal?: AbortSignal;
  }
): Promise<GeneratedAudioScript> => {
  const speakerCount = Number(options.speakerCount) <= 1 ? 1 : 2;
  const language = (options.language || 'Indonesian').trim();
  const style = normalizeAudioStyleForSpeakerCount(options.style, speakerCount);
  const customInstructions = (options.customInstructions || '').trim();
  const profiles = getSpeakerProfiles(speakerCount);
  const isIndonesian = /^indonesian$/i.test(language) || /bahasa\s+indonesia/i.test(language);

  const sourceText =
    options.preparedSourceText !== undefined
      ? options.preparedSourceText
      : await fetchPreparedSourceForAudio(item, options.signal);

  const complexity = analyzeAudioSourceComplexity(sourceText, item, customInstructions);
  const minWords = Math.max(180, options.targetMinWords ?? complexity.estimatedSingleWordsMin);
  const maxWords = Math.max(minWords + 80, options.targetMaxWords ?? complexity.estimatedSingleWordsMax);

  const metadataContext = buildLibraryMetadataContextBlock(item);
  const fullDocumentPayload = sourceText?.trim()
    ? `DOCUMENT METADATA:\n${metadataContext}\n\nFULL EXTRACTED DOCUMENT CONTENT:\n${sourceText.trim()}`
    : `DOCUMENT METADATA & SUMMARY (No full-text file extracted yet):\n${metadataContext}`;

  const isCompactMode = maxWords <= 360;
  const segmentRange =
    speakerCount === 1
      ? isCompactMode
        ? '2 to 4 cohesive spoken segments'
        : '4 to 6 cohesive spoken segments'
      : isCompactMode
        ? '4 to 7 lively alternating turns'
        : '8 to 12 lively alternating turns';

  const pacingSpec = `${segmentRange} (${
    speakerCount === 1 ? 'all assigned to "Speaker 1"' : 'alternating cleanly between "Speaker 1" and "Speaker 2"'
  }), strictly scaling naturally to ${minWords}–${maxWords} words total to fit the material depth without padding or overflow.`;

  const speakerListText = profiles.map((p) => `- "${p.name}": ${p.role}`).join('\n');

  const languageOrthographyRules = isIndonesian
    ? [
        `5. Pure Native Spoken Indonesian for TTS (CRITICAL ACCENT RULE):`,
        `   - Write 100% in fluent, natural conversational Indonesian (Bahasa Indonesia lisan yang alami dan hidup).`,
        `   - Translate ALL English phrases, concepts, and headings into natural Indonesian equivalents instead of code-switching into English sentences, because English tokens trigger an awkward foreign accent in speech synthesis.`,
        `   - Avoid raw unexpanded English abbreviations or symbols; write numbers and percentages cleanly as natural Indonesian words (e.g., "tiga puluh persen") when helpful for smooth pronunciation.`,
      ]
    : [
        `5. Pure Spoken Prose for TTS: Write 100% in natural spoken ${language}. Avoid code-switching into unrelated languages, avoid raw markdown (*, **, #, bullets), avoid square-bracket stage directions like [laughs] or [pause], and avoid parenthetical inline citations.`,
      ];

  const personalizedSystemSection = customInstructions
    ? [
        ``,
        `PERSONALIZED USER FOCUS & SCRIPT DIRECTIONS (HIGHEST PRIORITY):`,
        `- The listener specifically requested: "${customInstructions}"`,
        `- Tailor topic emphasis, analytical angle, depth, examples, and flow around this request while remaining strictly faithful to the document's facts and maintaining pure natural spoken ${language}.`,
      ]
    : [];

  const seriesCtx = options.seriesContext;
  const seriesDirectionSection = seriesCtx
    ? [
        ``,
        `SERIES EPISODE CONTINUITY (Part ${seriesCtx.partNumber} of ${seriesCtx.totalParts}):`,
        `- Episode Title: "${seriesCtx.episodeTitle}"`,
        `- Dedicated Episode Scope: ${seriesCtx.episodeFocus}`,
        ...(seriesCtx.partNumber > 1
          ? [
              `- Continuation Rule: This is Part ${seriesCtx.partNumber}. Pick up smoothly from Part ${seriesCtx.partNumber - 1} (${seriesCtx.previousEpisodeSummary || 'earlier foundational context'}) without re-introducing the paper title or repeating basic background already covered.`,
            ]
          : [
              `- Series Opener Rule: Open cleanly on the core hook and cover ONLY this episode's designated scope while setting up curiosity for Part 2 of ${seriesCtx.totalParts}.`,
            ]),
      ]
    : [];

  const systemInstruction = [
    `You are an elite audio producer crafting a Google NotebookLM-caliber Audio Overview script.`,
    `Your mission is to transform the source document into an intellectually gripping, vivid, deeply grounded spoken narrative.`,
    ``,
    `EDITORIAL & STRUCTURAL STANDARDS:`,
    `1. Cold Open Hook: Start immediately in Turn 1 with the sharpest insight, paradox, or real-world tension inside the text. NEVER open with generic filler like "Welcome to our podcast" or "Today we will discuss this paper".`,
    `2. Adaptive Depth: Match duration faithfully to real substance—concise material stays crisp and punchy; dense research explores mechanisms, empirical specifics, and critical nuance without fluff.`,
    `3. Intuitive Analogies: Translate dense concepts, formulas, or methods into vivid everyday analogies grounded strictly in the text.`,
    `4. Strict Factual Grounding: Every claim, method, metric, and argument MUST come strictly from the provided metadata and extracted document content. Never invent data or citations.`,
    ...languageOrthographyRules,
    `6. NEVER Put Speaker Prefixes Inside "text": Put ONLY the spoken words inside each turn's "text" field. Do NOT write "Speaker 1:", "Speaker 2:", "Host:", "Expert:", or "Narrator:" inside "text".`,
    ``,
    `CONFIGURATION CONSTRAINTS:`,
    `- Mode: ${speakerCount === 1 ? 'Single-Speaker Monologue ("Speaker 1")' : 'Two-Speaker Peer Dialogue ("Speaker 1" & "Speaker 2")'}`,
    speakerListText,
    `- Communication Style (${style}): ${describeStyleRule(style, speakerCount)}`,
    `- Adaptive Pacing & Word Budget: ${pacingSpec}`,
    ...seriesDirectionSection,
    ...personalizedSystemSection,
    `- Output Format: Return ONLY a valid raw JSON object matching:`,
    `{"title":"Compelling Episode Title","turns":[{"speaker":"${profiles[0].name}","text":"Natural spoken paragraph without speaker prefix..."}]}`,
  ].join('\n');

  const promptBuilder = (providerKey: string): string => {
    const tailoredSource = buildSmartSourceExcerpt(fullDocumentPayload, providerKey);
    return [
      `Produce a deeply insightful ${speakerCount}-speaker "${style}" audio script in natural ${language} (~${minWords}–${maxWords} words).`,
      ...(seriesCtx
        ? [
            `SERIES PART ${seriesCtx.partNumber}/${seriesCtx.totalParts} FOCUS: ${seriesCtx.episodeTitle} — ${seriesCtx.episodeFocus}`,
          ]
        : []),
      ...(customInstructions
        ? [`USER'S SPECIFIC FOCUS / SCRIPT REQUEST: "${customInstructions}"`]
        : []),
      `Synthesize accurately from the source below:`,
      ``,
      tailoredSource,
    ].join('\n');
  };

  const rawAiText = await callUniversalAi({
    provider: 'gemini',
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt: promptBuilder('gemini'),
    promptBuilder,
    systemInstruction,
    jsonMode: true,
    temperature: style === 'Research Gossip' ? 0.55 : 0.45,
    maxTokens: 8192,
    signal: options.signal,
  });

  const parsed = parseAiJsonSafe(rawAiText);
  const rawTurns: any[] = Array.isArray(parsed?.turns)
    ? parsed.turns
    : Array.isArray(parsed?.dialogue)
      ? parsed.dialogue
      : [];

  const cleanedTurns: AudioScriptTurn[] = rawTurns
    .map((entry, idx): AudioScriptTurn | null => {
      const text = String(entry?.text || entry?.content || '')
        .replace(/^(?:Host|Expert|Narrator|Speaker\s*\d+|Pembicara\s*\d+)\s*:\s*/i, '')
        .replace(/[*_`#]/g, '')
        .replace(/\[[^\]]{1,24}\]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!text) return null;
      const rawSpk = String(entry?.speaker || '').trim();
      const matchedProfile =
        profiles.find((p) => p.name.toLowerCase() === rawSpk.toLowerCase()) ||
        profiles[idx % profiles.length];
      return {
        speaker: matchedProfile.name,
        text,
        voiceName: matchedProfile.voiceName,
      };
    })
    .filter((t): t is AudioScriptTurn => Boolean(t));

  if (cleanedTurns.length === 0) {
    throw new Error('AI failed to produce structured spoken turns.');
  }

  return {
    title:
      seriesCtx?.episodeTitle ||
      String(parsed?.title || item.title || 'Generated Audio Briefing').trim(),
    turns: cleanedTurns,
  };
};
