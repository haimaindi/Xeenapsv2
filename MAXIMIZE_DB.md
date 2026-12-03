# XEENAPS PKM — BLUEPRINT MAKSIMALISASI KAPASITAS POSTGRESQL (`MAXIMIZE_DB.md`)

> **Status Dokumen:**
> - **Bab 1 (Hybrid S3 JSON Offloading):** **SUDAH DIEKSEKUSI** pada codebase & skema `/database/*.sql` (siap `DB Sync` idempotent).
> - **Bab 2 (Pemisahan 2 Database Opsional: Supabase Primary + Neon Secondary + Push Notification Harian):** **DISETUJUI & DIEKSEKUSI** (Toggle `1 DB` / `2 DB` di Settings -> Database Sync).
> - **Bab 3 (Audit Trigram `pg_trgm` & Field Pencarian `search_all`):** **DISETUJUI & DIEKSEKUSI** (Pemangkasan selektif batas `search_index` + pembersihan index trigram bloat).

---

## DAFTAR ISI

1. [Bab 1 — Arsitektur Hybrid S3 JSON Offloading (Sudah Dieksekusi)](#1-bab-1--arsitektur-hybrid-s3-json-offloading-sudah-dieksekusi)
2. [Bab 2 — Opsi Masa Depan: Pemisahan 2 Database (Supabase DB #1 + Neon DB #2)](#2-bab-2--opsi-masa-depan-pemisahan-2-database-supabase-db-1--neon-db-2)
3. [Bab 3 — Audit Lengkap Trigram (`pg_trgm`), GIN Index & Field Pencarian (`search_all`)](#3-bab-3--audit-lengkap-trigram-pg_trgm-gin-index--field-pencarian-search_all)
4. [Lampiran — Checklist Keputusan Diskusi Berikutnya](#4-lampiran--checklist-keputusan-diskusi-berikutnya)

---

## 1. Bab 1 — Arsitektur Hybrid S3 JSON Offloading (Sudah Dieksekusi)

### 1.1 Prinsip Desain Utama
Alih-alih menduplikasi seluruh aplikasi ke 2 database atau membuat *cold archive* `.xeenaps` yang terputus dari aplikasi, PostgreSQL Supabase difokuskan menjadi **Relational Metadata & Search Index Engine** berukuran sangat ramping (kuota **500 MB DB / 5 GB Egress**), sedangkan payload teks panjang, JSON array bertingkat, transkrip, dan abstrak dipindahkan ke **Multi-Node S3 (Tigris: 5 GB/node gratis & dapat diekspansi ke `node-02`, `node-03`, ...)**.

Setiap modul menerapkan 4 aturan ketat:
1. **PostgreSQL Hanya Menyimpan Metadata Ringkas:** `id`, `title`/`label`, status, tanggal, counter (`pillars_count`, `refs_total_count`, `refs_selected_count`, `externalPubsCount`, `vault_count`), Foreign Key (`ON DELETE CASCADE`), kunci shard (`*_json_id` + `storage_node_url`), dan `search_index` ringkas.
2. **S3 Shard Helper Terpusat (`src/logic/services/jsonShardHelper.ts`):**
   - `writeJsonShard`: mengunggah JSON ke node S3 aktif, langsung menyimpan hasil ke 2-tier cache, lalu **menghapus shard lama** di S3 secara non-blocking agar tidak menumpuk sampah.
   - `readJsonShard`: membaca RAM LRU + IndexedDB (`libraryCacheService.ts`) terlebih dahulu; bila belum ter-cache, fetch dari node S3 asal (`resolveS3ConfigForFile`) dengan fallback node default, lalu mengisi cache lokal (TTL 30 hari).
   - `deleteJsonShard`: menghapus cache lokal + objek JSON S3 saat record dihapus.
   - `hydrateManyWithConcurrency`: membatasi fetch paralel S3 maksimal 5 koneksi bersamaan saat meload batch.
3. **100% Backward Compatibility & Graceful Fallback:**
   - Jika S3 belum dikonfigurasi oleh user baru, payload tetap ditulis inline ke PostgreSQL secara otomatis tanpa error.
   - Jika membaca baris lama (*legacy inline*), UI tetap membaca nilai kolom inline ketika `*_json_id` kosong.
4. **Idempotent DB Sync Cleanup:**
   - Setiap skrip `.sql` terkait di `/database/` sudah dilengkapi perintah `UPDATE` idempotent untuk mengosongkan kolom inline berat pada baris yang sudah memiliki `*_json_id` valid (bukan prefix `local_`, `err_`, `insight_`, `stored_`, `blob:`). Aman dijalankan berkali-kali lewat `api/db-sync.ts`.

### 1.2 Peta Lengkap Offloading Per Modul & Tabel

| Modul / Tabel DB | Prefix Key S3 & Cache Kind | Kolom Tetap Inline di PostgreSQL | Payload Dipindah ke JSON S3 (`*_json_id`) | Mekanisme List vs Detail |
| :--- | :--- | :--- | :--- | :--- |
| **`brainstorming`** | `brainstorming_<id>_<ts>.json` (`kind: 'brainstorming'`) | `id`, `label`, `roughIdea`, `proposedTitle`, `researchGap`, `keywords`, `pillars`, `session_status`, `target_language`, `linked_research_id`, `pillars_count`, `refs_total_count`, `refs_selected_count`, `isFavorite`, `isUsed`, `search_index` | `problemStatement`, `researchQuestion`, `methodology`, `population`, `proposedAbstract`, `externalRefs`, `internalRefs`, `exploration_angles`, `title_proposals`, `key_variables`, `investigation_questions`, `discussion_pillars`, `openalex_queries`, `recommended_references`, `scratchpad_notes`, `field_translations` | List UI (`BrainstormingMain`) pakai `BRAINSTORMING_LIST_COLUMNS` + counter fallback; detail workspace (`BrainstormingDetail`) hydrate via `fetchBrainstormingByIdFromSupabase` + `isDirtyRef` merge guard. |
| **`tracer_projects`** | `tracer_proj_<id>_<ts>.json` (`kind: 'tracer_project'`) | `id`, `title`, `label`, `topic`, `keywords`, `category`, `authors`, `startDate`, `estEndDate`, `status`, `progress`, `linkedPublicationIds`, `externalPubsCount`, `vaultJsonId`, `storageNodeUrl`, `search_index` | `problemStatement`, `researchGap`, `researchQuestion`, `methodology`, `population`, `externalPublications`, `vault_items` | `TracerMain` & list memakai `externalPubsCount` tanpa menarik `externalPublications`/`vault_items`; `TracerDetail` hydrate via `fetchTracerProjectByIdFromSupabase`. |
| **`tracer_logs`** | `tracer_log_<id>_<ts>.json` (`kind: 'tracer_log'`) | `id`, `projectId` (FK CASCADE), `date`, `title`, `logJsonId`, `storageNodeUrl` | `description`, `vault_items` | Hydrate batch terkontrol via `hydrateManyWithConcurrency(..., 5)` saat tab Notes dibuka + cleanup binary `vault_items` & JSON shard saat hapus log/proyek. |
| **`tracer_references`** | `tracer_ref_<id>_<ts>.json` (`kind: 'tracer_reference'`) | `id`, `projectId` (FK CASCADE), `collectionId`, `contentJsonId`, `storageNodeUrl` | `quotes`, `note` | Hydrate batch terkontrol (`concurrency = 5`) saat tab References dibuka. |
| **`tracer_finance`** | `tracer_fin_<id>_<ts>.json` (`kind: 'tracer_finance'`) | `id`, `projectId` (FK CASCADE), `date`, `currency`, `category`, `exchangeRate`, `reportingCurrency`, `credit`, `debit`, `balance`, `description`, `attachmentsJsonId`, `storageNodeUrl` | `attachments` (daftar bukti kuitansi/link) | Angka pembukuan & deskripsi singkat tetap di SQL untuk agregasi saldo cepat; lampiran di-hydrate saat dibutuhkan. |
| **`review_projects` & `review_items`** *(Bundled Corpus)* | `review_corpus_<projectId>_<ts>.json` (`kind: 'review_corpus'`) | Semua metadata sitasi (`title`, `authors`, `year`, `journal_name`, `doi`, `pmid`, `arxiv_id`, `url`, `keywords`, `screening_status`, `exclusion_reason`, `is_duplicate`, `duplicate_of_id`, `reviewer_notes`, `theme_id`, `custom_tags`, `search_index`) + `corpus_json_id` di `review_projects` | `Record<reviewItemId, abstract>` — **1 file JSON bundel per proyek** (bukan 1 file per sitasi) | Import ribuan sitasi RIS/OpenAlex cukup **1 kali PUT S3**. Update status screening (`Include`/`Exclude`/dedupe) melewati diff-check (`hasChanges`) sehingga **0 S3 request**. Kolom `review_items.abstract` dikosongkan dan diganti `search_index` (maks 350 karakter). |
| **`library_study_cards`** | `review_card_<id>_<ts>.json` (`kind: 'review_card'`) | `id`, `library_item_id`, `review_item_id`, `coverage_type`, `confidence_level`, `extraction_status`, `extraction_error`, `manual_locked`, `study_design`, `context_country`, `ai_provider`, `ai_model`, `card_json_id`, `storage_node_url`, `extracted_at` | `research_question`, `methodology`, `sample_scope`, `variables_or_intervention`, `key_findings`, `limitations`, `future_research`, `quality_appraisal`, `evidence_quotes`, `compact_summary` | Metadata matrix status tetap cepat difilter di SQL; detail ekstraksi kartu di-hydrate paralel terkontrol (`concurrency = 5`). |
| **`review_themes`** | `review_theme_<id>_<ts>.json` (`kind: 'review_theme'`) | `id`, `project_id` (FK CASCADE), `name`, `description`, `sort_order`, `review_item_ids`, `cited_item_ids`, `is_generated`, `theme_json_id`, `storage_node_url` | `consensus_points`, `contradiction_points`, `methodology_gaps`, `blueprint_outline`, `synthesis_narrative` | Daftar tema tetap ringan; sintesis naratif panjang & blueprint dimuat dari S3 + dibersihkan penuh saat tema/proyek dihapus. |
| **`teaching_items`** | `teaching_<id>_<ts>.json` (`kind: 'teaching'`) | Metadata jadwal, SKS, institusi, kelas, topik, metode, realisasi jam, absensi (`totalStudentsPresent`, `attendancePercentage`), `status`, `vaultJsonId`, `storageNodeUrl`, `search_index` | `learningOutcomes`, `referenceLinks`, `presentationId`, `questionBankId`, `attachmentLink`, `assessmentCriteria`, `problems`, `reflection`, `vault_items` | List pakai `TEACHING_LIST_COLUMNS`; `fetchTeachingByIdFromSupabase` & `fetchAllTeachingForReportFromSupabase` (agregator Teaching Report & export PDF/Excel) otomatis hydrate S3. |
| **`publications`** | `pub_<id>_<ts>.json` (`kind: 'publication'`) | Identitas karya ilmiah, `authors`, `authorList`, `type`, `status`, `publisherName`, `researchDomain`, `affiliation`, `indexing`, `quartile`, `doi`, `issn_isbn`, `volume`, `issue`, `pages`, `year`, tanggal submit/terbit, `brainstormingId`, `libraryId`, `keywords`, `isFavorite`, `vaultJsonId`, `storageNodeUrl`, `search_index` | `abstract`, `remarks`, `vault_items` | List pakai `PUBLICATION_LIST_COLUMNS`; CV Generator & card view tetap lengkap karena field CV ada di kolom inline; `fetchPublicationByIdFromSupabase` hydrate detail S3. |
| **`activities`** | `act_<id>_<ts>.json` (`kind: 'activity'`) | `id`, `type`, `eventName`, `organizer`, `location`, `level`, `startDate`, `endDate`, `role`, `description` (tetap inline untuk CV Generator), `certificateNumber`, `credit`, `link`, `isFavorite`, `vault_count`, `certificateFileId`, `certificateNodeUrl`, `certificateFileName`, `certificateMimeType`, `vaultJsonId`, `storageNodeUrl`, `search_index` | `notes`, `vault_items` | `ActivityMain` & `ActivityCard` membaca `vaultCount` dari DB tanpa mengunduh `vault_items`; `fetchActivityByIdFromSupabase` hydrate detail saat modal dibuka. |
| **`saved_literature`** | `saved_lit_<id>_<ts>.json` (`kind: 'saved_literature'`) | `id`, `title`, `authors`, `year`, `doi`, `venue`, `citationCount`, `isOpenAccess`, `pdfUrl`, `oaUrl`, `url`, `sourceApi`, `savedAt`, `lit_json_id`, `storage_node_url`, `search_index` | `abstract` | `fetchSavedLiteraturePaginated` pakai `SAVED_LIT_LIST_COLUMNS` lalu hydrate `abstract` via `hydrateManyWithConcurrency(..., 5)` dari cache IDB/S3. |
| **Modul Sebelumnya *(Referensi Lengkap)*** | `detail_*` / `explanation_*` / `mindmap_*` / `supporting_*` (`library_items`), `note_*` (`notes`), `consult_*` (`consultations`), `learn_*` (`library_learning_sessions`) | Metadata utama + status + skor + foreign keys + `*_json_id` | Konten panjang AI / rich-text note / transkrip chat / soal evaluasi | Sudah berjalan sebelumnya dan dibersihkan via cleanup SQL idempotent. |

### 1.3 Proteksi Kuota Class A & Class B Tigris S3
- **Kenapa tidak memecah 1 file JSON per item `review_items`?** Jika user mengimpor 2.000 sitasi RIS ke Literature Review, 2.000 file terpisah akan langsung memakan **2.000 Class A (`PUT`)** (20% kuota bulanan habis seketika!). Dengan **Bundled Corpus (`review_corpus_<projectId>.json`)**, 2.000 sitasi hanya butuh **1 Class A (`PUT`)** saat import dan **0 Class A** ketika screening `Include`/`Exclude`/`Maybe`!
- **Conditional Sharding:** Jika `hasHeavy*Content(item)` bernilai `false` (misalnya user baru membuat item kosong atau hanya judul & tanggal), aplikasi **tidak mengunggah file JSON kosong ke S3** (0 Class A). Jika sebelumnya ada shard lalu seluruh field berat dikosongkan, shard lama otomatis dihapus.
- **Perlindungan Class B (`GET`):** `libraryCacheService.ts` memakai RAM LRU + IndexedDB 30 hari berdasarkan kunci S3 yang *immutable* (`<prefix>_<id>_<timestamp>.json`). Membuka item yang sama berkali-kali selama 30 hari hampir selalu **0 Class B request ke Tigris**.

---

## 2. Bab 2 — Pemisahan 2 Database Opsional (Supabase DB #1 + Neon DB #2) & Push Notification Harian

Bagian ini telah **disetujui dan diimplementasikan** untuk menjamin kapasitas aplikasi tetap longgar untuk pemakaian jangka panjang (>10 tahun, skema *single-user / beli putus*) dengan integrasi 1-klik di Settings tanpa memutus fitur lintas modul.

### 2.1 Mengapa Functional Split Toggleable (`1 DB` vs `2 DB`)?
User dapat memulai dengan **1 DB Supabase** (default saat deploy awal) atau langsung mengaktifkan **2 DB (Supabase + Neon)** dari halaman **Settings -> Database Sync** kapan saja, tanpa migrasi manual yang rumit:
- **Mode `1 DB (Supabase Only)`:** Seluruh tabel tetap beroperasi pada Supabase DB #1.
- **Mode `2 DB (Supabase + Neon)`:** Modul *Heavy Research Workbench* dipindahkan ke **Neon PostgreSQL (DB #2)** melalui proxy serverless terautentikasi (`/api/neon/query`), sementara DB #1 tetap menjaga seluruh *Core Library*, *Portfolio*, *Tracer*, *System Config*, dan *Push Notification*.

### 2.2 Pembagian Tabel Final (Functional Split)

#### **DB #1 — Supabase PostgreSQL (500 MB) : "Core Workspace, Library, Learning, Tracer & Portfolio"**
1. **Sistem, Kredensial & Push Notification:** `profiles`, `education_history`, `career_history`, `access`, `app_api_keys`, `storage_nodes`, `ping_monitoring`, `connection_test_items`, `system_db_config` (menyimpan mode `single`/`dual` + URI Neon terenkripsi AES-256-GCM), `push_subscriptions` (konfigurasi jadwal jam notif harian & Web Push subscription).
2. **Core Library & Child Tables (terikat FK ke `library_items`):**
   - `library_items`, `library_folders`, `library_folder_items`
   - `library_annotations`, `mindmap_data`, `consultations`, `notes`
   - `questions`, `question_folders`, `question_folder_items`
   - `library_learning_states`, `library_learning_sessions` *(sumber trigger Spaced Repetition pada Push Notification harian)*
3. **Research Tracer (Tetap di DB #1 agar Dashboard Heatmap & link Publikasi instan dalam 1 DB):**
   - `tracer_projects`, `tracer_todos`, `tracer_logs`, `tracer_references`, `tracer_finance` *(sumber trigger deadline Todo pada Push Notification harian)*
4. **Portfolio, Teaching & CV:**
   - `teaching_items`, `activities`, `publications`, `cv_documents`

#### **DB #2 — Neon PostgreSQL Free (~512 MB / proyek) : "Heavy Research & Literature Workbench"**
Fokus pada 3 klaster eksplorasi & riset dengan potensi baris paling masif namun paling longgar ketergantungan FK-nya:
1. **`saved_literature`** (ribuan bookmark pencarian literatur OpenAlex/Crossref/Semantic Scholar)
2. **Cluster Systematic Review:** `review_projects`, `review_items`, `library_study_cards`, `review_themes`
3. **`brainstorming`** *(tetap mendukung `Promote to Research` -> membuat `tracer_projects` di DB #1 + kompensasi rollback bila update DB #2 gagal)*

### 2.3 Arsitektur Teknis Final (Transport, Kuota Neon & Notifikasi)

| Aspek Teknis | Implementasi Final | Alasan & Proteksi |
| :--- | :--- | :--- |
| **Client Routing & Transport** | `src/logic/libs/researchDbClient.ts` + Serverless Proxy `/api/neon/query` | URI Neon disimpan di env server (`NEON_DATABASE_URL`) atau terenkripsi **AES-256-GCM** di `system_db_config`. Browser hanya mengirim query terparameterisasi lewat endpoint terautentikasi (cookie/Bearer HMAC session), sehingga kredensial Neon tidak pernah terekspos ke browser dan skema tetap zero-dependency Auth pihak ketiga. |
| **Kuota Neon & Zero-Ping Rule** | **TANPA cron keep-alive ke Neon** (`/api/cron-ping` hanya menyentuh Supabase DB #1) | Neon otomatis *scale-to-zero* setelah 5 menit idle dan bangun otomatis (~0.5–1.5s) saat user membuka menu *Saved Literature*, *Literature Review*, atau *Brainstorming*. Jatah ~100 CU-hours/bulan aman 100% sepanjang bulan. |
| **Schema Sync 2 Target (`api/db-sync.ts`)** | Switcher **`Primary DB (Supabase)`** & **`Secondary DB (Neon)`** di `DatabaseSyncPanel` | Menjalankan `PRIMARY_SQL_FILES` di Supabase dan hanya 3 file (`saved_literature.sql`, `brainstorming.sql`, `literature_review.sql`) di Neon tanpa mengeksekusi `NOTIFY pgrst` ke Neon. |
| **1-Click Auto-Migrate Supabase -> Neon** | Endpoint `/api/db-migrate` + UI di `DatabaseSyncPanel` | Menyalin seluruh baris riset secara batch dari Supabase ke Neon, memverifikasi kecocokan jumlah baris (`sourceCount === targetCount`), dan menyediakan tombol cleanup terpisah untuk menghapus salinan lama di Supabase hanya setelah verifikasi sukses. |
| **Cross-DB Orphan Protection** | Soft cleanup & graceful UI badge | Saat `library_items` dihapus di DB #1, `LibrarySupabaseService` memutus referensi `review_items.library_item_id` secara aman dan UI `ResearchReferencesTab` / `VerbatimQuoteFinderModal` menampilkan status *"Removed from Library"* (tidak stuck loading). |
| **Push Notification 1x/Hari (User-Configurable Hour)** | Menu **Settings -> Push Notification** + PWA Service Worker (`src/sw.ts`) + `/api/push-dispatch` | User memilih **jam kirim harian (00:00–23:00)** & zona waktu langsung di UI, berlangganan PWA Push 1-klik, dan menguji notifikasi. Endpoint `/api/push-dispatch` hanya membaca `tracer_todos` & `library_learning_states` di Supabase DB #1 (0 sentuhan ke Neon) dan mengirim maksimal 1 ringkasan per hari pada jam pilihan user. |

---

## 3. Bab 3 — Audit Lengkap Trigram (`pg_trgm`), GIN Index & Field Pencarian (`search_all`)

### 3.1 Mengapa Trigram (`gin_trgm_ops`) Sangat Memakan Ruang & Write Overhead?
Di seluruh Xeenaps, pencarian backend menggunakan `.ilike('search_all', '%kata%')` yang dipercepat oleh **GIN Trigram Index (`USING gin(search_all gin_trgm_ops)`)**.
Cara kerja `pg_trgm`:
- String sepanjang `N` karakter dipecah menjadi potongan 3 huruf (*trigram*), misalnya `"pembelajaran"` -> `"  p"`, `" pe"`, `"pem"`, `"emb"`, dst.
- Akibatnya, **setiap 1 KB teks di `search_all` menghasilkan ±2 KB hingga 4 KB data di GIN index** (belum termasuk teks di kolom `search_all` itu sendiri + `search_index` jika masih disimpan!).
- Contoh dampak nyata: mengindex **2.400 karakter `search_index`** di dalam `search_all` pada 10.000 baris berarti menyimpan ±24 MB teks mentah + **±50–90 MB GIN trigram index** hanya untuk satu tabel!

> **Catatan Positif dari Audit Codebase Saat Ini:**  
> Kolom & index `search_vector` (`TSVECTOR`) yang dulu tidak terpakai sudah dibersihkan di `library_items.sql`, `notes.sql`, `questions.sql`, `library_folders.sql`, `consultations.sql` beserta pembersihan `vault_items::text` di trigger `teaching_items`, `publications`, `activities`, dan `brainstorming`.  
> Saat ini yang masih menjadi pembengkak terbesar adalah **penggabungan teks panjang (abstract/summary/notes/search_index) ke dalam `search_all` + `gin_trgm_ops`**.

### 3.2 Matriks Audit Lengkap Semua Tabel Pencarian Saat Ini

| No | Tabel & Trigger | Field Pendek (Metadata / Identitas) yang Masuk `search_all` | Field Panjang / Snippet (`search_index`) yang Masuk `search_all` | Batas `search_index` Saat Ini | Penilaian Bobot Bloat Index | Rekomendasi & Opsi Diskusi |
| :---: | :--- | :--- | :--- | :--- | :---: | :--- |
| **1** | **`library_items`** (`trg_library_items_search_vector`) | `title`, `authors`, `topic`, `subtopic`, `publisher`, `journalname`, `category`, `doi`, `tags.keywords`, `tags.labels` | *(Saat ini di SQL: `abstract` & `maininfo` sudah dikeluarkan dari trigger pada Fase B.2!)* | **0 char** *(tidak pakai `search_index`)* | **RENDAH** *(Sangat Optimal!)* | **Pertahankan** konfigurasi sekarang — sangat ramping & akurat untuk pencarian koleksi. *(Diskusi: apakah `issn`, `isbn`, `pmid`, `arxivid`, atau `year` perlu ditambahkan ke `search_all`? Karena pendek, dampaknya nyaris 0 byte!)* |
| **2** | **`review_items`** (`trg_review_items_search`) | `title`, `authors`, `year`, `journal_name`, `doi`, `keywords` | `search_index` (cuplikan `abstract`), `exclusion_reason`, `reviewer_notes`, plus fallback `abstract` | **800 char** (`abstract`) | **TINGGI** *(jika 1 proyek review berisi 2.000–10.000 sitasi)* | **Titik penghematan terbesar!** Pada *Systematic Review*, jumlah baris bisa 10x–20x lipat lebih banyak dari `library_items`. **Opsi A:** Pangkas `search_index` ke **300–400 char**. **Opsi B:** Hapus `search_index` sepenuhnya dari `review_items` dan cukup index `title`, `authors`, `year`, `journal_name`, `doi`, `keywords`, `exclusion_reason`, `reviewer_notes` (pencarian screening Rayyan mayoritas mencari judul/penulis/keyword/DOI). |
| **3** | **`saved_literature`** (`trg_saved_literature_search`) | `title`, `venue`, `doi`, `authors::text` | `search_index` (cuplikan `abstract`), plus fallback `abstract` | **1.200 char** (`abstract`) | **SEDANG–TINGGI** *(tergantung jumlah paper disimpan)* | **Opsi A:** Turunkan batas `search_index` dari **1.200 -> 400 char**. **Opsi B:** Hapus `search_index` sehingga pencarian hanya mencakup `title`, `authors`, `venue`, `doi` (paling hemat DB, namun mengetik kata yang hanya muncul di isi abstrak tidak akan cocok). |
| **4** | **`notes`** (`trg_notes_search_vector`) | `label`, `collection_title`, `tags` | `preview_text` + `search_index` (teks polos isi catatan) | **2.500 char** (`NoteSupabaseService.ts:277`) | **SEDANG–TINGGI** *(karena user sering punya ratusan/ribuan catatan)* | Catatan (*Notes*) sering dicari berdasarkan **kalimat/isi catatan**, bukan hanya judul (`label`). **Opsi A:** Pertahankan `search_index` tetapi pangkas dari **2.500 -> 800–1.000 char** + hindari duplikasi dengan `preview_text` (jika `search_index` sudah berisi awal teks, `preview_text` tidak perlu digabung dobel!). **Opsi B:** Cukup `label`, `collection_title`, `tags`, `preview_text` (~250 char). |
| **5** | **`brainstorming`** (`trg_brainstorming_search_all`) | `label`, `roughIdea`, `proposedTitle`, `researchGap`, `session_status`, `keywords`, `pillars` | `search_index` (titles, variables, pillars, queries, problemStatement, researchQuestion, methodology, population, scratchpadNotes) + fallback kolom lama | **2.400 char** | **SEDANG** *(jumlah sesi per user biasanya puluhan–ratusan)* | `roughIdea`, `proposedTitle`, `researchGap`, `keywords`, `pillars` sudah cukup kaya! **Opsi:** Pangkas `search_index` dari **2.400 -> 600–800 char** (cukup muat `titleProposals`, `keyVariables`, `problemStatement` ringkas) agar tidak menduplikasi `pillars` & `keywords`. |
| **6** | **`tracer_projects`** (`trg_tracer_projects_search_all`) | `title`, `label`, `topic`, `category`, `status`, `authors`, `keywords` | `search_index` (problemStatement, gap, RQ, methodology, population, externalPubs titles, vault labels) + fallback kolom lama | **2.400 char** | **RENDAH–SEDANG** *(jumlah proyek riset biasanya 5–100)* | **Opsi:** Pangkas `search_index` ke **600–800 char** (fokus di `problemStatement` + judul `externalPublications` & nama lampiran), karena jumlah baris `tracer_projects` jarang ribuan. |
| **7** | **`teaching_items`** (`trg_teaching_items_search_all`) | `label`, `courseCode`, `courseTitle`, `topic`, `institution`, `faculty`, `program`, `classGroup`, `location`, `method`, `role`, `status` | `search_index` (outcomes, problems, reflection, assessment, links, slides, questions, vault labels) + fallback `learningOutcomes` | **2.400 char** | **RENDAH–SEDANG** *(~30–100 sesi/semester)* | **Opsi:** Pangkas `search_index` dari **2.400 -> 600 char** (cukup `learningOutcomes` ringkas + judul slide/lampiran) karena `courseCode`, `courseTitle`, `topic`, `classGroup`, dan `institution` sudah mencakup 95% kebutuhan filter Teaching. |
| **8** | **`publications`** (`trg_publications_search_all`) | `title`, `authors`, `authorList::text`, `type`, `status`, `publisherName`, `researchDomain`, `affiliation`, `indexing`, `quartile`, `doi`, `issn_isbn`, `year`, `keywords` | `search_index` (abstract, remarks, vault labels) + fallback `abstract` & `remarks` | **2.400 char** | **RENDAH** *(biasanya 10–300 publikasi per dosen)* | Catatan kecil: `authorList::text` menyertakan karakter JSON (`{"name":...}`) yang tidak perlu ikut di-trigram. **Opsi:** Pangkas `search_index` ke **600 char** & bersihkan markup JSON `authorList` bila mau ekstra rapi. |
| **9** | **`activities`** (`trg_activities_search_all`) | `eventName`, `organizer`, `location`, `type`, `level`, `role`, `certificateNumber`, `credit` | `description` (strip HTML), `notes`, `search_index` (notes + vault labels) | **1.600 char** | **RENDAH** *(biasanya 20–500 aktivitas)* | **Opsi:** Pangkas `search_index` dari **1.600 -> 500 char** karena `eventName`, `organizer`, `role`, `certificateNumber`, dan `description` pendek sudah terindex. |
| **10** | **`questions`** (`trg_questions_search_vector`) | `customLabel`, `bloomLevel`, `collectionTitle`, `sourceSection`, `language` | `questionText`, **`verbatimReference`** (kutipan bukti PDF bisa sangat panjang!) | *(langsung seluruh `questionText` + `verbatimReference`)* | **SEDANG** *(bisa ribuan soal)* | **Perlu Perhatian!** Jika 1 soal punya `verbatimReference` sepanjang 1.000+ karakter, trigram bank soal ikut membengkak. **Opsi:** Batasi `left(NEW."verbatimReference", 250)` atau keluarkan `verbatimReference` dari `search_all` dan cukup index `questionText` + `customLabel` + `bloomLevel` + `collectionTitle` + `sourceSection`. |
| **11** | **`consultations`** (`trg_consultations_search_vector`) | `title`, `source_context` | `last_message_preview` | *(ringkas per sesi)* | **RENDAH** | Sudah sangat ramping (`idx_consultations_search_all_trgm`). Aman dipertahankan. |
| **12** | **`library_folders` & `question_folders`** | `name` | `description` | *(ringkas per folder)* | **SANGAT RENDAH** | Sudah sangat ramping. Aman dipertahankan. |
| **13** | **`cv_documents`** (`trg_cv_documents_search_all`) | `title`, `template` | `aiSummary` | *(ringkas per dokumen CV)* | **SANGAT RENDAH** | Sudah sangat ramping. Aman dipertahankan. |

### 3.3 Standar Final Penyetelan Pencarian (`search_all`) yang Dieksekusi
1. **`review_items` (`ReviewSupabaseService.ts` + `literature_review.sql`):** Batas `search_index` diturunkan dari `800 -> 350` karakter (menjaga konteks awal abstrak tanpa duplikasi `abstract` penuh di trigger SQL).
2. **`saved_literature` (`SavedLiteratureService.ts` + `saved_literature.sql`):** Batas `search_index` diturunkan dari `1.200 -> 400` karakter.
3. **`notes` (`NoteService.ts`, `NoteSupabaseService.ts` + `notes.sql`):** Batas `search_index` diturunkan dari `2.500 -> 900` karakter + menghindari penggabungan ganda `preview_text` di trigger bila `search_index` sudah terisi.
4. **`questions` (`questions.sql`):** Panjang `verbatimReference` di trigger `search_all` dibatasi maksimal `250` karakter (`left(..., 250)`).
5. **`teaching_items`, `brainstorming`, `publications`, `tracer_projects` (`700` char) & `activities` (`500` char):** Batas `search_index` diseragamkan menjadi **500–700 karakter**, trigger `publications` membersihkan karakter JSON mentah dari `authorList`, dan pembaruan baris lama berjalan idempotent saat **DB Sync**.

---

## 4. Lampiran — Checklist Eksekusi

- `[x]` **Keputusan Pencarian Trigram (`search_all`):** Batas `search_index` disetujui & diterapkan (`350`, `400`, `900`, `250`, `700`/`500`) di service + `.sql` trigger idempotent.
- `[x]` **Keputusan Rencana 2 DB (Supabase + Neon):** Mode toggleable `single` (default) vs `dual` diimplementasikan lewat `/api/neon/query`, `/api/db-config`, `/api/db-migrate`, dengan `tracer_*` tetap di DB #1, nol cron-ping ke Neon, dan Push Notification harian 1x/hari (jam pilihan user).
- `[ ]` **Eksekusi DB Sync oleh Pemilik Deployment:** Jalankan **Database Sync** di halaman Settings (**Primary DB** terlebih dahulu, lalu **Secondary DB** bila mode `2 DB` diaktifkan) setelah deploy.
