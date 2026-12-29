// Fixed deposits (kind "deposit"): amount at ฿1 a unit, value with simple interest to today (to maturity at most),
// counted as an investment everywhere (totals, broker / Other assets value).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend, MONEY_ID } = require('./harness');

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.006, (msg || '') + ` expected ${b}, got ${a}`);
function setup(now) {
  const b = createBackend({ now: now || '2026-12-21T03:00:00Z' });
  b.props.MONEY_SHEET_ID = MONEY_ID; b.money.setFlows([]);
  const add = (extra) => b.api(Object.assign({ action: 'addHoldingTxn', type: 'buy', quantity: 100000, price: 1, amount: 100000, date: '2026-06-21',
    holding: Object.assign({ name: 'KBank 12m', kind: 'deposit', interestRate: 2, maturityDate: '2027-06-21', bank: 'KBank' }, extra || {}) }));
  const holding = name => b.api({ action: 'getHoldings' }).holdings.find(h => h.name === name);
  return Object.assign(b, { add, holding });
}

test('a deposit is valued at principal + simple interest to today, and counts as an investment', () => {
  const b = setup();
  const r = b.add();
  assert.ok(r.ok, r.error);
  const h = b.holding('KBank 12m');
  assert.equal(h.group, 'investment'); assert.equal(h.unit, '฿'); assert.equal(h.symbol, '');
  assert.equal(h.interestRate, 2); assert.equal(h.maturityDate, '2027-06-21'); assert.equal(h.bank, 'KBank');
  assert.equal(h.depositStart, '2026-06-21'); assert.equal(h.priceSource, 'deposit'); assert.equal(h.matured, false);
  near(h.value, 100000 * (1 + 0.02 * 183 / 365), '183 days at 2%');
  near(h.cost, 100000); near(h.unrealized, h.value - 100000);
  near(h.maturityPrice * h.quantity, 100000 * (1 + 0.02 * 365 / 365), 'value at maturity');
  assert.equal(h.autoPrice, false, 'no price refresh for a deposit');
  const t = b.api({ action: 'getHoldings' }).totals;
  near(t.investments, h.value); near(t.assets, 0);
  // no broker → in Other assets for Money Tracker
  near(b.api({ action: 'getBrokers' }).other.value, h.value);
});

test('interest stops at maturity; withdrawing at maturity realises the interest', () => {
  const b = setup('2028-01-01T03:00:00Z');
  b.add();
  let h = b.holding('KBank 12m');
  assert.equal(h.matured, true);
  near(h.value, 102000, 'a full year at 2%, not more');
  b.api({ action: 'addHoldingTxn', type: 'sell', holdingId: h.id, quantity: 100000, price: 1.02, amount: 102000, date: '2027-06-21' });
  h = b.holding('KBank 12m');
  assert.equal(h.quantity, 0); near(h.realized, 2000);
});

test('rate, maturity and bank can be changed; bad values are refused; other kinds are untouched', () => {
  const b = setup();
  assert.match(b.add({ maturityDate: '21/06/2027' }).error, /Maturity date/);
  assert.match(b.add({ interestRate: 150 }).error, /Interest rate/);
  assert.equal(b.api({ action: 'getHoldings' }).holdings.length, 0, 'nothing saved when refused');
  b.add();
  const h = b.holding('KBank 12m');
  assert.ok(b.api({ action: 'updateHolding', id: h.id, interestRate: 2.5, maturityDate: '2027-12-21', bank: 'SCB' }).ok);
  const u = b.holding('KBank 12m');
  assert.equal(u.interestRate, 2.5); assert.equal(u.maturityDate, '2027-12-21'); assert.equal(u.bank, 'SCB');
  near(u.value, 100000 * (1 + 0.025 * 183 / 365));
  // a stock keeps working as before (no deposit fields, its own price)
  b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 10, price: 30, date: '2026-06-21', holding: { name: 'PTT', kind: 'stock' } });
  const p = b.holding('PTT');
  assert.equal(p.interestRate, 0); assert.equal(p.maturityDate, ''); near(p.value, 300);
});

test('a deposit next to a provident fund: each keeps its own value and its own export row', () => {
  const b = setup();
  b.add();
  assert.ok(b.api({ action: 'addHoldingTxn', type: 'buy', amount: 5000, date: '2026-12-01', contributor: 'employer', holding: { name: 'My fund', kind: 'pvd', unit: 'baht' } }).ok);
  const dep = b.holding('KBank 12m'), pvd = b.holding('My fund'), br = b.api({ action: 'getBrokers' });
  near(dep.value, 100000 * (1 + 0.02 * 183 / 365)); near(pvd.value, 5000);
  near(b.api({ action: 'getHoldings' }).totals.investments, dep.value + 5000);
  near(br.other.value, dep.value, 'the deposit is in Other assets, the fund is not');
  near(br.pvd.value, 5000); near(br.check.diff, 0);
});

test('a part withdrawal leaves the rest in the deposit: only the interest is realised', () => {
  const b = setup();
  b.add();
  const id = b.holding('KBank 12m').id;
  assert.ok(b.api({ action: 'addHoldingTxn', type: 'sell', holdingId: id, quantity: 40000, price: 1.01, amount: 40400, date: '2026-12-21' }).ok);
  const h = b.holding('KBank 12m');
  assert.equal(h.quantity, 60000); near(h.cost, 60000); near(h.realized, 400);
  near(h.value, 60000 * (1 + 0.02 * 183 / 365), 'the rest keeps earning from its own date');
  assert.match(b.api({ action: 'addHoldingTxn', type: 'sell', holdingId: id, quantity: 60001, price: 1, amount: 60001, date: '2026-12-21' }).error, /only hold/);
});

test('money added later earns interest from its own date; a withdrawal takes the oldest first', () => {
  const b = setup();
  b.add();
  const id = b.holding('KBank 12m').id;
  assert.ok(b.api({ action: 'addHoldingTxn', type: 'buy', holdingId: id, quantity: 50000, price: 1, amount: 50000, date: '2026-12-11' }).ok);
  let h = b.holding('KBank 12m');
  near(h.value, 100000 * (1 + 0.02 * 183 / 365) + 50000 * (1 + 0.02 * 10 / 365));
  near(h.maturityPrice * h.quantity, 100000 * 1.02 + 50000 * (1 + 0.02 * 192 / 365), 'value at maturity');
  assert.equal(h.depositStart, '2026-06-21');
  near(b.api({ action: 'getBrokers' }).other.value, h.value);
  b.api({ action: 'addHoldingTxn', type: 'sell', holdingId: id, quantity: 100000, price: 1.01, amount: 101000, date: '2026-12-21' });
  h = b.holding('KBank 12m');
  assert.equal(h.depositStart, '2026-12-11'); near(h.realized, 1000);
  near(h.value, 50000 * (1 + 0.02 * 10 / 365), 'what is left is the later money');
});

const renew = (b, h, extra) => b.api(Object.assign({ action: 'renewDeposit', holdingId: h.id, termEnd: h.maturityDate, interest: 2000, interestRate: 1.5, maturityDate: '2028-06-21' }, extra || {}));

test('renewing adds the interest to the deposit as profit and starts a new term at the new rate', () => {
  const b = setup('2027-09-29T03:00:00Z');            // 100 days after the first maturity
  b.add();
  let h = b.holding('KBank 12m');
  assert.equal(h.termStart, '2026-06-21');
  assert.ok(renew(b, h, { id: 'XR1' }).ok);
  assert.equal(renew(b, h, { id: 'XR1' }).duplicate, true, 'a retry adds nothing');
  assert.equal(renew(b, h, { id: 'XR2' }).ok, false, 'another device renewing the same term is refused');
  h = b.holding('KBank 12m');
  assert.equal(h.quantity, 102000); near(h.cost, 100000, 'your own money is unchanged');
  near(h.value, 102000 * (1 + 0.015 * 100 / 365), 'the new rate from the renewal date, on the interest too');
  near(h.unrealized, h.value - 100000); near(h.realized, 0); near(h.invested, 100000);
  assert.equal(h.maturityDate, '2028-06-21'); assert.equal(h.interestRate, 1.5); assert.equal(h.bank, 'KBank');
  assert.equal(h.termStart, '2027-06-21'); assert.equal(h.matured, false);
  assert.equal(h.txns[0].termRate, 2); assert.equal(h.txns[0].termEnd, '2027-06-21');
  near(b.api({ action: 'getBrokers' }).other.value, h.value);
  // taking it all out: the whole profit is realised
  b.api({ action: 'addHoldingTxn', type: 'sell', holdingId: h.id, quantity: 102000, price: 1, amount: 102500, date: '2027-09-29' });
  near(b.holding('KBank 12m').realized, 2500);
});

test('deleting a renewal brings the old term back; only the latest can go', () => {
  const b = setup('2029-01-01T03:00:00Z');
  b.add();
  assert.ok(renew(b, b.holding('KBank 12m'), { id: 'R1' }).ok);
  assert.ok(renew(b, b.holding('KBank 12m'), { id: 'R2', interest: 1530, interestRate: 1, maturityDate: '2029-06-21' }).ok);
  assert.match(b.api({ action: 'deleteHoldingTxn', id: 'R1' }).error, /later renewal/);
  assert.ok(b.api({ action: 'deleteHoldingTxn', id: 'R2' }).ok);
  let h = b.holding('KBank 12m');
  assert.equal(h.interestRate, 1.5); assert.equal(h.maturityDate, '2028-06-21'); assert.equal(h.quantity, 102000);
  assert.ok(b.api({ action: 'deleteHoldingTxn', id: 'R1' }).ok);
  h = b.holding('KBank 12m');
  assert.equal(h.interestRate, 2); assert.equal(h.maturityDate, '2027-06-21'); near(h.value, 102000);
});

test('a renewal is refused before maturity, with a bad date, rate or interest, and for other kinds', () => {
  const early = setup(); early.add();
  assert.match(renew(early, early.holding('KBank 12m')).error, /matured yet/);
  const b = setup('2027-07-01T03:00:00Z'); b.add();
  const h = b.holding('KBank 12m');
  assert.match(renew(b, h, { maturityDate: '2027-06-21' }).error, /after 2027-06-21/);
  assert.match(renew(b, h, { maturityDate: '' }).error, /after/);
  assert.match(renew(b, h, { interestRate: 150 }).error, /Interest rate/);
  assert.match(renew(b, h, { interest: -1 }).error, /negative/);
  assert.equal(b.holding('KBank 12m').txns.length, 1, 'nothing saved');
  b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 1, price: 30, date: '2026-06-21', holding: { name: 'PTT', kind: 'stock' } });
  assert.match(renew(b, b.holding('PTT')).error, /fixed deposit/);
});

test('money added during a term, then a renewal: everything earns from the renewal date', () => {
  const b = setup('2027-07-01T03:00:00Z'); b.add();
  const id = b.holding('KBank 12m').id;
  b.api({ action: 'addHoldingTxn', type: 'buy', holdingId: id, quantity: 50000, price: 1, amount: 50000, date: '2027-03-01' });
  assert.ok(renew(b, b.holding('KBank 12m'), { interest: 2300 }).ok);
  near(b.holding('KBank 12m').value, 152300 * (1 + 0.015 * 10 / 365));
});

test('interest already earned: in the balance, not in the cost; it can be changed later', () => {
  const b = setup();
  assert.ok(b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 110000, price: 100000 / 110000, amount: 100000, date: '2026-12-21',
    holding: { name: 'Coop', kind: 'deposit', interestRate: 2, maturityDate: '2027-06-21', taxFree: true } }).ok);
  let h = b.holding('Coop');
  assert.equal(h.quantity, 110000); near(h.value, 110000); near(h.unrealized, 10000);
  assert.equal(h.earnedBefore, 10000); assert.equal(h.taxFree, true);
  assert.match(b.api({ action: 'updateHolding', id: h.id, earnedBefore: 110000 }).error, /less than/);
  assert.ok(b.api({ action: 'updateHolding', id: h.id, earnedBefore: 4000, taxFree: false }).ok);
  h = b.holding('Coop');
  near(h.cost, 106000); near(h.value, 110000); near(h.unrealized, 4000); assert.equal(h.taxFree, false); assert.equal(h.interestRate, 2);
  // a deposit added without it can get it later
  b.add(); const k = b.holding('KBank 12m');
  assert.equal(k.taxFree, false); assert.equal(k.earnedBefore, 0);
  assert.ok(b.api({ action: 'updateHolding', id: k.id, earnedBefore: 5000 }).ok);
  near(b.holding('KBank 12m').cost, 95000);
});
