import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword,
  signInWithPopup, signOut, GoogleAuthProvider,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, collection, doc, getDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, serverTimestamp,
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { SUGGESTIONS_CSV_URL } from "./suggestions-config.js";

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = (id) => document.getElementById(id);

/* ---------- small helpers ---------- */

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "className") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

let toastTimer;
function toast(message, type = "ok") {
  const box = $("toast");
  box.textContent = message;
  box.className = `toast ${type === "error" ? "error" : ""}`;
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.hidden = true), 4000);
}

function setStatus(node, text, type = "") {
  node.textContent = text;
  node.className = `status ${type}`;
  node.hidden = !text;
}

/** 3:20 -> 200, "200" -> 200, "" -> 0, bad text -> NaN */
function parseDuration(text) {
  const t = text.trim();
  if (!t) return 0;
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  const parts = t.split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return NaN;
  return parts.reduce((total, p) => total * 60 + parseInt(p, 10), 0);
}

function formatDuration(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Fixes GitHub "blob" links and Google Drive share links. */
function normalizeAudioUrl(url) {
  const u = url.trim();
  let m = u.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (m) return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3].split("?")[0]}`;
  m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/) ||
      u.match(/drive\.google\.com\/(?:open|uc)\?(?:[^#]*&)?id=([\w-]+)/);
  if (m) return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  return u;
}

/** Same title + artist always gives the same key, whatever the spacing or case. */
function songKey(title, artist) {
  const clean = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "").slice(0, 60);
  return `${clean(title)}__${clean(artist)}`;
}

/* ---------- sign in / views ---------- */

const loginError = $("loginError");
let unsubscribeSongs = null;

function showView(name) {
  $("loginView").hidden = name !== "login";
  $("notAdminView").hidden = name !== "notAdmin";
  $("appView").hidden = name !== "app";
}

function authMessage(code) {
  switch (code) {
    case "auth/invalid-email": return "That email address looks wrong.";
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found": return "Wrong email or password.";
    case "auth/too-many-requests": return "Too many attempts. Wait a moment and try again.";
    case "auth/network-request-failed": return "No internet connection.";
    case "auth/operation-not-allowed": return "This sign-in method is not turned on in Firebase yet.";
    case "auth/unauthorized-domain":
      return "This site address is not allowed. Firebase Console → Authentication → Settings → Authorized domains, then add it.";
    case "auth/account-exists-with-different-credential":
      return "That email already uses a different sign-in method. Use the other button.";
    case "auth/api-key-not-valid":
    case "auth/api-key-not-valid.-please-pass-a-valid-api-key":
      return "Invalid Firebase web API key. Firebase Console → Project settings → General → Your apps → Web app → SDK configuration → copy apiKey into firebase-config.js, then hard-refresh (Ctrl+F5).";
    default: return `Could not sign in (${code}).`;
  }
}

/** Warn on screen if the web config was not pasted correctly. */
function checkFirebaseConfig() {
  const key = firebaseConfig.apiKey || "";
  if (!key.startsWith("AIza") || key.length < 35) {
    setStatus(
      loginError,
      "Setup needed: copy the Web app apiKey from Firebase Console → Project settings → General → Your apps (Web) into firebase-config.js.",
      "error",
    );
  }
}
checkFirebaseConfig();

$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  setStatus(loginError, "");
  $("loginBtn").disabled = true;
  try {
    await signInWithEmailAndPassword(auth, $("email").value.trim(), $("password").value);
  } catch (error) {
    setStatus(loginError, authMessage(error.code), "error");
  } finally {
    $("loginBtn").disabled = false;
  }
});

$("googleBtn").addEventListener("click", async () => {
  setStatus(loginError, "");
  $("googleBtn").disabled = true;
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, provider);
  } catch (error) {
    // User closed the popup: no error message needed.
    if (error.code === "auth/popup-closed-by-user" ||
        error.code === "auth/cancelled-popup-request") return;
    setStatus(loginError, authMessage(error.code), "error");
  } finally {
    $("googleBtn").disabled = false;
  }
});

$("signOutBtn").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (unsubscribeSongs) { unsubscribeSongs(); unsubscribeSongs = null; }
  $("userBox").hidden = !user;
  if (!user) { showView("login"); return; }

  $("userEmail").textContent = user.email || user.displayName || "Signed in";
  let isAdmin = false;
  try {
    isAdmin = (await getDoc(doc(db, "admins", user.uid))).exists();
  } catch (error) {
    console.warn("Admin check failed", error);
  }
  if (!isAdmin) {
    $("uidText").textContent = user.uid;
    showView("notAdmin");
    return;
  }

  showView("app");
  startSongsListener();
  loadSuggestions();
});

/* ---------- tabs ---------- */

function openTab(name) {
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  for (const panel of ["add", "library", "suggestions"]) $(`tab-${panel}`).hidden = panel !== name;
}
document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => openTab(t.dataset.tab)));

/* ---------- audio check ---------- */

const preview = $("preview");
const audioStatus = $("audioStatus");

function checkAudio() {
  const url = normalizeAudioUrl($("audioUrl").value);
  if (!/^https:\/\//i.test(url)) {
    setStatus(audioStatus, "Enter a link that starts with https://", "warn");
    return;
  }
  $("audioUrl").value = url;
  preview.hidden = false;
  setStatus(audioStatus, "Checking the link…");
  preview.src = url;
  preview.load();
}

preview.addEventListener("loadedmetadata", () => {
  const seconds = Math.round(preview.duration);
  const known = Number.isFinite(seconds) && seconds > 0;
  setStatus(audioStatus, `✅ The link works${known ? ` (${formatDuration(seconds)})` : ""}`, "ok");
  if (known && !$("duration").value.trim()) $("duration").value = formatDuration(seconds);
});
preview.addEventListener("error", () => {
  setStatus(audioStatus, "❌ This link does not play. Use the direct link to the audio file.", "error");
});
$("checkBtn").addEventListener("click", checkAudio);

function resetSongForm() {
  $("songForm").reset();
  preview.pause();
  preview.removeAttribute("src");
  preview.hidden = true;
  setStatus(audioStatus, "");
}

/* ---------- add a song ---------- */

let songs = [];

$("songForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const title = $("title").value.trim();
  const artist = $("artist").value.trim();
  const audioUrl = normalizeAudioUrl($("audioUrl").value);
  const duration = parseDuration($("duration").value);

  if (!title || !artist || !audioUrl) return toast("Fill in the title, artist and audio link.", "error");
  if (!/^https:\/\//i.test(audioUrl)) return toast("The audio link must start with https://", "error");
  if (Number.isNaN(duration)) return toast("Length must look like 3:20 or 200.", "error");
  if (songs.some((s) => songKey(s.title, s.artist) === songKey(title, artist))) {
    return toast("This song is already in your library.", "error");
  }

  const button = $("addBtn");
  button.disabled = true;
  button.textContent = "⏳ Saving…";
  try {
    await addDoc(collection(db, "songs"), {
      title, artist, audioUrl, duration, addedAt: serverTimestamp(), isActive: true,
    });
    toast(`✅ Added "${title}" by ${artist}`);
    resetSongForm();
  } catch (error) {
    console.error(error);
    toast(error.code === "permission-denied"
      ? "Not allowed. Publish the new Firestore rules and check your admin document."
      : `Error: ${error.message}`, "error");
  } finally {
    button.disabled = false;
    button.textContent = "➕ Add song to library";
  }
});

/* ---------- library ---------- */

const player = new Audio();
let playingId = null;

function togglePlay(song) {
  if (playingId === song.id && !player.paused) { player.pause(); return; }
  playingId = song.id;
  player.src = normalizeAudioUrl(song.audioUrl || "");
  player.play().catch(() => toast("Could not play this song.", "error"));
}
player.addEventListener("pause", renderLibrary);
player.addEventListener("play", renderLibrary);

function startSongsListener() {
  unsubscribeSongs = onSnapshot(
    collection(db, "songs"),
    (snapshot) => {
      songs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
      const time = (s) => (s.addedAt || s.createdAt)?.toDate?.().getTime() ?? 0;
      songs.sort((a, b) => time(b) - time(a));
      $("songCount").textContent = songs.length;
      renderLibrary();
      renderSuggestions();
    },
    (error) => toast(`Could not load songs: ${error.message}`, "error"),
  );
}

function renderLibrary() {
  const list = $("songList");
  const term = $("songSearch").value.trim().toLowerCase();
  const shown = songs.filter((s) => `${s.title} ${s.artist}`.toLowerCase().includes(term));
  list.replaceChildren();

  if (shown.length === 0) {
    list.append(el("li", { className: "empty" }, songs.length ? "No songs match." : "No songs yet. Add your first one!"));
    return;
  }

  for (const song of shown) {
    const hidden = song.isActive === false;
    const isPlaying = playingId === song.id && !player.paused;
    const meta = [song.artist, Number(song.duration) > 0 ? formatDuration(song.duration) : ""].filter(Boolean).join(" · ");

    list.append(el("li", { className: "item" },
      el("div", { className: "info" },
        el("div", { className: "name" }, song.title || "(no title)", hidden ? el("span", { className: "tag" }, "Hidden") : ""),
        el("div", { className: "meta" }, meta),
      ),
      el("div", { className: "actions" },
        el("button", { className: "btn small ghost", type: "button", onclick: () => togglePlay(song) }, isPlaying ? "⏸" : "▶"),
        el("button", {
          className: "btn small ghost", type: "button",
          onclick: () => updateDoc(doc(db, "songs", song.id), { isActive: hidden }).catch((e) => toast(e.message, "error")),
        }, hidden ? "Show" : "Hide"),
        el("button", {
          className: "btn small bad", type: "button",
          onclick: async () => {
            if (!confirm(`Delete "${song.title}"? This cannot be undone.`)) return;
            try { await deleteDoc(doc(db, "songs", song.id)); toast("Song deleted."); }
            catch (e) { toast(e.message, "error"); }
          },
        }, "Delete"),
      ),
    ));
  }
}
$("songSearch").addEventListener("input", renderLibrary);

/* ---------- suggestions (from the Google Sheet) ---------- */

let suggestionGroups = [];
let suggestionsLoaded = false;

const DISMISSED_KEY = "musika_dismissed";
function getDismissed() {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISSED_KEY) || "[]")); }
  catch { return new Set(); }
}
function saveDismissed(set) {
  try { localStorage.setItem(DISMISSED_KEY, JSON.stringify([...set])); } catch { /* ignore */ }
}

/** Minimal CSV reader (handles quotes and commas inside quotes). */
function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function loadSuggestions() {
  const note = $("sugNote");
  if (!SUGGESTIONS_CSV_URL) {
    suggestionGroups = [];
    note.textContent = "Not connected yet. Follow musika-suggest/SETUP.md, then paste the link into suggestions-config.js.";
    renderSuggestions();
    return;
  }
  note.textContent = "Loading…";
  try {
    const url = `${SUGGESTIONS_CSV_URL}${SUGGESTIONS_CSV_URL.includes("?") ? "&" : "?"}t=${Date.now()}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    // Columns: Timestamp, Song title, Artist name, Your name. First row = headers.
    const rows = parseCsv(await response.text()).slice(1).reverse(); // newest first
    const groups = new Map();
    for (const [at = "", title = "", artist = "", by = ""] of rows) {
      if (!title.trim() || !artist.trim()) continue;
      const key = songKey(title, artist);
      const group = groups.get(key) ?? { key, title: title.trim(), artist: artist.trim(), count: 0, names: new Set(), at };
      group.count++;
      if (by.trim() && by.trim().toLowerCase() !== "anonymous") group.names.add(by.trim());
      groups.set(key, group);
    }
    suggestionGroups = [...groups.values()];
    suggestionsLoaded = true;
    note.textContent = "Google updates the published sheet about every 5 minutes.";
  } catch (error) {
    console.error(error);
    note.textContent = "Could not load suggestions. Check the published link in suggestions-config.js.";
  }
  renderSuggestions();
}

function suggestionStatus(group) {
  if (songs.some((s) => songKey(s.title, s.artist) === group.key)) return "library";
  return getDismissed().has(group.key) ? "dismissed" : "pending";
}

function renderSuggestions() {
  const list = $("sugList");
  const filter = $("sugFilter").value;
  const withStatus = suggestionGroups.map((g) => ({ ...g, status: suggestionStatus(g) }));
  $("sugCount").textContent = withStatus.filter((g) => g.status === "pending").length;

  const shown = withStatus.filter((g) => filter === "all" || g.status === filter);
  list.replaceChildren();
  if (shown.length === 0) {
    list.append(el("li", { className: "empty" }, suggestionsLoaded ? "Nothing here." : ""));
    return;
  }

  for (const g of shown) {
    const meta = [
      g.artist,
      g.count > 1 ? `${g.count} requests` : "",
      g.names.size ? `by ${[...g.names].slice(0, 3).join(", ")}` : "",
      g.at,
    ].filter(Boolean).join(" · ");

    const actions = el("div", { className: "actions" });
    if (g.status === "pending") {
      actions.append(
        el("button", {
          className: "btn small", type: "button",
          onclick: () => {
            $("title").value = g.title;
            $("artist").value = g.artist;
            openTab("add");
            $("audioUrl").focus();
          },
        }, "Use in form"),
        el("button", {
          className: "btn small ghost", type: "button",
          onclick: () => { const s = getDismissed(); s.add(g.key); saveDismissed(s); renderSuggestions(); },
        }, "Dismiss"),
      );
    } else if (g.status === "dismissed") {
      actions.append(el("button", {
        className: "btn small ghost", type: "button",
        onclick: () => { const s = getDismissed(); s.delete(g.key); saveDismissed(s); renderSuggestions(); },
      }, "Restore"));
    } else {
      actions.append(el("span", { className: "tag" }, "✅ In library"));
    }

    list.append(el("li", { className: "item" },
      el("div", { className: "info" },
        el("div", { className: "name" }, g.title),
        el("div", { className: "meta" }, meta),
      ),
      actions,
    ));
  }
}
$("sugFilter").addEventListener("change", renderSuggestions);
$("sugRefresh").addEventListener("click", loadSuggestions);
