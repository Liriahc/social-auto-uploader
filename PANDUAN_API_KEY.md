# Panduan Lengkap Mendapatkan API Key Resmi & Lolos App Review
**(YouTube, Facebook, Instagram, dan TikTok)**

---

## 0. Tentang Syarat "Harus Ada Software yang Di-upload"

Ingatan Anda **benar sekali**! Terutama untuk **TikTok** dan **YouTube** (serta Meta jika dipakai publik), platform tidak memberikan API Key begitu saja tanpa melihat aplikasinya:

1. **Software Harus Punya URL Publik (HTTPS)**  
   Untuk mendaftarkan **OAuth Redirect URI**, **Privacy Policy URL**, **Terms of Service URL**, dan **Data Deletion URL**, platform mewajibkan aplikasi berjalan di domain HTTPS publik (bukan hanya `localhost`).
2. **Wajib Video Demo (Screencast) saat App Review / Audit**  
   - **TikTok Content Posting API**: Sebelum lolos audit, API hanya bisa upload ke **Private (`SELF_ONLY`)** atau **Draft/Inbox**. Untuk bisa Direct Post ke **Public**, Anda wajib mengajukan **App Review** dengan melampirkan rekaman layar (demo) software ini saat login TikTok hingga upload video.
   - **YouTube Data API v3**: Proyek baru yang belum lolos **YouTube API Compliance Audit** akan mengunci video hasil upload API menjadi **Private**. Untuk bisa langsung **Public**, Anda wajib mengajukan verifikasi OAuth & API Audit dengan menyertakan link website + video demo software ini.
   - **Meta (Facebook & Instagram)**: **Kabar baiknya**, jika hanya untuk upload ke **Facebook Page & Instagram milik Anda sendiri** (akun yang terdaftar sebagai Admin/Developer di Meta App), Anda bisa langsung upload ke **Public** dalam mode *Development* tanpa harus lolos App Review publik! App Review Meta hanya wajib jika orang lain (publik) ikut login ke software Anda.

> **Semua halaman wajib sudah tersedia otomatis di software ini:**
> - Dashboard Aplikasi: `https://domain-anda/`
> - Privacy Policy: `https://domain-anda/privacy`
> - Terms of Service: `https://domain-anda/terms`
> - Meta Data Deletion: `https://domain-anda/data-deletion`
> - Panel UX wajib TikTok (Creator Info, Privacy, Comment/Duet/Stitch, Commercial Disclosure, Music Usage Confirmation)

### Cara Gratis Meng-online-kan Software Ini (Pilih Salah Satu)
- **Opsi A — Deploy Gratis ke Render.com / Railway / Koyeb / VPS:**  
  Push folder `social-auto-uploader` ke GitHub (jangan push file `.env`), lalu deploy sebagai *Web Service* (`npm install`, start command `npm start`). Anda langsung dapat domain HTTPS seperti `https://uploader-anda.onrender.com`.
- **Opsi B — Jalankan di PC Sendiri + Cloudflare Tunnel (Gratis, HTTPS):**  
  Jalankan `npm start` di PC, lalu ekspos port `3000` dengan Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:3000` atau pakai domain sendiri di Cloudflare Zero Trust).
- Setelah dapat URL HTTPS, masukkan URL tersebut ke variabel `BASE_URL` di file `.env`.

---

## 1. Cara Dapat API Key YouTube (YouTube Data API v3)

1. Buka [Google Cloud Console](https://console.cloud.google.com/) dan buat **Project Baru** (misal: `Social Auto Uploader`).
2. Masuk ke menu **APIs & Services → Library**, cari **YouTube Data API v3**, lalu klik **Enable**.
3. Masuk ke **APIs & Services → OAuth consent screen**:
   - Pilih **External** → isi App Name, Support Email, dan isi:
     - Application home page: `https://domain-anda`
     - Privacy policy link: `https://domain-anda/privacy`
     - Terms of service link: `https://domain-anda/terms`
   - Pada bagian **Scopes**, tambahkan:
     - `https://www.googleapis.com/auth/youtube.upload`
     - `https://www.googleapis.com/auth/youtube.readonly`
   - Pada bagian **Test users**, tambahkan alamat Gmail channel YouTube Anda.
4. Masuk ke **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized redirect URIs: `https://domain-anda/auth/youtube/callback` (atau `http://localhost:3000/auth/youtube/callback` untuk testing lokal).
5. Salin **Client ID** dan **Client Secret** ke file `.env`:
   ```env
   YOUTUBE_CLIENT_ID=...
   YOUTUBE_CLIENT_SECRET=...
   ```
6. **Agar Video Bisa Langsung `Public` (Opsional jika ingin otomatis Public):**  
   Ajukan **OAuth App Verification** di menu OAuth Consent Screen + isi formulir **YouTube API Services Audit** (lampirkan link website aplikasi Anda dan rekaman layar demo login + upload).

---

## 2. Cara Dapat API Key Facebook & Instagram (Meta Graph API)

> **Prasyarat Akun Wajib:**
> - Anda harus memiliki **Facebook Page** (API resmi tidak bisa upload ke profil pribadi FB).
> - Akun Instagram Anda harus diubah ke tipe **Business** atau **Creator**, lalu **ditautkan (Link)** ke Facebook Page tersebut melalui pengaturan Facebook Page → *Linked Accounts → Instagram*.

1. Buka [Meta for Developers](https://developers.facebook.com/) dan klik **My Apps → Create App**.
2. Pilih use case **Other** → tipe **Business** → isi nama aplikasi dan email Anda.
3. Di Dashboard App, tambahkan produk:
   - **Facebook Login for Business** (atau Facebook Login)
   - **Instagram Graph API**
4. Masuk ke **App Settings → Basic**:
   - Isi **Privacy Policy URL**: `https://domain-anda/privacy`
   - Isi **Terms of Service URL**: `https://domain-anda/terms`
   - Isi **User Data Deletion**: `https://domain-anda/data-deletion`
   - Salin **App ID** dan **App Secret** ke file `.env`:
     ```env
     META_APP_ID=...
     META_APP_SECRET=...
     ```
5. Masuk ke menu **Facebook Login → Settings**:
   - Pada **Valid OAuth Redirect URIs**, masukkan:  
     `https://domain-anda/auth/meta/callback` (dan boleh tambahkan `http://localhost:3000/auth/meta/callback` untuk testing lokal).
6. **Izin (Permissions) yang digunakan aplikasi ini:**
   - `pages_show_list`
   - `pages_read_engagement`
   - `pages_manage_posts`
   - `instagram_basic`
   - `instagram_content_publish`
   *(Selama akun FB Anda adalah Admin/Developer di Meta App ini, semua izin di atas langsung aktif untuk akun Anda sendiri!)*

---

## 3. Cara Dapat API Key TikTok (Content Posting API v2)

1. Buka [TikTok for Developers](https://developers.tiktok.com/) dan login.
2. Klik **Manage apps → Connect a new app** (buat App baru).
3. Isi informasi dasar aplikasi:
   - App Name, Deskripsi, Icon (1024x1024)
   - **Terms of Service URL**: `https://domain-anda/terms`
   - **Privacy Policy URL**: `https://domain-anda/privacy`
   - **Web/Desktop URL**: `https://domain-anda`
4. Tambahkan **Products**:
   - **Login Kit** → isi **Redirect URI**: `https://domain-anda/auth/tiktok/callback`
   - **Content Posting API** → aktifkan **Direct Post** (dan/atau Upload to Draft).
5. **Verifikasi Domain (URL Properties):**
   - TikTok akan memberikan file verifikasi teks (misalnya `tiktokXXXXXXXX.txt`).
   - Taruh file tersebut langsung ke dalam folder `social-auto-uploader/public/` lalu re-deploy/restart server, sehingga bisa diakses di `https://domain-anda/tiktokXXXXXXXX.txt`. Klik **Verify** di dashboard TikTok.
6. Tambahkan **Scopes**:
   - `user.info.basic`
   - `video.upload`
   - `video.publish`
7. **Mode Sandbox (Bisa Langsung Coba Sebelum Lolos Review):**
   - Buat **Sandbox App** di dashboard TikTok for Developers, tambahkan akun TikTok Anda sebagai **Target User**, lalu salin **Client Key** dan **Client Secret** ke `.env`:
     ```env
     TIKTOK_CLIENT_KEY=...
     TIKTOK_CLIENT_SECRET=...
     TIKTOK_SANDBOX_MODE=true
     ```
8. **Mengajukan App Review TikTok (Agar Bisa Direct Post Public):**
   - Rekam layar (video `.mp4` durasi 1–2 menit) yang menampilkan:
     1. Anda membuka dashboard software di `https://domain-anda`.
     2. Klik **Hubungkan TikTok** → proses login OAuth TikTok → kembali ke dashboard dengan nama akun tampil.
     3. Memilih file video, mengisi judul, memilih Privacy, melihat opsi Komentar/Duet/Stitch, Commercial Content, dan teks Music Usage Confirmation (semuanya sudah ada di UI dashboard!).
     4. Klik **Mulai Upload** hingga muncul status berhasil.
   - Submit aplikasi ke **App Review**. Setelah disetujui, ubah `TIKTOK_SANDBOX_MODE=false` di `.env` dan gunakan Client Key/Secret versi Production.

---

## 4. Cara Menjalankan Software

```bash
cd social-auto-uploader
npm install
copy .env.example .env
# Edit file .env dan masukkan API Key / Client ID & Secret Anda
npm start
```

Buka browser dan akses `http://localhost:3000` (atau `BASE_URL` publik Anda).
