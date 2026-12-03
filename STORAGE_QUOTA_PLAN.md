# Blue-Print & Rencana Strategis: Multi-Node S3 Storage Quota & Lifecycle Management
*Dokumen Arsitektur & Panduan Teknis Penyimpanan Berkas, Manajemen Kuota Mandiri, dan Multi-Node Expansion Tigris S3.*

---

## 1. Latar Belakang & Analisis Masalah

### 1.1 Karakteristik Kuota Tigris S3
* **Kapasitas Penyimpanan Fisik:** 5.0 GB gratis per akun/node (standar Desimal SI: $5.000.000.000$ Bytes).
* **Kuota Transaksi Bulanan:**
  * **Class A (Mutasi & Listing):** 10.000 request/bulan gratis (`PUT`, `POST`, `COPY`, `ListObjectsV2`).
  * **Class B (Pembacaan):** 100.000 request/bulan gratis (`GET`, `HEAD`).
  * **Egress (Bandwidth Keluar):** **100% Gratis Tanpa Batas** ($0$ Egress Fee).
  * **DELETE:** Gratis ($0$ kuota).

### 1.2 Akar Masalah `ListObjectsV2` di Sistem Lama
1. **Boros Class A saat Jumlah Objek Membengkak:**
   * Setiap 1 item library menghasilkan ~7–8 objek terpisah (PDF asli, `extracted.txt`, `explanation.json`, `mindmap.json`, `note.json`, `consultation.json`, lampiran).
   * Pada skala 1.500 library items, bucket akan memuat >10.000 objek.
   * `ListObjectsV2` memuat maksimal 1.000 objek per request (1 halaman = 1 Class A). Bucket dengan 10.000 objek memakan **10 Class A per 1 kali pengecekan kuota**.
   * Jika pre-upload check memanggil `ListObjectsV2` setiap kali upload (dengan TTL 10 menit), kuota 10.000 Class A/bulan akan terkuras cepat hanya untuk *mengecek* ukuran sisa storage.
2. **Latensi / Bottleneck Upload:**
   * Browser harus menunggu 10 request HTTP berantai (pagination token) selama 2–5 detik hanya untuk memvalidasi sisa kuota sebelum upload file dimulai.
3. **Loop Terpotong di 10.000 Objek:**
   * Di fungsi lama `getTigrisStorageQuota`, perulangan dibatasi `pageCount < 10`. Jika objek melebihi 10.000, kalkulasi fisik akan terpotong dan menghasilkan data ukuran yang salah.
4. **Bug Single `storageNodeUrl` pada Skema Lama:**
   * Di tabel database lama (misal `library_items`), hanya ada 1 kolom `storageNodeUrl`. Jika file PDF ada di Node 1, lalu saat Node 1 penuh user mengedit Explanation dan file baru terkirim ke Node 2, alamat URL node tertukar dan memicu kegagalan saat membaca atau menghapus file antar-node.

---

## 2. Kebijakan Ambang Batas (*Safety Threshold Policy*)

Untuk menjamin sistem tidak pernah menyentuh hard-limit 5.0 GB Tigris dan tidak terkena over-quota rejection, ditetapkan ambang batas desimal seragam:

| Ambang Batas | Nilai Desimal (Bytes) | Status Operasional | Aksi Sistem |
| :--- | :--- | :--- | :--- |
| **Zona Hijau** | $< 4.00 \text{ GB}$ ($< 4.000.000.000$) | Normal / Active | Semua operasi `PUT`, `GET`, `DELETE` diizinkan penuh. |
| **Soft-Limit (Zona Kuning)** | **$4.50 \text{ GB}$** ($4.500.000.000$) | Warning / Near-Full | Beri notifikasi UI agar user menyiapkan konfigurasi Node baru (Node 2, Node 3). |
| **Hard-Limit (Zona Merah)** | **$4.75 \text{ GB}$** ($4.750.000.000$) | Locked / **Read-Only** | **Kunci izin `PUT` baru** pada node ini. Seluruh unggahan baru otomatis diarahkan ke node aktif berikutnya. `GET` dan `DELETE` tetap 100% dibuka. |
| **Buffer Cadangan** | $250 - 500 \text{ MB}$ | Emergency Safety Buffer | Menampung sisa shard kecil atau toleransi selisih sebelum kalibrasi. |

*Ukuran maksimum per berkas tunggal tetap dikunci pada **25 MB**.*

---

## 3. Arsitektur Pencatatan Kuota Mandiri (*Lightweight Ledger*)

Sistem **TIDAK** membuat tabel log raksasa berisi ratusan ribu baris riwayat file (yang akan membebani kuota 500 MB database PostgreSQL Supabase). Sebagai gantinya, digunakan pendekatan hibrida:

### 3.1 Counter Ringan di Tabel `storage_nodes`
Tabel `storage_nodes` menyimpan 1 baris per node penyimpanan (hanya 5–10 baris selamanya):
```sql
ALTER TABLE public.storage_nodes ADD COLUMN IF NOT EXISTS used_bytes BIGINT DEFAULT 0;
ALTER TABLE public.storage_nodes ADD COLUMN IF NOT EXISTS object_count INTEGER DEFAULT 0;
ALTER TABLE public.storage_nodes ADD COLUMN IF NOT EXISTS is_locked BOOLEAN DEFAULT false;
```
* **Pre-Upload Check:** Cukup membaca nilai `used_bytes` milik node aktif dari Supabase (**0 Class A ke Tigris, latensi <50ms**).
* **Validasi:** `used_bytes + incomingFileSize <= 4_500_000_000`.

### 3.2 Penyimpanan Metadata Objek Mandiri (JSONB Manifest)
Setiap entitas data menyimpan informasi lokasi file fisik beserta ukuran dan node asalnya secara terisolasi.

#### A. Pada Tabel `library_items`
Disimpan dalam 1 kolom `JSONB` terstruktur (`storage_manifest`):
```json
{
  "mainFile": {
    "key": "xeenaps_paper_2026.pdf",
    "nodeId": "node-01",
    "nodeUrl": "https://fly.storage.tigris.dev/bucket-node-1/xeenaps_paper_2026.pdf",
    "sizeBytes": 4250120
  },
  "extracted": {
    "key": "xeenaps_extracted_1732860000.txt",
    "nodeId": "node-01",
    "nodeUrl": "https://fly.storage.tigris.dev/bucket-node-1/xeenaps_extracted_1732860000.txt",
    "sizeBytes": 84200
  },
  "explanation": {
    "key": "xeenaps_explanation_1732870000.json",
    "nodeId": "node-02",
    "nodeUrl": "https://fly.storage.tigris.dev/bucket-node-2/xeenaps_explanation_1732870000.json",
    "sizeBytes": 42150
  },
  "mindmap": {
    "key": "xeenaps_mindmap_1732875000.json",
    "nodeId": "node-02",
    "nodeUrl": "https://fly.storage.tigris.dev/bucket-node-2/xeenaps_mindmap_1732875000.json",
    "sizeBytes": 12400
  }
}
```

#### B. Pada Lampiran Jamak (Array Lampiran di `notes`, `activities`, `publications`)
Elemen array lampiran menyimpan metadata node-nya masing-masing, sehingga dalam **1 catatan (1 baris / cell yang sama)** bisa menampung berkas dari **berbagai node berbeda**:
```json
[
  {
    "id": "att_01",
    "fileName": "Modul_Bab_1.pdf",
    "fileId": "xeenaps_att_1.pdf",
    "nodeId": "node-01",
    "nodeUrl": "https://fly.storage.tigris.dev/bucket-1/xeenaps_att_1.pdf",
    "sizeBytes": 15000000
  },
  {
    "id": "att_02",
    "fileName": "Data_Eksperimen_Besar.zip",
    "fileId": "xeenaps_att_2.zip",
    "nodeId": "node-02",
    "nodeUrl": "https://fly.storage.tigris.dev/bucket-2/xeenaps_att_2.zip",
    "sizeBytes": 22000000
  }
]
```

---

## 4. Siklus Hidup Transaksi CRUD di Client-Side

Semua perhitungan ukuran dilakukan di **Client-Side (Browser)** memanfaatkan properti native `File.size` dan `Blob.size`:

```
               [Browser / Client-Side]
                 /        |         \
         (1) Cek Sisa  (2) PUT     (3) Increment/Decrement
               /          |          \
              v           v           v
       [Supabase DB]  [Tigris S3]  [Supabase DB]
     (used_bytes cek) (Direct S3)  (RPC Atomic Delta)
```

### 4.1 Create (Unggah Objek Baru)
1. Browser membaca ukuran file (`file.size` atau `blob.size`).
2. Browser cek kuota node aktif di Supabase: `used_bytes + file.size <= 4.5 GB`.
3. Browser melakukan `PUT` langsung ke bucket Tigris node aktif.
4. Setelah Tigris mengembalikan HTTP `200 OK`:
   * Simpan metadata file ke Supabase.
   * Tambahkan `used_bytes` pada node aktif secara atomik: `used_bytes = used_bytes + file.size` dan `object_count = object_count + 1`.

### 4.2 Update / Replace (Contoh: Edit & Simpan Ulang Tab Explanation)
1. Browser membaca manifest lama: `explanation` versi lama berada di **`node-01`** dengan ukuran **`42 KB`**.
2. Node aktif saat ini adalah **`node-02`** (karena `node-01` sudah mencapai limit).
3. Browser meng-upload `explanation_v2.json` (**`48 KB`**) ke **`node-02`**.
4. Setelah upload sukses:
   * Hapus file lama di **`node-01`** via `DELETE` Tigris.
   * Update manifest di DB menjadi `node-02`.
   * Sesuaikan counter atomik:
     * `node-01.used_bytes = node-01.used_bytes - 42 KB` (ruang Node 1 menjadi lebih longgar!).
     * `node-02.used_bytes = node-02.used_bytes + 48 KB`.

### 4.3 Delete (Penghapusan Koleksi / Lampiran)
1. Browser membaca manifest item: mengidentifikasi lokasi pasti setiap file di node asalnya.
2. Hapus file fisik dari node S3 yang bersangkutan via `DELETE`.
3. Jika request S3 mengembalikan sukses:
   * Kurangi `used_bytes` dan `object_count` pada masing-masing node asalnya.
   * Hapus baris metadata di Supabase (otomatis membersihkan seluruh jejak catatan tanpa meninggalkan sampah).

---

## 5. Fungsi Atomik Database (PostgreSQL RPC)

Untuk mencegah *race condition* (selisih hitungan saat ada 2 upload/delete bersamaan), pembaruan kuota wajib dieksekusi melalui Stored Procedure PostgreSQL atomik:

```sql
CREATE OR REPLACE FUNCTION public.adjust_storage_node_usage(
    p_node_id VARCHAR(64),
    p_bytes_delta BIGINT,
    p_object_delta INTEGER
)
RETURNS VOID AS $$
BEGIN
    UPDATE public.storage_nodes
    SET 
        used_bytes = GREATEST(0, COALESCE(used_bytes, 0) + p_bytes_delta),
        object_count = GREATEST(0, COALESCE(object_count, 0) + p_object_delta),
        is_locked = (GREATEST(0, COALESCE(used_bytes, 0) + p_bytes_delta) >= 4750000000),
        updated_at = NOW()
    WHERE node_id = p_node_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 6. Strategi Kalibrasi Fisik `ListObjectsV2`

`ListObjectsV2` **dinonaktifkan sepenuhnya dari proses unggah berkas harian** dan dialihkan menjadi fitur perawatan:

### 6.1 Tombol Manual di Halaman Settings ("Recalibrate Quota")
* Diletakkan di menu *Settings > Storage*.
* Hanya dijalankan saat user secara sengaja mengklik tombol untuk mencocokkan total bytes fisik di Tigris dengan catatan Supabase.

### 6.2 Opsi Scheduled Cron Job (Jam 02:00 Pagi)
* Jika ingin kalibrasi otomatis harian, gunakan Edge Function / Serverless Endpoint (sejalan dengan `GUIDANCE/cronguide.md`):
  * Dipicu 1x sehari pukul 02:00 WIB.
  * Hanya memindai node yang berstatus **Active / Mengalami mutasi pada hari itu** (node arsip yang sudah locked tidak perlu di-scan ulang).
  * Menghabiskan maksimal 5–10 Class A per hari (~150–300 Class A/bulan, sangat jauh di bawah kuota 10.000).
  * Menimpa (*reconcile*) kolom `used_bytes` dan `object_count` di tabel `storage_nodes`.

---

## 7. Roadmap Implementasi Bertahap

- [ ] **Fase 1: Database Migration (DDL Idempotent)**
  - Tambahkan kolom `used_bytes`, `object_count`, dan `is_locked` di tabel `storage_nodes`.
  - Pasang fungsi RPC `adjust_storage_node_usage`.
  - Tambahkan kolom `storage_manifest JSONB DEFAULT '{}'::jsonb` di `library_items`.
- [ ] **Fase 2: Refactor Service S3 (`s3StorageService.ts`)**
  - Ubah `getTigrisStorageQuota()` agar membaca snapshot database Supabase secara default.
  - Alihkan pemanggilan fisik `ListObjectsV2` hanya pada mode `forceRefresh = true` (tombol manual).
  - Tambahkan helper pencatatan otomatis delta bytes setelah `uploadFileToS3Node` dan `deleteFileFromS3Node`.
- [ ] **Fase 3: Multi-Node Shard Resolver**
  - Perbarui `LibrarySupabaseService.ts`, `NoteService.ts`, dan `ConsultationService.ts` agar menyematkan `nodeId`, `nodeUrl`, dan `sizeBytes` ke dalam manifest/array saat save.
  - Pastikan operasi `DELETE` shard lama mengarah ke node asal berkas tersebut.
- [ ] **Fase 4: UI Guard & Indikator Kapasitas**
  - Tampilkan progres bar kuota per-node di Settings berdasarkan data `storage_nodes.used_bytes`.
  - Berikan badge kuning jika node menyentuh 4.5 GB dan badge merah jika mencapai 4.75 GB.
