// ============================================================
// MUSIKA — Public "Suggest a Song" form logic (suggest.js)
// Lives next to suggest.html. Host both files on GitHub Pages.
//
// Where a suggestion is saved:
//   1. Firestore `suggestions` collection (primary, cross-device).
//      The web admin panel listens to this collection live, so a
//      suggestion submitted on a phone appears on the admin's screen
//      within seconds. Requires the `suggestions` block in
//      musika_app/firestore.rules to be published.
//   2. `musika_pending` — offline backup in this browser (always saved).
//   3. `songSuggestions` — admin panel bridge when BOTH pages are open
//      in the same browser on the same origin (offline fallback).
// ============================================================

// ── Firebase init (config comes from ../config.js) ─────────
let formDb = null;
try {
  if (typeof firebase !== 'undefined' &&
      typeof FIREBASE_CONFIG !== 'undefined' &&
      FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey) {
    const app = (firebase.apps && firebase.apps.length)
      ? firebase.apps[0]
      : firebase.initializeApp(FIREBASE_CONFIG);
    formDb = app.firestore();
  } else {
    console.warn('Firebase config missing (../config.js) — suggestions will only be saved locally.');
  }
} catch (error) {
  console.warn('Firestore init failed; suggestion will be saved locally only.', error);
}

const SUGGESTIONS_COLLECTION =
  (typeof SUGGESTION_SYNC !== 'undefined' && SUGGESTION_SYNC.collection) || 'suggestions';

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

    // 3) Primary: shared Firestore collection (cross-device, live in admin).
    const pushed = await pushToFirestore(suggestion);
    if (pushed === 'duplicate') {
      showMessage('✅ This song was already suggested — thanks anyway!', 'info');
      return;
    }
    if (pushed === 'failed') {
      // Kept in the local backups above; the admin can still see it if the
      // form and admin share this browser. Nothing else to do here.
      console.warn('Firestore write failed; suggestion kept in local backups.');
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

// ── Firestore (shared, cross-device) ───────────────────────

/// Returns 'saved' | 'duplicate' | 'failed' | 'disabled'.
async function pushToFirestore(suggestion) {
  if (!formDb) return 'disabled';
  try {
    // Duplicate check against the shared list (title + normalized artist).
    const snap = await formDb
      .collection(SUGGESTIONS_COLLECTION)
      .where('title', '==', suggestion.title)
      .get();
    const duplicate = snap.docs.some(
      (doc) => normalizeText(doc.data().artist) === normalizeText(suggestion.artist)
    );
    if (duplicate) return 'duplicate';

    await formDb.collection(SUGGESTIONS_COLLECTION).add({
      title: suggestion.title,
      artist: suggestion.artist,
      suggestedBy: suggestion.suggestedBy,
      status: 'pending',
      // A real server timestamp (not the local ISO string) so the admin
      // panel and the Musika app sort suggestions consistently regardless
      // of where each one came from.
      suggestedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    return 'saved';
  } catch (error) {
    console.warn('Could not write suggestion to Firestore:', error);
    return 'failed';
  }
}

// ── Local storage helpers (offline fallback) ───────────────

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

// ── UI helpers ───────────────────────────────────────────────

function showMessage(text, type) {
  messageBox.textContent = text;
  messageBox.className = `message ${type}`;
  messageBox.style.display = 'block';
}

function normalizeText(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/// Same normalization as the admin panel: lowercase, letters/digits only.
function suggestionKey(title, artist) {
  return normalizeText(title) + '__' + normalizeText(artist);
}
