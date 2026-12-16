// P/L in the currency a holding was traded in, and each broker's account summary (display only).
// E.g. gold at MTS Gold (USD): cost, value, realised and unrealised in USD; the summary in the broker's currency.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBackend, MONEY_ID } = require('./harness');

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.006, (msg || '') + ` expected ${b}, got ${a}`);

function setup() {
  const b = createBackend({ now: '2026-11-23T03:00:00Z' });
  b.props.MONEY_SHEET_ID = MONEY_ID;
  b.money.setFlows([]);
  b.props.FX_RATES = JSON.stringify({ USD: 35 });
  const holding = name => b.api({ action: 'getHoldings' }).holdings.find(x => x.name === name);
  const buy = (name, qty, price, account, date, extra) => {
    const h = holding(name);
    return b.api(Object.assign({ action: 'addHoldingTxn', type: 'buy', quantity: qty, price, account, date },
      h ? { holdingId: h.id } : { holding: { name, kind: 'gold', unit: 'oz' } }, extra || {}));
  };
  const sell = (name, qty, price, account, date, extra) =>
    b.api(Object.assign({ action: 'addHoldingTxn', type: 'sell', holdingId: holding(name).id, quantity: qty, price, account, date }, extra || {}));
  const price = (name, p) => b.api({ action: 'updateHolding', id: holding(name).id, currentPrice: p });
  const broker = name => b.api({ action: 'getBrokers' }).brokers.find(x => x.name === name);
  return Object.assign(b, { holding, buy, sell, price, broker });
}

// 2 oz bought for 2000 + 2200 USD, 0.5 oz sold for 1300 USD, priced at 84,000 THB/oz with USD at 35
function goldAtMts(b) {
  b.buy('Gold BG', 1, 70000, 'MTS', '2026-11-02', { origAmount: 2000, currency: 'USD', fee: 35, feeOrig: 1 });
  b.buy('Gold BG', 1, 77000, 'MTS', '2026-11-05', { origAmount: 2200, currency: 'USD' });
  b.sell('Gold BG', 0.5, 91000, 'MTS', '2026-11-10', { origAmount: 1300, currency: 'USD' });
  b.price('Gold BG', 84000);
}

test('a holding traded in USD: cost, value, realised and unrealised in USD (average cost), next to THB', () => {
  const b = setup();
  goldAtMts(b);
  const h = b.holding('Gold BG');
  assert.deepEqual(h.inCurrency, { currency: 'USD', mixed: false, cost: 3150, realized: 250, fees: 1,
    value: 3600, unrealized: 450, rate: 35 });
  // the THB figures are unchanged: 1.5 oz at 84,000; THB average cost 73,500
  near(h.value, 126000); near(h.cost, 110250); near(h.realized, 45500 - 36750);
});

test('USD figures only when every buy and sale has a USD amount; THB holdings have none', () => {
  const b = setup();
  b.buy('Mixed', 1, 70000, 'MTS', '2026-11-02', { origAmount: 2000, currency: 'USD' });
  b.buy('Mixed', 1, 70000, 'MTS', '2026-11-03');                              // typed in baht only
  assert.deepEqual(b.holding('Mixed').inCurrency, { currency: 'USD', mixed: true });
  b.buy('Thai gold', 1, 40000, '', '2026-11-02');
  assert.equal(b.holding('Thai gold').inCurrency, null);
  // a fee typed only in baht: the USD fees are unknown (null), the rest still shown
  b.buy('Fee in THB', 1, 70000, 'MTS', '2026-11-02', { origAmount: 2000, currency: 'USD', fee: 35 });
  const f = b.holding('Fee in THB').inCurrency;
  assert.equal(f.mixed, false); assert.equal(f.fees, null); assert.equal(f.cost, 2000);
});

test('no saved USD rate: cost and realised in USD, value and unrealised unknown (null, never a guess)', () => {
  const b = setup();
  delete b.props.FX_RATES;
  goldAtMts(b);
  const u = b.holding('Gold BG').inCurrency;
  assert.equal(u.cost, 3150); assert.equal(u.realized, 250);
  assert.equal(u.value, null); assert.equal(u.unrealized, null); assert.equal(u.rate, null);
});

test('MTS summary: opening cash counts as put in; profit = value − put in, and the parts add up to it exactly', () => {
  const b = setup();
  b.api({ action: 'setBroker', name: 'MTS', currency: 'USD', rate: 35, openingCash: 5000 });
  b.money.setFlows([['T1', '2026-11-01', 'MTS', 500, 'USD'], ['T2', '2026-11-20', 'MTS', -100, 'USD']]);
  goldAtMts(b);
  b.api({ action: 'addTrade', ticket: '1', symbol: 'XAUUSD', side: 'buy', volume: 0.1, openTime: '2026-11-05 10:00', openPrice: 2000,
    closeTime: '2026-11-05 12:00', closePrice: 2005, commission: -2, swap: -1, profit: 50, account: 'MTS' });
  const k = b.broker('MTS'), s = k.summary;
  near(k.cash, 5000 + 500 - 100 - 4200 + 1300 - 1 + 47);
  near(k.value, k.cash + 3600);
  assert.equal(s.currency, 'USD');
  near(s.putIn, 5400, 'opening 5,000 + 500 − 100');
  near(s.value, k.value);
  near(s.profit, k.value - 5400);
  assert.deepEqual(s.parts, { trades: 47, realized: 250, dividends: 0, fees: -1, movedOut: 0, unrealized: 450 });
  const sum = Object.values(s.parts).reduce((a, x) => a + x, 0);
  near(sum, s.profit, 'the parts add up to the profit');
  near(s.unrealizedCheck, 450, 'unrealised = market value here − what it cost here');
  near(s.returnPct, Math.round(s.profit / 5400 * 10000) / 100);
  // the cash and the exported value are not changed by the summary
  near(b.sheets._Export_Values.rows.find(r => r[0] === 'MTS')[2], k.value);
});

test('gold taken home without cash leaves the MTS summary at its cost ("moved out"), not as a loss', () => {
  const b = setup();
  b.api({ action: 'setBroker', name: 'MTS', currency: 'USD', rate: 35, openingCash: 3000 });
  b.buy('Bar', 1, 70000, 'MTS', '2026-11-02', { origAmount: 2000, currency: 'USD' });
  b.sell('Bar', 0.4, 0, '', '2026-11-03', { amount: 1 });                     // taken out of MTS, no cash moves
  b.price('Bar', 77000);                                                        // 2,200 USD per oz
  const s = b.broker('MTS').summary;
  near(s.putIn, 3000);
  near(s.parts.movedOut, -800, '0.4 oz at its 2,000 USD average cost');
  near(s.parts.unrealized, 0.6 * 2200 - 1200);
  near(Object.values(s.parts).reduce((a, x) => a + x, 0), s.profit);
});

test('a THB broker gets the same summary in THB; dividends paid to a bank are listed, not in the value', () => {
  const b = setup();
  b.api({ action: 'setBroker', name: 'KS', openingCash: 10000 });
  b.buy('PTT', 100, 30, 'KS', '2026-11-02');
  b.price('PTT', 35);
  b.api({ action: 'addHoldingTxn', type: 'dividend', holdingId: b.holding('PTT').id, amount: 90, tax: 10, account: 'KS', date: '2026-11-04' });
  let s = b.broker('KS').summary;
  assert.equal(s.currency, 'THB');
  assert.deepEqual(s.parts, { trades: 0, realized: 0, dividends: 90, fees: 0, movedOut: 0, unrealized: 500 });
  near(s.profit, 590);
  b.api({ action: 'setBroker', name: 'KS', dividendsTo: 'Bank' });
  s = b.broker('KS').summary;
  assert.equal(s.parts.dividends, 0); near(s.dividendsElsewhere, 90); near(s.profit, 500);
});
