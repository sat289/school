// ==========================================================
// HIGH-SECURITY MODULE: XSS Protection, Rate Limiting, Idle Timeout
// ==========================================================
export function escapeHTML(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(url = "") {
  const trimmed = String(url).trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:image/") ||
    trimmed.startsWith("logos/")
  ) {
    return trimmed;
  }
  return "";
}

// Brute-force login protection (5 failed attempts -> 60s lockout)
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 60 * 1000;

export function checkRateLimit(key) {
  const data = JSON.parse(sessionStorage.getItem("rl_" + key) || '{"count":0,"until":0}');
  if (Date.now() < data.until) {
    const secs = Math.ceil((data.until - Date.now()) / 1000);
    return { allowed: false, message: `Too many failed attempts. Try again in ${secs}s.` };
  }
  return { allowed: true };
}

export function recordFailedAttempt(key) {
  const data = JSON.parse(sessionStorage.getItem("rl_" + key) || '{"count":0,"until":0}');
  data.count += 1;
  if (data.count >= MAX_ATTEMPTS) {
    data.until = Date.now() + LOCKOUT_MS;
    data.count = 0;
  }
  sessionStorage.setItem("rl_" + key, JSON.stringify(data));
}

export function clearRateLimit(key) {
  sessionStorage.removeItem("rl_" + key);
}

// Auto-logout after 20 minutes of inactivity on Teacher/Admin pages
export function startIdleLogout(onTimeout, minutes = 20) {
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
