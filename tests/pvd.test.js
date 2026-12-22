// Provident fund (docs/pvd-tax-plan.md part A): a holding of kind "pvd" whose value comes from the statement
// balance, with contributions from you and your employer. Run with `npm test`.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend } = require('./harness');

function setup() {
  const b = createBackend();
  const pvd = () => b.api({ action: 'getHoldings' }).holdings.find(h => h.kind === 'pvd');
  const add = (amount, contributor, date, holdingId) => b.api(Object.assign({ action: 'addHoldingTxn', type: 'buy', amount, contributor, date },
    holdingId ? { holdingId } : { holding: { name: 'Company PVD', kind: 'pvd', unit: 'baht' } }));
  return { api: b.api, sheets: b.sheets, pvd, add };
}

test('contributions: Quantity = Amount, who paid is kept, no price is set; value = what was put in until a statement', () => {
  const { sheets, pvd, add } = setup();
  const r = add(3000, 'you', '2026-10-25');
  assert.ok(r.ok, JSON.stringify(r));
  add(3000, 'employer', '2026-10-25', r.holdingId);
  add(3000, 'you', '2026-11-25', r.holdingId);
  const h = pvd();
  assert.equal(h.group, 'investment');
  assert.equal(h.quantity, 9000); assert.equal(h.cost, 9000); assert.equal(h.value, 9000);
  assert.deepEqual(h.pvd, { you: 6000, employer: 3000, balance: 0, balanceDate: '', sinceBalance: 0 });
  assert.equal(h.currentPrice, 0, 'a contribution never becomes a "price"');
  const head = [...sheets.HoldingTxns.rows[0]];
  assert.equal(head[18], 'Contributor', 'the new column is appended at the end');
  assert.deepEqual(sheets.HoldingTxns.rows.slice(1).map(x => x[18]), ['you', 'employer', 'you']);
});

test('the statement balance is the value; contributions after its date are added until the next one', () => {
  const { api, pvd, add } = setup();
  const r = add(5000, 'you', '2026-09-25');
  add(5000, 'employer', '2026-09-25', r.holdingId);
  add(5000, 'you', '2026-10-25', r.holdingId);
  api({ action: 'updateHolding', id: r.holdingId, currentPrice: 120000, priceDate: '2026-09-30' });   // statement: ฿120,000 on 30 Sep
  let h = pvd();
  assert.equal(h.value, 125000, 'balance + the October contribution');
  assert.equal(h.pvd.sinceBalance, 5000); assert.equal(h.pvd.balanceDate, '2026-09-30');
  assert.equal(h.unrealized, 125000 - 15000, 'growth = value − what was put in (here it holds money from before the app)');
  add(5000, 'you', '2026-09-30', r.holdingId);                     // dated on the statement day: already in it
  assert.equal(pvd().value, 125000);
  api({ action: 'updateHolding', id: r.holdingId, currentPrice: 131000, priceDate: '2026-10-31' });
  h = pvd();
  assert.equal(h.value, 131000); assert.equal(h.pvd.sinceBalance, 0);
});

test('it can\'t be sold or get a dividend here, and fees/locks are ignored', () => {
  const { api, pvd, add } = setup();
  const r = add(1000, 'you', '2026-10-25');
  assert.equal(api({ action: 'addHoldingTxn', type: 'sell', holdingId: r.holdingId, quantity: 100, price: 1, date: '2026-11-01' }).ok, false);
  assert.equal(api({ action: 'addHoldingTxn', type: 'dividend', holdingId: r.holdingId, amount: 10, account: 'X', date: '2026-11-01' }).ok, false);
  const x = api({ action: 'addHoldingTxn', type: 'buy', holdingId: r.holdingId, amount: 1000, fee: 50, lockUntil: '2040-01-01', date: '2026-11-25' });
  assert.ok(x.ok); assert.equal(x.lockUntil, '');
  assert.equal(pvd().fees, 0); assert.equal(pvd().lockedQty, 0);
});

test('exported as its own "Provident fund" row, not inside Other assets; the rows still add up', () => {
  const { api, sheets, add } = setup();
  api({ action: 'addHoldingTxn', type: 'buy', holding: { name: 'Car', kind: 'vehicle' }, quantity: 1, price: 400000, date: '2026-01-01' });
  const r = add(2000, 'you', '2026-10-25');
  api({ action: 'updateHolding', id: r.holdingId, currentPrice: 50000, priceDate: '2026-10-31' });
  const L = api({ action: 'getBrokers' });
  assert.equal(L.other.value, 400000, 'Other assets is only the car');
  assert.equal(L.pvd.name, 'Provident fund'); assert.equal(L.pvd.value, 50000);
  assert.equal(L.check.diff, 0);
  const rows = sheets._Export_Values.rows.slice(1).map(x => [x[0], x[2]]);
  assert.deepEqual(rows, [['Other assets', 400000], ['Provident fund', 50000]]);
  assert.equal(api({ action: 'setBroker', name: 'provident fund' }).ok, false, 'the name is kept for it');
});

test('no provident fund: no extra export row (nothing changes for Money Tracker)', () => {
  const { api, sheets } = setup();
  api({ action: 'addHoldingTxn', type: 'buy', holding: { name: 'Car', kind: 'vehicle' }, quantity: 1, price: 400000, date: '2026-01-01' });
  assert.equal(api({ action: 'getBrokers' }).pvd, null);
  assert.deepEqual(sheets._Export_Values.rows.slice(1).map(x => x[0]), ['Other assets']);
});

test('retirement scenarios keep whether the provident fund comes from the app (older ones: typed)', () => {
  const b = createBackend();
  b.api({ action: 'saveRetirementScenario', id: 'R1', name: 'A', inputs: { age: 35, retireAge: 60, lifeAge: 90, pf: 500000, pfFromApp: false } });
  b.api({ action: 'saveRetirementScenario', id: 'R2', name: 'B', inputs: { age: 35, retireAge: 60, lifeAge: 90, pfFromApp: true } });
  const by = {};
  b.api({ action: 'getRetirementScenarios' }).scenarios.forEach(s => { by[s.name] = s.inputs; });
  assert.equal(by.A.pfFromApp, false); assert.equal(by.A.pf, 500000);
  assert.equal(by.B.pfFromApp, true);
});
