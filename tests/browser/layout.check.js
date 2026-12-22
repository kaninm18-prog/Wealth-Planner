#!/usr/bin/env node
// Browser check of the layout on a laptop (1280 px) and a phone (390 px), measured — not part of `npm test`.
// Run from the repo root:   node tests/browser/layout.check.js [screenshot-dir]
// Laptop: wider content, the totals in one row, the brokers beside the holdings, forms and the Portfolio as centred
// windows (the Portfolio still 500 px, so its charts look as on a phone). Phone: everything as before.
// Same data and stubbed backend as screens.check.js (nothing reaches Google).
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

  const box = (page, sel) => page.$eval(sel, el => { const b = el.getBoundingClientRect(); return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), r: Math.round(b.right), b: Math.round(b.bottom) }; });

  for (const theme of ['light', 'dark']) {
    const { ctx, page } = await open(theme, { width: 1280, height: 800 });
    await page.locator('#brokers-section .hold-card').first().waitFor();
    await check(theme + ', 1280 px: wider content, totals in one row, brokers beside the holdings', async () => {
      const main = await box(page, 'main');
      assert.ok(main.w >= 1000 && main.w <= 1120, 'content up to 1120 px (' + main.w + ')');
      const tiles = await page.$$eval('#home-totals > *', els => els.map(e => Math.round(e.getBoundingClientRect().top)));
      assert.equal(tiles.length, 4); assert.equal(new Set(tiles).size, 1, 'the four totals in one row');
      const hold = await box(page, '#holdings-section'), brk = await box(page, '#brokers-section');
      assert.ok(brk.x > hold.r && Math.abs(brk.y - hold.y) <= 2, 'brokers beside the holdings, both at the top');
      assert.equal(await page.$eval('#holdings-section', el => el.firstElementChild.className), 'pf-entry', 'Portfolio entry still first');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 1280), 'no sideways scroll');
      await shot(page, 'layout-1280-' + theme);
    });
    await check(theme + ', 1280 px: a holding and the Portfolio open as centred windows', async () => {
      await page.evaluate(() => openHolding('H2'));
      await page.waitForTimeout(400);
      const m = await box(page, '#holding-modal .modal');
      assert.ok(m.y >= 20 && m.b <= 780 && m.w <= 560 && Math.abs(m.x + m.w / 2 - 640) <= 2, 'centred window (' + JSON.stringify(m) + ')');
      assert.equal(await page.isVisible('#holding-modal .modal-handle'), false, 'no sheet handle on a window');
      await page.evaluate(() => { closeModal('holding-modal'); openPortfolio(); setPfTab('retirement'); });
      await page.waitForTimeout(500);
      const p = await box(page, '#portfolio-modal .annual-modal');
      assert.ok(p.w === 500 && p.y >= 10 && Math.abs(p.x + p.w / 2 - 640) <= 2, 'Portfolio: a 500 px window, top showing (' + JSON.stringify(p) + ')');
      await page.evaluate(() => closePortfolio());
    });
    assert.deepEqual(page.errors, [], 'console errors');
    await ctx.close();
  }
  {
    const { ctx, page } = await open('light');
    await check('390 px: unchanged — one column, forms from the bottom', async () => {
      const hold = await box(page, '#holdings-section'), brk = await box(page, '#brokers-section');
      assert.ok(brk.y >= hold.b && Math.abs(brk.x - hold.x) <= 2, 'brokers under the holdings');
      const tiles = await page.$$eval('#home-totals > *', els => els.map(e => Math.round(e.getBoundingClientRect().top)));
      assert.equal(new Set(tiles).size, 2, 'totals in two rows of two');
      await page.evaluate(() => openHolding('H2'));
      await page.waitForTimeout(400);
      const m = await box(page, '#holding-modal .modal');
      assert.ok(Math.abs(m.b - 844) <= 1 && m.w === 390, 'from the bottom, full width');
      assert.equal(await page.isVisible('#holding-modal .modal-handle'), true);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
    });
    assert.deepEqual(page.errors, [], 'console errors');
    await ctx.close();
  }
  await browser.close();
  srv.close();
  console.log(results.length + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
