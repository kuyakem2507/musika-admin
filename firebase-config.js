// Same Firebase project as the Musika app (musika-app-fe1eb).
// These are public app identifiers, not passwords. Your data is protected by
// the Firestore rules (firestore.rules) and by the admin sign-in.
//
// *** FILL IN THE WEB apiKey BEFORE SIGNING IN ***
// If the page shows "API key not valid", your apiKey below is wrong or old.
// Get the real Web config here:
//   Firebase Console → Project settings (gear) → General → Your apps
//   → pick the WEB app (musika-app-fe1eb) → "SDK configuration" → Config
//   → copy `apiKey` (a key that starts with AIza and is about 39 characters).
// Paste it below. Do NOT use the Android key on this web page.
export const firebaseConfig = {
  apiKey: "REPLACE_WITH_WEB_API_KEY_FROM_FIREBASE_CONSOLE",
  authDomain: "musika-app-fe1eb.firebaseapp.com",
  projectId: "musika-app-fe1eb",
  storageBucket: "musika-app-fe1eb.firebasestorage.app",
  messagingSenderId: "677116011367",
  appId: "1:677116011367:web:6c54845a911c5e648005c2",
};
