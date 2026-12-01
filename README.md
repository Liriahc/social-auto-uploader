# social-auto-uploader

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Platforms](https://img.shields.io/badge/Platforms-YouTube%20%7C%20Facebook%20%7C%20Instagram%20%7C%20TikTok-ff4d6d)

> **Language / Bahasa:** [🇬🇧 English](#english) · [🇮🇩 Bahasa Indonesia](#bahasa-indonesia) · [📸 Visual Setup Guide](#visual-setup-guide) · [👥 Contributors](#contributors)

### 🖥️ Web Dashboard Preview
![Social Auto Uploader Dashboard](./docs/images/01-dashboard.png)

---

<a id="english"></a>
## 🇬🇧 English

**social-auto-uploader** is a **free, open-source** web application for creators and developers to automatically upload, batch-publish, and schedule videos to **YouTube, Facebook Pages, Instagram Reels, and TikTok** using their **official APIs**.

No need to build a multi-platform uploader from scratch — simply clone or deploy this repository and **create/plug in your own official API keys** (Bring Your Own Key / BYOK).

### ✨ Key Features
- **Official OAuth 2.0 Integrations**:
  - **YouTube Data API v3** — Resumable video upload, auto token refresh, privacy controls, and `containsSyntheticMedia` (AI label).
  - **Meta Graph API (Facebook & Instagram)** — Long-lived token exchange, multi-Page & Instagram Business Account selector, Facebook Page video upload, and **Instagram Reels Resumable Upload** (`rupload.facebook.com`, no external video hosting required).
  - **TikTok Content Posting API v2** — OAuth 2.0 with PKCE, `creator_info/query`, chunked `FILE_UPLOAD`, Direct Post & Inbox/Draft modes, full TikTok UX audit compliance, and `is_aigc` (AI-generated content label).
- **Single & Batch Upload**: Upload up to **30 videos at once** with individual titles per video.
- **Universal Auto-Scheduler**: Built-in server queue scheduler supporting scheduled posting with customizable intervals across **YouTube, Facebook, Instagram, and TikTok**.
- **Web UI API Key Settings**: Configure your own API keys directly from the **⚙ Pengaturan API Key** panel (automatically persisted to `.env` locally).
- **App Review Ready**: Includes built-in `/privacy`, `/terms`, and `/data-deletion` pages plus Vercel serverless support (`vercel.json` + `api/index.js`) to help you pass official YouTube, Meta, and TikTok App Reviews.

### 🛠️ Tech Stack
- **Backend**: Node.js, Express, Multer, Axios, Form-Data, Dotenv
- **Frontend**: Vanilla HTML5, CSS3, JavaScript (zero build step, lightweight & fast)
- **Auth & APIs**: OAuth 2.0 (PKCE for TikTok), Resumable/Chunked Binary Uploads, Local JSON Queue & Token Store

### 🚀 Quick Start (Bring Your Own API Keys)
1. **Clone & Install**
   ```bash
   git clone https://github.com/Liriahc/social-auto-uploader.git
   cd social-auto-uploader
   npm install
   cp .env.example .env
   ```
2. **Run Locally**
   ```bash
   npm start
   ```
   Open `http://localhost:3000` in your browser.
3. **Create & Enter Your Own Official API Keys**
   - This repository **does not include any pre-configured API keys**. Every user must create their own developer apps on **Google Cloud Console (YouTube)**, **Meta for Developers (FB & IG)**, and **TikTok for Developers**.
   - Click **⚙ Pengaturan API Key** in the top bar (or edit `.env`) to enter your keys.
   - See the visual walkthrough below or the detailed guide in [PANDUAN_API_KEY.md](./PANDUAN_API_KEY.md).

### ⚠️ Disclaimer & License
- This project is **100% free and open-source** under the [MIT License](./LICENSE).
- The software is provided **"AS IS"**, without warranty of any kind.
- **The author (`Liriahc`) is NOT responsible** for any misuse, spam, copyright infringement, API quota abuse, account suspension/ban, or violations of YouTube, Meta (Facebook/Instagram), or TikTok Terms of Service. Users are solely responsible for the content they publish and for complying with all platform policies.

---

<a id="bahasa-indonesia"></a>
## 🇮🇩 Bahasa Indonesia

**social-auto-uploader** adalah software web **gratis dan open-source** bagi kreator maupun developer untuk otomatis upload, batch upload, dan menjadwalkan video ke **YouTube, Facebook Page, Instagram Reels, dan TikTok** melalui **API resmi** masing-masing platform.

Anda tidak perlu membuat software dari nol — cukup clone atau deploy repository ini lalu **buat dan masukkan API Key resmi milik Anda sendiri** (*Bring Your Own API Key*).

### ✨ Fitur Utama
- **Integrasi Official OAuth 2.0**:
  - **YouTube Data API v3** — Resumable Upload, auto-refresh token, pengaturan privasi, dan label konten AI (`containsSyntheticMedia`).
  - **Meta Graph API (Facebook & Instagram)** — Long-lived token, pemilih banyak Facebook Page & Instagram Business, upload video ke Facebook Page, serta **Instagram Reels Resumable Upload** (`rupload.facebook.com`, langsung dari file lokal tanpa perlu hosting URL eksternal).
  - **TikTok Content Posting API v2** — OAuth 2.0 PKCE, `creator_info/query`, chunked `FILE_UPLOAD`, mode Direct Post & Draft/Inbox, panel UX sesuai standar audit TikTok, dan label konten AI (`is_aigc`).
- **Single & Batch Upload**: Upload 1 hingga **30 video sekaligus** dengan judul terpisah untuk setiap video.
- **Auto-Scheduler Universal**: Penjadwalan otomatis dengan interval bebas (30 menit, 1 jam, 6 jam, 1 hari, dll.) yang berlaku untuk **YouTube, Facebook, Instagram, dan TikTok**.
- **Menu Pengaturan API Key di Web UI**: Masukkan API Key & Secret langsung dari tombol **⚙ Pengaturan API Key** di dashboard (otomatis tersimpan ke `.env` di PC lokal).
- **Siap App Review**: Sudah dilengkapi halaman `/privacy`, `/terms`, `/data-deletion`, serta dukungan deploy **Vercel** (`vercel.json` + `api/index.js`) untuk keperluan verifikasi domain & App Review.

### 🚀 Cara Menggunakan (Buat API Key Anda Sendiri)
1. **Clone & Instalasi**
   ```bash
   git clone https://github.com/Liriahc/social-auto-uploader.git
   cd social-auto-uploader
   npm install
   cp .env.example .env
   ```
2. **Jalankan di PC Lokal**
   ```bash
   npm start
   ```
   Buka `http://localhost:3000` di browser Anda.
3. **Buat & Masukkan API Key Resmi Milik Anda Sendiri**
   - Repository ini **tidak menyertakan API Key bawaan**. Setiap pengguna wajib membuat API Key sendiri di **Google Cloud Console (YouTube)**, **Meta for Developers (FB & IG)**, dan **TikTok for Developers**.
   - Klik **⚙ Pengaturan API Key** di pojok kanan atas dashboard (atau edit file `.env`) untuk memasukkan kredensial Anda.
   - Lihat panduan visual di bawah atau panduan lengkap di [PANDUAN_API_KEY.md](./PANDUAN_API_KEY.md).

### ⚠️ Penafian (Disclaimer) & Lisensi
- Software ini **100% gratis dan open-source** di bawah [Lisensi MIT](./LICENSE).
- Perangkat lunak disediakan **"SEBAGAIMANA ADANYA" (*AS IS*)** tanpa jaminan dalam bentuk apa pun.
- **Pembuat (`Liriahc`) TIDAK bertanggung jawab** atas segala bentuk penyalahgunaan, spam, pelanggaran hak cipta, penyalahgunaan kuota API, pemblokiran/banned akun, maupun pelanggaran Syarat & Ketentuan YouTube, Meta (Facebook/Instagram), dan TikTok. Pengguna bertanggung jawab penuh atas seluruh konten dan kepatuhan terhadap aturan masing-masing platform.

---

<a id="visual-setup-guide"></a>
## 📸 Visual Setup Guide / Panduan Visual

### 1. Deploy Online Gratis ke Vercel (Untuk URL HTTPS App Review)
Import repo ini di [vercel.com](https://vercel.com) (paket **Hobby / Free**, tanpa kartu kredit, Preset **Express** otomatis terdeteksi):

![Vercel Deploy Setup](./docs/images/03-vercel-deploy.png)

### 2. Pengaturan API Key di Web UI (Lokal)
Klik **⚙ Pengaturan API Key** di pojok kanan atas untuk mengisi API Key YouTube, Meta, dan TikTok Anda secara langsung tanpa edit `.env` manual:

![API Key Settings Modal](./docs/images/02-settings-modal.png)

### 3. Setup TikTok for Developers (Login Kit + Content Posting API)
Tambahkan **Login Kit** (isi Redirect URI `https://<domain-anda>/auth/tiktok/callback`) dan **Content Posting API** (aktifkan toggle **Direct Post**), lalu pastikan hanya memilih 3 scope: `user.info.basic`, `video.publish`, `video.upload`:

![TikTok Products Setup](./docs/images/04-tiktok-products.png)
![TikTok Scopes Setup](./docs/images/05-tiktok-scopes.png)

### 4. Setup Meta for Developers (Facebook Page + Instagram Reels)
Pada tahap **Tambahkan kasus penggunaan → Pengelolaan konten**, centang **Kelola pesan & konten di Instagram** dan **Kelola segala sesuatu di Halaman Anda**:

![Meta Use Cases Setup](./docs/images/06-meta-usecases.png)

### 5. Setup YouTube Data API v3 (Google Cloud Console)
Aktifkan **YouTube Data API v3**, tambahkan Gmail channel Anda ke **Test users**, lalu buat **OAuth client ID (Web application)** dengan 2 Redirect URI berikut:

![YouTube OAuth Redirect URIs](./docs/images/07-youtube-oauth.png)

---

<a id="contributors"></a>
## 👥 Contributors / Kontributor

Proyek ini dikembangkan melalui kolaborasi *human-in-the-loop* antara pembuat proyek dan AI engineering assistant:

| Contributor | Role / Peran | Contribution |
| :--- | :--- | :---: |
| **Liriahc** (Project Owner) | Ide & arah produk, spesifikasi fitur (Batch Upload, Scheduler, AI Label, BYOK UI), konfigurasi developer console (TikTok, Meta, Google Cloud), deploy Vercel, pengujian *end-to-end*, dan pengajuan App Review. | **40%** |
| **Antigravity** (Google DeepMind AI Assistant) | Arsitektur sistem, implementasi full-stack (Node.js/Express, OAuth 2.0 + PKCE, integrasi API YouTube/Meta/TikTok, Auto-Scheduler Queue, Web Dashboard UI), konfigurasi serverless Vercel, dan penulisan dokumentasi. | **60%** |
