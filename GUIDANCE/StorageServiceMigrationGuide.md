# Panduan Arsitektur & Migrasi Storage Service (StorageServiceMigrationGuide)
*Dokumentasi Standar Penyimpanan Berkas, Pemisahan Legacy gasService, dan Implementasi Multi-Node Sharding Tigris S3.*

---

## 1. Status File `gasService.ts` (Legacy Reference Only)

* **Status:** **LEGACY / ARSIP REFERENSI (FROZEN)**.
* **Tujuan Dipertahankan:** File `src/logic/services/gasService.ts` dipertahankan **HANYA** sebagai bahan intipan skema lama (alur Google Apps Script dan Google Drive) agar pengembang dapat mempelajari struktur payload atau alur lama saat diperlukan.
* **Aturan Pengembang:** 
  > ⚠️ **DILARANG KERAS** menambahkan fitur baru, mengubah logika utama, atau menaruh kode produksi baru ke dalam `gasService.ts`. Semua logika penyimpanan modern dialihkan ke service baru (`unifiedStorageService.ts` dan `s3StorageService.ts`).

---

## 2. Standar Arsitektur Modern (`unifiedStorageService.ts` & `s3StorageService.ts`)

Aplikasi Xeenaps beroperasi menggunakan **S3 Direct Storage (Tigris S3 Primary & Multi-Node Expansion)** dengan prinsip **$0 Ongoing Costs** dan **Zero Server Maintenance**.

### 2.1 Konsep Multi-Node Sharding & Buffer Aman 4.5 GB
* **Kapasitas Fisik Provider:** 5.0 GB per akun Tigris S3.
* **Batas Aman Sistem (*Safety Threshold*):** **4.5 GB** (4.831.838.208 Bytes).
* **Buffer Cadangan 500 MB:** Sisa 500 MB sengaja disiapkan sebagai buffer toleransi untuk menampung:
  1. Pecahan berkas teks hasil ekstraksi (*shards* `.txt`).
  2. Lonjakan unggahan file dokumen berukuran besar (hingga batas 25 MB per file).
  3. Metadata tambahan tanpa risiko kegagalan transaksi (*over-quota error*).

### 2.2 Alur Transaksi Konsisten Satu Node (*Same-Node Transaction*)
Untuk setiap item koleksi perpustakaan (*Library Item*):
1. **Berkas Dokumen Asli** (PDF, DOCX, PPTX, dll.) diunggah langsung dari browser ke node S3 aktif melalui Presigned / SigV4. Menghasilkan `fileId` dan `url`.
2. **Berkas Teks Hasil Ekstraksi** (`extracted_<timestamp>.txt`) dibungkus dalam format teks UTF-8 murni dan diunggah ke **NODE S3 AKTIF YANG SAMA**. Menghasilkan `extractedJsonId` dan `storageNodeUrl`.
3. **Database Supabase (`library_items`)** hanya bertindak sebagai indeks metadata ramping:
   - `fileId`: Kunci file asli di S3 node.
   - `url`: Tautan unduh/baca file asli.
   - `extractedJsonId`: Kunci file teks ekstraksi di S3 node.
   - `storageNodeUrl`: URL node S3 tempat kedua file tersebut disimpan.
   - `mainInfo`, `title`, `authors`, `abstract`: Metadata olahan AI.

---

## 3. Ekstraksi Tanpa Batas (*Unlimited Extraction*) vs Efisiensi AI

| Komponen | Penanganan | Alasan & Kapasitas |
| :--- | :--- | :--- |
| **Ekstraksi Teks Lokal** | **Unlimited (Seluruh Halaman / Kata)** | Berjalan di Web Worker browser klien (0% beban server Vercel). Hasil teks penuh disimpan ke S3 Node Sharding sebagai file `.txt` ringan ($\approx 100-500$ KB). |
| **AI Librarian Inferensi** | **Snippet Terbatas (7.500 Karakter Pertama)** | Hanya butuh halaman awal untuk mengekstrak Judul, Penulis, Lembaga, DOI/ISBN, dan Abstrak. Menghindari TPM rate limit dan mempercepat respon ($<3$ detik). |
| **Fitur Analitik Lanjut** | **Streaming / Fetch On-Demand** | Fitur lanjutan (Ask AI, Gap Finder, Presentation, Content Manager) mengambil teks utuh dari S3 node menggunakan `fetchLibraryFileText(extractedJsonId, storageNodeUrl)`. |

---

## 4. Siklus Hidup Penghapusan Berkas (*Clean Deletion Lifecycle*)
Saat sebuah item koleksi dihapus dari sistem:
* Fungsi `deleteLibraryItemFiles(fileId, extractedJsonId, storageNodeUrl)` dijalankan.
* Menghapus **file fisik dokumen asli** (`fileId`) DAN **file pecahan teks ekstraksi** (`extractedJsonId`) dari node penyimpanan yang bersangkutan agar bucket S3 tetap bersih dan bebas dari file yatim (*orphaned/zombie files*).

---

## 5. Ekstraksi Dokumen Tautan Cloud Publik (0% GAS)
Untuk detail arsitektur ekstraksi tautan publik dari Google Drive, Google Docs, Google Slides, Microsoft OneDrive, dan tautan web langsung tanpa Google Apps Script, lihat dokumen rujukan:
👉 `/GUIDANCE/PublicDocumentExtractionGuide.md`

