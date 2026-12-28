#!/usr/bin/env node
// Browser check of the provident fund (docs/pvd-tax-plan.md part A) — not part of `npm test`.
// Run from the repo root:   node tests/browser/pvd.check.js [screenshot-dir]
// Same data and stubbed backend as screens.check.js, plus a provident fund. Checks at 390 px, light and dark:
// its card, its screen, updating the balance, adding a contribution (and adding the fund the first time),
// the Brokers section, grouping by broker, and the Retirement tab using it without counting it twice.
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.argv[2] || '';
const FAKE_URL = 'https://script.google.com/macros/s/FAKE-FOR-TESTS/exec';
const TOKEN = 'tok-PLAINTEXT-screens';
const PIN = '123456';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(ROOT, p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f)) { rsp.writeHead(404); rsp.end(); return; }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
      rsp.end(fs.readFileSync(f));
    }).listen(0, '127.0.0.1', () => res(srv));
  });
}

// A holding as the backend sends it (only the fields the screens use)
function H(id, name, kind, qty, price, avg, txns, extra) {
  const inv = !['property', 'vehicle', 'electronics', 'other'].includes(kind);
  return Object.assign({ id, name, kind, group: inv ? 'investment' : 'asset', symbol: '', unit: inv ? 'units' : '', note: '', quantity: qty,
    value: qty * price, cost: qty * avg, unrealized: qty * (price - avg), realized: 0, dividends: 0, fees: 0, taxWithheld: 0, avgCost: avg,
    priced: true, currentPrice: price, priceDate: '2026-11-20', autoPrice: false, invested: qty * avg, proceeds: 0,
    firstDate: '2026-01-05', lastDate: '2026-01-05', txns,
    firstBuy: txns.filter(t => t.type === 'buy').map(t => t.date).sort()[0] || '' }, extra || {});   // as the backend sends it
}
const T = (id, type, date, quantity, price, account) => ({ id, type, date, quantity, price, amount: quantity * price, account, fee: 0, note: '' });
const holdings = [
  H('H1', 'PTT', 'stock', 100, 35, 30, [T('X1', 'buy', '2026-01-05', 100, 30, 'Kasikorn Securities')], { symbol: 'PTT.BK', unit: 'shares', autoPrice: true, priceSource: 'market' }),
  // a tax fund: the 2016 lot is free since 2026-02-01, the 2026 lot is locked until 2036 (sales come from the oldest units first)
  H('H2', 'KFSSF', 'fund', 1000, 12, 11, [Object.assign(T('X3', 'buy', '2026-01-10', 600, 11, 'Kasikorn Securities'), { lockUntil: '2036-01-10' }),
    Object.assign(T('X2', 'buy', '2016-02-01', 400, 11, 'Finnomena'), { lockUntil: '2026-02-01' }),
    Object.assign(T('X8', 'sell', '2015-12-01', 50, 10, 'Kasikorn Securities'), { switchId: 'SW1', switchValue: 600 })],
    { lockedQty: 600, freeQty: 400, nextUnlock: { date: '2036-01-10', quantity: 600 },
      lots: [{ id: 'X2', date: '2016-02-01', quantity: 400, lockUntil: '2026-02-01', locked: false },
             { id: 'X3', date: '2026-01-10', quantity: 600, lockUntil: '2036-01-10', locked: true }] }),
  // switched in from KFSSF (cost carried over): SwitchId links both sides
  H('H6', 'SCBSSF', 'fund', 50, 12, 10, [Object.assign(T('X9', 'buy', '2015-12-01', 50, 10, 'Kasikorn Securities'), { switchId: 'SW1', switchValue: 600, lockUntil: '2030-06-15' })]),
  // price still the purchase placeholder: the last refresh couldn't reach Yahoo
  H('H3', 'Gold bar', 'gold', 1, 42000, 40000, [T('X4', 'buy', '2026-02-01', 1, 40000, '')], { unit: 'baht-weight', autoPrice: true,
    priceSource: 'trade', priceDate: '2026-02-01', priceError: 'Yahoo not allowed yet — run testPriceSources once in Apps Script' }),
  H('H4', 'Honda Jazz', 'vehicle', 1, 450000, 500000, [T('X5', 'buy', '2025-06-01', 1, 500000, '')]),
  H('H5', 'Sold out', 'stock', 0, 40, 0, [T('X7', 'sell', '2026-05-01', 10, 40, 'Kasikorn Securities'), T('X6', 'buy', '2026-01-02', 10, 30, 'Kasikorn Securities')],
    { realized: 100, invested: 300, proceeds: 400 }),
];
holdings.push(H('P1', 'Company PVD', 'pvd', 9000, 1, 0, [
  Object.assign(T('C3', 'buy', '2026-11-25', 3000, 1, ''), { contributor: 'you' }), Object.assign(T('C2', 'buy', '2026-10-25', 3000, 1, ''), { contributor: 'employer' }),
  Object.assign(T('C1', 'buy', '2026-10-25', 3000, 1, ''), { contributor: 'you' })], { unit: 'baht', value: 103000, cost: 9000, unrealized: 94000, avgCost: 0,
  currentPrice: 100000, priceDate: '2026-10-31', priceSource: 'manual', firstBuy: '2026-10-25',
  pvd: { you: 6000, employer: 3000, balance: 100000, balanceDate: '2026-10-31', sinceBalance: 3000 } }));
const total = holdings.reduce((a, h) => a + h.value, 0);
const bootstrap_investments = () => total - 450000;
const bootstrap = {
  ok: true, prices: { last: '2026-11-20T07:00:00Z', daily: true },
  holdings: { ok: true, holdings, totals: { value: total, cost: 0, unrealized: 0, realized: 100, dividends: 0, investments: total - 450000, assets: 450000 } },
  portfolio: { ok: true, targets: {}, benchmarkSymbol: 'INDEXBKK:SET', benchmark: null, tradeCount: 0 },
  backup: { last: '2026-12-14', weekly: true },
  trades: [],
  retirement: [{ id: 'R1', name: 'SecretPlanRRR', savedAt: '2026-12-20T03:00:00Z', inputs: { age: 35, retireAge: 60, lifeAge: 90, spend: 50000, income: 0,
    inflation: 3, pf: 1200000, saving: 20000, saveUp: 3, retPre: 6, retPost: 4, assetsFromApp: true } }],
  brokers: { ok: true, flows: { status: 'ok', setUp: true },
    other: { name: 'Other assets', value: 492000, positions: [{ id: 'H3', quantity: 1 }, { id: 'H4', quantity: 1 }] },
    pvd: { name: 'Provident fund', currency: 'THB', value: 103000, valueThb: 103000, positions: [{ id: 'P1', name: 'Company PVD', kind: 'pvd', quantity: 9000, valueThb: 103000 }] },
    brokers: [
      { name: 'Finnomena', currency: 'THB', rate: 1, saved: true, dividendsTo: '', cash: 0, cashThb: 0, holdings: 4800, value: 4800, valueThb: 4800,
        positions: [{ id: 'H2', name: 'KFSSF', kind: 'fund', quantity: 400, valueThb: 4800 }], warnings: [] },
      { name: 'Kasikorn Securities', currency: 'THB', rate: 1, saved: true, dividendsTo: '', cash: 1000, cashThb: 1000, holdings: 10700, value: 11700, valueThb: 11700,
        positions: [{ id: 'H1', name: 'PTT', kind: 'stock', quantity: 100, valueThb: 3500 }, { id: 'H2', name: 'KFSSF', kind: 'fund', quantity: 600, valueThb: 7200 },
          { id: 'H6', name: 'SCBSSF', kind: 'fund', quantity: 50, valueThb: 600 }], warnings: [] },
    ] },
};

(async () => {
  const srv = await serve();
  const BASE = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const results = [];
  const check = async (name, fn) => { await fn(); results.push(name); console.log('✓ ' + name); };

  async function open(theme, vp) {
    const ctx = await browser.newContext({ viewport: vp || { width: 390, height: 844 }, serviceWorkers: 'block', colorScheme: theme });
    const page = await ctx.newPage();
    page.errors = []; page.calls = [];
    page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
    page.on('pageerror', e => page.errors.push(String(e)));
    await page.route(/script\.google(usercontent)?\.com/, async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      page.calls.push(body);
      const ans = body.token !== TOKEN ? { ok: false, auth: true, error: 'unauthorized' }
        : body.action === 'bootstrap' ? bootstrap : body.action === 'setBirthDate' ? { ok: true, birthDate: body.birthDate }
        : body.action === 'saveRetirementScenario' ? { ok: true, id: body.id, savedAt: '2026-12-21T03:00:00Z' }
        : body.action === 'backupNow' ? { ok: true, name: 'Wealth Planner - backup 2026-12-16', last: '2026-12-16' }
        : body.action === 'addHoldingTxn' && body.type === 'sell' && body.quantity > 1000 ? { ok: false, error: 'You only hold 100 shares' }
        : { ok: true, updated: [], failed: [], rates: {} };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) });
    });
    await page.goto(BASE);
    await page.locator('#setup-screen').waitFor();
    await page.fill('#script-url-input', FAKE_URL);
    await page.fill('#script-token-input', TOKEN);
    await page.click('.setup-btn');
    for (const k of PIN + PIN) await page.keyboard.press(k);
    await page.locator('#holdings-section .hold-group').first().waitFor();
    return { ctx, page };
  }
  const shot = async (page, name, full) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: !!full }); };
  const groups = page => page.locator('#holdings-section .hold-group-name').allTextContents();
  const fits = async page => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 390), true, 'no sideways scroll at 390px');


  for (const theme of ['light', 'dark']) {
    const { ctx, page } = await open(theme);
    await check(theme + ': the card shows who put in what and the statement date; grouped under "Provident fund"', async () => {
      const g = page.locator('.hold-group', { hasText: 'Provident fund' });
      assert.match(await g.locator('.hold-group-head').textContent(), /Provident fund\s*1/);
      const card = g.locator('.hold-card');
      assert.match(await card.textContent(), /Company PVD.*you ฿6,000 · employer ฿3,000 · statement 31 Oct.*฿103,000/s);
      assert.doesNotMatch(await card.textContent(), /no price yet|avg|units/);
      await fits(page);
      await card.scrollIntoViewIfNeeded(); await shot(page, 'pvd-card-' + theme);
    });
    await check(theme + ': its screen: balance, put in, growth, this year\'s own contributions; no Buy/Sell/Dividend/Switch', async () => {
      await page.evaluate(() => openHolding('P1'));
      const body = await page.locator('#hd-body').textContent();
      assert.match(body, /Balance\s*฿103,000\s*statement 31 Oct 2026 \+ ฿3,000 put in since/);
      assert.match(body, /Put in\s*฿9,000\s*you ฿6,000 · employer ฿3,000/);
      assert.match(body, /You put in 2026\s*฿6,000\s*counts for tax/);
      assert.equal(await page.inputValue('#pvd-bal'), '100000'); assert.equal(await page.inputValue('#pvd-bal-date'), '2026-10-31');
      const acts = await page.locator('#hd-actions').textContent();
      assert.match(acts, /\+ Contribution/); assert.doesNotMatch(acts, /Buy|Sell|Dividend|Switch/);
      assert.match(await page.locator('#hd-history').textContent(), /Contribution · you.*Contribution · employer/s);
      await fits(page);
      await page.waitForTimeout(400); await shot(page, 'pvd-detail-' + theme);
    });
    await check(theme + ': update the balance → updateHolding with the balance and the statement date', async () => {
      await page.fill('#pvd-bal', '112000'); await page.fill('#pvd-bal-date', '2026-11-30');
      const n = page.calls.length;
      await page.click('text=Update balance');
      for (let i = 0; i < 50 && !page.calls.slice(n).some(x => x.action === 'updateHolding'); i++) await page.waitForTimeout(100);
      const c = page.calls.slice(n).find(x => x.action === 'updateHolding');
      assert.deepEqual([c.id, c.currentPrice, c.priceDate], ['P1', 112000, '2026-11-30']);
    });
    await check(theme + ': + Contribution is filled with last time\'s amounts and sends one entry each', async () => {
      await page.evaluate(() => openHolding('P1'));
      await page.click('#hd-actions >> text=+ Contribution');
      assert.equal(await page.inputValue('#pvd-you'), '3000'); assert.equal(await page.inputValue('#pvd-employer'), '3000');
      assert.equal(await page.locator('#pvd-name-group').isVisible(), false);
      await fits(page);
      await page.waitForTimeout(350); await shot(page, 'pvd-form-' + theme);
      const n = page.calls.length;
      await page.click('#pvd-save');
      await page.waitForFunction(() => !document.querySelector('#pvd-modal.open'));
      const sent = page.calls.slice(n).filter(x => x.action === 'addHoldingTxn');
      assert.deepEqual(sent.map(x => [x.holdingId, x.contributor, x.amount, x.type]), [['P1', 'you', 3000, 'buy'], ['P1', 'employer', 3000, 'buy']]);
      assert.ok(sent.every(x => /^X/.test(x.id)), 'each with a client id (safe to resend)');
      await page.evaluate(() => closeModal('holding-modal'));
    });
    await check(theme + ': adding a fund: chosen from + Add asset, its own form; both entries name the same new id', async () => {
      await page.evaluate(() => openTrade('buy'));
      await page.selectOption('#tr-holding', '');
      await page.selectOption('#tr-kind', 'pvd');
      await page.waitForFunction(() => document.querySelector('#pvd-modal.open'));
      assert.equal(await page.locator('#trade-modal').evaluate(e => e.classList.contains('open')), false);
      assert.equal(await page.locator('#pvd-name-group').isVisible(), true);
      assert.match(await page.textContent('#pvd-hint'), /what is already in the fund.*dated to the statement/);
      assert.equal(await page.textContent('#pvd-you-l'), 'You, so far (฿)');
      await fits(page); await page.waitForTimeout(350); await shot(page, 'pvd-new-' + theme);
      await page.click('#pvd-save');
      assert.equal(await page.locator('#pvd-modal').evaluate(e => e.classList.contains('open')), true, 'a name is needed');
      await page.fill('#pvd-name', 'New PVD'); await page.fill('#pvd-you', '2500'); await page.fill('#pvd-employer', '2500');
      const n = page.calls.length;
      await page.click('#pvd-save');
      await page.waitForFunction(() => !document.querySelector('#pvd-modal.open'));
      const sent = page.calls.slice(n).filter(x => x.action === 'addHoldingTxn');
      assert.equal(sent.length, 2);
      assert.deepEqual([sent[0].holding.name, sent[0].holding.kind, sent[0].holding.unit, sent[0].contributor], ['New PVD', 'pvd', 'baht', 'you']);
      assert.ok(sent[0].holding.id && sent[1].holdingId === sent[0].holding.id, 'the second entry names the new fund');
      assert.equal(sent[1].contributor, 'employer');
      await page.evaluate(() => closeModal('holding-modal'));
    });
    await check(theme + ': the Brokers section lists it on its own line', async () => {
      assert.match(await page.locator('#brokers-section').textContent(), /Other assets \(no broker\)\s*฿492,000.*🏢 Provident fund\s*฿103,000/s);
    });
    await check(theme + ': by broker, it is its own group (not in Other assets)', async () => {
      await page.locator('.hold-mode .type-tab', { hasText: 'Broker' }).click();
      const names = (await page.locator('#holdings-section .hold-group-name').allTextContents()).map(t => t.replace(/^▾/, '').trim());
      assert.ok(names.includes('🏢 Provident fund 1'), names.join(' | '));
      assert.ok(names.includes('📦 Other assets 2'), 'Other assets keeps the gold bar and the car only');
      await page.locator('.hold-mode .type-tab', { hasText: 'Type' }).click();
    });
    await check(theme + ': Retirement uses it for "Provident fund" and leaves it out of "Invested assets"', async () => {
      await page.evaluate(() => { openPortfolio(); setPfTab('retirement'); });
      await page.waitForSelector('#rt-pf');
      assert.equal(await page.inputValue('#rt-pf'), '103000');
      assert.equal(await page.locator('#rt-pf').isDisabled(), true);
      const inv = await page.evaluate(() => (holdingTotals.investments || 0) + brokerCashThb());
      assert.equal(await page.inputValue('#rt-assets'), String(Math.round(inv - 103000)), 'not counted twice');
      await page.click('#rt-pffromapp');
      assert.equal(await page.locator('#rt-pf').isDisabled(), false, 'can be typed instead');
      await page.fill('#rt-name', 'Typed PVD');
      const n = page.calls.length;
      await page.click('#pf-body .rt-save button');
      await page.waitForTimeout(400);
      const c = page.calls.slice(n).find(x => x.action === 'saveRetirementScenario');
      assert.equal(c.inputs.pfFromApp, false); assert.equal(c.inputs.pf, 103000);
      await page.evaluate(() => closePortfolio());
    });
    assert.deepEqual(page.errors, [], 'console errors');
    await ctx.close();
  }
  await browser.close();
  srv.close();
  console.log(results.length + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
