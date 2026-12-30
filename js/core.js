// ════════════════════════════════════════════
//  WEALTH PLANNER — core: connection, API, loading, formatting, modals, toast
// ════════════════════════════════════════════
// Shown in Settings so you can tell whether the phone has the latest update.
// Bump with every release: the date of the newest CHANGELOG.md heading (add .2, .3 for more the same day).
var APP_VERSION = '2026.12.30.3';
// Storage keys start with "wealth": Money Tracker lives on the same github.io address and shares localStorage.
// The URL is kept in plain text (it is useless without the token). The token is only in memory while the app is
// unlocked; at rest it is in the encrypted vault (js/lock.js). Starting, locking and unlocking: js/lockscreen.js.
var SCRIPT_URL = '';
var API_TOKEN  = '';
try { SCRIPT_URL = localStorage.getItem('wealthScriptUrl') || ''; } catch(e) {}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', function(){ navigator.serviceWorker.register('sw.js').catch(function(){}); });
}

function show(id) { document.getElementById(id).style.display='flex'; }
function hide(id) { document.getElementById(id).style.display='none'; }

function saveScriptUrlOnly(url) {
  try { localStorage.setItem('wealthScriptUrl', url); } catch(e) {}
  SCRIPT_URL = url;
}
// Setup screen: URL + token, then a PIN is set (js/lockscreen.js) before anything is saved for the token.
function saveScriptUrl() {
  var url = document.getElementById('script-url-input').value.trim();
  if (url.indexOf('http') !== 0) { toast('Please enter a valid URL', 0, true); return; }
  var tok = document.getElementById('script-token-input').value.trim();
  if (!tok) { toast('Paste the access token from setupToken()', 0, true); return; }
  document.getElementById('script-token-input').value = '';
  saveScriptUrlOnly(url);
  pinStartSetup(tok);
}
// Settings: a new URL, and a new token if one is typed (empty = keep the saved one). The token is re-encrypted.
function updateScriptUrl() {
  var url = document.getElementById('settings-url').value.trim();
  if (url.indexOf('http') !== 0) { toast('Please enter a valid URL'); return; }
  var tokEl = document.getElementById('settings-token'), tok = tokEl.value.trim();
  tokEl.value = '';
  saveScriptUrlOnly(url);
  (tok ? lockStoreToken(localStorage, lockKey, tok).then(function(){ API_TOKEN = tok; }) : Promise.resolve()).then(function() {
    toast('Connection saved');
    closeModal('settings-modal');
    loadAll();
  }).catch(function(){ toast('Could not save the token'); });
}
function saveBirthDate() {
  var v = document.getElementById('settings-birth').value;
  api({ action: 'setBirthDate', birthDate: v }).then(function(res) {
    if (!res.ok) { apiError(res); return; }
    portfolioMeta.birthDate = res.birthDate || '';
    toast(res.birthDate ? 'Birth date saved' : 'Birth date removed');
  }).catch(function(){ toast('Needs a connection'); });
}
function openSettings() {
  document.getElementById('settings-url').value = SCRIPT_URL;
  document.getElementById('settings-token').value = '';     // never put the token back into the page
  document.getElementById('settings-birth').value = portfolioMeta.birthDate || '';
  renderBackupStatus();
  renderBioSetting();
  document.getElementById('app-version').textContent = 'Version ' + APP_VERSION;
  openModal('settings-modal');
}

// ════════════════════════════════════════════
//  API
// ════════════════════════════════════════════
// Requests only go out while unlocked. An answer that arrives after the app was locked (lockEpoch changed) is
// dropped: the promise never settles, so nothing is rendered and no toast shows on the lock screen.
function lockedPromise() { return new Promise(function(){}); }
function rawApi(payload, retries, keep) {
  if (retries === undefined) retries = 2;
  if (!appOpen) return lockedPromise();
  var epoch = lockEpoch;
  return fetch(SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify(Object.assign({}, payload, { token: API_TOKEN }))
  }).then(function(r){ return r.json(); }).catch(function(err) {
    if (epoch !== lockEpoch && !keep) return lockedPromise();
    if (retries <= 0 || epoch !== lockEpoch) throw err;
    return new Promise(function(res){ setTimeout(res, 800 * (3 - retries)); })
      .then(function(){ return epoch !== lockEpoch ? (keep ? Promise.reject(err) : lockedPromise()) : rawApi(payload, retries - 1); });
  }).then(function(res) {
    return epoch !== lockEpoch ? lockedPromise() : res;
  }, function(err) {
    if (keep) { var r = enqueue(payload); return epoch !== lockEpoch ? lockedPromise() : r; }   // offline: send later
    if (epoch !== lockEpoch) return lockedPromise();
    throw err;
  });
}

function api(payload, retries) {
  // A new entry that can't be sent (no connection) is kept on this device and sent later (flushQueue).
  var queueable = QUEUEABLE[payload.action] && payload.id;
  if (queueable && appOpen && navigator.onLine === false) return Promise.resolve(enqueue(payload));
  return rawApi(payload, retries, queueable).then(function(res) {
    if (res && res.auth) toast(res.error === 'unauthorized' ? 'Access token is wrong or missing — check Settings' : res.error);
    else if (res && res.ok === false && /Unknown action/.test(res.error || '')) toast('The backend is older than the app — deploy the latest version');
    return res;
  });
}

// ════════════════════════════════════════════
//  OFFLINE QUEUE — a buy, sale, dividend, trade or fund switch saved without a connection is kept on this
//  device (encrypted with the PIN's key: js/lock.js lockSaveQueue) and sent, in order, when the connection is
//  back. Each carries its own id, and the backend skips an id it already has, so a resend never makes a second row.
// ════════════════════════════════════════════
var QUEUEABLE = { addHoldingTxn: 1, addTrade: 1, addSwitch: 1 };
var OFFLINE_SAVED = 'Saved on this device — will be sent when you are online';
var queueMem = [];                  // while unlocked (cleared on lock; it stays encrypted on the device)
var lockedQueue = [];               // entries whose send failed just as the app locked: added at the next unlock
var queueWrites = Promise.resolve(), flushing = null;
function setQueue(q) {
  queueMem = q;
  var key = lockKey;
  if (key) queueWrites = queueWrites.then(function(){ return lockSaveQueue(localStorage, key, q.slice()); }).catch(function(){});
  updateSyncNote();
}
function enqueue(payload) {
  var item = JSON.parse(JSON.stringify(payload));
  item._label = queuedLabel(item);  // named now: after an unlock the holdings aren't loaded yet when it is sent
  if (!appOpen) { lockedQueue.push(item); return { ok: true, queued: true, id: item.id }; }
  if (!queueMem.some(function(x){ return x.action === item.action && x.id === item.id; })) setQueue(queueMem.concat([item]));
  return { ok: true, queued: true, id: item.id, holdingId: item.holdingId || '' };
}
// What an entry is, for messages
function queuedLabel(item) {
  if (item.action === 'addTrade') return 'trade ' + (item.symbol || '');
  if (item.action === 'addSwitch') return 'fund switch';
  var h = item.holdingId ? holdingById(item.holdingId) : null, name = h ? h.name : ((item.holding || {}).name || 'holding');
  return item.type + ' of ' + name + (item.date ? ' (' + item.date + ')' : '');
}
// Send what is waiting, oldest first. Stops at the first entry that can't be sent yet (still offline, server busy,
// token wrong): it and the rest wait for the next try. One the server refuses (e.g. selling more than you hold)
// is taken out and named in a message, so it can be entered again.
function flushQueue() {
  if (flushing) return flushing;
  if (!queueMem.length || !appOpen) return Promise.resolve(0);
  var epoch = lockEpoch, sent = 0, refused = [];
  flushing = queueMem.slice().reduce(function(chain, item) {
    return chain.then(function(stop) {
      if (stop || epoch !== lockEpoch) return true;
      var send = Object.assign({}, item); delete send._label;
      return rawApi(send, 1).then(function(res) {
        if (epoch !== lockEpoch) return true;
        var drop = function(){ setQueue(queueMem.filter(function(x){ return !(x.action === item.action && x.id === item.id); })); };
        if (res && res.ok) { sent++; drop(); return false; }
        if (!res || res.auth || /busy/i.test(res.error || '') || /Unknown action/.test(res.error || '')) return true;
        refused.push((item._label || queuedLabel(item)) + ': ' + (res.stale ? 'it was changed on another device' : res.error)); drop(); return false;
      }, function() { return true; });
    });
  }, Promise.resolve(false)).then(function() {
    flushing = null;
    if (epoch !== lockEpoch) return 0;
    if (sent) toast(sent + (sent === 1 ? ' entry' : ' entries') + ' saved offline ' + (sent === 1 ? 'was' : 'were') + ' sent');
    if (refused.length) setTimeout(function(){ toast('Not saved: ' + refused.join(' · ') + '. Please enter ' + (refused.length === 1 ? 'it' : 'them') + ' again.', 12000); }, sent ? 2700 : 0);
    return sent;
  });
  return flushing;
}
function updateSyncNote() {
  var el = document.getElementById('sync-note');
  if (!el) return;
  var n = queueMem.length, off = navigator.onLine === false;
  if (!appOpen || (!n && !off)) { el.style.display = 'none'; el.textContent = ''; return; }
  el.style.display = '';
  el.textContent = (off ? '📴 Offline' : '⏳ Sending') + (n ? ' · ' + n + (n === 1 ? ' entry' : ' entries') + ' waiting to be sent' : '');
}
window.addEventListener('online', function(){ updateSyncNote(); if (appOpen) loadAll(); });
window.addEventListener('offline', updateSyncNote);

// One round-trip on open: holdings, prices, portfolio settings, trades and brokers (once the backend sends them).
var holdings = [], holdingTotals = emptyTotals();
var priceInfo = null, loaded = false;
var backupInfo = null;              // { last, weekly } from bootstrap; null = a backend from before backups
var fxRates = {};                   // last exchange rates (js/holdings.js); kept encrypted at rest
function emptyTotals() { return { value: 0, cost: 0, unrealized: 0, realized: 0, dividends: 0, investments: 0, assets: 0 }; }
function loadAll() {
  var st = document.getElementById('home-status');
  return flushQueue().then(function(){ return api({ action: 'bootstrap' }); }).then(function(d) {
    if (!d || !d.ok) { st.textContent = 'Not connected: ' + ((d && d.error) || 'no answer'); st.style.display = ''; return; }
    st.style.display = 'none';
    if (d.prices) priceInfo = d.prices;
    backupInfo = d.backup || null;
    if (d.holdings && d.holdings.ok) { holdings = d.holdings.holdings || []; holdingTotals = d.holdings.totals || holdingTotals; }
    if (d.portfolio && d.portfolio.ok) setPortfolioMeta(d.portfolio);
    if (d.trades) setTrades(d.trades);
    else if (journalOn && !trades) loadTrades();      // backend from before the trading journal moved here (3b)
    setBrokers(d.brokers);                            // backend from before step 3d: no brokers section
    setRetirement(d.retirement);                      // undefined from a backend without the planner
    setLoans(d.loans);                                // undefined from a backend without loans
    loaded = true;
    renderAll();
  }).catch(function() {
    st.textContent = 'Connection error — reload to retry' + (queueMem.length ? ' · ' + queueMem.length + ' waiting to be sent' : ''); st.style.display = '';
    updateSyncNote();
  });
}
// On lock: forget everything loaded from the sheet and empty what was rendered from it.
// Anything new that holds your data (a variable or a part of the page) must be reset here too.
function clearAppData() {
  holdings = []; holdingTotals = emptyTotals(); priceInfo = null; backupInfo = null; loaded = false; fxRates = {};
  queueMem = []; flushing = null; queueWrites = Promise.resolve(); updateSyncNote();
  brokerData = null; editBrokerName = null; openHoldingId = null; holdCollapsed = {}; pvdEditId = null;
  trades = null; tradesLoading = false; journalOn = true; tjPending = null; packPending = null;
  clearRetirement(); clearLoans();
  portfolioMeta = { targets: {}, benchmarkSymbol: 'INDEXBKK:SET', benchmark: null, birthDate: '', tradeCount: 0 };
  document.getElementById('settings-birth').value = '';
  document.getElementById('backup-status').textContent = '';
  document.querySelectorAll('.modal-overlay.open, .annual-modal-overlay.open').forEach(function(m){ m.classList.remove('open'); });
  ['header-total-sub', 'home-totals', 'brokers-section', 'hd-title', 'hd-body', 'hd-actions', 'hd-history', 'hd-fundgroup', 'rn-title', 'rn-hint', 'bk-body', 'bk-title',
    'pf-body', 'pack-summary', 'tji-summary', 'broker-list', 'tr-holding', 'tr-lock-warn', 'tr-hint', 'sw-from', 'sw-to', 'sw-preview', 'pvd-title', 'pvd-hint', 'loans-section', 'ln-body', 'ln-title', 'ln-property', 'ln-start-hint'].forEach(function(id) {
    var el = document.getElementById(id); if (el) el.innerHTML = '';
  });
  document.getElementById('header-total').textContent = '฿0';
  document.getElementById('header-total-label').textContent = 'Total value';
  document.getElementById('home-totals').style.display = 'none';
  document.getElementById('holdings-section').innerHTML = '<div class="loading-wrap"><div class="spinner"></div></div>';
  var st = document.getElementById('home-status'); st.textContent = 'Connecting…'; st.style.display = '';
  document.querySelectorAll('#app input, .modal-overlay input, .annual-modal-overlay input, #app textarea, .modal-overlay textarea').forEach(function(i) {
    if (i.type !== 'button' && i.type !== 'submit') i.value = '';
  });
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  clearTimeout(toastTimer); document.getElementById('toast').classList.remove('show');
}
function renderAll() { renderHome(); renderHoldings(); renderBrokers(); renderLoans(); renderPortfolio(); }
function renderHome() {
  var t = holdingTotals;
  // Broker cash counts once Money Tracker's deposits are known (otherwise it would be only −buys + sells)
  var cash = brokerCashThb();
  // With loans the header shows net worth: everything owned − what is still owed (loans count here only, not in Money Tracker)
  var debt = loansTotal();
  document.getElementById('header-total-label').textContent = debt ? 'Net worth' : 'Total value';
  document.getElementById('header-total').textContent = fmtMoney(t.value + cash - debt);
  document.getElementById('header-total-sub').textContent = 'Investments ' + fmtMoney(t.investments) + ' · Assets ' + fmtMoney(t.assets) +
    (brokerCashKnown() ? ' · Broker cash ' + fmtMoney(cash) : '') + (debt ? ' · Loans −' + fmtMoney(debt) : '');
  var el = document.getElementById('home-totals');
  if (!holdings.length) { el.style.display = 'none'; return; }
  el.style.display = '';
  el.innerHTML = [['Cost', fmtMoney(t.cost), 'what you hold, at average cost'], ['Unrealised', plHtml(t.unrealized, t.cost), 'not sold yet'],
    ['Realised', plHtml(t.realized, 0), 'from sales'], ['Dividends', fmtMoney(t.dividends), 'all time, after tax']].map(function(x) {
    return '<div class="hd-stat"><div class="l">' + x[0] + '</div><div class="v">' + x[1] + '</div><div class="s">' + x[2] + '</div></div>';
  }).join('');
}
// The backend answers "Unknown action" when it is older than the app; api() has already said so in a toast.
function oldBackend(res) { return !!(res && res.ok === false && /Unknown action/.test(res.error || '')); }
function apiError(res) { if (!oldBackend(res) && !(res && res.auth)) toast('Error: ' + ((res && res.error) || '?'), 4000); }

// ════════════════════════════════════════════
//  FORMATTING (copied from Money Tracker's js/core.js; no privacy mode here)
// ════════════════════════════════════════════
var CUR_SYM = {USD:'$',EUR:'€',GBP:'£',JPY:'¥',SGD:'S$',CNY:'¥',AUD:'A$',HKD:'HK$'};
function curSym(c) { return c === 'THB' ? '฿' : (CUR_SYM[c] || c); }
function fmtMoney(n) { return '฿' + parseFloat(n||0).toLocaleString('th-TH',{minimumFractionDigits:0,maximumFractionDigits:2}); }
function fmtCur(n, cur) {
  if (!cur || cur === 'THB') return fmtMoney(n);
  return (CUR_SYM[cur] || cur + ' ') + parseFloat(n||0).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function fmtDateY(str) { if(!str)return''; var d=new Date(str+'T00:00:00'); return d.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}); }
function fmtDate(str) { if(!str)return''; var d=new Date(str+'T00:00:00'); return d.toLocaleDateString('en-GB',{day:'numeric',month:'short'}); }
function todayStr() { var d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
function pad(n) { return n<10?'0'+n:''+n; }
function addDaysStr(str, n) { var d = new Date(str+'T00:00:00'); d.setDate(d.getDate() + n); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()); }
var SHORT_MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function recEsc(s) { var d = document.createElement('div'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
function escQ(s) { return String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'"); }
function escAttr(s) { return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;'); }
// Ids made on the device, so a retried save is recognised by the backend instead of saved twice.
function newClientId(prefix) {
  var r = (window.crypto && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, '') : (Date.now().toString(16) + Math.random().toString(16).slice(2));
  return prefix + r.slice(0, 10);
}

// ════════════════════════════════════════════
//  MODALS + TOAST
// ════════════════════════════════════════════
function openModal(id) {
  var el = document.getElementById(id);
  el.classList.add('open');
  el.onclick = function(e){ if(e.target===el){ el.classList.remove('open'); } };
}
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

var toastTimer;
// While locked, only toasts marked `always` (setup and lock screens) show: nothing about your data.
function toast(msg, ms, always) {
  if (!appOpen && !always) return;
  var el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ el.classList.remove('show'); }, ms || 2500);
}
