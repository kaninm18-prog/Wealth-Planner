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
