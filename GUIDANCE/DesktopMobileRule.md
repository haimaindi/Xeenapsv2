# Desktop & Mobile Priority Architecture (DesktopMobileRule)
*Panduan Arsitektur Desktop-First, Dynamic Mobile-Friendly (Native Feel), Adaptive Viewport Engine, dan Anti-Zoom Protection.*

---

## 1. Prinsip Utama: Desktop-First dengan Transformasi Mobile Native

Aplikasi ini dibangun dengan paradigma **Desktop-First** yang bertransformasi secara dinamis menjadi pengalaman **Mobile Native yang Ringkas & Halus**:

1. **Desktop-First Powerhouse ($\ge 1024\text{px}$):**
   - Ruang kerja maksimal: multi-kolom, split-panel, sidebar persisten, dan visualisasi data lengkap.
2. **Compact & Native-Feel Mobile ($< 768\text{px}$):**
   - Mengadopsi antarmuka aplikasi native: single-column layout, bottom sheets yang nyaman dijangkau jempol (*thumb zone*), card-based layout, dan navigasi ringkas.
3. **Adaptive Breakpoints:**
   - Komponen UI dapat beradaptasi secara dinamis melalui custom hook `useViewport()` dan utilitas Tailwind responsif (`sm:`, `md:`, `lg:`, `xl:`).
4. **Strict Anti-Zoom Invariant (Locked Viewport):**
   - Halaman **tidak boleh dapat di-zoom in atau di-zoom out** oleh gesture pengguna maupun auto-focus input form di mobile.

---

## 2. Breakpoint Matrix & Device Taxonomy

| Tipe Device | Rentang Lebar Layar | Status Boolean `useViewport()` | Karakteristik UI |
| :--- | :--- | :--- | :--- |
| **Mobile / Compact** | $< 768\text{px}$ | `isMobile: true`, `isCompact: true`, `isDesktop: false` | Single-column, Card view, Drawer / Bottom-sheet, Bottom-bar |
| **Tablet / Medium** | $768\text{px} - 1023\text{px}$ | `isTablet: true`, `isMedium: true`, `isDesktop: false` | 2-column grid, collapsible sidebar, compact table |
| **Desktop / Wide** | $\ge 1024\text{px}$ | `isDesktop: true`, `isWide: true`, `isMobile: false` | Full sidebar, Multi-column, data table lengkap, split pane |

---

## 3. Implementasi Standar: Custom Hook `useViewport`

Gunakan custom hook `useViewport` di `src/logic/hooks/useViewport.ts` untuk conditional logic di komponen:

```tsx
import React from 'react';
import { useViewport } from '@logic/hooks/useViewport';

export const MyAdaptiveComponent: React.FC = () => {
  const { isDesktop, isTablet, isMobile, width } = useViewport();

  return (
    <div className="w-full">
      {/* 1. Kondisional Desktop: Tabel Data Lengkap */}
      {isDesktop && (
        <table className="w-full">
          {/* Multi-column headers */}
        </table>
      )}

      {/* 2. Kondisional Mobile: Compact Cards */}
      {isMobile && (
        <div className="flex flex-col space-y-3">
          {/* Card item compact dengan touch-target nyaman */}
        </div>
      )}
    </div>
  );
};
```

---

## 4. Standar Anti Zoom-In / Zoom-Out (Locked Viewport)

Untuk memastikan pengalaman menyerupai native app tanpa zoom yang merusak layout:

1. **Meta Viewport Standar (`index.html`):**
   ```html
   <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, shrink-to-fit=no">
   ```
2. **CSS Touch-Action Rules (`index.css`):**
   - Menghilangkan gesture pinch-to-zoom dan double-tap zoom:
     ```css
     html, body {
       touch-action: pan-x pan-y;
       -webkit-text-size-adjust: 100%;
       text-size-adjust: 100%;
     }
     ```
3. **Input Font Size Rule:**
   - Semua input form di mobile wajib memiliki ukuran font minimal `16px` / `1rem` untuk mencegah auto-zoom oleh iOS Safari saat input di-tap.

---

## 5. Pola Adaptif Komponen (Pattern Adaptation)

| Pola UI | Perilaku di Desktop | Perilaku di Mobile |
| :--- | :--- | :--- |
| **Data Display** | Tabel multi-kolom dengan sort & filter bar horizontal. | Vertical Stack Cards dengan summary chip ringkas. |
| **Dialog / Modal** | Centered modal dialog dengan backdrop blur. | Bottom Drawer / Slide-over sheet. |
| **Navigasi Utama** | Left Sidebar tetap (*expanded* / *mini*). | Header ringkas dengan Drawer & Bottom Navigation Bar. |
| **Action Buttons** | Tombol teks + ikon di sudut kanan atas. | Floating Action Button (FAB) atau Full-width Sticky Bottom Button. |
