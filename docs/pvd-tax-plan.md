# Plan: provident fund + tax planning

Status: **agreed 2026-12-22**: Arm took every recommendation (D1–D7). Part A is built (below); part B is next.

## Why

- The provident fund (PVD) is probably the biggest single retirement saving, but the app doesn't know about it. The Retirement tab asks for its balance by hand.
- Each year the question is the same: *how much more RMF / ThaiESG can I buy before 31 December and still get the deduction?* The answer depends on salary, PVD contributions and what was already bought. Today that's worked out on paper.

## The rules this relies on (tax year 2569 / 2026)

The Revenue Department site (rd.go.th) couldn't be reached from the agent's session. These figures agree across several secondary sources (listed at the end), but **Arm checks them against rd.go.th before we build on them**. In the code they will live in one table per tax year (D6), so next year's changes are a one-place edit.

| Item | Deduction | Notes |
|---|---|---|
| PVD, employee contributions | up to 15% of wages | Counts towards the 500,000 retirement cap. ⚠ Confirm how the first 10,000 baht is treated. |
| RMF | 30% of assessable income | Retirement cap. Kept until 55 **and** 5 years (already built: `lockRule: "rmf"`). |
| Pension life insurance, GPF (กบข.), NSF (กอช.) | own limits | Also inside the retirement cap. |
| **Retirement cap** | **500,000 baht combined** | RMF + PVD + pension insurance + GPF + NSF. |
| ThaiESG + ThaiESGX (new money) | 30% of income, max **300,000** combined | Sources say this is **separate** from the 500,000 cap. ⚠ Confirm. Held 5 years, counted day by day. 2026 is said to be the last year at 300,000; the 2027 rule isn't announced. |
| ThaiESGX from LTF switched in 2025 | max 50,000 a year, 2026–2029 | Only if Arm switched LTF units in 2025. |
| SSF | **no deduction** for buys from 2025 on | Units already held stay locked 10 years from each buy (already shown). |

## What gets built

### Part A: provident fund as a holding (built 2026-12-22)

As built: kind `pvd` (`src/21_pvd.gs`, `js/pvd.js`). Value = the statement balance (Holdings CurrentPrice + PriceDate)
+ contributions dated after it; with no statement yet, what was put in. Contributions are buys with Quantity = Amount and
a `Contributor` column (you / employer). A new fund starts from the statement's two totals so far, so growth is right.
It is exported as its own `_Export_Values` row, "Provident fund", **not** inside Other assets: Money Tracker's net worth
doesn't change unless Arm links an account there to it (Arm's choice). No sells / withdrawals yet (leaving a job: later).
The planned monthly reminder is simplified to: the form is filled in with last month's amounts.

Planned:

- A new kind of holding, **🏢 Provident fund**, with its value updated by hand from the PVD statement or portal (like property today; no live price).
- Monthly contributions: an "employee" amount and an "employer" amount (D2), entered once as a monthly default and confirmed each month, like Money Tracker's ask-amount bills.
- Locked: it can't be sold in the app. Shown as "until you leave the employer / retire".
- It's not in a broker. It shows under its own heading and counts in Investments and the total.
- **Retirement tab:** its "Provident fund" input fills itself from this holding, as Invested assets already does.

### Part B: tax planner (a new Portfolio tab, "Tax")

For the chosen tax year it shows:

```
Income this year            ฿X       (D3)
Retirement cap   ฿500,000
  PVD (you)                 ฿a       from Part A
  RMF bought                ฿b       from your buys this year
  Pension insurance etc.    ฿c       typed in
  Room left for RMF         ฿…       = min(30% of income, 500,000 − a − c) − b
ThaiESG / ESGX   ฿300,000 or 30%
  Bought                    ฿d
  Room left                 ฿…
Last day to buy: 31 Dec (most funds cut off earlier; check yours)
```

- Each fund gets a **tax type**: RMF / ThaiESG / ThaiESGX / SSF / none (D4). The planner adds up buys by tax type and by the trade date's year.
- An optional estimate of tax saved at your top rate (D5).

## Decisions for Arm

- **D1. Where does the PVD live?** Recommended: a holding in Wealth Planner (Part A). Alternative: only a number in the Retirement tab, which is quicker but can't feed the tax planner.
- **D2. Track employer contributions too?** Recommended: yes. They aren't deductible, but they are your money and matter for retirement. The tax planner only counts yours.
- **D3. Where does income come from?** Recommended for v1: type the year's salary once (one number, kept in the sheet, in memory only while unlocked). Later option: read it from Money Tracker's Income, which needs a new export tab, a contract change between the two apps (Stage 4 plan section 3), and Salary there may be net of PVD.
- **D4. Tax type per fund or per buy?** Recommended: per fund (a new `TaxType` column on Holdings, appended). A fund is an RMF or a ThaiESG fund for its whole life. Per buy is only needed for the LTF→ThaiESGX switch case.
- **D5. Show an estimated tax saving?** Recommended: not in v1. It needs every other deduction to be right; the "room left" is the actionable part.
- **D6. Tax rules as data in the code**, one block per tax year, with the date and source they were checked against. Recommended: yes. The app says "rules for 2026, checked <date>" so a stale year is visible.
- **D7. Order.** Recommended: Part A first (small, useful on its own), then Part B.

## This year (before 31 December)

The code won't be ready and tested in time to rely on it for 2026. For this year: give the agent salary, PVD % and this year's RMF / ThaiESG buys in a chat (not in the repo), and it works out the room left by hand with the table above, after Arm has checked the table against rd.go.th.

## Sources (secondary; checked 2026-12-22)

- Thairath, 2026 tax deduction conditions, ThaiESG / ThaiESGX / RMF FAQ: https://en.thairath.co.th/money/personal_finance/wealth_management/2967890
- Kalberry, deductions 2026 list: https://www.kalberry.com/en/thailand/blog/tax-deductions-2026-complete-list/
- Kalberry, RMF vs Thai ESG 2026 and the end of SSF: https://www.kalberry.com/en/thailand/blog/ssf-vs-rmf-vs-thai-esg-2026/
- Krungsri Asset Management, ThaiESGX key points: https://www.krungsriasset.com/EN/news/news-notice/THAIESGX/
- Bangkok Post, "Looking beyond tax savings": https://www.bangkokpost.com/business/investment/3351340/looking-beyond-tax-savings
- Kasikornbank, tax deduction planning (Thai): https://www.kasikornbank.com/th/kwealth/knowledge/a487-t4-evg_tax-deductions-planning
- Official, to confirm against: Revenue Department, https://www.rd.go.th
