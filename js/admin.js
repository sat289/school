import { initSwipeDrawer } from "./drawer.js";
import { initPWA } from "./pwa.js";
import {
  loadSchoolConfig, applyInstitutionHeader, updateConnectionBadge, getConnectionMode, getAuthBackendUrl,
  cloudGet, cloudSet, cloudPush, cloudDelete, toList, normalizeStudent,
  uploadImageToCloud, escapeHTML, sanitizeUrl, showToast, animateCounters,
  confirmAction, bindPasswordToggles, checkRateLimit, failRateLimit, clearRateLimit,
  logActivity, safeKey, sendCloudSMS, loadSmsConfig, saveSmsConfig, syncTokenToAppsScript, pingAllServers, formatIndianPhone
} from "./cloud.js";
import { generateClassId, validateStudentUniqueness, startIdleLogout } from "./security.js";
import {
  getSession, loginAdmin, logoutSession, changeOwnPassword, setAccountPassword,
  getAdminUsernamePreview, ensureInitialDemoDataIfEmpty
} from "./auth.js";
import { renderMarksManager, getAllExams, computeTableAnalytics } from "./marks-engine.js";
import { renderAttendanceManager } from "./attendance-engine.js";
import { renderGitHubDeployer } from "./github-deployer.js";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const state = {
  cfg: {},
  teachers: [],
  students: [],
  parents: [],
  classesList: [],
  attendance: [],
  examTables: {},
  customExams: [],
  homework: [],
  files: [],
  timetable: [],
  notices: [],
  smsLogs: [],
  auditLogs: [],
  page: "hub",
  stSearch: "",
  stFilterClass: "All"
};

const MENU = [
  {
    cat: "People & Classes",
    items: [
      { id: "teachers", icon: "👨‍🏫", label: "Teachers Management", desc: "Add, edit, activate/disable, assign classes & reset passwords" },
      { id: "students", icon: "👥", label: "Students Management", desc: "Add, edit, delete students, Class IDs & password resets" },
      { id: "classes", icon: "🏫", label: "Classes Management", desc: "Create & manage school classes and sections" },
      { id: "parents", icon: "👨‍👩‍👧", label: "Parent Accounts", desc: "Link parent accounts securely to children & reset passwords" }
    ]
  },
  {
    cat: "Academics",
    items: [
      { id: "marks", icon: "📝", label: "Examinations & Marks", desc: "Manage FA1–SA2 & custom exams, subjects & marks tables" },
      { id: "attendance", icon: "✅", label: "Attendance Overview", desc: "Daily, monthly & student-wise attendance across all classes" },
      { id: "notices", icon: "📢", label: "Notices, Homework & Timetable", desc: "Manage announcements, homework & class timetables" }
    ]
  },
  {
    cat: "Branding, Cloud & Tools",
    items: [
      { id: "branding", icon: "🎨", label: "School Details & Branding", desc: "Update school name, logo, banner, address & marquee" },
      { id: "backup", icon: "💾", label: "Backup & Restore", desc: "Download full JSON database backup or restore safely" },
      { id: "security", icon: "🔐", label: "Security, SMS & Audit Logs", desc: "Admin login, Cloud Function URL, SMS config & activity logs" },
      { id: "github", icon: "🐙", label: "GitHub Admin Tools", desc: "Repo browser, code editor, file upload & ZIP deploy" }
    ]
  }
];

initPWA();
const drawer = initSwipeDrawer();

function setFieldError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  if (!msg) { el.textContent = ""; el.classList.add("hidden"); }
  else { el.textContent = msg; el.classList.remove("hidden"); }
}

function setInlineStatus(id, msg, isOk) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = msg;
  box.className = "inline-status " + (isOk ? "ok" : "err");
}

function getAllClassNames() {
  const list = [
    ...state.classesList.map(c => String(c.name)),
    ...state.students.map(s => String(s.className))
  ].filter(Boolean);
  const uniq = [...new Set(list)].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  return uniq.length ? uniq : ["10", "9", "8"];
}

document.getElementById("backHubBtn").onclick = () => openPage("hub");
document.getElementById("refreshCloudBtn").onclick = () => syncAll(true);
document.getElementById("logoutBtn").onclick = () => logoutSession("admin.html");
document.getElementById("closeEditModal").onclick = () => document.getElementById("editModal").classList.add("hidden");
document.getElementById("closeEditTeacherModal").onclick = () => document.getElementById("editTeacherModal").classList.add("hidden");

["adUser", "adPass"].forEach(id => document.getElementById(id)?.addEventListener("input", () => setFieldError("adLoginErr", "")));

(async () => {
  bindPasswordToggles();
  state.cfg = await loadSchoolConfig();
  applyInstitutionHeader(state.cfg);
  const sess = getSession();
  if (sess && sess.role === "admin") {
    enterAdmin();
  }
})();

document.getElementById("adminLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  setFieldError("adLoginErr", "");
  const rl = checkRateLimit("admin");
  if (!rl.ok) return setFieldError("adLoginErr", rl.msg);

  const btn = document.getElementById("adLoginBtn");
  btn.disabled = true; btn.textContent = "VERIFYING...";
  try {
    await loginAdmin(document.getElementById("adUser").value, document.getElementById("adPass").value);
    clearRateLimit("admin");
    showToast("✅ Welcome to STGames Admin!", "success");
    enterAdmin();
  } catch (err) {
    failRateLimit("admin");
    setFieldError("adLoginErr", err.message);
  } finally {
    btn.disabled = false; btn.textContent = "UNLOCK STGAMES ADMIN";
  }
});

async function safeGet(path) {
  try { return await cloudGet(path); } catch { return null; }
}

async function enterAdmin() {
  document.getElementById("adminLoginView").classList.add("hidden");
  document.getElementById("adminShell").classList.remove("hidden");
  startIdleLogout(() => logoutSession("admin.html"), 30);
  await ensureInitialDemoDataIfEmpty().catch(() => {});
  await syncAll(false);
}

async function syncAll(notify = false) {
  state.cfg = await loadSchoolConfig();
  applyInstitutionHeader(state.cfg);

  const [tRaw, sRaw, pRaw, cRaw, aRaw, etRaw, exRaw, hwRaw, flRaw, ttRaw, ntRaw, slRaw, alRaw] = await Promise.all([
    safeGet("teachers"), safeGet("students"), safeGet("parents"), safeGet("classes"),
    safeGet("attendance"), safeGet("examTables"), safeGet("exams"), safeGet("homework"),
    safeGet("files"), safeGet("timetable"), safeGet("notices"), safeGet("smsLogs"), safeGet("auditLogs")
  ]);

  state.teachers = toList(tRaw);
  state.students = toList(sRaw).map(normalizeStudent);
  state.parents = toList(pRaw);
  state.classesList = toList(cRaw);
  state.attendance = toList(aRaw);
  state.examTables = etRaw || {};
  state.customExams = toList(exRaw);
  state.homework = toList(hwRaw).reverse();
  state.files = toList(flRaw).reverse();
  state.timetable = toList(ttRaw);
  state.notices = toList(ntRaw).reverse();
  state.smsLogs = toList(slRaw).reverse();
  state.auditLogs = toList(alRaw).reverse();

  updateConnectionBadge();
  renderMenu();
  renderPage();
  if (notify) showToast("✅ Admin Dashboard synced!", "success");
}

function openPage(id) {
  state.page = id;
  drawer.close();
  const isHub = id === "hub";
  document.getElementById("openDrawerBtn").classList.toggle("hidden", isHub);
  document.getElementById("backHubBtn").classList.toggle("hidden", isHub);
  renderMenu();
  renderPage();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderMenu() {
  const wrap = document.getElementById("drawerBody");
  if (!wrap) return;
  wrap.innerHTML = `
    <button class="drawer-item ${state.page === "hub" ? "active" : ""}" data-id="hub"><span>🏠</span><span>Admin Dashboard (Home)</span></button>
    ${MENU.map(g => `<div class="drawer-cat">${g.cat}</div>${g.items.map(i => `<button class="drawer-item ${state.page === i.id ? "active" : ""}" data-id="${i.id}"><span>${i.icon}</span><span>${i.label}</span></button>`).join("")}`).join("")}
  `;
  wrap.querySelectorAll(".drawer-item").forEach(b => (b.onclick = () => openPage(b.dataset.id)));
}

function renderPage() {
  const el = document.getElementById("workspace");
  const allClasses = getAllClassNames();
  switch (state.page) {
    case "hub": renderHub(el, allClasses); break;
    case "teachers": renderTeachers(el, allClasses); break;
    case "students": renderStudents(el, allClasses); break;
    case "classes": renderClasses(el); break;
    case "parents": renderParents(el); break;
    case "marks":
      renderMarksManager(el, { state, allowedClasses: allClasses, actorName: "Admin", actorRole: "admin", onSaved: () => syncAll() });
      break;
    case "attendance":
      renderAttendanceManager(el, { state, allowedClasses: allClasses, actorName: "Admin", actorRole: "admin", onUpdated: () => syncAll() });
      break;
    case "notices": renderNoticesHub(el, allClasses); break;
    case "branding": renderBranding(el); break;
    case "backup": renderBackupRestore(el); break;
    case "security": renderSecurity(el); break;
    case "github": renderGitHubDeployer(el); break;
    default: renderHub(el, allClasses);
  }
}

// =========================================================================
// 1. ADMIN HUB & DASHBOARD STATISTICS
// =========================================================================
function renderHub(el, allClasses) {
  const today = new Date().toISOString().slice(0, 10);
  const todayRecs = state.attendance.filter(a => a.date === today && a.roll !== "HOLIDAY");
  const presentToday = todayRecs.filter(a => a.status === "Present").length;
  const absentToday = todayRecs.filter(a => a.status === "Absent").length;
  const attPctToday = todayRecs.length ? Math.round((presentToday / todayRecs.length) * 100) : 0;
  const allExams = getAllExams(state.customExams);
  const activeTeachers = state.teachers.filter(t => t.active !== false).length;

  const recentExamSummaries = Object.entries(state.examTables || {}).slice(0, 5).map(([, tbl]) => {
    const clsSt = state.students.filter(s => String(s.className) === String(tbl.className));
    const a = computeTableAnalytics(clsSt, tbl);
    return { className: tbl.className, examName: tbl.examName || tbl.examId, avg: a.classAvgPct, pass: a.passCount, fail: a.failCount, published: tbl.published !== false };
  });

  const connLabel = getConnectionMode() === "server-auth"
    ? "🟢 Server-Enforced Firebase Auth"
    : getConnectionMode() === "firebase-live"
      ? "🟢 Connected Live to Firebase RTDB (school-df2e7)"
      : getConnectionMode() === "permission-denied"
        ? "🔴 Firebase Rules Needed (Publish firebase-rules-spark.json)"
        : "🟡 Offline / Reconnecting";

  el.innerHTML = `
    <div class="hub-intro">
      <h2>STGames Admin Dashboard — ${escapeHTML(state.cfg.schoolName)}</h2>
      <p>Database Status: <strong>${connLabel}</strong> • Tap any management section below to open.</p>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Students</div><div class="kpi-value" data-count-to="${state.students.length}">0</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Teachers</div><div class="kpi-value" data-count-to="${state.teachers.length}">0</div><div style="font-size:0.74rem;color:var(--muted);">${activeTeachers} Active</div></div>
      <div class="kpi-card"><div class="kpi-label">Total Classes</div><div class="kpi-value" data-count-to="${allClasses.length}">0</div></div>
      <div class="kpi-card"><div class="kpi-label">Examinations</div><div class="kpi-value" data-count-to="${allExams.length}">0</div><div style="font-size:0.74rem;color:var(--muted);">${Object.keys(state.examTables).length} Saved Tables</div></div>
      <div class="kpi-card"><div class="kpi-label">Today's Attendance</div><div class="kpi-value" data-count-to="${attPctToday}" data-count-suffix="%">0%</div><div style="font-size:0.74rem;color:var(--muted);">${presentToday}P • ${absentToday}A</div></div>
    </div>

    ${MENU.map(g => `
      <div class="hub-section">
        <div class="hub-section-title">${g.cat}</div>
        <div class="hub-grid">
          ${g.items.map(i => `
            <button class="hub-card" data-id="${i.id}">
              <div class="hub-card-icon">${i.icon}</div>
              <div class="hub-card-title">${i.label}</div>
              <div class="hub-card-desc">${i.desc}</div>
            </button>`).join("")}
        </div>
      </div>
    `).join("")}

    <div class="form-grid" style="margin-top:8px;">
      <div class="card">
        <div class="card-header"><div class="card-title">📊 Recent Examination Results</div></div>
        ${recentExamSummaries.length === 0 ? `<div class="empty-state"><strong>No Exam Tables Saved Yet</strong></div>` : `
          <div class="table-wrap"><table><thead><tr><th>Class</th><th>Exam</th><th>Class Avg</th><th>Pass/Fail</th><th>Status</th></tr></thead><tbody>
            ${recentExamSummaries.map(r => `<tr><td>Class ${escapeHTML(r.className)}</td><td><strong>${escapeHTML(r.examName)}</strong></td><td>${r.avg}%</td><td>${r.pass}P / ${r.fail}F</td><td><span class="badge ${r.published ? "badge-present" : "badge-cat"}">${r.published ? "Published" : "Draft"}</span></td></tr>`).join("")}
          </tbody></table></div>
        `}
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">🕒 Recent Activities</div></div>
        ${state.auditLogs.length === 0 ? `<div class="empty-state"><strong>No Recent Activity</strong></div>` : `
          <div class="table-wrap"><table><thead><tr><th>Actor</th><th>Action</th><th>Time</th></tr></thead><tbody>
            ${state.auditLogs.slice(0, 8).map(l => `<tr><td><strong>${escapeHTML(l.actor)}</strong> <span class="badge badge-cat">${escapeHTML(l.role || "")}</span></td><td>${escapeHTML(l.action)}</td><td style="font-size:0.76rem;color:var(--muted);">${escapeHTML(l.time)}</td></tr>`).join("")}
          </tbody></table></div>
        `}
      </div>
    </div>
  `;
  animateCounters(el);
  el.querySelectorAll(".hub-card").forEach(c => (c.onclick = () => openPage(c.dataset.id)));
}

// =========================================================================
// 2. TEACHER MANAGEMENT (Full CRUD, Activate/Disable, Classes/Subjects, Activity)
// =========================================================================
function renderTeachers(el, allClasses) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">➕ Add New Teacher Account</div></div>
      <form id="addTeacherForm">
        <div class="form-grid">
          <div class="form-group"><label>Teacher Name (Used for Login)</label><input id="ntName" placeholder="e.g. Ravi Kumar" required /></div>
          <div class="form-group"><label>Phone / Contact</label><input id="ntPhone" placeholder="9876543210" /></div>
          <div class="form-group"><label>Assigned Subjects (comma-separated)</label><input id="ntSubs" placeholder="Maths, Physics" /></div>
          <div class="form-group">
            <label>Initial Password (default: teacher143)</label>
            <div class="pass-wrap"><input id="ntPass" type="password" value="teacher143" required /><button type="button" class="pass-toggle" data-target="ntPass">🫥</button></div>
          </div>
        </div>
        <div class="form-group">
          <label>Assign Classes (leave all unchecked for All Classes)</label>
          <div class="check-grid">
            ${allClasses.map(c => `<label class="check-chip"><input type="checkbox" class="nt-cls-chk" value="${escapeHTML(c)}" /> Class ${escapeHTML(c)}</label>`).join("")}
          </div>
        </div>
        <button type="submit" id="addTeacherBtn" class="btn btn-primary">➕ Create Teacher Account</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">👨‍🏫 All Teachers (${state.teachers.length})</div></div>
      ${state.teachers.length === 0 ? `<div class="empty-state"><strong>No Teachers Added Yet</strong></div>` : `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Status</th><th>Assigned Classes</th><th>Subjects</th><th>Actions</th></tr></thead>
            <tbody>
              ${state.teachers.map(t => {
                const isActive = t.active !== false;
                return `
                  <tr>
                    <td><strong>${escapeHTML(t.name)}</strong><div style="font-size:0.76rem;color:var(--muted);">📞 ${escapeHTML(t.phone || "—")}</div></td>
                    <td><span class="badge ${isActive ? "badge-present" : "badge-absent"}">${isActive ? "Active" : "Disabled"}</span></td>
                    <td>${(t.assignedClasses || []).length ? t.assignedClasses.map(c => `<span class="badge badge-cat">Class ${escapeHTML(c)}</span>`).join(" ") : "<span style='color:var(--muted)'>All Classes</span>"}</td>
                    <td>${escapeHTML((t.assignedSubjects || []).join(", ") || "All")}</td>
                    <td style="white-space:nowrap;">
                      <button class="btn btn-ghost btn-sm ed-t-btn" data-id="${escapeHTML(t._key)}">✏️ Edit</button>
                      <button class="btn btn-ghost btn-sm tog-t-btn" data-id="${escapeHTML(t._key)}">${isActive ? "⏸️ Disable" : "▶️ Activate"}</button>
                      <button class="btn btn-ghost btn-sm pw-t-btn" data-id="${escapeHTML(t._key)}" data-name="${escapeHTML(t.name)}">🔑 Reset Pass</button>
                      <button class="btn btn-danger btn-sm del-t-btn" data-id="${escapeHTML(t._key)}" data-name="${escapeHTML(t.name)}">🗑️</button>
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
      `}
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">📋 Teacher Activity Log</div></div>
      ${state.auditLogs.filter(l => l.role === "teacher").length === 0 ? `<div class="empty-state"><strong>No Teacher Activity Logged Yet</strong></div>` : `
        <div class="table-wrap"><table><thead><tr><th>Teacher</th><th>Action</th><th>Time</th></tr></thead><tbody>
          ${state.auditLogs.filter(l => l.role === "teacher").slice(0, 20).map(l => `<tr><td><strong>${escapeHTML(l.actor)}</strong></td><td>${escapeHTML(l.action)}</td><td style="font-size:0.78rem;color:var(--muted);">${escapeHTML(l.time)}</td></tr>`).join("")}
        </tbody></table></div>
      `}
    </div>
  `;

  bindPasswordToggles(el);

  document.getElementById("addTeacherForm").onsubmit = async e => {
    e.preventDefault();
    const name = document.getElementById("ntName").value.trim();
    if (state.teachers.some(t => String(t.name || "").trim().toLowerCase() === name.toLowerCase())) {
      return showToast("❌ A teacher with this name already exists.", "error");
    }
    const id = "t_" + safeKey(name).toLowerCase() + "_" + Date.now().toString(36).slice(-3);
    const assignedClasses = [...el.querySelectorAll(".nt-cls-chk:checked")].map(c => c.value);
    const assignedSubjects = document.getElementById("ntSubs").value.split(",").map(s => s.trim()).filter(Boolean);
    const pass = document.getElementById("ntPass").value.trim() || "teacher143";

    await cloudSet(`teachers/${id}`, {
      id, name,
      phone: document.getElementById("ntPhone").value.trim(),
      assignedClasses, assignedSubjects,
      active: true,
      createdAt: new Date().toISOString().slice(0, 10)
    });
    await setAccountPassword({ targetRole: "teacher", targetId: id, newPassword: pass });
    await logActivity("Admin", "admin", `Created teacher account: ${name}`);
    showToast(`✅ Teacher "${name}" created!`, "success");
    await syncAll();
  };

  el.querySelectorAll(".ed-t-btn").forEach(b => {
    b.onclick = () => {
      const t = state.teachers.find(x => x._key === b.dataset.id);
      if (!t) return;
      document.getElementById("etId").value = t._key;
      document.getElementById("etName").value = t.name;
      document.getElementById("etPhone").value = t.phone || "";
      document.getElementById("etSubjects").value = (t.assignedSubjects || []).join(", ");
      document.getElementById("etPass").value = "";
      const box = document.getElementById("etClassesBox");
      box.innerHTML = allClasses.map(c => `<label class="check-chip"><input type="checkbox" class="et-cls-chk" value="${escapeHTML(c)}" ${(t.assignedClasses || []).includes(c) ? "checked" : ""} /> Class ${escapeHTML(c)}</label>`).join("");
      bindPasswordToggles(document.getElementById("editTeacherModal"));
      document.getElementById("editTeacherModal").classList.remove("hidden");
    };
  });

  el.querySelectorAll(".tog-t-btn").forEach(b => {
    b.onclick = async () => {
      const t = state.teachers.find(x => x._key === b.dataset.id);
      if (!t) return;
      const nextActive = t.active === false;
      const { _key, ...rest } = t;
      await cloudSet(`teachers/${_key}`, { ...rest, active: nextActive });
      await logActivity("Admin", "admin", `${nextActive ? "Activated" : "Disabled"} teacher ${t.name}`);
      showToast(`Teacher ${t.name} ${nextActive ? "activated" : "disabled"}.`, "info");
      await syncAll();
    };
  });

  el.querySelectorAll(".pw-t-btn").forEach(b => {
    b.onclick = async () => {
      const np = prompt(`Reset password for teacher "${b.dataset.name}":`, "teacher143");
      if (!np) return;
      await setAccountPassword({ targetRole: "teacher", targetId: b.dataset.id, newPassword: np });
      await logActivity("Admin", "admin", `Reset password for teacher ${b.dataset.name}`);
      showToast(`✅ Password reset for ${b.dataset.name}!`, "success");
    };
  });

  el.querySelectorAll(".del-t-btn").forEach(b => {
    b.onclick = async () => {
      if (!(await confirmAction("Remove Teacher?", `Permanently delete teacher "${b.dataset.name}"?`))) return;
      await cloudDelete(`teachers/${b.dataset.id}`);
      await logActivity("Admin", "admin", `Removed teacher ${b.dataset.name}`);
      showToast("Teacher removed.", "info");
      await syncAll();
    };
  });
}

document.getElementById("editTeacherForm").onsubmit = async e => {
  e.preventDefault();
  const id = document.getElementById("etId").value;
  const old = state.teachers.find(x => x._key === id) || {};
  const { _key, ...rest } = old;
  const name = document.getElementById("etName").value.trim();
  const assignedClasses = [...document.querySelectorAll(".et-cls-chk:checked")].map(c => c.value);
  const assignedSubjects = document.getElementById("etSubjects").value.split(",").map(s => s.trim()).filter(Boolean);
  const newPass = document.getElementById("etPass").value.trim();

  await cloudSet(`teachers/${id}`, { ...rest, id, name, phone: document.getElementById("etPhone").value.trim(), assignedClasses, assignedSubjects });
  if (newPass) await setAccountPassword({ targetRole: "teacher", targetId: id, newPassword: newPass });
  document.getElementById("editTeacherModal").classList.add("hidden");
  await logActivity("Admin", "admin", `Updated teacher ${name}`);
  showToast("✅ Teacher updated!", "success");
  await syncAll();
};

// =========================================================================
// 3. STUDENTS MANAGEMENT (Admin Full Access)
// =========================================================================
function renderStudents(el, allClasses) {
  const filtered = state.students.filter(s => {
    const cOk = state.stFilterClass === "All" || String(s.className) === state.stFilterClass;
    const q = state.stSearch.toLowerCase();
    return cOk && (!q || String(s.name).toLowerCase().includes(q) || String(s.classId).toLowerCase().includes(q) || String(s.roll).toLowerCase().includes(q));
  }).sort((a, b) => String(a.className).localeCompare(String(b.className)) || Number(a.roll) - Number(b.roll));

  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">➕ Add Student</div></div>
      <form id="adAddStForm">
        <div class="form-grid">
          <div class="form-group"><label>Class</label><select id="asCls">${allClasses.map(c => `<option value="${escapeHTML(c)}">Class ${escapeHTML(c)}</option>`).join("")}</select></div>
          <div class="form-group"><label>Roll Number</label><input id="asRoll" placeholder="1" required /></div>
          <div class="form-group"><label>Unique Class ID</label><input id="asCid" placeholder="CLS10-01" required /></div>
          <div class="form-group"><label>Student Name</label><input id="asName" placeholder="Full Name" required /></div>
          <div class="form-group"><label>Parent Name</label><input id="asParent" placeholder="Parent Name" /></div>
          <div class="form-group"><label>Parent Mobile</label><input id="asPhone" placeholder="919281267188" required /></div>
          <div class="form-group"><label>Student Photo</label><input id="asPhoto" type="file" accept="image/*" /></div>
        </div>
        <button type="submit" class="btn btn-primary">☁️ Add Student</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">👥 All Students (${filtered.length})</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="adStSearch" value="${escapeHTML(state.stSearch)}" placeholder="Search..." style="width:180px;" />
          <select id="adStClsFilter" style="width:130px;"><option value="All">All Classes</option>${allClasses.map(c => `<option value="${escapeHTML(c)}" ${c === state.stFilterClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}</select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Photo</th><th>Class ID</th><th>Class / Roll</th><th>Name</th><th>Parent</th><th>Actions</th></tr></thead>
          <tbody>
            ${filtered.map(s => `
              <tr>
                <td>${sanitizeUrl(s.photo) ? `<img src="${sanitizeUrl(s.photo)}" class="avatar" alt="">` : `<span class="avatar">${escapeHTML((s.name || "S")[0]).toUpperCase()}</span>`}</td>
                <td><span class="badge badge-cat">${escapeHTML(s.classId)}</span></td>
                <td>Class ${escapeHTML(s.className)} • Roll ${escapeHTML(s.roll)}</td>
                <td><strong>${escapeHTML(s.name)}</strong></td>
                <td>${escapeHTML(s.parentName || "—")} (${escapeHTML(s.phone || "—")})</td>
                <td style="white-space:nowrap;">
                  <button class="btn btn-ghost btn-sm a-ed-st" data-key="${escapeHTML(s._key)}">✏️</button>
                  <button class="btn btn-ghost btn-sm a-pw-st" data-key="${escapeHTML(s._key)}" data-name="${escapeHTML(s.name)}">🔑</button>
                  <button class="btn btn-danger btn-sm a-del-st" data-key="${escapeHTML(s._key)}" data-name="${escapeHTML(s.name)}">🗑️</button>
                </td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  const fillCid = () => {
    const c = document.getElementById("asCls").value;
    const r = document.getElementById("asRoll").value.trim();
    if (c && r) document.getElementById("asCid").value = generateClassId(c, r, state.students);
  };
  document.getElementById("asCls").onchange = fillCid;
  document.getElementById("asRoll").oninput = fillCid;
  document.getElementById("adStSearch").oninput = e => { state.stSearch = e.target.value; renderStudents(el, allClasses); };
  document.getElementById("adStClsFilter").onchange = e => { state.stFilterClass = e.target.value; renderStudents(el, allClasses); };

  document.getElementById("adAddStForm").onsubmit = async e => {
    e.preventDefault();
    const className = document.getElementById("asCls").value.trim();
    const roll = document.getElementById("asRoll").value.trim();
    const classId = document.getElementById("asCid").value.trim().toUpperCase();
    const dup = validateStudentUniqueness(state.students, { classId, className, roll });
    if (dup) return showToast("❌ " + dup, "error");

    const name = document.getElementById("asName").value.trim();
    const parentName = document.getElementById("asParent").value.trim();
    const phone = document.getElementById("asPhone").value.trim();
    const file = document.getElementById("asPhoto").files[0];
    const key = `${safeKey(className)}_${safeKey(roll)}`;
    const photo = file ? await uploadImageToCloud(file, state.cfg, 320) : "";

    await cloudSet(`students/${key}`, { classId, className, roll, name, parentName, phone, remarks: "", photo });
    await setAccountPassword({ targetRole: "student", targetId: key, newPassword: "webcap" });
    if (phone) await cloudSet(`parents/p_${key}`, { id: `p_${key}`, name: parentName || `${name}'s Parent`, phone, linkedStudentKey: key, linkedClassId: classId, linkedStudentName: name, active: true });
    await logActivity("Admin", "admin", `Added student ${name} (${classId})`);
    showToast(`✅ Added ${name}!`, "success");
    await syncAll();
  };

  el.querySelectorAll(".a-ed-st").forEach(b => {
    b.onclick = () => {
      const s = state.students.find(x => x._key === b.dataset.key);
      if (!s) return;
      document.getElementById("edKey").value = s._key;
      document.getElementById("edClassId").value = s.classId;
      document.getElementById("edClass").value = s.className;
      document.getElementById("edRoll").value = s.roll;
      document.getElementById("edName").value = s.name;
      document.getElementById("edParent").value = s.parentName || "";
      document.getElementById("edPhone").value = s.phone || "";
      document.getElementById("edRemarks").value = s.remarks || "";
      document.getElementById("edPhoto").value = "";
      document.getElementById("editModal").classList.remove("hidden");
    };
  });

  el.querySelectorAll(".a-pw-st").forEach(b => {
    b.onclick = async () => {
      const np = prompt(`Reset password for ${b.dataset.name}:`, "webcap");
      if (!np) return;
      await setAccountPassword({ targetRole: "student", targetId: b.dataset.key, newPassword: np });
      showToast(`✅ Reset password for ${b.dataset.name}!`, "success");
    };
  });

  el.querySelectorAll(".a-del-st").forEach(b => {
    b.onclick = async () => {
      if (!(await confirmAction("Delete Student?", `Delete ${b.dataset.name}?`))) return;
      await cloudDelete(`students/${b.dataset.key}`);
      await syncAll();
    };
  });
}

document.getElementById("editStudentForm").onsubmit = async e => {
  e.preventDefault();
  const key = document.getElementById("edKey").value;
  const old = state.students.find(x => x._key === key) || {};
  const classId = document.getElementById("edClassId").value.trim().toUpperCase();
  const className = document.getElementById("edClass").value.trim();
  const roll = document.getElementById("edRoll").value.trim();
  const dup = validateStudentUniqueness(state.students, { classId, className, roll, ignoreKey: key });
  if (dup) return showToast("❌ " + dup, "error");
  const file = document.getElementById("edPhoto").files[0];
  const photo = file ? await uploadImageToCloud(file, state.cfg, 320) : (old.photo || "");
  await cloudSet(`students/${key}`, {
    classId, className, roll,
    name: document.getElementById("edName").value.trim(),
    parentName: document.getElementById("edParent").value.trim(),
    phone: document.getElementById("edPhone").value.trim(),
    remarks: document.getElementById("edRemarks").value.trim(),
    photo
  });
  document.getElementById("editModal").classList.add("hidden");
  showToast("✅ Student updated!", "success");
  await syncAll();
};

// =========================================================================
// 4. CLASSES & PARENT ACCOUNTS
// =========================================================================
function renderClasses(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">🏫 Add Class</div></div>
      <form id="addClsForm" style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;">
        <div style="flex:1;min-width:140px;"><label style="font-size:0.8rem;font-weight:700;">Class Name / Number</label><input id="ncName" placeholder="e.g. 10 or 7-A" required /></div>
        <div style="flex:1;min-width:120px;"><label style="font-size:0.8rem;font-weight:700;">Section</label><input id="ncSec" placeholder="A" value="A" /></div>
        <button type="submit" class="btn btn-primary" style="height:42px;">➕ Add Class</button>
      </form>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Active Classes (${getAllClassNames().length})</div></div>
      <div class="table-wrap"><table><thead><tr><th>Class</th><th>Students</th><th>Action</th></tr></thead><tbody>
        ${getAllClassNames().map(c => {
          const cnt = state.students.filter(s => String(s.className) === c).length;
          return `<tr><td><strong>Class ${escapeHTML(c)}</strong></td><td>${cnt} students</td><td><button class="btn btn-danger btn-sm del-cls" data-c="${escapeHTML(c)}">Remove</button></td></tr>`;
        }).join("")}
      </tbody></table></div>
    </div>
  `;
  document.getElementById("addClsForm").onsubmit = async e => {
    e.preventDefault();
    const name = document.getElementById("ncName").value.trim();
    const section = document.getElementById("ncSec").value.trim() || "A";
    await cloudSet(`classes/${safeKey(name)}`, { name, section, label: `Class ${name}` });
    showToast(`✅ Class ${name} added!`, "success");
    await syncAll();
  };
  el.querySelectorAll(".del-cls").forEach(b => b.onclick = async () => {
    if (!(await confirmAction("Remove Class?", `Remove Class ${b.dataset.c} from class list? (Students are not deleted)`))) return;
    await cloudDelete(`classes/${safeKey(b.dataset.c)}`);
    await syncAll();
  });
}

function renderParents(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">👨‍👩‍👧 Link Parent Account to Student</div></div>
      <form id="addParForm">
        <div class="form-grid">
          <div class="form-group"><label>Parent Name</label><input id="npName" placeholder="Full Name" required /></div>
          <div class="form-group"><label>Parent Mobile</label><input id="npPhone" placeholder="919281267188" required /></div>
          <div class="form-group">
            <label>Linked Child (Student)</label>
            <select id="npStudent" required>
              ${state.students.map(s => `<option value="${escapeHTML(s._key)}">${escapeHTML(s.classId)} — ${escapeHTML(s.name)} (Class ${escapeHTML(s.className)})</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Parent Password (default: webcap)</label>
            <div class="pass-wrap"><input id="npPass" type="password" value="webcap" required /><button type="button" class="pass-toggle" data-target="npPass">🫥</button></div>
          </div>
        </div>
        <button type="submit" class="btn btn-primary">🔗 Link Parent Account</button>
      </form>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Linked Parent Accounts (${state.parents.length})</div></div>
      ${state.parents.length === 0 ? `<div class="empty-state"><strong>No Explicit Parent Accounts Yet</strong><span>Parents can also log in using the linked mobile saved on a student's profile.</span></div>` : `
        <div class="table-wrap"><table><thead><tr><th>Parent Name</th><th>Mobile</th><th>Linked Child</th><th>Actions</th></tr></thead><tbody>
          ${state.parents.map(p => `<tr><td><strong>${escapeHTML(p.name)}</strong></td><td>${escapeHTML(p.phone)}</td><td><span class="badge badge-cat">${escapeHTML(p.linkedClassId || "")}</span> ${escapeHTML(p.linkedStudentName || "")}</td><td><button class="btn btn-ghost btn-sm pw-par" data-id="${escapeHTML(p._key)}">🔑 Reset Pass</button> <button class="btn btn-danger btn-sm del-par" data-id="${escapeHTML(p._key)}">🗑️</button></td></tr>`).join("")}
        </tbody></table></div>
      `}
    </div>
  `;
  bindPasswordToggles(el);
  document.getElementById("addParForm").onsubmit = async e => {
    e.preventDefault();
    const stKey = document.getElementById("npStudent").value;
    const st = state.students.find(x => x._key === stKey);
    if (!st) return showToast("Select a student first.", "error");
    const pid = "p_" + safeKey(stKey) + "_" + Date.now().toString(36).slice(-3);
    await cloudSet(`parents/${pid}`, {
      id: pid, name: document.getElementById("npName").value.trim(),
      phone: document.getElementById("npPhone").value.trim(),
      linkedStudentKey: st._key, linkedClassId: st.classId, linkedStudentName: st.name, active: true
    });
    await setAccountPassword({ targetRole: "parent", targetId: pid, newPassword: document.getElementById("npPass").value.trim() || "webcap" });
    showToast("✅ Parent account linked!", "success");
    await syncAll();
  };
  el.querySelectorAll(".pw-par").forEach(b => b.onclick = async () => {
    const np = prompt("New parent password:", "webcap");
    if (!np) return;
    await setAccountPassword({ targetRole: "parent", targetId: b.dataset.id, newPassword: np });
    showToast("✅ Parent password reset!", "success");
  });
  el.querySelectorAll(".del-par").forEach(b => b.onclick = async () => {
    if (!(await confirmAction("Delete Parent?", "Remove this parent link?"))) return;
    await cloudDelete(`parents/${b.dataset.id}`);
    await syncAll();
  });
}

// =========================================================================
// 5. NOTICES, HOMEWORK & TIMETABLE
// =========================================================================
function renderNoticesHub(el, allClasses) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">📢 Post School Announcement / Notice</div></div>
      <form id="aNtForm">
        <div class="form-grid">
          <div class="form-group"><label>Title</label><input id="aNtTitle" required /></div>
          <div class="form-group"><label>Audience</label><select id="aNtCls"><option value="All">All Classes</option>${allClasses.map(c => `<option value="${escapeHTML(c)}">Class ${escapeHTML(c)}</option>`).join("")}</select></div>
        </div>
        <div class="form-group"><label>Message</label><textarea id="aNtBody" rows="3" required></textarea></div>
        <button type="submit" class="btn btn-primary">📢 Publish Notice</button>
      </form>
      <div style="margin-top:14px;">
        ${state.notices.map(n => `<div class="sms-preview-card"><div class="sms-preview-head"><strong>${escapeHTML(n.title)}</strong><button class="btn btn-danger btn-sm a-del-nt" data-k="${escapeHTML(n._key)}">🗑️</button></div><div class="sms-preview-text">${escapeHTML(n.body)}</div></div>`).join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">🕒 Timetable Management (${state.timetable.length})</div></div>
      <form id="aTtForm">
        <div class="form-grid">
          <div class="form-group"><label>Class</label><select id="aTtCls">${allClasses.map(c => `<option value="${escapeHTML(c)}">Class ${escapeHTML(c)}</option>`).join("")}</select></div>
          <div class="form-group"><label>Day</label><select id="aTtDay">${DAYS.map(d => `<option>${d}</option>`).join("")}</select></div>
          <div class="form-group"><label>Time</label><input id="aTtTime" placeholder="09:30 AM - 10:15 AM" required /></div>
          <div class="form-group"><label>Subject</label><input id="aTtSub" placeholder="Maths" required /></div>
          <div class="form-group"><label>Teacher</label><input id="aTtTch" placeholder="Teacher Name" required /></div>
        </div>
        <button type="submit" class="btn btn-primary">➕ Add Timetable Slot</button>
      </form>
      <div class="table-wrap" style="margin-top:12px;"><table><thead><tr><th>Class</th><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th><th></th></tr></thead><tbody>
        ${state.timetable.map(t => `<tr><td>Class ${escapeHTML(t.className)}</td><td>${escapeHTML(t.day)}</td><td>${escapeHTML(t.time)}</td><td><strong>${escapeHTML(t.subject)}</strong></td><td>${escapeHTML(t.teacher)}</td><td><button class="btn btn-danger btn-sm a-del-tt" data-k="${escapeHTML(t._key)}">🗑️</button></td></tr>`).join("")}
      </tbody></table></div>
    </div>
  `;
  document.getElementById("aNtForm").onsubmit = async e => {
    e.preventDefault();
    await cloudPush("notices", { title: document.getElementById("aNtTitle").value.trim(), className: document.getElementById("aNtCls").value, body: document.getElementById("aNtBody").value.trim(), postedBy: "Admin", date: new Date().toISOString().slice(0, 10) });
    showToast("✅ Notice published!", "success");
    await syncAll();
  };
  el.querySelectorAll(".a-del-nt").forEach(b => b.onclick = async () => { await cloudDelete(`notices/${b.dataset.k}`); await syncAll(); });
  document.getElementById("aTtForm").onsubmit = async e => {
    e.preventDefault();
    await cloudPush("timetable", { className: document.getElementById("aTtCls").value, day: document.getElementById("aTtDay").value, time: document.getElementById("aTtTime").value.trim(), subject: document.getElementById("aTtSub").value.trim(), teacher: document.getElementById("aTtTch").value.trim() });
    showToast("✅ Period added!", "success");
    await syncAll();
  };
  el.querySelectorAll(".a-del-tt").forEach(b => b.onclick = async () => { await cloudDelete(`timetable/${b.dataset.k}`); await syncAll(); });
}

// =========================================================================
// 6. SCHOOL DETAILS & BRANDING
// =========================================================================
function renderBranding(el) {
  const c = state.cfg;
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">🎨 School Details, Logo &amp; Campus Banner</div></div>
      <form id="brandForm">
        <div class="form-grid">
          <div class="form-group"><label>School Name</label><input id="bName" value="${escapeHTML(c.schoolName)}" required /></div>
          <div class="form-group"><label>Affiliation / Subtitle</label><input id="bSub" value="${escapeHTML(c.affiliation)}" required /></div>
          <div class="form-group"><label>Address</label><input id="bAddr" value="${escapeHTML(c.address)}" required /></div>
          <div class="form-group"><label>Phone</label><input id="bPhone" value="${escapeHTML(c.phone)}" required /></div>
          <div class="form-group"><label>Email</label><input id="bEmail" value="${escapeHTML(c.email)}" required /></div>
          <div class="form-group"><label>Footer Text</label><input id="bFoot" value="${escapeHTML(c.footerText)}" required /></div>
        </div>
        <div class="form-group"><label>Marquee Announcement</label><input id="bMarq" value="${escapeHTML(c.marqueeText)}" /></div>
        <div class="form-grid">
          <div class="form-group"><label>Upload New School Logo (PNG/SVG transparency preserved)</label><input id="bLogo" type="file" accept="image/*" /></div>
          <div class="form-group"><label>Upload New Campus Banner</label><input id="bBan" type="file" accept="image/*" /></div>
        </div>
        <button type="submit" id="saveBrandBtn" class="btn btn-primary">☁️ Save School Branding</button>
        <div id="brandStatus" class="hidden"></div>
      </form>
    </div>
  `;
  document.getElementById("brandForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("saveBrandBtn");
    btn.disabled = true; btn.textContent = "⏳ Saving...";
    try {
      let logoUrl = c.logoUrl;
      let bannerUrl = c.bannerUrl;
      const lf = document.getElementById("bLogo").files[0];
      const bf = document.getElementById("bBan").files[0];
      if (lf) logoUrl = await uploadImageToCloud(lf, c, 320);
      if (bf) bannerUrl = await uploadImageToCloud(bf, c, 1200);
      const nextCfg = {
        schoolName: document.getElementById("bName").value.trim(),
        affiliation: document.getElementById("bSub").value.trim(),
        address: document.getElementById("bAddr").value.trim(),
        phone: document.getElementById("bPhone").value.trim(),
        email: document.getElementById("bEmail").value.trim(),
        footerText: document.getElementById("bFoot").value.trim(),
        marqueeText: document.getElementById("bMarq").value.trim(),
        logoUrl, bannerUrl,
        appsScriptUrl: c.appsScriptUrl || "",
        authBackendUrl: c.authBackendUrl || ""
      };
      await cloudSet("publicConfig", nextCfg);
      await cloudSet("schoolConfig", nextCfg);
      state.cfg = nextCfg;
      applyInstitutionHeader(nextCfg);
      await logActivity("Admin", "admin", "Updated school branding");
      setInlineStatus("brandStatus", "✅ School details & branding saved!", true);
      showToast("✅ Branding saved!", "success");
    } catch (err) {
      setInlineStatus("brandStatus", "❌ Save failed: " + err.message, false);
      showToast("❌ " + err.message, "error");
    } finally {
      btn.disabled = false; btn.textContent = "☁️ Save School Branding";
    }
  };
}

// =========================================================================
// 7. DATABASE BACKUP & RESTORE
// =========================================================================
function renderBackupRestore(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">💾 Full Database Backup &amp; Restore</div></div>
      <p style="font-size:0.86rem;color:var(--muted);margin-bottom:14px;">
        Export all students, teachers, classes, parents, attendance, FA1–SA2 exam tables, homework, files, timetable, notices, and school branding into a single timestamped JSON file.
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:18px;">
        <button id="dlBackupBtn" class="btn btn-primary">⬇️ Download Complete JSON Backup</button>
      </div>
      <form id="restoreForm" style="padding:14px;border:1.5px dashed var(--border-strong);border-radius:12px;">
        <div class="form-group">
          <label>Restore From Backup JSON File</label>
          <input id="restoreFile" type="file" accept=".json" required />
        </div>
        <button type="submit" id="restoreBtn" class="btn btn-danger">♻️ Restore Selected Backup</button>
        <div id="restoreStatus" class="hidden"></div>
      </form>
    </div>
  `;

  document.getElementById("dlBackupBtn").onclick = async () => {
    const nodes = ["publicConfig", "classes", "teachers", "students", "parents", "attendance", "exams", "examTables", "marks", "homework", "files", "timetable", "notices", "smsLogs"];
    const payload = { exportedAt: new Date().toISOString(), project: "school-df2e7", data: {} };
    for (const n of nodes) payload.data[n] = await safeGet(n);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `swamy_school_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast("✅ Full backup downloaded!", "success");
  };

  document.getElementById("restoreForm").onsubmit = async e => {
    e.preventDefault();
    const file = document.getElementById("restoreFile").files[0];
    if (!file) return;
    if (!(await confirmAction("Restore Backup?", "This will overwrite nodes present in the backup JSON file. Continue?"))) return;
    const btn = document.getElementById("restoreBtn");
    btn.disabled = true; btn.textContent = "⏳ Restoring...";
    try {
      const parsed = JSON.parse(await file.text());
      const data = parsed.data || parsed;
      const allowedNodes = ["publicConfig", "classes", "teachers", "students", "parents", "attendance", "exams", "examTables", "marks", "homework", "files", "timetable", "notices"];
      let count = 0;
      for (const node of allowedNodes) {
        if (data[node] !== undefined && data[node] !== null) {
          await cloudSet(node, data[node]);
          count++;
        }
      }
      setInlineStatus("restoreStatus", `✅ Restored ${count} database sections successfully!`, true);
      showToast(`✅ Restored ${count} sections!`, "success");
      await syncAll();
    } catch (err) {
      setInlineStatus("restoreStatus", "❌ Restore failed: " + err.message, false);
      showToast("❌ Restore failed: " + err.message, "error");
    } finally {
      btn.disabled = false; btn.textContent = "♻️ Restore Selected Backup";
    }
  };
}

// =========================================================================
// 8. SECURITY SETTINGS, CLOUD BACKEND URL, SMS & AUDIT LOGS
// =========================================================================
async function renderSecurity(el) {
  const curAdminUser = await getAdminUsernamePreview();
  const curBackend = getAuthBackendUrl(state.cfg);
  const smsCfg = await loadSmsConfig(state.cfg);

  el.innerHTML = `
    <!-- LIVE ALL-SERVERS STATUS MONITOR -->
    <div class="card">
      <div class="card-header">
        <div class="card-title">🌐 Connected Servers Status (Firebase + Real SMS + Backend)</div>
        <button id="pingServersBtn" class="btn btn-primary btn-sm">🔍 Test All Connections</button>
      </div>
      <div id="serverStatusGrid" class="table-wrap">
        <div class="loading-state" style="padding:18px;"><span class="spinner"></span><span>Checking Firebase &amp; SMS Servers...</span></div>
      </div>
    </div>

    <!-- REAL SMS SERVER CONFIGURATION (APPS SCRIPT + TRACCAR TOKEN) -->
    <div class="card">
      <div class="card-header"><div class="card-title">📱 Real SMS Server (Google Apps Script → Traccar Android)</div></div>
      <p style="font-size:0.82rem;color:var(--muted);margin-bottom:12px;">
        Your Apps Script URL is pre-connected. Paste your <strong>Traccar SMS Gateway Token</strong> here once — it saves to Firebase Cloud (<code>smsConfig</code>) and syncs directly to Google Apps Script (never committed to GitHub). Keep the Traccar app running on your Android phone with an active SMS pack.
      </p>
      <form id="srvCfgForm">
        <div class="form-grid">
          <div class="form-group">
            <label>Google Apps Script Web App URL (SMS Server)</label>
            <input id="srvSmsUrl" type="url" value="${escapeHTML(smsCfg.appsScriptUrl || "")}" placeholder="https://script.google.com/macros/s/.../exec" required />
          </div>
          <div class="form-group">
            <label>Traccar SMS Gateway Token</label>
            <div class="pass-wrap">
              <input id="srvTraccarTok" type="password" value="${escapeHTML(smsCfg.traccarToken || "")}" placeholder="Paste token from Traccar Android app" />
              <button type="button" class="pass-toggle" data-target="srvTraccarTok" title="Show">🫥</button>
            </div>
          </div>
          <div class="form-group">
            <label>Firebase Cloud Functions URL (Optional Blaze Upgrade)</label>
            <input id="srvAuthUrl" type="url" value="${escapeHTML(curBackend)}" placeholder="Optional: https://asia-south1-school-df2e7.cloudfunctions.net/api" />
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" id="saveSrvBtn" class="btn btn-primary">☁️ Save &amp; Connect Real SMS Server</button>
          <button type="button" id="aTestSmsBtn" class="btn btn-ghost">📱 Send Real Test SMS</button>
        </div>
        <div id="srvStatus" class="hidden"></div>
      </form>
    </div>

    <!-- ADMIN CREDENTIALS -->
    <div class="card">
      <div class="card-header"><div class="card-title">🔐 Change Admin Credentials (Syncs Across All Devices)</div></div>
      <form id="adSecForm">
        <div class="form-grid">
          <div class="form-group"><label>Admin Username</label><input id="saUser" value="${escapeHTML(curAdminUser)}" required /></div>
          <div class="form-group"><label>Current Admin Password</label><div class="pass-wrap"><input id="saCur" type="password" required /><button type="button" class="pass-toggle" data-target="saCur">🫥</button></div></div>
          <div class="form-group"><label>New Admin Password</label><div class="pass-wrap"><input id="saNew" type="password" minlength="4" required /><button type="button" class="pass-toggle" data-target="saNew">🫥</button></div></div>
        </div>
        <button type="submit" class="btn btn-primary">🔐 Update Admin Login</button>
        <div id="saStatus" class="hidden"></div>
      </form>
    </div>

    <!-- SMS LOGS & AUDIT LOGS -->
    <div class="card">
      <div class="card-header"><div class="card-title">📨 Recent Real SMS Delivery Logs (${state.smsLogs.length})</div></div>
      <div class="table-wrap"><table><thead><tr><th>Time</th><th>Type</th><th>To</th><th>Message</th><th>Result</th></tr></thead><tbody>
        ${state.smsLogs.length === 0 ? `<tr><td colspan="5" style="color:var(--muted);">No SMS sent yet.</td></tr>` :
          state.smsLogs.slice(0, 25).map(l => `<tr><td style="font-size:0.78rem;">${escapeHTML(l.time)}</td><td><span class="badge badge-cat">${escapeHTML(l.type)}</span></td><td>${escapeHTML(l.phone)}</td><td style="font-size:0.82rem;">${escapeHTML(l.message)}</td><td><strong>${escapeHTML(l.status)}</strong></td></tr>`).join("")}
      </tbody></table></div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">📋 Security Audit Logs (${state.auditLogs.length})</div></div>
      <div class="table-wrap"><table><thead><tr><th>Time</th><th>Actor</th><th>Role</th><th>Action</th></tr></thead><tbody>
        ${state.auditLogs.slice(0, 25).map(l => `<tr><td>${escapeHTML(l.time)}</td><td><strong>${escapeHTML(l.actor)}</strong></td><td><span class="badge badge-cat">${escapeHTML(l.role || "")}</span></td><td>${escapeHTML(l.action)}</td></tr>`).join("")}
      </tbody></table></div>
    </div>
  `;
  bindPasswordToggles(el);

  const runServerPing = async () => {
    const grid = document.getElementById("serverStatusGrid");
    if (!grid) return;
    grid.innerHTML = `<div class="loading-state" style="padding:14px;"><span class="spinner"></span><span>Pinging servers...</span></div>`;
    const r = await pingAllServers(state.cfg);
    updateConnectionBadge();
    const rowHtml = (name, obj) => `
      <tr>
        <td><strong>${name}</strong></td>
        <td><span class="badge ${obj.ok ? "badge-present" : "badge-absent"}">${obj.ok ? "Online" : "Action Needed"}</span></td>
        <td style="font-size:0.84rem;">${escapeHTML(obj.detail)}</td>
      </tr>`;
    grid.innerHTML = `
      <table>
        <thead><tr><th>Server / Service</th><th>Status</th><th>Details</th></tr></thead>
        <tbody>
          ${rowHtml("Firebase Realtime DB (school-df2e7)", r.firebase)}
          ${rowHtml("Google Apps Script SMS Server", r.appsScript)}
          ${rowHtml("Traccar SMS Gateway Token", r.traccarToken)}
          ${rowHtml("Cloud Functions Auth (Optional)", r.cloudFunctions)}
        </tbody>
      </table>`;
  };

  document.getElementById("pingServersBtn").onclick = runServerPing;
  runServerPing();

  document.getElementById("adSecForm").onsubmit = async e => {
    e.preventDefault();
    try {
      await changeOwnPassword({
        role: "admin",
        newUsername: document.getElementById("saUser").value.trim(),
        currentPassword: document.getElementById("saCur").value,
        newPassword: document.getElementById("saNew").value
      });
      document.getElementById("saCur").value = ""; document.getElementById("saNew").value = "";
      setInlineStatus("saStatus", "✅ Admin username & password updated in Firebase Cloud!", true);
      showToast("✅ Admin login updated!", "success");
    } catch (err) {
      setInlineStatus("saStatus", "❌ " + err.message, false);
      showToast("❌ " + err.message, "error");
    }
  };

  document.getElementById("srvCfgForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("saveSrvBtn");
    btn.disabled = true; btn.textContent = "⏳ Connecting Servers...";
    try {
      const smsUrl = document.getElementById("srvSmsUrl").value.trim();
      const traccarTok = document.getElementById("srvTraccarTok").value.trim();
      const authUrl = document.getElementById("srvAuthUrl").value.trim().replace(/\/$/, "");

      if (authUrl) localStorage.setItem("st_auth_backend_url", authUrl);
      else localStorage.removeItem("st_auth_backend_url");

      await saveSmsConfig({ appsScriptUrl: smsUrl, traccarToken: traccarTok });
      const updatedPublic = { ...state.cfg, appsScriptUrl: smsUrl, authBackendUrl: authUrl };
      await cloudSet("publicConfig", updatedPublic);
      state.cfg = updatedPublic;

      // Also sync token into Google Apps Script Script Properties if token provided
      let syncMsg = "Saved to Firebase Cloud.";
      if (smsUrl && traccarTok) {
        const sRes = await syncTokenToAppsScript(smsUrl, traccarTok);
        syncMsg = sRes.ok
          ? "✅ Saved to Firebase Cloud AND synced Traccar Token to Google Apps Script!"
          : "✅ Saved to Firebase Cloud! (Note: Redeploy updated backend/Code.gs to also enable Apps Script health ping.)";
      }

      setInlineStatus("srvStatus", syncMsg, true);
      showToast("✅ SMS & Server settings saved!", "success");
      runServerPing();
    } catch (err) {
      setInlineStatus("srvStatus", "❌ Save failed: " + err.message, false);
      showToast("❌ " + err.message, "error");
    } finally {
      btn.disabled = false; btn.textContent = "☁️ Save & Connect Real SMS Server";
    }
  };

  document.getElementById("aTestSmsBtn").onclick = async () => {
    const rawNum = prompt("Enter Indian mobile number to send a REAL Test SMS (e.g. 9281267188):", state.cfg.phone || "9281267188");
    if (!rawNum) return;
    const formatted = formatIndianPhone(rawNum);
    const btn = document.getElementById("aTestSmsBtn");
    btn.disabled = true; btn.textContent = "⏳ Sending Real SMS...";
    try {
      const testCfg = {
        ...state.cfg,
        appsScriptUrl: document.getElementById("srvSmsUrl").value.trim(),
        traccarToken: document.getElementById("srvTraccarTok").value.trim()
      };
      const res = await sendCloudSMS(
        formatted,
        `Test SMS from ${state.cfg.schoolName} Portal — Real SMS is working!`,
        "Test SMS",
        testCfg
      );
      setInlineStatus("srvStatus", res.ok ? `✅ ${res.status}` : `❌ ${res.status}`, res.ok);
      showToast(res.ok ? `✅ Real SMS sent to ${formatted}!` : `❌ ${res.status}`, res.ok ? "success" : "error");
      await syncAll();
    } finally {
      btn.disabled = false; btn.textContent = "📱 Send Real Test SMS";
    }
  };
}
