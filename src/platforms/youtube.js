const fs = require('fs');
const axios = require('axios');
const { getPlatformToken, savePlatformToken } = require('../storage');

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const YOUTUBE_API_BASE = 'https://www.googleapis.com/youtube/v3';
const YOUTUBE_UPLOAD_URL = 'https://www.googleapis.com/upload/youtube/v3/videos';

function getConfig() {
  const baseUrl = (process.env.BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).trim().replace(/\/$/, '');
  return {
    clientId: (process.env.YOUTUBE_CLIENT_ID || '').trim(),
    clientSecret: (process.env.YOUTUBE_CLIENT_SECRET || '').trim(),
    redirectUri: `${baseUrl}/auth/youtube/callback`,
  };
}

function isConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.clientId && cfg.clientSecret);
}

function getAuthUrl(state) {
  const cfg = getConfig();
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: [
      'https://www.googleapis.com/auth/youtube.upload',
      'https://www.googleapis.com/auth/youtube.readonly',
    ].join(' '),
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function handleCallback(code) {
  const cfg = getConfig();
  const tokenRes = await axios.post(
    GOOGLE_TOKEN_URL,
    new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: cfg.redirectUri,
      grant_type: 'authorization_code',
    }),
    { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
  );

  const data = tokenRes.data;
  const expiresAt = Date.now() + (data.expires_in || 3600) * 1000;

  // Ambil info channel YouTube
  let channelInfo = { id: null, title: 'YouTube Channel' };
  try {
    const chRes = await axios.get(`${YOUTUBE_API_BASE}/channels`, {
      params: { part: 'snippet', mine: true },
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const item = chRes.data?.items?.[0];
    if (item) {
      channelInfo = {
        id: item.id,
        title: item.snippet?.title || 'YouTube Channel',
        thumbnail: item.snippet?.thumbnails?.default?.url || '',
      };
    }
  } catch (err) {
    console.warn('[YouTube] Gagal mengambil info channel:', err.response?.data || err.message);
  }

  return savePlatformToken('youtube', {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt,
    channel: channelInfo,
  });
}

async function getValidAccessToken() {
  const saved = getPlatformToken('youtube');
  if (!saved || !saved.accessToken) {
    throw new Error('Akun YouTube belum terhubung. Silakan hubungkan terlebih dahulu.');
  }

  // Refresh jika kurang dari 2 menit sebelum expired
  if (saved.expiresAt && Date.now() > saved.expiresAt - 120000) {
    if (!saved.refreshToken) {
      throw new Error('Token YouTube kedaluwarsa dan tidak ada refresh_token. Hubungkan ulang YouTube.');
    }
    const cfg = getConfig();
    const res = await axios.post(
      GOOGLE_TOKEN_URL,
      new URLSearchParams({
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        refresh_token: saved.refreshToken,
        grant_type: 'refresh_token',
      }),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }
    );
    const updated = savePlatformToken('youtube', {
      ...saved,
      accessToken: res.data.access_token,
      expiresAt: Date.now() + (res.data.expires_in || 3600) * 1000,
    });
    return updated.accessToken;
  }

  return saved.accessToken;
}

/**
 * Upload video ke YouTube menggunakan Resumable Upload API resmi.
 */
async function uploadVideo({
  filePath,
  mimeType = 'video/mp4',
  title,
  description = '',
  tags = [],
  categoryId = '22',
  privacyStatus = 'private',
  madeForKids = false,
  containsSyntheticMedia = false,
  publishAt = null,
}) {
  const accessToken = await getValidAccessToken();
  const fileSize = fs.statSync(filePath).size;

  const metadata = {
    snippet: {
      title: (title || 'Untitled Video').slice(0, 100),
      description: description || '',
      tags: Array.isArray(tags) ? tags : [],
      categoryId: String(categoryId || '22'),
    },
    status: {
      privacyStatus: publishAt ? 'private' : privacyStatus,
      selfDeclaredMadeForKids: Boolean(madeForKids),
      ...(containsSyntheticMedia ? { containsSyntheticMedia: true } : {}),
    },
  };

  if (publishAt) {
    metadata.status.publishAt = new Date(publishAt).toISOString();
  }

  // Tahap 1: Inisiasi Resumable Upload Session
  const initRes = await axios.post(
    `${YOUTUBE_UPLOAD_URL}?uploadType=resumable&part=snippet,status`,
    metadata,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': fileSize,
        'X-Upload-Content-Type': mimeType,
      },
    }
  );

  const uploadLocation = initRes.headers.location;
  if (!uploadLocation) {
    throw new Error('YouTube tidak mengembalikan URL upload resumable.');
  }

  // Tahap 2: Kirim file secara bertahap (Resumable Chunked Upload 8 MB per chunk)
  // agar upload file besar (>100 MB) kebal terhadap ECONNRESET & tidak buang kuota init!
  const CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB (kelipatan 256 KB sesuai syarat YouTube API)
  const fd = fs.openSync(filePath, 'r');
  let uploadRes = null;

  try {
    let offset = 0;
    while (offset < fileSize) {
      const end = Math.min(offset + CHUNK_SIZE, fileSize) - 1;
      const chunkLen = end - offset + 1;
      const buffer = Buffer.alloc(chunkLen);
      fs.readSync(fd, buffer, 0, chunkLen, offset);

      let chunkDone = false;
      let lastErr = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await axios.put(uploadLocation, buffer, {
            headers: {
              'Content-Length': chunkLen,
              'Content-Type': mimeType,
              'Content-Range': `bytes ${offset}-${end}/${fileSize}`,
            },
            maxBodyLength: Infinity,
            maxContentLength: Infinity,
            timeout: 120000,
            validateStatus: (status) => status === 200 || status === 201 || status === 308,
          });
          if (res.status === 200 || res.status === 201) {
            uploadRes = res;
          }
          chunkDone = true;
          break;
        } catch (err) {
          lastErr = err;
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
          }
        }
      }
      if (!chunkDone) throw lastErr;
      offset = end + 1;
    }
  } finally {
    fs.closeSync(fd);
  }

  const videoId = uploadRes.data?.id;
  return {
    platform: 'youtube',
    success: true,
    videoId,
    url: videoId ? `https://youtube.com/watch?v=${videoId}` : null,
    privacyStatus: metadata.status.privacyStatus,
    scheduledAt: publishAt ? new Date(publishAt).toISOString() : null,
    note: publishAt ? `Terjadwal di YouTube Studio (${new Date(publishAt).toLocaleString('id-ID')})` : undefined,
  };
}

module.exports = {
  isConfigured,
  getConfig,
  getAuthUrl,
  handleCallback,
  uploadVideo,
};
