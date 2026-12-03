# Optimistic UI & Silent CRUD Architecture (OptimisticUpdateRule)
*Panduan Arsitektur Zero-Latency UI, Instant CRUD State Management, Background Silent Sync, dan Auto-Rollback Strategy.*

---

## 1. Filosofi Utama: Zero-Latency User Experience

Pada standar aplikasi modern kelas dunia (seperti Linear, Notion, dan Superhuman), pengalaman pengguna dirancang tanpa hambatan loading:

1. **State First, Network Second:**
   - Ketika user melakukan tindakan (Tambah, Edit, Hapus, Bookmark, Toggle Status), antarmuka UI **wajib merespons dalam 0 milidetik (instan)** dengan memperbarui state lokal terlebih dahulu.
2. **Silent Background Sync:**
   - Semua request jaringan ke Supabase atau backend berjalan sepenuhnya di belakang layar (*silent*) tanpa menampilkan *blocking loading modal* atau *spinner* yang mengganggu flow kerja pengguna.
3. **Safe Auto-Rollback on Failure:**
   - Jika request jaringan gagal (koneksi terputus atau error server), sistem secara otomatis mengembalikan (*rollback*) state lokal ke kondisi semula dan memberikan notifikasi yang bersahabat.

---

## 2. Standar Penanganan 4 Operasi CRUD Optimistic

```
[User Action] 
     │
     ├──► 1. Buat Snapshot State Sebelumnya (Backup)
     ├──► 2. Update Local State Seketika (0 ms - Layar Berubah)
     │
     └──► 3. Background Request ke Supabase (Silent)
               │
               ├──► [BERHASIL] ──► Sinkronkan Server Data / Update ID Final
               └──► [GAGAL]    ──► Auto-Rollback ke Snapshot + Trigger Error Callback
```

### 2.1 Optimistic Create (`performCreate`)
- **Proses:**
  1. Generate ID sementara (misal `temp-${Date.now()}` atau UUID v4).
  2. Sisipkan item baru ke paling atas daftar (`[newItem, ...prevItems]`).
  3. Kirim request `INSERT` ke database di background.
  4. Begitu server merespons sukses, ganti ID sementara dan timestamp dengan data resmi dari database secara senyap.
  5. Jika gagal, hapus item sementara dari list.

### 2.2 Optimistic Update (`performUpdate`)
- **Proses:**
  1. Simpan snapshot data sebelum perubahan.
  2. Modifikasi objek target di dalam array lokal seketika.
  3. Kirim request `UPDATE` / `PATCH` ke database di background.
  4. Jika gagal, kembalikan objek ke snapshot semula.

### 2.3 Optimistic Delete (`performDelete`)
- **Proses:**
  1. Simpan salinan item yang akan dihapus beserta indeks posisinya.
  2. Filter keluar (*remove*) item dari array lokal seketika (item langsung lenyap dari layar).
  3. Kirim request `DELETE` ke database di background.
  4. Jika gagal, kembalikan item ke posisi indeks aslinya.

### 2.4 Optimistic Batch / Bulk (`performBatch`)
- **Proses:**
  1. Melakukan aksi massal (misal: arsipkan 5 item terpilih sekaligus).
  2. Snapshot seluruh array, lakukan mutasi massal lokal, kirim batch query, dan rollback jika terjadi kegagalan jaringan.

---

## 3. Implementasi Standar: Custom Hook `useOptimisticUpdate`

Gunakan hook standar di `src/logic/hooks/useOptimisticUpdate.ts`:

```tsx
import React from 'react';
import { useOptimisticUpdate } from '@logic/hooks/useOptimisticUpdate';
import { updateLibraryItemInSupabase, deleteLibraryItemInSupabase } from '@logic/services/LibrarySupabaseService';

export const MyComponent: React.FC = () => {
  const [items, setItems] = React.useState<MyItem[]>([]);
  const { performCreate, performUpdate, performDelete } = useOptimisticUpdate<MyItem>();

  // 1. Optimistic Favorite Toggle (0 ms response)
  const handleToggleFavorite = async (item: MyItem) => {
    await performUpdate({
      items,
      setItems,
      targetId: item.id,
      updater: (old) => ({ ...old, isFavorite: !old.isFavorite }),
      syncAction: async () => {
        await updateLibraryItemInSupabase(item.id, { isFavorite: !item.isFavorite });
      },
      onError: (err) => console.error('Gagal update favorit:', err),
    });
  };

  // 2. Optimistic Delete (0 ms response)
  const handleDeleteItem = async (itemId: string) => {
    await performDelete({
      items,
      setItems,
      targetId: itemId,
      syncAction: async () => {
        await deleteLibraryItemInSupabase(itemId);
      },
      onError: (err) => console.error('Gagal menghapus item:', err),
    });
  };

  return <div>{/* Render UI */}</div>;
};
```

---

## 4. Keuntungan Arsitektur Ini
- **Kecepatan Persepsi (Perceived Performance):** Aplikasi terasa instan dan responsif.
- **Hemat Kuota & Daya:** Tidak ada polling berlebih atau re-fetch seluruh halaman setelah mutasi tunggal.
- **Konsistensi Data:** Didukung auto-rollback saat jaringan offline/flaky.
