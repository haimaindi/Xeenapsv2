# Time & Timezone Architecture Rule (TimeRule)
*Unified Standard for Device-Centric Datetime, IANA Timezone Tracking, and Cross-Module Synchronization.*

---

## 1. Prinsip Utama (Core Principles)

### 1.1 Device-Centric Datetime & Timezone
* **Sumber Kebenaran Waktu Klien:** Aplikasi wajib mengambil waktu dan zona waktu secara dinamis dari **perangkat (device) pengguna** saat runtime via standard Web API:
  - Timezone: `Intl.DateTimeFormat().resolvedOptions().timeZone` (IANA Timezone identifier, contoh: `'Asia/Jakarta'`, `'Asia/Makassar'`, `'Europe/London'`, `'America/New_York'`).
  - Current Time: `new Date().toISOString()`.
* **Larangan Hardcoding Zona Waktu:** Dilarang keras melakukan *hardcoding* offset waktu (seperti `+07:00` atau string `'WIB'/'WITA'/'WIT'`) di dalam kode logika atau UI.

---

## 2. Standard Penyimpanan Data (Storage Standards)

| Kategori Data | Format Penyimpanan | Contoh | Keterangan |
| :--- | :--- | :--- | :--- |
| **System Timestamp** | `TIMESTAMPTZ` (UTC ISO 8601) | `2026-09-25T08:44:05.123Z` | Disimpan dalam UTC, dikonversi saat ditampilkan. |
| **Business Manual Date** | `YYYY-MM-DD` atau ISO String | `2026-09-25` | Untuk tanggal agenda, perkuliahan, atau publikasi. |
| **Audit Timezone Identifier** | `VARCHAR(64)` (IANA ID) | `'Asia/Jakarta'` | Mencatat lokasi zona waktu asli pengguna saat transaksi. |

---

## 3. Standard Presentasi & UI (Presentation Layer)

1. **Konversi Waktu Tampilan:**
   - Semua data bertipe timestamp UTC yang ditampilkan kepada pengguna **WAJIB** dikonversi ke waktu lokal perangkat pengguna.
2. **Formatting Helper Terpusat (DRY Principle):**
   - Dilarang membuat fungsi format tanggal berulang di dalam komponen UI.
   - Gunakan utility terpusat di `@logic/utils/timeUtils`:
     - `getUserTimezone()`: Mengembalikan IANA timezone perangkat.
     - `getCurrentDeviceISO()`: Mengembalikan waktu perangkat saat ini dalam ISO UTC.
     - `formatUserDateTime(isoString)`: Menampilkan tanggal & jam format lokal (e.g., `25 Sep 2026, 15:44`).
     - `formatUserDate(isoString)`: Menampilkan tanggal format lokal (e.g., `25 Sep 2026`).
     - `formatUserTime(isoString)`: Menampilkan jam & menit lokal (e.g., `15:44`).
     - `getRelativeTime(isoString)`: Menampilkan selisih waktu manusiawi (e.g., `Baru saja`, `5 menit yang lalu`, `Kemarin`).

---

## 4. Penggunaan di Seluruh Modul Aplikasi

### 4.1 Modul Perkuliahan & Pengajaran (Teaching)
* **Status Sesi Otomatis:** Perhitungan status sesi perkuliahan (*Upcoming*, *Ongoing*, *Completed*) dihitung berdasarkan perbandingan antara `teachingDate` + `startTime`/`endTime` dengan waktu perangkat user saat ini (`new Date()`).
* **Pencatatan Presensi & Log:** Waktu mulai aktual (`actualStartTime`) dan selesai (`actualEndTime`) dicatat langsung dari jam perangkat user.

### 4.2 Modul Kegiatan & Portofolio (Activities)
* **Validasi Rentang Waktu:** Validasi `startDate` dan `endDate` menggunakan waktu lokal perangkat user.
* **Timeline Sort & Filter:** Pengurutan kegiatan aktif vs lampau mengacu pada kalender lokal perangkat.

### 4.3 Modul Riset & Tracer (Research & Tracer Projects)
* **Tracer Logs:** Catatan perkembangan harian otomatis menyematkan timestamp perangkat user.
* **Finance Logs:** Catatan arus kas/keuangan menyematkan tanggal dan jam transaksi riil perangkat user.

### 4.4 Modul Transaksi & Kolaborasi (Sharbox & Colleague)
* **Transaction Timestamp:** Waktu pengiriman referensi / sharebox mencatat jam lokal perangkat dan disimpan dalam UTC beserta `created_timezone`.

### 4.5 Audit Trail (DatabaseRule Integration)
* Setiap mutasi data (Create/Update) menyertakan:
  - `created_datetime` / `updated_datetime`
  - `created_timezone` / `updated_timezone` (didapat dari `getUserTimezone()`).

---

## 5. Ringkasan API Utility (`src/logic/utils/timeUtils.ts`)

```typescript
import { 
  getUserTimezone, 
  getCurrentDeviceISO, 
  formatUserDateTime, 
  formatUserDate, 
  formatUserTime, 
  getRelativeTime 
} from '@logic/utils';

// Mendapatkan zona waktu perangkat user
const tz = getUserTimezone(); // e.g. "Asia/Jakarta"

// Mendapatkan waktu ISO saat ini
const nowIso = getCurrentDeviceISO();

// Format tampilan lokal
const displayDate = formatUserDate(nowIso); // e.g. "25 Sep 2026"
const displayTime = formatUserTime(nowIso); // e.g. "15:44"
const relative = getRelativeTime(nowIso);   // e.g. "Baru saja"
```
