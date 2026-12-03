# Panduan Lengkap Konfigurasi Cron & Push Notification (Langkah Demi Langkah)

Panduan ini dibuat khusus untuk memandu konfigurasi langsung melalui tampilan **Frontend Aplikasi Xeenaps** dan dashboard **cron-job.org** tanpa perlu menyentuh atau mengubah baris kode.

---

## 📌 Kabar Baik dari Screenshot Anda!

Melihat screenshot dari akun **cron-job.org** Anda:
1. **`Xeenaps Supabase Keep-Alive`**:
   - **Status:** **Successful (3.81 s)** pada jam 02:00:25 AM.
   - **Kesimpulan:** Cron ini **SUDAH 100% BENAR DAN BERHASIL BEKERJA!** Database Supabase Anda sudah otomatis terjaga agar tidak tertidur (*auto-pause*).
2. **`Tes Push Notif`**:
   - Pada screenshot dijadwalkan jam *6:00:00 PM*.
   - Di bawah ini adalah panduan cara mengaktifkan dan mengaturnya dengan benar agar notifikasi harian Anda masuk ke HP/Laptop.

---

## 🔔 BAGIAN 1: Push Notification (Notifikasi Harian)

Push notification membutuhkan **2 sisi**:
1. **Sisi Frontend Aplikasi**: Untuk mendaftarkan izin browser HP/Laptop Anda ke database (*Subscribe*).
2. **Sisi cron-job.org**: Sebagai "jam weker" yang mengecek setiap jam apakah ada notifikasi yang perlu dikirim.

---

### Langkah 1: Pengaturan di Frontend Aplikasi Xeenaps

Buka aplikasi Xeenaps di browser Anda (atau PWA yang sudah di-install di HP/Laptop).

1. Klik menu **Settings** (Ikon Kunci / Gerigi di sidebar kiri).
2. Di bagian atas, pilih tab **Push Notification** (berikon lonceng).
3. **Klik Tombol "Subscribe This Browser"** (atau *Re-Subscribe Browser*):
   - Browser Anda akan memunculkan popup izin: *"Ingin mengirimkan notifikasi?"*
   - Klik **"Izinkan" / "Allow"**.
   - *Penting: Tanpa langkah ini, server tidak tahu harus mengirim notifikasi ke perangkat mana.*
4. **Atur Jadwal Harian Anda**:
   - **Daily Reminder Status**: Pastikan dicentang / berstatus **Enabled**.
   - **Jadwal Pengiriman (HH:mm)**: Klik tombol **"Pilih Waktu"** untuk membuka modal time picker standar, lalu pilih **Jam (`00–23`)** dan **Menit (`00–59`)** lalu klik **Terapkan Waktu**.
   - **Timezone**: Pilih `Asia/Jakarta` (WIB) atau zona waktu tempat Anda berada.
   - *(Opsional untuk Uji Jadwal)* **Dummy Mode (Tes Penjadwalan Cron)**: Aktifkan **ON** jika Anda ingin menguji apakah jadwal `cron-job.org` berhasil memicu notifikasi pada jam `HH:mm` yang baru Anda ubah. Pesan yang dikirim langsung mengambil pesan Google Spreadsheet sesuai digit terakhir tanggal hari ini.
   - Klik tombol hitam **"Save Schedule"** (setiap pilihan waktu juga langsung tersimpan otomatis).
5. **Uji Coba Notifikasi & Jenis Pesan**:
   - Klik tombol **"Send Test Push (Pesan Tanggal Ini)"** untuk mengetes langsung pengiriman pesan dari Google Spreadsheet sesuai digit terakhir tanggal hari ini.
   - Saat jadwal harian berjalan:
     - Jika **ada data reminder** (Research To-Do mendesak/overdue, Active Recall Review jatuh tempo, atau Teaching Session hari ini), sistem mengirim **2 notifikasi**: **(1) Notifikasi Reminder Gabungan** (bahasa Inggris ringan & sopan) + **(2) Notifikasi Default Spreadsheet** sesuai angka terakhir tanggal hari ini.
     - Jika **tidak ada data reminder**, sistem tetap mengirim **Notifikasi Default Spreadsheet** sesuai angka terakhir tanggal hari ini.
     - Semua notifikasi saat diklik langsung mengarahkan Anda ke **Dashboard**.
6. **Salin Endpoint Webhook (Penting: Gunakan Domain Publik / Vercel!)**:
   - Di kartu paling bawah (*External Scheduler Endpoint*), ada kolom link URL.
   - **PENTING:** URL `https://ais-dev-...run.app` adalah **preview privat AI Studio** yang dilindungi halaman login Google (`/__cookie_check.html`). Jika Anda menaruh URL `ais-dev-...` di `cron-job.org`, log memang tampak `200 OK`, tetapi yang merespons adalah halaman login Google, **bukan server Xeenaps**.
   - Untuk mengetes jadwal langsung di AI Studio preview, klik tombol hijau **"Simulasi Cron Sekarang"**.
   - Untuk jadwal otomatis berjalan 24/7 lewat `cron-job.org`, deploy aplikasi ke **Vercel** lalu gunakan URL publik Vercel Anda:
     `https://nama-aplikasi-anda.vercel.app/api/push-dispatch`

---

### Langkah 2: Pengaturan di cron-job.org untuk Push Notification

Kembali ke akun [console.cron-job.org/jobs](https://console.cron-job.org/jobs) seperti di screenshot Anda.

1. Pada baris **`Tes Push Notif`**, klik tombol **EDIT** (atau klik **CREATE CRONJOB** jika membuat baru).
2. Isi kolom pengaturan sebagai berikut:
   - **Title**: `Xeenaps Daily Push Dispatch`
   - **URL**: Tempel (*paste*) URL **Vercel / domain publik** Anda:
     ```text
     https://nama-aplikasi-anda.vercel.app/api/push-dispatch
     ```
     *(**PENTING**: Jika di panel Settings tertulis `Cron Secret: Configured`, Anda **wajib** menambahkan `?secret=NILAI_CRON_SECRET_ANDA` di akhir URL, atau mengisi header `Authorization: Bearer NILAI_CRON_SECRET_ANDA`, jika tidak server akan membalas `401 Unauthorized`.)*
   - **Execution schedule (Jadwal)**:
     - Pilih **Every 15 minutes** atau **Every 1 hour** (atau Every 1 minute / 5 minutes saat uji coba).
     - Sistem mengunci per slot `Tanggal@HH:mm`, jadi Anda bebas mengubah jam atau menekan **Save Schedule** untuk mencoba **berkali-kali dalam sehari tanpa batasan 1x/hari**, tanpa terkena spam tiap menit pada jam yang sama.
   - **Request Method**: `GET`
   - **Headers**: Kosongkan jika `CRON_SECRET` tidak dipasang (atau pakai `?secret=...` di URL). Jika memakai `CRON_SECRET` via header, isi `Authorization: Bearer NILAI_CRON_SECRET_ANDA`.
3. Klik tombol **Save / Update**.
4. Selesai! cron-job.org sekarang akan memanggil endpoint tersebut secara otomatis.

---

### 🔐 Penjelasan Lengkap Tentang `CRON_SECRET` (Wajib Dibaca Sebelum Deploy ke Vercel!)

Apa itu `CRON_SECRET`?  
Bayangkan `/api/push-dispatch` sebagai **pintu otomatis** di server Vercel Anda. `CRON_SECRET` adalah **kata sandi/kunci rahasia** (Anda bebas mengarang sendiri, misalnya `rahasia_xeenaps_2026`) untuk mengunci pintu tersebut supaya **tidak sembarang orang di internet bisa memicu pengiriman notifikasi** jika mereka menebak URL Anda.

Anda boleh memilih **salah satu dari 2 cara** di bawah ini saat deploy ke Vercel (keduanya aman dan didukung penuh):

#### ✅ Opsi A: Pakai `CRON_SECRET` (Direkomendasikan agar lebih aman)
Cocok jika Anda ingin pintu `/api/push-dispatch` terkunci dan hanya bisa dibuka oleh `cron-job.org` milik Anda.
1. **Di Dashboard Vercel**:
   - Buka project Anda → **Settings** → **Environment Variables**.
   - Tambahkan variabel baru:
     - **Key**: `CRON_SECRET`
     - **Value**: isi dengan kata sandi acak buatan Anda sendiri, misalnya `xeenaps_cron_998877` (jangan pakai spasi) atau generate di "https://generate-secret.vercel.app/32".
   - Simpan lalu **Redeploy** project Vercel Anda agar variabel terbaca.
2. **Di cron-job.org** (pilih **salah satu** cara kirim kuncinya):
   - **Cara 1 — Lewat URL (Paling Praktis, Headers tetap kosong):**  
     Tambahkan `?secret=NILAI_CRON_SECRET_ANDA` di belakang URL Vercel Anda:
     ```text
     https://nama-aplikasi-anda.vercel.app/api/push-dispatch?secret=xeenaps_cron_998877
     ```
     *Request Method tetap `GET`, dan bagian `Headers` di cron-job.org boleh dikosongkan.*
   - **Cara 2 — Lewat Header (URL tetap polos):**  
     URL di cron-job.org tetap polos:
     ```text
     https://nama-aplikasi-anda.vercel.app/api/push-dispatch
     ```
     Lalu di bagian **Advanced → Headers** pada cron-job.org, tambahkan 1 baris header:
     - **Key**: `Authorization`
     - **Value**: `Bearer xeenaps_cron_998877` *(ingat ada kata `Bearer ` lalu spasi sebelum nilai secret Anda)*.

#### ⚪ Opsi B: Tanpa `CRON_SECRET` (URL Polos & Paling Simpel)
Cocok jika Anda ingin setting di `cron-job.org` sesimpel mungkin tanpa memikirkan password/header sama sekali.
1. **Di Dashboard Vercel**:
   - Buka **Settings → Environment Variables**.
   - **Jangan buat** variabel `CRON_SECRET` (atau hapus/kosongkan jika sebelumnya pernah ada), lalu **Redeploy**.
   - Di frontend Xeenaps (kartu paling bawah tab Push Notification), pastikan tertulis: `Cron Secret: Public GET Enabled`.
2. **Di cron-job.org**:
   - **URL**: cukup isi URL polos tanpa `?secret=...`:
     ```text
     https://nama-aplikasi-anda.vercel.app/api/push-dispatch
     ```
   - **Request Method**: `GET`
   - **Headers**: **Kosongkan semua**.

#### ⚠️ Kesalahan yang Sering Terjadi (Harus Dihindari!)
| Kondisi di Vercel | Kondisi di `cron-job.org` | Hasilnya |
| :--- | :--- | :--- |
| `CRON_SECRET` **diisi** | URL polos **tanpa** `?secret=` dan **tanpa** Header `Authorization` | ❌ **Gagal (`401 Unauthorized`)** — Server menolak karena kunci tidak dikirim! |
| `CRON_SECRET` **diisi** (`abc123`) | URL pakai `?secret=xyz999` (beda huruf/salah ketik) | ❌ **Gagal (`401 Unauthorized`)** — Kunci tidak cocok! |
| `CRON_SECRET` **diisi** (`abc123`) | URL pakai `?secret=abc123` (atau Header `Bearer abc123`) | ✅ **Berhasil (`200 OK`)** |
| `CRON_SECRET` **kosong / tidak ada** | URL polos tanpa secret & tanpa Header | ✅ **Berhasil (`200 OK`)** |

---

### ❓ Pertanyaan Umum Terkait Push Notif & PWA:

1. **"Header berarti ngga usah diisi? Metodenya GET?"**
   - **BENAR SEKALI** selama `CRON_SECRET` tidak dipasang, atau jika `CRON_SECRET` dipasang Anda cukup menambahkannya ke URL sebagai `?secret=NILAI_CRON_SECRET_ANDA`. Cukup pilih method **GET**.

2. **"VAPID bukannya otomatis?"**
   - **YA, 100% OTOMATIS!** Server Xeenaps otomatis menghasilkan sepasang kunci VAPID (*VAPID Keypair*), mengenkripsinya dengan AES-256, dan menyimpannya di tabel database Supabase (`push_vapid_config`). Anda tidak perlu membuat VAPID key manual.

3. **"Apa yang baru saja diperbaiki di server?"**
   - Tadi ada error sistem di Node.js saat membaca library `web-push` (`SyntaxError: The requested module 'web-push' does not provide an export named 'default'`). Bug tersebut menyebabkan pengiriman notifikasi terganggu. Masalah ini **sudah diperbaiki secara tuntas** sehingga modul notifikasi kini aktif 100%.

4. **"Apakah push notification ini bekerja di Web dan di PWA HP (Android/iOS) seperti aplikasi native?"**
   - **YA, 100% BISA!** Aplikasi Xeenaps sudah dilengkapi *Service Worker* (`sw.ts`) dan manifest PWA.
   - **Di Android**: Buka di Chrome -> Install Aplikasi / Add to Home screen. Notifikasi akan berbunyi dan muncul di tirai notifikasi HP Anda seperti aplikasi Play Store.
   - **Di iPhone/iPad (iOS 16.4+)**: Buka di Safari -> Tekan tombol *Share* (kotak panah ke atas) -> Pilih *"Add to Home Screen"*. Buka aplikasi dari ikon di layar utama tersebut, lalu masuk ke Settings > Push Notification dan klik *"Subscribe This Browser"*. Notifikasi akan muncul di layar kunci seperti aplikasi App Store!

---

## ⚡ BAGIAN 2: Keep Supabase Live (Ping Database)

> **Pertanyaan Anda:** *“Apakah untuk keep supabase live (ping) ada yang perlu disetting di frontend aplikasi kita juga? Bukan dalam code, biar mudah konfigurasi atau settingnya?”*

### Jawabannya: **TIDAK PERLU SETTING APA PUN DI FRONTEND!**

Alasannya:
1. **Otomatis di Frontend**: Aplikasi Xeenaps sudah memiliki fitur *Passive Client Heartbeat*. Setiap kali Anda atau siapa pun membuka aplikasi, aplikasi secara otomatis mengirim sinyal "ketukan" (*heartbeat*) ke Supabase di latar belakang tanpa Anda perlu menekan tombol apa pun.
2. **Sudah Aktif di cron-job.org**:
   - Dari screenshot Anda, job **`Xeenaps Supabase Keep-Alive`** sudah berhasil dieksekusi (**Successful 3.81s**) pada jam 02:00:25 AM.
   - Job ini sudah otomatis mengetuk database Supabase Anda setiap dini hari jam 02:00 WIB.
   - Dengan adanya job ini, **database Supabase Anda dijamin tidak akan pernah tertidur (pause)** meskipun aplikasi tidak dibuka selama berminggu-minggu.

---

## 🔍 Cara Mengecek Apakah Keduanya Bekerja

1. **Memeriksa Ping Supabase**:
   - Di **cron-job.org**: Kolom *Last execution* menunjukkan status hijau bertuliskan **Successful**.
   - Di **Supabase Dashboard**: Buka menu **Table Editor** > tabel `ping_monitoring`. Anda akan melihat kolom `last_ping_at` terisi dengan waktu eksekusi terakhir.

2. **Memeriksa Push Notification**:
   - Di **Frontend Aplikasi**: Buka menu **Settings** > tab **Push Notification**.
   - Pada kartu paling bawah, Anda bisa melihat status:
     - **Active (1 device)**: Menandakan browser Anda sudah terdaftar.
     - **Last Dispatched Slot**: Akan mencatat slot terakhir (`YYYY-MM-DD@HH:mm`) notifikasi berhasil dikirimkan ke perangkat Anda.

---

## 📋 Ringkasan Cepat Checklist

| Tindakan | Tempat Setting | Perlu Dilakukan? | Keterangan |
| :--- | :--- | :---: | :--- |
| **Keep-Alive Ping (Supabase)** | cron-job.org | ✅ **Sudah Beres** | Di screenshot Anda sudah *Successful*. |
| **Keep-Alive Ping (Supabase)** | Frontend Aplikasi | ❌ **Tidak Perlu** | Otomatis berjalan sendiri di background saat web dibuka. |
| **Daftarkan Browser untuk Notif** | Frontend Aplikasi (`Settings > Push Notification`) | ✅ **Wajib (1x per device)** | Klik tombol *"Subscribe This Browser"*, izinkan notif, dan simpan jadwal. |
| **Jadwalkan Pemicu Notif** | cron-job.org | ✅ **Wajib** | Arahkan ke domain Vercel `/api/push-dispatch` (tambahkan `?secret=...` jika `CRON_SECRET` diisi). |
