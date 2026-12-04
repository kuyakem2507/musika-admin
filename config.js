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
//                 listens live (onSnapshot), so a suggestion submitted
//                 on a phone shows up on your computer within seconds,
//                 with no third-party service needed.
//   'local'     — suggestions stay in this browser's localStorage only
//                 (quick offline testing; never reaches another device).
//
// Prerequisite: publish the matching rules from
// `musika_app/firestore.rules` (the `suggestions` block) in the Firebase
// Console → Firestore Database → Rules → Publish.
// ------------------------------------------------------------
const SUGGESTION_SYNC = {
  mode: 'firestore',
  collection: 'suggestions'
};

// ------------------------------------------------------------
// Firebase web app config (Firebase Console → Project Settings →
// General → Your apps → Web app). Used by BOTH pages:
//   * index.html  (admin panel: reads suggestions, writes approved songs)
//   * suggest-site/suggest.html (public form: creates suggestions)
// ------------------------------------------------------------
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDUxsRKZFbLTQZ9U4KjyVTXKmTq30IFSMA",
  authDomain: "musika-app-fe1eb.firebaseapp.com",
  projectId: "musika-app-fe1eb",
  storageBucket: "musika-app-fe1eb.firebasestorage.app",
  messagingSenderId: "677116011367",
  appId: "1:677116011367:web:6c54845a911c5e648005c2",
  measurementId: "G-61C0R3J2ZZ"
};
