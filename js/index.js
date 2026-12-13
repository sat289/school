import {
  loadSchoolConfig, applyInstitutionHeader, bindPasswordToggles,
  getConnectionMode, checkRateLimit, failRateLimit, clearRateLimit
} from "./cloud.js";
import { loginTeacher, loginStudent, loginParent, ensureInitialDemoDataIfEmpty } from "./auth.js";
import { initPWA } from "./pwa.js";

function setFieldError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!msg) { el.textContent = ""; el.classList.add("hidden"); }
  else { el.textContent = msg; el.classList.remove("hidden"); }
}

(async () => {
  initPWA();
  bindPasswordToggles();
  const cfg = await loadSchoolConfig();
  applyInstitutionHeader(cfg);

  await ensureInitialDemoDataIfEmpty().catch(() => {});
  const banner = document.getElementById("authModeBanner");
  if (banner && getConnectionMode() === "permission-denied") {
    banner.innerHTML = `<strong>Firebase Rules Setup Needed:</strong> Open Firebase Console → Realtime Database → Rules and publish <code>firebase-rules-spark.json</code> to activate live cloud sync.`;
    banner.classList.remove("hidden");
  }
})();

["tUser", "tPass"].forEach(id => document.getElementById(id)?.addEventListener("input", () => setFieldError("tLoginErr", "")));
["sClassId", "sPass"].forEach(id => document.getElementById(id)?.addEventListener("input", () => setFieldError("sLoginErr", "")));
["pClassId", "pPhone", "pPass"].forEach(id => document.getElementById(id)?.addEventListener("input", () => setFieldError("pLoginErr", "")));

document.getElementById("teacherLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  setFieldError("tLoginErr", "");
  const rl = checkRateLimit("teacher");
  if (!rl.ok) return setFieldError("tLoginErr", rl.msg);
  const btn = document.getElementById("tLoginBtn");
  btn.disabled = true; btn.textContent = "VERIFYING...";
  try {
    await loginTeacher(document.getElementById("tUser").value, document.getElementById("tPass").value);
    clearRateLimit("teacher");
    window.location.href = "teacher.html";
  } catch (err) {
    failRateLimit("teacher");
    setFieldError("tLoginErr", err.message);
  } finally {
    btn.disabled = false; btn.textContent = "LOGIN";
  }
});

document.getElementById("studentLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  setFieldError("sLoginErr", "");
  const rl = checkRateLimit("student");
  if (!rl.ok) return setFieldError("sLoginErr", rl.msg);
  const btn = document.getElementById("sLoginBtn");
  btn.disabled = true; btn.textContent = "VERIFYING...";
  try {
    await loginStudent(document.getElementById("sClassId").value, document.getElementById("sPass").value);
    clearRateLimit("student");
    window.location.href = "student.html";
  } catch (err) {
    failRateLimit("student");
    setFieldError("sLoginErr", err.message);
  } finally {
    btn.disabled = false; btn.textContent = "LOGIN";
  }
});

document.getElementById("parentLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  setFieldError("pLoginErr", "");
  const rl = checkRateLimit("parent");
  if (!rl.ok) return setFieldError("pLoginErr", rl.msg);
  const btn = document.getElementById("pLoginBtn");
  btn.disabled = true; btn.textContent = "VERIFYING...";
  try {
    await loginParent(document.getElementById("pClassId").value, document.getElementById("pPhone").value, document.getElementById("pPass").value);
    clearRateLimit("parent");
    window.location.href = "parent.html";
  } catch (err) {
    failRateLimit("parent");
    setFieldError("pLoginErr", err.message);
  } finally {
    btn.disabled = false; btn.textContent = "LOGIN";
  }
});
