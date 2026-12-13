// =========================================================================
// ATTENDANCE MANAGEMENT ENGINE
// Present / Absent / Leave tap buttons, Holiday mark/remove,
// authorized editing, Monthly Attendance summary & Student-wise Reports.
// =========================================================================
import {
  cloudSet, cloudDelete, escapeHTML, showToast, exportCSV,
  sendCloudSMS, sleep, confirmAction, logActivity, safeKey
} from "./cloud.js";

export function computeStudentAttendanceStats(records) {
  const working = records.filter(a => a.roll !== "HOLIDAY" && a.status !== "Holiday");
  const present = working.filter(a => a.status === "Present").length;
  const absent = working.filter(a => a.status === "Absent").length;
  const leave = working.filter(a => a.status === "Leave").length;
  const holidays = records.filter(a => a.roll === "HOLIDAY" || a.status === "Holiday").length;
  const pct = working.length ? Number(((present / working.length) * 100).toFixed(1)) : 100;
  return { totalWorking: working.length, present, absent, leave, holidays, pct };
}

export function renderAttendanceManager(el, ctx) {
  const { state, allowedClasses, actorName, actorRole, onUpdated } = ctx;
  const classes = allowedClasses.length ? allowedClasses : ["10"];
  if (!state.attClass || !classes.includes(state.attClass)) state.attClass = classes[0];
  if (!state.attDate) state.attDate = new Date().toISOString().slice(0, 10);
  if (!state.attTab) state.attTab = "daily";
  if (!state.attMonth) state.attMonth = state.attDate.slice(0, 7);

  const classStudents = state.students
    .filter(s => String(s.className) === String(state.attClass))
    .sort((a, b) => Number(a.roll) - Number(b.roll));

  el.innerHTML = `
    <div class="subtabs no-print">
      <button class="subtab-btn ${state.attTab === "daily" ? "active" : ""}" data-tab="daily">✅ Daily Attendance</button>
      <button class="subtab-btn ${state.attTab === "monthly" ? "active" : ""}" data-tab="monthly">📅 Monthly Attendance Report</button>
      <button class="subtab-btn ${state.attTab === "student" ? "active" : ""}" data-tab="student">👤 Student-Wise Report</button>
    </div>
    <div id="attSubContent"></div>
  `;

  el.querySelectorAll(".subtab-btn").forEach(b => {
    b.onclick = () => { state.attTab = b.dataset.tab; renderAttendanceManager(el, ctx); };
  });

  const subEl = document.getElementById("attSubContent");
  if (state.attTab === "daily") renderDailyTab(subEl, { state, classes, classStudents, actorName, actorRole, onUpdated, rerender: () => renderAttendanceManager(el, ctx) });
  else if (state.attTab === "monthly") renderMonthlyTab(subEl, { state, classes, classStudents, rerender: () => renderAttendanceManager(el, ctx) });
  else renderStudentWiseTab(subEl, { state, classes, classStudents, rerender: () => renderAttendanceManager(el, ctx) });
}

function renderDailyTab(el, { state, classes, classStudents, actorName, actorRole, onUpdated, rerender }) {
  const holidayRec = state.attendance.find(
    a => a.date === state.attDate && String(a.className) === String(state.attClass) && (a.roll === "HOLIDAY" || a.status === "Holiday")
  );
  const existingDayRecords = state.attendance.filter(
    a => a.date === state.attDate && String(a.className) === String(state.attClass) && a.roll !== "HOLIDAY"
  );
  const alreadySaved = existingDayRecords.length > 0;

  if (!state.attDraft) state.attDraft = {};
  const prefix = `${state.attDate}_${state.attClass}_`;

  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">✅ Daily Attendance — Class ${escapeHTML(state.attClass)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="attTodayBtn" class="btn btn-ghost btn-sm">📍 Today</button>
          <button id="attCsvBtn" class="btn btn-ghost btn-sm">⬇️ Export CSV</button>
        </div>
      </div>

      <div class="form-grid" style="margin-bottom:14px;">
        <div class="form-group">
          <label>Select Date</label>
          <input type="date" id="attDateIn" value="${escapeHTML(state.attDate)}" />
        </div>
        <div class="form-group">
          <label>Select Class</label>
          <select id="attClassSel">
            ${classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.attClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}
          </select>
        </div>
      </div>

      ${holidayRec ? `
        <div class="holiday-banner">
          <div>
            <strong>🎉 HOLIDAY: ${escapeHTML(holidayRec.name || "School Holiday")}</strong>
            <div style="font-size:0.82rem;color:var(--muted);">Class ${escapeHTML(state.attClass)} • ${escapeHTML(state.attDate)}</div>
          </div>
          <button id="remHolBtn" class="btn btn-danger btn-sm">🗑️ Remove Holiday</button>
        </div>
      ` : `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;align-items:center;">
          <button id="markHolBtn" class="btn btn-ghost btn-sm">🎉 Mark Holiday</button>
          <button id="markAllPresBtn" class="btn btn-ghost btn-sm">✅ Mark All Present</button>
          <label style="display:inline-flex;align-items:center;gap:6px;font-size:0.82rem;font-weight:700;cursor:pointer;margin-left:auto;">
            <input type="checkbox" id="sendSmsChk" ${state.cfg?.appsScriptUrl ? "checked" : ""} style="width:auto;" />
            Send Absent SMS Alerts
          </label>
        </div>

        ${alreadySaved ? `<div class="locked-banner">📝 Attendance already saved for ${escapeHTML(state.attDate)}. As an authorized ${escapeHTML(actorRole)}, you can update and re-save if needed.</div>` : ""}

        ${classStudents.length === 0 ? `
          <div class="empty-state">
            <div class="empty-state-icon">👥</div>
            <strong>No Students in Class ${escapeHTML(state.attClass)}</strong>
            <span>Add students first to record attendance.</span>
          </div>
        ` : classStudents.map(s => {
          const saved = existingDayRecords.find(a => a.studentKey === s._key || String(a.roll) === String(s.roll));
          const dk = prefix + s._key;
          const st = state.attDraft[dk] || (saved ? saved.status : "Present");
          return `
            <div class="att-row-card">
              <div class="att-row-info">
                <div class="att-row-name">Roll ${escapeHTML(s.roll)} • ${escapeHTML(s.name)} <span style="font-size:0.75rem;color:var(--muted);">(${escapeHTML(s.classId)})</span></div>
                <div class="att-row-meta">📞 ${escapeHTML(s.phone || "—")}</div>
              </div>
              <div class="att-tap-group">
                <button type="button" class="att-tap-btn ${st === "Present" ? "active-present" : ""}" data-sk="${escapeHTML(s._key)}" data-st="Present">✅ Present</button>
                <button type="button" class="att-tap-btn ${st === "Absent" ? "active-absent" : ""}" data-sk="${escapeHTML(s._key)}" data-st="Absent">❌ Absent</button>
                <button type="button" class="att-tap-btn ${st === "Leave" ? "active-leave" : ""}" data-sk="${escapeHTML(s._key)}" data-st="Leave">🟡 Leave</button>
              </div>
            </div>`;
        }).join("")}

        ${classStudents.length > 0 ? `
          <div style="margin-top:14px;">
            <button id="saveDailyAttBtn" class="btn btn-primary btn-block">💾 Save Attendance (${escapeHTML(state.attDate)})</button>
          </div>
        ` : ""}
      `}
    </div>
  `;

  document.getElementById("attDateIn").onchange = e => { state.attDate = e.target.value; rerender(); };
  document.getElementById("attClassSel").onchange = e => { state.attClass = e.target.value; rerender(); };
  document.getElementById("attTodayBtn").onclick = () => { state.attDate = new Date().toISOString().slice(0, 10); rerender(); };
  document.getElementById("attCsvBtn").onclick = () => {
    const clean = state.attendance.filter(a => a.roll !== "HOLIDAY");
    exportCSV("attendance_register.csv", ["date", "className", "roll", "classId", "name", "status"], clean);
  };

  const remHol = document.getElementById("remHolBtn");
  if (remHol && holidayRec) {
    remHol.onclick = async () => {
      if (!(await confirmAction("Remove Holiday?", `Remove holiday for Class ${state.attClass} on ${state.attDate}?`))) return;
      await cloudDelete(`attendance/${holidayRec._key}`);
      showToast("Holiday removed.", "info");
      if (onUpdated) await onUpdated();
    };
  }

  const markHol = document.getElementById("markHolBtn");
  if (markHol) {
    markHol.onclick = async () => {
      const reason = prompt("Holiday Name / Reason:", "School Holiday");
      if (reason === null) return;
      const key = `HOLIDAY_${safeKey(state.attDate)}_${safeKey(state.attClass)}`;
      await cloudSet(`attendance/${key}`, {
        date: state.attDate, className: state.attClass, roll: "HOLIDAY",
        name: reason.trim() || "School Holiday", status: "Holiday"
      });
      await logActivity(actorName, actorRole, `Marked holiday (${reason}) for Class ${state.attClass} on ${state.attDate}`);
      showToast("🎉 Holiday saved!", "success");
      if (onUpdated) await onUpdated();
    };
  }

  const markAll = document.getElementById("markAllPresBtn");
  if (markAll) {
    markAll.onclick = () => {
      classStudents.forEach(s => { state.attDraft[prefix + s._key] = "Present"; });
      rerender();
    };
  }

  el.querySelectorAll(".att-tap-btn").forEach(btn => {
    btn.onclick = () => { state.attDraft[prefix + btn.dataset.sk] = btn.dataset.st; rerender(); };
  });

  const saveBtn = document.getElementById("saveDailyAttBtn");
  if (saveBtn) {
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = "⏳ Saving Attendance...";
      const sendSms = document.getElementById("sendSmsChk")?.checked;
      let absents = 0;
      let smsOk = 0;
      try {
        for (const s of classStudents) {
          const saved = existingDayRecords.find(a => a.studentKey === s._key || String(a.roll) === String(s.roll));
          const status = state.attDraft[prefix + s._key] || (saved ? saved.status : "Present");
          const key = `${safeKey(state.attDate)}_${safeKey(state.attClass)}_${safeKey(s.roll)}`;
          await cloudSet(`attendance/${key}`, {
            date: state.attDate, className: state.attClass, roll: s.roll,
            classId: s.classId, studentKey: s._key, name: s.name, status, updatedBy: actorName
          });
          if (status === "Absent") {
            absents++;
            if (sendSms && s.phone) {
              saveBtn.textContent = `⏳ Sending Absent SMS to ${s.name}...`;
              const msg = `Dear Parent, ${s.name} (Class ${state.attClass}, Roll ${s.roll}) is ABSENT today (${state.attDate}). - ${state.cfg.schoolName}`;
              const r = await sendCloudSMS(s.phone, msg, "Absent Alert", state.cfg);
              if (r.ok) smsOk++;
              await sleep(900);
            }
          }
        }
        await logActivity(actorName, actorRole, `Saved attendance for Class ${state.attClass} (${state.attDate}) — ${absents} absent`);
        showToast(
          sendSms && absents > 0
            ? `✅ Attendance saved! ${smsOk}/${absents} Absent SMS dispatched.`
            : `✅ Attendance saved for Class ${state.attClass} (${state.attDate})!`,
          "success"
        );
        if (onUpdated) await onUpdated();
      } catch (err) {
        showToast("❌ Failed to save attendance: " + err.message, "error");
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = `💾 Save Attendance (${state.attDate})`;
      }
    };
  }
}

function renderMonthlyTab(el, { state, classes, classStudents, rerender }) {
  const monthPrefix = state.attMonth;
  const monthRecords = state.attendance.filter(
    a => String(a.date || "").startsWith(monthPrefix) && String(a.className) === String(state.attClass)
  );
  const summaryRows = classStudents.map(s => {
    const stRecs = monthRecords.filter(a => a.studentKey === s._key || String(a.roll) === String(s.roll));
    return { student: s, stats: computeStudentAttendanceStats(stRecs) };
  });

  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">📅 Monthly Attendance Summary (${escapeHTML(monthPrefix)})</div>
        <div style="display:flex;gap:8px;">
          <button id="mCsvBtn" class="btn btn-ghost btn-sm">⬇️ Export CSV</button>
          <button onclick="window.print()" class="btn btn-ghost btn-sm">🖨️ Print</button>
        </div>
      </div>

      <div class="form-grid no-print" style="margin-bottom:14px;">
        <div class="form-group"><label>Select Month</label><input type="month" id="attMonthIn" value="${escapeHTML(state.attMonth)}" /></div>
        <div class="form-group">
          <label>Select Class</label>
          <select id="attMClassSel">${classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.attClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}</select>
        </div>
      </div>

      ${summaryRows.length === 0 ? `<div class="empty-state"><strong>No Students Found</strong></div>` : `
        <div class="table-wrap">
          <table>
            <thead><tr><th>Roll</th><th>Class ID</th><th>Student Name</th><th>Present</th><th>Absent</th><th>Leave</th><th>Working Days</th><th>Percentage</th></tr></thead>
            <tbody>
              ${summaryRows.map(r => `
                <tr>
                  <td><strong>${escapeHTML(r.student.roll)}</strong></td>
                  <td>${escapeHTML(r.student.classId)}</td>
                  <td><strong>${escapeHTML(r.student.name)}</strong></td>
                  <td><span class="badge badge-present">${r.stats.present}</span></td>
                  <td><span class="badge badge-absent">${r.stats.absent}</span></td>
                  <td><span class="badge badge-leave">${r.stats.leave}</span></td>
                  <td>${r.stats.totalWorking}</td>
                  <td><strong>${r.stats.pct}%</strong><div class="progress-bar"><div class="progress-fill" style="width:${r.stats.pct}%"></div></div></td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;

  document.getElementById("attMonthIn").onchange = e => { state.attMonth = e.target.value; rerender(); };
  document.getElementById("attMClassSel").onchange = e => { state.attClass = e.target.value; rerender(); };
  document.getElementById("mCsvBtn").onclick = () => {
    exportCSV(
      `Monthly_Attendance_Class_${state.attClass}_${state.attMonth}.csv`,
      ["Roll", "Class ID", "Student Name", "Present", "Absent", "Leave", "Working Days", "Percentage"],
      summaryRows.map(r => [r.student.roll, r.student.classId, r.student.name, r.stats.present, r.stats.absent, r.stats.leave, r.stats.totalWorking, r.stats.pct + "%"])
    );
  };
}

function renderStudentWiseTab(el, { state, classes, classStudents, rerender }) {
  if (!state.attReportStKey && classStudents.length) state.attReportStKey = classStudents[0]._key;
  const student = classStudents.find(s => s._key === state.attReportStKey) || classStudents[0];

  const recs = student
    ? state.attendance
        .filter(a => String(a.className) === String(student.className) && (a.studentKey === student._key || String(a.roll) === String(student.roll) || a.roll === "HOLIDAY"))
        .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    : [];
  const stats = computeStudentAttendanceStats(recs);

  el.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title">👤 Student-Wise Attendance Report</div>
        <button onclick="window.print()" class="btn btn-ghost btn-sm no-print">🖨️ Print</button>
      </div>
      <div class="form-grid no-print" style="margin-bottom:14px;">
        <div class="form-group"><label>Select Class</label><select id="attSClassSel">${classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.attClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}</select></div>
        <div class="form-group"><label>Select Student</label><select id="attStudentSel">${classStudents.map(s => `<option value="${escapeHTML(s._key)}" ${student && s._key === student._key ? "selected" : ""}>Roll ${escapeHTML(s.roll)} — ${escapeHTML(s.name)} (${escapeHTML(s.classId)})</option>`).join("")}</select></div>
      </div>

      ${!student ? `<div class="empty-state"><strong>No Students Available</strong></div>` : `
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Attendance %</div><div class="kpi-value">${stats.pct}%</div></div>
          <div class="kpi-card"><div class="kpi-label">Present</div><div class="kpi-value">${stats.present}</div></div>
          <div class="kpi-card"><div class="kpi-label">Absent</div><div class="kpi-value">${stats.absent}</div></div>
          <div class="kpi-card"><div class="kpi-label">Leave</div><div class="kpi-value">${stats.leave}</div></div>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Status</th></tr></thead>
            <tbody>
              ${recs.length === 0 ? `<tr><td colspan="2" style="color:var(--muted);">No attendance records yet.</td></tr>` :
                recs.map(a => `
                  <tr>
                    <td>${escapeHTML(a.date)}</td>
                    <td><span class="badge ${a.status === "Present" ? "badge-present" : a.status === "Leave" ? "badge-leave" : a.status === "Holiday" ? "badge-cat" : "badge-absent"}">${a.status === "Holiday" ? "🎉 Holiday: " + escapeHTML(a.name || "") : escapeHTML(a.status)}</span></td>
                  </tr>`).join("")}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;

  document.getElementById("attSClassSel").onchange = e => { state.attClass = e.target.value; state.attReportStKey = ""; rerender(); };
  const stSel = document.getElementById("attStudentSel");
  if (stSel) stSel.onchange = e => { state.attReportStKey = e.target.value; rerender(); };
}
