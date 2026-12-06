# Deploy checklist — admin panel (v9 — Google sign-in)

The admin panel: **Add Song**, **Suggestions**, and **Song Lists** tabs; live
Firestore suggestions; export/import backup; library search / edit / delete;
and the public suggest form. Writes are gated behind Google sign-in; only
emails in `config.js` → `ADMIN_EMAIL_LIST` can write.

## 1. Firebase Console, one time

1. **Project settings → General → Your apps → Web app → SDK configuration →
   Config**: copy `apiKey` into `config.js`.
2. **Authentication → Sign-in method → Google → Enable**; set support email
   to `kemrickabecia25@gmail.com`. (Email/Password optional; currently off.)
   **Authentication → Settings → Authorized domains**: add the GitHub Pages
   domain (e.g. `kuyakem2507.github.io`) so the popup sign-in works.
3. **Firestore Database → Rules**: paste `firestore.rules` from this folder
   → **Publish**. Reads are public; songs/suggestion writes require a signed-in
   admin email; suggestion submission (`create`, pending) stays public.
4. `config.js` → `ADMIN_EMAIL_LIST` must contain
   `kemrickabecia25@gmail.com`; add helper emails there and keep the same
   list in the `isAdminEmail()` rule function.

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

`index.html` loads `config.js?v=9` and `app.js?v=9`; `suggest.html` loads
`suggest.js?v=7`. On future file changes, bump the `?v=` number in the HTML
that loads the changed file, commit, wait ~1 minute, then `Ctrl + F5`.

## 4. Flutter app link

- Phase-6/Phase-10 Flutter app: keep the suggestion form URL in
  `lib/core/constants/app_constants.dart` (`suggestionFormUrl`).

## 5. End-to-end test

1. Open the admin panel → click **🔑 Sign in with Google** → use
   `kemrickabecia25@gmail.com`. The bar should read **✅ Signed in as admin**.
2. Open the public form → submit title + artist; the card appears in the
   admin **Suggestions** tab within seconds (🟢 Live).
3. Paste a GitHub audio link on the pending card → **📤 Publish** → document
   lands in `songs` and becomes searchable.
4. **🎵 Song Lists** tab: search filters; **✏️ Edit** → Save; **🗑️ Delete**
   on a test entry.
5. Sign out (or open in a guest/incognito window): the library and
   suggestions still display, but Add/Publish/Edit/Delete controls are hidden
   and the Add Song button is disabled.
6. Open the Flutter app: songs still play; "Suggest this song" still submits
   a pending suggestion.

## Security summary (Phase 10.1)

- Everyone can **read** the library and submit pending suggestions.
- Only signed-in admin emails (or an `admins/{uid}` document for the Flutter
  review screen) can create/update/delete songs and update/delete suggestions.
- Song documents are shape-validated; update only validates the fields sent.
- Keep `firestore.rules` identical between this folder and the Flutter
  project's `firestore.rules`; never leave a broad `allow write: if true`
  rule on a public project.

## If a write still says "permission-denied"

1. Confirm the signed-in email shown in the admin bar matches
   `config.js` → `ADMIN_EMAIL_LIST` and the `adminEmail()` function in rules.
2. Publish `firestore.rules`, wait ~1 minute, then Ctrl+F5 and sign out/in.
3. Temporary diagnosis: publish `firestore.rules.open-test.txt` for a few
   minutes and retry. If writes work then, restore `firestore.rules` — the
   old rules were not published. If they still fail with open rules, the
   panel itself (cache/config/network) is the problem, not the rules.
