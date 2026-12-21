// Retirement planner: saved scenarios in the sheet (src/20_retirement.gs) and the maths (js/retire.js).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend } = require('./harness');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
// The app's own file, as the browser loads it (one global, RetireCalc)
const R = (() => { const c = {}; vm.createContext(c); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'retire.js'), 'utf8') + ';this.RetireCalc = RetireCalc;', c); return c.RetireCalc; })();

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= (tol || 0.01), (msg || '') + ` expected ${b}, got ${a}`);
const BASE = { age: 35, retireAge: 60, lifeAge: 90, spend: 50000, income: 0, inflation: 3, assets: 1030000, pf: 1200000,
  saving: 0, saveUp: 0, retPre: 6, retPost: 4, assetsFromApp: true };

// ── scenarios in the sheet ──
test('save, list (newest first), update by Id and delete a scenario', () => {
  const b = createBackend({ now: '2026-12-21T03:00:00Z' });
  const a = b.api({ action: 'saveRetirementScenario', name: 'Retire at 60', inputs: BASE });
  assert.ok(a.ok); assert.match(a.id, /^R/);
  assert.deepEqual(JSON.parse(JSON.stringify(b.sheets.RetirementScenarios.rows[0])), ['Id', 'Name', 'Inputs', 'SavedAt']);
  b.context.__NOW = Date.parse('2026-12-21T04:00:00Z');
  const c = b.api({ action: 'saveRetirementScenario', id: 'Rclient1', name: 'Retire at 55', inputs: Object.assign({}, BASE, { retireAge: 55, assetsFromApp: false }) });
  assert.equal(c.id, 'Rclient1', 'a client id is kept (no duplicate on a resend)');
  let list = b.api({ action: 'getRetirementScenarios' }).scenarios;
  assert.deepEqual(list.map(s => s.name), ['Retire at 55', 'Retire at 60']);
  assert.equal(list[0].inputs.retireAge, 55); assert.equal(list[0].inputs.assetsFromApp, false);
  assert.equal(list[1].inputs.assetsFromApp, true);
  // saving again under the same Id replaces it
  b.api({ action: 'saveRetirementScenario', id: 'Rclient1', name: 'Retire at 56', inputs: Object.assign({}, BASE, { retireAge: 56 }) });
  list = b.api({ action: 'getRetirementScenarios' }).scenarios;
  assert.equal(list.length, 2); assert.equal(list.find(s => s.id === 'Rclient1').name, 'Retire at 56');
  // in bootstrap too
  assert.equal(b.api({ action: 'bootstrap' }).retirement.length, 2);
  assert.ok(b.api({ action: 'deleteRetirementScenario', id: 'Rclient1' }).ok);
  assert.deepEqual(b.api({ action: 'getRetirementScenarios' }).scenarios.map(s => s.name), ['Retire at 60']);
  assert.equal(b.api({ action: 'deleteRetirementScenario', id: 'nope' }).ok, false);
});

test('only the planner\'s own fields are stored; a name and sensible ages are required', () => {
  const b = createBackend();
  const r = b.api({ action: 'saveRetirementScenario', name: 'X', inputs: Object.assign({}, BASE, { evil: '<script>', spend: '45000' }) });
  assert.ok(r.ok);
  const stored = JSON.parse(b.sheets.RetirementScenarios.rows[1][2]);
  assert.equal(stored.evil, undefined); assert.equal(stored.spend, 45000);
  assert.equal(b.api({ action: 'saveRetirementScenario', name: ' ', inputs: BASE }).ok, false);
  assert.match(b.api({ action: 'saveRetirementScenario', name: 'Y', inputs: Object.assign({}, BASE, { retireAge: 30 }) }).error, /ages/);
});

// ── the maths (same as the prototype) ──
const pct = o => Object.assign({}, o, { inflation: o.inflation / 100, saveUp: o.saveUp / 100, retPre: o.retPre / 100, retPost: o.retPost / 100 });

test('target = present value of inflation-growing withdrawals; no saving → projected is the balance grown', () => {
  const r = R.plan(pct(BASE));
  assert.equal(r.years, 25);
  near(r.spendAtRet, 50000 * Math.pow(1.03, 25), 0.001);
  near(r.withdraw, r.spendAtRet, 0.001);
  // closed form vs a month-by-month sum
  const m = y => Math.pow(1 + y, 1 / 12) - 1, rr = m(0.04), g = m(0.03);
  let pv = 0; for (let k = 0; k < 360; k++) pv += r.withdraw * Math.pow(1 + g, k) / Math.pow(1 + rr, k);
  near(r.target, pv, 1);
  near(r.projected, 2230000 * Math.pow(1.06, 25), 1);
  near(r.gap, r.target - r.projected, 0.001);
  near(r.rule25, 25 * 12 * r.withdraw, 0.001);
});

test('saving needed closes the gap exactly; money runs out before 90 when short and lasts when on track', () => {
  const short = R.plan(pct(BASE));
  assert.ok(short.gap > 0 && short.runOut !== null && short.runOut < 90);
  const fixed = R.plan(pct(Object.assign({}, BASE, { saving: short.needed })));
  near(fixed.gap, 0, 1, 'saving the needed amount leaves no gap');
  assert.equal(fixed.runOut, null);
  near(fixed.leftover, 0, 50, 'and the money lasts exactly until 90');
  // a raise in saving each year
  const up = R.plan(pct(Object.assign({}, BASE, { saving: 10000, saveUp: 5 })));
  assert.equal(up.yearly.length, 25);
  near(up.yearly[0].saved, 120000, 0.001); near(up.yearly[1].saved, 126000, 0.001);
  const put = up.yearly.reduce((a, y) => a + y.saved, 0), earn = up.yearly.reduce((a, y) => a + y.growth, 0);
  near(2230000 + put + earn, up.projected, 1, 'start + put in + earned = projected');
});

test('what-if rows: each changes one input; an impossible one gives no result', () => {
  const rows = R.whatIf(BASE);
  assert.equal(rows[0].label, 'As entered');
  const later = rows.find(x => x.label === 'Retire 2 years later');
  near(later.r.years, 27, 0);
  const tight = R.whatIf(Object.assign({}, BASE, { retireAge: 36 })).find(x => x.label === 'Retire 2 years earlier');
  assert.equal(tight.r, null);
  assert.equal(R.check(Object.assign({}, BASE, { lifeAge: 50 })), 'Plan until an age after you retire.');
});
