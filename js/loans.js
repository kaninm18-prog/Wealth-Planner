// Wealth Planner — loans and the debt planner (home screen section, monthly card, loan screen).
// The backend keeps the loans and each month's row (src/23_loans.gs); the planner's maths is js/loancalc.js.
// Each payment day a card waits on the home screen, pre-filled with the month's interest, payment and new balance:
// check it against the bank's statement, correct what differs, then Add (or Skip). Loans lower net worth in this app
// only (they are not sent to Money Tracker). A loan linked to a property shows that property's equity.
// Loaded as a plain <script>: functions are global so onclick="..." handlers work.

var loanData = null;            // from bootstrap; null = a backend without loans
var openLoanId = null;          // the loan whose screen is open ('' = a new one)
var loanPlan = { lump: '', extra: '', atMonth: '', newRate: '', fee: '' };   // the what-if inputs (memory only)

function setLoans(d) { loanData = d && d.ok ? d : null; }
function clearLoans() { loanData = null; openLoanId = null; loanPlan = { lump: '', extra: '', atMonth: '', newRate: '', fee: '' }; }
function activeLoans() { return loanData ? loanData.loans.filter(function(l){ return l.status === 'active'; }) : []; }
function loansTotal() { return loanData ? loanData.total || 0 : 0; }
function loanById(id) { return loanData ? loanData.loans.filter(function(l){ return l.id === id; })[0] || null : null; }
function propertyHoldings() { return holdings.filter(function(h){ return h.kind === 'property' && h.quantity > 0; }); }
// What is still owed on a property (its active loans)
function propertyDebt(hid) { return activeLoans().filter(function(l){ return l.propertyId === hid; }).reduce(function(a, l){ return a + l.balance; }, 0); }
// Properties marked "counts for retirement": their equity (value − loans), never below 0
function retirementPropertyEquity() {
  return propertyHoldings().filter(function(h){ return h.forRetirement; })
    .reduce(function(a, h){ return a + Math.max(0, h.value - propertyDebt(h.id)); }, 0);
}
function loanMonthsLabel(n) { var y = Math.floor(n / 12), m = n % 12; return (y ? y + ' yr' + (y > 1 ? 's' : '') : '') + (y && m ? ' ' : '') + (m ? m + ' mo' : (y ? '' : '0 mo')); }
function loanMonthName(ym) { var p = ym.split('-'); return SHORT_MON[parseInt(p[1], 10) - 1] + ' ' + p[0]; }

// ── home screen ──
function renderLoans() {
  var el = document.getElementById('loans-section');
  if (!el || !loaded) return;
  if (!loanData) { el.innerHTML = ''; return; }
  var list = loanData.loans, html = '<div class="acc-page-section-header">🏠 Loans</div>';
  list.filter(function(l){ return l.pending; }).forEach(function(l){ html += loanCardHtml(l); });
  if (!list.length) html += '<div class="hold-sub" style="padding:4px 2px 10px">Add a mortgage or other loan to see what is left to pay, when it will be paid off, and what paying extra or refinancing would save. Loans lower your net worth here; Money Tracker is not changed.</div>';
  list.forEach(function(l) {
    var s = l.status === 'active' && l.balance > 0 ? LoanCalc.schedule(l.balance, l.rate, l.payment) : null;
    var prop = l.propertyId ? holdingById(l.propertyId) : null;
    html += '<div class="hold-card' + (l.status === 'active' ? '' : ' loan-closed') + '" onclick="openLoan(\'' + escQ(l.id) + '\')">' +
      '<div class="hold-icon">🏦</div><div style="min-width:0"><div class="hold-name">' + recEsc(l.name) + (l.status === 'active' ? '' : ' <span class="pending-badge">closed</span>') + '</div>' +
      '<div class="hold-sub">' + l.rate + '% · ' + fmtMoney(l.payment) + ' a month' + (s && s.ok ? ' · paid off ' + loanMonthName(LoanCalc.addMonthsStr(l.balanceDate, s.months)) : s ? ' · <span class="pl-neg">' + recEsc(s.reason) + '</span>' : '') +
        (prop ? ' · ' + recEsc(prop.name) : '') + '</div></div>' +
      '<div><div class="hold-val">−' + fmtMoney(l.balance) + '</div><div class="hold-pl">as of ' + fmtDate(l.balanceDate) + '</div></div></div>';
  });
  html += '<button class="btn btn-ghost hold-add" onclick="openLoan(\'\')">+ Add loan</button>';
  el.innerHTML = html;
}
// The month's card: pre-filled, every figure can be corrected before Add
function loanCardHtml(l) {
  var p = l.pending, k = escQ(l.id);
  return '<div class="loan-due" id="ld-' + escAttr(l.id) + '"><div class="loan-due-t">🏦 ' + recEsc(l.name) + ' · payment of ' + fmtDateY(p.date) +
    (p.waiting > 1 ? ' <span class="pending-badge">' + p.waiting + ' months waiting</span>' : '') + '</div>' +
    '<div class="pf-note" style="margin:2px 0 8px">' + (p.fromMoney
      ? 'From your Money Tracker salary of ' + fmtDateY(p.fromMoney.date) + ': the payment' + (p.fromMoney.interestKnown ? ' and the interest the company paid' : ' (the interest is estimated at ' + l.rate + '%)') + '.'
      : 'Pre-filled from ' + fmtMoney(l.balance) + ' at ' + l.rate + '%.') + ' Check it against the bank\'s statement and correct what differs.</div>' +
    '<div class="loan-due-grid">' +
      '<div class="form-group"><label class="form-label">Payment</label><input type="number" class="form-control" id="ld-pay-' + escAttr(l.id) + '" inputmode="decimal" step="any" value="' + p.payment + '" oninput="loanCardCalc(\'' + k + '\')"></div>' +
      '<div class="form-group"><label class="form-label">Interest</label><input type="number" class="form-control" id="ld-int-' + escAttr(l.id) + '" inputmode="decimal" step="any" value="' + p.interest + '" oninput="loanCardCalc(\'' + k + '\')"></div>' +
      '<div class="form-group"><label class="form-label">Balance after</label><input type="number" class="form-control" id="ld-bal-' + escAttr(l.id) + '" inputmode="decimal" step="any" value="' + p.balance + '"></div>' +
    '</div><div class="btn-row"><button class="btn btn-primary btn-sm" onclick="addLoanMonth(\'' + k + '\')">Add</button>' +
    '<button class="btn btn-ghost btn-sm" onclick="skipLoanMonth(\'' + k + '\')">Skip this month</button></div></div>';
}
// Changing the payment or interest moves the new balance (until the balance itself is typed)
function loanCardCalc(id) {
  var l = loanById(id); if (!l) return;
  var g = function(x){ return parseFloat(document.getElementById('ld-' + x + '-' + id).value) || 0; };
  document.getElementById('ld-bal-' + id).value = Math.max(0, Math.round((l.balance + g('int') - g('pay')) * 100) / 100);
}
function addLoanMonth(id) {
  var l = loanById(id); if (!l || !l.pending) return;
  var v = function(x){ return document.getElementById('ld-' + x + '-' + id).value; };
  if (v('bal') === '') { toast('Enter the balance after this payment'); return; }
  loanCall({ action: 'addLoanPayment', id: newClientId('LP'), loanId: id, kind: 'payment', date: l.pending.date,
    payment: v('pay'), interest: v('int'), balance: v('bal') }, 'Payment added');
}
function skipLoanMonth(id) {
  var l = loanById(id); if (!l || !l.pending) return;
  if (!confirm('Skip ' + fmtDateY(l.pending.date) + '? The balance stays ' + fmtMoney(l.balance) + '.')) return;
  loanCall({ action: 'addLoanPayment', id: newClientId('LP'), loanId: id, kind: 'skip', date: l.pending.date }, 'Skipped');
}
function loanCall(payload, okMsg) {
  return api(payload).then(function(res) {
    if (!res || !res.ok) { apiError(res); return null; }
    toast(okMsg);
    return loadAll().then(function(){ if (openLoanId) { if (loanById(openLoanId)) openLoan(openLoanId); else closeModal('loan-modal'); } return res; });
  }).catch(function(){ toast('Needs a connection'); return null; });
}

// ── the loan screen: planner + settings ──
function openLoan(id) {
  if (!loanData) { toast('Loans need the latest backend: deploy it, then reload'); return; }
  var l = id ? loanById(id) : null;
  openLoanId = l ? l.id : '';
  document.getElementById('ln-title').textContent = l ? '🏦 ' + l.name : 'Add loan';
  document.getElementById('ln-body').innerHTML = l ? loanDetailHtml(l) : '';
  var sel = document.getElementById('ln-property');
  sel.innerHTML = '<option value="">— none —</option>' + propertyHoldings().map(function(h){ return '<option value="' + escAttr(h.id) + '">' + recEsc(h.name) + '</option>'; }).join('');
  var set = function(k, v){ document.getElementById('ln-' + k).value = v === undefined || v === null ? '' : v; };
  set('name', l ? l.name : ''); set('lender', l ? l.lender : ''); set('property', l ? l.propertyId : '');
  set('balance', l ? l.startBalance : ''); set('date', l ? l.startDate : todayStr()); set('rate', l ? l.rate : '');
  set('payment', l ? l.payment : ''); set('day', l ? l.paymentDay : ''); set('end', l ? l.endDate : ''); set('note', l ? l.note : '');
  document.getElementById('ln-closed').checked = !!(l && l.status === 'closed');
  document.getElementById('ln-start-hint').textContent = l && l.payments.length
    ? 'The starting balance: later months come from the payments below. To change today\'s balance, use Correct the balance.'
    : 'What you owe on this date (from the bank\'s statement). The first card comes on the next payment day.';
  document.getElementById('ln-delete').style.display = l ? '' : 'none';
  document.getElementById('ln-settings-title').style.display = l ? '' : 'none';
  openModal('loan-modal');
  if (l) renderLoanPlan();
}
function loanDetailHtml(l) {
  var s = l.balance > 0 ? LoanCalc.schedule(l.balance, l.rate, l.payment) : null, prop = l.propertyId ? holdingById(l.propertyId) : null;
  var stats = [
    ['Balance', fmtMoney(l.balance), 'as of ' + fmtDateY(l.balanceDate)],
    ['Rate · payment', l.rate + '% · ' + fmtMoney(l.payment), 'a month, on day ' + l.paymentDay],
    ['Paid off', s && s.ok ? loanMonthName(LoanCalc.addMonthsStr(l.balanceDate, s.months)) : l.balance > 0 ? '—' : 'Paid off', s && s.ok ? 'in ' + loanMonthsLabel(s.months) : (s ? s.reason : '')],
    ['Interest still to pay', s && s.ok ? fmtMoney(s.totalInterest) : '—', s && s.ok ? 'at today\'s rate and payment' : '']
  ];
  if (prop) stats.push(['Equity in ' + recEsc(prop.name), fmtMoney(prop.value - propertyDebt(prop.id)), fmtMoney(prop.value) + ' value − ' + fmtMoney(propertyDebt(prop.id)) + ' owed']);
  stats.push(['Paid so far', fmtMoney(l.paidTotal), fmtMoney(l.paidInterest) + ' of it interest']);
  var html = '<div class="hd-grid">' + stats.map(function(x) {
    return '<div class="hd-stat"><div class="l">' + x[0] + '</div><div class="v">' + x[1] + '</div><div class="s">' + x[2] + '</div></div>';
  }).join('') + '</div>';
  if (l.endDate && s && s.ok) {
    var plannedEnd = l.endDate.substring(0, 7), payoff = LoanCalc.addMonthsStr(l.balanceDate, s.months);
    html += '<div class="pf-note">' + (payoff <= plannedEnd ? 'Ahead of the contract end (' + loanMonthName(plannedEnd) + ').' : 'Later than the contract end (' + loanMonthName(plannedEnd) + '): the bank may ask for more each month.') + '</div>';
  }
  if (l.balance > 0 && l.status === 'active') html += '<div class="card" style="margin-top:12px"><div class="card-title">What if</div><div class="loan-plan">' +
    loanPlanInput('lump', 'Pay a lump sum now (฿)', 'e.g. 500000') +
    loanPlanInput('extra', 'Pay extra each month (฿)', 'e.g. 5000') +
    loanPlanInput('atMonth', 'From month (e.g. when the fixed rate ends)', 'e.g. 36') +
    loanPlanInput('newRate', 'New rate from then (%)', 'e.g. 4.5') +
    loanPlanInput('fee', 'Refinance fee (฿)', '0') + '</div><div id="ln-plan-out"></div></div>';
  html += '<div id="ln-schedule"></div>';
  html += '<div class="card"><div class="card-title">Payments <button class="pf-link" onclick="toggleLoanCorrect()">Correct the balance</button></div>' +
    '<div id="ln-correct" style="display:none"><div class="loan-due-grid">' +
      '<div class="form-group"><label class="form-label">Date</label><input type="date" class="form-control" id="ln-cdate" value="' + todayStr() + '"></div>' +
      '<div class="form-group"><label class="form-label">Balance (from the bank)</label><input type="number" class="form-control" id="ln-cbal" inputmode="decimal" step="any"></div>' +
      '</div><button class="btn btn-primary btn-sm" style="width:auto;margin-bottom:8px" onclick="correctLoan()">Save balance</button></div>' +
    (l.payments.length ? l.payments.slice(0, 24).map(function(p) {
      return '<div class="hd-txn"><div><div class="t">' + (p.note === 'skipped' ? 'Skipped' : p.payment ? 'Paid ' + fmtMoney(p.payment) : 'Balance set') + '</div>' +
        '<div class="d">' + fmtDateY(p.date) + (p.interest ? ' · interest ' + fmtMoney(p.interest) : '') + (p.note && p.note !== 'skipped' ? ' · ' + recEsc(p.note) : '') + '</div></div>' +
        '<div class="a">' + fmtMoney(p.balance) + '<div class="d">left</div></div>' +
        '<button title="Delete" onclick="deleteLoanRow(\'' + escQ(p.id) + '\')">✕</button></div>';
    }).join('') : '<div class="hold-sub">No payments yet. Each payment day a card on the home screen asks for that month.</div>') + '</div>';
  return html;
}
function loanPlanInput(k, label, ph) {
  return '<div class="form-group"><label class="form-label">' + label + '</label><input type="number" class="form-control" id="lp-' + k + '" inputmode="decimal" step="any" placeholder="' + ph + '" value="' + escAttr(loanPlan[k]) + '" oninput="loanPlanInputChanged(\'' + k + '\', this.value)"></div>';
}
function loanPlanInputChanged(k, v) { loanPlan[k] = v; renderLoanPlan(); }
// With a lump sum, the other way to use it: the same payoff date and a lower payment (the bank recalculates it)
function lumpKeepTermHtml(l, o) {
  if (o.lump >= l.balance) return '<div class="pf-note">That pays it off now.</div>';
  var k = LoanCalc.lumpKeepTerm(l.balance, l.rate, l.payment, o.lump);
  if (!k.ok) return '';
  return '<div class="pf-note">Above, the payment stays ' + fmtMoney(l.payment) + (o.extra || o.atMonth ? ' (with your other changes)' : '') +
    ' and it ends sooner. Or keep the same end date: the lump sum alone brings the payment to about <b>' + fmtMoney(k.payment) + '</b> a month and saves ' + fmtMoney(k.savedInterest) + ' of interest.</div>';
}
// After the loan screen is in the page: the what-if results and the year-by-year schedule
function renderLoanPlan() {
  var l = loanById(openLoanId), out = document.getElementById('ln-plan-out');
  if (!l) return;
  var o = { lump: Math.max(0, parseFloat(loanPlan.lump) || 0), extra: parseFloat(loanPlan.extra) || 0, fee: parseFloat(loanPlan.fee) || 0 };
  var at = parseInt(loanPlan.atMonth, 10), nr = parseFloat(loanPlan.newRate);
  if (at > 0 && isFinite(nr)) { o.atMonth = at; o.newRate = nr; }
  var changed = o.lump || o.extra || o.atMonth;
  var sc = changed ? LoanCalc.whatIf(l.balance, l.rate, l.payment, o) : null;
  if (out) {
    if (!changed) out.innerHTML = '<div class="pf-note" style="margin-top:0">Try a lump sum now, paying extra each month, or a new rate from a month on (when a fixed rate ends, or a refinance with its fee).</div>';
    else if (!sc.ok) out.innerHTML = '<div class="pf-note pl-neg" style="margin-top:0">' + recEsc((sc.scenario && sc.scenario.reason) || (sc.base && sc.base.reason) || 'Not possible') + '</div>';
    else out.innerHTML = '<div class="bm-row"><span>Interest ' + (sc.savedInterest >= 0 ? 'saved' : 'extra') + (o.fee ? ' (after the fee)' : '') + '</span><b class="' + plClass(sc.savedInterest) + '">' + fmtMoney(Math.abs(sc.savedInterest)) + '</b></div>' +
      '<div class="bm-row"><span>Paid off</span><b>' + loanMonthName(LoanCalc.addMonthsStr(l.balanceDate, sc.scenario.months)) +
        (sc.savedMonths ? ' <span class="' + plClass(sc.savedMonths) + '">(' + loanMonthsLabel(Math.abs(sc.savedMonths)) + (sc.savedMonths > 0 ? ' sooner' : ' later') + ')</span>' : '') + '</b></div>' +
      '<div class="bm-row"><span>Interest still to pay</span><b>' + fmtMoney(sc.scenario.totalInterest) + ' <span class="pr-s">vs ' + fmtMoney(sc.base.totalInterest) + '</span></b></div>' +
      (o.lump ? lumpKeepTermHtml(l, o) : '');
  }
  var sEl = document.getElementById('ln-schedule');
  if (!sEl) return;
  var s = sc && sc.ok ? sc.scenario : LoanCalc.schedule(l.balance, l.rate, l.payment, o);
  if (!s.ok || !s.rows.length) { sEl.innerHTML = ''; return; }
  var years = {}, order = [];
  s.rows.forEach(function(r) {
    var y = LoanCalc.addMonthsStr(l.balanceDate, r.n).substring(0, 4);
    if (!years[y]) { years[y] = { paid: 0, interest: 0, principal: 0, end: 0 }; order.push(y); }
    years[y].paid += r.payment; years[y].interest += r.interest; years[y].principal += r.principal; years[y].end = r.balance;
  });
  sEl.innerHTML = '<div class="card"><div class="card-title">Schedule' + (changed ? ' (with the what-if)' : '') + '</div><div class="rt-table-wrap"><table class="rt-table"><thead><tr><th>Year</th><th>Paid</th><th>Interest</th><th>Left</th></tr></thead><tbody>' +
    order.map(function(y){ var v = years[y]; return '<tr><td>' + y + '</td><td>' + fmtMoney(Math.round(v.paid)) + '</td><td>' + fmtMoney(Math.round(v.interest)) + '</td><td>' + fmtMoney(Math.round(v.end)) + '</td></tr>'; }).join('') +
    '</tbody></table></div></div>';
}
function toggleLoanCorrect() { var b = document.getElementById('ln-correct'); b.style.display = b.style.display === 'none' ? '' : 'none'; }
function correctLoan() {
  var d = document.getElementById('ln-cdate').value, b = document.getElementById('ln-cbal').value;
  if (!d || b === '') { toast('Enter the date and the balance'); return; }
  loanCall({ action: 'addLoanPayment', id: newClientId('LP'), loanId: openLoanId, kind: 'correct', date: d, balance: b }, 'Balance saved');
}
function deleteLoanRow(id) {
  if (!confirm('Delete this row? The balance goes back to the one before it.')) return;
  loanCall({ action: 'deleteLoanPayment', id: id }, 'Deleted');
}
function saveLoanForm() {
  var g = function(k){ return document.getElementById('ln-' + k).value; };
  var l = openLoanId ? loanById(openLoanId) : null;
  var payload = { action: 'saveLoan', id: openLoanId || newClientId('L'), name: g('name').trim(), lender: g('lender').trim(), propertyId: g('property'),
    startBalance: g('balance'), startDate: g('date'), rate: g('rate'), payment: g('payment'), paymentDay: g('day'), endDate: g('end'),
    note: g('note').trim(), status: document.getElementById('ln-closed').checked ? 'closed' : 'active' };
  if (l) payload.rowIndex = l.rowIndex;
  var isNew = !openLoanId;
  loanCall(payload, 'Saved').then(function(res){ if (res && isNew) { openLoanId = res.id; if (loanById(res.id)) openLoan(res.id); } });
}
function deleteLoanForm() {
  var l = loanById(openLoanId);
  if (!l || !confirm('Delete "' + l.name + '" and all its payments?')) return;
  api({ action: 'deleteLoan', id: l.id }).then(function(res) {
    if (!res || !res.ok) { apiError(res); return; }
    openLoanId = null; closeModal('loan-modal'); toast('Deleted'); loadAll();
  }).catch(function(){ toast('Needs a connection'); });
}

// ── a property: its loan and equity, and whether it counts for retirement ──
function propertyLoanHtml(h) {
  var ls = activeLoans().filter(function(l){ return l.propertyId === h.id; }), debt = propertyDebt(h.id);
  var html = ls.length ? '<div class="card" style="margin-top:12px"><div class="card-title">Loan</div>' + ls.map(function(l) {
      return '<div class="bm-row" style="cursor:pointer" onclick="closeModal(\'holding-modal\');openLoan(\'' + escQ(l.id) + '\')"><span>🏦 ' + recEsc(l.name) + '</span><b>−' + fmtMoney(l.balance) + '</b></div>';
    }).join('') + '<div class="bm-row"><span><b>Equity</b></span><b>' + fmtMoney(h.value - debt) + '</b></div></div>' : '';
  return html + '<label class="rt-chk" style="margin-top:10px"><input type="checkbox"' + (h.forRetirement ? ' checked' : '') + ' onchange="setPropertyRetirement(\'' + escQ(h.id) + '\', this.checked)"> Counts for retirement</label>' +
    '<div class="pf-note" style="margin-top:2px">On for a rental or a place you will sell; off for the home you live in. Its equity (value − loan) is then part of the Retirement tab\'s invested assets.</div>';
}
function setPropertyRetirement(id, on) {
  holdingCall({ action: 'updateHolding', id: id, forRetirement: on }, on ? 'Counts for retirement' : 'Not counted for retirement');
}
