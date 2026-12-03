# XEENAPS PKM — INFRASTRUCTURE SCALING, STACK QUOTA & LONG-TERM STORAGE ARCHITECTURE (`LATEST_STACK_PLAN.md`)

> **Status Dokumen:** Arsip Blueprint & Rencana Teknis Masa Depan (*Deferred Execution — Menunggu Eksekusi & ACC Bertahap*)  
> **Keterkaitan Dokumen:** Melengkapi roadmap fitur di `LATEST PLAN.md` (Sprint 1–5) dengan fokus khusus pada ketahanan infrastruktur gratis **Vercel + Supabase PostgreSQL + Tigris S3** untuk model bisnis *Single-User / Single-Tenant ("Beli Putus")*.  
> **Basis Audit:** Disusun berdasarkan inspeksi kode aktual pada `s3StorageService.ts`, `unifiedStorageService.ts`, `libraryCacheService.ts`, `LibrarySupabaseService.ts`, `supabaseClient.ts`, `ProfileService.ts`, `ContentManagerModal.tsx`, `LibraryDetailView.tsx`, `LibraryAudioTab.tsx`, `LibraryVisualTab.tsx`, `TeachingSupabaseService.ts`, `App.tsx`, `api/cron-ping.ts`, `api/db-sync.ts`, `vercel.json`, serta seluruh skema SQL di `/database/`.

---

## DAFTAR ISI

1. [Ringkasan Eksekutif & Filosofi Arsitektur Stack](#1-ringkasan-eksekutif--filosofi-arsitektur-stack)
2. [Audit Kuota Stack Gratis Saat Ini (Vercel, Tigris S3, Supabase)](#2-audit-kuota-stack-gratis-saat-ini-vercel-tigris-s3-supabase)
3. [Fase A — Hardening Tigris S3 Multi-Node (`node-02+`) & Proteksi Request Class A/B](#3-fase-a--hardening-tigris-s3-multi-node-node-02-dan-proteksi-request-class-ab)
4. [Fase B — Perampingan Database Supabase & Optimasi Egress (Preventive Layer)](#4-fase-b--perampingan-database-supabase--optimasi-egress-preventive-layer)
5. [Fase C — Jembatan `.xeenaps` Cold Archive & Opsional Archive Catalog](#5-fase-c--jembatan-xeenaps-cold-archive--opsional-archive-catalog)
6. [Fase D — *Last Choice*: Dual-Supabase Workspace / Era Switcher](#6-fase-d--last-choice-dual-supabase-workspace--era-switcher)
7. [Aturan Keamanan, Idempotensi SQL & Kepatuhan `AGENTS.md`](#7-aturan-keamanan-idempotensi-sql--kepatuhan-agentsmd)
8. [Urutan Prioritas Eksekusi & Checklist Verifikasi](#8-urutan-prioritas-eksekusi--checklist-verifikasi)

---

## 1. Ringkasan Eksekutif & Filosofi Arsitektur Stack

### 1.1 Prinsip Dasar
1. **Zero-Cost Infrastructure per Pembeli:**  
   Setiap pengguna Xeenaps menjalankan aplikasinya sendiri di atas paket gratis **Vercel (Hobby) + Supabase (Free) + Tigris S3 (Free)**. Tidak ada server terpusat developer.
2. **Satu Otak Relasional + Gudang Blob Tak Terbatas:**  
   * **Supabase PostgreSQL (500 MB)** idealnya tetap **1 project tunggal** selama mungkin karena seluruh 19+ tabel terikat oleh relasi `FOREIGN KEY ... ON DELETE CASCADE` dan fitur lintas modul (Search, Library Folders, Question Bank, Teaching, Research Tracer, Publications, CV Generator).
   * **Tigris S3 (5 GB per akun)** adalah komponen yang secara natural didesain untuk **ekspansi multi-akun (`node-01`, `node-02`, `node-03`, ...)** karena setiap item mencatat alamat bucket-nya (`storagenodeurl`).
3. **Egress Lebih Kritis Daripada Disk DB:**  
   Pada pemakaian personal, batas **Supabase Egress (5 GB/bulan)** jauh lebih cepat terancam habis dibanding kapasitas **DB Storage (500 MB)**, terutama akibat *full-table boot fetch* di `App.tsx`.
4. **Dua Akun Supabase Hanya Sebagai *Last Choice*:**  
   Penggabungan *live* dua database Supabase secara bersamaan (*Dual-Live Merge*) **dilarang** karena merusak integrity SQL, pagination, Full-Text Search, dan menggandakan egress. Jika 500 MB benar-benar penuh setelah perampingan bertahun-tahun, solusi terakhir yang aman adalah **Workspace / Era Switcher** (1 waktu aktif = 1 Supabase utuh) ditambah `.xeenaps` sebagai alat migrasi antar-era.

### 1.2 Hirarki Lapisan Skalabilitas (Defense-in-Depth)

```text
Lapisan 1 (Segera):   Perbaiki 4 Bug Multi-Node Tigris (node-02+) & Optimasi Class A/B
Lapisan 2 (Preventif): Perampingan DB Kategori 1 (0% ubah UI/UX) -> Kapasitas DB naik drastis
Lapisan 3 (ACC User):  Perampingan DB Kategori 2 (Offload sisa JSONB + Delta Sync) -> Hemat 80-90% Egress
Lapisan 4 (Arsip):     Portable .xeenaps Export/Import + Opsional Lightweight Archive Catalog
Lapisan 5 (Last Choice): Dual-Supabase Workspace/Era Switcher (Saat 500 MB DB tetap penuh)
```

---

## 2. Audit Kuota Stack Gratis Saat Ini (Vercel, Tigris S3, Supabase)

### 2.1 Vercel (Hobby Tier) — **Status: SANGAT AMAN**
* **Alasan:** Browser berkomunikasi **langsung** ke Tigris S3 (`s3StorageService.ts`) dan **langsung** ke Supabase REST (`supabaseClient.ts`). File PDF besar, audio `.wav`, gambar, dan query list/detail tidak pernah melewati bandwidth Serverless Function Vercel.
* **Beban `/api/*`:** Hanya melayani proxy AI (`/api/gemini/*`, `/api/glm/*`), TTS/podcast, scraper dokumen publik, `db-sync`, dan 1 cron harian.
* **Cron Job (`vercel.json:2–7` & `api/cron-ping.ts`):** Hanya berjalan 1x/hari (`0 19 * * *` / 02:00 WIB), mengirim 1 `POST` ringan ke `ping_monitoring` (`ping-singleton-01`). Sepenuhnya berada dalam batas Hobby Tier.

### 2.2 Tigris S3 (Free Tier: 5 GB Storage, 10.000 Class A/bln, 100.000 Class B/bln) — **Status: SIAP ARSITEKTUR, ADA 4 BUG MULTI-NODE**
* **Class B (`GET`, `HEAD` — 100.000/bln):** Sudah terlindungi baik oleh `libraryCacheService.ts` (2-tier cache: RAM LRU 160 entri + IndexedDB `xeenaps_smart_cache_v1` TTL 30 hari berbasis S3 key immutable). Audio/Visual/PDF presigned URL hanya memakan Class B saat belum ter-cache browser atau TTL 3600s habis.
* **Class A (`PUT`, `POST`, `DELETE`, `LIST` — 10.000/bln):**
  * Cek kuota via `ListObjectsV2` sudah diproteksi cache `localStorage` selama 10 menit (`QUOTA_CACHE_TTL_MS = 600000` di `s3StorageService.ts:68, 513`).
  * **Celah tersisa:** `ListObjectsV2` menghitung 1 Class A per 1.000 objek (dibatasi `pageCount < 10` = maks 10.000 objek di `s3StorageService.ts:526`). Jika user punya 3.000+ file/shard, 1x cek kuota memakan 3–4 Class A. Selain itu, setiap edit shard (`Explanation`, `Mind Map`, `Extracted Text`, `Consultation`) melakukan `PUT` baru + `DELETE` lama (= 2 Class A).
* **Kesiapan Multi-Node (`node-02+`):** Tabel `storage_nodes` (enkripsi AES-256-GCM) dan UI di `ApiKeyManagerPage.tsx` sudah tersedia, **tetapi memiliki 4 bug nyata** yang dirinci di **Fase A**.

### 2.3 Supabase PostgreSQL (Free Tier: 500 MB DB, 5 GB Egress/bln, Auto-Pause 7 Hari) — **Status: RAWAN EGRESS & ADA INDEX/JSONB GEMUK**
* **Titik Rawan #1 — Egress (5 GB/bln):**
  * `App.tsx:103–110` menarik **seluruh baris `library_items`** + masing-masing 100 baris dari `teaching_items` (`SELECT *` di `TeachingSupabaseService.ts:359`), `activities`, `tracer_projects`, `publications`, dan `brainstorming` **setiap kali aplikasi dibuka atau di-refresh (`F5`)**, setelah mengosongkan state lokal (baris 94–99).
* **Titik Rawan #2 — Bloat Index & Sisa JSONB di DB (500 MB):**
  * Meski PDF, `.txt`, `Explanation`, `Mind Map`, isi `Notes`, transkrip `Consultations`, dan payload `Learning Sessions` sudah keluar ke Tigris S3, PostgreSQL masih menanggung:
    1. Kolom & index GIN `search_vector` yang **tidak pernah dipakai query** di seluruh service.
    2. Index GIN `idx_library_items_supporting_refs` atas seluruh JSONB `supportingreferences`.
    3. Trigger `search_all` (`gin_trgm_ops`) yang meng-index teks panjang `abstract` & `maininfo`.
    4. Payload JSONB inline tersisa (`audios[].scriptTurns`, `structuredReferences` OpenAlex, `abstractTranslations`, `vault_items`, `recommended_references`).
    5. Duplikasi kolom `pubinfo`/`identifiers` terhadap kolom flat serta duplikasi 2–3 variasi kolom timestamp audit.

---

## 3. Fase A — Hardening Tigris S3 Multi-Node (`node-02+`) dan Proteksi Request Class A/B

> **Prioritas:** **TINGGI** (Disarankan dikerjakan lebih awal bersama atau tepat setelah Sprint `LATEST PLAN.md` karena langsung memengaruhi keandalan fitur multi-node yang sudah tampil di UI).

### 3.1 Daftar 4 Bug Multi-Node Tigris yang Ditemukan & Rencana Perbaikannya

#### Bug A1: Status Active Node Hanya Tersimpan di `localStorage`, Tidak Sinkron ke Supabase
* **Lokasi Kode:**
  * `src/logic/services/s3StorageService.ts:55–64` (`getStoredActiveNodeId`), `258–267` (`setActiveStorageNodeId`), `433` (`saveStorageNodeToSupabase` meng-hardcode `is_active: false`)
  * `src/modules/settings/ApiKeyManagerPage.tsx:496–500` (`handleSetActiveNode`)
* **Akar Masalah:** Saat user mengaktifkan `node-02` di Settings pada browser/perangkat A, perubahan hanya ditulis ke `localStorage` (`xeenaps_active_storage_node`). Saat membuka Xeenaps di HP/browser B, `is_active` di tabel `storage_nodes` tetap `false`, sehingga target upload kembali ke `node-01` (yang mungkin sudah penuh).
* **Solusi Teknis:**
  1. Tambahkan fungsi `setActiveStorageNodeInSupabase(nodeId: string)` di `s3StorageService.ts` untuk memperbarui `storage_nodes.is_active` (`false` pada node lain, `true` jika `nodeId !== 'node-01'`).
  2. Saat `fetchRegisteredStorageNodes()` dijalankan, jika ditemukan baris dengan `is_active === true` dan `localStorage` belum menimpa secara lokal (atau saat sinkronisasi awal), update `activeNodeIdState` + `localStorage` mengikuti state database.

#### Bug A2: "View Original File" Gagal Membuka File Lama Jika Active Node Sudah Pindah (`LibraryDetailView.tsx`)
* **Lokasi Kode:** `src/modules/library/LibraryDetailView.tsx:3763–3794` (`handleViewCollection`), khususnya baris `3775`: `createPresignedGetUrl(fileId, 3600)`
* **Akar Masalah:** `fileId` hanya berupa key (`xeenaps_xxx.pdf`) tanpa nama bucket. Karena `currentItem.storageNodeUrl` tidak dikirim, `resolveS3ConfigForFile(fileId)` (`s3StorageService.ts:276–299`) gagal menemukan bucket asal file dan jatuh ke `getActiveS3Config()`. Jika file diupload ke `node-01` lalu user beralih ke `node-02`, tombol *View Original File* menandatangani URL memakai kredensial `node-02` -> **403 / 404 Error** (sedangkan PDF Viewer aman karena memakai `resolvePdfSourceForViewer` yang punya failover multi-node).
* **Solusi Teknis:**
  1. Ubah pemanggilan di `handleViewCollection()` menjadi:
     ```ts
     const resolvedConfig = resolveS3ConfigForFile(currentItem.storageNodeUrl || fileId);
     targetUrl = await createPresignedGetUrl(currentItem.storageNodeUrl || fileId, 3600, resolvedConfig);
     ```
  2. Atau buat helper terpusat `resolvePresignedAssetUrl(fileId, storageNodeUrl, expiresInSeconds)` di `s3StorageService.ts` dengan failover berurutan (node dari `storageNodeUrl` -> `node-01` -> registered nodes) via `HEAD`/presign seperti pola `resolvePdfSourceForViewer`.

#### Bug A3: Foto Profil Pakai Penanda Statis `'TIGRIS_S3'`, Rusak Saat Pindah Node (`ProfileService.ts`)
* **Lokasi Kode:** `src/logic/services/ProfileService.ts:131–138` (`resolveProfilePhotoUrl`), `168` (`uploadProfilePhoto`), `214–215` (`deleteProfilePhoto`)
* **Akar Masalah:** `uploadProfilePhoto()` menyimpan string konstan `nodeUrl: 'TIGRIS_S3'` alih-alih URL node/bucket penuh (`uploaded.storageNodeUrl`), lalu `resolveProfilePhotoUrl()` memanggil `createPresignedGetUrl(profile.photoFileId, 86400, null)`. Begitu active node pindah ke `node-02`, foto profil lama yang ada di `node-01` gagal ter-resolve dan gagal terhapus saat diganti.
* **Solusi Teknis:**
  1. Simpan `uploaded.storageNodeUrl` (atau format `'TIGRIS_S3::<bucketUrl>'` agar backward-compatible bila ada cek `'TIGRIS_S3'`).
  2. Pada `resolveProfilePhotoUrl` & `deleteProfilePhoto`, ekstrak URL bucket aktual jika tersedia, atau fallback mencari ke seluruh node terdaftar bila `photoNodeUrl === 'TIGRIS_S3'` (untuk data lama).

#### Bug A4: Overwriting Shard Lintas-Node Menyimpan `storageNodeUrl` Lama yang Stale
* **Lokasi Kode:**
  * `src/modules/library/ContentManagerModal.tsx:66–80` (baris 69: `const nextStorageNodeUrl = item.storageNodeUrl || result.storageNodeUrl || '';`)
  * `src/logic/services/LibrarySupabaseService.ts:1125, 1136, 1152` (`resolvedStorageNodeUrl = resolvedStorageNodeUrl || expRes.storageNodeUrl`)
  * `src/logic/services/unifiedStorageService.ts:390` (`storageNodeUrl: item.storageNodeUrl || options?.storageNodeUrl || ''`)
* **Akar Masalah:** Skenario konflik: Item A punya PDF di `node-01` (`item.storageNodeUrl` menunjuk bucket-1). User mengganti active node ke `node-02` karena `node-01` penuh, lalu mengedit *Extracted Text*, *Explanation*, atau *Mind Map* pada Item A. Shard baru (`.txt` / `.json`) diunggah ke `node-02` (`result.storageNodeUrl` = bucket-2), **tetapi** kode mempertahankan `item.storageNodeUrl` lama (bucket-1)! Akibatnya `storageNodeUrl` hanya menunjuk bucket-1 sementara shard barunya ada di bucket-2.
* **Solusi Teknis (Pilih Salah Satu atau Kombinasikan):**
  1. **Opsi Terbaik (Per-Asset Self-Describing URL + Multi-Node Read Failover):**
     * Pada `readTextFileFromS3` / `fetchShardFromS3`, jika fetch ke `storageNodeUrl` menghasilkan `404 NoSuchKey`, otomatis coba node terdaftar lain (termasuk node aktif) sebelum gagal, **ATAU**
     * Pastikan pada saat `saveExplanationShard` / `saveMindmapShard` / `saveLibraryExtractedText` untuk item lama: jika `fileId` utama masih di `node-01`, **pin upload shard teks milik item tersebut ke node yang sama** (selama kuota `node-01` masih cukup untuk teks beberapa KB), sedangkan aset media besar (`audios`, `images`) sudah punya properti `track.storageNodeUrl` / `img.storageNodeUrl` masing-masing di `LibraryAudioTab.tsx:189` & `LibraryVisualTab.tsx:104`.
  2. **Perbaikan Tambahan di `LibraryAudioTab.tsx` & `LibraryVisualTab.tsx`:** Pastikan argumen ke-3 (`customConfig = resolveS3ConfigForFile(track.storageNodeUrl || track.fileId)`) selalu dioper eksplisit ke `createPresignedGetUrl`, dan jangan simpan URL presigned sementara yang sudah expired sebagai sumber permanen tanpa resolve ulang.

### 3.2 Hardening Kuota Class A & Class B Tigris
1. **Proteksi `ListObjectsV2` (Class A):**
   * Naikkan batas aman `pageCount` atau tambahkan indikator UI jika bucket melebihi 10.000 objek (`isTruncated === true` setelah 10 halaman).
   * Jangan panggil `getTigrisStorageQuota` jika tidak ada konfigurasi S3 aktif; pertahankan `QUOTA_CACHE_TTL_MS` minimal 10–15 menit dan hanya `forceRefresh = true` saat user menekan tombol Refresh Quota atau baru saja menyelesaikan batch delete besar.
2. **Proteksi Class B (`GET`) untuk Aset Biner:**
   * Pertahankan 2-tier cache teks/JSON di `libraryCacheService.ts`.
   * Untuk audio/gambar yang sering diputar berulang dalam 1 sesi, pastikan presigned URL di-cache di state/memory selama TTL masih tersisa (misal simpan `{ url, expiresAt }` di memory map selama 45 menit) agar re-render komponen tidak men-sign/fetch ulang terus-menerus.

---

## 4. Fase B — Perampingan Database Supabase & Optimasi Egress (Preventive Layer)

> **Prinsip Eksekusi:**  
> * **Sub-Fase B.1** boleh langsung dieksekusi kapan saja setelah Anda mengizinkan fase perampingan karena **0% mengubah UI/UX**.  
> * **Sub-Fase B.2** **WAJIB mendapat konfirmasi & ACC eksplisit Anda per item** sebelum kode/skema disentuh, karena berhubungan dengan alur loading, pencarian, dan responsivitas UI/UX.

### 4.1 Sub-Fase B.1 — Perampingan "Zero UI/UX Impact" (Aman 100%)

| ID | Target Perampingan | Lokasi File / Tabel Terkait | Bukti Audit Kode | Estimasi Dampak |
| :--- | :--- | :--- | :--- | :--- |
| **B1.1** | **Hapus kolom & GIN index `search_vector` (`TSVECTOR`)** | `library_items.sql:268`, `notes.sql:51`, `consultations.sql:46`, `questions.sql:53,129`, `library_folders.sql:44` | Hasil `grep` seluruh `src/logic/services/`: **0 panggilan** `.textSearch('search_vector')`. Semua modul 100% memakai `.ilike('search_all', ...)`. | Pangkas 15–30% ukuran index DB + write lebih cepat; **0% efek ke UI**. |
| **B1.2** | **Hapus GIN index `idx_library_items_supporting_refs`** | `database/library_items.sql:267` | Tidak ada query filter JSONB (`@>`, `?`) ke kolom `supportingreferences` di `LibrarySupabaseService.ts`. | Mengurangi beban index GIN atas objek JSONB besar; **0% efek ke UI**. |
| **B1.3** | **Hentikan penulisan ganda `pubinfo` & `identifiers` JSONB** | `src/logic/services/LibrarySupabaseService.ts:363–374` | `journalname`, `volume`, `issue`, `pages`, `doi`, `issn`, `isbn`, `pmid`, `arxivid`, `bibcode` sudah punya kolom flat sendiri yang dipakai baca/tulis. | Menghemat byte per baris `library_items` (normalize tetap baca fallback untuk row lama); **0% efek ke UI**. |
| **B1.4** | **Cleanup sisa tabel/modul yang didecommission** | `colleagues`, `sharbox`, `presentations` (jika ada di DB live user), + evaluasi `connection_test_items` | Terhubung dengan Fase 1 `LATEST PLAN.md`. | Membersihkan tabel yatim di PostgreSQL. |
| **B1.5** | **Audit kolom fallback inline (`messages_json`, `content_json`, `session_payload`, `mindmap_data`)** | `ConsultationSupabaseService.ts:170`, `NoteSupabaseService.ts:276`, `LibraryLearningSupabaseService.ts:354`, `unifiedStorageService.ts:376–411` | Saat S3 aktif, pastikan helper migrasi/cleanup opsional bisa mengosongkan row lama (*legacy inline*) yang sudah punya `*_json_id` valid agar tidak tertinggal di DB. | Membebaskan ruang DB pada akun pengguna lama. |

### 4.2 Sub-Fase B.2 — Perampingan & Optimasi Egress Berdampak UI/UX (Menunggu ACC User)

#### Item ACC #1 (`B2.1`): Offload Sisa Payload Berat dari `library_items.supportingreferences` ke Tigris S3
* **Kondisi Saat Ini:** `supportingreferences` (JSONB inline di Supabase) masih menyimpan:
  1. `audios[].scriptTurns` (naskah dialog podcast panjang per audio track),
  2. `structuredReferences` (hingga 5 hasil OpenAlex lengkap dengan teks abstrak masing-masing paper),
  3. `abstractTranslations` (hasil terjemahan abstrak berbagai bahasa).
* **Usulan Perubahan:**
  * Pindahkan `scriptTurns`, `structuredReferences` detail, dan `abstractTranslations` ke shard S3 ringan (`refs_<id>.json` atau gabung di `supporting_json_id`), sementara di Supabase cukup simpan **metadata ringan** (`id`, `fileId`, `storageNodeUrl`, `title`, `voiceStyle` untuk audio; atau ringkasan judul/DOI/URL untuk referensi).
* **Dampak ke UI/UX:**
  * **Positif:** Ukuran row `library_items` di Supabase menyusut sangat drastis; membuka `LibraryDetailView` lebih hemat Egress Supabase.
  * **Konsekuensi UX:** Saat pertama kali membuka sub-tab *Audio Script / Relevant References / Terjemahan Abstrak*, akan ada jeda loading singkat (~150–400 ms) untuk mengambil shard dari S3 (setelah itu masuk cache IndexedDB 30 hari di `libraryCacheService.ts`).

#### Item ACC #2 (`B2.2`): Hentikan Full-Table Boot Fetch di `App.tsx` (Cache-First + Delta Sync)
* **Kondisi Saat Ini:**
  * `App.tsx:103–110` setiap halaman dibuka/di-refresh menjalankan `Promise.all` menarik **seluruh baris `library_items`** + 100 baris masing-masing dari `Teaching` (`SELECT *` di `TeachingSupabaseService.ts:359` termasuk `vault_items` & `learningOutcomes`), `Activities`, `Tracer`, `Publications`, dan `Brainstorming`.
* **Usulan Perubahan:**
  1. Ganti `SELECT *` di list query `Teaching`, `Activities`, `Tracer`, `Publications`, `Brainstorming` dengan **proyeksi kolom ringan** (pola `LIBRARY_LIST_COLUMNS`), dan hanya ambil `vault_items`/narasi panjang saat item dibuka.
  2. Gunakan **IndexedDB Persistent List Cache + Delta Sync** (`WHERE updated_at > last_synced_at`) untuk daftar utama Library dan/atau **Lazy Module Loading** (modul selain Dashboard/Library hanya fetch saat rutenya dibuka, atau membaca cache lokal dulu).
* **Dampak ke UI/UX:**
  * **Positif:** Waktu buka awal & refresh (`F5`) menjadi **hampir instan** (tidak ada *blank loading* berulang), dan konsumsi **Egress Supabase turun 80–90%**.
  * **Konsekuensi UX:** Bila user mengedit item di HP lalu langsung membuka tab laptop yang sudah terbuka/ter-cache, butuh mekanisme *silent background delta-sync* (atau tombol *Refresh*) agar tampilan lokal ikut tersinkron tanpa perlu menarik ulang semua ribuan baris. *(Catatan: perlu penanganan khusus untuk sinkronisasi item yang di-hard-delete antar perangkat, misal mengandalkan soft-delete `is_deleted = true` untuk delta sync atau cek count/ID ringan).*

#### Item ACC #3 (`B2.3`): Penyempitan Scope Index `search_all` pada `library_items`
* **Kondisi Saat Ini (`database/library_items.sql:288–301`):**
  * Trigger `library_items_search_vector_trigger` menggabungkan `title`, `authors`, `topic`, `subtopic`, `publisher`, `journalname`, `category`, `doi`, `tags`, **PLUS `abstract` dan `maininfo`** ke kolom `search_all` yang memakai index `gin_trgm_ops`.
  * Index trigram memecah seluruh teks paragraf menjadi potongan 3-karakter, sehingga meng-index ribuan paragraf `abstract` + `maininfo` membuat ukuran index membengkak berkali-kali lipat dari ukuran tabel aslinya.
* **Usulan Perubahan (3 Opsi untuk Dipilih):**
  * *Opsi 1:* Keluarkan `abstract` & `maininfo` dari `search_all` trigger (pencarian bar utama mencakup judul, penulis, topik, subtopik, penerbit, jurnal, kategori, DOI, keyword/label tags).
  * *Opsi 2:* Gunakan `search_all` *tanpa* `abstract`/`maininfo` untuk `pg_trgm`, dan jika tetap ingin cari isi abstrak, sediakan filter/opsi khusus (atau tetap biarkan `abstract` di `search_all` bila jumlah paper masih < 10.000 karena 500 MB tetap muat).
* **Dampak ke UI/UX:**
  * Jika Opsi 1 dipilih: mengetik kata acak yang **hanya** ada di dalam paragraf abstrak (tidak ada di judul/topik/tags) tidak lagi memunculkan paper tersebut di hasil Search utama.

#### Item ACC #4 (`B2.4`): Lazy-Detail untuk `brainstorming` & `literature_review` (`review_items`)
* **Kondisi Saat Ini:**
  * `brainstorming.sql:26–36` menyimpan `exploration_angles`, `title_proposals`, `key_variables`, `investigation_questions`, `discussion_pillars`, `openalex_queries`, `recommended_references`, `field_translations` sebagai JSONB + digabung ke `search_all` trigram.
  * `literature_review.sql:121, 245–249` menyimpan abstrak & quotes langsung di `review_items` & `library_study_cards`.
* **Usulan Perubahan:**
  * Terapkan proyeksi kolom ringan pada halaman daftar (`BrainstormingMain`, daftar proyek Literature Review) dan lazy-load kolom JSONB berat hanya ketika workspace proyek dibuka. Opsional jangka panjang: pindahkan `recommended_references` hasil OpenAlex yang tidak di-pin ke Library ke shard S3 atau batasi jumlah tersimpan.
* **Dampak ke UI/UX:** Mengurangi Egress daftar proyek secara drastis dengan jeda singkat saat membuka detail workspace.

### 4.3 Tabel Ringkas Keputusan ACC Perampingan (Diisi Saat Eksekusi Nanti)

| Kode | Item | Kategori | Dampak UI/UX | Status Keputusan User |
| :--- | :--- | :---: | :--- | :---: |
| **B1.1–B1.5** | Cleanup dead `search_vector`, `idx_library_items_supporting_refs`, duplikasi `pubinfo`/`identifiers`, tabel yatim | Zero Impact | **Tidak ada perubahan UI/UX** | `[ ] ACC` |
| **B2.1** | Offload `audios[].scriptTurns`, detail `structuredReferences`, `abstractTranslations` ke Tigris S3 | Low-Medium | Jeda singkat + cache saat buka sub-tab pertama kali | `[ ] ACC` / `[ ] Tunda` |
| **B2.2** | Cache-First + Delta Sync di `App.tsx` & slim column list query lintas modul | High Impact (Positif) | Loading lebih instan; perlu logika delta-sync multi-device | `[ ] ACC` / `[ ] Tunda` |
| **B2.3** | Keluarkan `abstract` & `maininfo` dari `search_all` `gin_trgm_ops` | Medium UX | Search utama tidak lagi mencocokkan isi teks abstrak | `[ ] ACC` / `[ ] Keep Abstract` |
| **B2.4** | Proyeksi kolom ringan & lazy detail di `brainstorming` / `literature_review` | Low UX | Jeda singkat saat buka detail workspace | `[ ] ACC` / `[ ] Tunda` |

---

## 5. Fase C — Jembatan `.xeenaps` Cold Archive & Opsional Archive Catalog

Meskipun 2 akun Supabase disiapkan sebagai *Last Choice*, fitur **Portable `.xeenaps` Package** (dari `LATEST PLAN.md` Fase 2) tetap berperan penting sebagai **katup pelepas cepat** maupun **jembatan pemindah data antar-Supabase**:

1. **Peran 1 — Arsip Proyek Selesai (Opsional):** User dapat mengekspor folder riset lama ke `.xeenaps` (.zip), menyimpannya di Google Drive / lokal / Tigris `node-02`, lalu menghapus entri tersebut dari Supabase aktif. *(Catatan penting: selama berada di file `.xeenaps` dan sudah dihapus dari DB, item tersebut **tidak bisa diakses langsung** oleh fitur Quiz, Annotation, Search, maupun CV sebelum di-import kembali.)*
2. **Peran 2 — *Lightweight Archive Catalog* (Opsional Tambahan):** Agar user tetap bisa melacak *"file lama saya ada di paket arsip mana?"* tanpa membebani Supabase, saat user meng-archive ke `.xeenaps`, aplikasi dapat mencatat 1 entri indeks super ringkas (`id`, `title`, `authors`, `year`, `doi`, `archiveFileName`, `archivedAt`) ke satu file JSON kecil (`archive_catalog.json`) di Tigris S3. Ketika pencarian di Library aktif tidak menemukan hasil, Search UI bisa menampilkan banner opsional: *"Ditemukan di Arsip Offline: `Riset_2024.xeenaps`."*
3. **Peran 3 — Jembatan Migrasi Antar-Workspace Supabase (Untuk Fase D):** Jika user mengaktifkan Akun Supabase #2 (*Last Choice*), paket `.xeenaps` (termasuk opsi ekspor/impor batch folder) menjadi cara teraman untuk memindahkan paper terpilih beserta PDF, `extractedText`, `Explanation`, dan `Mind Map`-nya dari Workspace DB #1 ke Workspace DB #2 tanpa konflik Foreign Key atau UUID.

---

## 6. Fase D — *Last Choice*: Dual-Supabase Workspace / Era Switcher

> **Kapan Fase Ini Dibutuhkan?**  
> Hanya ketika **setelah** Fase A, B, dan C dijalankan, ruang 500 MB PostgreSQL di akun Supabase #1 tetap mendekati penuh (misal koleksi > 30.000–80.000 entri setelah bertahun-tahun pemakaian intensif) **DAN** user ingin data lama tetap *live* bisa dibuka fitur-fiturnya sewaktu-waktu tanpa harus re-import dari `.xeenaps`.

### 6.1 Pola Arsitektur yang Wajib Dipakai: **Workspace / Era Switcher** (Bukan Dual-Live Merge)
* **Aturan Emas:** Pada satu waktu, aplikasi hanya terhubung ke **1 project Supabase aktif** secara penuh dan utuh (19 tabel + seluruh Foreign Key `ON DELETE CASCADE` terjaga di dalam project tersebut).
* **Mental Model:** Pemisahan berdasarkan **Era / Siklus Riset** (contoh: *Workspace 1: "Arsip Riset 2024–2027"* di Supabase A, *Workspace 2: "Workspace Aktif 2028+"* di Supabase B). User berpindah antar-workspace dari halaman **Settings -> Database Workspace**.

### 6.2 Daftar 5 Konflik Teknis Saat Ini & Desain Solusi Wajibnya

Jika fitur ini kelak dibangun, **kelima komponen berikut HARUS diselesaikan berbarengan** agar tidak menyebabkan korupsi data atau error runtime:

#### 1. Refactor `supabaseClient.ts` dari Env Singleton Menjadi Runtime Workspace Registry
* **Masalah Sekarang (`src/logic/libs/supabaseClient.ts:8–39`):** URL & Anon Key hanya dibaca dari `import.meta.env.VITE_SUPABASE_*` dan dikunci di `supabaseInstance` seumur tab.
* **Desain Solusi:**
  * Buat registry workspace di browser +/atau env:
    * `primary` (`ws-01`): berasal dari `VITE_SUPABASE_URL` & `VITE_SUPABASE_ANON_KEY` (tidak bisa dihapus).
    * `secondary` (`ws-02+`): disimpan terenkripsi (memakai `storageCryptoService.ts` pola yang sama dengan `storage_nodes`!) di tabel `database_workspaces` pada Primary Supabase **DAN** di-cache ke `localStorage` (`xeenaps_active_supabase_workspace`) agar saat reload browser langsung terkoneksi ke workspace yang dipilih.
  * Sediakan fungsi `switchActiveSupabaseWorkspace(workspaceId)` yang:
    1. Memvalidasi koneksi & schema ke target Supabase,
    2. Me-reset `supabaseInstance = null`,
    3. Membersihkan/memindahkan namespace cache RAM, lalu me-reload root data `App.tsx` secara bersih (`window.location.reload()` paling aman untuk menjamin seluruh hook & listener modul ter-reset tanpa sisa state DB sebelumnya).

#### 2. Strict Cache Namespacing di `libraryCacheService.ts` & Seluruh `localStorage` Caches
* **Masalah Sekarang:**
  * `libraryCacheService.ts:51` memakai satu database IndexedDB (`xeenaps_smart_cache_v1`) dengan `keyPath: 'id'`.
  * Setidaknya **9 service lain** memakai key `localStorage` statis tanpa ID database: `TeachingSupabaseService`, `NoteSupabaseService`, `ConsultationSupabaseService`, `PublicationSupabaseService`, `ActivitySupabaseService`, `LibraryLearningSupabaseService`, `SavedLiteratureService`, `aiKeyRosterService`, dan `databaseSyncService`.
* **Desain Solusi:**
  * Ambil `projectRef` unik dari URL Supabase aktif (misal `https://<projectRef>.supabase.co` -> helper `getCurrentSupabaseNamespace()`).
  * Prefix seluruh key cache dinamis di `localStorage` dan nama IndexedDB (`xeenaps_smart_cache_v1_<projectRef>`), **KECUALI** cache S3 shard immutable (`s3_shards` aman lintas-workspace karena key S3 sudah mengandung timestamp/UUID unik dan terikat ke bucket Tigris fisik, bukan ke project Supabase).
  * **Hasil:** Data dari Supabase #1 tidak akan pernah bocor ke layar saat Supabase #2 sedang aktif.

#### 3. Keep-Alive Cron untuk Database Sekunder (`api/cron-ping.ts`)
* **Masalah Sekarang (`api/cron-ping.ts:16–27`):** Vercel Cron hanya memukul `process.env.VITE_SUPABASE_URL`. Jika user sudah pindah kerja ke Workspace #2 dan tidak membuka Workspace #1 selama 7 hari, project Supabase #1 akan **auto-pause**!
* **Desain Solusi:**
  * Perbarui `/api/cron-ping.ts` agar mendukung environment variable sekunder opsional (misal `SUPABASE_SECONDARY_URL` & `SUPABASE_SECONDARY_ANON_KEY`, atau daftar JSON array `SUPABASE_KEEPALIVE_TARGETS` di Vercel Environment Variables).
  * Dalam 1x eksekusi harian pada pukul 02:00 WIB, `/api/cron-ping` meloop semua target DB tersebut dan mengirim ping ke tabel `ping_monitoring` masing-masing secara paralel (`Promise.allSettled`), sehingga arsip Workspace #1 tetap *always-warm* walaupun tidak dibuka berbulan-bulan.

#### 4. One-Click Provisioning (`api/db-sync.ts`) & Clone Core Config ke Supabase #2
* **Masalah Sekarang (`databaseSyncService.ts:91–137`):** `db-sync` mengarah ke DB dari `.env`, sedangkan tabel `profiles`, `education_history`, `career_history`, `app_api_keys` (Gemini/Groq/dll.), dan `storage_nodes` (Tigris `node-01`, `node-02`) berada di dalam DB #1. Jika Supabase #2 baru dibuat, semua setting tersebut kosong!
* **Desain Solusi:**
  * Saat user mendaftarkan Supabase #2 di **Settings -> Database Expansion**:
    1. Arahkan `inspectDatabaseSchemaStatus` & `executeDatabaseSchemaSync` (`api/db-sync.ts`) menggunakan `projectRef` + `databaseUrl`/`accessToken` milik Supabase #2 untuk membangun seluruh 19+ tabel otomatis.
    2. Jalankan wizard **"Clone Core Configuration"** yang menyalin:
       * `profiles` (+ `education_history`, `career_history` agar CV Generator tetap utuh!),
       * `app_api_keys` (supaya AI provider tetap langsung aktif),
       * `storage_nodes` (supaya semua node Tigris `node-01`, `node-02` tetap terhubung ke file S3 lama/baru).
    3. Catatan keamanan S3: Bila user ingin *berbagi* bucket Tigris yang sama antara DB #1 dan DB #2, **hati-hati pada fitur Delete**: DB #2 tidak boleh menghapus objek S3 yang masih dirujuk oleh DB #1 (UUID baru selalu menghasilkan S3 key baru, sehingga aman selama `.xeenaps` import atau pembuatan item di DB #2 selalu membuat S3 key unik baru!).

#### 5. Batasan Produk Lintas-Workspace yang Harus Transparan di UI
* Karena kedua database terpisah secara fisik:
  * **Dashboard, Library, Teaching, Research Tracer, Question Bank, dan CV Generator** hanya membaca isi **Workspace yang sedang aktif**.
  * Untuk memindahkan satu folder/koleksi paper favorit dari Workspace #1 (*Arsip*) ke Workspace #2 (*Aktif*), user memakai **Export `.xeenaps` Package** di Workspace #1 lalu **Import `.xeenaps`** di Workspace #2 (atau fitur *Quick Transfer* otomatis yang mengekspor & mengimpor paket tersebut).
  * Banner indikator kecil di Settings / Header (misal badge teks halus atau label workspace aktif saat >1 workspace terdaftar) membantu user sadar sedang berada di Workspace #1 atau #2 tanpa mengganggu *Clean UI* saat hanya pakai 1 DB.

---

## 7. Aturan Keamanan, Idempotensi SQL & Kepatuhan `AGENTS.md`

1. **Idempotensi & Re-Runnability Skema SQL (`/database/*.sql`):**
   * Setiap perubahan skema (seperti penghapusan index/kolom di Fase B.1) **WAJIB** menggunakan pola aman:
     * `DROP INDEX IF EXISTS public.idx_...;`
     * `ALTER TABLE public.<nama_tabel> DROP COLUMN IF EXISTS <nama_kolom>;`
     * `DROP TRIGGER IF EXISTS ...;` lalu `CREATE OR REPLACE FUNCTION ...` / `CREATE TRIGGER ...`
   * Jangan pernah mengandalkan perubahan manual lewat dashboard Supabase saja; setiap DDL harus tercatat idempotent di `/database/` agar `api/db-sync.ts` tetap sinkron untuk semua user baru maupun user lama.
2. **Backward Compatibility Reader:**
   * Jika kolom JSONB duplikat seperti `pubinfo` atau `identifiers` dihentikan penulisannya (B1.3), fungsi pembacaan (`normalizeLibraryItem` di `LibrarySupabaseService.ts:151`) **tetap harus mempertahankan fallback baca** dari kolom tersebut bila ada baris DB lama yang belum di-migrasi, sebelum akhirnya kolom boleh di-drop di rilis mayor berikutnya.
3. **Kerahasiaan Kredensial (`AGENTS.md` & `securecoder-persona`):**
   * Kunci secret (`SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, Management API `accessToken`) **tidak boleh** disimpan permanen di database yang dapat diakses via Anon Key atau di-hardcode di frontend.
   * Kredensial workspace sekunder di client hanya menyimpan `supabaseUrl` + `supabaseAnonKey` (yang memang bersifat publik untuk RLS client-side), sedangkan `databaseUrl` untuk migrasi `api/db-sync.ts` tetap bersifat *transient* / env server-side sebagaimana implementasi `databaseSyncService.ts` saat ini.
4. **Modular Monolith (`AGENTS.md`):**
   * Helper resolusi S3 multi-node tetap dipusatkan di `src/logic/services/s3StorageService.ts` & `unifiedStorageService.ts`.
   * Jika Fase D kelak dibangun, logika registry workspace dipusatkan di `src/logic/services/supabaseWorkspaceService.ts` dan `src/logic/libs/supabaseClient.ts` (tidak menyebar ke komponen UI).

---

## 8. Urutan Prioritas Eksekusi & Checklist Verifikasi

Urutan pengerjaan yang direkomendasikan ketika Anda memutuskan untuk mengeksekusi rencana infrastruktur ini:

1. **Tahap 1 — Hardening Tigris Multi-Node (Fase A)** *(Bisa dijalankan kapan saja tanpa mengubah desain UI)*
   * `[ ]` Sinkronkan `setActiveStorageNodeId` ke kolom `storage_nodes.is_active` di Supabase (`s3StorageService.ts` & `ApiKeyManagerPage.tsx`).
   * `[ ]` Perbaiki `createPresignedGetUrl` di `LibraryDetailView.tsx:3775`, `LibraryAudioTab.tsx:188`, `LibraryVisualTab.tsx:103` agar selalu membawa `storageNodeUrl` + config node asal.
   * `[ ]` Perbaiki `ProfileService.ts:133, 168, 215` agar menyimpan `storageNodeUrl` aktual dan support fallback multi-node untuk foto lama.
   * `[ ]` Selesaikan konflik overwriting shard lintas-node di `ContentManagerModal.tsx:69` & `LibrarySupabaseService.ts:1125` (pin ke node item / multi-node read failover).
   * **Verifikasi:** Upload PDF ke `node-01` -> Switch ke `node-02` -> Buka kembali PDF lama via *View Original File* & *PDF Viewer*, buka *Audio/Visual*, edit *Extracted Text*, dan buka di browser/tab Incognito baru untuk memastikan `node-02` tetap aktif.

2. **Tahap 2 — Perampingan Supabase Kategori 1 (Fase B.1)** *(Menunggu instruksi eksekusi dari Anda)*
   * `[ ]` Audit ulang tidak adanya `.textSearch()` pada `search_vector`, lalu bersihkan trigger/kolom/index `search_vector` & `idx_library_items_supporting_refs`.
   * `[ ]` Hentikan penulisan ganda `pubinfo` & `identifiers` JSONB di `LibrarySupabaseService.ts`.
   * `[ ]` Jalankan `api/db-sync.ts` & cek hasil pencarian di seluruh modul (`Library`, `Notes`, `Consultations`, `Questions`, `Folders`).

3. **Tahap 3 — Perampingan & Optimasi Egress Kategori 2 (Fase B.2)** *(Wajib ACC per sub-item B2.1–B2.4 dari Anda)*
   * `[ ]` Konfirmasi sub-item yang di-ACC (`B2.1` Offload sisa JSONB `supportingreferences`, `B2.2` Delta Sync `App.tsx` & slim column list query, `B2.3` Scope `search_all`, `B2.4` Lazy workspace).
   * `[ ]` Implementasikan + uji Egress jaringan pada Chrome DevTools Network tab saat `F5` refresh & navigasi tab.

4. **Tahap 4 — Jembatan `.xeenaps` & Opsional Archive Catalog (Fase C)** *(Terhubung dengan Sprint 2 di `LATEST PLAN.md`)*
   * `[ ]` Bangun Export/Import `.xeenaps` ZIP via `jszip`.
   * `[ ]` *(Opsional)* Tambahkan `archive_catalog.json` di Tigris S3 untuk pelacakan arsip offline.

5. **Tahap 5 — Dual-Supabase Workspace Switcher (Fase D — *Last Choice*)** *(Hanya dieksekusi jika dibutuhkan sebagai katup cadangan 500 MB)*
   * `[ ]` Refactor `supabaseClient.ts` ke Runtime Workspace Registry + `localStorage`/IndexedDB namespacing per `<projectRef>`.
   * `[ ]` Update `/api/cron-ping.ts` untuk multi-target keep-alive + update `/api/db-sync.ts` untuk provisioning DB #2 + fitur *Clone Core Settings* (`profiles`, `app_api_keys`, `storage_nodes`).
   * **Verifikasi:** Buat DB Supabase dummy #2 -> Jalankan 1-click setup & clone settings -> Switch dari DB #1 ke DB #2 -> Pastikan data & cache terisolasi sempurna, AI key & Tigris tetap jalan, lalu switch kembali ke DB #1 tanpa kehilangan data.
