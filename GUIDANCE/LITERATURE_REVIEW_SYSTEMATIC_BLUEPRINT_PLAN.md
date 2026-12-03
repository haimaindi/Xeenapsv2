# Systematic & Literature Review Blueprint Architecture Plan (Rayyan-Grade Screening + Evidence Synthesis Workbench)

> **Status:** Approved Master Architectural Blueprint & Implementation Reference  
> **Target Stack:** React 19 + TypeScript + Vite SPA | Supabase PostgreSQL (Free Tier) | Tigris S3 Storage (Free Tier) | Vercel Hobby (Free Tier) | Multi-Provider AI (`universalAiService.ts`)  
> **Compliance:** `AGENTS.md`, `GUIDANCE/DatabaseRule.md`, `GUIDELINE/CALM_ENTERPRISE_UI_UX_GUIDELINE.md`, Pure Tailwind CSS v3.3.5 (`rem` units only, no `px`, no arbitrary values `[...]`, no `locales/`).

---

## 1. Core Philosophy & Product Positioning

This module is **not** a one-click auto-essay generator that fabricates academic prose and destroys researcher credibility. Instead, it is a **Systematic Review Screening & Evidence Blueprint Workbench** designed to:
1. **Match Rayyan's Screening Rigor:** Handle 1,000+ candidate abstracts via fast, zero-AI database filtering, keyword inclusion/exclusion highlighting, duplicate detection, structured exclusion reasons, and transparent PRISMA audit counts.
2. **Surpass Rayyan in Deep Full-Text Synthesis:** Leverage Xeenaps's local PDF extraction (`localExtractorService.ts`), Tigris S3 storage, and deterministic CSL citation engine (`cslEngineService.ts`) to convert curated full-text PDFs into reusable, evidence-verified **Study Cards** and **Thematic Research Blueprints** (Consensus, Contradictions, Methodological Gaps, Writing Outlines, and Evidence Matrices).
3. **Preserve Researcher Credibility:**
   - **Corpus Whitelist Only:** AI may only cite paper IDs explicitly present in the project's `Include` corpus.
   - **Null Over Guessing:** Any unreported study attribute (e.g., sample size, country, design) must be recorded as `null` / `"Not reported"`—never guessed.
   - **Manual Override Lock (`manual_locked`):** Human researcher edits to any Study Card field are locked and never overwritten by subsequent AI re-extractions.
   - **Transparent Evidence & Coverage:** Every extracted quote is checked programmatically against the raw S3 document text (`[PAGE N]` markers), with `verified: true/false` status and `full_text` vs `abstract_only` coverage ratio displayed openly.

---

## 2. Hard Architectural Boundaries & Free-Tier Guardrails

### 2.1 Strict Input Eligibility for Deep Full-Text Review (Library Rule)
- **Allowed for Full-Text Extraction from Library:**
  1. **Uploaded PDF** (`source = 'FILE'`, `format = 'PDF'`, valid `extractedJsonId`).
  2. **Public Google Drive PDF Link** (`drive.google.com/file/d/...` extracted via `/api/fetch-public-doc` + `urlDocumentService.ts`, having valid `extractedJsonId` and PDF `[PAGE N]` structure).
- **Important Root-Cause Fix Required in `LibraryForm.tsx`:**
  - Previously, `LibraryForm.tsx` forced `format: FileFormat.URL` for all items added via the `LINK` tab even when `extractFromPublicUrl` downloaded a binary `application/pdf` from Google Drive.
  - **Fix:** Preserve `detectedRemoteFormat` (`FileFormat.PDF` when `contentType` includes `pdf` or `fileName` ends with `.pdf`) so Google Drive PDFs save cleanly with `format = 'PDF'`. Keep backward compatibility via `isLibraryItemReviewPdfEligible(item)` in `reviewEligibilityUtils.ts` so legacy Google Drive PDF records (`url` includes `drive.google.com/file/` + non-empty `extractedJsonId`) also qualify.
- **Explicitly Excluded from Automatic Full-Text Scraping:** Publisher DOI/PMID pages with anti-bot protection or paywalls remain metadata/abstract-only (`TIER B` in `/api/fetch-public-doc.ts`), avoiding unreliable headless scraping failures.

### 2.2 Separation of Concerns: `library_items` vs `review_items` vs `library_study_cards`
1. **`library_items` Remains Pure (1-by-1 Curated Library):**
   - Bulk-imported `.ris` / `.bib` / `.csv` records **must never** pollute `library_items`.
   - Bulk imports live strictly inside the **Review Project Screening Workspace (`review_items`)** with `source_origin` (`import_ris`, `import_bib`, `import_csv`, `find_article`) and `pdf_eligibility = 'abstract_only'`. If screened as `Include`, the user can later attach a matching PDF from Library.
2. **One-Door Study Card JSON (`library_study_cards`) Separate from `Explanation` Tab:**
   - Tab `Explanation` (`explanationInsightService.ts`) is pedagogical/explanatory; keeping `library_study_cards` completely separate prevents prompt contamination, overclaiming, and underclaiming.
   - Triggered **strictly via one door**: inside a Literature Review project when the user clicks the explicit **"Extract Study Cards"** button (never auto-fired silently on upload or "Add to Review").
   - Once created for a `library_item_id`, the Study Card is stored permanently in Supabase and reused across all future Literature Review projects (**0 duplicate AI calls**).

### 2.3 Free-Tier Deployment Constraints (Vercel Hobby + Supabase Free + Tigris Free)
1. **Vercel Hobby (Free):**
   - Serverless functions are capped at **12 routes** (the `/api/` directory already contains 15 files, so **ZERO new `/api/*` files** may be added for Literature Review).
   - `/api/gemini/generate.ts` enforces a `45s–55s` server request timeout ceiling (`sdkTimeoutMs <= 45000`). Therefore:
     - All AI extraction queues and Map-Reduce synthesis loops **must run client-side in the browser** with sequential pacing, checkpoint persistence in Supabase, and **Pause / Resume** support.
     - Prompt batches are strictly bounded (**1 PDF per extraction call**; **max 15 Study Cards per blueprint synthesis batch**) so every request finishes well inside 45 seconds.
2. **Supabase Free (500 MB DB, 2 GB Egress/month, 1,000-row PostgREST cap):**
   - Never rely on `App.tsx`'s unpaginated `fetchLibraryFromSupabase()` (which truncates at 1,000 rows and wastes egress).
   - Literature Review must query `review_projects`, `review_items`, `library_study_cards`, and `review_themes` directly with server-side pagination, `.in('id', ...)` batch lookups, and picker modals using `fetchLibraryPaginatedFromSupabase`.
3. **Tigris S3 Free (~5 GB storage, Class A/B operation limits):**
   - **Do NOT** store thousands of tiny individual Study Card JSON files in Tigris (prevents thousands of `PutObject`/`GetObject` Class A/B requests).
   - Keep raw PDFs + extracted `.txt` (`extractedJsonId`) in Tigris (`s3StorageService.ts`), and store compact Study Card JSON rows (~2–4 KB each) directly in PostgreSQL (`library_study_cards`).

---

## 3. Relational Database Schema (`/database/literature_review.sql`)

All tables follow `AGENTS.md` and `GUIDANCE/DatabaseRule.md`: idempotent DDL (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`), explicit `DROP CONSTRAINT IF EXISTS` + `FOREIGN KEY ... ON DELETE CASCADE ON UPDATE CASCADE`, 8 audit trail columns (`created_datetime`, `updated_datetime`, `created_at`, `created_by`, `created_timezone`, `updated_at`, `updated_by`, `updated_timezone`), `pg_trgm` / B-tree indexes, and RLS policy `created_by = 'admin-01'`.

### 3.1 `public.review_projects`
Master project registry.
- Columns: `id (TEXT PK)`, `title`, `label`, `review_type ('Systematic' | 'Scoping' | 'Narrative')`, `central_question`, `topic`, `inclusion_criteria`, `exclusion_criteria`, `include_keywords (TEXT[])`, `exclude_keywords (TEXT[])`, `citation_style (VARCHAR(64) DEFAULT 'apa')`, `status ('Screening' | 'Extracting' | 'Synthesizing' | 'Completed')`, `review_json_id`, `storage_node_url`, `is_favorite`, `search_all`, + 8 audit columns.

### 3.2 `public.review_items`
Per-project screening & corpus membership table (Rayyan workspace).
- Columns: `id (TEXT PK)`, `project_id (TEXT FK -> review_projects.id CASCADE)`, `library_item_id (TEXT NULL FK -> library_items.id? Note: library_items.id is UUID in SQL, while some legacy callers cast text—store library_item_id TEXT without brittle cross-type FK or handle safe cascade in app & index cleanly)`, `source_origin ('library' | 'import_ris' | 'import_bib' | 'import_csv' | 'find_article')`, `pdf_eligibility ('upload_pdf' | 'gdrive_pdf' | 'abstract_only')`, `title`, `authors (TEXT[])`, `year`, `journal_name`, `doi`, `pmid`, `arxiv_id`, `url`, `abstract`, `keywords (TEXT[])`, `screening_status ('Undecided' | 'Include' | 'Exclude' | 'Maybe')`, `exclusion_reason`, `is_duplicate`, `duplicate_of_id`, `reviewer_notes`, `theme_id`, `custom_tags (TEXT[])`, `search_all`, + 8 audit columns.
- Unique index: `(project_id, library_item_id)` partial unique where `library_item_id IS NOT NULL AND library_item_id <> ''` to prevent adding the exact same Library PDF twice to one review.

### 3.3 `public.library_study_cards`
Canonical, reusable Study Card JSON per `library_item_id` (or per `review_item_id` if abstract-only card).
- Columns: `id (TEXT PK)`, `library_item_id (TEXT UNIQUE)`, `coverage_type ('full_text' | 'abstract_only')`, `confidence_level ('high' | 'medium' | 'low')`, `extraction_status ('pending' | 'processing' | 'done' | 'failed')`, `extraction_error`, `manual_locked (BOOLEAN DEFAULT false)`, `research_question`, `study_design`, `methodology`, `sample_scope`, `context_country`, `variables_or_intervention`, `key_findings (JSONB '[]')`, `limitations (JSONB '[]')`, `future_research`, `quality_appraisal`, `evidence_quotes (JSONB '[]')` (`{ quote, pageNumber, verified }`), `compact_summary`, `ai_provider`, `ai_model`, `extracted_at`, + 8 audit columns.

### 3.4 `public.review_themes`
Editable thematic clusters & on-demand blueprint outputs per `review_projects.id`.
- Columns: `id (TEXT PK)`, `project_id (TEXT FK -> review_projects.id CASCADE)`, `name`, `description`, `sort_order (INTEGER)`, `review_item_ids (TEXT[])`, `consensus_points (JSONB '[]')`, `contradiction_points (JSONB '[]')`, `methodology_gaps (JSONB '[]')`, `blueprint_outline (JSONB '[]')`, `synthesis_narrative`, `cited_item_ids (TEXT[])`, `is_generated (BOOLEAN)`, + 8 audit columns.

---

## 4. End-to-End Processing Pipelines

### 4.1 Deterministic Text Cleaning (0 AI Tokens)
Before sending extracted S3 text (`extractedJsonId`) to Gemini for Study Card JSON extraction:
1. Preserve every `[PAGE N]` marker verbatim.
2. Detect and detach the trailing `References / Bibliography / Works Cited / Daftar Pustaka` block (only in the last 45% of document length to avoid false positives in TOC), reducing prompt size by **25%–40%** with zero semantic loss.
3. Strip repeated page header/footer lines and rejoin line-wrap hyphens (`-\n`).

### 4.2 Quote Verification (0 AI Tokens)
When AI returns `evidence_quotes: [{ quote, pageNumber }]`:
- Normalize whitespace and punctuation on both the quote and the extracted S3 text (specifically checking the `[PAGE N]` window first, then whole cleaned text fallback).
- Set `verified: true` if an exact or high-ratio substring/n-gram match exists; otherwise `verified: false` (always displayed transparently in the UI, never hidden).

### 4.3 Paced Browser Queue (Study Cards Extraction)
1. Triggered only when user clicks **"Extract Study Cards"** (only processes `Include` items without an existing `done` card).
2. Sequential loop (`concurrency = 1`) with configurable safe delay (`3500ms`) between calls, plus `AbortController` pause/cancel support.
3. Each completed/failed card immediately persists to `library_study_cards` in Supabase so closing or pausing resumes cleanly without re-processing completed cards.
4. Skips any card with `manual_locked = true` unless user explicitly clicks **"Force Re-extract (Overwrite Locked)"**.

### 4.4 Rayyan-Grade Screening, Deduplication & PRISMA Counts (0 AI Tokens)
1. **Three Intake Channels into `review_items`:**
   - **3-Dots Menu in `LibraryDetailView.tsx` ("Add to Review"):** Opens `AddToReviewModal`, verifies Upload PDF / GDrive PDF eligibility, lets user select an existing project or create a new one.
   - **Library Multi-Select / Folder Picker in `ReviewDetail`:** Paginated (`fetchLibraryPaginatedFromSupabase`) + direct **Import Entire Library Folder** (filtered to eligible PDFs).
   - **Bulk File Import (`.ris`, `.bib`, `.csv`) inside `ReviewDetail`:** Parses metadata + abstracts directly into `review_items` (never `library_items`).
2. **Deduplication Engine:** Normalizes DOI (`lowercase`, strip `https://doi.org/`) and title (strip punctuation/stopwords, Dice/Jaccard token overlap $\ge 0.88$ with matching year/author) to auto-flag duplicates (`is_duplicate = true`, `duplicate_of_id`).
3. **Screening UI:** Keyword highlighter chips (`include_keywords` emerald, `exclude_keywords` rose), status filters, quick `Include / Maybe / Exclude` toggles with preset/custom exclusion reasons, and live PRISMA counter strip.

### 4.5 Corpus Analytics (0 AI Tokens) + Multi-Pass Thematic Clustering + On-Demand Hierarchical Map-Reduce Blueprint
1. **0-AI Analytics (`chart.js`):** Year distribution bar chart, study design breakdown, PDF (`full_text`) vs `abstract_only` coverage ratio, country/context frequency.
2. **Thematic Clustering:**
   - Sends only compact card digests (~80 tokens/item) in batches of up to 80 cards to AI to propose themes; user can **Create, Rename, Merge, or Reassign items across themes**.
3. **On-Demand Hierarchical Map-Reduce per Theme (Max 15 Cards / Call):**
   - Clicking **"Generate Blueprint"** on Theme $T$:
     - Splits cards in Theme $T$ into chunks of **at most 15 Study Cards** (~6,000–9,000 tokens per call, well within 45s `/api/gemini/generate.ts` limit).
     - Each chunk outputs structured consensus/contradiction/gap points citing **only whitelisted IDs**.
     - If >1 chunk, a final lightweight synthesis call merges the chunk digests into unified `consensus_points`, `contradiction_points`, `methodology_gaps`, `blueprint_outline`, and `synthesis_narrative` with deterministic citation tags `(Author, Year)`.
4. **Deterministic Exports (100% Client-Side):**
   - **Excel / CSV (`xlsx`):** Full Study Characteristics Matrix + Screening/PRISMA Audit Log.
   - **Word / PDF (`jszip` `.docx` + `pdf-lib`):** PRISMA Summary + Characteristics Table + Thematic Blueprint & Outline + Deterministic Reference List via `cslEngineService.ts`.
   - **Citation Files:** `.ris` and `.bib` export of `Include` items.

---

## 5. Planned File Map

| Layer | File Path | Responsibility |
| :--- | :--- | :--- |
| **Database** | `/database/literature_review.sql` | Idempotent DDL for `review_projects`, `review_items`, `library_study_cards`, `review_themes` |
| **DB Sync** | `/api/db-sync.ts` | Register `literature_review.sql` in `ORDERED_SQL_FILES` (no new `/api/` endpoint) |
| **Types** | `/src/logic/types/types.ts` | Domain interfaces for Review Projects, Screening Items, Study Cards, Themes, PRISMA Stats |
| **Eligibility Fix** | `/src/modules/library/LibraryForm.tsx` | Preserve `FileFormat.PDF` when `extractFromPublicUrl` resolves a PDF from Google Drive |
| **Utils** | `/src/logic/utils/reviewEligibilityUtils.ts` | PDF eligibility check (Upload PDF / GDrive PDF), deterministic text cleaner, quote verifier |
| **Utils** | `/src/logic/utils/reviewCitationFileParser.ts` | Pure TS `.ris` / `.bib` / `.csv` parser, serializer, and duplicate detector |
| **Services** | `/src/logic/services/ReviewSupabaseService.ts` | Paginated Supabase CRUD for all 4 review tables + direct `library_items` lookup by IDs |
| **Services** | `/src/logic/services/ReviewAiService.ts` | Study Card AI extractor, multi-pass theme clustering, hierarchical 15-card Map-Reduce blueprint |
| **Services** | `/src/logic/services/ReviewExportService.ts` | Client-side `.xlsx`, `.csv`, `.docx`, `.pdf`, `.ris`, `.bib`, `.md` + CSL bibliography export |
| **Services** | `/src/logic/services/ReviewService.ts` | Rebuilt GAS-free orchestrator bridging Supabase, S3 full-text fetch, and queue state |
| **Library Integration** | `/src/modules/library/components/AddToReviewModal.tsx` | Modal triggered from 3-dots menu in `LibraryDetailView.tsx` |
| **Library Detail** | `/src/modules/library/LibraryDetailView.tsx` | Add `"Add to Review"` item in 3-dots menu + portal modal |
| **Review List UI** | `/src/modules/research/LiteratureReview/AllReview.tsx` | Project listing, search, filter, Create/Delete project modal |
| **Review Workspace UI** | `/src/modules/research/LiteratureReview/ReviewDetail.tsx` | 3-stage workspace: Screening (PRISMA), Study Cards & Matrix, Blueprint & Export |
| **Review Subcomponents** | `/src/modules/research/LiteratureReview/components/*` | `ReviewScreeningTab.tsx`, `ReviewLibraryPickerModal.tsx`, `ReviewImportModal.tsx`, `ReviewMatrixTab.tsx`, `ReviewStudyCardModal.tsx`, `ReviewBlueprintTab.tsx`, `ReviewProjectModal.tsx` |

---

## 6. Continuity Protocol for Future AI Sessions

If continuing implementation in a fresh session:
1. Read `AGENTS.md`, `GUIDELINE/CALM_ENTERPRISE_UI_UX_GUIDELINE.md`, and this file first.
2. Verify `/database/literature_review.sql` via `1-Click DB Sync` (`/settings/database-sync`) before testing live Supabase queries.
3. Never add new files under `/api/*` unless existing endpoints are consolidated below Vercel Hobby's 12-function cap.
4. Keep `library_items` strictly isolated from bulk `.ris`/`.bib`/`.csv` imports, and keep Study Card extraction single-door inside the Review workflow via explicit user action.
