async function fetchJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan server');
  return data;
}

function showAlert(message, type = 'ok') {
  const el = document.getElementById('alertBanner');
  el.textContent = message;
  el.className = `alert ${type}`;
  el.classList.remove('hidden');
}

function renderStatus(status) {
  document.getElementById('appTitle').textContent = status.appName;

  // --- YouTube ---
  const yt = status.platforms.youtube;
  const ytStatus = document.getElementById('ytStatus');
  const ytAccount = document.getElementById('ytAccount');
  const ytActions = document.getElementById('ytActions');
  if (yt.connected) {
    ytStatus.textContent = 'Terhubung';
    ytStatus.className = 'status-pill ok';
    ytAccount.textContent = `Channel: ${yt.account?.title || 'YouTube Channel'}`;
    ytActions.innerHTML = `<button class="btn btn-danger btn-sm" onclick="disconnect('youtube')">Disconnect</button>`;
  } else if (yt.configured) {
    ytStatus.textContent = 'Siap Login';
    ytStatus.className = 'status-pill warn';
    ytAccount.textContent = 'API Key terdeteksi. Klik untuk login OAuth.';
    ytActions.innerHTML = `<a class="btn btn-primary btn-sm" href="/auth/youtube">Hubungkan YouTube</a>`;
  } else {
    ytStatus.textContent = 'Belum Diisi';
    ytStatus.className = 'status-pill';
    ytAccount.textContent = 'Masukkan YouTube Client ID & Secret terlebih dahulu.';
    ytActions.innerHTML = `<button class="btn btn-ghost btn-sm" onclick="openSettings()">⚙ Isi API Key</button>`;
  }

  // --- Meta (FB & IG) ---
  const meta = status.platforms.meta;
  const metaStatus = document.getElementById('metaStatus');
  const metaAccount = document.getElementById('metaAccount');
  const metaActions = document.getElementById('metaActions');
  const metaSelectors = document.getElementById('metaSelectors');
  if (meta.connected) {
    metaStatus.textContent = 'Terhubung';
    metaStatus.className = 'status-pill ok';
    metaAccount.textContent = `${meta.pages.length} Facebook Page ditemukan`;
    metaActions.innerHTML = `<button class="btn btn-danger btn-sm" onclick="disconnect('meta')">Disconnect</button>`;

    if (meta.pages.length > 0) {
      metaSelectors.classList.remove('hidden');
      const fbSelect = document.getElementById('selectFbPage');
      const igSelect = document.getElementById('selectIgAccount');
      fbSelect.innerHTML = meta.pages
        .map((p) => `<option value="${p.id}" ${p.id === meta.selectedPageId ? 'selected' : ''}>${p.name}</option>`)
        .join('');
      const igPages = meta.pages.filter((p) => p.instagram);
      igSelect.innerHTML = igPages.length
        ? igPages
            .map(
              (p) =>
                `<option value="${p.id}" ${p.id === meta.selectedIgPageId ? 'selected' : ''}>@${p.instagram.username} (${p.name})</option>`
            )
            .join('')
        : `<option value="">Tidak ada IG Business terhubung</option>`;
    }
  } else if (meta.configured) {
    metaSelectors.classList.add('hidden');
    metaStatus.textContent = 'Siap Login';
    metaStatus.className = 'status-pill warn';
    metaAccount.textContent = 'App ID terdeteksi. Klik untuk login Meta.';
    metaActions.innerHTML = `<a class="btn btn-primary btn-sm" href="/auth/meta">Hubungkan FB &amp; IG</a>`;
  } else {
    metaSelectors.classList.add('hidden');
    metaStatus.textContent = 'Belum Diisi';
    metaStatus.className = 'status-pill';
    metaAccount.textContent = 'Masukkan Meta App ID & App Secret terlebih dahulu.';
    metaActions.innerHTML = `<button class="btn btn-ghost btn-sm" onclick="openSettings()">⚙ Isi API Key</button>`;
  }

  // --- TikTok ---
  const tt = status.platforms.tiktok;
  const ttStatus = document.getElementById('ttStatus');
  const ttAccount = document.getElementById('ttAccount');
  const ttActions = document.getElementById('ttActions');
  if (tt.connected) {
    ttStatus.textContent = tt.sandboxMode ? 'Terhubung (Sandbox)' : 'Terhubung';
    ttStatus.className = 'status-pill ok';
    ttAccount.textContent = `Creator: ${tt.account?.displayName || 'TikTok User'}`;
    ttActions.innerHTML = `<button class="btn btn-danger btn-sm" onclick="disconnect('tiktok')">Disconnect</button>`;
    loadTikTokCreatorInfo();
  } else if (tt.configured) {
    ttStatus.textContent = 'Siap Login';
    ttStatus.className = 'status-pill warn';
    ttAccount.textContent = 'Client Key terdeteksi. Klik untuk login TikTok.';
    ttActions.innerHTML = `<a class="btn btn-primary btn-sm" href="/auth/tiktok">Hubungkan TikTok</a>`;
  } else {
    ttStatus.textContent = 'Belum Diisi';
    ttStatus.className = 'status-pill';
    ttAccount.textContent = 'Masukkan TikTok Client Key & Secret terlebih dahulu.';
    ttActions.innerHTML = `<button class="btn btn-ghost btn-sm" onclick="openSettings()">⚙ Isi API Key</button>`;
  }

  // --- URL List untuk App Review ---
  const urlList = document.getElementById('urlList');
  const entries = [
    ['Privacy Policy URL', status.urls.privacy],
    ['Terms of Service URL', status.urls.terms],
    ['Meta Data Deletion URL', status.urls.dataDeletion],
    ['YouTube Redirect URI', status.urls.youtubeCallback],
    ['Meta (FB/IG) Redirect URI', status.urls.metaCallback],
    ['TikTok Redirect URI', status.urls.tiktokCallback],
  ];
  urlList.innerHTML = entries
    .map(
      ([label, val]) => `
      <div class="url-item">
        <div><strong>${label}:</strong> <code>${val}</code></div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="copyText('${val}')">Salin</button>
      </div>`
    )
    .join('');
}

async function loadTikTokCreatorInfo() {
  const metaEl = document.getElementById('ttCreatorMeta');
  try {
    const res = await fetchJson('/api/tiktok/creator-info');
    const info = res.data || {};
    metaEl.textContent = `Creator: ${info.creator_nickname || '-'} | Maks durasi: ${info.max_video_post_duration_sec || 600} dtk`;
    if (Array.isArray(info.privacy_level_options) && info.privacy_level_options.length) {
      const sel = document.getElementById('tiktokPrivacy');
      sel.innerHTML = info.privacy_level_options
        .map((opt) => `<option value="${opt}">${opt}</option>`)
        .join('');
    }
  } catch (err) {
    metaEl.textContent = `Info creator TikTok: ${err.message}`;
  }
}

async function loadStatus() {
  try {
    const status = await fetchJson('/api/status');
    renderStatus(status);
  } catch (err) {
    showAlert(err.message, 'err');
  }
}

async function loadQueue() {
  try {
    const { items } = await fetchJson('/api/queue');
    const container = document.getElementById('queueList');
    if (!items.length) {
      container.innerHTML = '<p class="hint">Tidak ada video dalam antrean jadwal.</p>';
      return;
    }
    container.innerHTML = items
      .map((item) => {
        const badgeStatus =
          item.status === 'uploading'
            ? '<span class="status-pill warn">Sedang Upload...</span>'
            : item.status === 'failed'
            ? `<span class="status-pill" style="color:#fca5a5">Gagal: ${item.error || ''}</span>`
            : '<span class="status-pill ok">Menunggu Jadwal</span>';
        const aiTag = item.isAiGenerated ? ' <span class="tag-ai">AI-Generated</span>' : '';
        return `
          <div class="history-item">
            <div class="history-head">
              <span>${item.title} (${item.originalName})${aiTag}</span>
              ${badgeStatus}
            </div>
            <div class="hint" style="margin:0">
              Jadwal: <strong>${new Date(item.scheduledAt).toLocaleString('id-ID')}</strong>
              &nbsp;|&nbsp; Platform: <strong>${(item.targets || []).map((t) => t.toUpperCase()).join(', ')}</strong>
            </div>
            ${
              item.status === 'pending'
                ? `<div class="queue-actions">
                    <button type="button" class="btn btn-primary btn-sm" onclick="runQueueNow('${item.id}')">Upload Sekarang</button>
                    <button type="button" class="btn btn-danger btn-sm" onclick="cancelQueue('${item.id}')">Batalkan</button>
                  </div>`
                : ''
            }
          </div>`;
      })
      .join('');
  } catch {}
}

async function loadHistory() {
  try {
    const { items } = await fetchJson('/api/history');
    const container = document.getElementById('historyList');
    if (!items.length) {
      container.innerHTML = '<p class="hint">Belum ada riwayat upload.</p>';
      return;
    }
    container.innerHTML = items
      .map((item) => {
        const aiTag = item.isAiGenerated ? ' <span class="tag-ai">AI-Generated</span>' : '';
        const rows = Object.entries(item.results || {})
          .map(([plat, r]) =>
            r.success
              ? `<span style="color:#86efac">✓ ${plat.toUpperCase()}</span>${r.url ? ` (<a href="${r.url}" target="_blank" style="color:#93c5fd">Buka</a>)` : ''}`
              : `<span style="color:#fca5a5">✗ ${plat.toUpperCase()}: ${r.error}</span>`
          )
          .join(' &nbsp;|&nbsp; ');
        return `
          <div class="history-item">
            <div class="history-head">
              <span>${item.title} (${item.filename})${aiTag}</span>
              <span style="color:#94a3b8;font-weight:400">${new Date(item.createdAt).toLocaleString('id-ID')}</span>
            </div>
            <div>${rows}</div>
          </div>`;
      })
      .join('');
  } catch {}
}

window.disconnect = async (platform) => {
  await fetchJson(`/api/disconnect/${platform}`, { method: 'POST' });
  showAlert(`Koneksi ${platform.toUpperCase()} berhasil diputus.`, 'ok');
  loadStatus();
};

window.copyText = (text) => {
  navigator.clipboard.writeText(text);
  showAlert(`Disalin: ${text}`, 'ok');
};

window.cancelQueue = async (id) => {
  try {
    await fetchJson(`/api/queue/${id}`, { method: 'DELETE' });
    showAlert('Antrean berhasil dibatalkan.', 'ok');
    loadQueue();
  } catch (err) {
    showAlert(err.message, 'err');
  }
};

window.runQueueNow = async (id) => {
  try {
    showAlert('Menjalankan upload dari antrean...', 'ok');
    await fetchJson(`/api/queue/${id}/run-now`, { method: 'POST' });
    showAlert('Upload dari antrean selesai! Lihat hasilnya di Riwayat Upload.', 'ok');
    loadQueue();
    loadHistory();
  } catch (err) {
    showAlert(err.message, 'err');
    loadQueue();
  }
};

document.getElementById('selectFbPage').addEventListener('change', async (e) => {
  await fetchJson('/api/meta/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedPageId: e.target.value }),
  });
  showAlert('Facebook Page tujuan diperbarui.', 'ok');
});

document.getElementById('selectIgAccount').addEventListener('change', async (e) => {
  await fetchJson('/api/meta/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedIgPageId: e.target.value }),
  });
  showAlert('Akun Instagram tujuan diperbarui.', 'ok');
});

// Toggle input tanggal jadwal
document.getElementById('scheduleMode').addEventListener('change', (e) => {
  const wrap = document.getElementById('scheduleStartWrap');
  if (e.target.value === 'schedule') {
    wrap.classList.remove('hidden');
  } else {
    wrap.classList.add('hidden');
  }
});

// Handle pemilihan 1 atau banyak file (Batch Upload) + Import Spreadsheet (CSV / Google Sheets)
let selectedFiles = [];
let batchMetaStore = [];

function renderBatchFiles() {
  const wrap = document.getElementById('batchListWrap');
  const list = document.getElementById('batchItems');
  const countLabel = document.getElementById('batchCountLabel');
  const preview = document.getElementById('videoPreview');

  if (selectedFiles.length === 0) {
    wrap.classList.add('hidden');
    preview.classList.add('hidden');
    document.getElementById('dropzoneText').innerHTML =
      '<strong>Pilih 1 atau Banyak File Video sekaligus (.mp4 / .mov)</strong><span>Mendukung Batch Upload (maks 30 video) · Disarankan rasio 9:16 untuk Shorts, Reels, &amp; TikTok</span>';
    return;
  }

  const totalMb = selectedFiles.reduce((acc, f) => acc + f.size, 0) / 1024 / 1024;
  document.getElementById('dropzoneText').innerHTML = `<strong>${selectedFiles.length} file video dipilih</strong><span>Total ukuran: ${totalMb.toFixed(2)} MB</span>`;

  // Preview video pertama
  preview.src = URL.createObjectURL(selectedFiles[0]);
  preview.classList.remove('hidden');

  countLabel.textContent = `${selectedFiles.length} video siap diunggah:`;
  wrap.classList.remove('hidden');

  list.innerHTML = selectedFiles
    .map((file, i) => {
      const m = batchMetaStore[i] || {};
      const autoTitle = m.title || file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
      const descVal = m.description || '';
      const extras = [];
      if (m.tags && m.tags.length) extras.push(`Tags: ${m.tags.join(', ')}`);
      if (m.categoryId) extras.push(`Cat YT: ${m.categoryId}`);
      if (m.privacy) extras.push(`Privasi: ${m.privacy}`);
      if (m.scheduledAt) extras.push(`Jadwal: ${m.scheduledAt}`);
      if (m.isAiGenerated === true) extras.push('AI: Ya');
      if (m.madeForKids === true) extras.push('Kids: Ya');
      return `
        <div class="batch-row">
          <div>
            <small>#${i + 1} · ${file.name} (${(file.size / 1024 / 1024).toFixed(1)} MB)</small>
            <input type="text" class="batch-title-input" data-index="${i}" value="${autoTitle.replace(/"/g, '&quot;')}" placeholder="Judul video #${i + 1}" maxlength="100" />
            <textarea rows="2" class="batch-desc-input" data-index="${i}" placeholder="Deskripsi / caption khusus video #${i + 1} (opsional, mendukung Enter / baris baru)">${descVal.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</textarea>
            ${extras.length ? `<div class="batch-meta-preview">${extras.join(' · ')}</div>` : ''}
          </div>
          <span class="status-pill">#${i + 1}</span>
        </div>`;
    })
    .join('');

  // Sinkronkan edit manual ke batchMetaStore
  document.querySelectorAll('.batch-title-input').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.index);
      batchMetaStore[idx] = { ...(batchMetaStore[idx] || {}), title: e.target.value };
    });
  });
  document.querySelectorAll('.batch-desc-input').forEach((inp) => {
    inp.addEventListener('input', (e) => {
      const idx = Number(e.target.dataset.index);
      batchMetaStore[idx] = { ...(batchMetaStore[idx] || {}), description: e.target.value };
    });
  });
}

// Parser CSV / TSV (mendukung koma ',', titik koma ';' Excel Indonesia, dan Tab '\t' Google Sheets)
function parseDelimitedTable(rawText) {
  const cleanedLines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((line) => {
      const t = line.trim();
      if (!t) return false;
      if (/^sep=[,;\t]$/i.test(t)) return false;
      if (t.startsWith('#') || t.startsWith('"#')) return false;
      return true;
    });

  const text = cleanedLines.join('\n').trim();
  if (!text) return [];

  const firstLine = cleanedLines[0] || '';
  let delimiter = ',';
  if (firstLine.includes('\t')) delimiter = '\t';
  else if (firstLine.split(';').length > firstLine.split(',').length) delimiter = ';';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ''));
}

function applySpreadsheetText(rawText) {
  const rows = parseDelimitedTable(rawText);
  if (rows.length === 0) {
    showAlert('Data spreadsheet kosong atau format tidak terbaca.', 'err');
    return;
  }

  // Deteksi apakah baris pertama adalah header
  const firstLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader = firstLower.some((c) => ['filename', 'file', 'title', 'judul', 'description', 'caption'].includes(c));
  const headers = hasHeader
    ? firstLower
    : ['filename', 'title', 'description', 'tags', 'scheduled_at', 'is_ai'];
  const dataRows = hasHeader ? rows.slice(1) : rows;

  const colIdx = (names) => headers.findIndex((h) => names.includes(h));
  const iFile = colIdx(['filename', 'file', 'nama_file']);
  const iTitle = colIdx(['title', 'judul']);
  const iDesc = colIdx(['description', 'deskripsi', 'caption']);
  const iTags = colIdx(['tags', 'tag', 'hashtag', 'youtube_tags']);
  const iCat = colIdx(['category_id', 'category', 'kategori']);
  const iPriv = colIdx(['privacy', 'privasi']);
  const iSched = colIdx(['scheduled_at', 'schedule', 'jadwal', 'waktu']);
  const iAi = colIdx(['is_ai', 'ai', 'aigc', 'is_aigc']);
  const iKids = colIdx(['made_for_kids', 'kids']);
  const iComment = colIdx(['allow_comment', 'comment', 'komentar']);
  const iDuet = colIdx(['allow_duet', 'duet']);
  const iStitch = colIdx(['allow_stitch', 'stitch']);

  const parseBool = (idx, row) => {
    if (idx < 0) return undefined;
    const v = (row[idx] || '').trim().toLowerCase();
    if (['true', 'ya', 'yes', '1'].includes(v)) return true;
    if (['false', 'tidak', 'no', '0'].includes(v)) return false;
    return undefined;
  };

  const parsedEntries = dataRows.map((r) => {
    const rawTags = iTags >= 0 ? r[iTags] || '' : '';
    const tagsArr = rawTags
      .split(/[,;|]/)
      .map((t) => t.trim())
      .filter(Boolean);
    return {
      filename: iFile >= 0 ? (r[iFile] || '').trim() : '',
      title: iTitle >= 0 ? (r[iTitle] || '').trim() : '',
      description: iDesc >= 0 ? (r[iDesc] || '').replace(/\\n/g, '\n').trim() : '',
      tags: tagsArr,
      categoryId: iCat >= 0 ? (r[iCat] || '').trim() : '',
      privacy: iPriv >= 0 ? (r[iPriv] || '').trim() : '',
      scheduledAt: iSched >= 0 ? (r[iSched] || '').trim() : '',
      isAiGenerated: parseBool(iAi, r),
      madeForKids: parseBool(iKids, r),
      allowComment: parseBool(iComment, r),
      allowDuet: parseBool(iDuet, r),
      allowStitch: parseBool(iStitch, r),
    };
  });

  // Cocokkan berdasarkan filename (persis / tanpa ekstensi), fallback ke urutan baris
  let matchedCount = 0;
  selectedFiles.forEach((file, idx) => {
    const fLower = file.name.toLowerCase();
    const fBase = fLower.replace(/\.[^.]+$/, '');
    let match = parsedEntries.find((e) => {
      if (!e.filename) return false;
      const eLower = e.filename.toLowerCase();
      return eLower === fLower || eLower.replace(/\.[^.]+$/, '') === fBase;
    });
    if (!match && parsedEntries[idx]) {
      match = parsedEntries[idx];
    }
    if (match) {
      batchMetaStore[idx] = {
        ...(batchMetaStore[idx] || {}),
        title: match.title || (batchMetaStore[idx]?.title || ''),
        description: match.description || '',
        tags: match.tags || [],
        categoryId: match.categoryId || '',
        privacy: match.privacy || '',
        scheduledAt: match.scheduledAt || '',
        isAiGenerated: match.isAiGenerated,
        madeForKids: match.madeForKids,
        allowComment: match.allowComment,
        allowDuet: match.allowDuet,
        allowStitch: match.allowStitch,
      };
      matchedCount++;
    }
  });

  // Jika ada kolom scheduled_at yang diisi, otomatis set Mode Waktu ke Jadwalkan
  if (batchMetaStore.some((m) => m && m.scheduledAt)) {
    document.getElementById('scheduleMode').value = 'schedule';
    document.getElementById('scheduleStartWrap').classList.remove('hidden');
  }

  renderBatchFiles();
  showAlert(`Berhasil mengisi otomatis ${matchedCount} dari ${selectedFiles.length} video dari spreadsheet!`, 'ok');
}

function formatLocalDateTimeInput(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}T${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

function formatCsvDateTime(dateObj) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())} ${pad(dateObj.getHours())}:${pad(dateObj.getMinutes())}`;
}

// Set default jadwal mulai = hari ini + 2 jam
const defaultScheduleEl = document.getElementById('scheduleStart');
if (defaultScheduleEl && !defaultScheduleEl.value) {
  defaultScheduleEl.value = formatLocalDateTimeInput(new Date(Date.now() + 2 * 60 * 60 * 1000));
}

document.getElementById('btnDownloadCsv').addEventListener('click', () => {
  const baseStartMs = Date.now() + 2 * 60 * 60 * 1000; // Hari ini + 2 jam
  const fiveHoursMs = 5 * 60 * 60 * 1000; // Seling 5 jam/video

  const guideLines = [
    'sep=,',
    '"# =================================================================================="',
    '"# PANDUAN PENGISIAN TEMPLATE BATCH UPLOAD + ADVANCED (SOCIAL AUTO UPLOADER)"',
    '"# =================================================================================="',
    '"# Baris yang diawali tanda # adalah PANDUAN dan otomatis diabaikan saat Import."',
    '"# CATATAN HASHTAG OTOMATIS: #short/#shorts tetap di YouTube, otomatis diganti #reels #reel di FB & IG, dan dihapus di TikTok!"',
    '"# --- KOLOM UTAMA ---"',
    '"# 1. filename      : Nama file video persis (contoh: video1.mp4). Boleh kosong jika urutan sama."',
    '"# 2. title         : Judul video (maks 100 karakter untuk YouTube)."',
    '"# 3. description   : Deskripsi/caption (pakai Alt+Enter di Excel atau tulis \\n untuk baris baru)."',
    '"# 4. tags          : Tag Advance KHUSUS YouTube, pisahkan koma (contoh: shorts, fakta unik, edukasi)."',
    '"# 5. scheduled_at  : Default otomatis Hari Ini + 2 Jam, seling 5 Jam/video (format YYYY-MM-DD HH:MM)."',
    '"# --- KOLOM ADVANCED (DEFAULT SUDAH DIISI SESUAI SETTING UTAMA) ---"',
    '"# 6. category_id   : Default 22 (People & Blogs) | 27=Education | 28=Science&Tech | 24=Entertainment | 1=Film&Animation"',
    '"# 7. privacy       : Default public (YouTube: public/unlisted/private | TikTok: PUBLIC_TO_EVERYONE/SELF_ONLY)"',
    '"# 8. is_ai         : Default true (Label Konten AI / AIGC untuk TikTok & YouTube)."',
    '"# 9. made_for_kids : Default false (Bukan khusus anak-anak)."',
    '"# 10. allow_comment: Default true (Izinkan komentar TikTok)."',
    '"# 11. allow_duet   : Default false (Tidak izinkan duet TikTok)."',
    '"# 12. allow_stitch : Default false (Tidak izinkan stitch TikTok)."',
    '"# =================================================================================="',
    '',
    'filename,title,description,tags,scheduled_at,category_id,privacy,is_ai,made_for_kids,allow_comment,allow_duet,allow_stitch',
  ];

  const rows = selectedFiles.length
    ? selectedFiles.map((f, i) => {
        const clean = f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ');
        const sched = formatCsvDateTime(new Date(baseStartMs + i * fiveHoursMs));
        return `"${f.name}","${clean} #shorts","Paragraf 1 deskripsi video #${i + 1}.\\n\\n#shorts #edukasi #faktaunik","shorts, edukasi, fakta unik","${sched}",22,public,true,false,true,false,false`;
      })
    : [
        `"video1.mp4","Contoh Judul Video 1 #shorts","Paragraf 1 deskripsi video 1.\\n\\n#shorts #fakta #edukasi","shorts, fakta unik, edukasi","${formatCsvDateTime(new Date(baseStartMs))}",22,public,true,false,true,false,false`,
        `"video2.mp4","Contoh Judul Video 2 #shorts","Paragraf 1 deskripsi video 2.\\n\\n#shorts #sains #teknologi","shorts, sains, teknologi","${formatCsvDateTime(new Date(baseStartMs + fiveHoursMs))}",22,public,true,false,true,false,false`,
      ];

  // Tambahkan UTF-8 BOM (\uFEFF) agar Excel membaca karakter & pemisah kolom dengan rapi
  const csv = '\uFEFF' + [...guideLines, ...rows].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'template-batch-upload.csv';
  a.click();
});

document.getElementById('csvFileInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    applySpreadsheetText(String(reader.result || ''));
    e.target.value = '';
  };
  reader.readAsText(file, 'utf-8');
});

document.getElementById('btnTogglePasteSheet').addEventListener('click', () => {
  document.getElementById('pasteSheetBox').classList.toggle('hidden');
});
document.getElementById('btnClosePasteSheet').addEventListener('click', () => {
  document.getElementById('pasteSheetBox').classList.add('hidden');
});
document.getElementById('btnApplyPasteSheet').addEventListener('click', () => {
  const raw = document.getElementById('pasteSheetText').value;
  applySpreadsheetText(raw);
  document.getElementById('pasteSheetBox').classList.add('hidden');
});

document.getElementById('videoFiles').addEventListener('change', (e) => {
  selectedFiles = Array.from(e.target.files || []).slice(0, 30);
  batchMetaStore = selectedFiles.map(() => ({}));
  renderBatchFiles();
});

document.getElementById('btnClearFiles').addEventListener('click', () => {
  selectedFiles = [];
  batchMetaStore = [];
  document.getElementById('videoFiles').value = '';
  renderBatchFiles();
});

document.getElementById('uploadForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const checked = Array.from(document.querySelectorAll('input[name="target"]:checked')).map((c) => c.value);
  if (checked.length === 0) {
    showAlert('Centang minimal 1 platform tujuan terlebih dahulu.', 'err');
    return;
  }

  if (selectedFiles.length === 0) {
    showAlert('Pilih minimal 1 file video terlebih dahulu.', 'err');
    return;
  }

  const scheduleMode = document.getElementById('scheduleMode').value;
  const scheduleStart = document.getElementById('scheduleStart').value;
  const hasPerItemSchedule = batchMetaStore.some((m) => m && m.scheduledAt);
  if (scheduleMode === 'schedule' && !scheduleStart && !hasPerItemSchedule) {
    showAlert('Pilih tanggal & jam mulai tayang untuk mode Jadwalkan (atau isi kolom scheduled_at di spreadsheet).', 'err');
    return;
  }

  const btn = document.getElementById('btnUpload');
  const resultBox = document.getElementById('uploadResult');
  btn.disabled = true;
  btn.textContent =
    selectedFiles.length > 1 || scheduleMode === 'schedule'
      ? `Mengirim ${selectedFiles.length} video ke antrean scheduler...`
      : 'Sedang mengunggah video ke platform terpilih...';
  resultBox.classList.add('hidden');

  const titleInputs = Array.from(document.querySelectorAll('.batch-title-input'));
  const descInputs = Array.from(document.querySelectorAll('.batch-desc-input'));
  const itemsMeta = selectedFiles.map((_, idx) => {
    const stored = batchMetaStore[idx] || {};
    return {
      title: (titleInputs[idx]?.value || stored.title || '').trim(),
      description: (descInputs[idx]?.value || stored.description || '').trim(),
      tags: stored.tags || [],
      categoryId: stored.categoryId || '',
      privacy: stored.privacy || '',
      scheduledAt: stored.scheduledAt || '',
      isAiGenerated: stored.isAiGenerated,
      madeForKids: stored.madeForKids,
      allowComment: stored.allowComment,
      allowDuet: stored.allowDuet,
      allowStitch: stored.allowStitch,
    };
  });

  const formData = new FormData();
  selectedFiles.forEach((file) => formData.append('videos', file));
  formData.append('platforms', JSON.stringify(checked));
  formData.append('itemsMeta', JSON.stringify(itemsMeta));
  formData.append('title', document.getElementById('title').value);
  formData.append('description', document.getElementById('description').value);
  formData.append('tags', document.getElementById('tags').value);
  formData.append('isAiGenerated', document.getElementById('isAiGenerated').checked);
  formData.append('scheduleMode', scheduleMode);
  formData.append('scheduleStart', scheduleStart);
  formData.append('intervalMinutes', document.getElementById('intervalMinutes').value);
  formData.append('youtubePrivacy', document.getElementById('youtubePrivacy').value);
  formData.append('madeForKids', document.getElementById('madeForKids').checked);
  formData.append('tiktokPostMode', document.getElementById('tiktokPostMode').value);
  formData.append('tiktokPrivacy', document.getElementById('tiktokPrivacy').value);
  formData.append('tiktokDisableComment', !document.getElementById('ttAllowComment').checked);
  formData.append('tiktokDisableDuet', !document.getElementById('ttAllowDuet').checked);
  formData.append('tiktokDisableStitch', !document.getElementById('ttAllowStitch').checked);
  formData.append('tiktokBrandOrganic', document.getElementById('ttBrandOrganic').checked);
  formData.append('tiktokBrandContent', document.getElementById('ttBrandContent').checked);

  try {
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Upload gagal');

    if (data.mode === 'queued') {
      showAlert(`${data.count} video berhasil dimasukkan ke Antrean Jadwal / Batch!`, 'ok');
      resultBox.innerHTML = `<div class="result-row"><span><strong>${data.count} video</strong> masuk antrean Auto-Scheduler. Server akan otomatis mengunggah sesuai jadwal.</span></div>`;
      resultBox.classList.remove('hidden');
      loadQueue();
    } else {
      const rows = Object.entries(data.job.results || {})
        .map(([plat, r]) => {
          if (r.success) {
            return `<div class="result-row"><span><strong>${plat.toUpperCase()}</strong>: Berhasil ${r.note ? `(${r.note})` : ''}</span>${r.url ? `<a href="${r.url}" target="_blank" style="color:#93c5fd">Lihat Video</a>` : ''}</div>`;
          }
          return `<div class="result-row"><span style="color:#fca5a5"><strong>${plat.toUpperCase()}</strong>: Gagal — ${r.error}</span></div>`;
        })
        .join('');
      resultBox.innerHTML = rows;
      resultBox.classList.remove('hidden');
      loadHistory();
    }
  } catch (err) {
    showAlert(err.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Mulai Upload / Masukkan Antrean';
  }
});

document.getElementById('btnRefreshStatus').addEventListener('click', loadStatus);
document.getElementById('btnRefreshQueue').addEventListener('click', () => {
  loadQueue();
  loadHistory();
});

// ============================================================================
// MODAL PENGATURAN API KEY
// ============================================================================
const settingsModal = document.getElementById('settingsModal');

window.openSettings = async () => {
  try {
    const cfg = await fetchJson('/api/settings');
    document.getElementById('setBaseUrl').value = cfg.BASE_URL || '';
    document.getElementById('setAppName').value = cfg.APP_NAME || '';
    document.getElementById('setContactEmail').value = cfg.CONTACT_EMAIL || '';
    document.getElementById('setYtClientId').value = cfg.YOUTUBE_CLIENT_ID || '';
    document.getElementById('setYtClientSecret').value = cfg.YOUTUBE_CLIENT_SECRET || '';
    document.getElementById('setMetaAppId').value = cfg.META_APP_ID || '';
    document.getElementById('setMetaAppSecret').value = cfg.META_APP_SECRET || '';
    document.getElementById('setMetaVersion').value = cfg.META_GRAPH_VERSION || 'v21.0';
    document.getElementById('setTtClientKey').value = cfg.TIKTOK_CLIENT_KEY || '';
    document.getElementById('setTtClientSecret').value = cfg.TIKTOK_CLIENT_SECRET || '';
    document.getElementById('setTtSandbox').checked = Boolean(cfg.TIKTOK_SANDBOX_MODE);
    settingsModal.classList.remove('hidden');
  } catch (err) {
    showAlert(err.message, 'err');
  }
};

function closeSettings() {
  settingsModal.classList.add('hidden');
}

document.getElementById('btnOpenSettings').addEventListener('click', window.openSettings);
document.getElementById('btnCloseSettings').addEventListener('click', closeSettings);
document.getElementById('btnCancelSettings').addEventListener('click', closeSettings);
settingsModal.addEventListener('click', (e) => {
  if (e.target === settingsModal) closeSettings();
});

document.getElementById('toggleShowSecrets').addEventListener('change', (e) => {
  const type = e.target.checked ? 'text' : 'password';
  ['setYtClientSecret', 'setMetaAppSecret', 'setTtClientSecret'].forEach((id) => {
    document.getElementById(id).type = type;
  });
});

document.getElementById('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = document.getElementById('btnSaveSettings');
  btn.disabled = true;
  btn.textContent = 'Menyimpan...';
  try {
    await fetchJson('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        BASE_URL: document.getElementById('setBaseUrl').value,
        APP_NAME: document.getElementById('setAppName').value,
        CONTACT_EMAIL: document.getElementById('setContactEmail').value,
        YOUTUBE_CLIENT_ID: document.getElementById('setYtClientId').value,
        YOUTUBE_CLIENT_SECRET: document.getElementById('setYtClientSecret').value,
        META_APP_ID: document.getElementById('setMetaAppId').value,
        META_APP_SECRET: document.getElementById('setMetaAppSecret').value,
        META_GRAPH_VERSION: document.getElementById('setMetaVersion').value,
        TIKTOK_CLIENT_KEY: document.getElementById('setTtClientKey').value,
        TIKTOK_CLIENT_SECRET: document.getElementById('setTtClientSecret').value,
        TIKTOK_SANDBOX_MODE: document.getElementById('setTtSandbox').checked,
      }),
    });
    closeSettings();
    showAlert('Pengaturan API Key berhasil disimpan & langsung aktif!', 'ok');
    loadStatus();
  } catch (err) {
    showAlert(err.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Simpan Pengaturan';
  }
});

// Cek query params hasil redirect OAuth
const params = new URLSearchParams(window.location.search);
if (params.get('connected')) {
  showAlert(`Akun ${params.get('connected').toUpperCase()} berhasil terhubung!`, 'ok');
  window.history.replaceState({}, '', '/');
} else if (params.get('error')) {
  showAlert(`Error OAuth: ${params.get('error')}`, 'err');
  window.history.replaceState({}, '', '/');
}

loadStatus();
loadQueue();
loadHistory();
// Auto-refresh antrean & riwayat setiap 15 detik
setInterval(() => {
  loadQueue();
  loadHistory();
}, 15000);
