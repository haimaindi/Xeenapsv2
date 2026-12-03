# Interactive Guided Tour & Onboarding Architecture (`OnboardingGuide`)
*Panduan standar implementasi Onboarding / Guided Tour modular per-menu beserta Sandbox Animated Demo di seluruh aplikasi Xeenaps, mengacu pada Modul `Profile` sebagai acuan resmi.*

---

## 1. Tujuan & Filosofi Desain

Sistem Onboarding Xeenaps menganut pendekatan **Modular Game-Style Interactive Walkthrough** dengan 4 prinsip utama:

1. **Modular per Menu/Fitur:** Pengguna tidak dibebani tutorial raksasa sekaligus saat pertama kali masuk aplikasi. Setiap modul memiliki tur mandiri yang hanya muncul relevan pada halaman modul tersebut.
2. **Iterative & On-Demand Replay:** Pengguna yang lupa cara kerja suatu fitur dapat memutar ulang tur kapan saja melalui tombol ikon **`?`** ber-border `border-2 border-primary` tepat di sebelah judul utama (*heading*) modul.
3. **Sandbox Animated Demo (Zero Side-Effects):** Alih-alih hanya menampilkan teks pasif, tur mendemonstrasikan langsung pengisian field, simulasi upload, kemunculan tombol kontekstual (`Discard`/`Save`), serta pembukaan form inline/modal menggunakan **data dummy beranimasi**, tanpa menyentuh, mengubah, atau menyimpan ke data/database asli pengguna.
4. **Native-Responsive Across All Viewports:** Tampilan spotlight, ring highlight, dan kartu panduan beradaptasi otomatis di **Compact Mobile**, **Short-Height Landscape**, **Tablet**, dan **Desktop** sesuai standar `RESPONSIVEUI` dan `DesktopMobileRule.md`.

---

## 2. Arsitektur Layer & Lokasi File

### A. Core Engine (Shared Global — JANGAN Duplikasi per Modul)
Seluruh infrastruktur inti sudah tersedia dan tidak perlu dibuat ulang saat menambah tur modul baru:

| Komponen / File | Tanggung Jawab |
| :--- | :--- |
| `src/logic/types/tour.ts` | Definisi kontrak TypeScript: `TourPlacement`, `TourStep`, `ModuleTourDefinition`, `TourPersistenceState`, `TourPromptMode`, `TourPromptState`. |
| `src/logic/constants/tourRegistry.ts` | Registry pusat (`MODULE_TOURS`), helper `getModuleTourById()`, dan `getAllRegisteredTours()`. |
| `src/logic/context/GuidedTourContext.tsx` | State machine tur, proteksi route-change auto-close, auto-blur input aktif, pengecekan modal penghalang (`VipAdModal`/SweetAlert2), dan persistensi `localStorage` (`xeenaps_guided_tours_v1`). |
| `src/ui/components/common/TourTriggerButton.tsx` | Tombol ikon **`?`** bulat dengan border `border-2 border-primary` dan area sentuh minimum `min-h-11 min-w-11` (`2.75rem`). |
| `src/ui/components/common/TourPromptModal.tsx` | Dialog portal pembuka tur dengan 2 mode: `'onboarding'` (kunjungan pertama + checkbox *"Don't show this prompt automatically again"*) dan `'replay'` (konfirmasi ulang saat klik ikon `?`). |
| `src/ui/components/common/GuidedTourOverlay.tsx` | Overlay spotlight SVG cutout, animated pulse ring, keyboard navigation (`ArrowLeft`, `ArrowRight`, `Escape`), serta Dual Layout Engine (Docked Sheet vs Floating Smart Popover). |
| `src/ui/styles/global.css` | Layer `z-index` tur (`.xeenaps-tour-backdrop: 10000`, `.xeenaps-tour-popover: 10001`, `.xeenaps-tour-prompt: 10002`), `.xeenaps-tour-target` (`scroll-margin: 5.5rem`), `.xeenaps-tour-ring`, dan dukungan `prefers-reduced-motion`. |
| `App.tsx` | Memasang `<GuidedTourProvider>`, `<GuidedTourOverlay />`, dan `<TourPromptModal />` di dalam `<Router>`. |

### B. Module Layer (Wajib Dibuat per Modul Baru)
Setiap modul di `src/modules/<nama-modul>/` hanya perlu menambahkan:
1. `<namaModul>Tour.ts` — Definisi langkah tur (`ModuleTourDefinition`).
2. `use<NamaModul>TourDemo.ts` — Hook state machine animasi dummy terisolasi per `step.id`.
3. Wiring ringan di `<NamaModul>View.tsx` (dan sub-komponen section/modal jika ada form bersarang):
   - `<TourTriggerButton tourId="<tourId>" />` di sebelah `<h2>` heading utama.
   - `requestTourPrompt('<tourId>', 'onboarding')` sekali setelah loading data awal selesai.
   - Atribut `data-tour="<target-id>"` + class `xeenaps-tour-target`.
   - Binding state tampilan (`view*`) dan guard event handler agar data real aman.

---

## 3. Aturan Ketat Styling, Aksesibilitas & Anti-Konflik

Saat mengimplementasikan onboarding pada modul baru, patuhi seluruh batasan berikut:

1. **Satuan & Tailwind:**
   - **DILARANG** memakai unit `px` pada CSS maupun inline style baru. Gunakan **`rem`** dan kelas utilitas Tailwind murni.
   - **DILARANG** memakai Tailwind arbitrary values (`[...]`), `var(--...)`, atau object style token di komponen UI.
2. **Bahasa UI (Copywriting):**
   - Semua teks tur, prompt konfirmasi, dan label tombol ditulis langsung (*hardcoded*) dalam **Bahasa Inggris yang natural, jelas, dan proper** (jangan menggunakan sistem `locales/`).
   - Jelaskan bukan hanya *nama tombol/field*, tetapi *perilaku sistemnya* (misalnya: kapan `Save` muncul, bagaimana auto-compute bekerja, atau bagaimana integrasinya ke modul lain seperti CV Generator / Library).
3. **Wrapper `data-tour` yang Aman:**
   - Komponen wrapper custom seperti `FormField` dan `FormSectionCard` tidak meneruskan props DOM standar. Selalu bungkus dengan `<div data-tour="..." className="xeenaps-tour-target">` (tambahkan `min-w-0` jika berada di dalam CSS Grid/Flex).
   - Komponen `StandardButton` meneruskan props standar, namun penandaan `data-tour` lebih disarankan pada kontainer tombol/section agar ukuran spotlight proporsional.
4. **Larangan Mengubah UI/Redaksi Eksisting:**
   - Penambahan fitur tur **tidak boleh** mengubah copywriting asli, ikon, alur bisnis, maupun tata letak existing modul ketika tur sedang tidak aktif (`tourDemo.isActive === false`).

---

## 4. Skema Sandbox Animated Demo (`use<Module>TourDemo`)

Pola ini terbukti pada modul `Profile` dan wajib diikuti untuk modul lain yang memiliki form, upload, modal, atau CRUD list:

### 4.1. Prinsip Isolasi State (`view*` Pattern)
Di dalam komponen view modul, pisahkan secara tegas antara **state asli** (`profile`, `items`, `isDirty`, `isSaving`) dan **state tampilan** (`view*`):

```tsx
const tourDemo = useProfileTourDemo();

const viewProfile = tourDemo.isActive ? tourDemo.profile : profile;
const viewIsDirty = tourDemo.isActive ? tourDemo.isDirty : isDirty;
const viewIsSaving = tourDemo.isActive ? tourDemo.isSaving : isSaving;
```

Aturan wajib:
- JSX hanya membaca variabel `view*`.
- Nilai turunan (*derived values*) seperti `computedAge` atau counter ringkasan harus dihitung dari `view*`, bukan dari state asli.
- Variabel guard navigasi global (seperti `window.xeenapsIsDirty` atau prompt *Unsaved Changes*) **HARUS tetap terikat ke state asli**, bukan `viewIsDirty`, agar menutup/melewati tur tidak pernah memunculkan konfirmasi batal simpan palsu.

### 4.2. Guard Event Handler Saat Demo Aktif
Semua aksi mutasi asli wajib memblokir eksekusi ketika `tourDemo.isActive === true`:

```tsx
onClick={() => {
  if (tourDemo.isActive) return;
  void handleRealSave();
}}
onChange={(e) => {
  if (!tourDemo.isActive) updateField('fullName', e.target.value);
}}
```

### 4.3. Cancellation Safety pada Animasi (`runIdRef`)
Pengguna dapat menekan `Next`, `Back`, `Skip`, atau `Escape` kapan saja di tengah animasi ketik (*typewriter*) atau delay tombol. Oleh karena itu, hook `use<Module>TourDemo` wajib menggunakan token pembatalan `runIdRef`:

```ts
const runIdRef = useRef<number>(0);

useEffect(() => {
  const runId = ++runIdRef.current;
  const isCancelled = () => runIdRef.current !== runId;

  const pause = (ms: number) =>
    new Promise<boolean>((resolve) => {
      window.setTimeout(() => resolve(!isCancelled()), ms);
    });

  const animateText = async (
    text: string,
    onChunk: (partial: string) => void,
    totalMs: number
  ): Promise<boolean> => {
    const steps = Math.min(Math.max(text.length, 1), 16);
    const stepDelay = Math.max(18, Math.round(totalMs / steps));
    for (let i = 1; i <= steps; i += 1) {
      if (isCancelled()) return false;
      const end = Math.ceil((i / steps) * text.length);
      onChunk(text.slice(0, end));
      const ok = await pause(stepDelay);
      if (!ok) return false;
    }
    return true;
  };

  // Reset total saat tur selesai/ditutup
  if (!isActive || !activeStepId) {
    resetDemoState();
    return;
  }

  void runStepAnimation();

  return () => {
    runIdRef.current += 1;
  };
}, [isActive, activeStepId]);
```

### 4.4. Koreografi State Setiap Langkah
Agar pengguna bisa melompat maju (`Next`) maupun mundur (`Back`) secara konsisten tanpa bergantung pada langkah sebelumnya:
- **Setiap `activeStepId` wajib menginisialisasi baseline state demonya sendiri** di awal blok `if (activeStepId === '...')` (misal: di step 4, field step 2 & 3 langsung dalam kondisi terisi, baru field step 4 dianimasikan).
- Simulasi klik tombol menggunakan 3 fase visual:
  1. **Highlight Tombol:** `setHighlightBtn(true)` (~380–450ms) dengan styling `ring-4 ring-secondary scale-95 transition-transform`.
  2. **Loading State:** `setHighlightBtn(false); setDemoSaving(true);` (~650–750ms) sehingga label tombol berubah (mis. `Saving...` atau `Uploading...` + spinner).
  3. **Commit Dummy & Feedback:** `setDemoSaving(false)`, tampilkan hasil dummy (preview foto / kartu list baru / sembunyikan `Save`/`Discard`), dan tampilkan toast informasi non-destruktif:
     `showXeenapsToast('info', 'Demo preview: <Action> simulated (real data untouched).')`

### 4.5. Aset Dummy Offline-Safe
Jangan pernah memuat gambar atau file dari URL internet eksternal di dalam simulasi demo. Gunakan **Data URI SVG inline** (contoh: `DEMO_AVATAR_DATA_URL` di `useProfileTourDemo.ts`) atau data JSON lokal statis agar animasi instan dan zero network failure.

### 4.6. Sub-Komponen Bersarang (Inline Form / List Section)
Untuk sub-komponen seperti `EducationHistorySection` atau `CareerHistorySection`:
- Ekspor interface state demo khusus, misalnya `EducationTourDemoState`:
  ```ts
  export interface SectionTourDemoState {
    isActive: boolean;
    entries: EntryType[];
    editingEntry: EntryType | null;
    isSaving?: boolean;
    highlightAddButton?: boolean;
    highlightSaveButton?: boolean;
  }
  ```
- Saat `tourDemo?.isActive` bernilai `true`, sub-komponen menggunakan `tourDemo.entries`, `tourDemo.editingEntry`, dan `tourDemo.isSaving`, serta memblokir fungsi `handleOpenAdd`, `handleOpenEdit`, `handleSaveEntry`, dan `handleDeleteEntry` asli.
- Dengan cara ini, animasi tour dapat **membuka form `Add ...` secara otomatis**, mengisi field satu per satu, menyorot tombol **Save**, menampilkan status `Saving...`, lalu menutup form dan menampilkan card dummy hasil simpan di dalam daftar!

---

## 5. Perilaku Responsif Overlay di Semua Layar (`GuidedTourOverlay`)

Core engine `GuidedTourOverlay` sudah menangani adaptasi lintas ukuran layar secara otomatis berdasarkan ukuran `visualViewport` dalam satuan `rem`:

| Kelas Viewport | Ambang Batas (`rem`) | Mode Tampilan Kartu Tur | Mekanisme Penempatan & Scroll |
| :--- | :--- | :--- | :--- |
| **Compact Mobile** | `width < 37.5rem` | **Docked Sheet** (`max-w-lg`) | Menempel di `bottom-0` untuk target di separuh atas atau target tinggi (`spot.y < 0.28 * vh && spot.h > 0.52 * vh`); berpindah ke `top-0` bila target berada di separuh bawah. |
| **Short-Height Landscape** | `height < 30rem` | **Docked Sheet** (`max-w-lg`) | Otomatis beralih ke Docked Sheet agar floating popover tidak pernah terpotong oleh keyboard atau tinggi layar ponsel landscape. |
| **Medium / Tablet** | `37.5rem <= width < 52.5rem` | **Floating Smart Popover** | Mencoba `preferred -> bottom -> top -> right -> left`, menjaga jarak aman `4.5rem` dari sticky header atas, dan fallback ke `center` jika target menutupi hampir seluruh layar. |
| **Expanded & Large Desktop** | `width >= 52.5rem` | **Floating Smart Popover** | Kartu lebar adaptif (`18rem – 24rem`), mengikuti posisi target real-time melalui `ResizeObserver` saat inline form demo terbuka atau menyusut. |

**Aturan Scroll Target:**
- Jika tinggi target `> 45%` tinggi viewport (`rect.height > window.innerHeight * 0.45`), `GuidedTourOverlay` melakukan `scrollIntoView({ block: 'start' })` sehingga bagian atas section/form tetap terlihat penuh di bawah header berkat `.xeenaps-tour-target { scroll-margin-top: 5.5rem; scroll-margin-bottom: 5.5rem; }`.

---

## 6. Checklist Implementasi untuk Modul Baru

Ikuti 7 langkah ini setiap kali menambahkan Onboarding Guide pada modul baru:

### Langkah 1: Rancang Alur Langkah (`<module>Tour.ts`)
- Mulai dengan langkah `welcome` ber-placement `'center'` yang menjelaskan fungsi utama modul dan menegaskan bahwa data pengguna aman selama simulasi demo.
- Urutkan langkah secara logis mengikuti alur kerja user (*top-to-bottom* atau *primary-action-first*), idealnya **5–8 langkah** (estimasi `1–2 min`).
- Pastikan semua ID unik dan konsisten dengan `tourId`, misalnya `library-welcome`, `library-search`, `library-upload`, dll.

### Langkah 2: Buat Hook Animasi Dummy (`use<Module>TourDemo.ts`)
- Definisikan payload dummy realistis dan aset inline SVG bila melibatkan gambar/dokumen.
- Implementasikan animasi ketik, toggle state filter/dropdown, pembukaan modal/inline form, highlight tombol aksi, dan toast preview tanpa panggilan API.
- Pastikan cleanup menaikkan `runIdRef.current += 1` dan mereset state demo saat tur ditutup.

### Langkah 3: Daftarkan ke Registry Pusat
Tambahkan definisi modul ke `src/logic/constants/tourRegistry.ts`:
```ts
import { LIBRARY_MODULE_TOUR } from '@modules/library/libraryTour';

const MODULE_TOURS: Record<string, ModuleTourDefinition> = {
  [PROFILE_MODULE_TOUR.tourId]: PROFILE_MODULE_TOUR,
  [LIBRARY_MODULE_TOUR.tourId]: LIBRARY_MODULE_TOUR,
};
```

### Langkah 4: Pasang Tombol Replay `?` di Heading Modul
Di samping `<h2>` judul halaman utama modul:
```tsx
<div className="flex items-center gap-1 min-w-0">
  <h2 className="text-xl sm:text-2xl font-extrabold text-primary tracking-tight truncate min-w-0">
    Module Title
  </h2>
  <TourTriggerButton tourId="<tourId>" />
</div>
```

### Langkah 5: Pasang Auto-Prompt Kunjungan Pertama
Gunakan `useRef` agar prompt hanya diajukan sekali setelah data awal modul selesai dimuat (`!isLoading`):
```tsx
const { requestTourPrompt } = useGuidedTour();
const hasRequestedTourRef = useRef(false);

useEffect(() => {
  if (!isLoading && !hasRequestedTourRef.current) {
    hasRequestedTourRef.current = true;
    const timer = window.setTimeout(() => {
      requestTourPrompt('<tourId>', 'onboarding');
    }, 450);
    return () => window.clearTimeout(timer);
  }
}, [isLoading, requestTourPrompt]);
```

### Langkah 6: Pasang `data-tour` & Hubungkan `tourDemo`
- Tambahkan `data-tour="..."` dan class `xeenaps-tour-target` pada setiap elemen/section target.
- Ganti pembacaan UI dengan variabel `view*` dari `use<Module>TourDemo()`.
- Tambahkan guard `if (tourDemo.isActive) return;` pada handler tulis/hapus/upload/navigasi asli.
- Berikan prop `tourDemo` ke sub-komponen yang memiliki form/list tersendiri.

### Langkah 7: Verifikasi Wajib
1. Jalankan `compile_applet` dan `lint_applet` bersamaan untuk memastikan tidak ada error TypeScript maupun bundling.
2. Pastikan tidak ada unit `px`, Tailwind arbitrary `[...]`, atau `var(--...)` pada file yang dibuat/diedit.
3. Uji alur:
   - Kunjungan pertama (belum ada di `localStorage`) memunculkan prompt **Start Tutorial** + opsi *"Don't show this prompt automatically again"*.
   - Klik tombol **`?`** di samping heading selalu membuka modal konfirmasi **Replay Interactive Guide**.
   - Klik `Next`, `Back`, `Skip`, `Finish`, serta tombol keyboard `ArrowRight`, `ArrowLeft`, `Escape` meninggalkan state asli 100% utuh dan bersih.

---

## 7. Peta Pengembangan Modul Xeenaps Selanjutnya

Gunakan `tourId` standar berikut saat mengeksekusi fase onboarding pada modul-modul berikutnya (dan integrasikan daftar dari `getAllRegisteredTours()` ke halaman `TutorialMain.tsx` bila diperlukan sebagai pusat panduan):

| `tourId` | Modul / Route | Fokus Simulasi Dummy yang Disarankan |
| :--- | :--- | :--- |
| `profile` *(Done)* | User Profile (`/profile`) | Upload foto dummy, ketik semua field identitas + auto-age + ID akademik, demo `Discard`/`Save`, buka & simpan dummy `Education` dan `Career`. |
| `library` | Library Collection (`/`) | Pencarian cepat, filter kategori/tag, demo tambah koleksi / buka detail preview item dummy. |
| `research` | Literature Review (`/research`) | Pembuatan project review dummy, tambah sitasi/matriks ekstraksi AI, dan simulasi ekspor ringkasan. |
| `cv-generator` | CV Generator (`/cv-generator`) | Sinkronisasi data dari Profile, pilih template/section, toggle item Education/Career/Publication dummy, dan preview cetak. |
| `brainstorming` | Brainstorming (`/brainstorming`) | Input topik riset dummy, simulasi generasi ide terstruktur, dan simpan ke catatan. |
| `question-bank` | Question Bank (`/questions`) | Pembuatan folder soal, filter tingkat kesulitan, dan demo generasi/edit pertanyaan dummy. |
| `presentation` | Presentation (`/presentations`) | Pilih sumber literatur dummy dan simulasi penyusunan kerangka slide. |
| `notes` | Notes & Teaching (`/notes`, `/teaching`) | Demo buat catatan cepat, tautkan referensi, dan ubah status item ajar. |
| `consultation` | Consultations (`/consultations`) | Simulasi pencatatan sesi bimbingan/riset dan tindak lanjut (*action items*). |
| `tracer` | Research Tracer (`/tracer`) | Simulasi pelacakan milestone riset, log aktivitas, dan progres node. |
