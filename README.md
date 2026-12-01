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
1. Publish `firestore.rules` in Firebase Console > Firestore Database > Rules.
2. Authentication: turn on Email/Password and add your admin user.
3. Create the document `admins/<your User UID>` in Firestore.
   (If you sign in before doing this, the page shows your User UID to copy.)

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
