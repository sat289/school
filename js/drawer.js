// =========================================================================
// Swipe-from-Left Drawer Controller (Original Hub-First Navigation Preserved)
// =========================================================================
export function initSwipeDrawer({ onOpen, onClose } = {}) {
  const drawer = document.getElementById("sideDrawer");
  const overlay = document.getElementById("drawerOverlay");
  const openBtn = document.getElementById("openDrawerBtn");
  const closeBtn = document.getElementById("closeDrawerBtn");

  const open = () => {
    drawer?.classList.add("open");
    overlay?.classList.add("open");
    if (onOpen) onOpen();
  };
  const close = () => {
    drawer?.classList.remove("open");
    overlay?.classList.remove("open");
    if (onClose) onClose();
  };

  if (openBtn) openBtn.onclick = open;
  if (closeBtn) closeBtn.onclick = close;
  if (overlay) overlay.onclick = close;

  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && drawer?.classList.contains("open")) close();
  });

  let startX = 0;
  let startY = 0;
  document.addEventListener("touchstart", e => {
    if (e.touches.length !== 1) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener("touchend", e => {
    if (!e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = Math.abs(e.changedTouches[0].clientY - startY);
    if (dy > 70) return;
    if (startX <= 42 && dx > 60) open();
    else if (drawer?.classList.contains("open") && dx < -60) close();
  }, { passive: true });

  return { open, close };
}
