// =========================================================================
// UNIFIED NO-EMAIL AUTHENTICATION SERVICE (Multi-Device Firebase Connected)
// Mode A (Blaze Production): Calls Firebase Cloud Functions (/auth/login)
//   to mint server-enforced Custom Auth Tokens.
// Mode B (Free Spark Plan — Active Immediately): Syncs SHA-256 credential
//   hashes in Firebase RTDB (`portalAccounts/`) so Admin password resets
//   and new teacher/student accounts work live across every phone!
// =========================================================================
import {
  cloudGet, cloudSet, toList, normalizeStudent, loadSchoolConfig,
  getAuthBackendUrl, setFirebaseIdToken, logActivity
} from "./cloud.js";
import { FIREBASE_CONFIG } from "./cloud-config.js";
import { sha256 } from "./security.js";

const SESSION_KEY = "swamy_portal_session_v10";
const LOCAL_CRED_CACHE = "swamy_cred_cache_v10";

async function exchangeCustomToken(customToken) {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${encodeURIComponent(FIREBASE_CONFIG.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: customToken, returnSecureToken: true })
    }
  );
  const data = await res.json();
  if (!res.ok || !data.idToken) {
    throw new Error(data.error?.message || "Failed to establish Firebase Auth session.");
  }
  setFirebaseIdToken(data.idToken);
  return data;
}

async function defaultCredObject() {
  return {
    adminUser: "satish",
    adminPassHash: await sha256("stgames143"),
    defaultTeacherPassHash: await sha256("teacher143"),
    defaultStudentPassHash: await sha256("webcap"),
    defaultParentPassHash: await sha256("webcap"),
    teacherPasses: {},
    studentPasses: {},
    parentPasses: {}
  };
}

// Reads credentials from Firebase RTDB `portalAccounts` first (falls back to local cache if offline)
async function getCloudCredStore() {
  const def = await defaultCredObject();
  let cloudAcc = null;
  try { cloudAcc = await cloudGet("portalAccounts"); } catch {}
  if (cloudAcc && typeof cloudAcc === "object") {
    const merged = {
      ...def,
      ...cloudAcc,
      teacherPasses: { ...(cloudAcc.teacherPasses || {}) },
      studentPasses: { ...(cloudAcc.studentPasses || {}) },
      parentPasses: { ...(cloudAcc.parentPasses || {}) }
    };
    localStorage.setItem(LOCAL_CRED_CACHE, JSON.stringify(merged));
    return merged;
  }

  let cached = null;
  try { cached = JSON.parse(localStorage.getItem(LOCAL_CRED_CACHE) || "null"); } catch {}
  if (cached) return { ...def, ...cached };

  // First-time init in Firebase RTDB (non-destructive)
  try { await cloudSet("portalAccounts", def); } catch {}
  localStorage.setItem(LOCAL_CRED_CACHE, JSON.stringify(def));
  return def;
}

async function saveCloudCredStore(store) {
  localStorage.setItem(LOCAL_CRED_CACHE, JSON.stringify(store));
  await cloudSet("portalAccounts", store);
}

// Non-destructive initial seed ONLY if Firebase nodes are completely empty
export async function ensureInitialDemoDataIfEmpty() {
  const [stRaw, tRaw, clsRaw] = await Promise.all([
    cloudGet("students"),
    cloudGet("teachers"),
    cloudGet("classes")
  ]);

  if (!clsRaw) {
    try {
      await cloudSet("classes", {
        "10": { name: "10", section: "A", label: "Class 10" },
        "9": { name: "9", section: "A", label: "Class 9" },
        "8": { name: "8", section: "A", label: "Class 8" }
      });
    } catch {}
  }

  if (!tRaw) {
    try {
      await cloudSet("teachers", {
        t_satish: {
          id: "t_satish",
          name: "satish",
          phone: "9281267188",
          assignedClasses: ["10", "9", "8"],
          assignedSubjects: ["Maths", "Science", "English"],
          active: true,
          createdAt: new Date().toISOString().slice(0, 10)
        },
        t_ravi: {
          id: "t_ravi",
          name: "Ravi Kumar",
          phone: "9876543210",
          assignedClasses: ["10", "9"],
          assignedSubjects: ["Telugu", "Social"],
          active: true,
          createdAt: new Date().toISOString().slice(0, 10)
        }
      });
    } catch {}
  }

  if (!stRaw) {
    try {
      await cloudSet("students", {
        "10_1": {
          classId: "CLS10-01",
          className: "10",
          roll: "1",
          name: "Student A",
          parentName: "Ramesh",
          phone: "919281267188",
          photo: "",
          remarks: "Consistent performer"
        },
        "10_2": {
          classId: "CLS10-02",
          className: "10",
          roll: "2",
          name: "Student B",
          parentName: "Suresh",
          phone: "919876543211",
          photo: "",
          remarks: ""
        }
      });

      await cloudSet("parents", {
        p_10_1: {
          id: "p_10_1",
          name: "Ramesh",
          phone: "919281267188",
          linkedStudentKey: "10_1",
          linkedClassId: "CLS10-01",
          linkedStudentName: "Student A",
          active: true
        }
      });

      await cloudSet("examTables/10_FA1", {
        className: "10",
        examId: "FA1",
        examName: "FA1",
        published: true,
        updatedAt: new Date().toISOString(),
        subjects: [
          { id: "sub_telugu", name: "Telugu", maxMarks: 100 },
          { id: "sub_english", name: "English", maxMarks: 100 },
          { id: "sub_maths", name: "Maths", maxMarks: 100 },
          { id: "sub_science", name: "Science", maxMarks: 100 },
          { id: "sub_social", name: "Social", maxMarks: 100 }
        ],
        scores: {
          "10_1": { sub_telugu: 85, sub_english: 90, sub_maths: 95, sub_science: 80, sub_social: 88 },
          "10_2": { sub_telugu: 75, sub_english: 82, sub_maths: 78, sub_science: 90, sub_social: 80 }
        }
      });
    } catch {}
  }
}

export function getSession() {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null"); }
  catch { return null; }
}

export function saveSession(sess) {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(sess));
}

export function logoutSession(redirectTo = "index.html") {
  sessionStorage.removeItem(SESSION_KEY);
  setFirebaseIdToken("");
  window.location.href = redirectTo;
}

export function requireRole(expectedRole) {
  const s = getSession();
  if (!s || s.role !== expectedRole) {
    window.location.href = expectedRole === "admin" ? "admin.html" : "index.html";
    return null;
  }
  return s;
}

async function tryBackendLogin(payload) {
  const cfg = await loadSchoolConfig();
  const url = getAuthBackendUrl(cfg);
  if (!url) return null;
  const res = await fetch(`${url}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Authentication failed.");
  if (data.customToken) await exchangeCustomToken(data.customToken);
  return { ...data.session, serverEnforced: true };
}

export async function loginAdmin(username, password) {
  const u = String(username || "").trim();
  const p = String(password || "");
  const serverRes = await tryBackendLogin({ role: "admin", username: u, password: p });
  if (serverRes) {
    saveSession(serverRes);
    await logActivity(u, "admin", "Admin logged in (server-enforced)");
    return serverRes;
  }

  const creds = await getCloudCredStore();
  const hash = await sha256(p);
  if (u.toLowerCase() !== String(creds.adminUser || "satish").toLowerCase() || hash !== creds.adminPassHash) {
    throw new Error("Invalid admin username or password.");
  }
  const sess = { role: "admin", username: creds.adminUser, serverEnforced: false, at: Date.now() };
  saveSession(sess);
  await ensureInitialDemoDataIfEmpty();
  await logActivity(creds.adminUser, "admin", "Admin logged in");
  return sess;
}

export async function loginTeacher(teacherName, password) {
  const name = String(teacherName || "").trim();
  const p = String(password || "");
  const serverRes = await tryBackendLogin({ role: "teacher", teacherName: name, password: p });
  if (serverRes) {
    saveSession(serverRes);
    await logActivity(serverRes.name, "teacher", "Teacher logged in (server-enforced)");
    return serverRes;
  }

  await ensureInitialDemoDataIfEmpty();
  const teachers = toList(await cloudGet("teachers"));
  const found = teachers.find(t => String(t.name || "").trim().toLowerCase() === name.toLowerCase());
  if (!found) throw new Error("Teacher account not found. Ask Admin to add your name.");
  if (found.active === false) throw new Error("This teacher account is disabled. Contact Admin.");

  const creds = await getCloudCredStore();
  const hash = await sha256(p);
  const expectedHash = (creds.teacherPasses && creds.teacherPasses[found._key]) || creds.defaultTeacherPassHash;
  if (hash !== expectedHash) throw new Error("Invalid teacher password.");

  const sess = {
    role: "teacher",
    teacherId: found._key,
    name: found.name,
    assignedClasses: found.assignedClasses || [],
    assignedSubjects: found.assignedSubjects || [],
    serverEnforced: false,
    at: Date.now()
  };
  saveSession(sess);
  await logActivity(found.name, "teacher", "Teacher logged in");
  return sess;
}

export async function loginStudent(classIdInput, password) {
  const cid = String(classIdInput || "").trim();
  const p = String(password || "");
  const serverRes = await tryBackendLogin({ role: "student", classId: cid, password: p });
  if (serverRes) {
    saveSession(serverRes);
    return serverRes;
  }

  await ensureInitialDemoDataIfEmpty();
  const students = toList(await cloudGet("students")).map(normalizeStudent);
  const found = students.find(
    s =>
      String(s.classId || "").trim().toLowerCase() === cid.toLowerCase() ||
      `${s.className}-${s.roll}`.toLowerCase() === cid.toLowerCase() ||
      `${s.className}_${s.roll}`.toLowerCase() === cid.toLowerCase()
  );
  if (!found) throw new Error("Student Class ID not found. Check your unique Class ID.");

  const creds = await getCloudCredStore();
  const hash = await sha256(p);
  const expectedHash = (creds.studentPasses && creds.studentPasses[found._key]) || creds.defaultStudentPassHash;
  if (hash !== expectedHash) throw new Error("Invalid student password.");

  const sess = {
    role: "student",
    studentKey: found._key,
    classId: found.classId,
    className: found.className,
    roll: found.roll,
    name: found.name,
    serverEnforced: false,
    at: Date.now()
  };
  saveSession(sess);
  return sess;
}

export async function loginParent(childClassId, phoneOrId, password) {
  const cid = String(childClassId || "").trim();
  const contact = String(phoneOrId || "").trim();
  const p = String(password || "");
  const serverRes = await tryBackendLogin({ role: "parent", classId: cid, contact, password: p });
  if (serverRes) {
    saveSession(serverRes);
    return serverRes;
  }

  await ensureInitialDemoDataIfEmpty();
  const [studentsRaw, parentsRaw] = await Promise.all([cloudGet("students"), cloudGet("parents")]);
  const students = toList(studentsRaw).map(normalizeStudent);
  const parents = toList(parentsRaw);

  const student = students.find(
    s =>
      String(s.classId || "").trim().toLowerCase() === cid.toLowerCase() ||
      `${s.className}-${s.roll}`.toLowerCase() === cid.toLowerCase()
  );
  if (!student) throw new Error("Child Class ID not found.");

  const digits = contact.replace(/\D/g, "");
  const linkedParent = parents.find(
    pr =>
      pr.active !== false &&
      (pr.linkedStudentKey === student._key || String(pr.linkedClassId || "").toLowerCase() === student.classId.toLowerCase()) &&
      (String(pr.id || "").toLowerCase() === contact.toLowerCase() ||
        (digits.length >= 4 && String(pr.phone || "").replace(/\D/g, "").endsWith(digits)))
  );

  const studentPhoneDigits = String(student.phone || "").replace(/\D/g, "");
  const fallbackMatch = digits.length >= 4 && studentPhoneDigits.endsWith(digits);

  if (!linkedParent && !fallbackMatch) {
    throw new Error("Parent mobile/ID does not match this student's linked record.");
  }

  const creds = await getCloudCredStore();
  const hash = await sha256(p);
  const pKey = linkedParent ? linkedParent._key : student._key;
  const expectedHash = (creds.parentPasses && creds.parentPasses[pKey]) || creds.defaultParentPassHash;
  if (hash !== expectedHash) throw new Error("Invalid parent password.");

  const sess = {
    role: "parent",
    parentId: linkedParent ? linkedParent._key : "p_" + student._key,
    parentName: linkedParent?.name || student.parentName || "Parent",
    linkedStudentKey: student._key,
    classId: student.classId,
    className: student.className,
    roll: student.roll,
    childName: student.name,
    serverEnforced: false,
    at: Date.now()
  };
  saveSession(sess);
  return sess;
}

export async function changeOwnPassword({ role, id, currentPassword, newPassword, newUsername }) {
  if (!newPassword || newPassword.length < 4) {
    throw new Error("New password must be at least 4 characters.");
  }
  const cfg = await loadSchoolConfig();
  const url = getAuthBackendUrl(cfg);
  if (url) {
    const res = await fetch(`${url}/auth/change-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionStorage.getItem("st_fb_id_token") || ""}`
      },
      body: JSON.stringify({ role, id, currentPassword, newPassword, newUsername })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Password update failed.");
    return true;
  }

  const creds = await getCloudCredStore();
  const curHash = await sha256(currentPassword);
  const newHash = await sha256(newPassword);

  if (role === "admin") {
    if (curHash !== creds.adminPassHash) throw new Error("Current admin password is incorrect.");
    if (newUsername) creds.adminUser = newUsername.trim();
    creds.adminPassHash = newHash;
  } else if (role === "teacher") {
    const expected = creds.teacherPasses[id] || creds.defaultTeacherPassHash;
    if (curHash !== expected) throw new Error("Current password is incorrect.");
    creds.teacherPasses[id] = newHash;
  } else if (role === "student") {
    const expected = creds.studentPasses[id] || creds.defaultStudentPassHash;
    if (curHash !== expected) throw new Error("Current password is incorrect.");
    creds.studentPasses[id] = newHash;
  }
  await saveCloudCredStore(creds);
  return true;
}

export async function setAccountPassword({ targetRole, targetId, newPassword }) {
  if (!newPassword || newPassword.length < 4) {
    throw new Error("Password must be at least 4 characters.");
  }
  const cfg = await loadSchoolConfig();
  const url = getAuthBackendUrl(cfg);
  if (url) {
    const res = await fetch(`${url}/admin/set-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionStorage.getItem("st_fb_id_token") || ""}`
      },
      body: JSON.stringify({ targetRole, targetId, newPassword })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Failed to update password.");
    return true;
  }

  const creds = await getCloudCredStore();
  const hash = await sha256(newPassword);
  if (targetRole === "teacher") creds.teacherPasses[targetId] = hash;
  else if (targetRole === "student") creds.studentPasses[targetId] = hash;
  else if (targetRole === "parent") creds.parentPasses[targetId] = hash;
  await saveCloudCredStore(creds);
  return true;
}

export async function getAdminUsernamePreview() {
  const creds = await getCloudCredStore();
  return creds.adminUser || "satish";
}
