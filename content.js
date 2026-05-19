// ============================================================
//  content.js — injected into every webpage
//  Fixed: added try/catch around sendMessage to prevent
//  "Cannot read properties of undefined" error
// ============================================================

const CLEAR_DELAY_SECONDS = 30;

let countdownInterval  = null;
let lastCopiedFieldType = null;

// ── Track field type on copy ──────────────────────────────────
document.addEventListener("copy", () => {
  const active = document.activeElement;
  lastCopiedFieldType = active?.type || null;
});

// ── Listen for paste events ───────────────────────────────────
document.addEventListener("paste", async (e) => {
  try {
    let text = e.clipboardData?.getData("text") || "";

    // Try Clipboard API if available
    if (!text && navigator.clipboard?.readText) {
      try { text = await navigator.clipboard.readText(); } catch {}
    }

    if (!text || text.trim().length === 0) return;

    // ── Safely send to background ─────────────────────────────
    // Wrapped in try/catch to fix the "sendMessage" undefined error
    try {
      chrome.runtime.sendMessage(
        {
          type:            "CLIPBOARD_PASTE",
          text:            text,
          sourceFieldType: lastCopiedFieldType,
          url:             window.location.href
        },
        (response) => {
          // Check for extension context error
          if (chrome.runtime.lastError) {
            console.warn("[SecureClipboard]", chrome.runtime.lastError.message);
            return;
          }
          if (response?.isSensitive) {
            showBanner(response);
            startAutoClear();
          }
        }
      );
    } catch (msgErr) {
      console.warn("[SecureClipboard] Could not send message:", msgErr.message);
    }

  } catch (err) {
    console.warn("[SecureClipboard] Paste detection error:", err.message);
  }
});

// ── Banner UI ─────────────────────────────────────────────────
function showBanner(data) {
  removeBanner();

  const { dataType, riskLevel, reason } = data;

  const riskColors = {
    HIGH:   { bg: "#FF003C", accent: "#FF6B8A" },
    MEDIUM: { bg: "#FF8C00", accent: "#FFB347" },
    LOW:    { bg: "#CC9900", accent: "#FFD700" }
  };

  const dataTypeLabels = {
    PASSWORD:      "🔑 PASSWORD",
    EMAIL:         "📧 EMAIL ADDRESS",
    CREDIT_CARD:   "💳 CREDIT CARD NUMBER",
    IC_MYKAD:      "🪪 IC / MyKad Number",
    PHONE:         "📱 PHONE NUMBER",
    PASSWORD_LIKE: "🔐 POSSIBLE PASSWORD"
  };

  const riskLabelMap = {
    HIGH:   "🔴 HIGH RISK",
    MEDIUM: "🟠 MEDIUM RISK",
    LOW:    "🟡 LOW RISK"
  };

  const color     = riskColors[riskLevel]      || riskColors.MEDIUM;
  const typeLabel = dataTypeLabels[dataType]   || dataType;
  const riskLabel = riskLabelMap[riskLevel]    || riskLevel;

  // Inject styles
  const style = document.createElement("style");
  style.id = "scm-style";
  style.textContent = `
    #scm-banner {
      position: fixed; bottom: 24px; right: 24px;
      z-index: 2147483647; width: 360px;
      font-family: 'Segoe UI', system-ui, sans-serif;
      animation: scm-slidein 0.35s cubic-bezier(0.34,1.56,0.64,1) both;
    }
    @keyframes scm-slidein {
      from { transform: translateX(420px); opacity: 0; }
      to   { transform: translateX(0);     opacity: 1; }
    }
    @keyframes scm-slideout {
      from { transform: translateX(0);     opacity: 1; }
      to   { transform: translateX(420px); opacity: 0; }
    }
    #scm-inner {
      background: #0D0D0D;
      border: 1.5px solid ${color.bg};
      border-radius: 12px; overflow: hidden;
      box-shadow: 0 0 28px ${color.bg}55, 0 8px 32px rgba(0,0,0,0.7);
    }
    #scm-header {
      background: ${color.bg};
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 14px;
    }
    #scm-title { color:#fff; font-weight:700; font-size:13px; letter-spacing:0.5px; }
    #scm-close {
      background:none; border:none; color:#fff; cursor:pointer;
      font-size:16px; padding:0 2px; opacity:0.8; line-height:1;
    }
    #scm-close:hover { opacity:1; }
    #scm-body { padding: 12px 14px 8px; }
    .scm-row { display:flex; align-items:flex-start; gap:8px; margin-bottom:7px; }
    .scm-label { color:#888; font-size:11px; min-width:52px; padding-top:1px; }
    .scm-value { color:#fff; font-size:12px; font-weight:600; }
    .scm-reason { color:#ccc; font-weight:400; font-size:11px; }
    #scm-countdown-row { margin-top:10px; }
    #scm-countdown-text { color:${color.accent}; font-size:12px; display:block; margin-bottom:6px; }
    #scm-countdown-text strong { font-size:16px; color:#fff; }
    #scm-progress-bar { background:#222; border-radius:4px; height:5px; overflow:hidden; }
    #scm-progress-fill {
      height:100%; width:100%; background:${color.bg};
      border-radius:4px; transition: width 1s linear;
    }
    #scm-footer { display:flex; gap:8px; padding:10px 14px 12px; }
    #scm-dismiss, #scm-clear-now {
      flex:1; padding:8px; border-radius:7px; border:none;
      cursor:pointer; font-size:12px; font-weight:600; transition:opacity 0.2s;
    }
    #scm-dismiss { background:#222; color:#aaa; border:1px solid #333; }
    #scm-dismiss:hover { background:#2a2a2a; color:#fff; }
    #scm-clear-now { background:${color.bg}; color:#fff; }
    #scm-clear-now:hover { opacity:0.85; }
  `;

  // Build banner
  const banner = document.createElement("div");
  banner.id = "scm-banner";
  banner.innerHTML = `
    <div id="scm-inner">
      <div id="scm-header">
        <span id="scm-title">⚠ SENSITIVE DATA DETECTED</span>
        <button id="scm-close">✕</button>
      </div>
      <div id="scm-body">
        <div class="scm-row">
          <span class="scm-label">Type</span>
          <span class="scm-value">${typeLabel}</span>
        </div>
        <div class="scm-row">
          <span class="scm-label">Risk</span>
          <span class="scm-value">${riskLabel}</span>
        </div>
        <div class="scm-row">
          <span class="scm-label">Reason</span>
          <span class="scm-value scm-reason">${reason}</span>
        </div>
        <div id="scm-countdown-row">
          <span id="scm-countdown-text">
            🗑 Clipboard clears in <strong id="scm-timer">${CLEAR_DELAY_SECONDS}</strong>s
          </span>
          <div id="scm-progress-bar">
            <div id="scm-progress-fill"></div>
          </div>
        </div>
      </div>
      <div id="scm-footer">
        <button id="scm-dismiss">Dismiss</button>
        <button id="scm-clear-now">Clear Now</button>
      </div>
    </div>
  `;

  document.head.appendChild(style);
  document.body.appendChild(banner);

  document.getElementById("scm-close").addEventListener("click",     removeBanner);
  document.getElementById("scm-dismiss").addEventListener("click",   removeBanner);
  document.getElementById("scm-clear-now").addEventListener("click", () => {
    clearClipboardNow();
    removeBanner();
  });
}

// ── Auto-clear countdown ──────────────────────────────────────
function startAutoClear() {
  let remaining = CLEAR_DELAY_SECONDS;

  countdownInterval = setInterval(() => {
    remaining--;

    const timerEl = document.getElementById("scm-timer");
    const fillEl  = document.getElementById("scm-progress-fill");
    if (timerEl) timerEl.textContent = remaining;
    if (fillEl)  fillEl.style.width  = `${(remaining / CLEAR_DELAY_SECONDS) * 100}%`;

    if (remaining <= 0) {
      clearInterval(countdownInterval);
      countdownInterval = null;
      clearClipboardNow();
      removeBanner();

      try {
        chrome.runtime.sendMessage({
          type: "CLIPBOARD_CLEARED",
          url:  window.location.href
        });
      } catch {}
    }
  }, 1000);
}

// ── Clear clipboard ───────────────────────────────────────────
function clearClipboardNow() {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText("").catch(() => fallbackClear());
  } else {
    fallbackClear();
  }
}

function fallbackClear() {
  try {
    const el = document.createElement("textarea");
    el.value = " ";
    el.style.position = "fixed";
    el.style.opacity  = "0";
    document.body.appendChild(el);
    el.focus(); el.select();
    document.execCommand("copy");
    document.body.removeChild(el);
  } catch {}
}

// ── Remove banner ─────────────────────────────────────────────
function removeBanner() {
  if (countdownInterval) {
    clearInterval(countdownInterval);
    countdownInterval = null;
  }
  const banner = document.getElementById("scm-banner");
  const style  = document.getElementById("scm-style");
  if (banner) {
    banner.style.animation = "scm-slideout 0.3s ease forwards";
    setTimeout(() => { banner?.remove(); style?.remove(); }, 320);
  }
}
