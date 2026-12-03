# Panduan Standar Label Tombol, Area Upload, & Feedback Loading UI (UI Button & Upload Labeling Guideline)

Dokumen ini menjadi aturan desain antarmuka wajib (*UI UX invariant*) bagi seluruh halaman, form, dan komponen interaktif baru maupun pembaruan komponen pada platform Xeenaps PKM agar pengguna awam maupun pengguna harian dapat langsung mengenali fungsi setiap tombol dan memantau proses asinkron tanpa kebingungan.

---

## 1. Aturan Wajib Redaksi pada Tombol & Area Upload

1. **Semua Tombol Aksi Wajib Memiliki Redaksi Teks Eksplisit**:
   - Setiap tombol interaktif (*action button*) **wajib** menyertakan teks label yang jelas dan ringkas di sebelah ikon (misalnya: `Upload File`, `Analyze`, `Analyze File`, `Save`, `Cancel`, `Delete`, `Generate AI`).
   - **Dilarang** membuat tombol aksi utama hanya berupa ikon tanpa teks (*icon-only button*), atau hanya mengandalkan atribut `title` (*hover tooltip*), karena tidak terbaca langsung pada perangkat sentuh (*mobile/tablet*) maupun oleh pengguna baru.
   - Redaksi teks UI ditulis langsung secara eksplisit di JSX (*hardcoded readable copy*, tanpa file `locales/`).

2. **Area Unggah Berkas (*File Upload Dropzone / Control*) Wajib Memuat Kata "Upload"**:
   - Setiap kotak dropzone atau tombol pemilihan file **wajib** menampilkan kata **"Upload"** secara eksplisit agar jelas fungsinya (contoh: `"Upload File"`, `"Drop your files here or click to upload"`).
   - Saat file sudah dipilih (*staged*), tampilkan nama file secara penuh/rapi dengan kontras yang jelas (*word-wrap* tanpa terpotong).
   - **Tombol Aksi Staged File Diletakkan Tepat di Bawah Area Upload (Anti-Overlap)**: Tombol tindak lanjut setelah file diunggah (seperti `Re-upload File`, `Remove File`, dan `Analyze File`) **wajib** diletakkan di baris aksi tepat di bawah area upload, **dilarang** menumpuknya (*overlay / absolute positioning*) di dalam kotak dropzone agar tidak bertabrakan dengan nama file yang panjang.
   - **Reset Nilai Input File**: `<input type="file">` wajib mereset `value`-nya saat file dipilih maupun dihapus agar tombol `Re-upload File` tetap dapat memicu pemilihan ulang file meskipun file yang dipilih sama.
   - **Bahasa Redaksi Pop-up & Form Upload**: Seluruh dialog konfirmasi, peringatan ukuran/kuota, label, placeholder, serta toast pada modul form dan upload distandardisasi dalam bahasa Inggris agar konsisten.

---

## 2. Aturan Feedback *Spin Loader* Sebelum Pop-up / Operasi Jaringan

1. **Tampilkan Spin Loader Seketika Saat Ada Proses Asinkron Pra-Pop-up**:
   - Apabila setelah pengguna memilih/mengunggah file terdapat proses jaringan atau validasi asinkron (seperti pemeriksaan kuota storage, presigning URL, atau pembacaan metadata awal) sebelum dialog konfirmasi (`Swal.fire`) muncul, UI **wajib** langsung menampilkan *spin loader* beserta teks status (contoh: `Uploading & Preparing File...`) pada saat itu juga.
   - Tujuannya agar antarmuka tidak terlihat diam/macet (*lag* atau seolah terjadi bug) ketika ada jeda latensi jaringan.

2. **Kunci Kontrol Sementara & Pulihkan Secara Deterministik**:
   - Nonaktifkan input ganda selama state loading pra-pop-up berlangsung (`disabled={isFormDisabled}`), dan selalu matikan state loading di blok `finally` **tepat sebelum** memunculkan dialog konfirmasi agar tidak terjadi tumpang tindih antara spinner dan pop-up.

---

## 3. Standar Styling Komponen

- Gunakan kelas utilitas Tailwind CSS standar berbasis `rem` (tanpa satuan `px` kustom atau *arbitrary CSS variables*).
- Pertahankan ikon seminimal dan sejelas mungkin sebagai pendamping teks, bukan pengganti teks.

---

## 4. Checklist Kepatuhan Sebelum Merilis Fitur UI

- [ ] Seluruh tombol aksi memiliki redaksi teks yang terlihat jelas berdampingan dengan ikon (bukan *icon-only*), termasuk `Re-upload File`, `Remove File`, dan `Analyze File`.
- [ ] Area upload / pemilihan berkas mencantumkan redaksi **"Upload"** dengan jelas.
- [ ] Tombol aksi pasca-upload (`Re-upload File`, `Remove File`, `Analyze File`) menempel tepat di bawah dropzone tanpa menimpa nama file.
- [ ] Setiap jeda asinkron sebelum kemunculan pop-up/modal sudah dilindungi *spin loader* dengan blok `finally`.
- [ ] Seluruh redaksi modal, toast, label, dan placeholder form menggunakan bahasa Inggris secara konsisten dan ditulis langsung tanpa `locales/`.
- [ ] Seluruh ukuran memakai kelas utilitas Tailwind (`rem`).
