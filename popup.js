const DATA_TYPE_LABELS = {
  PASSWORD:"🔑 Password",EMAIL:"📧 Email Address",CREDIT_CARD:"💳 Credit Card",
  IC_MYKAD:"🪪 IC / MyKad",PHONE:"📱 Phone Number",PASSWORD_LIKE:"🔐 Possible Password",CLEARED:"🗑 Clipboard Cleared"
};
document.addEventListener("DOMContentLoaded",()=>{loadStats();loadEvents();setupToggle();setupButtons();});
function loadStats(){chrome.storage.local.get(["scm_events"],(d)=>{const e=d.scm_events||[];document.getElementById("stat-detected").textContent=e.filter(x=>x.dataType!=="CLEARED").length;document.getElementById("stat-cleared").textContent=e.filter(x=>x.clipboardCleared).length;document.getElementById("stat-high").textContent=e.filter(x=>x.riskLevel==="HIGH").length;});}
function loadEvents(){chrome.storage.local.get(["scm_events"],(d)=>{const events=(d.scm_events||[]).slice(-20).reverse();const list=document.getElementById("events-list");if(events.length===0){list.innerHTML='<div class="empty-state">No events yet.<br>Paste a password to test.</div>';return;}list.innerHTML=events.map(evt=>`<div class="event-item"><div class="event-dot risk-${evt.riskLevel||'LOW'}"></div><div class="event-info"><div class="event-type">${DATA_TYPE_LABELS[evt.dataType]||evt.dataType}</div><div class="event-url">${getDomain(evt.sourceUrl)}</div></div><div class="event-time">${formatTime(evt.timestamp)}</div></div>`).join("");});}
function setupToggle(){const t=document.getElementById("toggle-enabled");chrome.storage.local.get(["scm_enabled"],(d)=>{t.checked=d.scm_enabled!==false;});t.addEventListener("change",()=>chrome.storage.local.set({scm_enabled:t.checked}));}
function setupButtons(){document.getElementById("btn-clear-all").addEventListener("click",()=>chrome.storage.local.set({scm_events:[]},()=>{loadStats();loadEvents();}));document.getElementById("btn-view-db").addEventListener("click",()=>chrome.tabs.create({url:"https://console.firebase.google.com"}));}
function getDomain(url){try{return new URL(url).hostname;}catch{return url||"unknown";}}
function formatTime(ts){if(!ts)return"";return new Date(ts).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});}
