# Ledgerity

**Track what big purchases really cost, what your income sources really earn, what you're saving up for, and project your balance from payday to payday. Runs on your own computer.**

Ledgerity answers four questions:

1. **What has this big expense really cost me, and am I keeping up with it?** Break a car, a PC or a console into parts and follow each one: installments (with interest, fees and late charges), recurring costs and one-off payments. See the true total, what you've paid so far, what's left, and which dues are coming up or overdue.
2. **What has each source of income earned me, and was it worth it?** Follow a job, a side business or an investment: what it has paid you, what it cost (setup, running costs, tax), whether a venture has paid for itself yet, and how an investment's value has grown.
3. **How much money will I have, and when?** Start from an amount you enter (one lump sum, or several sources such as bank + cash on hand that add up) and project it forward with recurring income and bills, cutoff by cutoff. Dues from your expenses and pay from your income sources are included automatically, and you can test "what if" scenarios before you buy.
4. **Am I saving enough, and when will I get there?** Save up for something on your wishlist or keep an ongoing fund such as an emergency fund. Set money aside by hand or automatically every payday, and see your progress and when you'll reach your target.

Ledgerity is not a bank-account or budgeting tracker. It doesn't hold your account balances; you tell it what you're starting with, and it works forward from there.

Everything is stored in a single SQLite file on your machine. There is no sign-up, no cloud, and no tracking.

![Dashboard](docs/screenshots/dashboard-light.png)

<table>
  <tr>
    <td><img src="docs/screenshots/expense-detail.png" alt="Expense detail with installment plan"></td>
    <td><img src="docs/screenshots/income-detail.png" alt="Income source detail: earnings vs. costs and break-even"></td>
  </tr>
  <tr>
    <td align="center"><sub>Expense breakdown: parts, interest, payments</sub></td>
    <td align="center"><sub>Income source: earnings vs. costs and when it breaks even</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><img src="docs/screenshots/projection-dark.png" alt="Funds projection (dark mode)" width="50%"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Funds projection by cutoff period (dark mode)</sub></td>
  </tr>
</table>

<p align="center"><img src="docs/screenshots/mobile-dashboard.png" alt="Phone layout" width="260"></p>

## Features

**Expenses**
- One page per big expense, broken into parts. Each part is **paid in full**, **installment**, **recurring** (insurance, subscriptions), **flexible** (pay any amount, any time) or **planned** (not bought yet).
- **Installment plans** can cover several parts (e.g. GPU + CPU on one card plan), with a down payment, interest (fixed amount, monthly add-on rate, or worked out from the monthly payment), processing fees and late charges. Dues can be monthly, twice a month, every 2 weeks or weekly.
- **Totals that include everything:** paid so far, remaining, true total and cost of financing, plus each part's share of the interest.
- A **due schedule** with overdue alerts, and a **payment log** where each payment is tied to a specific installment, charge or recurring occurrence, so you can check that every due was paid.
- Charts for cost per part, paid vs. remaining, and cumulative payments over time.
- **"Can I afford it?"** for planned parts: pick the parts and a date for each, and a chart compares your projected balance with and without them. Savings set aside for those parts pay what they can. Then add the purchases to that projection or to a new scenario.

**Savings**
- **Goals with a target** (a custom amount, or the price of planned parts of an expense, kept in sync) show a progress ring, milestones at 25/50/75/100%, when you'll reach the target at your current pace, and how much to save each month to make a target date.
- **Ongoing funds** (like an emergency fund) have no end amount: see the balance, this month's change, your average per month and how it has grown.
- **Automatic deposits** on a schedule (every payday, monthly…) count automatically as dates pass, and you can change or skip any single date. On target goals they stop once the target is reached.
- **Using savings:** take money back to cash, or record something paid straight from savings.
- **Mark as bought** for goals saving for an expense: pay in full (savings first, cash for the rest) or start an installment plan with your savings as the down payment. Goals saved in full are celebrated; ones bought early or closed are filed separately.

**Income**
- One page per **income source**: a **job**, a **business or venture**, an **investment**, or anything else that pays you.
- **Scheduled amounts** such as a semi-monthly salary, a monthly subscription for your venture, a quarterly tax payment or a regular top-up into a fund. Dates that have passed count automatically. You can change the amount or day of a single date, or mark it as missed (a late or smaller paycheck, for example).
- **Logged entries** for one-off amounts: bonuses, sales, setup costs, taxes. Costs are filed as setup / capital, running cost, tax or other.
- **Is it paying off?** Ventures show earned vs. costs, net profit, and either the date they broke even or roughly when they should, based on what's scheduled. A chart tracks earnings, costs and net over time.
- **Investments:** record money put in and taken out, and update the value whenever you check your bank, broker or app. See the current value, gain or loss, return in %, and a chart of value vs. money put in.
- **Link an expense to a source** (e.g. a camera bought on installment for content creation) and what you've paid on it counts as that source's cost.
- Totals across all sources: earned, costs, net, and income expected in the next 30 days.

**Funds projection**
- **Starting balance** from one lump sum or several named sources that add up to the total. You can edit it at any time.
- **Recurring income and bills:** once, daily, weekly (every N weeks), twice a month, monthly, yearly, or custom (pick exact dates on a calendar), with an optional end date or number of times. Weekend dates can stay as they are or move to the previous or next business day.
- View by **cutoff period** (the 10th and 25th by default), where repeats of the same item fold into one expandable row, or as a day-by-day **ledger** with each day's end balance. Filter by income or expenses, and see a chart marking paydays and big outflows.
- **Adjusting to reality:** change the amount or date of a single occurrence, skip it, or set your actual total balance on a date (a checkpoint) and everything after it re-projects from there.
- **Dues from Expenses show up automatically.** Overdue ones are carried to the start of the projection, and you can exclude any of them.
- **Pay installments in advance:** plan to pay one or more installments of a plan early, on one date or spread over several. An advance covers the plan's last installments, so your regular monthly dues carry on as usual and the plan simply ends sooner. When you've actually paid, **Record as paid** logs it on the Expenses page in one step, without counting it twice.
- **Income from the Income page shows up too:** scheduled pay, venture costs, investment top-ups and logged entries, so you don't have to enter your salary twice. Each projection has its own on/off switch, and you can exclude any single date.
- **Savings from the Savings page:** money set aside leaves your balance and money taken back to cash returns to it, with its own on/off switch per projection.
- **Scenarios:** duplicate a projection, change it, and compare up to three side by side.

**Dashboard**
- Balance today according to your main projection, days to the next payday, and the projected end balance.
- Overdue dues and dues in the next 30 days, each with a one-click "Log payment", plus a calendar and recent payments.

**App**
- Light/dark theme and a layout that works on phones.
- Automatic daily backups, one-click restore, JSON export/import and CSV export.
- Optional access from your phone over your home Wi-Fi.

## Getting started

### Requirements

- **[Node.js](https://nodejs.org) 22.13 or newer** (the LTS version is recommended). Ledgerity uses Node's built-in SQLite, so there's nothing else to install.
- Windows, macOS or Linux.

### Install and run

```bash
git clone https://github.com/CJT22/ledgerity.git
cd ledgerity
npm install
npm start
```

Then open **http://localhost:5174**. On first launch you can **start fresh** or **explore with demo data**.

On Windows you can instead double-click **`start-ledgerity.cmd`**. It installs dependencies the first time, starts the app, and opens your browser. To stop Ledgerity, close the terminal window (or press `Ctrl+C`).

### Use it on your phone (optional)

Phone access is **off by default**, because Ledgerity has no login and anyone on the same network could open it.

1. In **Settings → Phone access**, switch it on, then restart Ledgerity.
2. The terminal (and Settings) show an address like `http://192.168.1.20:5174`. Open it on a phone connected to the **same Wi-Fi**.
3. If it doesn't load on Windows, allow **Node.js** through Windows Defender Firewall for **private** networks.

Only turn this on for networks you trust (your home, not a café).

## Your data

| What | Where |
|---|---|
| Database | `data/ledgerity.sqlite` |
| Backups | `data/backups/` |

- **Automatic backups:** a backup is made once a day when the app starts, and the last 14 are kept. A **safety backup** is also taken before any restore, import, demo reset or erase, so those can be undone from **Settings → Backups**.
- **Downloading backups:** you can download any backup as a `.sqlite` file and keep it somewhere safe.
- **Moving to another computer:** copy the whole `data/` folder while Ledgerity is closed.
- **Updating Ledgerity:** `git pull`, then `npm install`, then `npm start`. Your data folder is never touched by updates, and database changes are applied automatically.
- **Privacy:** the `data/` folder is git-ignored, so your finances are never committed.

## Configuration

Set these environment variables before `npm start` if you need them:

| Variable | Default | Purpose |
|---|---|---|
| `LEDGERITY_PORT` | `5174` | Port the app listens on |
| `LEDGERITY_DATA_DIR` | `./data` | Where the database and backups are stored |

Everything else (currency, date format, cutoff days, weekend rule, theme, phone access) is in **Settings**.

## Development

```bash
npm run dev        # API (auto-restarts) + UI with hot reload at http://localhost:5173
npm run dev:lan    # same, but the dev UI is also reachable from other devices
npm run dev:mock   # UI only, with in-browser demo data (no server or database)
npm test           # engine, API, persistence and backup tests (Vitest)
npm run typecheck  # TypeScript, strict mode
npm run build      # production build of the UI into dist/
```

### Tech stack

TypeScript everywhere:
- **Frontend:** React 19, Vite, Tailwind CSS 4, Recharts, React Router.
- **Backend:** Node.js + Express, SQLite via the built-in `node:sqlite` module, and zod for input validation.
- **Tests:** Vitest.

### Project layout (MVC)

```
client/    View: React app
  src/api/        ApiClient interface: httpApi (real server) and mockApi (demo mode)
  src/features/   Dashboard, Expenses, Income, Projections, Settings
shared/    Code used by both the client and the server
  domain/         Pure calculation engine: money, recurrence, cutoffs, installments, income, projections
  queries.ts      Read models (dashboard, expense and income detail, comparisons, CSV)
  types/          Domain types
server/    Model + Controller
  src/db/         SQLite connection and schema migrations
  src/models/     Repositories (rows <-> domain types)
  src/services/   Business rules, backups, import/export
  src/controllers/, src/routes/, src/validation/   HTTP layer under /api/v1
tests/     Vitest suites
docs/      Screenshots
```

A request flows **route → controller** (validated with zod) **→ service → models** (SQL). Every read runs the same shared engine that powers demo mode, so the numbers always match.

### Security notes

Ledgerity is designed for a single person on a trusted machine:
- **No login.** Phone access is off by default, and the server only listens on `localhost` unless you turn it on.
- **Cross-site protection.** The server only answers requests addressed to this machine (to block DNS rebinding) and requires a custom header on every write, so other websites can't send requests to your data.
- **Browser hardening.** Standard security headers and a strict Content-Security-Policy are sent, and all assets (including fonts) are bundled locally.
- **Safe imports and exports.** Imported files are validated before anything is replaced, and CSV exports are protected against spreadsheet formula injection.

## License

[MIT](LICENSE) © 2026 CJT22
