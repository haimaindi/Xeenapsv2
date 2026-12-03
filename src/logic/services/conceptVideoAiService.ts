import {
  ConceptImageTheme,
  ConceptVideoBeat,
  ConceptVideoItem,
  ConceptVideoScene,
  ConceptVideoSceneLayout,
  ConceptVideoTheme,
  LibraryItem,
} from '../types/types';
import { fetchPreparedSourceForAudio } from './audioScriptAiService';
import { buildSmartSourceExcerpt } from './explanationInsightService';
import { buildLibraryMetadataContextBlock } from '../utils/documentAiContextUtils';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { synthesizePerSceneAlignedAudio } from './tts/perSceneAudioSynthesizer';
import { compressAudioBlobClientSide } from './audioCompressionService';
import {
  ensureStorageNodesHydrated,
  uploadFileToS3Node,
  deleteFileFromS3Node,
  resolveS3ConfigForFile,
} from './s3StorageService';
import { alignScenesAndBeatsWithAudio } from './whiteboard/audioBeatAligner';
import { composeLayeredVectorIllustration } from './vector/vectorIllustrationComposer';

export type ConceptVideoDepth = 'brief' | 'standard';
export type ConceptVideoVoiceMode = 'ai-voice' | 'browser-voice';

export interface GenerateConceptVideoOptions {
  focusPrompt: string;
  language: string;
  theme: ConceptVideoTheme;
  depth: ConceptVideoDepth;
  voiceMode: ConceptVideoVoiceMode;
  onStatus?: (status: string) => void;
  onConfirmTtsFallback?: (info: {
    recommendedProvider: 'piper' | 'webspeech';
    reason: string;
  }) => Promise<boolean>;
  signal?: AbortSignal;
}

export const buildConceptVideoSuggestions = (item: LibraryItem): string[] => {
  const shortTopic = (item.topic || item.title || 'this paper').trim().slice(0, 60);
  return [
    `Explain the core problem, mechanism, and key findings of ${shortTopic} step by step like a clear lecture`,
    `Break down the main methodology pipeline and why each stage matters`,
    `Compare the key concepts, trade-offs, and practical implications in an engaging visual summary`,
  ];
};

const VALID_LAYOUTS: ConceptVideoSceneLayout[] = [
  'title-hook',
  'concept-cards',
  'process-flow',
  'formula-focus',
  'comparison',
  'chart-insight',
  'illustration-board',
  'summary-takeaway',
];

const VALID_ACCENTS = ['sky', 'emerald', 'amber', 'violet', 'rose'] as const;

const VALID_BEAT_TARGETS: ConceptVideoBeat['focusTarget'][] = [
  'headline',
  'cards',
  'steps',
  'formula',
  'comparison',
  'chart',
  'illustration',
  'takeaways',
];

const mapVideoThemeToImageTheme = (theme: ConceptVideoTheme): ConceptImageTheme => {
  if (theme === 'academic-light') return 'academic-light';
  if (theme === 'blueprint-navy') return 'blueprint-navy';
  return 'slate-dark';
};

const estimateNarrationSeconds = (text: string): number => {
  const words = String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(4.5, Math.round((words / 2.35 + 1.2) * 10) / 10);
};

const defaultTargetForLayout = (
  layout: ConceptVideoSceneLayout
): ConceptVideoBeat['focusTarget'] => {
  switch (layout) {
    case 'concept-cards':
      return 'cards';
    case 'process-flow':
      return 'steps';
    case 'formula-focus':
      return 'formula';
    case 'comparison':
      return 'comparison';
    case 'chart-insight':
      return 'chart';
    case 'illustration-board':
      return 'illustration';
    case 'summary-takeaway':
      return 'takeaways';
    default:
      return 'headline';
  }
};

const normalizeScene = (
  raw: any,
  idx: number,
  total: number,
  fallbackTitle: string
): ConceptVideoScene => {
  let layout: ConceptVideoSceneLayout = VALID_LAYOUTS.includes(raw?.layout)
    ? raw.layout
    : idx === 0
    ? 'title-hook'
    : idx === total - 1
    ? 'summary-takeaway'
    : 'concept-cards';

  const chartLabels = Array.isArray(raw?.chart?.labels)
    ? raw.chart.labels.map((l: any) => String(l || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const chartValues = Array.isArray(raw?.chart?.values)
    ? raw.chart.values
        .slice(0, chartLabels.length || 8)
        .map((v: any) => (Number.isFinite(Number(v)) ? Number(v) : 0))
    : [];

  if (layout === 'chart-insight' && (chartLabels.length === 0 || chartValues.length === 0)) {
    layout = 'concept-cards';
  }

  const cards = Array.isArray(raw?.cards)
    ? raw.cards
        .filter((c: any) => c && (c.title || c.detail))
        .slice(0, 4)
        .map((c: any, cIdx: number) => ({
          title: String(c.title || `Key Point ${cIdx + 1}`).trim(),
          detail: String(c.detail || '').trim(),
          accent: VALID_ACCENTS.includes(c.accent)
            ? c.accent
            : VALID_ACCENTS[cIdx % VALID_ACCENTS.length],
        }))
    : undefined;

  const steps = Array.isArray(raw?.steps)
    ? raw.steps
        .filter((s: any) => s && (s.label || s.detail))
        .slice(0, 5)
        .map((s: any, sIdx: number) => ({
          label: String(s.label || `Step ${sIdx + 1}`).trim(),
          detail: String(s.detail || '').trim(),
        }))
    : undefined;

  const formula =
    raw?.formula && raw.formula.expression
      ? {
          expression: String(raw.formula.expression).trim(),
          explanation: String(raw.formula.explanation || '').trim(),
          parts: Array.isArray(raw.formula.parts)
            ? raw.formula.parts
                .filter((p: any) => p && (p.symbol || p.meaning))
                .slice(0, 5)
                .map((p: any) => ({
                  symbol: String(p.symbol || '').trim(),
                  meaning: String(p.meaning || '').trim(),
                }))
            : undefined,
        }
      : undefined;

  if (layout === 'formula-focus' && !formula) {
    layout = 'concept-cards';
  }

  const comparison =
    raw?.comparison && (raw.comparison.leftTitle || raw.comparison.rightTitle)
      ? {
          leftTitle: String(raw.comparison.leftTitle || 'Approach A').trim(),
          leftPoints: Array.isArray(raw.comparison.leftPoints)
            ? raw.comparison.leftPoints.map((p: any) => String(p || '').trim()).filter(Boolean).slice(0, 4)
            : [],
          rightTitle: String(raw.comparison.rightTitle || 'Approach B').trim(),
          rightPoints: Array.isArray(raw.comparison.rightPoints)
            ? raw.comparison.rightPoints.map((p: any) => String(p || '').trim()).filter(Boolean).slice(0, 4)
            : [],
        }
      : undefined;

  if (layout === 'comparison' && !comparison) {
    layout = 'concept-cards';
  }

  const takeaways = Array.isArray(raw?.takeaways)
    ? raw.takeaways.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 5)
    : undefined;

  const highlightTerms = Array.isArray(raw?.highlightTerms)
    ? raw.highlightTerms.map((t: any) => String(t || '').trim()).filter(Boolean).slice(0, 5)
    : undefined;

  const defaultTarget = defaultTargetForLayout(layout);
  const rawBeats: ConceptVideoBeat[] | undefined = Array.isArray(raw?.beats)
    ? raw.beats
        .filter((b: any) => b && String(b.narration || '').trim().length > 0)
        .slice(0, 5)
        .map((b: any, bIdx: number) => ({
          id: `beat_${idx + 1}_${bIdx + 1}`,
          narration: String(b.narration).trim(),
          focusTarget: VALID_BEAT_TARGETS.includes(b.focusTarget)
            ? b.focusTarget
            : defaultTarget,
          focusIndex: Number.isFinite(Number(b.focusIndex))
            ? Math.max(0, Math.floor(Number(b.focusIndex)))
            : bIdx,
        }))
    : undefined;

  const narrationFromBeats =
    rawBeats && rawBeats.length > 0
      ? rawBeats.map((b) => b.narration).join(' ')
      : '';
  const narration = String(
    raw?.narration || narrationFromBeats || raw?.subtitle || raw?.headline || fallbackTitle
  ).trim();
  const estDuration = estimateNarrationSeconds(narration);

  const illustration =
    raw?.illustration && raw.illustration.svgCode
      ? {
          title: raw.illustration.title ? String(raw.illustration.title).trim() : undefined,
          svgCode: String(raw.illustration.svgCode).trim(),
          sourceProvider:
            raw.illustration.sourceProvider === 'wikimedia' ? ('wikimedia' as const) : ('ai-svg' as const),
          layerLabels: Array.isArray(raw.illustration.layerLabels)
            ? raw.illustration.layerLabels.map((l: any) => String(l || '').trim()).filter(Boolean)
            : undefined,
        }
      : undefined;

  return {
    id: `scene_${idx + 1}_${Date.now()}`,
    title: String(raw?.title || `Scene ${idx + 1}`).trim(),
    layout,
    narration,
    durationSec: estDuration,
    startSec: 0,
    endSec: estDuration,
    badge: raw?.badge ? String(raw.badge).trim() : undefined,
    headline: String(raw?.headline || raw?.title || fallbackTitle).trim(),
    subtitle: raw?.subtitle ? String(raw.subtitle).trim() : undefined,
    beats: rawBeats && rawBeats.length > 0 ? rawBeats : undefined,
    cards,
    steps,
    formula,
    comparison,
    chart:
      chartLabels.length > 0 && chartValues.length > 0
        ? {
            chartType: raw?.chart?.chartType === 'line' ? 'line' : 'bar',
            title: String(raw?.chart?.title || raw?.headline || 'Key Quantitative Insight').trim(),
            unit: raw?.chart?.unit ? String(raw.chart.unit).trim() : undefined,
            labels: chartLabels,
            values: chartValues,
          }
        : undefined,
    illustration,
    takeaways,
    highlightTerms,
  };
};

const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to encode audio payload.'));
    };
    reader.onerror = () => reject(new Error('Failed to read audio blob.'));
    reader.readAsDataURL(blob);
  });

export const generateConceptVideoProject = async (
  item: LibraryItem,
  options: GenerateConceptVideoOptions
): Promise<ConceptVideoItem> => {
  const {
    focusPrompt,
    language,
    theme,
    depth,
    voiceMode,
    onStatus,
    onConfirmTtsFallback,
    signal,
  } = options;

  const trimmedPrompt = focusPrompt.trim() || buildConceptVideoSuggestions(item)[0];
  const sceneCountTarget = depth === 'brief' ? '4 to 5' : '6 to 7';
  const wordTargetPerScene = depth === 'brief' ? '45-70 words' : '65-95 words';
  const beatCountTarget = depth === 'brief' ? '3' : '3 to 4';

  onStatus?.('Analyzing document concepts...');
  const rawFullText = await fetchPreparedSourceForAudio(item, signal).catch(() => '');
  const fallbackMetaText = [
    item.abstract,
    item.summary,
    item.mainInfo,
    item.researchMethodology,
  ]
    .filter(Boolean)
    .join('\n\n');
  const combinedSource = (rawFullText || fallbackMetaText || item.title || '').trim();

  const anchorWords = trimmedPrompt
    .split(/\s+/)
    .filter((w) => w.length >= 3)
    .slice(0, 16);
  const groundedExcerpt = buildSmartSourceExcerpt(combinedSource, 'gemini', anchorWords);
  const metadataBlock = buildLibraryMetadataContextBlock(item);

  onStatus?.('Choreographing whiteboard storyboard...');

  const systemInstruction = [
    'You are an Educational Motion Storyboard Director creating Solvely AI-style hand-drawn whiteboard explainer videos.',
    `Design ${sceneCountTarget} cohesive, deeply informative visual scenes written cleanly in ${language}.`,
    'STRICT USER FOCUS & WHITEBOARD RULES:',
    '1. RULE #1 — FOLLOW VIDEO FOCUS REQUEST ABOVE ALL: Shape every scene, narrative angle, analogy, audience level, and visual illustration directly around the user VIDEO FOCUS REQUEST. Use the Library Document metadata and excerpt as factual grounding and supporting evidence — NEVER ignore a custom open-text focus request (e.g. specific topic angle, requested analogy, beginner explanation, or specific objects/mechanisms to draw) by reverting to a generic full-paper summary.',
    '2. Ground factual claims, mechanisms, formulas, and empirical numbers accurately in the Library Document metadata and excerpt.',
    '3. Scene 1 MUST use layout "title-hook" with a captivating question or core framing hook tailored to VIDEO FOCUS REQUEST.',
    '4. The final scene MUST use layout "summary-takeaway" with 3-4 crisp takeaway bullets.',
    '5. Middle scenes MUST vary layouts purposefully from: "illustration-board", "concept-cards", "process-flow", "formula-focus", "comparison", "chart-insight".',
    '6. USE "illustration-board" whenever a scene explains a physical object, biological cell/organelle, human anatomy (heart, lungs, hand, brain, etc.), architectural structure (house, bridge), machine/device, or spatial system — especially when requested in VIDEO FOCUS REQUEST! Provide a detailed "illustrationPrompt" listing the exact object and specific parts to draw & label, and set its beats with focusTarget="illustration" and focusIndex=0 (base body/contour), 1, 2, 3... (specific labeled parts).',
    `7. Each scene MUST include ${beatCountTarget} sequential "beats" where each beat narrates one concrete visual step (${wordTargetPerScene} total per scene, rich natural spoken teaching prose, ZERO markdown/asterisks). Set scene "narration" to the clean spoken concatenation of all beats.`,
    '8. Keep board labels & card details crisp and scannable (short headlines, concise phrases under 16 words per card/step). Do NOT specify raw pixel coordinates or SVG code in the storyboard JSON.',
    '9. When layout is "formula-focus", format formula.expression as clean LaTeX (e.g. \\\\text{Attention}(Q,K,V) = \\\\text{softmax}\\\\left(\\\\frac{QK^T}{\\\\sqrt{d_k}}\\\\right)V).',
    '10. Only choose "chart-insight" when authentic quantitative values or clearly defined comparative metrics appear in the source.',
    '11. Return ONLY valid JSON matching the schema. No markdown fences.',
  ].join('\n');

  const userPrompt = `PRIMARY VIDEO FOCUS REQUEST (HIGHEST PRIORITY — BUILD THE STORYBOARD AROUND THIS):
"${trimmedPrompt}"

TARGET LANGUAGE: ${language}
SCENE COUNT: ${sceneCountTarget} scenes (${wordTargetPerScene} narration per scene)

LIBRARY DOCUMENT METADATA (CONTEXTUAL REFERENCE):
${metadataBlock}

GROUNDED SOURCE EXCERPT:
${groundedExcerpt}

REQUIRED JSON OUTPUT SCHEMA:
{
  "title": "Concise engaging explainer video title (5-10 words)",
  "scenes": [
    {
      "title": "Short scene label (2-4 words)",
      "layout": "title-hook" | "illustration-board" | "concept-cards" | "process-flow" | "formula-focus" | "comparison" | "chart-insight" | "summary-takeaway",
      "badge": "Section tag (e.g. CORE MECHANISM)",
      "headline": "Crisp board headline (5-9 words)",
      "subtitle": "Optional 1-sentence subtitle",
      "narration": "Full warm spoken teaching voiceover combining all beats naturally (${wordTargetPerScene}, zero markdown)",
      "beats": [
        {
          "narration": "First spoken clause aligned with drawing element 0",
          "focusTarget": "illustration",
          "focusIndex": 0
        },
        {
          "narration": "Second spoken clause aligned with drawing element 1",
          "focusTarget": "illustration",
          "focusIndex": 1
        }
      ],
      "illustrationPrompt": "Required when layout is 'illustration-board': concise description of the real-world/anatomical/spatial object and the exact parts to draw and label.",
      "highlightTerms": ["Key Term 1", "Key Term 2"],
      "cards": [{ "title": "Concept A", "detail": "Concise 8-14 word summary", "accent": "sky" }],
      "steps": [{ "label": "Step 1", "detail": "Short process action" }],
      "formula": {
        "expression": "Clean LaTeX expression (e.g. E = mc^2 or \\\\frac{d}{dx} f(x))",
        "explanation": "1-sentence intuitive meaning",
        "parts": [{ "symbol": "Q", "meaning": "Query vector representation" }]
      },
      "comparison": {
        "leftTitle": "Conventional Method",
        "leftPoints": ["Point 1", "Point 2"],
        "rightTitle": "Proposed Approach",
        "rightPoints": ["Point 1", "Point 2"]
      },
      "chart": {
        "chartType": "bar" | "line",
        "title": "Chart headline",
        "unit": "%",
        "labels": ["A", "B", "C"],
        "values": [42, 68, 91]
      },
      "takeaways": ["Key takeaway 1", "Key takeaway 2", "Key takeaway 3"]
    }
  ]
}`;

  const rawJson = await callUniversalAi({
    provider: 'gemini',
    allowedProviders: ['gemini'],
    strictOrder: true,
    prompt: userPrompt,
    systemInstruction,
    jsonMode: true,
    temperature: 0.35,
    maxTokens: 8192,
    signal,
  });

  const parsed = parseAiJsonSafe(rawJson);
  const rawScenes = Array.isArray(parsed?.scenes) ? parsed.scenes : [];
  if (rawScenes.length === 0) {
    throw new Error('AI did not return a valid video storyboard.');
  }

  onStatus?.('Drafting whiteboard strokes & vector illustrations...');
  const videoTitle = String(parsed?.title || item.title || 'Concept Explainer Video').trim();
  const slicedRawScenes = rawScenes.slice(0, 8);
  let normalizedScenes: ConceptVideoScene[] = slicedRawScenes.map(
    (sc: any, idx: number, arr: any[]) => normalizeScene(sc, idx, arr.length, videoTitle)
  );

  // Dedicated non-raster vector illustration pass for 'illustration-board' scenes
  const imageTheme = mapVideoThemeToImageTheme(theme);
  for (let i = 0; i < normalizedScenes.length; i++) {
    if (signal?.aborted) {
      throw signal.reason ?? new DOMException('Aborted', 'AbortError');
    }
    const sc = normalizedScenes[i];
    if (sc.layout !== 'illustration-board' || sc.illustration?.svgCode) continue;

    const rawPrompt = String(
      slicedRawScenes[i]?.illustrationPrompt ||
        `${sc.headline}. ${sc.beats?.map((b) => b.narration).join(' ') || sc.narration}`
    ).trim();

    onStatus?.(`Drawing vector illustration (scene ${i + 1}/${normalizedScenes.length})...`);
    try {
      const composed = await composeLayeredVectorIllustration({
        subjectPrompt: `${rawPrompt}\n\n(Overall user video focus: ${trimmedPrompt})`,
        sourceContext: `USER VIDEO FOCUS REQUEST: "${trimmedPrompt}"\nSCENE NARRATION: ${sc.narration}\n\n${groundedExcerpt.slice(0, 1100)}`,
        language,
        theme: imageTheme,
        desiredLayerCount: Math.max(3, Math.min(5, sc.beats?.length || 4)),
        signal,
      });
      normalizedScenes[i] = {
        ...sc,
        illustration: {
          title: composed.title,
          svgCode: composed.svgCode,
          sourceProvider: composed.sourceProvider,
          layerLabels: composed.layerLabels,
        },
      };
    } catch (illErr) {
      if ((illErr as any)?.name === 'AbortError' || signal?.aborted) throw illErr;
      console.warn('[ConceptVideoAiService] Illustration generation fallback to cards:', illErr);
      const fallbackCards =
        sc.cards && sc.cards.length > 0
          ? sc.cards
          : (sc.beats || []).slice(0, 4).map((b, bIdx) => ({
              title: `Part ${bIdx + 1}`,
              detail: b.narration.slice(0, 96),
              accent: VALID_ACCENTS[bIdx % VALID_ACCENTS.length],
            }));
      normalizedScenes[i] = {
        ...sc,
        layout: fallbackCards.length > 0 ? 'concept-cards' : 'summary-takeaway',
        cards: fallbackCards.length > 0 ? fallbackCards : sc.cards,
        takeaways: fallbackCards.length === 0 ? [sc.narration] : sc.takeaways,
      };
    }
  }

  let audioUrl: string | undefined;
  let audioFileId: string | undefined;
  let audioNodeId: string | undefined;
  let audioStorageNodeUrl: string | undefined;
  let audioSizeBytes: number | undefined;
  let audioMimeType: string | undefined;
  let ttsProvider: ConceptVideoItem['ttsProvider'] = 'webspeech';

  if (voiceMode === 'ai-voice') {
    const audioResult = await synthesizePerSceneAlignedAudio({
      scenes: normalizedScenes,
      language,
      style: 'Solo Briefing',
      allowEdgeFallback: true,
      onConfirmFallback: onConfirmTtsFallback,
      onStatus,
      signal,
    });

    ttsProvider = audioResult.provider;
    normalizedScenes = audioResult.scenes;

    if (
      audioResult.provider !== 'webspeech' &&
      audioResult.audioBlob &&
      audioResult.audioBlob.size > 0
    ) {
      onStatus?.('Optimizing audio track...');
      let compressed = await compressAudioBlobClientSide(
        audioResult.audioBlob,
        audioResult.mimeType,
        64
      );
      audioMimeType = compressed.mimeType;

      const safeBase =
        videoTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 42) || 'explainer-audio';
      const ext = compressed.mimeType.includes('mpeg') ? 'mp3' : 'wav';

      await ensureStorageNodesHydrated().catch(() => {});
      const audioFile = new File([compressed.blob], `${safeBase}-${Date.now()}.${ext}`, {
        type: compressed.mimeType,
      });
      const uploadRes = await uploadFileToS3Node(audioFile);

      if (signal?.aborted) {
        if (uploadRes.fileId) {
          const rollbackCfg = resolveS3ConfigForFile({ nodeId: uploadRes.nodeId, nodeUrl: uploadRes.storageNodeUrl });
          await deleteFileFromS3Node(uploadRes.fileId, rollbackCfg, uploadRes.sizeBytes ?? audioFile.size, uploadRes.nodeId).catch(() => false);
        }
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }

      if (
        uploadRes.status === 'success' &&
        uploadRes.fileId &&
        !uploadRes.fileId.startsWith('local_') &&
        !uploadRes.fileId.startsWith('err_') &&
        uploadRes.publicOrPresignedUrl &&
        !uploadRes.publicOrPresignedUrl.startsWith('blob:')
      ) {
        audioFileId = uploadRes.fileId;
        audioNodeId = uploadRes.nodeId;
        audioStorageNodeUrl = uploadRes.storageNodeUrl;
        audioSizeBytes = uploadRes.sizeBytes ?? audioFile.size;
        audioUrl = uploadRes.publicOrPresignedUrl;
      } else {
        if (uploadRes.publicOrPresignedUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(uploadRes.publicOrPresignedUrl);
        }
        if (compressed.blob.size > 450_000) {
          compressed = await compressAudioBlobClientSide(
            audioResult.audioBlob,
            audioResult.mimeType,
            32
          );
          audioMimeType = compressed.mimeType;
        }
        // Keep only compact inline data URL when S3 isn't configured to avoid bloating JSONB records
        if (compressed.blob.size <= 450_000) {
          audioUrl = await blobToDataUrl(compressed.blob);
        } else {
          // Avoid leaving a silent non-webspeech record when storage upload is unavailable
          ttsProvider = 'webspeech';
          audioMimeType = undefined;
        }
      }
    }
  }

  // Fallback timing alignment for browser-voice or when audio synthesis was skipped
  if (ttsProvider === 'webspeech' || (!audioUrl && !audioFileId)) {
    const aligned = await alignScenesAndBeatsWithAudio(normalizedScenes, null);
    normalizedScenes = aligned.scenes;
  }

  const totalDurationSec =
    normalizedScenes[normalizedScenes.length - 1]?.endSec ||
    normalizedScenes.reduce((acc, s) => acc + s.durationSec, 0);

  return {
    id: `cvid_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: videoTitle,
    topicFocus: trimmedPrompt,
    language,
    theme,
    engineVersion: 'whiteboard-v2',
    scenes: normalizedScenes,
    totalDurationSec: Math.round(totalDurationSec * 100) / 100,
    audioUrl,
    audioFileId,
    audioNodeId,
    audioStorageNodeUrl,
    audioSizeBytes,
    audioMimeType,
    ttsProvider,
    createdAt: new Date().toISOString(),
  };
};
