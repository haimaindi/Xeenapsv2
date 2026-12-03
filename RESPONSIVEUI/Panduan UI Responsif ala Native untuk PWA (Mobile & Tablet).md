# Panduan UI Responsif ala Native untuk PWA (Mobile & Tablet)

*Dokumen guidance untuk dipakai sebagai acuan di Google AI Studio. Semua ukuran memakai satuan relatif (rem/em/%/cqi/dvh), tanpa px. Asumsi: 1rem = 16px pada pengaturan default browser, jadi angka px di dalam kurung hanya untuk membantu membayangkan.*

---

## 0. Diagnosis: kenapa UI web terasa "bukan native"

Keluhan "elemen kebesaran / tidak proporsional" hampir selalu berasal dari satu atau lebih sebab berikut:

1. **Semua elemen diskalakan proporsional mengikuti lebar layar** (mis. root font-size pakai vw, atau komponen pakai vw/% untuk tinggi dan padding). Di tablet, tombol, teks, dan ikon ikut membesar, padahal jari pengguna tidak ikut membesar.
2. **Komponen didesain ala website desktop**: padding terlalu besar, heading terlalu besar, card terlalu tinggi, jarak antar elemen longgar.
3. **Tidak ada sistem ukuran (token)**. Setiap komponen punya ukuran sendiri-sendiri, sehingga tidak konsisten.
4. **Tablet hanya "mobile yang di-zoom"**. Padahal di native, tablet mendapat *layout berbeda* (lebih banyak kolom, panel samping, navigasi rail), bukan elemen yang lebih besar.
5. **Detail platform PWA diabaikan**: safe area, tinggi viewport (100vh bermasalah), zoom otomatis pada input iOS, hover yang "lengket" setelah tap, overscroll/pull-to-refresh bawaan browser.

**Prinsip utama yang menyelesaikan sebagian besar masalah:**

> **Ukuran komponen tetap konstan secara fisik di semua layar. Yang berubah adalah jumlah ruang, jumlah kolom, dan pola layout, bukan ukuran tombol dan teks.**

Inilah cara kerja aplikasi native. Di Android, ukuran dihitung dalam dp (density-independent pixel), dan tombol 48dp tetap berukuran fisik sama di ponsel kecil maupun tablet. Tablet mendapat layout yang lebih lebar, bukan tombol yang lebih besar.

---

## 1. Prinsip Inti (ringkasan 12 aturan)

1. **Jangan skala UI secara proporsional terhadap lebar layar.** Jangan set `html { font-size: Xvw }` dan jangan pakai `vw` untuk padding, tinggi tombol, atau ikon.
2. **Root font-size dibiarkan 100%** (menghormati pengaturan ukuran font pengguna). Semua ukuran lain adalah kelipatan rem.
3. **Gunakan design token** untuk spacing, tipografi, radius, tinggi komponen. Tidak ada angka "liar" di dalam komponen.
4. **Tipografi mengikuti skala tetap ala native** (body sekitar 1rem, bukan lebih besar). Fluid typography hanya untuk judul besar, dengan rentang sempit.
5. **Touch target minimum 2,75rem (44px) dan idealnya 3rem (48px)**, dengan jarak antar target minimal 0,5rem.
6. **Layout beradaptasi berdasarkan *window size class*** (compact / medium / expanded / large), bukan berdasarkan nama perangkat.
7. **Tablet = lebih banyak ruang dan lebih banyak panel**, bukan elemen lebih besar. Batasi lebar konten dengan `max-width`.
8. **Komponen responsif terhadap container-nya** (container queries), sedangkan **kerangka halaman responsif terhadap viewport** (media queries).
9. **Kepadatan (density) ditentukan jenis input** (`pointer: coarse` vs `fine`), bukan lebar layar saja.
10. **Patuhi PWA shell**: `viewport-fit=cover`, safe area, `dvh`, scroll di dalam container, bukan di body.
11. **Perilaku native-feel**: input minimal 1rem agar iOS tidak zoom, hover hanya untuk perangkat yang mendukung hover, feedback `:active`, matikan tap highlight dan overscroll yang mengganggu.
12. **Jangan pernah menonaktifkan zoom pengguna** (`user-scalable=no` / `maximum-scale=1`). Itu pelanggaran aksesibilitas.

---

## 2. Prinsip 1: Ukuran fisik konstan, layout yang beradaptasi

### Apa maksudnya

Bayangkan tombol "Simpan" setinggi 3rem. Di ponsel 360 lebar dan di tablet 820 lebar, tinggi tombol tetap 3rem. Perbedaan hanya pada: tombol bisa jadi tidak lagi selebar layar penuh, form dibatasi lebar maksimalnya, daftar menjadi grid dua atau tiga kolom, dan muncul panel detail di samping daftar.

### Yang harus dihindari

- `font-size: 2.5vw` pada teks biasa
- `padding: 5vw` pada card
- `height: 8vh` pada tombol atau bar
- Root font-size yang berubah per breakpoint secara besar-besaran (mis. 16 → 22 di tablet). Ini membuat *semuanya* membesar sekaligus.

### Yang dilakukan

- Ukuran komponen = token tetap (rem).
- Lebar komponen = fleksibel (`%`, `fr`, `minmax()`, `clamp()` dengan rentang sempit).
- Jumlah kolom dan pola navigasi = ditentukan breakpoint (window size class).

---

## 3. Prinsip 2: Sistem satuan (tanpa px)

| Kebutuhan | Satuan yang dipakai | Catatan |
| --- | --- | --- |
| Font-size, spacing, tinggi komponen, ikon, radius | `rem` | Mengikuti preferensi font pengguna |
| Ukuran relatif terhadap teks sekitarnya (ikon di dalam tombol, padding tombol) | `em` | Ikon `1.5em` ikut ukuran teks |
| Lebar tata letak | `%`, `fr`, `minmax()`, `auto-fill/auto-fit` | Bukan vw |
| Lebar baca teks | `ch` | `max-width: 65ch` untuk paragraf |
| Tinggi layar penuh | `dvh` (app shell), `svh` (hero/splash) | **Jangan `vh`** |
| Ukuran yang mengikuti container | `cqi` | Hanya untuk penyesuaian halus, selalu dikombinasi dengan rem dan di-clamp |
| Garis tipis (border/divider) | `1px` boleh, atau `0.0625rem` | Satu-satunya pengecualian yang wajar untuk hairline |
| Media query | `em`/`rem` | Di dalam media query, rem merujuk ke default browser, bukan ke root font-size buatan Anda |

### Aturan pakai `clamp()` dan `vw`

- `vw` murni pada font-size mematikan zoom/preferensi font pengguna. **Selalu campur dengan rem**: `clamp(1rem, 0.9rem + 0.4cqi, 1.125rem)`.
- Rentang min-max harus sempit untuk teks isi. Rentang lebar hanya untuk judul besar.
- Artikel web.dev tentang fluid type menegaskan bahwa jika ukuran font sepenuhnya bergantung pada viewport atau container, pengguna kehilangan kontrol (zoom dan preferensi font tidak berpengaruh). Maka batas bawah harus tetap rem dan ada komponen rem pada nilai tengah.

### Konversi cepat (basis 16px default)

| Native | rem |
| --- | --- |
| 4dp | 0,25rem |
| 8dp | 0,5rem |
| 12dp | 0,75rem |
| 16dp | 1rem |
| 24dp | 1,5rem |
| 44pt (iOS) | 2,75rem |
| 48dp (Android) | 3rem |
| 56dp | 3,5rem |

---

## 4. Prinsip 3: Skala tipografi tetap ala native

### Referensi dari native

- iOS: ukuran teks default 17pt, minimum 11pt (Apple HIG).
- Material 3: Body Large 16sp, Body Medium 14sp, Body Small 12sp, Label Large 14sp, Label Medium 12sp, Label Small 11sp, Title Large 22sp, Headline Small 24sp.
- Pedoman umum: body minimal 1rem untuk bacaan utama, teks sekunder 0,875rem, caption 0,75rem, **tidak ada teks di bawah 0,6875rem (11px)**.

### Skala yang direkomendasikan (token)

| Token | rem | Dipakai untuk | Line-height |
| --- | --- | --- | --- |
| `--text-caption` | 0,75 | Caption, badge, label kecil | 1,33 |
| `--text-label` | 0,875 | Label tombol, tab, chip, teks sekunder | 1,43 |
| `--text-body` | 1 | Teks isi, item daftar, input | 1,5 |
| `--text-title` | 1,125 sampai 1,375 | Judul card/section, judul app bar | 1,3 |
| `--text-headline` | 1,5 sampai 1,75 | Judul halaman | 1,25 |
| `--text-display` | 2 sampai 2,5 | Angka besar, hero (jarang dipakai) | 1,2 |

Aturan tambahan:

- Maksimal 5-7 ukuran teks di seluruh aplikasi.
- Line-height teks isi 1,4 sampai 1,6; panjang baris maksimal sekitar 60-70 karakter (`max-width: 65ch`).
- Pakai **system font stack** (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`) supaya terasa native di tiap OS dan tidak perlu mengunduh font.
- Tambahkan `-webkit-text-size-adjust: 100%; text-size-adjust: 100%;` agar iOS tidak membesarkan teks sendiri saat landscape.
- Di tablet (expanded), body boleh naik tipis ke 1,0625rem, tidak lebih. Sisanya ukuran tetap.

### Fluid typography: kapan boleh

Hanya untuk `headline` dan `display`, dan dengan rentang sempit, misalnya:

```css
--text-headline: clamp(1.5rem, 1.3rem + 0.8cqi, 1.875rem);
--text-display:  clamp(2rem, 1.6rem + 1.6cqi, 2.75rem);
```

Teks isi, label, dan caption **tidak** dibuat fluid.

---

## 5. Prinsip 4: Grid spasi 4/8 dan token ukuran komponen

Semua jarak adalah kelipatan 0,25rem (basis 4) dengan langkah utama kelipatan 0,5rem (basis 8).

```css
:root {
  --space-1: 0.25rem;  /* 4  */
  --space-2: 0.5rem;   /* 8  */
  --space-3: 0.75rem;  /* 12 */
  --space-4: 1rem;     /* 16 */
  --space-5: 1.5rem;   /* 24 */
  --space-6: 2rem;     /* 32 */
  --space-8: 3rem;     /* 48 */

  --radius-sm: 0.5rem;
  --radius-md: 0.75rem;
  --radius-lg: 1rem;
  --radius-full: 999px;

  --tap-min: 2.75rem;      /* minimum mutlak */
  --tap-comfort: 3rem;     /* default untuk kontrol utama */
}
```

### Margin halaman (gutter) per window class

| Class | Margin halaman | Jarak antar kolom/card |
| --- | --- | --- |
| Compact | 1rem | 0,75 sampai 1rem |
| Medium | 1,5rem | 1rem |
| Expanded+ | 1,5 sampai 2rem | 1,5rem |

### Titik awal tinggi komponen (rem)

Ini angka awal ala native; sesuaikan dengan brand, tapi jangan jauh melebihi.

| Komponen | Tinggi/ukuran | Catatan |
| --- | --- | --- |
| Button | 2,5 sampai 3rem | Area sentuh tetap minimal 2,75rem (perbesar dengan padding/pseudo-element jika visual lebih kecil) |
| Text field / select | 3rem | Font 1rem |
| Top app bar | 3,5 sampai 4rem | Ditambah safe-area atas |
| Bottom navigation bar | 4 sampai 5rem | Ditambah safe-area bawah |
| List item satu baris | 3,5rem | Dua baris sekitar 4,5rem |
| Ikon standar | 1,5rem | Ikon kecil 1,125rem hanya sebagai dekorasi, bukan target tap |
| Avatar kecil / sedang | 2 / 2,5rem |  |
| Chip | 2rem visual, area sentuh 2,75rem |  |
| FAB | 3,5rem |  |
| Switch/checkbox | visual sekitar 1,5rem, area sentuh 2,75rem |  |

---

## 6. Prinsip 5: Touch target

- **WCAG 2.2 SC 2.5.8 (AA)**: minimal 24x24 CSS px (batas legal terendah).
- **WCAG 2.5.5 (AAA)**: minimal 44x44 CSS px.
- **Apple**: 44x44pt. **Google/Material**: 48x48dp.
- **Ukuran praktis untuk aplikasi Anda**: area sentuh **minimal 2,75rem, idealnya 3rem**, jarak antar target **minimal 0,5rem**.

Cara membuat area sentuh lebih besar dari tampilan visual:

```css
.icon-button {
  position: relative;
  inline-size: 1.5rem;
  block-size: 1.5rem;
}
.icon-button::after {           /* hit area tak terlihat */
  content: "";
  position: absolute;
  inset: -0.75rem;              /* 1.5 + 2*0.75 = 3rem */
}
```

Jangan menaruh dua target kecil berdempetan. Bila tidak muat, ubah menjadi menu overflow atau pindah ke sheet.

---

## 7. Prinsip 6: Window size classes (breakpoint)

Pakai kelas ukuran jendela ala Material 3 / Android, bukan ukuran perangkat tertentu. Alasannya: ukuran jendela dinamis (split-screen, foldable, rotasi, jendela PWA di desktop). Lebar dan tinggi diklasifikasikan terpisah, tetapi **lebar biasanya yang paling menentukan** layout karena scroll vertikal sudah lazim.

| Class lebar | Rentang (dp ≈ CSS px) | Dalam rem | Kira-kira |
| --- | --- | --- | --- |
| **Compact** | < 600 | < 37,5rem | Hampir semua ponsel portrait |
| **Medium** | 600 sampai < 840 | 37,5 sampai < 52,5rem | Tablet portrait, foldable terbuka portrait |
| **Expanded** | 840 sampai < 1200 | 52,5 sampai < 75rem | Tablet landscape, ponsel landscape besar |
| **Large** | ≥ 1200 | ≥ 75rem | Tablet besar, desktop, monitor eksternal |

Kelas tinggi: Compact < 480dp (30rem), Medium 480 sampai < 900dp, Expanded ≥ 900dp (56,25rem). Penting untuk ponsel landscape: tinggi sangat kecil sehingga app bar dan bottom bar harus diringkas.

```css
/* Mobile-first: gaya default = Compact */
@media (min-width: 37.5rem) { /* Medium */ }
@media (min-width: 52.5rem) { /* Expanded */ }
@media (min-width: 75rem)   { /* Large */ }

@media (max-height: 30rem)  { /* tinggi Compact: ringkas bar, kurangi padding vertikal */ }
```

Catatan: hanya sedikit breakpoint (3-4). Jangan menambah breakpoint per perangkat. Bila tampilan rusak di suatu lebar, perbaiki komponennya (lihat bagian container queries), bukan menambah breakpoint.

---

## 8. Prinsip 7: Pola layout adaptif (inilah yang membedakan tablet dari ponsel)

| Aspek | Compact | Medium | Expanded / Large |
| --- | --- | --- | --- |
| Navigasi utama | Bottom navigation bar (3-5 item) | Navigation rail di kiri | Rail atau drawer permanen |
| Konten | 1 kolom | 1 kolom lebar atau 2 kolom | 2-3 kolom / panel |
| Daftar + detail | Layar terpisah (push) | Terpisah atau split ringan | **List-detail**: daftar di kiri, detail di kanan |
| Dialog | Bottom sheet / full-screen | Dialog tengah dengan lebar terbatas | Dialog tengah / side sheet |
| Grid kartu | 1-2 kolom | 2-3 kolom | 3-4+ kolom |
| Form | Lebar penuh | Dibatasi `max-width` sekitar 32rem, di tengah | Sama, atau dua kolom field |

Pola kanonik yang disarankan: **list-detail**, **supporting pane** (panel pendukung di samping konten utama), dan **feed** (grid kartu).

Aturan kunci:

- **Batasi lebar konten**: halaman teks/form `max-width` sekitar 40rem; area konten umum sekitar 75rem; pusatkan. Tanpa ini, elemen terlihat "kebesaran" dan renggang di tablet.
- Grid otomatis tanpa breakpoint untuk kartu:

```css
.cards {
  display: grid;
  gap: var(--space-4);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
}
```

- Jika sudah punya layout Compact, optimalkan dulu untuk Expanded (yang paling banyak ruang), baru tentukan Medium.
- Navigasi bottom bar di tablet landscape terasa canggung; ganti dengan rail atau sidebar.

---

## 9. Prinsip 8: Container queries untuk komponen

Media query bereaksi terhadap viewport; **container query bereaksi terhadap lebar induk**. Komponen yang sama (mis. kartu produk) bisa muncul di panel sempit, kolom utama, atau layar penuh, dan harus tampil benar di semuanya.

Pembagian tugas:

- **Media query**: kerangka halaman (jumlah kolom, ada tidaknya sidebar, jenis navigasi).
- **Container query**: isi komponen (kartu horizontal vs vertikal, tabel jadi list, tombol teks vs ikon saja).

```css
.card-slot { container-type: inline-size; }

.card { display: grid; gap: var(--space-3); }

@container (min-width: 28rem) {
  .card { grid-template-columns: 7rem 1fr; }   /* gambar di samping */
}
```

Tips:

- Elemen yang dijadikan container tidak bisa diukur oleh dirinya sendiri; letakkan `container-type` di pembungkus, lalu styling di anaknya.
- Satuan `cqi` boleh dipakai untuk penyesuaian halus (gap, ukuran judul), selalu di-`clamp()` dan dikombinasi dengan rem.
- Dukungan browser: sudah aman dipakai di semua browser modern (Chrome 105+, Firefox 110+, Safari 16+).

---

## 10. Prinsip 9: Density mengikuti jenis input, bukan hanya lebar

iPad dengan keyboard + trackpad dan ponsel layar sentuh murni membutuhkan perlakuan berbeda, walau lebar sama.

```css
/* default: sentuh */
:root { --control-h: 3rem; }

/* mouse/trackpad presisi: boleh lebih padat */
@media (pointer: fine) {
  :root { --control-h: 2.5rem; }
}
```

- Jangan menebak sentuhan dari lebar layar atau user-agent. Tanyakan platform lewat media feature: `(pointer: coarse)`, `(pointer: fine)`, `(hover: hover)`.
- Hover styling selalu dibungkus `@media (hover: hover) and (pointer: fine)`, supaya setelah tap di layar sentuh tidak ada status hover yang lengket.

---

## 11. Prinsip 10: PWA shell (viewport, safe area, tinggi layar, scroll)

### 11.1 Meta viewport dan manifest

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#...">
```

- `viewport-fit=cover` membuat konten membentang sampai tepi layar (termasuk area notch/home indicator). Setelah itu **wajib** memberi padding dengan safe area.
- **Jangan** menambah `user-scalable=no` atau `maximum-scale=1`.
- Manifest: `"display": "standalone"` (umum untuk app-like), isi `background_color` dan `theme_color` agar splash dan status bar menyatu. Pertimbangkan `display-override` jika butuh mode lain.
- Opsional (Chrome Android): `interactive-widget=resizes-content` pada meta viewport agar layout menyusut saat keyboard virtual muncul. Uji di perangkat nyata.

### 11.2 Safe area

```css
:root { box-sizing: border-box; }
.app-bar   { padding-top: env(safe-area-inset-top, 0px); }
.bottom-nav{ padding-bottom: env(safe-area-inset-bottom, 0px); }
.app       { padding-left: env(safe-area-inset-left, 0px);
             padding-right: env(safe-area-inset-right, 0px); }
```

`env()` bernilai 0 di perangkat tanpa notch, jadi aman ditaruh global. Perlu dicek di landscape (inset kiri/kanan muncul).

### 11.3 Tinggi layar

- Pakai `100dvh` untuk app shell (menyesuaikan saat toolbar browser muncul/hilang), `100svh` untuk hero/splash. **Jangan `100vh`**.
- Struktur app-shell yang stabil:

```css
html, body { height: 100%; margin: 0; overscroll-behavior: none; }
.app { height: 100dvh; display: grid; grid-template-rows: auto 1fr auto; }
.app-content { overflow-y: auto; overscroll-behavior: contain; }
```

App bar dan bottom nav tetap, **yang di-scroll hanya area konten**, seperti aplikasi native.

### 11.4 Media query display-mode

`@media (display-mode: standalone)` untuk menyesuaikan UI saat berjalan sebagai PWA (mis. tampilkan tombol back sendiri, sembunyikan banner "install").

---

## 12. Prinsip 11: Perilaku interaksi ala native

| Masalah | Solusi |
| --- | --- |
| iOS Safari zoom otomatis saat fokus ke input | `font-size` input/textarea/select minimal `1rem`. Ini perbaikan yang benar, bukan mematikan zoom |
| Hover lengket setelah tap | Bungkus hover dengan `(hover: hover) and (pointer: fine)` |
| Tidak ada respons saat disentuh | Berikan state `:active` (perubahan warna/skala kecil) di semua tombol dan item daftar |
| Jeda tap / double-tap zoom pada kontrol | `touch-action: manipulation` pada tombol, link, elemen interaktif |
| Kilatan abu-abu saat tap | `-webkit-tap-highlight-color: transparent` (ganti dengan `:active` sendiri) |
| Pull-to-refresh / bounce mengganggu | `overscroll-behavior: none` pada `html, body`; `contain` pada container yang di-scroll |
| Teks UI ikut terseleksi saat long-press | `user-select: none` untuk chrome UI (tombol, bar), tetapi **tetap boleh** pada konten yang memang untuk disalin |
| Keyboard salah jenis | `inputmode="numeric"`, `"decimal"`, `type="email"`, `"tel"` sesuai kebutuhan |
| Gerakan terasa kaku | Animasi singkat (sekitar 150-300ms), hormati `prefers-reduced-motion` |

---

## 13. Prinsip 12: Aksesibilitas ukuran

- Uji dengan ukuran font browser/OS dinaikkan (mis. 150% dan 200%). Layout tidak boleh rusak atau terpotong: pakai `min-height` (bukan `height` tetap) untuk tombol dan baris, dan izinkan teks membungkus.
- Jangan menyembunyikan konten penting dengan `overflow: hidden` pada container ber-tinggi tetap.
- Kontras teks sesuai WCAG (4,5:1 untuk teks normal, 3:1 untuk teks besar dan komponen UI).
- Hormati `prefers-color-scheme` dan `prefers-reduced-motion`.

---

## 14. Starter CSS (gabungan token + dasar)

```css
:root {
  /* tipografi (rem) */
  --text-caption: 0.75rem;
  --text-label: 0.875rem;
  --text-body: 1rem;
  --text-title: 1.25rem;
  --text-headline: clamp(1.5rem, 1.3rem + 0.8cqi, 1.875rem);

  /* spacing */
  --space-1: 0.25rem; --space-2: 0.5rem; --space-3: 0.75rem;
  --space-4: 1rem;    --space-5: 1.5rem; --space-6: 2rem;

  /* komponen */
  --tap-min: 2.75rem;
  --control-h: 3rem;
  --appbar-h: 3.5rem;
  --navbar-h: 4rem;
  --page-gutter: 1rem;
  --content-max: 75rem;

  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}

@media (min-width: 37.5rem) { :root { --page-gutter: 1.5rem; } }
@media (min-width: 52.5rem) { :root { --page-gutter: 2rem; } }
@media (pointer: fine)      { :root { --control-h: 2.5rem; } }

html { font-size: 100%; }              /* JANGAN diskalakan dengan vw */
body { margin: 0; font-size: var(--text-body); line-height: 1.5; }

input, textarea, select { font-size: 1rem; min-block-size: var(--control-h); }
button, a, [role="button"] { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }

.page { padding-inline: var(--page-gutter); max-inline-size: var(--content-max); margin-inline: auto; }
.prose { max-inline-size: 65ch; }
```

---

## 15. Anti-pattern (jangan dilakukan)

- Root font-size berbasis `vw`, atau dinaikkan besar di tablet.
- `vw`/`vh` untuk padding, tinggi tombol, ikon.
- Tombol/ikon yang tampil kecil dan area sentuhnya juga kecil (di bawah 2,75rem).
- Input ber-font di bawah 1rem (memicu zoom iOS).
- `100vh` untuk tinggi aplikasi.
- `user-scalable=no`.
- Menebak perangkat lewat user-agent atau lebar tertentu (mis. "iPad = 768").
- Menambah breakpoint per perangkat.
- Konten tanpa `max-width` di layar lebar.
- Mengandalkan hover untuk fungsi penting.
- Scroll di `body` dengan app bar/bottom nav `position: fixed` tanpa safe area.
- Banyak ukuran teks berbeda (di atas 7) dan banyak nilai spacing "acak".

---

## 16. Checklist pengujian

**Ukuran layar (uji minimal):** ponsel kecil (sekitar 360 lebar), ponsel besar (sekitar 430), tablet portrait (sekitar 768-820), tablet landscape (sekitar 1024-1180), jendela sempit/split-screen, dan landscape ponsel (tinggi pendek).

**Per layar, periksa:**

- [ ] Teks isi terbaca nyaman, tidak ada teks di bawah 0,6875rem
- [ ] Semua target sentuh ≥ 2,75rem dan jarak antar target ≥ 0,5rem
- [ ] Tidak ada elemen yang membesar proporsional di tablet; tablet memakai layout multi-kolom/panel
- [ ] Konten dibatasi lebar maksimal dan terpusat di layar lebar
- [ ] App bar/bottom nav tidak tertutup notch atau home indicator (portrait dan landscape)
- [ ] Tidak ada scroll horizontal; scroll hanya di area konten
- [ ] Fokus ke input tidak memicu zoom di iOS; keyboard tidak menutupi input aktif
- [ ] Ukuran font sistem 150-200%: layout tetap utuh
- [ ] Tidak ada hover lengket; semua tombol punya feedback `:active`
- [ ] Mode standalone PWA (setelah di-install) dicek, bukan hanya di tab browser
- [ ] Diuji di **perangkat nyata**, bukan hanya emulator DevTools (terutama Safari iOS)

---

## 17. Instruksi ringkas untuk AI Studio (tempel sebagai system instruction)

```
Kamu membangun UI web app/PWA yang harus terasa seperti aplikasi native di ponsel dan tablet berbagai ukuran. Ikuti aturan ini tanpa pengecualian:

1. Jangan gunakan satuan px (kecuali hairline border 1px). Gunakan rem/em/%/fr/ch/dvh/cqi.
2. html font-size tetap 100%. JANGAN skala root atau komponen dengan vw. UI tidak boleh membesar proporsional di tablet; ukuran fisik komponen konstan, yang berubah hanya layout.
3. Gunakan design token CSS variables: spacing (kelipatan 0.25/0.5rem), skala tipografi (caption 0.75, label 0.875, body 1, title 1.25, headline 1.5-1.875 fluid sempit), radius, tinggi komponen. Dilarang angka ukuran acak di komponen.
4. Body teks 1rem, line-height 1.5, panjang baris max 65ch. Maksimal 5-7 ukuran teks. Font system-ui. Tambahkan text-size-adjust: 100%.
5. Semua target sentuh minimal 2.75rem (ideal 3rem), jarak antar target minimal 0.5rem. Perbesar area sentuh dengan pseudo-element bila visual lebih kecil.
6. Breakpoint hanya berdasarkan window size class dalam rem: Compact <37.5rem, Medium 37.5-52.5rem, Expanded 52.5-75rem, Large >=75rem. Mobile-first. Perhatikan juga tinggi pendek (<30rem).
7. Adaptasi layout: Compact = bottom nav + 1 kolom + bottom sheet; Medium = navigation rail + 1-2 kolom; Expanded/Large = rail/drawer + list-detail/multi-panel. Batasi lebar konten dengan max-width dan pusatkan. Grid kartu pakai repeat(auto-fill, minmax(min(100%, 16rem), 1fr)).
8. Media query untuk kerangka halaman, container query (container-type: inline-size) untuk komponen reusable.
9. Density berdasarkan (pointer: coarse/fine). Hover styling hanya di @media (hover: hover) and (pointer: fine); sediakan :active untuk semua elemen interaktif.
10. PWA shell: meta viewport dengan viewport-fit=cover (TANPA user-scalable=no/maximum-scale), padding env(safe-area-inset-*) pada app bar/bottom nav/tepi, tinggi app 100dvh (bukan 100vh), app bar dan nav tetap sementara hanya area konten yang scroll, overscroll-behavior sesuai kebutuhan.
11. Input/textarea/select font-size minimal 1rem (cegah zoom iOS), gunakan inputmode/type yang tepat, touch-action: manipulation pada elemen interaktif, tap-highlight transparan.
12. Layout harus tahan font sistem 200%: gunakan min-height (bukan height tetap), teks boleh wrap, jangan overflow hidden pada konten penting. Hormati prefers-color-scheme dan prefers-reduced-motion.

Keluaran: tulis CSS berbasis token di satu tempat, komponen hanya merujuk token. Jelaskan singkat bagaimana layout berubah di Compact, Medium, dan Expanded.
```

---

## Sumber rujukan

- Android Developers: Use window size classes (breakpoint 600/840/1200dp)
- Material Design 3: Adaptive layout, window size classes, type scale
- Apple Human Interface Guidelines: Typography (default 17pt, minimum 11pt)
- W3C WCAG 2.2: SC 2.5.8 Target Size (Minimum) dan SC 2.5.5 Target Size (Enhanced)
- web.dev: Responsive and fluid typography with Baseline CSS features; Container queries and units in action; Learn PWA: App design
- OddBird: Revisiting fluid type (rem + cqi dengan clamp)
- Smashing Magazine: Modern Fluid Typography Using CSS Clamp
- Panduan komunitas mobile-native web (viewport, safe area, dvh, input zoom, hover gating)

Catatan: angka tinggi komponen (bagian 5) adalah titik awal praktis yang mengacu pada pola native, bukan angka resmi baku; sesuaikan lewat pengujian di perangkat nyata.
