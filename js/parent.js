import { initSwipeDrawer } from "./drawer.js";
import { initPWA } from "./pwa.js";
import {
  loadSchoolConfig, applyInstitutionHeader, cloudGet, toList, normalizeStudent,
  escapeHTML, sanitizeUrl, animateCounters
} from "./cloud.js";
import { requireRole, logoutSession } from "./auth.js";
import { renderStudentMarksView } from "./marks-engine.js";
import { computeStudentAttendanceStats } from "./attendance-engine.js";

const session = requireRole("parent");
if (!session) throw new Error("Unauthorized");

const state = {
  cfg: {}, child: null, attendance: [], examTables: {}, legacyMarks: [],
  homework: [], files: [], timetable: [], notices: [],
  page: "hub", selectedExamId: ""
};

const MENU = [
  {
    cat: "Child's Progress",
    items: [
      { id: "attendance", icon: "📅", label: "Child's Attendance", desc: "Daily Present/Absent/Leave register & percentage" },
      { id: "marks", icon: "🏆", label: "Examination Marks", desc: "FA1–SA2 & custom exam marks, percentage & report card" },
      { id: "timetable", icon: "🕒", label: "Class Timetable", desc: "View child's daily class periods & teachers" }
    ]
  },
  {
    cat: "School Updates",
    items: [
      { id: "homework", icon: "📚", label: "Homework", desc: "Check assigned homework & due dates" },
      { id: "files", icon: "📁", label: "Study Materials", desc: "View notes, circulars & worksheets" },
      { id: "notices", icon: "📢", label: "Notices & Announcements", desc: "Official school & class announcements" }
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
    safeGet(`students/${session.linkedStudentKey}`), safeGet("attendance"), safeGet("examTables"),
    safeGet("marks"), safeGet("homework"), safeGet("files"), safeGet("timetable"), safeGet("notices")
  ]);

  state.child = normalizeStudent(stRaw || { _key: session.linkedStudentKey, classId: session.classId, className: session.className, roll: session.roll, name: session.childName });
  state.child._key = session.linkedStudentKey;
  const s = state.child;

  document.getElementById("welcomeParent").textContent = `Parent of ${s.name} (${s.classId})`;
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
  const s = state.child;
  const attStats = computeStudentAttendanceStats(state.attendance);

  if (state.page === "hub") {
    el.innerHTML = `
      <div class="hub-intro"><h2>Parent Portal — ${escapeHTML(session.parentName || "Parent")}</h2><p>Linked Student: <strong>${escapeHTML(s.name)}</strong> • Class ID: <strong>${escapeHTML(s.classId)}</strong> (Class ${escapeHTML(s.className)}, Roll ${escapeHTML(s.roll)})</p></div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Child's Attendance</div><div class="kpi-value" data-count-to="${attStats.pct}" data-count-suffix="%">0%</div></div>
        <div class="kpi-card"><div class="kpi-label">Days Present</div><div class="kpi-value" data-count-to="${attStats.present}">0</div></div>
        <div class="kpi-card"><div class="kpi-label">Homework</div><div class="kpi-value" data-count-to="${state.homework.length}">0</div></div>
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
      <div class="card"><div class="card-header"><div class="card-title">📅 ${escapeHTML(s.name)}'s Attendance Register</div></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Status</th></tr></thead><tbody>${state.attendance.length === 0 ? `<tr><td colspan="2" style="color:var(--muted);">No records yet.</td></tr>` : state.attendance.map(a => `<tr><td>${escapeHTML(a.date)}</td><td><span class="badge ${a.status === "Present" ? "badge-present" : a.status === "Leave" ? "badge-leave" : a.status === "Holiday" ? "badge-cat" : "badge-absent"}">${a.status === "Holiday" ? "🎉 Holiday: " + escapeHTML(a.name || "") : escapeHTML(a.status)}</span></td></tr>`).join("")}</tbody></table></div></div>
    `;
  } else if (state.page === "homework") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">📚 Class ${escapeHTML(s.className)} Homework</div></div>${state.homework.length === 0 ? `<div class="empty-state"><strong>No Homework Assigned</strong></div>` : state.homework.map(h => `<div class="sms-preview-card"><div class="sms-preview-head"><strong>${escapeHTML(h.subject)}</strong><span class="badge badge-cat">Due: ${escapeHTML(h.dueDate)}</span></div><div class="sms-preview-text">${escapeHTML(h.description)}</div></div>`).join("")}</div>`;
  } else if (state.page === "files") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">📁 Study Materials</div></div>${state.files.length === 0 ? `<div class="empty-state"><strong>No Materials Uploaded</strong></div>` : `<div class="media-grid">${state.files.map(f => `<div class="media-card"><div class="media-body"><span class="badge badge-cat">${escapeHTML(f.category)}</span><h4 style="margin-top:8px;">📄 ${escapeHTML(f.title)}</h4><p style="font-size:0.78rem;color:var(--muted);">${escapeHTML(f.uploadedAt || "")}</p></div><div class="media-actions"><a class="btn btn-primary btn-sm" href="${sanitizeUrl(f.fileUrl)}" download="${escapeHTML(f.fileName || "file")}" target="_blank" rel="noopener">⬇ Open</a></div></div>`).join("")}</div>`}</div>`;
  } else if (state.page === "timetable") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">🕒 Class ${escapeHTML(s.className)} Timetable</div></div>${state.timetable.length === 0 ? `<div class="empty-state"><strong>No Timetable Published</strong></div>` : `<div class="table-wrap"><table><thead><tr><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th></tr></thead><tbody>${state.timetable.map(t => `<tr><td><strong>${escapeHTML(t.day)}</strong></td><td>${escapeHTML(t.time)}</td><td><strong>${escapeHTML(t.subject)}</strong></td><td>${escapeHTML(t.teacher)}</td></tr>`).join("")}</tbody></table></div>`}</div>`;
  } else if (state.page === "notices") {
    el.innerHTML = `<div class="card"><div class="card-header"><div class="card-title">📢 School Notices</div></div>${state.notices.length === 0 ? `<div class="empty-state"><strong>No Notices Posted</strong></div>` : state.notices.map(n => `<div class="sms-preview-card"><div class="sms-preview-head"><strong>${escapeHTML(n.title)}</strong><span style="font-size:0.75rem;color:var(--muted);">${escapeHTML(n.date || "")}</span></div><div class="sms-preview-text">${escapeHTML(n.body)}</div></div>`).join("")}</div>`;
  }
}

init();
