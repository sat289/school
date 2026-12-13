# Swamy High School Portal — Connected Servers & Real SMS Setup Guide

## 1. Pre-Connected Servers
- **Firebase Realtime Database:** `https://school-df2e7-default-rtdb.firebaseio.com` (pre-wired in `js/cloud-config.js`)
- **Google Apps Script SMS Server:** `https://script.google.com/macros/s/AKfycbztI4wKSuFUQ4yh05BNtqc3sgDPIUAxGOICOy9eKuHhffvx4Oeq6fdkiOkejZBBEhHWIA/exec` (pre-wired in `js/cloud-config.json` & `data/school-config.json`)
- **GitHub Pages Repo:** `https://sat289.github.io/school/`

## 2. Activate Live Firebase & Real SMS in 3 Mobile Steps (100% Free Spark Plan)
1. **Publish Firebase Rules (1 minute):**
   - Open [Firebase Console](https://console.firebase.google.com) → project `school-df2e7` → **Realtime Database → Rules**.
   - Paste the contents of **`firebase-rules-spark.json`** and tap **Publish**.
2. **Update Google Apps Script (`backend/Code.gs`) for Real `+91` SMS Delivery:**
   - Open your Google Sheet → **Extensions → Apps Script**.
   - Replace the code with **`backend/Code.gs`** from this ZIP and tap **Save**.
   - Tap **Deploy → Manage deployments → Edit (pencil icon) → Version: New version → Deploy** (this keeps your exact same Web App URL active).
3. **Save Traccar Token & Send Real Test SMS:**
   - Open `https://sat289.github.io/school/admin.html` (`satish` / `stgames143`).
   - Tap **Security, SMS & Audit Logs**.
   - Confirm your **Google Apps Script Web App URL** is filled in, paste your **Traccar SMS Gateway Token**, and tap **☁️ Save & Connect Real SMS Server**.
   - Tap **📱 Send Real Test SMS** — your Android phone running Traccar SMS Gateway will send the real SMS within a few seconds!

## 3. Demo Login Credentials (Change in `admin.html`)
| Portal | Page | Credentials |
| :--- | :--- | :--- |
| **Admin** | `admin.html` | Username: `satish` • Password: `stgames143` |
| **Teacher** | `index.html` (Purple) | Teacher Name: `satish` or `Ravi Kumar` • Password: `teacher143` |
| **Student** | `index.html` (Orange) | Class ID: `CLS10-01` or `CLS10-02` • Password: `webcap` |
| **Parent** | `index.html` (Blue) | Child Class ID: `CLS10-01` • Mobile: `9281267188` • Password: `webcap` |

## 4. Optional Production Security Upgrade (Firebase Blaze Plan)
If you later upgrade Firebase to the Blaze plan and have access to Firebase CLI:
1. Deploy `backend/functions` (`firebase functions:secrets:set TRACCAR_TOKEN` then `firebase deploy --only functions --project school-df2e7`).
2. Paste the deployed Cloud Function URL in `admin.html` → **Security, SMS & Audit Logs**.
3. Switch Firebase Realtime Database Rules from `firebase-rules-spark.json` to **`firebase-rules.json`** for strict server-enforced Custom Auth isolation.
