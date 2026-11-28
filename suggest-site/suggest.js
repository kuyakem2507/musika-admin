// ============================================================
// MUSIKA — Public "Suggest a Song" form logic (suggest.js)
// Lives next to suggest.html. Host both files on GitHub Pages.
//
// Where a suggestion is saved:
//   1. 'musika_pending'  — offline backup in this browser (always saved).
//   2. 'songSuggestions'  — admin panel bridge when BOTH pages are hosted
//                           on the same origin (e.g. same GitHub Pages repo).
//   3. Shared npoint.io bin (optional, SYNC_MODE = 'npoint') — a free JSON
//      list so a suggestion submitted on any phone shows up on any device
//      where you open the admin panel. This replaces the old plan that used
//      a raw.githubusercontent.com JSON file, because raw GitHub links are
//      read-only and cannot receive submitted data.
// ============================================================

// ── CONFIG ──────────────────────────────────────────────────
// SYNC_MODE: 'npoint' (recommended, cross-device) or 'local' (this browser only).
const SYNC_MODE = 'local';

// Only used when SYNC_MODE = 'npoint'.
// Create a free bin at https://npoint.io (New bin → content "[]" → Save),
// then paste its full URL here. It looks like:
// https://api.npoint.io/1a2b3c4d5e6f
// IMPORTANT: paste the same URL into musika-admin/config.js → npointBinUrl.
const NPOINT_BIN_URL = '';
// ── END CONFIG ───────────────────────────────────────────────

const MAX_ITEMS = 300;

const formCard = document.getElementById('formCard');
const successCard = document.getElementById('successCard');
const messageBox = document.getElementById('message');
const submitBtn = document.getElementById('submitBtn');
const form = document.getElementById('suggestForm');

// Prefill from ?title=...&artist=... (the Flutter app sends the searched song).
window.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(location.search);
  const title = params.get('title') || '';
  const artist = params.get('artist') || '';
  if (title) document.getElementById('songTitle').value = title;
  if (artist) document.getElementById('artistName').value = artist;
  document.getElementById('songTitle').focus();
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  submitSuggestion();
});

document.getElementById('againBtn').addEventListener('click', () => {
  form.reset();
  messageBox.style.display = 'none';
  successCard.style.display = 'none';
  formCard.style.display = 'block';
});

async function submitSuggestion() {
  const songTitle = document.getElementById('songTitle').value.trim();
  const artistName = document.getElementById('artistName').value.trim();
  const suggestedBy = document.getElementById('suggestedBy').value.trim() || 'Anonymous';

  if (!songTitle || !artistName) {
    showMessage('⚠️ Please fill in both the Song Title and Artist Name!', 'error');
    return;
  }
  if (songTitle.length > 100 || artistName.length > 100) {
    showMessage('⚠️ Keep the title and artist under 100 characters each.', 'error');
    return;
  }

  const suggestion = {
    id: suggestionKey(songTitle, artistName),
    title: songTitle,
    artist: artistName,
    suggestedBy,
    suggestedAt: new Date().toISOString(),
    status: 'pending',
  };

  submitBtn.disabled = true;
  submitBtn.textContent = '⏳ Sending...';
  messageBox.style.display = 'none';

  try {
    // Duplicate check against anything already queued locally.
    if (alreadyQueued(suggestion)) {
      showMessage("✅ Nice try! This song has already been suggested and is waiting for review.", 'info');
      return;
    }

    // 1) Offline backup in this browser.
    saveToLocalBackup(suggestion);

    // 2) Same-origin admin panel bridge (works when admin index.html lives
    //    on the same GitHub Pages site as this form).
    bridgeToAdminPanel(suggestion);

    // 3) Optional cross-device shared list.
    if (SYNC_MODE === 'npoint' && NPOINT_BIN_URL) {
      await pushToSharedBin(suggestion);
    }

    // Show success screen.
    formCard.style.display = 'none';
    successCard.style.display = 'block';
  } catch (error) {
    console.error('Error:', error);
    showMessage('❌ Something went wrong. Please try again in a moment!', 'error');
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = '✨ Submit Suggestion';
  }
}

// ── Storage helpers ─────────────────────────────────────────

function saveToLocalBackup(suggestion) {
  const local = JSON.parse(localStorage.getItem('musika_pending') || '[]');
  local.unshift(suggestion);
  localStorage.setItem('musika_pending', JSON.stringify(local.slice(0, MAX_ITEMS)));
}

function bridgeToAdminPanel(suggestion) {
  try {
    const adminList = JSON.parse(localStorage.getItem('songSuggestions') || '[]');
    if (!adminList.some((s) => suggestionKey(s.title, s.artist) === suggestion.id)) {
      adminList.unshift(suggestion);
      localStorage.setItem('songSuggestions', JSON.stringify(adminList.slice(0, MAX_ITEMS)));
    }
  } catch (e) {
    console.warn('Admin bridge skipped:', e);
  }
}

function alreadyQueued(suggestion) {
  const keys = (list) =>
    JSON.parse(localStorage.getItem(list) || '[]')
      .map((s) => suggestionKey(s.title, s.artist));
  return keys('musika_pending').includes(suggestion.id) ||
         keys('songSuggestions').includes(suggestion.id);
}

// ── Shared npoint.io bin ─────────────────────────────────────

async function pushToSharedBin(suggestion) {
  let existing = [];
  try {
    const res = await fetch(NPOINT_BIN_URL);
    if (res.ok) existing = await res.json();
    if (!Array.isArray(existing)) existing = [];
  } catch (e) {
    console.warn('Could not read shared bin; saving locally for now.', e);
    return;
  }

  // Reject duplicates against the shared list too.
  if (existing.some((s) => suggestionKey(s.title, s.artist) === suggestion.id)) {
    showMessage('✅ This song was already suggested — thanks anyway!', 'info');
    return;
  }

  existing.unshift(suggestion);

  try {
    const body = JSON.stringify(existing.slice(0, MAX_ITEMS));
    let res = await fetch(NPOINT_BIN_URL, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body,
    });
    if (!res.ok) {
      res = await fetch(NPOINT_BIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
  } catch (e) {
    console.warn('Shared bin update failed; local backup kept.', e);
  }
}

// ── UI helpers ───────────────────────────────────────────────

function showMessage(text, type) {
  messageBox.textContent = text;
  messageBox.className = `message ${type}`;
  messageBox.style.display = 'block';
}

/// Same normalization as the admin panel: lowercase, letters/digits only.
function suggestionKey(title, artist) {
  const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  return norm(title) + '__' + norm(artist);
}
