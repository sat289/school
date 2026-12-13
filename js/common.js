import { db, ref, onValue, isFirebaseConfigured } from "./cloud.js";
import { sanitizeUrl } from "./security.js";

export function subscribeSchoolBranding(onUpdate) {
  const defaultBrand = {
    schoolName: "School Portal",
    tagline: "Connected Cloud Attendance, Marks & Resources",
    logoUrl: "logos/default-logo.svg"
  };
  applyBrandToDOM(defaultBrand);

  if (!isFirebaseConfigured()) {
    if (onUpdate) onUpdate(defaultBrand);
    return;
  }

  onValue(ref(db, "schoolConfig"), snap => {
    const cfg = { ...defaultBrand, ...(snap.val() || {}) };
    applyBrandToDOM(cfg);
    if (onUpdate) onUpdate(cfg);
  });
}

function applyBrandToDOM(cfg) {
  const safeLogo = sanitizeUrl(cfg.logoUrl) || "logos/default-logo.svg";
  document.querySelectorAll("[data-school-name]").forEach(el => (el.textContent = cfg.schoolName));
  document.querySelectorAll("[data-school-tagline]").forEach(el => (el.textContent = cfg.tagline));
  document.querySelectorAll("[data-school-logo]").forEach(el => (el.src = safeLogo));
  document.title = cfg.schoolName + " — Cloud Portal";
}
