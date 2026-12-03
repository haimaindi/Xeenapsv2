# Rencana Implementasi: Client-Side Concept Visual Studio & Whiteboard Explainer Engine

Dokumen ini menjadi *blueprint* resmi dan referensi lanjutan (*handoff*) untuk dua tahap pengembangan fitur visualisasi dan video penjelasan di Xeenaps PKM (menu **Library Detail -> Visual & Video**).

Seluruh arsitektur dirancang **100% Client-Side Rendering** (nol beban CPU/FFmpeg/Puppeteer di Vercel Serverless), tanpa Pollinations, dan tanpa Gemini Raster Image Generation yang membutuhkan kuota gambar berbayar.

---

## Prinsip & Aturan Wajib Proyek (`AGENTS.md` + User Rules)
1. **Modular Monolith & Single Responsibility**: Logika murni dan *renderer* diletakkan terpisah di `src/logic/services/` dan `src/logic/utils/`; komponen UI spesifik fitur tetap di `src/modules/library/components/`. Hindari satu file raksasa.
2. **Styling Rules**:
   - Gunakan Tailwind CSS utility classes berbasis `rem` (dilarang memakai satuan `px` di styling komponen/CSS baru).
   - Dilarang memakai *arbitrary bracket values* (`[...]`, `var(--...)`) maupun *object tokens*.
   - Redaksi teks UI di-*hardcode* langsung dalam bahasa yang konsisten (tanpa `locales/`).
   - Penggunaan ikon secukupnya (*minimal/normal icon usage*).
3. **Kestabilan Fitur Eksisting**: Jangan mengubah redaksi, ikon, atau alur UI/UX yang sudah berjalan baik di luar ruang lingkup fitur yang diminta.

---

## TAHAP 1: Upgrade Client-Side Concept Image Generator (Status: Selesai / Aktif)

### Tujuan
Memperluas kemampuan **Concept Visual Studio** (`LibraryVisualTab` -> `ConceptImageGeneratorModal`) agar mampu menghasilkan ilustrasi konseptual bebas, sketsa bergaya *hand-drawn*, serta tabel matriks komparasi dengan ekspor PNG yang tajam dan bebas bug font KaTeX.

### Rincian Implementasi Tahap 1
1. **Dependencies**:
   - `dompurify` + `@types/dompurify`: sanitasi SVG hasil LLM terhadap XSS (`<script>`, `<foreignObject>`, `on*`, URL eksternal).
   - `roughjs`: menghasilkan efek sketsa tangan (*hand-drawn*) pada diagram Mermaid dan chart.
2. **Type System (`src/logic/types/types.ts`)**:
   - `ConceptImageEngineMode`: `'auto' | 'diagram' | 'infographic' | 'chart' | 'illustration'`
   - `ConceptImageStyle`: `'publication' | 'sketch'`
   - Tambah `layout: 'table'` beserta `tableHeaders?: string[]` dan `tableRows?: string[][]` pada `ConceptInfographicSpec`.
   - Tambah `svgCode?: string` dan `style?: ConceptImageStyle` pada `ConceptImageSpec`.
3. **SVG Sanitizer (`src/logic/utils/svgSanitizer.ts`)**:
   - Sanitasi ketat SVG dari LLM menggunakan `DOMPurify` (blokir `<foreignObject>`, `<script>`, `<image>` eksternal agar canvas PNG export tidak pernah *tainted*).
   - Normalisasi `viewBox`, `width`, `height`, dan `xmlns` agar `svgStringToPngBlob()` selalu merender dengan proporsi tepat.
4. **Hand-Drawn Sketch Engine (`src/logic/services/conceptSketchRenderer.ts`)**:
   - `applyRoughSketchToMermaidSvg(svg, theme)`: mengonversi shape kotak/lingkaran/diamond dan garis penghubung Mermaid menjadi goresan sketsa `rough.svg(...)` sambil mempertahankan teks & marker panah.
   - `renderSketchChartToPngBlob(spec, theme)`: merender chart (`bar`, `line`, `doughnut`) menggunakan `rough.canvas(...)` bergaya arsiran hachure sketsa.
5. **Perbaikan Bug KaTeX & PNG Font Embedding**:
   - Mengimpor `'katex/dist/katex.min.css'` langsung di `ConceptInfographicCard.tsx` agar rumus tidak bergantung pada komponen tab lain.
   - Memperbaiki `rasterizeElementToPngBlob` di `conceptImageRenderer.ts` agar mengekstrak *font CSS* yang aman (same-origin / KaTeX fonts) dan melewati stylesheet lintas domain (`fonts.googleapis.com`) sehingga `html-to-image` tidak masuk ke fallback `skipFonts: true` yang sebelumnya menghapus font rumus KaTeX.
6. **UI Integration (`ConceptImageGeneratorModal.tsx`)**:
   - Tambah pilihan engine `Illustration (SVG)` dan pemilih gaya `Publication` vs `Hand-Drawn` (live re-render saat tema/gaya diganti tanpa memanggil AI ulang).
   - Live SVG code editor untuk mode `illustration` (serupa editor kode Mermaid).

---

## TAHAP 2: Penggantian Video Generator ke Deterministic Whiteboard Engine (Status: Selesai / Aktif)

### Masalah pada Video Generator Sebelumnya (Root Causes)
1. **Visual Kaku**: `conceptVideoCanvasRenderer.ts` (1.119 baris) menggambar kotak PPT statis dengan teks `Inter` biasa dan hanya beranimasi fade-in 0,45 detik di awal scene.
2. **Rumus Rusak**: `drawFormulaFocusScene` merender rumus sebagai string `Georgia, serif` mentah terpotong 64 karakter, bukan typesetting matematika sesungguhnya.
3. **Audio & Sinkronisasi Meleset**: `geminiTtsProvider.ts` menggabungkan seluruh turn menjadi satu audio tanpa timestamp, sehingga `computeTurnTimings` menebak waktu pergantian scene hanya berdasarkan rasio panjang huruf.
4. **Bug CORS S3**: `ConceptVideoPlayerModal.tsx` memakai `<audio crossOrigin="anonymous">` dan `exportConceptVideoToBlob` memanggil `fetch(presignedUrl)` yang bisa gagal/bisu bila header CORS S3 belum terbuka untuk GET.
5. **Export Lambat (`MediaRecorder` 1:1)**: Membutuhkan waktu render penuh sesuai durasi video, rentan throttled jika user pindah tab, dan menghasilkan `.webm` pada sebagian browser.
6. **Ketidakcocokan Server-Side Stack**: Remotion, Puppeteer, Manim, dan FFmpeg CLI tidak dapat berjalan di Vercel Serverless tanpa membebani infrastruktur dan memicu timeout.

### Arsitektur Target Tahap 2 (100% Client-Side Deterministic SVG Whiteboard)

#### 1. Dependencies & Aset Lokal yang Dibutuhkan
- `roughjs` *(sudah terpasang di Tahap 1)* — kotak sketsa, lingkaran highlight, garis bawah, panah, grafik sketsa.
- `opentype.js` — mengonversi teks heading/label menjadi SVG glyph `<path>` agar bisa dianimasikan huruf-demi-huruf (*handwriting reveal*).
- `mathjax-full` — mengonversi TeX/LaTeX rumus matematika menjadi SVG `<path>` murni (bukan HTML `<span>` seperti KaTeX) sehingga rumus pecahan/integral/sigma dapat digambar perlahan garis-demi-garis dan aman diexport ke canvas.
- `mp4-muxer` — membungkus frame ter-encode `WebCodecs` (`VideoEncoder` + `AudioEncoder`) menjadi file `.mp4` (H.264) secara *faster-than-realtime* di browser (dengan fallback `MediaRecorder` untuk browser tanpa WebCodecs).
- **Aset Font Lokal**: Simpan 1 file font tulisan tangan ringan (misal `Caveat` atau `Patrick Hand` `.ttf`/`.woff` di `public/fonts/`) agar `opentype.js` memuat font lokal **zero CORS**.

#### 2. Struktur File Modular (`AGENTS.md` Compliant)
Pecah file renderer tunggal yang gemuk menjadi modul terpisah dengan tanggung jawab jelas:
- `src/logic/types/types.ts`: tambah schema `ConceptVideoBeat` / `whiteboard` storyboard (`hook`, `concept-board`, `process-sketch`, `formula-derivation`, `compare-board`, `sketch-chart`, `takeaway-board`).
- `src/logic/services/whiteboard/whiteboardAssetLoader.ts`: *lazy dynamic import* `opentype.js`, `mathjax-full`, `roughjs`, dan cache font lokal agar bundle utama tetap ringan & ramah `vite-plugin-pwa`.
- `src/logic/services/whiteboard/whiteboardLayoutEngine.ts`: konversi Storyboard JSON menjadi daftar primitif vektor deterministik (`WhiteboardStrokeOp[]`: text paths, MathJax paths, roughjs shapes/arrows, caption blocks) lengkap dengan auto-wrap & auto-spacing agar tidak pernah overflow/terpotong `...`.
- `src/logic/services/whiteboard/whiteboardStageRenderer.ts`: fungsi murni `renderWhiteboardFrame(ctx, compiledScene, currentTimeSec)` yang menghitung progress per stroke:
  - `progress = clamp((t - op.startSec) / op.durationSec, 0, 1)`
  - Menggambar stroke bertahap dengan `setLineDash` / SVG `stroke-dashoffset` atau Canvas path length trimming.
  - Menghitung posisi ujung pena/tangan di titik aktif via `getPointAtLength(progress * len)` (plus interpolasi halus antar-elemen saat jeda pindah tangan) dan menggambar ilustrasi tangan/spidol vektor lokal tepat di ujung goresan.
- `src/logic/services/whiteboard/audioBeatAligner.ts`: analisis jeda/amplitudo audio WAV/MP3 di browser via `AudioContext.decodeAudioData` (RMS silence/pause detector) untuk menyelaraskan `startSec` dan `endSec` setiap scene & beat ke jeda bicara aktual Gemini/Piper TTS; serta pemanfaatan event `onboundary` untuk mode `webspeech`.
- `src/logic/services/whiteboard/whiteboardVideoExporter.ts`: ekspor cepat offscreen canvas berbasis `WebCodecs (VideoEncoder + AudioEncoder) + mp4-muxer` menjadi `.mp4`, dengan fallback otomatis ke `MediaRecorder` bila browser tidak mendukung `VideoEncoder`.
- `src/logic/services/conceptVideoAiService.ts`: update prompt LLM untuk menghasilkan **Beat-Based Whiteboard Storyboard** (3–4 beats per scene, LaTeX rumus bersih untuk MathJax, tanpa koordinat mentah dari LLM) dan menghentikan penyimpanan base64 audio multi-MB ke kolom JSONB Supabase jika upload gagal (gunakan fallback synthesis/stream yang ringan).
- `src/modules/library/components/ConceptVideoPlayerModal.tsx`: perbarui pemutar video (hilangkan `crossOrigin="anonymous"` yang berisiko memblokir playback S3 jika tidak dibutuhkan, pakai fallback aman untuk export fetch, pertahankan kontrol Play/Pause, Scrubber Seek, Speed `1x/1.25x/1.5x`, Subtitles, Scene Navigator, dan Export Video).

#### 3. Urutan Eksekusi Saat Melanjutkan ke Tahap 2
1. Install paket: `opentype.js`, `mathjax-full`, `mp4-muxer` (dan `@types/opentype.js` bila tersedia) + tambahkan file font lokal di `public/fonts/`.
2. Update `src/logic/types/types.ts` (tetap *backward-compatible* dengan data `ConceptVideoItem` lama yang sudah tersimpan di database agar video lama user masih bisa diputar!).
3. Bangun modul `src/logic/services/whiteboard/*` (`whiteboardAssetLoader.ts`, `whiteboardLayoutEngine.ts`, `whiteboardStageRenderer.ts`, `audioBeatAligner.ts`, `whiteboardVideoExporter.ts`).
4. Perbarui `conceptVideoAiService.ts` untuk menghasilkan storyboard whiteboard berbasis *beats* + penyelarasan jeda audio.
5. Perbarui `ConceptVideoPlayerModal.tsx` & `ConceptVideoGeneratorModal.tsx` (pertahankan kompatibilitas tema papan tulis: `whiteboard-light`, `chalkboard-dark`, `blueprint-navy`).
6. Verifikasi penuh dengan `compile_applet` dan `lint_applet` serta uji backward-compatibility video lama.
