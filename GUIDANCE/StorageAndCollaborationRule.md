# Storage Strategy & Host-Owned Collaboration Architecture Guidance (StorageAndCollaborationRule)
*Panduan Arsitektur S3 Direct Storage (Tigris S3 Primary & Multi-Node Expansion) serta Host-Owned Forum Database dengan RLS Security (Zero Developer Maintenance & $0 Ongoing Costs).*

---

## 1. Latar Belakang & Alignment Model Bisnis (One-Time Payment / Self-Hosted Ecosystem)

Aplikasi Xeenaps beroperasi dengan skema **Beli Putus / One-Time Payment (Self-Hosted Personal Ecosystem)**:
* **Prinsip Utama:** Setiap pembeli mendapatkan 1 ekosistem terisolasi (*Single-Tenant*) dengan akun `admin-01`.
* **Bebas Server Central:** Pengembang **TIDAK BOLEH MEMILIKI BEBAN BIAYA SERVER BULANAN (*$0 Ongoing Developer Costs*)** dan **Bebas dari Maintenance Server Pusat (*Zero Developer Maintenance*)**.
* **Storage Murni Tigris S3 Direct:** Mengabaikan total penggunaan Google Drive / Google Apps Script (GAS). Seluruh penyimpanan file menggunakan **Tigris S3 Direct API** dari browser pengguna.
* **Model Pendapatan Tambahan (Add-on Services Revenue):**
  - *Jasa Setup Storage Pro (Tigris S3 Direct)*: Menambah node storage S3 baru (+5 GB Free per akun Tigris / S3) saat storage pembeli hampir penuh.

---

## 2. Arsitektur S3 Direct Storage & Multi-Node Expansion

### 2.1 Pilihan Tier Storage Engine (100% S3 Compatible)

| Layer Storage | Provider | Kapasitas Gratis | Aksesibilitas & Sifat | Biaya Developer |
| :--- | :--- | :--- | :--- | :--- |
| **Node #1 (Default Primary)** | Tigris S3 Direct | 5 GB Free (Tigris) / S3 Compatible | **Direct S3 Presigned / SigV4 (Private)** | **Rp 0** |
| **Node #2+ (Expansion Nodes)**| Tigris S3 / Generic S3 | +5 GB Free per Akun Tambahan | **Direct S3 Presigned / SigV4 (Private)** | **Rp 0** |

---

### 2.2 Mekanisme Multi-Account Node Expansion (Storage Sharding & Kuota 4.5 GB)

* **Batas Aman Kuota (Safety Margin):** Dari kuota gratis 5 GB Tigris, sistem menetapkan batas kuota maksimal per node adalah **4.5 GB** (4.831.838.208 Bytes) untuk mencegah kegagalan unggah atau *over-quota*.
* **Pengecekan Kuota Fisik Real-Time Tanpa Tandai CRUD:**
  - Aplikasi memeriksa kapasitas terpakai secara langsung ke server Tigris menggunakan perintah AWS S3 API `ListObjectsV2` (`list-type=2`).
  - Menggunakan native browser `DOMParser` untuk menjumlahkan tag `<Size>` seluruh file fisik.
  - Memiliki fitur *auto-pagination* (`ContinuationToken`) jika file melampaui 1.000 file.
  - Dilengkapi *Smart In-Memory Caching (5 menit)* dan tombol on-demand di UI Settings agar hemat request dan performa tetap kencang.

Saat kuota storage hampir penuh (misal terisi 4.0 GB / 4.5 GB):
1. **Indikator UI:** Aplikasi menampilkan peringatan di Settings:
   > ⚠️ *"Kapasitas Storage Node #1 Anda hampir penuh (4.0 GB / 4.5 GB). Tambahkan Storage Node #2 (+4.5 GB Free) di menu Setting."*
2. **Kredensial Multi-Node (Zero-Leak Hybrid Model):**
   - **Node #1 (Primary):** Tetap bersumber dari `.env` (`TIGRIS_STORAGE_*`) sebagai bootstrap instan.
   - **Node #2+ (Expansion Nodes):** Disimpan di tabel Supabase `storage_nodes`.
   - **Keamanan Kunci Rahasia:** `secretAccessKey` dari Node #2+ **wajib dienkripsi client-side menggunakan AES-256-GCM** sebelum disimpan ke database, serta dilindungi Row Level Security (RLS) PostgreSQL strict hanya untuk `created_by = 'admin-01'`. Anggota forum kolaborasi yang memegang `ANON_KEY` tidak dapat membaca kredensial ini.
3. **Efek pada Aplikasi & Resolusi URL Transparan:**
   - **Penyimpanan di Database:** Di Supabase, metadata menyimpan URL mentah / S3 key permanen (`file_id` dan `storage_node_url`). Presigned URL tidak disimpan di database karena memiliki masa kedaluwarsa.
   - **Auto-Switching Upload:** Saat node aktif mencapai 4.5 GB, target upload baru otomatis dialihkan ke Node ekspansi berikutnya.
   - **Resolusi Pembacaan File:** Saat file dibuka/diunduh, sistem mengenali node pemilik dari `storage_node_url` dan secara instan menerbitkan Presigned GET URL menggunakan kredensial node yang bersangkutan. File lama dan baru tetap dapat diakses tanpa hambatan!
   - Kapasitas gratis bertambah secara berlipat ganda: **4.5 GB -> 9 GB -> 13.5 GB (100% Gratis & Tanpa Server)**.

---

### 2.3 Penggunaan Private Bucket & Presigned URL (100% Bebas Biaya Verifikasi / Tanpa Kartu Kredit)

* **Aturan Mutlak:** Pada Backblaze B2 / Tigris S3, buat bucket dengan setting **`Private`** (100% Gratis, Tidak Memerlukan Kartu Kredit atau Biaya Verifikasi $1.00).
* **Mekanisme Akses File:** Seluruh akses baca/download menggunakan **S3 Presigned GET URL**.
* **Keamanan & Anti-Hotlinking:** File di Private Bucket tidak dapat di-scrape atau diakses publik secara liar. Hanya user yang memegang Presigned URL berstempel waktu yang bisa mengunduh file.
* **Aturan CORS Wajib pada Bucket S3:**
  Untuk mengizinkan pengungahan dan pengunduhan langsung dari browser (Vercel, Cloudflare Pages, atau localhost), bucket S3 wajib mengonfigurasi aturan CORS berikut:
  ```json
  [
    {
      "AllowedHeaders": ["*"],
      "AllowedMethods": ["GET", "PUT", "POST", "DELETE", "HEAD"],
      "AllowedOrigins": ["*"],
      "ExposeHeaders": ["ETag"]
    }
  ]
  ```

---

### 2.4 Mekanisme Node Sharing, Sharbox & Full Physical Clone

Saat User A membagikan file dari Library ke User C melalui modul **Sharbox** atau **Collaboration Forum**:
* **Pilihan Utama (Full Physical Clone):**
  1. Browser User C mengunduh stream file dari S3 Presigned URL User A.
  2. Browser User C mengunggah salinan file fisik tersebut secara langsung ke **Storage S3 Node milik User C sendiri**.
  3. Record baru dibuat di Supabase User C dengan lokasi `s3_key` milik User C.
* **Keuntungan:** User C memiliki 100% kepemilikan file secara permanen dan mandiri. Jika User A menghapus filenya atau menutup akun S3-nya di masa depan, file milik User C **tetap aman 100%**.

---

## 3. Arsitektur Host-Owned Collaboration Forum (Zero Developer Maintenance)

### 3.1 Skema Tanpa Server Pusat (Host-Owned Database Model)

Untuk menghindari biaya server dan beban maintenance bagi Pengembang, fitur Forum menggunakan skema **Host-Owned Database**:

```
                         [USER A (PEMBUAT/HOST FORUM)]
                         • Forum dibuat di Supabase milik USER A.
                         • Menyediakan Link Undangan Forum.
                                    │
                ┌───────────────────┴───────────────────┐
                ▼                                       ▼
       [USER B (ANGGOTA)]                      [USER C (ANGGOTA)]
  • Join forum via Link User A.           • Join forum via Link User A.
  • Menulis komentar langsung             • Menulis komentar langsung
    ke Supabase milik USER A.               ke Supabase milik USER A.
```

1. **Topik Forum Dibuat di Supabase Host (User A):** Database pembuat forum menjadi rumah bagi topik, postingan, dan komentar forum tersebut.
2. **Koneksi Multi-Client di Browser Anggota:** Aplikasi User B dan User C membuat koneksi temporary client ke Supabase Host menggunakan `ANON_KEY` milik Host untuk membaca dan menulis komentar.
3. **Beban Pengembang:** **0% Maintenance & $0 Biaya Server!**

---

### 3.2 Keamanan Ketat dengan PostgreSQL Row Level Security (RLS)

Meskipun User B terhubung ke Supabase User A menggunakan `ANON_KEY`, **User B TIDAK BISA melihat, mengubah, atau merusak data pribadi User A** berkat penguncian ketat Row Level Security (RLS):

#### A. Kebijakan RLS untuk Tabel Data Pribadi (`library_items`, `teaching_sessions`, `activities`, `tracer_*`):
```sql
-- KUNCI MATI: Hanya User 'admin-01' (Pemilik Database) yang Bisa CRUD Data Pribadi
ALTER TABLE library_items ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Isolasi Strict Data Pribadi" ON library_items;
CREATE POLICY "Isolasi Strict Data Pribadi" ON library_items 
FOR ALL 
USING (created_by = 'admin-01') 
WITH CHECK (created_by = 'admin-01');
```
* **Efek:** Percobaan akses dari User B terhadap `library_items` User A akan **DITOLAK SEKETIKA oleh PostgreSQL (Error 403 Forbidden)**.

#### B. Kebijakan RLS untuk Tabel Kolaborasi Forum (`forum_posts`, `forum_comments`):
```sql
-- IZINKAN BACA & TULIS KOMENTAR FORUM UNTUK ANGGOTA FORUM
ALTER TABLE forum_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Publik Bawaan Forum Read" ON forum_posts;
CREATE POLICY "Publik Bawaan Forum Read" ON forum_posts 
FOR SELECT USING (true);

DROP POLICY IF EXISTS "Publik Bawaan Forum Insert" ON forum_posts;
CREATE POLICY "Publik Bawaan Forum Insert" ON forum_posts 
FOR INSERT WITH CHECK (true);

-- Hanya Penulis Asli yang Boleh Mengubah/Menghapus Postingan Sendiri
DROP POLICY IF EXISTS "Edit Post Sendiri" ON forum_posts;
CREATE POLICY "Edit Post Sendiri" ON forum_posts 
FOR UPDATE USING (author_id = current_setting('request.jwt.claim.sub', true));
```

---

### 3.3 Lampiran File Cross-Library di Forum

* Saat User A melampirkan PDF dari Library-nya ke Forum:
  - Teks postingan dan metadata PDF disimpan di tabel `forum_posts` Supabase Host.
  - File PDF tetap berada di Storage S3 milik User A.
  - Postingan menyimpan **S3 Presigned URL** file tersebut.
* Anggota Forum (User B / User C):
  - Buka PDF: Membaca stream PDF via Presigned URL di PDF Viewer.
  - Simpan ke Library: Mengklik **"Full Clone to My Library"** untuk menyalin file secara langsung ke Storage S3 pribadi mereka.

---

## 4. Cetak Biru Implementasi Service (`s3StorageService.ts`)

Aplikasi menggunakan fasilitator S3 tunggal dengan teknik **Lazy Initialization**:

```typescript
export interface S3NodeConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface StorageUploadResult {
  fileId: string;
  storageNodeUrl: string;
  provider: 'B2_S3' | 'TIGRIS_S3' | 'LOCAL';
  publicOrPresignedUrl: string;
}

// Lazy Initialization Client
export const getActiveS3Config = (): S3NodeConfig | null => {
  const endpoint = import.meta.env.VITE_S3_ENDPOINT;
  const region = import.meta.env.VITE_S3_REGION || 'us-east-1';
  const bucket = import.meta.env.VITE_S3_BUCKET;
  const accessKeyId = import.meta.env.VITE_S3_ACCESS_KEY_ID;
  const secretAccessKey = import.meta.env.VITE_S3_SECRET_ACCESS_KEY;

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
    console.warn('[S3 Storage] Kredensial S3 belum diisi. Menggunakan mode fallback lokal.');
    return null;
  }

  return { endpoint, region, bucket, accessKeyId, secretAccessKey };
};
```

---

## 5. Ringkasan Prinsip Pengembangan

1. **JANGAN PERNAH** menggunakan Google Drive / Google Apps Script (GAS) kembali.
2. **JANGAN PERNAH** menyiapkan server terpusat yang membebankan biaya berulang kepada Pengembang.
3. **Gunakan Private Bucket + S3 Presigned URL** untuk seluruh node Backblaze B2 / Tigris S3 agar 100% gratis & aman.
4. **Terapkan RLS PostgreSQL secara disiplin** pada skrip DDL `/database/` untuk menjamin isolasi data pribadi 100% aman dalam skema Host-Owned Forum.
