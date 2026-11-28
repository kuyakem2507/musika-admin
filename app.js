// ============================================================
// MUSIKA ADMIN PANEL — app.js
// Part 1: Add songs to the Firestore "songs" library.
// Part 2: Receive song suggestions from the public web form
//         (./suggest-site/suggest.html), review them, and
//         publish approved ones into the library.
// ============================================================

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();

// ============================================================
// 1. ADD SONG TO FIRESTORE
// ============================================================
async function addSong() {
  const title = document.getElementById('title').value.trim();
  const artist = document.getElementById('artist').value.trim();
  const durationInput = document.getElementById('duration').value;
  const audioUrl = document.getElementById('audioUrl').value.trim();
  const messageBox = document.getElementById('songMsg');
  const submitBtn = document.getElementById('submitBtn');

  const totalSeconds = parseInt(durationInput) || 0;

  if (!title || !artist || !audioUrl) {
    showMessage(messageBox, '⚠️ Please fill in Title, Artist, and Audio URL!', 'error');
    return;
  }

  if (!isRawAudioUrl(audioUrl)) {
    showMessage(messageBox, '⚠️ Audio URL must be a raw.githubusercontent.com link!', 'error');
    return;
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

/// Shared by the manual Add Song form and the "Add to Library" button
/// on each suggestion. Writes one document to the Firestore songs collection.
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
//    Sources, in order:
//      a. localStorage 'songSuggestions'   (this browser; also shared with
//         the web form when both pages live on the same GitHub-Pages origin)
//      b. localStorage 'musika_pending'    (form offline backup; merged once,
//         then cleared)
//      c. remote JSON bin (npoint.io)       (optional; cross-device sync)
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

// ---------- dedupe ----------

/// Stable key: lowercased title+artist with punctuation removed, so
/// "Starboy!" and " star boy " never create two cards.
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

// ---------- remote (npoint.io) sync ----------

async function syncRemoteSuggestions() {
  setSyncStatus('Checking shared suggestion list…', '');
  if (!SYNC_ENABLED) {
    setSyncStatus(
      'Local mode: suggestions stay in this browser. Set SUGGESTION_SYNC in config.js to sync across devices.',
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
      // Push anything saved only in this browser back to the shared bin.
      await pushRemoteSuggestions();
    }

    const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    setSyncStatus(`Synced with the shared list at ${time}.`, 'online');
    renderSuggestions(getSuggestions());
  } catch (error) {
    console.warn('Remote suggestion sync failed:', error);
    setSyncStatus('Offline or bin unreachable — showing suggestions saved in this browser.', 'offline');
  }
}

async function pushRemoteSuggestions() {
  if (!SYNC_ENABLED) return;
  const list = getSuggestions();
  try {
    // npoint.io accepts PATCH to replace the whole bin; POST works as fallback.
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
    console.warn('Could not push suggestions to shared bin:', error);
  }
}

// ---------- rendering ----------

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
          <button class="btn-small btn-warning" onclick="restoreSuggestion(${index})">↩️ Back to pending</button>
          <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️ Delete</button>
        </div>`;
      } else {
        actions = `
        <div class="action-row">
          <input type="text" id="audio-${index}" placeholder="Paste GitHub RAW audio link here..." value="${escapeHtml(s.audioUrl || '')}">
          <button class="btn-small btn-success" onclick="publishSong(${index})">📤 Add to Library</button>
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
              ${s.suggestedBy ? 'Suggested by: ' + escapeHtml(s.suggestedBy) : 'Anonymous'}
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

// ---------- actions ----------

async function publishSong(index) {
  const suggestions = getSuggestions();
  const suggestion = suggestions[index];
  if (!suggestion) return;

  const audioUrlInput = document.getElementById(`audio-${index}`);
  const audioUrl = (audioUrlInput?.value || '').trim();

  if (!audioUrl) {
    alert('⚠️ Please paste the GitHub RAW audio link first!');
    return;
  }
  if (!isRawAudioUrl(audioUrl)) {
    alert('⚠️ Must be a raw.githubusercontent.com link!');
    return;
  }

  // Gentle duplicate guard against the existing library.
  try {
    const snap = await db
      .collection('songs')
      .where('title', '==', suggestion.title)
      .get();
    const clash = snap.docs.some(
      (doc) => normalize(doc.data().artist) === normalize(suggestion.artist)
    );
    if (clash && !confirm('This song already looks like it is in the library. Add it anyway?')) return;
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

    alert(`✅ "${suggestion.title}" by ${suggestion.artist} added to your library!`);
    loadSuggestions();
  } catch (error) {
    console.error('Error:', error);
    alert('❌ Error: ' + error.message);
  }
}

function rejectSong(index) {
  if (!confirm('Mark this suggestion as rejected?')) return;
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
  if (!confirm('Delete this suggestion permanently?')) return;
  const suggestions = getSuggestions();
  suggestions.splice(index, 1);
  saveSuggestions(suggestions);
  pushRemoteSuggestions();
  loadSuggestions();
}

// ---------- backup import / export ----------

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
      if (!Array.isArray(incoming)) throw new Error('Not a JSON array.');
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
      alert(`✅ Imported ${added} new suggestion(s).`);
    } catch (e) {
      alert('❌ Could not read that backup file: ' + e.message);
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
}

// ---------- auto refresh ----------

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
// HELPERS
// ============================================================

function generateId() {
  return Math.random().toString(36).substring(2, 15);
}

function isRawAudioUrl(url) {
  return String(url || '').includes('raw.githubusercontent.com');
}

function showMessage(element, text, type) {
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
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', () => {
  updateSuggestionCount();
});
