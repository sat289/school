// =========================================================================
// EXAMINATION & MARKS MANAGEMENT ENGINE (FA1–SA2 + Custom Exams)
// Separate exam table per (Class, Exam) with dynamic subjects & custom max marks.
// =========================================================================
import {
  cloudSet, escapeHTML, sanitizeUrl, showToast,
  exportCSV, confirmAction, logActivity, safeKey, sendCloudSMS, sleep
} from "./cloud.js";

export const STANDARD_EXAMS = [
  { id: "FA1", name: "FA1", label: "FA1 (Formative Assessment 1)" },
  { id: "FA2", name: "FA2", label: "FA2 (Formative Assessment 2)" },
  { id: "FA3", name: "FA3", label: "FA3 (Formative Assessment 3)" },
  { id: "FA4", name: "FA4", label: "FA4 (Formative Assessment 4)" },
  { id: "SA1", name: "SA1", label: "SA1 (Summative Assessment 1)" },
  { id: "SA2", name: "SA2", label: "SA2 (Summative Assessment 2)" }
];

export const DEFAULT_SUBJECTS = [
  { id: "sub_telugu", name: "Telugu", maxMarks: 100 },
  { id: "sub_english", name: "English", maxMarks: 100 },
  { id: "sub_maths", name: "Maths", maxMarks: 100 },
  { id: "sub_science", name: "Science", maxMarks: 100 },
  { id: "sub_social", name: "Social", maxMarks: 100 }
];

export function getAllExams(customExams = []) {
  const map = new Map();
  STANDARD_EXAMS.forEach(e => map.set(e.id, e));
  customExams.forEach(e => {
    const id = e.id || e._key;
    if (id && !map.has(id)) {
      map.set(id, { id, name: e.name || id, label: e.label || e.name || id, custom: true, _key: e._key });
    }
  });
  return [...map.values()];
}

export function getTableKey(className, examId) {
  return `${safeKey(className)}_${safeKey(examId)}`;
}

export function calculateGrade(pct, allSubjectsPassed) {
  if (!allSubjectsPassed || pct < 35) return { grade: "F", css: "grade-F", status: "Fail" };
  if (pct >= 90) return { grade: "A+", css: "grade-Aplus", status: "Pass" };
  if (pct >= 80) return { grade: "A", css: "grade-A", status: "Pass" };
  if (pct >= 70) return { grade: "B+", css: "grade-Bplus", status: "Pass" };
  if (pct >= 60) return { grade: "B", css: "grade-B", status: "Pass" };
  if (pct >= 50) return { grade: "C", css: "grade-C", status: "Pass" };
  return { grade: "D", css: "grade-D", status: "Pass" };
}

export function computeStudentRow(student, subjects, rawScores = {}) {
  let totalObtained = 0;
  let totalMax = 0;
  let enteredCount = 0;
  let allSubjectsPassed = true;
  const subjectResults = [];

  for (const sub of subjects) {
    const maxM = Math.max(1, Number(sub.maxMarks) || 100);
    totalMax += maxM;
    const rawVal = rawScores ? rawScores[sub.id] : undefined;
    const hasVal = rawVal !== undefined && rawVal !== null && rawVal !== "";
    const val = hasVal ? Math.max(0, Math.min(maxM, Number(rawVal) || 0)) : 0;
    if (hasVal) enteredCount++;
    totalObtained += val;
    const subPct = (val / maxM) * 100;
    const subPass = hasVal ? subPct >= 35 : false;
    if (hasVal && !subPass) allSubjectsPassed = false;
    subjectResults.push({
      subjectId: sub.id,
      subjectName: sub.name,
      maxMarks: maxM,
      obtained: hasVal ? val : "",
      numericObtained: val,
      hasVal,
      passed: subPass
    });
  }

  const percentage = totalMax > 0 ? Number(((totalObtained / totalMax) * 100).toFixed(2)) : 0;
  const effectivePass = enteredCount > 0 && allSubjectsPassed && percentage >= 35;
  const { grade, css, status } = enteredCount > 0
    ? calculateGrade(percentage, effectivePass)
    : { grade: "—", css: "grade-C", status: "Pending" };

  return {
    student,
    subjectResults,
    totalObtained,
    totalMax,
    percentage,
    grade,
    gradeCss: css,
    status,
    enteredCount
  };
}

export function computeTableAnalytics(students, table) {
  const subjects = Array.isArray(table.subjects) && table.subjects.length ? table.subjects : [];
  const scores = table.scores || {};
  const rows = students
    .slice()
    .sort((a, b) => Number(a.roll) - Number(b.roll) || String(a.roll).localeCompare(String(b.roll)))
    .map(st => computeStudentRow(st, subjects, scores[st._key] || {}));

  const subjectAverages = {};
  for (const sub of subjects) {
    let sum = 0;
    let cnt = 0;
    for (const r of rows) {
      const sr = r.subjectResults.find(x => x.subjectId === sub.id);
      if (sr && sr.hasVal) { sum += sr.numericObtained; cnt++; }
    }
    subjectAverages[sub.id] = cnt > 0 ? Number((sum / cnt).toFixed(1)) : 0;
  }

  const graded = rows.filter(r => r.enteredCount > 0);
  const classAvgPct = graded.length
    ? Number((graded.reduce((a, r) => a + r.percentage, 0) / graded.length).toFixed(1))
    : 0;
  const highest = graded.length
    ? graded.reduce((best, r) => (r.totalObtained > best.totalObtained ? r : best), graded[0])
    : null;
  const lowest = graded.length
    ? graded.reduce((low, r) => (r.totalObtained < low.totalObtained ? r : low), graded[0])
    : null;
  const passCount = graded.filter(r => r.status === "Pass").length;
  const failCount = graded.filter(r => r.status === "Fail").length;

  return { rows, subjectAverages, classAvgPct, highest, lowest, passCount, failCount, gradedCount: graded.length };
}

export function renderMarksManager(el, ctx) {
  const { state, allowedClasses, actorName, actorRole, onSaved } = ctx;
  const classes = allowedClasses.length ? allowedClasses : ["10"];
  if (!state.mkClass || !classes.includes(state.mkClass)) state.mkClass = classes[0];

  const allExams = getAllExams(state.customExams || []);
  if (!state.mkExamId || !allExams.some(e => e.id === state.mkExamId)) {
    state.mkExamId = allExams[0].id;
  }

  const examObj = allExams.find(e => e.id === state.mkExamId) || STANDARD_EXAMS[0];
  const tableKey = getTableKey(state.mkClass, state.mkExamId);

  if (!state.mkWorking || state.mkWorking._tableKey !== tableKey) {
    const existing = (state.examTables || {})[tableKey];
    if (existing) {
      state.mkWorking = {
        _tableKey: tableKey,
        className: state.mkClass,
        examId: state.mkExamId,
        examName: existing.examName || examObj.name,
        published: existing.published !== false,
        subjects: Array.isArray(existing.subjects) ? existing.subjects.map(s => ({ ...s })) : DEFAULT_SUBJECTS.map(s => ({ ...s })),
        scores: JSON.parse(JSON.stringify(existing.scores || {}))
      };
    } else {
      state.mkWorking = {
        _tableKey: tableKey,
        className: state.mkClass,
        examId: state.mkExamId,
        examName: examObj.name,
        published: true,
        subjects: DEFAULT_SUBJECTS.map(s => ({ ...s })),
        scores: {}
      };
    }
  }

  const table = state.mkWorking;
  const classStudents = state.students.filter(s => String(s.className) === String(state.mkClass));
  const stats = computeTableAnalytics(classStudents, table);
  const totalMaxSum = table.subjects.reduce((a, s) => a + (Number(s.maxMarks) || 100), 0);

  el.innerHTML = `
    <div class="card no-print">
      <div class="card-header">
        <div class="card-title">📝 Examination &amp; Marks Management</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="mkAddCustomExamBtn" class="btn btn-ghost btn-sm">➕ New Custom Exam</button>
          <button id="mkExportCsvBtn" class="btn btn-ghost btn-sm">⬇️ Export CSV</button>
          <button id="mkSendSmsBtn" class="btn btn-primary btn-sm">📨 Send Result SMS</button>
          <button id="mkPrintBtn" class="btn btn-ghost btn-sm">🖨️ Print Sheet</button>
        </div>
      </div>

      <div class="form-grid" style="margin-bottom:12px;">
        <div class="form-group">
          <label>Select Class</label>
          <select id="mkClassSel">
            ${classes.map(c => `<option value="${escapeHTML(c)}" ${c === state.mkClass ? "selected" : ""}>Class ${escapeHTML(c)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label>Select Examination (Separate Table per Exam)</label>
          <select id="mkExamSel">
            ${allExams.map(ex => `<option value="${escapeHTML(ex.id)}" ${ex.id === state.mkExamId ? "selected" : ""}>${escapeHTML(ex.label)}</option>`).join("")}
          </select>
        </div>
        <div class="form-group">
          <label>Student / Parent Visibility</label>
          <select id="mkPubSel">
            <option value="true" ${table.published ? "selected" : ""}>🌐 Published (Visible to Students &amp; Parents)</option>
            <option value="false" ${!table.published ? "selected" : ""}>🔒 Draft (Hidden until Published)</option>
          </select>
        </div>
      </div>

      <div style="padding:12px;border:1px solid var(--border);border-radius:12px;background:var(--surface-2);margin-bottom:14px;">
        <div style="font-size:0.82rem;font-weight:800;margin-bottom:8px;color:var(--text);">
          ➕ Add Subject Dynamically to ${escapeHTML(examObj.name)} (Class ${escapeHTML(state.mkClass)})
        </div>
        <form id="mkAddSubForm" style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
          <div style="flex:2;min-width:150px;">
            <label style="font-size:0.75rem;font-weight:700;color:var(--muted);">Subject Name</label>
            <input id="mkNewSubName" placeholder="e.g. Hindi / Computer / Biology" required />
          </div>
          <div style="flex:1;min-width:110px;">
            <label style="font-size:0.75rem;font-weight:700;color:var(--muted);">Max Marks</label>
            <input id="mkNewSubMax" type="number" min="1" max="1000" value="100" required />
          </div>
          <button type="submit" class="btn btn-primary btn-sm" style="height:40px;">➕ Add Subject</button>
        </form>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Class Average</div>
        <div class="kpi-value" id="mkKpiAvg">${stats.classAvgPct}%</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Highest Marks</div>
        <div class="kpi-value" id="mkKpiHigh" style="font-size:1.2rem;">${stats.highest ? `${stats.highest.totalObtained}/${stats.highest.totalMax} (${stats.highest.percentage}%)` : "—"}</div>
        <div style="font-size:0.74rem;color:var(--muted);" id="mkKpiHighName">${stats.highest ? escapeHTML(stats.highest.student.name) : "No marks yet"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Lowest Marks</div>
        <div class="kpi-value" id="mkKpiLow" style="font-size:1.2rem;">${stats.lowest ? `${stats.lowest.totalObtained}/${stats.lowest.totalMax} (${stats.lowest.percentage}%)` : "—"}</div>
        <div style="font-size:0.74rem;color:var(--muted);" id="mkKpiLowName">${stats.lowest ? escapeHTML(stats.lowest.student.name) : "No marks yet"}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Pass / Fail</div>
        <div class="kpi-value" id="mkKpiPF" style="font-size:1.3rem;">${stats.passCount} Pass / ${stats.failCount} Fail</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <div class="card-title">${escapeHTML(state.cfg.schoolName)} — Class ${escapeHTML(state.mkClass)} • ${escapeHTML(examObj.name)} Marks Sheet</div>
          <div style="font-size:0.78rem;color:var(--muted);">
            Total Maximum Marks: <strong>${totalMaxSum}</strong> • Students: <strong>${classStudents.length}</strong> • Formula: (Total Obtained / ${totalMaxSum}) × 100
          </div>
        </div>
        <button id="mkSaveBtn" class="btn btn-primary no-print">💾 Save ${escapeHTML(examObj.name)} Marks</button>
      </div>

      ${classStudents.length === 0 ? `
        <div class="empty-state">
          <div class="empty-state-icon">👥</div>
          <strong>No Students in Class ${escapeHTML(state.mkClass)}</strong>
          <span>Add students to Class ${escapeHTML(state.mkClass)} and they will appear automatically in this examination table.</span>
        </div>
      ` : table.subjects.length === 0 ? `
        <div class="empty-state">
          <div class="empty-state-icon">📚</div>
          <strong>No Subjects Added Yet</strong>
          <span>Use the "Add Subject" form above to add subjects and maximum marks.</span>
        </div>
      ` : `
        <div class="marks-table-wrap">
          <table class="marks-table" id="marksMatrixTable">
            <thead>
              <tr>
                <th>Roll No</th>
                <th>Student Name</th>
                ${table.subjects.map(sub => `
                  <th>
                    <div class="sub-th-box">
                      <span>${escapeHTML(sub.name)}</span>
                      <span style="font-size:0.7rem;color:var(--muted);">Max: ${sub.maxMarks}</span>
                      <div class="sub-th-actions no-print">
                        <button type="button" class="sub-rename-btn" data-sub="${escapeHTML(sub.id)}" title="Rename subject">✏️</button>
                        <button type="button" class="sub-max-btn" data-sub="${escapeHTML(sub.id)}" title="Change max marks">Max</button>
                        <button type="button" class="sub-del-btn" data-sub="${escapeHTML(sub.id)}" title="Remove subject">✕</button>
                      </div>
                    </div>
                  </th>
                `).join("")}
                <th>Total<br/><span style="font-size:0.68rem;color:var(--muted);">/ ${totalMaxSum}</span></th>
                <th>Percentage</th>
                <th>Grade</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              ${stats.rows.map(row => `
                <tr data-stkey="${escapeHTML(row.student._key)}">
                  <td><strong>${escapeHTML(row.student.roll)}</strong><div style="font-size:0.7rem;color:var(--muted);">${escapeHTML(row.student.classId)}</div></td>
                  <td><strong>${escapeHTML(row.student.name)}</strong></td>
                  ${row.subjectResults.map(sr => `
                    <td>
                      <input type="number" class="mark-input"
                        min="0" max="${sr.maxMarks}" step="0.5"
                        data-st="${escapeHTML(row.student._key)}"
                        data-sub="${escapeHTML(sr.subjectId)}"
                        value="${sr.obtained}"
                        placeholder="0-${sr.maxMarks}" />
                    </td>
                  `).join("")}
                  <td class="cell-total"><strong>${row.totalObtained}</strong></td>
                  <td class="cell-pct"><strong>${row.percentage}%</strong></td>
                  <td class="cell-grade"><span class="grade-badge ${row.gradeCss}">${row.grade}</span></td>
                  <td class="cell-status"><span class="badge ${row.status === "Pass" ? "badge-present" : row.status === "Fail" ? "badge-absent" : "badge-cat"}">${row.status}</span></td>
                </tr>
              `).join("")}
            </tbody>
            <tfoot>
              <tr>
                <td colspan="2">Subject Average</td>
                ${table.subjects.map(sub => `<td class="cell-subavg" data-sub="${escapeHTML(sub.id)}">${stats.subjectAverages[sub.id]}</td>`).join("")}
                <td colspan="4">Class Avg: <span id="mkFootAvg">${stats.classAvgPct}%</span></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div id="mkSaveStatus" class="hidden"></div>
      `}
    </div>
  `;

  const recalcLive = () => {
    const live = computeTableAnalytics(classStudents, table);
    for (const row of live.rows) {
      const tr = el.querySelector(`tr[data-stkey="${CSS.escape(row.student._key)}"]`);
      if (!tr) continue;
      tr.querySelector(".cell-total").innerHTML = `<strong>${row.totalObtained}</strong>`;
      tr.querySelector(".cell-pct").innerHTML = `<strong>${row.percentage}%</strong>`;
      tr.querySelector(".cell-grade").innerHTML = `<span class="grade-badge ${row.gradeCss}">${row.grade}</span>`;
      tr.querySelector(".cell-status").innerHTML = `<span class="badge ${row.status === "Pass" ? "badge-present" : row.status === "Fail" ? "badge-absent" : "badge-cat"}">${row.status}</span>`;
    }
    for (const sub of table.subjects) {
      const td = el.querySelector(`.cell-subavg[data-sub="${CSS.escape(sub.id)}"]`);
      if (td) td.textContent = live.subjectAverages[sub.id];
    }
    const setTxt = (id, t) => { const n = document.getElementById(id); if (n) n.textContent = t; };
    setTxt("mkKpiAvg", live.classAvgPct + "%");
    setTxt("mkFootAvg", live.classAvgPct + "%");
    setTxt("mkKpiHigh", live.highest ? `${live.highest.totalObtained}/${live.highest.totalMax} (${live.highest.percentage}%)` : "—");
    setTxt("mkKpiHighName", live.highest ? live.highest.student.name : "No marks yet");
    setTxt("mkKpiLow", live.lowest ? `${live.lowest.totalObtained}/${live.lowest.totalMax} (${live.lowest.percentage}%)` : "—");
    setTxt("mkKpiLowName", live.lowest ? live.lowest.student.name : "No marks yet");
    setTxt("mkKpiPF", `${live.passCount} Pass / ${live.failCount} Fail`);
  };

  el.querySelectorAll(".mark-input").forEach(inp => {
    inp.addEventListener("input", () => {
      const stKey = inp.dataset.st;
      const subId = inp.dataset.sub;
      const maxVal = Number(inp.max) || 100;
      if (!table.scores[stKey]) table.scores[stKey] = {};
      if (inp.value === "") {
        delete table.scores[stKey][subId];
      } else {
        let v = Number(inp.value);
        if (v < 0) { v = 0; inp.value = 0; }
        if (v > maxVal) { v = maxVal; inp.value = maxVal; showToast(`Max marks for this subject is ${maxVal}`, "info"); }
        table.scores[stKey][subId] = v;
      }
      recalcLive();
    });
  });

  document.getElementById("mkClassSel").onchange = e => { state.mkClass = e.target.value; state.mkWorking = null; renderMarksManager(el, ctx); };
  document.getElementById("mkExamSel").onchange = e => { state.mkExamId = e.target.value; state.mkWorking = null; renderMarksManager(el, ctx); };
  document.getElementById("mkPubSel").onchange = e => { table.published = e.target.value === "true"; };

  document.getElementById("mkAddCustomExamBtn").onclick = async () => {
    const name = prompt("Enter Custom Examination Name (e.g. Unit Test 1, Quarterly, Pre-Final):");
    if (!name || !name.trim()) return;
    const cleanName = name.trim();
    const id = safeKey(cleanName).toUpperCase();
    if (allExams.some(e => e.id === id)) return showToast("An examination with this name already exists.", "error");
    const examRec = { id, name: cleanName, label: cleanName, custom: true, createdBy: actorName, createdAt: new Date().toISOString().slice(0, 10) };
    await cloudSet(`exams/${id}`, examRec);
    if (!state.customExams) state.customExams = [];
    state.customExams.push({ _key: id, ...examRec });
    state.mkExamId = id;
    state.mkWorking = null;
    await logActivity(actorName, actorRole, `Created custom exam: ${cleanName}`);
    showToast(`✅ Created examination "${cleanName}"`, "success");
    renderMarksManager(el, ctx);
  };

  document.getElementById("mkAddSubForm").onsubmit = e => {
    e.preventDefault();
    const subName = document.getElementById("mkNewSubName").value.trim();
    const maxMarks = Math.max(1, Number(document.getElementById("mkNewSubMax").value) || 100);
    if (!subName) return;
    if (table.subjects.some(s => s.name.toLowerCase() === subName.toLowerCase())) {
      return showToast(`Subject "${subName}" already exists in this table.`, "error");
    }
    table.subjects.push({ id: "sub_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5), name: subName, maxMarks });
    showToast(`➕ Added ${subName} (Max ${maxMarks}). Remember to click Save!`, "info");
    renderMarksManager(el, ctx);
  };

  el.querySelectorAll(".sub-rename-btn").forEach(btn => {
    btn.onclick = () => {
      const sub = table.subjects.find(s => s.id === btn.dataset.sub);
      if (!sub) return;
      const newName = prompt("Rename subject:", sub.name);
      if (!newName || !newName.trim()) return;
      sub.name = newName.trim();
      showToast(`✏️ Renamed to "${sub.name}" (all saved marks preserved).`, "info");
      renderMarksManager(el, ctx);
    };
  });

  el.querySelectorAll(".sub-max-btn").forEach(btn => {
    btn.onclick = () => {
      const sub = table.subjects.find(s => s.id === btn.dataset.sub);
      if (!sub) return;
      const val = prompt(`Set maximum marks for ${sub.name}:`, String(sub.maxMarks));
      if (val === null) return;
      const num = Number(val);
      if (isNaN(num) || num < 1) return showToast("Enter a valid positive number.", "error");
      sub.maxMarks = num;
      showToast(`Updated ${sub.name} max marks to ${num}.`, "info");
      renderMarksManager(el, ctx);
    };
  });

  el.querySelectorAll(".sub-del-btn").forEach(btn => {
    btn.onclick = async () => {
      const sub = table.subjects.find(s => s.id === btn.dataset.sub);
      if (!sub) return;
      const ok = await confirmAction("Remove Subject?", `Remove "${sub.name}" from Class ${state.mkClass} ${examObj.name}? Remaining subjects and marks will stay intact.`);
      if (!ok) return;
      table.subjects = table.subjects.filter(s => s.id !== sub.id);
      renderMarksManager(el, ctx);
    };
  });

  const saveBtn = document.getElementById("mkSaveBtn");
  if (saveBtn) {
    saveBtn.onclick = async () => {
      saveBtn.disabled = true;
      saveBtn.textContent = "⏳ Saving Marks...";
      try {
        const payload = {
          className: state.mkClass,
          examId: state.mkExamId,
          examName: examObj.name,
          published: table.published,
          subjects: table.subjects,
          scores: table.scores,
          updatedBy: actorName,
          updatedAt: new Date().toISOString()
        };
        await cloudSet(`examTables/${tableKey}`, payload);
        if (!state.examTables) state.examTables = {};
        state.examTables[tableKey] = payload;
        await logActivity(actorName, actorRole, `Saved ${examObj.name} marks for Class ${state.mkClass}`);
        const box = document.getElementById("mkSaveStatus");
        if (box) {
          box.textContent = `✅ Saved Class ${state.mkClass} ${examObj.name} marks (${table.published ? "Published" : "Draft"})!`;
          box.className = "inline-status ok";
        }
        showToast(`✅ ${examObj.name} marks saved!`, "success");
        if (onSaved) await onSaved();
      } catch (err) {
        showToast("❌ Save failed: " + err.message, "error");
      } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = `💾 Save ${examObj.name} Marks`;
      }
    };
  }

  document.getElementById("mkExportCsvBtn").onclick = () => {
    const live = computeTableAnalytics(classStudents, table);
    const headers = [
      "Roll No", "Class ID", "Student Name",
      ...table.subjects.map(s => `${s.name} (/${s.maxMarks})`),
      `Total (/${totalMaxSum})`, "Percentage", "Grade", "Status"
    ];
    const csvRows = live.rows.map(r => [
      r.student.roll, r.student.classId, r.student.name,
      ...r.subjectResults.map(sr => sr.obtained === "" ? "" : sr.obtained),
      r.totalObtained, r.percentage + "%", r.grade, r.status
    ]);
    csvRows.push(["", "", "Subject Average", ...table.subjects.map(s => live.subjectAverages[s.id]), "", live.classAvgPct + "%", "", `${live.passCount}P / ${live.failCount}F`]);
    exportCSV(`Class_${state.mkClass}_${examObj.name}_Marks.csv`, headers, csvRows);
  };


  // Send Real Exam Result SMS to Parents of Graded Students
  const smsResBtn = document.getElementById("mkSendSmsBtn");
  if (smsResBtn) {
    smsResBtn.onclick = async () => {
      const live = computeTableAnalytics(classStudents, table);
      const targets = live.rows.filter(r => r.enteredCount > 0 && r.student.phone);
      if (!targets.length) {
        return showToast("Enter marks for at least one student with a parent phone number first.", "error");
      }
      if (!(await confirmAction("Send Exam Result SMS?", `Send ${examObj.name} marks via real SMS to ${targets.length} parent(s) in Class ${state.mkClass}?`))) return;
      smsResBtn.disabled = true;
      let sent = 0;
      let lastErr = "";
      for (let i = 0; i < targets.length; i++) {
        const r = targets[i];
        smsResBtn.textContent = `⏳ Sending ${i + 1}/${targets.length}...`;
        const msg = `${state.cfg.schoolName} - ${examObj.name} Result: ${r.student.name} (Class ${state.mkClass}, Roll ${r.student.roll}) scored ${r.totalObtained}/${r.totalMax} (${r.percentage}%), Grade ${r.grade} (${r.status}).`;
        const res = await sendCloudSMS(r.student.phone, msg, `${examObj.name} Result`, state.cfg);
        if (res.ok) sent++;
        else lastErr = res.status;
        if (i < targets.length - 1) await sleep(900);
      }
      smsResBtn.disabled = false;
      smsResBtn.textContent = "📨 Send Result SMS";
      if (sent > 0) showToast(`✅ Sent ${sent}/${targets.length} Exam Result SMS!`, "success");
      else showToast(`❌ SMS failed: ${lastErr || "Check Traccar Token in Admin -> Security & SMS"}`, "error");
    };
  }

  document.getElementById("mkPrintBtn").onclick = () => window.print();
}

export function renderStudentMarksView(el, { student, cfg, examTables, legacyMarks = [], selectedExamId, onSelectExam }) {
  const tablesList = Object.entries(examTables || {})
    .map(([key, t]) => ({ _key: key, ...t }))
    .filter(t => String(t.className) === String(student.className) && t.published !== false);

  const studentExams = tablesList.map(t => {
    const row = computeStudentRow(student, t.subjects || [], (t.scores || {})[student._key] || {});
    return { table: t, row };
  }).filter(x => x.row.enteredCount > 0 || x.table.subjects?.length > 0);

  if (studentExams.length === 0 && legacyMarks.length === 0) {
    el.innerHTML = `
      <div class="card">
        <div class="empty-state">
          <div class="empty-state-icon">🏆</div>
          <strong>No Examination Results Published Yet</strong>
          <span>When your teacher publishes FA1–SA2 or custom examination marks, your report card will appear here.</span>
        </div>
      </div>`;
    return;
  }

  const activeExam = studentExams.find(x => x.table.examId === selectedExamId) || studentExams[0];
  const logo = sanitizeUrl(cfg.logoUrl) || "logos/school-logo.jpg";

  el.innerHTML = `
    ${studentExams.length > 0 ? `
      <div class="card no-print">
        <div class="card-header">
          <div class="card-title">🏆 Select Examination</div>
          <button onclick="window.print()" class="btn btn-primary btn-sm">🖨️ Print Report Card</button>
        </div>
        <div class="filter-pills">
          ${studentExams.map(x => `
            <button class="pill-btn ${x.table.examId === activeExam.table.examId ? "active" : ""}" data-exid="${escapeHTML(x.table.examId)}">
              ${escapeHTML(x.table.examName || x.table.examId)} (${x.row.percentage}%)
            </button>
          `).join("")}
        </div>
      </div>

      <div class="report-card-box" style="margin-bottom:18px;">
        <div class="report-card-head">
          <img src="${logo}" class="inst-logo" style="width:58px;height:58px;" alt="Logo" />
          <div style="flex:1;">
            <div style="font-weight:800;font-size:1.15rem;color:var(--brand-primary);">${escapeHTML(cfg.schoolName)}</div>
            <div style="font-size:0.8rem;color:var(--muted);">${escapeHTML(cfg.address || "")}</div>
            <div style="font-size:0.86rem;font-weight:800;margin-top:4px;">PROGRESS REPORT — ${escapeHTML(activeExam.table.examName || activeExam.table.examId)}</div>
          </div>
          <span class="grade-badge ${activeExam.row.gradeCss}" style="font-size:1rem;padding:6px 14px;">Grade ${activeExam.row.grade}</span>
        </div>

        <div class="form-grid" style="margin-bottom:14px;font-size:0.88rem;">
          <div><strong>Student Name:</strong> ${escapeHTML(student.name)}</div>
          <div><strong>Class ID:</strong> ${escapeHTML(student.classId)}</div>
          <div><strong>Class &amp; Roll No:</strong> Class ${escapeHTML(student.className)} • Roll ${escapeHTML(student.roll)}</div>
          <div><strong>Result Status:</strong> <span class="badge ${activeExam.row.status === "Pass" ? "badge-present" : activeExam.row.status === "Fail" ? "badge-absent" : "badge-cat"}">${activeExam.row.status}</span></div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Subject</th><th>Marks Obtained</th><th>Maximum Marks</th><th>Percentage</th><th>Status</th></tr>
            </thead>
            <tbody>
              ${activeExam.row.subjectResults.map(sr => {
                const sp = sr.hasVal ? ((sr.numericObtained / sr.maxMarks) * 100).toFixed(1) : "—";
                return `
                  <tr>
                    <td><strong>${escapeHTML(sr.subjectName)}</strong></td>
                    <td><strong>${sr.hasVal ? sr.numericObtained : "—"}</strong></td>
                    <td>${sr.maxMarks}</td>
                    <td>
                      ${sr.hasVal ? `${sp}%` : "—"}
                      ${sr.hasVal ? `<div class="progress-bar"><div class="progress-fill" style="width:${Math.min(100, Number(sp))}%"></div></div>` : ""}
                    </td>
                    <td><span class="badge ${!sr.hasVal ? "badge-cat" : sr.passed ? "badge-present" : "badge-absent"}">${!sr.hasVal ? "Pending" : sr.passed ? "Pass" : "Fail"}</span></td>
                  </tr>`;
              }).join("")}
            </tbody>
            <tfoot>
              <tr>
                <td><strong>TOTAL</strong></td>
                <td><strong>${activeExam.row.totalObtained}</strong></td>
                <td><strong>${activeExam.row.totalMax}</strong></td>
                <td><strong>${activeExam.row.percentage}%</strong></td>
                <td><strong>Grade ${activeExam.row.grade} (${activeExam.row.status})</strong></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="report-sig-row">
          <span>Class Teacher Signature</span>
          <span>Parent Signature</span>
          <span>Principal Signature</span>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><div class="card-title">📊 All Examinations Summary</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Examination</th><th>Total Obtained</th><th>Max Marks</th><th>Percentage</th><th>Grade</th><th>Status</th></tr></thead>
            <tbody>
              ${studentExams.map(x => `
                <tr>
                  <td><strong>${escapeHTML(x.table.examName || x.table.examId)}</strong></td>
                  <td>${x.row.totalObtained}</td>
                  <td>${x.row.totalMax}</td>
                  <td><strong>${x.row.percentage}%</strong></td>
                  <td><span class="grade-badge ${x.row.gradeCss}">${x.row.grade}</span></td>
                  <td><span class="badge ${x.row.status === "Pass" ? "badge-present" : x.row.status === "Fail" ? "badge-absent" : "badge-cat"}">${x.row.status}</span></td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    ` : ""}

    ${legacyMarks.length > 0 ? `
      <div class="card">
        <div class="card-header"><div class="card-title">📚 Previous / Legacy Marks Records</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Date</th><th>Exam</th><th>Subject</th><th>Score</th></tr></thead>
            <tbody>
              ${legacyMarks.map(m => `<tr><td>${escapeHTML(m.date || "")}</td><td>${escapeHTML(m.exam)}</td><td>${escapeHTML(m.subject)}</td><td><strong>${m.scored}/${m.total}</strong></td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    ` : ""}
  `;

  el.querySelectorAll(".pill-btn[data-exid]").forEach(btn => {
    btn.onclick = () => { if (onSelectExam) onSelectExam(btn.dataset.exid); };
  });
}
