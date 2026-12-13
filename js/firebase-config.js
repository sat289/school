// ==========================================================
// REAL CLOUD CONFIGURATION (NO DEMO MODE)
// Paste your Firebase Web App config from Firebase Console:
// Project Settings -> Your Apps -> Web App -> Config
// ==========================================================
export const FIREBASE_CONFIG = {
  apiKey: "PASTE_YOUR_API_KEY",
  authDomain: "PASTE_YOUR_PROJECT.firebaseapp.com",
  databaseURL: "https://PASTE_YOUR_PROJECT-default-rtdb.firebaseio.com",
  projectId: "PASTE_YOUR_PROJECT",
  storageBucket: "PASTE_YOUR_PROJECT.appspot.com",
  messagingSenderId: "PASTE_SENDER_ID",
  appId: "PASTE_APP_ID"
};

// Your Admin Email (Must match the email in Firebase Auth & firebase-rules.json)
export const ADMIN_EMAIL = "YOUR_ADMIN_EMAIL@gmail.com";

export function isFirebaseConfigured() {
  return FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.startsWith("PASTE_");
}
