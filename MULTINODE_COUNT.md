# XEENAPS PKM — BLUEPRINT AKUNTANSI MULTI-NODE TIGRIS S3 (`MULTINODE_COUNT.md`)

> **Tujuan Dokumen:**  
> Mendokumentasikan rancangan terintegrasi penuh untuk pencatatan **lokasi node (`nodeId` + `url`)** dan **ukuran file (`size`)** di seluruh modul Xeenaps PKM yang menyimpan objek ke **Tigris Multi-Node S3** (`node-01`, `node-02`, `node-03`, dst.), **tanpa menambah kolom tabel database baru**, agar perhitungan `used_bytes` dan `object_count` pada tabel `storage_nodes` selalu presisi pada setiap operasi **Create, Update, dan Delete** (termasuk saat satu baris database memiliki aset campuran lintas beberapa akun/node Tigris).

---

## 1. Prinsip Dasar & Arsitektur 1-Cell Metadata (Nol Kolom DB Baru)

### 1.1 Mengapa Multi-Node Bisa Tercampur dalam 1 Baris?
Dalam pemakaian jangka panjang, sebuah node Tigris (`node-01`) dapat mencapai batas aman **4.5 GB** (`STORAGE_LOCK_BYTES = 4_500_000_000`), lalu user mengaktifkan node ekspansi **`node-02`**, kemudian **`node-03`**.  
Akibatnya, **di dalam 1 baris database yang sama** (contoh: 1 item `library_items`, 1 item `activities`, atau 1 catatan `notes`), aset-asetnya sangat mungkin tersebar di beberapa akun Tigris berbeda:
* File utama / PDF dibuat saat `node-01` aktif → tersimpan di **Tigris 1 (`node-01`)**.
* Audio / Visual / JSON shard dibuat atau di-update saat `node-02` aktif → tersimpan di **Tigris 2 (`node-02`)**.
* Lampiran tambahan dibuat saat `node-03` aktif → tersimpan di **Tigris 3 (`node-03`)**.

Oleh karena itu, **setiap aset S3 secara individual wajib membawa identitas node + ukuran filenya sendiri**, bukan menebak dari node yang sedang aktif sekarang.

### 1.2 Format 1-Cell pada Kolom `*NodeUrl` (`storage_node_url` / `storageNodeUrl` / `certificateNodeUrl` / `photoNodeUrl`)
Seluruh tabel di `/database/*.sql` yang memiliki kolom key S3 **sudah memiliki kolom pasangan `*NodeUrl`** di sebelahnya. Maka tidak perlu menambah kolom baru (`*_size_bytes` atau `*_node_id`):

* **Kolom `*_json_id` / `fileId` tetap murni menyimpan string S3 asset key** (contoh: `brainstorming_xxx.json` atau `176000000_doc.pdf`), sehingga:
  * Query SQL (`WHERE COALESCE(session_json_id, '') <> '' AND session_json_id !~ '^(local_|err_|insight_|stored_|blob:)'`) tetap berjalan 100% kompatibel.
  * Cache key IndexedDB (`libraryCacheService.ts`) dan `isValidS3AssetKey()` tidak berubah.
* **Kolom `storage_node_url` / `storageNodeUrl` / `certificateNodeUrl` / `photoNodeUrl` menyimpan JSON ringkas:**
  ```json
  {"url":"https://fly.storage.tigris.dev/xeenaps-2/note_abc_1730000.json","nodeId":"node-02","size":4820}
  ```
* **Backward Compatibility 100% untuk Data Lama (*Legacy*):**
  1. Jika cell berisi **plain URL** (`"https://fly.storage.tigris.dev/bucket/key"`), parser membacanya sebagai `{ url, nodeId: undefined, size: undefined }`.
  2. Jika cell berisi format lama `ProfileService` (`"TIGRIS_S3::https://..."` atau `"TIGRIS_S3"`), parser tetap membacanya dengan aman lalu memperbarui ke format JSON pada upload/update berikutnya.
  3. Jika cell berisi **JSON terstruktur** (`{"url":"...","nodeId":"node-02","size":4820}`), parser langsung mendapatkan `url`, `nodeId`, dan `size` dalam 1 kali baca tanpa request S3 tambahan.

### 1.3 Mengapa `nodeId` Eksplisit Wajib Disimpan (Bukan Hanya `url`)?
1. **Menghindari tabrakan nama bucket/endpoint:** Dua akun Tigris gratis berbeda memakai endpoint yang sama (`https://fly.storage.tigris.dev`), dan user bisa saja menamai bucket-nya dengan nama yang mirip atau identik. Menyimpan `nodeId` (`"node-01"`, `"node-02"`, `"node-03"`) memastikan aplikasi langsung memilih **pasangan `accessKeyId` + `secretAccessKey` milik akun Tigris yang benar** (`resolveConfigByNodeId(nodeId)`), lalu fallback ke `url` bila `nodeId` belum ada (data legacy).
2. **Mencegah salah target `storage_nodes` saat cold session:** Di `s3StorageService.ts`, fungsi `resolveNodeIdForConfig` sebelumnya akan mengembalikan nama bucket (`cleanBucket`) bila `memoryNodesCache` belum ter-hydrate, sehingga RPC `adjust_storage_node_usage(p_node_id, ...)` gagal menemukan baris `node-02` / `node-03`. Dengan `nodeId` eksplisit + `await ensureStorageNodesHydrated()`, target update ledger di `storage_nodes` selalu akurat.

### 1.4 Sub-Aset di Dalam JSONB (`storage_manifest`, `vault_items`, `attachments`, `audios`, `images`, `conceptVideos`)
* **`library_items.storage_manifest`** (`storageManifestService.ts`): sudah menyimpan `{ key, nodeId, nodeUrl, sizeBytes }` untuk 6 slot (`mainFile`, `extracted`, `explanation`, `mindmap`, `supporting`, `detailLegacy`).
* **Item di array JSONB** (`vault_items[]`, `attachments[]`, `audios[]`, `images[]`, `conceptVideos[]`):
  * Wajib menyimpan `{ ..., fileId, nodeId, nodeUrl / storageNodeUrl, sizeBytes / audioSizeBytes }` pada setiap upload baru.
  * Pembacaan presigned URL, penghapusan, dan pengurangan ledger tiap item dalam array memprioritaskan `item.nodeId` → fallback `item.nodeUrl` / `item.storageNodeUrl` → fallback `item.fileId`.

---

## 2. Siklus Hidup CRUD & Aturan Mutlak Ledger `storage_nodes`

Setiap operasi file/shard S3 di seluruh aplikasi wajib mengikuti alur transaksi berikut:

### 2.1 CREATE (Upload Baru)
1. Pastikan node sudah ter-hydrate (`await ensureStorageNodesHydrated()`).
2. `uploadFileToS3Node(file, targetConfig)` memeriksa gate 4.5 GB pada `targetNodeId`.
3. Lakukan `PUT` ke endpoint + bucket `targetNodeId`.
4. **Hanya jika `PUT` HTTP 2xx sukses:**
   * Panggil `adjust_storage_node_usage(targetNodeId, +file.size, +1)` di `storage_nodes`.
   * Kembalikan `{ fileId, storageNodeUrl, nodeId: targetNodeId, sizeBytes: file.size, status: 'success' }`.
5. Caller membungkus `{ url: storageNodeUrl, nodeId, size: sizeBytes }` ke cell `*NodeUrl` (atau item JSONB / `storage_manifest`) dan menyimpan ke PostgreSQL.
6. **Rollback Guard:** Jika penyimpanan record ke PostgreSQL gagal atau workflow di-abort user setelah `PUT` S3 sukses, caller **wajib segera menghapus file S3 yang baru dibuat** (`await deleteFileFromS3Node(..., { fileId, nodeId, sizeBytes })`) agar tidak ada *orphan object* maupun pembengkakan `used_bytes`.

### 2.2 UPDATE (Replace File / Menulis Ulang Shard JSON — Termasuk Lintas Node)
Skenario paling kritis: file/shard lama ada di **`node-01`** (`oldSize`), lalu saat di-edit, node aktif saat ini sudah pindah ke **`node-02`**.

1. Baca metadata aset lama dari cell DB sebelum overwrite:
   `oldMeta = parseStorageNodeCell(existing.storageNodeUrl)` → `{ oldUrl, oldNodeId, oldSize }`.
2. Upload file/shard baru ke node aktif saat ini (`uploadFileToS3Node` → menghasilkan `newFileId`, `newNodeUrl`, `newNodeId`, `newSize`):
   * Di Tigris `newNodeId` (`node-02`): `used_bytes += newSize`, `object_count += 1`.
3. Tulis metadata baru (`encodeStorageNodeCell({ url: newNodeUrl, nodeId: newNodeId, size: newSize })`) dan `newFileId` ke PostgreSQL:
   * Jika update ke PostgreSQL **gagal**: rollback dengan menghapus `newFileId` di `newNodeId` (`used_bytes node-02 -= newSize`, `object_count -= 1`), data lama tetap utuh.
4. Setelah PostgreSQL **sukses commit**:
   * Jalankan penghapusan shard/file lama di **`oldNodeId` / `oldUrl`** (`await deleteFileFromS3Node(oldKey, oldConfig, oldSize, oldNodeId)`).
   * Jika file lama memang di `node-01` dan `DELETE` S3 sukses: `used_bytes node-01 -= oldSize`, `object_count -= 1`.
   * Jika file lama dan file baru kebetulan di node yang sama (`node-02`): hasil bersih otomatis `used_bytes += (newSize - oldSize)` (naik jika lebih besar, turun jika lebih kecil) dan `object_count` tetap.

#### Kasus Khusus: Overwrite Key yang Sama (`updateTextFileInS3`)
Untuk endpoint test/overwrite di tempat dengan key yang sama (`PUT` menimpa objek existing):
1. Lakukan `HEAD` terlebih dahulu untuk mencatat `oldSize` di `targetNodeId`.
2. Lakukan `PUT` konten baru (`newSize`).
3. Hanya jika `PUT` sukses, update delta **`used_bytes += (newSize - oldSize)`** dengan **`p_delta_objects = 0`** pada `targetNodeId`.

### 2.3 DELETE (Hapus Item, Hapus Lampiran, atau Kosongkan Shard)
1. Baca metadata aset dari cell DB / JSONB / `storage_manifest`: `{ url, nodeId, size }`.
2. **Legacy Safety Net (Fallback `HEAD`):**
   * Jika `size` pada metadata DB valid (`> 0`), langsung gunakan `size` tersebut (**0 Class B/HEAD request tambahan ke Tigris**).
   * Jika data berasal dari rekaman lama sebelum pembaruan ini (`size === undefined` atau belum tercatat), lakukan **`await ensureStorageNodesHydrated()`**, tentukan `resolvedNodeId`, lalu jalankan 1x request **`HEAD`** ke S3 untuk mengambil `Content-Length` sebelum `DELETE`.
3. Jalankan `DELETE` ke bucket Tigris milik `resolvedNodeId`.
4. **Hanya jika `DELETE` HTTP 2xx/204 sukses:**
   * Panggil `adjust_storage_node_usage(resolvedNodeId, -deductBytes, -1)`.
   * Perbarui cache kuota lokal + `memoryNodesCache` untuk `resolvedNodeId`.
5. Gunakan **`await`** (bukan `void` fire-and-forget) pada proses delete kritis agar operasi `DELETE` dan pengurangan `used_bytes` benar-benar tuntas sebelum aksi UI selesai.

---

## 3. Audit Lengkap & Rencana Perbaikan Seluruh Modul (17 Titik Penyimpanan S3)

| No | Modul / Tabel DB | Kolom Asset & Lokasi Node+Size Saat Ini | Status Audit Saat Ini | Rencana Perbaikan Target |
| :---: | :--- | :--- | :--- | :--- |
| **1** | **`s3StorageService.ts` (Core Engine)** | `resolveS3ConfigForFile`, `resolveNodeIdForConfig`, `deleteFileFromS3Node`, `updateTextFileInS3`, `uploadBase64ToS3` | - `deleteFileFromS3Node` tidak memanggil `ensureStorageNodesHydrated()` dan langsung memakai `0` bila `sizeBytesHint` kosong.<br>- `updateTextFileInS3` tidak update `used_bytes`.<br>- `uploadBase64ToS3` membuang `fileId`, `nodeId`, dan `sizeBytes`. | - Tambah `parseStorageNodeCell` / `encodeStorageNodeCell` & `resolveS3Config({ nodeId, nodeUrl, fileKey })`.<br>- `deleteFileFromS3Node` menerima `meta` (`nodeId`, `nodeUrl`, `sizeBytes`), auto-hydrate node, dan fallback `HEAD` bila `sizeBytes` belum ada.<br>- `updateTextFileInS3` hitung delta `newBytes - oldBytes` (`deltaObjects = 0`).<br>- `uploadBase64ToS3` kembalikan `{ fileId, nodeId, nodeUrl, sizeBytes }`. |
| **2–13** | **12 Modul via `jsonShardHelper.ts`** (`brainstorming`, `tracer_projects`, `tracer_logs`, `tracer_references`, `tracer_finance`, `review_projects`, `library_study_cards`, `review_themes`, `teaching_items`, `publications`, `activities`, `saved_literature`) | `*_json_id` + `storage_node_url` / `storageNodeUrl` | - `writeJsonShard` (baris 66) & `deleteJsonShard` (baris 138) **tidak mengirim `sizeBytes` & `nodeId`** saat replace/delete → `used_bytes` berkurang `0`.<br>- `storage_node_url` hanya menyimpan string URL polos. | - `writeJsonShard` terima `previousNodeUrl` (yang berisi JSON `{url, nodeId, size}`), kembalikan `nodeUrl` berformat JSON `{url, nodeId, size}`, dan setelah upload baru sukses langsung `await` hapus shard lama menggunakan `{nodeUrl, nodeId, size}` lama.<br>- `deleteJsonShard` parse `{url, nodeId, size}` dari cell `storage_node_url` dan meneruskannya ke `deleteFileFromS3Node`.<br>- Seluruh 12 service caller tetap membaca URL via `parseStorageNodeCell` secara transparan. |
| **14** | **`notes`** (`NoteService.ts`, `NoteSupabaseService.ts`) | `note_json_id` + `storage_node_url` + `attachments[]` | - Replace & delete `noteJsonId` tidak mengirim `sizeBytes` → `used_bytes` berkurang `0`.<br>- `deleteNoteComplete` tidak fetch `noteJsonId` dari S3 saat cache lokal miss, sehingga lampiran `FILE` di dalam note bisa tertinggal yatim di S3. | - Encode `{url, nodeId, size}` ke `storage_node_url` pada simpan/update note.<br>- Saat edit/delete note, baca `{url, nodeId, size}` untuk menghapus `noteJsonId`.<br>- Pada `deleteNoteComplete`, jika `attachments` belum ada di memori/cache IDB, baca shard `noteJsonId` dari S3 dulu sebelum menghapusnya agar semua file lampiran ikut terhapus akurat per `nodeId` masing-masing. |
| **15** | **`consultations`** (`ConsultationService.ts`, `ConsultationSupabaseService.ts`) | `session_json_id` + `storage_node_url` | - `sessionSizeBytes` hanya hidup di state/localStorage, belum tersimpan di kolom DB. | - Simpan `{url, nodeId, size}` di `storage_node_url` saat `saveConsultationSession` dan parse saat `loadConsultationSessionPayload` / `deleteConsultationSession` / replace session lama. |
| **16** | **`library_learning_sessions`** (`LibraryLearningService.ts`, `LibraryLearningSupabaseService.ts`) | `session_json_id` + `storage_node_url` | - `sessionSizeBytes` tidak tersimpan di DB.<br>- Belum ada rollback bila upsert DB gagal setelah upload S3. | - Simpan `{url, nodeId, size}` di `storage_node_url`.<br>- Tambahkan rollback `deleteFileFromS3Node` jika `upsertLearningStateToSupabase` atau `upsertLearningSessionToSupabase` gagal. |
| **17** | **`activities` (Sertifikat) & `profiles` (Foto) & `library_items` (Cascade + Vault/Audio/Visual/Video)** | `certificateFileId` + `certificateNodeUrl`; `photoFileId` + `photoNodeUrl`; `storage_manifest` + `vault_items[]` / `audios[]` / `images[]` / `conceptVideos[]` | - Sertifikat Activity & Foto Profil tidak menyimpan `sizeBytes` maupun `nodeId`.<br>- `deleteLibraryItemCompletely` tidak membawa `sizeBytes`/`nodeId` dari child `consultations`, `notes`, `library_learning_sessions`, dan belum membongkar lampiran `FILE` dari child `notes`.<br>- `conceptVideoAiService` belum rollback audio bila dibatalkan/gagal simpan DB.<br>- Item `vault_items` / `attachments` / `audios` / `images` belum menyimpan `nodeId` secara eksplisit di semua titik upload. | - Sertifikat Activity & Foto Profil menyimpan `{url, nodeId, size}` di `certificateNodeUrl` & `photoNodeUrl` dan membacanya saat view/replace/delete.<br>- Setiap upload lampiran `vault_items`, `attachments`, `audios`, `images`, `conceptVideos` ikut menyertakan `nodeId` alongside `nodeUrl` & `sizeBytes`.<br>- `deleteLibraryItemCompletely` mem-parse `storage_node_url` milik child `consultations`, `notes`, `library_learning_sessions` serta memuat lampiran note bila perlu.<br>- `ConceptVideoGeneratorModal` / `conceptVideoAiService` melakukan rollback audio S3 bila gagal simpan/abort.<br>- Ganti pemanggilan `void delete*` menjadi ter-`await` pada alur hapus/replace. |

---

## 4. Perbaikan Pendukung yang Disepakati (Tanpa Migrasi Balik DB2 → DB1)

1. **Dual-DB Tetap Satu Arah (`DB #1 → DB #2`):** Tidak menambah fitur migrasi balik `DB #2 Neon → DB #1 Supabase`.
2. **Perbaikan Bug Koma pada Search Neon (`api/neon/query.ts`):**
   * `buildWhereClause` untuk filter `type: 'or'` tidak boleh sekadar `.split(',')`, melainkan mem-parse batas klausa antar kolom (`<col>.<op>.<val>`) secara aman (dan membersihkan karakter pemecah query di `BrainstormingSupabaseService.ts` / `TracerSupabaseService.ts`) sehingga kata kunci yang mengandung tanda koma tetap berjalan normal di mode 2 DB.
3. **Sinkronisasi Dokumentasi (`MAXIMIZE_DB.md:46`):** Memperbarui catatan `(maks 800 karakter)` di tabel Bab 1.2 menjadi `(maks 350 karakter)` agar konsisten penuh dengan implementasi aktual dan Bab 3.

---

## 5. Checklist Verifikasi Implementasi (Selesai & Terverifikasi)

- `[x]` Helper pusat `storageNodeMeta` (`parseStorageNodeMeta`, `encodeStorageNodeMeta`, backward-compatible plain URL & `TIGRIS_S3::...`) dibuat di layer service tanpa menambah kolom SQL baru.
- `[x]` `s3StorageService.ts` mendukung resolusi config & node ledger berbasis `nodeId` prioritas utama + `ensureStorageNodesHydrated()` + fallback `HEAD` untuk data lama tanpa `size` + delta update pada `updateTextFileInS3` + return lengkap pada `uploadBase64ToS3`.
- `[x]` `jsonShardHelper.ts` + seluruh 12 modul penggunanya menulis & membaca `{url, nodeId, size}` di `storage_node_url` / `storageNodeUrl` dan selalu mengirim metadata lengkap saat replace & delete.
- `[x]` `NoteService.ts`, `ConsultationService.ts`, `LibraryLearningService.ts`, `ActivityService.ts`, `ProfileService.ts`, `TeachingService.ts`, `PublicationService.ts`, `TracerService.ts`, `LibrarySupabaseService.ts`, dan `ConceptVideo` seluruhnya mencatat `nodeId + nodeUrl + sizeBytes`, melakukan rollback pada kegagalan/abort, dan meng-`await` cleanup S3.
- `[x]` Bug parser koma `.or()` di `api/neon/query.ts` dan catatan `MAXIMIZE_DB.md:46` diperbaiki, lalu verifikasi `npm run build` dan `npm run lint` lolos 100%.
