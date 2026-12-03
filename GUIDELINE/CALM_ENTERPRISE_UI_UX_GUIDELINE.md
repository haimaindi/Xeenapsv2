# Panduan Sistem Desain & Standar UI/UX Profesional (Calm Enterprise Minimalism)

Dokumen ini menjadi acuan standar desain antarmuka (*Design System & UI/UX Standard*) bagi seluruh halaman, formulir, dialog, dan komponen baru maupun pembaruan komponen di Xeenaps PKM. Prinsip ini diadopsi dari standar produk produktivitas riset dan bisnis modern (seperti **Mendeley**, **Linear**, dan **Stripe Dashboard**).

> **Dokumen Terkait (Wajib Dipatuhi Bersama):**
> - `GUIDELINE/UI_BUTTON_AND_UPLOAD_LABELING_GUIDELINE.md` — Aturan fungsional label tombol eksplisit, kata `"Upload"`, posisi tombol pasca-upload anti-overlap, dan *spin loader* pra-pop-up.
> - `GUIDANCE/DesktopMobileRule.md` — Arsitektur responsif *Desktop-First*, *Native-Feel Mobile*, dan aturan anti-zoom iOS Safari.

---

## 1. Filosofi Gaya Desain (*Design Paradigm*)

1. **Calm Enterprise Minimalism**
   - Antarmuka harus terasa tenang, serius, bersih, dan fokus pada pekerjaan pengguna (*task-focused*), tanpa ornamen visual yang berisik atau terasa terlalu bermain-main (*non-bubbly*, *non-flashy*).
   - Hindari penggunaan animasi memantul (*bounce*), efek pembesaran agresif (`hover:scale-105`), sudut terlalu bulat untuk kontainer besar (`rounded-[2.5rem]`), atau warna kuning mencolok sebagai warna teks tombol utama harian.

2. **Hybrid Compact & Proportional Whitespace**
   - Hindari tata letak formulir satu kolom panjang yang melelahkan saat di-*scroll*.
   - Kelompokkan field yang saling berkaitan ke dalam grid multi-kolom adaptif (misalnya 4 kolom klasifikasi, grid 12 kolom untuk *Title + Author(s)*, panel terkelompok halus `bg-slate-50/50` untuk publikasi, grid 5 kolom *Identifiers*, dan grid 2 kolom berdampingan untuk *Abstract + Extracted Text*).
   - Jaga jarak napas yang proporsional antar elemen (`space-y-4`, `gap-3.5`, padding kartu `p-4 md:p-6`), tanpa ruang kosong berlebih maupun tampilan yang sesak.

3. **Zero Non-Essential Subheadings (Low Cognitive Load)**
   - Jangan menambahkan subjudul penjelas di bawah judul header halaman, judul modal, atau seksi form apabila konteksnya sudah jelas dari label utama.
   - Kurangi teks dekoratif agar perhatian pengguna langsung tertuju pada data dan aksi inti.

---

## 2. Tipografi & Aturan Penulisan (*Typography & Casing*)

1. **Standar Proper Case**
   - Gunakan **Proper Case / Title Case** secara konsisten untuk judul halaman, label field, tombol, judul modal, dan pesan notifikasi (contoh: `Add Collection`, `Upload File`, `Analyze File`, `Source Warning`, `Proceed`, `Cancel`).
   - **Dilarang** menggunakan `ALL CAPS` + `font-black` + `tracking-widest` pada label, tombol, header tabel, atau judul modal operasional.
   - Huruf kapital penuh **hanya** digunakan untuk akronim atau istilah teknis sejati: `DOI`, `ISBN`, `ISSN`, `PMID`, `URL`, `PDF`, `AI`, `FILE`, `LINK`.

2. **Skala Bobot & Ukuran Font (Berbasis `rem`)**
   - **Judul Halaman (`FormStickyHeader`)**: `text-lg font-extrabold text-primary tracking-tight`.
   - **Label Field (`FormField`)**: `text-xs font-semibold text-primary`.
   - **Input & Dropdown Control**: `text-base md:text-sm font-medium` (wajib minimal `1rem` / `text-base` di mobile agar iOS Safari tidak melakukan *auto-zoom*, sesuai `DesktopMobileRule.md`).
   - **Teks Teknis / Identifier / Tahun**: `font-mono` (`DOI`, `ISBN`, `ISSN`, `PMID`, `arXiv ID`, `Year`, `Date`, `Extracted Text`).
   - **Redaksi Bahasa Inggris Langsung**: Seluruh copy UI (label, placeholder, modal, toast) ditulis dalam bahasa Inggris yang ringkas dan profesional langsung di JSX/TSX tanpa sistem `locales/`.

---

## 3. Sistem Warna & Permukaan (*Color & Surface Hierarchy*)

Gunakan palet tema Tailwind (`primary`, `secondary`, `slate`, `sky`, `emerald`, `rose`, `amber`) tanpa nilai hex hardcoded di komponen baru:

| Peran Visual | Kelas Standar Tailwind | Penggunaan |
| :--- | :--- | :--- |
| **Aksi Primer & Brand** | `bg-primary text-white hover:bg-primary-dark` | Tombol submit utama (`Register Item`, `Save Changes`), toggle aktif (`FILE`/`LINK`), tombol konfirmasi dialog, **Toast Sukses**. |
| **Permukaan & Panel** | `bg-white`, `bg-slate-50/80`, `bg-slate-50/50` | Kartu form utama, latar default input/dropdown, panel pengelompokan field sekunder. |
| **Border & Pemisah** | `border-slate-200`, `border-slate-100` | Garis tepi input, kontainer form, modal, dan pemisah header/footer. |
| **Aksi Sekunder / Netral** | `bg-slate-100 text-slate-600 hover:bg-slate-200` / `bg-white border border-slate-200 text-primary` | Tombol `Cancel`, `Back`, `Re-upload File`, dan pilihan sekunder. |
| **Aksi Analisis Cerdas (AI)** | `bg-emerald-600 hover:bg-emerald-700 text-white` | Tombol pemicu analisis otomatis (`Analyze`, `Analyze File`). |
| **Error, Bahaya & Validasi Wajib** | `bg-rose-600 hover:bg-rose-700 text-white` / `border-rose-300 text-rose-600` | Tombol hapus permanen, indikator field wajib yang masih kosong, **Toast Gagal/Error**. |
| **Aksen Brand Khusus** | `secondary` (`#FED400`) | Hanya digunakan untuk aksen brand mikro/terbatas; **jangan** dipakai sebagai warna teks tombol operasional harian atau badge berlebihan. |

---

## 4. Standar Komponen Inti (*Core UI Component Standards*)

### A. Header Formulir (`FormStickyHeader`)
- Tombol kembali menggunakan ikon chevron kiri (`ChevronLeftIcon`) + teks eksplisit **`Back`** (rata kiri berdampingan dengan judul halaman).
- Judul halaman rata kiri (`Add Collection`, `Update Collection`) tanpa subheading dekoratif.
- Elemen pengalih mode (*mode switch* seperti `FILE` / `LINK`) ditempatkan di sisi kanan header dengan container `bg-slate-100 p-1 rounded-xl`.

### B. Area Unggah Berkas (*File Attachment Dropzone*)
- Seluruh kondisi di dalam kotak *dropzone* (**belum ada file**, **file terpilih**, **spin loader `Uploading & Preparing File...`**, serta **spin loader & progress bar `Processing Content...`**) **wajib rata tengah (`items-center justify-center text-center`)** agar seimbang secara visual.
- Wajib mendukung interaksi klik **dan** *drag-and-drop* (`onDragEnter`, `onDragOver`, `onDragLeave`, `onDrop`) dengan sorotan visual halus (`bg-sky-50 border-primary ring-2 ring-primary/20`).
- Nama file terpilih dibungkus rapi (`break-words`) agar nama file panjang tetap terbaca utuh.
- Tombol aksi pasca-upload (`Re-upload File`, `Remove File`, `Analyze File`) selalu berada tepat di baris bawah *dropzone* (dilarang menumpuk di dalam *dropzone*).

### C. Standar 4 Mode Dropdown (`FormDropdown`)
Seluruh dropdown di aplikasi menggunakan komponen `FormDropdown` kustom yang seragam (menghindari `<select>` / `<datalist>` bawaan browser yang tidak konsisten) dengan 4 kombinasi mode:

1. **Fixed Single** (`allowCustom={false}`, `isMulti={false}` — contoh: `Type`, `Category`):
   - Trigger seragam dengan input (`px-3.5 py-2.5 bg-slate-50/80 border border-slate-200 rounded-xl`).
   - Menu *popover* (`rounded-xl shadow-lg border-slate-200`), otomatis membuka ke atas jika ruang bawah layar sempit.
   - Mendukung navigasi `ArrowUp` / `ArrowDown` / `Home` / `End` / `Enter` / `Esc` serta **pencarian ketik langsung (*typeahead jump*)** saat tombol fokus untuk langsung melompat ke opsi sesuai karakter yang diketik.
2. **Fixed Multi** (`allowCustom={false}`, `isMulti={true}`):
   - Mendukung navigasi keyboard & *typeahead jump* seperti *Fixed Single*, menandai opsi terpilih dengan ikon centang (`CheckIcon`), mencegah duplikasi, dan merender *chip* pilihan terpilih di bawah kontrol dengan tombol hapus (`×`).
3. **Custom Single** (`allowCustom={true}`, `isMulti={false}` — contoh: `Topic`, `Sub Topic`, `Publisher`, `Journal`):
   - Berupa *combobox* dengan area ketik langsung terintegrasi di dalam kontrol + tombol chevron di sisi kanan.
   - Memfilter opsi dari database secara *real-time* (prioritas awalan kata, lalu kecocokan substring), mendukung navigasi `ArrowUp` / `ArrowDown`, dan menampilkan opsi `+ Use "..."` jika nilai belum ada di database.
4. **Custom Multi** (`allowCustom={true}`, `isMulti={true}` — contoh: `Author(s)`, `Keyword(s)`, `Label(s)`):
   - Area ketik *inline* terintegrasi di dalam kontrol untuk memfilter opsi database sekaligus menambah entri baru dengan menekan `Enter` atau mengklik `+ Add "..."`.
   - Saat mengetik nilai baru, opsi tidak dipaksa auto-sorot agar penekanan `Enter` menginput nilai ketikan pengguna kecuali pengguna menavigasi daftar dengan `ArrowDown`/`ArrowUp`.

### D. Auto-Wrap Title & Resizable Text Editors
- **Judul Panjang (`FormAutoTextarea`)**: Kolom `Title` menggunakan *auto-resizing textarea* (tinggi dinamis berbasis `rem` saat mount, perubahan nilai, dan resize layar) agar judul panjang membungkus otomatis ke bawah tanpa terpotong horizontal dan tetap seimbang dengan daftar *chip* di kolom sebelahnya.
- **Editor Sejajar (`LibraryAbstractEditor` & `Extracted Text`)**: Ketika dua area teks panjang diletakkan berdampingan, keduanya wajib memiliki tinggi default seragam (`h-48`) dan sama-sama menyediakan **vertical resize handle (`resize-y`)** di pojok kanan bawah (`overflow-hidden` pada kontainer pembungkus dengan area isi `flex-1 min-h-0 overflow-y-auto`), menggunakan `transition-colors` (bukan `transition-all`) agar proses tarik terasa mulus.

### E. Standar Modal, Dialog (`SweetAlert2`), & Toast Notification
1. **Modal & Dialog (`XEENAPS_SWAL_CONFIG` & Custom Modals)**:
   - Gunakan animasi tenang (*fade + subtle translate/scale* `0.16s` via `.xeenaps-swal-show` / `.xeenaps-swal-hide`), tanpa efek pantulan bawaan library.
   - Backdrop gelap transparan halus (`rgba(15, 23, 42, 0.4)` + `backdrop-filter: blur(0.25rem)`), kartu `rounded-2xl border border-slate-200 shadow-xl p-6 bg-white`.
   - Judul menggunakan **Proper Case** (`text-primary font-bold text-base tracking-tight`), tanpa garis bawah tebal, tombol `rounded-xl px-5 py-2.5 font-bold text-xs`, dan opsi konfirmasi destruktif menggunakan `bg-rose-600 text-white`.
   - Untuk pemilihan sederhana (seperti memilih AI Provider: `Gemini`, `Groq`, `Open Router`), tampilkan modal minimalis tanpa subheading berlebih.

2. **Toast Notification (`showXeenapsToast`)**:
   - Tampil ringkas di sudut kanan atas (`top-4 right-4`, lebar maksimal `max-w-sm`, responsif penuh di mobile), di atas seluruh header/overlay (`.xeenaps-toast-stack`), tanpa merusak layout grid atau melebihi tinggi kontennya.
   - Tipografi bersih `text-xs font-medium leading-snug` dengan ikon ringkas `w-4 h-4` sejajar vertikal dan tombol tutup halus.
   - **Aturan Warna Wajib Toast**:
     - **`success` (Berhasil)**: Latar belakang warna primer (`bg-primary border-primary-dark text-white`) dengan ikon putih bersih.
     - **`error` (Gagal)**: Latar belakang warna merah (`bg-rose-600 border-rose-700 text-white`) dengan ikon putih bersih.
     - **`warning`**: Latar belakang putih bersih (`bg-white border-amber-300 text-slate-800`) dengan ikon `text-amber-500`.
     - **`info` / `question`**: Latar belakang putih bersih (`bg-white border-slate-200 text-slate-800`) dengan ikon `text-primary`.

3. **Explicit Button Text Labels (Redaksi Tombol Wajib)**:
   - Every interactive button must include a clear text label (redaction) alongside or instead of icons to ensure maximum clarity, accessibility, and zero ambiguity (*no mystery meat navigation*).

---

## 5. Kepatuhan Teknis & Batasan Implementasi

1. **Tailwind CSS v3.3.5 Utility Murni (`rem`)**:
   - Seluruh ukuran, jarak, padding, margin, dan radius harus memakai kelas utilitas standar Tailwind berbasis `rem` (`px-3.5`, `py-2.5`, `h-48`, `max-h-56`, `max-w-sm`, `rounded-xl`, `rounded-2xl`).
   - **Dilarang** memakai satuan `px`, *arbitrary values* (`[...]`, `var(...)`), atau *object token* baru di dalam komponen UI.
   - Pastikan hanya memakai kelas yang valid pada **Tailwind CSS v3.3.5** (hindari utilitas khusus v3.4+ seperti `min-h-36` atau `min-w-60` yang tidak ter-generate pada v3.3).
2. **Modularitas & DRY (`AGENTS.md`)**:
   - Pola UI lintas fitur diletakkan di `src/ui/components/common/` (`FormComponents.tsx`, `FormDropdown.tsx`, `FormAutoTextarea.tsx`) atau `src/logic/utils/` (`swalUtils.ts`, `confirmUtils.ts`, `toastUtils.ts`), sedangkan subkomponen khusus modul diletakkan di `src/modules/<fitur>/components/` (seperti `LibraryAbstractEditor.tsx`).
3. **Catatan Sinkronisasi Bertahap**:
   - Komponen global lama yang masih menggunakan gaya lama (`text-[10px] font-black uppercase tracking-widest`, `bg-[#004A74] text-[#FED400]`, atau `rounded-3xl`) harus diselaraskan ke panduan ini secara bertahap hanya ketika modul terkait dijadwalkan untuk pembaruan agar tidak mengganggu fitur lain yang sudah berjalan stabil.
