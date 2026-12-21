// Wealth Planner — retirement planner maths. Pure functions, no DOM: loaded as a plain <script> in the app
// (one global, RetireCalc), and run in a sandbox by tests/retirement.test.js.
// Monthly model: yearly rates become equivalent monthly rates. Saving goes in at the end of each month;
// in retirement, spending comes out at the start of each month and rises with inflation every month.
// Rates here are fractions (0.06), the screen works in percent (6).
var RetireCalc = (function () {
  function mRate(y) { return Math.pow(1 + y, 1 / 12) - 1; }

  // Present value at retirement of the withdrawals, growing with inflation
  function targetAt(W, months, rPost, inf) {
    var r = mRate(rPost), g = mRate(inf), q = (1 + g) / (1 + r);
    if (Math.abs(q - 1) < 1e-12) return W * months;
    return W * (1 - Math.pow(q, months)) / (1 - q);
  }

  // Value at retirement of the balance now, and of 1 baht a month saved (rising by saveUp each year)
  function accumulate(B0, C0, months, rPre, saveUp) {
    var r = mRate(rPre), b = B0, unit = 0;
    for (var k = 0; k < months; k++) {
      var step = Math.pow(1 + saveUp, Math.floor(k / 12));
      b = b * (1 + r) + C0 * step;
      unit = unit * (1 + r) + step;
    }
    return { fv: b, unit: unit };
  }

  function plan(p) {
    var yrs = Math.max(0, p.retireAge - p.age);
    var nAcc = Math.round(yrs * 12), nRet = Math.max(0, Math.round((p.lifeAge - p.retireAge) * 12));
    var grow = Math.pow(1 + p.inflation, yrs);
    var spendAtRet = p.spend * grow, incomeAtRet = p.income * grow;
    var W = Math.max(0, spendAtRet - incomeAtRet);
    var target = targetAt(W, nRet, p.retPost, p.inflation);
    var B0 = p.assets + p.pf;
    var acc = accumulate(B0, p.saving, nAcc, p.retPre, p.saveUp);
    var projected = acc.fv, gap = target - projected;
    var baseFv = B0 * Math.pow(1 + mRate(p.retPre), nAcc);
    var needed = acc.unit > 0 ? Math.max(0, (target - baseFv) / acc.unit) : (gap > 0 ? Infinity : 0);

    // Year by year: the balance (for the chart), what was put in and earned, and when the money runs out
    var rA = mRate(p.retPre), rP = mRate(p.retPost), g = mRate(p.inflation);
    var path = [{ age: p.age, bal: B0 }], yearly = [];
    var b = B0, runOut = null, put = 0, earn = 0, k;
    for (k = 0; k < nAcc; k++) {
      var c = p.saving * Math.pow(1 + p.saveUp, Math.floor(k / 12));
      earn += b * rA; put += c;
      b = b * (1 + rA) + c;
      if ((k + 1) % 12 === 0 || k === nAcc - 1) {
        if ((k + 1) % 12 === 0) path.push({ age: p.age + (k + 1) / 12, bal: b });
        yearly.push({ age: p.age + Math.floor(k / 12), saved: put, growth: earn, bal: b });
        put = 0; earn = 0;
      }
    }
    if (nAcc % 12) path.push({ age: p.retireAge, bal: b });
    for (k = 0; k < nRet; k++) {
      b = (b - W * Math.pow(1 + g, k)) * (1 + rP);
      if (b < 0 && runOut === null) runOut = p.retireAge + k / 12;
      if ((k + 1) % 12 === 0 || k === nRet - 1) path.push({ age: p.retireAge + (k + 1) / 12, bal: Math.max(0, b) });
    }
    return { years: yrs, spendAtRet: spendAtRet, incomeAtRet: incomeAtRet, withdraw: W, target: target, rule25: 25 * 12 * W,
      start: B0, projected: projected, gap: gap, needed: needed, extra: Math.max(0, needed - p.saving),
      runOut: runOut, leftover: runOut === null ? b : 0, path: path, yearly: yearly, projectedToday: projected / grow };
  }

  // Inputs as on screen (percent) → plan()
  var PCT = ['inflation', 'saveUp', 'retPre', 'retPost'];
  function planPct(o) {
    var p = {};
    Object.keys(o).forEach(function(k){ p[k] = o[k]; });
    PCT.forEach(function(k){ p[k] = (o[k] || 0) / 100; });
    return plan(p);
  }
  function check(o) {
    if (!(o.age > 0) || o.age > 100) return 'Enter your age now.';
    if (!(o.retireAge > o.age)) return 'Retirement age needs to be after your age now.';
    if (!(o.lifeAge > o.retireAge)) return 'Plan until an age after you retire.';
    if (o.lifeAge > 120) return 'Plan until an age of 120 or less.';
    if (o.retPre <= -100 || o.retPost <= -100 || o.inflation <= -100) return 'Rates must be above −100%.';
    return '';
  }
  // Each row moves one input from what was entered; an impossible row has r: null
  function whatIf(o) {
    var tests = [
      ['As entered', {}],
      ['Return before retiring −1%', { retPre: o.retPre - 1 }], ['Return before retiring +1%', { retPre: o.retPre + 1 }],
      ['Return after retiring −1%', { retPost: o.retPost - 1 }], ['Return after retiring +1%', { retPost: o.retPost + 1 }],
      ['Inflation +1%', { inflation: o.inflation + 1 }], ['Inflation −1%', { inflation: o.inflation - 1 }],
      ['Retire 2 years later', { retireAge: o.retireAge + 2 }], ['Retire 2 years earlier', { retireAge: o.retireAge - 2 }],
      ['Spend 10% less', { spend: o.spend * 0.9 }]
    ];
    return tests.map(function(t) {
      var x = {};
      Object.keys(o).forEach(function(k){ x[k] = o[k]; });
      Object.keys(t[1]).forEach(function(k){ x[k] = t[1][k]; });
      return { label: t[0], r: check(x) ? null : planPct(x) };
    });
  }

  return { mRate: mRate, targetAt: targetAt, accumulate: accumulate, plan: plan, planPct: planPct, check: check, whatIf: whatIf };
})();
