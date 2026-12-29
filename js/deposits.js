// Wealth Planner — fixed deposits: the detail screen's figures and the Renew form (src/22_deposits.gs, src/10_holdings.gs).
// A deposit's quantity is its balance (฿1 a unit); its cost is your own money in it. Interest added at a renewal, or
// earned before you added the deposit here, is in the balance but not in the cost, so it shows as profit.
// Loaded as a plain <script>: functions are global.

function depositRound(n) { return Math.round(n * 100) / 100; }
function depositStats(h) {
  var earlier = depositRound(h.quantity - h.cost);
  return [
    ['Deposited', fmtMoney(h.cost), earlier > 0 ? 'balance ' + fmtMoney(h.quantity) + ' with earlier interest' : h.depositStart ? 'since ' + fmtDateY(h.depositStart) : ''],
    ['Value today', fmtMoney(h.value), plHtml(depositRound(h.value - h.quantity), 0) + ' interest this term'],
    ['Interest rate', h.interestRate ? h.interestRate + '% a year' : '—', 'simple interest, ' + (h.taxFree ? 'tax-free' : 'before 15% tax')],
    [h.matured ? 'Matured' : 'Matures', h.maturityDate ? fmtDateY(h.maturityDate) : '—', h.maturityPrice ? 'worth ' + fmtMoney(depositRound(h.quantity * h.maturityPrice)) : ''],
    ['Bank', h.bank ? recEsc(h.bank) : '—', ''],
    ['Total profit', plHtml(depositRound(h.unrealized + h.realized), 0), 'all interest so far']
  ];
}
// A renewal in the history: what the term that ended paid
function renewalTxnHtml(t) {
  return '<div class="hd-txn"><div><div class="t">Renewed · interest added</div><div class="d">' + fmtDateY(t.date) + ' · term at ' + (t.termRate ? t.termRate + '% a year' : 'no rate') + '</div></div>' +
    '<div class="a">+' + fmtMoney(t.quantity) + '</div><button title="Delete" onclick="deleteHoldingTxn(\'' + escQ(t.id) + '\')">✕</button></div>';
}

// ── Renew ──
function addMonthsStr(str, n) {                       // 31 Aug + 6 months → 28 Feb (the month's last day)
  var p = str.split('-'), m = parseInt(p[1], 10) - 1 + n, y = parseInt(p[0], 10) + Math.floor(m / 12), mo = (m % 12 + 12) % 12;
  return y + '-' + pad(mo + 1) + '-' + pad(Math.min(parseInt(p[2], 10), new Date(y, mo + 1, 0).getDate()));
}
// The next term is as long as the one that ended: whole months when it was about that, else the same number of days
function nextMaturity(h) {
  if (!h.termStart || h.termStart >= h.maturityDate) return '';
  var days = Math.round((Date.parse(h.maturityDate) - Date.parse(h.termStart)) / 86400000), months = Math.round(days / 30.44);
  var whole = months > 0 && Math.abs((Date.parse(addMonthsStr(h.termStart, months)) - Date.parse(h.maturityDate)) / 86400000) <= 4;
  return whole ? addMonthsStr(h.maturityDate, months) : addDaysStr(h.maturityDate, days);
}
// What the term should have paid: after the 15% tax unless the deposit is tax-free
function expectedInterest(h) { return depositRound(h.quantity * ((h.maturityPrice || 1) - 1) * (h.taxFree ? 1 : 0.85)); }
function openRenew(id) {
  var h = holdingById(id);
  if (!h) { toast('Not loaded yet — refresh'); return; }
  openHoldingId = id;
  closeModal('holding-modal');
  document.getElementById('rn-title').textContent = 'Renew · ' + h.name;
  document.getElementById('rn-interest').value = expectedInterest(h) || '';
  document.getElementById('rn-rate').value = h.interestRate || '';
  document.getElementById('rn-maturity').value = nextMaturity(h);
  renewHint();
  openModal('renew-modal');
}
function renewHint() {
  var h = holdingById(openHoldingId); if (!h) return;
  var i = parseFloat(document.getElementById('rn-interest').value) || 0;
  document.getElementById('rn-hint').textContent = 'The term that ended ' + fmtDateY(h.maturityDate) + '. The interest filled in is an estimate' + (h.taxFree ? '' : ' after 15% tax') +
    ': change it to the amount on your statement. New balance: ' + fmtMoney(depositRound(h.quantity + i)) + '.';
}
function saveRenew() {
  var h = holdingById(openHoldingId); if (!h) return;
  var raw = document.getElementById('rn-interest').value.trim(), i = parseFloat(raw), next = document.getElementById('rn-maturity').value;
  if (!raw || !(i >= 0)) { toast('Enter the interest paid (0 if none)'); return; }
  if (!next || next <= h.maturityDate) { toast('The next maturity date should be after ' + fmtDateY(h.maturityDate)); return; }
  var btn = document.getElementById('rn-save'), id = h.id; btn.disabled = true;
  api({ action: 'renewDeposit', id: newClientId('X'), holdingId: id, termEnd: h.maturityDate, interest: i, interestRate: document.getElementById('rn-rate').value, maturityDate: next }).then(function(res) {
    btn.disabled = false;
    if (!res.ok) { apiError(res); return; }
    closeModal('renew-modal'); toast('Renewed');
    return loadAll().then(function(){ if (holdingById(id)) openHolding(id); });
  }).catch(function(){ btn.disabled = false; toast('Needs a connection'); });
}
