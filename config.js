// ============================================================
// Musika Admin Panel — config.js
// Declared ONCE here. app.js must NOT redeclare SUGGESTION_SYNC
// (a duplicate top-level const crashes the whole script).
// ============================================================

const SUGGESTION_SYNC = {
  mode: 'npoint',
  npointBinUrl: 'https://api.npoint.io/9e43c3f7dad348755864'
};

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyDUxsRKZFbLTQZ9U4KjyVTXKmTq30IFSMA",
  authDomain: "musika-app-fe1eb.firebaseapp.com",
  projectId: "musika-app-fe1eb",
  storageBucket: "musika-app-fe1eb.firebasestorage.app",
  messagingSenderId: "677116011367",
  appId: "1:677116011367:web:6c54845a911c5e648005c2",
  measurementId: "G-61C0R3J2ZZ"
};
