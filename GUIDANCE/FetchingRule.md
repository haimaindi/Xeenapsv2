# Data Fetching & Lazy Loading Architecture (FetchingRule)
*Panduan Arsitektur Fetching Terpusat, Dynamic Limit Registry, Supabase Range Query, dan Lazy Loading Hooks.*

---

## 1. Prinsip Utama: Anti-Overfetching & Dynamic Lazy Loading

Untuk menjamin performa aplikasi tetap cepat, memori browser hemat, dan efisiensi kuota database (terutama di PostgreSQL Supabase):

1. **Dilarang Fetching Seluruh Data Sekaligus:**
   - Dilarang keras melakukan query `SELECT *` tanpa batas (`limit`/`range`) pada tabel-tabel utama yang berpotensi memiliki banyak data.
2. **Lazy Loading On-Demand:**
   - Data dimuat secara bertahap (*batch by batch* / *chunk by chunk*) sesuai kebutuhan halaman/modul saat pengguna menjelajah (scroll atau klik load more).
3. **Pusat Pengaturan Terpadu (Single Source of Truth):**
   - Batas jumlah data yang di-load dalam sekali request **TIDAK BOLEH di-hardcode** sembarangan di dalam komponen UI atau service terpisah.
   - Semua batasan wajib dikonfigurasi dan dipusatkan di **`src/logic/services/fetchingCenter.ts`**.

---

## 2. Struktur Pusat Pengaturan: `fetchingCenter.ts`

### 2.1 Konfigurasi Registry (`PAGE_FETCH_LIMITS`)
Setiap halaman atau modul memiliki batas fetch (*page size*) yang dinamis:

| Key Halaman / Modul | Default Limit | Keterangan |
| :--- | :--- | :--- |
| `DEFAULT` | **20** | Fallback otomatis jika sebuah halaman lupa didaftarkan. |
| `dummypage` | **10** | Halaman dummy untuk pengujian lazy loading. |
| `DaftarAkun` | **15** | Modul manajemen akun/pengguna. |
| `Library` | **25** | Modul koleksi literatur & referensi. |
| `Activities` | **20** | Log aktivitas dan Tri Dharma. |
| `Teaching` | **20** | Sesi ajar dan perkuliahan. |
| `Tracer` | **15** | Roadmap dan task riset. |

### 2.2 Helper Perhitungan Range
`fetchingCenter.ts` menyediakan helper standar:
- `getPageFetchLimit(pageKey?: PageFetchKey): number`
- `calculateFetchRange(pageKey: PageFetchKey, pageNumber: number): { from: number; to: number; limit: number }`

Contoh perhitungan Supabase `.range(from, to)`:
- Halaman 1 (`pageNumber = 1`, limit 10): `from = 0`, `to = 9` (Total 10 data)
- Halaman 2 (`pageNumber = 2`, limit 10): `from = 10`, `to = 19` (Total 10 data)

---

## 3. Standar Implementasi di Service / Supabase Client

Ketika membuat fungsi fetching di `src/logic/services/`:

### Standar Wajib: Pola Lookahead (`limit + 1` / Non-Full Table Scan)
Gunakan pola **Lookahead Pagination** (lihat juga `GUIDELINE/LOOKAHEAD_PAGINATION_GUIDELINE.md`) tanpa `COUNT(*)` agar performa tetap stabil hingga jutaan baris:

```typescript
import { getPageFetchLimit } from './fetchingCenter';
import { getSupabase } from './supabaseClient';

export const fetchModuleDataPaginated = async (
  pageKey: string,
  pageNumber: number = 1
) => {
  const supabase = getSupabase();
  if (!supabase) return { data: [], hasMore: false, pageNumber, limit: 25 };

  const limit = getPageFetchLimit(pageKey);
  const from = (Math.max(1, pageNumber) - 1) * limit;
  const to = from + limit; // Mengambil limit + 1 baris (mis. 26 baris untuk limit 25)

  const { data, error } = await supabase
    .from('nama_tabel')
    .select('*')
    .order('created_at', { ascending: false })
    .order('id', { ascending: true })
    .range(from, to);

  if (error) {
    console.error(`[FetchingCenter] Error fetching ${pageKey}:`, error);
    return { data: [], hasMore: false, pageNumber, limit };
  }

  const rows = data || [];
  const hasMore = rows.length > limit;

  return {
    data: hasMore ? rows.slice(0, limit) : rows,
    hasMore,
    pageNumber,
    limit,
  };
};
```

---

## 4. Standar Penggunaan di Frontend via Custom Hook `useLazyFetch`

Gunakan custom hook `useLazyFetch` di `src/logic/hooks/useLazyFetch.ts` untuk menangani state lazy loading secara elegan:

```tsx
import React from 'react';
import { useLazyFetch } from '@logic/hooks/useLazyFetch';
import { fetchModuleDataPaginated } from '@logic/services/myService';

export const DaftarAkunPage: React.FC = () => {
  const {
    items,
    isLoading,
    isLoadingMore,
    hasMore,
    loadMore,
    refresh
  } = useLazyFetch({
    pageKey: 'DaftarAkun',
    fetcher: (page) => fetchModuleDataPaginated('DaftarAkun', page)
  });

  return (
    <div>
      {/* List Render */}
      {items.map((item) => (
        <div key={item.id}>{item.title}</div>
      ))}

      {/* Trigger Load More / Infinite Scroll */}
      {hasMore && (
        <button 
          onClick={loadMore} 
          disabled={isLoadingMore}
        >
          {isLoadingMore ? 'Memuat data...' : 'Muat Lebih Banyak'}
        </button>
      )}
    </div>
  );
};
```

---

## 5. Cara Menambahkan Halaman Baru di Masa Depan

Jika ada halaman baru (misalnya `DaftarPublikasi.tsx`):
1. Buka `src/logic/services/fetchingCenter.ts`.
2. Tambahkan nama halaman ke tipe `PageFetchKey` dan dictionary `PAGE_FETCH_LIMITS`:
   ```typescript
   export const PAGE_FETCH_LIMITS: Record<string, number> = {
     DEFAULT: 20,
     dummypage: 10,
     DaftarAkun: 15,
     DaftarPublikasi: 12, // <-- Konfigurasi baru
   };
   ```
3. Jika halaman baru tidak didaftarkan, sistem secara otomatis dan aman menggunakan nilai `DEFAULT` (20 data per batch).
