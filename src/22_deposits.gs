// ── FIXED DEPOSITS: RENEWING A TERM ───────────────────────────
// Value and dates of a deposit: depositValue (src/10_holdings.gs). When a term ends and the bank rolls the deposit over,
// the interest it paid is added to the deposit and a new term starts, often at another rate.
// A renewal is one HoldingTxns row: type "buy", Quantity = the interest added, Amount = 0 (no money of yours went in, so
// the cost stays what you put in and the interest is profit). TermRate and TermEnd (columns 20-21) keep the term that
// ended: they mark the row as a renewal, show in the history, and are put back when the renewal is deleted.
// Interest earned before the deposit was added here works the same way: its first buy has Quantity = the balance then
// and Amount = your own money in it.
var TERM_COLS = ["OrigAmount", "Currency", "FeeOrig", "TaxOrig", "LockUntil", "SwitchId", "SwitchValue", "Contributor", "TermRate", "TermEnd"];

function isIsoDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)); }

// p: { holdingId, id (client id), termEnd (the maturity date being renewed), interest, interestRate, maturityDate }
function renewDeposit(p) {
  if (p.id && idExists(SHEET.HOLDING_TXNS, p.id)) return jsonResponse({ ok: true, duplicate: true, id: p.id });
  var h = null;
  holdingsData().holdings.forEach(function(x){ if (x.id === String(p.holdingId || "")) h = x; });
  if (!h) return staleResponse();
  if (h.kind !== "deposit") return jsonResponse({ ok: false, error: "Only a fixed deposit can be renewed" });
  if (!(h.quantity > 0)) return jsonResponse({ ok: false, error: "This deposit is closed" });
  if (!h.maturityDate) return jsonResponse({ ok: false, error: "Add the maturity date first (Edit)" });
  if (String(p.termEnd || "") !== h.maturityDate) return staleResponse();          // already renewed on another device
  if (!h.matured) return jsonResponse({ ok: false, error: "This deposit hasn't matured yet" });
  var next = String(p.maturityDate || "").trim(), interest = round2(toFloat(p.interest)), bad = depositError(p);
  if (bad) return jsonResponse({ ok: false, error: bad });
  if (!isIsoDate(next) || next <= h.maturityDate) return jsonResponse({ ok: false, error: "The next maturity date should be after " + h.maturityDate });
  if (interest < 0) return jsonResponse({ ok: false, error: "Interest can't be negative" });
  var buys = h.txns.filter(function(t){ return t.type === "buy"; }), sh = getSheet(SHEET.HOLDING_TXNS), r = sh.getLastRow() + 1, id = p.id || newId("X");
  ensureHeaders(sh, 12, TERM_COLS);
  sh.getRange(r, 3).setNumberFormat("@");
  sh.getRange(r, 1, 1, 11).setValues([[id, h.id, h.maturityDate, "buy", interest, "", 0, "", buys[buys.length - 1].account, "", ""]]);
  sh.getRange(r, 21).setNumberFormat("@");
  sh.getRange(r, 20, 1, 2).setValues([[h.interestRate || "", h.maturityDate]]);
  setDepositFields(getSheet(SHEET.HOLDINGS), resolveRow(SHEET.HOLDINGS, { id: h.id }), { interestRate: p.interestRate, maturityDate: next, bank: h.bank });
  return jsonResponse({ ok: true, id: id });
}

// Deleting a renewal: only the latest one, and the term it ended comes back. Returns an error message or "".
function undoRenewal(h, t) {
  if (h.txns.some(function(x){ return x.termEnd > t.termEnd; })) return "Delete the later renewal first";
  setDepositFields(getSheet(SHEET.HOLDINGS), resolveRow(SHEET.HOLDINGS, { id: h.id }), { interestRate: t.termRate, maturityDate: t.termEnd, bank: h.bank });
  return "";
}

// "Interest already earned" of the first entry: the part of its balance that isn't your own money
function firstDeposit(mine) { return mine.filter(function(t){ return t.type === "buy" && !t.termEnd; })[0] || null; }   // mine: oldest first
function earnedBeforeError(p, holdingId) {
  if (p.earnedBefore === undefined) return "";
  var h = null, e = round2(toFloat(p.earnedBefore));
  holdingsData().holdings.forEach(function(x){ if (x.id === holdingId) h = x; });
  var f = h && firstDeposit(h.txns.slice().reverse());
  if (!f) return "Add the deposit's first entry before its earlier interest";
  return e < 0 || e >= f.quantity ? "Interest already earned should be less than the " + f.quantity + " first deposited" : "";
}
function setEarnedBefore(p, holdingId) {
  if (p.earnedBefore === undefined) return;
  var mine = holdingTxnRows().filter(function(t){ return t.holdingId === holdingId; })
    .sort(function(a, b){ return a.date === b.date ? a.rowIndex - b.rowIndex : a.date.localeCompare(b.date); });
  var f = firstDeposit(mine), own = round2(f.quantity - toFloat(p.earnedBefore));
  getSheet(SHEET.HOLDING_TXNS).getRange(f.rowIndex, 6, 1, 2).setValues([[own / f.quantity, own]]);
}
