import { initSwipeDrawer } from "./drawer.js";
import {
  loadSchoolConfig, applyInstitutionHeader, cloudGet, cloudSet, cloudPush, cloudDelete,
  toList, uploadImageToCloud, uploadFileToCloud, sendCloudSMS, escapeHTML, sanitizeUrl, showToast
} from "./cloud.js";

const session = JSON.parse(sessionStorage.getItem("st_teacher_session") || "null");
if (!session) window.location.href = "index.html";

const FILE_CATS = ["Homework", "Notes", "Timetable", "Circulars", "Syllabus"];
const IMG_CATS = ["Events", "Classroom", "Timetable", "Achievements"];

const state = {
  cfg: {},
  students: [],
  attendance: [],
  marks: [],
  files: [],
  images: [],
  notices: [],
  smsLogs: [],
  page: "hub",
  search: "",
  filterClass: "All",
  attClass: "",
  attDate: new Date().toISOString().slice(0, 10),
  wkClass: "",
  fileCat: "All",
  imgCat: "All"
};

const MENU = [
  {
    cat: "Students & Attendance",
    items: [
      { id: "students", icon: "👥", label: "Manage Students", desc: "Add, edit, delete students & cloud photos" },
      { id: "attendance", icon: "✅", label: "Today's Attendance", desc: "Tap Present/Absent for today + Auto Absent SMS" }
    ]
  },
  {
    cat: "Academics & SMS",
    items: [
      { id: "marks", icon: "📝", label: "Exam Marks", desc: "Publish subject marks & report cards" },
      { id: "weekly", icon: "📅", label: "Weekly SMS Report", desc: "Send class-wise weekly summary SMS" },
      { id: "notices", icon: "📢", label: "School Notices", desc: "Post announcements for all students" },
      { id: "smslogs", icon: "📨", label: "SMS Activity Logs", desc: "Check sent Absent & Weekly SMS history" }
    ]
  }
];

document.getElementById("welcomeTeacher").textContent = `Welcome, ${session.username.toUpperCase()} (Teacher)`;
document.getElementById("logoutBtn").onclick = () => { sessionStorage.removeItem("st_teacher_session"); window.location.href = "index.html"; };
const drawer = initSwipeDrawer();
document.getElementById("backHubBtn").onclick = () => openPage("hub");
document.getElementById("closeEditModal").onclick = () => document.getElementById("editModal").classList.add("hidden");
document.getElementById("closeLbBtn").onclick = () => document.getElementById("lightboxModal").classList.add("hidden");
document.getElementById("refreshCloudBtn").onclick = () => syncAll(true);

async function safeGet(path) {
  try { return await cloudGet(path); } catch { return null; }
}

async function syncAll(notify = false) {
  try {
    state.cfg = await loadSchoolConfig();
    applyInstitutionHeader(state.cfg);
  } catch {}
  const [st, att, mk, fl, im, nt, tt, lv, sl] = await Promise.all([
    safeGet("students"), safeGet("attendance"), safeGet("marks"),
    safeGet("files"), safeGet("images"), safeGet("notices"),
    safeGet("timetable"), safeGet("leaves"), safeGet("smsLogs")
  ]);
  state.students = toList(st);
  state.attendance = toList(att);
  state.marks = toList(mk).reverse();
  state.files = toList(fl).reverse();
  state.images = toList(im).reverse();
  state.notices = toList(nt).reverse();
  state.timetable = toList(tt);
  state.leaves = toList(lv).reverse();
  state.smsLogs = toList(sl).reverse();
  // Auto-Holiday: if yesterday's attendance was not sent for any class, automatically mark it as Holiday
  try {
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yStr = yest.toISOString().slice(0, 10);
    const classes = [...new Set(state.students.map(s => String(s.className)))];
    for (const cls of classes) {
      const hasAny = state.attendance.some(a => a.date === yStr && String(a.className) === cls);
      if (!hasAny) {
        const key = `HOLIDAY_${yStr}_${cls}`.replace(/[.#$/[\]]/g, "-");
        const rec = { date: yStr, className: cls, roll: "HOLIDAY", name: "Auto Holiday", status: "Holiday" };
        await cloudSet(`attendance/${key}`, rec);
        state.attendance.push({ _key: key, ...rec });
      }
    }
  } catch {}
  renderMenu();
  renderPage();
  if (notify) showToast("✅ Synced with Cloud!", "success");
}

function getClasses() {
  return [...new Set(state.students.map(s => String(s.className)))].sort();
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

function renderHub(el) {
  const today = new Date().toISOString().slice(0, 10);
  const absentToday = state.attendance.filter(a => a.date === today && a.status === "Absent").length;
  el.innerHTML = `
    <div class="hub-intro">
      <h2>Teacher Workspace</h2>
      <p>Choose any option below to get started. Once inside, swipe from the left edge or tap Menu to switch.</p>
    </div>
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Students</div><div class="kpi-value">${state.students.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Absent Today</div><div class="kpi-value">${absentToday}</div></div>
      <div class="kpi-card"><div class="kpi-label">Notices</div><div class="kpi-value">${state.notices.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">SMS Logs</div><div class="kpi-value">${state.smsLogs.length}</div></div>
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
}

function renderPage() {
  const el = document.getElementById("workspace");
  switch (state.page) {
    case "hub": renderHub(el); break;
    case "students": renderStudents(el); break;
    case "attendance": renderAttendance(el); break;
    case "marks": renderMarks(el); break;
    case "weekly": renderWeekly(el); break;
    case "files": renderFiles(el); break;
    case "images": renderImages(el); break;
    case "notices": renderNotices(el); break;
    case "timetable": renderTimetable(el); break;
    case "leaves": renderLeaves(el); break;
    case "smslogs": renderSmsLogs(el); break;
    default: renderHub(el);
  }
}

function renderDashboard(el) {
  const today = new Date().toISOString().slice(0, 10);
  const todayAtt = state.attendance.filter(a => a.date === today);
  const absentToday = todayAtt.filter(a => a.status === "Absent").length;

  el.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Total Students</div><div class="kpi-value">${state.students.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Absent Today</div><div class="kpi-value">${absentToday}</div></div>
      <div class="kpi-card"><div class="kpi-label">Notices</div><div class="kpi-value">${state.notices.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">SMS Sent</div><div class="kpi-value">${state.smsLogs.length}</div></div>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Quick Actions</div></div>
      <div class="filter-pills">
        <button class="btn btn-primary" id="qaAtt">✅ Mark Today's Attendance</button>
        <button class="btn btn-ghost" id="qaSt">👥 Add / Update Students</button>
        <button class="btn btn-ghost" id="qaFl">📁 Upload Homework</button>
        <button class="btn btn-ghost" id="qaNt">📢 Post Notice</button>
      </div>
    </div>
  `;
  document.getElementById("qaAtt").onclick = () => { state.page = "attendance"; renderMenu(); renderPage(); };
  document.getElementById("qaSt").onclick = () => { state.page = "students"; renderMenu(); renderPage(); };
  document.getElementById("qaFl").onclick = () => { state.page = "files"; renderMenu(); renderPage(); };
  document.getElementById("qaNt").onclick = () => { state.page = "notices"; renderMenu(); renderPage(); };
}

function renderStudents(el) {
  const classes = getClasses();
  const filtered = state.students.filter(s => {
    const cOk = state.filterClass === "All" || String(s.className) === state.filterClass;
    const q = state.search.toLowerCase();
    const qOk = !q || String(s.name).toLowerCase().includes(q) || String(s.roll).toLowerCase().includes(q) || String(s.phone).includes(q);
    return cOk && qOk;
  });

  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">➕ Add New Student (Photo Saves Automatically to Cloud)</div></div>
      <form id="addStudentForm">
        <div class="form-grid">
          <div class="form-group"><label>Class</label><input id="stClass" placeholder="e.g. 10" required /></div>
          <div class="form-group"><label>Roll Number</label><input id="stRoll" placeholder="e.g. 10" required /></div>
          <div class="form-group"><label>Student Name</label><input id="stName" placeholder="Full Name" required /></div>
          <div class="form-group"><label>Parent Mobile (with 91)</label><input id="stPhone" type="tel" placeholder="919281267188" required /></div>
          <div class="form-group"><label>Parent / Father Name</label><input id="stParent" placeholder="Optional" /></div>
          <div class="form-group"><label>Student Photo</label><input id="stPhoto" type="file" accept="image/*" /></div>
        </div>
        <button type="submit" id="addStBtn" class="btn btn-primary">☁️ Add Student to Cloud</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">All Students (${filtered.length})</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <input id="stSearch" placeholder="Search name, roll, phone..." value="${escapeHTML(state.search)}" style="width:200px;" />
          <select id="stClassFilter" style="width:130px;">
            <option value="All">All Classes</option>
            ${classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.filterClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Photo</th><th>Class</th><th>Roll</th><th>Name</th><th>Parent &amp; Mobile</th><th>Actions</th></tr></thead>
          <tbody>
            ${filtered.length === 0 ? `<tr><td colspan="6" style="color:var(--muted)">No students found.</td></tr>` :
              filtered.map(s => `
              <tr>
                <td>${sanitizeUrl(s.photo) ? `<img src="${sanitizeUrl(s.photo)}" class="avatar" alt="">` : `<span class="avatar">${escapeHTML((s.name || "S")[0]).toUpperCase()}</span>`}</td>
                <td>Class ${escapeHTML(s.className)}</td>
                <td>${escapeHTML(s.roll)}</td>
                <td><strong>${escapeHTML(s.name)}</strong>${s.remarks ? `<div style="font-size:0.75rem;color:var(--muted)">${escapeHTML(s.remarks)}</div>` : ""}</td>
                <td>${escapeHTML(s.parentName || "")} ${s.parentName ? "• " : ""}${escapeHTML(s.phone)}</td>
                <td style="white-space:nowrap;">
                  <button class="btn btn-ghost btn-sm edit-st" data-key="${s._key}">✏️ Edit</button>
                  <button class="btn btn-danger btn-sm del-st" data-key="${s._key}">🗑️ Remove</button>
                </td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("stSearch").oninput = e => { state.search = e.target.value; renderStudents(el); };
  document.getElementById("stClassFilter").onchange = e => { state.filterClass = e.target.value; renderStudents(el); };

  document.getElementById("addStudentForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("addStBtn");
    btn.disabled = true; btn.textContent = "Uploading to Cloud...";
    try {
      const className = document.getElementById("stClass").value.trim();
      const roll = document.getElementById("stRoll").value.trim();
      const name = document.getElementById("stName").value.trim();
      const phone = document.getElementById("stPhone").value.trim();
      const parentName = document.getElementById("stParent").value.trim();
      const file = document.getElementById("stPhoto").files[0];

      const key = `${className}_${roll}`.replace(/[.#$/[\]]/g, "-");
      const photo = file ? await uploadImageToCloud(file, state.cfg, 300) : "";
      await cloudSet(`students/${key}`, { className, roll, name, phone, parentName, remarks: "", photo });

      if (state.cfg.appsScriptUrl) {
        fetch(state.cfg.appsScriptUrl, {
          method: "POST", mode: "no-cors",
          body: JSON.stringify({ action: "addStudent", className, roll, name, phone })
        }).catch(() => {});
      }
      showToast(`${name} added to cloud!`);
      await syncAll();
    } catch (err) {
      showToast("Error: " + err.message);
    } finally {
      btn.disabled = false; btn.textContent = "☁️ Add Student to Cloud";
    }
  };

  el.querySelectorAll(".edit-st").forEach(b => {
    b.onclick = () => {
      const s = state.students.find(x => x._key === b.dataset.key);
      if (!s) return;
      document.getElementById("edKey").value = s._key;
      document.getElementById("edClass").value = s.className;
      document.getElementById("edRoll").value = s.roll;
      document.getElementById("edName").value = s.name;
      document.getElementById("edPhone").value = s.phone;
      document.getElementById("edParent").value = s.parentName || "";
      document.getElementById("edRemarks").value = s.remarks || "";
      document.getElementById("edPhoto").value = "";
      document.getElementById("editModal").classList.remove("hidden");
    };
  });

  el.querySelectorAll(".del-st").forEach(b => {
    b.onclick = async () => {
      if (!confirm("Permanently remove this student from cloud?")) return;
      await cloudDelete(`students/${b.dataset.key}`);
      showToast("Student removed.");
      await syncAll();
    };
  });
}

document.getElementById("editStudentForm").onsubmit = async e => {
  e.preventDefault();
  const btn = document.getElementById("updateStBtn");
  btn.disabled = true; btn.textContent = "Updating Cloud...";
  try {
    const oldKey = document.getElementById("edKey").value;
    const oldObj = state.students.find(x => x._key === oldKey) || {};
    const className = document.getElementById("edClass").value.trim();
    const roll = document.getElementById("edRoll").value.trim();
    const newKey = `${className}_${roll}`.replace(/[.#$/[\]]/g, "-");
    const file = document.getElementById("edPhoto").files[0];
    const photo = file ? await uploadImageToCloud(file, state.cfg, 300) : (oldObj.photo || "");

    const payload = {
      className, roll,
      name: document.getElementById("edName").value.trim(),
      phone: document.getElementById("edPhone").value.trim(),
      parentName: document.getElementById("edParent").value.trim(),
      remarks: document.getElementById("edRemarks").value.trim(),
      photo
    };
    if (oldKey !== newKey) await cloudDelete(`students/${oldKey}`);
    await cloudSet(`students/${newKey}`, payload);
    document.getElementById("editModal").classList.add("hidden");
    showToast("Student updated in cloud!");
    await syncAll();
  } catch (err) {
    showToast("Update failed: " + err.message);
  } finally {
    btn.disabled = false; btn.textContent = "💾 Save Changes to Cloud";
  }
};

function renderAttendance(el) {
  const classes = getClasses();
  if (!state.attClass && classes.length) state.attClass = classes[0];
  const list = state.students.filter(s => String(s.className) === state.attClass);

  // Check if this Date + Class is marked as a Holiday
  const holidayRec = state.attendance.find(
    a => a.date === state.attDate && String(a.className) === state.attClass && a.roll === "HOLIDAY" && a.status === "Holiday"
  );

  // Check if attendance was already submitted & locked for this Date + Class
  const submittedRecords = state.attendance.filter(
    a => a.date === state.attDate && String(a.className) === state.attClass && a.roll !== "HOLIDAY"
  );
  const isLocked = submittedRecords.length > 0;

  // Local draft map for tap buttons before saving
  if (!state.attDraft) state.attDraft = {};
  const draftKeyPrefix = `${state.attDate}_${state.attClass}_`;

  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">✅ Daily Attendance &amp; Auto Absent SMS</div>
      </div>

      <div class="form-grid" style="margin-bottom:14px;">
        <div class="form-group">
          <label>Select Date</label>
          <input type="date" id="attDate" value="${new Date().toISOString().slice(0, 10)}" min="${new Date().toISOString().slice(0, 10)}" max="${new Date().toISOString().slice(0, 10)}" readonly />
        </div>
        <div class="form-group">
          <label>Select Class</label>
          <select id="attClass">
            ${classes.length ? classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.attClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("") : `<option value="">Add students first</option>`}
          </select>
        </div>
      </div>

      ${!state.cfg?.appsScriptUrl ? `<div class="setup-alert"><strong>SMS Not Connected Yet:</strong> Open <code>admin.html</code> → <strong>Google Apps SMS &amp; Cloud</strong> and save your Google Apps Script URL + Traccar Token so SMS sends automatically.</div>` : ""}

      ${holidayRec ? `
        <div class="holiday-banner">
          <div>
            <strong>🎉 HOLIDAY: ${escapeHTML(holidayRec.name || "School Holiday")}</strong>
            <div style="font-size:0.82rem;color:var(--muted);">Class ${escapeHTML(state.attClass)} • ${escapeHTML(state.attDate)} — Attendance is closed for this day.</div>
          </div>
          <button id="removeHolidayBtn" class="btn btn-danger btn-sm">🗑️ Remove Holiday</button>
        </div>
      ` : `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
          ${!isLocked && list.length ? `<button id="markHolidayBtn" class="btn btn-ghost btn-sm">🎉 Mark as Holiday</button>` : ""}
          <button id="expAttCsvBtn" class="btn btn-ghost btn-sm">⬇️ Export Attendance CSV</button>
        </div>

        ${isLocked ? `
          <div class="locked-banner">
            🔒 Attendance for Class ${escapeHTML(state.attClass)} on ${escapeHTML(state.attDate)} has already been sent and is locked. It cannot be edited.
          </div>
        ` : ""}

        ${list.length === 0 ? `<p style="color:var(--muted);">No students in Class ${escapeHTML(state.attClass)}.</p>` :
          list.map(s => {
            const saved = submittedRecords.find(a => String(a.roll) === String(s.roll));
            const dk = draftKeyPrefix + s.roll;
            const currentStatus = isLocked
              ? (saved ? saved.status : "Present")
              : (state.attDraft[dk] || "Present");
            return `
              <div class="att-row-card">
                <div class="att-row-info">
                  <div class="att-row-name">Roll ${escapeHTML(s.roll)} • ${escapeHTML(s.name)}</div>
                  <div class="att-row-meta">📞 ${escapeHTML(s.phone)}</div>
                </div>
                <div class="att-tap-group">
                  <button type="button" class="att-tap-btn ${currentStatus === "Present" ? "active-present" : ""}"
                    data-roll="${escapeHTML(s.roll)}" data-status="Present" ${isLocked ? "disabled" : ""}>
                    ✅ Present
                  </button>
                  <button type="button" class="att-tap-btn ${currentStatus === "Absent" ? "active-absent" : ""}"
                    data-roll="${escapeHTML(s.roll)}" data-status="Absent" ${isLocked ? "disabled" : ""}>
                    ❌ Absent
                  </button>
                </div>
              </div>`;
          }).join("")}

        ${!isLocked && list.length ? `
          <div style="margin-top:16px;">
            <button id="saveAttBtn" class="btn btn-primary btn-block">☁️ Submit Attendance &amp; Send Absent SMS (Locks After Sending)</button>
          </div>
        ` : ""}
      `}
    </div>
  `;

  state.attDate = new Date().toISOString().slice(0, 10);
  document.getElementById("attClass").onchange = e => { state.attClass = e.target.value; renderAttendance(el); };

  const expBtn = document.getElementById("expAttCsvBtn");
  if (expBtn) {
    expBtn.onclick = () => {
      const clean = state.attendance.filter(a => a.roll !== "HOLIDAY");
      exportCSV("attendance_report.csv", ["date", "className", "roll", "name", "status"], clean);
    };
  }

  // Mark Holiday
  const mhBtn = document.getElementById("markHolidayBtn");
  if (mhBtn) {
    mhBtn.onclick = async () => {
      const reason = prompt("Enter Holiday Name / Reason (e.g. Sunday, Sankranti, Rain Holiday):", "School Holiday");
      if (reason === null) return;
      const key = `HOLIDAY_${state.attDate}_${state.attClass}`.replace(/[.#$/[\]]/g, "-");
      await cloudSet(`attendance/${key}`, {
        date: state.attDate,
        className: state.attClass,
        roll: "HOLIDAY",
        name: reason.trim() || "School Holiday",
        status: "Holiday"
      });
      showToast("🎉 Holiday marked for Class " + state.attClass, "success");
      await syncAll();
    };
  }

  // Remove Holiday
  const rhBtn = document.getElementById("removeHolidayBtn");
  if (rhBtn && holidayRec) {
    rhBtn.onclick = async () => {
      if (!confirm("Remove holiday for this date?")) return;
      await cloudDelete(`attendance/${holidayRec._key}`);
      showToast("Holiday removed.", "info");
      await syncAll();
    };
  }

  // Tap-only Present / Absent buttons
  if (!isLocked && !holidayRec) {
    el.querySelectorAll(".att-tap-btn").forEach(btn => {
      btn.onclick = () => {
        const roll = btn.dataset.roll;
        const st = btn.dataset.status;
        state.attDraft[draftKeyPrefix + roll] = st;
        renderAttendance(el);
      };
    });
  }

  // Submit & Lock Attendance + Send Absent SMS
  const saveBtn = document.getElementById("saveAttBtn");
  if (saveBtn) {
    saveBtn.onclick = async () => {
      if (!confirm(`Submit attendance for Class ${state.attClass} (${state.attDate})? Once sent, it cannot be edited.`)) return;
      saveBtn.disabled = true;
      saveBtn.textContent = "⏳ Saving & Sending Absent SMS...";
      let absents = 0;
      let smsDispatched = 0;
      for (const s of list) {
        const status = state.attDraft[draftKeyPrefix + s.roll] || "Present";
        const key = `${state.attDate}_${state.attClass}_${s.roll}`.replace(/[.#$/[\]]/g, "-");
        await cloudSet(`attendance/${key}`, {
          date: state.attDate,
          className: state.attClass,
          roll: s.roll,
          name: s.name,
          status
        });
        if (status === "Absent") {
          absents++;
          const msg = `Dear Parent, ${s.name} (Class ${state.attClass}, Roll ${s.roll}) is ABSENT today (${state.attDate}). - ${state.cfg.schoolName}`;
          const res = await sendCloudSMS(s.phone, msg, "Absent Alert", state.cfg);
          if (res.ok) smsDispatched++;
        }
      }
      if (absents > 0 && smsDispatched === 0) {
        showToast(`Attendance locked! (${absents} absent, but SMS URL not configured in admin.html)`, "error");
      } else {
        showToast(`✅ Attendance locked! ${smsDispatched} Absent SMS sent.`, "success");
      }
      await syncAll();
    };
  }
}

function renderMarks(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Add Exam Marks</div></div>
      <form id="mkForm">
        <div class="form-grid">
          <div class="form-group">
            <label>Student</label>
            <select id="mkSt" required>
              ${state.students.map(s => `<option value="${escapeHTML(s.className)}|${escapeHTML(s.roll)}|${escapeHTML(s.name)}">Class ${escapeHTML(s.className)} • Roll ${escapeHTML(s.roll)} — ${escapeHTML(s.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group"><label>Exam Name</label><input id="mkExam" placeholder="FA-1 / Unit Test" required /></div>
          <div class="form-group"><label>Subject</label><input id="mkSub" placeholder="Mathematics" required /></div>
          <div class="form-group"><label>Scored</label><input id="mkSc" type="number" min="0" required /></div>
          <div class="form-group"><label>Total</label><input id="mkTot" type="number" min="1" value="50" required /></div>
        </div>
        <button type="submit" class="btn btn-primary">☁️ Publish Marks</button>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">Published Marks (${state.marks.length})</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Student</th><th>Exam</th><th>Subject</th><th>Score</th><th></th></tr></thead>
          <tbody>
            ${state.marks.map(m => `
              <tr>
                <td>${escapeHTML(m.date)}</td>
                <td>Class ${escapeHTML(m.className)} • Roll ${escapeHTML(m.roll)} (${escapeHTML(m.name)})</td>
                <td>${escapeHTML(m.exam)}</td>
                <td>${escapeHTML(m.subject)}</td>
                <td><strong>${m.scored}/${m.total}</strong></td>
                <td><button class="btn btn-danger btn-sm del-mk" data-key="${m._key}">Delete</button></td>
              </tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById("mkForm").onsubmit = async e => {
    e.preventDefault();
    const v = document.getElementById("mkSt").value;
    if (!v) return showToast("Add students first!");
    const [className, roll, name] = v.split("|");
    await cloudPush("marks", {
      date: new Date().toISOString().slice(0, 10),
      className, roll, name,
      exam: document.getElementById("mkExam").value.trim(),
      subject: document.getElementById("mkSub").value.trim(),
      scored: Number(document.getElementById("mkSc").value),
      total: Number(document.getElementById("mkTot").value)
    });
    showToast("Marks saved to cloud!");
    await syncAll();
  };
  el.querySelectorAll(".del-mk").forEach(b => b.onclick = async () => { await cloudDelete(`marks/${b.dataset.key}`); await syncAll(); });
}

function renderWeekly(el) {
  const classes = getClasses();
  if (!state.wkClass && classes.length) state.wkClass = classes[0];
  const list = state.students.filter(s => String(s.className) === state.wkClass);
  const rows = list.map(s => {
    const att = state.attendance.filter(a => a.roll !== "HOLIDAY" && String(a.className) === String(s.className) && String(a.roll) === String(s.roll));
    const p = att.filter(a => a.status === "Present").length;
    const pct = att.length ? Math.round((p / att.length) * 100) : 100;
    const mk = state.marks.find(m => String(m.className) === String(s.className) && String(m.roll) === String(s.roll));
    const mkStr = mk ? `${mk.subject} ${mk.scored}/${mk.total}` : "No exam";
    const text = `${state.cfg.schoolName} Weekly Report - ${s.name} (Class ${s.className}, Roll ${s.roll}): Attendance ${p}/${att.length} (${pct}%). Latest: ${mkStr}.`;
    return { s, text };
  });

  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">📅 Class-Wise Weekly SMS Report</div>
      </div>

      <div class="form-group" style="max-width:260px;margin-bottom:14px;">
        <label>Select Class</label>
        <select id="wkSel">
          ${classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.wkClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}
        </select>
      </div>

      ${!state.cfg?.appsScriptUrl ? `<div class="setup-alert"><strong>SMS Not Connected Yet:</strong> Save your Google Apps Script URL &amp; Traccar Token in <code>admin.html</code> first.</div>` : ""}

      ${rows.length === 0 ? `<p style="color:var(--muted);">No students in this class.</p>` :
        rows.map(r => `
          <div class="sms-preview-card">
            <div class="sms-preview-head">
              <strong>Roll ${escapeHTML(r.s.roll)} • ${escapeHTML(r.s.name)}</strong>
              <span class="badge badge-cat">📞 ${escapeHTML(r.s.phone)}</span>
            </div>
            <div class="sms-preview-text">${escapeHTML(r.text)}</div>
          </div>
        `).join("")}

      ${rows.length ? `<div style="margin-top:14px;"><button id="sendWkBtn" class="btn btn-primary btn-block">📨 Send Weekly SMS to Class ${escapeHTML(state.wkClass)}</button></div>` : ""}
    </div>
  `;
  document.getElementById("wkSel").onchange = e => { state.wkClass = e.target.value; renderWeekly(el); };
  const btn = document.getElementById("sendWkBtn");
  if (btn) {
    btn.onclick = async () => {
      if (!state.cfg?.appsScriptUrl) {
        return showToast("❌ Set Google Apps Script URL in admin.html first!", "error");
      }
      btn.disabled = true; btn.textContent = "⏳ Sending Weekly SMS...";
      let sent = 0;
      for (const r of rows) {
        const res = await sendCloudSMS(r.s.phone, r.text, "Weekly Report", state.cfg);
        if (res.ok) sent++;
      }
      showToast(`✅ Dispatched ${sent}/${rows.length} Weekly SMS!`, "success");
      await syncAll();
    };
  }
}

function renderFiles(el) {
  const filtered = state.files.filter(f => state.fileCat === "All" || f.category === state.fileCat);
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Upload Study File / Homework</div></div>
      <form id="flForm">
        <div class="form-grid">
          <div class="form-group"><label>Title</label><input id="flTitle" placeholder="Chapter 2 Notes" required /></div>
          <div class="form-group"><label>Category</label><select id="flCat">${FILE_CATS.map(c => `<option>${c}</option>`).join("")}</select></div>
          <div class="form-group"><label>Class</label><select id="flCls"><option value="All">All Classes</option>${getClasses().map(c => `<option value="${escapeHTML(c)}">Class ${escapeHTML(c)}</option>`).join("")}</select></div>
          <div class="form-group"><label>Upload File</label><input id="flIn" type="file" /></div>
          <div class="form-group"><label>OR Google Drive Link</label><input id="flLink" type="url" placeholder="https://drive.google.com/..." /></div>
        </div>
        <button type="submit" id="flBtn" class="btn btn-primary">☁️ Publish File</button>
      </form>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Files (${filtered.length})</div></div>
      <div class="filter-pills">${["All", ...FILE_CATS].map(c => `<button class="pill-btn ${state.fileCat === c ? "active" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>
      <div class="media-grid">
        ${filtered.map(f => `
          <div class="media-card">
            <div class="media-body">
              <span class="badge badge-cat">${escapeHTML(f.category)}</span>
              <h4 style="margin-top:8px;">📄 ${escapeHTML(f.title)}</h4>
              <p style="font-size:0.78rem;color:var(--muted);">${f.className === "All" ? "All Classes" : "Class " + escapeHTML(f.className)} • ${escapeHTML(f.uploadedAt)}</p>
            </div>
            <div class="media-actions">
              <a class="btn btn-primary btn-sm" href="${f.fileUrl}" download="${escapeHTML(f.fileName)}" target="_blank">⬇ Open</a>
              <button class="btn btn-danger btn-sm del-fl" data-key="${f._key}">Delete</button>
            </div>
          </div>`).join("")}
      </div>
    </div>
  `;
  el.querySelectorAll(".pill-btn").forEach(b => b.onclick = () => { state.fileCat = b.dataset.cat; renderFiles(el); });
  el.querySelectorAll(".del-fl").forEach(b => b.onclick = async () => { await cloudDelete(`files/${b.dataset.key}`); await syncAll(); });
  document.getElementById("flForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("flBtn");
    btn.disabled = true; btn.textContent = "Uploading...";
    try {
      const file = document.getElementById("flIn").files[0];
      const link = document.getElementById("flLink").value.trim();
      if (!file && !link) throw new Error("Choose a file or paste a Drive link.");
      const fileUrl = file ? await uploadFileToCloud(file, state.cfg) : link;
      await cloudPush("files", {
        title: document.getElementById("flTitle").value.trim(),
        category: document.getElementById("flCat").value,
        className: document.getElementById("flCls").value,
        fileUrl, fileName: file ? file.name : "Link",
        uploadedAt: new Date().toISOString().slice(0, 10)
      });
      showToast("File uploaded!");
      await syncAll();
    } catch (err) { showToast(err.message); }
    finally { btn.disabled = false; btn.textContent = "☁️ Publish File"; }
  };
}

function renderImages(el) {
  const filtered = state.images.filter(i => state.imgCat === "All" || i.category === state.imgCat);
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Upload Image to Gallery</div></div>
      <form id="imForm">
        <div class="form-grid">
          <div class="form-group"><label>Title</label><input id="imTitle" placeholder="Event / Timetable" required /></div>
          <div class="form-group"><label>Category</label><select id="imCat">${IMG_CATS.map(c => `<option>${c}</option>`).join("")}</select></div>
          <div class="form-group"><label>Class</label><select id="imCls"><option value="All">All Classes</option>${getClasses().map(c => `<option value="${escapeHTML(c)}">Class ${escapeHTML(c)}</option>`).join("")}</select></div>
          <div class="form-group"><label>Image</label><input id="imIn" type="file" accept="image/*" required /></div>
        </div>
        <button type="submit" id="imBtn" class="btn btn-primary">☁️ Upload Image</button>
      </form>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Photo Gallery (${filtered.length})</div></div>
      <div class="filter-pills">${["All", ...IMG_CATS].map(c => `<button class="pill-btn ${state.imgCat === c ? "active" : ""}" data-cat="${c}">${c}</button>`).join("")}</div>
      <div class="media-grid">
        ${filtered.map(img => `
          <div class="media-card">
            <img src="${sanitizeUrl(img.url)}" class="media-thumb" data-title="${escapeHTML(img.title)}" alt="" />
            <div class="media-body">
              <span class="badge badge-cat">${escapeHTML(img.category)}</span>
              <h4 style="margin-top:6px;">${escapeHTML(img.title)}</h4>
              <p style="font-size:0.76rem;color:var(--muted);">${escapeHTML(img.uploadedAt)}</p>
            </div>
            <div class="media-actions"><button class="btn btn-danger btn-sm del-im" data-key="${img._key}">Delete</button></div>
          </div>`).join("")}
      </div>
    </div>
  `;
  el.querySelectorAll(".pill-btn").forEach(b => b.onclick = () => { state.imgCat = b.dataset.cat; renderImages(el); });
  el.querySelectorAll(".del-im").forEach(b => b.onclick = async () => { await cloudDelete(`images/${b.dataset.key}`); await syncAll(); });
  el.querySelectorAll(".media-thumb").forEach(im => {
    im.onclick = () => {
      document.getElementById("lbImg").src = im.src;
      document.getElementById("lbTitle").textContent = im.dataset.title;
      document.getElementById("lightboxModal").classList.remove("hidden");
    };
  });
  document.getElementById("imForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("imBtn");
    btn.disabled = true; btn.textContent = "Uploading...";
    try {
      const url = await uploadImageToCloud(document.getElementById("imIn").files[0], state.cfg, 900);
      await cloudPush("images", {
        title: document.getElementById("imTitle").value.trim(),
        category: document.getElementById("imCat").value,
        className: document.getElementById("imCls").value,
        url, uploadedAt: new Date().toISOString().slice(0, 10)
      });
      showToast("Image saved to cloud!");
      await syncAll();
    } catch (err) { showToast(err.message); }
    finally { btn.disabled = false; btn.textContent = "☁️ Upload Image"; }
  };
}

function renderNotices(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">Post New School Notice</div></div>
      <form id="ntForm">
        <div class="form-group"><label>Notice Title</label><input id="ntTitle" placeholder="Holiday / Exam Schedule" required /></div>
        <div class="form-group"><label>Notice Details</label><textarea id="ntBody" rows="3" placeholder="Write announcement..." required></textarea></div>
        <button type="submit" class="btn btn-primary">📢 Publish Notice</button>
      </form>
    </div>
    <div class="card">
      <div class="card-header"><div class="card-title">Published Notices (${state.notices.length})</div></div>
      ${state.notices.map(n => `
        <div style="padding:12px;border:1px solid var(--border);border-radius:10px;margin-bottom:10px;background:var(--surface-2);">
          <div style="display:flex;justify-content:space-between;gap:10px;">
            <strong>${escapeHTML(n.title)}</strong>
            <button class="btn btn-danger btn-sm del-nt" data-key="${n._key}">Delete</button>
          </div>
          <p style="font-size:0.86rem;margin-top:4px;">${escapeHTML(n.body)}</p>
          <div style="font-size:0.74rem;color:var(--muted);margin-top:4px;">${escapeHTML(n.date)}</div>
        </div>`).join("")}
    </div>
  `;
  document.getElementById("ntForm").onsubmit = async e => {
    e.preventDefault();
    await cloudPush("notices", {
      title: document.getElementById("ntTitle").value.trim(),
      body: document.getElementById("ntBody").value.trim(),
      date: new Date().toISOString().slice(0, 10)
    });
    showToast("Notice published!");
    await syncAll();
  };
  el.querySelectorAll(".del-nt").forEach(b => b.onclick = async () => { await cloudDelete(`notices/${b.dataset.key}`); await syncAll(); });
}

function renderSmsLogs(el) {
  el.innerHTML = `
    <div class="card">
      <div class="card-header"><div class="card-title">SMS Activity Logs (${state.smsLogs.length})</div></div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Time</th><th>Type</th><th>Phone</th><th>Message</th><th>Status</th></tr></thead>
          <tbody>
            ${state.smsLogs.map(l => `<tr><td>${escapeHTML(l.time)}</td><td><span class="badge badge-cat">${escapeHTML(l.type)}</span></td><td>${escapeHTML(l.phone)}</td><td>${escapeHTML(l.message)}</td><td>${escapeHTML(l.status)}</td></tr>`).join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

syncAll();
