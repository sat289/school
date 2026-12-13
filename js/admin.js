import { initSwipeDrawer } from "./drawer.js";
import {
  isCloudConfigured, loadSchoolConfig, applyInstitutionHeader, cloudGet, cloudSet, toList,
  uploadImageToCloud, sha256, escapeHTML, showToast, checkRateLimit, failRateLimit, clearRateLimit,
  sendCloudSMS, bindPasswordToggles
} from "./cloud.js";
import { renderGitHubDeployer } from "./github-deployer.js";

const state = { cfg: {}, students: [], smsLogs: [], page: "hub" };

const MENU = [
  {
    cat: "School & Cloud",
    items: [
      { id: "branding", icon: "🎨", label: "School Name, Logo & Banner", desc: "Upload logo, banner & edit school details in Cloud" },
      { id: "sms", icon: "📨", label: "SMS Token & Apps Script", desc: "Save Google Apps Script URL & Traccar SMS Token in Cloud" }
    ]
  },
  {
    cat: "Passwords & GitHub",
    items: [
      { id: "teachers", icon: "👨‍🏫", label: "Teacher & Student Passwords", desc: "Manage teacher usernames, teacher & student passwords" },
      { id: "security", icon: "🔐", label: "Change Admin Login", desc: "Update STGames Admin username & password in Cloud" },
      { id: "github", icon: "🐙", label: "GitHub Token & ZIP Deploy", desc: "Upload files/ZIP & edit repo code" },
      { id: "overview", icon: "📊", label: "Students & SMS Logs", desc: "View total students & recent SMS activity" }
    ]
  }
];

function setInlineStatus(id, msg, isOk) {
  const box = document.getElementById(id);
  if (!box) return;
  box.textContent = msg;
  box.className = "inline-status " + (isOk ? "ok" : "err");
}

const drawer = initSwipeDrawer();
document.getElementById("backHubBtn").onclick = () => openPage("hub");
document.getElementById("logoutBtn").onclick = () => {
  sessionStorage.removeItem("stgames_admin_ok");
  location.reload();
};

(async () => {
  bindPasswordToggles();
  state.cfg = await loadSchoolConfig();
  applyInstitutionHeader(state.cfg);
  if (sessionStorage.getItem("stgames_admin_ok") === "1") {
    enterAdmin();
  }
})();

document.getElementById("adminLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const rl = checkRateLimit("stgames_admin");
  if (!rl.ok) return showToast(rl.msg, "error");

  const u = document.getElementById("adUser").value.trim().toLowerCase();
  const pHash = await sha256(document.getElementById("adPass").value);

  if (u !== String(state.cfg.adminUser || "stgames").toLowerCase() || pHash !== state.cfg.adminPassHash) {
    failRateLimit("stgames_admin");
    return showToast("❌ Invalid STGames Admin credentials!", "error");
  }
  clearRateLimit("stgames_admin");
  sessionStorage.setItem("stgames_admin_ok", "1");
  showToast("✅ Welcome to STGames Admin!", "success");
  enterAdmin();
});

async function enterAdmin() {
  document.getElementById("adminLoginView").classList.add("hidden");
  document.getElementById("adminShell").classList.remove("hidden");
  if (isCloudConfigured()) {
    try {
      const [st, sl] = await Promise.all([cloudGet("students"), cloudGet("smsLogs")]);
      state.students = toList(st);
      state.smsLogs = toList(sl).reverse();
    } catch {}
  }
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
    <button class="drawer-item ${state.page === "hub" ? "active" : ""}" data-id="hub"><span>🏠</span><span>All Admin Options</span></button>
    ${MENU.map(g => `
      <div class="drawer-cat">${g.cat}</div>
      ${g.items.map(i => `<button class="drawer-item ${state.page === i.id ? "active" : ""}" data-id="${i.id}"><span>${i.icon}</span><span>${i.label}</span></button>`).join("")}
    `).join("")}
  `;
  wrap.querySelectorAll(".drawer-item").forEach(b => (b.onclick = () => openPage(b.dataset.id)));
}

function renderPage() {
  const el = document.getElementById("workspace");
  const c = state.cfg;

  if (state.page === "hub") {
    el.innerHTML = `
      <div class="hub-intro">
        <h2>STGames Admin Control Panel</h2>
        <p>All passwords, SMS tokens, school name &amp; logos save directly to Firebase Cloud instantly.</p>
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

  if (state.page === "github") {
    renderGitHubDeployer(el);
    return;
  }

  if (state.page === "branding") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">🎨 School Name, Details, Logo &amp; Banner (Saves to Cloud)</div></div>
        <form id="brandForm">
          <div class="form-grid">
            <div class="form-group"><label>School / College Name</label><input id="bName" value="${escapeHTML(c.schoolName)}" required /></div>
            <div class="form-group"><label>Affiliation / Subtitle</label><input id="bSub" value="${escapeHTML(c.affiliation)}" required /></div>
            <div class="form-group"><label>Address</label><input id="bAddr" value="${escapeHTML(c.address)}" required /></div>
            <div class="form-group"><label>Phone Number</label><input id="bPhone" value="${escapeHTML(c.phone)}" required /></div>
            <div class="form-group"><label>Email</label><input id="bEmail" value="${escapeHTML(c.email)}" required /></div>
            <div class="form-group"><label>Footer Text</label><input id="bFoot" value="${escapeHTML(c.footerText)}" required /></div>
          </div>
          <div class="form-group"><label>Scrolling Marquee Notice Bar</label><input id="bMarq" value="${escapeHTML(c.marqueeText)}" /></div>
          <div class="form-grid">
            <div class="form-group"><label>Upload New School Logo</label><input id="bLogo" type="file" accept="image/*" /></div>
            <div class="form-group"><label>Upload Campus Banner Image</label><input id="bBan" type="file" accept="image/*" /></div>
          </div>
          <button type="submit" id="saveBrandBtn" class="btn btn-primary">☁️ Save Branding to Cloud</button>
          <div id="brandStatus" class="hidden"></div>
        </form>
      </div>
    `;
    document.getElementById("brandForm").onsubmit = async e => {
      e.preventDefault();
      const btn = document.getElementById("saveBrandBtn");
      btn.disabled = true; btn.textContent = "⏳ Saving to Cloud...";
      try {
        let logoUrl = c.logoUrl;
        let bannerUrl = c.bannerUrl;
        const logoFile = document.getElementById("bLogo").files[0];
        const banFile = document.getElementById("bBan").files[0];

        if (logoFile) logoUrl = await uploadImageToCloud(logoFile, c, 320);
        if (banFile) bannerUrl = await uploadImageToCloud(banFile, c, 1000);

        const nextCfg = {
          ...c,
          schoolName: document.getElementById("bName").value.trim(),
          affiliation: document.getElementById("bSub").value.trim(),
          address: document.getElementById("bAddr").value.trim(),
          phone: document.getElementById("bPhone").value.trim(),
          email: document.getElementById("bEmail").value.trim(),
          footerText: document.getElementById("bFoot").value.trim(),
          marqueeText: document.getElementById("bMarq").value.trim(),
          logoUrl, bannerUrl
        };

        await cloudSet("schoolConfig", nextCfg);
        state.cfg = nextCfg;
        applyInstitutionHeader(state.cfg);
        setInlineStatus("brandStatus", "✅ Saved to Firebase Cloud! Live across all devices immediately.", true);
        showToast("✅ Branding & Logo saved to Cloud!", "success");
      } catch (err) {
        setInlineStatus("brandStatus", "❌ Save Failed: " + err.message + " (Publish Firebase Rules with schoolConfig)", false);
        showToast("❌ Save Failed: " + err.message, "error");
      } finally {
        btn.disabled = false; btn.textContent = "☁️ Save Branding to Cloud";
      }
    };
  } else if (state.page === "teachers") {
    const users = (c.teacherUsernames || ["teacher"]).join(", ");
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">👨‍🏫 Teacher &amp; Student Passwords (Saves to Cloud)</div></div>
        <form id="tAccessForm">
          <div class="form-group">
            <label>Allowed Teacher Usernames (comma-separated)</label>
            <input id="tUsers" value="${escapeHTML(users)}" placeholder="teacher, ravi, principal" required />
          </div>
          <div class="form-group">
            <label>New Password for All Teachers (leave blank to keep current)</label>
            <div class="pass-wrap">
              <input id="tNewPass" type="password" placeholder="Enter new teacher password" />
              <button type="button" class="pass-toggle" data-target="tNewPass" title="Show">🫥</button>
            </div>
          </div>
          <div class="form-group">
            <label>New Password for All Students (leave blank to keep current)</label>
            <div class="pass-wrap">
              <input id="sNewPass" type="password" placeholder="Enter new student password" />
              <button type="button" class="pass-toggle" data-target="sNewPass" title="Show">🫥</button>
            </div>
          </div>
          <button type="submit" id="saveTeacherBtn" class="btn btn-primary">☁️ Save Passwords to Cloud</button>
          <div id="teacherStatus" class="hidden"></div>
        </form>
      </div>
    `;
    bindPasswordToggles(el);
    document.getElementById("tAccessForm").onsubmit = async e => {
      e.preventDefault();
      const btn = document.getElementById("saveTeacherBtn");
      btn.disabled = true; btn.textContent = "⏳ Saving to Cloud...";
      try {
        const list = document.getElementById("tUsers").value.split(",").map(s => s.trim()).filter(Boolean);
        if (!list.length) throw new Error("Enter at least one teacher username.");
        const newTPass = document.getElementById("tNewPass").value.trim();
        const newSPass = document.getElementById("sNewPass").value.trim();
        const updated = { ...c, teacherUsernames: list };
        if (newTPass) updated.teacherPassHash = await sha256(newTPass);
        if (newSPass) updated.studentPassHash = await sha256(newSPass);

        await cloudSet("schoolConfig", updated);
        state.cfg = updated;
        document.getElementById("tNewPass").value = "";
        document.getElementById("sNewPass").value = "";
        setInlineStatus("teacherStatus", `✅ Saved to Firebase Cloud! Teachers: ${list.join(", ")}`, true);
        showToast("✅ Passwords saved to Cloud!", "success");
      } catch (err) {
        setInlineStatus("teacherStatus", "❌ Failed: " + err.message + " (Publish Firebase Rules with schoolConfig)", false);
        showToast("❌ Failed: " + err.message, "error");
      } finally {
        btn.disabled = false; btn.textContent = "☁️ Save Passwords to Cloud";
      }
    };
  } else if (state.page === "sms") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">📨 Google Apps Script SMS &amp; Traccar Token (Saves to Cloud)</div></div>
        <form id="smsCfgForm">
          <div class="form-grid">
            <div class="form-group">
              <label>Google Apps Script Web App URL</label>
              <input id="iScript" type="url" value="${escapeHTML(c.appsScriptUrl || "")}" placeholder="https://script.google.com/macros/s/.../exec" />
            </div>
            <div class="form-group">
              <label>Traccar SMS Gateway Token</label>
              <div class="pass-wrap">
                <input id="iToken" type="password" value="${escapeHTML(c.traccarToken || "")}" placeholder="Paste token from Traccar Android app" />
                <button type="button" class="pass-toggle" data-target="iToken" title="Show">🫥</button>
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="submit" id="saveSmsBtn" class="btn btn-primary">☁️ Save SMS Token to Cloud</button>
            <button type="button" id="testSmsBtn" class="btn btn-ghost">📱 Send Test SMS</button>
          </div>
          <div id="smsStatus" class="hidden"></div>
        </form>
      </div>
    `;
    bindPasswordToggles(el);
    document.getElementById("testSmsBtn").onclick = async () => {
      const testNum = prompt("Enter phone number to test SMS (e.g. 919281267188):", c.phone || "919281267188");
      if (!testNum) return;
      const testCfg = {
        appsScriptUrl: document.getElementById("iScript").value.trim(),
        traccarToken: document.getElementById("iToken").value.trim()
      };
      if (!testCfg.appsScriptUrl) return setInlineStatus("smsStatus", "❌ Paste your Google Apps Script Web App URL first.", false);
      const res = await sendCloudSMS(testNum, `Test SMS from ${c.schoolName || "School Portal"} - Working!`, "Test SMS", testCfg);
      if (res.ok) {
        setInlineStatus("smsStatus", "✅ Test SMS dispatched! Check your Traccar Android phone.", true);
        showToast("✅ Test SMS dispatched!", "success");
      } else {
        setInlineStatus("smsStatus", "❌ Test SMS failed: " + res.status, false);
        showToast("❌ Test SMS failed!", "error");
      }
    };
    document.getElementById("smsCfgForm").onsubmit = async e => {
      e.preventDefault();
      const btn = document.getElementById("saveSmsBtn");
      btn.disabled = true; btn.textContent = "⏳ Saving to Cloud...";
      try {
        const updated = {
          ...c,
          appsScriptUrl: document.getElementById("iScript").value.trim(),
          traccarToken: document.getElementById("iToken").value.trim()
        };
        await cloudSet("schoolConfig", updated);
        state.cfg = updated;
        setInlineStatus("smsStatus", "✅ Saved to Firebase Cloud! SMS URL & Traccar Token are active.", true);
        showToast("✅ SMS Token saved to Cloud!", "success");
      } catch (err) {
        setInlineStatus("smsStatus", "❌ Failed: " + err.message + " (Publish Firebase Rules with schoolConfig)", false);
        showToast("❌ Failed: " + err.message, "error");
      } finally {
        btn.disabled = false; btn.textContent = "☁️ Save SMS Token to Cloud";
      }
    };
  } else if (state.page === "security") {
    el.innerHTML = `
      <div class="card">
        <div class="card-header"><div class="card-title">🔐 Change STGames Admin Login (Saves to Cloud)</div></div>
        <form id="secForm">
          <div class="form-grid">
            <div class="form-group"><label>Admin Username</label><input id="aNewUser" value="${escapeHTML(c.adminUser || "stgames")}" required /></div>
            <div class="form-group">
              <label>New Admin Password</label>
              <div class="pass-wrap">
                <input id="aNewPass" type="password" placeholder="Enter strong new password" required />
                <button type="button" class="pass-toggle" data-target="aNewPass" title="Show">🫥</button>
              </div>
            </div>
          </div>
          <button type="submit" id="saveSecBtn" class="btn btn-primary">☁️ Save Admin Login to Cloud</button>
          <div id="secStatus" class="hidden"></div>
        </form>
      </div>
    `;
    bindPasswordToggles(el);
    document.getElementById("secForm").onsubmit = async e => {
      e.preventDefault();
      const btn = document.getElementById("saveSecBtn");
      btn.disabled = true; btn.textContent = "⏳ Saving...";
      try {
        const updated = {
          ...c,
          adminUser: document.getElementById("aNewUser").value.trim(),
          adminPassHash: await sha256(document.getElementById("aNewPass").value)
        };
        await cloudSet("schoolConfig", updated);
        state.cfg = updated;
        document.getElementById("aNewPass").value = "";
        setInlineStatus("secStatus", "✅ Saved to Firebase Cloud! Admin login updated.", true);
        showToast("✅ Admin login saved to Cloud!", "success");
      } catch (err) {
        setInlineStatus("secStatus", "❌ Failed: " + err.message, false);
        showToast("❌ Update failed: " + err.message, "error");
      } finally {
        btn.disabled = false; btn.textContent = "☁️ Save Admin Login to Cloud";
      }
    };
  } else if (state.page === "overview") {
    el.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card"><div class="kpi-label">Total Students</div><div class="kpi-value">${state.students.length}</div></div>
        <div class="kpi-card"><div class="kpi-label">SMS Logs</div><div class="kpi-value">${state.smsLogs.length}</div></div>
      </div>
      <div class="card">
        <div class="card-header"><div class="card-title">Recent SMS Logs</div></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Time</th><th>Type</th><th>Phone</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>
              ${state.smsLogs.slice(0, 30).map(l => `<tr><td>${escapeHTML(l.time)}</td><td>${escapeHTML(l.type)}</td><td>${escapeHTML(l.phone)}</td><td>${escapeHTML(l.message)}</td><td>${escapeHTML(l.status)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }
}
