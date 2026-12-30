# Changelog

One line per change the user would notice. Newest first.

## 2026-12-30
- Loan **What if**: a new **Pay a lump sum now** box. It shows the interest saved and how much sooner the loan is paid off if your payment stays the same, and the lower monthly payment (and interest saved) if you keep the same end date instead.
- Adding a property: the form now also asks for its **current value** (optional; empty = what you paid) and **Counts for retirement**, so you don't have to open it again afterwards. Both can still be changed on the property's screen.
- Loans paid through your salary: when a Money Tracker salary line names the loan (in the salary's settings), the monthly loan card is pre-filled with what payroll actually paid that month (the installment, and the interest the company paid), instead of the estimate. Check it and Add as before. Needs the backend redeployed (it deploys from `main` automatically).
- **Loans and the debt planner**: add a mortgage or other loan (balance on a date, rate, monthly payment, payment day; link it to a property). Each payment day a card on the home screen is pre-filled with the month's interest, payment and new balance: check it against the bank's statement, correct what differs, then Add (or Skip). Tap a loan to see when it will be paid off, the interest still to pay, a year-by-year schedule, and what paying extra or a new rate from a chosen month (a fixed rate ending, or a refinance with its fee) would save. With a loan, the top of the home screen shows **Net worth** (everything owned − loans); Money Tracker is not changed.
- **Real estate**: a property now counts in Allocation as **Real estate**, its detail shows its loan and equity, and **Counts for retirement** adds its equity to the Retirement tab's invested assets (on for a rental or a place you'll sell, off for your home). Needs the backend redeployed (it deploys from `main` automatically).

## 2026-12-29
- Fixed deposits: **Renew**. When a deposit matures and the bank rolls it over, open it and tap Renew: the interest (an estimate, change it to match your statement), the rate and the next maturity date are filled in. The interest is added to the deposit and counts as profit; the history keeps each term's rate.
- Fixed deposits: **Tax-free interest**, for a savings cooperative, and **Interest already earned**, for a deposit that already had interest in it when you added it. Both are on the add form and under Edit.

## 2026-12-28
- **Home screen:** by Type, Mutual funds is now split into **SSF**, **RMF**, **ThaiESG** and **Other mutual funds**, each with its total and gain or loss; tap a heading to fold it. It uses the same groups as Allocation. To change one: open the fund → Edit → **Fund group** (was "Group in Allocation").
- **Allocation:** mutual funds are split into **SSF**, **RMF**, **ThaiESG** and **Other mutual funds**, each with its own row and target. The app sorts a fund by its name and symbol; to change it, open the fund → Edit → **Group in Allocation**. A target you had set for Mutual funds now belongs to Other mutual funds only, so check your targets.
- Fixed deposits: **Withdraw** can take out part of a deposit. Enter how much you took out and what the bank paid: the rest stays in the deposit, and only the difference counts as interest. Money added later with **Add money** now earns interest from its own date, not from the first deposit's.
- New type **Fixed deposit**: enter the amount, interest rate, maturity date and bank. Its value grows with the interest day by day (simple interest, before the 15% tax) and stops at maturity; withdraw it with **Withdraw** and the interest becomes realised profit. Deposits count in your total, show as their own **Deposits** class in Allocation, and are part of the Retirement tab's invested assets. Needs the backend redeployed (it deploys from `main` automatically).

## 2026-12-22
- New: **provident fund**. Add it from + Add asset / investment → 🏢 Provident fund, starting with the totals you and your employer have put in so far (from your statement). Then add each month's contributions (filled in with last month's amounts) and type the balance from each new statement. It shows under its own heading, with what you put in this year for tax. The Retirement tab uses its balance for "Provident fund" and no longer counts it in "Invested assets" too.
- Laptop layout: on a wide screen (900 px and up) the content is up to 1120 px wide, the four totals sit in one row, your brokers are beside the holdings, and a holding, the forms and the Portfolio open as windows in the middle. On a phone nothing changes.
- The way into **📊 Portfolio** (allocation, returns, dividends, trading, retirement) is now at the top of the home screen, right under the totals, instead of a big button at the bottom of the holdings list.

## 2026-12-21
- New **Portfolio → Retirement** tab: will your money last? Enter your ages, spending, inflation, returns, savings and provident fund to see the target at retirement, what you'll have, the gap, the monthly saving that closes it and when the money would run out, with a chart of your money by age, a "Saving each year" chart (tap a bar), a what-if table and named scenarios you can save and compare side by side. Invested assets can follow your Wealth Planner total (investments + broker cash) or be typed in. Scenarios are kept in your sheet (new tab RetirementScenarios), so they are on every device. Needs the backend redeployed (it deploys from `main` automatically).

## 2026-12-18
- **Face ID:** Settings → PIN lock → **Turn on Face ID**, enter your PIN, then tap **Face ID**. From then on the lock screen asks for Face ID by itself (or tap **🙂 Face ID**); your PIN keeps working. It is as safe as the PIN: Face ID unlocks your PIN, which stays encrypted on this device and is never stored readable. Needs an iPhone or iPad with iOS / iPadOS 18.4 or newer; elsewhere the app says it can't and the PIN works as before. Changing the PIN turns Face ID off (turn it on again); "Forgot PIN?" removes it with everything else.
- Works without a connection: a buy, sale or dividend, a trade in the journal or a fund switch saved offline is kept on this device (encrypted with your PIN) and sent by itself when you're back online, in the order you saved them, never twice. The home screen shows "📴 Offline · 2 entries waiting to be sent". If the backend refuses one when it is sent (for example selling more than you hold), a message names it so you can enter it again. "Forgot PIN?" warns when entries are still waiting. Mutual-fund NAVs, prices and the home screen still need a connection to update.

## 2026-12-16
- Backups, like Money Tracker's: every Sunday a copy of the Wealth Planner sheet is saved to "Wealth Planner Backups" in your Google Drive (the newest 12 are kept), and Settings → Backup shows the last one and has **☁️ Back up now**. Turn the weekly copy on by running `setupAutomation()` once in the Wealth Planner's Apps Script (it asks for Drive permission). Needs the backend redeployed (it deploys from `main` automatically).

## 2026-12-09
- Profit in USD for what you trade in USD (MTS Gold): a broker's detail now shows **money put in** (opening cash + deposits − withdrawals), its **profit** and return %, and where the profit came from (closed trades, holdings sold, holdings still held, dividends, fees). A holding bought and sold in USD also shows its value, unrealised and realised P/L and fees **in USD**, under the baht figures. Exchange-rate gains are only in the baht figures. Needs the backend redeployed (it deploys from `main` automatically).

## 2026-12-06
- Mutual fund prices are now about a day old instead of 9–10 days: they come from Finnomena first (the last business day's NAV), and the Thai SEC fills in when Finnomena has nothing. The SEC turned out to publish NAVs 9–10 days late, which is why it answered "nothing" before; it now looks back 30 days. Needs the backend redeployed (it deploys from `main` automatically).

## 2026-12-05
- Mutual fund prices: the Thai SEC answered "nothing" for every fund, so the request now matches a client known to work with the live SEC: it asks for the whole fund (page size 100) and picks the class itself, and looks back 12 days instead of 7. Needs the backend redeployed (it deploys from `main` automatically).

## 2026-11-27
- A holding whose price is still the one from your purchase (no market price found yet) now says so: **PURCHASE PRICE** on its card instead of "live", and in its detail a note with the date of that purchase and why the last price refresh found nothing (for example "Yahoo not allowed yet — run testPriceSources once in Apps Script"). A price you type yourself shows "typed by you". Needs the backend redeployed (it deploys from `main` automatically).

## 2026-11-26
- RMF: after a fund switch, new RMF buys in the fund you switched into count their 5 years from your original first purchase, not from the switch date. Needs the backend redeployed (it deploys from `main` automatically).
- RMF: add your birth date in Settings, then on the buy form of a mutual fund tap **RMF**. The buy is locked until the later of age 55 and 5 years after the fund's first purchase (shown as 🔒 on the holding, with the usual warning before selling locked units). A buy that is already past both dates simply isn't locked. Needs the backend redeployed (it deploys from `main` automatically).
- Mutual funds are now priced from Google Finance, then the Thai SEC — never from Yahoo, so a Thai fund code can't pick up a foreign share's price.
- "Locked until" on the buy form now only shows for mutual funds.

## 2026-11-25
- Thai mutual funds now get their price automatically: the daily NAV from the Thai SEC (the latest of the last 7 days, so weekends and holidays are covered), when Google Finance and Yahoo have none. Give the fund its short name as the symbol (e.g. KFSSF, or SEC:K-USA-A(A) for one class). Needs a free SEC API key in the backend; until then the reason is shown.
- Switch a fund into another (e.g. SSF → SSF, ThaiESG → ThaiESG) in one step: Holding → Switch. The original cost is carried over, so no profit or loss is booked and the broker's cash doesn't change (except a fee). Locked units keep their lock dates in the new fund, oldest units first. The history shows "Switched to / from" and what the switch was worth; deleting it removes both sides.
- Tax funds (SSF, ThaiESG): a buy can have a "Locked until" date (quick +10 / +8 / +5 years, or any date). A holding shows how many units are locked and until when, how many are free, and each purchase with its date. Selling more than the free units shows a warning (you may lose the tax benefit), but you can still save the sale.
- Home screen: the holdings are grouped by type (stocks, ETFs, funds, gold…) or by broker — switch with Type | Broker at the top of the list. Each group shows its value, unrealised gain/loss and how many holdings it has, and can be folded away. By broker, a holding held at two brokers shows under each with that broker's part.
- Each investment now shows today's price per share (or per unit), next to your average cost; foreign stocks also in their own currency.
- Refresh prices now works for Thai stocks and gold: when Google Finance has no price (it has none for SET stocks or gold), it comes from Yahoo Finance. Anything still not found says why.

## 2026-11-24
- PIN lock: the app opens with a 6-digit PIN, and locks again after 5 minutes in the background (or with "Lock now" in Settings). The access token and the saved exchange rates are kept encrypted on the device. After 5 wrong PINs you wait before the next try; after 10 the app is reset on that device (your data in Google Sheets is untouched). Settings → Change PIN. After this update you are asked to set a PIN once.

## 2026-11-23
- Brokers: an opening cash amount, for cash that was already at the broker when you set it up here.
- Brokers: each broker's cash and total value, its currency, exchange rate and where its dividends are paid (the broker or a Money Tracker bank account). Add, edit and delete brokers.
- Broker cash uses the deposits and withdrawals from Money Tracker; a note shows when they couldn't be read (deposits as of a date) or aren't connected yet. The total at the top now includes broker cash once deposits are known.
- Each broker's value, other assets and every new dividend are sent to Money Tracker. A USD dividend also keeps its tax in USD.
- Taking something out of a broker with no account (e.g. withdrawing a gold bar) moves it from that broker to Other assets, with no cash. If it is held at more than one broker, a warning asks you to check where it is.
- Home screen: your investments and assets with total value, cost, unrealised and realised gains, dividends, and a "Refresh prices" button.
- Add, edit and delete holdings and their buys, sales and dividends. The broker is a plain name; foreign amounts are typed with their currency and rate.
- Portfolio: allocation and targets, returns compared with an index, dividends, and the trading journal (with MT5 import). The journal stays hidden until the backend has it.
- Settings: import investments and trades from an import file. Accounts in the file are ignored.

## 2026-11-22
- Opening the backend URL in a browser now says it is running, instead of "Script function not found: doGet".
- New app: Wealth Planner shell — connect to its Google Sheet, version shown in Settings. Holdings move here from Money Tracker next.
