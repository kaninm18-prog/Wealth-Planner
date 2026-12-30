// Wealth Planner — Portfolio → Retirement: will the money last? From the "Retirement planner" prototype.
// The maths is in js/retire.js (RetireCalc). Named scenarios are saved in the sheet (RetirementScenarios tab);
// the inputs being edited are kept in memory only and emptied on lock (clearAppData).
// "Invested assets" is either the app's own total (investments + broker cash; things like a car or bags are not
// counted, nor the provident fund) or a number typed in. "Provident fund" is the app's provident fund (js/pvd.js),
// once there is one, or a number typed in. A planning estimate, not advice: it shows what the inputs lead to.
// Loaded as a plain <script>: functions are global so onclick="..." handlers work.

var RT_DEF = { age: 35, retireAge: 60, lifeAge: 90, spend: 50000, income: 0, inflation: 3, assets: 0, pf: 1200000,
  saving: 0, saveUp: 0, retPre: 6, retPost: 4, assetsFromApp: true, pfFromApp: true };
var RT_FIELDS = [
  ['You', [['age', 'Age now', '', 'yrs'], ['retireAge', 'Retire at', '', 'yrs'], ['lifeAge', 'Plan until age', 'How long the money must last', 'yrs']]],
  ['Spending in retirement', [['spend', 'Monthly spending', "In today's baht", '฿'], ['income', 'Other monthly income', "Pension, rent, in today's baht", '฿'],
    ['inflation', 'Inflation', 'Yearly rise in prices', '%']]],
  ['Money you have now', [['assets', 'Invested assets', '', '฿'], ['pf', 'Provident fund', 'Current balance', '฿']]],
  ['Saving from now on', [['saving', 'Monthly saving', 'Everything you invest, provident fund included', '฿'], ['saveUp', 'Raise saving each year', 'By this much a year', '%']]],
  ['Returns', [['retPre', 'Before retiring', 'Yearly, after fees', '%'], ['retPost', 'After retiring', 'Usually lower, a safer mix', '%']]]
];
var retireScenarios = null;     // from bootstrap; null = a backend without the planner
var retireIn = null;            // the inputs being edited (memory only)
var retirePick = null;          // the tapped bar in "Saving each year"
var retireCmp = {};             // scenario ids ticked for Compare
var retireSaving = false;

function setRetirement(list) { retireScenarios = Array.isArray(list) ? list : null; }
function clearRetirement() { retireScenarios = null; retireIn = null; retirePick = null; retireCmp = {}; retireSaving = false; }

// Investments + broker cash: what could pay for retirement (assets such as a car or bags are left out). The provident
// fund has its own input, so it is taken out here (else it would count twice).
// Properties marked "counts for retirement" add their equity (value − loan): js/loans.js.
function appInvestTotal() { return Math.round((holdingTotals.investments || 0) + brokerCashThb() - pvdTotal() + retirementPropertyEquity()); }
function rtPfFromApp(o) { return !!o.pfFromApp && pvdHoldings().length > 0; }
function rtCopy(o) { var x = {}; Object.keys(o).forEach(function(k){ x[k] = o[k]; }); return x; }
function rtWithDefaults(o) { var x = rtCopy(RT_DEF); Object.keys(o || {}).forEach(function(k){ x[k] = o[k]; }); return x; }
// The inputs for the maths: "from the app" takes today's total
function rtValues(o) { var x = rtCopy(o); if (x.assetsFromApp) x.assets = appInvestTotal(); if (rtPfFromApp(x)) x.pf = pvdTotal(); return x; }

function rtBaht(n, step) {
  if (!isFinite(n)) return '–';
  step = step || 1000;
  var v = Math.round(n / step) * step;
  return (v < 0 ? '−฿' : '฿') + Math.abs(v).toLocaleString('en-US');
}
function rtShort(n) {
  if (!isFinite(n)) return '–';
  var a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e6) return s + '฿' + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e3) return s + '฿' + Math.round(a / 1e3) + 'k';
  return s + '฿' + Math.round(a);
}
function rtAge(a) { var y = Math.floor(a + 1e-9), m = Math.round((a - y) * 12); return m ? y + ' and ' + m + ' months' : '' + y; }

// ── the tab ──
function retirementHtml() {
  if (!retireIn) retireIn = rtWithDefaults(retireScenarios && retireScenarios.length ? retireScenarios[0].inputs : null);
  var html = '<div id="rt-hero"></div><div id="rt-charts"></div>';
  html += '<div class="card"><div class="card-title">Your plan <button class="pf-link" onclick="rtReset()">Starting values</button></div>' +
    RT_FIELDS.map(function(g) {
      return '<div class="rt-legend">' + g[0] + '</div><div class="rt-grid">' + g[1].map(rtFieldHtml).join('') + '</div>';
    }).join('') + '<div id="rt-err" class="rt-err"></div></div>';
  html += '<div id="rt-numbers"></div><div id="rt-whatif"></div><div id="rt-scen"></div><div id="rt-compare"></div>';
  html += '<div class="pf-note">A planning estimate, not financial advice. It assumes steady returns and inflation every year, saving at the end of each month, ' +
    'and spending taken at the start of each month, rising with inflation. Real markets go up and down, so leave room. Tax and fees are not modelled beyond the returns you enter.</div>';
  return html;
}
function rtFieldHtml(f) {
  var k = f[0], unit = f[3], v = retireIn[k], fromApp = (k === 'assets' && retireIn.assetsFromApp) || (k === 'pf' && rtPfFromApp(retireIn));
  var appV = k === 'pf' ? pvdTotal() : appInvestTotal();
  var inp = '<input type="number" class="form-control" id="rt-' + k + '" inputmode="decimal" step="any" value="' + (fromApp ? appV : (isFinite(v) ? v : '')) + '"' +
    (fromApp ? ' disabled' : '') + ' oninput="rtInput(\'' + k + '\', this.value)">';
  var hint = f[2];
  if (k === 'assets') hint = '<label class="rt-chk"><input type="checkbox" id="rt-fromapp"' + (fromApp ? ' checked' : '') + ' onchange="rtFromApp(this.checked)"> Use my Wealth Planner total</label>' +
    '<span>' + (fromApp ? 'Investments + broker cash' + (retirementPropertyEquity() ? ' + marked property equity' : '') + ', at today\'s prices' : 'Typed by you') + '</span>';
  if (k === 'pf' && pvdHoldings().length) hint = '<label class="rt-chk"><input type="checkbox" id="rt-pffromapp"' + (fromApp ? ' checked' : '') + ' onchange="rtPfApp(this.checked)"> Use my provident fund here</label>' +
    '<span>' + (fromApp ? 'Its latest balance' : 'Typed by you') + '</span>';
  return '<div class="form-group rt-field"><label class="form-label" for="rt-' + k + '">' + f[1] + '</label>' +
    '<div class="rt-in">' + (unit === '฿' ? '<i>฿</i>' : '') + inp + (unit !== '฿' ? '<i>' + unit + '</i>' : '') + '</div>' +
    (hint ? '<div class="rt-hint">' + hint + '</div>' : '') + '</div>';
}
function rtInput(k, val) { var v = parseFloat(val); retireIn[k] = isFinite(v) ? v : 0; rtUpdate(); }
function rtFromApp(on) {
  // switching to typed starts from today's total, so the number doesn't jump
  if (!on && retireIn.assetsFromApp) retireIn.assets = appInvestTotal();
  retireIn.assetsFromApp = on;
  renderPortfolio();
}
function rtPfApp(on) {
  if (!on && rtPfFromApp(retireIn)) retireIn.pf = pvdTotal();
  retireIn.pfFromApp = on;
  renderPortfolio();
}
function rtReset() { retireIn = rtCopy(RT_DEF); retirePick = null; renderPortfolio(); }

// Called after the tab's HTML is in the page, and on every change of an input
function rtUpdate() {
  if (!document.getElementById('rt-hero')) return;
  var o = rtValues(retireIn), e = RetireCalc.check(o);
  document.getElementById('rt-err').textContent = e;
  if (e) return;
  var r = RetireCalc.planPct(o);
  if (retirePick !== null && retirePick >= r.yearly.length) retirePick = null;
  var verdict = r.gap > 0
    ? '<div class="rt-verdict bad">Short by ' + rtShort(r.gap) + ' at ' + o.retireAge + '</div><div class="pf-hero-s">' +
      (r.runOut !== null ? 'On your current saving the money lasts until about age ' + rtAge(r.runOut) + '. ' : '') +
      'Saving ' + rtBaht(r.needed, 100) + ' a month from now closes the gap.</div>'
    : '<div class="rt-verdict good">On track, ' + rtShort(-r.gap) + ' to spare</div><div class="pf-hero-s">Your money should last past age ' + o.lifeAge +
      ', with about ' + rtShort(r.leftover) + ' left then.</div>';
  document.getElementById('rt-hero').innerHTML = '<div class="pf-hero">' + verdict + '</div><div class="hd-grid" style="margin-bottom:12px">' +
    [['Target at retirement', rtShort(r.target)], ["You'll have", rtShort(r.projected)], ['Saving needed a month', rtBaht(r.needed, 100)], ['You save now', rtBaht(o.saving, 100)]]
      .map(function(x){ return '<div class="hd-stat"><div class="l">' + x[0] + '</div><div class="v">' + x[1] + '</div></div>'; }).join('') + '</div>';
  document.getElementById('rt-charts').innerHTML =
    '<div class="card"><div class="card-title">Money by age</div>' + rtBalanceSvg(o, r) +
      '<div class="pf-note">Growing until you retire, then paying for your spending. The red mark at retirement is the target.</div></div>' +
    '<div class="card"><div class="card-title">Saving each year</div><div class="rt-sum">' + rtYearSummary(o, r) + '</div>' + rtYearlySvg(r) +
      '<div class="pf-note"><span class="rt-key put"></span>What you put in that year <span class="rt-key earn"></span>What your investments earned. Tap a bar for its figures.</div></div>';
  var rows = [
    ['Spending a month at ' + o.retireAge, rtBaht(r.spendAtRet, 100), '', 'in future baht, after ' + r.years + ' years of inflation'],
    o.income ? ['Other income a month at ' + o.retireAge, rtBaht(r.incomeAtRet, 100)] : null,
    ['Taken from savings each month', rtBaht(r.withdraw, 100)],
    ['Target at retirement', rtBaht(r.target)],
    ['25 times yearly spending, for reference', rtBaht(r.rule25)],
    ['Money now, all in', rtBaht(r.start)],
    ["You'll have at " + o.retireAge, rtBaht(r.projected)],
    ["That in today's baht", rtBaht(r.projectedToday)],
    [r.gap > 0 ? 'Gap' : 'Spare', rtBaht(Math.abs(r.gap)), r.gap > 0 ? 'pl-neg' : 'pl-pos'],
    ['Saving needed a month', rtBaht(r.needed, 100)],
    ['More than you save now', rtBaht(r.extra, 100), r.extra > 0 ? 'pl-neg' : 'pl-pos'],
    ['Money lasts until', r.runOut === null ? 'Past ' + o.lifeAge : 'About ' + rtAge(r.runOut), r.runOut === null ? 'pl-pos' : 'pl-neg']
  ].filter(Boolean);
  document.getElementById('rt-numbers').innerHTML = '<div class="card"><div class="card-title">The numbers</div>' + rows.map(function(x) {
    return '<div class="bm-row"><span>' + recEsc(x[0]) + (x[3] ? '<br><span class="pr-s">' + recEsc(x[3]) + '</span>' : '') + '</span><b class="' + (x[2] || '') + '">' + recEsc(x[1]) + '</b></div>';
  }).join('') + '</div>';
  var wi = RetireCalc.whatIf(o), max = Math.max.apply(null, [1].concat(wi.map(function(w){ return w.r && isFinite(w.r.needed) ? w.r.needed : 0; })));
  document.getElementById('rt-whatif').innerHTML = '<div class="card"><div class="card-title">What if</div><div class="rt-table-wrap"><table class="rt-table">' +
    '<thead><tr><th>Change</th><th>Saving needed</th><th>Gap</th></tr></thead><tbody>' + wi.map(function(w, i) {
      if (!w.r) return '<tr><td>' + recEsc(w.label) + '</td><td>–</td><td>–</td></tr>';
      return '<tr' + (i ? '' : ' class="rt-first"') + '><td>' + recEsc(w.label) + '<div class="al-bar rt-bar"><div class="al-fill" style="width:' +
        (isFinite(w.r.needed) ? (w.r.needed / max * 100).toFixed(1) : 100) + '%"></div></div></td><td>' + rtBaht(w.r.needed, 100) + '</td><td>' + rtShort(w.r.gap) + '</td></tr>';
    }).join('') + '</tbody></table></div><div class="pf-note">Each row changes one input from what you have now. A negative gap means money to spare.</div></div>';
  rtCompareRender();                     // not the scenario list: its name box keeps what is being typed
}
function rtYearSummary(o, r) {
  var ys = r.yearly;
  if (!ys.length) return '';
  var put = 0, earn = 0;
  ys.forEach(function(y){ put += y.saved; earn += y.growth; });
  return 'Over ' + r.years + ' years you put in ' + rtShort(put) + ' and your investments earn ' + rtShort(earn) + '. ' +
    (ys[0].saved ? 'You start at ' + rtBaht(ys[0].saved / 12, 100) + ' a month and end at ' + rtBaht(o.saving * Math.pow(1 + o.saveUp / 100, ys.length - 1), 100) + ' a month.'
                 : 'Monthly saving is 0, so all the growth comes from the money you have now.');
}

// ── charts (fixed viewBox, scaled to the card's width) ──
function rtAxisStep(max, steps) { for (var i = 0; i < steps.length; i++) if (max / steps[i] <= 5) return steps[i]; return steps[steps.length - 1]; }
function rtBalanceSvg(o, r) {
  var W = 340, H = 180, L = 34, R = 6, T = 12, B = 16, w = W - L - R, h = H - T - B, pts = r.path, a0 = o.age, a1 = o.lifeAge;
  var ymax = Math.max.apply(null, [r.target].concat(pts.map(function(p){ return p.bal; }))) * 1.08 || 1;
  var x = function(a){ return L + (a - a0) / (a1 - a0) * w; }, y = function(v){ return T + h - v / ymax * h; };
  var step = rtAxisStep(ymax, [1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9]), s = '';
  for (var v = 0; v <= ymax; v += step) s += '<line class="rt-grid-l" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>' +
    '<text class="tlbl" x="' + (L - 3) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end">' + (v ? (v >= 1e6 ? v / 1e6 + 'M' : v / 1e3 + 'k') : '0') + '</text>';
  var span = a1 - a0, aStep = span > 40 ? 10 : 5;
  for (var a = Math.ceil(a0 / aStep) * aStep; a <= a1; a += aStep) s += '<text class="tlbl" x="' + x(a).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle">' + a + '</text>';
  var bw = Math.max(1.5, w / span * 0.7);
  pts.slice(1).forEach(function(p) {
    var pre = p.age <= o.retireAge + 1e-9, yy = y(p.bal);
    s += '<rect class="' + (pre ? 'rt-pre' : 'rt-post') + '" x="' + (x(p.age) - bw / 2).toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (T + h - yy).toFixed(1) + '" rx="1"/>';
  });
  var xr = x(o.retireAge), yt = y(r.target), right = xr < L + w * 0.6;
  s += '<line class="rt-ret" x1="' + xr.toFixed(1) + '" x2="' + xr.toFixed(1) + '" y1="' + T + '" y2="' + (T + h) + '"/>' +
    '<line class="rt-target" x1="' + (xr - 10).toFixed(1) + '" x2="' + (xr + 10).toFixed(1) + '" y1="' + yt.toFixed(1) + '" y2="' + yt.toFixed(1) + '"/>' +
    '<text class="tlbl rt-lab" x="' + (right ? xr + 13 : xr - 13).toFixed(1) + '" y="' + (yt + 3).toFixed(1) + '" text-anchor="' + (right ? 'start' : 'end') + '">Target ' + rtShort(r.target) + '</text>';
  if (r.runOut !== null) s += '<text class="tlbl rt-lab rt-bad" x="' + Math.min(x(r.runOut), W - R).toFixed(1) + '" y="' + (T + h - 4) + '" text-anchor="end">Runs out ~' + Math.floor(r.runOut) + '</text>';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="rt-svg" role="img" aria-label="Money by age">' + s + '</svg>';
}
function rtYearlySvg(r) {
  var ys = r.yearly;
  if (!ys.length) return '';
  var W = 340, H = 170, L = 34, R = 6, T = 18, B = 16, w = W - L - R, h = H - T - B;
  var ymax = Math.max.apply(null, [1].concat(ys.map(function(d){ return d.saved + Math.max(0, d.growth); }))) * 1.1;
  var x = function(i){ return L + (i + 0.5) / ys.length * w; }, y = function(v){ return T + h - v / ymax * h; };
  var step = rtAxisStep(ymax, [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8]), s = '';
  for (var v = 0; v <= ymax; v += step) s += '<line class="rt-grid-l" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>' +
    '<text class="tlbl" x="' + (L - 3) + '" y="' + (y(v) + 3).toFixed(1) + '" text-anchor="end">' + (v ? (v >= 1e6 ? v / 1e6 + 'M' : v / 1e3 + 'k') : '0') + '</text>';
  var bw = Math.max(1.5, w / ys.length * 0.72), every = ys.length > 30 ? 10 : 5;
  ys.forEach(function(d, i) {
    var y1 = y(d.saved), y2 = y(d.saved + Math.max(0, d.growth)), dim = retirePick !== null && retirePick !== i ? ' rt-dim' : '';
    s += '<g class="rt-yr' + dim + '" onclick="rtPickBar(' + i + ')"><rect class="rt-hit" x="' + (x(i) - bw / 2 - 1).toFixed(1) + '" y="' + T + '" width="' + (bw + 2).toFixed(1) + '" height="' + h + '"/>' +
      '<rect class="rt-put" x="' + (x(i) - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (T + h - y1).toFixed(1) + '"/>' +
      '<rect class="rt-earn" x="' + (x(i) - bw / 2).toFixed(1) + '" y="' + y2.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (y1 - y2).toFixed(1) + '"/></g>';
    if (d.age % every === 0) s += '<text class="tlbl" x="' + x(i).toFixed(1) + '" y="' + (H - 3) + '" text-anchor="middle">' + d.age + '</text>';
  });
  if (retirePick !== null && ys[retirePick]) {
    var d = ys[retirePick], xi = x(retirePick), right = xi < L + w / 2;
    s += '<text class="tlbl rt-lab" x="' + (right ? xi + bw : xi - bw).toFixed(1) + '" y="' + (T - 6) + '" text-anchor="' + (right ? 'start' : 'end') + '">Age ' + d.age +
      ': put in ' + rtShort(d.saved) + ', earned ' + rtShort(d.growth) + '</text>';
  }
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="rt-svg" role="img" aria-label="Saving and investment growth each year">' + s + '</svg>';
}
function rtPickBar(i) { retirePick = retirePick === i ? null : i; rtUpdate(); }

// ── scenarios (saved in the sheet) ──
function rtScenariosRender() {
  var el = document.getElementById('rt-scen');
  if (!el) return;
  if (retireScenarios === null) {
    el.innerHTML = '<div class="card"><div class="card-title">Scenarios</div><div class="pf-note" style="margin-top:0">Saving scenarios needs the latest backend: deploy it, then reload.</div></div>';
    document.getElementById('rt-compare').innerHTML = '';
    return;
  }
  var list = retireScenarios;
  el.innerHTML = '<div class="card"><div class="card-title">Scenarios</div>' +
    '<div class="rt-save"><input type="text" class="form-control" id="rt-name" maxlength="60" placeholder="Name it, e.g. Retire at 55">' +
    '<button class="btn btn-primary btn-sm" style="width:auto" onclick="rtSave()"' + (retireSaving ? ' disabled' : '') + '>Save</button></div>' +
    (list.length ? list.map(function(s) {
      var i = s.inputs || {};
      return '<div class="rt-sc"><div class="rt-sc-n">' + recEsc(s.name) + '<div class="pr-s">Retire ' + recEsc(i.retireAge) + ', ' + rtBaht(i.spend, 1) + ' a month, ' + recEsc(i.retPre) + '% return' +
        (i.assetsFromApp ? ', app total' : '') + '</div></div>' +
        '<label class="rt-chk"><input type="checkbox"' + (retireCmp[s.id] ? ' checked' : '') + ' onchange="rtCompareTick(\'' + escQ(s.id) + '\', this.checked)"> Compare</label>' +
        '<button class="btn btn-ghost btn-sm" onclick="rtLoad(\'' + escQ(s.id) + '\')">Load</button>' +
        '<button class="btn btn-ghost btn-sm" onclick="rtDelete(\'' + escQ(s.id) + '\')">Delete</button></div>';
    }).join('') : '<div class="pf-note" style="margin-top:6px">No scenarios saved yet. Adjust the inputs, give them a name and save. They are kept in your Wealth Planner sheet, so they are on every device.</div>') +
    '</div>';
  rtCompareRender();
}
function rtSave() {
  var o = retireIn, e = RetireCalc.check(rtValues(o));
  if (e) { toast(e); return; }
  var box = document.getElementById('rt-name'), name = box.value.trim() || 'Retire at ' + o.retireAge;
  var inputs = rtCopy(o);
  if (inputs.assetsFromApp) delete inputs.assets;      // follows the app's total when loaded later
  if (rtPfFromApp(inputs)) delete inputs.pf; else inputs.pfFromApp = false;
  retireSaving = true; rtScenariosRender();
  api({ action: 'saveRetirementScenario', id: newClientId('R'), name: name, inputs: inputs }).then(function(res) {
    retireSaving = false;
    if (!res || !res.ok) { apiError(res); rtScenariosRender(); return; }
    retireScenarios.unshift({ id: res.id, name: name, inputs: inputs, savedAt: res.savedAt });
    retireCmp[res.id] = true;
    rtScenariosRender();
    toast('Saved "' + name + '"');
  }).catch(function() { retireSaving = false; rtScenariosRender(); toast('Saving a scenario needs a connection'); });
}
function rtLoad(id) {
  var s = retireScenarios.filter(function(x){ return x.id === id; })[0];
  if (!s) return;
  retireIn = rtWithDefaults(s.inputs); retirePick = null;
  renderPortfolio();
  toast('Loaded "' + s.name + '"');
  var b = document.getElementById('pf-body'); if (b && b.scrollIntoView) b.scrollIntoView();
}
function rtDelete(id) {
  var s = retireScenarios.filter(function(x){ return x.id === id; })[0];
  if (!s || !confirm('Delete the scenario "' + s.name + '"?')) return;
  api({ action: 'deleteRetirementScenario', id: id }).then(function(res) {
    if (!res || !res.ok) { if (res && res.stale) { retireScenarios = retireScenarios.filter(function(x){ return x.id !== id; }); rtScenariosRender(); } else apiError(res); return; }
    retireScenarios = retireScenarios.filter(function(x){ return x.id !== id; });
    delete retireCmp[id];
    rtScenariosRender();
  }).catch(function() { toast('Deleting needs a connection'); });
}
function rtCompareTick(id, on) { if (on) retireCmp[id] = true; else delete retireCmp[id]; rtCompareRender(); }
function rtCompareRender() {
  var el = document.getElementById('rt-compare');
  if (!el) return;
  var cols = [{ name: 'Now', o: rtValues(retireIn) }].concat((retireScenarios || []).filter(function(s){ return retireCmp[s.id]; })
    .map(function(s){ return { name: s.name, o: rtValues(rtWithDefaults(s.inputs)) }; }));
  if (cols.length < 2) { el.innerHTML = ''; return; }
  var rs = cols.map(function(c){ return RetireCalc.check(c.o) ? null : RetireCalc.planPct(c.o); });
  var lines = [
    ['Retire at', function(c){ return c.o.retireAge; }], ['Plan until', function(c){ return c.o.lifeAge; }],
    ['Monthly spending today', function(c){ return rtBaht(c.o.spend, 1); }], ['Inflation', function(c){ return c.o.inflation + '%'; }],
    ['Return before / after', function(c){ return c.o.retPre + '% / ' + c.o.retPost + '%'; }], ['Monthly saving', function(c){ return rtBaht(c.o.saving, 1); }],
    ['Invested assets', function(c){ return rtShort(c.o.assets); }],
    ['Target', function(c, r){ return r ? rtShort(r.target) : '–'; }], ["You'll have", function(c, r){ return r ? rtShort(r.projected) : '–'; }],
    ['Gap', function(c, r){ return r ? rtShort(r.gap) : '–'; }], ['Saving needed a month', function(c, r){ return r ? rtBaht(r.needed, 100) : '–'; }],
    ['Money lasts until', function(c, r){ return r ? (r.runOut === null ? 'Past ' + c.o.lifeAge : '~' + Math.floor(r.runOut)) : '–'; }]
  ];
  el.innerHTML = '<div class="card"><div class="card-title">Compare</div><div class="rt-table-wrap"><table class="rt-table"><thead><tr><th></th>' +
    cols.map(function(c){ return '<th>' + recEsc(c.name) + '</th>'; }).join('') + '</tr></thead><tbody>' +
    lines.map(function(l) {
      return '<tr><td>' + l[0] + '</td>' + cols.map(function(c, i){ return '<td>' + recEsc(l[1](c, rs[i])) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div><div class="pf-note">"Now" is what you have on screen; tick scenarios above to add them.</div></div>';
}
