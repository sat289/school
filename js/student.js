import { initSwipeDrawer } from "./drawer.js";
import { initPWA } from "./pwa.js";
import {
  loadSchoolConfig, applyInstitutionHeader, cloudGet, toList, normalizeStudent,
  escapeHTML, sanitizeUrl, showToast, animateCounters, bindPasswordToggles
} from "./cloud.js";
import { requireRole, logoutSession, changeOwnPassword } from "./auth.js";
import { renderStudentMarksView } from "./marks-engine.js";
import { computeStudentAttendanceStats } from "./attendance-engine.js";

const session = requireRole("student");
if (!session) throw new Error("Unauthorized");

const FILE_CATS = ["Notes", "Syllabus", "Worksheet", "Circular", "Question Bank"];

const state = {
  cfg: {}, student: null, attendance: [], examTables: {}, legacyMarks: [],
  homework: [], files: [], timetable: [], notices: [],
  page: "hub", selectedExamId: "", fileCat: "All"
};

const MENU = [
  {
    cat: "Academics",
    items: [
      { id: "marks", icon: "🏆", label: "Exam Marks & Report Card", desc: "FA1–SA2 & custom exam scores, grade & printable report" },
      { id: "attendance", icon: "📅", label: "My Attendance", desc: "Present, Absent, Leave & Holiday register with %" },
      { id: "timetable", icon: "🕒", label: "Class Timetable", desc: "View daily class schedule & teachers" }
    ]
  },
  {
    cat: "Learning & School",
    items: [
      { id: "homework", icon: "📚", label: "Homework", desc: "View latest class homework & due dates" },
      { id: "files", icon: "📁", label: "Study Materials & Files", desc: "Download notes, syllabus & worksheets" },
      { id: "notices", icon: "📢", label: "Notices & Announcements", desc: "Read latest school & class notices" },
      { id: "idcard", icon: "🪪", label: "Digital ID Card", desc: "View & print your student ID card" },
      { id: "profile", icon: "👤", label: "My Profile & Password", desc: "View details & change your password" }
    ]
  }
];

initPWA();
document.getElementById("logoutBtn").onclick = () => logoutSession("index.html");
const drawer = initSwipeDrawer();
document.getElementById("backHubBtn").onclick = () => openPage("hub");
document.getElementById("closeLbBtn").onclick = () => document.getElementById("lightboxModal").classList.add("hidden");

async function safeGet(path) {
  try { return await cloudGet(path); } catch { return null; }
}

async function init() {
  state.cfg = await loadSchoolConfig();
  applyInstitutionHeader(state.cfg);

  const [stRaw, attRaw, etRaw, mkRaw, hwRaw, flRaw, ttRaw, ntRaw] = await Promise.all([
    safeGet(`students/${session.studentKey}`), safeGet("attendance"), safeGet("examTables"),
    safeGet("marks"), safeGet("homework"), safeGet("files"), safeGet("timetable"), safeGet("notices")
  ]);

  state.student = normalizeStudent(stRaw || { _key: session.studentKey, classId: session.classId, className: session.className, roll: session.roll, name: session.name });
  state.student._key = session.studentKey;
  const s = state.student;

  document.getElementById("welcomeStudent").textContent = `Welcome, ${s.name} (${s.classId})`;
  if (sanitizeUrl(s.photo)) document.getElementById("studentTopPhoto").src = sanitizeUrl(s.photo);

  state.attendance = toList(attRaw)
    .filter(a => String(a.className) === String(s.className) && (a.studentKey === s._key || String(a.roll) === String(s.roll) || a.roll === "HOLIDAY"))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  state.examTables = etRaw || {};
  state.legacyMarks = toList(mkRaw).filter(m => m.studentKey === s._key || (String(m.className) === String(s.className) && String(m.roll) === String(s.roll))).reverse();
  state.homework = toList(hwRaw).filter(h => !h.className || h.className === "All" || String(h.className) === String(s.className)).reverse();
  state.files = toList(flRaw).filter(f => !f.className || f.className === "All" || String(f.className) === String(s.className)).reverse();
  state.timetable = toList(ttRaw).filter(t => String(t.className) === String(s.className));
  state.notices = toList(ntRaw).filter(n => !n.className || n.className === "All" || String(n.className) === String(s.className)).reverse();

  renderMenu();
  renderPage();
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
    <button class="drawer-item ${state.page === "hub" ? "active" : ""}" data-id="hub"><span>🏠</span><span>All Options (Home)</span></button>
    ${MENU.map(g => `<div class="drawer-cat">${g.cat}</div>${g.items.map(i => `<button class="drawer-item ${state.page === i.id ? "active" : ""}" data-id="${i.id}"><span>${i.icon}</span><span>${i.label}</span></button>`).join("")}`).join("")}
  `;
  wrap.querySelectorAll(".drawer-item").forEach(b => (b.onclick = () => openPage(b.dataset.id)));
}

function renderPage() {
  const el = document.getElementById("workspace");
  const s = state.student;
  const attStats = computeStudentAttendanceStats(state.attendance);

  if (state.page === "hub") {
    el.innerHTML = `
      <div class="hub-intro"><h2>Student Portal — ${escapeHTML(s.name)}</h2><p>Class ID: <strong>${escapeHTML(s.classId)}</strong> • Class ${escapeHTML(s.className)}, Roll ${escapeHTML(s.roll)}</p></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Attendance</div><div class="kpi-value" data-count-to="${attStats.pct}" data-count-suffix="%">0%</div></div>
        <div class="kpi-card"><div class="kpi-label">Homework</div><div class="kpi-value" data-count-to="${state.homework.length}">0</div></div>
        <div class="kpi-card"><div class="kpi-label">Study Files</div><div class="kpi-value" data-count-to="${state.files.length}">0</div></div>
        <div class="kpi-card"><div class="kpi-label">Notices</div><div class="kpi-value" data-count-to="${state.notices.length}">0</div></div>
      </div>
      ${MENU.map(g => `<div class="hub-section"><div class="hub-section-title">${g.cat}</div><div class="hub-grid">${g.items.map(i => `<button class="hub-card" data-id="${i.id}"><div class="hub-card-icon">${i.icon}</div><div class="hub-card-title">${i.label}</div><div class="hub-card-desc">${i.desc}</div></button>`).join("")}</div></div>`).join("")}
    `;
    animateCounters(el);
    el.querySelectorAll(".hub-card").forEach(c => (c.onclick = () => openPage(c.dataset.id)));
    return;
  }

  if (state.page === "marks") {
    renderStudentMarksView(el, { student: s, cfg: state.cfg, examTables: state.examTables, legacyMarks: state.legacyMarks, selectedExamId: state.selectedExamId, onSelectExam: exId => { state.selectedExamId = exId; renderPage(); } });
  } else if (state.page === "attendance") {
    el.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Attendance %</div><div class="kpi-value">${attStats.pct}%</div></div>
        <div class="kpi-card"><div class="kpi-label">Present</div><div class="kpi-value">${attStats.present}</div></div>
        <div class="kpi-card"><div class="kpi-label">Absent</div><div class="kpi-value">${attStats.absent}</div></div>
        <div class="kpi-card"><div class="kpi-label">Leave</div><div class="kpi-value">${attStats.leave}</div></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">📅 My Attendance Register</div></div>
        <div class="table-wrap"><table><thead><tr><th>Date</th><th>Status</th></tr></thead><tbody>${state.attendance.length === 0 ? `<tr><td colspan="2" style="color:var(--muted);">No attendance records yet.</td></tr>` : state.attendance.map(a => `<tr><td>${escapeHTML(a.date)}</td><td><span class="badge ${a.status === "Present" ? "badge-present" : a.status === "Leave" ? "badge-leave" : a.status === "Holiday" ? "badge-cat" : "badge-absent"}">${a.status === "Holiday" ? "🎉 Holiday: " + escapeHTML(a.name || "") : escapeHTML(a.status)}</span></td></tr>`).join("")}</tbody></table></div>
      </div>
    `;
  } else if (state.page === "homework") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">📚 Class ${escapeHTML(s.className)} Homework</div></div>${state.homework.length === 0 ? `<div class="empty-state"><strong>No Homework Assigned</strong></div>` : state.homework.map(h => `<div class="sms-preview-card"><div class="sms-preview-head"><strong>${escapeHTML(h.subject)}</strong><span class="badge badge-cat">Due: ${escapeHTML(h.dueDate)}</span></div><div class="sms-preview-text">${escapeHTML(h.description)}</div></div>`).join("")}</div>`;
  } else if (state.page === "files") {
    const list = state.files.filter(f => state.fileCat === "All" || f.category === state.fileCat);
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">📁 Study Materials (${list.length})</div></div><div class="filter-pills">${["All", ...FILE_CATS].map(c => `<button class="pill-btn ${state.fileCat === c ? "active" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>${list.length === 0 ? `<div class="empty-state"><strong>No Files Yet</strong></div>` : `<div class="media-grid">${list.map(f => `<div class="media-card"><div class="media-body"><span class="badge badge-cat">${escapeHTML(f.category)}</span><h4 style="margin-top:8px;">📄 ${escapeHTML(f.title)}</h4><p style="font-size:0.78rem;color:var(--muted);">${escapeHTML(f.uploadedAt || "")}</p></div><div class="media-actions"><a class="btn btn-primary btn-sm" href="${sanitizeUrl(f.fileUrl)}" download="${escapeHTML(f.fileName || "file")}" target="_blank" rel="noopener">⬇ Open</a></div></div>`).join("")}</div>`}</div>`;
    el.querySelectorAll(".pill-btn").forEach(b => b.onclick = () => { state.fileCat = b.dataset.cat; renderPage(); });
  } else if (state.page === "timetable") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">🕒 Class ${escapeHTML(s.className)} Timetable</div></div>${state.timetable.length === 0 ? `<div class="empty-state"><strong>No Timetable Published Yet</strong></div>` : `<div class="table-wrap"><table><thead><tr><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th></tr></thead><tbody>${state.timetable.map(t => `<tr><td><strong>${escapeHTML(t.day)}</strong></td><td>${escapeHTML(t.time)}</td><td><strong>${escapeHTML(t.subject)}</strong></td><td>${escapeHTML(t.teacher)}</td></tr>`).join("")}</tbody></table></div>`}</div>`;
  } else if (state.page === "notices") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">📢 School Notices</div></div>${state.notices.length === 0 ? `<div class="empty-state"><strong>No Notices Yet</strong></div>` : state.notices.map(n => `<div class="sms-preview-card"><div class="sms-preview-head"><strong>${escapeHTML(n.title)}</strong><span style="font-size:0.75rem;color:var(--muted);">${escapeHTML(n.date || "")}</span></div><div class="sms-preview-text">${escapeHTML(n.body)}</div></div>`).join("")}</div>`;
  } else if (state.page === "idcard") {
    const logo = sanitizeUrl(state.cfg.logoUrl) || "logos/school-logo.jpg";
    const photo = sanitizeUrl(s.photo) || logo;
    el.innerHTML = `<div class="card" style="max-width:420px;margin:0 auto;text-align:center;"><div style="background:linear-gradient(135deg,#1e3a8a,#7e22ce);color:#fff;padding:16px;border-radius:12px 12px 0 0;"><img src="${logo}" style="width:52px;height:52px;border-radius:10px;background:#fff;padding:3px;object-fit:contain;" alt=""><div style="font-weight:800;font-size:1.04rem;margin-top:6px;">${escapeHTML(state.cfg.schoolName)}</div><div style="font-size:0.74rem;opacity:0.9;">OFFICIAL STUDENT IDENTITY CARD</div></div><div style="padding:18px;border:1px solid var(--border);border-top:none;border-radius:0 0 12px 12px;"><img src="${photo}" style="width:94px;height:108px;object-fit:cover;border-radius:10px;border:3px solid var(--accent);margin-bottom:10px;" alt=""><h3 style="margin-bottom:4px;">${escapeHTML(s.name)}</h3><p style="font-size:0.86rem;color:var(--muted);margin-bottom:12px;">Class ID: <strong>${escapeHTML(s.classId)}</strong> • Class ${escapeHTML(s.className)} • Roll ${escapeHTML(s.roll)}</p><div style="text-align:left;font-size:0.84rem;border-top:1px solid var(--border);padding-top:10px;display:flex;flex-direction:column;gap:4px;"><div><strong>Parent:</strong> ${escapeHTML(s.parentName || "—")}</div><div><strong>Contact:</strong> ${escapeHTML(s.phone || "—")}</div><div><strong>School Ph:</strong> ${escapeHTML(state.cfg.phone || "")}</div></div><button onclick="window.print()" class="btn btn-primary btn-block no-print" style="margin-top:14px;">🖨️ Print / Save ID Card</button></div></div>`;
  } else if (state.page === "profile") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">👤 My Student Profile</div></div><div class="table-wrap"><table><tbody><tr><th>Name</th><td><strong>${escapeHTML(s.name)}</strong></td></tr><tr><th>Unique Class ID</th><td><span class="badge badge-cat">${escapeHTML(s.classId)}</span></td></tr><tr><th>Class &amp; Roll</th><td>Class ${escapeHTML(s.className)} • Roll ${escapeHTML(s.roll)}</td></tr><tr><th>Parent</th><td>${escapeHTML(s.parentName || "—")} (${escapeHTML(s.phone || "—")})</td></tr></tbody></table></div></div><div class="card"><div class="card-header"><div class="card-title">🔑 Change My Password</div></div><form id="stPwForm"><div class="form-grid"><div class="form-group"><label>Current Password</label><div class="pass-wrap"><input id="spCur" type="password" required /><button type="button" class="pass-toggle" data-target="spCur">🫥</button></div></div><div class="form-group"><label>New Password</label><div class="pass-wrap"><input id="spNew" type="password" minlength="4" required /><button type="button" class="pass-toggle" data-target="spNew">🫥</button></div></div></div><button type="submit" class="btn btn-primary">🔐 Update Password</button></form></div>`;
    bindPasswordToggles(el);
    document.getElementById("stPwForm").onsubmit = async e => {
      e.preventDefault();
      try {
        await changeOwnPassword({ role: "student", id: s._key, currentPassword: document.getElementById("spCur").value, newPassword: document.getElementById("spNew").value });
        document.getElementById("spCur").value = ""; document.getElementById("spNew").value = "";
        showToast("✅ Password updated!", "success");
      } catch (err) { showToast("❌ " + err.message, "error"); }
    };
  }
}

init();
