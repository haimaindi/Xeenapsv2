# 📘 Panduan Restorasi Modul Xeenaps (recoveryGuide.md)
*Petunjuk Lengkap & Pemetaan File untuk Melanjutkan Restorasi Tampilan Modul dari Backup GitHub ke Arsitektur Modular Monolith (`AGENTS.md`).*

---

## 🌟 1. Status Pemulihan Saat Ini (Current State)

Saat ini seluruh pondasi dan modul utama telah **100% dipulihkan dan aktif secara normal**:
- ✅ **Dev Server:** Berjalan normal tanpa error kompilasi atau import gantung.
- ✅ **Tampilan Asli Xeenaps:**
  - `Dashboard` (`DashboardMain.tsx`): Menampilkan grafik 12 bulan, total koleksi, distribusi kategori/topik, dan target tracer dengan styling asli (`#004A74`, `#FED400`, `rounded-[2.5rem]`).
  - `Library` (`LibraryMain.tsx`): Menampilkan tabel data, filter cepat, batch deletion, pinning bookmark/favorite, dan form penambahan.
  - `Teaching` (`TeachingMain.tsx`): Menampilkan kalender sesi mengajar dan rincian kelas.
  - `Auth` (`LoginView.tsx`): Sistem login/token terhubung.
- ✅ **Design System Bersama (`@ui/components/common/`):**
  - `TableComponents.tsx` (`StandardTableContainer`, `StandardTableWrapper`, `StandardTh`, `StandardTr`, `StandardTd`, `StandardCheckbox`, `StandardItemCard`, `ElegantTooltip`)
  - `SearchComponents.tsx` (`SmartSearchBox` dengan rotator frasa pencarian)
  - `ButtonComponents.tsx` (`StandardPrimaryButton`, `StandardFilterButton`, `StandardQuickAccessBar`)
  - `LoadingComponents.tsx` (`TableSkeletonRows`, `CardGridSkeleton`, `GlobalAppLoader`)
- ✅ **Komponen Layout (`@ui/components/layout/`):**
  - `Sidebar.tsx` (Navigasi lengkap 17 modul dengan brand aset dan status aktif emas `#FED400`)
  - `Header.tsx` (Pencarian global, sinkronisasi data, avatar akademisi)
  - `LayoutWrapper.tsx`, `ReloadPrompt.tsx`, `VipAdModal.tsx`
- ✅ **Layanan Backend & Database (`src/logic/services/`):**
  - Semua service (`PresentationService`, `QuestionService`, `ResearchService`, `CVService`, `NoteService`, `TracerService`, `gasService`, dll) **UTUH 100% dan tetap aktif**.

---

## 🗺️ 2. Tabel Pemetaan File dari Backup GitHub

Ketika Anda ingin memasukkan file tampilan `.tsx` modul-modul lainnya dari repositori GitHub lama Anda, gunakan tabel referensi berikut untuk mengetahui **ke mana file tersebut harus diletakkan**:

| Modul | File Asli di Backup GitHub | Target Penempatan Baru (Sesuai `AGENTS.md`) | Service Backend yang Terhubung |
| :--- | :--- | :--- | :--- |
| **Presenter** | `AllPresentation.tsx` (atau `components/Presenter/...`) | `src/modules/presenter/AllPresentation.tsx` | `src/logic/services/PresentationService.ts` |
| **Question Bank**| `AllQuestion.tsx` (atau `components/QuestionBank/...`) | `src/modules/question-bank/AllQuestion.tsx` | `src/logic/services/QuestionService.ts` |
| **Research (Gap)**| `GapFinderModule.tsx` | `src/modules/research/GapFinderModule.tsx` | `src/logic/services/GapFinderService.ts` |
| **Literature** | `FindArticle.tsx`, `FindBook.tsx` | `src/modules/research/Literature/` | `src/logic/services/LiteratureService.ts` |
| **Literature Arch**| `ArchivedArticle.tsx`, `ArchivedBook.tsx` | `src/modules/research/Literature/` | `src/logic/services/LiteratureService.ts` |
| **Review Matrix** | `AllReview.tsx`, `ReviewDetail.tsx` | `src/modules/research/LiteratureReview/` | `src/logic/services/ReviewService.ts` |
| **Tracer Pipeline**| `TracerMain.tsx`, `TracerDetail.tsx` | `src/modules/research/Tracer/` | `src/logic/services/TracerService.ts` |
| **Notebook** | `NotebookMain.tsx` | `src/modules/notebook/NotebookMain.tsx` | `src/logic/services/NoteService.ts` |
| **Activities** | `ActivityMain.tsx` | `src/modules/activities/ActivityMain.tsx` | `src/logic/services/ActivityService.ts` |
| **CV Architect** | `CVMain.tsx` | `src/modules/cv/CVMain.tsx` | `src/logic/services/CVService.ts` |
| **Colleague** | `ColleagueMain.tsx` | `src/modules/colleague/ColleagueMain.tsx` | `src/logic/services/ColleagueService.ts` |
| **Sharbox** | `SharboxMain.tsx` | `src/modules/sharbox/SharboxMain.tsx` | `src/logic/services/gasService.ts` |
| **Tutorial** | `TutorialMain.tsx` | `src/modules/tutorial/TutorialMain.tsx` | `src/ui/styles/assets.ts` (`TUTORIAL_CSV`) |
| **Collaboration** | `CollaborationMain.tsx` | `src/modules/collaboration/CollaborationMain.tsx` | `src/logic/services/CollaborationService.ts` |
| **Profile** | `UserProfileView.tsx` | `src/modules/profile/UserProfileView.tsx` | `src/logic/services/ProfileService.ts` |
| **API Settings** | `ApiKeyManagerPage.tsx` | `src/modules/settings/ApiKeyManagerPage.tsx` | `src/logic/libs/supabaseClient.ts` |

---

## 🚀 3. Langkah Praktis Merestorasi Modul Baru

Ketika Anda ingin memasukkan kode dari GitHub untuk salah satu modul di atas:

### Langkah A: Salin Kode TSX dari GitHub
Buka file komponen terkait di repositori GitHub lama Anda dan salin kodenya.

### Langkah B: Periksa Baris Import
Pastikan import di bagian atas file disesuaikan dengan path alias proyek saat ini:
1. **Panggil Komponen UI:**
   - Gunakan `@ui/components/common/TableComponents` (untuk `StandardTableContainer`, `StandardTableWrapper`, dll)
   - Gunakan `@ui/components/common/SearchComponents` (untuk `SmartSearchBox`)
   - Gunakan `@ui/components/common/ButtonComponents` (untuk tombol dan filter)
2. **Panggil Service:**
   - Gunakan `@logic/services/<NamaService>` (misal `@logic/services/PresentationService`)
3. **Panggil Tipe Data:**
   - Gunakan `@logic/types`
4. **Panggil Aset Brand:**
   - Gunakan `@ui/styles/assets` (untuk `BRAND_ASSETS`)

### Langkah C: Timpa (*Overwrite*) File Placeholder
Buka file target yang ada di tabel pemetaan di atas (yang saat ini masih berisi kartu penampung `ModuleRestorationPlaceholder`), lalu timpa isinya dengan kode asli dari GitHub yang sudah disesuaikan import-nya.

### Langkah D: Verifikasi
Aplikasi akan langsung me-render tampilan modul tersebut secara otomatis melalui Vite HMR tanpa perlu me-restart server!

---

## 🔒 4. Prinsip Menjaga Tampilan Asli (Zero Aesthetic Regression)

1. **Gunakan Selalu Warna Asli Xeenaps:**
   - Primary: `#004A74` (Deep Sea Blue)
   - Secondary / Accent: `#FED400` (Vibrant Golden Yellow)
   - Background: `#FFFFFF`
2. **Pertahankan Micro-Typography:**
   - Label kategori dan sub-label: `text-[9px] font-black uppercase tracking-[0.4em]`
3. **Pertahankan Kelengkungan Khas:**
   - Kartu statistik dan modul: `rounded-[2.5rem]` atau `rounded-3xl`
4. **Gunakan Komponen Bersama (`@ui/components/common/`):**
   - Hindari membuat styling tabel dan search box baru dari nol. Selalu gunakan `StandardTableWrapper`, `SmartSearchBox`, dan `StandardItemCard` agar seluruh 17 modul memiliki konsistensi visual yang serasi.
