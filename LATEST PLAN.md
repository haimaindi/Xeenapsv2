# XEENAPS PKM — MASTER STRATEGIC & TECHNICAL ROADMAP (`LATEST PLAN.md`)

> **Dokumen Rujukan Utama**  
> Disusun berdasarkan audit menyeluruh terhadap arsitektur Xeenaps (React + Vite + TypeScript + Supabase PostgreSQL + Tigris S3 + AI Proxy), filosofi produk (*Personal Smart Library, Smart Active Learning, & Smart Scholar Management*), model bisnis (*Single-User / Single-Tenant Beli Putus* dengan infrastruktur masing-masing user), serta keputusan final diskusi produk & teknis.

---

## DAFTAR ISI

1. [Keputusan Strategis & Arah Produk (Executive Summary)](#1-keputusan-strategis--arah-produk-executive-summary)
2. [Fase 1 — Decommissioning & Pembersihan Kode Usang (`Colleague`, `Sharbox`, `Presenter`, Dead `GAS`)](#2-fase-1--decommissioning--pembersihan-kode-usang)
3. [Fase 2 — Portable `.xeenaps` Package Export & Import (`.zip` via `jszip`)](#3-fase-2--portable-xeenaps-package-export--import-zip-via-jszip)
4. [Fase 3 — Active Recall `Custom Focus / Request` di `ActiveRecallArena`](#4-fase-3--active-recall-custom-focus--request-di-activerecallarena)
5. [Fase 4 — Batch Import `.bib` / `.ris` ke Library & Audit Pembatasan Metadata-Only Item](#5-fase-4--batch-import-bib--ris-ke-library--audit-pembatasan-metadata-only-item)
6. [Fase 5 — Halaman Independen Teaching Report / BKD-LKD & Export `.xlsx`/`.pdf`](#6-fase-5--halaman-independen-teaching-report--bkd-lkd--export-xlsxpdf)
7. [Fase 6 — Game-Style Step-by-Step Interactive Guided Tour](#7-fase-6--game-style-step-by-step-interactive-guided-tour)
8. [Kepatuhan Arsitektur (`AGENTS.md`) & Catatan Hardening Keamanan](#8-kepatuhan-arsitektur-agentsmd--catatan-hardening-keamanan)
9. [Checklist Urutan Eksekusi & Verifikasi](#9-checklist-urutan-eksekusi--verifikasi)

---

## 1. Keputusan Strategis & Arah Produk (Executive Summary)

### 1.1 Prinsip Inti Produk
1. **Single-Tenant / Single-User Isolation ($0 Developer Ongoing Cost):**  
   Setiap pembeli Xeenaps memiliki stack gratisnya sendiri (Vercel + Supabase + Tigris S3). Fitur yang memaksa komunikasi lintas-database antar-pengguna tidak cocok secara teknis maupun keamanan (kecuali via pertukaran file portabel mandiri).
2. **Smart Active Learning (Anti-Passive Consumption):**  
   Nilai utama Xeenaps ada pada proses membaca aktif, menguji diri (*Active Recall*), membangun *Mind Map*, dan mengelola riset/pengajaran—bukan bertukar artefak AI instan (audio/gambar/penjelasan personal) yang justru membuat penerima pasif.
3. **High-Impact Utility First:**  
   Hanya membangun fitur yang benar-benar dipakai secara rutin oleh mahasiswa, peneliti, dan dosen, tanpa menambah *bloat* atau membebani token AI secara tidak perlu.

### 1.2 Matriks Keputusan Fitur

| Modul / Fitur | Status | Alasan Keputusan |
| :--- | :---: | :--- |
| **Colleague** (`/colleagues`) | **HAPUS** | Nilai guna nol tanpa *network effect*; seluruh aplikasi bersifat *single-user*; DB `colleagues` belum ada & service GAS mati. |
| **Sharbox** (`/sharbox`, `SharboxWorkflowModal`) | **HAPUS** | Substitusi jauh lebih cepat lewat WA/Email/GDrive; DB `sharbox_items` belum ada; tombol Share di `LibraryDetailView` saat ini *dead UI* (`return null`). |
| **Presenter** (`/src/modules/presenter/`) | **HAPUS** | Masih placeholder; layout `.pptx` via kode kalah kualitas dibanding AI slide generator khusus (Gemini/Claude/Gamma). |
| **Promotion** (`/collaboration`) & **Tutorial** (`/tutorial`) | **PERTAHANKAN** | Tetap disimpan di Sidebar & Router untuk dikembangkan lebih lanjut. |
| **Portable `.xeenaps` Package (Export/Import ZIP)** | **BANGUN (PRIORITAS)** | Pengganti Sharbox yang 100% *serverless*, aman, tanpa kontak/token lintas-server. Membawa file asli + extracted text + Identity + Explanation + Mind Map + Relevant References + Queries (tanpa media AI personal). |
| **Custom Focus / Request di `ActiveRecallArena`** | **BANGUN (PRIORITAS)** | Jauh lebih bersih dan fleksibel daripada membuat generator soal dari highlight di `InteractivePdfViewer.tsx` (yang sudah 5.158 baris dan punya anotasi `area`/`draw` non-teks). |
| **Batch Import `.bib` / `.ris` ke Library** | **BANGUN (PRIORITAS)** | Mempercepat onboarding pengguna Zotero/Mendeley/EndNote. Item metadata-only dibatasi pada fitur yang butuh `extractedJsonId` (sudah kompatibel dengan pola `hasContent`). |
| **Teaching Report / BKD-LKD Page** | **BANGUN (PRIORITAS)** | Kebutuhan administratif nyata dosen. Infrastruktur kolom DB dan library (`chart.js`, `xlsx`, `pdf-lib`) sudah siap hampir 100%. |
| **Interactive Game-Style Guided Tour** | **BANGUN (PRIORITAS)** | Mengurangi *learning curve* aplikasi yang kaya fitur lewat spotlight step-by-step per modul/sub-modul dengan pop-up trigger. |
| **Ask My Folder (Multi-Doc RAG) & Folder Exam** | **DITOLAK** | Ledakan konsumsi token (folder bisa berisi 100+ item); sudah terakomodasi oleh `Literature Review` & `Question Bank` (`QuestionFolder` + `CbtFocusMode`). |

---

## 2. Fase 1 — Decommissioning & Pembersihan Kode Usang

### 2.1 Target Penghapusan: `Colleague` & `Sharbox` & Dead `GAS`

**File Modul & Komponen yang Dihapus:**
- `src/modules/colleague/ColleagueMain.tsx` (dan folder `src/modules/colleague/`)
- `src/modules/sharbox/SharboxMain.tsx`
- `src/modules/sharbox/SharboxWorkflowModal.tsx` (dan folder `src/modules/sharbox/`)
- `src/logic/services/ColleagueService.ts`
- `src/logic/services/ColleagueSupabaseService.ts`
- `src/logic/services/SharboxSupabaseService.ts`

**File yang Dimodifikasi / Dibersihkan Referensinya:**
1. **`App.tsx`**:
   - Hapus lazy import `ColleagueMain` (baris 45) dan `SharboxMain` (baris 51).
   - Hapus `<Route path="/sharbox" ... />` (baris 357) dan `<Route path="/colleagues/*" ... />` (baris 381).
2. **`src/modules/index.ts`**:
   - Hapus export `ColleagueMain` (baris 39–40) dan `SharboxMain` (baris 42–43).
3. **`src/ui/components/layout/Sidebar.tsx`**:
   - Hapus item `{ name: 'Sharebox', path: '/sharbox', icon: Inbox }` (baris 71) dan `{ name: 'Colleague', path: '/colleagues', icon: Users }` (baris 72).
   - Hapus import ikon `Inbox`, `Users` jika tidak lagi dipakai di file tersebut.
   - **Tetap pertahankan** `{ name: 'Promotion', path: '/collaboration', icon: Handshake }` (baris 59) dan `{ name: 'Tutorial', path: '/tutorial', icon: Youtube }` (baris 74).
4. **`src/logic/services/NotificationService.ts` & `src/ui/components/layout/Header.tsx`**:
   - Di `NotificationService.ts`: hapus `fetchInboxFromSupabase`, properti `sharbox: SharboxItem[]` pada `NotificationData`, serta blok try/catch fetch inbox (baris 18–25). Fokus notifikasi murni pada `todos` (Tracer) dan `learningDue` (Active Learning SRS).
   - Di `Header.tsx`: hapus import `SharboxItem`, `InboxIcon`, fungsi `handleInboxClick`, UI section Sharbox pada dropdown notifikasi, serta kalkulasi `notifications.sharbox.length` pada `totalNotifCount`.
5. **`src/modules/library/LibraryDetailView.tsx`**:
   - Hapus import `SharboxWorkflowModal` (baris 110), state `isShareModalOpen`, dan render `<SharboxWorkflowModal ... />` (baris 4055–4060).
   - Ubah tombol `Share` di dropdown menu (baris 4372–4377) menjadi aksi **Export / Package** untuk Fase 2 (atau tombol trigger `ExportPackageModal`).
6. **`src/logic/types/types.ts`**:
   - Hapus `SharboxStatus`, `SharboxItem` (baris 665–695), dan `ColleagueItem` (baris 1566+).
7. **`src/logic/constants.tsx` & Sisa `GAS_WEB_APP_URL`**:
   - Evaluasi seluruh sisa pemanggilan `GAS_WEB_APP_URL` di `CVService.ts`, `ProfileService.ts`, `LiteratureService.ts`, dan `gasService.ts` setelah `ColleagueService.ts` dihapus. Catat/bersihkan fallback mati yang menunjuk string kosong `''` tanpa merusak fallback S3 (`TIGRIS_S3`).

### 2.2 Target Penghapusan: `Presenter`

**Langkah Audit Sebelum Menghapus:**
- Sebelum menghapus `PresentationItem` dari `types.ts` atau kolom `presentationId` dari `TeachingItem`, audit terlebih dahulu apakah `TeachingDetail.tsx` dan `App.tsx` (baris 221 `handlePresentationDelete`) masih memakai `presentationId` untuk menampilkan tautan eksternal atau histori lama.
- **Tindakan Aman:**
  1. Hapus `src/modules/presenter/AllPresentation.tsx` (dan folder `src/modules/presenter/`).
  2. Hapus `src/logic/services/PresentationService.ts` (yang seluruhnya masih menembak `GAS_WEB_APP_URL`).
  3. Audit `vite.config.ts` (baris 147) dan `package.json` (baris 42): hapus `pptxgenjs` hanya jika dipastikan **0** modul lain yang mengimpor `pptxgenjs` (`grep -rn "pptxgenjs" src`).
  4. Pertahankan field `presentationId` di `teaching_items.sql` dan `TeachingItem` sebagai array kosong/legacy kompatibel agar baris DB lama tidak error saat migrasi atau pembacaan.

---

## 3. Fase 2 — Portable `.xeenaps` Package Export & Import (`.zip` via `jszip`)

> **Pengganti Fitur Sharbox:** User A mengekspor materi dalam bentuk file `.xeenaps` (arsip `.zip` terstandar), mengirimnya via WhatsApp/Email/Telegram/Google Drive, dan User B mengimpornya langsung ke Xeenaps miliknya. **Zero central server, zero RLS risk, langsung siap pakai.**

### 3.1 Kebijakan Isi Paket `.xeenaps` (Sesuai Keputusan Final)

Prinsip seleksi konten: **Hanya membawa pengetahuan inti & struktur akademik, TIDAK membawa media AI personal**.

| Komponen Data | Status di Paket `.xeenaps` | Keterangan Teknis |
| :--- | :---: | :--- |
| **File Dokumen Asli** (`fileId` -> PDF/DOCX/dll) | **Opsional (Checkbox Default: Aktif jika ada file)** | Disertakan di folder `assets/document.<ext>` di dalam `.zip`. User dapat menonaktifkan untuk mode paket ringan (*Metadata + Text + Shards Only*). |
| **Extracted Full Text** (`extractedJsonId` -> `.txt`) | **Disertakan (Jika ada)** | Disimpan di `shards/extracted.txt` agar penerima langsung bisa memakai Active Recall, Question Bank, dan Consultation tanpa perlu ekstraksi PDF ulang. |
| **Identity & Overview** | **Wajib Disertakan** | `title`, `type`, `category`, `topic`, `subTopic`, `authors`, `publisher`, `year`, `fullDate`, `pubInfo`, `identifiers`, `journalName`, `volume`, `issue`, `pages`, `doi`, `issn`, `isbn`, `pmid`, `arxivId`, `bibcode`, `source`, `format`, `url`, `tags`, `abstract`, `mainInfo`, `inTextHarvard`, `bibHarvard`, `abstractTranslations`. |
| **Tab Explanation** | **Disertakan (Jika ada)** | `summary`, `strength`, `weakness`, `researchMethodology`, `unfamiliarTerminology`, `quickTipsForYou`, `explanationInsight` (diambil setelah hidrasi penuh dari `explanationJsonId` shard). |
| **Tab Mind Map** | **Disertakan (Jika ada)** | `mindmap_data` / `mindmapData` / `mindmapHierarchy` (diambil dari `mindmapJsonId` shard -> `shards/mindmap.json`). |
| **Tab Relevant References & Queries** | **Disertakan** | `supportingReferences.references`, `supportingReferences.structuredReferences`, dan `supportingReferences.queries` (`literatureQuery`, `youtubeQuery`, `imageQuery`, `mindmapQuery`). |
| **Generated Audio, Video, & AI Images** | **DIKECUALIKAN (TIDAK DIEKSPOR)** | `audios`, `audioAssetKeys`, `audioUrl`, `conceptVideos`, `images` yang ber-`fileId` S3 personal, `youtubeId`/`videos` (kecuali `queries` saja) **tidak disertakan** karena bersifat personal & membengkakkan ukuran file. |
| **Data Personal & Relational Lokal** | **DI-RESET / DIKECUALIKAN** | `id` (buat UUID baru), `libraryItemId` di setiap `structuredReferences` (set `undefined`), `isFavorite: false`, `isBookmarked: false`, `isFirstOpen: true`, anotasi PDF, chat consultation, dan `library_learning_states` **tidak ikut diekspor**. |

### 3.2 Implementasi Fitur Download File Asli & Reorganisasi Menu (`LibraryDetailView.tsx`) [SELESAI]

- **Tombol Download File Asli**:
  - Ditempatkan tepat di samping tombol ikon Eye (View Document) pada top bar navigasi `LibraryDetailView`.
  - Hanya muncul jika item merupakan file upload (`SourceType.FILE` atau S3 `fileId`) atau tautan Google Drive yang dapat diunduh.
  - Untuk item tipe lain (web link umum, YouTube, note polos, atau metadata tanpa Google Drive), tombol download **tidak muncul**.
  - Mengunduh file asli secara langsung dengan format penamaan: `"Xeenaps - [Title Library].[ext]"`.
- **Tombol Performance**:
  - Ikon dihapus, menampilkan teks `"Performance"` dengan badge UI capaian skor/persentase yang elegan.
- **Urutan & Redaksi Dropdown 3 Dots**:
  1. `Edit` (sebelumnya `Update`)
  2. `Notes` (sebelumnya `Note`)
  3. `Consultation`
  4. `Question Bank`
  5. `Add to Folder`
  6. `Add to Review`
  7. `Add to Research` (sebelumnya `Tracer Attachment`)
  8. `Add to Teaching` (sebelumnya `Teaching Attachment`)
  9. `Delete`

### 3.3 Spesifikasi Struktur Arsip `.xeenaps` (`schemaVersion: 1`)

```text
<judul-dokumen>.xeenaps  (ZIP archive via jszip)
├── manifest.json         # Metadata Identity, Overview, Relevant References, Queries, Checksum/Manifest Meta
├── shards/
│   ├── extracted.txt     # (Opsional jika ada) Isi full text hasil ekstraksi dokumen
│   ├── explanation.json  # (Opsional jika ada) ExplanationShardPayload terhidrasi
│   └── mindmap.json      # (Opsional jika ada) MindmapExportData terhidrasi
└── assets/
    └── original.<ext>    # (Opsional jika user centang & fileId ada) Binary PDF/DOCX/dll
```

**Struktur `manifest.json`:**
```typescript
export interface XeenapsPackageManifest {
  packageType: 'xeenaps-library-item';
  schemaVersion: 1;
  exportedAt: string;
  appVersion: string;
  includes: {
    originalFile: boolean;
    originalFileName?: string;
    originalFileMimeType?: string;
    extractedText: boolean;
    explanation: boolean;
    mindmap: boolean;
  };
  item: {
    // Identity & Overview (tanpa id lama, tanpa pointer S3 pengirim, tanpa status personal)
    title: string;
    type: LibraryType;
    category: string;
    topic: string;
    subTopic: string;
    authors: string[];
    publisher: string;
    year: string;
    fullDate?: string;
    pubInfo: PubInfo;
    identifiers: Identifiers;
    journalName?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    doi?: string;
    issn?: string;
    isbn?: string;
    pmid?: string;
    arxivId?: string;
    bibcode?: string;
    source: SourceType;
    format: FileFormat;
    url?: string;
    tags: TagsData;
    abstract?: string;
    mainInfo?: string;
    inTextHarvard?: string;
    bibHarvard?: string;
    supportingReferences: {
      references: string[];
      structuredReferences?: LiteratureArticle[]; // libraryItemId wajib undefined
      abstractTranslations?: Record<string, string>;
      queries?: SupportingData['queries'];
    };
  };
}
```

### 3.4 Alur Import `.xeenaps` pada Penerima

1. **Titik Masuk UI:**
   - Tombol **"Import"** di toolbar `LibraryMain.tsx` (membuka pilihan `.xeenaps Package` atau `.bib / .ris Batch`, atau modal import terpadu), dan/atau tab dropzone di `/add` (`LibraryForm.tsx`).
2. **Validasi & Preview Sebelum Commit:**
   - Parse `.xeenaps` menggunakan `JSZip.loadAsync(file)` di browser.
   - Validasi keberadaan `manifest.json`, `packageType === 'xeenaps-library-item'`, dan `schemaVersion === 1`.
   - Tampilkan kartu pratinjau: Judul, Penulis, Tahun, Badge ketersediaan konten (*Original PDF*, *Full Extracted Text*, *Explanation*, *Mind Map*, *Relevant References*).
   - Cek duplikasi opsional di Library penerima (berdasarkan `doi` atau kemiripan `title`).
3. **Proses Ingest ke Infrastruktur Penerima (Transactional / Rollback-Safe):**
   - Generate UUID baru (`crypto.randomUUID()`).
   - **Step A (Upload S3 Penerima):**
     - Jika ada `assets/original.<ext>`, upload ke node Tigris S3 aktif milik User B via `uploadFileToS3Node()` -> hasilkan `newFileId` & `newStorageNodeUrl`.
     - Jika ada `shards/extracted.txt`, upload ke S3 -> hasilkan `newExtractedJsonId`.
   - **Step B (Save Shard & DB via `saveLibraryItemWithShard`):**
     - Susun object `LibraryItem` baru dengan `id: newId`, `fileId: newFileId`, `extractedJsonId: newExtractedJsonId`, `storageNodeUrl: resolvedNodeUrl`, data `explanation` & `mindmap` terisi, `isFirstOpen: true`, `isFavorite: false`, `isBookmarked: false`.
     - Panggil `saveLibraryItemWithShard(newItem, { dirtyShards: ['explanation', 'mindmap'] })` sehingga shard JSON otomatis terunggah ke S3 User B dan metadata tersimpan di Supabase User B.
   - **Step C (Cleanup on Failure):** Jika write Supabase gagal, hapus file S3 yang baru diunggah agar tidak ada *orphan file* di bucket Tigris penerima.
   - **Step D (Optimistic Sync):** Dispatch `window.dispatchEvent(new CustomEvent('xeenaps-library-updated', { detail: savedItem }))` dan refresh daftar Library.

**Arsitektur File Baru (Modular Monolith):**
- `src/logic/services/LibraryPackageService.ts` (pure export/import logic + `jszip` + sanitasi + rollback S3)
- `src/modules/library/components/LibraryExportModal.tsx`
- `src/modules/library/components/LibraryImportPackageModal.tsx`

---

## 4. Fase 3 — Active Recall `Custom Focus / Request` di `ActiveRecallArena`

> **Keputusan:** Tidak menambah tombol pembuat soal di `InteractivePdfViewer.tsx` (karena ukurannya sudah 5.158 baris dan anotasi memiliki tipe `area`/kotak & `draw`/freehand tanpa `selected_text`). Sebagai gantinya, menambahkan input opsional **Focus / Custom Request** di `ActiveRecallArena.tsx` (mengikuti pola sukses `customPrompt` di `QuestionSetupModal.tsx`).

### 4.1 Perubahan State & UI

1. **`src/modules/library/components/learning/ActiveRecallArena.tsx`**:
   - Tambah props:
     - `customFocus: string`
     - `onChangeCustomFocus: (value: string) => void`
   - Di bawah atau sejajar kontrol `Difficulty` / `Depth` (baris 263–308), tambahkan blok opsional **Focus / Custom Request** (`textarea` 2 baris atau input yang dapat di-collapse/expand agar UI tetap tenang dan bersih):
     - Placeholder contoh: *"Opsional: Fokuskan materi/soal pada topik tertentu, rumus, metodologi, studi kasus, atau bagian tertentu dari dokumen..."*
     - Counter karakter ringan (mis. maks 500 karakter) + tombol *Clear* cepat jika terisi.
2. **`src/modules/library/LibraryPerformancePage.tsx`**:
   - Tambah state `const [customFocus, setCustomFocus] = useState('');` (baris ~170).
   - Teruskan `customFocus` ke `<ActiveRecallArena />` dan saat memanggil:
     - `generateLearningQuizWithAi({ ..., customFocus: customFocus.trim() || undefined })`
     - `generateLearningFlashcardsWithAi({ ..., customFocus: customFocus.trim() || undefined })`
     - `generateFreeformRecallPromptWithAi({ ..., customFocus: customFocus.trim() || undefined })`
   - Juga saat melakukan `handleRetryWeakSection` / mode focus, pastikan tidak bertabrakan dengan focus otomatis bagian lemah (jika `customFocus` diisi manual, jadikan fokus utama atau gabungkan dengan instruksi bagian lemah).

### 4.2 Perubahan Prompt AI (`src/logic/services/LibraryLearningAiService.ts`)

Tambahkan parameter `customFocus?: string` pada 3 fungsi berikut:
1. `generateLearningQuizWithAi` (baris 314)
2. `generateLearningFlashcardsWithAi` (baris 445)
3. `generateFreeformRecallPromptWithAi` (baris 523)

**Injeksi Instruksi Prompt (Safe Grounding):**
```typescript
const cleanFocus = params.customFocus?.trim();
const focusBlock = cleanFocus
  ? `LEARNER CUSTOM FOCUS REQUEST: Prioritize and tailor the generated material around this specific user request: "${cleanFocus}". Keep all content strictly grounded in the provided SOURCE MATERIAL; if the requested focus is only partially present, cover what exists in the source without fabricating outside facts.`
  : '';
```

*(Opsional)* Simpan string `customFocus` di field `config.customFocus` pada payload sesi S3 (`LibraryLearningSession`) agar user dapat melihat kembali permintaan khusus pada riwayat sesi tersebut.

---

## 5. Fase 4 — Batch Import `.bib` / `.ris` ke Library & Audit Pembatasan Metadata-Only Item

> **Keputusan:** User menyetujui bahwa item hasil import `.bib`/`.ris` hanya membawa metadata + abstrak (tanpa file PDF dan tanpa `extractedJsonId`), sama seperti item metadata-only dari `Find Literature`. Untuk itu, pembatasan fitur yang bergantung pada *full extracted text* harus konsisten dan jelas di seluruh UI.

### 5.1 Rekomendasi Arsitektur Batch Import `.bib` / `.ris`

**Reuse Engine yang Sudah Ada:**
- `src/logic/utils/reviewCitationFileParser.ts` sudah memiliki `parseRisContent()` dan `parseBibtexContent()` beserta `ParsedCitationCandidate` (`title`, `authors`, `year`, `journalName`, `doi`, `pmid`, `arxivId`, `url`, `abstract`, `keywords`).
- Ekstrak/tingkatkan helper parser ini bila diperlukan (misal menambahkan parsing field `publisher`, `isbn`, `issn`, `volume`, `issue`, `pages` yang umum di BibTeX/RIS agar field `LibraryItem` terisi lebih kaya).

**Alur Batch Import ke Library:**
1. **UI Entry Point:**
   - Tombol `Import` di `LibraryMain.tsx` membuka pilihan `Import .bib / .ris` (selain `Import .xeenaps`).
   - Komponen `LibraryCitationImportModal.tsx` (`src/modules/library/components/LibraryCitationImportModal.tsx`):
     - Dropzone multi-format `.bib` & `.ris`.
     - Preview tabel daftar artikel hasil parsing lengkap dengan checkbox pilih semua / pilih sebagian, serta penanda **"Sudah ada di Library"** (deteksi via `doi` atau `title` yang dinormalisasi *lowercase-trimmed*) agar tidak terjadi duplikasi tidak sengaja.
     - Dropdown pilihan default `LibraryType` (default: `LibraryType.LITERATURE`) dan opsional target `LibraryFolder` langsung saat import.
2. **Proses Pembuatan `LibraryItem` (Tanpa Membakar Token AI):**
   - **PENTING:** Jangan memanggil AI untuk setiap baris saat batch import (misal 100 referensi) karena akan menghabiskan kuota rate-limit AI dan memakan waktu lama.
   - Mapping langsung hasil parsing ke `LibraryItem`:
     - `id`: UUID baru
     - `title`, `authors`, `year`, `journalName`, `doi`, `pmid`, `arxivId`, `url`, `abstract`, `publisher`, `volume`, `issue`, `pages`, `issn`, `isbn`
     - `tags: { keywords: candidate.keywords, labels: [] }`
     - `source`: `SourceType.LINK` (jika ada `url`/`doi`) atau `SourceType.NOTE` / metadata entry
     - `format`: `FileFormat.NONE` (atau `FileFormat.WEB` jika ber-URL, disesuaikan enum `FileFormat` di `types.ts`)
     - `extractedJsonId: ''`, `fileId: ''`
     - `inTextHarvard` & `bibHarvard`: di-generate deterministik secara lokal tanpa AI!
   - Batch upsert ke Supabase (`library_items`) dalam chunk (misal 20–25 baris per batch) + invalidasi/update state Library & `App.tsx`.

### 5.2 Audit & Standardisasi Pembatasan Fitur untuk Item Tanpa `extractedJsonId` (`!hasContent`)

Menjaga konsistensi di `LibraryDetailView.tsx`, `LibraryPerformancePage.tsx`, dan tab terkait agar item metadata-only (baik dari *Find Literature* maupun batch `.bib`/`.ris`) terasa natural dan tidak menimbulkan error:

| Fitur | Membutuhkan `extractedJsonId`? | Perilaku Saat `!hasContent` (Metadata-Only) |
| :--- | :---: | :--- |
| **Tab Overview & Citation Modal** | Tidak | **Aktif penuh** (lihat/edit metadata, abstract, terjemahan abstract, Cite Harvard/APA/IEEE, Bookmark, Favorite, Folder, Tags). |
| **Teaching Attachment & Add to Review & Notebook** | Tidak | **Aktif penuh** (sangat berguna untuk mengaitkan referensi `.bib`/`.ris` ke Literature Review atau Teaching). |
| **Content Manager (Upload PDF / Extract URL)** | Tidak | **Aktif penuh + Highlighted CTA** ("Lampirkan PDF atau Ekstrak URL untuk membuka fitur Active Learning & AI"). |
| **PDF Viewer** | Butuh `fileId` PDF | Nonaktif / pesan informatif jika belum ada PDF terlampir. |
| **Tab Explanation (Generate Insights / Outline)** | Ya | Tampilkan state terkunci informatif + tombol langsung buka `ContentManagerModal` ("Ekstrak dokumen/URL terlebih dahulu"). |
| **Tab Mind Map (Generate AI Mind Map)** | Ya | Tampilkan state terkunci / opsional generate hanya jika `abstract` memadai, atau minta ekstrak konten penuh agar Mind Map akurat. |
| **Active Recall Arena (`Performance`)** | Ya (`ActiveRecallArena.tsx:312`) | Tombol Start terkunci `"Extract Content First"` — tambahkan tombol shortcut di banner menuju Content Manager / Detail untuk melampirkan sumber. |
| **Question Bank & Tracer Attachment** | Ya (`LibraryDetailView.tsx:4330, 4355`) | Sudah `disabled={!hasContent}`; tambahkan `title` tooltip yang jelas menjelaskan alasannya. |
| **Consultation (Ask Document)** | Ya (sebagian) | Pastikan `ConsultationGallery` memeriksa ketersediaan `extractedJsonId` dan menampilkan panduan jika teks penuh belum diekstrak. |

---

## 6. Fase 5 — Halaman Independen Teaching Report / BKD-LKD & Export `.xlsx`/`.pdf`

> **Keunggulan Kesiapan:** Tabel `database/teaching_items.sql` sudah memiliki hampir seluruh kolom wajib BKD/LKD (`institution`, `faculty`, `program`, `academicYear`, `semester`, `courseCode`, `courseTitle`, `theoryCredits`, `practicalCredits`, `courseType`, `educationLevel`, `role`, `mode`, `status`, `skReference`, `teachingDate`, `startTime`, `endTime`, `actualStartTime`, `actualEndTime`, `plannedStudents`, `totalStudentsPresent`, `attendancePercentage`). Library `chart.js`, `react-chartjs-2`, `xlsx`, dan `pdf-lib` juga sudah terpasang di `package.json`.

### 6.1 Routing & Navigasi

1. **`src/modules/teaching/TeachingMain.tsx`**:
   - Tambah tombol **`Report`** (dengan ikon `BarChart3` / `FileSpreadsheet`) di Top Bar sebelah tombol `Add Session` (sekitar baris 300–308) -> `navigate('/teaching/report')`.
   - Tambah route di `<Routes>` `TeachingMain` (baris 817–823):
     `<Route path="/report" element={<TeachingReportPage />} />`
2. **Halaman Independen `src/modules/teaching/TeachingReportPage.tsx`**:
   - Memiliki tombol `Back to Teaching` menuju `/teaching`.
   - Layout penuh, bersih, fokus analitik & pelaporan sesuai `tokens.ts` (`UI_TOKENS`).

### 6.2 Query Data Khusus Report (Mengatasi Limit Pagination 25/100)

Di `TeachingSupabaseService.ts`:
- `fetchTeachingPaginatedFromSupabase` dibatasi oleh pagination `limit` (25 pada table, 100 di `App.tsx`). Untuk laporan semester/tahunan BKD, tidak boleh ada data terpotong (*silent truncation*).
- **Solusi:** Buat fungsi baru `fetchAllTeachingForReportFromSupabase(filters: TeachingReportFilter, signal?: AbortSignal): Promise<TeachingItem[]>`:
  - Menggunakan pagination loop internal (`range(from, from + 499)`) atau fetch seluruh row dalam rentang tanggal & filter yang diminta sampai habis, lalu kembalikan array utuh `TeachingItem[]` yang sudah dinormalisasi (`normalizeTeachingRow`).
  - Mendukung filter server-side & client-side untuk:
    - **Date Range Preset + Custom:**
      - Preset cepat: *Bulan Ini*, *Semester Berjalan / 6 Bulan Terakhir*, *Tahun Ini*, *Semua Waktu*, plus **Custom Range (`startDate` s/d `endDate`)** (default awal misal Semester/6 bulan terakhir atau Tahun berjalan dengan indikator jelas).
    - **Filter Konteks BKD:** `institution`, `academicYear`, `semester`, `educationLevel`, `courseType`, `role`, `status`, `mode`.
    - Opsi filter dinamis diambil dari nilai unik yang ada pada dataset teaching user (sehingga tidak ada opsi kosong).

### 6.3 Engine Agregasi BKD-LKD (`src/modules/teaching/utils/teachingReportAggregator.ts`)

Wajib pure functions (tanpa side effects) untuk mencegah **3 Jebakan Logika Fatal**:

1. **Jebakan #1 — Anti Double-Counting SKS:**
   - 1 baris di `teaching_items` = **1 sesi pertemuan** (misal 14 pertemuan untuk 1 kelas mata kuliah 3 SKS). Menjumlahkan langsung `theoryCredits + practicalCredits` per baris akan menggelembungkan SKS menjadi 14 × 3 = 42 SKS!
   - **Aturan Wajib:** SKS dihitung berdasarkan **pengelompokan Mata Kuliah & Kelas Unik** dengan kunci komposit:
     `courseKey = [academicYear, semester, institution, courseCode || courseTitle, classGroup].map(norm).join('||')`
   - Di dalam 1 `courseKey`:
     - `theoryCredits` & `practicalCredits` dihitung **sekali per kelas unik** (atau disesuaikan bobot bila ada kolom/pembagian tim, sambil tetap menampilkan `role` seperti *Independent* vs *Team Teaching* secara transparan pada kolom tabel agar dosen tidak salah klaim di SISTER/BKD).
     - `totalMeetings` = jumlah sesi pada kelas tersebut.
     - `completedMeetings` = jumlah sesi berstatus `Completed` (atau `SESSION_STATUS` selesai).

2. **Jebakan #2 — Durasi Jam Mengajar Numerik:**
   - Kolom `teachingDuration` di DB berupa string seperti `"1h 30m"` atau `"45m"`.
   - **Aturan Wajib:** Hitung durasi numerik dalam **menit** dari `actualStartTime` & `actualEndTime` (jika diisi valid), dengan *fallback* ke `startTime` & `endTime` (jadwal rencana) jika jam aktual kosong — dan tampilkan pembedaan antara *Planned Hours* vs *Actual Realized Hours*.

3. **Jebakan #3 — Statistik Kehadiran & Bukti:**
   - Rata-rata kehadiran dihitung hanya pada sesi yang memiliki data kehadiran/mahasiswa (`plannedStudents > 0` atau `totalStudentsPresent > 0`), bukan dirata-rata dengan sesi `Planned` yang masih 0.
   - Menghitung kelengkapan bukti administrasi per mata kuliah/sesi (`skReference`, `syllabusLink`, `attendanceListLink`, `vault_items.length`) sebagai indikator kesiapan audit BKD!

### 6.4 Visualisasi & Komponen Halaman Report

Di bawah folder modular `src/modules/teaching/`:
- **`TeachingReportPage.tsx`**: Orkestrator filter, KPI cards, chart, tabel, dan tombol export.
- **`components/report/TeachingReportFilters.tsx`**: Preset periode + date picker + multi-filter konteks (`Institution`, `Academic Year`, `Semester`, `Status`, `Mode`, `Role`).
- **`components/report/TeachingReportCharts.tsx`** (via `chart.js` + `react-chartjs-2`):
  1. **Bar Chart**: Total SKS & Jumlah Sesi per Mata Kuliah / Kelas.
  2. **Doughnut Chart**: Distribusi Status Pelaksanaan (`Completed`, `Planned`, `Cancelled`, `Rescheduled`) & Mode (`Offline`, `Online`, `Hybrid`).
  3. **Line / Bar Trend Chart**: Total Jam Mengajar Aktual per Bulan dalam periode terpilih.
- **`components/report/TeachingReportTables.tsx`**:
  - **Tab 1 — Rekap BKD per Mata Kuliah / Kelas** (Unique Course Breakdown: No, Tahun Akademik/Semester, Institusi/Prodi, Kode & Nama MK, Kelas, Jenjang, Role, SKS Teori/Praktik/Total, Pertemuan Terlaksana/Rencana, Total Jam, Rata-rata Kehadiran, No. SK & Kelengkapan Bukti).
  - **Tab 2 — Log Rincian Sesi Pertemuan** (Tanggal, Jam Rencana vs Aktual, Durasi, Topik, Metode, Kehadiran, Status, Catatan Masalah/Refleksi).

### 6.5 Export `.xlsx` & `.pdf` (`src/modules/teaching/utils/teachingReportExportService.ts`)

1. **Export Excel (`.xlsx` via `xlsx`):**
   - **Sheet 1: `Ringkasan BKD`**: Identitas filter periode, total MK/kelas unik, total SKS (Teori, Praktik, Total), total sesi terlaksana, total jam mengajar, rata-rata kehadiran.
   - **Sheet 2: `Rekap Mata Kuliah`**: Tabel agregasi per mata kuliah/kelas unik siap salin ke borang LKD/BKD/SISTER.
   - **Sheet 3: `Log Sesi Mengajar`**: Seluruh baris sesi pertemuan beserta topik, metode, jam aktual, kehadiran, `skReference`, dan tautan bukti.
2. **Export PDF (`.pdf` via `pdf-lib`):**
   - Mengikuti pola `CVPdfExportService.ts` untuk layout multipage A4 yang rapi, tabel terstruktur, header nama dosen (diambil opsional dari `ProfileSupabaseService` jika tersedia), periode laporan, ringkasan KPI, tabel Rekap Mata Kuliah, dan Ringkasan Log Pertemuan.
   - **WAJIB ASCII Sanitization:** Semua teks sebelum dirender oleh `pdf-lib` standard font (`Helvetica` / `Helvetica-Bold`) wajib melewati helper `sanitizeAsciiForPdf()` (mengatasi karakter Unicode yang bisa membuat `pdf-lib` crash).

---

## 7. Fase 6 — Game-Style Step-by-Step Interactive Guided Tour

> **Konsep:** Pengalaman tutorial interaktif bergaya game (*spotlight overlay* + popover penjelasan step-by-step) untuk tiap modul dan sub-modul, dengan tombol pemicu pop-up *"Start Tutorial"* serta pelacakan penyelesaian di `localStorage`.

### 7.1 Tantangan Teknis UI yang Sudah Teridentifikasi & Solusinya

1. **`z-index` Layering Ekstrem:**
   - `LibraryDetailView.tsx` menggunakan `z-[1000]` dan tooltip `z-[9999]`, `Sidebar.tsx` menggunakan `z-[110]`, dan `InteractivePdfViewer` menggunakan portal.
   - **Solusi:** Render komponen spotlight & popover tour via `ReactDOM.createPortal(..., document.body)` dengan layer **`z-[10000]`** (spotlight backdrop) dan **`z-[10001]`** (kartu dialog/tooltip tour).
2. **Nested Scroll & CSS `transform` (`transformStyle: preserve-3d`):**
   - Halaman seperti `LibraryDetailView` (baris 4039–4044, 4410) dan `LibraryMain` menggunakan container scroll internal (`contentScrollRef`) dan animasi transform.
   - **Solusi:** Sebelum menghitung posisi kotak spotlight (`getBoundingClientRect()`), panggil `targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })`, tunggu frame stabil (~250–350ms atau via `ResizeObserver` / `requestAnimationFrame`), dan pasang listener `resize` + `scroll` (`capture: true`) agar kotak spotlight selalu menempel akurat.
3. **Target Tersembunyi di Mobile / State Kondisional:**
   - Elemen di `Sidebar` tersembunyi di mobile (`-translate-x-full`) jika drawer tertutup, dan beberapa tombol hanya muncul pada kondisi tertentu (misal `hasContent === true` atau tab tertentu).
   - **Solusi:**
     - Setiap step mendukung `onBeforeStep?: () => Promise<void> | void` (misal untuk berpindah tab ke `'explanation'` sebelum menyorot tombol Generate Insights, atau membuka mobile drawer).
     - Jika elemen target tetap tidak ditemukan atau tersembunyi (`offsetParent === null` / `width === 0`), engine **otomatis melewati (skip)** step tersebut secara halus atau menampilkan step dalam mode *centered card* tanpa spotlight agar tour tidak pernah macet.
4. **`isDirty` Navigation Guard (`window.xeenapsIsDirty`):**
   - Tour **tidak melakukan navigasi paksa lintas-halaman** jika sedang ada perubahan belum tersimpan (`xeenapsIsDirty`). Setiap tour diikat strictly ke modul/sub-modul yang sedang dibuka user!

### 7.2 Arsitektur Komponen & Konfigurasi Tour

**Struktur Folder (Modular Monolith & Atomic Design):**
- `src/logic/types/tour.ts` (atau di `types.ts`):
  ```typescript
  export interface TourStep {
    id: string;
    targetSelector: string; // e.g. '[data-tour="library-search"]'
    title: string;
    description: string;
    placement?: 'top' | 'bottom' | 'left' | 'right' | 'center';
    onBeforeStep?: () => Promise<void> | void;
  }

  export interface ModuleTourDefinition {
    tourId: string; // e.g. 'dashboard', 'library-main', 'library-detail', 'performance', 'teaching-main', 'teaching-report'
    title: string;
    subtitle: string;
    estimatedMinutes?: string;
    steps: TourStep[];
  }
  ```
- `src/logic/context/GuidedTourContext.tsx`:
  - Provider global di `App.tsx` yang menyediakan: `startTour(tourId, options?)`, `activeTour`, `currentStepIndex`, `nextStep`, `prevStep`, `skipTour`, `finishTour`, `isTourCompleted(tourId)`, `resetAllTours()`.
  - Persisten di `localStorage` dengan key `xeenaps_completed_tours_v1`.
- `src/ui/components/common/GuidedTourOverlay.tsx`:
  - Portal `document.body` (`z-[10000]`).
  - SVG / CSS *cutout spotlight* dengan animasi *ring pulse* halus pada target aktif, meredupkan area sekitarnya (`rgba(15, 23, 42, 0.55)`).
  - Popover kartu interaktif bergaya bersih sesuai `UI_TOKENS` (judul step, progress bar / indikator `"Step 2 of 6"`, deskripsi singkat & jelas, tombol **Previous**, **Skip**, dan **Next / Finish**).
  - Mendukung navigasi keyboard (`ArrowRight`, `ArrowLeft`, `Escape`).
- `src/ui/components/common/TourPromptModal.tsx` & `TourTriggerButton.tsx`:
  - Pop-up penyambut saat pertama kali memasuki modul yang belum diselesaikan tour-nya (opsional dengan tombol **"Start Tutorial"** dan **"Jangan tampilkan lagi"**), serta tombol kompak **"Guide / Tutorial"** yang selalu tersedia di header/toolbar modul agar user bisa mengulang panduan kapan saja.
- `src/logic/constants/tourConfigs.ts` (atau per folder `tours/`):
  - Registrasi langkah-langkah menggunakan atribut stabil `data-tour="..."` (bukan selector CSS kelas Tailwind yang rentan berubah).

### 7.3 Daftar Cakupan Tour Per Modul & Sub-Modul (Bertahap)

1. **`dashboard`**: Quick overview statistik, jadwal review jatuh tempo (*Spaced Repetition*), dan akses cepat.
2. **`library-main`**: Pencarian cerdas, filter tipe, Import (`.xeenaps` & `.bib`/`.ris`), Add Collection, serta aksi massal (*Bookmark, Favorite, Folder, Delete*).
3. **`library-detail`**: Navigasi tab (*Overview, Explanation, Mind Map, Image, Video, Audio, Relevant References*), tombol *Cite*, *Performance*, *Export `.xeenaps`*, *Consultation*, & *Content Manager*.
4. **`library-performance`**: Readiness score, XP & mastery level, *Active Recall Arena* (Quiz, Flashcard, Brain Dump, Feynman + *Custom Focus*), dan penjadwalan *Spaced Repetition*.
5. **`teaching-main` & `teaching-report`**: Calendar vs Table view, membuat sesi mengajar, dan membuka *Teaching Report (BKD/LKD)* + Export `.xlsx`/`.pdf`.
6. **Modul Lanjutan (Fase Berikutnya):** `literature-review`, `question-bank`, `notebook`, `tracer`, dan `cv-architect`.

---

## 8. Kepatuhan Arsitektur (`AGENTS.md`) & Catatan Hardening Keamanan

### 8.1 Kepatuhan Wajib (`AGENTS.md`)
- **Modular Monolith:** Semua UI & sub-komponen fitur diletakkan di `src/modules/<nama-modul>/`; seluruh business logic, aggregator, parser, dan API service diletakkan di `src/logic/services/` dan `src/logic/utils/`.
- **Design System Tokens (`src/ui/styles/tokens.ts`):** Gunakan `UI_TOKENS` untuk tombol, card, input, modal, dan tipografi; hindari nilai warna/ukuran arbitrer hardcoded.
- **One File, One Responsibility:** Pisahkan service murni (misal `teachingReportAggregator.ts`, `LibraryPackageService.ts`, `teachingReportExportService.ts`) dari komponen UI React agar mudah dirawat dan dites.
- **Database Idempotency:** Jika ada penambahan/perubahan DDL SQL di `/database/`, wajib menggunakan pola idempotent (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `DROP POLICY IF EXISTS`). *(Catatan: Fase 1–6 di atas dirancang berjalan di atas skema PostgreSQL `/database/*.sql` yang **sudah ada** tanpa perlu membuat tabel baru.)*

### 8.2 Catatan Temuan Audit Keamanan (Untuk Perbaikan Terpisah / Paralel)
Audit sebelumnya menemukan beberapa hal penting yang perlu dicatat agar tidak terlewat di roadmap berikutnya:
1. **`vite.config.ts` (`envPrefix: ['VITE_', 'TIGRIS_']` pada baris 10):** Berpotensi mengekspos kredensial `TIGRIS_*` ke bundle client jika diset di env Vite; pastikan kredensial storage node hanya disimpan/dikelola secara aman sesuai alur `storage_nodes` user atau lewat proxy server bila diperlukan.
2. **`AccessService.ts` & `storageCryptoService.ts`:** Default PIN fallback `'1234'` dan policy RLS `USING (true)` / `created_by = 'admin-01'` tanpa Supabase Auth JWT berarti keamanan bergantung pada kerahasiaan URL/Anon Key masing-masing proyek single-user user. Untuk versi *multi-device* atau *public-facing* di masa depan, pertimbangkan opsi Supabase Auth / hashing PIN yang lebih kuat.

---

## 9. Checklist Urutan Eksekusi & Verifikasi

Agar setiap langkah implementasi terisolasi, minim regresi, dan mudah diverifikasi (`npm run build` + `npm run lint`):

- [ ] **Sprint 1 — Cleanup & Foundation**
  - Hapus `Colleague`, `Sharbox`, `Presenter`, dan referensi dead UI / notifikasi Sharbox (`App.tsx`, `Sidebar.tsx`, `Header.tsx`, `NotificationService.ts`, `LibraryDetailView.tsx`, `types.ts`, `modules/index.ts`).
  - Verifikasi `compile_applet` + `lint_applet`.
- [ ] **Sprint 2 — Portable `.xeenaps` Package (Export & Import)**
  - Implementasi `LibraryPackageService.ts` (`exportLibraryItemAsPackage`, `inspectXeenapsPackage`, `importXeenapsPackage`).
  - Buat `LibraryExportModal.tsx` (gantikan tombol Share di `LibraryDetailView.tsx`) dan `LibraryImportPackageModal.tsx` (di `LibraryMain.tsx`).
  - Verifikasi `libraryItemId` di `structuredReferences` di-reset, serta audio/video/AI image personal tidak ikut terbawa.
  - Verifikasi `compile_applet` + `lint_applet`.
- [ ] **Sprint 3 — Custom Focus di Active Recall & Batch `.bib`/`.ris` Import + Gating Audit**
  - Tambah `customFocus` di `ActiveRecallArena.tsx`, `LibraryPerformancePage.tsx`, dan `LibraryLearningAiService.ts`.
  - Buat `LibraryCitationImportModal.tsx` memakai `reviewCitationFileParser.ts` + cek duplikat + deterministik Harvard citation + batch insert ke Supabase.
  - Audit dan rapikan pesan/state terkunci (`!hasContent` / `!extractedJsonId`) di `LibraryDetailView.tsx`, `LibraryPerformancePage.tsx`, dan `ConsultationGallery`.
  - Verifikasi `compile_applet` + `lint_applet`.
- [ ] **Sprint 4 — Teaching Report (BKD/LKD) & Export `.xlsx`/`.pdf`**
  - Tambah `fetchAllTeachingForReportFromSupabase` di `TeachingSupabaseService.ts`.
  - Buat `teachingReportAggregator.ts` (unique course SKS grouping + numeric minutes duration + attendance & evidence readiness).
  - Buat `teachingReportExportService.ts` (`xlsx` 3-sheet + `pdf-lib` ASCII-safe multipage).
  - Buat `TeachingReportPage.tsx` + subkomponen filter/chart/tabel, daftarkan route `/teaching/report` & tombol `Report` di `TeachingMain.tsx`.
  - Verifikasi `compile_applet` + `lint_applet`.
- [ ] **Sprint 5 — Game-Style Interactive Guided Tour**
  - Buat `GuidedTourContext.tsx`, `GuidedTourOverlay.tsx` (`createPortal` `z-[10000]`), `TourPromptModal.tsx`, `TourTriggerButton.tsx`, dan `tourConfigs.ts`.
  - Pasang `data-tour` attributes & onboarding flow pada modul prioritas (`Dashboard`, `LibraryMain`, `LibraryDetailView`, `LibraryPerformancePage`, `TeachingMain`, `TeachingReportPage`), lalu perluas ke modul lainnya.
  - Verifikasi `compile_applet` + `lint_applet` dan uji responsivitas desktop & mobile.
