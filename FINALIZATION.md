# FINALIZATION PLAN — Auto-Enrichment, Content Re-Analysis, & Unified Interactive Viewer

> **Status:** Active Execution Plan
> **Scope:** Complete end-to-end implementation of Library Registration Auto-Enrichment, `ContentManagerModal` Full Re-Analysis + English Confirmation Flow, Google Docs / Google Slides / Google Drive PDF Export into `InteractivePdfViewer`, Opsi A Interactive Word (`.docx`) & PowerPoint (`.pptx`) Viewer, and unified `"Viewer"` terminology across Library Detail & related evidence verification views.

---

## 1. Register-Time AI Metadata Enrichment (`LibraryForm.tsx` & `AddCollectionService.ts`)
* **Goal:** Every item registered via `LibraryForm` receives AI-generated `tags.keyqueries` (hidden, deduplicated, <= 400 chars), targeted search queries (`literatureQuery`, `youtubeQuery`, `imageQuery`), and gap-filled classification metadata (`category`, `topic`, `subTopic`, `mainInfo`, `keywords`, `labels`), even when created manually or from non-extractable links/files (without prior file/link AI extraction).
* **Batch Import Rule:** `.bib` / `.ris` batch import remains lightweight (no per-row AI calls during bulk import to prevent rate limits/slowdowns).
* **Implementation:**
  1. `src/logic/services/AddCollectionService.ts`:
     * Export `enrichMetadataFromFormFields(formData, signal?, providerOverride?)`.
     * Builds a compact snippet from filled form inputs (`title`, `authors`, `topic`, `subTopic`, `category`, `publisher`, `journalName`, `year`, `abstract`, `keywords`, `labels`).
     * Preserves ALL non-empty user-entered form fields; fills ONLY empty classification/query gaps (`category`, `topic`, `subTopic`, `mainInfo`, `keywords`, `labels`), generates strictly deduplicated `keyqueries`, and generates `literatureQuery`, `youtubeQuery`, `imageQuery`.
  2. `src/modules/library/LibraryForm.tsx`:
     * In `handleLinkAnalyze`, detect `PDF`, `DOCX`, and `PPTX` from `/api/fetch-public-doc` MIME/filename (`detectedLinkFormat`) so Google Drive `.docx`/`.pptx` links preserve their true format alongside `.pdf`.
     * In `handleSubmit`, BEFORE the existing `needLitFetch || needVideoFetch || needImageFetch` fallback block:
       * If `!formData.keyqueries?.length && !formData.supportingReferences?.queries?.literatureQuery` AND at least `title`, `topic`, `abstract`, or `keywords` is filled -> invoke `enrichMetadataFromFormFields(...)` cleanly (non-blocking catch so AI errors never prevent registration), merge `keyqueries`, queries, and empty gaps into submission payload, and let the existing References / YouTube / Images fetcher run with those AI queries.

---

## 2. Full Re-Analysis Workflow in `ContentManagerModal.tsx`
* **Goal:** When an existing Library entry initially lacks a document/link (or user later uploads a new file / extracts a public link / analyzes pasted content inside `ContentManagerModal`), run the complete analysis workflow matching `LibraryForm`, then prompt the user in **proper English** whether to keep existing metadata or replace it with the newly extracted metadata.
* **Implementation:**
  1. `src/modules/library/components/MetadataComparisonConfirmModal.tsx` (New Atomic Modal using `UI_TOKENS` from `src/ui/styles/tokens.ts`):
     * Displays English header: *"Extracted Metadata Review"* and explanation.
     * Shows field-by-field comparison (**Current Metadata** vs **Newly Extracted**) for changed fields (`Title`, `Authors`, `Category`, `Topic`, `Sub-Topic`, `Year`, `Publisher`, `Journal`, `DOI`, `Abstract`, `Keywords`, `Labels`, `Recommendations & References`).
     * Provides 3 clear actions:
       * `Cancel` (abort applying metadata / keep modal open)
       * `Keep Existing Metadata` *(preserves existing filled fields, fills empty gaps only, refreshes search `keyqueries` & `mainInfo`)*
       * `Replace with Latest Extraction` *(applies newly extracted metadata + fresh supporting references/videos/images + `keyqueries` + `mainInfo`)*
  2. `src/modules/library/ContentManagerModal.tsx`:
     * Keep existing modal layout/controls cleanly, add an optional compact **Public Link / DOI Extract** bar alongside the existing document upload button (`extractFromPublicUrl` / `resolveAcademicUrl`).
     * When a file (`pdf`/`docx`/`pptx`/`txt`/`md`) or extractable link yields readable content (or detected identifiers):
       * Run identifier resolution (`resolveAcademicUrl` / `resolveDoi` with `doesResolvedMetadataMatchDocument` guard) + `extractMetadataWithAI`.
       * If user had edited raw text without uploading/linking and item lacks `extractedJsonId` / `keyqueries`, allow running AI metadata enrichment cleanly on Save or via Re-Analyze.
       * Store pending AI extraction snapshot and open `MetadataComparisonConfirmModal` so the user explicitly chooses Keep vs Replace before saving!
     * On save: persist `fileId`/`extractedJsonId`/updated `storage_manifest` + chosen metadata fields + `supportingReferences` + `tags.keyqueries` + `mainInfo` via `saveLibraryItemWithShard(..., { skipShardUpload: true })` (plus S3 orphan cleanup), then pass full `updatedItem` to `onSuccess`.

---

## 3. Server & Client Resolution for Google Docs, Google Slides, & Google Drive (`/api/fetch-public-doc.ts` + `s3StorageService.ts` + `viewerSourceUtils.ts`)
* **Goal:** Allow public Google Docs (`export?format=pdf`), public Google Slides (`export/pdf`), and public Google Drive files (`PDF`, `DOCX`, `PPTX`) to open inside the interactive Viewer cleanly, while keeping general web links, YouTube, XLSX, MP4, Images, etc. opening directly to their Source URL as before.
* **Strict Viewer Eligibility Allowlist (`src/logic/utils/viewerSourceUtils.ts`):**
  * **Supported for Viewer (`isItemViewerSupported`):**
    1. PDF files (`format === 'PDF'`, `.pdf` in `fileId`/`url`).
    2. Word `.docx` files (`format === 'DOCX'`, `.docx` in `fileId`/`url`).
    3. PowerPoint `.pptx` files (`format === 'PPTX'`, `.pptx` in `fileId`/`url`).
    4. Public Google Docs (`docs.google.com/document/d/<ID>`) -> resolves via server PDF export into `InteractivePdfViewer`.
    5. Public Google Slides (`docs.google.com/presentation/d/<ID>`) -> resolves via server PDF export into `InteractivePdfViewer`.
    6. Public Google Drive (`drive.google.com/file/d/<ID>` / `open?id=` / `uc?id=`) when format is `PDF`, `DOCX`, `PPTX`, or uninspected Drive link (`URL`/`OTHER`/empty, checked dynamically at open time via magic bytes/ZIP signatures; explicitly unsupported formats like `XLSX`/`CSV`/`MP4`/`IMAGE`/`AUDIO`/`ARCHIVE`/`ZIP` go straight to Source).
  * **Not Supported (`supported: false`):** Any other website/article/YouTube/DOI webpage/asset opens directly to `Source` (`handleViewCollection()`) without showing the Viewer option.
* **Backend `/api/fetch-public-doc.ts` Updates (Security + Export + Magic Bytes):**
  * Add SSRF / URL validation (`http:`/`https:`, block loopback, private IPv4/IPv6, link-local `169.254.169.254`, `.local`/`.internal`).
  * Support optional `exportFormat?: 'pdf' | 'original'`:
    * `exportFormat === 'pdf'` converts Google Docs (`/document/d/<ID>/export?format=pdf`) and Google Slides (`/presentation/d/<ID>/export/pdf`) to real PDF binary.
  * Handle Google Drive `drive.usercontent.google.com/download` fallback when `uc?export=download` returns a virus-scan confirmation page, and surface clear JSON error when a Drive/Docs/Slides link is Private / requires sign-in.
  * Inspect binary magic bytes (`%PDF-`, `PK` with `word/document.xml` vs `ppt/presentation.xml`) so `contentType` and filename extension are always accurate.
* **Client Resolver (`src/logic/services/s3StorageService.ts`):**
  * Export `resolveDocumentSourceForViewer(item)` returning `{ kind: 'pdf' | 'docx' | 'pptx'; source: ArrayBuffer | string; fileName?: string; unsupported?: boolean; errorMessage?: string }`.

---

## 4. Opsi A: Interactive Word (`.docx`) & PowerPoint (`.pptx`) Viewer (`src/modules/office-reader/`)
* **Goal:** Provide an interactive reading, search, note-taking, text-highlight, and AI Copilot experience matching `InteractivePdfViewer`, while **hiding/disabling all PDF-only features** that do not apply to `.docx`/`.pptx`.
* **Architecture (`src/modules/office-reader/`):**
  1. `utils/officeParserUtils.ts`:
     * `parseDocxArrayBuffer(buffer)`: `mammoth.convertToHtml` + strict `DOMPurify.sanitize(...)`, extracts headings & clean plain-text chunks for search and AI context.
     * `parsePptxArrayBuffer(buffer)`: `jszip` + `DOMParser`, parses slides numerically (`ppt/slides/slideN.xml`), embedded images (`ppt/media/*` -> object URLs with cleanup), tables (`a:tbl`), bullets/headings, and speaker notes (`ppt/notesSlides/notesSlideN.xml`).
  2. `InteractiveOfficeViewer.tsx`:
     * Matches Acrobat-style dark UI (`bg-neutral-950`, `bg-neutral-800` 1-row console, collapsible right panel with **Notes** & **AI Copilot**).
     * **Working Features:**
       * Slide Prev / Jump / Next (`pptx`) or Heading / Section Jump (`docx`).
       * Full-document Search (`Ctrl+F`) across all paragraphs/slides/speaker notes with match navigation & highlight.
       * Zoom controls (`Zoom Out`, `%`, `Zoom In`, `Reset`).
       * Text Selection Floating Popover (`Ask AI`, `Highlight with Note`, `Copy`).
       * AI Modal (`Explain Concept` + `Ask Custom Question` + `Pin AI Response as Note`).
       * AI Copilot Streaming Sidebar with full `ConsultationSession` save/load/history/discard guard.
       * Notes Sidebar persisted to `library_annotations` (`rects: []`, `pageNumber` = slide # or 1, `selectedText`, `comment`, `attachments`) + Export Notes Markdown + Download Original Document.
     * **PDF-Only Tools Hidden:** `Area Box`, `Freehand Draw`, `Eraser`, stroke-width picker, and `Export Annotated PDF`.

---

## 5. Unified Viewer & Redaction Updates (`LibraryDetailView.tsx` & Related Modules)
* **Unified Wrapper (`src/modules/viewer/UnifiedDocumentViewer.tsx`):**
  * Routes `kind === 'pdf'` -> `InteractivePdfViewer` and `kind === 'docx' | 'pptx'` -> `InteractiveOfficeViewer`.
* **Redaction Updates ("PDF Viewer" -> "Viewer"):**
  * `src/modules/library/LibraryDetailView.tsx`: Eye dropdown `"PDF Viewer"` -> `"Viewer"`, toast `"Preparing PDF Viewer..."` -> `"Preparing Viewer..."`, suspense fallback `"Loading PDF Viewer..."` -> `"Loading Viewer..."`, unavailable message updated for supported formats, uses `isItemViewerSupported(currentItem)` & `resolveDocumentSourceForViewer(currentItem)`.
  * `src/modules/library/LibraryPerformancePage.tsx`: Uses `isItemViewerSupported(item)` & `resolveDocumentSourceForViewer(item)` + `UnifiedDocumentViewer`.
  * `src/modules/consultation/ConsultationGallery.tsx`: Uses `isItemViewerSupported(collection)` & `UnifiedDocumentViewer` + `"Viewer"` wording.
  * `src/modules/question-bank/useQuestionPdfViewer.tsx`, `CbtFocusMode.tsx`, `QuestionDetailView.tsx`: `"Verify in PDF Viewer"` -> `"Verify in Viewer"`, uses `isItemViewerSupported` & `UnifiedDocumentViewer`.
  * `src/modules/sandbox/components/MindmapPdfReferenceModal.tsx`: Updates unavailable message from PDF-only wording to viewer-supported document wording.
  * *(Keep `Sidebar.tsx` standalone `/sandbox/pdf-viewer` tool label untouched).*

---

## 6. Verification Checklist
- [ ] `compile_applet` (`npm run build` / `vite build`) passes with 0 errors.
- [ ] `lint_applet` (`tsc --noEmit`) passes with 0 errors.
- [ ] No unintended changes to unrelated UI labels, icons, or layouts.
- [ ] Manual verification of non-Viewer URLs opening directly to `Source`, and Viewer-supported files/links opening in the appropriate interactive viewer.
