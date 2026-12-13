// =========================================================================
// STGames GitHub Admin Tools — Repo Browser, File Viewer, Code Editor,
// Multi-File Upload, Auto-Extract ZIP Deployer & Deployment Status
// =========================================================================
import { escapeHTML, showToast, confirmAction, bindPasswordToggles } from "./cloud.js";

const GH_STORAGE_KEY = "stgames_gh_creds_v1";

export function getGhConfig() {
  try { return JSON.parse(localStorage.getItem(GH_STORAGE_KEY) || '{"owner":"","repo":"","branch":"main","token":""}'); }
  catch { return { owner: "", repo: "", branch: "main", token: "" }; }
}

export function saveGhConfig(cfg) { localStorage.setItem(GH_STORAGE_KEY, JSON.stringify(cfg)); }
export function clearGhConfig() { localStorage.removeItem(GH_STORAGE_KEY); }

function maskToken(tok = "") {
  if (!tok) return "Not saved";
  if (tok.length <= 8) return "••••••••";
  return `${tok.slice(0, 4)}••••••••••••${tok.slice(-4)}`;
}

function ghHeaders(token) {
  return { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" };
}

function encodePath(path) {
  return path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

function arrayBufferToBase64(buffer) {
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function utf8ToBase64(str) { return btoa(unescape(encodeURIComponent(str))); }
function base64ToUtf8(b64) { return decodeURIComponent(escape(atob(b64.replace(/\n/g, "")))); }

async function getFileSha(cfg, filePath) {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodePath(filePath)}?ref=${encodeURIComponent(cfg.branch)}&_t=${Date.now()}`;
  const res = await fetch(url, { headers: ghHeaders(cfg.token), cache: "no-store" });
  if (!res.ok) return null;
  const data = await res.json();
  return data.sha || null;
}

export async function putFileToGitHub(cfg, filePath, base64Content, commitMsg) {
  const cleanPath = filePath.replace(/^\/+/, "");
  const sha = await getFileSha(cfg, cleanPath);
  const body = { message: commitMsg || `Update ${cleanPath} via STGames Admin`, content: base64Content, branch: cfg.branch || "main" };
  if (sha) body.sha = sha;
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodePath(cleanPath)}`;
  const res = await fetch(url, { method: "PUT", headers: ghHeaders(cfg.token), body: JSON.stringify(body) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `GitHub API error ${res.status}`);
  }
  return await res.json();
}

export async function deleteFileFromGitHub(cfg, filePath, sha) {
  const cleanPath = filePath.replace(/^\/+/, "");
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodePath(cleanPath)}`;
  const res = await fetch(url, {
    method: "DELETE",
    headers: ghHeaders(cfg.token),
    body: JSON.stringify({ message: `Delete ${cleanPath} via STGames Admin`, sha, branch: cfg.branch || "main" })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Delete failed (${res.status})`);
  }
}

let currentBrowsePath = "";

export function renderGitHubDeployer(el) {
  const cfg = getGhConfig();
  const isReady = Boolean(cfg.owner && cfg.repo && cfg.token);

  el.innerHTML = `
    <div class="security-warn">
      <strong>⚠️ Security Notice (Personal Demo Admin Tool):</strong> Saving a GitHub token in browser <code>localStorage</code> is convenient for personal management, but <code>localStorage</code> is <strong>not</strong> secure secret storage — malicious scripts or XSS vulnerabilities can access it. Always use a <strong>Fine-Grained Personal Access Token</strong> restricted ONLY to this single repository (<code>Contents: Read &amp; Write</code>), never commit tokens to GitHub, and click <strong>Disconnect &amp; Delete Token</strong> when finished.
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">🐙 GitHub Repository &amp; Token Setup</div>
        ${isReady ? `<button id="ghClearBtn" class="btn btn-danger btn-sm">🔌 Disconnect &amp; Delete Token</button>` : ""}
      </div>
      ${isReady ? `<div style="font-size:0.82rem;color:var(--muted);margin-bottom:12px;">Connected: <strong>${escapeHTML(cfg.owner)}/${escapeHTML(cfg.repo)}</strong> (${escapeHTML(cfg.branch)}) • Stored Token: <code>${escapeHTML(maskToken(cfg.token))}</code> (never displayed in full; sent only to <code>api.github.com</code>)</div>` : ""}
      <form id="ghCfgForm">
        <div class="form-grid">
          <div class="form-group"><label>GitHub Username / Owner</label><input id="ghOwner" value="${escapeHTML(cfg.owner)}" placeholder="e.g. sat289" required /></div>
          <div class="form-group"><label>Repository Name</label><input id="ghRepo" value="${escapeHTML(cfg.repo)}" placeholder="e.g. school" required /></div>
          <div class="form-group"><label>Branch</label><input id="ghBranch" value="${escapeHTML(cfg.branch || "main")}" placeholder="main" required /></div>
          <div class="form-group">
            <label>Fine-Grained GitHub Token (leave blank to keep saved)</label>
            <input id="ghToken" type="password" value="" placeholder="${isReady ? "Token stored (enter new to replace)" : "github_pat_..."}" ${isReady ? "" : "required"} autocomplete="off" />
          </div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" id="ghSaveBtn" class="btn btn-primary">💾 Save to localStorage &amp; Test</button>
          <button type="button" id="ghDeployStatusBtn" class="btn btn-ghost">🚀 Deployment Status</button>
        </div>
        <div id="ghConnStatus" class="${isReady ? "inline-status ok" : "hidden"}">${isReady ? "✅ Ready for " + escapeHTML(cfg.owner + "/" + cfg.repo) : ""}</div>
        <div id="ghDeployBox" class="hidden" style="margin-top:10px;padding:12px;border-radius:10px;border:1px solid var(--border);background:var(--surface-2);font-size:0.84rem;"></div>
      </form>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">📤 Upload Single or Multiple Files</div></div>
      <form id="ghFileUploadForm">
        <div class="form-grid">
          <div class="form-group"><label>Target Folder (blank = root)</label><input id="ghFolder" placeholder="e.g. logos/ or js/" /></div>
          <div class="form-group"><label>Commit Message</label><input id="ghFileCommit" value="Upload files via STGames Admin" /></div>
          <div class="form-group"><label>Select Files</label><input id="ghFilesInput" type="file" multiple required /></div>
        </div>
        <button type="submit" id="ghUploadFilesBtn" class="btn btn-primary">🚀 Commit &amp; Upload Files</button>
      </form>
      <div id="ghFileLog" style="margin-top:10px;font-size:0.82rem;color:var(--muted);"></div>
    </div>

    <div class="card">
      <div class="card-header"><div class="card-title">📦 Auto-Extract &amp; Deploy .ZIP File</div></div>
      <form id="ghZipUploadForm">
        <div class="form-grid">
          <div class="form-group"><label>Select .ZIP File</label><input id="ghZipInput" type="file" accept=".zip" required /></div>
          <div class="form-group"><label>Target Folder (optional)</label><input id="ghZipFolder" placeholder="Leave blank for repo root" /></div>
          <div class="form-group"><label>Commit Message</label><input id="ghZipCommit" value="Deploy ZIP via STGames Admin" /></div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;margin-bottom:12px;cursor:pointer;">
          <input type="checkbox" id="ghStripRoot" checked style="width:auto;" />
          Strip single top-level wrapper folder inside ZIP
        </label>
        <button type="submit" id="ghUploadZipBtn" class="btn btn-purple">📦 Extract &amp; Push ZIP to GitHub</button>
      </form>
      <div id="ghZipProgressWrap" class="hidden" style="margin-top:12px;">
        <div id="ghZipStatus" style="font-size:0.84rem;font-weight:700;"></div>
        <div class="progress-bar"><div id="ghZipBar" class="progress-fill" style="width:0%"></div></div>
      </div>
      <div id="ghZipLog" style="margin-top:8px;max-height:180px;overflow-y:auto;font-family:monospace;font-size:0.78rem;color:var(--muted);"></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="card-title">🗂️ Repository Browser (<span id="ghPathLabel">/</span>)</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button id="ghUpBtn" class="btn btn-ghost btn-sm">⬆️ Up</button>
          <button id="ghRefreshBtn" class="btn btn-ghost btn-sm">🔄 Load Files</button>
          <button id="ghNewFileBtn" class="btn btn-primary btn-sm">➕ Create File</button>
        </div>
      </div>
      <div class="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Actions</th></tr></thead>
          <tbody id="ghRepoTableBody">
            <tr><td colspan="4" style="color:var(--muted)">Click "Load Files" after saving your GitHub Token.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  bindPasswordToggles(el);

  document.getElementById("ghCfgForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("ghSaveBtn");
    const box = document.getElementById("ghConnStatus");
    const enteredToken = document.getElementById("ghToken").value.trim();
    const newCfg = {
      owner: document.getElementById("ghOwner").value.trim(),
      repo: document.getElementById("ghRepo").value.trim(),
      branch: document.getElementById("ghBranch").value.trim() || "main",
      token: enteredToken || cfg.token
    };
    if (!newCfg.token) return showToast("Enter a GitHub Fine-Grained Token.", "error");
    saveGhConfig(newCfg);
    document.getElementById("ghToken").value = "";
    btn.disabled = true; btn.textContent = "⏳ Testing...";
    try {
      const res = await fetch(`https://api.github.com/repos/${newCfg.owner}/${newCfg.repo}`, { headers: ghHeaders(newCfg.token) });
      if (!res.ok) throw new Error(`HTTP ${res.status} — Check repo name & token permissions`);
      box.textContent = `✅ Connected to ${newCfg.owner}/${newCfg.repo} (${newCfg.branch})!`;
      box.className = "inline-status ok";
      showToast("✅ GitHub Connected!", "success");
      loadRepoDir("");
    } catch (err) {
      box.textContent = `❌ Connection failed: ${err.message}`;
      box.className = "inline-status err";
      showToast("❌ Connection failed: " + err.message, "error");
    } finally {
      btn.disabled = false; btn.textContent = "💾 Save to localStorage & Test";
    }
  };

  const clearBtn = document.getElementById("ghClearBtn");
  if (clearBtn) {
    clearBtn.onclick = async () => {
      if (!(await confirmAction("Disconnect GitHub?", "Delete your saved GitHub token from browser localStorage?"))) return;
      clearGhConfig();
      showToast("🔌 GitHub token deleted from this browser.", "info");
      renderGitHubDeployer(el);
    };
  }

  document.getElementById("ghDeployStatusBtn").onclick = async () => {
    const c = getGhConfig();
    const box = document.getElementById("ghDeployBox");
    if (!c.token) return showToast("Connect your GitHub repo first.", "error");
    box.classList.remove("hidden");
    box.innerHTML = `<span class="spinner"></span> Checking latest GitHub Pages build &amp; commits...`;
    try {
      const [buildsRes, commitsRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/pages/builds/latest`, { headers: ghHeaders(c.token) }),
        fetch(`https://api.github.com/repos/${c.owner}/${c.repo}/commits?sha=${encodeURIComponent(c.branch)}&per_page=3`, { headers: ghHeaders(c.token) })
      ]);
      const build = buildsRes.ok ? await buildsRes.json() : null;
      const commits = commitsRes.ok ? await commitsRes.json() : [];
      box.innerHTML = `
        <div><strong>GitHub Pages Status:</strong> ${build ? `<span class="badge ${build.status === "built" ? "badge-present" : "badge-cat"}">${escapeHTML(build.status)}</span> (${escapeHTML(new Date(build.updated_at).toLocaleString())})` : "Pages build info requires Pages read permission"}</div>
        <div style="margin-top:8px;"><strong>Latest Commits (${escapeHTML(c.branch)}):</strong></div>
        ${Array.isArray(commits) ? commits.map(cm => `<div style="margin-top:4px;font-size:0.8rem;">• <code>${escapeHTML(cm.sha.slice(0, 7))}</code> ${escapeHTML(cm.commit.message)} <span style="color:var(--muted);">(${escapeHTML(new Date(cm.commit.author.date).toLocaleString())})</span></div>`).join("") : ""}
      `;
    } catch (err) {
      box.textContent = "Could not load deployment status: " + err.message;
    }
  };

  document.getElementById("ghFileUploadForm").onsubmit = async e => {
    e.preventDefault();
    const c = getGhConfig();
    if (!c.token) return showToast("Save your GitHub Token first!", "error");
    const files = document.getElementById("ghFilesInput").files;
    if (!files.length) return;
    const folder = document.getElementById("ghFolder").value.trim().replace(/^\/+|\/+$/g, "");
    const commitMsg = document.getElementById("ghFileCommit").value.trim();
    const btn = document.getElementById("ghUploadFilesBtn");
    const log = document.getElementById("ghFileLog");
    btn.disabled = true; btn.textContent = "⏳ Uploading...";
    log.innerHTML = "";
    let okCount = 0;
    for (const f of files) {
      const targetPath = folder ? `${folder}/${f.name}` : f.name;
      try {
        await putFileToGitHub(c, targetPath, arrayBufferToBase64(await f.arrayBuffer()), commitMsg);
        okCount++;
        log.innerHTML += `<div>✅ Uploaded: ${escapeHTML(targetPath)}</div>`;
      } catch (err) {
        log.innerHTML += `<div style="color:var(--danger);">❌ Failed ${escapeHTML(targetPath)}: ${escapeHTML(err.message)}</div>`;
      }
    }
    showToast(`Uploaded ${okCount}/${files.length} file(s)!`, okCount === files.length ? "success" : "error");
    btn.disabled = false; btn.textContent = "🚀 Commit & Upload Files";
    loadRepoDir(currentBrowsePath);
  };

  document.getElementById("ghZipUploadForm").onsubmit = async e => {
    e.preventDefault();
    const c = getGhConfig();
    if (!c.token) return showToast("Save your GitHub Token first!", "error");
    if (typeof window.JSZip === "undefined") return showToast("JSZip library failed to load.", "error");
    const zipFile = document.getElementById("ghZipInput").files[0];
    if (!zipFile) return;
    const baseFolder = document.getElementById("ghZipFolder").value.trim().replace(/^\/+|\/+$/g, "");
    const commitMsg = document.getElementById("ghZipCommit").value.trim();
    const stripRoot = document.getElementById("ghStripRoot").checked;
    const btn = document.getElementById("ghUploadZipBtn");
    const wrap = document.getElementById("ghZipProgressWrap");
    const status = document.getElementById("ghZipStatus");
    const bar = document.getElementById("ghZipBar");
    const log = document.getElementById("ghZipLog");
    btn.disabled = true; btn.textContent = "⏳ Extracting & Pushing...";
    wrap.classList.remove("hidden");
    log.innerHTML = "";
    try {
      const zip = await window.JSZip.loadAsync(zipFile);
      const entries = Object.values(zip.files).filter(f => !f.dir && !f.name.startsWith("__MACOSX/"));
      let commonPrefix = "";
      if (stripRoot && entries.length > 0) {
        const firstPart = entries[0].name.split("/")[0];
        if (entries.every(e => e.name.startsWith(firstPart + "/"))) commonPrefix = firstPart + "/";
      }
      let done = 0;
      for (const entry of entries) {
        const rel = commonPrefix ? entry.name.slice(commonPrefix.length) : entry.name;
        if (!rel) continue;
        const targetPath = baseFolder ? `${baseFolder}/${rel}` : rel;
        status.textContent = `Uploading ${done + 1}/${entries.length}: ${targetPath}`;
        try {
          await putFileToGitHub(c, targetPath, await entry.async("base64"), commitMsg);
          log.innerHTML += `<div>✅ ${escapeHTML(targetPath)}</div>`;
        } catch (err) {
          log.innerHTML += `<div style="color:var(--danger);">❌ ${escapeHTML(targetPath)}: ${escapeHTML(err.message)}</div>`;
        }
        done++;
        bar.style.width = Math.round((done / entries.length) * 100) + "%";
      }
      status.textContent = `Done! Pushed ${done} files to GitHub.`;
      showToast(`✅ ZIP deployed (${done} files)!`, "success");
      loadRepoDir(currentBrowsePath);
    } catch (err) {
      showToast("ZIP Error: " + err.message, "error");
    } finally {
      btn.disabled = false; btn.textContent = "📦 Extract & Push ZIP to GitHub";
    }
  };

  document.getElementById("ghRefreshBtn").onclick = () => loadRepoDir(currentBrowsePath);
  document.getElementById("ghUpBtn").onclick = () => {
    const parts = currentBrowsePath.split("/").filter(Boolean);
    parts.pop();
    loadRepoDir(parts.join("/"));
  };
  document.getElementById("ghNewFileBtn").onclick = () => {
    const fname = prompt("New file path (e.g. notes.txt or js/helper.js):");
    if (!fname) return;
    openEditorModal(fname.trim(), "", "", false);
  };

  if (isReady) loadRepoDir("");
}

async function loadRepoDir(path) {
  const c = getGhConfig();
  const tbody = document.getElementById("ghRepoTableBody");
  const label = document.getElementById("ghPathLabel");
  if (!c.token || !tbody) return;
  currentBrowsePath = path;
  if (label) label.textContent = "/" + path;
  tbody.innerHTML = `<tr><td colspan="4"><span class="spinner"></span> Loading files...</td></tr>`;
  try {
    const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(c.branch)}&_t=${Date.now()}`;
    const res = await fetch(url, { headers: ghHeaders(c.token), cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = await res.json();
    const list = Array.isArray(items) ? items : [items];
    list.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));
    tbody.innerHTML = list.map(item => `
      <tr>
        <td>${item.type === "dir" ? "📁" : "📄"} <strong>${escapeHTML(item.name)}</strong></td>
        <td>${escapeHTML(item.type)}</td>
        <td>${item.type === "file" ? (item.size / 1024).toFixed(1) + " KB" : "—"}</td>
        <td style="white-space:nowrap;">
          ${item.type === "dir"
            ? `<button class="btn btn-ghost btn-sm gh-open-dir" data-path="${escapeHTML(item.path)}">Open</button>`
            : `<button class="btn btn-ghost btn-sm gh-view-file" data-path="${escapeHTML(item.path)}">👁️ View</button>
               <button class="btn btn-ghost btn-sm gh-edit-file" data-path="${escapeHTML(item.path)}">✏️ Edit</button>
               <button class="btn btn-danger btn-sm gh-del-file" data-path="${escapeHTML(item.path)}" data-sha="${escapeHTML(item.sha)}">🗑️</button>`}
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".gh-open-dir").forEach(b => (b.onclick = () => loadRepoDir(b.dataset.path)));
    tbody.querySelectorAll(".gh-view-file").forEach(b => (b.onclick = () => fetchFileModal(b.dataset.path, true)));
    tbody.querySelectorAll(".gh-edit-file").forEach(b => (b.onclick = () => fetchFileModal(b.dataset.path, false)));
    tbody.querySelectorAll(".gh-del-file").forEach(b => {
      b.onclick = async () => {
        if (!(await confirmAction("Delete Repo File?", `Permanently delete "${b.dataset.path}" from GitHub?`))) return;
        try {
          await deleteFileFromGitHub(c, b.dataset.path, b.dataset.sha);
          showToast("✅ File deleted from GitHub!", "success");
          loadRepoDir(currentBrowsePath);
        } catch (err) {
          showToast("❌ Delete failed: " + err.message, "error");
        }
      };
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" style="color:var(--danger)">Failed to load: ${escapeHTML(err.message)}</td></tr>`;
  }
}

async function fetchFileModal(path, readOnly) {
  const c = getGhConfig();
  try {
    const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(c.branch)}&_t=${Date.now()}`;
    const res = await fetch(url, { headers: ghHeaders(c.token), cache: "no-store" });
    const data = await res.json();
    openEditorModal(path, base64ToUtf8(data.content || ""), data.sha, readOnly);
  } catch {
    showToast("Binary file cannot be opened as text.", "info");
  }
}

function openEditorModal(path, content, sha, readOnly = false) {
  document.getElementById("ghEdTitle").textContent = `${readOnly ? "View" : "Edit"}: ${path}`;
  document.getElementById("ghEdPath").value = path;
  document.getElementById("ghEdSha").value = sha;
  const ta = document.getElementById("ghEdContent");
  ta.value = content;
  ta.readOnly = readOnly;
  document.getElementById("saveGhEdBtn").classList.toggle("hidden", readOnly);
  document.getElementById("ghEditorModal").classList.remove("hidden");
}

const closeEd = document.getElementById("closeGhEditor");
if (closeEd) closeEd.onclick = () => document.getElementById("ghEditorModal").classList.add("hidden");

const saveEd = document.getElementById("saveGhEdBtn");
if (saveEd) {
  saveEd.onclick = async () => {
    const c = getGhConfig();
    const path = document.getElementById("ghEdPath").value;
    const text = document.getElementById("ghEdContent").value;
    const msg = document.getElementById("ghEdCommit").value.trim() || `Update ${path}`;
    saveEd.disabled = true; saveEd.textContent = "⏳ Pushing to GitHub...";
    try {
      await putFileToGitHub(c, path, utf8ToBase64(text), msg);
      document.getElementById("ghEditorModal").classList.add("hidden");
      showToast(`✅ Committed ${path} to GitHub!`, "success");
      loadRepoDir(currentBrowsePath);
    } catch (err) {
      showToast("❌ Push failed: " + err.message, "error");
    } finally {
      saveEd.disabled = false; saveEd.textContent = "🚀 Commit & Push to GitHub";
    }
  };
}
