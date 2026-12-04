# Deploy checklist — rebuilt old admin (v6)

The old, no-login admin panel: **Add Song** + **Suggestions** tabs, live
Firestore suggestions, export/import backup, and the public suggest form.

## 1. Firebase Console, one time

1. **Project settings → General → Your apps → Web app → SDK configuration →
   Config**: copy `apiKey` into `config.js` (replace
   `REPLACE_WITH_WEB_API_KEY_FROM_FIREBASE_CONSOLE`).
2. **Firestore Database → Rules**: paste `firestore.rules` from this folder
   → **Publish**. This build has no sign-in, so no Authentication settings or
   `admins` documents are needed.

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
```

Repo **Settings → Pages → Deploy from a branch → `main` / root → Save**.
Wait ~1–2 minutes.

- Admin: `https://kuyakem2507.github.io/musika-admin/`
- Form: `https://kuyakem2507.github.io/musika-admin/suggest-site/suggest.html`

## 3. Hard refresh after every push

`index.html` and `suggest.html` now use `?v=6`. On future file changes, bump
the number in both HTML files, commit, wait ~1 minute, then `Ctrl + F5`.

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

## Access note (before public launch)

This panel has no sign-in and `firestore.rules` keeps `songs` and
`suggestions` writes open. That is fine for development and a trusted group;
keep the repo and Firebase project private while testing. If the panel ever
goes public, add access control (or a login) before sharing the link.
