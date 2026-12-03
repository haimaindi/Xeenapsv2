# Panduan Integrasi Standar: Supabase Database & Tigris Storage (IntegrationGuide)
*Pedoman Resmi & Cetak Biru Integrasi (Blueprint) untuk Diadopsi oleh Seluruh Modul Aplikasi Xeenaps.*

---

## 1. Ikhtisar & Kepatuhan Kebijakan Private Bucket

Sistem penyimpanan data dan berkas pada Xeenaps mengadopsi prinsip **Single-Tenant ($0 Ongoing Developer Server Costs)**:
1. **Database Registry (Metadata & Text)**: Menggunakan **Supabase PostgreSQL** via `@supabase/supabase-js`.
2. **Object Storage (Files, Media, Docs)**: Menggunakan **Tigris Storage (S3-Compatible)** secara langsung dari browser pengguna menggunakan **AWS SigV4 REST API** via Web Crypto API.

### 🔒 Kepatuhan Mutlak: Aturan Private Bucket Tigris
Sesuai regulasi terbaru Tigris dan standar keamanan enterprise:
* **Bucket Wajib Disetel `Private`** (Disable Directory Listing: ON).
* **Konsekuensi Teknis**: File **TIDAK BISA** diakses menggunakan URL mentah publik (`.t3.tigrisfiles.io` atau `https://t3.storage.dev/<bucket>/<key>`). Mengakses URL mentah tanpa otentikasi akan menghasilkan **HTTP 403 Forbidden / AccessDenied**.
* **Solusi Baku**:
  1. **Upload / Update (Write)**: Menggunakan HTTP `PUT` dengan otentikasi *AWS SigV4 Authorization Header*.
  2. **View / Download (Read Eksternal)**: Menggunakan **SigV4 Presigned GET URL** berstempel waktu (kedaluwarsa 1 jam secara default).
  3. **In-App Content Viewer (Read Internal)**: Mengambil stream teks langsung via HTTP `GET` ber-header SigV4.
  4. **Delete**: Menggunakan HTTP `DELETE` ber-header SigV4.

---

## 2. Konfigurasi Environment Variables

File `.env` hanya membutuhkan variabel kanonik berikut (sudah terdaftar di `envPrefix` pada `vite.config.ts`):

```bash
# =================================================================
# 1. SUPABASE DATABASE & AUTHENTICATION
# =================================================================
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-supabase-anon-key

# =================================================================
# 2. TIGRIS S3 STORAGE (PRIMARY STORAGE ENGINE)
# =================================================================
TIGRIS_STORAGE_ENDPOINT=https://t3.storage.dev
TIGRIS_STORAGE_BUCKET=nama-bucket-private-anda
TIGRIS_STORAGE_ACCESS_KEY_ID=tid_xxxxxxxxxxxxxxxxxxxx
TIGRIS_STORAGE_SECRET_ACCESS_KEY=tsec_xxxxxxxxxxxxxxxxxxxx
```

> **Catatan CORS Bucket Tigris**:
> Pastikan di Dashboard Tigris (Bucket Settings -> CORS) telah diaktifkan:
> - **Allowed Origins**: `*` (atau domain produksi Anda)
> - **Allowed Methods**: `GET`, `PUT`, `POST`, `DELETE`, `HEAD`
> - **Allowed Headers**: `*`

---

## 3. Cetak Biru S3 Storage Service (`@logic/services/s3StorageService`)

Gunakan fungsi-fungsi resmi berikut saat membangun fitur pada modul apa pun (`library`, `teaching`, `cv`, `sharbox`, dll.):

### A. Unggah File Baru (CREATE)
```typescript
import { uploadFileToS3Node } from '@logic/services/s3StorageService';

// Handler unggah file dari input form / file picker
const handleUpload = async (file: File) => {
  const result = await uploadFileToS3Node(file, null, (percent) => {
    console.log(`Progres upload: ${percent}%`);
  });

  if (result.status === 'success') {
    // result.fileId: S3 Object Key unik (misal: xeenaps_1727481234_abc123.pdf)
    // result.publicOrPresignedUrl: URL Presigned SigV4 siap pakai (bebas 403)
    // result.storageNodeUrl: Endpoint URL node storage
    return {
      fileId: result.fileId,
      url: result.publicOrPresignedUrl,
    };
  } else {
    throw new Error('Gagal mengunggah file ke Tigris Storage.');
  }
};
```

---

### B. Mendapatkan Tautan Baca / Unduh File Private (READ)
Jangan pernah menampilkan URL mentah ke tag `<a>` atau `<img>`. Selalu mintakan **Presigned GET URL**:

```typescript
import { createPresignedGetUrl } from '@logic/services/s3StorageService';

// Dapatkan link unduh berdurasi 1 jam (3600 detik)
const getDownloadLink = async (fileId: string): Promise<string> => {
  const secureUrl = await createPresignedGetUrl(fileId, 3600);
  return secureUrl;
};
```

---

### C. Membaca Konten Teks File Langsung di Dalam Aplikasi (In-App READ)
Untuk file `.txt`, `.json`, `.csv`, atau konten hasil ekstraksi:

```typescript
import { readTextFileFromS3 } from '@logic/services/s3StorageService';

const loadFileContent = async (fileId: string) => {
  const { success, content, error, latencyMs } = await readTextFileFromS3(fileId);
  
  if (success && content !== undefined) {
    console.log(`File terbaca dalam ${latencyMs} ms:`, content);
    return content;
  } else {
    console.error('Gagal membaca file dari S3:', error);
    return null;
  }
};
```

---

### D. Mengubah / Menimpa Isi File yang Sudah Ada (UPDATE)
Jika pengguna mengedit konten dokumen teks/JSON:

```typescript
import { updateTextFileInS3 } from '@logic/services/s3StorageService';

const handleSaveEdit = async (fileId: string, updatedText: string) => {
  const { success, url, error, latencyMs } = await updateTextFileInS3(fileId, updatedText);

  if (success) {
    console.log(`File berhasil diperbarui dalam ${latencyMs} ms. URL Baru: ${url}`);
    return url;
  } else {
    throw new Error(error || 'Gagal menyimpan perubahan ke Tigris S3.');
  }
};
```

---

### E. Menghapus File dari Storage (DELETE)
Saat pengguna menghapus item atau lampiran:

```typescript
import { deleteFileFromS3Node } from '@logic/services/s3StorageService';

const handleRemoveFile = async (fileId: string) => {
  const isDeleted = await deleteFileFromS3Node(fileId);
  if (isDeleted) {
    console.log('File berhasil dihapus dari bucket Tigris S3.');
  }
  return isDeleted;
};
```

---

## 4. Pola Integrasi Ganda (Supabase + Tigris Storage)

Berikut adalah alur standar penyimpanan (*Standard Workflow Pattern*) yang wajib diikuti oleh modul:

```
┌────────────────────────────────────────────────────────┐
│ 1. PENGGUNA MEMILIH / MENGUNGGAH BERKAS DI FORM       │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ 2. UNGGAH FISIK BERKAS LANGSUNG KE TIGRIS S3           │
│    • Panggil uploadFileToS3Node(file)                  │
│    • Dapatkan { fileId, storageNodeUrl }               │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ 3. SIMPAN METADATA KE SUPABASE POSTGRESQL              │
│    • Simpan record dengan kolom:                       │
│      - file_id / fileId: S3 Key                        │
│      - storage_node_url: Endpoint Tigris               │
│      - created_by, created_at, dll.                    │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│ 4. MENAMPILKAN / MENGUNDUH DATA                        │
│    • Query metadata dari Supabase                      │
│    • Generate Presigned URL via createPresignedGetUrl()│
│    • Render tautan aman di UI                          │
└────────────────────────────────────────────────────────┘
```

### Contoh Kode Integrasi Form Lengkap:
```typescript
import { getSupabase } from '@logic/libs/supabaseClient';
import { uploadFileToS3Node, deleteFileFromS3Node } from '@logic/services/s3StorageService';

export const saveDocumentItem = async (title: string, file: File) => {
  const supabase = getSupabase();
  if (!supabase) throw new Error('Supabase client belum terkonfigurasi.');

  // 1. Upload ke Tigris S3
  const s3Result = await uploadFileToS3Node(file);
  if (s3Result.status !== 'success') {
    throw new Error('Gagal mengunggah file ke Tigris Storage.');
  }

  // 2. Simpan metadata ke Supabase
  const { data, error } = await supabase
    .from('my_module_items')
    .insert([
      {
        title,
        file_id: s3Result.fileId,
        storage_node_url: s3Result.storageNodeUrl,
        file_size: file.size,
        mime_type: file.type,
        created_at: new Date().toISOString(),
      }
    ])
    .select()
    .single();

  if (error) {
    // Rollback: Hapus file fisik dari S3 jika insert database gagal
    await deleteFileFromS3Node(s3Result.fileId);
    throw new Error(`Gagal menyimpan data ke database: ${error.message}`);
  }

  return data;
};
```

---

## 5. Ringkasan Kepatuhan Developer (Checklist Wajib)

- [x] **Private Bucket Compliant**: Tidak ada URL mentah yang dibuka tanpa signature SigV4.
- [x] **Zero Server Maintenance**: 100% upload dan presigned query dihasilkan di client via Web Crypto API.
- [x] **No Pixel Unit Rule**: Seluruh UI menggunakan Tailwind utility dengan satuan `rem` (contoh: `p-4`, `p-6`, `text-sm`, `rounded-2xl`).
- [x] **Bebas Arbitrary Value**: Dilarang menggunakan `var(--bla)` atau kurung siku arbitrary `[13px]`.
- [x] **Pemberian Nama File**: `uploadFileToS3Node` otomatis membuat nama file aman berformat `xeenaps_<timestamp>_<random>.<ext>` untuk mencegah tabrakan nama file di bucket Tigris.
