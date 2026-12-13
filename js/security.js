// =========================================================================
// SECURITY UTILITIES — XSS Sanitization, URL Guard, Rate Limiter, Validators
// =========================================================================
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
  if (
    s.startsWith("https://") ||
    s.startsWith("data:image/") ||
    s.startsWith("data:application/pdf") ||
    s.startsWith("data:text/") ||
    s.startsWith("logos/")
  ) {
    return s;
  }
  return "";
}

export function safeKey(str = "") {
  return String(str).trim().replace(/[.#$/[\]\s]+/g, "_");
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000;

export function checkRateLimit(key) {
  const d = JSON.parse(sessionStorage.getItem("rl_" + key) || '{"c":0,"u":0}');
  if (Date.now() < d.u) {
    return { ok: false, msg: `Too many failed attempts. Please wait ${Math.ceil((d.u - Date.now()) / 1000)}s.` };
  }
  return { ok: true };
}

export function failRateLimit(key) {
  const d = JSON.parse(sessionStorage.getItem("rl_" + key) || '{"c":0,"u":0}');
  d.c += 1;
  if (d.c >= MAX_ATTEMPTS) {
    d.u = Date.now() + LOCKOUT_MS;
    d.c = 0;
  }
  sessionStorage.setItem("rl_" + key, JSON.stringify(d));
}

export function clearRateLimit(key) {
  sessionStorage.removeItem("rl_" + key);
}

export function startIdleLogout(onTimeout, minutes = 30) {
  let timer;
  const reset = () => {
    clearTimeout(timer);
    timer = setTimeout(onTimeout, minutes * 60 * 1000);
  };
  ["click", "keydown", "mousemove", "touchstart"].forEach(ev =>
    window.addEventListener(ev, reset, { passive: true })
  );
  reset();
}

export function generateClassId(className, roll, existingStudents = []) {
  const clsClean = String(className).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const rollPad = String(roll).trim().padStart(2, "0").replace(/[^A-Z0-9]/g, "");
  let candidate = `CLS${clsClean}-${rollPad}`;
  let suffix = 1;
  const taken = new Set(existingStudents.map(s => String(s.classId || "").toUpperCase()));
  while (taken.has(candidate.toUpperCase())) {
    candidate = `CLS${clsClean}-${rollPad}-${suffix++}`;
  }
  return candidate;
}

export function validateStudentUniqueness(students, { classId, className, roll, ignoreKey = null }) {
  const cid = String(classId || "").trim().toLowerCase();
  const cls = String(className || "").trim().toLowerCase();
  const rl = String(roll || "").trim().toLowerCase();
  if (!cid) return "Class ID is required.";
  if (!cls) return "Class is required.";
  if (!rl) return "Roll Number is required.";

  for (const s of students) {
    if (ignoreKey && s._key === ignoreKey) continue;
    if (String(s.classId || "").trim().toLowerCase() === cid) {
      return `Duplicate Class ID "${classId}" already assigned to ${s.name}.`;
    }
    if (
      String(s.className || "").trim().toLowerCase() === cls &&
      String(s.roll || "").trim().toLowerCase() === rl
    ) {
      return `Roll Number ${roll} already exists in Class ${className} (${s.name}).`;
    }
  }
  return null;
}
