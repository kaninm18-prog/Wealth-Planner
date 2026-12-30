// Loans (debt planner): src/23_loans.gs, and the maths in js/loancalc.js.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createBackend } = require('./harness');
const L = (() => { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'loancalc.js'), 'utf8') + ';this.LoanCalc = LoanCalc;', c); return c.LoanCalc; })();

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= (tol === undefined ? 0.006 : tol), (msg || '') + ` expected ${b}, got ${a}`);
const MORTGAGE = { name: 'KBank mortgage', lender: 'KBank', rate: 3.6, payment: 20000, paymentDay: 25, startBalance: 3000000, startDate: '2026-10-31' };
function setup(now) {
  const b = createBackend({ now: now || '2026-12-30T03:00:00Z' });
  const loan = () => b.api({ action: 'getLoans' }).loans[0];
  return Object.assign(b, { loan });
}

test('a loan: balance on a date; each payment day waits on a card pre-filled with interest, payment and new balance', () => {
  const b = setup();
  const r = b.api(Object.assign({ action: 'saveLoan', id: 'Lclient' }, MORTGAGE));
  assert.ok(r.ok, r.error); assert.equal(r.id, 'Lclient');
  let l = b.loan();
  assert.equal(l.balance, 3000000); assert.equal(l.balanceDate, '2026-10-31');
  // 25 Nov and 25 Dec have passed: the oldest is shown, with how many wait
  assert.equal(l.pending.date, '2026-11-25'); assert.equal(l.pending.waiting, 2);
  near(l.pending.interest, 9000, 0.006, '3,000,000 × 3.6% ÷ 12');
  assert.equal(l.pending.payment, 20000); near(l.pending.balance, 2989000);
  assert.equal(b.api({ action: 'getLoans' }).total, 3000000);
  // Add (the bank's figure was a little different) → the next month is pre-filled from it
  assert.ok(b.api({ action: 'addLoanPayment', id: 'LP1', loanId: 'Lclient', date: '2026-11-25', payment: 20000, interest: 8875.5, balance: 2988875.5 }).ok);
  assert.equal(b.api({ action: 'addLoanPayment', id: 'LP1', loanId: 'Lclient', date: '2026-11-25', payment: 20000, interest: 1, balance: 1 }).duplicate, true, 'a resend adds nothing');
  l = b.loan();
  near(l.balance, 2988875.5); assert.equal(l.pending.date, '2026-12-25'); assert.equal(l.pending.waiting, 1);
  near(l.pending.interest, Math.round(2988875.5 * 0.036 / 12 * 100) / 100);
  near(l.paidInterest, 8875.5); near(l.paidTotal, 20000);
  // Skip → not asked again, balance unchanged; then nothing waits
  assert.ok(b.api({ action: 'addLoanPayment', loanId: 'Lclient', kind: 'skip', date: '2026-12-25' }).ok);
  l = b.loan();
  assert.equal(l.pending, null); near(l.balance, 2988875.5); assert.equal(l.payments[0].note, 'skipped');
  // a correction at any time
  assert.ok(b.api({ action: 'addLoanPayment', loanId: 'Lclient', kind: 'correct', date: '2026-12-28', balance: 2980000 }).ok);
  near(b.loan().balance, 2980000);
  assert.match(b.api({ action: 'addLoanPayment', loanId: 'Lclient', kind: 'correct', date: '2026-12-01', balance: 1 }).error, /before the latest balance/);
  // in bootstrap
  assert.equal(b.api({ action: 'bootstrap' }).loans.loans.length, 1);
});

test('payment day 31 lands on the last day of short months; a paid-off or closed loan asks nothing', () => {
  const b = setup('2027-03-05T03:00:00Z');
  b.api(Object.assign({ action: 'saveLoan', id: 'L2' }, MORTGAGE, { paymentDay: 31, startDate: '2027-01-31' }));
  assert.equal(b.loan().pending.date, '2027-02-28');
  b.api({ action: 'addLoanPayment', loanId: 'L2', kind: 'correct', date: '2027-02-28', balance: 0 });
  assert.equal(b.loan().pending, null, 'paid off');
  b.api(Object.assign({ action: 'saveLoan', id: 'L2', status: 'closed' }, MORTGAGE, { startDate: '2027-01-31' }));
  assert.equal(b.api({ action: 'getLoans' }).total, 0, 'a closed loan is not counted');
});

test('saving checks the figures; editing keeps the payments; deleting removes them too', () => {
  const b = setup();
  assert.match(b.api(Object.assign({ action: 'saveLoan' }, MORTGAGE, { name: '' })).error, /name/);
  assert.match(b.api(Object.assign({ action: 'saveLoan' }, MORTGAGE, { startBalance: 0 })).error, /balance/);
  assert.match(b.api(Object.assign({ action: 'saveLoan' }, MORTGAGE, { payment: 0 })).error, /payment/);
  assert.match(b.api(Object.assign({ action: 'saveLoan' }, MORTGAGE, { paymentDay: 40 })).error, /day/);
  b.api(Object.assign({ action: 'saveLoan', id: 'L3' }, MORTGAGE));
  b.api({ action: 'addLoanPayment', loanId: 'L3', date: '2026-11-25', payment: 20000, interest: 9000, balance: 2989000 });
  b.api(Object.assign({ action: 'saveLoan', id: 'L3' }, MORTGAGE, { rate: 4.2, propertyId: 'H1' }));
  const l = b.loan();
  assert.equal(l.rate, 4.2); assert.equal(l.propertyId, 'H1'); near(l.balance, 2989000);
  assert.ok(b.api({ action: 'deleteLoan', id: 'L3' }).ok);
  assert.equal(b.api({ action: 'getLoans' }).loans.length, 0);
  assert.equal(b.sheets.LoanPayments.rows.length, 1, 'only the header is left');
});

test('a property can be marked to count for retirement; other kinds ignore it', () => {
  const b = setup();
  b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 1, price: 4000000, amount: 4000000, date: '2020-01-01', holding: { name: 'Condo', kind: 'property', forRetirement: true } });
  b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 1, price: 5000000, amount: 5000000, date: '2020-01-01', holding: { name: 'Home', kind: 'property' } });
  let hs = b.api({ action: 'getHoldings' }).holdings;
  assert.equal(hs.find(h => h.name === 'Condo').forRetirement, true);
  assert.equal(hs.find(h => h.name === 'Home').forRetirement, false);
  const home = hs.find(h => h.name === 'Home');
  b.api({ action: 'updateHolding', id: home.id, forRetirement: true });
  assert.equal(b.api({ action: 'getHoldings' }).holdings.find(h => h.name === 'Home').forRetirement, true);
});

// ── the maths ──
test('schedule: interest monthly at rate ÷ 12; paid off when the balance reaches 0; totals add up', () => {
  const s = L.schedule(3000000, 3.6, 20000);
  assert.ok(s.ok);
  near(s.rows[0].interest, 9000); near(s.rows[0].principal, 11000); near(s.rows[0].balance, 2989000);
  const last = s.rows[s.rows.length - 1];
  near(last.balance, 0, 0.01);
  near(s.totalPaid, 3000000 + s.totalInterest, 0.05, 'paid = borrowed + interest');
  assert.equal(s.months, s.rows.length);
  assert.equal(s.months, 200, 'n = −ln(1 − B·i/P) ÷ ln(1 + i) = 199.6 → 200 payments');
  // a payment that doesn't cover the interest never pays it off
  assert.equal(L.schedule(3000000, 3.6, 8000).ok, false);
});

test('extra payment and refinance: interest and months saved', () => {
  const base = L.schedule(3000000, 3.6, 20000);
  const ex = L.whatIf(3000000, 3.6, 20000, { extra: 5000 });
  assert.ok(ex.savedInterest > 0 && ex.savedMonths > 0);
  near(ex.savedInterest, base.totalInterest - L.schedule(3000000, 3.6, 25000).totalInterest, 0.05);
  // after 36 months the rate goes from 3.6% to 6%: worse; refinancing to 4% at that point saves against it
  const float = L.whatIf(3000000, 3.6, 20000, { atMonth: 36, newRate: 6 });
  assert.ok(float.savedInterest < 0, 'a higher rate costs more');
  const refi = L.whatIf(3000000, 3.6, 20000, { atMonth: 36, newRate: 4, fee: 30000 });
  assert.ok(refi.scenario.totalInterest > base.totalInterest);
  near(refi.savedInterest, base.totalInterest - refi.scenario.totalInterest - 30000, 0.05, 'a refinance fee counts against the saving');
  // payment needed to be done by a number of months
  const pay = L.paymentFor(3000000, 3.6, 120);
  near(L.schedule(3000000, 3.6, pay).months, 120, 0);
});

// ── paid through the payroll: Money Tracker's _Export_LoanPayments pre-fills the card ──
const { MONEY_ID } = require('./harness');
const LOAN_HEAD = ['Id', 'Date', 'Loan', 'Part', 'Amount'];
test('the card is pre-filled from what Money Tracker\'s salary paid that month (payment and the company-paid interest)', () => {
  const b = setup();
  b.props.MONEY_SHEET_ID = MONEY_ID;
  b.api(Object.assign({ action: 'saveLoan', id: 'L1' }, MORTGAGE));
  b.money.setTab('_Export_LoanPayments', LOAN_HEAD, [
    ['Isal1-D5', '2026-11-25', 'kbank MORTGAGE ', 'payment', 21000],          // name matched without regard to capitals or spaces
    ['Isal1-D6', '2026-11-25', 'KBank mortgage', 'interest', 8875.5],
    ['Ix-D1', '2026-11-25', 'Other loan', 'payment', 999],
    ['Isal2-D5', '2026-12-25', 'KBank mortgage', 'payment', 21000]]);
  let p = b.loan().pending;
  assert.equal(p.date, '2026-11-25');
  assert.equal(p.payment, 21000); assert.equal(p.interest, 8875.5); near(p.balance, 3000000 + 8875.5 - 21000);
  assert.deepEqual(JSON.parse(JSON.stringify(p.fromMoney)), { date: '2026-11-25', interestKnown: true });
  b.api({ action: 'addLoanPayment', loanId: 'L1', date: p.date, payment: p.payment, interest: p.interest, balance: p.balance });
  // December: payroll sent only the payment → the interest is the estimate
  p = b.loan().pending;
  assert.equal(p.payment, 21000); near(p.interest, Math.round((3000000 + 8875.5 - 21000) * 0.036 / 12 * 100) / 100);
  assert.equal(p.fromMoney.interestKnown, false);
});

test('no export, a wrong layout or no row that month: the estimate as before', () => {
  const b = setup();
  b.props.MONEY_SHEET_ID = MONEY_ID;
  b.api(Object.assign({ action: 'saveLoan', id: 'L1' }, MORTGAGE));
  assert.equal(b.loan().pending.payment, 20000); assert.equal(b.loan().pending.fromMoney, undefined);
  b.money.setTab('_Export_LoanPayments', ['Id', 'When', 'Loan', 'Part', 'Amount'], [['x', '2026-11-25', 'KBank mortgage', 'payment', 21000]]);
  assert.equal(b.loan().pending.payment, 20000, 'unexpected columns are not read');
  b.money.setTab('_Export_LoanPayments', LOAN_HEAD, [['x', '2026-10-25', 'KBank mortgage', 'payment', 21000]]);
  assert.equal(b.loan().pending.payment, 20000, 'another month');
  b.money.broken = true;
  assert.equal(b.loan().pending.payment, 20000, 'Money Tracker unreadable');
});

test('a new property can get its current value and "counts for retirement" from the add form', () => {
  const b = setup();
  b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 1, price: 4000000, amount: 4000000, date: '2020-01-01',
    holding: { name: 'Condo', kind: 'property', currentPrice: 4500000, forRetirement: true } });
  const h = b.api({ action: 'getHoldings' }).holdings.find(x => x.name === 'Condo');
  assert.equal(h.value, 4500000); assert.equal(h.cost, 4000000); assert.equal(h.unrealized, 500000);
  assert.equal(h.priceSource, 'manual'); assert.equal(h.forRetirement, true);
});

test('a lump sum now: interest and months saved; or the same end date with a lower payment', () => {
  const base = L.schedule(3000000, 3.6, 20000);
  const w = L.whatIf(3000000, 3.6, 20000, { lump: 500000 });
  near(w.scenario.months, L.schedule(2500000, 3.6, 20000).months, 0, 'the same as starting from 2,500,000');
  near(w.scenario.totalInterest, L.schedule(2500000, 3.6, 20000).totalInterest, 0.01);
  near(w.scenario.totalPaid, 500000 + L.schedule(2500000, 3.6, 20000).totalPaid, 0.05, 'the lump sum counts as paid');
  assert.ok(w.savedInterest > 0 && w.savedMonths > 0);
  const k = L.lumpKeepTerm(3000000, 3.6, 20000, 500000);
  assert.ok(k.ok && k.payment < 20000);
  near(L.schedule(2500000, 3.6, k.payment).months, base.months, 0, 'same end date');
  assert.ok(k.savedInterest > 0 && k.savedInterest < w.savedInterest, 'a shorter term saves more interest than a lower payment');
  // more than owed: paid off now
  const all = L.schedule(3000000, 3.6, 20000, { lump: 4000000 });
  assert.ok(all.ok); assert.equal(all.months, 0); assert.equal(all.totalInterest, 0); near(all.totalPaid, 3000000);
});
