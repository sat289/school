// =========================================================================
// CONNECTED SERVERS CONFIG — SWAMY HIGH SCHOOL (school-df2e7)
// Pre-connected to Firebase Realtime Database + Google Apps Script SMS Server.
// NEVER hardcode privileged secrets (Traccar Token, GitHub Token, Admin SDK) here.
// =========================================================================
export const FIREBASE_DB_URL = "https://school-df2e7-default-rtdb.firebaseio.com";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyB13UOqXyAeOZH8xaDcumikO-q1mlfJO_s",
  authDomain: "school-df2e7.firebaseapp.com",
  databaseURL: "https://school-df2e7-default-rtdb.firebaseio.com",
  projectId: "school-df2e7",
  storageBucket: "school-df2e7.firebasestorage.app",
  messagingSenderId: "521256909810",
  appId: "1:521256909810:web:d283a63495eae077b3896b",
  measurementId: "G-HPSCFYR7BM"
};

// Pre-connected Google Apps Script Web App URL (Free SMS Server -> Traccar Android)
export const DEFAULT_APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbztI4wKSuFUQ4yh05BNtqc3sgDPIUAxGOICOy9eKuHhffvx4Oeq6fdkiOkejZBBEhHWIA/exec";

// Optional: Firebase Cloud Functions URL (when deployed on Blaze plan for Custom Auth)
export const DEFAULT_AUTH_BACKEND_URL = "";

export function isCloudConfigured() {
  return Boolean(
    FIREBASE_DB_URL &&
    FIREBASE_DB_URL.startsWith("https://") &&
    !FIREBASE_DB_URL.includes("PASTE_YOUR")
  );
}
