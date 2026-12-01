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
    madeForKids = false,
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

  const tasks = targets.map(async (platform) => {
    try {
      if (platform === 'youtube') {
        results.youtube = await youtube.uploadVideo({
          filePath,
          mimeType,
          title,
          description,
          tags,
          categoryId: youtubeCategoryId,
          privacyStatus: youtubePrivacy,
          madeForKids,
          containsSyntheticMedia: isAiGenerated,
          publishAt: youtubePublishAt || null,
        });
      } else if (platform === 'facebook') {
        results.facebook = await meta.uploadFacebookVideo({
          filePath,
          title,
          description,
        });
      } else if (platform === 'instagram') {
        results.instagram = await meta.uploadInstagramReels({
          filePath,
          caption: [title, description].filter(Boolean).join('\n\n'),
        });
      } else if (platform === 'tiktok') {
        results.tiktok = await tiktok.uploadVideo({
          filePath,
          title: [title, description].filter(Boolean).join('\n\n').slice(0, 2200),
          privacyLevel: tiktokPrivacy,
          postMode: tiktokPostMode,
          disableComment: tiktokDisableComment,
          disableDuet: tiktokDisableDuet,
          disableStitch: tiktokDisableStitch,
          brandContentToggle: tiktokBrandContent,
          brandOrganicToggle: tiktokBrandOrganic,
          isAigc: isAiGenerated,
        });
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
  });

  await Promise.all(tasks);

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
 * Memasukkan video ke antrean (untuk jadwal tayang atau batch upload bertahap).
 */
function enqueueJob(tempFilePath, jobData) {
  ensureDirs();
  const id = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const ext = path.extname(jobData.originalName || '') || '.mp4';
  const storedPath = path.join(QUEUE_FILES_DIR, `${id}${ext}`);
  fs.renameSync(tempFilePath, storedPath);

  const item = {
    id,
    status: 'pending', // pending | uploading | done | failed
    createdAt: new Date().toISOString(),
    scheduledAt: jobData.scheduledAt || new Date().toISOString(),
    filePath: storedPath,
    ...jobData,
  };

  const queue = readQueue();
  queue.push(item);
  // Urutkan berdasarkan jadwal tayang paling awal
  queue.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  writeQueue(queue);
  return sanitizeQueueItem(item);
}

function sanitizeQueueItem(item) {
  const { filePath, ...rest } = item;
  return rest;
}

function getQueue() {
  return readQueue().map(sanitizeQueueItem);
}

function cancelJob(id) {
  const queue = readQueue();
  const idx = queue.findIndex((q) => q.id === id);
  if (idx === -1) return false;
  const item = queue[idx];
  if (item.status === 'uploading') {
    throw new Error('Job sedang dalam proses upload, tidak dapat dibatalkan.');
  }
  if (item.filePath && fs.existsSync(item.filePath)) {
    fs.unlink(item.filePath, () => {});
  }
  queue.splice(idx, 1);
  writeQueue(queue);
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
    // Hapus file dan keluarkan dari antrean setelah selesai (hasil masuk riwayat)
    if (item.filePath && fs.existsSync(item.filePath)) {
      fs.unlink(item.filePath, () => {});
    }
    const updated = readQueue().filter((q) => q.id !== id);
    writeQueue(updated);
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
    const due = queue.find((q) => q.status === 'pending' && new Date(q.scheduledAt).getTime() <= now);
    if (due) {
      console.log(`[Scheduler] Menjalankan antrean ${due.id} ("${due.title}")...`);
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
  // Cek antrean setiap 15 detik
  schedulerTimer = setInterval(tickScheduler, 15000);
  // Jalankan sekali 3 detik setelah boot
  setTimeout(tickScheduler, 3000);
}

module.exports = {
  executeUploadJob,
  enqueueJob,
  getQueue,
  cancelJob,
  processJobById,
  startScheduler,
};
