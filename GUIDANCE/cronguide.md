# Panduan Multi-Layer Keep-Alive Database (Cron & Ping Guide)
*Strategi 3-Layer Failover Gratis Selamanya untuk Mencegah Auto-Pause Supabase.*

---

## 1. Perbedaan Mendasar: Apa Itu Ping vs Cron?

Agar tidak tertukar, berikut perbedaan konsepnya:

| Parameter | **CRON** (Sang Pemicu / Alarm Waktu) | **PING** (Aksi / Ketukan Pintu) |
| :--- | :--- | :--- |
| **Analogi Sederhana** | Jam weker yang disetel berbunyi setiap jam **02:00 pagi**. | Gerakan tangan Anda **mengetuk pintu** kamar agar orang di dalam bangun. |
| **Definisi Teknis** | Mekanisme penjadwal waktu otomatis (*time-based task scheduler*) di sistem operasi/cloud. | Pengiriman sinyal data/request HTTP ringan untuk memeriksa dan mengaktifkan respon server. |
| **Peran di Xeenaps** | **Jadwal Jam 02:00 Pagi**: Siapa yang bertugas menjalankan perintah (Supabase `pg_cron`, Cloudflare, Vercel, Cron-Job.org). | **Query UPSERT**: Data kecil yang dikirim ke tabel `ping_monitoring` agar Supabase tidak tertidur. |

> **Kesimpulan Singkat:** **CRON** adalah jadwalnya (alarm waktu), sedangkan **PING** adalah aksi pengiriman datanya.

---

## 2. Analisis Arsitektur 3-Layer Failover

Menggabungkan 3 layer (Internal Supabase + Edge Worker/Vercel + External Cron-Job.org) adalah **strategi Redundant Fail-Safe Terbaik**:

```
[Layer 1: Supabase pg_cron] ------> (Internal DB Heartbeat)
[Layer 2: Cloudflare / Vercel] ---> (Edge Inbound HTTP Ping) ---> [Tabel ping_monitoring]
[Layer 3: Cron-Job.org] ----------> (External Fallback Ping)
```

### Apakah Ada Kelemahannya?
* **Kelemahan Penyimpanan?** **TIDAK ADA**. Karena tabel `ping_monitoring` menggunakan metode **Single-Row UPSERT** (hanya menimpa baris yang sama dengan `id = 'ping-singleton-01'`), ukuran database tetap konstan (~1 KB) meskipun di-ping ribuan kali.
* **Kelemahan Biaya?** **0 RUPIAH (100% GRATIS SELAMANYA)**. Semua platform (Cloudflare Free 100k req/day, Vercel Free Cron, Cron-Job.org, Supabase) berada di bawah batas kuota gratis.
* **Kelebihan Utama:** Jika salah satu layanan sedang down/maintenance, layer lainnya tetap membangunkan database secara otomatis.

---

## 3. Panduan Setup Lengkap Per Layer

---

### 🔹 LAYER 1: Internal Supabase (`pg_cron`)
*Menjaga database tetap aktif dari dalam engine PostgreSQL.*

1. Buka dashboard Supabase project Anda.
2. Masuk ke menu **SQL Editor**.
3. Jalankan skrip SQL berikut:

```sql
-- 1. Aktifkan ekstensi pg_cron
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- 2. Jadwalkan cron setiap jam 02:00 WIB (19:00 UTC)
SELECT cron.schedule(
    'daily-supabase-ping-02am',
    '0 19 * * *',
    $$
    INSERT INTO ping_monitoring (
        id, 
        service_name, 
        ping_source, 
        status, 
        last_ping_at, 
        last_ping_timezone, 
        updated_at
    ) VALUES (
        'ping-singleton-01', 
        'Supabase PostgreSQL Keep-Alive', 
        'SUPABASE_PG_CRON_02AM', 
        'ACTIVE', 
        NOW(), 
        'Asia/Jakarta', 
        NOW()
    ) ON CONFLICT (id) DO UPDATE SET 
        ping_source = 'SUPABASE_PG_CRON_02AM',
        status = 'ACTIVE',
        last_ping_at = NOW(),
        last_ping_timezone = 'Asia/Jakarta',
        updated_at = NOW();
    $$
);
```

---

### 🔹 LAYER 2 (Pilihan A): Cloudflare Workers (Edge Cron Trigger)
*Paling direkomendasikan untuk produksi. 100% Gratis & Uptime 99.99%.*

1. Buka [dash.cloudflare.com](https://dash.cloudflare.com) > **Workers & Pages** > **Create Application** > **Create Worker**.
2. Beri nama worker: `xeenaps-keepalive`.
3. Masukkan kode berikut:

```javascript
export default {
  // Dipicu otomatis oleh Cloudflare Cron Trigger
  async scheduled(event, env, ctx) {
    const SUPABASE_URL = env.SUPABASE_URL || "https://YOUR_PROJECT_ID.supabase.co";
    const SUPABASE_KEY = env.SUPABASE_ANON_KEY || "YOUR_SUPABASE_ANON_KEY";

    const endpoint = `${SUPABASE_URL}/rest/v1/ping_monitoring?on_conflict=id`;
    
    const payload = {
      id: "ping-singleton-01",
      service_name: "Supabase PostgreSQL Keep-Alive",
      ping_source: "CLOUDFLARE_WORKER_02AM",
      status: "ACTIVE",
      last_ping_at: new Date().toISOString(),
      last_ping_timezone: "Asia/Jakarta",
      updated_at: new Date().toISOString()
    };

    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates"
      },
      body: JSON.stringify(payload)
    });

    console.log(`Cloudflare Ping Status: ${response.status}`);
  }
};
```

4. Masuk ke tab **Settings** > **Triggers** > **Cron Triggers** > **Add Cron Trigger**.
5. Masukkan ekspresi: `0 19 * * *` (Jam 19:00 UTC = 02:00 WIB).

---

### 🔹 LAYER 2 (Pilihan B): Vercel Cron Jobs (Jika Deploy di Vercel)
*Otomatis berjalan bersama aplikasi frontend di Vercel.*

1. Di file `vercel.json` repository Anda:
```json
{
  "crons": [
    {
      "path": "/api/cron-ping",
      "schedule": "0 19 * * *"
    }
  ]
}
```

2. Buat file API route di serverless Vercel (misal `/api/cron-ping.ts`):
```typescript
import type { VercelRequest, VercelResponse } from '@vercel/node';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const SUPABASE_URL = process.env.VITE_SUPABASE_URL;
  const SUPABASE_KEY = process.env.VITE_SUPABASE_ANON_KEY;

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return res.status(500).json({ error: 'Missing Supabase credentials' });
  }

  const response = await fetch(`${SUPABASE_URL}/rest/v1/ping_monitoring?on_conflict=id`, {
    method: 'POST',
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'resolution=merge-duplicates'
    },
    body: JSON.stringify({
      id: 'ping-singleton-01',
      service_name: 'Supabase PostgreSQL Keep-Alive',
      ping_source: 'VERCEL_CRON_02AM',
      status: 'ACTIVE',
      last_ping_at: new Date().toISOString(),
      last_ping_timezone: 'Asia/Jakarta',
      updated_at: new Date().toISOString()
    })
  });

  return res.status(200).json({ success: response.ok, status: response.status });
}
```

---

### 🔹 LAYER 3: Cron-Job.org (External Fallback Guard)
*Layanan web gratis tanpa perlu deploy kode apa pun.*

1. Daftar gratis di [cron-job.org](https://cron-job.org).
2. Klik **Create Cronjob**.
3. Pengaturan:
   - **Title:** `Xeenaps Supabase Keep-Alive`
   - **URL:** `https://YOUR_PROJECT_ID.supabase.co/rest/v1/ping_monitoring?on_conflict=id`
   - **Request Method:** `POST`
   - **Schedule:** Pilih *Every day* pada pukul `02:05` (Timezone: `Asia/Jakarta (WIB)`).
   - **HTTP Headers (Tab Headers):**
     - `apikey`: `[MASUKKAN_ANON_KEY_SUPABASE]`
     - `Authorization`: `Bearer [MASUKKAN_ANON_KEY_SUPABASE]`
     - `Content-Type`: `application/json`
     - `Prefer`: `resolution=merge-duplicates`
   - **Request Body:**
     ```json
     {
       "id": "ping-singleton-01",
       "service_name": "Supabase PostgreSQL Keep-Alive",
       "ping_source": "CRON_JOB_ORG_02AM",
       "status": "ACTIVE",
       "last_ping_at": "2026-09-25T02:05:00.000Z",
       "last_ping_timezone": "Asia/Jakarta"
     }
     ```
4. Klik **Save**.

---

## 4. Cara Memverifikasi Keberhasilan

Untuk memastikan sistem keep-alive berjalan dengan baik:
1. Buka Supabase **Table Editor** > tabel `ping_monitoring`.
2. Periksa kolom `last_ping_at` dan `ping_source`.
3. Nilai akan selalu ter-update otomatis setiap jam 02:00 pagi dengan sumber pemicu yang aktif (`CLOUDFLARE_WORKER_02AM`, `VERCEL_CRON_02AM`, `CRON_JOB_ORG_02AM`, atau `SUPABASE_PG_CRON_02AM`).
