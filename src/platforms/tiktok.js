const fs = require('fs');
const crypto = require('crypto');
const axios = require('axios');
const { getPlatformToken, savePlatformToken } = require('../storage');

const TIKTOK_AUTH_URL = 'https://www.tiktok.com/v2/auth/authorize/';
const TIKTOK_API_BASE = 'https://open.tiktokapis.com/v2';

// Menyimpan code_verifier PKCE sementara di memori per state
const pkceStore = new Map();

function getConfig() {
  const baseUrl = (process.env.BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).trim().replace(/\/$/, '');
  return {
    clientKey: (process.env.TIKTOK_CLIENT_KEY || '').trim(),
    clientSecret: (process.env.TIKTOK_CLIENT_SECRET || '').trim(),
    redirectUri: `${baseUrl}/auth/tiktok/callback`,
    sandboxMode: String(process.env.TIKTOK_SANDBOX_MODE || 'true').trim().toLowerCase() === 'true',
  };
}

function isConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.clientKey && cfg.clientSecret);
}

function generatePkce() {
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

function getAuthUrl(state) {
  const cfg = getConfig();
  const { verifier, challenge } = generatePkce();
  pkceStore.set(state, verifier);

  const params = new URLSearchParams({
    client_key: cfg.clientKey,
    scope: 'user.info.basic,video.publish,video.upload',
    response_type: 'code',
    redirect_uri: cfg.redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return {
    url: `${TIKTOK_AUTH_URL}?${params.toString()}`,
    codeVerifier: verifier,
  };
}

async function handleCallback(code, state, fallbackVerifier = '') {
  const cfg = getConfig();
  const codeVerifier = pkceStore.get(state) || fallbackVerifier || '';
  pkceStore.delete(state);

  const body = new URLSearchParams({
    client_key: cfg.clientKey,
    client_secret: cfg.clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: cfg.redirectUri,
  });
  if (codeVerifier) body.append('code_verifier', codeVerifier);

  const tokenRes = await axios.post(`${TIKTOK_API_BASE}/oauth/token/`, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  const data = tokenRes.data;
  if (data.error) {
    throw new Error(`TikTok OAuth error: ${data.error_description || data.error}`);
  }

  const expiresAt = Date.now() + (data.expires_in || 86400) * 1000;

  // Ambil info profil dasar TikTok
  let userInfo = { openId: data.open_id, displayName: 'TikTok Creator' };
  try {
    const uRes = await axios.get(`${TIKTOK_API_BASE}/user/info/`, {
      params: { fields: 'open_id,display_name,avatar_url' },
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const u = uRes.data?.data?.user;
    if (u) {
      userInfo = {
        openId: u.open_id || data.open_id,
        displayName: u.display_name || 'TikTok Creator',
        avatarUrl: u.avatar_url || '',
      };
    }
  } catch (err) {
    console.warn('[TikTok] Gagal mengambil user info:', err.response?.data || err.message);
  }

  return savePlatformToken('tiktok', {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    openId: data.open_id,
    expiresAt,
    user: userInfo,
  });
}

async function getValidAccessToken() {
  const saved = getPlatformToken('tiktok');
  if (!saved || !saved.accessToken) {
    throw new Error('Akun TikTok belum terhubung. Silakan hubungkan terlebih dahulu.');
  }

  if (saved.expiresAt && Date.now() > saved.expiresAt - 120000) {
    if (!saved.refreshToken) {
      throw new Error('Token TikTok kedaluwarsa. Hubungkan ulang TikTok.');
    }
    const cfg = getConfig();
    const res = await axios.post(
      `${TIKTOK_API_BASE}/oauth/token/`,
      new URLSearchParams({
        client_key: cfg.clientKey,
        client_secret: cfg.clientSecret,
        grant_type: 'refresh_token',
        refresh_token: saved.refreshToken,
      }).toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    const data = res.data;
    const updated = savePlatformToken('tiktok', {
      ...saved,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || saved.refreshToken,
      expiresAt: Date.now() + (data.expires_in || 86400) * 1000,
    });
    return updated.accessToken;
  }

  return saved.accessToken;
}

/**
 * WAJIB oleh TikTok UX Guidelines (untuk App Review):
 * Memanggil creator_info/query sebelum user melakukan posting.
 */
async function getCreatorInfo() {
  const accessToken = await getValidAccessToken();
  const res = await axios.post(
    `${TIKTOK_API_BASE}/post/publish/creator_info/query/`,
    {},
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
    }
  );
  return res.data?.data || {};
}

/**
 * Upload video ke TikTok via Content Posting API v2 (FILE_UPLOAD).
 * Mendukung Direct Post (`direct`) maupun Upload ke Draft/Inbox (`inbox`).
 */
async function uploadVideo({
  filePath,
  title = '',
  privacyLevel = 'SELF_ONLY',
  disableComment = false,
  disableDuet = false,
  disableStitch = false,
  brandContentToggle = false,
  brandOrganicToggle = false,
  isAigc = false,
  postMode = 'direct', // 'direct' | 'inbox'
}) {
  const cfg = getConfig();
  const accessToken = await getValidAccessToken();
  const fileSize = fs.statSync(filePath).size;

  // Hitung chunk_size sesuai aturan TikTok:
  // Jika <= 64MB, upload dalam 1 chunk penuh. Jika > 64MB, gunakan chunk 10MB.
  const MAX_SINGLE_CHUNK = 64 * 1024 * 1024;
  const CHUNK_SIZE = fileSize <= MAX_SINGLE_CHUNK ? fileSize : 10 * 1024 * 1024;
  const totalChunkCount = Math.floor(fileSize / CHUNK_SIZE);

  // Catatan: Saat masih sandbox/unverified, TikTok mewajibkan Direct Post menggunakan SELF_ONLY
  const effectivePrivacy = cfg.sandboxMode ? 'SELF_ONLY' : privacyLevel;

  const isInbox = postMode === 'inbox';
  const initEndpoint = isInbox
    ? `${TIKTOK_API_BASE}/post/publish/inbox/video/init/`
    : `${TIKTOK_API_BASE}/post/publish/video/init/`;

  const payload = isInbox
    ? {
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: fileSize,
          chunk_size: CHUNK_SIZE,
          total_chunk_count: totalChunkCount,
        },
      }
    : {
        post_info: {
          title: title.slice(0, 2200),
          privacy_level: effectivePrivacy,
          disable_comment: Boolean(disableComment),
          disable_duet: Boolean(disableDuet),
          disable_stitch: Boolean(disableStitch),
          brand_content_toggle: Boolean(brandContentToggle),
          brand_organic_toggle: Boolean(brandOrganicToggle),
          is_aigc: Boolean(isAigc),
        },
        source_info: {
          source: 'FILE_UPLOAD',
          video_size: fileSize,
          chunk_size: CHUNK_SIZE,
          total_chunk_count: totalChunkCount,
        },
      };

  // Tahap 1: Inisiasi upload
  const initRes = await axios.post(initEndpoint, payload, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
  });

  const errorObj = initRes.data?.error;
  if (errorObj && errorObj.code && errorObj.code !== 'ok') {
    throw new Error(`TikTok init gagal (${errorObj.code}): ${errorObj.message}`);
  }

  const publishId = initRes.data?.data?.publish_id;
  const uploadUrl = initRes.data?.data?.upload_url;
  if (!uploadUrl) {
    throw new Error('TikTok tidak mengembalikan upload_url.');
  }

  // Tahap 2: Upload chunk binary
  const fd = fs.openSync(filePath, 'r');
  try {
    for (let i = 0; i < totalChunkCount; i++) {
      const start = i * CHUNK_SIZE;
      // Chunk terakhir mengambil seluruh sisa byte agar tepat sampai akhir file
      const end = i === totalChunkCount - 1 ? fileSize - 1 : start + CHUNK_SIZE - 1;
      const len = end - start + 1;
      const buffer = Buffer.alloc(len);
      fs.readSync(fd, buffer, 0, len, start);

      await axios.put(uploadUrl, buffer, {
        headers: {
          'Content-Type': 'video/mp4',
          'Content-Length': len,
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
        },
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      });
    }
  } finally {
    fs.closeSync(fd);
  }

  return {
    platform: 'tiktok',
    success: true,
    publishId,
    mode: isInbox ? 'inbox_draft' : 'direct_post',
    privacyLevel: isInbox ? 'DRAFT_INBOX' : effectivePrivacy,
    note: isInbox
      ? 'Video terkirim ke Inbox/Draft TikTok Anda. Buka aplikasi TikTok untuk review & publish.'
      : cfg.sandboxMode
      ? 'Mode Sandbox aktif: Video ter-upload sebagai Private (SELF_ONLY).'
      : 'Video berhasil dikirim ke TikTok.',
  };
}

module.exports = {
  isConfigured,
  getConfig,
  getAuthUrl,
  handleCallback,
  getCreatorInfo,
  uploadVideo,
};
