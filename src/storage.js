const fs = require('fs');
const os = require('os');
const path = require('path');

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'social-auto-uploader-data')
  : path.join(__dirname, '..', 'data');
const TOKENS_FILE = path.join(DATA_DIR, 'tokens.json');
const HISTORY_FILE = path.join(DATA_DIR, 'history.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  ensureDataDir();
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(filePath, data) {
  ensureDataDir();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function getTokens() {
  return readJson(TOKENS_FILE, {});
}

function getPlatformToken(platform) {
  const all = getTokens();
  return all[platform] || null;
}

function savePlatformToken(platform, tokenData) {
  const all = getTokens();
  all[platform] = {
    ...tokenData,
    updatedAt: new Date().toISOString(),
  };
  writeJson(TOKENS_FILE, all);
  return all[platform];
}

function removePlatformToken(platform) {
  const all = getTokens();
  delete all[platform];
  writeJson(TOKENS_FILE, all);
}

function getHistory() {
  return readJson(HISTORY_FILE, []);
}

function addHistoryEntry(entry) {
  const history = getHistory();
  const item = {
    id: `job_${Date.now()}`,
    createdAt: new Date().toISOString(),
    ...entry,
  };
  history.unshift(item);
  // Simpan maks 100 riwayat terakhir
  writeJson(HISTORY_FILE, history.slice(0, 100));
  return item;
}

module.exports = {
  getTokens,
  getPlatformToken,
  savePlatformToken,
  removePlatformToken,
  getHistory,
  addHistoryEntry,
};
