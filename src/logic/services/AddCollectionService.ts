import { LibraryItem, RecommendedVideoData, GalleryImageItem } from '@logic/types';
import { callUniversalAi, extractCleanJson } from "./universalAiService";
import { getSupportingReferencesStructuredFrontend } from "./LiteratureService";
import { searchYouTubeVideos, synthesizePedagogicalQuery } from "./youtubeSearchService";
import { searchImages, synthesizeVisualQuery, extractCoreTopicWords } from "./imageSearchService";
import { isSameArticleAsLibraryItem, formatReferenceCitationText } from '../../modules/library/utils/libraryReferenceMapper';
import { sanitizeAndDeduplicateKeyqueries } from '../utils/keyqueriesUtils';

/**
 * AddCollectionService - Metadata Extraction via AI Proxy (GROQ/GEMINI/GLM/OPENROUTER).
 * FOCUS: Verbatim abstract extraction, Parenthetical Harvard citations, mandatory classification enrichment,
 * and synthesizing targeted queries for literature, YouTube videos, and Dual Coding visuals.
 * IMPORTANT: This service acts ONLY as a Librarian. It does NOT fill Insight fields (Summary, Strength, etc.).
 */
export const extractMetadataWithAI = async (
  textSnippet: string, 
  existingData: Partial<LibraryItem> = {}, 
  signal?: AbortSignal,
  providerOverride?: string
): Promise<Partial<LibraryItem> & { literatureQuery?: string; youtubeQuery?: string; imageQuery?: string; keyqueries?: string[] }> => {
  try {
    const normalizedOverride = providerOverride?.trim().toLowerCase();
    const truncatedSnippet = textSnippet.substring(0, 7500);

    const categories = [
      "Algorithm", "Blog Post", "Book", "Book Chapter", "Business Report", "Case Report", "Case Series", 
      "Checklist", "Checklist Model", "Clinical Guideline", "Conference Paper", "Course Module", "Dataset", 
      "Dissertation", "Exam Bank", "Form", "Framework", "Guideline (Non-Clinical)", "Idea Draft", "Image", 
      "Infographic", "Journal Entry", "Lecture Note", "Magazine Article", "Manual", "Meeting Note", "Memo", 
      "Meta-analysis", "Mindmap", "Model", "Newspaper Article", "Original Research", "Podcast", "Policy Brief", 
      "Preprint", "Presentation Slide", "Proceedings", "Project Document", "Proposal", "Protocol", "Rapid Review", 
      "Reflection", "Review Article", "Scoping Review", "Standard Operating Procedure (SOP)", "Study Guide", 
      "Syllabus", "Summary", "Systematic Review", "Teaching Material", "Technical Report", "Template", "Thesis", 
      "Toolkit", "Video", "Web Article", "Webpage Snapshot", "White Paper", "Working Paper", "Other"
    ];

    const prompt = `ACT AS AN EXPERT SENIOR ACADEMIC LIBRARIAN (XEENAPS AI LIBRARIAN). 
    YOUR TASK IS TO ORGANIZE AND CLEAN THE METADATA FOR A LIBRARY ENTRY BASED ON THE PROVIDED TEXT.

    --- ROBUST MANDATORY WORKFLOW ---
    1. LIBRARIAN ROLE: Identify Title, Authors, Publisher, Year, and technical identifiers STRICTLY from the uploaded/provided TEXT SNIPPET itself.
       - PUBLISHER: Identify the publishing entity, academic press, journal, university/institution, or author organization if inferrable from the document header/footer. Leave empty ("") if truly unknown.
       - STRICT DOCUMENT-ONLY IDENTIFIER GROUNDING (CRITICAL): ONLY extract "doi", "isbn", "issn", "pmid", "arxivId", "journalName", "volume", "issue", and "pages" if they EXPLICITLY belong to THIS document itself. NEVER guess or recall a DOI/identifier from memory, and NEVER take a DOI or journal name from an inline citation, slide footnote, "Adapted from / Sumber", or bibliography/references list! If this document is a Lecture Note, Teaching Material, Presentation Slide, Course Module, Study Guide, Syllabus, or unpublished note without its own explicit DOI/journal metadata, you MUST return "" for those identifier/journal fields.
    2. GAP-FILLING: Use "EXISTING_DATA" as core facts. Fill ONLY fields that are empty ("") or "N/A".
    3. MANDATORY CLASSIFICATION (CRITICAL):
       - KEYWORDS: You MUST provide EXACTLY 7 relevant keywords.
       - LABELS: You MUST provide EXACTLY 5 thematic labels.
       - TOPIC & SUBTOPIC: You MUST determine a clear high-level Topic (e.g. "Artificial Intelligence", "Molecular Biology", "Pedagogy") and a specific Sub-Topic. Never leave Topic or Sub-Topic empty!
       - CATEGORY: You MUST analyze the content and CHOOSE EXACTLY ONE CATEGORY FROM THE APPROVED LIST BELOW. YOU MUST PICK THE ONE THAT BEST DESCRIBES THE CONTENT. DO NOT CREATE NEW CATEGORIES.
    4. YOUTUBE SPECIAL HANDLING (CRITICAL):
       - If the TEXT SNIPPET contains "YOUTUBE_METADATA:", you MUST:
         * Set "publisher" to "Youtube" verbatim.
         * Set "category" to "Video" verbatim.
         * Extract the Channel name and put it as the ONLY entry in the "authors" array.
         * Extract the upload date to fill "year" (YYYY) and "fullDate" (DD MMM YYYY).
    5. VERBATIM ABSTRACT OR GENERAL SUMMARY FALLBACK (CRITICAL):
       - IF the "TEXT SNIPPET" contains an explicit "ABSTRACT" section, EXTRACT that abstract verbatim as written without paraphrasing.
       - IF NO explicit "ABSTRACT" section is found (for example: lecture slides, teaching material, course module, book chapter, general notes, or non-journal documents), DO NOT leave "abstract" empty: instead, write a clear, accurate, factual GENERAL SUMMARY ("ringkasan umum") summarizing the core topic, key points, and scope strictly based on what is actually written in the "TEXT SNIPPET" (written in the same language as the source document). NEVER invent facts outside the text.
       - FORMATTING: Use <b> tag for sub-headers and <br/> for line breaks.
       - EMPHASIS: Use <b><i> tags for key findings or core concepts.
    6. SMART INDEXING (mainInfo - CRITICAL):
       - Analyze the "TEXT SNIPPET" and all data in "EXISTING_DATA".
       - Create a list of Technical Nouns, Scientific Terms, and Key Concepts.
       - STRICT FILTRATION: Remove all Verbs, Conjunctions, Irrelevant characters, Person Names, and general/common words.
       - LENGTH: Max 1000 characters of clean, space-separated terms. This is used for Smart Searching.
    6b. HIDDEN KEYQUERIES (keyqueries - SEARCH-ONLY INDEX - CRITICAL):
       - Generate 10 to 18 unique searchable terms/phrases from the TEXT SNIPPET covering technical nomenclature, scientific synonyms, domain acronyms, research methods, instruments/tests, variables/constructs, and key methodological action verbs.
       - STRICT ZERO DUPLICATION: Do NOT repeat ANY word that already appears in "title", "authors", "topic", "subTopic", "publisher", "journalName", "category", "keywords", or "labels" (or in EXISTING_DATA). Only include NEW search terms that help retrieve this work!
       - STRICT LENGTH BUDGET: Return an array of concise unique terms/phrases whose total joined length is STRICTLY <= 380 characters.
    7. TARGETED SEARCH QUERIES (CRITICAL — ULTRA-CONCISE CORE SUBJECT ONLY):
       - First mentally distill the ONE primary core subject/phenomenon of this work into 1 to 4 words (e.g. "Information Overload", "Cognitive Load Theory", "Transformer Architecture"). STRICTLY strip poetic/metaphorical title phrases (e.g. NEVER copy "Drowning in the flood of information") and NEVER include study methodology words ("meta-analysis", "systematic review", "comparative study", "empirical study").
       - "literatureQuery": The pure core subject concept ONLY (2 to 4 words, e.g. "Information Overload"), OR at most two core variables joined by AND (e.g. "Information Overload AND mental health"). Do NOT blindly append "Theory" or "Concept" unless it is literally the established proper name of a theory (so empirical/meta-analysis papers are not excluded).
       - "youtubeQuery": Core subject concept + ONE concise pedagogical word ("explained" or "lecture", e.g. "Information Overload explained"). Maximum 4-5 words total.
       - "imageQuery": Core subject concept + ONE contextual structural visual qualifier chosen for the subject ("diagram", "conceptual model", "framework", "flowchart", or "architecture", e.g. "Information Overload conceptual model"). Only include "Theory" when the subject is literally a named theory.
    8. STRICT RULE: DO NOT fill "summary", "strength", "weakness", "researchMethodology", "unfamiliarTerminology", "supportingReferences", "videoRecommendation", or "quickTipsForYou".
    9. NO HTML ENTITIES (CRITICAL): ALWAYS output human-readable literal characters. DO NOT use HTML entities like &amp;, &quot;, &lt;, or &gt; in your JSON values. Convert them to their literal character equivalents (e.g., use "&" instead of "&amp;").
    --------------------------

    APPROVED CATEGORY LIST:
    ${categories.join(", ")}

    EXISTING_DATA:
    ${JSON.stringify(existingData)}

    TEXT SNIPPET:
    ${truncatedSnippet}

    EXPECTED JSON OUTPUT (RAW JSON ONLY - properly escape all double quotes \\" and newlines \\n inside string values):
    {
      "title": "Official Title",
      "authors": ["Author 1", "Author 2"],
      "year": "YYYY",
      "publisher": "Publisher Name",
      "doi": "DOI",
      "isbn": "ISBN",
      "issn": "ISSN",
      "pmid": "PMID",
      "arxivId": "arXiv ID",
      "journalName": "Journal Name",
      "volume": "Vol",
      "issue": "No",
      "pages": "pp-pp",
      "category": "Must choose exactly from the Approved List provided above.",
      "topic": "General Topic",
      "subTopic": "Specific Sub-Topic",
      "abstract": "HTML formatted verbatim abstract",
      "mainInfo": "Clean technical noun-based index string (Max 1000 chars)",
      "keywords": ["tag1", "tag2", "tag3", "tag4", "tag5", "tag6", "tag7"],
      "labels": ["label1", "label2", "label3", "label4", "label5"],
      "keyqueries": ["unique_nomenclature_1", "acronym_or_method", "key_variable_or_verb"],
      "literatureQuery": "Ultra-short core subject concept (2-4 words, e.g. Information Overload)",
      "youtubeQuery": "Core subject concept + explained/lecture (max 5 words)",
      "imageQuery": "Core subject concept + diagram/conceptual model/framework/architecture"
    }`;

    const response = await callUniversalAi({
      provider: normalizedOverride || 'groq',
      allowedProviders: normalizedOverride
        ? [normalizedOverride, 'groq', 'openrouter', 'gemini']
        : ['groq', 'openrouter', 'gemini'],
      strictOrder: !normalizedOverride,
      prompt,
      jsonMode: true,
      signal,
    });
    if (!response) return {};

    const cleanJson = extractCleanJson(response);

    try {
      const parsed = JSON.parse(cleanJson);
      const merged: any = { ...parsed };
      Object.keys(existingData).forEach(key => {
        const val = (existingData as any)[key];
        
        // Priority logic: Category and mainInfo are strictly AI territory.
        if (key === 'category' || key === 'mainInfo') return;

        if (val && val !== "" && val !== "N/A" && (!Array.isArray(val) || val.length > 0)) {
          merged[key] = val;
        }
      });

      const resolvedKeywordsForDedup = Array.isArray(merged.keywords)
        ? merged.keywords
        : typeof merged.keywords === 'string'
          ? (merged.keywords as string).split(',').map((k: string) => k.trim()).filter(Boolean)
          : [];
      const resolvedLabelsForDedup = Array.isArray(merged.labels)
        ? merged.labels
        : typeof merged.labels === 'string'
          ? (merged.labels as string).split(',').map((k: string) => k.trim()).filter(Boolean)
          : [];
      merged.keyqueries = sanitizeAndDeduplicateKeyqueries(merged.keyqueries, {
        title: merged.title,
        authors: Array.isArray(merged.authors) ? merged.authors : [],
        year: merged.year ? String(merged.year) : '',
        topic: merged.topic,
        subTopic: merged.subTopic,
        publisher: merged.publisher,
        journalName: merged.journalName,
        category: merged.category,
        doi: merged.doi,
        issn: merged.issn,
        isbn: merged.isbn,
        pmid: merged.pmid,
        arxivId: merged.arxivId,
        bibcode: merged.bibcode,
        keywords: resolvedKeywordsForDedup,
        labels: resolvedLabelsForDedup,
      });

      // SYNC ENRICHMENT (0% GAS): Parallel fetch for Literature Articles, YouTube Videos, and Dual Coding Visuals
      try {
        const normalizedKeywords = Array.isArray(merged.keywords)
          ? merged.keywords
          : typeof merged.keywords === 'string'
            ? (merged.keywords as string).split(',').map((k: string) => k.trim()).filter(Boolean)
            : [];
            
        const coreFallback = extractCoreTopicWords(merged.topic || merged.title || '', normalizedKeywords);
        const litQuery = (merged.literatureQuery || '').trim() || coreFallback;
        const ytQuery = (merged.youtubeQuery || '').trim() || synthesizePedagogicalQuery(merged.topic || merged.title || '', normalizedKeywords);
        const imgQuery = (merged.imageQuery || '').trim() || synthesizeVisualQuery(merged.topic || merged.title || '', normalizedKeywords, 'diagram');

        // 1. Parallel Literature Reference Search (OpenAlex with rich metadata: OA, citations, year, etc.)
        const selfRefExclude = {
          id: merged.id,
          doi: merged.doi,
          title: merged.title,
          identifiers: merged.identifiers,
        };
        const fetchRefPromise = litQuery 
          ? getSupportingReferencesStructuredFrontend(litQuery, 5, selfRefExclude) 
          : Promise.resolve({ structured: [], legacy: [] });

        // 2. Parallel YouTube Video Search (Top 3 Candidates)
        const fetchVideoPromise = ytQuery ? (async () => {
          const primaryRes = await searchYouTubeVideos({
            query: ytQuery,
            synthesizePedagogical: !merged.youtubeQuery,
            keywords: normalizedKeywords,
            signal
          });
          const primaryValid = (primaryRes?.candidates || []).filter(c => c.isEmbeddable !== false);
          if (primaryValid.length > 0 || !merged.title) {
            return primaryRes;
          }
          return await searchYouTubeVideos({
            query: merged.title,
            synthesizePedagogical: true,
            keywords: normalizedKeywords,
            signal
          });
        })() : Promise.resolve(null);

        // 3. Parallel Image Search (Dual Coding Diagrams)
        const fetchImagePromise = imgQuery ? searchImages({
          query: imgQuery,
          limit: 6,
          synthesizeVisual: false,
          signal
        }) : Promise.resolve(null);

        const [refResult, videoResult, imageResult] = await Promise.allSettled([
          fetchRefPromise, 
          fetchVideoPromise, 
          fetchImagePromise
        ]);

        let finalRefs: string[] = [];
        let finalStructuredRefs: any[] = [];
        if (refResult.status === 'fulfilled' && refResult.value) {
          finalStructuredRefs = (refResult.value.structured || []).filter(
            (art: any) => !isSameArticleAsLibraryItem(selfRefExclude, art)
          );
          finalRefs = finalStructuredRefs.map(formatReferenceCitationText);
        }

        let topVideoUrl = "";
        let top3Videos: RecommendedVideoData[] = [];
        if (videoResult.status === 'fulfilled' && videoResult.value?.candidates) {
          const allCandidates = videoResult.value.candidates;
          const validCandidates = allCandidates.filter(c => c.isEmbeddable !== false);
          const selectedPool = validCandidates.length > 0 ? validCandidates : allCandidates;
          top3Videos = selectedPool.slice(0, 3).map(c => ({
            videoId: c.videoId,
            title: c.title,
            channelTitle: c.channelTitle,
            durationFormatted: c.durationFormatted,
            embedUrl: c.embedUrl || `https://www.youtube.com/embed/${c.videoId}`
          }));
          if (top3Videos.length > 0) {
            topVideoUrl = top3Videos[0].embedUrl;
          }
        }

        let galleryImages: GalleryImageItem[] = [];
        let topImageUrl = "";
        if (imageResult.status === 'fulfilled' && imageResult.value?.candidates) {
          galleryImages = imageResult.value.candidates.slice(0, 4).map(img => ({
            id: img.id,
            title: img.title,
            url: img.url,
            thumbnailUrl: img.thumbnailUrl || img.url,
            sourceUrl: img.sourceUrl,
            sourceTitle: img.sourceTitle || img.provider,
            provider: img.provider,
            isPinned: false
          }));
          if (galleryImages.length > 0) {
            topImageUrl = galleryImages[0].thumbnailUrl || galleryImages[0].url;
          }
        }

        merged.supportingReferences = {
          structuredReferences: finalStructuredRefs,
          references: finalRefs,
          videoUrl: topVideoUrl,
          videos: top3Videos,
          images: galleryImages,
          queries: {
            literatureQuery: litQuery,
            youtubeQuery: ytQuery,
            imageQuery: imgQuery
          }
        };

        if (topVideoUrl && !merged.youtubeId) {
          merged.youtubeId = topVideoUrl;
        }

        if (topImageUrl && !merged.imageView) {
          merged.imageView = topImageUrl;
        }

      } catch (e) {
        console.warn("Parallel enrichment failed, continuing with core metadata:", e);
      }

      return merged;
    } catch (e) {
      console.error('JSON Parse Error:', e);
      throw new Error('AI returned malformed JSON metadata. Please retry or switch AI provider.');
    }
  } catch (error) {
    console.error('Extraction Failed:', error);
    throw error;
  }
};

/**
 * Lightweight AI metadata & query enrichment for manual/non-extracted entries at Register Item time.
 * Never overwrites fields already entered by the user; generates hidden deduplicated `keyqueries`,
 * targeted search queries (`literatureQuery`, `youtubeQuery`, `imageQuery`), and fills empty classification gaps.
 */
export const enrichMetadataFromFormFields = async (
  existingData: Partial<LibraryItem> & {
    journalName?: string;
    keywords?: string[];
    labels?: string[];
    keyqueries?: string[];
  },
  signal?: AbortSignal,
  providerOverride?: string
): Promise<Partial<LibraryItem> & { literatureQuery?: string; youtubeQuery?: string; imageQuery?: string; keyqueries?: string[]; keywords?: string[]; labels?: string[] }> => {
  const snippetParts = [
    existingData.title ? `Title: ${existingData.title}` : '',
    Array.isArray(existingData.authors) && existingData.authors.length > 0
      ? `Authors: ${existingData.authors.join(', ')}`
      : '',
    existingData.topic ? `Topic: ${existingData.topic}` : '',
    existingData.subTopic ? `Sub-Topic: ${existingData.subTopic}` : '',
    existingData.category ? `Category: ${existingData.category}` : '',
    existingData.publisher ? `Publisher: ${existingData.publisher}` : '',
    existingData.journalName ? `Journal: ${existingData.journalName}` : '',
    existingData.year ? `Year: ${existingData.year}` : '',
    Array.isArray(existingData.keywords) && existingData.keywords.length > 0
      ? `Keywords: ${existingData.keywords.join(', ')}`
      : '',
    Array.isArray(existingData.labels) && existingData.labels.length > 0
      ? `Labels: ${existingData.labels.join(', ')}`
      : '',
    existingData.abstract
      ? `ABSTRACT:\n${String(existingData.abstract).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`
      : '',
  ].filter(Boolean);

  if (snippetParts.length === 0) return {};

  const normalizedOverride = providerOverride?.trim().toLowerCase();
  const prompt = `ACT AS AN EXPERT ACADEMIC LIBRARIAN (XEENAPS AI LIBRARIAN).
  YOU ARE ENRICHING SEARCH INDEXING AND TARGETED DISCOVERY QUERIES FOR AN ENTRY REGISTERED WITH MANUAL METADATA.

  EXISTING_DATA:
  ${JSON.stringify(existingData)}

  METADATA_SUMMARY:
  ${snippetParts.join('\n').slice(0, 5000)}

  RULES:
  1. GAP-FILLING ONLY: Never alter fields already filled in EXISTING_DATA. Only fill empty fields if helpful:
     - "category": Pick best match ONLY if EXISTING_DATA.category is empty.
     - "topic" & "subTopic": Fill ONLY if empty.
     - "keywords": Provide up to 7 keywords ONLY if EXISTING_DATA.keywords is empty.
     - "labels": Provide up to 5 labels ONLY if EXISTING_DATA.labels is empty.
     - "mainInfo": Clean technical nouns/terms string (max 800 chars).
  2. HIDDEN KEYQUERIES (keyqueries - SEARCH-ONLY INDEX - CRITICAL):
     - Generate 10 to 18 unique searchable terms/phrases covering technical nomenclature, synonyms, acronyms, methods/instruments, variables, and methodological verbs relevant to this work.
     - STRICT ZERO DUPLICATION: Do NOT repeat ANY word appearing in title, authors, topic, subTopic, publisher, journalName, category, keywords, or labels in EXISTING_DATA.
     - Total joined length STRICTLY <= 380 characters.
  3. TARGETED SEARCH QUERIES:
     - "literatureQuery": Core subject concept ONLY (2 to 4 words, or 2 concepts joined by AND).
     - "youtubeQuery": Core subject concept + "explained" or "lecture" (max 5 words).
     - "imageQuery": Core subject concept + visual qualifier ("diagram", "conceptual model", "framework", "flowchart", or "architecture").

  EXPECTED JSON OUTPUT (RAW JSON ONLY):
  {
    "category": "",
    "topic": "",
    "subTopic": "",
    "mainInfo": "",
    "keywords": [],
    "labels": [],
    "keyqueries": [],
    "literatureQuery": "",
    "youtubeQuery": "",
    "imageQuery": ""
  }`;

  const response = await callUniversalAi({
    provider: normalizedOverride || 'groq',
    allowedProviders: normalizedOverride
      ? [normalizedOverride, 'groq', 'openrouter', 'gemini']
      : ['groq', 'openrouter', 'gemini'],
    strictOrder: !normalizedOverride,
    prompt,
    jsonMode: true,
    signal,
  });

  if (!response) return {};

  const parsed = JSON.parse(extractCleanJson(response));
  const mergedKeywords =
    Array.isArray(existingData.keywords) && existingData.keywords.length > 0
      ? existingData.keywords
      : Array.isArray(parsed.keywords)
        ? parsed.keywords
        : [];
  const mergedLabels =
    Array.isArray(existingData.labels) && existingData.labels.length > 0
      ? existingData.labels
      : Array.isArray(parsed.labels)
        ? parsed.labels
        : [];

  const cleanKeyqueries = sanitizeAndDeduplicateKeyqueries(parsed.keyqueries, {
    title: existingData.title,
    authors: Array.isArray(existingData.authors) ? existingData.authors : [],
    year: existingData.year ? String(existingData.year) : '',
    topic: existingData.topic || parsed.topic,
    subTopic: existingData.subTopic || parsed.subTopic,
    publisher: existingData.publisher,
    journalName: existingData.journalName,
    category: existingData.category || parsed.category,
    doi: existingData.doi,
    issn: existingData.issn,
    isbn: existingData.isbn,
    pmid: existingData.pmid,
    arxivId: existingData.arxivId,
    bibcode: existingData.bibcode,
    keywords: mergedKeywords,
    labels: mergedLabels,
  });

  return {
    category: existingData.category || parsed.category || '',
    topic: existingData.topic || parsed.topic || '',
    subTopic: existingData.subTopic || parsed.subTopic || '',
    mainInfo: existingData.mainInfo || parsed.mainInfo || '',
    keywords: mergedKeywords,
    labels: mergedLabels,
    keyqueries: cleanKeyqueries,
    literatureQuery: String(parsed.literatureQuery || '').trim(),
    youtubeQuery: String(parsed.youtubeQuery || '').trim(),
    imageQuery: String(parsed.imageQuery || '').trim(),
  };
};