# Musika Admin Panel + Public Song Suggestion Form

Two parts that work together:

| File / folder | Purpose |
|---|---|
| `index.html` | Admin panel: **Add Song** tab + **Suggestions** tab + **Song Lists** tab + Google sign-in bar |
| `app.js` | Admin logic: Google Authentication gate, Firestore writes, live suggestion listener, review/publish, **GitHub link auto-converter**, Song Lists live list with search / edit / delete |
| `config.js` | Firebase web config, suggestion sync mode (`firestore` / `local`), and `ADMIN_EMAIL_LIST` (who can sign in and write) — declared ONCE here |
| `suggest-site/suggest.html` | Public form users open from the Flutter app ("Suggest a Song") |
| `suggest-site/suggest.js` | Form logic: validation, Firestore write, local offline backup |

## How suggestions reach the admin panel (v9 — Google sign-in gate)

A suggestion can come from either place — both write to the same Firestore
`suggestions` collection with the same field names, so they show up side by
side here:

- **Inside the Musika app**: "Suggest this song" opens a native bottom
  sheet that writes straight to Firestore (no browser involved).
- **This standalone form** (`suggest-site/suggest.html`): for anyone who
  opens the link directly (shared on social media, a QR code, etc.). It
  also keeps a local browser backup for offline submissions.

Either way:
1. The suggestion document appears in the admin panel's **Suggestions**
   tab within seconds (live `onSnapshot` listener), on any device.
2. Paste the GitHub file link (any format — auto-converts) → **📤 Publish**.
   The song length is read from the file automatically, and the song is
   written to the Firestore `songs` collection and becomes searchable in
   the app. The suggestion card is marked **Added**.

> Why Firestore instead of npoint.io: npoint.io only allows public `GET`
> reads; writes over the API are not open, so submitted suggestions never
> left the submitting browser. Firestore syncs across phones and desktops.

## 1. One-time Firestore setup (required)

1. Firebase Console → **Project settings → General → Your apps → Web app** →
   **SDK configuration → Config** → copy `apiKey` into `config.js`
   (replaces the `REPLACE_WITH_WEB_API_KEY_...` placeholder). Do not use the
   Android key here.
2. Firebase Console → **Authentication → Sign-in method** → enable
   **Google**. (Email/Password is optional and currently disabled.)
   Project support email: `kemrickabecia25@gmail.com`.
   On **Authentication → Settings → Authorized domains**, add your GitHub
   Pages domain (e.g. `kuyakem2507.github.io`) so the sign-in popup works.
3. Firebase Console → **Firestore Database → Rules** → paste the contents of
   `firestore.rules` (shipped in this folder) → **Publish**. Reads stay public;
   writes require a signed-in admin email from `config.js` → `ADMIN_EMAIL_LIST`.
4. `config.js` keeps `mode: 'firestore'`. Set it to `'local'` only for
   offline testing in a single browser.

### Admins and helpers

`ADMIN_EMAIL_LIST` in `config.js` controls who can add / edit / delete songs
and review suggestions. Your account is already listed. To add a helper,
append their email:

```js
const ADMIN_EMAIL_LIST = [
  'kemrickabecia25@gmail.com',
  'helper@gmail.com'
];
```

The Firestore rules use the same email list, so keep both in sync. A signed-in
non-admin sees the lists but all write buttons are hidden.

## 2. Host free on GitHub Pages (recommended)

1. Create a public repository, e.g. `musika-admin`.
2. Upload the files with paths preserved:
   ```
   index.html
   app.js
   config.js
   logo.png
   suggest-site/suggest.html
   suggest-site/suggest.js
   suggest-site/logo.png
   ```
3. Repo **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
4. Wait ~1–2 minutes. Your URLs:
   - Admin panel: `https://YOUR-USERNAME.github.io/musika-admin/`
   - Suggest form: `https://YOUR-USERNAME.github.io/musika-admin/suggest-site/suggest.html`
5. Put those URLs in the Flutter app (`lib/core/constants/app_constants.dart`
   → `suggestionFormUrl` / `adminPanelUrl`).

### After every code update (avoid the old-cached-page problem)

`index.html` loads `config.js?v=9` and `app.js?v=9`; `suggest.html` loads
`suggest.js?v=7` and shows the Musika logo. Bump the number whenever you
change those files, commit, wait ~1 minute, then `Ctrl + F5`.

## 3. Reviewing suggestions in the admin panel

- **Pending** — paste any GitHub file link (auto-converts to raw; blob, raw,
  `raw.githubusercontent.com`, Git-LFS `media.githubusercontent.com` and
  GitHub Pages links all work; a folder or repo-home link is rejected with
  an explanation instead of being saved broken) → **📤 Publish**. The song
  length is read straight from the audio file when the browser can do so
  (shown next to the success message); you can still type a length by hand
  in "Add Song" if you'd rather set it yourself.
  The card becomes **✅ Added** and the song appears in the app's search
  immediately (Firestore `songs` collection).
- **✖ Reject** — sends a card to rejected; **↩️ Restore** sends it back to pending.
- **🗑️** — deletes the card (also deletes its Firestore document).
- **⬇ Export backup / ⬆ Import backup** — download/restore the list as JSON;
  imported new items are pushed to Firestore automatically.
- Duplicate title+artist cards are merged automatically (case and punctuation
  ignored), and publishing checks the existing library for a clash.

## 3a. Managing the library — Song Lists tab

The **🎵 Song Lists** tab (third tab button, with a live count badge) lists
every document in the Firestore `songs` collection and stays in sync with a
live `onSnapshot` listener — no need to open the Firebase Console for each
small fix:

- **🔎 Search box** filters the list as you type by song **title** or
  **artist** (case-insensitive), so a large library stays easy to scan.
- **✏️ Edit** opens a modal with the current title, artist, duration and
  audio URL pre-filled. Fix a mismatched title/artist or replace the wrong
  audio link; GitHub blob / raw links are converted automatically, same as
  the Add Song tab. **Save changes** writes the update to that document with
  `doc.update(...)`.
- **🗑️ Delete** asks for one confirmation, then removes the Firestore
  document permanently. The actual audio file in your GitHub repo is not
  touched — only the database record is removed.
- **⟳ Refresh** forces a one-time re-fetch when you want the latest list
  immediately; **🟢 Live — N song(s)** status line shows the last sync time.

Use this tab whenever a song was added with a wrong title, wrong artist, or
wrong audio URL — correct it here instead of deleting documents one by one
in the Console. Edit and Delete buttons appear only after a listed admin
email signs in; visitors can browse the list but cannot change it.

## 4. Firestore side

- Collection `suggestions/{id}`: created by the public form or by the
  Musika app's in-app form, both with `title`, `artist`, `suggestedBy`,
  `status: 'pending'`, `suggestedAt` (a real Firestore server timestamp).
  The admin panel updates `status`, `audioUrl`, `publishedAt`.
- Collection `songs/{id}`: written when a song is added (Add Song tab) or
  a suggestion is published; this is the collection the Musika app reads
  for search and playback, with `title`, `artist`, `audioUrl`, `duration`,
  `addedAt`.
- The legacy `song_suggestions` collection (from an older Flutter-only
  build) is no longer used by either app or covered by the rules below —
  any old documents there are just inert and can be deleted from the
  Firebase Console whenever convenient.
- Phase 10.1 rules (active): `songs` reads stay public for the app;
  create/update/delete require a signed-in admin (the `admins` collection
  document, or an email listed in `ADMIN_EMAIL_LIST`); create/update also
  validate the document shape (non-empty title/artist/audioUrl, known
  fields, size limits). `suggestions` can be created by anyone (pending
  status); update/delete require the same admin check. `firestore.rules`
  in this folder must stay identical to the copy in the Musika Flutter
  project's `firestore.rules` — one Firebase project, one set of rules.

## Troubleshooting

| Symptom | Fix |
|---|---|
| Status line: "paste the Web apiKey into config.js" | Copy the Web app `apiKey` from Firebase Console → Project settings → General → Your apps (Web) into `config.js`, push, hard-refresh. |
| Form submits but admin list stays empty | Confirm the `suggestions` block in `firestore.rules` was **Published** in the Firebase Console. Check the form's browser console for a Firestore permission error; bump `?v=` and hard-refresh. |
| Status line says "Firestore unavailable" | Internet outage, placeholder/wrong key in `config.js`, or rules not published. Cards submitted while offline are kept in the browser backup. |
| Button "Add Song" does nothing / console says `addSong is not defined` | A duplicate top-level `const` crashed `app.js`. Keep `FIREBASE_CONFIG`/`SUGGESTION_SYNC` declared only in `config.js`, bump `?v=`, hard refresh (`Ctrl+F5`). |
| Link rejected as invalid | Only GitHub file links (blob / raw / raw.githubusercontent / Git-LFS media / GitHub Pages) are accepted; the panel converts them automatically. The on-screen message says exactly why a link was rejected (folder link, repo home page, wrong file type, etc.) — fix that and paste again. |
| Duration stays 0 / wasn't detected | Some browsers (or some audio formats) can't read the file's length without downloading it first; this can happen over a slow connection or with an unusual codec. Type the length in seconds by hand in "Add Song", or leave it — the app still plays the song fine with `duration: 0`. |
| New song doesn't appear in app search | Reopen Discover; check the document landed in `songs` in the Firebase Console. |
| Wrong title / artist / audio URL on an existing song | Open **🎵 Song Lists**, search it by title or artist, press **✏️ Edit**, fix the fields, then **Save changes**. Press **🗑️ Delete** only for entries that should not exist at all. |
| Song Lists shows "permission denied" on Save or Delete | Sign in with the admin Google account first (top sign-in bar); confirm the email is in `config.js` → `ADMIN_EMAIL_LIST`, and the same email rule exists in published `firestore.rules`. Also add the GitHub Pages domain under Authentication → Settings → Authorized domains. Validation still rejects a Save that leaves title, artist, or audio URL empty, or uses an unknown field. |
| Sign-in popup closes / shows "unauthorized domain" | Firebase Console → Authentication → Settings → Authorized domains → add your Pages domain (e.g. `kuyakem2507.github.io`); retry after a minute. |
| Signed in but page says "Not an admin account" | The email used is not in `ADMIN_EMAIL_LIST`; add it in `config.js`, bump `?v=`, redeploy, and sign in again. |
| Browser keeps showing old behavior after an update | Bump the `?v=` numbers on the script tags, commit, wait ~1 minute, then `Ctrl + F5`. |
