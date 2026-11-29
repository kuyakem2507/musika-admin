# Musika Admin Panel + Public Song Suggestion Form

Two parts that work together:

| File / folder | Purpose |
|---|---|
| `index.html` | Admin panel: **Add Song** tab + **Suggestions** tab |
| `app.js` | Admin logic: Firestore writes, suggestion merge/sync/review/publish, **GitHub link auto-converter** |
| `config.js` | Firebase config + suggestion sync mode (`local` / `npoint`) — declared ONCE here |
| `suggest-site/suggest.html` | Public form users open from the Flutter app ("Suggest a Song") |
| `suggest-site/suggest.js` | Form logic: validation, backups, optional shared sync |

## ✅ Auto-converting audio links (new in v3)

You no longer need to hand-edit URLs. Paste **any** GitHub file link into the Audio URL box and the panel converts it automatically before saving:

| You paste | Saved as |
|---|---|
| `https://github.com/USER/REPO/blob/main/song.m4a` | `https://raw.githubusercontent.com/USER/REPO/main/song.m4a` |
| `https://github.com/USER/REPO/raw/main/song.m4a` | `https://raw.githubusercontent.com/USER/REPO/main/song.m4a` |
| `https://github.com/USER/REPO/raw/refs/heads/main/song.m4a` | `https://raw.githubusercontent.com/USER/REPO/main/song.m4a` |
| `https://github.com/USER/REPO/blob/refs/heads/main/song.m4a` | `https://raw.githubusercontent.com/USER/REPO/main/song.m4a` |
| `https://raw.githubusercontent.com/USER/REPO/main/song.m4a` | unchanged (already raw) |

A green preview line under the box shows the final link before you submit.

## How the suggestion flow works

1. User taps **Suggest a Song** in the Musika Flutter app → opens `suggest.html` (in-app browser).
2. User enters **Song Title**, **Artist Name**, optional name → Submit.
3. The suggestion is saved:
   - always to a local backup (`musika_pending`),
   - to the admin list when both pages share one browser origin (`songSuggestions`),
   - optionally to a shared free npoint.io bin so it reaches you on any device.
4. You open the admin panel → **Suggestions** tab → the card waits there.
5. Paste the GitHub file link (any format — auto-converts) → **📤 Publish** → the song is written to the Firestore `songs` collection and becomes searchable in the app.

## 1. Try it locally (2 minutes)

Just open `index.html` in a browser. To try the form too, open
`suggest-site/suggest.html`. In `local` mode both pages share the browser's
`localStorage` only when served from the same origin (opening two `file://`
tabs does **not** share storage — use the GitHub Pages hosting below, or the
npoint sync, for a real test).

## 2. Host free on GitHub Pages (recommended)

This makes the form public and lets the Flutter button open it.

1. Create a new public repository, e.g. `musika-admin`.
2. Upload `index.html`, `app.js`, `config.js`, and the `suggest-site/` folder
   so the structure keeps its relative paths:
   ```
   index.html
   app.js
   config.js
   suggest-site/suggest.html
   suggest-site/suggest.js
   ```
3. Repo **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
4. Wait ~1–2 minutes. Your URLs will be:
   - Admin panel: `https://YOUR-USERNAME.github.io/musika-admin/`
   - Suggest form: `https://YOUR-USERNAME.github.io/musika-admin/suggest-site/suggest.html`
5. Put the form URL into the Flutter app (`lib/core/constants/app_constants.dart`
   → `suggestionFormUrl`) and the admin URL into `adminPanelUrl`.

> Hosting both pages in the same repo means they share one origin, so the
> `songSuggestions` localStorage bridge works even without npoint.

### After every code update (avoid the old-cached-page problem)

`index.html` loads scripts as `config.js?v=3` and `app.js?v=3`. Bump the
number (e.g. `?v=4`) when you change those files so browsers and GitHub Pages
fetch the newest version instead of the cached old one. Then do one
`Ctrl + F5` hard refresh.

## 3. Optional: sync suggestions across devices (npoint.io)

GitHub Pages static files cannot accept incoming POST data, so localStorage
alone stays on one device. A free npoint.io JSON bin fixes this:

1. Open https://npoint.io → **New bin** → paste `[]` as content → **Save**.
2. Copy the bin URL (e.g. `https://api.npoint.io/1a2b3c4d5e6f`).
3. In `config.js` set:
   ```js
   const SUGGESTION_SYNC = { mode: 'npoint', npointBinUrl: 'https://api.npoint.io/...' };
   ```
4. In `suggest-site/suggest.js` set the same values:
   ```js
   const SYNC_MODE = 'npoint';
   const NPOINT_BIN_URL = 'https://api.npoint.io/...';
   ```
5. Republish both pages. The admin panel auto-syncs every 20 seconds while the
   Suggestions tab is open, and you can hit **⟳ Refresh** anytime.

> Important: `SUGGESTION_SYNC` must be declared only in `config.js`.
> Never redeclare it inside `app.js` — a duplicate top-level `const` crashes
> the whole script (the "addSong is not defined" symptom).

Notes: the bin stores only title, artist, optional name, and timestamp — no
private data. Keep the bin link private (do not commit it to a public repo;
store it in `config.js` locally or use GitHub secrets if you automate deploys).

## 4. Reviewing suggestions in the admin panel

- **Pending** — paste any GitHub file link (auto-converts to raw) → **📤 Publish**.
  The card becomes **✅ Added** and the song appears in the app's search
  immediately (Firestore `songs` collection).
- **✖ Reject** — sends a card to rejected; **↩️ Restore** sends it back to pending.
- **🗑️** — deletes a card.
- **⬇ Export backup / ⬆ Import backup** — download/restore the whole list as JSON.
- Duplicate title+artist cards are merged automatically (case and punctuation
  ignored), and publishing checks the existing library for a clash.

## 5. Firestore side

- The admin panel writes approved songs to the `songs` collection (same
  collection the Flutter app reads for search and playback).
- The old `song_suggestions` Firestore collection is no longer written by the
  app. Old documents, if any, are simply ignored by this panel; you can delete
  the collection in the Firebase Console.
- Current `firestore.rules` keep `songs` writable (the Music Organizer has no
  login yet). Lock `songs` writes to `isAdmin()` before publishing publicly.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Button "Add Song" does nothing / console says `addSong is not defined` | A duplicate `SUGGESTION_SYNC` (or other `const`) declaration crashed `app.js`. Keep the declaration only in `config.js`, bump `?v=` in `index.html`, hard refresh (`Ctrl+F5`). |
| Form submits but admin list stays empty in local mode | Different origins don't share localStorage. Host both on GitHub Pages or enable npoint sync. |
| "Offline or bin unreachable" in the admin status line | Bin URL wrong, or no internet; cards still show from this browser's backup. |
| Link rejected as invalid | Only GitHub file links (blob/raw/raw.githubusercontent) are accepted; the panel converts them automatically. A link to the repo home page or a folder cannot be used as audio. |
| New song doesn't appear in app search | Pull-to-refresh / reopen Discover; check the document landed in `songs` in Firebase Console. |
| Browser keeps showing the old behavior after an update | Bump `?v=3` → `?v=4` on the two script tags in `index.html`, commit, wait ~1 minute, then `Ctrl+F5`. |
