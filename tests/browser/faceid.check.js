#!/usr/bin/env node
// Browser check for Face ID unlock (js/bio.js, lockBioSeal in js/lock.js, screens in js/lockscreen.js): the real app in
// Chromium, with Chromium's virtual authenticator standing in for Face ID (a passkey with the PRF extension, as on
// iOS 18.4+). Every Apps Script call is answered by page.route; nothing reaches Google.
// Run from the repo root:   node tests/browser/faceid.check.js [screenshot-dir]
'use strict';
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

const ROOT = path.join(__dirname, '..', '..');
const SHOTS = process.argv[2] || '';
const FAKE_URL = 'https://script.google.com/macros/s/FAKE-FOR-TESTS/exec';
const TOKEN = 'tok-PLAINTEXT-7c1e93';
const NAME = 'Gold bar FAKEHOLDING';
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

const bootstrap = {
  ok: true, prices: { last: '2026-11-20T07:00:00Z', daily: true },
  holdings: { ok: true, totals: { value: 80000, cost: 70000, unrealized: 10000, realized: 0, dividends: 0, investments: 80000, assets: 0 },
    holdings: [{ id: 'H1', name: NAME, kind: 'gold', group: 'investment', symbol: '', unit: 'baht-weight', note: '', quantity: 2, value: 80000, cost: 70000,
      unrealized: 10000, realized: 0, dividends: 0, fees: 0, taxWithheld: 0, avgCost: 35000, priced: true, currentPrice: 40000, priceDate: '2026-11-20',
      autoPrice: false, invested: 70000, proceeds: 0, firstDate: '2026-01-05', lastDate: '2026-01-05',
      txns: [{ id: 'X1', type: 'buy', date: '2026-01-05', quantity: 2, price: 35000, amount: 70000, account: 'FakeBroker', fee: 0, note: '' }] }] },
  portfolio: { ok: true, targets: {}, benchmarkSymbol: 'INDEXBKK:SET', benchmark: null, tradeCount: 0 },
  trades: [],
  brokers: { ok: true, other: { positions: [] }, flows: { status: 'ok', setUp: true },
    brokers: [{ name: 'FakeBroker', currency: 'THB', rate: 1, saved: true, dividendsTo: '', note: '', opening: 0, cash: 5000, cashThb: 5000,
      holdings: 80000, holdingsThb: 80000, value: 85000, valueThb: 85000, deposits: 75000, withdrawals: 0, buys: 70000, sells: 0, fees: 0,
      dividends: 0, trades: 0, positions: [], warnings: [] }] }
};

(async () => {
  const srv = await serve();
  const BASE = 'http://localhost:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const results = [];
  const check = async (name, fn) => { await fn(); results.push(name); console.log('✓ ' + name); };
  const PIN = '123456', PIN2 = '654321';
  async function newPage(prf) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const page = await ctx.newPage();
    page.errors = []; page.calls = [];
    page.on('console', m => { if (m.type() === 'error') page.errors.push(m.text()); });
    page.on('pageerror', e => page.errors.push(String(e)));
    await page.route(/script\.google(usercontent)?\.com/, async route => {
      const body = JSON.parse(route.request().postData() || '{}');
      page.calls.push(body);
      const ans = body.token !== TOKEN ? { ok: false, auth: true, error: 'unauthorized' } : body.action === 'bootstrap' ? bootstrap : { ok: true };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ans) }).catch(() => {});
    });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal',
      hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: prf !== false, automaticPresenceSimulation: true } });
    // Face ID failing: the entry asks for a passkey this device doesn't have (as if deleted in Passwords). Chromium's
    // virtual authenticator refuses every later request once user verification has failed, so that can't stand in.
    let saved = null;
    page.face = async ok => {
      if (!ok) saved = await page.evaluate(() => { const e = localStorage.getItem('wealthLockBio_v1'); localStorage.setItem('wealthLockBio_v1', JSON.stringify(Object.assign(JSON.parse(e), { cred: 'AAAAAAAA' }))); return e; });
      else if (saved) { await page.evaluate(e => localStorage.setItem('wealthLockBio_v1', e), saved); saved = null; }
    };
    return { ctx, page };
  }
  const tap = async (page, pin) => { for (const d of pin) await page.locator('#pin-pad .pin-key', { hasText: new RegExp('^' + d + '$') }).click(); };
  const msg = page => page.locator('#lock-msg').textContent();
  const waitOpen = page => page.locator('#holdings-section', { hasText: NAME }).waitFor({ timeout: 8000 });
  const waitLocked = page => page.waitForFunction(() => document.getElementById('lock-screen').style.display !== 'none' && !appOpen);
  const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(400); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); } };
  async function setup(page) {
    await page.goto(BASE);
    await page.locator('#setup-screen').waitFor();
    await page.fill('#script-url-input', FAKE_URL);
    await page.fill('#script-token-input', TOKEN);
    await page.click('.setup-btn');
    await tap(page, PIN); await tap(page, PIN);
    await waitOpen(page);
  }
  async function turnOn(page, pin) {
    await page.evaluate(() => openSettings());
    await page.click('#bio-btn');
    await page.waitForFunction(() => pinMode === 'bio' && document.getElementById('lock-screen').style.display !== 'none');
    await tap(page, pin || PIN);
    await page.waitForFunction(() => pinMode === 'bio2');
    assert.equal(await page.isVisible('#pin-pad'), false, 'only the Face ID button: a tap starts Face ID');
    await page.click('#lock-bio');
  }

  const { ctx, page } = await newPage();
  await setup(page);
  await check('turn on: Settings → PIN → tap Face ID; a wrong PIN is refused; only an encrypted entry is stored', async () => {
    await page.evaluate(() => openSettings());
    assert.match(await page.textContent('#bio-status'), /Unlock with Face ID instead of typing your PIN/);
    await page.click('#bio-btn');
    await page.waitForFunction(() => pinMode === 'bio');
    await tap(page, '000000');
    await page.waitForFunction(() => /Wrong PIN/.test(document.getElementById('lock-msg').textContent));
    await page.click('#lock-cancel');
    assert.equal(await page.evaluate(() => lockBioRead(localStorage)), null);
    await turnOn(page);
    await page.waitForFunction(() => /Face ID is on/.test(document.getElementById('toast').textContent));
    const all = await page.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
    assert.ok(all.includes('wealthLockBio_v1'));
    assert.ok(!all.includes(PIN) && !all.includes(Buffer.from(PIN).toString('base64')) && !all.includes(TOKEN) && !all.includes(NAME), 'nothing readable at rest');
    await page.evaluate(() => openSettings());
    assert.equal(await page.textContent('#bio-btn'), 'Turn off Face ID');
    await page.evaluate(() => closeModal('settings-modal'));
  });
  await check('lock → Face ID asks by itself → unlocked, without typing the PIN', async () => {
    const n = page.calls.length;
    await page.evaluate(() => lockNow());
    await waitLocked(page);
    assert.equal(await page.isVisible('#lock-bio'), true);
    await waitOpen(page);
    assert.ok(page.calls.slice(n).some(c => c.action === 'bootstrap' && c.token === TOKEN));
  });
  await check('Face ID fails → stays locked with a message; another tap or the PIN unlocks', async () => {
    await page.face(false);
    await page.evaluate(() => lockNow());
    await waitLocked(page);
    await page.waitForFunction(() => /Use your PIN, or tap Face ID to try again/.test(document.getElementById('lock-msg').textContent), null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => holdings.length), 0, 'nothing loaded');
    await shot(page, 'faceid-lock');
    await page.face(true);
    await page.click('#lock-bio');
    await waitOpen(page);
    await page.face(false);
    await page.evaluate(() => lockNow());
    await waitLocked(page);
    await page.waitForFunction(() => /tap Face ID to try again/.test(document.getElementById('lock-msg').textContent), null, { timeout: 15000 });
    await tap(page, PIN);
    await waitOpen(page);
    await page.face(true);
  });
  await check('Change PIN turns Face ID off; the new PIN unlocks', async () => {
    await page.evaluate(() => changePin());
    await page.waitForFunction(() => pinMode === 'change-old');
    await tap(page, PIN);
    await page.waitForFunction(() => pinMode === 'new');
    await tap(page, PIN2);
    await page.waitForFunction(() => pinMode === 'confirm');
    await tap(page, PIN2);
    await page.waitForFunction(() => /Face ID was turned off/.test(document.getElementById('toast').textContent));
    assert.equal(await page.evaluate(() => lockBioRead(localStorage)), null);
    await page.evaluate(() => lockNow());
    await waitLocked(page);
    assert.equal(await page.isVisible('#lock-bio'), false);
    await tap(page, PIN2);
    await waitOpen(page);
  });
  await check('Settings → Turn off Face ID; Forgot PIN erases a Face ID entry', async () => {
    await turnOn(page, PIN2);
    await page.waitForFunction(() => /Face ID is on/.test(document.getElementById('toast').textContent));
    page.once('dialog', d => d.accept());
    await page.evaluate(() => openSettings());
    await page.click('#bio-btn');
    assert.equal(await page.evaluate(() => lockBioRead(localStorage)), null);
    await page.evaluate(() => closeModal('settings-modal'));
    await turnOn(page, PIN2);
    await page.waitForFunction(() => /Face ID is on/.test(document.getElementById('toast').textContent));
    await page.face(false);
    await page.evaluate(() => lockNow());
    await waitLocked(page);
    page.once('dialog', d => d.accept());
    await page.click('#lock-forgot');
    await page.locator('#setup-screen').waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('wealthLockBio_v1')), null);
  });
  await check('no console errors', async () => { assert.deepEqual(page.errors, []); });
  await ctx.close();

  const second = await newPage(false);
  await check('no PRF on the device (before iOS 18.4): a clear message, nothing stored, the PIN works', async () => {
    const p = second.page;
    await setup(p);
    await turnOn(p);
    await p.waitForFunction(() => /can't use Face ID for the app \(it needs iOS or iPadOS 18\.4 or newer\)/.test(document.getElementById('lock-msg').textContent), null, { timeout: 15000 });
    assert.equal(await p.evaluate(() => lockBioRead(localStorage)), null);
    await p.click('#lock-cancel');
    await p.evaluate(() => lockNow());
    await waitLocked(p);
    assert.equal(await p.isVisible('#lock-bio'), false);
    await tap(p, PIN);
    await waitOpen(p);
    assert.deepEqual(p.errors, []);
  });
  await second.ctx.close();

  await browser.close(); srv.close();
  console.log('\n' + results.length + ' checks passed');
})().catch(e => { console.error(e); process.exit(1); });
