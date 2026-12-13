import {
  isCloudConfigured, loadSchoolConfig, applyInstitutionHeader,
  cloudGet, toList, sha256, checkRateLimit, failRateLimit, clearRateLimit, bindPasswordToggles
} from "./cloud.js";

let cfg = null;

function setFieldError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!msg) {
    el.textContent = "";
    el.classList.add("hidden");
  } else {
    el.textContent = msg;
    el.classList.remove("hidden");
  }
}

(async () => {
  if (!isCloudConfigured()) {
    document.getElementById("setupAlert").classList.remove("hidden");
  }
  cfg = await loadSchoolConfig();
  applyInstitutionHeader(cfg);
  bindPasswordToggles();
})();

// Clear inline error as soon as user starts typing again
["tUser", "tPass"].forEach(id =>
  document.getElementById(id)?.addEventListener("input", () => setFieldError("tLoginErr", ""))
);
["sClass", "sRoll", "sPass"].forEach(id =>
  document.getElementById(id)?.addEventListener("input", () => setFieldError("sLoginErr", ""))
);

// TEACHER LOGIN
document.getElementById("teacherLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  setFieldError("tLoginErr", "");
  if (!cfg) cfg = await loadSchoolConfig();

  const rl = checkRateLimit("teacher");
  if (!rl.ok) return setFieldError("tLoginErr", rl.msg);

  const user = document.getElementById("tUser").value.trim().toLowerCase();
  const pass = document.getElementById("tPass").value;
  const passHash = await sha256(pass);

  const allowedUsers = (cfg.teacherUsernames || ["teacher"]).map(u => String(u).trim().toLowerCase());
  if (!allowedUsers.includes(user) || passHash !== cfg.teacherPassHash) {
    failRateLimit("teacher");
    return setFieldError("tLoginErr", "Invalid username or password.");
  }

  clearRateLimit("teacher");
  sessionStorage.setItem("st_teacher_session", JSON.stringify({ username: user, at: Date.now() }));
  window.location.href = "teacher.html";
});

// STUDENT LOGIN (Class + Roll Number + Password default "webcap")
document.getElementById("studentLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  setFieldError("sLoginErr", "");
  if (!cfg) cfg = await loadSchoolConfig();

  const rl = checkRateLimit("student");
  if (!rl.ok) return setFieldError("sLoginErr", rl.msg);

  const cls = document.getElementById("sClass").value.trim().toLowerCase();
  const roll = document.getElementById("sRoll").value.trim().toLowerCase();
  const pass = document.getElementById("sPass").value;
  const passHash = await sha256(pass);

  if (passHash !== cfg.studentPassHash) {
    failRateLimit("student");
    return setFieldError("sLoginErr", "Invalid password.");
  }

  if (!isCloudConfigured()) {
    return setFieldError("sLoginErr", "Cloud database is not configured.");
  }

  const btn = document.getElementById("sLoginBtn");
  btn.disabled = true;
  btn.textContent = "CHECKING...";
  try {
    const students = toList(await cloudGet("students"));
    const found = students.find(
      s => String(s.className).toLowerCase() === cls && String(s.roll).toLowerCase() === roll
    );
    if (!found) {
      failRateLimit("student");
      return setFieldError("sLoginErr", "Student not found. Check Class and Roll Number.");
    }
    clearRateLimit("student");
    sessionStorage.setItem("st_student_session", JSON.stringify({ key: found._key, className: found.className, roll: found.roll }));
    window.location.href = "student.html";
  } catch (err) {
    setFieldError("sLoginErr", "Cloud connection error. Check Firebase Rules.");
  } finally {
    btn.disabled = false;
    btn.textContent = "LOGIN";
  }
});
