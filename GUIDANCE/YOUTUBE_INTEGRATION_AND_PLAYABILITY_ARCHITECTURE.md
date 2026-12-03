# Panduan Arsitektur Integrasi YouTube & Protokol Playability Edukatif (YouTube Integration & Playability Architecture Guide)

Dokumentasi komprehensif mengenai arsitektur integrasi video edukatif YouTube pada platform Xeenaps PKM, mencakup mekanisme pencarian *zero-quota* tanpa YouTube Data API v3, sintesis kueri pedagogis, sistem pembobotan (*scoring*), verifikasi pemutaran *embed* (*playability status*), serta integrasi antarmuka Sandbox dan Library.

---

## 1. Filosofi & Paradigma Integrasi

Aplikasi Xeenaps PKM mengadopsi pendekatan **Pedagogical Video Recommendation** untuk melengkapi literatur ilmiah dengan materi visual pendukung berkualitas tinggi (kuliah universitas, penjelasan konsep animasi, tutorial praktikum) dengan prinsip:

1. **Zero-Cloud-Quota & Bebas Kunci API**: Tidak memerlukan akun Google Cloud Console berbayar maupun token *YouTube Data API v3* yang memiliki batasan kuota harian ketat (10.000 unit/hari).
2. **Pedagogical Content Focus**: Menyaring kebisingan judul jurnal yang terlalu kaku dan mengutamakan video pembelajaran mendalam.
3. **Anti-Shorts & Anti-Clickbait**: Memproteksi pengguna dari video hiburan singkat (*YouTube Shorts* < 60 detik) atau konten clickbait/vlog.
4. **Guaranteed Embed Playability**: Memverifikasi secara *server-side* apakah video mengizinkan pemutaran di domain eksternal sebelum direkomendasikan kepada pengguna.

---

## 2. Diagram Alur Arsitektur Sistem

```
[User Query / Library Paper Title]
                │
                ▼
   [Pedagogical Query Synthesizer]
   - Menghapus boilerplate ("A comparative study on...", "An empirical investigation...")
   - Mengambil 2 kata kunci terpenting
   - Menambahkan suffix: "explanation tutorial lecture"
                │
                ▼
   [Dual-Layer Serverless Proxy]
   - Production: /api/search-video.ts (Vercel Edge/Serverless)
   - Development: vite.config.ts (Vite Dev Server Middleware)
                │
                ├───────────────────────────────┐
                ▼                               ▼
      [InnerTube Search API]           [HTML ytInitialData Scraper]
      /youtubei/v1/search (Primary)     Fallback jika diblokir
                │
                ▼
   [Candidate Pool Extraction] (10-15 Video Kandidat)
   - videoId, title, channelTitle, durationSeconds, thumbnailUrl, description
                │
                ▼
   [Playability & Embed Verification Engine]
   - Panggilan concurrent ke /youtubei/v1/player (WEB_EMBEDDED_PLAYER context)
   - Evaluasi playabilityStatus:
     * status === 'OK' & playableInEmbed === true ──► [Embed OK]
     * status === 'UNPLAYABLE' / 'LOGIN_REQUIRED'  ──► [Embed Dibatasi Kreator]
                │
                ▼
   [Pedagogical Suitability Scoring]
   - Durasi 3m - 45m (+25) | Shorts <60s (-80) | Durasi >2 jam (-15)
   - Channel Edukasi (MIT, Stanford, Khan, 3Blue1Brown, StatQuest, etc.) (+30)
   - Kecocokan kata kunci di judul (+15)
   - Clickbait / Reaction / Vlog (-60)
                │
                ▼
   [Sorting & Delivery]
   - Mengurutkan kandidat: Embeddable First, kemudian Skor Tertinggi
   - Output: Library Detail & Sandbox Exploration (/sandbox/youtube-search)
```

---

## 3. Komponen-Komponen Utama

### A. Pedagogical Query Synthesizer (`src/logic/services/youtubeSearchService.ts`)
Mengonversi judul artikel ilmiah berformat formal menjadi kueri pencarian YouTube yang efektif menghasilkan video penjelasan konsep:
```typescript
// Contoh Transformasi:
// Input Judul: "A Comparative Study on Transformer Architectures for NLP: A Systematic Review"
// Output Kueri: "Transformer Architectures NLP explanation tutorial lecture"
```

### B. Serverless Proxy Dual-Environment
Menghindari pembatasan CORS peramban web (*browser*) dengan mengeksekusi pencarian *server-to-server*:
1. **Production (`/api/search-video.ts`)**: Berjalan sebagai Vercel Serverless Handler.
2. **Development (`/vite.config.ts`)**: Terpasang sebagai Vite middleware handler pada rute `/api/search-video`.

### C. Protokol Verifikasi Playability (`/youtubei/v1/player`)
Mencegah kemunculan pesan kesalahan *"Playback on other websites has been disabled by the video owner"*:
```json
{
  "context": {
    "client": {
      "hl": "en",
      "gl": "US",
      "clientName": "WEB_EMBEDDED_PLAYER",
      "clientVersion": "1.20240210.01.00",
      "originalUrl": "https://www.youtube.com/watch?v={videoId}"
    },
    "thirdParty": {
      "embedUrl": "https://www.google.com"
    }
  },
  "videoId": "{videoId}"
}
```
* **Kondisi Lolos (*Embed Playable*)**: `playabilityStatus.status === 'OK'` dan `playableInEmbed !== false`.
* **Kondisi Gugur (*Restricted by Owner*)**: `playabilityStatus.status === 'UNPLAYABLE'` atau `playabilityStatus.reason` berisi penonaktifan oleh pemilik video.

---

## 4. Matriks Pembobotan Pedagogis (Scoring Matrix)

| Kriteria | Kondisi | Nilai / Skor |
| :--- | :--- | :--- |
| **Base Score** | Default awal setiap kandidat | `+50` |
| **Anti-Shorts Guard** | Durasi `< 60 detik` | `-80` (Ditolak) |
| **Durasi Ideal Edukasi** | `3 menit s.d. 45 menit` | `+25` |
| **Durasi Terlalu Panjang** | `> 120 menit (2 jam)` | `-15` |
| **Channel Edukasi Terkenal** | MIT, Stanford, Harvard, Oxford, Khan Academy, 3Blue1Brown, StatQuest, FreeCodeCamp, Simplilearn, NPTEL, dll. | `+30` |
| **Keyword Match** | Kata kunci topik muncul pada judul video | `+15` per kata kunci |
| **Clickbait Penalty** | Judul memuat kata *reaction, prank, vlog, official music video, gameplay, tiktok, unboxing* | `-60` |

---

## 5. Integrasi Basis Data (Supabase PostgreSQL)

Setiap item referensi di tabel `library_items` menyimpan tautan rekomendasi video dalam dua kolom terpadu:
1. `youtubeId` (`TEXT`): Menyimpan tautan embed video resmi (`https://www.youtube.com/embed/{videoId}`).
2. `supportingReferences` (`JSONB`): Menyimpan struktur objek pendukung:
   ```json
   {
     "references": [ "Daftar sitasi jurnal pendukung..." ],
     "videoUrl": "https://www.youtube.com/embed/{videoId}"
   }
   ```

---

## 6. Antarmuka Pengguna (UI Layer)

1. **Library Detail View (`/src/modules/library/LibraryDetailView.tsx`)**:
   - Menampilkan *widget* **Video Recommendation** di sisi samping/bawah.
   - Dilengkapi tombol **Auto-Search** (mencari ulang video paling relevan dengan 1-klik), **Replace Video** (menempelkan URL YouTube kustom), dan **Remove Video**.
   - Dilengkapi atribut keamanan `allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"`.

2. **Sandbox YouTube Search (`/src/modules/sandbox/YoutubeSearchSandboxMain.tsx`)**:
   - Menu pengujian dan eksplorasi video mandiri di rute `/sandbox/youtube-search`.
   - Menyediakan fitur pencarian bebas, filter durasi, filter kelayakan embed, pemilihan preset cepat, serta *fallback switcher* untuk beralih ke video rekomendasi berikutnya jika terdapat video yang dibatasi oleh kreator.
