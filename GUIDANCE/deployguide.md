# 🚀 Panduan Deployment: Vercel & Cloudflare Pages (Dual Deploy Guide)

Panduan ini berisi langkah-langkah praktis dan terstruktur untuk mendeploy aplikasi **Xeenaps (React + Vite SPA)** ke **Vercel** maupun **Cloudflare Pages**. Proyek ini sudah dikonfigurasi secara *out-of-the-box* untuk mendukung kedua platform tersebut.

---

## 📋 Ikhtisar Konfigurasi Bawaan (Out-of-the-Box)

Proyek ini telah dilengkapi dengan file konfigurasi routing SPA untuk masing-masing platform:
1. **Vercel**: Menggunakan `vercel.json` di root untuk meredireksi semua route ke `/index.html`.
2. **Cloudflare Pages**: Menggunakan `public/_redirects` (`/*  /index.html  200`) yang otomatis disalin ke folder `dist/` saat proses build.

---

## 🟢 OPSI 1: Deploy ke Vercel

Vercel sangat cocok untuk deployment cepat berbasis Git (GitHub, GitLab, atau Bitbucket) dengan preview deployment otomatis di setiap branch.

### Langkah-langkah Deployment:
1. **Push Repository ke Git**:
   Pastikan repositori kode Anda sudah di-push ke GitHub / GitLab.
2. **Buka Vercel Dashboard**:
   * Kunjungi [vercel.com](https://vercel.com) dan login/sign up.
   * Klik tombol **"Add New..."** ➜ **"Project"**.
   * Pilih repositori Git proyek Anda dan klik **"Import"**.
3. **Konfigurasi Project Settings di Vercel**:
   * **Framework Preset**: Pilih `Vite` (biasanya terdeteksi otomatis).
   * **Root Directory**: `./` (Default root).
   * **Build Command**: `npm run build` (atau `tsc && vite build`).
   * **Output Directory**: `dist`
   * **Install Command**: `npm install`
4. **Konfigurasi Environment Variables (Jika Diperlukan)**:
   * Buka accordion **"Environment Variables"**.
   * Masukkan variabel yang dibutuhkan, misalnya:
     * `VITE_SUPABASE_URL`: *(URL Supabase project Anda)*
     * `VITE_SUPABASE_ANON_KEY`: *(Anon key Supabase project Anda)*
     * `VITE_GAS_URL`: *(URL Web App Google Apps Script jika menggunakan integrasi GAS)*
5. **Deploy**:
   * Klik tombol **"Deploy"**.
   * Tunggu proses build selesai (~1-2 menit). URL aplikasi Anda akan langsung aktif (contoh: `https://xeenaps-pkm.vercel.app`).

---

## 🟠 OPSI 2: Deploy ke Cloudflare Pages

Cloudflare Pages menawarkan latency global tercepat, bandwidth gratis tanpa batas, dan integrasi proteksi DDoS Cloudflare.

### Langkah-langkah Deployment:

#### Metode A: Menghubungkan Git Repository (Direkomendasikan)
1. **Buka Cloudflare Dashboard**:
   * Kunjungi [dash.cloudflare.com](https://dash.cloudflare.com) dan login.
   * Di menu sidebar sebelah kiri, klik **"Workers & Pages"** ➜ **"Overview"**.
   * Klik **"Create application"** ➜ Tab **"Pages"** ➜ **"Connect to Git"**.
2. **Pilih Repository**:
   * Hubungkan akun GitHub/GitLab Anda dan pilih repository proyek ini.
3. **Konfigurasi Build Settings**:
   * **Project Name**: `xeenaps-pkm` (bebas disesuaikan).
   * **Production branch**: `main` (atau `master`).
   * **Framework preset**: Pilih `Vite`.
   * **Build command**: `npm run build`
   * **Build output directory**: `dist`
4. **Environment Variables**:
   * Klik **"Environment variables (advanced)"**.
   * Tambahkan variabel seperti `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GAS_URL`.
5. **Save and Deploy**:
   * Klik **"Save and Deploy"**. Aplikasi akan selesai di-build dan mendapatkan domain `https://<project-name>.pages.dev`.

#### Metode B: Direct Upload (Tanpa Git)
1. Jalankan build di lokal:
   ```bash
   npm run build
   ```
2. Di Cloudflare Dashboard ➜ **Workers & Pages** ➜ **Create application** ➜ Tab **Pages** ➜ **"Upload assets"**.
3. Drag & drop folder `dist` hasil build ke halaman Cloudflare.
4. Klik **"Deploy site"**.

---

## ⚙️ Ringkasan Parameter Build (Cheatsheet)

| Parameter | Vercel | Cloudflare Pages |
| :--- | :--- | :--- |
| **Framework Preset** | `Vite` | `Vite` |
| **Build Command** | `npm run build` | `npm run build` |
| **Output Directory** | `dist` | `dist` |
| **Node Version** | 18.x / 20.x | 18.x / 20.x |
| **File Routing SPA** | `vercel.json` | `public/_redirects` |

---

## 🌐 Menghubungkan Custom Domain

### Pada Vercel:
1. Masuk ke Project Anda di Vercel Dashboard ➜ **Settings** ➜ **Domains**.
2. Masukkan nama domain Anda (misal: `app.domainanda.com` atau `domainanda.com`).
3. Tambahkan DNS Record (CNAME atau A Record) di penyedia domain Anda sesuai instruksi Vercel.

### Pada Cloudflare Pages:
1. Masuk ke Project Anda di Cloudflare Pages Dashboard ➜ **Custom domains**.
2. Klik **"Set up a custom domain"** dan masukkan domain Anda.
3. Jika domain sudah menggunakan DNS Cloudflare, proses aktivasi SSL dan perutean akan berjalan otomatis dalam hitungan detik.

---

## 🔍 Troubleshooting Umum

1. **Halaman 404 saat Refresh di Route Tertentu**:
   * Pastikan file `vercel.json` (untuk Vercel) atau `public/_redirects` (untuk Cloudflare Pages) ada di repositori dan tidak terhapus.
2. **Build Error Terkait TypeScript**:
   * Proyek sudah tervalidasi dengan `npm run lint` (`tsc --noEmit`). Jika Anda menambahkan kode baru, pastikan jalankan `npm run lint` sebelum push.
3. **Variabel Environment Tidak Terbaca**:
   * Variabel sisi klien di Vite **wajib** diawali dengan awalan `VITE_` (contoh: `VITE_APP_TITLE`, bukan `APP_TITLE`).
