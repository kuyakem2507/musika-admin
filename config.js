// ============================================================
// Musika Admin Panel + Public Form — config.js
// Declared ONCE here. app.js / suggest.js must NOT redeclare
// FIREBASE_CONFIG or SUGGESTION_SYNC (a duplicate top-level const
// crashes the whole script).
// ============================================================

// ------------------------------------------------------------
// SUGGESTION SYNC SETTINGS
// mode:
//   'firestore' — suggestions submitted by users are written to the
//                 Firestore `suggestions` collection. The admin panel
//                 listens live (onSnapshot), so a submitted suggestion
//                 appears on another device within seconds.
//   'local'     — suggestions stay in this browser's localStorage only
//                 (quick offline testing; never reaches another device).
//
// Prerequisite: publish `firestore.rules` (the `suggestions` block) in
// Firebase Console → Firestore Database → Rules → Publish.
// ------------------------------------------------------------
const SUGGESTION_SYNC = {
  mode: 'firestore',
  collection: 'suggestions'
};

// ------------------------------------------------------------
// ADMIN EMAILS — web panel sign-in allowlist
// Only Google accounts listed here can add / edit / delete songs and
// review suggestions. Add a helper's email to this array (same format,
// separated by commas) when they should help manage the library.
// Never list public users here.
// ------------------------------------------------------------
const ADMIN_EMAIL_LIST = [
  'kemrickabecia25@gmail.com'
];

// ------------------------------------------------------------
// Firebase WEB app config (used by BOTH pages):
//   * index.html                admin panel: reads suggestions, writes songs
//   * suggest-site/suggest.html public form: creates suggestions
//
// *** FILL IN THE WEB apiKey BEFORE GOING LIVE ***
// Firebase Console → gear Project settings → General → Your apps →
// select the WEB app → SDK configuration → Config → copy `apiKey`
// (starts with AIza, about 39 characters). Do NOT use the Android key
// here. While the placeholder below stays, the pages still open but
// Firestore features run in offline/localStorage mode.
// ------------------------------------------------------------
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDUxsRKZfBLtQZ9U4KjyVTXKmTq30IFSMA",
  authDomain: "musika-app-fe1eb.firebaseapp.com",
  projectId: "musika-app-fe1eb",
  storageBucket: "musika-app-fe1eb.firebasestorage.app",
  messagingSenderId: "677116011367",
  appId: "1:677116011367:web:6c54845a911c5e648005c2",
  measurementId: "G-61C0R3J2ZZ"
};
