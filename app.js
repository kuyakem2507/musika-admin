// ============================================================
// MUSIKA ADMIN PANEL — app.js
// Part 1: Add songs to the Firestore "songs" library.
// Part 2: Receive song suggestions from the public web form
//         (./suggest-site/suggest.html), review them, and
//         publish approved ones into the library.
// ✅ FEATURE: Auto-convert GitHub links → raw.githubusercontent.com
// ============================================================

// Initialize Firebase — READ FROM CONFIG
firebase.initializeApp(FIREBASE_CONFIG);
const db = firebase.firestore();

// ============================================================
// 🔗 SMART LINK CONVERTER — THE MAGIC HAPPENS HERE
// ============================================================

function convertToRawUrl(url) {
  let result = String(url || '').trim();
  
  // If empty — return as-is
  if (!result) return '';
  
  // ✅ Already a raw link — return unchanged
  if (result.includes('raw.githubusercontent.com')) {
    return result;
  }
  
  // ✅ GitHub webpage link → convert automatically
  if (result.includes('github.com') && result.includes('/blob/')) {
    result = result
      .replace(/github\.com/, 'raw.githubusercontent.com')
      .replace('/blob/', '/');
    return result;
  }
  
  // Return unchanged if format not recognized
  return result;
}

function isValidAudioUrl(url) {
  const converted = convertToRawUrl(url);
  return converted.includes('raw.githubusercontent.com');
}

// ============================================================
// 1. ADD SONG TO FIRESTORE
// ============================================================
async function addSong() {
  const title = document.getElementById('title').value.trim();
  const artist = document.getElementById('artist').value.trim();
  const durationInput = document.getElementById('duration').value;
  let audioUrl = document.getElementById('audioUrl').value.trim();
  const messageBox = document.getElementById('songMsg');
  const submitBtn = document.getElementById('submitBtn');

  const totalSeconds = parseInt(durationInput) || 0;

  if (!title || !artist || !audioUrl) {
    showMessage(messageBox, '⚠️ Please fill in Title, Artist, and Audio URL!', 'error');
    return;
  }

  // ✅ Auto-convert before validation
  const originalUrl = audioUrl;
  audioUrl = convertToRawUrl(audioUrl);

  if (!isValidAudioUrl(audioUrl)) {
    showMessage(messageBox, '⚠️ Please paste a GitHub file link OR a raw link!', 'error');
    return;
  }

  // ✅ Notify user if conversion happened
  if (originalUrl !== audioUrl) {
    console.log('🔗 Auto-converted link:', audioUrl);
  }

  try {
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Saving...';
    messageBox.style.display = 'none';

    await saveSongToLibrary({
      title,
      artist,
      duration: totalSeconds,
      audioUrl,
    });

    showMessage(messageBox, `✅ "${title}" by ${artist} added to library!`, 'success');
    resetSongForm();
  } catch (error) {
    console.error('Error:', error);
    showMessage(messageBox, '❌ Error: ' + error.message, 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '➕ Add Song to Library';
  }
}

async function saveSongToLibrary({ title, artist, duration, audioUrl }) {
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
  document.getElementById('title').value = '';
  document.getElementById('artist').value = '';
  document.getElementById('duration').value = '';
  document.getElementById('audioUrl').value = '';
  setTimeout(() => {
    const msg = document.getElementById('songMsg');
    if (msg) msg.style.display = 'none';
  }, 4000);
}

// ============================================================
// 2. SUGGESTIONS
// ============================================================

const KEY_SUGGESTIONS = 'songSuggestions';
const KEY_PENDING = 'musika_pending';
const SYNC_ENABLED =
  typeof SUGGESTION_SYNC !== 'undefined' &&
  SUGGESTION_SYNC.mode === 'npoint' &&
  SUGGESTION_SYNC.npointBinUrl;

let autoRefreshTimer = null;

function getSuggestions() {
  const stored = JSON.parse(localStorage.getItem(KEY_SUGGESTIONS) || '[]');
  const pending = JSON.parse(localStorage.getItem(KEY_PENDING) || '[]');

  let merged = stored.slice();
  let addedNew = false;

  for (const p of pending) {
    if (p && p.title && p.artist && !suggestionExists(merged, p)) {
      merged.unshift(p);
      addedNew = true;
    }
  }

  if (pending.length) localStorage.removeItem(KEY_PENDING);
  if (addedNew || pending.length) saveSuggestions(merged);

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
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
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

async function syncRemoteSuggestions() {
  setSyncStatus('Checking shared suggestion list…', '');
  if (!SYNC_ENABLED) {
    setSyncStatus(
      'Local mode: suggestions stay in this browser.',
      'offline'
    );
    return;
  }
  try {
    const res = await fetch(SUGGESTION_SYNC.npointBinUrl);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const remote = await res.json();
    if (!Array.isArray(remote)) throw new Error('Bin content is not a JSON array.');

    const local = getSuggestions();
    let changed = false;
    for (const item of remote) {
      if (item && item.title && item.artist && !suggestionExists(local, item)) {
        local.unshift(item);
        changed = true;
      }
    }
    if (changed) {
      saveSuggestions(local);
      await pushRemoteSuggestions();
    }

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
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) {
      res = await fetch(SUGGESTION_SYNC.npointBinUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    }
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
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⟳ Syncing…';
  }
  renderSuggestions(getSuggestions());
  syncRemoteSuggestions().finally(() => {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '⟳ Refresh';
    }
  });
}

function renderSuggestions(suggestions) {
  const list = document.getElementById('suggestionList');

  if (!suggestions.length) {
    list.innerHTML =
      '<div class="empty-state">📭 No suggestions yet. When users suggest songs from your app, they\'ll appear here!</div>';
    return;
  }

  list.innerHTML = suggestions
    .map((s, index) => {
      const badge =
        s.status === 'done'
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
        actions = `
        <div class="action-row">
          <button class="btn-small btn-warning" onclick="restoreSuggestion(${index})">↩️ Restore</button>
          <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️ Delete</button>
        </div>`;
      } else {
        actions = `
        <div class="action-row">
          <input type="text" id="audio-${index}" placeholder="Paste ANY GitHub file link — auto-converts!" value="${escapeHtml(s.audioUrl || '')}">
          <button class="btn-small btn-success" onclick="publishSong(${index})">📤 Publish</button>
          <button class="btn-small btn-warning" onclick="rejectSong(${index})">✖ Reject</button>
          <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️</button>
        </div>`;
      }

      return `
      <div class="suggestion-item">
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
    })
    .join('');
}

async function publishSong(index) {
  const suggestions = getSuggestions();
  const suggestion = suggestions[index];
  if (!suggestion) return;

  const audioUrlInput = document.getElementById(`audio-${index}`);
  let audioUrl = (audioUrlInput?.value || '').trim();

  if (!audioUrl) {
    alert('⚠️ Paste a GitHub link first!');
    return;
  }

  const originalUrl = audioUrl;
  audioUrl = convertToRawUrl(audioUrl);

  if (!isValidAudioUrl(audioUrl)) {
    alert('⚠️ Please paste a valid GitHub file link!');
    return;
  }

  try {
    const snap = await db
      .collection('songs')
      .where('title', '==', suggestion.title)
      .get();
    const clash = snap.docs.some(
      (doc) => normalize(doc.data().artist) === normalize(suggestion.artist)
    );
    if (clash && !confirm('This song already exists. Add it anyway?')) return;
  } catch (e) {
    console.warn('Duplicate check skipped:', e);
  }

  try {
    await saveSongToLibrary({
      title: suggestion.title,
      artist: suggestion.artist,
      duration: 0,
      audioUrl,
    });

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
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
}

// ============================================================
// ✅ MISSING HELPERS — NOW INCLUDED!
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
  if (document.getElementById('suggestions')?.classList.contains('active')) {
    startAutoRefresh();
  }
});
