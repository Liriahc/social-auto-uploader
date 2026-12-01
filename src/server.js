const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const multer = require('multer');

const storage = require('./storage');
const scheduler = require('./scheduler');
const youtube = require('./platforms/youtube');
const meta = require('./platforms/meta');
const tiktok = require('./platforms/tiktok');

const app = express();
const PORT = process.env.PORT || 3000;
const ENV_PATH = path.join(__dirname, '..', '.env');

function getBaseUrl() {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/$/, '');
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return `http://localhost:${PORT}`;
}
function getAppName() {
  return process.env.APP_NAME || 'Social Auto Uploader';
}
function getContactEmail() {
  return process.env.CONTACT_EMAIL || 'admin@example.com';
}

const EDITABLE_ENV_KEYS = [
  'BASE_URL',
  'APP_NAME',
  'CONTACT_EMAIL',
  'YOUTUBE_CLIENT_ID',
  'YOUTUBE_CLIENT_SECRET',
  'META_APP_ID',
  'META_APP_SECRET',
  'META_GRAPH_VERSION',
  'TIKTOK_CLIENT_KEY',
  'TIKTOK_CLIENT_SECRET',
  'TIKTOK_SANDBOX_MODE',
];

function saveEnvSettings(updates) {
  if (process.env.VERCEL) {
    for (const key of EDITABLE_ENV_KEYS) {
      if (updates[key] === undefined) continue;
      process.env[key] = String(updates[key]).replace(/[\r\n]/g, '').trim();
    }
    return;
  }
  let content = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const lines = content ? content.split(/\r?\n/) : [];

  for (const key of EDITABLE_ENV_KEYS) {
    if (updates[key] === undefined) continue;
    const val = String(updates[key]).replace(/[\r\n]/g, '').trim();
    process.env[key] = val;

    const regex = new RegExp(`^\\s*${key}\\s*=`);
    const idx = lines.findIndex((line) => regex.test(line));
    if (idx !== -1) {
      lines[idx] = `${key}=${val}`;
    } else {
      lines.push(`${key}=${val}`);
    }
  }

  fs.writeFileSync(ENV_PATH, lines.join('\n'), 'utf8');
}

const UPLOADS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'social-auto-uploader-uploads')
  : path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const upload = multer({
  dest: UPLOADS_DIR,
  limits: { fileSize: 1024 * 1024 * 1024 }, // 1 GB
});

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '..', 'public')));

// Helper cookie ringan (penting untuk Vercel serverless agar state/PKCE & token tidak hilang antar request)
function parseCookies(req) {
  const raw = req.headers.cookie || '';
  const out = {};
  raw.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx === -1) return;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  });
  return out;
}

function setCookie(res, name, value, maxAgeSec = 900) {
  const isHttps = getBaseUrl().startsWith('https://');
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isHttps) attrs.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  const list = Array.isArray(existing) ? existing : existing ? [existing] : [];
  list.push(attrs.join('; '));
  res.setHeader('Set-Cookie', list);
}

// Sinkronisasi token dari cookie pada lingkungan Vercel serverless
app.use((req, res, next) => {
  if (process.env.VERCEL) {
    const cookies = parseCookies(req);
    if (cookies.sau_tokens) {
      try {
        const parsed = JSON.parse(Buffer.from(cookies.sau_tokens, 'base64url').toString('utf8'));
        for (const [plat, tok] of Object.entries(parsed)) {
          if (tok && !storage.getPlatformToken(plat)) {
            storage.savePlatformToken(plat, tok);
          }
        }
      } catch {}
    }
  }
  next();
});

function persistTokensCookie(res) {
  if (!process.env.VERCEL) return;
  try {
    const all = storage.getTokens();
    const encoded = Buffer.from(JSON.stringify(all), 'utf8').toString('base64url');
    setCookie(res, 'sau_tokens', encoded, 7 * 24 * 3600);
  } catch {}
}

// State CSRF sederhana untuk OAuth (memori + cookie fallback untuk Vercel)
const oauthStates = new Map();
function createState(platform, res, extra = {}) {
  const state = crypto.randomBytes(16).toString('hex');
  oauthStates.set(state, { platform, createdAt: Date.now(), ...extra });
  if (res) {
    const payload = Buffer.from(
      JSON.stringify({ state, platform, createdAt: Date.now(), ...extra }),
      'utf8'
    ).toString('base64url');
    setCookie(res, `oauth_${platform}`, payload, 900);
  }
  return state;
}
function consumeState(state, expectedPlatform, req) {
  const entry = oauthStates.get(state);
  oauthStates.delete(state);
  if (entry && entry.platform === expectedPlatform && Date.now() - entry.createdAt < 15 * 60 * 1000) {
    return entry;
  }
  if (req) {
    const cookies = parseCookies(req);
    const raw = cookies[`oauth_${expectedPlatform}`];
    if (raw) {
      try {
        const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
        if (
          parsed.state === state &&
          parsed.platform === expectedPlatform &&
          Date.now() - parsed.createdAt < 15 * 60 * 1000
        ) {
          return parsed;
        }
      } catch {}
    }
  }
  return null;
}

// ============================================================================
// 1. HALAMAN LEGAL & COMPLIANCE (WAJIB UNTUK APP REVIEW YT, META, & TIKTOK)
// ============================================================================
function renderLegalPage(title, bodyHtml) {
  const appName = getAppName();
  const contactEmail = getContactEmail();
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} - ${appName}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 820px; margin: 40px auto; padding: 0 20px; line-height: 1.65; color: #1e293b; background: #f8fafc; }
    .card { background: #fff; padding: 32px; border-radius: 12px; box-shadow: 0 2px 12px rgba(0,0,0,0.06); }
    h1 { margin-top: 0; color: #0f172a; }
    h2 { margin-top: 24px; color: #334155; font-size: 1.15rem; }
    a { color: #2563eb; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p><strong>Aplikasi:</strong> ${appName} &nbsp;|&nbsp; <strong>Kontak:</strong> ${contactEmail}</p>
    ${bodyHtml}
    <hr style="margin: 28px 0; border: 0; border-top: 1px solid #e2e8f0;" />
    <p><a href="/">&larr; Kembali ke Dashboard ${appName}</a></p>
  </div>
</body>
</html>`;
}

app.get('/privacy', (req, res) => {
  const appName = getAppName();
  const contactEmail = getContactEmail();
  res.send(
    renderLegalPage(
      'Privacy Policy (Kebijakan Privasi)',
      `
      <p>Terakhir diperbarui: ${new Date().toISOString().slice(0, 10)}</p>
      <h2>1. Data yang Kami Kumpulkan</h2>
      <p>${appName} hanya mengakses data akun media sosial yang secara eksplisit Anda izinkan melalui OAuth 2.0 resmi (YouTube, Facebook, Instagram, dan TikTok), meliputi informasi profil dasar (nama channel/halaman/username) dan token akses untuk mengunggah konten video atas perintah Anda.</p>
      <h2>2. Penggunaan Data</h2>
      <p>Data dan token OAuth hanya digunakan secara lokal untuk mempublikasikan video yang Anda pilih ke platform tujuan. Kami tidak menjual, membagikan, atau mengirimkan data Anda ke pihak ketiga mana pun.</p>
      <h2>3. Penyimpanan & Penghapusan Data</h2>
      <p>Token OAuth disimpan secara lokal di server pribadi Anda. File video sementara akan otomatis dihapus setelah proses upload selesai. Anda dapat mencabut akses kapan saja melalui tombol <strong>Disconnect</strong> di dashboard atau halaman <a href="/data-deletion">Data Deletion</a>.</p>
      <h2>4. Kontak</h2>
      <p>Pertanyaan terkait privasi dapat dikirimkan ke: <a href="mailto:${contactEmail}">${contactEmail}</a>.</p>
      `
    )
  );
});

app.get('/terms', (req, res) => {
  const appName = getAppName();
  res.send(
    renderLegalPage(
      'Terms of Service (Syarat & Ketentuan)',
      `
      <p>Terakhir diperbarui: ${new Date().toISOString().slice(0, 10)}</p>
      <h2>1. Penggunaan Layanan</h2>
      <p>${appName} adalah perangkat lunak bantu untuk mengunggah video ke akun YouTube, Facebook, Instagram, dan TikTok milik Anda sendiri melalui API resmi masing-masing platform.</p>
      <h2>2. Tanggung Jawab Konten</h2>
      <p>Pengguna bertanggung jawab penuh atas seluruh video, judul, deskripsi, dan hak cipta konten yang diunggah. Pengguna wajib mematuhi Pedoman Komunitas dan Ketentuan Layanan YouTube, Meta (Facebook & Instagram), serta TikTok.</p>
      <h2>3. Kepatuhan API Pihak Ketiga</h2>
      <p>Dengan menggunakan fitur unggah YouTube, pengguna menyetujui <a href="https://www.youtube.com/t/terms" target="_blank">YouTube Terms of Service</a> dan <a href="https://policies.google.com/privacy" target="_blank">Google Privacy Policy</a>.</p>
      `
    )
  );
});

app.get('/data-deletion', (req, res) => {
  const appName = getAppName();
  const contactEmail = getContactEmail();
  res.send(
    renderLegalPage(
      'User Data Deletion Instructions',
      `
      <p>Untuk menghapus seluruh data dan token akun Anda dari ${appName}:</p>
      <ol>
        <li>Buka dashboard ${appName} dan klik tombol <strong>Disconnect</strong> pada platform terkait.</li>
        <li>Atau cabut izin aplikasi langsung dari pengaturan keamanan akun Google, Facebook/Instagram, atau TikTok Anda.</li>
        <li>Atau kirim email permintaan penghapusan ke <a href="mailto:${contactEmail}">${contactEmail}</a>.</li>
      </ol>
      `
    )
  );
});

app.post('/data-deletion', (req, res) => {
  // Endpoint callback standar untuk Meta Data Deletion Request
  const confirmationCode = crypto.randomBytes(8).toString('hex');
  res.json({
    url: `${getBaseUrl()}/data-deletion?code=${confirmationCode}`,
    confirmation_code: confirmationCode,
  });
});

// ============================================================================
// 2. OAUTH 2.0 LOGIN & CALLBACK ROUTES
// ============================================================================
app.get('/auth/youtube', (req, res) => {
  if (!youtube.isConfigured()) {
    return res.status(400).send('YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET belum diisi di file .env');
  }
  const state = createState('youtube', res);
  res.redirect(youtube.getAuthUrl(state));
});

app.get('/auth/youtube/callback', async (req, res) => {
  const { code, state, error } = req.query;
  if (error) return res.redirect(`/?error=${encodeURIComponent(`YouTube OAuth ditolak: ${error}`)}`);
  if (!code || !consumeState(state, 'youtube', req)) {
    return res.redirect('/?error=State+OAuth+YouTube+tidak+valid');
  }
  try {
    await youtube.handleCallback(code);
    persistTokensCookie(res);
    res.redirect('/?connected=youtube');
  } catch (err) {
    console.error('[YouTube Callback Error]', err.response?.data || err.message);
    res.redirect(`/?error=${encodeURIComponent(err.response?.data?.error_description || err.message)}`);
  }
});

app.get('/auth/meta', (req, res) => {
  if (!meta.isConfigured()) {
    return res.status(400).send('META_APP_ID / META_APP_SECRET belum diisi di file .env');
  }
  const state = createState('meta', res);
  res.redirect(meta.getAuthUrl(state));
});

app.get('/auth/meta/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  if (error) {
    return res.redirect(`/?error=${encodeURIComponent(error_description || error)}`);
  }
  if (!code || !consumeState(state, 'meta', req)) {
    return res.redirect('/?error=State+OAuth+Meta+tidak+valid');
  }
  try {
    await meta.handleCallback(code);
    persistTokensCookie(res);
    res.redirect('/?connected=meta');
  } catch (err) {
    console.error('[Meta Callback Error]', err.response?.data || err.message);
    res.redirect(`/?error=${encodeURIComponent(err.response?.data?.error?.message || err.message)}`);
  }
});

app.get('/auth/tiktok', (req, res) => {
  if (!tiktok.isConfigured()) {
    return res.status(400).send('TIKTOK_CLIENT_KEY / TIKTOK_CLIENT_SECRET belum diisi di file .env');
  }
  const tempState = crypto.randomBytes(16).toString('hex');
  const { url, codeVerifier } = tiktok.getAuthUrl(tempState);
  // Simpan state + codeVerifier ke cookie & map agar aman di Vercel serverless
  oauthStates.set(tempState, { platform: 'tiktok', createdAt: Date.now(), codeVerifier });
  const payload = Buffer.from(
    JSON.stringify({ state: tempState, platform: 'tiktok', createdAt: Date.now(), codeVerifier }),
    'utf8'
  ).toString('base64url');
  setCookie(res, 'oauth_tiktok', payload, 900);
  res.redirect(url);
});

app.get('/auth/tiktok/callback', async (req, res) => {
  const { code, state, error, error_description } = req.query;
  if (error) {
    return res.redirect(`/?error=${encodeURIComponent(error_description || error)}`);
  }
  const stateData = consumeState(state, 'tiktok', req);
  if (!code || !stateData) {
    return res.redirect('/?error=State+OAuth+TikTok+tidak+valid');
  }
  try {
    await tiktok.handleCallback(code, state, stateData.codeVerifier || '');
    persistTokensCookie(res);
    res.redirect('/?connected=tiktok');
  } catch (err) {
    console.error('[TikTok Callback Error]', err.response?.data || err.message);
    res.redirect(`/?error=${encodeURIComponent(err.response?.data?.error_description || err.message)}`);
  }
});

// ============================================================================
// 3. API DASHBOARD, STATUS, DAN UPLOAD MULTI-PLATFORM
// ============================================================================
app.get('/api/status', (req, res) => {
  const ytToken = storage.getPlatformToken('youtube');
  const metaToken = storage.getPlatformToken('meta');
  const ttToken = storage.getPlatformToken('tiktok');
  const baseUrl = getBaseUrl();

  res.json({
    appName: getAppName(),
    baseUrl,
    urls: {
      privacy: `${baseUrl}/privacy`,
      terms: `${baseUrl}/terms`,
      dataDeletion: `${baseUrl}/data-deletion`,
      youtubeCallback: youtube.getConfig().redirectUri,
      metaCallback: meta.getConfig().redirectUri,
      tiktokCallback: tiktok.getConfig().redirectUri,
    },
    platforms: {
      youtube: {
        configured: youtube.isConfigured(),
        connected: Boolean(ytToken?.accessToken),
        account: ytToken?.channel || null,
      },
      meta: {
        configured: meta.isConfigured(),
        connected: Boolean(metaToken?.userAccessToken),
        pages: (metaToken?.pages || []).map((p) => ({
          id: p.id,
          name: p.name,
          instagram: p.instagram,
        })),
        selectedPageId: metaToken?.selectedPageId || null,
        selectedIgPageId: metaToken?.selectedIgPageId || null,
      },
      tiktok: {
        configured: tiktok.isConfigured(),
        connected: Boolean(ttToken?.accessToken),
        sandboxMode: tiktok.getConfig().sandboxMode,
        account: ttToken?.user || null,
      },
    },
  });
});

app.get('/api/settings', (req, res) => {
  res.json({
    BASE_URL: getBaseUrl(),
    APP_NAME: getAppName(),
    CONTACT_EMAIL: getContactEmail(),
    YOUTUBE_CLIENT_ID: process.env.YOUTUBE_CLIENT_ID || '',
    YOUTUBE_CLIENT_SECRET: process.env.YOUTUBE_CLIENT_SECRET || '',
    META_APP_ID: process.env.META_APP_ID || '',
    META_APP_SECRET: process.env.META_APP_SECRET || '',
    META_GRAPH_VERSION: process.env.META_GRAPH_VERSION || 'v21.0',
    TIKTOK_CLIENT_KEY: process.env.TIKTOK_CLIENT_KEY || '',
    TIKTOK_CLIENT_SECRET: process.env.TIKTOK_CLIENT_SECRET || '',
    TIKTOK_SANDBOX_MODE: String(process.env.TIKTOK_SANDBOX_MODE || 'true').toLowerCase() === 'true',
  });
});

app.post('/api/settings', (req, res) => {
  try {
    const body = req.body || {};
    saveEnvSettings({
      ...body,
      TIKTOK_SANDBOX_MODE: body.TIKTOK_SANDBOX_MODE ? 'true' : 'false',
    });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: `Gagal menyimpan .env: ${err.message}` });
  }
});

app.post('/api/disconnect/:platform', (req, res) => {
  const { platform } = req.params;
  if (!['youtube', 'meta', 'tiktok'].includes(platform)) {
    return res.status(400).json({ error: 'Platform tidak dikenal.' });
  }
  storage.removePlatformToken(platform);
  persistTokensCookie(res);
  res.json({ success: true });
});

app.post('/api/meta/select', (req, res) => {
  const saved = storage.getPlatformToken('meta');
  if (!saved) return res.status(400).json({ error: 'Meta belum terhubung.' });
  const { selectedPageId, selectedIgPageId } = req.body;
  storage.savePlatformToken('meta', {
    ...saved,
    selectedPageId: selectedPageId ?? saved.selectedPageId,
    selectedIgPageId: selectedIgPageId ?? saved.selectedIgPageId,
  });
  res.json({ success: true });
});

app.get('/api/tiktok/creator-info', async (req, res) => {
  try {
    const info = await tiktok.getCreatorInfo();
    res.json({ success: true, data: info });
  } catch (err) {
    res.status(400).json({
      success: false,
      error: err.response?.data?.error?.message || err.message,
    });
  }
});

app.get('/api/history', (req, res) => {
  res.json({ items: storage.getHistory() });
});

app.get('/api/queue', (req, res) => {
  res.json({ items: scheduler.getQueue() });
});

app.delete('/api/queue/:id', (req, res) => {
  try {
    const removed = scheduler.cancelJob(req.params.id);
    if (!removed) return res.status(404).json({ error: 'Antrean tidak ditemukan.' });
    res.json({ success: true });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/queue/:id/run-now', async (req, res) => {
  try {
    const historyItem = await scheduler.processJobById(req.params.id);
    if (!historyItem) return res.status(404).json({ error: 'Antrean tidak ditemukan atau sedang diproses.' });
    res.json({ success: true, job: historyItem });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/upload', upload.array('videos', 30), async (req, res) => {
  const files = req.files || [];
  if (files.length === 0) {
    return res.status(400).json({ error: 'Pilih minimal 1 file video.' });
  }

  let targets = [];
  let itemsMeta = [];
  try {
    targets = JSON.parse(req.body.platforms || '[]');
  } catch {
    targets = [];
  }
  try {
    itemsMeta = JSON.parse(req.body.itemsMeta || '[]');
  } catch {
    itemsMeta = [];
  }

  if (!Array.isArray(targets) || targets.length === 0) {
    files.forEach((f) => fs.unlink(f.path, () => {}));
    return res.status(400).json({ error: 'Pilih minimal 1 platform tujuan.' });
  }

  const baseTitle = req.body.title || '';
  const baseDescription = req.body.description || '';
  const tags = (req.body.tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  const isAiGenerated = req.body.isAiGenerated === 'true';
  const scheduleMode = req.body.scheduleMode || 'now'; // 'now' | 'schedule'
  const scheduleStart = req.body.scheduleStart || '';
  const intervalMinutes = Math.max(0, Number(req.body.intervalMinutes || 0));

  const commonOpts = {
    targets,
    tags,
    isAiGenerated,
    youtubePrivacy: req.body.youtubePrivacy || 'private',
    madeForKids: req.body.madeForKids === 'true',
    tiktokPrivacy: req.body.tiktokPrivacy || 'SELF_ONLY',
    tiktokPostMode: req.body.tiktokPostMode || 'direct',
    tiktokDisableComment: req.body.tiktokDisableComment === 'true',
    tiktokDisableDuet: req.body.tiktokDisableDuet === 'true',
    tiktokDisableStitch: req.body.tiktokDisableStitch === 'true',
    tiktokBrandContent: req.body.tiktokBrandContent === 'true',
    tiktokBrandOrganic: req.body.tiktokBrandOrganic === 'true',
  };

  // Helper pemetaan override metadata per-video dari spreadsheet
  function resolveItemOpts(metaItem) {
    const itemTags = Array.isArray(metaItem.tags) && metaItem.tags.length ? metaItem.tags : tags;
    const itemAi = typeof metaItem.isAiGenerated === 'boolean' ? metaItem.isAiGenerated : isAiGenerated;
    const itemKids = typeof metaItem.madeForKids === 'boolean' ? metaItem.madeForKids : commonOpts.madeForKids;
    const itemCat = metaItem.categoryId ? String(metaItem.categoryId) : '22';
    const itemYtPrivacy = ['public', 'unlisted', 'private'].includes((metaItem.privacy || '').toLowerCase())
      ? metaItem.privacy.toLowerCase()
      : commonOpts.youtubePrivacy;
    const itemTtPrivacy = ['PUBLIC_TO_EVERYONE', 'MUTUAL_FOLLOW_FRIENDS', 'FOLLOWER_OF_CREATOR', 'SELF_ONLY'].includes(
      (metaItem.privacy || '').toUpperCase()
    )
      ? metaItem.privacy.toUpperCase()
      : commonOpts.tiktokPrivacy;
    const itemDisableComment =
      typeof metaItem.allowComment === 'boolean' ? !metaItem.allowComment : commonOpts.tiktokDisableComment;
    const itemDisableDuet =
      typeof metaItem.allowDuet === 'boolean' ? !metaItem.allowDuet : commonOpts.tiktokDisableDuet;
    const itemDisableStitch =
      typeof metaItem.allowStitch === 'boolean' ? !metaItem.allowStitch : commonOpts.tiktokDisableStitch;

    return {
      ...commonOpts,
      tags: itemTags,
      isAiGenerated: itemAi,
      youtubeCategoryId: itemCat,
      youtubePrivacy: itemYtPrivacy,
      madeForKids: itemKids,
      tiktokPrivacy: itemTtPrivacy,
      tiktokDisableComment: itemDisableComment,
      tiktokDisableDuet: itemDisableDuet,
      tiktokDisableStitch: itemDisableStitch,
    };
  }

  // Kasus 1: Upload langsung 1 video sekarang (tanpa antrean)
  if (files.length === 1 && scheduleMode === 'now') {
    const file = files[0];
    const metaItem = itemsMeta[0] || {};
    const title = metaItem.title || baseTitle || file.originalname.replace(/\.[^.]+$/, '');
    const description =
      metaItem.description !== undefined && metaItem.description !== '' ? metaItem.description : baseDescription;

    try {
      const historyItem = await scheduler.executeUploadJob({
        filePath: file.path,
        originalName: file.originalname,
        sizeBytes: file.size,
        mimeType: file.mimetype || 'video/mp4',
        title,
        description,
        ...resolveItemOpts(metaItem),
      });
      return res.json({ success: true, mode: 'immediate', job: historyItem });
    } catch (err) {
      return res.status(500).json({ error: err.message });
    } finally {
      fs.unlink(file.path, () => {});
    }
  }

  // Kasus 2: Dijadwalkan ATAU Batch Upload (>1 video) -> masuk ke Scheduler Queue
  const startTimeMs =
    scheduleMode === 'schedule' && scheduleStart
      ? new Date(scheduleStart).getTime()
      : Date.now();

  if (Number.isNaN(startTimeMs)) {
    files.forEach((f) => fs.unlink(f.path, () => {}));
    return res.status(400).json({ error: 'Format tanggal & jam jadwal tidak valid.' });
  }

  // Jika batch upload "sekarang" tanpa interval, beri jeda aman 30 detik antar video agar tidak kena rate-limit
  const effectiveIntervalMs =
    intervalMinutes > 0
      ? intervalMinutes * 60 * 1000
      : scheduleMode === 'now'
      ? 30 * 1000
      : 0;

  const queuedJobs = [];
  files.forEach((file, idx) => {
    const metaItem = itemsMeta[idx] || {};
    const cleanName = file.originalname.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
    const title =
      metaItem.title ||
      (files.length > 1 && baseTitle ? `${baseTitle} #${idx + 1}` : baseTitle || cleanName);
    const description =
      metaItem.description !== undefined && metaItem.description !== ''
        ? metaItem.description
        : baseDescription;
    const itemScheduledAt = metaItem.scheduledAt
      ? new Date(metaItem.scheduledAt).toISOString()
      : new Date(startTimeMs + idx * effectiveIntervalMs).toISOString();

    const resolvedOpts = resolveItemOpts(metaItem);
    const isFutureSchedule =
      scheduleMode === 'schedule' && new Date(itemScheduledAt).getTime() > Date.now() + 60000;

    // Pisahkan platform yang mendukung Native Cloud Schedule (YouTube & Facebook)
    // agar LANGSUNG di-upload sekarang ke server YT & FB sebagai "Dijadwalkan" (laptop boleh mati!)
    const nativeTargets = isFutureSchedule
      ? targets.filter((p) => p === 'youtube' || p === 'facebook')
      : [];
    const localTargets = isFutureSchedule
      ? targets.filter((p) => p !== 'youtube' && p !== 'facebook')
      : targets;

    let sharedStoredPath = file.path;
    let moved = false;

    if (nativeTargets.length > 0) {
      const { sanitized, storedPath } = scheduler.enqueueJob(
        sharedStoredPath,
        {
          originalName: file.originalname,
          sizeBytes: file.size,
          mimeType: file.mimetype || 'video/mp4',
          title,
          description,
          scheduledAt: itemScheduledAt,
          executeAt: new Date(Date.now() + idx * 3000).toISOString(), // Langsung upload sekarang!
          nativeScheduleAt: itemScheduledAt,
          ...resolvedOpts,
          targets: nativeTargets,
        },
        { moveFile: !moved }
      );
      sharedStoredPath = storedPath;
      moved = true;
      queuedJobs.push(sanitized);
    }

    if (localTargets.length > 0) {
      const { sanitized, storedPath } = scheduler.enqueueJob(
        sharedStoredPath,
        {
          originalName: file.originalname,
          sizeBytes: file.size,
          mimeType: file.mimetype || 'video/mp4',
          title,
          description,
          scheduledAt: itemScheduledAt,
          executeAt: itemScheduledAt,
          ...resolvedOpts,
          targets: localTargets,
        },
        { moveFile: !moved }
      );
      sharedStoredPath = storedPath;
      moved = true;
      queuedJobs.push(sanitized);
    }
  });

  res.json({
    success: true,
    mode: 'queued',
    count: queuedJobs.length,
    queued: queuedJobs,
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    scheduler.startScheduler();
    const baseUrl = getBaseUrl();
    console.log(`\n====================================================`);
    console.log(` ${getAppName()} berjalan di: ${baseUrl}`);
    console.log(` Privacy Policy : ${baseUrl}/privacy`);
    console.log(` Terms of Service: ${baseUrl}/terms`);
    console.log(` Data Deletion  : ${baseUrl}/data-deletion`);
    console.log(`====================================================\n`);
  });
}

module.exports = app;
