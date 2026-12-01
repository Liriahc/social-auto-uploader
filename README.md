# social-auto-uploader

Software web untuk otomatis upload & menjadwalkan video ke **YouTube, Facebook Page, Instagram Reels, dan TikTok** melalui Official API resmi masing-masing platform.

## Fitur Utama
- **Official OAuth 2.0 Login**: YouTube Data API v3, Meta Graph API (Facebook Page + Instagram Reels Resumable Upload), dan TikTok Content Posting API v2 (PKCE).
- **Single & Batch Upload**: Unggah 1 hingga 30 video sekaligus dengan judul terpisah per video.
- **Auto-Scheduler Universal**: Jadwalkan posting otomatis untuk **YouTube, Facebook, Instagram, dan TikTok** lengkap dengan jeda antar video.
- **Label Konten AI (AIGC)**: Mendukung parameter `is_aigc` (TikTok) dan `containsSyntheticMedia` (YouTube).
- **Pengaturan API Key di Web UI**: Kelola API Key & Secret langsung dari menu **⚙ Pengaturan API Key** tanpa edit file manual.
- **Siap App Review**: Sudah dilengkapi halaman `/privacy`, `/terms`, `/data-deletion`, dan panel UX wajib TikTok (`creator_info/query`, Privacy, Comment/Duet/Stitch, Commercial Disclosure, Music Usage Confirmation).

## Cara Menjalankan Lokal
```bash
npm install
cp .env.example .env
npm start
```
Buka `http://localhost:3000` di browser.

## Cara Online-kan Gratis (HTTPS untuk App Review)
Karena aplikasi ini memiliki server backend Node.js (OAuth & Upload API), hubungkan repo GitHub ini ke **Render.com** (file `render.yaml` sudah tersedia), **Railway**, atau **Koyeb**. Setelah mendapat URL HTTPS (misalnya `https://social-auto-uploader.onrender.com`), masukkan ke `BASE_URL` melalui menu **⚙ Pengaturan API Key**.

## Panduan API Key & App Review
Lihat panduan lengkap langkah demi langkah di [PANDUAN_API_KEY.md](./PANDUAN_API_KEY.md).
