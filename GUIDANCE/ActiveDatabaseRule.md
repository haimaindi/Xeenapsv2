# Active Database & Keep-Alive Architecture Guidance (ActiveDatabaseRule)
*Automated Daily Heartbeat & CRON System to Prevent Database Hibernation/Pausing.*

---

## 1. Latar Belakang & Masalah (Preventing Database Inactivity)

Platform database cloud (seperti Supabase tier gratis atau developer edition) memiliki kebijakan *scale-to-zero* atau *auto-pause* jika instance tidak menerima query baca/tulis (*inactivity period*) selama beberapa hari berturut-turut.

Ketika database ter-pause:
- Pengguna pertama yang mengakses aplikasi akan mengalami *cold-start delay* atau *connection timeout*.
- Akses API failover dan sinkronisasi berkas Google Apps Script (GAS) dapat terhambat.

---

## 2. Arsitektur Dual Keep-Alive (Multi-Layer Ping)

Untuk menjamin database PostgreSQL Supabase **selalu aktif 24/7/365**, diterapkan arsitektur dual keep-alive:

### 2.1 Layer 1: Serverless CRON Trigger (Setiap Pukul 02:00 Pagi)
* **Jadwal Eksekusi:** Pukul **02:00:00 (Waktu Lokal / Asia/Jakarta)** setiap hari.
* **Pelaksana:** Google Apps Script Time-Driven Trigger (atau Supabase `pg_cron` / GitHub Actions).
* **Aksi:** Mengirimkan *heartbeat query* berupa operasi **UPSERT** ke tabel khusus `ping_monitoring`.

### 2.2 Layer 2: Passive Client Heartbeat (On App Initialization)
* Saat user membuka aplikasi web (sesi pertama), frontend melakukan pengecekan/ping pasif ringan untuk memanaskan koneksi Supabase secara instan.

---

## 3. Spesifikasi Tabel `ping_monitoring`

### 3.1 Prinsip Single-Row (Zero Storage Bloat)
* **Aturan Mutlak:** Tabel `ping_monitoring` **HANYA MEMILIKI 1 BARIS DATA** dengan Fixed Primary Key: `'ping-singleton-01'`.
* **Metode Operasi:** Dilarang menggunakan `INSERT` murni tanpa penanganan konflik. **WAJIB** menggunakan operasi **UPSERT** (`INSERT ... ON CONFLICT (id) DO UPDATE`).
* **Efisiensi:** Ukuran tabel konstan (~1 KB) seumur hidup aplikasi, tidak menimbulkan overhead query atau konsumsi kuota penyimpanan.

### 3.2 Struktur Kolom

| Nama Kolom | Tipe Data | Keterangan |
| :--- | :--- | :--- |
| `id` | `TEXT PRIMARY KEY` | Nilai tetap: `'ping-singleton-01'`. |
| `service_name` | `TEXT` | Nama layanan target (e.g. `'Supabase PostgreSQL Keep-Alive'`). |
| `ping_source` | `VARCHAR(64)` | Asal eksekusi (e.g. `'CRON_GAS_02AM'`, `'CLIENT_HEARTBEAT'`). |
| `status` | `VARCHAR(32)` | Status kesehatan (e.g. `'ACTIVE'`, `'OK'`). |
| `response_time_ms` | `INTEGER` | Durasi eksekusi query dalam milidetik. |
| `last_ping_at` | `TIMESTAMPTZ` | Timestamp waktu ping (UTC ISO). |
| `last_ping_timezone`| `VARCHAR(64)` | IANA Identifier (e.g. `'Asia/Jakarta'`). |
| `metadata` | `JSONB` | Informasi tambahan (e.g. user agent, memory usage). |
| `created_at` | `TIMESTAMPTZ` | Waktu pembuatan record pertama. |
| `updated_at` | `TIMESTAMPTZ` | Waktu mutasi terakhir. |

---

## 4. Script Google Apps Script (GAS) Trigger Pukul 02:00 Pagi

Tambahkan fungsi berikut di project Apps Script Anda untuk menjalankan trigger harian otomatis:

```javascript
/**
 * Daily Keep-Alive Heartbeat for Supabase (Runs at 02:00 AM)
 */
function dailySupabaseKeepAlive() {
  var supabaseUrl = PropertiesService.getScriptProperties().getProperty("SUPABASE_URL");
  var supabaseKey = PropertiesService.getScriptProperties().getProperty("SUPABASE_ANON_KEY");
  
  if (!supabaseUrl || !supabaseKey) {
    Logger.log("Supabase credentials not found in Script Properties.");
    return;
  }
  
  var url = supabaseUrl + "/rest/v1/ping_monitoring?on_conflict=id";
  var payload = {
    id: "ping-singleton-01",
    service_name: "Supabase PostgreSQL Keep-Alive",
    ping_source: "CRON_GAS_02AM",
    status: "ACTIVE",
    last_ping_at: new Date().toISOString(),
    last_ping_timezone: "Asia/Jakarta",
    updated_at: new Date().toISOString()
  };
  
  var options = {
    method: "post",
    contentType: "application/json",
    headers: {
      "apikey": supabaseKey,
      "Authorization": "Bearer " + supabaseKey,
      "Prefer": "resolution=merge-duplicates"
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };
  
  var response = UrlFetchApp.fetch(url, options);
  Logger.log("Ping Response Code: " + response.getResponseCode());
}

/**
 * Setup Time-Driven Trigger (Runs daily at 02:00 AM)
 */
function setupDailyPingTrigger() {
  // Hapus trigger lama jika ada
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "dailySupabaseKeepAlive") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  
  // Buat trigger baru jam 2 pagi
  ScriptApp.newTrigger("dailySupabaseKeepAlive")
    .timeBased()
    .atHour(2)
    .everyDays(1)
    .inTimezone("Asia/Jakarta")
    .create();
    
  Logger.log("Daily Keep-Alive Trigger at 02:00 AM successfully scheduled.");
}
```

---

## 5. Standar Eksekusi di Frontend Service (`PingMonitoringService.ts`)

Di sisi TypeScript frontend, disediakan helper:
```typescript
import { executePingHeartbeat, getLatestPingStatus } from '@logic/services/PingMonitoringService';

// Kirim heartbeat
await executePingHeartbeat('CLIENT_HEARTBEAT');

// Ambil status kesehatan
const status = await getLatestPingStatus();
```
