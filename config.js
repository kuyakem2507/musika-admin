// ==============================================
// MUSIKA ADMIN — FIREBASE CONFIGURATION
// Copy these values from your Firebase Console
// Project Settings → General → Your apps → Web App
// ==============================================

const firebaseConfig = {
  apiKey: "AIzaSyDUxsRKZFbLTQZ9U4KjyVTXmTq30IFSMA",
  authDomain: "musika-app-fe1eb.firebaseapp.com",
  projectId: "musika-app-fe1eb",
  storageBucket: "musika-app-fe1eb.appspot.com",
  messagingSenderId: "677116011367",
  appId: "1:677116011367:web:6c54845a911c50a8c8sBW4"
};

// ==============================================
// SUGGESTION SYNC SETTINGS
// The public user form lives in ./suggest-site/suggest.html.
//
// mode:
//   'npoint' — suggestions are saved to a free npoint.io JSON bin, so a
//              suggestion submitted on any phone/browser shows up here on
//              any device you open this admin panel on. (Recommended)
//   'local'  — suggestions stay in this browser's localStorage only. Good
//              for quick testing; nothing reaches another computer.
//
// Setup for 'npoint':
//   1. Open https://npoint.io → "New bin" → content "[]" → Save.
//   2. Copy the bin URL (looks like https://api.npoint.io/1a2b3c...).
//   3. Paste it into BOTH npointBinUrl values: this file AND
//      ./suggest-site/suggest.js (they must match).
// ==============================================

const SUGGESTION_SYNC = {
  mode: 'npoint', // 'npoint' | 'local'
  npointBinUrl: 'https://api.npoint.io/9e43c3f7dad348755864', // e.g. 'https://api.npoint.io/1a2b3c4d5e6f'

};
