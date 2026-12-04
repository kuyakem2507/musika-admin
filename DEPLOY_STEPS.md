# Deploy checklist (Firestore suggestions, v4)

## Why this change

The old npoint.io bin only allows public `GET` reads; writes over the API are
not open (returns 401/500), so a submitted suggestion never reached the admin
panel on another device. Suggestions now use the Firestore `suggestions`
collection, which the admin panel listens to live.

## 1. Publish Firestore rules (one time, required)

1. Firebase Console → **Firestore Database → Rules**.
2. Paste the contents of `../musika_app/firestore.rules` (the new
   `suggestions` block is inside it).
3. Click **Publish**.

## 2. Update the GitHub Pages repo (`musika-admin`)

Replace / upload these files with the ones in this folder:

```
index.html
app.js
config.js
suggest-site/suggest.html
suggest-site/suggest.js
```

Keep the folder structure exactly (the form loads `../config.js`).

Commit and push to `main`; wait ~1 minute for GitHub Pages.

## 3. Hard refresh both pages

- Admin: `https://kuyakem2507.github.io/musika-admin/` → `Ctrl + F5`
- Form: `https://kuyakem2507.github.io/musika-admin/suggest-site/suggest.html` → `Ctrl + F5`

(Script URLs now use `?v=5` on `app.js`; bump the number on future changes to
avoid cached old files. The admin status line shows a specific
"permission denied — publish the suggestions rules" message when step 1
has not been done yet.)

## 4. Flutter app URLs (already set in this workspace)

`lib/core/constants/app_constants.dart`:

```dart
static const String suggestionFormUrl =
    'https://kuyakem2507.github.io/musika-admin/suggest-site/suggest.html';
static const String adminPanelUrl =
    'https://kuyakem2507.github.io/musika-admin/';
```

Apply the same two lines in your Android/Windows project copy, then
`flutter pub get` and rebuild.

## 5. End-to-end test

1. Open the form → submit a title + artist (e.g. "Hangin" / "Yno").
2. Open the admin panel → **Suggestions** tab → the card appears within
   seconds (status line shows 🟢 Live).
3. Paste a GitHub audio link on the card → **📤 Publish** → song lands in
   Firestore `songs` and is searchable in the app.

## Notes

- Submissions made while offline are kept in the browser backup and merge
  in when the panel opens online.
- Before public launch, lock writes in `firestore.rules` (`songs` and
  `suggestions` update/delete) to `isAdmin()`.
