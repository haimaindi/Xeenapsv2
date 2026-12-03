# Panduan Arsitektur Pencarian Literatur & Integrasi Open Access
*(Academic Search & Open Access Architecture Guide)*

Dokumentasi arsitektur, skema data, integrasi Boolean/PICO/SPIDER, pemetaan filter metodologis, dan standarisasi fitur pencarian literatur ilmiah global di Xeenaps PKM.

---

## 1. Filosofi & Paradigma Utama

Sistem pencarian literatur dirancang dengan 5 pilar utama:
1. **Prioritas Open Access (Akses Terbuka Instan)**:
   - Artikel dengan lisensi Open Access (Gold, Green, Hybrid, Bronze) otomatis diprioritaskan di daftar teratas hasil pencarian.
   - Dilengkapi penanda visual (*badge*) dan tombol aksi langsung untuk membuka berkas PDF naskah lengkap atau laman repositori bebas baca tanpa hambatan langganan (*paywall*).
2. **Preservasi Artikel Non-Open Access**:
   - Artikel yang berada di balik *paywall* penerbit **tetap ditampilkan** agar peneliti tidak kehilangan referensi penting.
   - Sesuai standar, artikel non-OA **tidak diberikan penanda Open Access** (tampil bersih) dan tombol aksinya diarahkan ke DOI resmi penerbit (`https://doi.org/{doi}`).
3. **Dukungan Penuh Sintaks Akademik Tingkat Lanjut**:
   - Mendukung Boolean murni (`AND`, `OR`, `NOT`), frasa eksak (`"..."`), wildcard truncation (`*`), dan penggantian karakter tunggal (`?`).
   - Mendukung formulasi riset terstruktur: **PICO Framework** (Evidence-Based Medicine) dan **SPIDER Framework** (Qualitative / Mixed Methods).
4. **100% Free, Client-Side Direct Fetch (Zero Proxy & Zero Scraping)**:
   - Seluruh pencarian berjalan langsung dari peramban pengguna (*browser client*) ke API publik resmi OpenAlex (dengan fallback ke CrossRef).
   - Menggunakan 0 kuota scraping (tanpa ScrapingAnt), 0 biaya langganan, dan tidak membebani server backend.
5. **Kepatuhan Desain & Satuan Fleksibel (AGENTS.md)**:
   - Menggunakan utilitas Tailwind CSS murni dengan satuan `rem` (bebas piksel arbitrer).

---

## 2. Analisis Roster API: Mengapa OpenAlex?

| Provider | Status Biaya | Karakteristik & Limitasi | Keputusan Implementasi |
| :--- | :--- | :--- | :--- |
| **OpenAlex API** | **100% Gratis & Open Source (CC0)** | • Indeks >250 juta karya ilmiah global.<br/>• Data Open Access terlengkap (Unpaywall + Repositori Universitas).<br/>• Tersedia link PDF langsung (`best_oa_location.pdf_url`).<br/>• Ramah CORS browser & *polite pool* 100.000 req/hari.<br/>• Mendukung filter boolean, field targeting, dan exact matching. | **ROSTER #1 (PRIMARY ENGINE)**<br/>*Paling andal, cepat, dan kaya metadata OA.* |
| **CrossRef API** | **100% Gratis** | • Registrar DOI resmi terbesar di dunia.<br/>• Menjamin validitas DOI (`10.xxxx/...`).<br/>• Abstrak dan link PDF sering terbatas oleh penerbit. | **ROSTER #2 (FALLBACK ENGINE)**<br/>*Cadangan otomatis jika OpenAlex mengalami kendala.* |
| **Semantic Scholar (S2)** | **Gratis (Terbatas)** | • Pembatasan ketat rate-limit (~1 req/detik) memicu error **HTTP 429**.<br/>• Isu kebijakan CORS pada browser client-side direct calls.<br/>• Memerlukan API key privat. | **TIDAK DIGUNAKAN**<br/>*(Dieliminasi demi kestabilan zero-config).* |

---

## 3. Aturan Transmisi URL & Pencegahan Double URL Encoding

Salah satu isu paling kritikal pada integrasi API akademik adalah *Double URL Encoding*. 

### 3.1 Aturan Emas Encoding
- **Dilarang memanggil `encodeURIComponent` secara manual** pada string filter jika string tersebut kemudian dimasukkan ke dalam objek `URLSearchParams`.
- `URLSearchParams.set('filter', ...)` dan `URLSearchParams.toString()` secara otomatis meng-encode karakter spesial.
- Jika `encodeURIComponent` dipanggil sebelumnya, tanda petik `"` berubah menjadi `%22`, lalu `URLSearchParams` mengubahnya lagi menjadi `%2522`. Server OpenAlex akan mencari teks harfiah `%22` dan menghasilkan **0 hasil (zonk)**.

### 3.2 Pemetaan Parameter OpenAlex Berdasarkan Fitur
| Jenis Pencarian / Fitur | Parameter OpenAlex | Contoh Format URL Bersih |
| :--- | :--- | :--- |
| **Pencarian Umum (All Fields)** | `search={query}` | `search=hypertension indonesia` |
| **Wildcard / Truncation (`*`, `?`)** | `search.exact={query}` | `search.exact=observ*` *(Menghindari HTTP 400 Stemmer)* |
| **Target Judul Saja (Title)** | `filter=title.search:{term}` | `filter=title.search:"hypertension"` |
| **Target Judul dengan Wildcard** | `filter=title.search.exact:{term}` | `filter=title.search.exact:observ*` |
| **Operator OR pada Filter Field** | Menggunakan simbol pipa `\|` | `filter=title.search:hypertension\|stroke` |
| **Target Abstrak** | `filter=abstract.search:{term}` | `filter=abstract.search:cardiovascular` |
| **Target Judul & Abstrak** | `filter=default.search:{term}` | `filter=default.search:diabetes` |
| **Target Nama Penulis** | `filter=raw_author_name.search:{term}` | `filter=raw_author_name.search:Einstein` |
| **Open Access Saja** | `filter=is_oa:true` | Digabungkan via koma `,` dalam filter |
| **Rentang Tahun Publikasi** | `filter=publication_year:{start}-{end}` | `filter=publication_year:2020-2024` |

---

## 4. Arsitektur Filter Dua Lapisan (Two-Layer Article Classification)

Untuk mencegah konflik pencarian antara bentuk fisik naskah dan metodologi penelitian, sistem membagi filter menjadi dua lapisan terpisah:

### 4.1 Lapisan 1: Format Dokumen Fisik (*Physical Document Types*)
Disaring menggunakan filter native resmi OpenAlex `type:{type}`:
- **Original Research Article**: `filter=type:article`
- **Buku / Bab Buku**: `filter=type:book|book-chapter`
- **Disertasi / Tesis**: `filter=type:dissertation`
- **Literature Review**: `filter=type:review`

### 4.2 Lapisan 2: Desain Studi & Metodologi (*Study Design & Methodological Hedges*)
Banyak artikel Meta-Analisis dan Uji Klinis (RCT) diklasifikasikan oleh jurnal bereputasi tinggi (Nature, Elsevier) sebagai `type:article` (bukan `review`). Jika sistem mengunci `type:review`, ratusan ribu artikel meta-analisis berkualitas tinggi akan hilang.

Oleh karena itu, sistem menggunakan standar internasional **Methodological Search Hedge**:
- **Meta-Analysis**: Menyuntikkan klausa pencarian `("meta-analysis" OR "meta analysis")`
- **Systematic Review**: Menyuntikkan klausa pencarian `("systematic review" OR "systematic literature review")`
- **Randomized Controlled Trial (RCT)**: Menyuntikkan klausa pencarian `("randomized controlled trial" OR "randomised controlled trial" OR RCT)`

Klausa ini digabungkan secara elegan dengan kueri pengguna menggunakan operator Boolean:
```text
({UserQuery}) AND ("meta-analysis" OR "meta analysis")
```
Hasilnya: Menjamin akurasi 100% artikel yang tampil memiliki metodologi yang dipilih, tanpa membatasi format fisik dokumen.

---

## 5. Integrasi Framework Terstruktur: PICO & SPIDER

Sistem menyediakan antarmuka terdedikasi untuk formulasi penelusuran bukti ilmiah:

### 5.1 PICO Framework (Klinis / Kuantitatif)
- **P (Population / Problem)**: Populasi atau masalah klinis yang diteliti (misal: `hypertension AND indonesia`)
- **I (Intervention)**: Tindakan, terapi, atau metode uji (misal: `exercise`)
- **C (Comparison)**: Pembanding opsional (misal: `standard care`)
- **O (Outcome)**: Parameter hasil yang diukur (misal: `blood pressure`)

Formula Kueri Boolean yang Digenerate:
```text
(hypertension AND indonesia) AND (exercise) AND (blood pressure)
```
*Catatan Eksekusi:* Pada mode PICO, kueri dikirim ke parameter utama `search=` lintas bidang agar mencocokkan relasi multi-faktor secara holistik.

### 5.2 SPIDER Framework (Kualitatif / Mixed-Methods)
- **S (Sample)**: Populasi sampel
- **P (Phenomenon of Interest)**: Fenomena atau topik pengalaman
- **D (Design)**: Desain studi kualitatif (survey, wawancara, fenomenologi)
- **E (Evaluation)**: Hasil evaluasi persepsi/pandangan
- **R (Research Type)**: Jenis riset (Qualitative / Mixed-methods)

---

## 6. Matriks Skema Data & Alur Resolusi Tautan

### 6.1 Skema Data (`LiteratureArticle`)
```typescript
export interface LiteratureArticle {
  paperId: string;           // Identifier unik (OpenAlex Work ID atau Crossref DOI)
  title: string;             // Judul naskah
  authors: { name: string }[]; // Daftar nama penulis
  year: number;              // Tahun publikasi
  doi: string;               // Digital Object Identifier resmi
  venue: string;             // Nama jurnal, konferensi, atau penerbit
  citationCount: number;     // Jumlah sitasi terlacak
  abstract: string;          // Abstrak yang telah direkonstruksi
  isOpenAccess?: boolean;    // Penanda status Open Access
  oaStatus?: string;         // 'gold' | 'green' | 'hybrid' | 'bronze'
  pdfUrl?: string;           // Direct link ke file PDF naskah
  oaUrl?: string;            // Link landing page repositori terbuka
  url: string;               // URL target utama
  sourceApi?: string;        // 'OpenAlex' | 'CrossRef'
}
```

### 6.2 Hierarki Resolusi Tautan Naskah
Untuk artikel Open Access, sistem menentukan tautan tujuan dengan urutan prioritas:
1. `best_oa_location.pdf_url` (Berkas fisik PDF langsung)
2. `best_oa_location.landing_page_url` (Laman repositori universitas/jurnal terbuka)
3. `open_access.oa_url` (Tautan alternatif akses terbuka)
4. Fallback jika non-OA: `https://doi.org/{doi}` (Halaman resmi penerbit)

---

## 7. Rekonstruksi Abstrak (Inverted Index Parser)

OpenAlex mengembalikan abstrak dalam format hemat-bandwidth `abstract_inverted_index` (objek pasangan kata dan array posisi indeks). Helper `reconstructInvertedIndexAbstract` di `src/logic/services/academicResolverService.ts` merekonstruksi indeks tersebut menjadi paragraf teks utuh:
```typescript
export const reconstructInvertedIndexAbstract = (
  invertedIndex: Record<string, number[]> | undefined | null
): string => {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const pairs: [number, string][] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (Array.isArray(positions)) {
      for (const pos of positions) {
        pairs.push([pos, word]);
      }
    }
  }
  if (pairs.length === 0) return '';
  pairs.sort((a, b) => a[0] - b[0]);
  return pairs.map(p => p[1]).join(' ').trim();
};
```

---

## 8. Algoritma Partisi Prioritas (Open Access First)

Agar artikel Open Access selalu muncul di baris teratas tanpa merusak relevansi kata kunci pencarian, `academicSearchService.ts` menerapkan partisi dua kelompok:
```typescript
const oaList = parsedItems.filter(item => item.isOpenAccess);
const nonOaList = parsedItems.filter(item => !item.isOpenAccess);
const prioritizedItems = [...oaList, ...nonOaList];
```
Hasilnya:
- Pengguna langsung melihat artikel gratis yang dapat dibaca di bagian atas.
- Artikel berbayar/tertutup tetap berada di bawahnya untuk kelengkapan literatur.

---

## 9. Penataan UI & Penanda Visual di Sandbox

Antarmuka diimplementasikan pada:
- **Komponen**: `src/modules/sandbox/AcademicSearchSandboxMain.tsx`
- **Rute**: `/sandbox/academic-search`
- **Menu Navigasi**: Dropdown Sandbox pada Sidebar (`src/ui/components/layout/Sidebar.tsx`)

### Standar Tampilan Kartu:
| Tipe Artikel | Penanda Visual (*Badge*) | Tombol Aksi Utama |
| :--- | :--- | :--- |
| **Open Access** | `● Open Access` (Hijau emerald dengan dot berdenyut) + Badge tipe OA (*gold/green/hybrid*) | **"Buka Artikel Langsung (PDF / OA)"** (Aksen hijau, membuka PDF/naskah di tab baru) |
| **Non-Open Access** | **Tanpa Penanda** (Bersih & netral) | **"Buka via DOI / Penerbit"** (Netral abu-abu, membuka `doi.org`) |

---

## 10. Catatan Pemeliharaan & Kepatuhan Arsitektur

1. **Modular Monolith**: Semua parser logika pencarian akademik berada di `src/logic/utils/academicQueryParser.ts` dan service pemanggil di `src/logic/services/academicSearchService.ts`.
2. **Reusabilitas Penuh**: Modul produksi utama masa depan (seperti `FindArticle.tsx`) dapat langsung mengimpor fungsi `searchAcademicPapers` tanpa redudansi kode (*Zero Redundancy*).
3. **Standar Styling**: Seluruh komponen tampilan di `src/modules/sandbox/` wajib mematuhi aturan satuan `rem` dan utilitas Tailwind murni sesuai ketetapan `AGENTS.md`.
