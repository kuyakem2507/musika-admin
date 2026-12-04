# Musika Admin Panel + Public Song Suggestion Form

Two parts that work together:

| File / folder | Purpose |
|---|---|
| `index.html` | Admin panel: **Add Song** tab + **Suggestions** tab |
| `app.js` | Admin logic: Firestore writes, live suggestion listener, review/publish, **GitHub link auto-converter** |
| `config.js` | Firebase web config + suggestion sync mode (`firestore` / `local`) — declared ONCE here |
| `suggest-site/suggest.html` | Public form users open from the Flutter app ("Suggest a Song") |
| `suggest-site/suggest.js` | Form logic: validation, Firestore write, local offline backup |

## How suggestions reach the admin panel (rebuilt v6)

1. User taps **Suggest a Song** in the Musika Flutter app → opens `suggest.html`.
2. User enters **Song Title**, **Artist Name**, optional name → Submit.
3. The form writes the suggestion to the Firestore **`suggestions`** collection
   (cross-device, real-time). It also keeps a local browser backup for offline
   submissions.
4. You open the admin panel → **Suggestions** tab → the card appears within
   seconds (live `onSnapshot` listener), on any device.
5. Paste the GitHub file link (any format — auto-converts) → **📤 Publish** →
   the song is written to the Firestore `songs` collection and becomes
   searchable in the app. The suggestion card is marked **Added**.

> Why Firestore instead of npoint.io: npoint.io only allows public `GET`
> reads; writes over the API are not open, so submitted suggestions never
> left the submitting browser. Firestore syncs across phones and desktops.

## 1. One-time Firestore setup (required)

1. Firebase Console → **Project settings → General → Your apps → Web app** →
   **SDK configuration → Config** → copy `apiKey` into `config.js`
   (replaces the `REPLACE_WITH_WEB_API_KEY_...` placeholder). Do not use the
   Android key here.
2. Firebase Console → **Firestore Database → Rules** → paste the contents of
   `firestore.rules` (shipped in this folder, with the `suggestions` block)
   → **Publish**.
3. `config.js` keeps `mode: 'firestore'`. Set it to `'local'` only for
   offline testing in a single browser.

## 2. Host free on GitHub Pages (recommended)

1. Create a public repository, e.g. `musika-admin`.
2. Upload the files with paths preserved:
   ```
   index.html
   app.js
   config.js
   logo.png
   firestore.rules
   suggest-site/suggest.html
   suggest-site/suggest.js
   ```
3. Repo **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.
4. Wait ~1–2 minutes. Your URLs:
   - Admin panel: `https://kuyakem2507.github.io/musika-admin/`
   - Suggest form: `https://kuyakem2507.github.io/musika-admin/suggest-site/suggest.html`
5. Put the form URL in the Flutter app:
   `musika_app/lib/core/constants/app_constants.dart` → `suggestionPageUrl`.

### After every code update (avoid the old-cached-page problem)

`index.html` loads `config.js?v=6`, `app.js?v=6` and `logo.png?v=6`;
`suggest.html` loads `suggest.js?v=6`. Bump the number whenever you change
those files, commit, wait ~1 minute, then `Ctrl + F5`.

## 3. Reviewing suggestions in the admin panel

- **Pending** — paste any GitHub file link (auto-converts to raw) → **📤 Publish**.
  The card becomes **✅ Added** and the song appears in the app's search
  immediately (Firestore `songs` collection).
- **✖ Reject** — sends a card to rejected; **↩️ Restore** sends it back to pending.
- **🗑️** — deletes the card (also deletes its Firestore document).
- **⬇ Export backup / ⬆ Import backup** — download/restore the list as JSON;
  imported new items are pushed to Firestore automatically.
- Duplicate title+artist cards are merged automatically (case and punctuation
  ignored), and publishing checks the existing library for a clash.

## 4. Firestore side

- Collection `suggestions/{id}`: created by the public form with
  `title`, `artist`, `suggestedBy`, `status: 'pending'`, `suggestedAt`.
  The admin panel updates `status`, `audioUrl`, `publishedAt`.
- Collection `songs/{id}`: written when a suggestion is published; this is
  the collection the Flutter app reads for search and playback.
- The legacy `song_suggestions` collection is no longer written; old documents
  can be deleted in the Firebase Console.
- Current rules keep `songs` and `suggestions` writes open because there is no
  admin login yet. Before publishing publicly, lock writes to `isAdmin()`
  (see the `TODO` comments in `firestore.rules`).

## Troubleshooting

| Symptom | Fix |
|---|---|
| Status line: "paste the Web apiKey into config.js" | Copy the Web app `apiKey` from Firebase Console → Project settings → General → Your apps (Web) into `config.js`, push, hard-refresh. |
| Form submits but admin list stays empty | Confirm the `suggestions` block in `firestore.rules` was **Published** in the Firebase Console. Check the form's browser console for a Firestore permission error; bump `?v=` and hard-refresh. |
| Status line says "Firestore unavailable" | Internet outage, placeholder/wrong key in `config.js`, or rules not published. Cards submitted while offline are kept in the browser backup. |
| Button "Add Song" does nothing / console says `addSong is not defined` | A duplicate top-level `const` crashed `app.js`. Keep `FIREBASE_CONFIG`/`SUGGESTION_SYNC` declared only in `config.js`, bump `?v=`, hard refresh (`Ctrl+F5`). |
| Link rejected as invalid | Only GitHub file links (blob / raw / raw.githubusercontent) are accepted; the panel converts them automatically. A repo home page or folder link cannot be used as audio. |
| New song doesn't appear in app search | Reopen Discover; check the document landed in `songs` in the Firebase Console. |
| Browser keeps showing old behavior after an update | Bump the `?v=` numbers on the script tags, commit, wait ~1 minute, then `Ctrl + F5`. |
