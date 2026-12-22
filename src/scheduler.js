const fs = require('fs');
const os = require('os');
const path = require('path');
const storage = require('./storage');
const youtube = require('./platforms/youtube');
const meta = require('./platforms/meta');
const tiktok = require('./platforms/tiktok');

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'social-auto-uploader-data')
  : path.join(__dirname, '..', 'data');
const QUEUE_FILE = path.join(DATA_DIR, 'queue.json');
const QUEUE_FILES_DIR = path.join(DATA_DIR, 'queue_files');

let isRunningWorker = false;
let schedulerTimer = null;

function ensureDirs() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(QUEUE_FILES_DIR)) fs.mkdirSync(QUEUE_FILES_DIR, { recursive: true });
}

function readQueue() {
  ensureDirs();
  if (!fs.existsSync(QUEUE_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(QUEUE_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function writeQueue(items) {
  ensureDirs();
  fs.writeFileSync(QUEUE_FILE, JSON.stringify(items, null, 2), 'utf8');
}

/**
 * Menyesuaikan hashtag #short / #shorts secara otomatis per platform:
 * - YouTube  : dibiarkan apa adanya (termasuk #short / #shorts)
 * - FB & IG  : hapus #short / #shorts, lalu pastikan ada #reels #reel
 * - TikTok   : hapus #short / #shorts tanpa menambahkan apa-apa
 */
function stripShortHashtags(text) {
  return String(text || '')
    .replace(/(^|\s)#shorts?\b/gi, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function formatCaptionForPlatform(title, description, platform) {
  if (platform === 'youtube') {
    let ytTitle = String(title || '').trim();
    const ytDesc = String(description || '').trim();
    // Tambahkan #short di akhir judul YouTube jika judul & deskripsi belum mengandung #short/#shorts
    const hasShortInTitle = /(^|\s)#shorts?\b/i.test(ytTitle);
    const hasShortInDesc = /(^|\s)#shorts?\b/i.test(ytDesc);
    if (!hasShortInTitle && !hasShortInDesc && ytTitle.length + 7 <= 100) {
      ytTitle = ytTitle ? `${ytTitle} #short` : '#short';
    }
    return { title: ytTitle, description: ytDesc };
  }

  // Untuk FB, IG, dan TikTok: judul bersih tanpa #short/#shorts/#reels/#reel
  const cleanTitle = stripShortHashtags(title)
    .replace(/(^|\s)#reels?\b/gi, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  let cleanDesc = stripShortHashtags(description);

  if (platform === 'facebook' || platform === 'instagram') {
    // Kumpulkan semua hashtag dari deskripsi (tanpa #reels/#reel/#short/#shorts), maks 3 tambahan
    const foundTags = cleanDesc.match(/#[\p{L}\p{N}_]+/gu) || [];
    const seen = new Set(['#reels', '#reel', '#short', '#shorts']);
    const extraTags = [];
    for (const tag of foundTags) {
      const low = tag.toLowerCase();
      if (!seen.has(low)) {
        seen.add(low);
        extraTags.push(tag);
        if (extraTags.length >= 3) break;
      }
    }
    // Hapus semua hashtag lama dari badan deskripsi agar tidak duplikat/berlebih
    const bodyWithoutTags = cleanDesc
      .replace(/#[\p{L}\p{N}_]+/gu, '')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // Taruh #reels #reel di AWAL, maksimal 5 hashtag total termasuk #reels & #reel
    const finalTagLine = ['#reels', '#reel', ...extraTags].join(' ');
    cleanDesc = bodyWithoutTags ? `${finalTagLine}\n\n${bodyWithoutTags}` : finalTagLine;
  }

  return { title: cleanTitle, description: cleanDesc };
}

/**
 * Menjalankan proses upload 1 video ke semua platform target.
 */
async function executeUploadJob(job) {
  const results = {};
  const {
    filePath,
    mimeType = 'video/mp4',
    title,
    description = '',
    tags = [],
    targets = [],
    isAiGenerated = false,
    youtubeCategoryId = '22',
    youtubePrivacy = 'private',
    youtubePublishAt = null,
    nativeScheduleAt = null,
    madeForKids = false,
    thumbPath = null,
    facebookPageId = null,
    tiktokPrivacy = 'SELF_ONLY',
    tiktokPostMode = 'direct',
    tiktokDisableComment = false,
    tiktokDisableDuet = false,
    tiktokDisableStitch = false,
    tiktokBrandContent = false,
    tiktokBrandOrganic = false,
  } = job;

  if (!fs.existsSync(filePath)) {
    throw new Error('File video antrean tidak ditemukan di disk.');
  }

  const effectiveNativeSchedule =
    nativeScheduleAt && new Date(nativeScheduleAt).getTime() > Date.now() + 60000
      ? nativeScheduleAt
      : youtubePublishAt || null;

  // Upload satu per satu (sequential) + auto-retry 2x untuk error jaringan (ECONNRESET/ETIMEDOUT)
  // agar upload file besar (50-150 MB) tidak saling berebut bandwidth dan putus koneksi.
  const isTransientNetErr = (err) => {
    const code = err?.code || '';
    const msg = String(err?.message || '');
    return (
      ['ECONNRESET', 'ETIMEDOUT', 'ECONNABORTED', 'EPIPE', 'ENOTFOUND'].includes(code) ||
      /ECONNRESET|ETIMEDOUT|socket hang up|EPIPE/i.test(msg)
    );
  };

  async function runWithRetry(fn, maxRetries = 2) {
    let lastErr;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries && isTransientNetErr(err)) {
          console.warn(`[Scheduler] Koneksi terputus (${err.message}), mencoba ulang (${attempt + 1}/${maxRetries})...`);
          await new Promise((r) => setTimeout(r, 5000));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  for (const platform of targets) {
    try {
      if (platform === 'youtube') {
        const ytText = formatCaptionForPlatform(title, description, 'youtube');
        results.youtube = await runWithRetry(() =>
          youtube.uploadVideo({
            filePath,
            mimeType,
            title: ytText.title,
            description: ytText.description,
            tags,
            categoryId: youtubeCategoryId,
            privacyStatus: youtubePrivacy,
            madeForKids,
            containsSyntheticMedia: isAiGenerated,
            publishAt: effectiveNativeSchedule,
          })
        );
      } else if (platform === 'facebook') {
        const fbText = formatCaptionForPlatform(title, description, 'facebook');
        results.facebook = await runWithRetry(() =>
          meta.uploadFacebookVideo({
            filePath,
            title: fbText.title,
            description: fbText.description,
            scheduledPublishTime: effectiveNativeSchedule,
            thumbPath,
            pageId: facebookPageId,
          })
        );
      } else if (platform === 'instagram') {
        const igText = formatCaptionForPlatform(title, description, 'instagram');
        results.instagram = await runWithRetry(() =>
          meta.uploadInstagramReels({
            filePath,
            caption: [igText.title, igText.description].filter(Boolean).join('\n\n'),
          })
        );
      } else if (platform === 'tiktok') {
        const ttText = formatCaptionForPlatform(title, description, 'tiktok');
        results.tiktok = await runWithRetry(() =>
          tiktok.uploadVideo({
            filePath,
            title: [ttText.title, ttText.description].filter(Boolean).join('\n\n').slice(0, 2200),
            privacyLevel: tiktokPrivacy,
            postMode: tiktokPostMode,
            disableComment: tiktokDisableComment,
            disableDuet: tiktokDisableDuet,
            disableStitch: tiktokDisableStitch,
            brandContentToggle: tiktokBrandContent,
            brandOrganicToggle: tiktokBrandOrganic,
            isAigc: isAiGenerated,
          })
        );
      }
    } catch (err) {
      const apiErr =
        err.response?.data?.error?.message ||
        err.response?.data?.error_description ||
        err.response?.data?.message ||
        err.message;
      results[platform] = {
        platform,
        success: false,
        error: apiErr,
      };
    }
  }

  const historyItem = storage.addHistoryEntry({
    filename: job.originalName || path.basename(filePath),
    sizeBytes: job.sizeBytes || 0,
    title,
    targets,
    isAiGenerated: Boolean(isAiGenerated),
    scheduledAt: job.scheduledAt || null,
    results,
  });

  return historyItem;
}

/**
 * Memasukkan video ke antrean (untuk Native Schedule langsung atau jadwal lokal IG/TikTok).
 */
function enqueueJob(tempFilePath, jobData, { moveFile = true } = {}) {
  ensureDirs();
  const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  let storedPath = tempFilePath;
  if (moveFile) {
    const ext = path.extname(jobData.originalName || '') || '.mp4';
    storedPath = path.join(QUEUE_FILES_DIR, `${id}${ext}`);
    fs.renameSync(tempFilePath, storedPath);
  }

  const item = {
    id,
    status: 'pending', // pending | uploading | done | failed
    createdAt: new Date().toISOString(),
    scheduledAt: jobData.scheduledAt || new Date().toISOString(),
    executeAt: jobData.executeAt || jobData.scheduledAt || new Date().toISOString(),
    filePath: storedPath,
    ...jobData,
  };

  const queue = readQueue();
  queue.push(item);
  // Urutkan berdasarkan waktu eksekusi paling awal
  queue.sort((a, b) => new Date(a.executeAt || a.scheduledAt) - new Date(b.executeAt || b.scheduledAt));
  writeQueue(queue);
  return { sanitized: sanitizeQueueItem(item), storedPath };
}

function sanitizeQueueItem(item) {
  const { filePath, ...rest } = item;
  return rest;
}

function getQueue() {
  return readQueue().map(sanitizeQueueItem);
}

function cleanupFileIfUnused(filePath, remainingQueue) {
  if (!filePath || !fs.existsSync(filePath)) return;
  const stillReferenced = remainingQueue.some((q) => q.filePath === filePath);
  if (!stillReferenced) {
    fs.unlink(filePath, () => {});
  }
}

function cancelJob(id) {
  const queue = readQueue();
  const idx = queue.findIndex((q) => q.id === id);
  if (idx === -1) return false;
  const item = queue[idx];
  if (item.status === 'uploading') {
    throw new Error('Job sedang dalam proses upload, tidak dapat dibatalkan.');
  }
  queue.splice(idx, 1);
  writeQueue(queue);
  cleanupFileIfUnused(item.filePath, queue);
  return true;
}

async function processJobById(id) {
  const queue = readQueue();
  const item = queue.find((q) => q.id === id);
  if (!item || item.status !== 'pending') return null;

  item.status = 'uploading';
  item.startedAt = new Date().toISOString();
  writeQueue(queue);

  try {
    const historyItem = await executeUploadJob(item);
    const updated = readQueue().filter((q) => q.id !== id);
    writeQueue(updated);
    cleanupFileIfUnused(item.filePath, updated);
    return historyItem;
  } catch (err) {
    const updated = readQueue();
    const target = updated.find((q) => q.id === id);
    if (target) {
      target.status = 'failed';
      target.error = err.message;
      writeQueue(updated);
    }
    throw err;
  }
}

async function tickScheduler() {
  if (isRunningWorker) return;
  isRunningWorker = true;
  try {
    const now = Date.now();
    const queue = readQueue();
    const due = queue.find(
      (q) => q.status === 'pending' && new Date(q.executeAt || q.scheduledAt).getTime() <= now
    );
    if (due) {
      console.log(`[Scheduler] Menjalankan antrean ${due.id} ("${due.title}") -> [${(due.targets || []).join(', ')}]...`);
      await processJobById(due.id);
    }
  } catch (err) {
    console.error('[Scheduler] Error memproses antrean:', err.message);
  } finally {
    isRunningWorker = false;
  }
}

function startScheduler() {
  if (schedulerTimer) return;
  // Cek antrean setiap 5 detik agar Native Schedule langsung mulai berjalan
  schedulerTimer = setInterval(tickScheduler, 5000);
  setTimeout(tickScheduler, 2000);
}

module.exports = {
  executeUploadJob,
  enqueueJob,
  getQueue,
  cancelJob,
  processJobById,
  startScheduler,
};
