#!/usr/bin/env node
// Browser check for the home screen and holding screens — not part of `npm test` (it needs Chromium + Playwright).
// Run from the repo root:   node tests/browser/screens.check.js [screenshot-dir]
// Serves the repo on localhost and stubs every Apps Script call (nothing reaches Google). Checks at 390px, light and
// dark, with no console errors: grouping by type / broker, folding a group, and that locking forgets it all.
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

  async function open(theme) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', colorScheme: theme });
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
        : body.action === 'saveLoan' || body.action === 'addLoanPayment' ? { ok: true, id: body.id }
        : body.action === 'backupNow' ? { ok: true, name: 'Wealth Planner - backup 2026-12-16', last: '2026-12-16' }
        : body.action === 'addHoldingTxn' && body.type === 'sell' && body.quantity > 1000 && body.holdingId !== 'HD' ? { ok: false, error: 'You only hold 100 shares' }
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
    await check(theme + ': the Portfolio entry is at the top, under the totals (not mixed in with the list\'s buttons)', async () => {
      const first = await page.$eval('#holdings-section', el => el.firstElementChild.className);
      assert.equal(first, 'pf-entry', 'first thing under the totals');
      assert.match(await page.textContent('.pf-entry'), /Portfolio.*allocation · returns · dividends · trading · retirement/);
      assert.equal(await page.locator('#holdings-section .btn-primary', { hasText: 'Portfolio' }).count(), 0, 'no big button at the bottom any more');
      const box = await page.locator('.pf-entry').boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 390, 'fits the screen');
      await page.click('.pf-entry');
      await page.waitForFunction(() => document.getElementById('portfolio-modal').classList.contains('open'));
      await page.evaluate(() => closePortfolio());
      await page.waitForTimeout(300);
      await shot(page, 'pf-entry-' + theme);
    });
    await check(theme + ': grouped by type, in the agreed order, with value, P/L and count', async () => {
      assert.deepEqual((await groups(page)).map(t => t.replace(/^▾/, '').trim()), ['📈 Stocks 1', '🏦 Mutual funds 2', 'SSF 2', '🥇 Gold 1', '🚗 Vehicles 1']);
      const head = await page.locator('.hold-group-head').first().textContent();
      assert.match(head, /฿3,500/); assert.match(head, /\+฿500 \(\+16\.7%\)/);
      assert.equal(await page.locator('.hold-mode .type-tab.active').textContent(), 'Type');
      assert.match(await page.locator('#holdings-section').textContent(), /Closed positions.*Sold out/s, 'closed positions keep their own section');
      assert.equal(await page.locator('#header-total').textContent(), '฿' + (total + 1000).toLocaleString('th-TH'), 'totals at the top unchanged');
      await fits(page);
      await shot(page, 'group-type-' + theme, true);
    });
    await check(theme + ': fold a group, then switch to Broker (choice saved, fold state memory only)', async () => {
      await page.locator('.hold-group-head').first().click();
      assert.equal(await page.locator('.hold-group').first().evaluate(e => e.classList.contains('shut')), true);
      assert.equal(await page.locator('.hold-group').first().locator('.hold-card').isVisible(), false);
      assert.equal(await page.locator('.hold-group-head').first().getAttribute('aria-expanded'), 'false');
      await page.locator('.hold-mode .type-tab', { hasText: 'Broker' }).click();
      assert.deepEqual((await groups(page)).map(t => t.replace(/^▾/, '').trim()),
        ['🏦 Kasikorn Securities 3', '🏦 Finnomena 1', '📦 Other assets 2']);
      const ks = page.locator('.hold-group').first();
      assert.match(await ks.textContent(), /600 units of 1,000/, 'a split holding shows that broker\'s part');
      assert.match(await ks.locator('.hold-group-head').textContent(), /฿11,300/);
      await page.locator('.hold-group-head', { hasText: 'Finnomena' }).click();
      const store = await page.evaluate(() => JSON.stringify(localStorage));
      assert.equal(await page.evaluate(() => localStorage.getItem('wealthHoldGroup')), 'broker');
      assert.ok(!/Finnomena|Kasikorn|KFSSF/.test(store), 'no broker or holding names in localStorage');
      await fits(page);
      await shot(page, 'group-broker-' + theme, true);
    });
    await check(theme + ': holding detail shows locked and free units and each lot', async () => {
      await page.evaluate(() => openHolding('H2'));
      const box = await page.locator('#hd-body .lock-box').textContent();
      assert.match(box, /Locked: 600 units until 10 Jan 2036, free: 400 units\./);
      assert.match(box, /Bought 1 Feb 2016 · 400 left.*free since 1 Feb 2026/);
      assert.match(box, /Bought 10 Jan 2026 · 600 left.*until 10 Jan 2036/);
      assert.match(await page.locator('#hd-history').textContent(), /🔒 until 10 Jan 2036/);
      await fits(page);
      await page.waitForTimeout(450);
      await shot(page, 'lock-detail-' + theme);
    });
    await check(theme + ': sell more than the free units → a clear warning, but the sale can still be saved', async () => {
      await page.evaluate(() => openTrade('sell', 'H2'));
      assert.equal(await page.locator('#tr-lock-group').isVisible(), false, 'no "Locked until" on a sale');
      await page.fill('#tr-qty', '400');
      assert.equal(await page.locator('#tr-lock-warn').isVisible(), false, 'the 400 free (oldest) units: no warning');
      assert.match(await page.locator('#tr-hint').textContent(), /Locked: 600, free to sell: 400/);
      await page.fill('#tr-qty', '500');
      assert.equal(await page.locator('#tr-lock-warn').textContent(),
        '⚠ Selling 100 locked units: you may lose the tax benefit and have to pay it back. The next 600 unlock on 10 Jan 2036.');
      await page.fill('#tr-price', '12');
      await fits(page);
      await page.locator('#tr-lock-warn').scrollIntoViewIfNeeded(); await page.waitForTimeout(450);
      await shot(page, 'lock-sell-warn-' + theme);
      const n = page.calls.length;
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const sent = page.calls.slice(n).find(c => c.action === 'addHoldingTxn');
      assert.equal(sent.type, 'sell'); assert.equal(sent.quantity, 500, 'not blocked');
      await page.evaluate(() => closeModal('holding-modal'));
    });
    await check(theme + ': buy form: "Locked until" with +10 / +8 / +5 years from the purchase date, or any date', async () => {
      await page.evaluate(() => openTrade('buy', 'H2'));
      assert.equal(await page.locator('#tr-lock-group').isVisible(), true);
      await page.fill('#tr-date', '2026-11-25'); await page.locator('#tr-date').dispatchEvent('change');
      await page.click('#tr-lock-quick >> text=+10 years');
      assert.equal(await page.inputValue('#tr-lock'), '2036-11-25');
      await page.fill('#tr-date', '2024-02-29'); await page.locator('#tr-date').dispatchEvent('change');
      assert.equal(await page.inputValue('#tr-lock'), '2034-02-28', 'follows the date; 29 Feb → 28 Feb');
      await page.click('#tr-lock-quick >> text=+5 years');
      assert.equal(await page.inputValue('#tr-lock'), '2029-02-28');
      await page.click('#tr-lock-quick >> text=+8 years');
      assert.equal(await page.locator('#tr-lock-quick .btn.active').textContent(), '+8 years');
      await page.fill('#tr-lock', '2031-12-31');
      assert.equal(await page.locator('#tr-lock-quick .btn.active').count(), 0, 'a typed date: no quick button lit');
      await page.fill('#tr-qty', '10'); await page.fill('#tr-price', '12');
      await fits(page);
      await shot(page, 'lock-buy-' + theme);
      const n = page.calls.length;
      await page.click('#tr-save');
      await page.locator('#trade-modal.open').waitFor({ state: 'detached' }).catch(() => {});
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const sent = page.calls.slice(n).find(c => c.action === 'addHoldingTxn');
      assert.equal(sent.lockUntil, '2031-12-31'); assert.equal(sent.date, '2024-02-29');
      await page.evaluate(() => { closeModal('holding-modal'); openTrade('buy', 'H4'); });
      assert.equal(await page.locator('#tr-lock-group').isVisible(), false, 'not for a car');
      await page.evaluate(() => openTrade('buy', 'H1'));
      assert.equal(await page.locator('#tr-lock-group').isVisible(), false, 'only for funds: not for a stock (PTT)');
      await page.evaluate(() => openTrade('buy'));            // a new holding: follows the Type chosen
      await page.selectOption('#tr-kind', 'stock');
      assert.equal(await page.locator('#tr-lock-group').isVisible(), false, 'new stock: hidden');
      await page.selectOption('#tr-kind', 'fund');
      assert.equal(await page.locator('#tr-lock-group').isVisible(), true, 'new mutual fund: shown');
      await page.click('#tr-lock-quick >> text=+10 years');
      await page.selectOption('#tr-kind', 'etf');
      assert.equal(await page.locator('#tr-lock-group').isVisible(), false, 'new ETF: hidden');
      await page.fill('#tr-name', 'Some ETF'); await page.fill('#tr-qty', '1'); await page.fill('#tr-price', '10');
      const m = page.calls.length;
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      assert.equal(page.calls.slice(m).find(c => c.action === 'addHoldingTxn').lockUntil, undefined, 'a hidden date is not sent');
      await page.evaluate(() => closeModal('holding-modal'));
      await page.evaluate(() => { openTrade('sell', 'H2'); });
      await page.fill('#tr-qty', '900');
      assert.equal(await page.locator('#tr-lock-warn').isVisible(), true);
      await page.evaluate(() => closeModal('trade-modal'));
    });
    await check(theme + ': new fund: the hint says funds are priced from the Thai SEC', async () => {
      await page.evaluate(() => openTrade('buy'));
      await page.selectOption('#tr-kind', 'fund');
      assert.match(await page.locator('#tr-new .fx-hint').textContent(), /e\.g\. KFSSF, or SEC:K-USA-A\(A\) for one class — the daily NAV comes from Finnomena .*, or from the Thai SEC/);
      await page.waitForTimeout(450);
      await fits(page);
      await shot(page, 'sec-hint-' + theme);
      await page.evaluate(() => closeModal('trade-modal'));
    });
    await check(theme + ': switch a fund: cost carried, lock dates carried oldest first, one action', async () => {
      await page.evaluate(() => openHolding('H2'));
      await page.locator('#hd-actions button', { hasText: 'Switch' }).click();
      assert.equal(await page.locator('#switch-modal').evaluate(e => e.classList.contains('open')), true);
      assert.equal(await page.inputValue('#sw-from'), 'H2');
      assert.equal(await page.locator('#sw-new').isVisible(), true, 'into a new fund by default');
      assert.equal(await page.inputValue('#sw-account'), 'Kasikorn Securities');
      await page.fill('#sw-out', '500'); await page.fill('#sw-in', '1000');
      const pv = await page.locator('#sw-preview').textContent();
      assert.match(pv, /Cost carried over: ฿5,500 \(avg ฿11 × 500\)\. No profit or loss is booked/);
      assert.match(pv, /400 units → 800 new\s*free/);
      assert.match(pv, /100 units → 200 new\s*🔒 until 10 Jan 2036/);
      await page.selectOption('#sw-to', 'H6');
      assert.equal(await page.locator('#sw-new').isVisible(), false);
      assert.equal(await page.locator('#sw-to option[value="H2"]').count(), 0, 'not into itself');
      await page.fill('#sw-value', '6100'); await page.fill('#sw-fee', '10');
      assert.match(await page.locator('#sw-preview').textContent(), /doesn't change except the fee/);
      await page.waitForTimeout(450);
      await fits(page);
      await page.locator('#sw-preview').scrollIntoViewIfNeeded();
      await shot(page, 'switch-form-' + theme);
      const n = page.calls.length;
      await page.click('#sw-save');
      await page.waitForFunction(() => !document.querySelector('#switch-modal.open'));
      const sent = page.calls.slice(n).find(c => c.action === 'addSwitch');
      assert.equal(sent.fromId, 'H2'); assert.equal(sent.toId, 'H6');
      assert.equal(sent.unitsOut, 500); assert.equal(sent.unitsIn, 1000); assert.equal(sent.value, 6100); assert.equal(sent.fee, 10);
      assert.equal(sent.account, 'Kasikorn Securities'); assert.match(sent.id, /^SW/);
    });
    await check(theme + ': history: "Switched to" / "Switched from" with what it was worth', async () => {
      await page.evaluate(() => openHolding('H6'));
      assert.match(await page.locator('#hd-history').textContent(), /Switched from KFSSF · 50 units · worth ฿600 · 🔒 until 15 Jun 2030/);
      await page.evaluate(() => openHolding('H2'));
      assert.match(await page.locator('#hd-history').textContent(), /Switched to SCBSSF · 50 units · worth ฿600/);
      let text = '';
      page.once('dialog', d => { text = d.message(); d.dismiss(); });
      await page.locator('#hd-history .hd-txn', { hasText: 'Switched to' }).locator('button').click();
      assert.match(text, /Delete this switch\? Both funds' entries are removed\./);
      await page.evaluate(() => closeModal('holding-modal'));
    });
    await check(theme + ': a purchase-price placeholder is labelled on the card and explained in the detail; a market price is "live"', async () => {
      await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')));   // keep the grouping the earlier checks chose
      const card = name => page.locator('#holdings-section .hold-card', { hasText: name }).first();
      assert.equal(await card('Gold bar').locator('.price-ph').textContent(), 'purchase price');
      assert.equal(await card('Gold bar').locator('.live-badge').count(), 0, 'not "live" while it is the purchase price');
      assert.ok(!/now ฿/.test(await card('Gold bar').textContent()), 'no "now ฿…" for a purchase price');
      assert.equal(await card('PTT').locator('.live-badge').count(), 1);
      assert.equal(await card('PTT').locator('.price-ph').count(), 0);
      await page.evaluate(() => openHolding('H3'));
      const note = await page.locator('#hd-body .price-note').textContent();
      assert.match(note, /฿42,000 per baht-weight is the price from your purchase on 1 Feb 2026, not a market price/);
      assert.match(note, /Last price refresh: Yahoo not allowed yet — run testPriceSources once in Apps Script\./);
      assert.match(await page.locator('#hd-body .hd-stat', { hasText: 'Value' }).textContent(), /at your purchase price/);
      await fits(page);
      await page.waitForTimeout(450);
      await shot(page, 'price-placeholder-' + theme);
      await page.evaluate(() => { closeModal('holding-modal'); openHolding('H1'); });
      assert.equal(await page.locator('#hd-body .price-note').count(), 0, 'a market price has no note');
      await page.evaluate(() => closeModal('holding-modal'));
    });
    await check(theme + ': RMF: needs the birth date from Settings; then the RMF button fills the date and the save sends the rule', async () => {
      await page.evaluate(() => { closeModal('trade-modal'); openTrade('buy', 'H2'); });
      await page.fill('#tr-date', '2026-11-25'); await page.locator('#tr-date').dispatchEvent('change');
      await page.click('#tr-lock-quick >> text=RMF');
      assert.match(await page.locator('#toast').textContent(), /birth date/i, 'no birth date yet: told where to add it');
      assert.equal(await page.inputValue('#tr-lock'), '');
      await page.evaluate(() => { closeModal('trade-modal'); openSettings(); });
      await page.fill('#settings-birth', '1990-06-15');
      const n = page.calls.length;
      await page.click('text=Save birth date');
      await page.waitForFunction(() => portfolioMeta.birthDate === '1990-06-15');
      assert.equal(page.calls.slice(n).find(c => c.action === 'setBirthDate').birthDate, '1990-06-15');
      await page.evaluate(() => { closeModal('settings-modal'); openTrade('buy', 'H2'); });
      await page.fill('#tr-date', '2026-11-25'); await page.locator('#tr-date').dispatchEvent('change');
      await page.click('#tr-lock-quick >> text=RMF');
      assert.equal(await page.inputValue('#tr-lock'), '2045-06-15', 'age 55 is later than 5 years after the fund\'s first buy (2016)');
      assert.equal(await page.locator('#tr-lock-quick .btn.active').textContent(), 'RMF');
      await page.fill('#tr-date', '2027-01-10'); await page.locator('#tr-date').dispatchEvent('change');
      assert.equal(await page.inputValue('#tr-lock'), '2045-06-15', 'stays on the rule when the date changes');
      await fits(page);
      await shot(page, 'lock-rmf-' + theme);
      await page.fill('#tr-qty', '10'); await page.fill('#tr-price', '12');
      const m = page.calls.length;
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const sent = page.calls.slice(m).find(c => c.action === 'addHoldingTxn');
      assert.equal(sent.lockRule, 'rmf'); assert.equal(sent.lockUntil, undefined, 'the backend works out the date');
      await page.evaluate(() => { portfolioMeta.birthDate = '1960-01-01'; closeModal('holding-modal'); openTrade('buy', 'H2'); });
      await page.click('#tr-lock-quick >> text=RMF');
      assert.equal(await page.inputValue('#tr-lock'), '', 'already 55 and held 5 years: nothing to lock');
      await page.evaluate(() => { portfolioMeta.birthDate = '1990-06-15'; });
    });
    await check(theme + ': USD gold at MTS: the holding shows its USD figures; the broker shows put in, profit and its parts', async () => {
      await page.evaluate(() => {
        holdings.push({ id: 'HU', name: 'MTS Gold BG', kind: 'gold', group: 'investment', symbol: '', unit: 'oz', note: '', quantity: 1.5,
          value: 126000, cost: 110250, unrealized: 15750, realized: 8750, dividends: 0, fees: 35, taxWithheld: 0, avgCost: 73500, priced: true,
          currentPrice: 84000, priceDate: '2026-11-20', autoPrice: true, priceSource: 'market', invested: 147000, proceeds: 45500,
          firstDate: '2026-11-02', lastDate: '2026-11-10', firstBuy: '2026-11-02', lots: [], lockedQty: 0, freeQty: 1.5,
          txns: [{ id: 'XU', type: 'buy', date: '2026-11-02', quantity: 2, price: 70000, amount: 140000, account: 'MTS Gold (USD)', fee: 35, note: '', origAmount: 4000, currency: 'USD' }],
          inCurrency: { currency: 'USD', mixed: false, cost: 3150, realized: 250, fees: 1, value: 3600, unrealized: 450, rate: 35 } });
        brokerData.brokers.push({ name: 'MTS Gold (USD)', currency: 'USD', rate: 35, saved: true, dividendsTo: '', opening: 5000, deposits: 500, withdrawals: -100,
          buys: 4200, sells: 1300, fees: 1, dividends: 0, trades: 47, cash: 2546, cashThb: 89110, holdings: 3600, holdingsThb: 126000, value: 6146, valueThb: 215110,
          positions: [{ id: 'HU', name: 'MTS Gold BG', kind: 'gold', quantity: 1.5, valueThb: 126000 }], warnings: [],
          summary: { currency: 'USD', putIn: 5400, value: 6146, profit: 746, returnPct: 13.81, dividendsElsewhere: 0, unknown: false,
            parts: { trades: 47, realized: 250, dividends: 0, fees: -1, movedOut: 0, unrealized: 450 } } });
        openHolding('HU');
      });
      const usd = await page.locator('#hd-body').innerText();
      assert.match(usd, /In USD/i); assert.match(usd, /\$3,600\.00/); assert.match(usd, /\+\$450\.00 \(\+14\.3%\)/); assert.match(usd, /\+\$250\.00/);
      assert.match(usd, /Exchange-rate gains are only in the ฿ figures/);
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(500); await page.locator('#holding-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-holding-usd.png') }); }
      await page.evaluate(() => { closeModal('holding-modal'); openBroker('MTS Gold (USD)'); });
      const bk = await page.locator('#bk-body').innerText();
      assert.match(bk, /Put in\s+\$5,400\.00/i); assert.match(bk, /\+\$746\.00/); assert.match(bk, /\+13\.81% of what was put in/);
      for (const re of [/Closed trades[\s\S]*\+\$47\.00/, /Sold holdings[\s\S]*\+\$250\.00/, /Holdings still here[\s\S]*\+\$450\.00/, /Fees[\s\S]*−\$1\.00/]) assert.match(bk, re);
      assert.doesNotMatch(bk, /Moved out/, 'a zero part is not listed');
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(500); await page.locator('#broker-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-broker-usd.png') }); }
      await page.evaluate(() => { closeModal('broker-modal'); holdings.pop(); brokerData.brokers.pop(); });
    });
    await check(theme + ': Settings → Backup: last backup and the weekly copy; Back up now updates it', async () => {
      await page.evaluate(() => { document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')); openSettings(); });
      assert.match(await page.textContent('#backup-status'), /Last backup: 14 Dec 2026\. A copy of the sheet is saved to "Wealth Planner Backups" in your Google Drive every Sunday/);
      const n = page.calls.length;
      await page.click('#backup-btn');
      await page.waitForFunction(() => /Last backup: 16 Dec 2026/.test(document.getElementById('backup-status').textContent));
      assert.ok(page.calls.slice(n).some(c => c.action === 'backupNow'));
      assert.match(await page.textContent('#toast'), /Backup saved to Google Drive/);
      assert.equal(await page.textContent('#backup-btn'), '☁️ Back up now');
      await page.locator('#backup-btn').scrollIntoViewIfNeeded();
      await fits(page);
      await page.waitForTimeout(450);
      await shot(page, 'backup-' + theme);
      await page.evaluate(() => closeModal('settings-modal'));
    });
    if (theme === 'light') await check('offline: a buy and a sale are kept encrypted on the device, sent once after unlocking online; a refused one is named', async () => {
      await page.evaluate(() => document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open')));
      await ctx.setOffline(true);
      const save = async (type, qty) => {
        await page.evaluate(t => openTrade(t, 'H1'), type);
        await page.fill('#tr-qty', String(qty)); await page.fill('#tr-price', '36');
        await page.click('#tr-save');
        await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      };
      await save('buy', 10);
      assert.match(await page.textContent('#toast'), /Saved on this device — will be sent when you are online/);
      await save('sell', 5000);
      assert.match(await page.textContent('#sync-note'), /📴 Offline · 2 entries waiting to be sent/);
      const stored = await page.evaluate(() => localStorage.getItem('wealthQueue_v1'));
      assert.ok(stored && JSON.parse(stored).n === 2, 'kept on the device');
      // Only the encrypted box is stored. (Short strings such as PTT or H1 can turn up in random base64 by chance,
      // about 1 run in 10, so look for things that can't: the action name and quoted values.)
      assert.deepEqual(Object.keys(JSON.parse(stored)).sort(), ['ct', 'iv', 'n', 'v'], 'only the encrypted box');
      assert.ok(!/addHoldingTxn|"PTT"|"H1"|holdingId/.test(stored), 'encrypted: nothing readable at rest');
      const ids = await page.evaluate(() => queueMem.map(x => x.id));
      await page.evaluate(() => lockNow());
      assert.equal(await page.evaluate(() => queueMem.length), 0, 'forgotten in memory on lock');
      await ctx.setOffline(false);
      const n = page.calls.length;
      for (const k of PIN) await page.keyboard.press(k);
      await page.waitForFunction(() => /Not saved: sell of PTT \(\d{4}-\d\d-\d\d\): You only hold 100 shares\. Please enter it again\./.test(document.getElementById('toast').textContent), null, { timeout: 15000 });
      const sent = page.calls.slice(n).filter(c => c.action === 'addHoldingTxn');
      assert.deepEqual(sent.map(c => c.id), ids, 'each sent once, oldest first, with the id it was saved with');
      assert.equal(await page.evaluate(() => localStorage.getItem('wealthQueue_v1')), null, 'nothing left waiting');
      assert.equal(await page.isVisible('#sync-note'), false);
    });
    await check(theme + ': fixed deposit: the add form asks for amount, rate, maturity and bank; the detail and Allocation show it', async () => {
      await page.evaluate(() => openTrade('buy'));
      await page.selectOption('#tr-kind', 'deposit');
      for (const id of ['#tr-qp', '#tr-symbol-group', '#tr-unit-group', '#tr-cur-row', '#tr-fee-group', '#tr-tab-dividend']) assert.equal(await page.locator(id).isVisible(), false, id + ' hidden');
      assert.equal(await page.locator('#tr-deposit').isVisible(), true);
      assert.match(await page.textContent('#tr-amount-label'), /Amount deposited/);
      await page.fill('#tr-name', 'KBank 12m'); await page.fill('#tr-amount', '100000');
      await page.fill('#tr-irate', '1.8'); await page.fill('#tr-maturity', '2027-12-01'); await page.fill('#tr-bank', 'KBank');
      await page.fill('#tr-date', '2026-12-01');
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#trade-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-deposit-form.png') }); }
      page.calls.length = 0;
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const c = page.calls.find(x => x.action === 'addHoldingTxn');
      assert.deepEqual({ type: c.type, quantity: c.quantity, price: c.price, amount: c.amount, kind: c.holding.kind, rate: c.holding.interestRate, mat: c.holding.maturityDate, bank: c.holding.bank, cur: c.currency },
        { type: 'buy', quantity: 100000, price: 1, amount: 100000, kind: 'deposit', rate: '1.8', mat: '2027-12-01', bank: 'KBank', cur: undefined });
      // the detail of a deposit (as the backend sends it)
      await page.evaluate(() => {
        holdings.push({ id: 'HD', name: 'KBank 12m', kind: 'deposit', group: 'investment', symbol: '', unit: '฿', note: '', quantity: 100000, value: 100990, cost: 100000,
          unrealized: 990, realized: 0, dividends: 0, fees: 0, taxWithheld: 0, avgCost: 1, priced: true, currentPrice: 1.0099, priceDate: '2026-12-21', autoPrice: false,
          priceSource: 'deposit', invested: 100000, proceeds: 0, firstDate: '2026-06-21', lastDate: '2026-06-21', firstBuy: '2026-06-21', lots: [], lockedQty: 0, freeQty: 100000,
          interestRate: 1.8, maturityDate: '2027-06-21', bank: 'KBank', depositStart: '2026-06-21', maturityPrice: 1.018, matured: false,
          txns: [{ id: 'XD', type: 'buy', date: '2026-06-21', quantity: 100000, price: 1, amount: 100000, account: '', fee: 0, note: '' }] });
        openHolding('HD');
      });
      const dep = await page.evaluate(() => holdingById('HD'));
      const d = await page.locator('#hd-body').innerText();
      for (const re of [/Deposited\s+฿100,000/i, /Value today\s+฿100,990/i, /\+฿990 interest this term/, /1\.8% a year/, /Matures\s+21 Jun 2027/i, /worth ฿101,800/, /KBank/]) assert.match(d, re);
      assert.equal(await page.locator('#hd-price').count(), 0, 'no price box: the value is worked out');
      assert.match(await page.locator('#hd-history').innerText(), /Deposited/);
      const acts = await page.locator('#hd-actions').innerText();
      assert.match(acts, /Add money/); assert.match(acts, /Withdraw/); assert.doesNotMatch(acts, /Dividend|Switch/);
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#holding-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-deposit-detail.png') }); }
      // withdrawing part of it: the rest stays, and only the difference is interest
      await page.evaluate(() => openTrade('sell', 'HD'));
      assert.equal(await page.inputValue('#tr-qty'), '100000', 'starts at all of it');
      assert.equal(await page.locator('#tr-price').isVisible(), false);
      assert.match(await page.textContent('#tr-hint'), /closes the deposit/);
      await page.fill('#tr-amount', '40400');
      assert.match(await page.textContent('#tr-hint'), /counts as a loss/);
      page.calls.length = 0;
      let asked = ''; page.once('dialog', x => { asked = x.message(); x.dismiss(); });
      await page.click('#tr-save');
      assert.match(asked, /counts as a loss/); assert.equal(page.calls.length, 0, 'nothing saved on Cancel');
      await page.fill('#tr-qty', '100001'); assert.match(await page.textContent('#tr-hint'), /Only ฿100,000/);
      await page.fill('#tr-qty', '40000');
      assert.match(await page.textContent('#tr-hint'), /Interest received: ฿400.*฿60,000.* stays/);
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#trade-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-deposit-withdraw.png') }); }
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const w = page.calls.find(x => x.action === 'addHoldingTxn');
      assert.deepEqual({ type: w.type, quantity: w.quantity, price: w.price, amount: w.amount }, { type: 'sell', quantity: 40000, price: 1.01, amount: 40400 });
      // the reload after saving brings back the test data without the deposit: add it again, then switch holding in the form
      await page.waitForFunction(() => !holdingById('HD'));
      await page.evaluate(x => { holdings.push(x); openTrade('sell', 'HD'); }, dep);
      const other = await page.evaluate(() => holdings.find(h => h.kind !== 'deposit' && h.group === 'investment' && h.quantity > 0).id);
      await page.selectOption('#tr-holding', other);
      assert.equal(await page.inputValue('#tr-qty'), '', 'the deposit amount is not left as another holding\'s quantity');
      assert.equal(await page.locator('#tr-price').isVisible(), true);
      await page.evaluate(() => closeModal('trade-modal'));
      await page.evaluate(() => { closeModal('holding-modal'); renderAll(); openPortfolio('allocation'); });
      assert.match(await page.locator('#pf-body').innerText(), /Deposits\s+฿100,990/);
      assert.match(await page.locator('#holdings-section').innerText(), /1\.8% a year · matures 21 Jun 2027 · KBank/);
      await page.evaluate(() => { closePortfolio(); holdings.pop(); renderAll(); });
    });
    await check(theme + ': a matured deposit: Renew fills in the interest, rate and next date; tax-free and interest already earned', async () => {
      // adding one that already has interest in it
      await page.evaluate(() => { window.keepH = holdings; openTrade('buy'); });
      await page.selectOption('#tr-kind', 'deposit');
      assert.match(await page.textContent('#tr-hint'), /before 15% tax/);
      await page.check('#tr-taxfree');
      assert.doesNotMatch(await page.textContent('#tr-hint'), /15% tax/);
      await page.fill('#tr-name', 'Coop A'); await page.fill('#tr-amount', '110000'); await page.fill('#tr-earned', '10000');
      await page.fill('#tr-irate', '1.5'); await page.fill('#tr-maturity', '2027-06-28'); await page.fill('#tr-date', '2026-12-28');
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#trade-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-deposit-earned.png') }); }
      page.calls.length = 0;
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const c = page.calls.find(x => x.action === 'addHoldingTxn');
      assert.equal(c.quantity, 110000); assert.equal(c.amount, 100000); assert.equal(c.holding.taxFree, true);
      // a matured one, as the backend sends it
      const dep = { id: 'HM', name: 'Coop B', kind: 'deposit', group: 'investment', symbol: '', unit: '฿', note: '', quantity: 100000, value: 101000, cost: 90000,
        unrealized: 11000, realized: 0, dividends: 0, fees: 0, taxWithheld: 0, avgCost: 0.9, priced: true, currentPrice: 1.01, priceDate: '2026-11-20', autoPrice: false, priceSource: 'deposit',
        invested: 90000, proceeds: 0, firstDate: '2025-12-28', lastDate: '2026-06-28', firstBuy: '2025-12-28', lots: [], lockedQty: 0, freeQty: 100000, interestRate: 2, maturityDate: '2026-06-28',
        bank: 'Coop', taxFree: false, earnedBefore: 9000, depositStart: '2025-12-28', termStart: '2025-12-28', maturityPrice: 1.01, matured: true,
        txns: [{ id: 'XM', type: 'buy', date: '2025-12-28', quantity: 1000, price: 0, amount: 0, account: '', fee: 0, note: '', termRate: 2.25, termEnd: '2025-12-28' }] };
      await page.waitForTimeout(300);
      await page.evaluate(x => { holdings = holdings.concat([x]); openHolding('HM'); }, dep);
      const d = await page.locator('#hd-body').innerText();
      for (const re of [/Deposited\s+฿90,000/i, /balance ฿100,000/, /Total profit\s+\+฿11,000/i, /before 15% tax/]) assert.match(d, re);
      assert.match(await page.locator('#hd-history').innerText(), /Renewed · interest added[\s\S]*2\.25% a year[\s\S]*\+฿1,000/);
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#holding-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-deposit-matured.png') }); }
      await page.locator('#hd-actions button', { hasText: 'Renew' }).click();
      assert.equal(await page.inputValue('#rn-interest'), '850', 'after 15% tax');
      assert.equal(await page.inputValue('#rn-rate'), '2'); assert.equal(await page.inputValue('#rn-maturity'), '2026-12-28', 'another six months');
      await page.fill('#rn-interest', '900'); await page.fill('#rn-rate', '1.5');
      assert.match(await page.textContent('#rn-hint'), /New balance: ฿100,900/);
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#renew-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-deposit-renew.png') }); }
      page.calls.length = 0;
      await page.click('#rn-save');
      await page.waitForFunction(() => !document.querySelector('#renew-modal.open'));
      const r = page.calls.find(x => x.action === 'renewDeposit');
      assert.deepEqual({ h: r.holdingId, end: r.termEnd, i: r.interest, rate: r.interestRate, next: r.maturityDate }, { h: 'HM', end: '2026-06-28', i: 900, rate: '1.5', next: '2026-12-28' });
      assert.deepEqual(await page.evaluate(x => [expectedInterest(Object.assign({}, x, { taxFree: true })), nextMaturity(Object.assign({}, x, { termStart: '2026-03-31', maturityDate: '2026-08-31' })),
        nextMaturity(Object.assign({}, x, { termStart: '2026-01-05', maturityDate: '2026-07-05' }))], dep), [1000, '2027-01-31', '2027-01-05']);
      await page.waitForFunction(() => !holdingById('HM'));
      await page.evaluate(() => { closeModal('holding-modal'); holdings = keepH; renderAll(); });
    });
    await check(theme + ': Allocation splits mutual funds into SSF, RMF, ThaiESG and the rest, each with its own target; the group can be set per fund', async () => {
      await page.evaluate(() => {
        window.keepHoldings = holdings; window.keepTargets = portfolioMeta.targets;
        const f = (id, name, value) => Object.assign({}, holdingById('H2'), { id, name, value, symbol: '' });
        holdings = holdings.concat([f('F1', 'KT-VIETNAM RMF', 3000), f('F2', 'KTESGSI-ThaiESG', 2000), f('F3', 'K-USA-A(A)', 1000)]);
        portfolioMeta.targets = { SSF: 20 };
        setHoldGroupMode('type'); renderAll();
      });
      // home screen, by type: the same groups as sub-groups under Mutual funds, each folding on its own
      const funds = page.locator('.hold-group', { hasText: 'Mutual funds' }), subs = funds.locator('.hold-subgroup');
      assert.deepEqual((await subs.locator('.hold-group-name').allTextContents()).map(t => t.replace(/^▾/, '').trim()), ['SSF 2', 'RMF 1', 'ThaiESG 1', 'Other mutual funds 1']);
      assert.match(await subs.nth(0).locator('.hold-group-head').textContent(), /฿12,600/);
      await fits(page);
      if (SHOTS) { await funds.scrollIntoViewIfNeeded(); await page.waitForTimeout(3000); await funds.screenshot({ path: path.join(SHOTS, theme + '-home-funds.png') }); }
      await subs.nth(0).locator('.hold-group-head').click();
      assert.equal(await subs.nth(0).locator('.hold-card').first().isVisible(), false, 'SSF folded');
      assert.equal(await subs.nth(1).locator('.hold-card').isVisible(), true, 'RMF still open');
      await page.evaluate(() => renderHoldings());
      assert.equal(await subs.nth(0).locator('.hold-group-head').getAttribute('aria-expanded'), 'false', 'stays folded when redrawn');
      await funds.locator('> .hold-group-head').click();
      assert.equal(await subs.nth(1).isVisible(), false, 'folding Mutual funds hides them all');
      await funds.locator('> .hold-group-head').click();
      await subs.nth(0).locator('.hold-group-head').click();
      assert.equal(await subs.nth(0).locator('.hold-card').first().isVisible(), true);
      await page.evaluate(() => { setHoldGroupMode('broker'); openPortfolio('allocation'); });
      const names = (await page.locator('#pf-body .card').first().locator('.al-name').allTextContents());
      assert.deepEqual(names, ['Gold', 'Thai stocks', 'SSF', 'RMF', 'ThaiESG', 'Other mutual funds']);
      assert.match(await page.locator('#pf-body .al-row', { hasText: 'SSF' }).innerText(), /Target 20%/);
      await page.evaluate(() => editTargets());
      const rows = await page.locator('.tg-row span').allTextContents();
      for (const c of ['SSF', 'RMF', 'ThaiESG', 'Other mutual funds']) assert.ok(rows.includes(c), c + ' has its own target box');
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, theme + '-fund-groups.png'), fullPage: true }); }
      await page.evaluate(() => { closePortfolio(); openHolding('F3'); toggleHoldingEdit(); });
      assert.equal(await page.locator('#hd-fundgroup option:checked').textContent(), 'Automatic: Other mutual funds');
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#holding-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-fund-group-edit.png') }); }
      await page.selectOption('#hd-fundgroup', 'RMF');
      page.calls.length = 0;
      await page.click('text=Save details');
      await page.waitForFunction(() => !holdingById('F3'));               // reloaded after saving
      assert.equal(page.calls.find(x => x.action === 'updateHolding').fundGroup, 'RMF');
      await page.evaluate(() => { openHolding('H1'); toggleHoldingEdit(); });
      assert.equal(await page.locator('#hd-fundgroup-group').isVisible(), false, 'only for mutual funds');
      await page.evaluate(() => { closeModal('holding-modal'); holdings = keepHoldings; portfolioMeta.targets = keepTargets; renderAll(); });
    });
    await check(theme + ': a new property: the add form takes its current value and "counts for retirement"', async () => {
      await page.evaluate(() => openTrade('buy'));
      await page.selectOption('#tr-kind', 'property');
      assert.equal(await page.locator('#tr-property').isVisible(), true);
      await page.fill('#tr-name', 'Condo'); await page.fill('#tr-amount', '4000000'); await page.fill('#tr-propvalue', '4500000');
      await page.check('#tr-propretire');
      page.calls.length = 0;
      await page.click('#tr-save');
      await page.waitForFunction(() => !document.querySelector('#trade-modal.open'));
      const c = page.calls.find(x => x.action === 'addHoldingTxn');
      assert.deepEqual({ kind: c.holding.kind, value: c.holding.currentPrice, retire: c.holding.forRetirement, qty: c.quantity, amount: c.amount },
        { kind: 'property', value: 4500000, retire: true, qty: 1, amount: 4000000 });
      await page.evaluate(() => openTrade('buy'));
      await page.selectOption('#tr-kind', 'stock');
      assert.equal(await page.locator('#tr-property').isVisible(), false, 'only for a property');
      await page.evaluate(() => closeModal('trade-modal'));
    });
    await check(theme + ': loans: net worth, the monthly card (pre-filled, correctable), the planner, property equity, allocation and retirement', async () => {
      const inject = () => page.evaluate(() => {
        holdings.push({ id: 'HP', name: 'SecretCondoQQQ', kind: 'property', group: 'asset', symbol: '', unit: '', note: '', quantity: 1, value: 4500000, cost: 4000000,
          unrealized: 500000, realized: 0, dividends: 0, fees: 0, taxWithheld: 0, avgCost: 4000000, priced: true, currentPrice: 4500000, priceDate: '2026-12-01',
          autoPrice: false, priceSource: 'manual', invested: 4000000, proceeds: 0, firstDate: '2020-01-01', lastDate: '2020-01-01', firstBuy: '2020-01-01',
          lots: [], lockedQty: 0, freeQty: 1, forRetirement: true, txns: [{ id: 'XP', type: 'buy', date: '2020-01-01', quantity: 1, price: 4000000, amount: 4000000, account: '', fee: 0, note: '' }] });
        holdingTotals = Object.assign({}, holdingTotals, { value: holdingTotals.value + 4500000, assets: holdingTotals.assets + 4500000 });
        setLoans({ ok: true, total: 3000000, loans: [{ id: 'L1', rowIndex: 2, name: 'SecretMortgageMMM', lender: 'KBank', propertyId: 'HP', rate: 3.6, payment: 20000,
          paymentDay: 25, startBalance: 3000000, startDate: '2026-10-31', endDate: '2045-10-31', note: '', status: 'active', balance: 3000000, balanceDate: '2026-10-31',
          paidInterest: 0, paidTotal: 0, payments: [], pending: { date: '2026-11-25', payment: 20000, interest: 9000, balance: 2989000, waiting: 2 } }] });
        renderAll();
      });
      const before = await page.evaluate(() => holdingTotals.value + brokerCashThb());
      await inject();
      assert.equal(await page.textContent('#header-total-label'), 'Net worth');
      assert.equal(await page.textContent('#header-total'), await page.evaluate(v => fmtMoney(v), before + 4500000 - 3000000));
      assert.match(await page.textContent('#header-total-sub'), /Loans −฿3,000,000/);
      // the card: pre-filled, the balance follows the payment and interest, then Add sends what was checked
      assert.equal(await page.inputValue('#ld-pay-L1'), '20000'); assert.equal(await page.inputValue('#ld-int-L1'), '9000'); assert.equal(await page.inputValue('#ld-bal-L1'), '2989000');
      assert.match(await page.locator('.loan-due').innerText(), /2 months waiting/);
      assert.match(await page.locator('.loan-due').innerText(), /Pre-filled from ฿3,000,000 at 3\.6%/);
      await page.evaluate(() => { loanData.loans[0].pending.fromMoney = { date: '2026-11-25', interestKnown: true }; renderLoans(); });
      assert.match(await page.locator('.loan-due').innerText(), /From your Money Tracker salary of 25 Nov 2026: the payment and the interest the company paid/);
      await page.fill('#ld-int-L1', '8875.5');
      assert.equal(await page.inputValue('#ld-bal-L1'), '2988875.5');
      if (SHOTS) await page.locator('#loans-section').screenshot({ path: path.join(SHOTS, theme + '-loans-home.png') });
      page.calls.length = 0;
      await page.click('.loan-due .btn-primary');
      await page.waitForFunction(() => /Payment added/.test(document.getElementById('toast').textContent));
      const pay = page.calls.find(c => c.action === 'addLoanPayment');
      assert.deepEqual({ loanId: pay.loanId, kind: pay.kind, date: pay.date, payment: pay.payment, interest: pay.interest, balance: pay.balance },
        { loanId: 'L1', kind: 'payment', date: '2026-11-25', payment: '20000', interest: '8875.5', balance: '2988875.5' });
      assert.match(pay.id, /^LP/);
      await inject();                                   // the reload after Add brought back the fixture without the loan
      // the planner
      await page.evaluate(() => openLoan('L1'));
      const d = await page.locator('#ln-body').innerText();
      for (const re of [/Balance\s+฿3,000,000/i, /Paid off\s+Jun 2043/i, /in 16 yrs 8 mo/, /Equity in SecretCondoQQQ\s+฿1,500,000/i]) assert.match(d, re);
      await page.fill('#lp-extra', '5000');
      const w = await page.locator('#ln-plan-out').innerText();
      assert.match(w, /Interest saved/); assert.match(w, /sooner/);
      assert.match(await page.locator('#ln-schedule').innerText(), /with the what-if/i);
      await page.fill('#lp-extra', '');
      await page.fill('#lp-lump', '500000');
      const lw = await page.locator('#ln-plan-out').innerText();
      assert.match(lw, /Interest saved/); assert.match(lw, /sooner/);
      assert.match(lw, /Or keep the same end date: the lump sum alone brings the payment to about ฿[\d,.]+ a month/);
      await page.fill('#lp-lump', '');
      assert.equal(await page.inputValue('#ln-rate'), '3.6');
      await fits(page);
      if (SHOTS) { await page.waitForTimeout(400); await page.locator('#loan-modal .modal').screenshot({ path: path.join(SHOTS, theme + '-loan-detail.png') }); }
      await page.evaluate(() => closeModal('loan-modal'));
      // the property: loan, equity and "counts for retirement"
      await page.evaluate(() => openHolding('HP'));
      const pd = await page.locator('#hd-body').innerText();
      assert.match(pd, /SecretMortgageMMM/); assert.match(pd, /Equity\s+฿1,500,000/);
      assert.equal(await page.locator('#hd-body input[type=checkbox]').isChecked(), true);
      await page.evaluate(() => closeModal('holding-modal'));
      // allocation and retirement
      await page.evaluate(() => openPortfolio('allocation'));
      assert.match(await page.locator('#pf-body').innerText(), /Real estate\s+฿4,500,000/);
      assert.equal(await page.evaluate(() => retirementPropertyEquity()), 1500000, 'the marked property counts its equity');
      await page.evaluate(() => { closePortfolio(); holdings = holdings.filter(h => h.id !== 'HP');
        holdingTotals = Object.assign({}, holdingTotals, { value: holdingTotals.value - 4500000, assets: holdingTotals.assets - 4500000 }); setLoans(null); renderAll(); });
    });
    await check(theme + ': Retirement: starts from the newest scenario, uses the app total, updates as you type, saves and compares', async () => {
      await page.evaluate(() => openPortfolio('retirement'));
      await page.locator('#rt-hero .rt-verdict').waitFor();
      const appTotal = await page.evaluate(() => appInvestTotal());
      assert.equal(appTotal, Math.round(bootstrap_investments() + 1000), 'investments + broker cash');
      assert.equal(await page.locator('#rt-assets').isDisabled(), true);
      assert.equal(+(await page.inputValue('#rt-assets')), appTotal);
      assert.equal(await page.inputValue('#rt-saving'), '20000', 'the newest saved scenario is the starting point');
      const before = await page.locator('#rt-hero').innerText();
      // the maths on screen is the shared file's
      const want = await page.evaluate(() => RetireCalc.planPct(rtValues(retireIn)).target);
      assert.match(before, new RegExp('Target at retirement\\s+' + (await page.evaluate(t => rtShort(t), want)).replace(/[.$]/g, '\\$&'), 'i'));
      await page.fill('#rt-spend', '30000');
      assert.notEqual(await page.locator('#rt-hero').innerText(), before, 'results follow the inputs');
      await page.locator('.rt-yr').nth(3).click();
      assert.match(await page.locator('#rt-charts').innerText(), /Age 38: put in/);
      // typed assets: starts from today's total, then follows what is typed
      await page.click('#rt-fromapp');
      assert.equal(await page.locator('#rt-assets').isDisabled(), false);
      assert.equal(+(await page.inputValue('#rt-assets')), appTotal);
      await page.fill('#rt-assets', '2000000');
      assert.equal(await page.evaluate(() => rtValues(retireIn).assets), 2000000);
      // save → listed and compared
      await page.fill('#rt-retireAge', '55');
      await page.fill('#rt-name', 'Retire at 55 typed');
      page.calls.length = 0;
      await page.click('.rt-save .btn');
      await page.locator('.rt-sc-n', { hasText: 'Retire at 55 typed' }).waitFor();
      const call = page.calls.find(c => c.action === 'saveRetirementScenario');
      assert.equal(call.inputs.retireAge, 55); assert.equal(call.inputs.assetsFromApp, false); assert.equal(call.inputs.assets, 2000000);
      assert.match(call.id, /^R/);
      await page.click('.rt-sc:has-text("SecretPlanRRR") input[type=checkbox]');
      const cmp = await page.locator('#rt-compare').innerText();
      assert.match(cmp, /Now/); assert.match(cmp, /Retire at 55 typed/); assert.match(cmp, /SecretPlanRRR/);
      await fits(page);
      if (SHOTS) { await page.locator('#pf-tab-retirement').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOTS, theme + '-retire-top.png') });
        for (const [sel, n] of [['#rt-charts', 'charts'], ['.card:has(#rt-assets)', 'form'], ['#rt-numbers', 'numbers'], ['#rt-whatif', 'whatif'], ['#rt-scen', 'scen'], ['#rt-compare', 'compare']])
          await page.locator(sel).screenshot({ path: path.join(SHOTS, theme + '-retire-' + n + '.png') }); }
      await page.evaluate(() => closePortfolio());
    });
    await check(theme + ': lock forgets the folded groups; the Type | Broker choice stays', async () => {
      await page.evaluate(() => openTrade('sell', 'H2'));
      await page.fill('#tr-qty', '900');
      await page.evaluate(() => lockNow());
      assert.deepEqual(await page.evaluate(() => holdCollapsed), {});
      assert.equal(await page.locator('#tr-lock-warn').textContent(), '', 'the sell warning is emptied');
      assert.equal(await page.evaluate(() => backupInfo + '|' + document.getElementById('backup-status').textContent), 'null|', 'the backup status is forgotten');
      assert.equal(await page.evaluate(() => portfolioMeta.birthDate + '|' + document.getElementById('settings-birth').value), '|', 'the birth date is forgotten');
      assert.equal(await page.locator('#sw-preview').textContent(), '', 'the switch preview is emptied');
      assert.equal(await page.locator('#sw-from option').count(), 0);
      assert.equal(await page.evaluate(() => JSON.stringify([retireIn, retireScenarios, retireCmp])), '[null,null,{}]', 'the retirement inputs and scenarios are forgotten');
      assert.equal(await page.evaluate(() => JSON.stringify([loanData, openLoanId]) + document.getElementById('header-total-label').textContent), '[null,null]Total value', 'loans are forgotten');
      assert.equal(await page.locator('#holdings-section').textContent().then(t => /Finnomena|KFSSF/.test(t)), false);
      for (const k of PIN) await page.keyboard.press(k);
      await page.locator('#holdings-section .hold-group').first().waitFor();
      assert.equal(await page.locator('.hold-mode .type-tab.active').textContent(), 'Broker');
      assert.equal(await page.locator('.hold-group.shut').count(), 0);
    });
    await check(theme + ': no console errors', async () => { assert.deepEqual(page.errors, []); });
    await ctx.close();
  }

  await browser.close(); srv.close();
  console.log('\n' + results.length + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
