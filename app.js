// ============================================================
// MUSIKA ADMIN PANEL — app.js  (v8 — Song Lists tab added)
// Part 1: Add songs to the Firestore "songs" library.
// Part 2: Receive song suggestions from the public web form AND from the
//         Musika app's own "Suggest this song" sheet, via the shared
//         Firestore `suggestions` collection (live listener), review
//         them, and publish approved ones into the library.
// Part 3: Song Lists tab — live list of the Firestore `songs` collection,
//         title/artist search, inline edit (title/artist/duration/URL),
//         and one-tap delete of mistaken documents.
// ✅ Changes vs v7:
//   - New 🎵 Song Lists tab reading `db.collection('songs')` live.
//   - Search box filters by title or artist as you type.
//   - ✏️ Edit modal saves changes with .update(); 🗑️ Delete removes the doc.
// ✅ Changes vs v6 (kept):
//   - Rewritten link converter: accepts blob / raw / raw.githubusercontent
//     / media.githubusercontent (LFS) / github.io links, with or without
//     refs/heads/<branch>, query strings (?raw=true, ?token=...) or
//     #fragments; fixes spaces and special characters in filenames;
//     cleans up pasted text (quotes, <angle brackets>, [markdown](links));
//     rejects folder/repo-home links with a clear reason instead of
//     silently saving a broken link.
//   - Song length is auto-detected from the audio file itself (when the
//     browser can read it) and fills the Duration field automatically —
//     for both "Add Song" and "Publish" on a suggestion.
//   - Suggestions written/updated by this panel always use a real
//     Firestore server timestamp (serverTimestamp()), never a text date.
// ============================================================

// ------------------------------------------------------------
// Firebase — reads FIREBASE_CONFIG + SUGGESTION_SYNC from config.js
// ------------------------------------------------------------
// True only when a real Web API key (starts with AIza) was pasted in config.js.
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
    console.warn('⚠️ Firebase config not ready (config.js apiKey) — offline/local mode only.');
  }
} catch (error) {
  console.error('❌ Firebase init failed:', error);
}

const SUGGESTIONS_COLLECTION =
  (typeof SUGGESTION_SYNC !== 'undefined' && SUGGESTION_SYNC.collection) || 'suggestions';

// ------------------------------------------------------------
// 🔐 Google Authentication (v9)
// Only emails in ADMIN_EMAIL_LIST (config.js) can add / edit /
// delete songs or review suggestions. Reads stay public; every
// write action below calls requireAdmin() first.
// ------------------------------------------------------------
let auth = null;
let currentUser = null;

const ADMIN_EMAILS = (typeof ADMIN_EMAIL_LIST !== 'undefined' && Array.isArray(ADMIN_EMAIL_LIST))
  ? ADMIN_EMAIL_LIST.map((e) => String(e || '').trim().toLowerCase())
  : ['kemrickabecia25@gmail.com'];

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function currentIsAdmin() {
  return !!currentUser && ADMIN_EMAILS.includes(normalizeEmail(currentUser.email));
}

function requireAdmin() {
  if (currentIsAdmin()) return true;
  alert('🔒 Sign in with your admin Google account first (button at the top of the page).');
  const btn = document.getElementById('signInBtn');
  if (btn) btn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  return false;
}

/// Human-readable write failure: separates "not signed in / rules not
/// published" from plain network errors, and shows the exact email seen.
function authLabel() {
  const u = auth && auth.currentUser;
  return u && u.email
    ? ` (signed in as ${u.email})`
    : ' (NOT signed in — click 🔑 Sign in with Google)';
}

function writeErrorMessage(error) {
  const code = error && (error.code || error.status || error.name);
  if (code === 'permission-denied' || code === 'PERMISSION_DENIED' || code === 403) {
    return '🔒 Permission denied' + authLabel() +
      '. Fix: (1) publish the admin firestore.rules in Firebase Console → Firestore → Rules; ' +
      '(2) wait ~1 minute; (3) hard-refresh (Ctrl+F5); (4) sign out and sign in again.';
  }
  return '❌ Error: ' + (error && error.message ? error.message : error) + authLabel();
}

function signInAdmin() {
  if (!auth) {
    alert('⚠️ Firebase Auth did not load — check your internet connection and refresh the page.');
    return;
  }
  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  auth.signInWithPopup(provider)
    .then(async (cred) => {
      // Refresh the ID token so Firestore requests carry the latest claims.
      if (cred && cred.user) {
        try { await cred.user.getIdToken(true); } catch (e) { /* keep going */ }
      }
    })
    .catch((error) => {
      if (error && error.code === 'auth/popup-closed-by-user') return;
      console.warn('Sign-in failed:', error);
      alert('❌ Sign-in failed: ' + (error && error.message ? error.message : error)
        + '\n\nIf it says "unauthorized domain", add this site under Firebase Console → Authentication → Settings → Authorized domains.');
    });
}

function signOutAdmin() {
  if (!auth) return;
  auth.signOut().catch((error) => console.warn('Sign-out failed:', error));
}

function handleAuthState(user) {
  currentUser = user || null;
  const admin = currentIsAdmin();

  const titleEl = document.getElementById('authTitle');
  const metaEl = document.getElementById('authMeta');
  const signInBtn = document.getElementById('signInBtn');
  const signOutBtn = document.getElementById('signOutBtn');
  const submitBtn = document.getElementById('submitBtn');

  if (titleEl) {
    titleEl.textContent = admin
      ? '✅ Signed in as admin'
      : user
        ? '⛔ Not an admin account'
        : '🔐 Admin access';
  }
  if (metaEl) {
    metaEl.className = 'auth-meta' + (admin ? ' ok' : user ? ' bad' : '');
    metaEl.textContent = admin
      ? 'Signed in as ' + user.email + ' — you can add, edit, and delete songs.'
      : user
        ? user.email + ' is not on the admin list. Ask the owner to add it to ADMIN_EMAIL_LIST in config.js.'
        : 'Sign in with your admin Google account to add, edit, or delete songs. Visitors can still browse.';
  }
  if (signInBtn) signInBtn.style.display = admin || user ? 'none' : '';
  if (signOutBtn) signOutBtn.style.display = user ? '' : 'none';

  // Add Song tab: disable the submit button for non-admins.
  if (submitBtn) {
    submitBtn.disabled = !admin;
    submitBtn.textContent = admin
      ? '➕ Add Song to Library'
      : '🔒 Sign in as admin to add songs';
  }

  // Refresh read-only lists so action buttons show/hide with the role.
  renderSongs();
  renderSuggestions(getSuggestions());

  if (admin && db) {
    loadSongs();
    loadSuggestions();
  }
}

try {
  if (typeof firebase !== 'undefined' && firebase.auth && CONFIG_READY) {
    auth = firebase.auth();
    auth.onAuthStateChanged(handleAuthState);
  } else if (typeof firebase !== 'undefined' && !firebase.auth) {
    console.warn('⚠️ Firebase Auth SDK did not load (auth-compat script missing or blocked).');
  }
} catch (error) {
  console.warn('⚠️ Auth init skipped:', error);
}

// ============================================================
// 🔗 SMART LINK CONVERTER — accepts every GitHub link style
// ============================================================

const AUDIO_EXT = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'oga', 'opus', 'wma', 'weba', 'webm', 'mp4', 'm4b', 'aiff', 'aif', 'amr', '3gp'];
const NOT_AUDIO_EXT = ['md', 'markdown', 'html', 'htm', 'txt', 'json', 'js', 'css', 'zip', 'rar', '7z', 'pdf', 'yml', 'yaml', 'xml', 'dart', 'csv', 'gitignore', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp'];

/**
 * Pulls the link out of whatever was pasted. A link that starts at the very
 * beginning of the (trimmed) text is kept whole, spaces and all — a song
 * file name can legitimately contain spaces ("Die With A Smile.mp3"), and
 * convertGithubLink() percent-encodes them correctly afterwards. A link
 * found further into a longer sentence ("Here's the link: https://... —
 * thanks!") stops at the first space instead, since in that case the
 * words after it are prose, not part of the file path.
 */
function cleanLinkInput(input) {
  let text = String(input == null ? '' : input).trim();
  if (!text) return '';

  const md = text.match(/\]\((https?:\/\/[^)]+)\)/i); // [label](url)
  if (md) return md[1].trim();

  text = text.replace(/^[\s"'<>“”‘’]+|[\s"'<>“”‘’]+$/g, '');

  const schemeIndex = text.search(/https?:\/\//i);
  if (schemeIndex === 0) {
    return text;
  }
  if (schemeIndex > 0) {
    const found = text.slice(schemeIndex).match(/^https?:\/\/[^\s"'<>“”‘’]+/i);
    if (found) return found[0].replace(/[),.;]+$/, '');
  }

  if (/^(www\.)?github\.com\//i.test(text) ||
      /^raw\.githubusercontent\.com\//i.test(text) ||
      /^media\.githubusercontent\.com\//i.test(text)) {
    return 'https://' + text;
  }
  return text;
}

/** Decodes (if already encoded) then encodes each path piece exactly once. */
function encodeSegment(segment) {
  let decoded = segment;
  try { decoded = decodeURIComponent(segment); } catch (e) { /* keep as is */ }
  return encodeURIComponent(decoded).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

function pathSegments(pathname) {
  return pathname.split('/').filter((s) => s.length > 0);
}

function extensionOf(path) {
  const last = String(path).split('/').pop() || '';
  const dot = last.lastIndexOf('.');
  return dot > 0 ? last.slice(dot + 1).toLowerCase() : '';
}

function stripRefPrefix(parts, start) {
  // refs/heads/<branch> or refs/tags/<tag> -> <branch>
  if (parts[start] === 'refs' && (parts[start + 1] === 'heads' || parts[start + 1] === 'tags') && parts[start + 2]) {
    return { ref: parts[start + 2], next: start + 3 };
  }
  return { ref: parts[start], next: start + 1 };
}

function failConvert(reason) {
  return { ok: false, url: '', reason, warning: '' };
}

/**
 * convertGithubLink(input) -> { ok, url, reason, warning }
 * Accepts github.com blob/raw/blame links, raw.githubusercontent.com,
 * media.githubusercontent.com (Git LFS), github.io Pages links, and
 * github.com/.../releases/download/... links.
 */
function convertGithubLink(input) {
  const cleaned = cleanLinkInput(input);
  if (!cleaned) return failConvert('Paste a GitHub file link first.');

  let u;
  try { u = new URL(cleaned); } catch (e) {
    return failConvert('That does not look like a link. Copy it from your musika-audio-files repository on GitHub.');
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return failConvert('Only http(s) links can be used.');

  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const parts = pathSegments(u.pathname);
  let owner, repo, ref, pathParts, finalUrl;

  if (host === 'github.com') {
    if (parts.length < 2) return failConvert('That is a GitHub profile page. Open the song file in your repo and copy its link.');
    owner = parts[0]; repo = parts[1];
    const mode = parts[2];

    if (parts.length === 2 || !mode) {
      return failConvert('That is the repository home page. Open the song file inside the repo and copy that link.');
    }
    if (mode === 'tree') return failConvert('That link points to a folder. Click the song file itself, then copy its link.');
    if (mode === 'releases' && parts[3] === 'download' && parts.length >= 6) {
      pathParts = parts.slice(4);
      finalUrl = 'https://github.com/' + [owner, repo, 'releases', 'download'].concat(pathParts.map(encodeSegment)).join('/');
    } else if (mode === 'blob' || mode === 'raw' || mode === 'blame') {
      if (parts.length < 5) return failConvert('That link has no file name in it. Open the song file and copy its link.');
      const r = stripRefPrefix(parts, 3);
      ref = r.ref;
      pathParts = parts.slice(r.next);
      if (!ref || !pathParts.length) return failConvert('That link has no file name in it. Open the song file and copy its link.');
      finalUrl = 'https://raw.githubusercontent.com/' + [owner, repo, ref].map(encodeSegment).join('/') + '/' + pathParts.map(encodeSegment).join('/');
    } else {
      return failConvert('That GitHub link is not a file link. Open the song file in your repo and copy its link.');
    }
  } else if (host === 'raw.githubusercontent.com') {
    if (parts.length < 4) return failConvert('That raw link has no file name in it.');
    owner = parts[0]; repo = parts[1];
    const rr = stripRefPrefix(parts, 2);
    ref = rr.ref;
    pathParts = parts.slice(rr.next);
    if (!pathParts.length) return failConvert('That raw link has no file name in it.');
    finalUrl = 'https://raw.githubusercontent.com/' + [owner, repo, ref].map(encodeSegment).join('/') + '/' + pathParts.map(encodeSegment).join('/');
  } else if (host === 'media.githubusercontent.com') {
    // Git LFS files: /media/OWNER/REPO/REF/path
    if (parts.length < 5 || parts[0] !== 'media') return failConvert('That media link is incomplete.');
    pathParts = parts.slice(4);
    finalUrl = 'https://media.githubusercontent.com/media/' + parts.slice(1, 4).map(encodeSegment).join('/') + '/' + pathParts.map(encodeSegment).join('/');
  } else if (/\.github\.io$/.test(host)) {
    if (!parts.length) return failConvert('That GitHub Pages link has no file name in it.');
    pathParts = parts;
    finalUrl = 'https://' + host + '/' + parts.map(encodeSegment).join('/');
  } else {
    return failConvert('Only GitHub links work here (github.com or raw.githubusercontent.com). Upload the song to your musika-audio-files repo first.');
  }

  const ext = extensionOf(pathParts.join('/'));
  let warning = '';
  if (AUDIO_EXT.indexOf(ext) === -1) {
    if (NOT_AUDIO_EXT.indexOf(ext) !== -1) {
      return failConvert('That file (.' + ext + ') is not an audio file.');
    }
    warning = ext
      ? 'Unusual file type (.' + ext + ') — make sure this really is an audio file.'
      : 'This link has no file extension — make sure it is the song file, not a folder.';
  }

  return { ok: true, url: finalUrl, reason: '', warning };
}

/** Back-compat helper: returns the direct link, or the cleaned input when it cannot be converted. */
function convertToRawUrl(url) {
  const result = convertGithubLink(url);
  return result.ok ? result.url : cleanLinkInput(url);
}

function isValidAudioUrl(url) {
  return convertGithubLink(url).ok;
}

// ============================================================
// 🕒 DURATION AUTO-DETECT — reads the length straight from the audio file
// ============================================================

/** Resolves with whole seconds, or null if it can't be read within 8s. */
function probeAudioDuration(url) {
  return new Promise((resolve) => {
    let settled = false;
    const audio = new Audio();
    const finish = (value) => {
      if (settled) return;
      settled = true;
      audio.removeAttribute('src');
      try { audio.load(); } catch (e) { /* noop */ }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), 8000);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => {
      clearTimeout(timer);
      const seconds = Number.isFinite(audio.duration) ? Math.round(audio.duration) : null;
      finish(seconds && seconds > 0 ? seconds : null);
    });
    audio.addEventListener('error', () => {
      clearTimeout(timer);
      finish(null);
    });
    try {
      audio.src = url;
    } catch (e) {
      clearTimeout(timer);
      finish(null);
    }
  });
}

function formatSecs(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds || 0));
  const m = Math.floor(s / 60);
  const r = String(s % 60).padStart(2, '0');
  return `${m}:${r}`;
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
  const rawInput = urlEl.value.trim();

  if (!title || !artist || !rawInput) {
    showMessage(messageBox, '⚠️ Please fill in Title, Artist, and Audio URL!', 'error');
    return;
  }

  const converted = convertGithubLink(rawInput);
  if (!converted.ok) {
    showMessage(messageBox, '⚠️ ' + converted.reason, 'error');
    return;
  }
  const audioUrl = converted.url;

  if (!db) {
    showMessage(messageBox, CONFIG_READY
      ? '❌ Firestore did not start — check the console (F12) and your internet connection.'
      : '❌ Setup needed: paste the Web apiKey from Firebase Console → Project settings → General → Your apps (Web) into config.js.', 'error');
    return;
  }

  if (!requireAdmin()) return;

  try {
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Saving...';
    if (messageBox) messageBox.style.display = 'none';

    let totalSeconds = parseInt(durationInput ? durationInput.value : '0', 10) || 0;
    if (!totalSeconds) {
      submitBtn.textContent = '🎧 Detecting song length…';
      const detected = await probeAudioDuration(audioUrl);
      if (detected) totalSeconds = detected;
      submitBtn.textContent = '⏳ Saving...';
    }

    await saveSongToLibrary({ title, artist, duration: totalSeconds, audioUrl });

    const lengthNote = totalSeconds ? ` (${formatSecs(totalSeconds)})` : '';
    let msg = `✅ "${title}" by ${artist} added to library!${lengthNote}`;
    if (converted.warning) msg += ' ⚠️ ' + converted.warning;
    showMessage(messageBox, msg, 'success');
    resetSongForm();
  } catch (error) {
    console.error('❌ Error saving song:', error);
    showMessage(messageBox, writeErrorMessage(error), 'error');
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
  if (preview) { preview.textContent = ''; preview.style.display = 'none'; preview.className = ''; }
  setTimeout(() => {
    const msg = document.getElementById('songMsg');
    if (msg) msg.style.display = 'none';
  }, 5000);
}

function bindUrlPreview() {
  const input = document.getElementById('audioUrl');
  const preview = document.getElementById('convertedPreview');
  const durationInput = document.getElementById('duration');
  if (!input || !preview) return;

  let debounceTimer = null;
  let probeToken = 0;

  input.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const value = input.value;
    if (!value.trim()) {
      preview.textContent = '';
      preview.style.display = 'none';
      preview.className = '';
      return;
    }
    // Wait for a short pause so partial pastes/typing don't flash errors.
    debounceTimer = setTimeout(() => {
      const result = convertGithubLink(value);
      const myToken = ++probeToken;

      if (!result.ok) {
        preview.textContent = '⚠️ ' + result.reason;
        preview.className = 'preview-err';
        preview.style.display = 'block';
        return;
      }

      preview.textContent = '🔗 Will save as: ' + result.url + (result.warning ? ' — ⚠️ ' + result.warning : '');
      preview.className = result.warning ? 'preview-warn' : 'preview-ok';
      preview.style.display = 'block';

      if (durationInput && !durationInput.value.trim()) {
        probeAudioDuration(result.url).then((seconds) => {
          if (myToken !== probeToken || !seconds) return; // input changed meanwhile, or couldn't read it
          if (durationInput.value.trim()) return; // user typed one while we were probing
          durationInput.value = seconds;
          durationInput.placeholder = `Auto-detected: ${formatSecs(seconds)}`;
          preview.textContent += ` — detected length ${formatSecs(seconds)}`;
        });
      }
    }, 400);
  });
}

// ============================================================
// 2. SUGGESTIONS
//    Primary source: Firestore `suggestions` collection (live listener).
//    Written by: the public suggest.html form AND the Musika app's own
//    "Suggest this song" sheet (same collection, same field names).
//    Offline fallback: localStorage 'songSuggestions' + 'musika_pending'
//    (shared when the form and admin panel are open in the same browser).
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
  const open = list.filter((s) => s.status !== 'done').length;
  const countEl = document.getElementById('suggestionCount');
  if (countEl) {
    countEl.textContent = open ? String(open) : '';
    countEl.style.display = open ? 'inline-block' : 'none';
  }
}

// ---------- dedupe ----------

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

// ---------- Firestore live sync ----------

function startSuggestionListener() {
  if (!db) {
    setSyncStatus(CONFIG_READY
      ? '⚠️ Firestore unavailable — showing suggestions saved in this browser.'
      : '⚠️ Setup: paste the Web apiKey into config.js, then publish firestore.rules.', 'offline');
    return;
  }
  if (suggestionUnsub) return;
  setSyncStatus('Listening for new suggestions…', '');
  try {
    suggestionUnsub = db.collection(SUGGESTIONS_COLLECTION).onSnapshot(
      (snap) => {
        latestRemoteDocs = snap.docs.map((d) => ({ id: d.id, ...normalizeRemoteDoc(d.data()) }));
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
    setSyncStatus('⚠️ Firestore unavailable — showing suggestions saved in this browser.', 'offline');
  }
}

/** Firestore Timestamp -> ISO string, so the rest of the panel can treat every date the same way. */
function normalizeRemoteDoc(data) {
  const copy = { ...data };
  if (copy.suggestedAt && typeof copy.suggestedAt.toDate === 'function') {
    copy.suggestedAt = copy.suggestedAt.toDate().toISOString();
  }
  if (copy.publishedAt && typeof copy.publishedAt.toDate === 'function') {
    copy.publishedAt = copy.publishedAt.toDate().toISOString();
  }
  return copy;
}

function stopSuggestionListener() {
  if (suggestionUnsub) {
    try { suggestionUnsub(); } catch (e) { /* noop */ }
    suggestionUnsub = null;
  }
}

/// Merge remote Firestore documents over the local list by title+artist key.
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
  if (!currentIsAdmin()) return;
  try {
    await db.collection(SUGGESTIONS_COLLECTION).doc(suggestion.id).update(patch);
  } catch (error) {
    console.warn('Could not update suggestion status in Firestore:', error);
  }
}

async function deleteRemoteSuggestion(suggestion) {
  if (!db || !suggestion || !suggestion.id) return;
  if (!currentIsAdmin()) return;
  try {
    await db.collection(SUGGESTIONS_COLLECTION).doc(suggestion.id).delete();
  } catch (error) {
    console.warn('Could not delete suggestion from Firestore:', error);
  }
}

// ---------- render / load ----------

function loadSuggestions() {
  renderSuggestions(getSuggestions());
  startSuggestionListener();
}

function refreshSuggestions() {
  const btn = document.getElementById('refreshBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⟳ Syncing…'; }

  renderSuggestions(getSuggestions());
  startSuggestionListener();

  const finish = () => {
    if (btn) { btn.disabled = false; btn.textContent = '⟳ Refresh'; }
  };

  if (db) {
    db.collection(SUGGESTIONS_COLLECTION).get()
      .then((snap) => {
        latestRemoteDocs = snap.docs.map((d) => ({ id: d.id, ...normalizeRemoteDoc(d.data()) }));
        mergeRemoteDocs(latestRemoteDocs);
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        setSyncStatus(`🟢 Live — synced at ${time}`, 'online');
      })
      .catch((error) => {
        console.warn('Manual refresh failed:', error);
        setSyncStatus(permissionHint(error), 'offline');
      })
      .finally(finish);
  } else {
    setSyncStatus('⚠️ Firestore unavailable — showing suggestions saved in this browser.', 'offline');
    finish();
  }
}

function renderSuggestions(suggestions) {
  const list = document.getElementById('suggestionList');
  if (!list) return;

  if (!suggestions || !suggestions.length) {
    list.innerHTML =
      '<div class="empty-state">📭 No suggestions yet. When someone suggests a song — from the app or the web form — it\'ll appear here!</div>';
    return;
  }

  const admin = currentIsAdmin();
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
        actions = admin
          ? `<div class="action-row">
          <button class="btn-small btn-warning" onclick="restoreSuggestion(${index})">↩️ Restore</button>
          <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️ Delete</button>
        </div>`
          : '<div class="helper">🔒 Sign in as admin to manage this suggestion.</div>';
      } else if (admin) {
        actions = `<div class="action-row">
          <input type="text" id="audio-${index}" placeholder="Paste ANY GitHub file link — auto-converts!" value="${escapeHtml(s.audioUrl || '')}">
          <button class="btn-small btn-success" onclick="publishSong(${index})">📤 Publish</button>
          <button class="btn-small btn-warning" onclick="rejectSong(${index})">✖ Reject</button>
          <button class="btn-small btn-danger" onclick="deleteSuggestion(${index})">🗑️</button>
        </div>
        <div class="helper" id="publish-hint-${index}"></div>`;
      } else {
        actions = '<div class="helper">🔒 Sign in as admin to review this suggestion.</div>';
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
    })
    .join('');
}

// ---------- actions ----------

async function publishSong(index) {
  const suggestions = getSuggestions();
  const suggestion = suggestions[index];
  if (!suggestion) return;
  if (!requireAdmin()) return;

  const audioUrlInput = document.getElementById(`audio-${index}`);
  const hint = document.getElementById(`publish-hint-${index}`);
  const rawInput = (audioUrlInput ? audioUrlInput.value : '').trim();

  if (!rawInput) {
    alert('⚠️ Paste a GitHub file link first (any GitHub link works — it auto-converts).');
    return;
  }

  const converted = convertGithubLink(rawInput);
  if (!converted.ok) {
    alert('⚠️ ' + converted.reason);
    return;
  }
  const audioUrl = converted.url;

  try {
    if (db) {
      const snap = await db
        .collection('songs')
        .where('title', '==', suggestion.title)
        .get();
      const clash = snap.docs.some((doc) => normalize(doc.data().artist) === normalize(suggestion.artist));
      if (clash && !confirm('This song already looks like it is in the library. Add it anyway?')) return;
    }
  } catch (e) {
    console.warn('Duplicate check skipped:', e);
  }

  let publishBtn = null;
  if (audioUrlInput) {
    publishBtn = audioUrlInput.parentElement.querySelector('.btn-success');
  }

  try {
    if (hint) hint.textContent = '🎧 Detecting song length…';
    if (publishBtn) publishBtn.disabled = true;
    const duration = (await probeAudioDuration(audioUrl)) || 0;

    await saveSongToLibrary({ title: suggestion.title, artist: suggestion.artist, duration, audioUrl });

    suggestions[index].status = 'done';
    suggestions[index].audioUrl = audioUrl;
    suggestions[index].publishedAt = new Date().toISOString();
    saveSuggestions(suggestions);
    await patchRemoteSuggestion(suggestions[index], {
      status: 'done',
      audioUrl,
      publishedAt: firebase.firestore.FieldValue.serverTimestamp(),
    });

    const lengthNote = duration ? ` (${formatSecs(duration)})` : '';
    let msg = `✅ "${suggestion.title}" by ${suggestion.artist} added to your library!${lengthNote}`;
    if (converted.warning) msg += '\n⚠️ ' + converted.warning;
    alert(msg);
    loadSuggestions();
  } catch (error) {
    console.error('Publish error:', error);
    alert(writeErrorMessage(error));
    if (hint) hint.textContent = '';
    if (publishBtn) publishBtn.disabled = false;
  }
}

function rejectSong(index) {
  if (!requireAdmin()) return;
  if (!confirm('Mark this suggestion as rejected?')) return;
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  suggestions[index].status = 'rejected';
  saveSuggestions(suggestions);
  patchRemoteSuggestion(suggestions[index], { status: 'rejected' });
  loadSuggestions();
}

function restoreSuggestion(index) {
  if (!requireAdmin()) return;
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  suggestions[index].status = 'pending';
  saveSuggestions(suggestions);
  patchRemoteSuggestion(suggestions[index], { status: 'pending' });
  loadSuggestions();
}

function deleteSuggestion(index) {
  if (!requireAdmin()) return;
  if (!confirm('Delete this suggestion permanently?')) return;
  const suggestions = getSuggestions();
  if (!suggestions[index]) return;
  const [removed] = suggestions.splice(index, 1);
  saveSuggestions(suggestions);
  deleteRemoteSuggestion(removed);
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
          // Push brand-new items to Firestore so they sync across devices.
          if (db && !item.id) {
            try {
              await db.collection(SUGGESTIONS_COLLECTION).add({
                title: doc.title,
                artist: doc.artist,
                suggestedBy: doc.suggestedBy || 'Anonymous',
                status: 'pending',
                suggestedAt: firebase.firestore.FieldValue.serverTimestamp(),
              });
            } catch (e) {
              console.warn('Imported item could not be pushed to Firestore:', e);
            }
          }
        }
      }
      saveSuggestions(local);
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
// 3. SONG LIBRARY — "Song Lists" tab (v8)
//    Lists every document in the Firestore `songs` collection,
//    filters by title / artist, and supports inline Edit + Delete.
// ============================================================

let songUnsub = null;
let latestSongs = [];
let songSearchQuery = '';
let editingSongId = null;

function setSongStatus(text, kind) {
  const el = document.getElementById('songSyncStatus');
  if (!el) return;
  el.textContent = text;
  el.className = 'sync-status' + (kind ? ' ' + kind : '');
}

function normalizeSongDoc(doc) {
  const data = Object.assign({}, doc.data() || {});
  if (data.addedAt && typeof data.addedAt.toDate === 'function') {
    data.addedAt = data.addedAt.toDate().toISOString();
  }
  return Object.assign({ id: doc.id }, data);
}

function startSongListener() {
  if (!db) {
    setSongStatus(
      CONFIG_READY
        ? '⚠️ Firestore unavailable — check the console (F12) and your connection.'
        : '⚠️ Setup: paste the Web apiKey into config.js, then publish firestore.rules.',
      'offline'
    );
    return;
  }
  if (songUnsub) return;
  setSongStatus('Listening to the library…', '');
  try {
    songUnsub = db.collection('songs').onSnapshot(
      (snap) => {
        latestSongs = snap.docs.map(normalizeSongDoc);
        renderSongs();
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        setSongStatus(`🟢 Live — ${latestSongs.length} song(s) · synced ${time}`, 'online');
      },
      (error) => {
        console.warn('Songs listener error:', error);
        setSongStatus(permissionHint(error), 'offline');
      }
    );
  } catch (error) {
    console.warn('Could not start songs listener:', error);
    setSongStatus('⚠️ Firestore unavailable.', 'offline');
  }
}

function stopSongListener() {
  if (songUnsub) {
    try { songUnsub(); } catch (e) { /* noop */ }
    songUnsub = null;
  }
}

function loadSongs() {
  renderSongs();
  startSongListener();
}

function refreshSongs() {
  const btn = document.getElementById('refreshSongsBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⟳ Syncing…'; }
  if (db) {
    db.collection('songs').get()
      .then((snap) => {
        latestSongs = snap.docs.map(normalizeSongDoc);
        renderSongs();
        const time = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        setSongStatus(`🟢 Live — ${latestSongs.length} song(s) · synced ${time}`, 'online');
      })
      .catch((error) => {
        console.warn('Manual songs refresh failed:', error);
        setSongStatus(permissionHint(error), 'offline');
      })
      .finally(() => {
        if (btn) { btn.disabled = false; btn.textContent = '⟳ Refresh'; }
      });
  } else {
    setSongStatus('⚠️ Firestore unavailable.', 'offline');
    if (btn) { btn.disabled = false; btn.textContent = '⟳ Refresh'; }
  }
}

function matchesSong(s) {
  const q = songSearchQuery.trim().toLowerCase();
  if (!q) return true;
  return String(s.title || '').toLowerCase().includes(q) ||
         String(s.artist || '').toLowerCase().includes(q);
}

function updateSongCount(total) {
  const badge = document.getElementById('songCount');
  if (!badge) return;
  badge.textContent = total ? String(total) : '';
  badge.style.display = total ? 'inline-block' : 'none';
}

function renderSongs() {
  const list = document.getElementById('songList');
  if (!list) return;

  updateSongCount(latestSongs.length);

  if (!latestSongs.length) {
    list.innerHTML =
      '<div class="empty-state">🎵 No songs in the library yet. Use the Add Song tab or publish a suggestion.</div>';
    return;
  }

  const rows = latestSongs.filter(matchesSong);
  if (!rows.length) {
    list.innerHTML =
      `<div class="empty-state">🔎 No songs match “${escapeHtml(songSearchQuery.trim())}”.</div>`;
    return;
  }

  const admin = currentIsAdmin();
  list.innerHTML = rows.map((s) => {
    const seconds = Number(s.duration) || 0;
    const dur = seconds > 0 ? formatSecs(seconds) : '--:--';
    const safeId = String(s.id).replace(/\\/g, '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
    const link = s.audioUrl
      ? `<a class="song-link" href="${escapeHtml(s.audioUrl)}" target="_blank" rel="noopener">${escapeHtml(s.audioUrl)}</a>`
      : '<div class="song-meta">No audio link yet.</div>';
    const actions = admin
      ? `<div class="action-row" style="margin-top:0;">
          <button class="btn-small btn-warning" onclick="openSongEdit('${safeId}')">✏️ Edit</button>
          <button class="btn-small btn-danger" onclick="deleteSong('${safeId}')">🗑️ Delete</button>
        </div>`
      : '';
    return `<div class="song-row">
      <div class="song-row-top">
        <div style="min-width:0; flex:1;">
          <div class="song-title">🎵 ${escapeHtml(s.title || '(untitled)')}</div>
          <div class="song-meta">by ${escapeHtml(s.artist || 'Unknown')} · ${dur}</div>
          ${link}
        </div>
        ${actions}
      </div>
    </div>`;
  }).join('');
}

// ---------- Edit a song ----------

function openSongEdit(id) {
  if (!requireAdmin()) return;
  const s = latestSongs.find((x) => String(x.id) === String(id));
  if (!s) return;
  editingSongId = id;
  document.getElementById('editTitle').value = s.title || '';
  document.getElementById('editArtist').value = s.artist || '';
  document.getElementById('editDuration').value =
    s.duration != null && s.duration !== '' ? String(s.duration) : '';
  document.getElementById('editAudioUrl').value = s.audioUrl || '';
  const msg = document.getElementById('editMsg');
  if (msg) { msg.textContent = ''; msg.className = 'message'; msg.style.display = 'none'; }
  document.getElementById('songModal').classList.add('open');
}

function closeSongEdit() {
  const modal = document.getElementById('songModal');
  if (modal) modal.classList.remove('open');
  editingSongId = null;
}

async function saveSongEdit() {
  if (!editingSongId) return;
  if (!requireAdmin()) return;
  const title = document.getElementById('editTitle').value.trim();
  const artist = document.getElementById('editArtist').value.trim();
  const rawUrl = document.getElementById('editAudioUrl').value.trim();
  const duration = parseInt(document.getElementById('editDuration').value, 10) || 0;
  const msg = document.getElementById('editMsg');
  const btn = document.getElementById('saveEditBtn');

  if (!title || !artist || !rawUrl) {
    showMessage(msg, '⚠️ Title, artist and audio URL are required.', 'error');
    return;
  }

  const converted = convertGithubLink(rawUrl);
  if (!converted.ok) {
    showMessage(msg, '⚠️ ' + converted.reason, 'error');
    return;
  }

  if (!db) {
    showMessage(msg, '❌ Firestore unavailable — check config.js and your connection.', 'error');
    return;
  }

  if (btn) { btn.disabled = true; btn.textContent = '⏳ Saving…'; }
  try {
    await db.collection('songs').doc(editingSongId).update({
      title,
      artist,
      duration,
      audioUrl: converted.url,
    });
    closeSongEdit();
    alert('✅ "' + title + '" updated in the library.');
    refreshSongs();
  } catch (error) {
    console.error('Song update failed:', error);
    showMessage(msg, writeErrorMessage(error), 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '💾 Save changes'; }
  }
}

// ---------- Delete a song ----------

async function deleteSong(id) {
  if (!requireAdmin()) return;
  const s = latestSongs.find((x) => String(x.id) === String(id));
  const label = s
    ? `"${s.title || 'Untitled'}" by ${s.artist || 'Unknown'}`
    : 'this song';
  if (!confirm(
    'Delete ' + label + ' from the library?\n\n' +
    'This removes the document from Firestore permanently (the audio file in your repo stays untouched).'
  )) return;

  if (!db) {
    alert('❌ Firestore unavailable — check config.js and your connection.');
    return;
  }
  try {
    await db.collection('songs').doc(id).delete();
    latestSongs = latestSongs.filter((x) => String(x.id) !== String(id));
    renderSongs();
    alert('🗑️ Deleted from the library.');
  } catch (error) {
    console.error('Song delete failed:', error);
    alert(writeErrorMessage(error));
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

/// Turns a Firestore failure into an actionable status message.
function permissionHint(error) {
  const code = error && (error.code || error.status || error.name);
  if (code === 'permission-denied' || code === 'PERMISSION_DENIED' || code === 403) {
    return '⚠️ Firestore permission denied — publish firestore.rules in Firebase Console → Firestore Database → Rules → Publish.';
  }
  return '⚠️ Firestore unavailable — check your connection and the Web apiKey in config.js.';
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
  bindUrlPreview();

  // Song Lists tab: live search filter + click backdrop to close the editor.
  const searchInput = document.getElementById('songSearch');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      songSearchQuery = e.target.value || '';
      renderSongs();
    });
  }
  const modal = document.getElementById('songModal');
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeSongEdit();
    });
  }

  if (document.getElementById('suggestions')?.classList.contains('active')) {
    loadSuggestions();
    startAutoRefresh();
  }
});

// Exposed for the Node test harness only (no effect in the browser).
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { convertGithubLink, convertToRawUrl, isValidAudioUrl, cleanLinkInput };
}
