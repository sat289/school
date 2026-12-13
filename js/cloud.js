import { FIREBASE_DB_URL, isCloudConfigured } from "./cloud-config.js";

export { isCloudConfigured };

export const DEFAULT_CONFIG = {
  schoolName: "SWAMY HIGH SCHOOL",
  affiliation: "Recognized by State Board • Smart Digital Campus",
  address: "Main Road, Kakinada - 533001",
  phone: "9281267188",
  email: "info@schoolportal.in",
  marqueeText: "*** Welcome to the Digital School Portal! Check Daily Attendance, Exam Marks, Homework Files & Photo Gallery ***",
  footerText: "Copyright © All Rights Reserved | Powered by STGames",
  logoUrl: "logos/default-logo.svg",
  bannerUrl: "logos/default-banner.svg",
  teacherUsernames: ["teacher", "principal"],
  teacherPassHash: "", // initialized to sha256("school143")
  studentPassHash: "", // initialized to sha256("webcap")
  adminUser: "stgames",
  adminPassHash: "",   // initialized to sha256("stgames143")
  appsScriptUrl: "",
  traccarToken: "",
  cloudinaryCloud: "",
  cloudinaryPreset: ""
};

export function escapeHTML(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(url = "") {
  const s = String(url).trim();
  if (!s) return "";
  if (s.startsWith("https://") || s.startsWith("data:image/") || s.startsWith("logos/")) return s;
  return "";
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

export function showToast(msg, type = "info") {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.className = "toast toast-" + type;
  clearTimeout(window._t);
  window._t = setTimeout(() => el.classList.add("hidden"), 4500);
}

// ==========================================================
// FIREBASE REALTIME DATABASE REST API (100% REAL CLOUD)
// ==========================================================
export async function cloudGet(path) {
  if (!isCloudConfigured()) throw new Error("Firebase Database URL not configured in js/cloud-config.js");
  const res = await fetch(`${FIREBASE_DB_URL.replace(/\/$/, "")}/${path}.json`);
  if (!res.ok) throw new Error("Cloud read failed (" + res.status + ")");
  return await res.json();
}

export async function cloudSet(path, data) {
  if (!isCloudConfigured()) throw new Error("Firebase Database URL not configured in js/cloud-config.js");
  const res = await fetch(`${FIREBASE_DB_URL.replace(/\/$/, "")}/${path}.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error("Cloud save failed (" + res.status + ")");
  return await res.json();
}

export async function cloudPush(path, data) {
  if (!isCloudConfigured()) throw new Error("Firebase Database URL not configured in js/cloud-config.js");
  const res = await fetch(`${FIREBASE_DB_URL.replace(/\/$/, "")}/${path}.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
  if (!res.ok) throw new Error("Cloud push failed (" + res.status + ")");
  return await res.json();
}

export async function cloudDelete(path) {
  if (!isCloudConfigured()) throw new Error("Firebase Database URL not configured in js/cloud-config.js");
  const res = await fetch(`${FIREBASE_DB_URL.replace(/\/$/, "")}/${path}.json`, { method: "DELETE" });
  if (!res.ok) throw new Error("Cloud delete failed (" + res.status + ")");
}

export function toList(obj) {
  if (!obj) return [];
  return Object.entries(obj).map(([k, v]) => ({ _key: k, ...v }));
}

// Load School Config from Firebase Cloud first (saves all passwords, tokens, logo & school details in Cloud)
export async function loadSchoolConfig() {
  const def = { ...DEFAULT_CONFIG };
  def.teacherPassHash = await sha256("school143");
  def.studentPassHash = await sha256("webcap");
  def.adminPassHash = await sha256("stgames143");

  if (isCloudConfigured()) {
    try {
      const cloudCfg = await cloudGet("schoolConfig");
      if (cloudCfg && typeof cloudCfg === "object") {
        return { ...def, ...cloudCfg };
      }
    } catch {}
  }

  try {
    const res = await fetch(`./data/school-config.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const saved = await res.json();
      return { ...def, ...saved };
    }
  } catch {}
  return def;
}

// Helper: Bind 🫥 (hidden) / 🙈 (visible) password toggles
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

export function applyInstitutionHeader(cfg) {
  const logo = sanitizeUrl(cfg.logoUrl) || "logos/default-logo.svg";
  const banner = sanitizeUrl(cfg.bannerUrl) || "logos/default-banner.svg";
  document.querySelectorAll("[data-inst-logo]").forEach(el => (el.src = logo));
  document.querySelectorAll("[data-inst-banner]").forEach(el => (el.src = banner));
  document.querySelectorAll("[data-inst-name]").forEach(el => (el.textContent = cfg.schoolName));
  document.querySelectorAll("[data-inst-sub]").forEach(el => (el.textContent = cfg.affiliation));
  document.querySelectorAll("[data-inst-contact]").forEach(el => {
    el.textContent = `${cfg.address} | Email: ${cfg.email} | Ph: ${cfg.phone}`;
  });
  document.querySelectorAll("[data-inst-marquee]").forEach(el => (el.textContent = cfg.marqueeText));
  document.querySelectorAll("[data-inst-footer]").forEach(el => (el.textContent = cfg.footerText));
  if (cfg.schoolName) document.title = cfg.schoolName + " — Smart Portal";
}

// Compress image cleanly on mobile
export function compressImage(file, maxWidth = 800, quality = 0.74) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = ev => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Auto-upload image to Cloudinary if set in STGames Admin, else save compressed directly to Firebase Cloud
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
  return await compressImage(file, maxWidth, 0.72);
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
    throw new Error("File > 1.5MB. Paste a Google Drive link or add free Cloudinary in STGames Admin.");
  }
  return await new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = e => resolve(e.target.result);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

// Free SMS Dispatcher via Google Apps Script + Traccar SMS Gateway
export async function sendCloudSMS(phone, message, type, cfg) {
  let status = "Apps Script URL Not Set";
  let ok = false;
  if (cfg?.appsScriptUrl && cfg.appsScriptUrl.startsWith("https://")) {
    try {
      // Use text/plain;charset=utf-8 so browser no-cors POST never drops the body to Google Apps Script
      await fetch(cfg.appsScriptUrl.trim(), {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "sendSMS",
          phone: String(phone).trim(),
          message: String(message),
          token: String(cfg.traccarToken || "").trim()
        })
      });
      status = "Sent to SMS Gateway";
      ok = true;
    } catch (err) {
      status = "SMS Gateway Error";
    }
  }
  try {
    await cloudPush("smsLogs", { time: new Date().toLocaleString(), phone, type, message, status });
  } catch {}
  return { ok, status };
}

// Brute-force login limiter (5 failed attempts -> 60s lockout)
export function checkRateLimit(key) {
  const d = JSON.parse(sessionStorage.getItem("rl_" + key) || '{"c":0,"u":0}');
  if (Date.now() < d.u) return { ok: false, msg: `Too many failed attempts. Wait ${Math.ceil((d.u - Date.now()) / 1000)}s.` };
  return { ok: true };
}
export function failRateLimit(key) {
  const d = JSON.parse(sessionStorage.getItem("rl_" + key) || '{"c":0,"u":0}');
  d.c += 1;
  if (d.c >= 5) { d.u = Date.now() + 60000; d.c = 0; }
  sessionStorage.setItem("rl_" + key, JSON.stringify(d));
}
export function clearRateLimit(key) { sessionStorage.removeItem("rl_" + key); }
