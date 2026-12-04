// ============================================================
// MUSIKA ADMIN PANEL — app.js  (v5.1 — Fixed Parenthesis Encoding)
// ✅ FIXED: Parentheses now STAY encoded (%28 %29) — Flutter audio player happy!
// ✅ NEW: Auto-encodes special characters in filenames
// ============================================================

// ------------------------------------------------------------
// Firebase — reads FIREBASE_CONFIG + SUGGESTION_SYNC from config.js
// ------------------------------------------------------------
const CONFIG_READY =
  typeof FIREBASE_CONFIG !== 'undefined' &&
  FIREBASE_CONFIG &&
  typeof FIREBASE_CONFIG.apiKey === 'string' &&
  FIREBASE_CONFIG.apiKey.startsWith('AIza') &&
  FIREBASE_CONFIG.apiKey.length >= 35;

let db = null;
try {
  if (typeof firebase !== 'undefined' && CONFIG_READY) {
    firebase.initializeApp(FIREBASE_CONFIG);
    db = firebase.firestore();
  } else if (typeof firebase === 'undefined') {
    console.warn('⚠️ Firebase SDK did not load (network or blocked script).');
  } else {
    console.warn('⚠️ Firebase config not ready — offline/local mode only.');
  }
} catch (error) {
  console.error('❌ Firebase init failed:', error);
}

const SUGGESTIONS_COLLECTION =
  (typeof SUGGESTION_SYNC !== 'undefined' && SUGGESTION_SYNC.collection) || 'suggestions';

// ============================================================
// 🔗 SMART LINK CONVERTER — v2.1: Parentheses STAY encoded
// ============================================================

function convertToRawUrl(url) {
  let raw = String(url || '').trim();
  if (!raw) return '';

  // ✅ Already a raw GitHub URL — just encode special characters in the filename
  if (/^https?:\/\/raw\.githubusercontent\.com\//i.test(raw)) {
    return encodeFilenameInUrl(raw);
  }

  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'github.com') {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 4 && (parts[2] === 'blob' || parts[2] === 'raw')) {
        const owner = parts[0];
        const repo = parts[1];

        let normalizedRef;
        let filePathParts;
        
        if (parts[3] === 'refs' && (parts[4] === 'heads' || parts[4] === 'tags')) {
          normalizedRef = parts[5];
          filePathParts = parts.slice(6);
        } else {
          normalizedRef = parts[3];
          filePathParts = parts.slice(4);
        }

        const filePath = filePathParts.join('/');

        if (owner && repo && normalizedRef && filePath) {
          const builtUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${normalizedRef}/${filePath}`;
          return encodeFilenameInUrl(builtUrl);
        }
      }
    }
  } catch (err) {
    console.warn('Link converter: could not parse URL:', raw, err);
  }

  // Fallback: try encoding what we have
  return encodeFilenameInUrl(raw);
}

// 🧩 HELPER: Encodes ONLY the filename part of a URL
function encodeFilenameInUrl(url) {
  try {
    // Split at last slash — everything after is the filename
    const lastSlash = url.lastIndexOf('/');
    if (lastSlash === -1) return url;

    const basePath = url.substring(0, lastSlash + 1);
    const filename = url.substring(lastSlash + 1);

    // Decode first to avoid double-encoding
    let decodedFilename;
    try {
      decodedFilename = decodeURIComponent(filename);
    } catch {
      decodedFilename = filename;
    }

    // Encode the filename — ALL special characters STAY encoded
    // EXCEPT safe ones: ! ' * — parentheses %28 %29 STAY encoded!
    const encodedFilename = encodeURIComponent(decodedFilename)
      .replace(/%21/g, '!')
      .replace(/%27/g, "'")
      .replace(/%2A/g, '*');

    return basePath + encodedFilename;
  } catch (e) {
    console.warn('URL encoding failed, using original:', url, e);
    return url;
  }
}

function isValidAudioUrl(url) {
  const converted = convertToRawUrl(url);
  return converted.includes('raw.githubusercontent.com');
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

  audioUrl = convertToRawUrl(audioUrl);

  if (!isValidAudioUrl(audioUrl)) {
    showMessage(
      messageBox,
      '⚠️ That link is not a valid GitHub file link. Copy from your repo → "View raw" or use any blob URL — it will auto-convert.',
      'error'
    );
    return;
  }

  if (!db) {
    showMessage(messageBox, CONFIG_READY
      ? '❌ Firestore unavailable — check your internet connection.'
      : '❌ Paste your Web apiKey into config.js first. See the setup hint above.', 'error');
    return;
  }

  try {
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Saving...';
    if (messageBox) messageBox.style.display = 'none';

    await saveSongToLibrary({ title, artist, duration: totalSeconds, audioUrl });

    showMessage(messageBox, `✅ "${title}" by ${artist} added! URL: ${audioUrl}`, 'success');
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
  ['title', 'artist', 'duration', 'audioUrl'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const preview = document.getElementById('convertedPreview');
  if (preview) { preview.textContent = ''; preview.style.display = 'none'; }
  setTimeout(() => {
    const msg = document.getElementById('songMsg');
    if (msg) msg.style.display = 'none';
  }, 5000);
}

function bindUrlPreview() {
  const input = document.getElementById('audioUrl');
  const preview = document.getElementById('convertedPreview');
  if (!input || !preview) return;
  
  input.addEventListener('input', () => {
    const rawInput = input.value;
    if (!rawInput.trim()) {
      preview.textContent = '';
      preview.style.display = 'none';
      return;
    }
    
    const converted = convertToRawUrl(rawInput);
    const isValid = isValidAudioUrl(converted);
    
    if (isValid) {
      preview.innerHTML = `<span style="color:#4ade80">✅ Ready:</span> ${converted}`;
      preview.style.display = 'block';
    } else {
      preview.innerHTML = `<span style="color:#f87171">⚠️ Paste a GitHub file link (blob or raw)</span>`;
      preview.style.display = 'block';
    }
  });
}

// ============================================================
// 2. SUGGESTIONS — Firestore Live Listener
// ============================================================

const KEY_SUGGESTIONS = 'songSuggestions';
const KEY_PENDING = 'musika_pending';

let autoRefreshTimer = null;
let suggestionUnsub = null;
let latestRemoteDocs = [];

function getSuggestions() {
  const stored = JSON.parse(localStorage.getItem(KEY_SUGGESTIONS) || '[]');
  const pending = JSON.parse(localStorage.getItem(KEY_PENDING) || '[]');

  let merged = stored.slice();
  for (const p of pending) {
    if (p && p.title && p.artist && !suggestionExists(merged, p)) {
      merged.unshift(p);
    }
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
  const open = list.filter((s) => s.status !== 'done' && s.status !== 'rejected').length;
  const countEl = document.getElementById('suggestionCount');
  if (countEl) {
    countEl.textContent = open ? String(open) : '';
    countEl.style.display = open ? 'inline-block' : 'none';
  }
}

// ---------- Deduplication ----------

function suggestionKey(s) {
  return normalize(s.title) + '__' + normalize(s.artist);
}

function normalize(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function suggestionExists(list, candidate) {
  const key = suggestionKey(candidate);
  return list.some((s) => suggestionKey(s) === key);
}

function sortNewestFirst(list) {
  return list.slice().sort((a, b) => {
    const ta = a.suggestedAt ? new Date(a.suggestedAt).getTime() : 0;
    const tb = b.suggestedAt ? new Date(b.suggestedAt).getTime() : 0;
    return tb - ta;
  });
}

// ---------- Firestore Live Sync ----------

function startSuggestionListener() {
  if (!db) {
    setSyncStatus(CONFIG_READY
      ? '⚠️ Firestore unavailable — showing local suggestions only.'
      : '⚠️ Paste your Web apiKey into config.js, then publish Firestore Rules.', 'offline');
    return;
  }
  if (suggestionUnsub) return;
  
  setSyncStatus('⏳ Connecting to Firestore...', 'connecting');
  try {
    suggestionUnsub = db.collection(SUGGESTIONS_COLLECTION).onSnapshot(
      (snap) => {
        latestRemoteDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        mergeRemoteDocs(latestRemoteDocs);
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        setSyncStatus(`🟢 Live — synced at ${time}`, 'online');
      },
      (error) => {
        console.warn('Suggestions listener error:', error);
        setSyncStatus(permissionHint(error), 'offline');
        renderSuggestions(getSuggestions());
      }
    );
  } catch (error) {
    console.warn('Could not start suggestions listener:', error);
    setSyncStatus('⚠️ Firestore unavailable — showing local suggestions only.', 'offline');
  }
}

function stopSuggestionListener() {
  if (suggestionUnsub) {
    try { suggestionUnsub(); } catch (e) { /* noop */ }
    suggestionUnsub = null;
  }
}

function mergeRemoteDocs(remoteDocs) {
  const local = JSON.parse(localStorage.getItem(KEY_SUGGESTIONS) || '[]');
  const pending = JSON.parse(localStorage.getItem(KEY_PENDING) || '[]');

  let merged = local.slice();
  for (const p of pending) {
    if (p && p.title && p.artist && !suggestionExists(merged, p)) merged.unshift(p);
  }
  if (pending.length) localStorage.removeItem(KEY_PENDING);

  for (const r of remoteDocs) {
    if (!r || !r.title || !r.artist) continue;
    const idx = merged.findIndex((s) => suggestionKey(s) === suggestionKey(r));
    if (idx >= 0) {
      merged[idx] = { ...merged[idx], ...r };
    } else {
      merged.unshift(r);
    }
  }

  const sorted = sortNewestFirst(merged);
  localStorage.setItem(KEY_SUGGESTIONS, JSON.stringify(sorted));
  updateSuggestionCount();
  renderSuggestions(sorted);
  return sorted;
}

async function patchRemoteSuggestion(suggestion, patch) {
  if (!db || !suggestion || !suggestion.id) return;
  try {
    await db.collection(SUGGESTIONS_COLLECTION).doc(suggestion.id).update(patch);
  } catch (error) {
    console.warn('Could not update suggestion:', error);
  }
}

async function deleteRemoteSuggestion(suggestion) {
  if (!db || !suggestion || !suggestion.id) return;
  try {
    await db.collection(SUGGESTIONS_COLLECTION).doc(suggestion.id).delete();
  } catch (error) {
    console.warn('Could not delete suggestion:', error);
  }
}

// ---------- Render & Load ----------

function loadSuggestions() {
  renderSuggestions(getSuggestions());
  startSuggestionListener();
}

function refreshSuggestions() {
  const btn = document.getElementById('refreshBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⟳ Syncing…'; }

  renderSuggestions(getSuggestions());
  
  if (db) {
    db.collection(SUGGESTIONS_COLLECTION).get()
      .then((snap) => {
        latestRemoteDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        mergeRemoteDocs(latestRemoteDocs);
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        setSyncStatus(`🟢 Live — synced at ${time}`, 'online');
      })
      .catch((error) => {
        console.warn('Manual refresh failed:', error);
        setSyncStatus(permissionHint(error), 'offline');
      })
      .finally(() => {
        if (btn) { btn.disabled = false; btn.textContent = '⟳ Refresh'; }
      });
  } else {
    setSyncStatus('⚠️ Firestore unavailable — showing local suggestions only.', 'offline');
    if (btn) { btn.disabled = false; btn.textContent = '⟳ Refresh'; }
  }
}

function renderSuggestions(suggestions) {
  const list = document.getElementById('suggestionList');
  if (!list) return;

  if (!suggestions || !suggestions.length) {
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
        <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️ Delete</button>      </div>`;
    } else {
      actions = `<div class="action-row">
        <input type="text" id="audio-${index}" placeholder="Paste GitHub audio link — auto-converts!" value="${escapeHtml(s.audioUrl || '')}">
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

// ---------- Actions ----------

async function publishSong(index) {
  const suggestions = getSuggestions();
  const suggestion = suggestions[index];
  if (!suggestion) return;

  const audioUrlInput = document.getElementById(`audio-${index}`);
  let audioUrl = (audioUrlInput ? audioUrlInput.value : '').trim();

  if (!audioUrl) {
    alert('⚠️ Paste a GitHub file link first — it will auto-convert to the correct playable URL.');
    return;
  }

  audioUrl = convertToRawUrl(audioUrl);

  if (!isValidAudioUrl(audioUrl)) {
    alert('⚠️ Please paste a valid GitHub file link (blob, raw, or raw.githubusercontent.com).');
    return;
  }

  try {
    if (db) {
      const snap = await db
        .collection('songs')
        .where('title', '==', suggestion.title)
        .get();
      const clash = snap.docs.some((doc) =>
        normalize(doc.data().artist) === normalize(suggestion.artist)
      );
      if (clash && !confirm('This song already exists in your library. Add it anyway?')) return;
    }
  } catch (e) {
    console.warn('Duplicate check skipped:', e);
  }

  try {
    await saveSongToLibrary({
      title: suggestion.title,
      artist: suggestion.artist,
      duration: 0,
      audioUrl
    });

    suggestions[index].status = 'done';
    suggestions[index].audioUrl = audioUrl;
    suggestions[index].publishedAt = new Date().toISOString();
    saveSuggestions(suggestions);

    await patchRemoteSuggestion(suggestions[index], {
      status: 'done',
      audioUrl,
      publishedAt: suggestions[index].publishedAt
    });

    alert(`✅ "${suggestion.title}" by ${suggestion.artist} added!\n🔗 URL: ${audioUrl}`);
    renderSuggestions(getSuggestions());
  } catch (error) {
    console.error('Publish error:', error);
    alert('❌ Error: ' + error.message);
  }
}

function rejectSong(index) {
  if (!confirm('Mark this suggestion as rejected?')) return;
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  suggestions[index].status = 'rejected';
  saveSuggestions(suggestions);
  patchRemoteSuggestion(suggestions[index], { status: 'rejected' });
  renderSuggestions(getSuggestions());
}

function restoreSuggestion(index) {
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  suggestions[index].status = 'pending';
  saveSuggestions(suggestions);
  patchRemoteSuggestion(suggestions[index], { status: 'pending' });
  renderSuggestions(getSuggestions());
}

function deleteSuggestion(index) {
  if (!confirm('Delete this suggestion permanently?')) return;
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  const [removed] = suggestions.splice(index, 1);
  saveSuggestions(suggestions);
  deleteRemoteSuggestion(removed);
  renderSuggestions(getSuggestions());
}

// ---------- Backup Import / Export ----------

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

async function importSuggestions(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const incoming = JSON.parse(reader.result);
      if (!Array.isArray(incoming)) throw new Error('Not a JSON array.');
      const local = getSuggestions();
      let added = 0;
      for (const item of incoming) {
        if (item && item.title && item.artist && !suggestionExists(local, item)) {
          const doc = { status: 'pending', ...item };
          local.unshift(doc);
          added++;
          if (db && !item.id) {
            try {
              await db.collection(SUGGESTIONS_COLLECTION).add({
                title: doc.title,
                artist: doc.artist,
                suggestedBy: doc.suggestedBy || 'Anonymous',
                status: 'pending',
                suggestedAt: doc.suggestedAt || new Date().toISOString(),
              });
            } catch (e) {
              console.warn('Could not push to Firestore:', e);
            }
          }
        }
      }
      saveSuggestions(local);
      renderSuggestions(getSuggestions());
      alert(`✅ Imported ${added} new suggestion(s).`);
    } catch (e) {
      alert('❌ Could not read backup file: ' + e.message);
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

// ---------- Auto Refresh ----------

function startAutoRefresh() {
  stopAutoRefresh();
  autoRefreshTimer = setInterval(() => {
    if (document.getElementById('suggestions')?.classList.contains('active')) {
      renderSuggestions(getSuggestions());
    }
  }, 20000);
}

function stopAutoRefresh() {
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
}

// ============================================================
// HELPERS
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

function permissionHint(error) {
  const code = error && (error.code || error.status || error.name);
  if (code === 'permission-denied' || code === 'PERMISSION_DENIED' || code === 403) {
    return '⚠️ Firestore permission denied — check Rules → Publish.';
  }
  return '⚠️ Firestore unavailable — showing local suggestions only.';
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
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ============================================================
// INITIALIZE ON PAGE LOAD
// ============================================================

document.addEventListener('DOMContentLoaded', () => {
  updateSuggestionCount();
  bindUrlPreview();
  if (document.getElementById('suggestions')?.classList.contains('active')) {
    loadSuggestions();
    startAutoRefresh();
  }
});

     
