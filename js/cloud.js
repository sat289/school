// =========================================================================
// UNIFIED CLOUD & REAL SMS ENGINE (Firebase RTDB school-df2e7 + Apps Script)
// Preserves all existing Firebase data; connects all servers automatically.
// =========================================================================
import { FIREBASE_DB_URL, DEFAULT_APPS_SCRIPT_URL, DEFAULT_AUTH_BACKEND_URL, isCloudConfigured } from "./cloud-config.js";
import { escapeHTML, sanitizeUrl, sha256, safeKey, checkRateLimit, failRateLimit, clearRateLimit } from "./security.js";

export { isCloudConfigured, escapeHTML, sanitizeUrl, sha256, safeKey, checkRateLimit, failRateLimit, clearRateLimit };

export const DEFAULT_CONFIG = {
  schoolName: "SWAMY HIGH SCHOOL",
  affiliation: "Recognized by State Board • Smart Digital Campus",
  address: "Anjanaya nagar, Kakinada - 533005",
  phone: "9281267188",
  email: "satishkommana630@gmail.com",
  marqueeText: "*** Welcome to Swamy High School Digital Portal! Check Daily Attendance, FA1–SA2 Exam Marks, Homework, Timetable & Notices ***",
  footerText: "Copyright © All Rights Reserved | Powered by STGames",
  logoUrl: "logos/school-logo.jpg",
  bannerUrl: "logos/campus-banner.png",
  appsScriptUrl: DEFAULT_APPS_SCRIPT_URL,
  authBackendUrl: DEFAULT_AUTH_BACKEND_URL
};

const LOCAL_MIRROR_KEY = "swamy_school_mirror_v10";
let activeIdToken = sessionStorage.getItem("st_fb_id_token") || "";
let connectionMode = "checking"; // "server-auth" | "firebase-live" | "local-offline"

export function setFirebaseIdToken(token) {
  activeIdToken = token || "";
  if (token) sessionStorage.setItem("st_fb_id_token", token);
  else sessionStorage.removeItem("st_fb_id_token");
}

export function getFirebaseIdToken() {
  return activeIdToken || sessionStorage.getItem("st_fb_id_token") || "";
}

export function getConnectionMode() {
  return connectionMode;
}

export function getAuthBackendUrl(cfg) {
  return (cfg?.authBackendUrl || localStorage.getItem("st_auth_backend_url") || DEFAULT_AUTH_BACKEND_URL || "").trim().replace(/\/$/, "");
}

// Accurate Indian +91 phone formatter so Traccar never dials wrong country codes
export function formatIndianPhone(phone) {
  const raw = String(phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (raw.startsWith("+")) return "+" + digits;
  if (digits.length === 10) return "+91" + digits;
  if (digits.length === 11 && digits.startsWith("0")) return "+91" + digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return "+" + digits;
  return "+" + digits;
}

function readLocalStore() {
  try { return JSON.parse(localStorage.getItem(LOCAL_MIRROR_KEY) || "{}"); }
  catch { return {}; }
}

function writeLocalStore(store) {
  try { localStorage.setItem(LOCAL_MIRROR_KEY, JSON.stringify(store)); } catch {}
}

function getAtPath(obj, path) {
  if (!path) return obj;
  return path.split("/").filter(Boolean).reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : null), obj);
}

function setAtPath(obj, path, value) {
  const parts = path.split("/").filter(Boolean);
  if (!parts.length) return value;
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!cur[parts[i]] || typeof cur[parts[i]] !== "object") cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  if (value === undefined) delete cur[parts[parts.length - 1]];
  else cur[parts[parts.length - 1]] = value;
  return obj;
}

function dbEndpoint(path) {
  const clean = String(path || "").replace(/^\/+|\/+$/g, "");
  const base = `${FIREBASE_DB_URL.replace(/\/$/, "")}/${clean}.json`;
  const tok = getFirebaseIdToken();
  return tok ? `${base}?auth=${encodeURIComponent(tok)}` : base;
}

export async function cloudGet(path) {
  const local = readLocalStore();
  if (!isCloudConfigured() || !navigator.onLine) {
    connectionMode = "local-offline";
    return getAtPath(local, path);
  }
  try {
    const res = await fetch(dbEndpoint(path), { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      connectionMode = getFirebaseIdToken() ? "server-auth" : "firebase-live";
      if (data !== null) {
        setAtPath(local, path, data);
        writeLocalStore(local);
        return data;
      }
      return null;
    }
    if (res.status === 401 || res.status === 403) {
      connectionMode = "permission-denied";
      return getAtPath(local, path);
    }
    throw new Error("Cloud read failed (" + res.status + ")");
  } catch {
    connectionMode = "local-offline";
    return getAtPath(local, path);
  }
}

export async function cloudSet(path, data) {
  const local = readLocalStore();
  setAtPath(local, path, data);
  writeLocalStore(local);

  if (!isCloudConfigured() || !navigator.onLine) {
    connectionMode = "local-offline";
    return data;
  }
  const res = await fetch(dbEndpoint(path), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (res.ok) {
    connectionMode = getFirebaseIdToken() ? "server-auth" : "firebase-live";
    return await res.json();
  }
  if (res.status === 401 || res.status === 403) {
    connectionMode = "permission-denied";
    throw new Error("Firebase permission denied (401). Publish firebase-rules-spark.json in Firebase Console -> Realtime Database -> Rules.");
  }
  throw new Error("Cloud save failed (" + res.status + ")");
}

export async function cloudPush(path, data) {
  const genId = "k_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
  if (!isCloudConfigured() || !navigator.onLine) {
    connectionMode = "local-offline";
    const local = readLocalStore();
    setAtPath(local, `${path}/${genId}`, data);
    writeLocalStore(local);
    return { name: genId };
  }
  const res = await fetch(dbEndpoint(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (res.ok) {
    connectionMode = getFirebaseIdToken() ? "server-auth" : "firebase-live";
    const out = await res.json();
    const local = readLocalStore();
    setAtPath(local, `${path}/${out.name || genId}`, data);
    writeLocalStore(local);
    return out;
  }
  if (res.status === 401 || res.status === 403) {
    connectionMode = "permission-denied";
    throw new Error("Firebase permission denied (401). Publish firebase-rules-spark.json in Firebase Console.");
  }
  throw new Error("Cloud push failed (" + res.status + ")");
}

export async function cloudDelete(path) {
  const local = readLocalStore();
  setAtPath(local, path, undefined);
  writeLocalStore(local);

  if (!isCloudConfigured() || !navigator.onLine) {
    connectionMode = "local-offline";
    return;
  }
  const res = await fetch(dbEndpoint(path), { method: "DELETE" });
  if (res.ok) {
    connectionMode = getFirebaseIdToken() ? "server-auth" : "firebase-live";
    return;
  }
  if (res.status === 401 || res.status === 403) {
    connectionMode = "permission-denied";
    throw new Error("Firebase permission denied (401). Publish firebase-rules-spark.json.");
  }
}

export function toList(obj) {
  if (!obj || typeof obj !== "object") return [];
  return Object.entries(obj)
    .filter(([, v]) => v && typeof v === "object")
    .map(([k, v]) => ({ _key: k, ...v }));
}

export function normalizeStudent(s) {
  const className = String(s.className ?? s.class ?? "10").trim();
  const roll = String(s.roll ?? s.rollNumber ?? "1").trim();
  const classId = s.classId || `CLS${className.toUpperCase()}-${roll.padStart(2, "0")}`;
  return {
    ...s,
    className,
    roll,
    classId,
    name: String(s.name || "Student").trim(),
    phone: String(s.phone || s.number || "").trim(),
    parentName: String(s.parentName || "").trim(),
    photo: s.photo || "",
    remarks: s.remarks || ""
  };
}

// Load School Config (Firebase publicConfig/schoolConfig -> data/school-config.json -> DEFAULT_CONFIG)
export async function loadSchoolConfig() {
  let fileCfg = {};
  try {
    const res = await fetch(`./data/school-config.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) fileCfg = await res.json();
  } catch {}

  let cloudCfg = null;
  if (isCloudConfigured() && navigator.onLine) {
    try {
      const r1 = await fetch(dbEndpoint("publicConfig"), { cache: "no-store" });
      if (r1.ok) cloudCfg = await r1.json();
      if (!cloudCfg) {
        const r2 = await fetch(dbEndpoint("schoolConfig"), { cache: "no-store" });
        if (r2.ok) cloudCfg = await r2.json();
      }
      if (cloudCfg) connectionMode = getFirebaseIdToken() ? "server-auth" : "firebase-live";
    } catch {}
  }

  const merged = { ...DEFAULT_CONFIG, ...fileCfg, ...(cloudCfg || {}) };
  if (!merged.appsScriptUrl) merged.appsScriptUrl = DEFAULT_APPS_SCRIPT_URL;
  return merged;
}

// Load SMS Server Config (Apps Script URL + Traccar Token stored in Firebase smsConfig, never in GitHub source)
export async function loadSmsConfig(cfg) {
  let smsCfg = null;
  try { smsCfg = await cloudGet("smsConfig"); } catch {}
  // Also preserve legacy traccarToken from existing Firebase schoolConfig if user saved it there earlier
  let legacyTok = "";
  if (!smsCfg?.traccarToken) {
    try {
      const legacy = await cloudGet("schoolConfig");
      if (legacy?.traccarToken) legacyTok = legacy.traccarToken;
    } catch {}
  }
  return {
    appsScriptUrl: (smsCfg?.appsScriptUrl || cfg?.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL || "").trim(),
    traccarToken: (smsCfg?.traccarToken || cfg?.traccarToken || legacyTok || "").trim()
  };
}

export async function saveSmsConfig(smsObj) {
  const payload = {
    appsScriptUrl: String(smsObj.appsScriptUrl || DEFAULT_APPS_SCRIPT_URL).trim(),
    traccarToken: String(smsObj.traccarToken || "").trim(),
    updatedAt: new Date().toISOString()
  };
  await cloudSet("smsConfig", payload);
  return payload;
}

// Push Traccar Token directly into Google Apps Script Script Properties (one-click from mobile Admin!)
export async function syncTokenToAppsScript(appsScriptUrl, traccarToken) {
  if (!appsScriptUrl || !traccarToken) return { ok: false, error: "URL or Token missing" };
  try {
    const res = await fetch(appsScriptUrl.trim(), {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: "saveToken", token: traccarToken.trim() })
    });
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { ok: Boolean(data.success), data };
    }
    return { ok: false, error: "HTTP " + res.status };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

// Live Ping for all connected servers (Firebase RTDB + Apps Script SMS Server + Optional Cloud Functions)
export async function pingAllServers(cfg) {
  const results = {
    firebase: { ok: false, detail: "Checking..." },
    appsScript: { ok: false, detail: "Checking...", tokenOnScript: false },
    traccarToken: { ok: false, detail: "Checking..." },
    cloudFunctions: { ok: false, detail: "Optional (Not deployed)" }
  };

  // 1. Firebase RTDB Read + Write check
  try {
    const res = await fetch(dbEndpoint("_health/lastPing"), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ at: new Date().toISOString() })
    });
    if (res.ok) {
      results.firebase = { ok: true, detail: "Connected (Read & Write Active — school-df2e7)" };
      connectionMode = getFirebaseIdToken() ? "server-auth" : "firebase-live";
    } else {
      results.firebase = { ok: false, detail: `Permission Denied (HTTP ${res.status}) — Publish firebase-rules-spark.json` };
      connectionMode = "permission-denied";
    }
  } catch (err) {
    results.firebase = { ok: false, detail: "Network Error: " + err.message };
  }

  // 2. SMS Config & Traccar Token check
  const smsCfg = await loadSmsConfig(cfg);
  const hasCloudTok = Boolean(smsCfg.traccarToken);

  // 3. Google Apps Script Health Ping
  if (smsCfg.appsScriptUrl && smsCfg.appsScriptUrl.startsWith("https://")) {
    try {
      const r = await fetch(`${smsCfg.appsScriptUrl}?action=ping&t=${Date.now()}`, { cache: "no-store" });
      if (r.ok) {
        const j = await r.json().catch(() => ({}));
        results.appsScript = {
          ok: true,
          tokenOnScript: Boolean(j.tokenConfigured),
          detail: j.ok ? `Online (${j.service || "Apps Script"})` : "Online (Redeploy updated backend/Code.gs for full status)"
        };
      } else {
        results.appsScript = { ok: false, detail: `Apps Script HTTP ${r.status} — Check Web App Access: Anyone` };
      }
    } catch {
      results.appsScript = { ok: true, detail: "URL Configured (CORS opaque — use Send Real Test SMS to verify)" };
    }
  } else {
    results.appsScript = { ok: false, detail: "Google Apps Script Web App URL not set" };
  }

  results.traccarToken = (hasCloudTok || results.appsScript.tokenOnScript)
    ? { ok: true, detail: results.appsScript.tokenOnScript ? "Stored in Apps Script & Cloud" : "Saved in Firebase Cloud (smsConfig)" }
    : { ok: false, detail: "Not saved yet — Paste your Traccar SMS Gateway Token below" };

  // 4. Optional Cloud Functions check
  const authUrl = getAuthBackendUrl(cfg);
  if (authUrl) {
    results.cloudFunctions = { ok: true, detail: "Configured: " + authUrl };
  }

  return results;
}

export function applyInstitutionHeader(cfg) {
  const logo = sanitizeUrl(cfg.logoUrl) || "logos/school-logo.jpg";
  const banner = sanitizeUrl(cfg.bannerUrl) || "logos/campus-banner.png";
  document.querySelectorAll("[data-inst-logo]").forEach(el => {
    el.src = logo;
    el.onerror = () => { el.src = "logos/default-logo.svg"; };
  });
  document.querySelectorAll("[data-inst-banner]").forEach(el => {
    el.src = banner;
    el.onerror = () => { el.src = "logos/default-banner.svg"; };
  });
  document.querySelectorAll("[data-inst-name]").forEach(el => (el.textContent = cfg.schoolName || DEFAULT_CONFIG.schoolName));
  document.querySelectorAll("[data-inst-sub]").forEach(el => (el.textContent = cfg.affiliation || DEFAULT_CONFIG.affiliation));
  document.querySelectorAll("[data-inst-contact]").forEach(el => {
    el.textContent = `${cfg.address || ""} | Email: ${cfg.email || ""} | Ph: ${cfg.phone || ""}`;
  });
  document.querySelectorAll("[data-inst-marquee]").forEach(el => (el.textContent = cfg.marqueeText || DEFAULT_CONFIG.marqueeText));
  document.querySelectorAll("[data-inst-footer]").forEach(el => (el.textContent = cfg.footerText || DEFAULT_CONFIG.footerText));
  if (cfg.schoolName && !document.title.includes("Admin")) {
    document.title = cfg.schoolName + " — Smart Portal";
  }
}

export function updateConnectionBadge(elId = "connStatusBadge") {
  const badge = document.getElementById(elId);
  if (!badge) return;
  if (!navigator.onLine) {
    badge.className = "conn-badge demo";
    badge.innerHTML = `<span class="conn-dot"></span>Offline`;
  } else if (connectionMode === "server-auth") {
    badge.className = "conn-badge live";
    badge.innerHTML = `<span class="conn-dot"></span>Server Auth Live`;
  } else if (connectionMode === "firebase-live") {
    badge.className = "conn-badge live";
    badge.innerHTML = `<span class="conn-dot"></span>Firebase Live`;
  } else if (connectionMode === "permission-denied") {
    badge.className = "conn-badge demo";
    badge.innerHTML = `<span class="conn-dot"></span>Publish Rules`;
  } else {
    badge.className = "conn-badge demo";
    badge.innerHTML = `<span class="conn-dot"></span>Connecting...`;
  }
}

export function showToast(msg, type = "info") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = "toast toast-" + type;
  clearTimeout(window._t);
  window._t = setTimeout(() => el.classList.add("hidden"), 4500);
}

export function bindPasswordToggles(container = document) {
  container.querySelectorAll(".pass-toggle").forEach(btn => {
    btn.onclick = () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "🙈" : "🫥";
      btn.title = isHidden ? "Hide" : "Show";
    };
  });
}

export function animateCounters(container = document) {
  container.querySelectorAll("[data-count-to]").forEach(el => {
    const raw = String(el.dataset.countTo || "0");
    const suffix = el.dataset.countSuffix || "";
    const target = parseFloat(raw);
    if (isNaN(target)) { el.textContent = raw + suffix; return; }
    const isFloat = raw.includes(".");
    const duration = 420;
    const start = performance.now();
    const step = now => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const val = target * eased;
      el.textContent = (isFloat ? val.toFixed(1) : Math.round(val)) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

export function confirmAction(title, message) {
  const modal = document.getElementById("confirmModal");
  if (!modal) return Promise.resolve(window.confirm(`${title}\n\n${message}`));
  return new Promise(resolve => {
    document.getElementById("confirmTitle").textContent = title;
    document.getElementById("confirmMsg").textContent = message;
    modal.classList.remove("hidden");
    const cleanup = ans => { modal.classList.add("hidden"); resolve(ans); };
    document.getElementById("confirmOkBtn").onclick = () => cleanup(true);
    document.getElementById("confirmCancelBtn").onclick = () => cleanup(false);
  });
}

export function exportCSV(filename, headers, rows) {
  const lines = [headers.map(h => `"${String(h).replace(/"/g, '""')}"`).join(",")];
  for (const r of rows) {
    const vals = Array.isArray(r) ? r : headers.map(h => r[h] ?? "");
    lines.push(vals.map(v => `"${String(v ?? "").replace(/"/g, '""')}"`).join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  showToast("✅ Exported " + filename, "success");
}

export function compressImage(file, maxWidth = 800, quality = 0.78) {
  return new Promise((resolve, reject) => {
    if (file.type === "image/svg+xml") {
      const r = new FileReader();
      r.onload = e => resolve(e.target.result);
      r.onerror = reject;
      r.readAsDataURL(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outMime = file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(outMime, quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export async function uploadImageToCloud(file, cfg, maxWidth = 720) {
  if (cfg?.cloudinaryCloud && cfg?.cloudinaryPreset) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", cfg.cloudinaryPreset);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudinaryCloud}/image/upload`, { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok || !data.secure_url) throw new Error("Cloudinary image upload failed");
    return data.secure_url;
  }
  return await compressImage(file, maxWidth, 0.76);
}

export async function uploadFileToCloud(file, cfg) {
  if (cfg?.cloudinaryCloud && cfg?.cloudinaryPreset) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("upload_preset", cfg.cloudinaryPreset);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${cfg.cloudinaryCloud}/auto/upload`, { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok || !data.secure_url) throw new Error("Cloudinary file upload failed");
    return data.secure_url;
  }
  if (file.size > 1.5 * 1024 * 1024) {
    throw new Error("File is over 1.5MB. Paste a Google Drive share link instead.");
  }
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = e => resolve(e.target.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

// =========================================================================
// REAL SMS DISPATCHER (Reads Real Delivery Result + +91 Phone Formatting)
// =========================================================================
export async function sendCloudSMS(phone, message, type, cfg) {
  const formattedPhone = formatIndianPhone(phone);
  if (!formattedPhone) {
    return { ok: false, status: "Invalid phone number", to: "" };
  }

  let status = "SMS Server Not Configured";
  let ok = false;
  const backendUrl = getAuthBackendUrl(cfg);

  if (backendUrl && getFirebaseIdToken()) {
    try {
      const res = await fetch(`${backendUrl}/sms/dispatch`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getFirebaseIdToken()}`
        },
        body: JSON.stringify({ phone: formattedPhone, message: String(message), type })
      });
      ok = res.ok;
      status = ok ? `Sent via Secure Backend (${formattedPhone})` : `Backend SMS Error (${res.status})`;
    } catch {
      status = "Backend Unreachable";
    }
  } else {
    const smsCfg = await loadSmsConfig(cfg);
    const scriptUrl = smsCfg.appsScriptUrl;
    const token = smsCfg.traccarToken;

    if (scriptUrl && scriptUrl.startsWith("https://")) {
      const payloadStr = JSON.stringify({
        action: "sendSMS",
        phone: formattedPhone,
        message: String(message),
        token: token || ""
      });

      // Attempt 1: Standard CORS simple POST (Google Apps Script returns JSON result!)
      try {
        const res = await fetch(scriptUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: payloadStr
        });
        if (res.ok) {
          const data = await res.json().catch(() => null);
          if (data && data.success === true) {
            ok = true;
            status = `✅ Delivered to Traccar (${formattedPhone})`;
          } else if (data && data.success === false) {
            ok = false;
            status = `❌ ${data.error || "Traccar rejected request"}`;
          } else {
            ok = true;
            status = `Dispatched to Apps Script (${formattedPhone})`;
          }
        } else {
          status = `Apps Script HTTP ${res.status}`;
        }
      } catch {
        // Attempt 2: Fallback no-cors POST if browser blocks 302 redirect CORS
        try {
          await fetch(scriptUrl, {
            method: "POST",
            mode: "no-cors",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: payloadStr
          });
          ok = true;
          status = `Sent to SMS Gateway (${formattedPhone})`;
        } catch {
          ok = false;
          status = "Network Error sending SMS";
        }
      }
    }
  }

  try {
    await cloudPush("smsLogs", {
      time: new Date().toLocaleString(),
      phone: formattedPhone,
      type,
      message,
      status
    });
  } catch {}
  return { ok, status, to: formattedPhone };
}

export function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

export async function logActivity(actor, role, action) {
  try {
    await cloudPush("auditLogs", {
      time: new Date().toLocaleString(),
      ts: Date.now(),
      actor,
      role,
      action
    });
  } catch {}
}
