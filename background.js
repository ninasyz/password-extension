// ============================================================
//  background.js — Plain JavaScript, NO imports whatsoever
//  Uses Firebase REST API instead of SDK (works in MV3)
//  Must be loaded AFTER firebase-config.js via manifest
// ============================================================

// ── Load firebase-config variables ───────────────────────────
// We use self.importScripts since manifest has NO "type":"module"
try {
  importScripts("firebase-config.js");
} catch (e) {
  console.error("[SCM] Could not load firebase-config.js:", e);
}

// ── Anonymous auth token (cached) ────────────────────────────
var _idToken = null;
var _uid     = null;

async function getAuthToken() {
  if (_idToken) return _idToken;
  try {
    const res  = await fetch(AUTH_URL, {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ returnSecureToken: true })
    });
    const data = await res.json();
    if (data.idToken) {
      _idToken = data.idToken;
      _uid     = data.localId;
      return _idToken;
    }
  } catch (e) {
    console.warn("[SCM] Auth failed:", e);
  }
  return null;
}

// ── Sensitive data patterns ───────────────────────────────────
var PATTERNS = [
  {
    type: "PASSWORD",
    regex: /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,}$/,
    risk: "HIGH",
    reason: "Looks like a strong password (mixed case + symbols + numbers)"
  },
  {
    type: "EMAIL",
    regex: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    risk: "MEDIUM",
    reason: "Email address detected"
  },
  {
    type: "CREDIT_CARD",
    regex: /^(\d{4}[\s\-]){3}\d{4}$|^\d{16}$/,
    risk: "HIGH",
    reason: "Credit card number pattern detected"
  },
  {
    type: "IC_MYKAD",
    regex: /^\d{6}-\d{2}-\d{4}$/,
    risk: "HIGH",
    reason: "Malaysian IC (MyKad) number detected"
  },
  {
    type: "PHONE",
    regex: /^(\+?60|0)[1-9][0-9]{7,9}$/,
    risk: "MEDIUM",
    reason: "Malaysian phone number detected"
  },
  {
    type: "PASSWORD_LIKE",
    regex: /^\S{8,30}$/,
    risk: "LOW",
    reason: "Short text with no spaces — may be a password"
  }
];

var SENSITIVE_KEYWORDS = ["password","passwd","pwd","secret","token","apikey","credential","private"];

// ── Detection function ────────────────────────────────────────
function detectSensitiveData(text, fieldType) {
  if (!text || text.trim().length === 0) return { isSensitive: false };

  var trimmed = text.trim();

  // Copied from a password input field
  if (fieldType === "password") {
    return { isSensitive: true, dataType: "PASSWORD", riskLevel: "HIGH", reason: "Copied directly from a password input field" };
  }

  // Regex patterns
  for (var i = 0; i < PATTERNS.length; i++) {
    var p = PATTERNS[i];
    if (p.regex.test(trimmed)) {
      return { isSensitive: true, dataType: p.type, riskLevel: p.risk, reason: p.reason };
    }
  }

  // Keyword check
  var lower = trimmed.toLowerCase();
  for (var k = 0; k < SENSITIVE_KEYWORDS.length; k++) {
    if (lower.includes(SENSITIVE_KEYWORDS[k])) {
      return { isSensitive: true, dataType: "PASSWORD_LIKE", riskLevel: "MEDIUM", reason: "Contains sensitive keyword: " + SENSITIVE_KEYWORDS[k] };
    }
  }

  return { isSensitive: false };
}

// ── Message listener ──────────────────────────────────────────
chrome.runtime.onMessage.addListener(function(msg, sender, sendResponse) {

  if (msg.type === "CLIPBOARD_PASTE") {
    var result = detectSensitiveData(msg.text, msg.sourceFieldType);

    if (!result.isSensitive) {
      sendResponse({ isSensitive: false });
      return true;
    }

    // Reply immediately so banner shows fast
    sendResponse({
      isSensitive: true,
      dataType:    result.dataType,
      riskLevel:   result.riskLevel,
      reason:      result.reason
    });

    // Log to storage + Firebase in background
    var eventData = {
      dataType:         result.dataType,
      riskLevel:        result.riskLevel,
      reason:           result.reason,
      sourceUrl:        msg.url || "",
      clipboardCleared: false,
      userAlerted:      true,
      timestamp:        Date.now()
    };

    saveToStorage(eventData);
    logToFirebase(eventData, msg.text);

    return true;
  }

  if (msg.type === "CLIPBOARD_CLEARED") {
    saveToStorage({
      dataType: "CLEARED", riskLevel: "LOW",
      reason: "Auto-cleared after 30 seconds",
      sourceUrl: msg.url || "", clipboardCleared: true,
      userAlerted: false, timestamp: Date.now()
    });
    return true;
  }
});

// ── Save to chrome.storage (popup dashboard) ──────────────────
function saveToStorage(eventData) {
  chrome.storage.local.get(["scm_events"], function(data) {
    var events = data.scm_events || [];
    events.push(eventData);
    if (events.length > 100) events.shift();
    chrome.storage.local.set({ scm_events: events });
  });
}

// ── Log to Firebase via REST API ──────────────────────────────
async function logToFirebase(eventData, originalText) {
  try {
    var token = await getAuthToken();
    if (!token) {
      console.warn("[SCM] No auth token, skipping Firebase log");
      return;
    }

    var hash = await hashText(originalText);
    var uid  = _uid || "anonymous";

    // Firestore REST API document format
    var doc = {
      fields: {
        uid:              { stringValue: uid },
        dataType:         { stringValue: eventData.dataType },
        riskLevel:        { stringValue: eventData.riskLevel },
        reason:           { stringValue: eventData.reason },
        sourceUrl:        { stringValue: eventData.sourceUrl },
        dataHash:         { stringValue: hash },
        clipboardCleared: { booleanValue: eventData.clipboardCleared },
        userAlerted:      { booleanValue: eventData.userAlerted },
        timestamp:        { integerValue: String(eventData.timestamp) }
      }
    };

    var url = FIRESTORE_URL + "/users/" + uid + "/clipboard_events";

    var res = await fetch(url + "?documentId=" + Date.now(), {
      method:  "POST",
      headers: {
        "Content-Type":  "application/json",
        "Authorization": "Bearer " + token
      },
      body: JSON.stringify(doc)
    });

    if (res.ok) {
      console.log("[SCM] Logged to Firestore ✓");
    } else {
      var err = await res.json();
      console.warn("[SCM] Firestore error:", err.error?.message);
    }

  } catch (e) {
    console.warn("[SCM] Firebase log failed:", e);
  }
}

// ── SHA-256 hash ──────────────────────────────────────────────
async function hashText(text) {
  try {
    var encoder = new TextEncoder();
    var data    = encoder.encode(text);
    var hash    = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hash))
      .map(function(b) { return b.toString(16).padStart(2, "0"); })
      .join("");
  } catch (e) {
    return "";
  }
}
