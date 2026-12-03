# Panduan Integrasi Dokumen Akademik & Tautan Web (Academic & Web Integration Guide)

Dokumentasi arsitektur dan spesifikasi penanganan dokumen akademik (DOI, PMID, PMC, arXiv) serta tautan web umum tanpa scraping otomatis (0% ScrapingAnt & 0% Redundant S3 Storage).

---

## 1. Filosofi & Paradigma Keutuhan Konteks AI

Sistem membedakan secara tegas antara **Rujukan Akademis/Sitasi Murni** dan **Dokumen Siap-AI (AI-Ready Documents)**:
1. **AI-Ready Documents**: Dokumen yang memiliki naskah lengkap (Full-Text) yang diekstrak secara lokal dari berkas fisik (PDF/DOCX/PPTX) atau file Cloud Storage terformat. Berkas teks lengkapnya disimpan di Tigris S3 (`extractedJsonId` terisi), sehingga seluruh fitur AI (Pembuat Slide, Bank Soal, Konsultasi, Tracer) **Aktif**.
2. **Sitasi Murni & Metadata-Only**: Dokumen rujukan akademis yang didaftarkan melalui DOI atau PubMed ID. Makalah berbayar (*paywalled*) atau tidak tersedia gratis hanya disimpan metadatanya beserta abstrak resmi di kolom-kolom terpisah Supabase (`library_items`). Karena tidak memiliki berkas naskah lengkap, fitur AI yang membutuhkan analisis mendalam **Dinonaktifkan** demi menghindari halusinasi (*AI slop*) akibat kedangkalan konteks abstrak.

---

## 2. Matriks Penanganan Tipe Tautan Terbaru

| Tipe Tautan / Identifier | Metode Penanganan | Format Penyimpanan | Status Fitur AI |
| :--- | :--- | :--- | :--- |
| **Academic ID / URL**<br/>(DOI, PMID, PMC, arXiv, Wiley/Springer ber-DOI, dll.) | **Client-Side Academic Resolver**<br/>(OpenAlex, CrossRef, NCBI APIs)<br/>*Tanpa Server Proxy & Tanpa Scraping* | Kolom database Supabase secara terpisah (`title`, `authors`, `abstract`, `identifiers`).<br/>*0% S3 Storage Shard* | **Nonaktif (Locked)**<br/>*Untuk mengaktifkan AI, pengguna wajib mengunggah file PDF utuh.* |
| **Cloud Storage Files**<br/>(Google Docs/Slides/Sheets/Drive, OneDrive, Dropbox, TeraBox) | **Serverless Conversion Proxy**<br/>Mengunduh file biner asli secara langsung, lalu diekstrak halamannya menggunakan parser lokal client-side. | File asli + File hasil ekstraksi penuh (.txt) disimpan di Tigris S3 (`extractedJsonId` terisi). | **Aktif (Enabled)** |
| **General Web Link / Article**<br/>(Berita, blog, website umum) | **Manual Entry**<br/>*Bypass scraping otomatis secara total (0% ScrapingAnt).* | Tersimpan sebagai tautan rujukan murni di kolom `url` Supabase dengan isian kolom manual dari pengguna. | **Nonaktif (Locked)** |

---

## 3. Detail Rencana Alur Eksekusi Kode

### A. Deteksi & Intersepsi di Sisi Klien (`LibraryForm.tsx`)
Sebelum memanggil fungsi proxy `/api/fetch-public-doc`, sistem mendeteksi apakah input pengguna berupa rujukan akademik:
```typescript
const academicDetection = detectAcademicUrl(inputValue);
if (academicDetection.type) {
  // Langsung jalankan resolveAcademicUrl tanpa menyentuh proxy atau scraping
  const data = await resolveAcademicUrl(inputValue, signal);
  // Simpan metadata murni ke database, biarkan extractedText kosong
}
```

### B. Otomatisasi Kunci AI di UI Detail (`LibraryDetailView.tsx`)
Tombol-tombol AI utama dikontrol oleh kondisi ketersediaan file teks lengkap (`hasContent`):
```typescript
const hasContent = !!currentItem.extractedJsonId;
```
Ketika `hasContent` bernilai `false` (misalnya pada makalah rujukan ber-DOI tanpa PDF), tombol-tombol Slide Presentasi, Bank Soal, Konsultasi, dan Tracer akan terkunci secara alami, memberikan jaminan kualitas riset 100% kredibel.
