# Changelog

All notable changes to Ledgerity are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [2.1.0] - 2026-11-30

### Added
- **Pay installments in advance** in a projection. In **Add item**, choose **⏩ Pay in advance**, pick an installment plan from Expenses, then add one or more payment dates and how many installments you pay on each.
  - An advance payment covers the plan's **last** unpaid installments. Your regular monthly dues keep their usual dates, so the plan simply ends sooner. For example, a plan ending in April with one month paid in advance in January still has its February and March dues and ends in March.
  - The form shows which installments each date pays and when your regular payments will now end.
  - On the payment date, the installments show as one combined row tagged **In advance**, listing which installments it covers.
  - Installment rows from Expenses have a **Pay in advance…** shortcut in their **⋯** menu.
  - Advance payment rows have **Edit advance payment**, **Record as paid…**, **Open expense** and **Remove this date** in their **⋯** menu.
- **Record as paid…** logs the covered installments on the Expenses page in one step.
- Recording an advance payment in Expenses never counts it twice in a projection. An installment counts toward a planned advance payment when it was paid on the planned date. It also counts when it was paid ahead of schedule (before the previous installment was due) within about two weeks of the planned date. Paying your next regular due a few days early isn't mistaken for an advance payment.
- Advance payments only change the projection they're added to. Scenarios duplicated from that projection get a copy.
- Hovering a row's note shows the full text when it's cut off.

### Upgrading
- Your database is updated automatically (schema version 5). This only adds a table, so existing data doesn't change.
- The JSON export format is now version 4 and includes advance payments. Older exports still import, with no advance payments. Exports from 2.1.0 import into older versions, but their advance payments are dropped.
- Advance payments only show when the projection has **Include dues from Expenses** turned on. Deleting an installment plan also removes its advance payments.

## [2.0.0] - 2026-11-28

### Added
- **By cutoff:** when the same item appears more than once in a cutoff (a Daily commute, for example), it shows as one row with the date range, how many times it occurs and the total. Click the row to see and edit each date.
- **Ledger:** entries are grouped under one heading per day, which shows that day's end balance.
- Filter chips (**All · Income · Expenses**) above both views.
- Cutoffs that have already ended start collapsed, and the current one is marked **Now**.
- **Edit this date** has a **Reset to series** button that undoes changes to a single date.
- Rows show small tags for dates you edited, linked dues already paid on the Expenses page, and skipped or excluded entries.

### Changed
- Rows are more compact. The **Occurrence**, edit and delete buttons on every row are replaced by one **⋯** menu: *Edit this date*, *Edit series*, *Delete series* (and *Exclude* / *Open expense* for dues linked from Expenses).
- "Projected Balance Today" on the dashboard now counts every item dated up to today, instead of only items marked done.

### Removed
- The **Done** checkbox, the "actual amount" field and the "Unconfirmed" badges on projection items. A projection now assumes planned items happen. To match what really happened, use **Edit this date** (change the amount or date, or skip it) or **Set actual balance**.
- The dashboard's "Not yet confirmed" line.
- The **ActualAmount** column from projection CSV exports. Its **Status** column now shows `planned`, `edited`, `paid`, `skipped` or `excluded`.

### Fixed
- **By cutoff** now shows the last cutoff of a projection that ends in November or December. It used to be dropped (for example, Dec 25–31 in a December projection). The last cutoff ends on the projection's end date.

### Upgrading
- Your database is updated automatically (schema version 4). If you recorded an actual amount or date on an item, it becomes that date's amount or date, so balances don't change. Entries that were only ticked as done no longer change anything and are removed.
- The JSON export format is now version 3. Exports from older versions still import, with actual amounts and dates converted the same way. Exports from 2.0.0 can't be imported into older versions.
- If you have a script that reads projection CSVs, update it for the removed **ActualAmount** column.

## [1.2.0] - 2026-11-28

### Added
- Rename a projection or change its start and end dates with the pencil button next to its name. Items that fall outside a narrower range are only hidden. They come back if you widen the range again.

## [1.1.0] - 2026-11-28

### Added
- New **Custom** option under "How often" for projection items and recurring expense parts. Pick the exact days on a calendar, across as many months as you like. Days you picked in other months are kept while you browse. A short summary under the calendar shows how many dates you picked and which ones, grouped by month. Busy months show a count, and long lists fold behind "Show all". Click a month in the summary to jump to it.
- On projections, the Custom calendar only lets you pick days inside the projection's date range.

### Changed
- Removed "Every 2 weeks" from the "How often" choices. Use **Weekly** with "Repeat every 2 weeks" instead; it gives the same dates.
- Custom dates are used exactly as picked, so the Weekend Adjustment setting is hidden for them.

### Upgrading
- Items that already repeat every 2 weeks keep working with the same dates. They show up as Weekly, repeating every 2 weeks, the next time you edit them. Importing an older JSON export that uses "every 2 weeks" converts those items the same way.
- Installment plans still offer "Every 2 weeks" as a payment schedule. That setting is separate and hasn't changed.
- JSON exports that include Custom items can't be imported into versions older than 1.1.0.

## [1.0.0] - 2026-11-24

First public release.

### Expenses
- One page per expense, with parts that are paid in full, paid by installment, recurring, flexible (pay any amount), or planned (wishlist).
- Installment plans can cover several parts at once. Down payments, interest (fixed amount, monthly add-on rate, or derived from the monthly payment), fees and late charges all count toward the true total.
- Each part shows its share of interest, and the expense shows its cost of financing.
- Due schedules show overdue alerts. Payments can be logged per installment, charge or recurring occurrence.
- Paid so far, remaining, planned and true totals are shown with charts, and expenses can be archived.
- A "Can I afford it?" check tests a planned purchase against a projection.

### Funds projection
- Recurring income and bills (weekly, semi-monthly, monthly, yearly, …), with weekend paydays moved to the next business day.
- Grouped by cutoff period (default: the 10th and 25th) or shown as one continuous ledger.
- Plan vs. actual: mark items done, record the actual amount, and set balance checkpoints.
- Dues from Expenses appear automatically. Each can be excluded per projection, and overdue dues are carried into the projection.
- One pooled balance. A projection's starting balance is a list of named sources (one lump sum, or several such as bank and cash on hand) that add up to the total, editable from the projection page. Use your banking or budgeting app to track individual accounts.
- Balance checkpoints set the actual total balance.
- Scenarios: duplicate a projection, change it, and compare up to three side by side.

### App
- A dashboard with a "Projected Balance Today" card (from the baseline projection), next payday, upcoming and overdue dues, a calendar and recent payments.
- Data is stored locally in SQLite. A backup is made automatically each day, plus a safety backup before any restore, import, reset or erase.
- JSON export/import and CSV export.
- Light, dark and system themes, and a responsive layout for phones.
- Optional phone access over the local network (off by default).
- A first-run welcome screen to start fresh or explore demo data.

### Upgrading from pre-release builds
- Databases from builds that had accounts are migrated automatically (schema version 3). Per-account start balances become sources named after their account, and transfers are removed. JSON exports from those builds can't be imported; restore an SQLite backup instead.
