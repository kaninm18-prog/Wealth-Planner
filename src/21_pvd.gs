// ── PROVIDENT FUND (กองทุนสำรองเลี้ยงชีพ) ─────────────────────
// docs/pvd-tax-plan.md, part A (Arm's decisions 2026-12-22: D1 a holding here, D2 employer contributions too).
// A holding of kind "pvd". Its buys are monthly contributions, Quantity = Amount (baht put in), with Contributor
// "you" or "employer". It has no market price: the value comes from the fund's statement, typed in as a balance
// and the date it is for (Holdings CurrentPrice + PriceDate). Contributions dated AFTER that date are added on
// top until the next statement (one dated on it is already in the statement). With no statement yet, the value is
// what was put in. It can't be sold here, and it isn't at a broker: it is exported as its own "Provident fund"
// row, which Money Tracker only counts if an account there is linked to it.
var PVD_ACCOUNT = "Provident fund";

function pvdValue(h, mine) {
  var balance = h.currentPrice > 0 && h.priceDate ? h.currentPrice : 0, since = 0, you = 0, employer = 0;
  mine.forEach(function(t) {
    if (t.type !== "buy") return;
    if (t.contributor === "employer") employer += t.amount; else you += t.amount;
    if (balance && t.date > h.priceDate) since += t.amount;
  });
  h.value = round2(balance ? balance + since : h.cost);
  h.priced = true;
  h.unrealized = round2(h.value - h.cost);
  h.avgCost = 0;
  h.autoPrice = false;
  h.pvd = { you: round2(you), employer: round2(employer), balance: round2(balance), balanceDate: balance ? h.priceDate : "",
    sinceBalance: round2(since) };
}
