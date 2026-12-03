# Panduan Standar UI/UX Komponen & Tipografi (Acuan Modul Profile)

Dokumen ini menetapkan standar desain antarmuka (*Design & Component Standard*) berbasis implementasi acuan pada modul **User Profile** (`src/modules/profile/`), serta melengkapi **`Panduan UI Responsif ala Native untuk PWA (Mobile & Tablet).md`**.

> **Dokumen Pendamping Wajib:**
> - `Panduan UI Responsif ala Native untuk PWA (Mobile & Tablet).md` — Aturan tata letak adaptif, ukuran fisik konstan (`rem`), target sentuh minimal `2.75rem`, dan anti-zoom iOS.
> - `GUIDELINE/UI_BUTTON_AND_UPLOAD_LABELING_GUIDELINE.md` — Aturan label teks eksplisit pada tombol, area unggah, dan *spin loader* pra-pop-up.
> - `GUIDELINE/CALM_ENTERPRISE_UI_UX_GUIDELINE.md` — Filosofi *Calm Enterprise Minimalism* (Proper Case, tanpa `ALL CAPS`, tanpa *arbitrary values*).

---

## 1. Aturan Teknis & Prinsip Inti

1. **Pure Tailwind Utility (`rem`)**: Seluruh ukuran font, tinggi elemen, padding, radius, dan jarak antar komponen wajib menggunakan kelas utilitas standar Tailwind CSS berbasis `rem`.
2. **Larangan Keras**:
   - **Dilarang** memakai satuan `px` (kecuali border tipis bawaan Tailwind `border` / `1px`).
   - **Dilarang** memakai *arbitrary values* (`[...]`, `var(--...)`) dan *object tokens* di dalam komponen baru.
   - **Dilarang** mengecilkan ukuran kontrol, label, atau teks form pada breakpoint desktop (mis. `lg:text-xs`, `lg:min-h-10` pada form). Ukuran fisik komponen tetap konstan di ponsel, tablet, maupun desktop; yang beradaptasi hanyalah jumlah kolom dan ruang layout.
3. **Redaksi Hardcoded**: Seluruh label, tombol, placeholder, dan pesan kosong ditulis langsung (*hardcoded*) dalam bahasa Inggris **Proper Case** yang ringkas dan jelas, tanpa integrasi `locales/`.
4. **Penggunaan Ikon Normal**: Ikon dipakai secukupnya (`w-4 h-4` pada tombol, `w-8 h-8` pada *empty state*) sebagai pendamping teks, bukan pengganti teks.

---

## 2. Skala Tipografi 5-Tingkat Konstan (Acuan Profile)

Gunakan hanya **5 tingkatan ukuran font** berikut agar hierarki visual selalu proporsional dan tidak ada teks yang tampak kebesaran atau kekecilan:

| Tingkat | Kelas Tailwind (`rem`) | Bobot & Warna Standar | Penggunaan Wajib |
| :--- | :--- | :--- | :--- |
| **1. Page Headline** | `text-xl sm:text-2xl` (`1.25rem`–`1.5rem`) | `font-extrabold text-primary tracking-tight` | Judul utama halaman di header atas (mis. `User Profile`). |
| **2. Section Title** | `text-lg` (`1.125rem`) | `font-bold text-primary leading-snug` | Judul kartu/seksi utama (`FormSectionCard`, mis. `Personal Identity & Work Credentials`, `Academic Identifiers`, `Education History`, `Career Journey`). |
| **3. Sub-Heading & Entry Title** | `text-base` (`1rem`) | `font-bold text-primary leading-snug` | Judul sub-form inline (`New Education Entry`, `Edit Career Entry`) dan judul utama kartu daftar (`entry.institution`, `entry.position`). |
| **4. Form Control & Body** | `text-base` (`1rem`) | `font-normal text-slate-800` *(atau `font-semibold text-primary` untuk nama utama, `font-mono font-medium text-primary` untuk ID)* | Seluruh `<input>`, `<textarea>`, kotak nilai terhitung (*Computed Age*), serta `FormDropdown` di dalam formulir. Minimal `1rem` agar iOS Safari tidak melakukan *auto-zoom* dan tetap lebih ringan bobotnya dari sub-heading `font-bold`. |
| **5. Label, Button & Secondary Text** | `text-sm` (`0.875rem`) | Label: `font-semibold text-primary`<br>Tombol: `font-semibold` / `font-bold`<br>Teks sekunder: `text-slate-600` / `text-slate-700` | Seluruh `<label>` field (`FormField`), seluruh teks tombol aksi (`StandardButton`), teks sekunder daftar riwayat (`entry.major`, `entry.company`, `entry.description`), item menu popover, dan judul *empty state*. |
| **6. Micro Badge & Helper** | `text-xs` (`0.75rem`) | `font-semibold` untuk chip/badge; `text-slate-500` untuk teks bantu | *Badge/chip* status & tipe (`Master (S2)`, `Graduated`, rentang tahun), pesan error validasi inline, serta kalimat petunjuk pendukung di bawah *empty state* (`max-w-md mx-auto`). |

> **Aturan Hierarki Berat Font (*Font Weight*):**
> Karena sub-judul (`New Education Entry`) dan isi input sama-sama berada pada skala `text-base` (`1rem`), sub-judul **wajib** memakai `font-bold` dan label memakai `text-sm font-semibold`, sementara isi input/dropdown standar memakai `font-normal`. Hal ini menjaga agar isi input tidak tampak lebih menonjol daripada judulnya.

---

## 3. Standar Dropdown: `FormDropdown` vs Dropdown di Luar Form

Dropdown dibedakan secara tegas berdasarkan konteks tata letaknya agar tetap proporsional dan tidak terpotong di area sempit:

### A. Dropdown di Dalam Form (`FormDropdown`)
Digunakan di seluruh formulir pengisian data (halaman Profile, Detail Publikasi, Setup Soal, Brainstorming Detail).
- **Komponen:** `FormDropdown` dari `@ui/components/common/FormComponents` (atau `FormDropdown.tsx`), default `variant="form"`.
- **Tinggi Kontrol:** `min-h-11` (`2.75rem`) konstan di seluruh viewport.
- **Ukuran Font Trigger, Input Ketik, Search & Daftar Opsi:** **`text-base`** (`1rem`) konstan. **Trigger dan isi menu dropdown wajib memiliki ukuran font yang sama.**
- **Label Field:** `text-sm font-semibold text-primary`.
- **Placeholder & Teks Kosong:** `text-slate-400 font-normal`.

### B. Dropdown di Luar Form (`CompactDropdown`)
Digunakan pada toolbar filter, pengurutan (*sort*), panel samping (*sidebar*), atau kontrol ringkas dengan lebar horizontal terbatas (`w-28` hingga `w-44`, seperti toolbar filter di Publikasi, Brainstorming, dan Notebook Sidebar).
- **Komponen:** `CompactDropdown` dari `@ui/components/common/FormComponents` (atau `FormDropdown.tsx`, yaitu wrapper dengan `variant="compact"`).
- **Mengapa berbeda dari `FormDropdown`:** Ruang horizontal toolbar jauh lebih sempit daripada kolom form, sehingga font `1rem` akan membuat teks cepat terpotong (`truncate`).
- **Tinggi Kontrol:** `min-h-11 sm:min-h-10` (tetap nyaman disentuh di mobile, ringkas di toolbar tablet/desktop).
- **Ukuran Font Trigger, Input & Daftar Opsi:** **`text-sm font-medium`** (`0.875rem`). **Ukuran font di trigger dan di dalam menu opsi wajib seragam (`text-sm`).**
- **Label (jika ditampilkan di sidebar/toolbar):** `text-xs font-semibold text-primary` (atau `text-slate-500` di sidebar).

### C. Dropdown Menu Kontekstual (Header Profile & Tombol Overflow 3-Dots)
Digunakan untuk menu aksi mengambang (*popover menu*), seperti menu profil di header kanan atas dan menu opsi pada detail item.
- **Wadah Menu:** `bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden p-1.5`
- **Ukuran Font & Tinggi Item Menu:** `min-h-11 px-3.5 py-2 rounded-xl text-sm font-semibold` (`text-sm` seragam untuk judul akun maupun item aksi).
- **Status Hover & Aktif:** Gunakan warna sorotan primer yang tegas (`hover:bg-primary hover:text-white` dengan ikon ikut berubah putih via `group-hover:text-white`), selaras dengan dropdown profil di `Header.tsx` dan menu aksi di `LibraryDetailView.tsx`.

---

## 4. Standar Tombol (`StandardButton`) & Aksi Header

Seluruh tombol operasional standar mengacu pada komponen **`StandardButton`** di `src/ui/components/common/ButtonComponents.tsx`:

1. **Ukuran Font & Target Sentuh Konstan:**
   - Ukuran font tombol standar: **`text-sm`** (`0.875rem`) konstan di semua ukuran layar.
   - Tinggi sentuh minimum: **`min-h-11`** (`2.75rem`) pada mode standar (`size="md"`), atau `min-h-10` khusus toolbar desktop rapat (`size="compact"`).
   - Padding standar: `px-4 py-2 rounded-xl` (atau `px-3.5 py-2` untuk tombol sekunder/daftar kartu).
   - Jarak ikon dan teks di dalam tombol: `gap-2` (`0.5rem`), ikon `w-4 h-4 shrink-0`, teks wajib eksplisit dalam **Proper Case** (dilarang `ALL CAPS` / `text-xs` / `tracking-widest`).
   - Jarak antar tombol berdampingan: minimal **`gap-2`** (`0.5rem`).
2. **Varian Warna Standar:**
   - **`primary`**: `bg-primary hover:bg-primary-dark text-white font-bold shadow-sm` — Aksi simpan/tambah utama (`Save`, `Add Education`, `Add Career`, `Save Education`, `Save Career`).
   - **`secondary`**: `border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold` — Aksi batal/buang netral (`Discard`, `Cancel`).
   - **`outline`**: `border border-slate-200 bg-white hover:border-primary text-primary font-semibold` — Aksi sekunder bermerek (`Upload Photo`, `Change Photo`, `Edit`).
   - **`danger`**: `border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 font-semibold` — Aksi hapus/lepas item (`Remove`, `Delete`).
   - **`dangerSolid`**: `bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-sm` — Konfirmasi destruktif final.
3. **Header Halaman dengan Aksi Simpan (`User Profile` + `Discard` + `Save`):**
   - Judul halaman (`min-w-0 truncate`) dan grup tombol aksi (`shrink-0 flex items-center gap-2`) **wajib tetap berada dalam satu baris** (`flex-nowrap items-center justify-between`) di semua ukuran viewport (mobile hingga desktop).
4. **Tombol di Sub-Form & Kartu Daftar:**
   - Pada form inline (`Cancel` / `Save ...`): `grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 pt-2` agar proporsional selebar layar di ponsel dan merapat ke kanan di tablet/desktop.
   - Pada item daftar (`Edit` / `Delete`): `flex items-center gap-2 w-full sm:w-auto` dengan `flex-1 sm:flex-none` pada masing-masing tombol.

---

## 5. Standar Input, Textarea, & Placeholder

### A. Input & Textarea (`FormInput`, `FormTextarea`, `FormField`)
- **Label (`FormField`):** `block text-sm font-semibold text-primary`, dengan tanda wajib `<span className="text-rose-500">*</span>` jika `required`.
- **Tinggi & Bentuk (`FormInput`):** `w-full min-w-0 min-h-11 px-3.5 py-2 rounded-xl border border-slate-200 text-base font-normal text-slate-800`.
- **Warna Latar Permukaan (*Surface*):**
  - Di atas kartu putih (`surface="card"`): `bg-slate-50/70 focus:bg-white`.
  - Di dalam sub-panel berwarna seperti `bg-sky-50/40` (`surface="inset"`): `bg-white`.
- **Textarea (`FormTextarea`):** Sama dengan `FormInput`, tinggi minimum `min-h-24`, padding vertikal `py-2.5`, `leading-relaxed`.
- **Status Fokus:** `focus:bg-white focus:border-primary focus:ring-2 focus:ring-primary/10 focus:outline-none transition-all`.

### B. Standar Visual & Redaksi Placeholder
1. **Tampilan Visual Placeholder:**
   - Wajib memakai **`placeholder:text-slate-400 placeholder:font-normal`** (termasuk pada field yang nilainya `font-semibold` atau `font-mono` seperti `Name & Degree` dan Academic IDs) agar placeholder selalu terbaca ringan sebagai petunjuk dan tidak menyerupai data yang sudah terisi.
2. **Pola Redaksi Placeholder (Hardcoded English):**
   - **Field teks berformat / contoh isi:** awali dengan **`e.g. `** huruf kecil, tanpa titik akhir kecuali singkatan gelar:
     - Nama & gelar: `e.g. Prof. Dr. Ahmad Fauzi, S.T., M.T., Ph.D.`
     - Institusi / jabatan / kota: `e.g. Universitas Indonesia`, `e.g. Associate Professor`, `e.g. Jakarta, Indonesia`
     - Email / telepon / tautan: `e.g. name@university.ac.id`, `e.g. +62 812-3456-7890`, `e.g. linkedin.com/in/username`
     - Tahun / rentang tanggal: `e.g. 2018`, `e.g. 2022 or Present`, `e.g. 2020-01 or 2020`
     - Identifier teknis: `e.g. 6012345`, `e.g. 57201234567`, `e.g. AAB-1234-2023`
   - **Textarea / ringkasan panjang:** frasa deskriptif ringkas diakhiri elipsis `...`:
     - `Brief summary of responsibilities, research leadership, or teaching focus...`
   - **Dropdown dalam form (`FormDropdown`):** awali dengan kata kerja pilihan singkat:
     - `Select an option`, `Select status`, `Select or type level`, `Select or type role type`
   - **Dropdown toolbar & kotak pencarian (`CompactDropdown` / `SmartSearchBox`):** label kategori ringkas (`Type`, `Status`, `Indexing`, `Year`, `Sort`) atau `Search ...` (`Search title, authors, journal, DOI, or keywords...`).
   - **Larangan:** Jangan menulis kalimat perintah panjang (`Please enter your...`), jangan memakai `ALL CAPS`, dan jangan mengulang nama label mentah-mentah jika contoh `e.g. ...` jauh lebih informatif.

---

## 6. Standar Kartu, Grid Adaptif, Badge, & Empty State

1. **Section Card (`FormSectionCard`):**
   - `bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 lg:p-6 shadow-sm space-y-4 sm:space-y-5`
   - Pembatas header seksi: `border-b border-slate-100 pb-3 sm:pb-4`
2. **Grid Form Adaptif:**
   - Grid 2 kolom (sub-form): `grid grid-cols-1 sm:grid-cols-2 gap-4`
   - Grid 3 kolom (baris tahun & status): `grid-cols-1 sm:grid-cols-3 gap-4`
   - Grid 4 kolom (field ringkas 4/8 item seperti Identitas & Academic IDs): `grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4`
   - Wajib menyertakan `min-w-0` pada setiap item grid agar konten panjang tidak melebarkan kolom ke samping.
3. **Sub-Form Panel Inline:**
   - `rounded-xl border border-sky-200 bg-sky-50/40 p-4 sm:p-5 space-y-4`
4. **Kartu Entri Daftar & Badge:**
   - Kartu item: `rounded-xl border border-slate-200 bg-slate-50/50 p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3`
   - Badge/Chip: `px-2.5 py-0.5 rounded-md text-xs font-semibold` (atau `font-bold` untuk badge kategori utama), tanpa `uppercase tracking-widest`.
5. **Empty State:**
   - Wadah: `rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center space-y-2`
   - Ikon: `w-8 h-8 text-slate-400 mx-auto`
   - Pesan utama: `text-sm font-semibold text-slate-700`
   - Keterangan pendukung: `text-xs text-slate-500 max-w-md mx-auto leading-relaxed`

---

## 7. Checklist Audit Komponen UI/UX

- [ ] Seluruh ukuran memakai utility Tailwind `rem` (tanpa `px`, tanpa `[...]`, tanpa `var(...)`, tanpa *object token*).
- [ ] Skala font hanya memakai 5 tingkat (`text-xl sm:text-2xl`, `text-lg`, `text-base`, `text-sm`, `text-xs`) dan tidak menyusut pada form di layar desktop.
- [ ] Dropdown dalam form memakai **`FormDropdown`** (`text-base`, `min-h-11`), sedangkan dropdown filter/toolbar/sidebar di luar form memakai **`CompactDropdown`** (`text-sm` seragam di trigger dan opsi).
- [ ] Seluruh tombol standar memakai **`StandardButton`** (`text-sm`, `min-h-11`, ikon `w-4 h-4` + teks eksplisit Proper Case, jarak antar tombol `gap-2`).
- [ ] Seluruh input/textarea memakai `text-base font-normal` (atau `surface="inset"` di sub-panel) dengan placeholder `placeholder:text-slate-400 placeholder:font-normal` mengikuti pola `e.g. ...` / `Select ...`.
- [ ] Header halaman dengan aksi `Save` / `Discard` tetap berada dalam satu baris (`flex-nowrap`) di semua viewport.
