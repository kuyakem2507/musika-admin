# Musika Admin

A small web page where you add songs to the Musika library (Firebase) and see song suggestions.

## Run it
Open a terminal in this folder and start a small web server (the page must run from
`localhost`, not by double-clicking the file):

```
py -m http.server 5500
```
(or `python -m http.server 5500`, or use the VS Code "Live Server" extension)

Then open http://localhost:5500

## First time
1. Publish `firestore.rules` in Firebase Console > Firestore Database > Rules > Publish.
2. Authentication > Sign-in method:
   - Turn on **Email/Password**, then Authentication > Users > **Add user** (email + password).
   - Turn on **Google** too if you want the "Continue with Google" button.
3. Create the document `admins/<your User UID>` in Firestore:
   - Sign in once on the admin page. If the account is not an admin yet, the page
     shows its **User UID** on the "not an admin" screen.
   - Firestore > collection `admins` > document ID = that UID > field
     `role` (string) = `admin` > Save.
   - A Google sign-in creates a **different UID**: after the first Google sign-in,
     repeat this step with the UID shown for that account.
4. If the Google popup says "unauthorized domain": Authentication > Settings >
   Authorized domains > add your Pages domain (e.g. `kuyakem2507.github.io`).
   `localhost` and `github.io` are allowed by default.

## Sign-in troubleshooting
- **api-key-not-valid (the web config key is wrong)** — do this once:
  1. Firebase Console → gear **Project settings** → **General** → scroll to
     **Your apps**.
  2. Select the **Web app** (not the Android app; its key does not work here).
  3. Under **SDK configuration**, choose **Config**, copy the `apiKey` value
     (starts with `AIza`, about 39 characters).
  4. Paste it into `firebase-config.js` → `apiKey: "..."`.
  5. Save, push to GitHub (or refresh `localhost`), hard-refresh the page
     (`Ctrl+F5`).
  The shipped file intentionally has a placeholder until you paste this key;
  the page then shows a setup message instead of a silent failure.
- **Wrong email or password**: the Email/Password user must be created in
  Authentication > Users (a Google account does not create one).
- **"This account is not an admin"**: copy the shown UID into an `admins` document
  (see First time, step 3), then sign out and in again.
- **permission-denied when adding a song**: the `firestore.rules` file was not
  published, or the `admins/<uid>` document is missing.

## Adding a song
1. Upload the audio file to GitHub and copy its link. A normal `github.com/.../blob/...` link
   or a Google Drive share link is fixed for you.
2. Fill in the title and artist, paste the link and click **Check link**. If it plays, the length is filled in.
3. Click **Add song to library**. It appears in the Musika app straight away.

Only upload audio you have the right to share. Files in a public GitHub repository are public
and can be removed after a copyright complaint.

## Suggestions
Connect the Google Sheet in `suggestions-config.js` (see `../musika-suggest/SETUP.md`).
Pending suggestions appear in the Suggestions tab. "Use in form" fills in the title and artist.
Once you add the song, the suggestion moves to "Already in library" by itself.
"Dismiss" is saved in this browser only.
