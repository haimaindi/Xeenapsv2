# Dokumentasi Komprehensif Arsitektur & Skema Fitur Mind Map
**Xeenaps PKM (Personal Knowledge Management)**  
*Dokumen Panduan Teknis & Sumber Kebenaran Skema Sistem (Source of Truth)*

---

## 1. Ikhtisar Fitur (Executive Overview)
Fitur **Mind Map** pada Xeenaps PKM dirancang untuk mensintesis rujukan naskah ilmiah menjadi visualisasi graf pengetahuan interaktif. Fitur ini mengadopsi prinsip arsitektur **Modular Monolith** dan **Atomic Design** sesuai panduan `AGENTS.md`, memadukan fleksibilitas visual ala draw.io dengan kecerdasan generative AI (Gemini) dan integrasi naskah PDF.

### Kapabilitas Kunci:
1. **Interactive Node Cards**: Node berbentuk kartu modular yang mendukung judul, kategori topik, deskripsi/abstrak poin, nomor halaman referensi PDF, pewarnaan kustom, dan pengubahan ukuran bebas (*free-form resize*).
2. **Adaptive Contrast Engine**: Deteksi kecerahan warna otomatis menggunakan formula *WCAG YIQ Luminance*, memastikan teks dan ikon selalu kontras (hitam jika header terang, putih jika header gelap).
3. **Interactive & Living Edges**: Garis penghubung yang beranimasi putus-putus mengalir (*flowing dashed*) saat diam, dan berubah menjadi garis solid tebal dengan kontrol belokan (*waypoints*), geser segmen ortogonal, serta penambahan teks label relasi.
4. **Multi-Label on Edges**: Satu rangkaian garis dapat memuat lebih dari satu label teks relasi yang dapat digeser bebas (*draggable*) dengan sistem proteksi anti-tumpang tindih (*collision avoidance*).
5. **AI Branch Expansion**: Perluasan cabang konsep secara otomatis memanfaatkan model AI Gemini.
6. **Multi-Format Synthesis Export**: Ekspor presisi ke presentasi PPTX (lengkap dengan teks relasi & kontras adaptif), gambar PNG resolusi tinggi, dan vektor SVG.

---

## 2. Struktur Direktori Terkait (Modular Monolith)

Sesuai dengan ketentuan `AGENTS.md`:
* **Presentasi UI Modul**: `/src/modules/sandbox/components/`
* **Logika Inti, Layanan, & Tipe**: `/src/logic/`

```text
/src/
├── logic/
│   ├── types/
│   │   └── mindmapTypes.ts              # Seluruh Interface & Skema Data TypeScript
│   ├── services/
│   │   ├── mindmapAiService.ts          # Integrasi AI Gemini untuk ekspansi cabang
│   │   ├── mindmapPptxService.ts        # Generator file presentasi Microsoft PowerPoint (.pptx)
│   │   └── mindmapImageExportService.ts # Generator ekspor PNG & SVG dari canvas
│   └── utils/
│       ├── mindmapLayoutUtils.ts        # Algoritma konversi hierarki ke graf koordinat (X, Y)
│       └── swalUtils.ts / toastUtils.ts # Utilitas notifikasi & konfirmasi
└── modules/
    └── sandbox/
        └── components/
            ├── MindmapCanvas.tsx               # Orchestrator Canvas Utama (React Flow Wrapper)
            ├── MindmapCustomNode.tsx           # Komponen Node Kartu (Header, Body, Handle)
            ├── MindmapInteractiveEdge.tsx      # Komponen Garis Interaktif (Bends, Labels, Animation)
            ├── MindmapWaypointNode.tsx         # Node helper untuk sudut belokan tambahan
            ├── MindmapToolbar.tsx              # Toolbar atas (Zoom, Fit, Tambah, Tipe Garis, Ekspor)
            ├── MindmapColorPickerModal.tsx     # Modal Palet Warna (react-colorful)
            └── MindmapPdfReferenceModal.tsx    # Modal Pratinjau Naskah PDF Rujukan
```

---

## 3. Skema Data Inti TypeScript (`mindmapTypes.ts`)

### 3.1. Primitif & Tipe Dasar
```typescript
// Warna preset untuk tema kartu node
export type MindmapNodeColor = 
  | 'sky' 
  | 'emerald' 
  | 'amber' 
  | 'violet' 
  | 'rose' 
  | 'slate' 
  | 'primary' 
  | string;

// Tipe jalur kurva penghubung antar node
export type MindmapEdgeType = 'smoothstep' | 'bezier' | 'straight' | 'step';
```

### 3.2. Skema Teks Label Relasi Garis (`EdgeTextLabel`)
Mendukung banyak teks penjelasan relasi dalam satu rangkaian garis yang sama:
```typescript
export interface EdgeTextLabel {
  id: string;        // ID unik label (format: lbl_[timestamp]_[rand])
  text: string;      // Teks penjelasan relasi (misal: "terdiri atas", "menghasilkan")
  x: number;         // Koordinat horizontal di atas canvas
  y: number;         // Koordinat vertikal di atas canvas
}
```

### 3.3. Skema Titik Belok Garis (`WaypointPoint`)
Mendukung penekukan garis ortogonal fleksibel ala draw.io:
```typescript
export interface WaypointPoint {
  id: string;        // ID unik waypoint (format: wp_[timestamp]_[rand])
  x: number;         // Titik belok X
  y: number;         // Titik belok Y
}
```

### 3.4. Skema Data Node Custom (`MindmapCustomNodeData`)
```typescript
export interface MindmapCustomNodeData extends Record<string, unknown> {
  id: string;
  label: string;                        // Judul konsep utama
  description?: string;                 // Deskripsi / ringkasan konsep
  category?: string;                    // Label kategori pada header kartu
  color: MindmapNodeColor;              // Warna preset
  customHex?: string;                   // Kode warna HEX kustom (misal: #84cc16)
  isRoot?: boolean;                     // Penanda apakah ini topik pusat (Depth 0)
  depth: number;                        // Kedalaman hierarki (0 = Root, 1 = Bab, dst.)
  width?: number;                       // Lebar kustom kartu dari resizer
  height?: number;                      // Tinggi kustom kartu dari resizer
  pageNumber?: number;                  // Rujukan halaman naskah PDF asli
  isExpandingAi?: boolean;              // Status pemuatan saat AI sedang memperluas cabang
  isReadOnly?: boolean;                 // Flag mode preview / edit

  // Callback interaksi
  onEditLabel: (id: string, newLabel: string) => void;
  onEditCategory?: (id: string, newCategory: string) => void;
  onEditDescription?: (id: string, newDescription: string) => void;
  onEditPageNumber?: (id: string, newPageNumber: number) => void;
  onChangeColor: (id: string, newColor: MindmapNodeColor, customHex?: string) => void;
  onOpenColorModal?: (id: string, currentColor: string, label: string) => void;
  onAddChild: (parentId: string) => void;
  onAddSibling?: (nodeId: string) => void;
  onDeleteNode: (id: string) => void;
  onExpandAiBranch?: (id: string) => void;
  onSelectForPdf?: (nodeData: MindmapCustomNodeData) => void;
}
```

### 3.5. Skema Struktur Hierarki Pohon (`MindmapHierarchyItem`)
Digunakan untuk representasi pohon JSON terstruktur dan komunikasi dengan AI:
```typescript
export interface MindmapHierarchyItem {
  id: string;
  label: string;
  description?: string;
  category?: string;
  color?: MindmapNodeColor;
  customHex?: string;
  width?: number;
  height?: number;
  pageNumber?: number;
  children?: MindmapHierarchyItem[];
}
```

### 3.6. Skema Penyimpanan & Ekspor Final (`MindmapExportData`)
Struktur data final yang disimpan ke database / LocalStorage dan dikirim ke generator PPTX:
```typescript
export interface MindmapExportData {
  title: string;
  edgeType?: MindmapEdgeType;
  generatedAt: string;
  nodes: {
    id: string;
    label: string;
    description?: string;
    category?: string;
    color: MindmapNodeColor;
    customHex?: string;
    position: { x: number; y: number };
    style?: { width?: number; height?: number };
    depth?: number;
    isRoot?: boolean;
    pageNumber?: number;
  }[];
  edges: {
    id: string;
    source: string;
    target: string;
    label?: string;                     // Label primer (backward-compatibility)
    labels?: EdgeTextLabel[];           // Daftar semua label relasi dalam garis
    waypoints?: { id: string; x: number; y: number }[]; // Titik sudut belokan
    sourceHandle?: string | null;       // Handle output ('top' | 'bottom' | 'left' | 'right')
    targetHandle?: string | null;       // Handle input
    type?: string;                      // Default: 'mindmapInteractive'
  }[];
}
```

---

## 4. Skema Komponen Node (`MindmapCustomNode`)

### 4.1. Arsitektur Handle Magnetik 4-Arah
Setiap kartu dilengkapi 4 buah handle magnetik (`ConnectionMode.Loose`):
* `top`: Handle atas (`Position.Top`)
* `bottom`: Handle bawah (`Position.Bottom`)
* `left`: Handle kiri (`Position.Left`)
* `right`: Handle kanan (`Position.Right`)

### 4.2. Algoritma Kontras Otomatis (WCAG YIQ Luminance Formula)
Memastikan kontras teks dan ikon di atas warna header selalu terbaca optimal:
$$\text{YIQ} = \frac{(R \times 299) + (G \times 587) + (B \times 114)}{1000}$$
* **Jika $\text{YIQ} \ge 140$ (Warna Terang)**:
  * Teks judul kategori & nomor halaman $\rightarrow$ `text-slate-900` (#0f172a / hitam)
  * Latar badge $\rightarrow$ `bg-black/15`
  * Seluruh tombol ikon $\rightarrow$ `text-slate-900`
* **Jika $\text{YIQ} < 140$ (Warna Gelap)**:
  * Teks judul kategori & nomor halaman $\rightarrow$ `text-white` (#ffffff / putih)
  * Latar badge $\rightarrow$ `bg-white/20`
  * Seluruh tombol ikon $\rightarrow$ `text-white`

---

## 5. Skema Garis Interaktif (`MindmapInteractiveEdge`)

### 5.1. Status Visual Garis
| Kondisi | Style Jalur | Animasi | Kontrol yang Muncul |
| :--- | :--- | :--- | :--- |
| **Tidak Dipilih (*Idle*)** | `strokeDasharray: '6 6'`, tebal 2.5px | Animasi mengalir linear (`xeenapsFlowDash`) | Label teks berlatar putih bersih |
| **Dipilih (*Selected*)** | `strokeDasharray: 'none'`, tebal 4px, Glow biru | Dijeda (*Paused*) | Tombol `+` di tengah segmen, Tuas geser sudut (*Waypoints*), Tombol Tong Sampah |

### 5.2. Penempatan Presisi Tombol `+` (*True Path Center*)
* **Garis Standar (0 Waypoint)**: Tepat 1 tombol `+` diletakkan di koordinat tengah jalur nyata (`lx, ly` dari `getSmoothStepPath`). Tidak ada tombol yang melayang di udara.
* **Garis dengan Waypoint**: Tepat 1 tombol `+` diletakkan di titik tengah antara setiap pasang waypoint $(P_i \rightarrow P_{i+1})$.
* **Menu Tambah Cepat**:
  * `⚪ Titik Belok`: Menancapkan simpul belokan baru yang bisa digeser 2D.
  * `💬 Teks Label`: Menempelkan badge label teks relasi baru.

### 5.3. Sistem Proteksi Anti-Tumpang Tindih (*Collision Avoidance*)
Saat label baru dibuat atau dipindahkan, sistem menerapkan radius penyangga minimum ($\ge 46\text{px}$):
```typescript
const MIN_OVERLAP_DIST = 46;
// Jika jarak antar elemen < MIN_OVERLAP_DIST, sistem otomatis menggeser koordinat
```
Hal ini menjamin teks relasi tidak akan pernah saling bertumpuk, menutupi titik belok, ataupun bertabrakan dengan tombol hapus garis.

---

## 6. Skema Ekspor Presentasi PPTX (`mindmapPptxService.ts`)

Format Microsoft PowerPoint (.pptx) dibangun menggunakan pustaka `pptxgenjs`:
1. **Slide 1: Cover Slide**
   * Background: `#004A74` (Brand Deep Navy)
   * Judul Dokumen, Subjudul Ilmiah, Cap Tanggal & Pembuat
2. **Slide 2 s/d N: Cabang Topik Utama**
   * Header Bar berwarna sesuai node cabang, dengan font adaptif otomatis (hitam jika cerah, putih jika gelap).
   * Menampilkan relasi konsep dari Root ke Cabang: `[Relasi: teks]`.
   * Daftar Sub-Cabang berpoin dengan menyertakan teks relasi garis masing-masing: `[Relasi: teks] Nama Sub-topik`.
3. **Slide Akhir: Peta Hubungan & Relasi Antar Konsep**
   * Muncul otomatis jika pengguna menambahkan teks relasi pada garis.
   * Merangkum seluruh relasi dengan format:
     $$\text{[Node Asal]} \;\xrightarrow{\;\text{Teks Relasi}\;}\; \text{[Node Tujuan]}$$

---

## 7. Diagram Alur Data & State Management

```mermaid
graph TD
    A[Naskah PDF Rujukan] -->|Ekstraksi AI| B[MindmapHierarchyItem]
    B -->|transformHierarchyToGraph| C[React Flow Nodes & Edges]
    C --> D[MindmapCanvas State]
    
    D -->|Drag / Edit / Add| E[Interactive Canvas]
    E -->|Update Waypoints| F[MindmapInteractiveEdge]
    E -->|Add / Move Labels| G[EdgeTextLabel Array]
    E -->|AI Branch Expand| H[Gemini AI Service]
    
    D -->|Simpan| I[MindmapExportData Payload]
    I -->|Ekspor PPTX| J[Slide Presentasi PPTX]
    I -->|Ekspor Grafis| K[File Gambar PNG / SVG]
    I -->|LocalStorage / Cloud| L[Persistent Storage]
```

---

*Dokumen ini dibuat secara resmi sebagai referensi arsitektur teknis dan panduan pemeliharaan sistem Mind Map Xeenaps PKM.*
