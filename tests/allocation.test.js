// Allocation classes (js/portfolio.js): mutual funds split into SSF, RMF, ThaiESG and the rest.
// The front-end files are run on their own in a sandbox (no page access needed); FundGroup is saved through the real backend.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createBackend, MONEY_ID } = require('./harness');

const ctx = {};
vm.createContext(ctx);
for (const f of ['grouping.js', 'portfolio.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), ctx, { filename: f });
const cls = (name, symbol, extra) => ctx.holdingClass(Object.assign({ kind: 'fund', name, symbol: symbol || '' }, extra || {}));

test('funds are sorted into SSF, RMF and ThaiESG by name or symbol; anything else is the rest', () => {
  const want = {
    SSF: ['KT70/30S-SSF', 'KTSTPLUS-SSF', 'KT-US-SSF', 'SSFBINCOME', 'B-INCOMESSF', 'BEQSSF'],
    RMF: ['KT-VIETNAM RMF', 'RMF3', 'TLUSGOVRMF'],
    ThaiESG: ['KTAG70/30-ThaiESG', 'KTESGSI-ThaiESG', 'Some Thai ESG fund'],
    'Mutual funds': ['K-USA-A(A)', 'KT-ESG-A', 'SCBS&P500'],
  };
  for (const group of Object.keys(want)) for (const n of want[group]) {
    assert.equal(cls(n), group, n + ' as the name');
    assert.equal(cls('My fund', n), group, n + ' as the symbol');
  }
  assert.equal(cls('SSF look-alike', '', { fundGroup: 'Other' }), 'Mutual funds', 'the group set by hand wins');
  assert.equal(cls('Plain name', '', { fundGroup: 'RMF' }), 'RMF');
  assert.equal(ctx.holdingClass({ kind: 'etf', name: 'RMF', symbol: 'X' }), 'Global ETFs', 'only mutual funds are split');
});

test('each group adds up on its own; a fund with 0 units adds nothing', () => {
  const f = (name, value) => ({ kind: 'fund', name, value });
  ctx.investHoldings = () => [f('A-SSF', 100), f('B-SSF', 50), f('BEQSSF', 0), f('C RMF', 30), f('D-ThaiESG', 20), f('E', 5)];
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.allocation().byClass)), { SSF: 150, RMF: 30, ThaiESG: 20, 'Mutual funds': 5 });
});

test('the group set by hand is saved in its own column; other edits keep it; an unknown one is refused', () => {
  const b = createBackend({ now: '2026-12-28T03:00:00Z' });
  b.props.MONEY_SHEET_ID = MONEY_ID; b.money.setFlows([]);
  assert.ok(b.api({ action: 'addHoldingTxn', type: 'buy', quantity: 10, price: 10, date: '2026-12-01', holding: { name: 'Fund A', kind: 'fund' } }).ok);
  const h = () => b.api({ action: 'getHoldings' }).holdings[0];
  assert.equal(h().fundGroup, '');
  assert.ok(b.api({ action: 'updateHolding', id: h().id, fundGroup: 'RMF' }).ok);
  assert.ok(b.api({ action: 'updateHolding', id: h().id, currentPrice: 12 }).ok);
  assert.equal(h().fundGroup, 'RMF'); assert.equal(h().value, 120); assert.equal(h().bank, '');
  assert.match(b.api({ action: 'updateHolding', id: h().id, fundGroup: 'LTF' }).error, /Unknown fund group/);
  assert.ok(b.api({ action: 'updateHolding', id: h().id, fundGroup: '' }).ok);
  assert.equal(h().fundGroup, '', 'back to automatic');
});

test('yearly return of a deposit counts from its balance when added, not from your own money; a renewal is no cash flow', () => {
  ctx.todayStr = () => '2027-06-21';
  const h = { kind: 'deposit', quantity: 112000, value: 112000, txns: [
    { type: 'buy', date: '2027-06-01', quantity: 2000, amount: 0, termEnd: '2027-06-01' },
    { type: 'buy', date: '2026-06-21', quantity: 110000, amount: 100000, termEnd: '' }] };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.holdingFlows(h, true))), [['2026-06-21', -110000], ['2027-06-21', 112000]]);
  const p = ctx.holdingPerf(h);
  assert.equal(p.gain, 12000, 'the profit still includes the earlier interest');
  assert.ok(Math.abs(p.irr - 2000 / 110000) < 0.001, 'about 1.8% a year, got ' + p.irr);
});

test('properties count in Allocation as Real estate, at their value, in THB', () => {
  ctx.investHoldings = () => [{ kind: 'gold', value: 100, quantity: 1 }];
  ctx.holdings = [{ kind: 'property', value: 900, quantity: 1 }, { kind: 'property', value: 500, quantity: 0 }, { kind: 'vehicle', value: 300, quantity: 1 }];
  const a = JSON.parse(JSON.stringify(ctx.allocation()));
  assert.deepEqual(a.byClass, { Gold: 100, 'Real estate': 900 }, 'a sold property and a car are left out');
  assert.equal(a.byCur.THB, 900); assert.equal(a.total, 1000);
  delete ctx.holdings;
});
