// ============================================================
// MUSIKA ADMIN PANEL — app.js  (v3 — fixed)
// Part 1: Add songs to the Firestore "songs" library.
// Part 2: Receive song suggestions, review them, and publish
//         approved ones into the library.
// ✅ FIXES:
//   - Removed duplicate "SUGGESTION_SYNC" declaration that
//     crashed the whole script (ReferenceError: addSong undefined).
//   - Robust auto-converter for EVERY GitHub link format:
//       * raw.githubusercontent.com/...            (kept as-is)
//       * github.com/owner/repo/blob/main/file    -> raw
//       * github.com/owner/repo/raw/main/file     -> raw
//       * github.com/owner/repo/raw/refs/heads/main/file -> raw
//       * github.com/owner/repo/blob/refs/heads/main/file -> raw
//   - Live preview of the converted link under the URL box.
//   - Firestore init is guarded so a missing config never
//     breaks the page.
// ============================================================

// ------------------------------------------------------------
// Firebase — reads FIREBASE_CONFIG + SUGGESTION_SYNC from config.js
// ------------------------------------------------------------
let db = null;
try {
  if (typeof firebase !== 'undefined' &&
      typeof FIREBASE_CONFIG !== 'undefined' &&
      FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey) {
    firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
  } else {
    console.warn('⚠️ Firebase config missing (config.js) — Firestore features are disabled.');
  }
} catch (error) {
  console.error('❌ Firebase init failed:', error);
}

// SUGGESTION_SYNC comes from config.js (declared ONCE there only).
const SYNC_ENABLED =
  typeof SUGGESTION_SYNC !== 'undefined' &&
  SUGGESTION_SYNC.mode === 'npoint' &&
  SUGGESTION_SYNC.npointBinUrl;

// ============================================================
// 🔗 SMART LINK CONVERTER — accepts every GitHub link style
// ============================================================

function convertToRawUrl(url) {
  let raw = String(url || '').trim();
  if (!raw) return '';

  // ✅ Already a direct raw download link — keep unchanged
  if (/^https?:\/\/raw\.githubusercontent\.com\//i.test(raw)) {
    return raw;
  }

  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'github.com') {
      const parts = u.pathname.split('/').filter(Boolean);
      // Expected shape: owner / repo / blob|raw / ref... / file path...
      if (parts.length >= 4 && (parts[2] === 'blob' || parts[2] === 'raw')) {
        const owner = parts[0];
        const repo = parts[1];

        let ref;
        let filePathStart;
        if (parts[3] === 'refs' && (parts[4] === 'heads' || parts[4] === 'tags')) {
          // e.g. /raw/refs/heads/main/song.m4a
          ref = parts[3] + '/' + parts[4] + '/' + parts[5];
          filePathStart = 6;
        } else {
          // e.g. /blob/main/song.m4a  or  /raw/main/song.m4a
          ref = parts[3];
          filePathStart = 4;
        }

        const normalizedRef = ref
          .replace(/^refs\/heads\//, '')
          .replace(/^refs\/tags\//, '');
        const filePath = parts.slice(filePathStart).join('/');

        if (owner && repo && normalizedRef && filePath) {
          return `https://raw.githubusercontent.com/${owner}/${repo}/${normalizedRef}/${filePath}`;
        }
      }

      // Fallback: GitHub's own ?raw=true redirect works for blob pages
      if (parts[2] === 'blob' || parts[2] === 'raw') {
        u.searchParams.set('raw', 'true');
        return u.toString();
      }
    }
  } catch (err) {
    console.warn('Link converter: could not parse URL:', raw, err);
  }

  return raw;
}

function isValidAudioUrl(url) {
  const converted = convertToRawUrl(url);
  // Direct raw link
  if (converted.includes('raw.githubusercontent.com')) return true;
  // GitHub blob/raw page links also work (via ?raw=true redirect)
  return /^https?:\/\/(www\.)?github\.com\/[^/]+\/[^/]+\/(blob|raw)\//i.test(String(url || ''));
}

// ============================================================
// 1. ADD SONG TO FIRESTORE
// ============================================================
async function addSong() {
  const titleEl = document.getElementById('title');
  const artistEl = document.getElementById('artist');
  const durationInput = document.getElementById('duration');
  const urlEl = document.getElementById('audioUrl');
  const messageBox = document.getElementById('songMsg');
  const submitBtn = document.getElementById('submitBtn');

  if (!titleEl || !artistEl || !urlEl) {
    alert('⚠️ Page form not ready — refresh the page once (Ctrl+F5) and try again.');
    return;
  }

  const title = titleEl.value.trim();
  const artist = artistEl.value.trim();
  let audioUrl = urlEl.value.trim();
  const totalSeconds = parseInt(durationInput ? durationInput.value : '0') || 0;

  if (!title || !artist || !audioUrl) {
    showMessage(messageBox, '⚠️ Please fill in Title, Artist, and Audio URL!', 'error');
    return;
  }

  // ✅ Auto-convert BEFORE validation
  audioUrl = convertToRawUrl(audioUrl);
  console.log('🔗 Converted URL:', audioUrl);

  if (!isValidAudioUrl(audioUrl)) {
    showMessage(
      messageBox,
      '⚠️ That link is not a GitHub file link. Paste a link from your musika-audio-files repo (blob, raw, or raw.githubusercontent.com all work).',
      'error'
    );
    return;
  }

  if (!db) {
    showMessage(messageBox, '❌ Firestore is not configured — check config.js (Firebase settings).', 'error');
    return;
  }

  try {
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Saving...';
    if (messageBox) messageBox.style.display = 'none';

    await saveSongToLibrary({ title, artist, duration: totalSeconds, audioUrl });

    showMessage(messageBox, `✅ "${title}" by ${artist} added to library!`, 'success');
    resetSongForm();
  } catch (error) {
    console.error('❌ Error saving song:', error);
    showMessage(messageBox, '❌ Error: ' + error.message, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '➕ Add Song to Library';
  }
}

async function saveSongToLibrary({ title, artist, duration, audioUrl }) {
  if (!db) throw new Error('Firestore database is not available.');
  const songData = {
    id: generateId(),
    title,
    artist,
    duration: duration || 0,
    audioUrl,
    addedAt: firebase.firestore.FieldValue.serverTimestamp(),
  };
  await db.collection('songs').doc(songData.id).set(songData);
  return songData;
}

function resetSongForm() {
  const fields = ['title', 'artist', 'duration', 'audioUrl'];
  fields.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const preview = document.getElementById('convertedPreview');
  if (preview) { preview.textContent = ''; preview.style.display = 'none'; }
  setTimeout(() => {
    const msg = document.getElementById('songMsg');
    if (msg) msg.style.display = 'none';
  }, 4000);
}

// Live preview: show the converted link under the Add Song URL box
function bindUrlPreview() {
  const input = document.getElementById('audioUrl');
  const preview = document.getElementById('convertedPreview');
  if (!input || !preview) return;
  input.addEventListener('input', () => {
    const converted = convertToRawUrl(input.value);
    if (input.value.trim() && isValidAudioUrl(converted)) {
      preview.textContent = '🔗 Will save as: ' + converted;
      preview.style.display = 'block';
    } else {
      preview.textContent = '';
      preview.style.display = 'none';
    }
  });
}

// ============================================================
// 2. SUGGESTIONS
// ============================================================

const KEY_SUGGESTIONS = 'songSuggestions';
const KEY_PENDING = 'musika_pending';

let autoRefreshTimer = null;

function getSuggestions() {
  const stored = JSON.parse(localStorage.getItem(KEY_SUGGESTIONS) || '[]');
  const pending = JSON.parse(localStorage.getItem(KEY_PENDING) || '[]');
  let merged = stored.slice();
  for (const p of pending) {
    if (p && p.title && p.artist && !suggestionExists(merged, p)) merged.unshift(p);
  }
  if (pending.length) localStorage.removeItem(KEY_PENDING);
  saveSuggestions(merged);
  return sortNewestFirst(merged);
}

function saveSuggestions(suggestions) {
  localStorage.setItem(KEY_SUGGESTIONS, JSON.stringify(sortNewestFirst(suggestions)));
  updateSuggestionCount();
}

function updateSuggestionCount() {
  const list = JSON.parse(localStorage.getItem(KEY_SUGGESTIONS) || '[]');
  const open = list.filter((s) => s.status !== 'done').length;
  const countEl = document.getElementById('suggestionCount');
  if (countEl) {
    countEl.textContent = open ? String(open) : '';
    countEl.style.display = open ? 'inline-block' : 'none';
  }
}

function suggestionKey(s) {
  return normalize(s.title) + '__' + normalize(s.artist);
}

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function suggestionExists(list, candidate) {
  return list.some((s) => suggestionKey(s) === suggestionKey(candidate));
}

function sortNewestFirst(list) {
  return list.slice().sort((a, b) => {
    const ta = a.suggestedAt ? new Date(a.suggestedAt).getTime() : 0;
    const tb = b.suggestedAt ? new Date(b.suggestedAt).getTime() : 0;
    return tb - ta;
  });
}

async function syncRemoteSuggestions() {
  setSyncStatus('Checking shared suggestion list…', '');
  if (!SYNC_ENABLED) {
    setSyncStatus('Local mode: suggestions stay in this browser.', 'offline');
    return;
  }
  try {
    const res = await fetch(SUGGESTION_SYNC.npointBinUrl);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const remote = await res.json();
    if (!Array.isArray(remote)) throw new Error('Not a JSON array');
    const local = getSuggestions();
    let changed = false;
    for (const item of remote) {
      if (item && item.title && item.artist && !suggestionExists(local, item)) {
        local.unshift(item);
        changed = true;
      }
    }
    if (changed) { saveSuggestions(local); await pushRemoteSuggestions(); }
    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    setSyncStatus(`✅ Synced at ${time}`, 'online');
    renderSuggestions(getSuggestions());
  } catch (error) {
    console.warn('Remote sync failed:', error);
    setSyncStatus('⚠️ Offline — showing local suggestions', 'offline');
  }
}

async function pushRemoteSuggestions() {
  if (!SYNC_ENABLED) return;
  const list = getSuggestions();
  try {
    const body = JSON.stringify(list);
    let res = await fetch(SUGGESTION_SYNC.npointBinUrl, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body,
    });
    if (!res.ok) res = await fetch(SUGGESTION_SYNC.npointBinUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body,
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
  } catch (error) {
    console.warn('Could not push:', error);
  }
}

function loadSuggestions() {
  renderSuggestions(getSuggestions());
  syncRemoteSuggestions();
}

function refreshSuggestions() {
  const btn = document.getElementById('refreshBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⟳ Syncing…'; }
  renderSuggestions(getSuggestions());
  syncRemoteSuggestions().finally(() => {
    if (btn) { btn.disabled = false; btn.textContent = '⟳ Refresh'; }
  });
}

function renderSuggestions(suggestions) {
  const list = document.getElementById('suggestionList');
  if (!list) return;
  if (!suggestions.length) {
    list.innerHTML = '<div class="empty-state">📭 No suggestions yet. When users suggest songs from your app, they\'ll appear here!</div>';
    return;
  }
  list.innerHTML = suggestions.map((s, index) => {
    const badge = s.status === 'done'
      ? '<span class="suggestion-status done">✅ Added</span>'
      : s.status === 'rejected'
      ? '<span class="suggestion-status rejected">❌ Rejected</span>'
      : '<span class="suggestion-status">⏳ Pending</span>';
    let actions = '';
    if (s.status === 'done') {
      actions = s.audioUrl
        ? `<div class="suggestion-meta">✅ Added: <a href="${escapeHtml(s.audioUrl)}" target="_blank" rel="noopener" style="color:#667eea">${escapeHtml(s.audioUrl)}</a></div>`
        : '<div class="suggestion-meta">✅ Added to library.</div>';
    } else if (s.status === 'rejected') {
      actions = `<div class="action-row">
        <button class="btn-small btn-warning" onclick="restoreSuggestion(${index})">↩️ Restore</button>
        <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️ Delete</button>
      </div>`;
    } else {
      actions = `<div class="action-row">
        <input type="text" id="audio-${index}" placeholder="Paste ANY GitHub file link — auto-converts!" value="${escapeHtml(s.audioUrl || '')}">
        <button class="btn-small btn-success" onclick="publishSong(${index})">📤 Publish</button>
        <button class="btn-small btn-warning" onclick="rejectSong(${index})">✖ Reject</button>
        <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️</button>
      </div>`;
    }
    return `<div class="suggestion-item">
      <div class="suggestion-header">
        <div>
          <div class="suggestion-title">🎵 ${escapeHtml(s.title)}</div>
          <div class="suggestion-meta">by ${escapeHtml(s.artist)}</div>
          <div class="suggestion-meta">
            ${s.suggestedBy ? 'From: ' + escapeHtml(s.suggestedBy) : 'Anonymous'}
            • ${formatDate(s.suggestedAt)}
          </div>
        </div>
        ${badge}
      </div>
      ${actions}
    </div>`;
  }).join('');
}

async function publishSong(index) {
  const suggestions = getSuggestions();
  const suggestion = suggestions[index];
  if (!suggestion) return;
  const audioUrlInput = document.getElementById(`audio-${index}`);
  let audioUrl = (audioUrlInput ? audioUrlInput.value : '').trim();

  if (!audioUrl) { alert('⚠️ Paste a GitHub file link first (any GitHub link works — it auto-converts).'); return; }

  audioUrl = convertToRawUrl(audioUrl);
  console.log('🔗 Publish converted URL:', audioUrl);

  if (!isValidAudioUrl(audioUrl)) {
    alert('⚠️ Please paste a valid GitHub file link (blob/raw/raw.githubusercontent all work).');
    return;
  }

  try {
    if (db) {
      const snap = await db.collection('songs').where('title', '==', suggestion.title).get();
      const clash = snap.docs.some(d => normalize(d.data().artist) === normalize(suggestion.artist));
      if (clash && !confirm('This song already exists. Add it anyway?')) return;
    }
  } catch (e) { console.warn('Duplicate check skipped:', e); }

  try {
    await saveSongToLibrary({ title: suggestion.title, artist: suggestion.artist, duration: 0, audioUrl });
    suggestions[index].status = 'done';
    suggestions[index].audioUrl = audioUrl;
    suggestions[index].publishedAt = new Date().toISOString();
    saveSuggestions(suggestions);
    await pushRemoteSuggestions();
    alert(`✅ "${suggestion.title}" published to Firestore!`);
    loadSuggestions();
  } catch (error) {
    console.error('Publish error:', error);
    alert('❌ Error: ' + error.message);
  }
}

function rejectSong(index) {
  if (!confirm('Reject this suggestion?')) return;
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  suggestions[index].status = 'rejected';
  saveSuggestions(suggestions);
  pushRemoteSuggestions();
  loadSuggestions();
}

function restoreSuggestion(index) {
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  suggestions[index].status = 'pending';
  saveSuggestions(suggestions);
  pushRemoteSuggestions();
  loadSuggestions();
}

function deleteSuggestion(index) {
  if (!confirm('Delete permanently?')) return;
  const suggestions = getSuggestions();
  suggestions.splice(index, 1);
  saveSuggestions(suggestions);
  pushRemoteSuggestions();
  loadSuggestions();
}

function exportSuggestions() {
  const data = JSON.stringify(getSuggestions(), null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'musika-suggestions-backup.json';
  a.click();
  URL.revokeObjectURL(url);
}

function importSuggestions(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const incoming = JSON.parse(reader.result);
      if (!Array.isArray(incoming)) throw new Error('Not a JSON array');
      const local = getSuggestions();
      let added = 0;
      for (const item of incoming) {
        if (item && item.title && item.artist && !suggestionExists(local, item)) {
          local.unshift({ status: 'pending', ...item });
          added++;
        }
      }
      saveSuggestions(local);
      pushRemoteSuggestions();
      loadSuggestions();
      alert(`✅ Imported ${added} suggestion(s)`);
    } catch (e) {
      alert('❌ Import failed: ' + e.message);
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

function startAutoRefresh() {
  stopAutoRefresh();
  autoRefreshTimer = setInterval(() => {
    if (document.getElementById('suggestions')?.classList.contains('active')) {
      syncRemoteSuggestions();
    }
  }, 20000);
}

function stopAutoRefresh() {
  if (autoRefreshTimer) { clearInterval(autoRefreshTimer); autoRefreshTimer = null; }
}

// ============================================================
// ✅ HELPER FUNCTIONS
// ============================================================

function generateId() {
  return Math.random().toString(36).substring(2, 15);
}

function showMessage(element, text, type) {
  if (!element) return;
  element.textContent = text;
  element.className = `message ${type}`;
  element.style.display = 'block';
}

function setSyncStatus(text, kind) {
  const el = document.getElementById('syncStatus');
  if (!el) return;
  el.textContent = text;
  el.className = 'sync-status' + (kind ? ' ' + kind : '');
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = String(text);
  return div.innerHTML;
}

function formatDate(dateString) {
  if (!dateString) return '';
  const date = new Date(dateString);
  if (isNaN(date.getTime())) return '';
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

document.addEventListener('DOMContentLoaded', () => {
  updateSuggestionCount();
  bindUrlPreview();
  if (document.getElementById('suggestions')?.classList.contains('active')) {
    startAutoRefresh();
  }
});
