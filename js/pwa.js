// =========================================================================
// PWA INSTALL, OFFLINE STATUS & SERVICE WORKER UPDATE CONTROLLER
// =========================================================================
let deferredPrompt = null;

export function initPWA() {
  const offlineBar = document.getElementById("offlineBar");
  const updateBar = document.getElementById("updateBar");
  const reloadBtn = document.getElementById("reloadPwaBtn");
  const installBtn = document.getElementById("installPwaBtn");

  const syncOnline = () => {
    if (!offlineBar) return;
    offlineBar.classList.toggle("hidden", navigator.onLine);
  };
  window.addEventListener("online", syncOnline);
  window.addEventListener("offline", syncOnline);
  syncOnline();

  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.classList.remove("hidden");
  });

  if (installBtn) {
    installBtn.onclick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      installBtn.classList.add("hidden");
    };
  }

  window.addEventListener("appinstalled", () => {
    if (installBtn) installBtn.classList.add("hidden");
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").then(reg => {
      const notifyUpdate = worker => {
        if (!updateBar || !reloadBtn) return;
        updateBar.classList.remove("hidden");
        reloadBtn.onclick = () => worker.postMessage({ type: "SKIP_WAITING" });
      };
      if (reg.waiting) notifyUpdate(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            notifyUpdate(nw);
          }
        });
      });
    }).catch(() => {});

    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });
  }
}

