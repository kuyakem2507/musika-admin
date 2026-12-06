# Deploy checklist — rebuilt old admin (v8)

The old, no-login admin panel: **Add Song**, **Suggestions**, and
**Song Lists** tabs; live Firestore suggestions; export/import backup;
library search / edit / delete; and the public suggest form.

## 1. Firebase Console, one time

1. **Project settings → General → Your apps → Web app → SDK configuration →
   Config**: copy `apiKey` into `config.js` (replace
   `REPLACE_WITH_WEB_API_KEY_FROM_FIREBASE_CONSOLE`).
2. **Firestore Database → Rules**: paste `firestore.rules` from this folder
   → **Publish**.
3. (Optional) Authentication stays unused on this panel; no admin UID needed.

## 2. GitHub Pages repo (`musika-admin`)

Upload these paths exactly:

```
index.html
app.js
config.js
logo.png
firestore.rules
README.md
DEPLOY_STEPS.md
suggest-site/suggest.html
suggest-site/suggest.js
suggest-site/logo.png
```

Repo **Settings → Pages → Deploy from a branch → `main` / root → Save**.
Wait ~1–2 minutes.

- Admin: `https://kuyakem2507.github.io/musika-admin/`
- Form: `https://kuyakem2507.github.io/musika-admin/suggest-site/suggest.html`

## 3. Hard refresh after every push

`index.html` loads `config.js?v=8` and `app.js?v=8`; `suggest.html` loads
`suggest.js?v=7`. On future file changes, bump the `?v=` number in the HTML
that loads the changed file, commit, wait ~1 minute, then `Ctrl + F5`.

## 4. Flutter app link

- Old Flutter app: set `suggestionFormUrl` to the form URL above.
- Phase-6 Flutter app: set `suggestionPageUrl` in
  `lib/core/constants/app_constants.dart` to the form URL above.

## 5. End-to-end test

1. Open the form → submit title + artist.
2. Open the admin panel → **Suggestions** tab → card appears within seconds
   (status line shows 🟢 Live).
3. Paste a GitHub audio link on the card → **📤 Publish** → document lands in
   the Firestore `songs` collection and becomes searchable.
4. Open the **🎵 Song Lists** tab → the published song appears with a count
   badge; type part of its title or artist in the search box → it filters.
   Press **✏️ Edit**, change a title typo, **Save changes** → the list refreshes
   automatically. Press **🗑️ Delete** on a test entry to confirm removal.

## Security note (Phase 10 + before public launch)

Phase 10: `songs` create/update are shape-validated (title, artist, audio URL
required; known fields only; size limits), so broken documents cannot be
saved; everyone can still read/play. The panel can still create/edit/delete
because it has no login yet.

Before a public launch: enable Firebase Authentication, sign this panel in
with `kemrickabecia25@gmail.com`, and switch to the email-only rules in the
Flutter project's `release/firestore.rules.email-lock.txt` (also summarized in
the `TODO` comments of `firestore.rules`).
