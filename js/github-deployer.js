// =========================================================================
// STGames GitHub Token Deployer & File Manager
// Token is saved ONLY in this device's localStorage (NEVER sent to Firebase)
// =========================================================================
import { escapeHTML, showToast } from "./cloud.js";

const GH_STORAGE_KEY = "stgames_gh_creds_v1";

export function getGhConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(GH_STORAGE_KEY) || "{}");
    return {
      owner: String(saved.owner || ""),
      repo: String(saved.repo || ""),
      branch: String(saved.branch || "main"),
      token: String(saved.token || "")
    };
  } catch {
    localStorage.removeItem(GH_STORAGE_KEY);
    return { owner: "", repo: "", branch: "main", token: "" };
  }
}

export function saveGhConfig(cfg) {
  localStorage.setItem(GH_STORAGE_KEY, JSON.stringify(cfg));
}

export function clearGhConfig() {
  localStorage.removeItem(GH_STORAGE_KEY);
}

function ghHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "Content-Type": "application/json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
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

function utf8ToBase64(str) {
  return btoa(unescape(encodeURIComponent(str)));
}

function base64ToUtf8(b64) {
  return decodeURIComponent(escape(atob(b64.replace(/\n/g, ""))));
}

async function getFileSha(cfg, filePath) {
  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodePath(filePath)}?ref=${encodeURIComponent(cfg.branch)}&_t=${Date.now()}`;
  const res = await fetch(url, { headers: ghHeaders(cfg.token), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) return null;
  const data = await res.json();
  return data.sha || null;
}

export async function putFileToGitHub(cfg, filePath, base64Content, commitMsg) {
  const cleanPath = filePath.replace(/^\/+/, "");
  const sha = await getFileSha(cfg, cleanPath);
  const body = {
    message: commitMsg || `Upload ${cleanPath} via STGames Admin`,
    content: base64Content,
    branch: cfg.branch || "main"
  };
  if (sha) body.sha = sha;

  const url = `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${encodePath(cleanPath)}`;
  const res = await fetch(url, {
    method: "PUT",
    headers: ghHeaders(cfg.token),
    body: JSON.stringify(body)
  });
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
    body: JSON.stringify({
      message: `Delete ${cleanPath} via STGames Admin`,
      sha,
      branch: cfg.branch || "main"
    })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Delete failed (${res.status})`);
  }
}

let currentBrowsePath = "";

export function renderGitHubDeployer(el) {
  const cfg = getGhConfig();
  const isReady = cfg.owner && cfg.repo && cfg.token;

  el.innerHTML = `
    <!-- 1. GITHUB TOKEN CONNECTION -->
    <div class="card">
      <div class="card-header">
        <div class="card-title">🐙 GitHub Repository &amp; Token Setup (Local Device Only)</div>
        ${isReady ? `<button id="ghClearBtn" class="btn btn-danger btn-sm">🗑️ Clear Token</button>` : ""}
      </div>
      <p style="font-size:0.82rem;color:var(--muted);margin-bottom:12px;">
        Your GitHub Token is saved in this browser's <strong>localStorage only</strong> (never uploaded to Firebase). Use a fine-grained token limited to this repository with Contents: Read and write, set an expiry, and never use an account-wide token. Anyone who can run scripts in this browser profile may be able to access it.
      </p>
      <form id="ghCfgForm">
        <div class="form-grid">
          <div class="form-group"><label>GitHub Username / Owner</label><input id="ghOwner" value="${escapeHTML(cfg.owner)}" placeholder="e.g. sat289" required /></div>
          <div class="form-group"><label>Repository Name</label><input id="ghRepo" value="${escapeHTML(cfg.repo)}" placeholder="e.g. school-portal" required /></div>
          <div class="form-group"><label>Branch</label><input id="ghBranch" value="${escapeHTML(cfg.branch || "main")}" placeholder="main" required /></div>
          <div class="form-group"><label>GitHub Personal Access Token</label><input id="ghToken" type="password" value="${escapeHTML(cfg.token)}" placeholder="github_pat_..." required /></div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="submit" id="ghSaveBtn" class="btn btn-primary">💾 Save &amp; Test Connection</button>
        </div>
        <div id="ghConnStatus" class="${isReady ? "inline-status ok" : "hidden"}">${isReady ? "✅ Token saved on this device for " + escapeHTML(cfg.owner + "/" + cfg.repo) : ""}</div>
      </form>
    </div>

    <!-- 2. UPLOAD SINGLE OR MULTIPLE FILES -->
    <div class="card">
      <div class="card-header"><div class="card-title">📤 Upload Single or Multiple Files to GitHub</div></div>
      <form id="ghFileUploadForm">
        <div class="form-grid">
          <div class="form-group"><label>Target Folder (leave blank for root)</label><input id="ghFolder" placeholder="e.g. logos/ or js/ or css/" /></div>
          <div class="form-group"><label>Commit Message</label><input id="ghFileCommit" value="Upload files via STGames Admin" /></div>
          <div class="form-group"><label>Select Files (Multiple Allowed)</label><input id="ghFilesInput" type="file" multiple required /></div>
        </div>
        <button type="submit" id="ghUploadFilesBtn" class="btn btn-primary">🚀 Upload Files to GitHub</button>
      </form>
      <div id="ghFileLog" style="margin-top:10px;font-size:0.82rem;color:var(--muted);"></div>
    </div>

    <!-- 3. UPLOAD & AUTO-EXTRACT ZIP FILE -->
    <div class="card">
      <div class="card-header"><div class="card-title">📦 Upload &amp; Auto-Extract .ZIP to GitHub (Full Site Deploy)</div></div>
      <form id="ghZipUploadForm">
        <div class="form-grid">
          <div class="form-group"><label>Select .ZIP File</label><input id="ghZipInput" type="file" accept=".zip" required /></div>
          <div class="form-group"><label>Target Folder (optional)</label><input id="ghZipFolder" placeholder="Leave blank for repo root" /></div>
          <div class="form-group"><label>Commit Message</label><input id="ghZipCommit" value="Deploy ZIP via STGames Admin" /></div>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;margin-bottom:12px;cursor:pointer;">
          <input type="checkbox" id="ghStripRoot" checked style="width:auto;" />
          Strip single top-level folder inside ZIP (recommended if ZIP contains a wrapper folder)
        </label>
        <button type="submit" id="ghUploadZipBtn" class="btn btn-purple">📦 Extract &amp; Push ZIP to GitHub</button>
      </form>
      <div id="ghZipProgressWrap" class="hidden" style="margin-top:12px;">
        <div id="ghZipStatus" style="font-size:0.84rem;font-weight:700;"></div>
        <div class="progress-bar"><div id="ghZipBar" class="progress-fill" style="width:0%"></div></div>
      </div>
      <div id="ghZipLog" style="margin-top:8px;max-height:180px;overflow-y:auto;font-family:monospace;font-size:0.78rem;color:var(--muted);"></div>
    </div>

    <!-- 4. LIVE REPOSITORY FILE BROWSER & EDITOR -->
    <div class="card">
      <div class="card-header">
        <div class="card-title">🗂️ GitHub Repo File Manager (<span id="ghPathLabel">/</span>)</div>
        <div style="display:flex;gap:8px;">
          <button id="ghUpBtn" class="btn btn-ghost btn-sm">⬆️ Up</button>
          <button id="ghRefreshBtn" class="btn btn-ghost btn-sm">🔄 Load Files</button>
          <button id="ghNewFileBtn" class="btn btn-primary btn-sm">➕ New File</button>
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

  // Save & Test GitHub Connection
  document.getElementById("ghCfgForm").onsubmit = async e => {
    e.preventDefault();
    const btn = document.getElementById("ghSaveBtn");
    const box = document.getElementById("ghConnStatus");
    const newCfg = {
      owner: document.getElementById("ghOwner").value.trim(),
      repo: document.getElementById("ghRepo").value.trim(),
      branch: document.getElementById("ghBranch").value.trim() || "main",
      token: document.getElementById("ghToken").value.trim()
    };
    btn.disabled = true;
    btn.textContent = "⏳ Testing GitHub Connection...";
    try {
      if (!/^[a-zA-Z0-9-]+$/.test(newCfg.owner) || !/^[a-zA-Z0-9._-]+$/.test(newCfg.repo)) {
        throw new Error("Enter a valid GitHub owner and repository name.");
      }
      if (!newCfg.token) throw new Error("Enter a GitHub token.");
      const res = await fetch(`https://api.github.com/repos/${encodeURIComponent(newCfg.owner)}/${encodeURIComponent(newCfg.repo)}`, {
        headers: ghHeaders(newCfg.token),
        cache: "no-store"
      });
      if (!res.ok) throw new Error(`GitHub returned HTTP ${res.status}. Check token expiry, repository access and Contents permissions.`);
      saveGhConfig(newCfg);
      box.textContent = `✅ Token Saved & Connected to ${newCfg.owner}/${newCfg.repo} (${newCfg.branch})!`;
      box.className = "inline-status ok";
      showToast("✅ GitHub Token saved & connected!", "success");
      loadRepoDir("");
    } catch (err) {
      box.textContent = `❌ Token saved locally, but connection failed: ${err.message}`;
      box.className = "inline-status err";
      showToast("❌ Connection failed: " + err.message, "error");
    } finally {
      btn.disabled = false;
      btn.textContent = "💾 Save & Test Connection";
    }
  };

  const clearBtn = document.getElementById("ghClearBtn");
  if (clearBtn) {
    clearBtn.onclick = () => {
      if (!confirm("Remove GitHub Token from this browser?")) return;
      clearGhConfig();
      showToast("GitHub Token cleared.");
      renderGitHubDeployer(el);
    };
  }

  // Upload Single/Multiple Files
  document.getElementById("ghFileUploadForm").onsubmit = async e => {
    e.preventDefault();
    const c = getGhConfig();
    if (!c.token) return showToast("Save your GitHub Token first!");
    const files = document.getElementById("ghFilesInput").files;
    if (!files.length) return;

    const folder = document.getElementById("ghFolder").value.trim().replace(/^\/+|\/+$/g, "");
    const commitMsg = document.getElementById("ghFileCommit").value.trim();
    const btn = document.getElementById("ghUploadFilesBtn");
    const log = document.getElementById("ghFileLog");
    btn.disabled = true; btn.textContent = "Uploading...";
    log.innerHTML = "";

    let okCount = 0;
    for (const f of files) {
      const targetPath = folder ? `${folder}/${f.name}` : f.name;
      try {
        const buf = await f.arrayBuffer();
        const b64 = arrayBufferToBase64(buf);
        await putFileToGitHub(c, targetPath, b64, commitMsg);
        okCount++;
        log.innerHTML += `<div>✅ Uploaded: ${escapeHTML(targetPath)}</div>`;
      } catch (err) {
        log.innerHTML += `<div style="color:var(--danger);">❌ Failed ${escapeHTML(targetPath)}: ${escapeHTML(err.message)}</div>`;
      }
    }
    showToast(`Uploaded ${okCount}/${files.length} file(s) to GitHub!`);
    btn.disabled = false; btn.textContent = "🚀 Upload Files to GitHub";
    loadRepoDir(currentBrowsePath);
  };

  // Upload & Extract ZIP File
  document.getElementById("ghZipUploadForm").onsubmit = async e => {
    e.preventDefault();
    const c = getGhConfig();
    if (!c.token) return showToast("Save your GitHub Token first!");
    if (typeof window.JSZip === "undefined") return showToast("JSZip library failed to load. Check internet connection.");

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

    btn.disabled = true; btn.textContent = "Extracting & Pushing...";
    wrap.classList.remove("hidden");
    log.innerHTML = "";

    try {
      const zip = await window.JSZip.loadAsync(zipFile);
      let entries = Object.values(zip.files).filter(f => !f.dir && !f.name.startsWith("__MACOSX/"));

      // Check if all entries share a single top-level folder
      let commonPrefix = "";
      if (stripRoot && entries.length > 0) {
        const firstPart = entries[0].name.split("/")[0];
        if (entries.every(e => e.name.startsWith(firstPart + "/"))) {
          commonPrefix = firstPart + "/";
        }
      }

      let done = 0;
      for (const entry of entries) {
        const rel = commonPrefix ? entry.name.slice(commonPrefix.length) : entry.name;
        if (!rel) continue;
        const targetPath = baseFolder ? `${baseFolder}/${rel}` : rel;
        status.textContent = `Uploading ${done + 1}/${entries.length}: ${targetPath}`;
        try {
          const b64 = await entry.async("base64");
          await putFileToGitHub(c, targetPath, b64, commitMsg);
          log.innerHTML += `<div>✅ ${escapeHTML(targetPath)}</div>`;
        } catch (err) {
          log.innerHTML += `<div style="color:var(--danger);">❌ ${escapeHTML(targetPath)}: ${escapeHTML(err.message)}</div>`;
        }
        done++;
        bar.style.width = Math.round((done / entries.length) * 100) + "%";
      }
      status.textContent = `Done! Pushed ${done} files. Cloudflare Pages will auto-redeploy shortly.`;
      showToast(`ZIP deployed (${done} files)!`);
      loadRepoDir(currentBrowsePath);
    } catch (err) {
      showToast("ZIP Error: " + err.message);
    } finally {
      btn.disabled = false; btn.textContent = "📦 Extract & Push ZIP to GitHub";
    }
  };

  // Repo Browser Actions
  document.getElementById("ghRefreshBtn").onclick = () => loadRepoDir(currentBrowsePath);
  document.getElementById("ghUpBtn").onclick = () => {
    const parts = currentBrowsePath.split("/").filter(Boolean);
    parts.pop();
    loadRepoDir(parts.join("/"));
  };
  document.getElementById("ghNewFileBtn").onclick = () => {
    const fname = prompt("Enter new file path (e.g. notes.txt or js/helper.js):");
    if (!fname) return;
    openEditorModal(fname.trim(), "", "");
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
  tbody.innerHTML = `<tr><td colspan="4" style="color:var(--muted)">Loading repository files...</td></tr>`;

  try {
    const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(c.branch)}`;
    const res = await fetch(url, { headers: ghHeaders(c.token) });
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
            : `<button class="btn btn-ghost btn-sm gh-edit-file" data-path="${escapeHTML(item.path)}">✏️ Edit</button>
               <button class="btn btn-danger btn-sm gh-del-file" data-path="${escapeHTML(item.path)}" data-sha="${escapeHTML(item.sha)}">🗑️</button>`}
        </td>
      </tr>
    `).join("");

    tbody.querySelectorAll(".gh-open-dir").forEach(b => (b.onclick = () => loadRepoDir(b.dataset.path)));
    tbody.querySelectorAll(".gh-edit-file").forEach(b => (b.onclick = () => fetchAndEditFile(b.dataset.path)));
    tbody.querySelectorAll(".gh-del-file").forEach(b => {
      b.onclick = async () => {
        if (!confirm(`Delete ${b.dataset.path} from GitHub?`)) return;
        try {
          await deleteFileFromGitHub(c, b.dataset.path, b.dataset.sha);
          showToast("File deleted from GitHub!");
          loadRepoDir(currentBrowsePath);
        } catch (err) {
          showToast("Delete failed: " + err.message);
        }
      };
    });
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" style="color:var(--danger)">Failed to load: ${escapeHTML(err.message)}</td></tr>`;
  }
}

async function fetchAndEditFile(path) {
  const c = getGhConfig();
  try {
    const url = `https://api.github.com/repos/${c.owner}/${c.repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(c.branch)}`;
    const res = await fetch(url, { headers: ghHeaders(c.token) });
    const data = await res.json();
    const text = base64ToUtf8(data.content || "");
    openEditorModal(path, text, data.sha);
  } catch (err) {
    showToast("Could not open file (binary files cannot be text-edited).");
  }
}

function openEditorModal(path, content, sha) {
  document.getElementById("ghEdTitle").textContent = `Edit: ${path}`;
  document.getElementById("ghEdPath").value = path;
  document.getElementById("ghEdSha").value = sha;
  document.getElementById("ghEdContent").value = content;
  document.getElementById("ghEditorModal").classList.remove("hidden");
}

// Wire editor modal buttons once
const closeEd = document.getElementById("closeGhEditor");
if (closeEd) closeEd.onclick = () => document.getElementById("ghEditorModal").classList.add("hidden");

const saveEd = document.getElementById("saveGhEdBtn");
if (saveEd) {
  saveEd.onclick = async () => {
    const c = getGhConfig();
    const path = document.getElementById("ghEdPath").value;
    const text = document.getElementById("ghEdContent").value;
    const msg = document.getElementById("ghEdCommit").value.trim() || `Update ${path}`;
    saveEd.disabled = true; saveEd.textContent = "Pushing to GitHub...";
    try {
      await putFileToGitHub(c, path, utf8ToBase64(text), msg);
      document.getElementById("ghEditorModal").classList.add("hidden");
      showToast(`✅ Pushed ${path} to GitHub!`);
      loadRepoDir(currentBrowsePath);
    } catch (err) {
      showToast("Push failed: " + err.message);
    } finally {
      saveEd.disabled = false; saveEd.textContent = "🚀 Commit & Push to GitHub";
    }
  };
}


export async function saveConfigToGitHub(configObj, commitMsg = "Update school config via STGames Admin") {
  const c = getGhConfig();
  if (!c.owner || !c.repo || !c.token) {
    throw new Error("GitHub Token not set! Go to 'GitHub Token Upload & ZIP Deploy' tab and save your GitHub Token first.");
  }
  const jsonStr = JSON.stringify(configObj, null, 2);
  await putFileToGitHub(c, "data/school-config.json", utf8ToBase64(jsonStr), commitMsg);
}

export async function uploadAssetToGitHub(file, targetPath, commitMsg) {
  const c = getGhConfig();
  if (!c.owner || !c.repo || !c.token) {
    throw new Error("GitHub Token not set! Save your GitHub Token first.");
  }
  const buf = await file.arrayBuffer();
  const b64 = arrayBufferToBase64(buf);
  await putFileToGitHub(c, targetPath, b64, commitMsg || `Upload ${targetPath}`);
  return `${targetPath}?v=${Date.now()}`;
}
