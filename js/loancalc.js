// Wealth Planner — loan maths for the debt planner. Pure functions, no DOM: loaded as a plain <script> in the app
// (one global, LoanCalc), and run in a sandbox by tests/loans.test.js. Rates are yearly % (3.6), interest is charged
// monthly at rate ÷ 12, as the backend's card does (src/23_loans.gs loanMonth), rounded to the satang each month.
var LoanCalc = (function () {
  var MAX = 1200;                                   // 100 years: a payment that never pays it off stops here
  function r2(n) { return Math.round(n * 100) / 100; }

  // Month by month until the balance is 0. o: { lump (a one-off amount paid now, before the next payment),
  // extra (more each month), atMonth + newRate / newPayment (from that month on, e.g. when a fixed rate ends or after a refinance) }.
  function schedule(balance, rate, payment, o) {
    o = o || {};
    var lump = Math.min(balance, Math.max(0, o.lump || 0));
    var rows = [], bal = r2(balance - lump), totalI = 0, totalP = lump;
    for (var n = 1; n <= MAX && bal > 0.004; n++) {
      var late = o.atMonth && n > o.atMonth;
      var r = late && isFinite(o.newRate) ? o.newRate : rate;
      var pay = (late && o.newPayment > 0 ? o.newPayment : payment) + (o.extra || 0);
      var interest = r2(bal * r / 100 / 12);
      if (pay <= interest) return { ok: false, rows: rows, reason: 'The payment does not cover the interest' };
      var paid = Math.min(pay, r2(bal + interest));
      bal = r2(bal + interest - paid);
      totalI += interest; totalP += paid;
      rows.push({ n: n, interest: interest, principal: r2(paid - interest), payment: r2(paid), balance: bal });
    }
    if (bal > 0.004) return { ok: false, rows: rows, reason: 'Not paid off within 100 years' };
    return { ok: true, rows: rows, months: rows.length, totalInterest: r2(totalI), totalPaid: r2(totalP) };
  }
  // A change against the plan as it is: interest and months saved (a refinance fee counts against the saving)
  function whatIf(balance, rate, payment, o) {
    var base = schedule(balance, rate, payment), sc = schedule(balance, rate, payment, o);
    if (!base.ok || !sc.ok) return { ok: false, base: base, scenario: sc };
    return { ok: true, base: base, scenario: sc, savedInterest: r2(base.totalInterest - sc.totalInterest - (o.fee || 0)),
      savedMonths: base.months - sc.months };
  }
  // The monthly payment that pays it off in `months` (rounded up to the satang)
  function paymentFor(balance, rate, months) {
    var i = rate / 100 / 12;
    var p = i ? balance * i / (1 - Math.pow(1 + i, -months)) : balance / months;
    return Math.ceil(p * 100) / 100;
  }
  // "yyyy-MM-dd" plus n months (for showing when a schedule ends)
  function addMonthsStr(s, n) {
    var y = parseInt(s.substring(0, 4), 10), m = parseInt(s.substring(5, 7), 10) - 1 + n;
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + (m < 9 ? '0' : '') + (m + 1);
  }
  // A lump sum now, keeping the same payoff date instead: the lower monthly payment and the interest saved that way
  function lumpKeepTerm(balance, rate, payment, lump) {
    var base = schedule(balance, rate, payment), rest = r2(balance - Math.min(balance, lump));
    if (!base.ok || !(lump > 0)) return { ok: false };
    if (rest <= 0) return { ok: true, payment: 0, savedInterest: base.totalInterest };
    var pay = paymentFor(rest, rate, base.months), s = schedule(rest, rate, pay);
    return s.ok ? { ok: true, payment: pay, savedInterest: r2(base.totalInterest - s.totalInterest) } : { ok: false };
  }
  return { schedule: schedule, whatIf: whatIf, paymentFor: paymentFor, lumpKeepTerm: lumpKeepTerm, addMonthsStr: addMonthsStr };
})();
