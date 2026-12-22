const fs = require('fs');
const axios = require('axios');
const FormData = require('form-data');
const { getPlatformToken, savePlatformToken } = require('../storage');

function getConfig() {
  const baseUrl = (process.env.BASE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')).trim().replace(/\/$/, '');
  const graphVersion = (process.env.META_GRAPH_VERSION || 'v21.0').trim();
  return {
    appId: (process.env.META_APP_ID || '').trim(),
    appSecret: (process.env.META_APP_SECRET || '').trim(),
    graphVersion,
    graphBase: `https://graph.facebook.com/${graphVersion}`,
    graphVideoBase: `https://graph-video.facebook.com/${graphVersion}`,
    redirectUri: `${baseUrl}/auth/meta/callback`,
  };
}

function isConfigured() {
  const cfg = getConfig();
  return Boolean(cfg.appId && cfg.appSecret);
}

function getAuthUrl(state) {
  const cfg = getConfig();
  const scopes = [
    'pages_show_list',
    'pages_read_engagement',
    'pages_manage_posts',
    'instagram_basic',
    'instagram_content_publish',
    'business_management',
  ].join(',');

  const params = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    scope: scopes,
    response_type: 'code',
    auth_type: 'rerequest',
    state,
  });
  return `https://www.facebook.com/${cfg.graphVersion}/dialog/oauth?${params.toString()}`;
}

async function handleCallback(code) {
  const cfg = getConfig();

  // 1. Tukar code dengan Short-Lived User Access Token
  const shortRes = await axios.get(`${cfg.graphBase}/oauth/access_token`, {
    params: {
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      redirect_uri: cfg.redirectUri,
      code,
    },
  });

  // 2. Tukar dengan Long-Lived User Access Token (~60 hari)
  const longRes = await axios.get(`${cfg.graphBase}/oauth/access_token`, {
    params: {
      grant_type: 'fb_exchange_token',
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      fb_exchange_token: shortRes.data.access_token,
    },
  });

  const userAccessToken = longRes.data.access_token;
  const expiresAt = Date.now() + (longRes.data.expires_in || 5184000) * 1000;

  // 3. Ambil daftar Facebook Pages + Instagram Business Account yang terhubung
  const pagesRes = await axios.get(`${cfg.graphBase}/me/accounts`, {
    params: {
      access_token: userAccessToken,
      fields: 'id,name,access_token,instagram_business_account{id,username,name}',
    },
  });

  const pages = (pagesRes.data?.data || []).map((p) => ({
    id: p.id,
    name: p.name,
    accessToken: p.access_token, // Page token dari long-lived user token tidak cepat expired
    instagram: p.instagram_business_account
      ? {
          id: p.instagram_business_account.id,
          username: p.instagram_business_account.username,
          name: p.instagram_business_account.name,
        }
      : null,
  }));

  const defaultPage = pages[0] || null;
  const defaultIgPage = pages.find((p) => p.instagram) || null;

  return savePlatformToken('meta', {
    userAccessToken,
    expiresAt,
    pages,
    selectedPageId: defaultPage ? defaultPage.id : null,
    selectedIgPageId: defaultIgPage ? defaultIgPage.id : null,
  });
}

function getSelectedPage(type = 'facebook', overridePageId = null) {
  const saved = getPlatformToken('meta');
  if (!saved || !saved.pages || saved.pages.length === 0) {
    throw new Error(
      'Akun Facebook/Instagram belum terhubung atau tidak ditemukan Facebook Page yang dikelola.'
    );
  }
  const targetId = overridePageId || (type === 'instagram' ? saved.selectedIgPageId : saved.selectedPageId);
  const page =
    saved.pages.find((p) => p.id === targetId) ||
    (type === 'instagram' ? saved.pages.find((p) => p.instagram) : saved.pages[0]);

  if (!page) {
    throw new Error(
      type === 'instagram'
        ? 'Tidak ada akun Instagram Business/Creator yang terhubung ke Facebook Page Anda.'
        : 'Facebook Page tidak ditemukan.'
    );
  }
  return page;
}

/**
 * Upload custom thumbnail ke video Facebook Page yang sudah terunggah.
 */
async function setFacebookVideoThumbnail(page, videoId, thumbPath) {
  if (!videoId || !thumbPath || !fs.existsSync(thumbPath)) return null;
  const cfg = getConfig();
  const form = new FormData();
  form.append('access_token', page.accessToken);
  form.append('is_preferred', 'true');
  form.append('source', fs.createReadStream(thumbPath));
  const res = await axios.post(`${cfg.graphBase}/${videoId}/thumbnails`, form, {
    headers: form.getHeaders(),
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });
  return res.data;
}

/**
 * Upload Video ke Facebook Page via Graph Video API resmi.
 * - File <= 90 MB: single-shot multipart upload.
 * - File > 90 MB : otomatis pakai Resumable Chunked Upload (start -> transfer -> finish)
 *   agar tidak pernah kena HTTP 413 Payload Too Large (mendukung hingga 10 GB).
 * Mendukung Native Schedule (`scheduledPublishTime` minimal 10 menit s/d 30 hari ke depan)
 * dan custom thumbnail (`thumbPath`).
 */
async function uploadFacebookVideo({
  filePath,
  title = '',
  description = '',
  scheduledPublishTime = null,
  thumbPath = null,
  pageId = null,
}) {
  const cfg = getConfig();
  const page = getSelectedPage('facebook', pageId);
  const fileSize = fs.statSync(filePath).size;

  let isScheduled = false;
  let unixSec = null;
  if (scheduledPublishTime) {
    unixSec = Math.floor(new Date(scheduledPublishTime).getTime() / 1000);
    const nowSec = Math.floor(Date.now() / 1000);
    if (unixSec >= nowSec + 620 && unixSec <= nowSec + 30 * 24 * 3600) {
      isScheduled = true;
    }
  }

  let videoId = null;
  const CHUNK_THRESHOLD = 90 * 1024 * 1024; // 90 MB

  if (fileSize <= CHUNK_THRESHOLD) {
    const form = new FormData();
    form.append('access_token', page.accessToken);
    if (title) form.append('title', title);
    if (description) form.append('description', description);
    if (isScheduled) {
      form.append('published', 'false');
      form.append('scheduled_publish_time', String(unixSec));
    }
    form.append('source', fs.createReadStream(filePath));

    const res = await axios.post(`${cfg.graphVideoBase}/${page.id}/videos`, form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
    });
    videoId = res.data?.id;
  } else {
    // 1. START session
    const startRes = await axios.post(`${cfg.graphVideoBase}/${page.id}/videos`, null, {
      params: {
        upload_phase: 'start',
        file_size: fileSize,
        access_token: page.accessToken,
      },
    });
    const uploadSessionId = startRes.data?.upload_session_id;
    videoId = startRes.data?.video_id;
    let startOffset = Number(startRes.data?.start_offset || 0);
    let endOffset = Number(startRes.data?.end_offset || 0);

    if (!uploadSessionId) {
      throw new Error('Facebook tidak mengembalikan upload_session_id.');
    }

    // 2. TRANSFER chunks
    const fd = fs.openSync(filePath, 'r');
    try {
      while (startOffset < fileSize) {
        const chunkLen = Math.min(endOffset - startOffset, fileSize - startOffset);
        if (chunkLen <= 0) break;
        const buf = Buffer.alloc(chunkLen);
        fs.readSync(fd, buf, 0, chunkLen, startOffset);

        let trRes = null;
        let lastChunkErr = null;
        for (let attempt = 0; attempt < 4; attempt++) {
          try {
            const chunkForm = new FormData();
            chunkForm.append('access_token', page.accessToken);
            chunkForm.append('upload_phase', 'transfer');
            chunkForm.append('upload_session_id', uploadSessionId);
            chunkForm.append('start_offset', String(startOffset));
            chunkForm.append('video_file_chunk', buf, { filename: 'chunk.mp4', contentType: 'application/octet-stream' });

            trRes = await axios.post(`${cfg.graphVideoBase}/${page.id}/videos`, chunkForm, {
              headers: chunkForm.getHeaders(),
              maxBodyLength: Infinity,
              maxContentLength: Infinity,
              timeout: 180000,
            });
            break;
          } catch (err) {
            lastChunkErr = err;
            const st = err.response?.status;
            if (attempt < 3 && (!st || st >= 500 || st === 429)) {
              await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
              continue;
            }
            throw err;
          }
        }
        if (!trRes) throw lastChunkErr;
        startOffset = Number(trRes.data?.start_offset || fileSize);
        endOffset = Number(trRes.data?.end_offset || fileSize);
      }
    } finally {
      fs.closeSync(fd);
    }

    // 3. FINISH & schedule/publish
    const finishParams = {
      upload_phase: 'finish',
      upload_session_id: uploadSessionId,
      access_token: page.accessToken,
    };
    if (title) finishParams.title = title;
    if (description) finishParams.description = description;
    if (isScheduled) {
      finishParams.published = 'false';
      finishParams.scheduled_publish_time = String(unixSec);
    }
    await axios.post(`${cfg.graphVideoBase}/${page.id}/videos`, null, { params: finishParams });
  }

  let thumbnailApplied = false;
  if (videoId && thumbPath && fs.existsSync(thumbPath)) {
    try {
      await setFacebookVideoThumbnail(page, videoId, thumbPath);
      thumbnailApplied = true;
    } catch (err) {
      console.warn('[Facebook] Gagal memasang thumbnail:', err.response?.data?.error?.message || err.message);
    }
  }

  return {
    platform: 'facebook',
    success: true,
    pageName: page.name,
    videoId,
    thumbnailApplied,
    scheduled: isScheduled,
    scheduledAt: isScheduled ? new Date(scheduledPublishTime).toISOString() : null,
    url: videoId ? `https://www.facebook.com/${page.id}/videos/${videoId}` : null,
    note: isScheduled ? `Terjadwal di Facebook (${new Date(scheduledPublishTime).toLocaleString('id-ID')})` : undefined,
  };
}

/**
 * Upload Reels ke Instagram Business/Creator Account via Resumable Upload API resmi
 * (menggunakan rupload.facebook.com sehingga file lokal bisa langsung di-upload tanpa hosting URL publik).
 */
async function uploadInstagramReels({ filePath, caption = '', shareToFeed = true }) {
  const cfg = getConfig();
  const page = getSelectedPage('instagram');
  if (!page.instagram?.id) {
    throw new Error('Akun Instagram Business/Creator belum ditautkan ke Facebook Page Anda.');
  }

  const igUserId = page.instagram.id;
  const accessToken = page.accessToken;
  const fileSize = fs.statSync(filePath).size;

  // Tahap 1: Buat Media Container dengan upload_type=resumable
  const containerRes = await axios.post(`${cfg.graphBase}/${igUserId}/media`, null, {
    params: {
      media_type: 'REELS',
      upload_type: 'resumable',
      caption: caption.slice(0, 2200),
      share_to_feed: shareToFeed ? 'true' : 'false',
      access_token: accessToken,
    },
  });

  const containerId = containerRes.data?.id;
  const uploadUri = containerRes.data?.uri;
  if (!containerId || !uploadUri) {
    throw new Error('Instagram tidak mengembalikan container ID / upload URI.');
  }

  // Tahap 2: Upload file binary ke rupload.facebook.com
  const fileBuffer = fs.readFileSync(filePath);
  await axios.post(uploadUri, fileBuffer, {
    headers: {
      Authorization: `OAuth ${accessToken}`,
      offset: '0',
      file_size: String(fileSize),
      'Content-Type': 'application/octet-stream',
    },
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });

  // Tahap 3: Polling status pemrosesan video di server Instagram (maks ~2 menit)
  let statusCode = 'IN_PROGRESS';
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const statusRes = await axios.get(`${cfg.graphBase}/${containerId}`, {
      params: {
        fields: 'status_code,status',
        access_token: accessToken,
      },
    });
    statusCode = statusRes.data?.status_code;
    if (statusCode === 'FINISHED') break;
    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      throw new Error(`Pemrosesan Instagram gagal: ${statusRes.data?.status || statusCode}`);
    }
  }

  if (statusCode !== 'FINISHED') {
    throw new Error('Timeout menunggu server Instagram memproses video Reels.');
  }

  // Tahap 4: Publish Reels
  const publishRes = await axios.post(`${cfg.graphBase}/${igUserId}/media_publish`, null, {
    params: {
      creation_id: containerId,
      access_token: accessToken,
    },
  });

  const mediaId = publishRes.data?.id;
  return {
    platform: 'instagram',
    success: true,
    username: page.instagram.username,
    mediaId,
    url: page.instagram.username ? `https://www.instagram.com/${page.instagram.username}/reels/` : null,
  };
}

module.exports = {
  isConfigured,
  getConfig,
  getAuthUrl,
  handleCallback,
  uploadFacebookVideo,
  uploadInstagramReels,
};
