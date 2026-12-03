# Roadmap & Rencana Implementasi: Upgrade Alur Pengolahan Library Form

Rencana ini menetapkan langkah-langkah detail untuk meningkatkan keandalan, akurasi, dan kualitas pengalaman pengguna (UX) pada formulir penambahan koleksi digital (**Library Form**). Peningkatan difokuskan pada pengolahan berkas, ekstraksi, kecerdasan buatan, dan pengayaan referensi pendukung secara bertahap.

---

## 📋 DAFTAR TUGAS UPGRADE (STEP-BY-STEP)

### [x] **Langkah 1: Optimasi Upload File & Kuota Storage**
- [x] **Batas Ukuran File 25 MB**:
  - [x] Batasi ukuran file unggahan maksimal **25 MB** (26.214.400 Bytes) pada UI pengunggah.
  - [x] Tampilkan SweetAlert edukatif jika file melebihi batas: *"File Terlalu Besar (Maksimal 25 MB). Silakan gunakan skema upload LINK untuk menyertakan referensi file besar."*
- [x] **Skema Ekstraksi Pintar & Pop-up Alur Kerja**:
  - [x] Buat fungsi utilitas `isExtractable(file)` untuk mendeteksi berkas teks yang didukung: `.pdf`, `.docx`, `.pptx`, `.txt`, `.md`.
  - [x] **Jika file TERMASUK kategori ekstraksi**:
    - [x] Tampilkan pop-up dialog instan SweetAlert: **"Analyze File"** atau **"Not Now"** sesaat setelah berkas dipilih.
    - [x] Jika user memilih "Analyze File", jalankan proses ekstraksi asinkron secara otomatis.
    - [x] Jika user memilih "Not Now", cukup tampung file tersebut untuk diunggah langsung nanti tanpa diuraikan isinya.
    - [x] Ganti ikon Sparkles melayang di area drop zone dengan tombol teks elegan **"Analyze File"** (mengikuti panduan desain token).
  - [x] **Jika file TIDAK TERMASUK kategori ekstraksi** (gambar, zip, video, audio, xlsx):
    - [x] Lewati pemunculan pop-up dialog instan secara otomatis.
    - [x] Sembunyikan tombol teks "Analyze File" di area drop zone.
- [x] Integrasikan verifikasi sisa batas kuota fisik real-time Tigris S3 (4.5 GB) sebelum proses unggah dimulai menggunakan `getTigrisStorageQuota()`.
- [x] Tambahkan indikator kemajuan (*progress bar*) interaktif saat proses mengunggah file ke bucket S3.
- [x] Pastikan penamaan file otomatis menggunakan format aman `xeenaps_<timestamp>_<random>.<ext>` untuk menghindari konflik penyimpanan.

### [x] **Langkah 2: Penyempurnaan Ekstraksi Isi File (Local & Cloud Extractor)**
- [x] Tingkatkan keandalan `extractTextFromFile` untuk membaca berbagai format dokumen secara lokal:
  - **PDF**: Integrasikan `pdfjs-dist` dengan asset worker lokal Vite yang sinkron mutlak (versi 6.3.289) tanpa batas halaman (unlimited pages).
  - **DOCX**: Sempurnakan ekstraksi teks menggunakan `mammoth`.
  - **PPTX**: Parsing paket ZIP internal PPTX menggunakan `jszip` untuk mengumpulkan seluruh tag teks slide `<a:t>` terkelompok per alinea `<a:p>`.
  - **TXT / MD**: Gunakan native web API `file.text()` yang cepat dan akurat.
- [x] Implementasikan deteksi regex pintar untuk memindai pengenang akademik penting (**DOI, ISBN, ISSN, PMID, arXiv ID**) langsung dari konten teks mentah.
- [x] Batasi ukuran snippet teks maksimal (7.500 karakter teratas) sebelum dikirim ke AI untuk mencegah pembatasan batas token (TPM/RPM), sementara seluruh teks utuh (unlimited) disimpan ke S3 Node Sharding.
- [x] **Arsitektur Multi-Node Sharding & Buffer 4.5 GB**:
  - Buffer 500 MB (Batas aman 4.5 GB dari 5 GB kuota fisik Tigris) dialokasikan untuk menampung lonjakan berkas asli dan pecahan shard teks hasil ekstraksi (`extracted_<timestamp>.txt`).
  - Konsistensi Node Tunggal (*Same-Node Transaction*): Berkas asli dan berkas teks hasil ekstraksi disimpan ke node S3 aktif yang sama, menghasilkan `fileId`, `extractedJsonId`, dan `storageNodeUrl` yang sinkron di Supabase.

### [ ] **Langkah 3: Peningkatan Analisa Metadata dengan AI (AI Librarian)**
- [ ] Sempurnakan fungsi `extractMetadataWithAI` di `AddCollectionService.ts` agar mendukung multi-provider AI (Groq, Gemini, GLM, OpenRouter) secara dinamis.
- [ ] Tambahkan **Cabang Logika AI Alternatif (Filename-Based Inference)** jika berkas tidak diekstrak teksnya (seperti gambar, zip, dll.), sehingga AI menganalisis metadata logis (kategori, judul) murni dari nama berkas saja tanpa halusinasi.
- [ ] Pastikan ekstraksi **Abstrak Verbatim** (mengambil teks asli dari kata `"ABSTRACT"` tanpa parafrase atau ringkasan) berjalan mulus tanpa risiko halusinasi.
- [ ] Lakukan normalisasi kategori secara ketat berdasarkan daftar opsi standar (`CATEGORY_OPTIONS`) agar konsisten dengan skema basis data.

### [ ] **Langkah 4: Integrasi Pencarian Paralel 3 Referensi Akademik Relevan**
- [ ] Hubungkan sistem pencarian referensi pendukung ke **OpenAlex API** sebagai prioritas utama berdasarkan judul dan kata kunci.
- [ ] Buat skema fallback otomatis ke **CrossRef API** jika OpenAlex tidak merespons atau mengalami gangguan koneksi.
- [ ] Batasi hasil pencarian maksimal 3 referensi terbaik, lalu format sebagai teks paragraf HTML terstruktur untuk disimpan dalam basis data.

### [ ] **Langkah 5: Integrasi Rekomendasi 1 Video YouTube Pendukung**
- [ ] Lakukan pemanggilan pencarian video YouTube berdasarkan kata kunci utama dokumen secara asinkron.
- [ ] Sediakan mekanisme penanganan kesalahan (*graceful fallback*) yang kokoh agar kegagalan pencarian video tidak membatalkan registrasi koleksi utama.
- [ ] Simpan URL video hasil pencarian langsung pada struktur metadata pendukung (`supportingReferences.videoUrl`).

---

## 🔍 MONITORING & VERIFIKASI AKHIR
- [ ] Verifikasi ketahanan asinkron melalui workflow hook untuk mencegah *race condition* atau UI macet (*freeze*).
- [ ] Lakukan pengujian kompilasi menyeluruh (`compile_applet`) untuk memastikan tidak ada kesalahan sintaks atau import tipe data.
- [ ] Lakukan pengujian linting (`lint_applet`) untuk memastikan kode mematuhi standar kebersihan dan aturan `@typescript-eslint`.
