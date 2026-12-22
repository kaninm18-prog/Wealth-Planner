// Wealth Planner — provident fund (docs/pvd-tax-plan.md part A). A holding of kind "pvd": monthly contributions
// from you and your employer, and its value from the fund's statement (a balance and the date it is for).
// Contributions dated after that date are added on top until the next statement (src/21_pvd.gs works it out).
// It isn't at a broker and can't be sold here. Loaded as a plain <script>: functions are global.

var pvdEditId = null;           // the provident fund the form adds to (null = a new one)

function pvdHoldings() { return holdings.filter(function(h){ return h.kind === 'pvd'; }); }
function pvdTotal() { var t = 0; pvdHoldings().forEach(function(h){ t += h.value || 0; }); return Math.round(t); }
// What you (not your employer) put in during a calendar year: the tax planner (part B) will use this
function pvdYourContributions(h, year) {
  var t = 0;
  (h.txns || []).forEach(function(x){ if (x.type === 'buy' && x.contributor !== 'employer' && String(x.date).substring(0, 4) === String(year)) t += x.amount; });
  return t;
}
// The last contribution of each side, to fill the form in with
function pvdLast(h, who) {
  var t = (h && h.txns || []).filter(function(x){ return x.type === 'buy' && (x.contributor === 'employer') === (who === 'employer'); })[0];
  return t ? t.amount : '';
}
function pvdBalanceNote(h) {
  var p = h.pvd || {};
  if (!p.balanceDate) return 'no statement yet — what was put in';
  return 'statement ' + fmtDateY(p.balanceDate) + (p.sinceBalance ? ' + ' + fmtMoney(p.sinceBalance) + ' put in since' : '');
}
function pvdCardSub(h) {
  var p = h.pvd || {};
  return 'you ' + fmtMoney(p.you || 0) + ' · employer ' + fmtMoney(p.employer || 0) + (p.balanceDate ? ' · statement ' + fmtDate(p.balanceDate) : '');
}

// ── detail (the holding screen) ──
function pvdDetailHtml(h) {
  var p = h.pvd || {}, year = new Date().getFullYear();
  var stats = [
    ['Balance', fmtMoney(h.value), pvdBalanceNote(h)],
    ['Put in', fmtMoney(h.cost), 'you ' + fmtMoney(p.you || 0) + ' · employer ' + fmtMoney(p.employer || 0)],
    ['Growth', plHtml(h.unrealized, h.cost), p.balanceDate ? 'balance − everything put in' : 'type a statement balance below'],
    ['You put in ' + year, fmtMoney(pvdYourContributions(h, year)), 'counts for tax']
  ];
  return '<div class="hd-grid">' + stats.map(function(x) {
      return '<div class="hd-stat"><div class="l">' + x[0] + '</div><div class="v">' + x[1] + '</div><div class="s">' + x[2] + '</div></div>';
    }).join('') + '</div>' +
    '<div class="form-sub" style="margin-top:12px"><div class="form-label" style="margin-bottom:6px">Balance on your latest statement</div>' +
    '<div style="display:flex;gap:10px"><div class="form-group" style="flex:1"><input type="number" class="form-control" id="pvd-bal" inputmode="decimal" step="any" placeholder="฿" value="' + (p.balance || '') + '"></div>' +
    '<div class="form-group" style="flex:1"><input type="date" class="form-control" id="pvd-bal-date" value="' + (p.balanceDate || todayStr()) + '"></div></div>' +
    '<button class="btn btn-primary btn-sm" onclick="savePvdBalance()">Update balance</button>' +
    '<div class="hold-sub" style="margin-top:6px">The date the statement is for. Contributions after it are added on top until the next one.</div></div>' +
    (h.note ? '<div class="hold-sub" style="margin-top:8px">' + recEsc(h.note) + '</div>' : '');
}
function pvdTxnHtml(t) {
  return '<div class="hd-txn"><div><div class="t">Contribution · ' + (t.contributor === 'employer' ? 'employer' : 'you') + '</div>' +
    '<div class="d">' + fmtDateY(t.date) + (t.note ? ' · ' + recEsc(t.note) : '') + '</div></div>' +
    '<div class="a">' + fmtMoney(t.amount) + '</div>' +
    '<button title="Delete" onclick="deleteHoldingTxn(\'' + escQ(t.id) + '\')">✕</button></div>';
}
function savePvdBalance() {
  var v = parseFloat(document.getElementById('pvd-bal').value), d = document.getElementById('pvd-bal-date').value;
  if (!(v > 0)) { toast('Enter the balance'); return; }
  if (!d) { toast('Enter the statement date'); return; }
  if (d > todayStr()) { toast('The statement date can\'t be in the future'); return; }
  holdingCall({ action: 'updateHolding', id: openHoldingId, currentPrice: v, priceDate: d }, 'Balance updated');
}

// ── contribution form (also adds the fund the first time) ──
function openPvd(id) {
  var h = id ? holdingById(id) : null;
  pvdEditId = h ? h.id : null;
  document.getElementById('pvd-title').textContent = h ? 'Contribution · ' + h.name : 'Add your provident fund';
  document.getElementById('pvd-name-group').style.display = h ? 'none' : '';
  document.getElementById('pvd-name').value = '';
  document.getElementById('pvd-you').value = pvdLast(h, 'you');
  document.getElementById('pvd-employer').value = pvdLast(h, 'employer');
  document.getElementById('pvd-date').value = todayStr();
  document.getElementById('pvd-note').value = '';
  // Starting from a statement's totals keeps the growth right (else money from before would count as growth)
  document.getElementById('pvd-hint').textContent = h ? 'Filled in with last time\'s amounts.'
    : 'Start with what is already in the fund: your statement shows how much you and your employer have put in so far. ' +
      'Enter those two totals, dated to the statement. Then type the statement balance on the fund\'s screen, and add each month from then on.';
  document.getElementById('pvd-you-l').textContent = h ? 'You put in (฿)' : 'You, so far (฿)';
  document.getElementById('pvd-emp-l').textContent = h ? 'Employer put in (฿)' : 'Employer, so far (฿)';
  closeModal('trade-modal'); closeModal('holding-modal');      // else the form opens underneath
  openModal('pvd-modal');
}
function savePvd() {
  var you = parseFloat(document.getElementById('pvd-you').value) || 0, emp = parseFloat(document.getElementById('pvd-employer').value) || 0;
  var date = document.getElementById('pvd-date').value || todayStr(), note = document.getElementById('pvd-note').value.trim();
  var name = document.getElementById('pvd-name').value.trim();
  if (!pvdEditId && !name) { toast('Enter a name, e.g. your company\'s fund'); return; }
  if (!(you > 0) && !(emp > 0)) { toast('Enter what you or your employer put in'); return; }
  // A new fund gets its id here, so the second entry can name it even when both are queued offline
  var hid = pvdEditId || newClientId('H'), first = !pvdEditId;
  var calls = [];
  [['you', you], ['employer', emp]].forEach(function(x) {
    if (!(x[1] > 0)) return;
    var p = { action: 'addHoldingTxn', type: 'buy', amount: x[1], contributor: x[0], date: date, note: note, id: newClientId('X') };
    if (first) { p.holding = { id: hid, name: name, kind: 'pvd', unit: 'baht' }; first = false; } else p.holdingId = hid;
    calls.push(p);
  });
  var btn = document.getElementById('pvd-save'), queued = false; btn.textContent = 'Saving…';
  calls.reduce(function(prev, p) {
    return prev.then(function(ok) {
      if (!ok) return false;
      return api(p).then(function(res){ if (res.queued) queued = true; if (!res.ok) { apiError(res); return false; } return true; });
    });
  }, Promise.resolve(true)).then(function(ok) {
    btn.textContent = 'Save';
    if (!ok) return;
    closeModal('pvd-modal');
    if (queued) { toast(OFFLINE_SAVED, 4000); return; }
    toast('Saved');
    openHoldingId = hid;
    loadAll().then(function(){ if (holdingById(hid)) openHolding(hid); });
  }).catch(function(){ btn.textContent = 'Save'; toast('Needs a connection'); });
}
