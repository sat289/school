// =========================================================================
// REAL CLOUD DATABASE CONFIG (Pre-Connected to school-df2e7)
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

export function isCloudConfigured() {
  return FIREBASE_DB_URL && FIREBASE_DB_URL.startsWith("https://") && !FIREBASE_DB_URL.includes("PASTE_YOUR");
}
