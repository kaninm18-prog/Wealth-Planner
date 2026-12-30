// ── LOANS (debt planner) ─────────────────────────────────────
// A loan (e.g. a mortgage, linked to a property holding) is set up once: its balance on a date, the yearly rate,
// the monthly payment and the payment day. Each month, on the payment day, the app shows a card pre-filled with the
// month's interest (balance × rate ÷ 12), the payment and the new balance, to check and correct against the bank's
// statement; Add saves it as a row of LoanPayments, Skip saves a row with no payment so the month isn't asked again.
// Like the salary card in Money Tracker, nothing is added by itself, and only the oldest month still waiting is shown.
// The balance can also be corrected at any time (a row with no payment). Loans lower net worth in this app only:
// they are not sent to Money Tracker (Arm's choice, 30 Dec 2026), where the monthly payment stays a salary deduction.
//   Loans        → Id | Name | Lender | PropertyId | RatePct | Payment | PaymentDay | StartBalance | StartDate | EndDate | Note | Status
//   LoanPayments → Id | LoanId | Date | Payment | Interest | Balance | Note
// The planner's maths (schedule, extra payments, refinance) runs in the app: js/loancalc.js.
// Paid through the payroll: Money Tracker's salary lines can name a loan here; its tab _Export_LoanPayments
// (Id | Date | Loan | Part | Amount, Part = payment or interest) lists what payroll paid. When it has rows for this loan
// (by name) in the month of the card, the card is pre-filled from them instead of the estimate. Unreadable → the estimate.
var LOAN_EXPORT = "_Export_LoanPayments", LOAN_EXPORT_HEADER = ["Id", "Date", "Loan", "Part", "Amount"];
var _moneyLoans;                                   // per request (reset by the harness like _moneyFlows)
function readMoneyLoans() {
  if (_moneyLoans !== undefined) return _moneyLoans;
  _moneyLoans = null;
  var id = PropertiesService.getScriptProperties().getProperty("MONEY_SHEET_ID");
  if (!id) return null;
  try {
    var sh = SpreadsheetApp.openById(id).getSheetByName(LOAN_EXPORT);
    if (!sh) return null;
    var data = sh.getDataRange().getValues();
    var head = (data[0] || []).slice(0, LOAN_EXPORT_HEADER.length).map(function(h){ return String(h).trim(); });
    if (head.join("|") !== LOAN_EXPORT_HEADER.join("|")) return null;
    _moneyLoans = data.slice(1).filter(function(d){ return String(d[2] || "").trim() && numberCell(d[4]); }).map(function(d) {
      return { id: String(d[0] || ""), date: formatDate(d[1]), loan: String(d[2]).trim(), part: String(d[3] || "").trim().toLowerCase() === "interest" ? "interest" : "payment",
        amount: toFloat(d[4]) };
    });
  } catch (e) { _moneyLoans = null; }
  return _moneyLoans;
}
// What payroll paid for a loan in the month of `due` (yyyy-MM-dd): { date, payment, interest (null if none) } or null
function payrollFor(loanName, due) {
  var rows = readMoneyLoans();
  if (!rows) return null;
  var key = String(loanName).trim().toLowerCase(), ym = due.substring(0, 7);
  var mine = rows.filter(function(r){ return r.loan.toLowerCase() === key && r.date.substring(0, 7) === ym; });
  if (!mine.length) return null;
  var pay = 0, int = 0, hasPay = false, hasInt = false, date = "";
  mine.forEach(function(r) {
    if (r.part === "interest") { int += r.amount; hasInt = true; } else { pay += r.amount; hasPay = true; }
    if (r.date > date) date = r.date;
  });
  return hasPay ? { date: date, payment: round2(pay), interest: hasInt ? round2(int) : null } : null;
}

function daysInMonth(y, m) { return new Date(y, m, 0).getDate(); }         // m: 1–12
// The payment day of the month after `dateStr` (a 31st becomes the last day of a short month)
function nextDue(dateStr, day) {
  var y = parseInt(dateStr.substring(0, 4), 10), m = parseInt(dateStr.substring(5, 7), 10) + 1;
  if (m > 12) { m = 1; y++; }
  var d = Math.min(day, daysInMonth(y, m));
  return y + "-" + (m < 10 ? "0" : "") + m + "-" + (d < 10 ? "0" : "") + d;
}
function loanRow(d, ri) {
  return { rowIndex: ri, id: String(d[0] || ""), name: String(d[1] || ""), lender: String(d[2] || ""), propertyId: String(d[3] || ""),
    rate: toFloat(d[4]), payment: toFloat(d[5]), paymentDay: Math.min(31, Math.max(1, parseInt(d[6], 10) || 1)),
    startBalance: toFloat(d[7]), startDate: formatDate(d[8]), endDate: formatDate(d[9]), note: String(d[10] || ""),
    status: String(d[11] || "active") };
}
function loanPaymentRows() {
  return sheetToRows(getSheet(SHEET.LOAN_PAYMENTS), function(d, ri) {
    return { rowIndex: ri, id: String(d[0] || ""), loanId: String(d[1] || ""), date: formatDate(d[2]), payment: toFloat(d[3]),
      interest: toFloat(d[4]), balance: toFloat(d[5]), note: String(d[6] || "") };
  });
}
// One month's interest and payment from a balance (the payment never takes the balance below 0)
function loanMonth(balance, rate, payment) {
  var interest = round2(balance * rate / 100 / 12), pay = Math.min(payment, round2(balance + interest));
  return { interest: interest, payment: round2(pay), balance: round2(Math.max(0, balance + interest - pay)) };
}

function loansData() {
  var today = todayStr(), pays = loanPaymentRows();
  var loans = sheetToRows(getSheet(SHEET.LOANS), loanRow).filter(function(l){ return l.id; });
  var total = 0;
  loans.forEach(function(l) {
    var mine = pays.filter(function(p){ return p.loanId === l.id; })
      .sort(function(a, b){ return a.date === b.date ? a.rowIndex - b.rowIndex : a.date.localeCompare(b.date); });
    var last = mine.length ? mine[mine.length - 1] : null;
    l.balance = last ? last.balance : l.startBalance;
    l.balanceDate = last ? last.date : l.startDate;
    l.paidInterest = round2(mine.reduce(function(a, p){ return a + p.interest; }, 0));
    l.paidTotal = round2(mine.reduce(function(a, p){ return a + p.payment; }, 0));
    l.payments = mine.slice().reverse();
    // the oldest payment day still waiting (after the last row, up to today), pre-filled from the balance
    l.pending = null;
    if (l.status === "active" && l.balance > 0 && l.balanceDate) {
      var due = nextDue(l.balanceDate, l.paymentDay), waiting = 0, d = due;
      while (d <= today && waiting < 600) { waiting++; d = nextDue(d, l.paymentDay); }
      if (due <= today) {
        var m = loanMonth(l.balance, l.rate, l.payment);
        l.pending = { date: due, payment: m.payment, interest: m.interest, balance: m.balance, waiting: waiting };
        var pr = payrollFor(l.name, due);
        if (pr) {                                   // what payroll actually paid (the bank's interest if the company's benefit says it)
          var interest = pr.interest !== null ? pr.interest : m.interest;
          l.pending = { date: due, payment: pr.payment, interest: interest, balance: round2(Math.max(0, l.balance + interest - pr.payment)),
            waiting: waiting, fromMoney: { date: pr.date, interestKnown: pr.interest !== null } };
        }
      }
    }
    if (l.status === "active") total += l.balance;
  });
  return { ok: true, loans: loans, total: round2(total) };
}

function loanFields(p) {
  var name = String(p.name || "").trim().slice(0, 60);
  if (!name) return { error: "Give the loan a name" };
  var startDate = String(p.startDate || "").trim(), endDate = String(p.endDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return { error: "Enter the date of the balance (yyyy-MM-dd)" };
  if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return { error: "End date should be a date (yyyy-MM-dd)" };
  var rate = toFloat(p.rate), payment = toFloat(p.payment), bal = toFloat(p.startBalance);
  if (!(bal > 0)) return { error: "Enter the balance owed" };
  if (rate < 0 || rate > 100) return { error: "Interest rate should be a yearly % between 0 and 100" };
  if (!(payment > 0)) return { error: "Enter the monthly payment" };
  var day = parseInt(p.paymentDay, 10);
  if (!(day >= 1 && day <= 31)) return { error: "Payment day should be 1–31" };
  return { row: [name, String(p.lender || "").trim(), String(p.propertyId || ""), rate, round2(payment), day, round2(bal), startDate, endDate,
    String(p.note || "").trim(), p.status === "closed" ? "closed" : "active"] };
}
// Add, or replace the loan with the same Id
function saveLoan(p) {
  var f = loanFields(p);
  if (f.error) return jsonResponse({ ok: false, error: f.error });
  var sh = getSheet(SHEET.LOANS), id = String(p.id || "") || newId("L");
  var row = resolveRow(SHEET.LOANS, { id: id, rowIndex: p.rowIndex }) || sh.getLastRow() + 1;
  sh.getRange(row, 1, 1, 12).setNumberFormat("@");
  sh.getRange(row, 5, 1, 4).setNumberFormat("0.00");
  sh.getRange(row, 1, 1, 12).setValues([[id].concat(f.row)]);
  return jsonResponse({ ok: true, id: id });
}
function deleteLoan(p) {
  var row = resolveRow(SHEET.LOANS, p);
  if (!row) return staleResponse();
  var id = String(getSheet(SHEET.LOANS).getRange(row, 1).getValue()), psh = getSheet(SHEET.LOAN_PAYMENTS);
  loanPaymentRows().filter(function(x){ return x.loanId === id; }).reverse().forEach(function(x){ psh.deleteRow(x.rowIndex); });
  getSheet(SHEET.LOANS).deleteRow(row);
  return jsonResponse({ ok: true });
}

// The month's row: p.kind "payment" (Add on the card, values as checked), "skip" (no payment that month) or
// "correct" (the bank's balance on a date). A client id makes a resend harmless.
function addLoanPayment(p) {
  if (p.id && idExists(SHEET.LOAN_PAYMENTS, p.id)) return jsonResponse({ ok: true, duplicate: true, id: p.id });
  var data = loansData(), l = null;
  data.loans.forEach(function(x){ if (x.id === String(p.loanId || "")) l = x; });
  if (!l) return staleResponse();
  var kind = String(p.kind || "payment"), date = String(p.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonResponse({ ok: false, error: "Enter a date (yyyy-MM-dd)" });
  if (date < l.balanceDate) return jsonResponse({ ok: false, error: "That date is before the latest balance (" + l.balanceDate + ")" });
  var balance = toFloat(p.balance), row;
  if (kind === "skip") row = [date, 0, 0, l.balance, "skipped"];
  else {
    if (!(balance >= 0) || String(p.balance) === "") return jsonResponse({ ok: false, error: "Enter the balance" });
    row = kind === "correct" ? [date, 0, 0, round2(balance), String(p.note || "balance corrected")]
      : [date, round2(toFloat(p.payment)), round2(toFloat(p.interest)), round2(balance), String(p.note || "")];
  }
  var sh = getSheet(SHEET.LOAN_PAYMENTS), r = sh.getLastRow() + 1, id = String(p.id || "") || newId("LP");
  sh.getRange(r, 1, 1, 7).setNumberFormat("@");
  sh.getRange(r, 4, 1, 3).setNumberFormat("0.00");
  sh.getRange(r, 1, 1, 7).setValues([[id, l.id].concat(row)]);
  return jsonResponse({ ok: true, id: id });
}
function deleteLoanPayment(p) {
  var row = resolveRow(SHEET.LOAN_PAYMENTS, p);
  if (!row) return staleResponse();
  getSheet(SHEET.LOAN_PAYMENTS).deleteRow(row);
  return jsonResponse({ ok: true });
}

// A property counts in the Retirement tab only when marked (column 19, ForRetirement = "yes"): on for a rental or one
// to be sold, off for the home you live in.
function setForRetirement(sh, row, p) {
  if (p.forRetirement === undefined) return;
  ensureHeaders(sh, 19, ["ForRetirement"]);
  sh.getRange(row, 19).setValue(p.forRetirement === true || p.forRetirement === "true" || p.forRetirement === "yes" ? "yes" : "");
}
