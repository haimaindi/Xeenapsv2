# Panduan Arsitektur Orkestrasi AI & Ketahanan Jangka Panjang (AI Orchestration & Resilience Architecture Guide)

Dokumentasi standar wajib (*aturan main*) bagi seluruh fitur bertenaga AI di platform Xeenaps PKM (seperti *Add Collection*, *Explanation*, *More Explanation*, *Mindmap*, *Consultation*, *AI Assistant*, dan fitur baru lainnya). Dokumen ini memastikan seluruh panggilan AI tahan terhadap perubahan/penghentian model (*deprecation*), gangguan *rate limit* / *overload* (`429`/`503`), variasi perilaku *reasoning model*, serta inkonsistensi antar penyedia LLM tanpa perlu mengubah kode secara manual terus-menerus.

---

## 1. Prinsip & Aturan Emas Wajib (Mandatory AI Invariants)

Setiap modul di bawah `src/modules/` atau service baru di `src/logic/services/` **WAJIB** mematuhi aturan berikut:

1. **Single Execution Gateway (`callUniversalAi` / `generateGeminiStream`)**:
   - Semua panggilan LLM teks/JSON **wajib** melalui `callUniversalAi()` di `src/logic/services/universalAiService.ts` (atau `generateGeminiStream()` di `src/logic/services/geminiService.ts` untuk mode *streaming* SSE).
   - **DILARANG KERAS** melakukan `fetch()` langsung ke `generativelanguage.googleapis.com`, `api.groq.com`, atau `openrouter.ai` dari dalam modul fitur.
2. **Google Spreadsheet sebagai *Single Source of Truth* Model AI**:
   - Nama model aktif untuk setiap penyedia (`Gemini`, `Groq`, `OpenRouter`, `Cerebras`, `Zhipu`, `GeminiImage`) diambil secara dinamis dari Google Spreadsheet melalui `src/logic/services/aiModelConfigService.ts`.
   - Untuk penyedia dengan multi-model (`Gemini`, `Groq`), admin dapat mendaftarkan beberapa baris model di Kolom A & Kolom B sesuai urutan prioritas dari atas ke bawah. Baris paling atas berperan sebagai model primer dan baris berikutnya menjadi roster cadangan sebelum *auto-discovery*.
   - **DILARANG KERAS** meng-hardcode atau menimpa (*override*) nama model tertentu di level komponen, service fitur, maupun layanan discovery (`normalizeModelName` hanya membersihkan prefix `models/` dan spasi, tanpa membelokkan alias model; bila Spreadsheet kosong, eksekutor langsung memakai *live auto-discovery*).
   - Cache konfigurasi Spreadsheet memiliki **TTL 2 menit** (*auto-refresh* saat kedaluwarsa dengan *cache-busting* & batas tunggu 5 detik) dan otomatis membersihkan cache fallback ketika konfigurasi baru tersinkronisasi.
3. **Zero Hardcoded Credentials, Direct Client-Side Execution, & Multi-Key Roster**:
   - Semua API Key dikelola dari tabel `app_api_keys` Supabase (atau environment variable server/client sebagai fallback terakhir) lewat `src/logic/services/aiKeyRosterService.ts`.
   - Eksekusi teks, *streaming* SSE, *connection test*, dan *live discovery* Gemini & Groq berjalan langsung di *client-side* (`generativelanguage.googleapis.com/v1beta`, `api.groq.com/openai/v1`) pada lingkungan produksi/Vercel agar bebas dari batas *timeout* 10 detik *serverless* Vercel maupun gangguan *proxy HTML*. Pada host *AI Studio Preview* (`*.run.app` / `PROXY_GENERATION_DISABLED`), klien secara otomatis merutekan Gemini melalui endpoint Express lokal (`/api/gemini/generate`, `/api/gemini/stream`, `/api/gemini/models`).
   - Kunci Gemini dikirim melalui header HTTP `x-goog-api-key` dan tidak pernah diekspos secara utuh ke log konsol (log selalu menyamarkan kunci sebagai akhiran 4 karakter `…xxxx`).
4. **Kepatuhan `AGENTS.md` (Modular Monolith & Single Responsibility)**:
   - Pemisahan tanggung jawab per service di `src/logic/services/`:
     - `aiModelConfigService.ts` → Pembaca & cache *Single Source of Truth* (Google Spreadsheet, termasuk daftar roster multi-baris via `getAiModelListByKey`).
     - `aiModelDiscoveryService.ts` → Penemuan model aktif secara *real-time* (*zero-hardcode live discovery*), penyaringan kapabilitas dari metadata API penyedia, klasifikasi error, perankingan kapabilitas generik, & TTL cache fallback.
     - `aiKeyRosterService.ts` → Manajemen pool API key, cooldown 4-level (`key` auth 10 menit, `(key, model)` 60 detik, `model` global `404` 10 menit, dan `model` global `503 high demand`/`504` *soft-cooldown* 90 detik), serta *connection test* lintas model ter-discover.
     - `universalAiService.ts` → Orkestrator eksekusi 2-lapis + *reserve pass* darurat, proteksi timeout, log diagnostik model yang dicoba, adaptasi payload provider, & kaskade lintas penyedia.
     - `geminiService.ts` → Adapter khusus *streaming* SSE (*client-side* langsung ke `streamGenerateContent?alt=sse`) & *Live WebSocket* Gemini dengan orkestrasi 2-lapis yang konsisten.

---

## 2. Arsitektur 2-Lapis Ketahanan AI (Per Penyedia) & Kaskade Lintas Penyedia

```
[Fitur / Modul (AddCollection, Explanation, Mindmap, dll.)]
                          │
                          ▼
   ┌──────────────────────────────────────────────────────────┐
   │ LAPIS 2 (LUAR): Multi-Key Roster Loop (aiKeyRosterService)│
   │ - Ambil Key #1, Key #2, dst.                             │
   │ - Auth Error (401/403/API_KEY_INVALID) → FAIL-FAST!      │
   │   Key masuk cooldown 10 menit & langsung skip ke Key     │
   │   berikutnya tanpa membuang percobaan model/discovery.   │
   └──────────────────────────────────────────────────────────┘
                          │ (Key valid)
                          ▼
   ┌──────────────────────────────────────────────────────────┐
   │ LAPIS 1A: Spreadsheet Ordered Model Roster (Kolom B)     │
   │ - Coba baris #1 → #2 → #N dari Google Spreadsheet        │
   │ - Lewati model cooldown global (404/decomm), pasangan    │
   │   (key, model) (429/413), atau tangguhkan sementara      │
   │   model yang sedang high demand (503/504 global 90s)     │
   └──────────────────────────────────────────────────────────┘
                          │ (Semua model Spreadsheet limit/error)
                          ▼
   ┌──────────────────────────────────────────────────────────┐
   │ LAPIS 1B: Live Model Auto-Discovery Loop (hingga 8 cand.)│
   │ - Gemini (/v1beta/models client-side),                   │
   │   Groq (/openai/v1/models client-side), OpenRouter         │
   │ - Pilih murni dari kapabilitas & metadata live tanpa     │
   │   daftar hardcode; turunkan prioritas model high-demand  │
   │ - Jika habis → lanjut Key berikutnya; jika masih gagal   │
   │   → lakukan 1 reserve pass pada model high-demand        │
   └──────────────────────────────────────────────────────────┘
                          │ (Semua Key & Model penyedia ini habis)
                          ▼
   ┌──────────────────────────────────────────────────────────┐
   │ KASKADE LINTAS PENYEDIA (universalAiService)             │
   │ - Untuk task dengan allowlist penuh (misal Translate),   │
   │   otomatis berlanjut ke penyedia sehat berikutnya.       │
   │ - Timeout per panggilan adaptif (55s standar / 95s long) │
   │   tanpa menabrak limit 10s serverless Vercel.            │
   └──────────────────────────────────────────────────────────┘
```

---

## 3. Aturan Pemisahan Jenis Error (Auth Key vs Kuota Pasangan Key+Model vs Overload Global vs Model Global)

Klasifikasi error yang presisi membuat perpindahan model dan key berlangsung dalam hitungan milidetik:

| Kategori Error | Pola Error | Tindakan Sistem |
| :--- | :--- | :--- |
| **Error Autentikasi / Kunci (*Fail-Fast*)** | `401`, `403`, `API_KEY_INVALID`, `API key not valid`, `unauthorized`, `permission_denied` | Masukkan **API key** ke **cooldown 10 menit**. Hentikan Lapis 1 untuk key ini detik itu juga (tanpa mencoba sisa model Spreadsheet maupun auto-discovery) dan langsung pindah ke key berikutnya. |
| **Error Kuota Pasangan `(Key, Model)`** | `429`, `402`, `413` (`TPM`/payload limit), `quota`, `rate limit`, `resource_exhausted`, `empty response` | Tandai pasangan **`(provider, key, model)` cooldown 60 detik**. Jangan matikan key! Key tetap dipakai untuk mencoba model Spreadsheet berikutnya lalu kandidat *auto-discovery*. |
| **Error *High Demand* / *Overload* Global** | `503` (`high demand`/`overloaded`/`unavailable`), `504`, `deadline`, `timeout` | Tandai **model secara global *soft-cooldown* 90 detik** (`markGlobalModelHighDemand`) + cooldown `(key, model)`. Key lain langsung mencoba model yang masih sehat lebih dulu, namun model tetap disimpan di antrean *reserve pass* terakhir bila seluruh kandidat sehat habis. |
| **Error Model Mati Global** | `404`, `no longer available`, `not found`, `decommissioned`, `deprecated`, `does not exist`, `is not supported for generateContent` | Tandai **model secara global cooldown 10 menit** agar key berikutnya langsung melewati model yang tidak tersedia tersebut tanpa panggilan ulang. |
| **Error Parameter / Strict JSON** | HTTP `400` (`response_format`, `responseMimeType`, `systemInstruction`, `json_object`, `json_validate_failed`, `structured`, `reasoning`, `effort`, `unrecognized`) | Ulangi otomatis tanpa `response_format`/`responseMimeType` dan/atau gabungkan `systemInstruction` ke prompt (serta sesuaikan parameter `reasoning`). |
| **Abort Manual Pengguna** | `AbortError` non-timeout | Hentikan seketika tanpa fallback dan tanpa mengubah cooldown. |

---

## 4. Aturan Penyaringan Kapabilitas Model (*Zero-Hardcode Live Discovery Filter*)

Endpoint `/models` milik penyedia AI selalu mencampurkan berbagai jenis model non-chat. Penyaringan dan perankingan dilakukan **sepenuhnya berdasarkan kapabilitas serta metadata *live* API**, bukan daftar model yang di-*hardcode*:

1. **Gemini (`GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=200` + paginasi, atau `POST /api/gemini/models` saat Preview proxy aktif)**:
   - **Wajib memenuhi**: `supportedGenerationMethods` tepat memuat `generateContent` dan `outputTokenLimit >= 2048` (bila tersedia).
   - **Wajib dikecualikan**: pola nama modalitas non-teks / non-chat (`image`, `tts`, `embedding`, `imagen`, `veo`, `lyria`, `robotics`, `transcribe`, `live`, `aqa`, `nano-banana`, `computer-use`, `deep-research`, `audio`, `bisect`, `vision`, `speech`, `asr`, `dialog`, `music`, `learnlm`, `medlm`, `bison`, `customtools`, `retrieval`, `semantic`, `classifier`, `-pt`).
   - **Perankingan dinamis berbasis metadata & kapabilitas**: Skor dihitung dari kapasitas `inputTokenLimit` & `outputTokenLimit`, dukungan instruksi sistem terstruktur, stabilitas (*non-preview*/*non-exp*), dan penalti otomatis untuk model yang sedang berstatus `high demand` global (`deprioritizedModels`). Nama Spreadsheet yang ramah manusia diselesaikan otomatis ke ID katalog *live* lewat `resolveGeminiModelIdClient`.
   - **Catatan Kunci**: Hanya kunci standar Google AI Studio (`AIzaSy...`) yang valid untuk endpoint Generative Language API; token berawalan `AQ.` (Vertex/Express) tidak kompatibel.

2. **Groq (`GET https://api.groq.com/openai/v1/models`)**:
   - **Wajib memenuhi**: `active !== false`.
   - **Wajib dikecualikan**: pola nama non-LLM (`whisper`, `orpheus`, `playai`, `tts`, `stt`, `prompt-guard`, `safeguard`, `guard`, `moderation`, `embed`, `rerank`, `audio`, `distil-whisper`).
   - **Perankingan dinamis**: Dihitung dari kapasitas `context_window` aktual vs kebutuhan prompt (`minContextWindow` / `maxTokens`), skala parameter model, stabilitas, serta penalti untuk model yang sedang mengalami gangguan/overload.

3. **OpenRouter (`GET https://openrouter.ai/api/v1/models`)**:
   - **Wajib memenuhi**: model gratis (`:free` atau harga prompt & completion `'0'`), mengecualikan router `openrouter/free` / `openrouter/auto` dan model non-teks (`embed`, `whisper`, `tts`, `audio`, `image`, `vision-only`, `diffusion`, `moderation`).
   - **Prioritas JSON**: Saat `jsonMode: true`, prioritaskan model yang memiliki `response_format` atau `structured_outputs` di array `supported_parameters`.
   - **Penanganan Reasoning Gratis**: Model `:free` modern umumnya memiliki fitur `reasoning`. Gunakan `{ effort: jsonMode ? 'none' : 'low', exclude: true }` dengan fallback `{ enabled: false, exclude: true }` lalu hapus parameter `reasoning` jika upstream menolak HTTP `400`.

---

## 5. Aturan Timeout, Lifecycle Body Read, & Budget Waktu

1. **Timeout Harus Mencakup Pembacaan Body (`res.json()` / Stream Reader)**:
   - Pembersihan timer (`attempt.cleanup()`) **wajib** berada di blok `finally` **setelah** `await res.json()` atau stream selesai dibaca—bukan segera setelah `fetch()` menerima *HTTP headers*.
2. **Isolasi `AbortController` Per-Attempt**:
   - Gunakan `createAttemptSignal(timeoutMs, options.signal)`. Timeout dari satu attempt/provider tidak boleh meng-abort `options.signal` milik pemanggil agar kaskade ke model/key/provider berikutnya tetap dapat berjalan hingga tuntas.
3. **Batas Waktu Proporsional Hingga Tuntas**:
   - Deadline alur UI untuk operasi Explanation (`handleGenerateInsights`, `handleExplainSubchapter`) ditetapkan sebesar **600.000 ms (10 menit)** di `LibraryDetailView.tsx` (dan `>= 120000 ms` di `LibraryForm.tsx`), memberi cukup ruang bagi seluruh kaskade multi-model & multi-key client-side hingga sukses selama masih ada key & model yang valid.
4. **Zero Vercel Serverless 10s Dependency untuk Teks LLM**:
   - Panggilan teks, streaming SSE, dan discovery model untuk Gemini & Groq dieksekusi langsung dari *browser client* ke API penyedia resmi menggunakan header `x-goog-api-key` / `Bearer` sehingga bebas dari *serverless gateway timeout* 10 detik dan respons HTML *reverse proxy*.

---

## 6. Panduan Cepat Penggunaan di Fitur Baru

### A. Panggilan JSON Terstruktur (Ekstraksi / Analisis / Mindmap)
```typescript
import { callUniversalAi, extractCleanJson } from '@logic/services/universalAiService';

const rawOutput = await callUniversalAi({
  provider: selectedProvider, // Opsional; default mengikuti preferensi user
  systemInstruction: 'Return valid raw JSON matching the schema.',
  prompt: userPrompt,
  jsonMode: true,
  maxTokens: 4096,
  temperature: 0.2,
  signal, // Selalu teruskan AbortSignal dari useAsyncWorkflow jika ada
});

const parsed = JSON.parse(extractCleanJson(rawOutput));
```

### B. Panggilan Teks Naratif / Deep Dive (Non-JSON)
```typescript
import { callUniversalAi } from '@logic/services/universalAiService';

const narrative = await callUniversalAi({
  provider: activeProvider,
  systemInstruction: 'You are an expert academic researcher.',
  prompt: detailPrompt,
  jsonMode: false,
  maxTokens: 8192,
  temperature: 0.2,
});
```

### C. Panggilan Streaming SSE dengan Fallback Otomatis
```typescript
import { generateGeminiStream } from '@logic/services/geminiService';

const fullText = await generateGeminiStream(
  prompt,
  (chunk) => setStreamedText((prev) => prev + chunk),
  { systemInstruction, signal }
);
```

---

## 7. Checklist Kepatuhan Sebelum Menambah Fitur AI Baru

- [ ] Tidak ada pemanggilan `fetch()` langsung ke vendor AI maupun hardcode nama model di modul UI/service fitur.
- [ ] Pemrosesan JSON selalu melewati `extractCleanJson()` sebelum `JSON.parse()` sebagai pengaman jika model fallback berjalan dalam mode prompt-based JSON.
- [ ] Operasi berat dari UI menggunakan `useAsyncWorkflow` dengan deadline memadai (`>= 90000ms`–`120000ms`) dan meneruskan `signal` hingga ke `callUniversalAi`.
- [ ] Perubahan konfigurasi model cukup dilakukan pada Google Spreadsheet tanpa menyentuh kode aplikasi.
