// Wealth Planner — holdings: list on the home screen, detail, buy / sell / dividend, live prices.
// Ported from Money Tracker's js/holdings.js (Stage 4, step 3c). This app has no accounts:
// the broker is a name (set up in js/brokers.js), and a foreign amount is typed with its currency and rate.
// Buying/selling moves cash between the broker's cash and the holding — it is not spending.
// Loaded as a plain <script> (not a module): functions are global so onclick="..." handlers work.

var HOLD_KINDS = [
  ['gold','🥇','Gold','investment','baht-weight'], ['stock','📈','Stock','investment','shares'], ['etf','📊','ETF','investment','units'],
  ['fund','🏦','Mutual fund','investment','units'], ['crypto','🪙','Crypto','investment','coins'], ['bond','📜','Bond','investment','units'],
  ['deposit','💰','Fixed deposit','investment','฿'],
  ['pvd','🏢','Provident fund','investment','baht'],
  ['property','🏠','Property','asset',''], ['vehicle','🚗','Vehicle','asset',''], ['electronics','💻','Electronics','asset',''], ['other','📦','Other asset','asset','']
];
var TRADE_CURS = ['THB','USD','EUR','GBP','JPY','SGD','HKD','CNY','AUD'];
function kindInfo(k) { for (var i = 0; i < HOLD_KINDS.length; i++) if (HOLD_KINDS[i][0] === k) return HOLD_KINDS[i]; return HOLD_KINDS[HOLD_KINDS.length-1]; }
function isAssetKind(k) { return kindInfo(k)[3] === 'asset'; }
function kindOptions() { return HOLD_KINDS.map(function(k){ return '<option value="' + k[0] + '">' + k[1] + ' ' + k[2] + '</option>'; }).join(''); }
function fmtQty(n) { return parseFloat(n||0).toLocaleString('en-US', { maximumFractionDigits: 6 }); }
function plHtml(v, base) {
  var cls = v > 0.005 ? 'pl-pos' : v < -0.005 ? 'pl-neg' : 'pl-zero';
  var pct = base > 0 ? ' (' + (v >= 0 ? '+' : '') + (v / base * 100).toFixed(1) + '%)' : '';
  return '<span class="' + cls + '">' + (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + fmtMoney(Math.abs(v)) + pct + '</span>';
}
// The same in another currency (USD figures of a holding or broker)
function plCurHtml(v, base, cur) {
  var cls = v > 0.005 ? 'pl-pos' : v < -0.005 ? 'pl-neg' : 'pl-zero';
  var pct = base > 0 ? ' (' + (v >= 0 ? '+' : '') + (v / base * 100).toFixed(1) + '%)' : '';
  return '<span class="' + cls + '">' + (v > 0.005 ? '+' : v < -0.005 ? '−' : '') + fmtCur(Math.abs(v), cur) + pct + '</span>';
}
// A holding traded in a foreign currency (e.g. gold at MTS in USD): its figures in that currency.
// Exchange-rate gains are only in the baht figures above.
function inCurrencyHtml(h) {
  var u = h.inCurrency;
  if (!u) return '';
  if (u.mixed) return '<div class="fx-hint">Some entries have no ' + recEsc(u.currency) + ' amount, so no ' + recEsc(u.currency) + ' figures are shown for this holding.</div>';
  var c = u.currency, stats = [
    ['Value', u.value === null ? '—' : fmtCur(u.value, c), u.value === null ? 'no ' + recEsc(c) + ' rate yet' : '1 ' + recEsc(c) + ' = ' + fmtMoney(u.rate)],
    ['Unrealised', u.unrealized === null ? '—' : plCurHtml(u.unrealized, u.cost, c), 'cost ' + fmtCur(u.cost, c)],
    ['Realised', plCurHtml(u.realized, 0, c), 'from sales'],
    ['Fees', u.fees === null ? '—' : fmtCur(u.fees, c), u.fees === null ? 'a fee was entered in ฿ only' : 'buys and sales']
  ];
  return '<div class="card-title" style="margin-top:14px">In ' + recEsc(c) + '</div><div class="hd-grid">' + stats.map(function(x) {
      return '<div class="hd-stat"><div class="l">' + x[0] + '</div><div class="v">' + x[1] + '</div><div class="s">' + x[2] + '</div></div>';
    }).join('') + '</div><div class="hold-sub" style="margin:4px 2px 0">Exchange-rate gains are only in the ฿ figures.</div>';
}
function fmtMonY(d) { var p = String(d).split('-'); return SHORT_MON[parseInt(p[1], 10) - 1] + ' ' + p[0].slice(2); }
// Today's price for one unit (share, baht-weight…): baht, plus the quote currency when it's foreign and its rate is known.
function unitPriceHtml(h) {
  if (!h.priced || !h.currentPrice) return '';
  var q = String(h.quoteCurrency || '').toUpperCase(), r = q && q !== 'THB' ? savedRates()[q] : 0;
  return 'now ' + fmtMoney(h.currentPrice) + (r ? ' (' + fmtCur(h.currentPrice / r, q) + ')' : '');
}
// A price copied from your latest buy or sale (backend PriceSource "trade") is only a placeholder: say so, so it is
// never mistaken for today's market price (the value and profit are then at what you paid).
function isPlaceholderPrice(h) { return h && h.group === 'investment' && h.priceSource === 'trade' && h.quantity > 0; }
function placeholderNoteHtml(h) {
  if (!isPlaceholderPrice(h)) return '';
  return '<div class="lock-warn price-note">⚠ ' + (h.currentPrice ? fmtMoney(h.currentPrice) + ' per ' + (h.unit ? recEsc(h.unit.replace(/s$/, '')) : 'unit') + ' is' : 'This is') +
    ' the price from your purchase' + (h.priceDate ? ' on ' + fmtDateY(h.priceDate) : '') + ', not a market price, so the value and profit are at what you paid.' +
    (h.priceError ? ' Last price refresh: ' + recEsc(h.priceError) + '.' : h.autoPrice ? ' Tap ↻ Refresh prices on the home screen to get today\'s price.' : '') +
    ' You can also type today\'s price below.</div>';
}
function holdingById(id) { for (var i = 0; i < holdings.length; i++) if (holdings[i].id === id) return holdings[i]; return null; }

// ── exchange rates ──
// Remembered from the last "Refresh prices" (only currencies your holdings are quoted in), so the form can suggest one.
// Kept in memory (fxRates, js/core.js) while unlocked, and encrypted in storage with the PIN's key (js/lock.js).
function savedRates() { return fxRates || {}; }
function saveRates(r) {
  fxRates = Object.assign({}, fxRates, r || {});
  if (lockKey) lockSaveRates(localStorage, lockKey, fxRates).catch(function(){});
}
// Rate to suggest for a currency: the last refresh, else the rate of your latest entry in that currency.
function suggestRate(cur) {
  if (cur === 'THB') return 1;
  var r = savedRates()[cur];
  if (r) return Math.round(r * 10000) / 10000;
  var best = null;
  holdings.forEach(function(h){ h.txns.forEach(function(t) {
    if (t.currency === cur && t.origAmount && t.amount && (!best || t.date > best.date)) best = t;
  }); });
  return best ? Math.round(best.amount / best.origAmount * 10000) / 10000 : '';
}
// Broker names (Brokers tab, holding entries and trades), for the suggestions under the Broker field.
function brokerNames() {
  var seen = {}, out = [];
  var add = function(n){ n = String(n || '').trim(); if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = true; out.push(n); } };
  if (brokerData) brokerData.brokers.forEach(function(b){ add(b.name); });
  holdings.forEach(function(h){ h.txns.forEach(function(t){ add(t.account); }); });
  (trades || []).forEach(function(t){ add(t.account); });
  return out.sort(function(a, b){ return a.toLowerCase().localeCompare(b.toLowerCase()); });
}
function fillBrokerList() {
  document.getElementById('broker-list').innerHTML = brokerNames().map(function(n){ return '<option value="' + escAttr(n) + '">'; }).join('');
}

// ── grouping on the home screen (js/grouping.js) ──
// Type | Broker is a display choice, not data: plain localStorage is fine. Which groups are folded is kept in
// memory only (broker names are data), so it is forgotten on lock (clearAppData) and on reload.
var holdGroupMode = 'type';
try { holdGroupMode = localStorage.getItem('wealthHoldGroup') === 'broker' ? 'broker' : 'type'; } catch(e) {}
var holdCollapsed = {};             // group key → true when folded; memory only
function setHoldGroupMode(m) {
  holdGroupMode = m === 'broker' ? 'broker' : 'type';
  try { localStorage.setItem('wealthHoldGroup', holdGroupMode); } catch(e) {}
  renderHoldings();
}
function toggleHoldGroup(btn) {         // btn: the heading of a group or of a sub-group
  var el = btn.parentNode, key = el.getAttribute('data-key'), shut = !holdCollapsed[key];
  if (shut) holdCollapsed[key] = true; else delete holdCollapsed[key];
  el.classList.toggle('shut', shut);
  btn.setAttribute('aria-expanded', shut ? 'false' : 'true');
}
// One holding's card. `it` is its part in the group (js/grouping.js): by broker, only what that broker holds.
// A fixed deposit's line: rate, maturity, bank
function depositSub(h) {
  return (h.interestRate ? h.interestRate + '% a year' : 'no rate set') +
    (h.maturityDate ? (h.matured ? ' · matured ' : ' · matures ') + fmtDateY(h.maturityDate) : '') + (h.bank ? ' · ' + recEsc(h.bank) : '');
}
function holdCardHtml(it) {
  var h = it.h, k = kindInfo(h.kind), inv = h.group === 'investment';
  var sub = h.kind === 'pvd' ? pvdCardSub(h) : h.kind === 'deposit' ? depositSub(h) : inv
    ? fmtQty(it.qty) + (h.unit ? ' ' + recEsc(h.unit) : '') + (it.split ? ' of ' + fmtQty(h.quantity) : '') +
      (h.avgCost ? ' · avg ' + fmtMoney(h.avgCost) : '') + (!isPlaceholderPrice(h) && unitPriceHtml(h) ? ' · ' + unitPriceHtml(h) : '')
    : k[2] + (h.priceDate ? ' · valued ' + fmtDate(h.priceDate) : '');
  return '<div class="hold-card" onclick="openHolding(\'' + escQ(h.id) + '\')">' +
    '<div class="hold-icon">' + k[1] + '</div>' +
    '<div style="min-width:0"><div class="hold-name">' + recEsc(h.name) + (h.symbol ? ' <span class="hold-sub">' + recEsc(h.symbol) + '</span>' : '') + '</div>' +
    '<div class="hold-sub">' + sub + (isPlaceholderPrice(h) ? ' · <span class="price-ph">purchase price</span>'
      : h.autoPrice ? ' · <span class="live-badge">live</span>' : (!h.priced && inv && h.kind !== 'pvd' && h.kind !== 'deposit' ? ' · no price yet' : '')) + '</div></div>' +
    '<div><div class="hold-val">' + fmtMoney(it.value) + '</div><div class="hold-pl">' + plHtml(it.value - it.cost, it.cost) + '</div></div></div>';
}

// A group's (or sub-group's) heading, and what folds under it
function holdGroupHtml(cls, g, icon, body) {
  var shut = !!holdCollapsed[g.key];
  return '<div class="' + cls + (shut ? ' shut' : '') + '" data-key="' + escAttr(g.key) + '">' +
    '<button type="button" class="hold-group-head" aria-expanded="' + !shut + '" onclick="toggleHoldGroup(this)">' +
      '<span class="hold-group-name"><span class="hold-group-chev" aria-hidden="true">▾</span>' + icon + recEsc(g.label) +
        ' <span class="hold-group-count">' + g.count + '</span></span>' +
      '<span class="hold-group-sum"><b>' + fmtMoney(g.value) + '</b> ' + plHtml(g.unrealized, g.cost) + '</span>' +
    '</button><div class="hold-group-body">' + body + '</div></div>';
}
function pfEntryHtml(tab, title, sub) {
  return '<button type="button" class="pf-entry" onclick="openPortfolio(' + (tab ? '\'' + tab + '\'' : '') + ')"><span class="pf-entry-txt"><span class="pf-entry-t">' + title + '</span>' +
    (sub ? '<span class="pf-entry-s">' + sub + '</span>' : '') + '</span><span class="pf-entry-go" aria-hidden="true">›</span></button>';
}
function renderHoldings() {
  var el = document.getElementById('holdings-section');
  if (!el || !loaded) return;
  var html = '';
  var groups = holdingGroups(holdings, holdGroupMode, brokerData);
  if (groups.length) {
    html += '<div class="hold-head"><div class="acc-page-section-header">📊 Holdings</div>' +
      '<div class="type-tabs hold-mode" role="group" aria-label="Group by">' +
      ['type', 'broker'].map(function(m) {
        var on = holdGroupMode === m;
        return '<button class="type-tab' + (on ? ' active' : '') + '" aria-pressed="' + on + '" onclick="setHoldGroupMode(\'' + m + '\')">' + (m === 'type' ? 'Type' : 'Broker') + '</button>';
      }).join('') + '</div></div>';
    groups.forEach(function(g) {
      var kind = g.key.indexOf('type:') === 0 ? g.key.slice(5) : '';
      var icon = kind ? kindInfo(kind)[1] : (g.key === 'broker:' ? '📦' : g.key === 'broker:' + GROUP_PVD ? '🏢' : '🏦');
      var body = g.subs && g.subs.length ? g.subs.map(function(s){ return holdGroupHtml('hold-subgroup', s, '', s.items.map(holdCardHtml).join('')); }).join('')
        : g.items.map(holdCardHtml).join('');
      html += holdGroupHtml('hold-group', g, icon + ' ', body);
    });
  }
  var closed = holdings.filter(function(h){ return h.quantity <= 0 && h.txns.length; });
  if (closed.length) {
    var rz = closed.reduce(function(a, h){ return a + h.realized + h.dividends; }, 0), inv = closed.reduce(function(a, h){ return a + h.invested; }, 0);
    html += '<div class="acc-page-section-header">✅ Closed positions</div>' +
      '<div class="hold-total"><span>Realised profit</span><span>' + plHtml(rz, inv) + '</span></div>';
    closed.sort(function(a, b){ return (b.lastDate || '').localeCompare(a.lastDate || ''); }).forEach(function(h) {
      var span = h.firstDate ? fmtMonY(h.firstDate) + (h.lastDate && h.lastDate.slice(0, 7) !== h.firstDate.slice(0, 7) ? ' – ' + fmtMonY(h.lastDate) : '') : '';
      html += '<div class="hold-card" onclick="openHolding(\'' + escQ(h.id) + '\')"><div class="hold-icon">' + kindInfo(h.kind)[1] + '</div>' +
        '<div style="min-width:0"><div class="hold-name">' + recEsc(h.name) + '</div>' +
        '<div class="hold-sub">Put in ' + fmtMoney(h.invested) + ' · got back ' + fmtMoney(h.proceeds) + (h.dividends ? ' + ' + fmtMoney(h.dividends) + ' dividends' : '') + (span ? ' · ' + span : '') + '</div></div>' +
        '<div><div class="hold-val">' + plHtml(h.realized + h.dividends, h.invested) + '</div><div class="hold-pl">sold</div></div></div>';
    });
  }
  if (holdings.some(function(h){ return h.autoPrice && h.quantity > 0; })) {
    var when = priceInfo && priceInfo.last ? new Date(priceInfo.last) : null;
    html = '<div class="price-bar"><span>' + (when ? 'Prices updated ' + when.toLocaleDateString('en-GB', { day:'numeric', month:'short' }) + ' ' + when.toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' }) : 'Live prices not fetched yet') +
      (priceInfo && priceInfo.daily ? ' · daily at ' + recEsc(priceInfo.daily === true ? '7am' : priceInfo.daily) : '') + '</span><button class="btn btn-ghost btn-sm" id="price-btn" onclick="refreshPricesNow()">↻ Refresh prices</button></div>' + html;
  }
  if (!html) html = '<div class="acc-page-section-header">📈 Assets & Investments</div><div class="hold-sub" style="padding:4px 2px 10px">Track gold, stocks, funds, property or a car here. Buying them moves money out of a broker\'s cash but is not counted as spending.</div>';
  // The way into the Portfolio screen sits at the top, under the totals: it opens another screen, so it isn't
  // mixed in with the list's own buttons at the bottom.
  if (holdings.some(function(h){ return h.group === 'investment'; }) || (journalOn && ((trades && trades.length) || portfolioMeta.tradeCount)))
    html = pfEntryHtml('', '📊 Portfolio', 'allocation · returns · dividends' + (journalOn ? ' · trading' : '') + ' · retirement') + html;
  else if (journalOn) html = pfEntryHtml('trading', '🥇 Trading journal', '') + html;
  html += '<button class="btn btn-ghost hold-add" onclick="openTrade(\'buy\')">+ Add asset / investment</button>';
  el.innerHTML = html;
}

// ── locked units (tax funds: SSF, ThaiESG…) ──
// The backend works out, lot by lot, which units are still locked (sells taken from the oldest units first).
function addYearsStr(str, n) {
  var p = String(str).split('-'), y = parseInt(p[0], 10) + n, m = parseInt(p[1], 10), d = parseInt(p[2], 10);
  var last = new Date(y, m, 0).getDate();                 // 29 Feb + 1 year → 28 Feb
  return y + '-' + pad(m) + '-' + pad(Math.min(d, last));
}
// How many units of a sale of `qty` come out of locked lots, oldest units first (the backend's rule).
function lockedInSale(h, qty) {
  if (!h || !(h.lockedQty > 0) || !(qty > 0)) return 0;
  if (!h.lots || !h.lots.length) return Math.max(0, qty - (h.freeQty || 0));
  var n = qty, out = 0;
  h.lots.forEach(function(l) { if (n > 1e-9) { var t = Math.min(l.quantity, n); n -= t; if (l.locked) out += t; } });
  return Math.round(out * 1e6) / 1e6;
}
function lockBoxHtml(h) {
  if (!h.lots || !h.lots.length || !(h.quantity > 0)) return '';
  var u = h.unit ? ' ' + recEsc(h.unit) : ' units', dates = h.lots.filter(function(l){ return l.locked; }).map(function(l){ return l.lockUntil; }).sort();
  var sum = h.lockedQty > 0
    ? '🔒 Locked: ' + fmtQty(h.lockedQty) + u + ' until ' + fmtDateY(dates[0]) + (dates[dates.length - 1] !== dates[0] ? ' – ' + fmtDateY(dates[dates.length - 1]) : '') +
      ', free: ' + fmtQty(h.freeQty) + u + '.' +
      (h.nextUnlock && dates[dates.length - 1] !== dates[0] ? '<br>Next: ' + fmtQty(h.nextUnlock.quantity) + u + ' free on ' + fmtDateY(h.nextUnlock.date) + '.' : '')
    : '🔓 Nothing locked: all ' + fmtQty(h.quantity) + u + ' are free to sell.';
  return '<div class="lock-box"><div class="lock-sum">' + sum + '</div>' + h.lots.map(function(l) {
    return '<div class="lock-lot"><span>Bought ' + fmtDateY(l.date) + ' · <b>' + fmtQty(l.quantity) + '</b> left</span><span>' +
      (l.locked ? '🔒 until ' + fmtDateY(l.lockUntil) : l.lockUntil ? 'free since ' + fmtDateY(l.lockUntil) : 'not locked') + '</span></div>';
  }).join('') + '<div class="lock-lot"><span>Sales are counted from the oldest units first.</span></div></div>';
}

// ── detail ──
var openHoldingId = null;
function openHolding(id) {
  var h = holdingById(id);
  if (!h) { toast('Not loaded yet — refresh'); return; }
  openHoldingId = id;
  closeModal('trade-modal');
  var k = kindInfo(h.kind), asset = h.group === 'asset', dep = h.kind === 'deposit';
  document.getElementById('hd-title').innerHTML = k[1] + ' ' + recEsc(h.name) + (h.symbol ? ' <span class="hold-sub">' + recEsc(h.symbol) + '</span>' : '');
  if (h.kind === 'pvd') {                  // provident fund: its own screen (js/pvd.js)
    document.getElementById('hd-body').innerHTML = pvdDetailHtml(h);
    document.getElementById('hd-actions').innerHTML = '<button class="btn btn-primary btn-sm" onclick="openPvd(\'' + escQ(id) + '\')">+ Contribution</button>' +
      '<button class="btn btn-ghost btn-sm" onclick="toggleHoldingEdit()">Edit</button>';
    document.getElementById('hd-edit').style.display = 'none';
    document.getElementById('hd-history').innerHTML = h.txns.length ? h.txns.map(pvdTxnHtml).join('') : '<div class="hold-sub">No contributions yet.</div>';
    openModal('holding-modal');
    return;
  }
  var stats = dep ? depositStats(h) : asset ? [
      ['Current value', fmtMoney(h.value), h.priceDate ? 'as of ' + fmtDateY(h.priceDate) : 'purchase price'],
      ['Paid', fmtMoney(h.cost), ''],
      ['Gain / loss', plHtml(h.unrealized, h.cost), ''],
      ['Type', k[2], '']
    ] : [
      ['Holding', fmtQty(h.quantity) + (h.unit ? ' ' + recEsc(h.unit) : ''), h.avgCost ? 'avg cost ' + fmtMoney(h.avgCost) : ''],
      ['Value', fmtMoney(h.value), isPlaceholderPrice(h) ? 'at your purchase price' : h.priced ? fmtMoney(h.currentPrice || 0) + ' / unit' + (h.priceDate ? ' · ' + fmtDate(h.priceDate) : '') +
        (h.priceSource === 'manual' ? ' · typed by you' : '') : 'no price yet — at cost'],
      ['Unrealised', plHtml(h.unrealized, h.cost), 'cost ' + fmtMoney(h.cost)],
      ['Realised', plHtml(h.realized, 0), 'from sales'],
      ['Dividends', fmtMoney(h.dividends), h.taxWithheld ? 'after ' + fmtMoney(h.taxWithheld) + ' tax' : 'after tax'],
      ['Fees', fmtMoney(h.fees), 'buys and sales']
    ];
  var priceLabel = asset ? 'Current value (฿)' : 'Current price per ' + (h.unit ? recEsc(h.unit.replace(/s$/, '')) : 'unit') + ' (฿)';
  document.getElementById('hd-body').innerHTML = '<div class="hd-grid">' + stats.map(function(x) {
      return '<div class="hd-stat"><div class="l">' + x[0] + '</div><div class="v">' + x[1] + '</div>' + (x[2] ? '<div class="s">' + x[2] + '</div>' : '') + '</div>';
    }).join('') + '</div>' + (asset ? '' : inCurrencyHtml(h)) + (h.kind === 'property' ? propertyLoanHtml(h) : '') + placeholderNoteHtml(h) + lockBoxHtml(h) +
    (dep && h.matured && h.quantity > 0 ? '<div class="fx-hint" style="display:block">Matured. If the bank rolled it over into a new term, tap Renew. If you took the money out, tap Withdraw and enter what the bank paid.</div>' : '') +
    (h.quantity > 0 && !dep ? '<div class="hd-price"><div class="form-group"><label class="form-label">' + priceLabel + '</label>' +
      '<input type="number" class="form-control" id="hd-price" inputmode="decimal" step="any" value="' + (asset ? (h.value || '') : (h.currentPrice || '')) + '"></div>' +
      '<button class="btn btn-primary btn-sm" style="width:auto" onclick="updateHoldingPrice()">Update</button></div>' : '') +
    (h.note ? '<div class="hold-sub" style="margin-top:8px">' + recEsc(h.note) + '</div>' : '');
  var renew = dep && h.matured && h.quantity > 0;
  var acts = asset ? '' : (renew ? '<button class="btn btn-primary btn-sm" onclick="openRenew(\'' + escQ(id) + '\')">Renew</button>' : '') +
    '<button class="btn ' + (renew ? 'btn-ghost' : 'btn-primary') + ' btn-sm" onclick="openTrade(\'buy\', \'' + escQ(id) + '\')">' + (dep ? 'Add money' : 'Buy more') + '</button>';
  if (h.quantity > 0) acts += '<button class="btn btn-ghost btn-sm" onclick="openTrade(\'sell\', \'' + escQ(id) + '\')">' + (dep ? 'Withdraw' : 'Sell') + '</button>';
  if (!asset && !dep) acts += '<button class="btn btn-ghost btn-sm" onclick="openTrade(\'dividend\', \'' + escQ(id) + '\')">Dividend</button>';
  if (!asset && !dep && h.quantity > 0) acts += '<button class="btn btn-ghost btn-sm" onclick="openSwitch(\'' + escQ(id) + '\')">Switch</button>';
  acts += '<button class="btn btn-ghost btn-sm" onclick="toggleHoldingEdit()">Edit</button>';
  document.getElementById('hd-actions').innerHTML = acts;
  document.getElementById('hd-edit').style.display = 'none';
  document.getElementById('hd-history').innerHTML = h.txns.length ? h.txns.map(function(t) {
    if (t.termEnd) return renewalTxnHtml(t);
    var what = t.type === 'buy' ? (dep ? 'Deposited' : 'Bought') : t.type === 'sell' ? (dep ? 'Withdrew' : 'Sold') : 'Dividend', peer = t.switchId ? switchPeer(t) : null;
    if (t.switchId) what = (t.type === 'sell' ? 'Switched to ' : 'Switched from ') + recEsc(peer ? peer.name : 'another fund');
    var detail = dep && t.type === 'sell' ? fmtMoney(t.quantity) + ' of the deposit' : t.type === 'dividend' || dep ? '' : fmtQty(t.quantity) + (h.unit ? ' ' + recEsc(h.unit) : '') + (t.price && !t.switchId ? ' @ ' + fmtMoney(t.price) : '') +
      (t.switchId && t.switchValue ? ' · worth ' + fmtMoney(t.switchValue) : '') + (t.lockUntil ? ' · 🔒 until ' + fmtDateY(t.lockUntil) : '');
    if (t.switchId) return '<div class="hd-txn"><div><div class="t">' + what + ' · ' + detail + '</div>' +
      '<div class="d">' + fmtDateY(t.date) + (t.account ? ' · ' + recEsc(t.account) : '') + (t.fee ? ' · fee ' + fmtMoney(t.fee) : '') + (t.note ? ' · ' + recEsc(t.note) : '') + '</div></div>' +
      '<div class="a">' + fmtMoney(t.amount) + '<div class="d">cost carried</div></div>' +
      '<button title="Delete" onclick="deleteHoldingTxn(\'' + escQ(t.id) + '\')">✕</button></div>';
    return '<div class="hd-txn"><div><div class="t">' + what + (detail ? ' · ' + detail : '') + '</div>' +
      '<div class="d">' + fmtDateY(t.date) + ' · ' + (t.account ? recEsc(t.account) : 'no cash moved') + (t.fee ? (t.type === 'dividend' ? ' · tax ' : ' · fee ') + fmtMoney(t.fee) : '') + (t.note ? ' · ' + recEsc(t.note) : '') + '</div></div>' +
      '<div class="a">' + (t.type === 'buy' ? '−' : '+') + (t.origAmount && t.currency && t.currency !== 'THB'
        ? fmtCur(t.origAmount, t.currency) + '<div class="d">≈ ' + fmtMoney(t.amount) + '</div>' : fmtMoney(t.amount)) + '</div>' +
      '<button title="Delete" onclick="deleteHoldingTxn(\'' + escQ(t.id) + '\')">✕</button></div>';
  }).join('') : '<div class="hold-sub">No entries yet.</div>';
  openModal('holding-modal');
}
function toggleHoldingEdit() {
  var h = holdingById(openHoldingId); if (!h) return;
  var box = document.getElementById('hd-edit');
  if (box.style.display === 'none') {
    document.getElementById('hd-kind').innerHTML = kindOptions();
    document.getElementById('hd-name').value = h.name; document.getElementById('hd-kind').value = h.kind;
    document.getElementById('hd-symbol').value = h.symbol; document.getElementById('hd-unit').value = h.unit; document.getElementById('hd-note').value = h.note;
    var dep = h.kind === 'deposit';
    document.getElementById('hd-deposit').style.display = dep ? '' : 'none';
    document.getElementById('hd-unit-group').style.display = dep ? 'none' : '';
    document.getElementById('hd-fundgroup-group').style.display = h.kind === 'fund' ? '' : 'none';
    document.getElementById('hd-fundgroup').innerHTML = [['', 'Automatic: ' + fundGroupLabel(fundGroupAuto(h))]].concat(FUND_GROUPS)
      .map(function(o){ return '<option value="' + o[0] + '">' + o[1] + '</option>'; }).join('');
    document.getElementById('hd-fundgroup').value = h.fundGroup || '';
    document.getElementById('hd-rate').value = h.interestRate || ''; document.getElementById('hd-maturity').value = h.maturityDate || '';
    document.getElementById('hd-bank').value = h.bank || '';
    document.getElementById('hd-earned').value = h.earnedBefore || ''; document.getElementById('hd-taxfree').checked = !!h.taxFree;
    box.style.display = '';
  } else box.style.display = 'none';
}
function holdingCall(payload, okMsg) {
  return api(payload).then(function(res) {
    if (res.ok) { toast(okMsg); return refreshHoldings(); }
    apiError(res);
    return null;
  }).catch(function(){ toast('Needs a connection'); return null; });
}
function refreshHoldings() {
  return loadAll().then(function() { if (openHoldingId && document.getElementById('holding-modal').classList.contains('open')) {
    if (holdingById(openHoldingId)) openHolding(openHoldingId); else closeModal('holding-modal'); } });
}
function saveHoldingDetails() {
  var name = document.getElementById('hd-name').value.trim();
  if (!name) { toast('Enter a name'); return; }
  var p = { action: 'updateHolding', id: openHoldingId, name: name, kind: document.getElementById('hd-kind').value,
    symbol: document.getElementById('hd-symbol').value, unit: document.getElementById('hd-unit').value, note: document.getElementById('hd-note').value };
  if (p.kind === 'deposit') { p.interestRate = document.getElementById('hd-rate').value; p.maturityDate = document.getElementById('hd-maturity').value; p.bank = document.getElementById('hd-bank').value.trim();
    var cur = holdingById(openHoldingId), earned = parseFloat(document.getElementById('hd-earned').value) || 0;
    p.taxFree = document.getElementById('hd-taxfree').checked;
    if (cur && cur.kind === 'deposit' && earned !== (cur.earnedBefore || 0)) p.earnedBefore = earned; }
  if (p.kind === 'fund') p.fundGroup = document.getElementById('hd-fundgroup').value;
  holdingCall(p, 'Saved');
}
function updateHoldingPrice() {
  var h = holdingById(openHoldingId); if (!h) return;
  var v = parseFloat(document.getElementById('hd-price').value);
  if (!v || v <= 0) { toast('Enter a value'); return; }
  // assets are valued as a whole; investments by price per unit
  var price = h.group === 'asset' && h.quantity ? v / h.quantity : v;
  holdingCall({ action: 'updateHolding', id: openHoldingId, currentPrice: price, priceDate: todayStr() }, 'Value updated');
}
function deleteHoldingTxn(id) {
  var t = null;
  holdings.forEach(function(h){ h.txns.forEach(function(x){ if (x.id === id) t = x; }); });
  if (!confirm(t && t.switchId ? 'Delete this switch? Both funds\' entries are removed.' : 'Delete this entry?')) return;
  holdingCall({ action: 'deleteHoldingTxn', id: id }, 'Deleted');
}
function deleteHolding() {
  var h = holdingById(openHoldingId); if (!h) return;
  if (!confirm('Delete "' + h.name + '" and all its buys, sales and dividends?')) return;
  holdingCall({ action: 'deleteHolding', id: openHoldingId }, 'Deleted').then(function(){ closeModal('holding-modal'); });
}

// ── fund switch (src/17_switch.gs) ──
// The original cost is carried over (Arm's choice for switches): no profit or loss is booked, broker cash doesn't
// change (except a fee), and lock dates follow the units switched out, oldest first.
function switchPeer(t) {                    // the holding on the other side of a switch
  var out = null;
  holdings.forEach(function(h){ h.txns.forEach(function(x) {
    if (x.switchId === t.switchId && x.type !== t.type && !out) out = h;
  }); });
  return out;
}
function openSwitch(fromId) {
  var funds = holdings.filter(function(h){ return h.group === 'investment' && h.quantity > 0; });
  document.getElementById('sw-from').innerHTML = funds.map(function(h) {
    return '<option value="' + escAttr(h.id) + '">' + kindInfo(h.kind)[1] + ' ' + recEsc(h.name) + ' (' + fmtQty(h.quantity) + ')</option>';
  }).join('');
  document.getElementById('sw-from').value = fromId;
  ['sw-name','sw-symbol','sw-out','sw-in','sw-value','sw-fee','sw-note'].forEach(function(i){ document.getElementById(i).value = ''; });
  document.getElementById('sw-date').value = todayStr();
  var h = holdingById(fromId);
  document.getElementById('sw-account').value = h && h.txns.length ? h.txns[0].account : '';
  fillBrokerList();
  closeModal('holding-modal');
  switchFormUpdate(true);
  openModal('switch-modal');
}
function switchFormUpdate(refill) {
  var fromId = document.getElementById('sw-from').value, h = holdingById(fromId), toSel = document.getElementById('sw-to');
  if (refill === true || toSel.querySelector('option[value="' + fromId.replace(/"/g, '') + '"]')) {
    var keep = toSel.value;
    toSel.innerHTML = '<option value="">➕ New fund…</option>' + holdings.filter(function(x){ return x.group === 'investment' && x.id !== fromId; })
      .map(function(x){ return '<option value="' + escAttr(x.id) + '">' + kindInfo(x.kind)[1] + ' ' + recEsc(x.name) + '</option>'; }).join('');
    toSel.value = keep && keep !== fromId ? keep : '';
  }
  document.getElementById('sw-new').style.display = toSel.value ? 'none' : '';
  var out = parseFloat(document.getElementById('sw-out').value), inn = parseFloat(document.getElementById('sw-in').value);
  var date = document.getElementById('sw-date').value || todayStr(), u = h && h.unit ? ' ' + recEsc(h.unit) : ' units', html = '';
  if (h) {
    html = 'You hold ' + fmtQty(h.quantity) + u + (h.lockedQty > 0 ? ' (' + fmtQty(h.lockedQty) + ' locked)' : '') + '.';
    if (out > 0) {
      var cost = out >= h.quantity - 1e-9 ? h.cost : h.cost / h.quantity * out;
      html += '<br>Cost carried over: <b>' + fmtMoney(Math.round(cost * 100) / 100) + '</b> (avg ' + fmtMoney(h.avgCost) + ' × ' + fmtQty(out) + '). No profit or loss is booked, and the broker\'s cash doesn\'t change' +
        (parseFloat(document.getElementById('sw-fee').value) > 0 ? ' except the fee' : '') + '.';
      if (out > h.quantity + 1e-9) html += '<br>⚠ More than you hold.';
      var left = out, by = {}, order = [];
      (h.lots && h.lots.length ? h.lots : [{ quantity: h.quantity, lockUntil: '' }]).forEach(function(l) {
        if (left <= 1e-9) return;
        var q = Math.min(l.quantity, left), k = l.lockUntil && l.lockUntil > date ? l.lockUntil : '';
        left -= q; if (!(k in by)) { by[k] = 0; order.push(k); } by[k] += q;
      });
      html += order.map(function(k) {
        var got = inn > 0 ? ' → ' + fmtQty(Math.round(inn * by[k] / out * 1e6) / 1e6) + ' new' : '';
        return '<div class="lock-lot"><span>' + fmtQty(by[k]) + u + got + '</span><span>' + (k ? '🔒 until ' + fmtDateY(k) : 'free') + '</span></div>';
      }).join('') + '<div class="lock-lot"><span>Units go oldest first; the new units keep their lock dates.</span></div>';
    }
  }
  document.getElementById('sw-preview').innerHTML = html;
}
function saveSwitch() {
  var fromId = document.getElementById('sw-from').value, toId = document.getElementById('sw-to').value;
  var out = parseFloat(document.getElementById('sw-out').value), inn = parseFloat(document.getElementById('sw-in').value);
  if (!toId && !document.getElementById('sw-name').value.trim()) { toast('Enter the new fund\'s name'); return; }
  if (!(out > 0)) { toast('Enter the units switched out'); return; }
  if (!(inn > 0)) { toast('Enter the units received'); return; }
  var from = holdingById(fromId);
  var payload = { action: 'addSwitch', id: newClientId('SW'), fromId: fromId, toId: toId, unitsOut: out, unitsIn: inn,
    value: parseFloat(document.getElementById('sw-value').value) || 0, fee: parseFloat(document.getElementById('sw-fee').value) || 0,
    account: document.getElementById('sw-account').value.trim(), date: document.getElementById('sw-date').value || todayStr(),
    note: document.getElementById('sw-note').value.trim() };
  if (!toId) payload.toHolding = { name: document.getElementById('sw-name').value.trim(), symbol: document.getElementById('sw-symbol').value,
    kind: from ? from.kind : 'fund', unit: from ? from.unit : 'units' };
  if (payload.fee && !payload.account) { toast('Enter the broker the fee was paid at'); return; }
  var btn = document.getElementById('sw-save'); btn.textContent = 'Saving…';
  api(payload).then(function(res) {
    btn.textContent = 'Save switch';
    if (!res.ok) { apiError(res); return; }
    closeModal('switch-modal');
    if (res.queued) { toast(OFFLINE_SAVED, 4000); return; }
    toast('Switch saved');
    openHoldingId = res.toId;
    loadAll().then(function(){ if (holdingById(openHoldingId)) openHolding(openHoldingId); });
  }).catch(function(){ btn.textContent = 'Save switch'; toast('Needs a connection'); });
}

// ── buy / sell / dividend form ──
// Amounts are typed in the chosen currency; a foreign amount is converted to ฿ at the rate typed under it,
// and the exact foreign amount (and fee) is kept too.
var tradeType = 'buy';
function tradeCur() { return document.getElementById('tr-currency').value || 'THB'; }
function tradeRate() { return tradeCur() === 'THB' ? 1 : (parseFloat(document.getElementById('tr-rate').value) || 0); }
// Currency a holding is usually traded in: its latest entry's, else the currency its price is quoted in.
function holdingCur(h) {
  if (!h) return 'THB';
  if (h.txns.length) return h.txns[0].origAmount && h.txns[0].currency ? h.txns[0].currency : 'THB';
  var q = String(h.quoteCurrency || '').toUpperCase();
  return h.kind !== 'gold' && TRADE_CURS.indexOf(q) > 0 ? q : 'THB';
}
function openTrade(type, holdingId) {
  closeModal('holding-modal');
  var sel = document.getElementById('tr-holding');
  var open = holdings.filter(function(h){ return h.quantity > 0 || !h.txns.length || h.id === holdingId; });
  sel.innerHTML = '<option value="">➕ New…</option>' + open.map(function(h) {
    return '<option value="' + escAttr(h.id) + '">' + kindInfo(h.kind)[1] + ' ' + recEsc(h.name) + (h.quantity ? ' (' + fmtQty(h.quantity) + (h.unit ? ' ' + recEsc(h.unit) : '') + ')' : '') + '</option>';
  }).join('');
  sel.value = holdingId || '';
  document.getElementById('tr-kind').innerHTML = kindOptions();
  document.getElementById('tr-currency').innerHTML = TRADE_CURS.map(function(c){ return '<option value="' + c + '">' + c + '</option>'; }).join('');
  ['tr-name','tr-symbol','tr-unit','tr-qty','tr-price','tr-amount','tr-fee','tr-note','tr-lock','tr-irate','tr-maturity','tr-bank','tr-earned','tr-propvalue'].forEach(function(i){ document.getElementById(i).value = ''; });
  document.getElementById('tr-propretire').checked = false;
  document.getElementById('tr-amount').dataset.touched = '';
  document.getElementById('tr-taxfree').checked = false;
  document.getElementById('tr-kind').value = 'gold';
  document.getElementById('tr-date').value = todayStr();
  lockYearsPicked(0);
  var h = holdingId ? holdingById(holdingId) : null, last = h && h.txns.length ? h.txns[0].account : '';
  document.getElementById('tr-account').value = last || '';
  fillBrokerList();
  setTradeCurrency(holdingCur(h));
  setTradeType(type || 'buy');
  openModal('trade-modal');
}
function setTradeCurrency(c) {
  var sel = document.getElementById('tr-currency');
  if (TRADE_CURS.indexOf(c) < 0 && !sel.querySelector('option[value="' + c.replace(/[^A-Z]/g, '') + '"]')) sel.innerHTML += '<option value="' + escAttr(c) + '">' + recEsc(c) + '</option>';
  sel.value = c;
  document.getElementById('tr-rate').value = suggestRate(c);
}
function onTradeHolding() {
  depositPrefill();
  setTradeCurrency(holdingCur(holdingById(document.getElementById('tr-holding').value))); tradeFormUpdate();
  if (parseInt(document.getElementById('tr-lock-quick').getAttribute('data-years'), 10) === -2) rmfLockDate(true);   // first purchase may differ
}
function onTradeCurrency() { setTradeCurrency(tradeCur()); tradeFormUpdate(); }
// "Locked until": the quick buttons count from the purchase date (and follow it when the date changes).
function setLockYears(n) {
  var base = document.getElementById('tr-date').value || todayStr();
  document.getElementById('tr-lock').value = n ? addYearsStr(base, n) : '';
  lockYearsPicked(n);
}
function lockYearsPicked(n) {             // n: years of the quick button, 0 = None, -1 = a date typed by hand
  var q = document.getElementById('tr-lock-quick');
  q.setAttribute('data-years', n);
  q.querySelectorAll('button').forEach(function(b){ b.classList.toggle('active', parseInt(b.getAttribute('data-years'), 10) === n); });
}
// RMF: free at age 55 AND 5 years after the fund's first purchase. The backend works out the real date when it saves
// (rmfUnlockDate); this only shows it. 29 Feb lands on 1 Mar, like the backend.
function rmfPlus(s, n) {
  var p = String(s).split('-'), d = new Date(parseInt(p[0], 10) + n, parseInt(p[1], 10) - 1, parseInt(p[2], 10));
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}
function rmfLockDate(quiet) {
  var birth = portfolioMeta.birthDate;
  if (!birth) { toast('Add your birth date in Settings first (an RMF is locked until age 55)', 5000); return; }
  var date = document.getElementById('tr-date').value || todayStr(), id = document.getElementById('tr-holding').value;
  var h = id ? holdingById(id) : null, first = date;
  if (h && h.firstBuy && h.firstBuy < first) first = h.firstBuy;       // carried through fund switches (backend)
  var a = rmfPlus(birth, 55), b = rmfPlus(first, 5), free = a > b ? a : b;
  document.getElementById('tr-lock').value = free > date ? free : '';
  lockYearsPicked(-2);
  if (free <= date && !quiet) toast('Already past age 55 and 5 years: nothing to lock');
}
function setLockRmf() { rmfLockDate(false); }
function onTradeDate() {
  var n = parseInt(document.getElementById('tr-lock-quick').getAttribute('data-years'), 10);
  if (n > 0) setLockYears(n);
  else if (n === -2) rmfLockDate(true);
}
// Withdrawing from a deposit: the "Taken out of the deposit" box (the quantity, ฿1 a unit) starts at all of it.
function depositPrefill() {
  var h = holdingById(document.getElementById('tr-holding').value), q = document.getElementById('tr-qty'), dep = !!h && h.kind === 'deposit';
  if (dep) { q.value = tradeType === 'sell' ? h.quantity : ''; document.getElementById('tr-price').value = ''; }
  else if (q.dataset.dep === '1') q.value = '';                        // don't leave a deposit's amount as another holding's quantity
  q.dataset.dep = dep ? '1' : '';
}
function setTradeType(t) {
  tradeType = t;
  depositPrefill();
  tradeFormUpdate();
}
function tradeFormUpdate() {
  var id = document.getElementById('tr-holding').value, h = id ? holdingById(id) : null;
  var isNew = !h, kind = h ? h.kind : document.getElementById('tr-kind').value, asset = isAssetKind(kind);
  if (isNew && kind === 'pvd') { document.getElementById('tr-kind').value = 'gold'; openPvd(null); return; }   // its own form
  if (isNew && tradeType !== 'buy') tradeType = 'buy';
  if (asset && tradeType === 'dividend') tradeType = 'buy';
  ['buy','sell','dividend'].forEach(function(x){ document.getElementById('tr-tab-' + x).classList.toggle('active', x === tradeType); });
  document.getElementById('tr-tab-sell').style.display = isNew ? 'none' : '';
  document.getElementById('tr-tab-dividend').style.display = (isNew || asset || kind === 'deposit') ? 'none' : '';
  document.getElementById('tr-new').style.display = isNew ? '' : 'none';
  var dep = kind === 'deposit';
  document.getElementById('tr-unit-group').style.display = asset || dep ? 'none' : '';
  document.getElementById('tr-symbol-group').style.display = dep ? 'none' : '';
  document.getElementById('tr-symbol-hint').style.display = dep ? 'none' : 'block';
  document.getElementById('tr-deposit').style.display = dep && isNew ? '' : 'none';
  document.getElementById('tr-property').style.display = kind === 'property' && isNew ? '' : 'none';
  document.getElementById('tr-cur-row').style.display = dep ? 'none' : 'flex';
  document.getElementById('tr-fee-group').style.display = dep ? 'none' : '';
  if (dep && tradeCur() !== 'THB') setTradeCurrency('THB');            // a Thai bank deposit is in baht
  if (isNew && !document.getElementById('tr-unit').value) document.getElementById('tr-unit').placeholder = kindInfo(kind)[4] || 'units';
  var div = tradeType === 'dividend';
  document.getElementById('tr-acct-label').textContent = div ? 'Broker (paid by)' : tradeType === 'buy' ? 'Broker (paid from its cash)' : 'Broker (received into its cash)';
  document.getElementById('tr-account').placeholder = div ? 'e.g. Dime, Streaming' : tradeType === 'buy' ? 'Empty = already owned, no money moves' : 'Empty = not received at a broker';
  var cur = tradeCur(), cs = curSym(cur);
  document.getElementById('tr-rate-group').style.display = cur === 'THB' ? 'none' : '';
  document.getElementById('tr-rate-label').textContent = '1 ' + cur + ' = ฿';
  document.getElementById('tr-qp').style.display = (div || asset || (dep && tradeType !== 'sell')) ? 'none' : 'flex';
  document.getElementById('tr-price-group').style.display = dep ? 'none' : '';
  // "Locked until" is for tax funds (SSF, ThaiESG): only shown for mutual funds (the backend accepts it on any buy)
  document.getElementById('tr-lock-group').style.display = tradeType === 'buy' && kind === 'fund' ? '' : 'none';
  document.getElementById('tr-fee-label').textContent = (div ? 'Tax withheld (' : 'Fee (') + cs + ')';
  document.getElementById('tr-fee').placeholder = div ? 'e.g. 10% for Thai stocks' : '0';
  document.getElementById('tr-amount-label').textContent = (div ? 'Dividend received' : dep ? (tradeType === 'sell' ? 'Received from the bank' : 'Amount deposited')
    : asset ? (tradeType === 'sell' ? 'Sold for' : 'Price paid') : 'Total') + ' (' + cs + ')';
  var unit = h ? (h.unit || 'unit') : (document.getElementById('tr-unit').value || kindInfo(kind)[4] || 'unit');
  document.getElementById('tr-price-label').textContent = 'Price per ' + unit.replace(/s$/, '') + ' (' + cs + ')';
  document.getElementById('tr-qty-label').textContent = 'Quantity' + (unit && unit !== 'unit' ? ' (' + unit + ')' : '');
  if (dep) document.getElementById('tr-qty-label').textContent = 'Taken out of the deposit, without interest (฿)';
  document.getElementById('tr-title').textContent = div ? 'Dividend' : dep && !isNew ? (tradeType === 'sell' ? 'Withdraw' : 'Add money')
    : (tradeType === 'sell' ? 'Sell' : (isNew ? 'Add asset / investment' : 'Buy more'));
  if (dep) document.getElementById('tr-acct-label').textContent = 'Broker (optional)';
  if (dep) document.getElementById('tr-account').placeholder = 'Empty = a bank deposit (shown under Other assets)';
  var hint = '', rate = tradeRate();
  if (tradeType === 'sell' && h) hint = 'You hold ' + fmtQty(h.quantity) + (h.unit ? ' ' + h.unit : '') + (h.avgCost ? ' · avg cost ' + fmtMoney(h.avgCost) + (cur !== 'THB' && rate ? ' ≈ ' + fmtCur(h.avgCost / rate, cur) : '') : '') + '.' +
    (h.lockedQty > 0 ? ' Locked: ' + fmtQty(h.lockedQty) + ', free to sell: ' + fmtQty(h.freeQty) + '.' : '');
  else if (div) {
    var acct = document.getElementById('tr-account').value.trim(), to = dividendPaidTo(acct);
    hint = 'Amount after tax. ' + (to ? 'Paid to ' + to + ' (set on the broker), not into ' + acct + '\'s cash.'
      : acct ? 'Paid into ' + acct + '\'s cash.' : '') + ' Also counted as income in Money Tracker.';
  }
  else if (dep) hint = tradeType === 'sell' ? depositSaleHint(h)
    : (isNew ? '' : 'The new money earns interest from its own date, at the same rate and maturity. ') + 'Interest is added to its value day by day until the maturity date (simple interest' + ((h ? h.taxFree : document.getElementById('tr-taxfree').checked) ? '' : ', before 15% tax') + '). ' + (isNew ? 'Date: the day the current term started. ' : '') + 'Not counted as spending.';
  else if (tradeType === 'buy') hint = 'Not counted as spending — it moves money from the broker\'s cash into the holding.';
  document.getElementById('tr-hint').textContent = hint;
  tradeCalc();
}
// What a withdrawal does, as it is typed: what stays in the deposit and the interest received
function depositSaleHint(h) {
  var out = parseFloat(document.getElementById('tr-qty').value), got = parseFloat(document.getElementById('tr-amount').value);
  if (!(out > 0)) return 'Enter how much you took out of the ' + fmtMoney(h.quantity) + ' deposited, without the interest.';
  if (out > h.quantity + 1e-9) return 'Only ' + fmtMoney(h.quantity) + ' is deposited.';
  var left = Math.round((h.quantity - out) * 100) / 100, stays = left > 0 ? fmtMoney(left) + ' stays in the deposit.' : 'This closes the deposit.';
  if (!(got > 0)) return 'For a part withdrawal, change the amount taken out. ' + stays;
  var d = Math.round((got - out) * 100) / 100;
  return (d < 0 ? '⚠ ' + fmtMoney(-d) + ' less than you took out: it ' + (h.cost < h.quantity ? 'lowers your profit. ' : 'counts as a loss. ') : 'Interest received: ' + fmtMoney(d) + '. ') + stays;
}
function tradeCalc() {
  var dh = holdingById(document.getElementById('tr-holding').value);
  if (dh && dh.kind === 'deposit' && tradeType === 'sell') document.getElementById('tr-hint').textContent = depositSaleHint(dh);
  var q = parseFloat(document.getElementById('tr-qty').value), p = parseFloat(document.getElementById('tr-price').value);
  var amt = document.getElementById('tr-amount');
  if (amt.dataset.touched !== '1' && q > 0 && p > 0) amt.value = Math.round(q * p * 100) / 100;
  tradeLockWarn();
}
// Selling locked units is allowed (it is your money), but say clearly what it may cost.
function tradeLockWarn() {
  var el = document.getElementById('tr-lock-warn'), id = document.getElementById('tr-holding').value, h = id ? holdingById(id) : null;
  var n = tradeType === 'sell' && h ? lockedInSale(h, parseFloat(document.getElementById('tr-qty').value)) : 0;
  el.style.display = n > 0 ? '' : 'none';
  el.textContent = n > 0 ? '⚠ Selling ' + fmtQty(n) + ' locked unit' + (n === 1 ? '' : 's') + ': you may lose the tax benefit and have to pay it back.' +
    (h.nextUnlock ? ' The next ' + fmtQty(h.nextUnlock.quantity) + ' unlock on ' + fmtDateY(h.nextUnlock.date) + '.' : '') : '';
}
function saveTrade() {
  var id = document.getElementById('tr-holding').value, h = id ? holdingById(id) : null;
  var kind = h ? h.kind : document.getElementById('tr-kind').value, asset = isAssetKind(kind), div = tradeType === 'dividend';
  var amount = parseFloat(document.getElementById('tr-amount').value);
  var dep = kind === 'deposit';
  var qty = asset ? (tradeType === 'sell' && h ? h.quantity : 1) : dep && tradeType !== 'sell' ? amount : parseFloat(document.getElementById('tr-qty').value);
  var price = asset ? amount : dep ? (qty > 0 ? amount / qty : 0) : parseFloat(document.getElementById('tr-price').value);
  if (!h && !document.getElementById('tr-name').value.trim()) { toast('Enter a name'); return; }
  if (!div && !(qty > 0)) { toast(dep ? 'Enter the amount' : 'Enter the quantity'); return; }
  if (!(amount > 0)) { toast(div ? 'Enter the dividend' : 'Enter the total'); return; }
  if (dep && tradeType === 'sell' && h) {
    if (qty > h.quantity + 1e-9) { toast('Only ' + fmtMoney(h.quantity) + ' is deposited'); return; }
    if (amount < qty && !confirm('The bank paid ' + fmtMoney(amount) + ' for ' + fmtMoney(qty) + ' taken out of the deposit. The difference ' + (h.cost < h.quantity ? 'lowers your profit' : 'counts as a loss') + '.\n\nIf you only took out part of it, press Cancel and change "Taken out of the deposit". Save anyway?')) return;
  }
  if (!div && !asset && !(price > 0)) price = amount / qty;
  if (asset && tradeType === 'sell') price = amount / qty;
  var fee = parseFloat(document.getElementById('tr-fee').value) || 0;
  var payload = { action: 'addHoldingTxn', type: tradeType, holdingId: id, quantity: div ? 0 : qty, price: div ? 0 : price,
    amount: amount, fee: div ? 0 : fee, tax: div ? fee : 0,
    account: document.getElementById('tr-account').value.trim(), date: document.getElementById('tr-date').value || todayStr(),
    note: document.getElementById('tr-note').value.trim(), id: newClientId(div ? 'WD' : 'X') };   // WD: exported to Money Tracker (C8)
  if (!h) payload.holding = { name: document.getElementById('tr-name').value.trim(), kind: kind,
    symbol: document.getElementById('tr-symbol').value, unit: asset ? '' : (document.getElementById('tr-unit').value.trim() || kindInfo(kind)[4]) };
  if (!h && kind === 'property') {          // a new property: today's value and "counts for retirement" right away
    var pv = parseFloat(document.getElementById('tr-propvalue').value);
    if (pv > 0) payload.holding.currentPrice = pv;
    payload.holding.forRetirement = document.getElementById('tr-propretire').checked;
  }
  if (!h && dep) {
    payload.holding.interestRate = document.getElementById('tr-irate').value; payload.holding.maturityDate = document.getElementById('tr-maturity').value;
    payload.holding.bank = document.getElementById('tr-bank').value.trim();
    payload.holding.taxFree = document.getElementById('tr-taxfree').checked;
    // Interest from earlier terms is in the balance (quantity) but isn't your money (amount), so it counts as profit
    var earned = parseFloat(document.getElementById('tr-earned').value) || 0;
    if (earned < 0 || earned >= amount) { toast('Interest already earned should be less than the amount'); return; }
    if (earned) { payload.amount = depositRound(amount - earned); payload.price = payload.amount / qty; }
    if (payload.holding.maturityDate && payload.holding.maturityDate <= payload.date) { toast('The maturity date should be after the deposit date'); return; }
  }
  var lock = tradeType === 'buy' && kind === 'fund' ? document.getElementById('tr-lock').value : '';
  var rmf = tradeType === 'buy' && kind === 'fund' && parseInt(document.getElementById('tr-lock-quick').getAttribute('data-years'), 10) === -2;
  if (rmf) payload.lockRule = 'rmf';                                               // the backend works out the date
  else if (lock && lock <= payload.date) { toast('"Locked until" should be after the purchase date'); return; }
  else if (lock) payload.lockUntil = lock;
  if (!payload.account && (div || payload.fee)) { toast(div ? 'Enter the broker that paid it' : 'Enter the broker the fee was paid at'); return; }
  var cur = tradeCur(), rate = tradeRate();
  if (cur !== 'THB') {                 // typed in a foreign currency → keep the exact amount and fee, store ฿ too
    if (!(rate > 0)) { toast('Enter the exchange rate (฿ for 1 ' + cur + ')'); return; }
    payload.currency = cur; payload.origAmount = amount;
    payload.amount = Math.round(amount * rate * 100) / 100;
    payload.price = Math.round(payload.price * rate * 10000) / 10000;
    if (payload.fee) { payload.feeOrig = payload.fee; payload.fee = Math.round(payload.fee * rate * 100) / 100; }
    if (payload.tax) { payload.taxOrig = payload.tax; payload.tax = Math.round(payload.tax * rate * 100) / 100; }   // C6
  }
  var btn = document.getElementById('tr-save'); btn.textContent = 'Saving…';
  api(payload).then(function(res) {
    btn.textContent = 'Save';
    if (res.ok) {
      closeModal('trade-modal');
      if (res.queued) { toast(OFFLINE_SAVED, 4000); return; }
      toast(div ? 'Dividend saved' : tradeType === 'sell' ? 'Sale saved' : 'Saved');
      openHoldingId = res.holdingId || id;
      loadAll().then(function(){ if (openHoldingId && holdingById(openHoldingId)) openHolding(openHoldingId); });
    } else apiError(res);
  }).catch(function(){ btn.textContent = 'Save'; toast('Needs a connection'); });
}

// ── live prices ──
function refreshPricesNow() {
  var b = document.getElementById('price-btn'); if (b) { b.textContent = 'Updating…'; b.disabled = true; }
  api({ action: 'refreshPrices' }).then(function(res) {
    if (!res.ok) { apiError(res); return; }
    saveRates(res.rates);
    var msg = res.updated.length ? 'Updated ' + res.updated.length + ' price' + (res.updated.length === 1 ? '' : 's') : 'No prices updated';
    if (res.failed.length) msg += ' · not found: ' + res.failed.join(', ');
    toast(msg, res.failed.length ? 9000 : 2500);              // long enough to read why each one failed
    return loadAll();
  }).catch(function(){ toast('Updating prices needs a connection'); })
    .then(function(){ var b2 = document.getElementById('price-btn'); if (b2) { b2.textContent = '↻ Refresh prices'; b2.disabled = false; } });
}
