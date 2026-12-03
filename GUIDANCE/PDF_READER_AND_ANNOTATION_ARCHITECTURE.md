# Panduan Arsitektur Teknis & UI/UX Modul PDF Reader & Smart Annotation Ecosystem

Dokumen ini merupakan panduan arsitektur (*Source of Truth*) resmi untuk modul **PDF Reader & Interactive Annotation Ecosystem** di Xeenaps PKM, serta menjadi acuan standar implementasi fitur serupa di seluruh modul aplikasi ke depannya.

---

## 1. Prinsip Desain & Integritas Arsitektur (AGENTS.md Compliance)

1. **Modular Monolith & Single Responsibility:**
   - Seluruh logika presentasi pembacaan PDF dan anotasi berada di bawah domainnya sendiri: `src/modules/pdf-reader/`.
   - Logika umum (KaTeX parser, format rendering, toast/modal helpers, dan servis Supabase/Gemini AI) ditempatkan di `src/logic/` dan `src/ui/components/common/`.
2. **Universal Design Token & REM Strict Rule:**
   - Dilarang menggunakan unit *hardcoded pixel* (`px`) untuk ukuran tata letak dinamis; seluruh dimensi komponen menggunakan unit **`rem`** atau utilitas Tailwind standar (`text-xs`, `p-3`, `w-4 h-4`, `rounded-2xl`, dll.).
   - Bebas dari *arbitrary values* inline CSS.
3. **Idempotensi & Non-Destructive Layering:**
   - Semua coretan, sorotan (*highlights*), kotak area (*area boxes*), catatan teks, tautan, dan media bersifat *non-destructive* terhadap berkas PDF asli.
   - Posisi koordinat dinormalisasi dalam rentang pecahan `0.0` sampai `1.0` terhadap ukuran halaman (*normalized coordinates*).

---

## 2. Struktur Data Anotasi & Multi-Item Lampiran

### Skema Data TypeScript (`src/logic/types/annotationTypes.ts`)
```typescript
export interface NormalizedRect {
  x: number;      // 0..1 (fraksi lebar halaman)
  y: number;      // 0..1 (fraksi tinggi halaman)
  width: number;  // 0..1 (fraksi lebar halaman)
  height: number; // 0..1 (fraksi tinggi halaman)
}

export interface NormalizedPoint {
  x: number;      // 0..1
  y: number;      // 0..1
}

export interface AnnotationAttachment {
  id: string;
  type: 'comment' | 'link' | 'image' | 'video';
  url?: string;     // Wajib untuk link, image, video
  title?: string;   // Judul / label item
  content?: string; // Wajib untuk comment (rich text HTML/Markdown/KaTeX)
}

export interface PdfAnnotation {
  id: string;
  libraryId?: string;
  pageNumber: number;
  type: 'highlight' | 'underline' | 'area' | 'note' | 'draw';
  color: string;
  rects: NormalizedRect[];
  points?: NormalizedPoint[];
  strokeWidth?: number;
  selectedText?: string;
  comment?: string; // Legacy / Primary comment fallback
  attachments?: AnnotationAttachment[]; // Mendukung multiple comments, links, images, videos
  createdAt?: string;
  updatedAt?: string;
}
```

---

## 3. Sistem Modal Hierarkis 2 Tingkat (*2-Layer Hierarchical Modal*)

Sistem modal dirancang berjenjang agar pengguna tidak kewalahan dengan *form* berantakan, sekaligus menjaga alur kerja yang intuitif:

```
┌─────────────────────────────────────────────────────────────┐
│ PDF Viewport / Sidebar Card                                 │
│   └── Mengklik sorotan atau kartu anotasi                  │
│        ▼                                                    │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ MODAL LEVEL 1: Daftar Catatan & Lampiran Bagian Ini     │ │
│ │  - Kutipan Redaksi Terpilih & Switcher Warna            │ │
│ │  - Daftar Menurun Seluruh Catatan Teks, Links, Images   │ │
│ │  - Tombol Drag Handle (GripVertical) untuk Reordering    │ │
│ │  - Tombol Bawah: [Hapus Anotasi] [Ask AI] [+ Tambah ▼]  │ │
│ └─────────────────────────┬───────────────────────────────┘ │
│                           │ Memilih item / Tambah item      │
│                           ▼                                 │
│ ┌─────────────────────────────────────────────────────────┐ │
│ │ MODAL LEVEL 2: Focused Inspector / Editor               │ │
│ │  - Catatan Teks: WYSIWYG Editor + KaTeX Math Toolbar    │ │
│ │  - Media Image / Video: Input URL + Live Preview        │ │
│ │  - Strict Validation: Image vs Video URL isolation      │ │
│ │  - Tombol Bawah: [Hapus Item] / [Batal] [Simpan]        │ │
│ └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

---

## 4. Fitur Interaktif & UX State Machine

### A. Live Drag-and-Drop Reordering Engine
- **Panel Samping (*Sidebar*):** Pengguna dapat menggeser kartu anotasi ke atas/bawah secara bebas dengan mengeklik ikon *GripVertical*. Urutan baru langsung di-*commit* ke histori state dan Supabase.
- **Modal Level 1:** Seluruh lampiran (catatan teks, link, gambar, video) dapat disusun ulang urutan vertikalnya secara instan (*drag-over feedback visual* menggunakan `border-t-2 border-t-amber-400`).

### B. Accordion Minimalis & Tombol "Go To"
1. **Keadaan Tertutup (*Hide / Default*):**
   - Kartu menampilkan kutipan redaksi, indikator jumlah catatan & lampiran, serta tombol panah *expand*.
   - Mengeklik kartu saat *Hide* hanya akan melompat (*smooth scroll*) ke halaman dan posisi sorotan pada PDF.
2. **Keadaan Terbuka (*Show*):**
   - Menampilkan isi catatan teks (*rich text*) dan sematan media video/gambar.
   - Mengeklik konten yang terbuka akan memunculkan Modal Level 1/2.
3. **Tombol "Go To":**
   - Tombol eksplisit di header kartu untuk langsung melompat (*smooth center scroll*) ke lokasi fisik sorotan di dokumen.

### C. Fitur "Ask AI" Kontekstual
- Tombol **"Ask AI"** tersedia di bilah seleksi instan dokumen maupun di samping tombol **"+ Tambah"** pada Modal Level 1.
- Mengirimkan redaksi kutipan, teks halaman aktif, serta judul dokumen sebagai *grounding context* ke Google Gemini API tanpa melakukan eksekusi otomatis sebelum dikonfirmasi pengguna.

### D. KaTeX & Universal Rich Text Rendering
- Komponen `AcademicRichText` membedah DOM HTML (dari editor WYSIWYG) serta Markdown dan rumus KaTeX (`$...$` atau `$$...$$`).
- Formula matematika dirender dalam elemen KaTeX inline/blok secara terisolasi tanpa merusak format tebal, miring, atau daftar list.

### E. Validasi Media Mutually Exclusive
- URL gambar (`.jpg`, `.png`, `.webp`, Unsplash, dll.) diisolasi ketat dari URL video.
- URL video (YouTube, `.mp4`, `.webm`) diisolasi ketat dari URL gambar.
- Kolom Tautan (*Link*) tidak menampilkan pratinjau media apapun.

---

## 5. Panduan Replikasi untuk Modul Lainnya di Xeenaps

Jika Anda mengimplementasikan fitur pencatatan atau manajemen media di modul lain (misal: *Teaching*, *Research GapFinder*, *Notebook*, atau *Question Bank*), ikuti aturan berikut:
1. Gunakan pola `AcademicRichText` untuk merender konten pengguna yang berpotensi mengandung formula ilmiah atau format teks.
2. Terapkan pola **2-Layer Modal** jika sebuah entitas induk memiliki relasi *one-to-many* terhadap lampiran media/catatan.
3. Selalu sediakan tombol **Drag Handle (`GripVertical`)** untuk koleksi daftar yang mendukung perubahan urutan prioritas.
4. Pastikan kueri penyimpanan database selalu *graceful fallback* ke `localStorage` saat offline atau dalam mode *sandbox*.
