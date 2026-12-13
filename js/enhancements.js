
/* ST School Portal — optional UX enhancements; does not replace the original UI. */
(() => {
  "use strict";
  if (window.__stPortalEnhancementsLoaded) return;
  window.__stPortalEnhancementsLoaded = true;

  const addStyle = () => {
    if (!document.querySelector('link[data-st-enhancements]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "./css/enhancements.css";
      link.dataset.stEnhancements = "true";
      document.head.appendChild(link);
    }
  };

  const addProgress = () => {
    const bar = document.createElement("div");
    bar.className = "st-progress-line";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
    const update = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      bar.style.width = (max > 0 ? (scrollY / max) * 100 : 0) + "%";
    };
    addEventListener("scroll", update, { passive: true });
    addEventListener("resize", update);
    update();
  };

  const addBackToTop = () => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "st-back-top";
    btn.textContent = "↑";
    btn.setAttribute("aria-label", "Back to top");
    btn.title = "Back to top";
    btn.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
    document.body.appendChild(btn);
    const update = () => btn.classList.toggle("is-visible", scrollY > 360);
    addEventListener("scroll", update, { passive: true });
    update();
  };

  const networkNotice = () => {
    const note = document.createElement("div");
    note.className = "st-network-note";
    note.setAttribute("role", "status");
    note.setAttribute("aria-live", "polite");
    document.body.appendChild(note);
    let timer;
    const show = msg => {
      note.textContent = msg;
      note.classList.add("is-visible");
      clearTimeout(timer);
      timer = setTimeout(() => note.classList.remove("is-visible"), 3200);
    };
    addEventListener("offline", () => show("You are offline. Cloud updates may be unavailable."));
    addEventListener("online", () => show("Connection restored."));
  };

  const keyboardSupport = () => {
    addEventListener("keydown", e => {
      if (e.key !== "Escape") return;
      document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(el => el.classList.add("hidden"));
      document.querySelectorAll(".side-drawer.open").forEach(el => el.classList.remove("open"));
      const overlay = document.getElementById("drawerOverlay");
      if (overlay) overlay.classList.remove("show");
    });
  };

  const start = () => {
    addStyle();
    addProgress();
    addBackToTop();
    networkNotice();
    keyboardSupport();
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  } else start();
})();
