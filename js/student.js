import { initSwipeDrawer } from "./drawer.js";
import {
  loadSchoolConfig, applyInstitutionHeader, cloudGet, cloudPush, toList, escapeHTML, sanitizeUrl, showToast
} from "./cloud.js";

const isParent = false;
const sessionKey = "st_student_session";
const session = JSON.parse(sessionStorage.getItem(sessionKey) || "null");
if (!session) window.location.href = "index.html";

const FILE_CATS = ["Homework", "Notes", "Timetable", "Circulars", "Syllabus"];
const IMG_CATS = ["Events", "Classroom", "Timetable", "Achievements"];

const state = {
  student: null,
  attendance: [],
  marks: [],
  files: [],
  images: [],
  cfg: {},
  notices: [],
  timetable: [],
  leaves: [],
  page: "hub",
  fileCat: "All",
  imgCat: "All"
};

const MENU = [
  {
    cat: "Academics",
    items: [
      { id: "dashboard", icon: "👤", label: "Academic Profile", desc: "Student info, attendance % & parent details" },
      { id: "attendance", icon: "📅", label: "Attendance Register", desc: "Check daily Present, Absent & Holiday history" },
      { id: "marks", icon: "🏆", label: "Exam Marks", desc: "View subject scores & report cards" }
    ]
  },
  {
    cat: "School Services",
    items: [
      { id: "idcard", icon: "🪪", label: "Digital ID Card", desc: "View & print your student ID card" },
      { id: "notices", icon: "📢", label: "School Notices", desc: "Read latest school announcements" }
    ]
  }
];

document.getElementById("logoutBtn").onclick = () => { sessionStorage.removeItem(sessionKey); window.location.href = "index.html"; };
const drawer = initSwipeDrawer();
document.getElementById("backHubBtn").onclick = () => openPage("hub");
document.getElementById("closeLbBtn").onclick = () => document.getElementById("lightboxModal").classList.add("hidden");

async function init() {
  const cfg = await loadSchoolConfig();
  state.cfg = cfg;
  applyInstitutionHeader(cfg);

  const safeGet = async p => { try { return await cloudGet(p); } catch { return null; } };
  const [stObj, att, mk, fl, im, nt, tt, lv] = await Promise.all([
    safeGet(`students/${session.key}`), safeGet("attendance"), safeGet("marks"),
    safeGet("files"), safeGet("images"), safeGet("notices"),
    safeGet("timetable"), safeGet("leaves")
  ]);

  state.student = stObj || { className: session.className, roll: session.roll, name: "Student", phone: "" };
  const s = state.student;

  document.getElementById("welcomeStudent").textContent = isParent
    ? `Parent Portal — ${s.name} (Class ${s.className}, Roll ${s.roll})`
    : `Welcome, ${s.name} (Class ${s.className}, Roll ${s.roll})`;

  if (sanitizeUrl(s.photo)) {
    document.getElementById("studentTopPhoto").src = sanitizeUrl(s.photo);
  }

  state.attendance = toList(att).filter(a => String(a.className) === String(s.className) && (String(a.roll) === String(s.roll) || a.roll === "HOLIDAY"));
  state.marks = toList(mk).filter(m => String(m.className) === String(s.className) && String(m.roll) === String(s.roll)).reverse();
  state.files = toList(fl).filter(f => f.className === "All" || String(f.className) === String(s.className)).reverse();
  state.images = toList(im).filter(i => i.className === "All" || String(i.className) === String(s.className)).reverse();
  state.notices = toList(nt).reverse();
  state.timetable = toList(tt).filter(t => String(t.className) === String(s.className));
  state.leaves = toList(lv).filter(l => String(l.className) === String(s.className) && String(l.roll) === String(s.roll)).reverse();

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
    ${MENU.map(g => `
      <div class="drawer-cat">${g.cat}</div>
      ${g.items.map(i => `<button class="drawer-item ${state.page === i.id ? "active" : ""}" data-id="${i.id}"><span>${i.icon}</span><span>${i.label}</span></button>`).join("")}
    `).join("")}
  `;
  wrap.querySelectorAll(".drawer-item").forEach(b => (b.onclick = () => openPage(b.dataset.id)));
}

function renderPage() {
  const el = document.getElementById("workspace");
  const s = state.student;
  const workingDays = state.attendance.filter(a => a.roll !== "HOLIDAY");
  const present = workingDays.filter(a => a.status === "Present").length;
  const pct = workingDays.length ? Math.round((present / workingDays.length) * 100) : 100;

  if (state.page === "hub") {
    el.innerHTML = `
      <div class="hub-intro">
        <h2>${isParent ? "Parent Portal" : "Student Portal"} — ${escapeHTML(s.name)}</h2>
        <p>Select any option below. Inside a section, swipe from the left edge or tap Menu to switch.</p>
      </div>
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Attendance</div><div class="kpi-value">${pct}%</div></div>
        <div class="kpi-card"><div class="kpi-label">Exams</div><div class="kpi-value">${state.marks.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Notices</div><div class="kpi-value">${state.notices.length}</div></div>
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
    `;
    el.querySelectorAll(".hub-card").forEach(c => (c.onclick = () => openPage(c.dataset.id)));
    return;
  }
  if (state.page === "dashboard") {
    el.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Attendance %</div><div class="kpi-value">${pct}%</div></div>
        <div class="kpi-card"><div class="kpi-label">Days Present</div><div class="kpi-value">${present}/${state.attendance.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Exam Records</div><div class="kpi-value">${state.marks.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">Notices</div><div class="kpi-value">${state.notices.length}</div></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Student Details</div></div>
        <div class="table-wrap">
          <table>
            <tbody>
              <tr><th>Student Name</th><td><strong>${escapeHTML(s.name)}</strong></td></tr>
              <tr><th>Class &amp; Roll Number</th><td>Class ${escapeHTML(s.className)} • Roll No. ${escapeHTML(s.roll)}</td></tr>
              <tr><th>Parent Name</th><td>${escapeHTML(s.parentName || "—")}</td></tr>
              <tr><th>Registered SMS Mobile</th><td>${escapeHTML(s.phone)}</td></tr>
              ${s.remarks ? `<tr><th>Teacher Remarks</th><td>${escapeHTML(s.remarks)}</td></tr>` : ""}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (state.page === "attendance") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">Attendance Register (${pct}%)</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              ${state.attendance.length === 0 ? `<tr><td colspan="2" style="color:var(--muted)">No attendance recorded yet.</td></tr>` :
                state.attendance.map(a => `<tr><td>${escapeHTML(a.date)}</td><td><span class="badge ${a.status === "Present" ? "badge-present" : a.status === "Holiday" ? "badge-cat" : "badge-absent"}">${a.status === "Holiday" ? "🎉 Holiday: " + escapeHTML(a.name || "") : escapeHTML(a.status)}</span></td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (state.page === "marks") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">Exam Marks &amp; Report Card</div></div>
        ${state.marks.length === 0 ? `<p style="color:var(--muted)">No exam marks published yet.</p>` :
          state.marks.map(m => {
            const p = Math.round((m.scored / m.total) * 100);
            return `
              <div style="padding:12px;border:1px solid var(--border);border-radius:10px;margin-bottom:10px;background:var(--surface-2);">
                <div style="display:flex;justify-content:space-between;">
                  <strong>${escapeHTML(m.subject)} <span style="font-weight:400;color:var(--muted);">(${escapeHTML(m.exam)} • ${escapeHTML(m.date)})</span></strong>
                  <strong>${m.scored}/${m.total} (${p}%)</strong>
                </div>
                <div class="progress-bar"><div class="progress-fill" style="width:${p}%"></div></div>
              </div>`;
          }).join("")}
      </div>
    `;
  } else if (state.page === "files") {
    const list = state.files.filter(f => state.fileCat === "All" || f.category === state.fileCat);
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">Study Files &amp; Homework</div></div>
        <div class="filter-pills">${["All", ...FILE_CATS].map(c => `<button class="pill-btn ${state.fileCat === c ? "active" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>
        <div class="media-grid">
          ${list.map(f => `
            <div class="media-card">
              <div class="media-body">
                <span class="badge badge-cat">${escapeHTML(f.category)}</span>
                <h4 style="margin-top:8px;">📄 ${escapeHTML(f.title)}</h4>
                <p style="font-size:0.78rem;color:var(--muted);">${escapeHTML(f.uploadedAt)}</p>
              </div>
              <div class="media-actions"><a class="btn btn-primary btn-sm" href="${f.fileUrl}" download="${escapeHTML(f.fileName)}" target="_blank">⬇ Open / Download</a></div>
            </div>`).join("")}
        </div>
      </div>
    `;
    el.querySelectorAll(".pill-btn").forEach(b => b.onclick = () => { state.fileCat = b.dataset.cat; renderPage(); });
  } else if (state.page === "images") {
    const list = state.images.filter(i => state.imgCat === "All" || i.category === state.imgCat);
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">Class Photo Gallery</div></div>
        <div class="filter-pills">${["All", ...IMG_CATS].map(c => `<button class="pill-btn ${state.imgCat === c ? "active" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>
        <div class="media-grid">
          ${list.map(img => `
            <div class="media-card">
              <img src="${sanitizeUrl(img.url)}" class="media-thumb" data-title="${escapeHTML(img.title)}" alt="" />
              <div class="media-body">
                <span class="badge badge-cat">${escapeHTML(img.category)}</span>
                <h4 style="margin-top:6px;">${escapeHTML(img.title)}</h4>
                <p style="font-size:0.76rem;color:var(--muted);">${escapeHTML(img.uploadedAt)}</p>
              </div>
            </div>`).join("")}
        </div>
      </div>
    `;
    el.querySelectorAll(".pill-btn").forEach(b => b.onclick = () => { state.imgCat = b.dataset.cat; renderPage(); });
    el.querySelectorAll(".media-thumb").forEach(im => {
      im.onclick = () => {
        document.getElementById("lbImg").src = im.src;
        document.getElementById("lbTitle").textContent = im.dataset.title;
        document.getElementById("lightboxModal").classList.remove("hidden");
      };
    });
  } else if (state.page === "timetable") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">🕒 Class ${escapeHTML(s.className)} Timetable</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Day</th><th>Time</th><th>Subject</th><th>Teacher</th></tr></thead>
            <tbody>
              ${state.timetable.length === 0 ? `<tr><td colspan="4" style="color:var(--muted)">No timetable published for Class ${escapeHTML(s.className)} yet.</td></tr>` :
                state.timetable.map(t => `<tr><td><strong>${escapeHTML(t.day)}</strong></td><td>${escapeHTML(t.time)}</td><td>${escapeHTML(t.subject)}</td><td>${escapeHTML(t.teacher)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } else if (state.page === "idcard") {
    const logo = sanitizeUrl(state.cfg.logoUrl) || "logos/default-logo.svg";
    const photo = sanitizeUrl(s.photo) || logo;
    el.innerHTML = `
      <div class="card" style="max-width:420px;margin:0 auto;text-align:center;">
        <div style="background:linear-gradient(135deg,#1d4ed8,#7e22ce);color:#fff;padding:14px;border-radius:10px 10px 0 0;">
          <img src="${logo}" style="width:48px;height:48px;border-radius:8px;background:#fff;padding:3px;" alt="">
          <div style="font-weight:800;font-size:1rem;margin-top:4px;">${escapeHTML(state.cfg.schoolName)}</div>
          <div style="font-size:0.74rem;opacity:0.9;">STUDENT IDENTITY CARD</div>
        </div>
        <div style="padding:18px;border:1px solid var(--border);border-top:none;border-radius:0 0 10px 10px;">
          <img src="${photo}" style="width:92px;height:105px;object-fit:cover;border-radius:10px;border:3px solid var(--accent);margin-bottom:10px;" alt="">
          <h3 style="margin-bottom:4px;">${escapeHTML(s.name)}</h3>
          <p style="font-size:0.86rem;color:var(--muted);margin-bottom:12px;">Class ${escapeHTML(s.className)} • Roll No: ${escapeHTML(s.roll)}</p>
          <div style="text-align:left;font-size:0.84rem;border-top:1px solid var(--border);padding-top:10px;">
            <div><strong>Parent:</strong> ${escapeHTML(s.parentName || "—")}</div>
            <div><strong>Mobile:</strong> ${escapeHTML(s.phone)}</div>
            <div><strong>School Ph:</strong> ${escapeHTML(state.cfg.phone || "")}</div>
          </div>
          <button onclick="window.print()" class="btn btn-primary btn-block" style="margin-top:14px;">🖨️ Print / Save ID Card</button>
        </div>
      </div>
    `;
  } else if (state.page === "leave") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">📩 Request Leave</div></div>
        <form id="lvForm">
          <div class="form-grid">
            <div class="form-group"><label>Leave Date</label><input id="lvDate" type="date" value="${new Date().toISOString().slice(0,10)}" required /></div>
            <div class="form-group"><label>Reason</label><input id="lvReason" placeholder="e.g. Fever / Family function" required /></div>
          </div>
          <button type="submit" class="btn btn-primary">📤 Submit Leave Request</button>
        </form>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">My Leave History (${state.leaves.length})</div></div>
        ${state.leaves.length === 0 ? `<p style="color:var(--muted)">No leave requests submitted.</p>` :
          state.leaves.map(l => `
            <div style="padding:10px;border:1px solid var(--border);border-radius:8px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;">
              <div><strong>${escapeHTML(l.date)}</strong> — ${escapeHTML(l.reason)}</div>
              <span class="badge ${l.status === "Approved" ? "badge-present" : l.status === "Rejected" ? "badge-absent" : "badge-cat"}">${escapeHTML(l.status || "Pending")}</span>
            </div>`).join("")}
      </div>
    `;
    document.getElementById("lvForm").onsubmit = async e => {
      e.preventDefault();
      await cloudPush("leaves", {
        className: s.className,
        roll: s.roll,
        name: s.name,
        date: document.getElementById("lvDate").value,
        reason: document.getElementById("lvReason").value.trim(),
        status: "Pending"
      });
      showToast("✅ Leave request sent to Teacher!", "success");
      await init();
    };
  } else if (state.page === "notices") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">School Notices &amp; Announcements</div></div>
        ${state.notices.length === 0 ? `<p style="color:var(--muted)">No notices posted yet.</p>` :
          state.notices.map(n => `
            <div style="padding:12px;border:1px solid var(--border);border-radius:10px;margin-bottom:10px;background:var(--surface-2);">
              <strong>${escapeHTML(n.title)}</strong>
              <p style="font-size:0.88rem;margin-top:4px;">${escapeHTML(n.body)}</p>
              <div style="font-size:0.75rem;color:var(--muted);margin-top:4px;">${escapeHTML(n.date)}</div>
            </div>`).join("")}
      </div>
    `;
  }
}

init();
