// ── ASSETS & INVESTMENTS ─────────────────────────────────────
// Ported from Money Tracker's src/16_holdings.gs (Stage 4, step 3a).
// A holding is anything you own that isn't cash: gold, stocks, funds, property, a car...
// Buying/selling moves cash between a broker's cash and the holding; it is NOT spending or income.
// Unlike Money Tracker, fees and dividends are NOT copied into Expenses/Income (plan D2/D3):
// a fee stays in the HoldingTxns Fee column, a dividend stays a "dividend" row (tax withheld in Fee).
// Account is the broker's name; its cash and value are worked out in src/15_brokers.gs (step 3d).
// Cost basis uses the average-cost method.
var HOLDING_KINDS = { gold: "investment", deposit: "investment", stock: "investment", etf: "investment", fund: "investment",
  crypto: "investment", bond: "investment", pvd: "investment", property: "asset", vehicle: "asset", electronics: "asset", other: "asset" };

function holdingTxnRows() {
  return sheetToRows(getSheet(SHEET.HOLDING_TXNS), function(d, ri) {
    return { rowIndex: ri, id: String(d[0] || ""), holdingId: String(d[1] || ""), date: formatDate(d[2]),
      type: String(d[3] || ""), quantity: toFloat(d[4]), price: toFloat(d[5]), amount: toFloat(d[6]),
      fee: toFloat(d[7]), account: String(d[8] || "").trim(), note: String(d[9] || ""), linkedId: String(d[10] || ""),
      origAmount: toFloat(d[11]), currency: String(d[12] || "").toUpperCase(), feeOrig: toFloat(d[13]), taxOrig: toFloat(d[14]),
      lockUntil: formatDate(d[15]), switchId: String(d[16] || ""), switchValue: toFloat(d[17]),
      contributor: String(d[18] || "").trim().toLowerCase() === "employer" ? "employer" : "you",
      termRate: toFloat(d[19]), termEnd: formatDate(d[20]) };
  });
}

// Tax funds (SSF, ThaiESG…): each buy can carry a LockUntil date. Which units are still locked is worked out
// lot by lot, with sells taken from the OLDEST units first (FIFO by date). That is an assumption to check with
// the fund house; cost and P/L still use the average-cost method, this only says what can be sold freely.
// A lot is locked while LockUntil > today; on the LockUntil date itself it is free.
// → { lots: [{ id, date, quantity, lockUntil, locked }] (what is left of each buy, oldest first),
//     lockedQty, freeQty, nextUnlock: { date, quantity } | null }
// RMF (retirement mutual fund): units can be sold without losing the tax benefit once you are 55 AND 5 years have
// passed since the first purchase of the fund. So each buy is locked until the later of the two dates. (A 29 Feb
// date lands on 1 Mar in a non-leap year: the later day, so it never says "free" a day early.)
function rmfUnlockDate(birthDate, firstBuyDate) {
  var age = addMonths(birthDate, 55 * 12), held = addMonths(firstBuyDate, 5 * 12);
  return age > held ? age : held;
}
// When each holding was first bought, for the RMF rule: a fund switched in counts from the first buy of the fund
// it came from (and so on back), so a switch never restarts the 5 years (Arm's choice, 2026-11-26).
// → { holdingId: "yyyy-MM-dd" }
function firstBuyDates(txns) {
  var own = {}, src = {}, soldBy = {}, out = {};
  txns.forEach(function(t){ if (t.type === "sell" && t.switchId) soldBy[t.switchId] = t.holdingId; });
  txns.forEach(function(t) {
    if (t.type !== "buy" || !t.date) return;
    if (!own[t.holdingId] || t.date < own[t.holdingId]) own[t.holdingId] = t.date;
    var from = t.switchId ? soldBy[t.switchId] : "";
    if (from && from !== t.holdingId) (src[t.holdingId] = src[t.holdingId] || []).push(from);
  });
  function first(id, seen) {
    if (seen[id]) return "";                       // switched back and forth (A → B → A): already counted
    seen[id] = true;
    var d = own[id] || "";
    (src[id] || []).forEach(function(s){ var x = first(s, seen); if (x && (!d || x < d)) d = x; });
    return d;
  }
  Object.keys(own).forEach(function(id){ out[id] = first(id, {}); });
  return out;
}
function lockedLots(mine, today) {
  var lots = [];
  mine.forEach(function(t) {
    if (t.type === "buy") lots.push({ id: t.id, date: t.date, quantity: t.quantity, lockUntil: t.lockUntil || "" });
    else if (t.type === "sell") {
      var n = t.quantity;
      for (var i = 0; i < lots.length && n > 1e-9; i++) {
        var take = Math.min(lots[i].quantity, n);
        lots[i].quantity -= take; n -= take;
      }
    }
  });
  var locked = 0, total = 0, next = null;
  lots = lots.filter(function(l){ return l.quantity > 1e-9; }).map(function(l) {
    l.quantity = Math.round(l.quantity * 1e6) / 1e6;
    l.locked = !!l.lockUntil && l.lockUntil > today;
    total += l.quantity;
    if (l.locked) {
      locked += l.quantity;
      if (!next || l.lockUntil < next.date) next = { date: l.lockUntil, quantity: 0 };
    }
    return l;
  });
  if (next) lots.forEach(function(l){ if (l.locked && l.lockUntil === next.date) next.quantity += l.quantity; });
  if (next) next.quantity = Math.round(next.quantity * 1e6) / 1e6;
  locked = Math.round(locked * 1e6) / 1e6;
  return { lots: lots, lockedQty: locked, freeQty: Math.max(0, Math.round((total - locked) * 1e6) / 1e6), nextUnlock: next };
}

function holdingsData() {
  var txns = holdingTxnRows(), today = todayStr(), firstBuy = firstBuyDates(txns), failed = priceFailures(), fx = savedFxRates();
  var holdings = sheetToRows(getSheet(SHEET.HOLDINGS), function(d, ri) {
    var kind = String(d[2] || "other");
    return { rowIndex: ri, id: String(d[0] || ""), name: String(d[1] || ""), kind: kind,
      group: HOLDING_KINDS[kind] || "asset", symbol: String(d[3] || ""), unit: String(d[4] || ""),
      currentPrice: toFloat(d[5]), priceDate: formatDate(d[6]), note: String(d[7] || ""),
      status: String(d[8] || "active"), quoteCurrency: String(d[9] || ""), nextXD: formatDate(d[10]), nextDividend: toFloat(d[11]),
      priceSource: String(d[12] || ""), interestRate: toFloat(d[13]), maturityDate: formatDate(d[14]), bank: String(d[15] || ""), fundGroup: String(d[16] || ""), taxFree: String(d[17] || "") === "yes",
      forRetirement: String(d[18] || "") === "yes" };
  });
  var totals = { value: 0, cost: 0, unrealized: 0, realized: 0, dividends: 0, investments: 0, assets: 0 };
  holdings.forEach(function(h) {
    var mine = txns.filter(function(t){ return t.holdingId === h.id; })
      .sort(function(a, b){ return a.date === b.date ? a.rowIndex - b.rowIndex : a.date.localeCompare(b.date); });
    var qty = 0, cost = 0, realized = 0, dividends = 0, invested = 0, fees = 0, lastPrice = 0, tax = 0;
    mine.forEach(function(t) {
      if (t.type === "dividend") tax += t.fee; else fees += t.fee;     // on dividends the Fee column holds tax withheld
      if (t.type === "buy") { qty += t.quantity; cost += t.amount; invested += t.amount; if (t.price) lastPrice = t.price; }
      else if (t.type === "sell") {
        var avg = qty > 0 ? cost / qty : 0, out = avg * t.quantity;
        realized += t.amount - out; qty -= t.quantity; cost -= out;
        if (qty < 1e-9) { qty = 0; cost = 0; }
        if (t.price) lastPrice = t.price;
      } else if (t.type === "dividend") dividends += t.amount;
    });
    var price = h.currentPrice || lastPrice;
    h.priceSource = priceSourceOf(h, mine, lastPrice);
    if (h.kind === "deposit") { depositValue(h, mine, today); price = h.currentPrice; }
    h.priceError = h.priceSource === "trade" ? (failed[h.id] || "") : "";    h.quantity = Math.round(qty * 1e6) / 1e6;
    h.cost = round2(cost);
    h.avgCost = qty > 0 ? round2(cost / qty) : 0;
    h.value = round2(price ? qty * price : cost);
    h.priced = !!price;
    h.unrealized = round2(h.value - h.cost);
    h.realized = round2(realized); h.dividends = round2(dividends); h.invested = round2(invested); h.fees = round2(fees); h.taxWithheld = round2(tax);
    var lk = lockedLots(mine, today);
    h.lockedQty = lk.lockedQty; h.freeQty = Math.min(lk.freeQty, h.quantity); h.nextUnlock = lk.nextUnlock;
    // the lots only matter (and are only sent) when some buy of this holding has a LockUntil date
    h.lots = mine.some(function(t){ return t.type === "buy" && t.lockUntil; }) ? lk.lots : [];
    h.txns = mine.slice().reverse();
    h.firstBuy = firstBuy[h.id] || "";             // first purchase, carried through fund switches (RMF rule)
    h.autoPrice = h.group === "investment" && !!priceSource(h);
    h.proceeds = round2(mine.reduce(function(a, t){ return a + (t.type === "sell" ? t.amount : 0); }, 0));
    var trades = mine.filter(function(t){ return t.type !== "dividend"; });
    h.firstDate = trades.length ? trades[0].date : ""; h.lastDate = trades.length ? trades[trades.length - 1].date : "";
    h.inCurrency = holdingInCurrency(h, mine, fx);
    if (h.kind === "pvd") pvdValue(h, mine);       // value from the statement balance (src/21_pvd.gs)
    totals.value += h.value; totals.cost += h.cost; totals.unrealized += h.unrealized;
    totals.realized += h.realized; totals.dividends += h.dividends;
    totals[h.group === "investment" ? "investments" : "assets"] += h.value;
  });
  Object.keys(totals).forEach(function(k){ totals[k] = round2(totals[k]); });
  return { ok: true, holdings: holdings, totals: totals };
}

// ── P/L in the currency a holding was traded in (display only) ──
// A holding whose every buy and sale has an exact foreign amount (OrigAmount + Currency, e.g. gold at MTS in USD)
// also gets its cost, value and P/L in that currency, by the same average-cost method as the THB figures.
// Value = the THB value ÷ today's rate, the rate the price refresh used to turn the quote into baht.
// Exchange-rate gains are therefore not in these figures (they are in the THB ones). null when any entry is in
// THB or another currency ("mixed"), so a wrong number is never shown.
function savedFxRates() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("FX_RATES") || "{}") || {}; }
  catch (e) { return {}; }
}
function holdingInCurrency(h, mine, fx) {
  var moves = mine.filter(function(t){ return t.type === "buy" || t.type === "sell"; });
  if (!moves.length) return null;
  var cur = moves[0].currency;
  if (!cur || cur === "THB") return null;
  if (moves.some(function(t){ return t.currency !== cur || !(t.origAmount > 0); })) return { currency: cur, mixed: true };
  var qty = 0, cost = 0, realized = 0, fees = 0, feesKnown = true;
  moves.forEach(function(t) {
    if (t.fee) { if (t.feeOrig > 0) fees += t.feeOrig; else feesKnown = false; }
    if (t.type === "buy") { qty += t.quantity; cost += t.origAmount; return; }
    var out = qty > 0 ? cost / qty * t.quantity : 0;
    realized += t.origAmount - out; qty -= t.quantity; cost -= out;
    if (qty < 1e-9) { qty = 0; cost = 0; }
  });
  var rate = toFloat(fx[cur]), value = rate > 0 && h.priced ? h.value / rate : null;
  return { currency: cur, mixed: false, cost: round2(cost), realized: round2(realized),
    fees: feesKnown ? round2(fees) : null,                         // null: a fee was only entered in THB
    value: value === null ? null : round2(value), unrealized: value === null ? null : round2(value - cost),
    rate: rate > 0 ? rate : null };
}

// ── Fixed deposits ──
// The amount deposited is the quantity, at ฿1 a unit (so buys, withdrawals and average cost work as for anything
// else). The value adds simple interest at InterestRate, for each amount from the day IT was deposited to today, and
// stops at the maturity date: what the bank pays, before the 15% withholding tax. Withdrawing (all or part) is a sale
// of the amount taken out of the deposit for what the bank paid; the difference is realised profit. A part withdrawal
// takes the oldest money first (lockedLots). After a renewal (src/22_deposits.gs) everything earns from the renewal date. Not a money-rule change: a deposit is an investment like a bond.
function depositValue(h, mine, today) {
  var lots = lockedLots(mine, today).lots, buys = mine.filter(function(t){ return t.type === "buy"; });   // mine: oldest first
  // ฿1 of what is still deposited, with its interest up to a date (the average over the amounts, each from its own day)
  var renewed = "";                                 // the start of the current term, when it isn't the first
  mine.forEach(function(t){ if (t.termEnd > renewed) renewed = t.termEnd; });
  var worth = function(to) {
    var qty = 0, value = 0;
    lots.forEach(function(l) {
      var from = l.date > renewed ? l.date : renewed, days = to > from ? Math.round((Date.parse(to) - Date.parse(from)) / 86400000) : 0;
      qty += l.quantity; value += l.quantity * (1 + (h.interestRate || 0) / 100 * days / 365);
    });
    return qty > 0 ? value / qty : 1;
  };
  h.depositStart = lots.length ? lots[0].date : buys.length ? buys[0].date : "";
  h.termStart = renewed || (buys.length ? buys[0].date : "");
  var f = firstDeposit(mine);
  h.earnedBefore = f ? round2(f.quantity - f.amount) : 0;      // interest from before it was added here
  h.currentPrice = worth(h.maturityDate && h.maturityDate < today ? h.maturityDate : today);
  h.priceDate = today; h.priceSource = "deposit"; h.priceError = "";
  h.maturityPrice = h.maturityDate ? worth(h.maturityDate) : null;
  h.matured = !!(h.maturityDate && h.maturityDate <= today);
}

// ── Where the current price came from ──
// Holdings column 13, PriceSource: "market" (a price refresh, or a fund switch's value), "manual" (typed in the app)
// or "trade" (copied from your latest buy or sale: only a placeholder until a refresh finds a market price).
// The app labels a "trade" price, so a purchase price is never mistaken for today's market price.
var PRICE_SOURCE_COL = 13;
function setPriceSource(sh, row, src) {
  ensureHeaders(sh, 10, ["QuoteCurrency", "NextXD", "NextDividend", "PriceSource"]);
  sh.getRange(row, PRICE_SOURCE_COL).setValue(src);
}
// Rows saved before the column existed: a price equal to a buy/sale on the price's own date came from that trade.
function priceSourceOf(h, mine, lastPrice) {
  if (h.priceSource) return h.priceSource;
  if (!h.currentPrice) return lastPrice ? "trade" : "";             // no price saved: the value uses the last trade
  var fromTrade = mine.some(function(t) {
    return t.type !== "dividend" && t.date === h.priceDate && Math.abs(toFloat(t.price) - h.currentPrice) < 1e-6;
  });
  return fromTrade ? "trade" : "";
}
// Why the last price refresh found no price, per holding id (Script Property PRICE_FAILED, rebuilt by each refresh).
function priceFailures() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty("PRICE_FAILED") || "{}") || {}; } catch (e) { return {}; }
}
function holdingFields(p) {
  var kind = HOLDING_KINDS[p.kind] ? p.kind : "other";
  return { name: String(p.name || "").trim(), kind: kind, symbol: kind === "deposit" ? "" : String(p.symbol || "").trim().toUpperCase(),
    unit: kind === "deposit" ? "฿" : String(p.unit || "").trim(), price: kind === "deposit" ? 0 : toFloat(p.currentPrice), note: String(p.note || "") };
}
// Rate, maturity date and bank of a fixed deposit (columns 14–16, added to older sheets when first used)
function depositError(p) {
  var m = String(p.maturityDate || "").trim(), rate = toFloat(p.interestRate);
  if (m && !/^\d{4}-\d{2}-\d{2}$/.test(m)) return "Maturity date should be a date (yyyy-MM-dd)";
  if (rate < 0 || rate > 100) return "Interest rate should be a yearly % between 0 and 100";
  return "";
}
function setDepositFields(sh, row, p) {
  if (p.interestRate === undefined && p.maturityDate === undefined && p.bank === undefined) return;
  var m = String(p.maturityDate || "").trim(), rate = toFloat(p.interestRate);
  ensureHeaders(sh, 14, ["InterestRate", "MaturityDate", "Bank"]);
  sh.getRange(row, 15).setNumberFormat("@");
  sh.getRange(row, 14, 1, 3).setValues([[rate || "", m, String(p.bank || "").trim()]]);
}
// A mutual fund's allocation group set by hand (column 17); empty = worked out from its name and symbol in the app
var FUND_GROUPS = ["", "SSF", "RMF", "ThaiESG", "Other"];
function fundGroupError(p) {
  return p.fundGroup !== undefined && FUND_GROUPS.indexOf(String(p.fundGroup)) < 0 ? "Unknown fund group" : "";
}
function setFundGroup(sh, row, p) {
  if (p.fundGroup === undefined) return;
  ensureHeaders(sh, 14, ["InterestRate", "MaturityDate", "Bank", "FundGroup"]);
  sh.getRange(row, 17).setValue(String(p.fundGroup));
}
function setTaxFree(sh, row, p) {
  if (p.taxFree === undefined) return;
  ensureHeaders(sh, 14, ["InterestRate", "MaturityDate", "Bank", "FundGroup", "TaxFree"]);
  sh.getRange(row, 18).setValue(p.taxFree ? "yes" : "");
}
function addHolding(p) {
  var f = holdingFields(p);
  if (!f.name) return jsonResponse({ ok: false, error: "Name required" });
  var sh = getSheet(SHEET.HOLDINGS), id = p.id || newId("H"), r = sh.getLastRow() + 1;
  sh.getRange(r, 7).setNumberFormat("@");
  var bad = f.kind === "deposit" ? depositError(p) : f.kind === "fund" ? fundGroupError(p) : "";
  if (bad) return jsonResponse({ ok: false, error: bad });
  sh.getRange(r, 1, 1, 9).setValues([[id, f.name, f.kind, f.symbol, f.unit, f.price || "", f.price ? todayStr() : "", f.note, "active"]]);
  if (f.kind === "deposit") { setDepositFields(sh, r, p); setTaxFree(sh, r, p); }
  if (f.kind === "fund") setFundGroup(sh, r, p);
  if (f.kind === "property") setForRetirement(sh, r, p);
  if (f.price) setPriceSource(sh, r, "manual");
  return jsonResponse({ ok: true, id: id });
}
function updateHolding(p) {
  var row = resolveRow(SHEET.HOLDINGS, p);
  if (!row) return staleResponse();
  var sh = getSheet(SHEET.HOLDINGS), cur = sh.getRange(row, 1, 1, 9).getValues()[0];
  var f = holdingFields(Object.assign({ name: cur[1], kind: cur[2], symbol: cur[3], unit: cur[4], currentPrice: cur[5], note: cur[7] }, p));
  var bad = f.kind === "deposit" ? depositError(p) : f.kind === "fund" ? fundGroupError(p) : "";
  if (bad) return jsonResponse({ ok: false, error: bad });
  var hid = String(cur[0]);
  if (f.kind === "deposit") bad = earnedBeforeError(p, hid);
  if (bad) return jsonResponse({ ok: false, error: bad });
  if (f.kind === "deposit") { setDepositFields(sh, row, p); setTaxFree(sh, row, p); setEarnedBefore(p, hid); }
  if (f.kind === "fund") setFundGroup(sh, row, p);
  if (f.kind === "property") setForRetirement(sh, row, p);
  var priceChanged = p.currentPrice !== undefined && toFloat(p.currentPrice) !== toFloat(cur[5]);
  sh.getRange(row, 7).setNumberFormat("@");
  sh.getRange(row, 2, 1, 7).setValues([[f.name, f.kind, f.symbol, f.unit, f.price || "",
    priceChanged ? (p.priceDate || todayStr()) : cur[6], f.note]]);
  if (priceChanged) setPriceSource(sh, row, "manual");
  if (p.nextXD !== undefined || p.nextDividend !== undefined) {      // expected next dividend (you type it in)
    ensureHeaders(sh, 10, ["QuoteCurrency", "NextXD", "NextDividend"]);
    sh.getRange(row, 11).setNumberFormat("@");
    sh.getRange(row, 11, 1, 2).setValues([[p.nextXD || "", toFloat(p.nextDividend) || ""]]);
  }
  return jsonResponse({ ok: true });
}
function deleteHolding(p) {
  var row = resolveRow(SHEET.HOLDINGS, p);
  if (!row) return staleResponse();
  var id = String(getSheet(SHEET.HOLDINGS).getRange(row, 1).getValue());
  var tsh = getSheet(SHEET.HOLDING_TXNS);
  holdingTxnRows().filter(function(t){ return t.holdingId === id; }).reverse().forEach(function(t) {
    tsh.deleteRow(t.rowIndex);
  });
  getSheet(SHEET.HOLDINGS).deleteRow(row);
  return jsonResponse({ ok: true });
}
function addHoldingTxn(p) {
  var type = String(p.type || "");
  if (["buy", "sell", "dividend"].indexOf(type) < 0) return jsonResponse({ ok: false, error: "Unknown type" });
  if (p.id && idExists(SHEET.HOLDING_TXNS, p.id)) return jsonResponse({ ok: true, duplicate: true, id: p.id });
  var rmfRule = type === "buy" && String(p.lockRule || "") === "rmf";
  if (rmfRule && !birthDate()) return jsonResponse({ ok: false, error: "Add your birth date in Settings first (an RMF is locked until age 55)" });
  var holdingId = String(p.holdingId || "");
  if (!holdingId) {                                   // first purchase creates the holding
    if (type !== "buy") return jsonResponse({ ok: false, error: "Choose what you are selling" });
    var hr = JSON.parse(addHolding(p.holding || {}).getContent());
    if (!hr.ok) return jsonResponse(hr);
    holdingId = hr.id;
  }
  var data = holdingsData(), h = null;
  data.holdings.forEach(function(x){ if (x.id === holdingId) h = x; });
  if (!h) return staleResponse();
  var isPvd = h.kind === "pvd";
  if (isPvd && type !== "buy") return jsonResponse({ ok: false, error: "A provident fund only takes contributions here" });
  if (isPvd) { p.quantity = p.amount; p.price = ""; p.fee = 0; p.lockUntil = ""; p.lockRule = ""; }   // Quantity = baht put in
  var qty = toFloat(p.quantity), price = toFloat(p.price), amount = round2(toFloat(p.amount) || qty * price), fee = round2(toFloat(p.fee));
  var date = p.date || todayStr(), account = String(p.account || "").trim();
  if (amount <= 0) return jsonResponse({ ok: false, error: "Enter an amount" });
  if (type !== "dividend" && qty <= 0) return jsonResponse({ ok: false, error: "Enter a quantity" });
  if (type === "sell" && qty > h.quantity + 1e-9) return jsonResponse({ ok: false, error: "You only hold " + h.quantity + (h.unit ? " " + h.unit : "") });
  var lockUntil = type === "buy" ? String(p.lockUntil || "").trim() : "";
  if (rmfRule) {
    var birth = birthDate();
    // the 5 years count from the fund's first purchase, carried through switches (firstBuyDates)
    lockUntil = rmfUnlockDate(birth, h.firstBuy && h.firstBuy < date ? h.firstBuy : date);
    if (lockUntil <= date) lockUntil = "";            // already 55 and held 5 years: nothing to lock
  }
  if (lockUntil && !/^\d{4}-\d{2}-\d{2}$/.test(lockUntil)) return jsonResponse({ ok: false, error: "Locked until should be a date (yyyy-MM-dd)" });
  if (lockUntil && lockUntil <= date) return jsonResponse({ ok: false, error: "Locked until should be after the purchase date" });
  // account may be empty for buy/sell = something you already owned (no cash moves)
  if (!account && (type === "dividend" || fee > 0)) return jsonResponse({ ok: false, error: "Choose an account" });
  var linked = "";                                  // LinkedId: kept for the layout, nothing is linked here
  // New dividends get a WD… Id: only those are exported to Money Tracker as Income (plan C8).
  // An Id sent with the entry (the app's retry id, or an old Id from an import file) is kept as it is.
  var sh = getSheet(SHEET.HOLDING_TXNS), r = sh.getLastRow() + 1, id = p.id || newId(type === "dividend" ? "WD" : "X");
  sh.getRange(r, 3).setNumberFormat("@");
  var tax = round2(toFloat(p.tax));
  sh.getRange(r, 1, 1, 11).setValues([[id, holdingId, date, type, type === "dividend" ? "" : qty, price || "",
    amount, type === "dividend" ? (tax || "") : (fee || ""), account, String(p.note || ""), linked]]);
  if (toFloat(p.origAmount) && p.currency && String(p.currency).toUpperCase() !== "THB") {
    ensureHeaders(sh, 12, ["OrigAmount", "Currency"]);
    sh.getRange(r, 12, 1, 2).setValues([[round2(toFloat(p.origAmount)), String(p.currency).toUpperCase()]]);
  }
  // The exact fee in the trade's currency (plan C3), same rule as Money Tracker's fee Expenses row.
  // Currency is written with it, so FeeOrig always says which currency it is in.
  var feeForeign = type !== "dividend" && fee > 0 && toFloat(p.feeOrig) && p.currency && String(p.currency).toUpperCase() !== "THB";
  if (feeForeign) {
    ensureHeaders(sh, 12, ["OrigAmount", "Currency", "FeeOrig"]);
    sh.getRange(r, 13, 1, 2).setValues([[String(p.currency).toUpperCase(), round2(toFloat(p.feeOrig))]]);
  }
  // The exact tax withheld on a foreign dividend (plan C6): same rule as FeeOrig, one column further on.
  var taxForeign = type === "dividend" && tax > 0 && toFloat(p.taxOrig) && p.currency && String(p.currency).toUpperCase() !== "THB";
  if (taxForeign) {
    ensureHeaders(sh, 12, ["OrigAmount", "Currency", "FeeOrig", "TaxOrig"]);
    sh.getRange(r, 13).setValue(String(p.currency).toUpperCase());
    sh.getRange(r, 15).setValue(round2(toFloat(p.taxOrig)));
  }
  // Locked until (tax funds), only on buys: the last column (after TaxOrig), added to older tabs when first used
  if (lockUntil) {
    ensureHeaders(sh, 12, ["OrigAmount", "Currency", "FeeOrig", "TaxOrig", "LockUntil"]);
    sh.getRange(r, 16).setNumberFormat("@");
    sh.getRange(r, 16).setValue(lockUntil);
  }
  // Provident fund: who paid this contribution, in the last column (after SwitchValue)
  if (isPvd) {
    ensureHeaders(sh, 12, ["OrigAmount", "Currency", "FeeOrig", "TaxOrig", "LockUntil", "SwitchId", "SwitchValue", "Contributor"]);
    sh.getRange(r, 19).setValue(String(p.contributor || "") === "employer" ? "employer" : "you");
  }
  // latest trade price becomes the current price, unless a newer price was set by hand
  if (price && type !== "dividend" && (!h.priceDate || date >= h.priceDate)) {
    var hs = getSheet(SHEET.HOLDINGS), hrow = resolveRow(SHEET.HOLDINGS, { id: holdingId });
    hs.getRange(hrow, 7).setNumberFormat("@");
    hs.getRange(hrow, 6, 1, 2).setValues([[price, date]]);
    setPriceSource(hs, hrow, "trade");                // a placeholder until a refresh finds the market price
  }
  return jsonResponse({ ok: true, id: id, holdingId: holdingId, lockUntil: lockUntil });
}
function deleteHoldingTxn(p) {
  var row = resolveRow(SHEET.HOLDING_TXNS, p);
  if (!row) return staleResponse();
  var sw = String(getSheet(SHEET.HOLDING_TXNS).getRange(row, 17).getValue() || "");
  if (sw) return deleteSwitch(sw);                   // a switch goes as a whole: its sell and all its buys
  var sh = getSheet(SHEET.HOLDING_TXNS), d = sh.getRange(row, 1, 1, 11).getValues()[0];
  if (String(d[3]) === "buy") {             // can't remove a buy that later sells depend on
    var h = null; holdingsData().holdings.forEach(function(x){ if (x.id === String(d[1])) h = x; });
    if (h && h.quantity + 1e-9 < toFloat(d[4])) return jsonResponse({ ok: false, error: "Delete the later sale first — you'd be holding less than zero" });
    var t = null; if (h) h.txns.forEach(function(x){ if (x.id === String(d[0])) t = x; });
    var no = t && t.termEnd ? undoRenewal(h, t) : "";
    if (no) return jsonResponse({ ok: false, error: no });
  }
  sh.deleteRow(resolveRow(SHEET.HOLDING_TXNS, p));
  return jsonResponse({ ok: true });
}

// Value at cost of what you held on a date (from Money Tracker's src/19_net_worth.gs).
// Not used yet: kept for net worth and the estimated months later in Stage 4.
function holdingsAt(asOf) {
  var byId = {}, kinds = {};
  sheetToRows(getSheet(SHEET.HOLDINGS), function(d){ return { id: String(d[0]), kind: String(d[2] || "other") }; })
    .forEach(function(h){ kinds[h.id] = HOLDING_KINDS[h.kind] || "asset"; });
  holdingTxnRows().filter(function(t){ return t.date && t.date <= asOf; })
    .sort(function(a, b){ return a.date === b.date ? a.rowIndex - b.rowIndex : a.date.localeCompare(b.date); })
    .forEach(function(t) {
      var h = byId[t.holdingId] || (byId[t.holdingId] = { qty: 0, cost: 0 });
      if (t.type === "buy") { h.qty += t.quantity; h.cost += t.amount; }
      else if (t.type === "sell") { var out = h.qty > 0 ? h.cost / h.qty * t.quantity : 0; h.qty -= t.quantity; h.cost -= out; if (h.qty < 1e-9) { h.qty = 0; h.cost = 0; } }
    });
  var r = { investments: 0, assets: 0 };
  Object.keys(byId).forEach(function(id){ r[kinds[id] === "investment" ? "investments" : "assets"] += byId[id].cost; });
  return r;
}
