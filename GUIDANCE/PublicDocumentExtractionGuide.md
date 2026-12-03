# Panduan Ekstraksi Dokumen Tautan Publik (PublicDocumentExtractionGuide)
*Dokumentasi Arsitektur Ekstraksi Berkas Cloud Publik (Google Drive, Docs, Slides, Microsoft OneDrive, Dropbox, dan Direct Web Links) Tanpa Google Apps Script (0% GAS).*

---

## 1. Ikhtisar & Paradigma 0% GAS (Zero Serverless Cost)

Aplikasi Xeenaps mengadopsi prinsip **0% Dependency on Google Apps Script (GAS)** untuk memproses tautan dokumen publik yang disetel *"Anyone with the link can view"* (Siapa saja yang memiliki tautan dapat melihat).

### Mengapa Tidak Lagi Menggunakan GAS?
1. **Ketergantungan Ekosistem & Latensi Tinggi**: GAS memiliki *cold start* lambat (5-15 detik) dan pembatasan kuota eksekusi Google (*Daily Execution Quota*).
2. **Arsitektur Bersih & Mandiri**: Dengan memproses berkas via Serverless Proxy dan Web Worker lokal, aplikasi berjalan instan ($<2$ detik) dan $100\%$ terintegrasi ke penyimpanan **Tigris S3 & Supabase Database**.

---

## 2. Matriks Penanganan Platform Cloud & Transformasi URL

Saat pengguna memasukkan tautan publik di tab **LINK** atau **REF** (`LibraryForm`) maupun di **Extraction Sandbox**, sistem secara otomatis mengenali dan mentransformasi format tautan:

| Platform / Tipe | Pola URL Masukan Pengguna | Transformasi Otomatis (Serverless Proxy) | Format Hasil & Ekstraktor |
| :--- | :--- | :--- | :--- |
| **Google Docs** | `docs.google.com/document/d/{ID}/edit` | `https://docs.google.com/document/d/{ID}/export?format=txt` | Teks Plain UTF-8 (Langsung) |
| **Google Slides** | `docs.google.com/presentation/d/{ID}/edit` | `https://docs.google.com/presentation/d/{ID}/export/pptx` | Biner PPTX $\rightarrow$ Diparsing slide-by-slide via `JSZip` |
| **Google Sheets** | `docs.google.com/spreadsheets/d/{ID}/edit` | `https://docs.google.com/spreadsheets/d/{ID}/export?format=csv` | CSV Plain Text |
| **Google Drive File** | `drive.google.com/file/d/{ID}/view` | `https://drive.google.com/uc?export=download&id={ID}&confirm=t` | Biner (PDF/DOCX/PPTX) $\rightarrow$ `localExtractorService` |
| **Microsoft OneDrive** | `<iframe src="...">` / `onedrive.live.com/embed?...` / `1drv.ms/...` | Auto-ekstrak atribut `src` + Transformasi `embed` $\rightarrow$ `download` (`onedrive.live.com/download?resid=...&authkey=...`) | Biner (PDF/DOCX/PPTX) $\rightarrow$ `localExtractorService` |
| **TeraBox** | `1024terabox.com/s/...` / `terabox.com/s/...` | Resolusi metadata via REST API `/share/list` untuk mendapatkan direct `dlink` | Biner / Teks $\rightarrow$ `localExtractorService` |
| **Dropbox** | `dropbox.com/s/...` | Mengganti parameter `dl=0` menjadi `dl=1` | Biner / Teks $\rightarrow$ `localExtractorService` |
| **Direct Web Link** | `https://example.com/paper.pdf` | Diunduh langsung *server-to-server* | Biner / Teks $\rightarrow$ `localExtractorService` |
| **Artikel Web (HTML)** | `https://example.com/article` | Diunduh *server-to-server* | Pembersihan DOM/HTML $\rightarrow$ Teks Bersih (0% script/ad markup) |

---

## 3. Arsitektur Ekstraksi 2-Tahap (Two-Stage Extraction Pipeline)

```
[Browser / Klien]
      │  1. Kirim URL Publik
      ▼
[Serverless Proxy: /api/fetch-public-doc]  ───▶  [Google Drive / OneDrive / Web]
      │  2. Unduh Server-to-Server (Bebas CORS)           │
      │  3. Kembalikan Biner (Base64) atau Teks           ▼
      ▼                                          (Mengirimkan Raw File)
[Client Service: urlDocumentService.ts]
      │  4. Bungkus menjadi Web File Object
      ▼
[Local Parser: localExtractorService.ts]
      │  5. Ekstraksi Teks Penuh (PDF/DOCX/PPTX) + Regex Pindai DOI/ISBN/ISSN
      ▼
[AI Librarian & S3 Storage]
      ├─▶ AI Metadata Enrichment (Judul, Penulis, Abstrak)
      └─▶ Teks Penuh Disimpan ke Tigris S3 Node (Shard .txt)
```

### Tahap 1: Serverless Proxy (`/api/fetch-public-doc.ts` & Dev Server Plugin)
* **Tujuan**: Menembus tembok keamanan **CORS (*Cross-Origin Resource Sharing*)** browser. Google Drive dan Microsoft OneDrive tidak mengizinkan pengunduhan langsung file biner via JavaScript browser pihak ketiga.
* **Lingkungan Produksi (Vercel)**: Berjalan sebagai *Vercel Serverless Function* (Node.js/Edge).
* **Lingkungan Pengembangan (Vite Dev)**: Berjalan sebagai middleware internal Vite pada `vite.config.ts`.

### Tahap 2: Local Client-Side Parsing (`src/logic/services/urlDocumentService.ts`)
* Berkas biner (PDF, DOCX, PPTX) yang diterima dalam bentuk *Base64* langsung dikonversi menjadi `File` objek di memori browser.
* Diteruskan ke `extractTextFromFile` pada `localExtractorService.ts` yang berjalan di Web Worker klien:
  * **PDF**: Diekstrak seluruh halamannya via `pdfjs-dist`.
  * **DOCX**: Diekstrak seluruh paragraf dan tabelnya via `mammoth.js`.
  * **PPTX**: Diekstrak teks seluruh slidenya via `JSZip`.
  * **TXT / MD / GDoc**: Dibaca langsung dalam encoding UTF-8.
* Otomatis memindai pengenal akademik (**DOI, ISBN, ISSN, PMID, arXiv ID**) menggunakan regular expression standar.

---

## 4. Alur Penyimpanan Otomatis ke Tigris S3 Storage

Ketika berkas diekstrak melalui tautan:
1. Teks hasil ekstraksi yang utuh ($100\%$ lengkap) ditampung di `formData.extractedText`.
2. Saat tombol simpan ditekan di `LibraryForm`, fungsi `processLibraryItemStorage` membungkus teks tersebut menjadi berkas shard `.txt` dan mengunggahnya ke **Tigris S3 Node aktif**.
3. Row metadata di **Supabase Database (`library_items`)** diperbarui dengan `extractedJsonId` dan `storageNodeUrl`.

---

## 5. Cara Pengujian & Verifikasi (Sandbox)

1. Buka menu **Extraction Sandbox** (`/sandbox`).
2. Masukkan URL publik dokumen pada panel **"Uji Tautan Publik Cloud (0% GAS)"**.
3. Klik **Ekstrak dari Tautan Publik**.
4. Sistem akan menampilkan:
   - Durasi ekstraksi (latensi dalam milidetik).
   - Indikator deteksi pengenal akademik (DOI, ISBN, ISSN, PMID, arXiv ID).
   - Teks lengkap hasil ekstraksi.
   - Tombol pengujian langsung untuk mengunggah pecahan teks ke **Tigris S3 Storage**.
