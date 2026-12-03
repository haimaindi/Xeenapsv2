import {
  LibraryItem,
  ExplanationInsightData,
  ExplanationLearningModule,
  ExplanationLearningSubsection,
  ExplanationPostTestQuestion,
  ExplanationTriageLabel,
} from '@logic/types';
import { callUniversalAi, parseAiJsonSafe } from './universalAiService';
import { fetchFileContent } from './gasService';

/**
 * EXPLANATION INSIGHT SERVICE (2-Stage Cognitive Load Theory & Scaffolding Engine)
 * Stage 1 (Macro Comprehension): Full-context Executive Summary (IMRAD/Core Synthesis),
 * Critical Evaluation, Terminology Decoder, and Chapter/Sub-chapter Outline Roadmap.
 * Stage 2 (On-Demand Micro Scaffolding): Lazy explanation per Sub-chapter or Full Chapter,
 * anchored to source keywords and executive summary without cognitive walls of text.
 */

export interface ExplanationInsightResult {
  insight: ExplanationInsightData;
  summary: string;
  strength: string;
  weakness: string;
  researchMethodology: string;
  unfamiliarTerminology: string;
}

const resolveLibrarySourceText = async (
  item: LibraryItem,
  signal?: AbortSignal
): Promise<string> => {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }
  let sourceText = '';

  if (item.extractedJsonId) {
    try {
      const fileData = await fetchFileContent(item.extractedJsonId, item.storageNodeUrl, signal);
      if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      }
      if (fileData && fileData.fullText) {
        const rawFull = String(fileData.fullText).trim();
        if (rawFull.startsWith('{')) {
          try {
            const parsedWrap = JSON.parse(rawFull);
            sourceText = String(parsedWrap?.fullText || parsedWrap?.content || rawFull).trim();
          } catch {
            sourceText = rawFull;
          }
        } else {
          sourceText = rawFull;
        }
      } else if (typeof fileData === 'string') {
        sourceText = fileData.trim();
      }
    } catch (e: any) {
      if (signal?.aborted || e?.name === 'AbortError') {
        throw e;
      }
      console.warn('[ExplanationInsightService] Failed fetching extracted content:', e);
    }
  }

  if (!sourceText || sourceText.length < 100) {
    const metaParts = [
      `Judul: ${item.title || 'Tanpa Judul'}`,
      item.abstract ? `Abstrak: ${item.abstract}` : '',
      item.mainInfo ? `Informasi Utama: ${item.mainInfo}` : '',
      item.topic ? `Topik: ${item.topic}` : '',
      item.subTopic ? `Subtopik: ${item.subTopic}` : '',
      item.tags?.keywords?.length ? `Kata Kunci: ${item.tags.keywords.join(', ')}` : '',
    ].filter(Boolean);
    sourceText = metaParts.join('\n\n');
  }

  return sourceText;
};

export const getProviderCharBudget = (provider: string): number => {
  const norm = (provider || '').toLowerCase().trim();
  if (norm === 'gemini') return 350000;     // ~90K tokens (fits 1M Gemini context)
  if (norm === 'glm' || norm === 'zai' || norm === 'zhipu') return 220000; // ~60K tokens (fits 200K GLM-4.7-Flash context)
  if (norm === 'openrouter') return 36000;
  return 14500; // Groq safe ceiling under 8,000 TPM limit
};

/**
 * Section-aware & Anchor-matched source excerpt builder:
 * - For high-context providers (Gemini, GLM-4.7-Flash), passes full document text without blind truncation.
 * - For tight-TPM providers (Groq), prioritizes paragraphs matching Stage-1 anchor keywords + intro/conclusion.
 */
export const buildSmartSourceExcerpt = (
  sourceText: string,
  provider: string,
  anchorKeywords?: string[]
): string => {
  const clean = (sourceText || '').trim();
  const maxChars = getProviderCharBudget(provider);
  if (clean.length <= maxChars) return clean;

  const cleanAnchors = (anchorKeywords || [])
    .flatMap((kw) => String(kw || '').split(/[\s,;/]+/))
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 4);

  if (cleanAnchors.length > 0) {
    const paragraphs = clean.split(/\n{2,}/).filter((p) => p.trim().length > 0);
    if (paragraphs.length > 4) {
      const headBudget = Math.floor(maxChars * 0.25);
      const anchorBudget = maxChars - headBudget;

      let head = '';
      let headIdx = 0;
      while (headIdx < paragraphs.length && head.length + paragraphs[headIdx].length < headBudget) {
        head += (head ? '\n\n' : '') + paragraphs[headIdx];
        headIdx++;
      }

      const scored = paragraphs.slice(headIdx).map((text, offset) => {
        const lower = text.toLowerCase();
        let hits = 0;
        for (const kw of cleanAnchors) {
          if (lower.includes(kw)) hits += 1;
        }
        return { index: headIdx + offset, text, hits };
      });

      const ranked = [...scored]
        .filter((s) => s.hits > 0)
        .sort((a, b) => b.hits - a.hits);

      if (ranked.length > 0) {
        const picked: typeof ranked = [];
        let used = 0;
        for (const item of ranked) {
          if (used + item.text.length + 10 > anchorBudget) continue;
          picked.push(item);
          used += item.text.length + 10;
        }
        picked.sort((a, b) => a.index - b.index);
        if (picked.length > 0) {
          return `${head}\n\n[... anchor-matched sections for this topic ...]\n\n${picked.map((p) => p.text).join('\n\n')}`;
        }
      }
    }
  }

  const headBudget = Math.floor(maxChars * 0.45);
  const middleBudget = Math.floor(maxChars * 0.25);
  const tailBudget = maxChars - headBudget - middleBudget;

  const head = clean.slice(0, headBudget);
  const midStart = Math.max(headBudget, Math.floor((clean.length - middleBudget) / 2));
  const middle = clean.slice(midStart, midStart + middleBudget);
  const tail = clean.slice(Math.max(midStart + middleBudget, clean.length - tailBudget));

  return `${head}\n\n[... middle document excerpt ...]\n\n${middle}\n\n[... closing / results / discussion / limitations excerpt ...]\n\n${tail}`;
};

export const LANGUAGE_CONFIG_MAP: Record<string, { name: string; localName: string; instruction: string }> = {
  en: {
    name: 'English',
    localName: 'English',
    instruction: 'Write the entire analysis and all JSON text values in rigorous, high-level Academic English.',
  },
  id: {
    name: 'Indonesian',
    localName: 'Bahasa Indonesia',
    instruction: 'Tulis seluruh analisis dan seluruh nilai teks JSON dalam Bahasa Indonesia ilmiah yang berbobot, komprehensif, dan bernas.',
  },
  ja: {
    name: 'Japanese',
    localName: '日本語',
    instruction: 'Write the entire analysis and all JSON text values in formal, comprehensive Academic Japanese (学術的な日本語 - である/だ 調または丁寧な学術文体).',
  },
  es: {
    name: 'Spanish',
    localName: 'Español',
    instruction: 'Write the entire analysis and all JSON text values in rigorous, comprehensive Academic Spanish (Español académico riguroso y formal).',
  },
  zh: {
    name: 'Mandarin Chinese',
    localName: '中文',
    instruction: 'Write the entire analysis and all JSON text values in professional, comprehensive Academic Simplified Chinese (规范学术简体中文).',
  },
  pt: {
    name: 'Portuguese',
    localName: 'Português',
    instruction: 'Write the entire analysis and all JSON text values in formal, comprehensive Academic Portuguese (Português acadêmico e formal).',
  },
  nl: {
    name: 'Dutch',
    localName: 'Nederlands',
    instruction: 'Write the entire analysis and all JSON text values in rigorous, comprehensive Academic Dutch (Academisch Nederlands).',
  },
  de: {
    name: 'German',
    localName: 'Deutsch',
    instruction: 'Write the entire analysis and all JSON text values in sophisticated, comprehensive Academic German (Wissenschaftliches Deutsch).',
  },
  fr: {
    name: 'French',
    localName: 'Français',
    instruction: 'Write the entire analysis and all JSON text values in rigorous, comprehensive Academic French (Français académique formel).',
  },
};

const parseCleanJsonSafe = (rawAiOutput: string): any => {
  try {
    return parseAiJsonSafe(rawAiOutput);
  } catch {
    throw new Error('Failed to parse AI JSON response structure.');
  }
};

const VALID_TRIAGE_COLORS = new Set([
  'primary',
  'secondary',
  'sky',
  'emerald',
  'amber',
  'rose',
  'indigo',
  'purple',
  'teal',
  'crimson',
  'dark',
  'slate',
]);

const normalizeTriageColor = (rawColor?: string, fallbackIndex: number = 0): string => {
  const norm = String(rawColor || '').toLowerCase().trim();
  if (VALID_TRIAGE_COLORS.has(norm)) return norm;
  const defaults = ['primary', 'sky', 'slate', 'emerald'];
  return defaults[fallbackIndex % defaults.length];
};

const normalizePostTestQuestions = (rawList: any): ExplanationPostTestQuestion[] => {
  if (!Array.isArray(rawList)) return [];
  const normalized: ExplanationPostTestQuestion[] = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const question = String(item.question || '').trim();
    const rawOptions = Array.isArray(item.options)
      ? item.options.map((opt: any) => String(opt || '').trim()).filter(Boolean)
      : [];
    if (!question || rawOptions.length < 2) continue;
    const rawIdx = typeof item.correctIndex === 'number' ? Math.floor(item.correctIndex) : 0;
    const correctIndex = Math.max(0, Math.min(rawIdx, rawOptions.length - 1));
    const explanation = String(item.explanation || '').trim();
    normalized.push({
      question,
      options: rawOptions,
      correctIndex,
      ...(explanation ? { explanation } : {}),
    });
  }
  return normalized;
};

const resolveCompactExecutiveSummaryContext = (insight?: ExplanationInsightData): string => {
  if (!insight) return '';
  if (insight.isEmpiricalStudy && insight.imrad) {
    return [
      `Introduction: ${insight.imrad.introduction}`,
      `Methods: ${insight.imrad.methods}`,
      `Results: ${insight.imrad.results}`,
      `Discussion: ${insight.imrad.discussion}`,
    ].join('\n');
  }
  if (insight.coreSynthesis) {
    return [
      `Background: ${insight.coreSynthesis.background}`,
      `Core Arguments: ${insight.coreSynthesis.coreArguments}`,
      `Conclusion: ${insight.coreSynthesis.conclusion}`,
    ].join('\n');
  }
  return '';
};

/**
 * STAGE 1A: Exhaustive Core Insights (Quick Digest, Executive Summary, Critical Evaluation, Terminology Decoder)
 * Dedicated exclusively to deep macro analysis so 100% of token & reasoning budget is focused on
 * comprehensive document mastery without rushing or truncating chapters.
 */
export const generateCoreExplanationInsights = async (
  item: LibraryItem,
  provider?: string,
  language?: string,
  signal?: AbortSignal
): Promise<ExplanationInsightResult | null> => {
  const sourceText = await resolveLibrarySourceText(item, signal);

  const activeProvider = 'gemini';

  const activeLanguage = (
    language ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('xeenaps_preferred_explanation_language') : null) ||
    'en'
  ).toLowerCase().trim();

  const targetLang = LANGUAGE_CONFIG_MAP[activeLanguage] || LANGUAGE_CONFIG_MAP['en'];

  const systemInstruction =
    `You are a Senior Academic Research Scholar and Epistemologist. ` +
    `Your mission in STAGE 1A is to read the ENTIRE document deeply and synthesize an EXHAUSTIVE, publication-grade Core Insight package consisting of: ` +
    `1) Executive Triage (Quick Digest), 2) Comprehensive Executive Summary (IMRAD for empirical studies OR Core Synthesis for conceptual/theoretical works), ` +
    `3) Rigorous Critical Evaluation (Strengths, Weaknesses, Limitations), and 4) Technical Terminology Decoder. ` +
    `DO NOT write shallow overviews or one-line stubs. Even when concise clarity is needed, unpack EVERY core mechanism, empirical metric, sample parameter, statistical outcome, analytical trade-off, and theoretical argument thoroughly. ` +
    `Output MUST strictly be valid pure JSON matching the requested schema. ` +
    `MANDATORY LANGUAGE RULE: ` +
    `Generate the ENTIRE output (all narrative sections, labels, appraisals, terminology entries) in ${targetLang.name} (${targetLang.localName}). ${targetLang.instruction} ` +
    `Enrich academic narratives with semantic HTML visual emphasis: ` +
    `- <mark class="bg-amber-100 text-amber-950 px-1 rounded font-semibold"> for core concepts and central findings ` +
    `- <mark class="bg-sky-100 text-sky-950 px-1 rounded font-semibold"> for methodologies and operational mechanisms ` +
    `- <mark class="bg-emerald-100 text-emerald-950 px-1 rounded font-semibold"> for research significance and strengths ` +
    `- <mark class="bg-rose-100 text-rose-950 px-1 rounded font-semibold"> for limitations and scientific gaps ` +
    `- Use LaTeX notation for mathematical formulas, statistical markers, or metric symbols (e.g. $p < 0.05$, $N=120$, $\\chi^2$). ` +
    `- Use <strong> for crucial emphatic scholarly terms.`;

  const buildCoreStagePrompt = (provKey: string): string => {
    const excerpt = buildSmartSourceExcerpt(sourceText, provKey);
    return `STAGE 1A — SINTESIS INTI KOMPREHENSIF & HOLISTIK (QUICK DIGEST, EXECUTIVE SUMMARY, CRITICAL EVALUATION, KEY TERMS):

INFORMASI DOKUMEN:
Judul: ${item.title}
Penulis: ${item.authors?.join(', ') || 'N/A'}
Kategori: ${item.category || 'Literatur Ilmiah'}

TEKS SUMBER (KORPUS DOKUMEN):
${excerpt}

---
PETUNJUK KETAT STAGE 1A (STRICT GROUNDING & KEDALAMAN ANALISIS MAKSIMAL):
1. ATURAN SUMBER MATERI (ZERO HALLUCINATION):
   Seluruh isi WAJIB mengacu HANYA pada fakta, angka, persamaan, metodologi, dan argumen nyata dalam TEKS SUMBER di atas. DILARANG mengarang atau berspekulasi di luar dokumen.
2. BAHASA TARGET: ${targetLang.name} (${targetLang.localName}).
3. KLASIFIKASI STUDI: Tentukan apakah naskah ini studi empiris (memiliki eksperimen/metodologi/data observasional/evaluasi kuantitatif atau kualitatif) atau telaah konseptual/buku/kajian teori.
4. LAYER 0 — QUICK DIGEST ("triage"):
   - "coreTakeaway": 2–3 kalimat padat dan jernih merangkum tesis utama, mekanisme inti, dan kontribusi kunci dokumen.
   - "labels": Array berisi 2 HINGGA 4 label klasifikasi singkat dokumen (misal jenis riset, pendekatan metode, cakupan/sampel, atau domain) TANPA menulis awalan "Study Type:" / "Methodology:". Tiap item wajib berbentuk { "text": "...", "bgColor": "primary|sky|slate|emerald|amber|rose|indigo|purple|teal|crimson|dark|secondary" }.
   - "mainLimitation": 1–2 kalimat tajam tentang batasan validitas/generalisasi/asumsi paling krusial.
   - "relevanceNote": 1–2 kalimat konteks untuk siapa, kapan, dan masalah apa dokumen ini paling relevan diterapkan.
5. ACCORDION 1 — EXECUTIVE SUMMARY SANGAT KOMPREHENSIF & HOLISTIK (WAJIB MENDALAM, DILARANG DANGKAL):
   Jangan pernah meringkas secara ala kadarnya! Pembaca harus menguasai substansi menyeluruh dari awal hingga akhir dokumen:
   - Jika PENELITIAN EMPIRIS ("isEmpiricalStudy": true): isi "imrad" dengan kedalaman tinggi:
     * "introduction": 2–3 paragraf substansial (minimal ~150 kata) membedah konteks historis/teoretis, research gap spesifik, rumusan masalah, tujuan penelitian, serta hipotesis/kontribusi yang diajukan.
     * "methods": 2–3 paragraf terperinci (minimal ~150 kata) menguraikan desain riset, karakteristik populasi/sampel/dataset ($N$, kriteria inklusi/eksklusi), instrumen/arsitektur/protokol operasional, variabel, serta teknik analisis/pengujian statistik atau validasi.
     * "results": 2–3 paragraf kaya bukti (minimal ~180 kata) memaparkan seluruh temuan utama beserta angka nyata, persentase, efek ukuran, nilai $p$/akurasi/metrik evaluasi, perbandingan antar kelompok/baseline, dan temuan sekunder penting.
     * "discussion": 2–3 paragraf mendalam (minimal ~150 kata) menginterpretasikan makna ilmiah temuan terhadap literatur sebelumnya, implikasi teoretis maupun praktis, keterbatasan metodologis penulis, dan arah riset lanjutan.
   - Jika BUKAN PENELITIAN EMPIRIS ("isEmpiricalStudy": false): isi "coreSynthesis" secara komprehensif:
     * "background": 2–3 paragraf memetakan konteks intelektual, masalah konseptual, dan kerangka pijakan penulis.
     * "coreArguments": 3–4 paragraf mengurai seluruh proposisi utama, alur logika, mekanisme/taksonomi, bukti pendukung, dan perbandingan sudut pandang secara utuh dari awal hingga akhir naskah.
     * "conclusion": 2 paragraf merangkum sintesis akhir, implikasi praktis/kebijakan/teoretis, dan kontribusi konseptual dokumen.
6. ACCORDION 2 — CRITICAL EVALUATION ("criticalAppraisal"):
   Susun 4–6 butir tajam berbasis bukti konkret dari teks sumber untuk masing-masing:
   - "strengths": Kekuatan metodologis, kedalaman bukti, novelti, atau ketajaman argumen.
   - "weaknesses": Kelemahan desain, asumsi rentan, celah bukti, atau ketimpangan analisis.
   - "limitations": Batasan cakupan, konteks waktu/populasi, atau syarat generalisasi.
   Setiap butir wajib berupa 1–3 kalimat utuh bernas (bukan frasa 3 kata).
7. ACCORDION 3 — KEY TERMS & CONCEPTS ("terminologyDecoder"):
   Ekstrak 5–8 istilah teknis, variabel, konstruk, atau metrik paling menentukan dalam dokumen ini ke array "terminologyDecoder", masing-masing memiliki:
   - "term": Nama istilah/konsep akurat.
   - "plainMeaning": Penjelasan lugas nan presisi tentang arti konseptualnya.
   - "contextInPaper": Bagaimana istilah tersebut didefinisikan, dioperasionalkan, atau berperan penting di dalam dokumen ini.

CATATAN PENTING: Tahap 1A ini TIDAK membuat "learningModules" — fokuskan seluruh ketelitian Anda pada 4 komponen di atas!

KEMBALIKAN HANYA JSON MURNI DENGAN STRUKTUR:
{
  "isEmpiricalStudy": true,
  "triage": {
    "coreTakeaway": "...",
    "labels": [
      { "text": "Empirical Study", "bgColor": "primary" },
      { "text": "...", "bgColor": "sky" }
    ],
    "mainLimitation": "...",
    "relevanceNote": "..."
  },
  "imrad": {
    "introduction": "...",
    "methods": "...",
    "results": "...",
    "discussion": "..."
  },
  "coreSynthesis": {
    "background": "...",
    "coreArguments": "...",
    "conclusion": "..."
  },
  "criticalAppraisal": {
    "strengths": ["...", "...", "...", "..."],
    "weaknesses": ["...", "...", "...", "..."],
    "limitations": ["...", "...", "...", "..."]
  },
  "terminologyDecoder": [
    {
      "term": "...",
      "plainMeaning": "...",
      "contextInPaper": "..."
    }
  ]
}`;
  };

  try {
    const initialPrompt = buildCoreStagePrompt(activeProvider);
    const rawAiOutput = await callUniversalAi({
      provider: activeProvider,
      allowedProviders: ['gemini'],
      strictOrder: true,
      taskComplexity: 'deep',
      prompt: initialPrompt,
      promptBuilder: buildCoreStagePrompt,
      systemInstruction,
      jsonMode: true,
      maxTokens: 16384,
      temperature: 0.2,
      signal,
    });

    if (!rawAiOutput || !rawAiOutput.trim()) {
      throw new Error('AI did not return a text response.');
    }

    const parsed = parseCleanJsonSafe(rawAiOutput);
    const isEmpirical = Boolean(parsed.isEmpiricalStudy);

    const parsedLabels: ExplanationTriageLabel[] =
      parsed.triage && Array.isArray(parsed.triage.labels)
        ? parsed.triage.labels
            .map((lbl: any, lIdx: number) => ({
              text: String(lbl?.text || '').trim(),
              bgColor: normalizeTriageColor(lbl?.bgColor, lIdx),
            }))
            .filter((lbl: ExplanationTriageLabel) => Boolean(lbl.text))
        : [
            parsed.triage?.studyType
              ? { text: String(parsed.triage.studyType).trim(), bgColor: 'primary' }
              : { text: isEmpirical ? 'Empirical Study' : 'Conceptual / Review', bgColor: 'primary' },
            ...(parsed.triage?.methodologyLabel
              ? [{ text: String(parsed.triage.methodologyLabel).trim(), bgColor: 'sky' }]
              : []),
            ...(parsed.triage?.sampleOrScope && String(parsed.triage.sampleOrScope).trim() !== 'N/A'
              ? [{ text: String(parsed.triage.sampleOrScope).trim(), bgColor: 'slate' }]
              : []),
          ].filter((lbl) => Boolean(lbl.text));

    const parsedTriage =
      parsed.triage && typeof parsed.triage === 'object'
        ? {
            coreTakeaway: String(parsed.triage.coreTakeaway || '').trim(),
            labels: parsedLabels,
            mainLimitation: String(parsed.triage.mainLimitation || '').trim(),
            relevanceNote: String(parsed.triage.relevanceNote || '').trim(),
          }
        : undefined;

    const parsedTerminology = Array.isArray(parsed.terminologyDecoder)
      ? parsed.terminologyDecoder
          .map((t: any) => ({
            term: String(t?.term || '').trim(),
            plainMeaning: String(t?.plainMeaning || '').trim(),
            contextInPaper: String(t?.contextInPaper || '').trim(),
          }))
          .filter((t: any) => t.term && (t.plainMeaning || t.contextInPaper))
      : undefined;

    const insightData: ExplanationInsightData = {
      isEmpiricalStudy: isEmpirical,
      generatedAt: new Date().toISOString(),
      providerUsed: activeProvider,
      targetLanguage: targetLang.name,
      triage: parsedTriage && parsedTriage.coreTakeaway ? parsedTriage : undefined,
      terminologyDecoder: parsedTerminology && parsedTerminology.length > 0 ? parsedTerminology : undefined,
      imrad: isEmpirical
        ? {
            introduction: parsed.imrad?.introduction || '',
            methods: parsed.imrad?.methods || '',
            results: parsed.imrad?.results || '',
            discussion: parsed.imrad?.discussion || '',
          }
        : undefined,
      coreSynthesis: !isEmpirical
        ? {
            background: parsed.coreSynthesis?.background || '',
            coreArguments: parsed.coreSynthesis?.coreArguments || '',
            conclusion: parsed.coreSynthesis?.conclusion || '',
          }
        : undefined,
      criticalAppraisal: {
        strengths: Array.isArray(parsed.criticalAppraisal?.strengths)
          ? parsed.criticalAppraisal.strengths
          : [],
        weaknesses: Array.isArray(parsed.criticalAppraisal?.weaknesses)
          ? parsed.criticalAppraisal.weaknesses
          : [],
        limitations: Array.isArray(parsed.criticalAppraisal?.limitations)
          ? parsed.criticalAppraisal.limitations
          : [],
      },
      learningModules: [],
      scaffolding: parsed.scaffolding,
      chunking: parsed.chunking,
      streamlining: parsed.streamlining,
    };

    let richExecutiveSummary = '';
    if (isEmpirical && insightData.imrad) {
      richExecutiveSummary = `
        <div class="space-y-4">
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Introduction</h4><p>${insightData.imrad.introduction}</p></div>
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Methods</h4><p>${insightData.imrad.methods}</p></div>
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Results</h4><p>${insightData.imrad.results}</p></div>
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Discussion</h4><p>${insightData.imrad.discussion}</p></div>
        </div>
      `.trim();
    } else if (insightData.coreSynthesis) {
      richExecutiveSummary = `
        <div class="space-y-4">
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Background</h4><p>${insightData.coreSynthesis.background}</p></div>
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Core Arguments</h4><p>${insightData.coreSynthesis.coreArguments}</p></div>
          <div><h4 class="font-bold text-[#004A74] uppercase text-xs">Conclusion</h4><p>${insightData.coreSynthesis.conclusion}</p></div>
        </div>
      `.trim();
    }

    insightData.rawExecutiveSummary = richExecutiveSummary;

    const formattedTerminology =
      parsedTerminology && parsedTerminology.length > 0
        ? parsedTerminology.map((t: any) => `${t.term}: ${t.plainMeaning}`).join('\n')
        : '';

    return {
      insight: insightData,
      summary: richExecutiveSummary,
      strength: insightData.criticalAppraisal.strengths.join('\n• '),
      weakness: insightData.criticalAppraisal.weaknesses.join('\n• '),
      researchMethodology: isEmpirical
        ? insightData.imrad?.methods || ''
        : insightData.coreSynthesis?.coreArguments || '',
      unfamiliarTerminology: formattedTerminology,
    };
  } catch (error: any) {
    console.error('[ExplanationInsightService] Stage 1A failure:', error);
    throw error;
  }
};

/**
 * Backward-compatible alias pointing to Stage 1A core explanation insight generation.
 */
export const generateExplanationInsight = generateCoreExplanationInsights;

/**
 * STAGE 1B: Dedicated Deep Learning Chapter & Sub-topic Outline Architect
 * Decoupled from Core Insights so 100% of reasoning & output budget maps out complete,
 * organic chapters and sub-topics across the entire document corpus without omitting later sections.
 */
export const generateLearningOutline = async (
  item: LibraryItem,
  existingInsight?: ExplanationInsightData,
  _provider?: string,
  language?: string,
  signal?: AbortSignal
): Promise<ExplanationLearningModule[]> => {
  const sourceText = await resolveLibrarySourceText(item, signal);
  const activeProvider = 'gemini';

  const activeLanguage = (
    language ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('xeenaps_preferred_explanation_language') : null) ||
    'en'
  ).toLowerCase().trim();

  const targetLang = LANGUAGE_CONFIG_MAP[activeLanguage] || LANGUAGE_CONFIG_MAP['en'];
  const summaryContext = resolveCompactExecutiveSummaryContext(existingInsight);

  const systemInstruction =
    `You are a Senior Academic Curriculum & Cognitive Scaffolding Architect. ` +
    `Your mission in STAGE 1B is to analyze the ENTIRE document corpus and design an EXHAUSTIVE, coherent Chapter & Sub-topic Outline Roadmap ("learningModules") covering every major concept, methodological component, finding, and discussion point sequentially and organically — without writing the full chapter essays yet. ` +
    `Output MUST strictly be valid pure JSON matching the requested schema. ` +
    `MANDATORY LANGUAGE RULE: Generate all titles, plainIdeas, outlineHints, headings, and coreTakeaways in ${targetLang.name} (${targetLang.localName}). ${targetLang.instruction}`;

  const buildOutlinePrompt = (provKey: string): string => {
    const excerpt = buildSmartSourceExcerpt(sourceText, provKey);
    return `STAGE 1B — ARSITEKTUR PETA OUTLINE BAB & SUB-TOPIK DEEP LEARNING (KOMPREHENSIF & ORGANIK):

INFORMASI DOKUMEN:
Judul: ${item.title}
Penulis: ${item.authors?.join(', ') || 'N/A'}
Kategori: ${item.category || 'Literatur Ilmiah'}

${summaryContext ? `KONTEKS RINGKASAN EKSEKUTIF YANG SUDAH TERSEDIA (AGAR BAB SELARAS & TIDAK TUMPANG TINDIH):\n${summaryContext.slice(0, 3500)}\n` : ''}
TEKS SUMBER (KORPUS DOKUMEN):
${excerpt}

---
PETUNJUK KETAT STAGE 1B:
1. ATURAN SUMBER MATERI (ZERO HALLUCINATION):
   Seluruh bab dan sub-topik WAJIB berakar nyata pada isi TEKS SUMBER di atas dari bagian awal hingga bagian penutup dokumen (jangan hanya bagian pendahuluan saja).
2. BAHASA TARGET: ${targetLang.name} (${targetLang.localName}).
3. STRUKTUR ORGANIK & FLEKSIBEL TANPA BATAS KAKU:
   Tentukan JUMLAH BAB DAN JUMLAH SUB-TOPIK SEPENUHNYA SECARA ORGANIK mengikuti panjang, kepadatan, dan alur nyata TEKS SUMBER — TIDAK ADA batas minimum atau maksimum jumlah bab maupun sub-topik. Artikel/catatan singkat boleh hanya terdiri dari 1–2 bab atau sedikit sub-topik; buku/modul panjang boleh memiliki banyak bab sesuai cakupannya; jumlah sub-topik antar bab bebas berbeda-beda (atau bahkan kosong jika satu bab sudah ringkas) agar cakupan utuh tanpa dipecah artifisial atau dipotong.
4. DETAIL SETIAP BAB DALAM ARRAY "learningModules":
   - "moduleNumber": Nomor urut bab (1, 2, 3, ...).
   - "title": Judul topik bab yang organik dan deskriptif (TANPA awalan "Bab 1" / "Chapter 1").
   - "plainIdea": 1–2 kalimat intuisi inti berbahasa lugas tentang apa yang dikuasai pembaca pada bab ini.
   - "sourceAnchorKeywords": Array berisi 4–8 kata kunci/istilah/subjudul khas dari dokumen asli yang menjadi jangkar pencarian paragraf saat user mengklik "Explain Topic" / "Explain Full Chapter".
   - "subsections": Array sub-topik bab ini (opsional bila bab singkat), masing-masing berisi:
     * "heading": Judul fokus sub-topik (mis. "1.1 ...").
     * "outlineHint": 1 kalimat ringkas (maksimal ~20 kata) memetakan konsep/bukti spesifik yang akan dibahas mendalam ketika sub-topik ini dibuka (JANGAN tulis esai panjang di sini).
   - "coreTakeaways": 2–3 butir poin orientasi utama bab berbasis teks sumber.

KEMBALIKAN HANYA JSON MURNI DENGAN STRUKTUR:
{
  "learningModules": [
    {
      "moduleNumber": 1,
      "title": "[Organic Chapter Title]",
      "plainIdea": "[1-2 clear sentences explaining the core focus]",
      "sourceAnchorKeywords": ["keyword1", "keyword2", "keyword3", "keyword4"],
      "subsections": [
        {
          "heading": "1.1 [Subtopic Heading]",
          "outlineHint": "[1-2 crisp sentences specifying what clicking this topic unpacks]"
        }
      ],
      "coreTakeaways": ["...", "..."]
    }
  ]
}`;
  };

  try {
    const initialPrompt = buildOutlinePrompt(activeProvider);
    const rawAiOutput = await callUniversalAi({
      provider: activeProvider,
      allowedProviders: ['gemini'],
      strictOrder: true,
      taskComplexity: 'deep',
      prompt: initialPrompt,
      promptBuilder: buildOutlinePrompt,
      systemInstruction,
      jsonMode: true,
      maxTokens: 16384,
      temperature: 0.25,
      signal,
    });

    if (!rawAiOutput || !rawAiOutput.trim()) {
      throw new Error('AI did not return a learning outline response.');
    }

    const parsed = parseCleanJsonSafe(rawAiOutput);
    const rawModules = Array.isArray(parsed?.learningModules)
      ? parsed.learningModules
      : Array.isArray(parsed)
        ? parsed
        : [];

    const modules: ExplanationLearningModule[] = rawModules
      .map((m: any, idx: number): ExplanationLearningModule | null => {
        if (!m || typeof m !== 'object') return null;

        const parsedSubsections: ExplanationLearningSubsection[] | undefined = Array.isArray(m.subsections)
          ? m.subsections
              .map((s: any) => {
                const outlineHint = typeof s?.outlineHint === 'string' ? s.outlineHint.trim() : '';
                return {
                  heading: String(s?.heading || '').trim(),
                  outlineHint: outlineHint || undefined,
                  narrative: '',
                  isExplained: false,
                  isMastered: false,
                };
              })
              .filter((s: ExplanationLearningSubsection) => Boolean(s.heading || s.outlineHint))
          : undefined;

        const cleanedTitle = String(m.title || '')
          .replace(/^(?:Bab|Chapter)\s*\d+\s*[:\-–—.]\s*/i, '')
          .trim();

        const validSubs = parsedSubsections && parsedSubsections.length > 0 ? parsedSubsections : undefined;

        return {
          moduleNumber: typeof m.moduleNumber === 'number' ? m.moduleNumber : idx + 1,
          title: cleanedTitle || `Core Topic ${idx + 1}`,
          plainIdea: typeof m.plainIdea === 'string' ? m.plainIdea.trim() : undefined,
          sourceAnchorKeywords: Array.isArray(m.sourceAnchorKeywords)
            ? m.sourceAnchorKeywords.map((k: any) => String(k || '').trim()).filter(Boolean)
            : undefined,
          isOutlinedOnly: true,
          isMastered: false,
          content: '',
          subsections: validSubs,
          coreTakeaways: Array.isArray(m.coreTakeaways)
            ? m.coreTakeaways.map((t: any) => String(t || '').trim()).filter(Boolean)
            : [],
        };
      })
      .filter((mod: ExplanationLearningModule | null): mod is ExplanationLearningModule => Boolean(mod));

    if (modules.length === 0) {
      throw new Error('Generated learning outline was empty.');
    }

    return modules;
  } catch (error: any) {
    console.error('[ExplanationInsightService] Stage 1B outline failure:', error);
    throw error;
  }
};

export interface SubchapterExplainParams {
  item: LibraryItem;
  chapterNumber: number;
  chapterTitle: string;
  plainIdea?: string;
  sourceAnchorKeywords?: string[];
  subchapterHeading: string;
  outlineHint?: string;
  siblingHeadings?: string[];
  insight?: ExplanationInsightData;
  provider?: string;
  language?: string;
  signal?: AbortSignal;
}

export interface SubchapterExplainResult {
  narrative: string;
  postTest: ExplanationPostTestQuestion[];
}

/**
 * STAGE 2A: On-Demand Sub-chapter Explanation + Adaptive Post-Test Package
 * Generates a focused, high-clarity pedagogical explanation for a single clicked sub-chapter,
 * along with complexity-scaled post-test quiz questions in the target language.
 */
export const generateSubchapterExplanation = async (
  params: SubchapterExplainParams
): Promise<SubchapterExplainResult> => {
  const {
    item,
    chapterNumber,
    chapterTitle,
    plainIdea,
    sourceAnchorKeywords,
    subchapterHeading,
    outlineHint,
    siblingHeadings,
    insight,
    language,
    signal,
  } = params;

  const sourceText = await resolveLibrarySourceText(item, signal);
  const activeProvider = 'gemini';

  const activeLanguage = (
    language ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('xeenaps_preferred_explanation_language') : null) ||
    'en'
  ).toLowerCase().trim();

  const targetLang = LANGUAGE_CONFIG_MAP[activeLanguage] || LANGUAGE_CONFIG_MAP['en'];
  const summaryContext = resolveCompactExecutiveSummaryContext(insight);
  const combinedAnchors = [...(sourceAnchorKeywords || []), subchapterHeading];

  const systemInstruction =
    `You are a Senior Academic Research Scholar & Cognitive Scaffolding Tutor. ` +
    `Your task in STAGE 2 is to explain ONE specific sub-chapter thoroughly yet clearly AND create an adaptive post-test quiz checking mastery of that sub-chapter. ` +
    `Output MUST strictly be valid pure JSON matching the requested schema. ` +
    `MANDATORY LANGUAGE RULE: Generate the ENTIRE narrative and ALL postTest questions, options, and explanations in ${targetLang.name} (${targetLang.localName}). ${targetLang.instruction} ` +
    `STRICT SCOPE BOUNDARY: Focus strictly on the designated sub-chapter without repeating general overview or cannibalizing sibling sub-chapters. ` +
    `STRICT GROUNDING: Every fact, metric, equation, and claim MUST come strictly from the uploaded source document. ` +
    `Narrative target length: 320 to 600 words of rich, rigorous, crystal-clear structured prose enriched with semantic HTML visual emphasis: ` +
    `<mark class="bg-amber-100 text-amber-950 px-1 rounded font-semibold"> (core concepts/findings), ` +
    `<mark class="bg-sky-100 text-sky-950 px-1 rounded font-semibold"> (mechanisms/methods), ` +
    `<mark class="bg-emerald-100 text-emerald-950 px-1 rounded font-semibold"> (evidence/metrics), ` +
    `<mark class="bg-rose-100 text-rose-950 px-1 rounded font-semibold"> (caveats/limitations), plus LaTeX ($...$) and <strong>. ` +
    `Post-test rule: Choose 2 to 5 multiple-choice questions dynamically matching the sub-topic complexity (2 for foundational concepts, 3-5 for dense technical/empirical topics). Every question must have 4 plausible options, a 0-based correctIndex (0..3), and a brief explanatory rationale.`;

  const buildSubchapterPrompt = (provKey: string): string => {
    const excerpt = buildSmartSourceExcerpt(sourceText, provKey, combinedAnchors);
    return `STAGE 2 — PENJELASAN MENDALAM SUB-BAB TERPILIH & PAKET SOAL POST-TEST:

DOKUMEN UTAMA:
Judul: ${item.title}
Penulis: ${item.authors?.join(', ') || 'N/A'}

BAB INDUK:
Bab #${chapterNumber}: ${chapterTitle}
${plainIdea ? `Inti Bab: ${plainIdea}` : ''}
${siblingHeadings?.length ? `Daftar Sub-bab di Bab ini (hindari tumpang tindih dengan sub-bab lain):\n- ${siblingHeadings.join('\n- ')}` : ''}

SUB-BAB YANG HARUS DIJELASKAN SEKARANG:
Judul Sub-bab: ${subchapterHeading}
${outlineHint ? `Fokus Outline: ${outlineHint}` : ''}

${summaryContext ? `RINGKASAN EKSEKUTIF DOKUMEN (REFERENSI MAKRO):\n${summaryContext.slice(0, 2000)}\n` : ''}
TEKS SUMBER (KORPUS DOKUMEN):
${excerpt}

---
PETUNJUK:
1. Tulis "narrative" mendalam, terstruktur, dan kaya bukti (320–600 kata) khusus untuk sub-bab "${subchapterHeading}".
2. Susun array "postTest" berisi 2 hingga 5 soal pilihan ganda (tentukan jumlahnya sesuai kompleksitas materi sub-bab ini) untuk menguji pemahaman konseptual dan bukti materi sub-bab ini.
3. Seluruh teks narasi, soal, opsi jawaban, dan pembahasan wajib dalam bahasa ${targetLang.name} (${targetLang.localName}).

KEMBALIKAN HANYA JSON MURNI:
{
  "narrative": "...",
  "postTest": [
    {
      "question": "...",
      "options": ["...", "...", "...", "..."],
      "correctIndex": 0,
      "explanation": "..."
    }
  ]
}`;
  };

  const initialPrompt = buildSubchapterPrompt(activeProvider);
  const output = await callUniversalAi({
    provider: activeProvider,
    allowedProviders: ['gemini'],
    strictOrder: true,
    taskComplexity: 'deep',
    prompt: initialPrompt,
    promptBuilder: buildSubchapterPrompt,
    systemInstruction,
    jsonMode: true,
    maxTokens: 8192,
    temperature: 0.2,
    signal,
  });

  if (!output || !output.trim()) {
    throw new Error('AI did not return content for this sub-chapter.');
  }

  try {
    const parsed = parseCleanJsonSafe(output);
    const narrative = String(parsed?.narrative || '').trim();
    if (!narrative) {
      throw new Error('Missing narrative field in JSON response.');
    }
    return {
      narrative,
      postTest: normalizePostTestQuestions(parsed?.postTest),
    };
  } catch {
    const trimmed = output.trim();
    const narrativeMatch = trimmed.match(/"narrative"\s*:\s*"([\s\S]*?)(?:"\s*,\s*"postTest"|"\s*\})/);
    const recoveredNarrative = narrativeMatch?.[1]
      ? narrativeMatch[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim()
      : trimmed;
    return {
      narrative: recoveredNarrative || trimmed,
      postTest: [],
    };
  }
};

export interface ChapterFullExplainParams {
  item: LibraryItem;
  chapterNumber: number;
  chapterTitle: string;
  plainIdea?: string;
  subsections?: Array<{
    heading: string;
    outlineHint?: string;
  }>;
  sourceAnchorKeywords?: string[];
  insight?: ExplanationInsightData;
  provider?: string;
  language?: string;
  signal?: AbortSignal;
}

export interface ChapterFullExplainResult {
  chapterContent?: string;
  subsections: Array<{
    heading: string;
    narrative: string;
    postTest: ExplanationPostTestQuestion[];
  }>;
}

/**
 * STAGE 2B: Full Chapter Explanation Package
 * Explains an entire chapter and all of its sub-topics simultaneously in one comprehensive prompt,
 * generating narratives and adaptive post-tests for each sub-topic using the extracted document corpus.
 */
export const generateChapterFullExplanation = async (
  params: ChapterFullExplainParams
): Promise<ChapterFullExplainResult> => {
  const {
    item,
    chapterNumber,
    chapterTitle,
    plainIdea,
    subsections = [],
    sourceAnchorKeywords,
    insight,
    language,
    signal,
  } = params;

  const sourceText = await resolveLibrarySourceText(item, signal);
  const activeProvider = 'gemini';

  const activeLanguage = (
    language ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('xeenaps_preferred_explanation_language') : null) ||
    'en'
  ).toLowerCase().trim();

  const targetLang = LANGUAGE_CONFIG_MAP[activeLanguage] || LANGUAGE_CONFIG_MAP['en'];
  const summaryContext = resolveCompactExecutiveSummaryContext(insight);
  const subHeadings = subsections.map((s) => s.heading);
  const combinedAnchors = [
    ...(sourceAnchorKeywords || []),
    chapterTitle,
    ...subHeadings,
  ];

  const systemInstruction =
    `You are a Senior Academic Research Scholar & Cognitive Scaffolding Tutor. ` +
    `Your task is to explain ALL sub-topics of a specific chapter thoroughly and clearly in ONE comprehensive response, ` +
    `generating a deep narrative and adaptive post-test quiz questions for EACH sub-topic. ` +
    `Output MUST strictly be valid pure JSON matching the requested schema. ` +
    `MANDATORY LANGUAGE RULE: Generate all narratives, questions, options, and explanations in ${targetLang.name} (${targetLang.localName}). ${targetLang.instruction} ` +
    `STRICT GROUNDING: Every fact, metric, equation, and claim MUST come strictly from the uploaded source document. ` +
    `Narrative target length per sub-topic: 280 to 500 words of crisp, thorough, structured prose enriched with semantic HTML visual emphasis: ` +
    `<mark class="bg-amber-100 text-amber-950 px-1 rounded font-semibold"> (core concepts/findings), ` +
    `<mark class="bg-sky-100 text-sky-950 px-1 rounded font-semibold"> (mechanisms/methods), ` +
    `<mark class="bg-emerald-100 text-emerald-950 px-1 rounded font-semibold"> (evidence/metrics), ` +
    `<mark class="bg-rose-100 text-rose-950 px-1 rounded font-semibold"> (caveats/limitations), plus LaTeX ($...$) and <strong>. ` +
    `Post-test rule: Provide 2 to 3 multiple-choice questions per sub-topic testing conceptual mastery with 4 options, a 0-based correctIndex (0..3), and brief rationale.`;

  const buildChapterPrompt = (provKey: string): string => {
    const excerpt = buildSmartSourceExcerpt(sourceText, provKey, combinedAnchors);
    const subtopicsListText =
      subsections.length > 0
        ? subsections
            .map(
              (s, i) =>
                `${i + 1}. Judul: "${s.heading}"${s.outlineHint ? ` (Fokus: ${s.outlineHint})` : ''}`
            )
            .join('\n')
        : `1. Pembahasan Utama Bab: "${chapterTitle}"`;

    return `STAGE 2B — PENJELASAN MENDALAM SELURUH TOPIK / SUB-BAB DALAM BAB INI SEKALIGUS:

DOKUMEN UTAMA:
Judul: ${item.title}
Penulis: ${item.authors?.join(', ') || 'N/A'}

BAB YANG DIJELASKAN:
Bab #${chapterNumber}: ${chapterTitle}
${plainIdea ? `Inti Bab: ${plainIdea}` : ''}

DAFTAR SUB-TOPIK YANG WAJIB DIJELASKAN:
${subtopicsListText}

${summaryContext ? `RINGKASAN EKSEKUTIF DOKUMEN:\n${summaryContext.slice(0, 2000)}\n` : ''}
TEKS SUMBER (KORPUS DOKUMEN):
${excerpt}

---
PETUNJUK:
1. Jelaskan SEMUA sub-topik di atas satu per satu secara komprehensif dalam array "subsections" (masing-masing 280–500 kata).
2. Untuk tiap sub-topik, tulis "narrative" mendalam dan sertakan array "postTest" (2-3 soal pilihan ganda).
3. Seluruh teks narasi, soal, opsi jawaban, dan pembahasan wajib dalam bahasa ${targetLang.name} (${targetLang.localName}).

KEMBALIKAN HANYA JSON MURNI:
{
  "chapterOverview": "...",
  "subsections": [
    {
      "heading": "Judul Sub-topik persis seperti di daftar",
      "narrative": "...",
      "postTest": [
        {
          "question": "...",
          "options": ["...", "...", "...", "..."],
          "correctIndex": 0,
          "explanation": "..."
        }
      ]
    }
  ]
}`;
  };

  const initialPrompt = buildChapterPrompt(activeProvider);
  const output = await callUniversalAi({
    provider: activeProvider,
    allowedProviders: ['gemini'],
    strictOrder: true,
    taskComplexity: 'deep',
    prompt: initialPrompt,
    promptBuilder: buildChapterPrompt,
    systemInstruction,
    jsonMode: true,
    maxTokens: 16384,
    temperature: 0.2,
    signal,
  });

  if (!output || !output.trim()) {
    throw new Error('AI did not return content for this chapter.');
  }

  const parsed = parseCleanJsonSafe(output);
  const rawSubsections = Array.isArray(parsed?.subsections) ? parsed.subsections : [];
  const normalizedSubsections = rawSubsections.map((s: any, idx: number) => {
    const rawHeading = String(s?.heading || subsections[idx]?.heading || `Topic ${idx + 1}`).trim();
    const narrative = String(s?.narrative || '').trim();
    return {
      heading: rawHeading,
      narrative,
      postTest: normalizePostTestQuestions(s?.postTest),
    };
  });

  return {
    chapterContent:
      typeof parsed?.chapterOverview === 'string' ? parsed.chapterOverview.trim() : undefined,
    subsections: normalizedSubsections,
  };
};

