# Database Architecture Rule & Migration Standard (DatabaseRule)
*Panduan Arsitektur PostgreSQL Supabase, Idempotent DDL, Double-Layer Datetime, Audit Trail IANA Timezone, Indexing, dan Mitigasi Relasi Parent-Child CASCADE.*

---

## 1. Prinsip Utama: Idempotency & Safe Re-Runnable DDL (Aturan Wajib!)

Setiap skrip SQL yang ditulis di dalam folder `/database/` **WAJIB bersifat IDEMPOTENT (Aman dieksekusi berkali-kali tanpa error, baik tabel baru dibuat, sudah ada, ataupun kolomnya ditambah/diubah/dihapus)**.

### 1.1 Aturan Penulisan Tabel & Kolom:
1. **Membuat Tabel:** Selalu gunakan `CREATE TABLE IF NOT EXISTS nama_tabel (id ...);`
2. **Menambah Kolom:** Selalu gunakan `ALTER TABLE nama_tabel ADD COLUMN IF NOT EXISTS nama_kolom TIPE DEFAULT default_value;`
3. **Mengubah Tipe Kolom:** Gunakan sintaks aman:
   ```sql
   ALTER TABLE nama_tabel ALTER COLUMN nama_kolom TYPE TIPE_BARU USING nama_kolom::TIPE_BARU;
   ```
4. **Menghapus Kolom:** Selalu gunakan `ALTER TABLE nama_tabel DROP COLUMN IF EXISTS nama_kolom;`
5. **Membuat Index:** Selalu gunakan `CREATE INDEX IF NOT EXISTS nama_idx ON nama_tabel(kolom);`
6. **Membuat RLS Policy:** Selalu drop terlebih dahulu sebelum create agar tidak terjadi error *"policy already exists"*:
   ```sql
   ALTER TABLE nama_tabel ENABLE ROW LEVEL SECURITY;
   DROP POLICY IF EXISTS "Policy name" ON nama_tabel;
   CREATE POLICY "Policy name" ON nama_tabel FOR ALL USING (true);
   ```
7. **Membuat Trigger:** Selalu drop trigger terlebih dahulu:
   ```sql
   DROP TRIGGER IF EXISTS trg_nama ON nama_tabel;
   CREATE TRIGGER trg_nama ...
   ```

---

## 2. Mitigasi Relasi Parent-Child & Foreign Key CASCADE

Ketika memodifikasi skema tabel yang memiliki relasi Parent-Child:

### 2.1 Mengapa Terjadi Masalah?
- Jika Anda mencoba menghapus/mengubah Primary Key pada tabel Parent, PostgreSQL akan menolak karena ada *Foreign Key constraint* dari tabel Child yang mengunci.

### 2.2 Cara Mitigasi & Standar Penulisan Idempotent FK:
1. **Definisikan Constraint dengan Nama Eksplisit:**
   Gunakan nama constraint terstruktur, contoh: `fk_<child_table>_<parent_table>`.
2. **Sintaks Migrasi Foreign Key yang Aman:**
   ```sql
   -- 1. Hapus constraint lama jika ada (agar re-runnable)
   ALTER TABLE child_table DROP CONSTRAINT IF EXISTS fk_child_table_parent_table;

   -- 2. Pasang kembali constraint dengan ON DELETE CASCADE ON UPDATE CASCADE
   ALTER TABLE child_table 
       ADD CONSTRAINT fk_child_table_parent_table 
       FOREIGN KEY (parent_id) 
       REFERENCES parent_table(id) 
       ON DELETE CASCADE 
       ON UPDATE CASCADE;
   ```
3. **Efek Penghapusan Parent:**
   - Ketika baris data di Parent dihapus, seluruh data di tabel Child yang merujuk pada `parent_id` tersebut akan **otomatis ikut terhapus bersih (CASCADE)** tanpa meninggalkan data sampah (*orphaned rows*).

---

## 3. Standar Kolom Audit Trail & Double-Layer Datetime

Setiap tabel entitas utama wajib memiliki 8 kolom audit standar:
1. `created_datetime` (TIMESTAMPTZ) - Tanggal/waktu bisnis manual oleh user.
2. `updated_datetime` (TIMESTAMPTZ) - Pembaruan tanggal/waktu bisnis manual oleh user.
3. `created_at` (TIMESTAMPTZ DEFAULT NOW() NOT NULL) - Timestamp fisik database saat record dibuat.
4. `created_by` (TEXT DEFAULT 'admin-01') - User ID pembuat.
5. `created_timezone` (VARCHAR(64) DEFAULT 'Asia/Jakarta') - IANA Timezone saat data dibuat.
6. `updated_at` (TIMESTAMPTZ DEFAULT NOW() NOT NULL) - Timestamp fisik database saat record diupdate.
7. `updated_by` (TEXT DEFAULT 'admin-01') - User ID pengubah terakhir.
8. `updated_timezone` (VARCHAR(64) DEFAULT 'Asia/Jakarta') - IANA Timezone saat data diupdate.

---

## 4. Master Template Idempotent DDL Lengkap

```sql
-- ====================================================================
-- IDEMPOTENT MASTER DDL TEMPLATE (PARENT-CHILD CASCADE READY)
-- ====================================================================

-- 1. Parent Table: library_items
CREATE TABLE IF NOT EXISTS library_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Kolom Bisnis
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS type VARCHAR(32) DEFAULT 'Literature';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS category VARCHAR(64) DEFAULT 'General';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS topic TEXT;
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS authors TEXT[] DEFAULT '{}';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS isFavorite BOOLEAN DEFAULT FALSE;
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS isBookmarked BOOLEAN DEFAULT FALSE;

-- Kolom Audit Trail
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS created_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS updated_datetime TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS created_by TEXT DEFAULT 'admin-01';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS created_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS updated_by TEXT DEFAULT 'admin-01';
ALTER TABLE library_items ADD COLUMN IF NOT EXISTS updated_timezone VARCHAR(64) DEFAULT 'Asia/Jakarta';

-- Index Parent
CREATE INDEX IF NOT EXISTS idx_library_items_type ON library_items(type);
CREATE INDEX IF NOT EXISTS idx_library_items_created_at ON library_items(created_at DESC);

-- 2. Child Table: library_notes
CREATE TABLE IF NOT EXISTS library_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid()
);

-- Kolom Child
ALTER TABLE library_notes ADD COLUMN IF NOT EXISTS library_id UUID;
ALTER TABLE library_notes ADD COLUMN IF NOT EXISTS collection_title TEXT;
ALTER TABLE library_notes ADD COLUMN IF NOT EXISTS note_content TEXT;
ALTER TABLE library_notes ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW();
ALTER TABLE library_notes ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Idempotent Foreign Key CASCADE Setup
ALTER TABLE library_notes DROP CONSTRAINT IF EXISTS fk_library_notes_library_items;
ALTER TABLE library_notes 
    ADD CONSTRAINT fk_library_notes_library_items 
    FOREIGN KEY (library_id) 
    REFERENCES library_items(id) 
    ON DELETE CASCADE 
    ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS idx_library_notes_library_id ON library_notes(library_id);

-- RLS & Policies
ALTER TABLE library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE library_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public access on library_items" ON library_items;
CREATE POLICY "Public access on library_items" ON library_items FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Public access on library_notes" ON library_notes;
CREATE POLICY "Public access on library_notes" ON library_notes FOR ALL USING (true) WITH CHECK (true);
```
