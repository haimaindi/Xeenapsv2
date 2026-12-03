# XEENAPS DUAL CODING IMAGE SEARCH & VISUAL ARCHITECTURE

Dokumentasi arsitektur terpadu untuk fitur Pencarian Gambar dan Galeri Visual Teori Koding Ganda (*Dual Coding Theory*) pada ekosistem Xeenaps.

---

## 1. Latar Belakang & Tujuan Arsitektur

### 1.1 Teori Koding Ganda (*Dual Coding Theory*)
Menurut Paivio (*Dual Coding Theory*), pemprosesan kognitif manusia bekerja lebih optimal apabila informasi verbal (teks/abstrak paper) disandingkan secara langsung dengan representasi non-verbal (diagram, bagan arsitektur, ilustrasi ilmiah). 

Fitur ini hadir untuk menyediakan visual yang relevan tinggi di setiap item referensi Library tanpa mengganggu teks verbal asli.

### 1.2 Solusi Masalah Gambar Ephemeral / Hilang
Pada mesin pencari umum, tautan gambar sering mengalami *hotlink blocking* (HTTP 403), *expired CDN tokens*, atau perubahan peringkat pencarian di kemudian hari. Xeenaps menyelesaikan masalah ini melalui mekanisme **Search $\rightarrow$ Preview $\rightarrow$ Pin & Attach**:
* **Pinning Metadata**: Gambar yang dipilih ditambat (*pinned*) secara permanen ke skema `supportingReferences.images` di Supabase PostgreSQL.
* **Perpindahan Abadi**: Gambar ter-pin tidak akan berganti atau hilang saat item dibuka di masa depan.
* **S3 Mirroring (Opsional)**: Dapat di-upload langsung ke Tigris S3 Storage Node aktif untuk jaminan keberadaan 100% (*immortal hosting*).

---

## 2. Alur Data & Komponen Sistem

```
[ Topik / Judul / Keywords Library ]
                 │
                 ▼
 [ synthesizeVisualQuery() ] ──> Filter klausa jargon & pembersihan noise
                 │
                 ▼
 [ /api/search-image Proxy ] ──> Server-to-server (Bypass CORS browser)
         ├──> DuckDuckGo Image Scraper (Web-wide)
         └──> Wikimedia Commons REST API (Diagram Ilmiah / Open Access)
                 │
                 ▼ (Jika Proxy offline / timeout)
 [ Browser Fallback ] ────────> Direct Wikimedia API (CORS origin=*)
                 │
                 ▼
 [ Candidate Gallery Grid ]
                 │
                 ▼ (User memilih: "Pin ke Library")
 [ Supabase PostgreSQL / Drive ] ──> Di-attach ke supportingReferences.images
```

---

## 3. Spesifikasi Komponen & Modul

### 3.1 Service Layer (`src/logic/services/imageSearchService.ts`)
* **`synthesizeVisualQuery(title, keywords, mode)`**:
  * Menghapus klausa awalan akademik seperti *"a comparative study on"*, *"an empirical evaluation of"*, dll.
  * Menggabungkan 2 kata kunci utama.
  * Menambahkan penanda visual (*"diagram"* / *"architecture"*) jika tidak ditemukan pada judul.
* **`searchImages(options)`**:
  * Mengeksekusi permintaan HTTP POST ke `/api/search-image`.
  * Apabila respons kosong atau bermasalah, otomatis melakukan *fallback client-side* ke Wikimedia Commons REST API.

### 3.2 Serverless Proxy & Dev Server Middleware
* **`/api/search-image.ts`** (Vercel Production Serverless Function):
  * Melakukan *handshake* VQD ke DuckDuckGo untuk mengambil hasil gambar resolusi tinggi.
  * Memanggil Wikimedia Commons API secara paralel.
  * Menyatukan kandidat visual (*interleaved*) untuk keragaman sumber.
* **Vite Proxy Middleware (`vite.config.ts`)**:
  * Menyediakan endpoint lokal `/api/search-image` saat dijalankan via `npm run dev` / `vite preview`.

### 3.3 Modul Sandbox (`src/modules/sandbox/ImageSearchSandboxMain.tsx`)
* **URL**: `/sandbox/image-search` (Terdaftar di `App.tsx` & Dropdown Sandbox `Sidebar.tsx`).
* **Fitur Sandbox**:
  * Pengujian pencarian gambar interaktif dengan kueri kustom & preset cepat (*Deep Learning, Brain Anatomy, Photosynthesis Cycle, PRISMA Flow Diagram*).
  * Opsi penyedia (*Multi-Provider, Wikimedia, DuckDuckGo*).
  * Pengujian penambatan (*pinning*) gambar ke baki simulasi (*Simulated Dual Coding Tray*).

### 3.4 Integrasi Library (`src/modules/library/LibraryDetailView.tsx`)
* **Seksi Dual Coding Visuals**:
  * Menampilkan kartu gambar ter-pin dalam bentuk *grid/carousel* interaktif.
  * Dilengkapi tombol *Perbesar (Lightbox Zoom)*, *Hapus Pin*, *Buka Sumber*, dan *Buka Modal Pencarian*.
* **Modal Pemilih Visual (`ImageSelectorModal`)**:
  * Modal interaktif yang otomatis melakukan pencarian gambar berdasarkan judul & kata kunci item Library saat dibuka.
  * Tombol 1-klik *"Pin ke Library"* dengan pembaruan *optimistic UI* dan sinkronisasi ke Supabase.
* **Tambah Visual Manual**:
  * Mendukung input URL gambar langsung via SweetAlert dialog (`handleManualAddImage`).

---

## 4. Skema Data (`src/logic/types/types.ts`)

Data gambar disimpan di dalam kolom `supportingReferences` (JSONB) pada tabel `library_items`:

```typescript
export interface GalleryImageItem {
  id: string;              // Unique ID (e.g. 'ddg-123456' atau 'custom-789')
  url: string;             // Direct URL gambar utama
  thumbnailUrl?: string;   // URL thumbnail pratinjau cepat
  title: string;           // Judul / Keterangan gambar
  sourceUrl?: string;      // Tautan ke halaman web asli
  sourceTitle?: string;    // Nama situs/sumber (e.g. 'Wikimedia Commons')
  width?: number;          // Lebar gambar (px)
  height?: number;         // Tinggi gambar (px)
  provider?: string;       // 'duckduckgo' | 'wikimedia' | 'custom'
  isPinned?: boolean;      // Status penambatan
}

export interface SupportingData {
  references: string[];
  videoUrl?: string;
  images?: GalleryImageItem[]; // Array galeri visual Dual Coding
}
```

### Contoh JSON Payload di Database:
```json
{
  "references": [
    "Vaswani, A. et al. (2017). Attention Is All You Need."
  ],
  "videoUrl": "https://www.youtube.com/embed/zxQyTK8quyY",
  "images": [
    {
      "id": "wiki-12948-0",
      "url": "https://upload.wikimedia.org/wikipedia/commons/8/8f/The_Transformer_Model_Architecture.png",
      "thumbnailUrl": "https://upload.wikimedia.org/wikipedia/commons/thumb/8/8f/The_Transformer_Model_Architecture.png/320px-The_Transformer_Model_Architecture.png",
      "title": "Transformer Model Architecture Diagram",
      "sourceUrl": "https://commons.wikimedia.org/wiki/File:The_Transformer_Model_Architecture.png",
      "sourceTitle": "Wikimedia Commons",
      "provider": "wikimedia",
      "isPinned": true
    }
  ]
}
```

---

## 5. Panduan Pemeliharaan & Aturan Pengkodean

1. **Aturan Satuan Ukuran**:
   * Komponen UI wajib menggunakan satuan `rem` (Tailwind standard classes: `p-4`, `rounded-2xl`, `text-xs`, `aspect-video`) dan DILARANG mengeras nilai pixel pada inline styles.
2. **Aturan Bahasa & Redaksional**:
   * Seluruh teks antarmuka ditulis langsung secara konsisten (*hardcoded* tanpa sistem i18n/locales).
3. **Idempotensi & Keamanan Database**:
   * Kolom `supportingReferences` berupa `JSONB` yang sudah mendukung penambahan properti `images` tanpa memerlukan perubahan skema DDL SQL migrasi baru.
4. **Verifikasi Build**:
   * Setiap pembaruan kode harus lolos verifikasi `compile_applet` tanpa adanya kesalahan sintaks TypeScript.
