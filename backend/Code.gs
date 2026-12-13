// =========================================================================
// Google Apps Script Backend — Free Real SMS Server (Traccar) + Sheet Sync
// Deploy -> Manage deployments -> Edit -> New version -> Deploy
// Execute as: Me | Who has access: Anyone
// =========================================================================
const TRACCAR_URL = "https://www.traccar.org/sms/";

function getTraccarToken() {
  return PropertiesService.getScriptProperties().getProperty("TRACCAR_TOKEN") || "";
}

function formatIndianPhone(phone) {
  const raw = String(phone || "").trim();
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (raw.startsWith("+")) return "+" + digits;
  if (digits.length === 10) return "+91" + digits;
  if (digits.length === 11 && digits.startsWith("0")) return "+91" + digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) return "+" + digits;
  return "+" + digits;
}

// Health check endpoint (GET) so Admin Panel can verify live connection
function doGet(e) {
  return jsonOut({
    ok: true,
    service: "Swamy High School SMS Server",
    tokenConfigured: Boolean(getTraccarToken()),
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  try {
    const rawBody = (e && e.postData && e.postData.contents) ? e.postData.contents : "{}";
    const data = JSON.parse(rawBody);
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    // Save Traccar Token securely into Apps Script Properties (never stored in GitHub)
    if (data.action === "saveToken") {
      const tok = String(data.token || "").trim();
      if (!tok) return jsonOut({ success: false, error: "Empty token" });
      PropertiesService.getScriptProperties().setProperty("TRACCAR_TOKEN", tok);
      return jsonOut({ success: true, tokenConfigured: true });
    }

    // Send real SMS via Traccar SMS Gateway
    if (data.action === "sendSMS") {
      const token = String(data.token || "").trim() || getTraccarToken();
      if (!token) {
        return jsonOut({
          success: false,
          error: "Traccar Token missing. Save your Traccar Token in Admin -> Security & SMS."
        });
      }
      const formattedTo = formatIndianPhone(data.phone);
      if (!formattedTo) {
        return jsonOut({ success: false, error: "Invalid phone number" });
      }
      const result = sendTraccarSMS(formattedTo, data.message, token);
      logSMS(ss, formattedTo, data.message, result.ok ? "Sent (200)" : "Failed (" + result.code + ")");
      return jsonOut({
        success: result.ok,
        httpCode: result.code,
        to: formattedTo,
        error: result.ok ? "" : ("Traccar HTTP " + result.code + ": " + result.body)
      });
    }

    // Sync new student row to Google Sheet
    if (data.action === "addStudent") {
      const sheet = ss.getSheetByName("Sheet1") || ss.getSheets()[0];
      sheet.appendRow([data.classId || "", data.className, data.roll, data.name, formatIndianPhone(data.phone)]);
      return jsonOut({ success: true });
    }

    return jsonOut({ success: false, error: "Unknown action: " + data.action });
  } catch (err) {
    return jsonOut({ success: false, error: err.toString() });
  }
}

function sendTraccarSMS(formattedPhone, message, token) {
  const res = UrlFetchApp.fetch(TRACCAR_URL, {
    method: "post",
    contentType: "application/json",
    headers: { Authorization: token },
    payload: JSON.stringify({
      to: formattedPhone,
      message: String(message || "")
    }),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  const body = res.getContentText() || "";
  return { ok: code >= 200 && code < 300, code: code, body: body.slice(0, 180) };
}

function logSMS(ss, phone, message, status) {
  try {
    let logSheet = ss.getSheetByName("SMS_Logs");
    if (!logSheet) {
      logSheet = ss.insertSheet("SMS_Logs");
      logSheet.appendRow(["Timestamp", "Phone", "Message", "Status"]);
    }
    logSheet.appendRow([new Date(), phone, message, status]);
  } catch (e) {}
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
