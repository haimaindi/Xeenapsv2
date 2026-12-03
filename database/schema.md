# Xeenaps Database Schema Documentation (Supabase PostgreSQL)

Dokumentasi terpusat untuk skema database Xeenaps yang berjalan di Supabase, mengacu pada standard `GUIDANCE/DatabaseRule.md`, `GUIDANCE/TimeRule.md`, dan `GUIDANCE/ActiveDatabaseRule.md`.

---

## Standar Kolom Audit Trail (Wajib di Setiap Tabel Entitas)
Setiap entitas data memiliki 8 kolom audit:
1. `created_datetime` (TIMESTAMPTZ) - Pencatatan tanggal/waktu manual/bisnis oleh user.
2. `updated_datetime` (TIMESTAMPTZ) - Pembaruan tanggal/waktu manual/bisnis oleh user.
3. `created_at` (TIMESTAMPTZ DEFAULT NOW()) - Waktu fisik record dibuat di database.
4. `created_by` (TEXT DEFAULT 'admin-01') - User pembuat data.
5. `created_timezone` (VARCHAR(64) DEFAULT 'Asia/Jakarta') - IANA identifier zona waktu saat data dibuat.
6. `updated_at` (TIMESTAMPTZ DEFAULT NOW()) - Waktu fisik record diupdate di database.
7. `updated_by` (TEXT DEFAULT 'admin-01') - User pengubah data terakhir.
8. `updated_timezone` (VARCHAR(64) DEFAULT 'Asia/Jakarta') - IANA identifier zona waktu saat data diupdate.

---

## 1. Tabel: `ping_monitoring` (Keep-Alive Singleton Table)
Menyimpan metrik dan heartbeat untuk mencegah auto-pause instance database Supabase.
* `id` (TEXT, Primary Key) - Fixed ID `'ping-singleton-01'` (HANYA 1 BARIS / SINGLETON)
* `service_name` (TEXT) - Nama layanan
* `ping_source` (VARCHAR(64)) - e.g. `'CRON_GAS_02AM'`, `'CLIENT_HEARTBEAT'`
* `status` (VARCHAR(32)) - `'ACTIVE' | 'WARNING' | 'ERROR'`
* `response_time_ms` (INTEGER) - Waktu respons ping dalam milidetik
* `last_ping_at` (TIMESTAMPTZ) - Waktu ping terakhir (UTC)
* `last_ping_timezone` (VARCHAR(64)) - IANA Timezone saat ping
* `metadata` (JSONB) - Informasi runtime
* `created_at` (TIMESTAMPTZ)
* `updated_at` (TIMESTAMPTZ)

---

## 2. Tabel: `access`
Menyimpan akses gerbang aplikasi untuk skema 1 user / personal ecosystem.
* `uuid` (TEXT, Primary Key) - default `'admin-01'`
* `password` (TEXT) - Sandi akses sistem
* `created_at` (TIMESTAMPTZ DEFAULT NOW())
* `updated_at` (TIMESTAMPTZ DEFAULT NOW())

---

## 3. Tabel: `app_api_keys`
Menyimpan kunci API dinamis untuk failover client-side multi-provider.
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `provider` (TEXT) - `'gemini' | 'groq' | 'scrapingant' | 'openrouter' | 'glm'`
* `key_value` (TEXT) - Nilai kunci API
* `label` (TEXT) - Catatan/nama kunci
* `is_active` (BOOLEAN DEFAULT TRUE)
* *Kolom Audit Trail Standar*

---

## 4. Tabel: `library_items`
Menyimpan metadata, Abstract/Overview, serta metadata ringan Tab `Image`, `Video`, `Audio` langsung di PostgreSQL agar terindex & cepat diakses, sementara payload konten berat pada Tab `Explanation` (`explanation_json_id`), Tab `Mind Map` (`mindmap_json_id`), transkrip skrip audio/referensi terstruktur/terjemahan abstrak (`supporting_json_id`), teks ekstraksi (`extractedjsonid`), serta file binary (`fileid`, audio `.wav`) disimpan di Tigris S3. Kolom legacy `insightjsonid` dipertahankan untuk backward compatibility item lama.
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `title` (TEXT NOT NULL)
* `type` (VARCHAR(32) DEFAULT 'Literature')
* `category` (VARCHAR(64) DEFAULT 'General')
* `topic` (TEXT)
* `subtopic` (TEXT)
* `authors` (TEXT[] DEFAULT '{}')
* `publisher` (TEXT)
* `year` (VARCHAR(16))
* `fulldate` (VARCHAR(32))
* `pubinfo` (JSONB DEFAULT '{}'::jsonb) - *Deprecated duplicate write* (dipertahankan sementara untuk backward-compatible read row lama; metadata ditulis ke kolom flat)
* `identifiers` (JSONB DEFAULT '{}'::jsonb) - *Deprecated duplicate write* (dipertahankan sementara untuk backward-compatible read row lama; metadata ditulis ke kolom flat)
* `journalname` (TEXT), `volume` (VARCHAR(32)), `issue` (VARCHAR(32)), `pages` (VARCHAR(32))
* `doi` (TEXT), `issn` (VARCHAR(32)), `isbn` (VARCHAR(32)), `pmid` (VARCHAR(32)), `arxivid` (VARCHAR(32)), `bibcode` (VARCHAR(32))
* `source` (VARCHAR(32) DEFAULT 'LINK') - `'LINK' | 'FILE' | 'NOTE' | 'BOOK' | 'VIDEO'`
* `format` (VARCHAR(32) DEFAULT 'PDF')
* `url` (TEXT)
* `fileid` (TEXT) - Key berkas binary (PDF/DOCX/PPTX) di Tigris S3
* `imageview` (TEXT), `youtubeid` (TEXT)
* `extractedjsonid` (TEXT) - Key shard teks hasil ekstraksi (`.txt`) di Tigris S3
* `explanation_json_id` (TEXT) - Key shard JSON khusus Tab Explanation (`explanation_*.json`) di Tigris S3
* `mindmap_json_id` (TEXT) - Key shard JSON khusus Tab Mind Map (`mindmap_*.json`) di Tigris S3 (lazy-load saat tab dibuka)
* `supporting_json_id` (TEXT) - Key shard JSON payload pendukung berat (`supporting_*.json`: `audios[].scriptTurns`, `structuredReferences`, `abstractTranslations`) di Tigris S3
* `insightjsonid` (TEXT) - Key shard JSON detail gabungan legacy (`detail_*.json`) untuk backward compatibility baca
* `storagenodeurl` (TEXT) - URL node penyimpanan Tigris S3
* `storage_manifest` (JSONB DEFAULT '{}'::jsonb) - Peta lokasi node & ukuran byte per-aset S3 (`mainFile`, `extracted`, `explanation`, `mindmap`, `supporting`, `detailLegacy`)
* `tags` (JSONB DEFAULT '{"keywords": [], "labels": []}'::jsonb)
* `abstract`, `maininfo`, `intextharvard`, `bibharvard` (TEXT) - Disimpan langsung di Supabase PostgreSQL (Tab Overview)
* `summary`, `strength`, `weakness`, `researchmethodology`, `unfamiliarterminology`, `quicktipsforyou` (TEXT) - Disimpan di shard `explanation_json_id` di S3 (fallback inline bila S3 belum aktif)
* `supportingreferences` (JSONB DEFAULT '{}'::jsonb) - Menyimpan metadata ringan `images`, `videos`, `videoUrl`, `audios` (tanpa `scriptTurns`), `audioUrl`, `audioAssetKeys`, `translatedLanguages`, `structuredReferenceCount`, `references`, dan `queries` inline di Supabase (payload berat di-shard ke `supporting_json_id`)
* `mindmap_data` (JSONB) - Disimpan di shard S3 `mindmap_json_id` (fallback inline bila S3 belum aktif)
* `isfavorite` (BOOLEAN DEFAULT FALSE)
* `isbookmarked` (BOOLEAN DEFAULT FALSE)
* `is_deleted` (BOOLEAN DEFAULT FALSE)
* `search_all` (TEXT) - Agregasi teks metadata, penulis, tags, dan DOI terindex `pg_trgm` (`gin_trgm_ops`) untuk pencarian cepat (`search_vector` dihapus pada Fase B.1; `abstract` & `maininfo` dikeluarkan pada Fase B.2)
* *Kolom Audit Trail Standar*

---

## 5. Tabel: `notes` (Unified Library-Linked & Independent Notes)
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `collection_id` (UUID NULLABLE) -> `FOREIGN KEY REFERENCES library_items(id) ON DELETE CASCADE ON UPDATE CASCADE` (`NULL` = Standalone Note)
* `collection_title` (TEXT DEFAULT '')
* `label` (TEXT NOT NULL DEFAULT 'Untitled Note')
* `preview_text` (TEXT DEFAULT '') - Cuplikan teks polos ringkas untuk tampilan kartu/daftar
* `tags` (TEXT[] DEFAULT '{}') - Label tag pengelompokan catatan
* `note_color` (VARCHAR(24) DEFAULT 'default') - Warna kartu (`'default' | 'sky' | 'amber' | 'emerald' | 'rose' | 'slate'`)
* `attachments_count` (INTEGER DEFAULT 0) - Jumlah lampiran media/link/file
* `note_json_id` (TEXT DEFAULT '') - Kunci shard JSON isi rich-text & lampiran di Tigris S3
* `storage_node_url` (TEXT DEFAULT '') - URL node penyimpanan Tigris S3
* `content_json` (JSONB DEFAULT '{}'::jsonb) - Cadangan fallback saat S3 belum dikonfigurasi
* `search_index` (TEXT DEFAULT '') - Indeks teks polos untuk pencarian `pg_trgm`
* `is_favorite` (BOOLEAN DEFAULT FALSE) - Status Pin catatan
* `is_used` (BOOLEAN DEFAULT FALSE)
* `search_all` (TEXT) - Auto-populated via trigger `trg_notes_search_vector` (`pg_trgm`)
* *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 6. Tabel: `teaching_items`
Menyimpan seluruh siklus sesi pengajaran dosen (Schedule, Substance & Resource Attachments, Report & Reflection, serta Documentation Folder `vault_items`).
* `id` (TEXT, Primary Key)
* `label` (TEXT NOT NULL DEFAULT '') - Label atau kode singkat sesi
* `"teachingDate"` (VARCHAR(32) NOT NULL DEFAULT '') - Tanggal pelaksanaan sesi
* `"startTime"`, `"endTime"` (VARCHAR(16)) - Jam mulai dan selesai rencana
* `institution`, `faculty`, `program`, `"academicYear"`, `semester`, `"classGroup"` - Konteks kelas & institusi
* `"meetingNo"`, `mode`, `"plannedStudents"`, `location`, `"eventColor"` - Pengaturan pertemuan
* `"courseCode"`, `"courseTitle"`, `"theoryCredits"`, `"practicalCredits"`, `"courseType"`, `"educationLevel"`, `topic`, `method`, `role`, `"learningOutcomes"` - Substansi materi
* `"referenceLinks"`, `"presentationId"`, `"questionBankId"`, `"attachmentLink"` (JSONB DEFAULT '[]'::jsonb) - Empat kelompok lampiran bahan ajar (`library`, `slides`, `questions`, `external`)
* `"actualStartTime"`, `"actualEndTime"`, `"teachingDuration"`, `"totalStudentsPresent"`, `"attendancePercentage"`, `"attendanceListLink"`, `"assignmentType"`, `"assessmentCriteria"`, `problems`, `reflection` - Realisasi, kehadiran, evaluasi & refleksi
* `status` (VARCHAR(32) DEFAULT 'Planned') - `'Planned' | 'Completed' | 'Rescheduled' | 'Cancelled' | 'Substituted'`
* `vault_items` (JSONB DEFAULT '[]'::jsonb) - Folder dokumentasi administrasi sesi (`FILE` di S3 / `LINK`)
* `search_all` (TEXT DEFAULT '', auto-populated via trigger)
* *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 7. Tabel: `activities`
Menyimpan riwayat kegiatan akademik dan profesional pengguna beserta sertifikat utama dan folder dokumentasi pendukung (`vault_items`).
* `id` (TEXT, Primary Key)
* `type` (VARCHAR(64) DEFAULT 'Seminar')
* `"eventName"` (TEXT NOT NULL)
* `organizer` (TEXT DEFAULT '')
* `location` (TEXT DEFAULT '')
* `level` (VARCHAR(64) DEFAULT 'National')
* `"startDate"` (VARCHAR(32) DEFAULT '')
* `"endDate"` (VARCHAR(32) DEFAULT '')
* `role` (VARCHAR(64) DEFAULT 'Participant')
* `description` (TEXT DEFAULT '')
* `notes` (TEXT DEFAULT '')
* `"certificateNumber"` (TEXT DEFAULT '')
* `credit` (TEXT DEFAULT '')
* `link` (TEXT DEFAULT '')
* `"isFavorite"` (BOOLEAN DEFAULT false)
* `vault_items` (JSONB DEFAULT '[]'::jsonb)
* `"certificateFileId"` (TEXT DEFAULT '')
* `"certificateNodeUrl"` (TEXT DEFAULT '')
* `"certificateFileName"` (TEXT DEFAULT '')
* `"certificateMimeType"` (TEXT DEFAULT '')
* `search_all` (TEXT DEFAULT '', auto-populated via trigger)
* *Kolom Audit Trail Standar*

---

## 8. Tabel Modul Research (`tracer_projects`, `tracer_todos`, `tracer_logs`, `tracer_references`, `tracer_finance`)
* **`tracer_projects`**: Workspace proyek riset (identitas, kerangka ilmiah, progress mandiri `0-100%`, `linkedPublicationIds`, `externalPublications` JSONB, dan folder dokumentasi `vault_items` JSONB).
* **`tracer_todos`**: Agenda kerja fleksibel & 14-day heatmap (`isDone`, `startDate`, `deadline`, `completionRemarks`) dengan `FOREIGN KEY ("projectId") REFERENCES tracer_projects(id) ON DELETE CASCADE ON UPDATE CASCADE`.
* **`tracer_logs`**: Tab Notes — catatan kronologis bimbingan, analisis, temuan lapangan, serta lampiran `vault_items` dengan `FOREIGN KEY ("projectId") REFERENCES tracer_projects(id) ON DELETE CASCADE ON UPDATE CASCADE`.
* **`tracer_references`**: Tab References — kurasi pustaka terpilih dari `library_items` beserta catatan relevansi dan kutipan (`quotes`) dengan `FOREIGN KEY ("projectId") REFERENCES tracer_projects(id) ON DELETE CASCADE ON UPDATE CASCADE`.
* **`tracer_finance`**: Tab Finance — catatan kas riset single-currency per transaksi (`currency`, `credit`, `debit`, `balance`, opsional `exchangeRate` & `reportingCurrency` manual, `attachments`) dengan `FOREIGN KEY ("projectId") REFERENCES tracer_projects(id) ON DELETE CASCADE ON UPDATE CASCADE`.
* *Seluruhnya memiliki Kolom Audit Trail Standar, B-Tree Index, & RLS.*

---

## 9. Tabel: `publications` & `brainstorming`
* **`publications`**: Rekam publikasi artikel ilmiah, jurnal, prosiding dengan link ke library/brainstorming.
* **`brainstorming`**: Ide riset tahap awal berbasis AI Concept & Query Synthesis + penelusuran literatur nyata OpenAlex (`session_status`, `target_language`, `roughIdea`, `researchGap` user-owned, `proposedTitle`, `title_proposals`, `exploration_angles`, `key_variables`, `investigation_questions`, `discussion_pillars`, `openalex_queries`, `recommended_references`, `scratchpad_notes`, `linked_research_id`, `field_translations`, serta `search_all` trigger + GIN trigram index).

---

## 10. Tabel: `connection_test_items`
Tabel pengujian CRUD interaktif manual untuk verifikasi koneksi Database Supabase PostgreSQL.
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `test_title` (TEXT NOT NULL) - Judul uji coba
* `test_category` (VARCHAR(64) DEFAULT 'DATABASE_TEST') - Kategori pengujian
* `payload` (JSONB DEFAULT '{}'::jsonb) - Payload data tes
* `notes` (TEXT) - Catatan tambahan
* `status` (VARCHAR(32) DEFAULT 'SUCCESS') - Status uji
* *Kolom Audit Trail Standar*

---

## 11. Tabel: `storage_nodes`
Tabel registrasi node penyimpanan S3 ekspansi (Node #2+) untuk sharding kuota multi-node.
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `node_id` (VARCHAR(64) UNIQUE NOT NULL) - Kode node (e.g. `'node-02'`)
* `label` (VARCHAR(128) NOT NULL) - Label nama tampilan node
* `provider` (VARCHAR(64) DEFAULT 'TIGRIS_S3') - Provider S3 ('TIGRIS_S3' | 'B2_S3')
* `endpoint` (TEXT NOT NULL) - S3 API Endpoint URL
* `bucket` (TEXT NOT NULL) - Nama bucket S3
* `region` (VARCHAR(64) DEFAULT 'auto') - S3 Region
* `access_key_id` (TEXT NOT NULL) - Kunci Access ID
* `encrypted_secret_key` (TEXT NOT NULL) - Kunci Secret S3 terenkripsi AES-256-GCM (Web Crypto API)
* `iv` (TEXT NOT NULL) - Initialization Vector untuk dekripsi client-side
* `quota_limit_bytes` (BIGINT DEFAULT 4500000000) - Batas aman kuota per node (4.5 GB Desimal SI; warning kuning 4.0 GB)
* `used_bytes` (BIGINT DEFAULT 0) - Akumulasi ukuran objek S3 tercatat di database
* `object_count` (INTEGER DEFAULT 0) - Jumlah objek S3 tercatat di database
* `is_locked` (BOOLEAN DEFAULT false) - Kunci blokir upload saat `used_bytes >= quota_limit_bytes`
* `last_calibrated_at` (TIMESTAMPTZ) - Waktu audit fisik terakhir (`ListObjectsV2`)
* `is_active` (BOOLEAN DEFAULT false) - Flag penanda apakah node ini menjadi target upload aktif
* `notes` (TEXT) - Catatan konfigurasi node
* *RPC Idempotent*: `adjust_storage_node_usage`, `reconcile_storage_node_usage`, `set_active_storage_node`
* *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 12. Tabel: `library_annotations` (Zotero-Style Non-Destructive Coordinate Layering)
Menyimpan layer koordinat anotasi PDF (highlight, underline, bounding box, komentar) tanpa memutasi berkas binary PDF fisik di S3.
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `library_id` (UUID) -> `FOREIGN KEY REFERENCES library_items(id) ON DELETE CASCADE ON UPDATE CASCADE`
* `page_number` (INTEGER NOT NULL DEFAULT 1) - Halaman PDF tempat anotasi berada
* `type` (VARCHAR(32) NOT NULL DEFAULT 'highlight') - `'highlight' | 'underline' | 'area' | 'note' | 'draw'`
* `color` (VARCHAR(32) NOT NULL DEFAULT '#FED400') - Kode warna heksadesimal penandaan
* `rects` (JSONB NOT NULL DEFAULT '[]'::jsonb) - Array koordinat ternormalisasi rasio 0.0 s.d 1.0 `[{ x, y, width, height }]` untuk kekebalan zoom/responsif atau stroke points `{ points: [{x, y}], strokeWidth }`
* `selected_text` (TEXT) - Teks asli yang disorot
* `comment` (TEXT) - Catatan/komentar pengguna atas kutipan tersebut
* `tags` (TEXT[] DEFAULT '{}') - Label tag pengelompokan anotasi
* `attachments` (JSONB DEFAULT '[]'::jsonb) - Lampiran multi-modal catatan: link URL eksternal, embed image URL, atau embed video player YouTube/MP4
* *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 13. Tabel: `consultations` (Unified Multi-Turn AI Consultation & PDF Copilot Sessions)
Menyimpan riwayat sesi percakapan riset lintas modul (`Library Consultation Dashboard` dan `PDF Reader AI Copilot`) per item koleksi perpustakaan.
* `id` (UUID, Primary Key DEFAULT gen_random_uuid())
* `library_id` (UUID) -> `FOREIGN KEY REFERENCES library_items(id) ON DELETE CASCADE ON UPDATE CASCADE`
* `title` (TEXT NOT NULL DEFAULT 'New Consultation') - Judul sesi (otomatis dari pertanyaan pertama atau edit manual)
* `source_context` (VARCHAR(32) NOT NULL DEFAULT 'consultation') - Asal sesi (`'consultation' | 'pdf_copilot'`)
* `message_count` (INTEGER NOT NULL DEFAULT 0) - Jumlah pesan di sesi
* `last_message_preview` (TEXT DEFAULT '') - Cuplikan pesan terakhir untuk daftar riwayat & pencarian
* `session_json_id` (TEXT DEFAULT '') - Kunci shard JSON transkrip sesi di Tigris S3
* `storage_node_url` (TEXT DEFAULT '') - URL node penyimpanan S3 aktif
* `messages_json` (JSONB DEFAULT '[]'::jsonb) - Cadangan/cache terstruktur array pesan sesi
* `is_favorite` (BOOLEAN NOT NULL DEFAULT false) - Pin sesi favorit di bagian atas daftar riwayat
* `search_all` (TEXT) - Auto-populated via trigger (`pg_trgm`)
* *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 14. Tabel: `library_learning_states` & `library_learning_sessions` (Active Learning & Spaced Repetition)
* Kolom tambahan pada `library_items`: `is_first_open` (BOOLEAN NOT NULL DEFAULT true) — menandai apakah koleksi baru pertama kali dibuka untuk menawarkan Pre-test awal (item lama di-backfill `false`).
* **`library_learning_states`**:
  * `id` (UUID PK), `library_id` (UUID UNIQUE) -> `FOREIGN KEY REFERENCES library_items(id) ON DELETE CASCADE ON UPDATE CASCADE`
  * `course_status` (`'not_started' | 'active' | 'completed' | 'paused'`)
  * `pretest_session_id`, `pretest_score`, `pretest_completed_at`
  * `latest_score`, `best_score`, `attempt_count`, `streak_count`, `current_interval_days`
  * `last_reviewed_at`, `next_review_at` (TIMESTAMPTZ, terindeks untuk jadwal spaced repetition & Dashboard)
  * `preferred_language`, `latest_weak_sections` (JSONB), `latest_summary_feedback`
* **`library_learning_sessions`**:
  * `id` (UUID PK), `library_id` (UUID FK CASCADE -> `library_items`), `learning_state_id` (UUID FK CASCADE -> `library_learning_states`)
  * `session_type` (`'pretest' | 'quiz' | 'flashcard' | 'brain_dump' | 'feynman'`), `difficulty`, `scope`, `language`, `session_purpose` (`'mastery' | 'drill'`), `custom_focus`
  * `question_count`, `correct_count`, `score`, `complexity_tier`
  * `summary_feedback`, `weak_sections` (JSONB), `recommended_next_days`, `scheduled_next_at`
  * `session_json_id` (Kunci shard JSON detail soal/kunci/jawaban/evaluasi di Tigris S3), `storage_node_url`, `session_payload` (JSONB fallback)
  * *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 15. Tabel: `library_folders` & `library_folder_items` (Many-to-Many Library Folders)
Mengelompokkan koleksi `library_items` ke dalam folder kerja (mis. `"Materi Kuliah A"`) secara non-destruktif tanpa menduplikasi file maupun record Library.
* **`library_folders`**:
  * `id` (UUID, Primary Key DEFAULT gen_random_uuid())
  * `name` (TEXT NOT NULL DEFAULT 'Untitled Folder')
  * `description` (TEXT DEFAULT '')
  * `parent_id` (UUID NULLABLE) -> `FOREIGN KEY REFERENCES library_folders(id) ON DELETE CASCADE ON UPDATE CASCADE`
  * `color` (VARCHAR(32) NOT NULL DEFAULT '#004A74')
  * `is_pinned` (BOOLEAN NOT NULL DEFAULT false)
  * `search_all` (TEXT) - Auto-populated via trigger `trg_library_folders_search_vector` (`pg_trgm`)
  * *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*
* **`library_folder_items`** (Junction Table Many-to-Many):
  * `id` (UUID, Primary Key DEFAULT gen_random_uuid())
  * `folder_id` (UUID NOT NULL) -> `FOREIGN KEY REFERENCES library_folders(id) ON DELETE CASCADE ON UPDATE CASCADE`
  * `library_id` (UUID NOT NULL) -> `FOREIGN KEY REFERENCES library_items(id) ON DELETE CASCADE ON UPDATE CASCADE`
  * `added_at` (TIMESTAMPTZ DEFAULT NOW())
  * `UNIQUE (folder_id, library_id)` (`uq_library_folder_items_pair`)
  * *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 16. Tabel: `questions`, `question_folders` & `question_folder_items` (Bloom's Taxonomy Question Bank & Groups)
* **`questions`**: Menyimpan butir soal MCQ 5 opsi (`A`–`E`) terikat ke `library_items` (`ON DELETE CASCADE ON UPDATE CASCADE`) lengkap dengan level Bloom (`C1`–`C6`), rasional jawaban benar, rasional tiap distraktor, kutipan bukti verbatim (`verbatimReference`), `evidencePage`, `sourceSection`, dan indeks pencarian.
* **`question_folders`**: Grup / Folder soal ujian untuk mengelompokkan soal lintas koleksi perpustakaan secara non-destruktif (`name`, `description`, `color`, `is_pinned`).
* **`question_folder_items`** (Junction Table Many-to-Many):
  * `folder_id` (UUID NOT NULL) -> `FOREIGN KEY REFERENCES question_folders(id) ON DELETE CASCADE ON UPDATE CASCADE`
  * `question_id` (UUID NOT NULL) -> `FOREIGN KEY REFERENCES questions(id) ON DELETE CASCADE ON UPDATE CASCADE`
  * `UNIQUE (folder_id, question_id)` (`uq_question_folder_items_pair`)
  * *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 17. Tabel: `cv_documents` (CV Generator & Curated Archive Registry)
Menyimpan konfigurasi arsip CV selektif yang dibangun dari data `profiles`, `education_history`, `career_history`, `publications`, dan `activities`.
* `id` (TEXT, Primary Key)
* `title` (TEXT NOT NULL) — Judul arsip / versi CV (`document_title`)
* `template` (VARCHAR(64) NOT NULL DEFAULT `'Modern'`) — Pilihan template layout (`Modern` | `Academic` | `Professional`)
* `"fontStyle"` (VARCHAR(64) NOT NULL DEFAULT `'modern-sans'`) — Pilihan pairing tipografi (`modern-sans` | `classic-serif` | `editorial-pairing` | `executive-pairing`)
* `"colorTheme"` (VARCHAR(64) NOT NULL DEFAULT `'slate-navy'`) — Pilihan palet warna tema CV
* `"selectedEducationIds"`, `"selectedCareerIds"`, `"selectedPublicationIds"`, `"selectedActivityIds"` (JSONB Arrays) — ID entri terkurasi
* `"includePhoto"` (BOOLEAN DEFAULT false) — Opsi menampilkan foto profil
* `"aiSummary"` (TEXT DEFAULT '') — Pernyataan profesional (`professional_statement`)
* `"fileId"`, `"storageNodeUrl"` (TEXT DEFAULT '') — Disimpan kosong (`''`) karena file PDF di-render/diunduh secara dinamis tanpa menyimpan file duplikat di storage
* `search_all` (TEXT) — Auto-populated via trigger `trg_cv_documents_search_all`
* *Kolom Audit Trail Standar & Strict Row Level Security (RLS)*

---

## 18. Tabel: `system_db_config` (Dual-DB Architecture Mode & Encrypted Neon Credential)
Menyimpan preferensi routing arsitektur database (`single` untuk Supabase saja vs `dual` untuk pemisahan Research Workbench ke Neon DB #2) serta URI PostgreSQL Neon terenkripsi **AES-256-GCM**.
* `id` (TEXT, Primary Key — singleton `'default'`)
* `db_mode` (VARCHAR(16) NOT NULL DEFAULT `'single'`) — `'single'` | `'dual'`
* `neon_encrypted_uri` (TEXT DEFAULT `''`), `neon_iv` (TEXT DEFAULT `''`), `neon_auth_tag` (TEXT DEFAULT `''`) — Ciphertext AES-256-GCM (hanya didekripsi di server)
* `neon_host_masked` (TEXT DEFAULT `''`) — Host ter-masking untuk indikasi UI Settings
* `last_migrated_at` (TIMESTAMPTZ) — Stempel waktu terakhir kali migrasi batch Supabase -> Neon berhasil
* *Kolom Audit Trail Standar & Policy Akses*

---

## 19. Tabel: `push_subscriptions` & `push_vapid_config` (Daily Configurable Web Push)
Mendukung pengiriman notifikasi harian pada jadwal pilihan user (`HH:mm` format 24 jam).
* **`push_subscriptions`**:
  * `id` (TEXT PK), `endpoint` (TEXT UNIQUE), `p256dh` (TEXT), `auth` (TEXT)
  * `enabled` (BOOLEAN DEFAULT true), `preferred_hour` (INTEGER DEFAULT 8 — jam 0..23), `preferred_minute` (INTEGER DEFAULT 0 — menit 0..59), `dummy_mode` (BOOLEAN DEFAULT false — mode uji coba penjadwalan), `timezone` (VARCHAR(64) DEFAULT `'Asia/Jakarta'`), `last_dispatched_date` (VARCHAR(32) — menyimpan kunci slot `YYYY-MM-DD@HH:mm` agar tidak spam per menit namun bebas tes berkali-kali)
  * *Kolom Audit Trail Standar*
* **`push_vapid_config`**:
  * `id` (TEXT PK — singleton `'default'`), `public_key` (TEXT), `private_key_encrypted` (TEXT — AES-256-GCM), `private_key_iv`, `private_key_auth_tag`, `subject`
