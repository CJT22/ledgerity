# Changelog

All notable changes to Ledgerity are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [2.31.0] - 2026-12-28

### Added
- **A splash screen when Ledgerity starts.** The Ledgerity logo now builds itself block by block over about two seconds, then the name and tagline appear and stay for a moment so you can read them. Once your data has loaded, it fades away into the app. If Ledgerity opens in a background tab, the animation waits until you switch to that tab. If loading takes a little longer, the logo's small blocks gently pulse until it's ready. The splash plays once each time you start Ledgerity. It doesn't play again when you reload the page or move between pages. If your device is set to reduce motion, the logo appears without animating.

## [2.30.0] - 2026-12-28

### Changed
- **"Show archived" stays on while you use the app.** On **Expenses** and **Income**, ticking **Show archived** used to untick itself whenever you opened an item and came back, or went to another page. Each page now remembers your choice until you close Ledgerity's browser tab, even if you reload the page. The next time you start Ledgerity, archived items are hidden again.

## [2.29.1] - 2026-12-27

### Changed
- **New projection items start on today.** In **Add Projection Item**, the **Start Date** used to begin on the projection's first day, so you usually had to change it. It now starts on today. If today is outside the projection's dates, it starts on the projection's first or last day instead, so the new item always shows up in the projection.

## [2.29.0] - 2026-12-27

### Changed
- **Deleting a series or removing a checkpoint now asks first.** On a projection's page, choosing **Delete series** or **Remove checkpoint** from a row's **⋯** menu used to remove it straight away. You now see a confirmation first: the series one names the series, and the checkpoint one shows the date and balance you recorded. Choose **Cancel** to keep it.

## [2.28.4] - 2026-12-26

### Fixed
- **Long part names no longer push prices off the edge.** In **New Savings Goal** (and when editing a goal), choosing **Planned parts of an expense** with a long part name used to push its price past the edge of the window. Long names are now cut short with "…", and the price always shows. Hover over a name to see all of it. The same fix applies to:
  - the parts list on a savings goal's page;
  - **Parts to buy** in **Can I afford it?**.

## [2.28.3] - 2026-12-26

### Fixed
- **"Quick edit" stays on one line.** On an expense's **Parts & Line Items**, a planned part's row (the one with the **Can I afford it?** button) could squeeze **Quick edit** onto two lines. The actions there, and **Save** and **Cancel** while editing, now always stay on one line. **Log payment** in an installment schedule no longer wraps either.

## [2.28.2] - 2026-12-26

### Changed
- **The rest of the statuses lose their boxes too**, so they match the ones changed in 2.28.1: coloured text with an icon, always on one line.
  - **Expenses:** a planned part's **% saved** (or **Saved**) in the Status column, which used to wrap onto two lines, and **Save for it**.
  - **Savings:** a goal's **Target**, **Ongoing**, **Target reached** and how a finished goal ended, on the Savings page, a goal's page and an expense's **Saving for This** card.
  - **Income:** a source's standing, such as **In profit**, **Earning**, **Up 12%** or **₱X to break even**, now with an arrow or clock icon.
  - **Projections:** **Ended** and **Ends soon** on the Projections page, plus **Paid**, **Edited**, **Skipped**, **Missed** and **Excluded** on a projection's rows.
  - **Income and Savings activity lists:** **Missed**, **Skipped**, **Edited** and **Cut short: target reached**.
- Labels that only say what kind of item something is keep their small box. These include **Planned**, **Baseline**, **Scenario of…**, **Rolling**, **Expenses**, **Income**, **Automatic**, categories and the backup kind in Settings.

## [2.28.1] - 2026-12-26

### Changed
- **Statuses all look the same now.** **Paid late**, **Overdue** and **Due today** used to sit in a coloured box, while **Paid**, **Partial** and **Upcoming** were plain text. Now every status is coloured text with an icon, so rows in a schedule line up and stay the same height. Overdue is still red and Paid late and Due today are still amber, so they stand out as before.

## [2.28.0] - 2026-12-26

### Added
- **Late and early payments now show.** When an installment was paid after its due date, its row in the schedule says **Paid late · +1 day** (or however many days) in amber, instead of a plain **Paid**. Installments paid ahead of time say **Paid · 3 days early**. Hover over the status to see the date it was paid.
- **The Calendar shows this too**, for installments and recurring fees: a paid due reads, for example, **Paid 1 day late** (in amber) or **Paid 3 days early**.
- A due that was paid in more than one payment counts as paid on the day of the payment that finished it.

## [2.27.0] - 2026-12-23

### Changed
- **Cleaner page addresses.** Addresses no longer have `#/` in them: the Calendar is now at `localhost:5174/calendar` instead of `localhost:5174/#/calendar`, and the Dashboard is just `localhost:5174/`. Refreshing a page or opening a saved link still takes you straight to that page.

### Upgrading
- Bookmarks or open tabs from earlier versions that still have `#/` in the address will open the Dashboard. Open the page you want again and update the bookmark.

## [2.26.4] - 2026-12-23

### Fixed
- **Last month's lines in Review no longer appear before this month's.** With **Compare with last month** turned on, the dashed lines used to be there at once when the page opened, while the solid lines were still being drawn. Now the solid lines draw first, then the dashed ones fade in. When you turn the comparison on yourself, they fade in right away.

## [2.26.3] - 2026-12-22

### Fixed
- **Savings charts now animate.** When you open a savings goal, its **Balance Over Time** or **Progress to Target** chart now draws in, the same way the charts in Expenses, Income and Projections do. The **Today**, **Target date** and finish lines (such as **Goal reached** or **Closed**) fade in as the line reaches them.
- **"So far" and "expected" lines now draw as one line.** On charts where a solid line carries on as a dashed one from Today, the two parts used to draw at the same time: the dashed part started at Today while the solid part was still at the beginning. Now the whole chart draws from left to right in one sweep, and the dashed part picks up where the solid part ends. This fixes:
  - the savings goal chart (**Saved** and **Expected**);
  - the Income source chart (**Net** and **Net (expected)**, or **Put in** and **Put in (expected)** for investments, with the other lines keeping pace);
  - the Expense chart **Cumulative Paid & Future Dues** (**Paid** and **Projected**).

## [2.26.2] - 2026-12-21

### Fixed
- In **New Income Source**, the example under **Venture** now fits on one line like the other kinds. It reads "Business, gigs" instead of "Business, side hustle".

## [2.26.1] - 2026-12-20

### Fixed
- **Moving a payday now moves its cutoff too.** If you move a Job pay date on the Income page (for example, off a holiday to the next business day), the Dashboard used to keep counting down to the original day. The Income card then showed a different next pay date. Now these follow the day you moved it to:
  - the Dashboard's **Cutoff & Next Payday** card: days to payday, payday date and projected balance at cutoff end;
  - the current cutoff shown under the Dashboard title;
  - the cutoff periods in Projections and on the Dashboard chart;
  - the **Payday** marker on the Calendar, which now notes where the pay was moved from.

### Upgrading
- Nothing to do. Paydays you've already moved are picked up automatically. Only pay from **Job** sources moves a cutoff, the same pay that shows as a payday on projection charts. Your cutoff days in Settings aren't changed.

## [2.26.0] - 2026-12-20

### Added
- **More accent colors.** In the Expense, Income source and Savings goal windows, select **More** next to the colors to see 19 presets: red, orange, amber, yellow, lime, green, emerald, teal, cyan, sky, blue, indigo, violet, purple, fuchsia, pink, rose, slate and stone.
- **Make your own color.** The **More** panel has a **Custom** section. Drag in the color square and along the hue bar, or paste a hex code such as `#3B82F6`. You can also use the arrow keys on the square and the bar (hold Shift for bigger steps).
- **Recent colors come first.** Colors you've saved recently on this device show at the start of the row, so a custom color is one click away next time.
- **A warning when a color is hard to see.** If a color would almost disappear in light or dark mode (for example, near-black in dark mode), a note under the colors says so and shows your icon in both themes. You can still save it. All presets are readable in both themes.

### Changed
- All three windows now show the colors in the same order.
- Hovering over a color shows its name, such as **Teal**. A custom color shows its code, such as **Custom #3B82F6**. Screen readers read the same names.
- On a savings goal you bought, the check mark on the small badge turns dark when the goal's color is very light, such as yellow or lime, so you can still see it.

### Fixed
- Colors saved in short form, such as `#000` (for example, in an imported file), now show as that color instead of gray.
- The examples under the **Kind** buttons in **New Income Source**, such as "Salary, wages", are easier to read in light mode.

### Upgrading
- Nothing to do. Your saved colors aren't changed. Custom colors are saved the same way as the presets, so there are no database or export format changes.

## [2.25.1] - 2026-12-20

### Changed
- **"Business / venture" is now called "Venture".** It still covers businesses. It also covers anything else you run yourself, such as a shop, freelancing, content creation or a side hustle. The filter tab on the Income page now reads **Ventures**, and search results label these sources **Venture**.
- **Each Kind button in New Income Source shows a short example under its name:** Job (Salary, wages), Venture (Business, side hustle), Investment (Funds, stocks) and Other (Rent, gifts). You can tell where something goes before you pick one.
- The description for **Other** no longer lists freelancing. Freelancing fits better under **Venture**, where you can track its costs and see when it pays for itself.

### Upgrading
- Nothing to do. Only the names changed. Your existing businesses show up as ventures automatically, and they work the same way as before. There are no database or export format changes.

## [2.25.0] - 2026-12-19

### Added
- **Mark a part as already paid while you add it.** In **Add Part**, tick **Already paid** and pick the date you paid. You no longer need to add the part and then select **Pay**. Each kind of part works a little differently:
  - **Pay in full:** logs the full price as paid on that date.
  - **Flexible balance:** also asks how much you've paid so far. It starts at the full price, and you can lower it.
  - **Recurring fee:** tick **Already paid up to a date** and pick a date. Every date from the start up to that one is logged as paid, each on the day it was due, so none show as overdue. The window shows how many dates that is and their total before you save.
  - **Installment plan:** payments go to the plan, so the part window points you to the plan instead (see below).
- **Mark past installment dues as paid while you create a plan.** In **New installment plan**, tick **Already paid up to a date**. Every due up to that date, including the down payment, is logged as paid on its due date. The schedule preview marks those dues **Paid**, so you can check them before you save.
- **The same options appear when you edit a part or plan** that still has something unpaid. On a partly paid part, **Already paid** logs the rest.

### Changed
- The schedule preview in **Edit installment plan** now marks dues that are already paid.

### Fixed
- **A recurring fee paid from its expense page now stays paid if you change its weekend rule.** When a due date fell on a weekend, **Log payment** on the expense page saved the payment under the moved date (for example Monday the 17th instead of Saturday the 15th). If you later changed the fee's weekend rule, that date could show as unpaid again. It now saves the scheduled date, as paying from the Dashboard or Calendar already did. Payments you logged before are still matched to their dates.

### Upgrading
- Nothing to do. These options only add ordinary payments, the same as selecting **Pay** or **Log payment**. They appear in the Payments Log and can be edited or deleted there. There are no database or export format changes.

## [2.24.0] - 2026-12-19

### Added
- **Set actual balance can now add up money you keep in more than one place.** On a projection, select **Set actual balance**, then **Add another source** for each place your money is, such as cash, a bank account or an e-wallet. You can name each one if you like. Ledgerity shows the total below the list and saves that total as the checkpoint. To subtract something, such as a credit card balance, enter it as a negative amount. To remove a source, select the **×** next to it. If you only have one source, the window works as it did before.
- **A checkpoint's row shows where the money was.** If you entered more than one source, the row reads, for example, **Balance checkpoint (Cash + BPI + Credit card)**. If the sources have no names, it shows how many there were, such as **Balance checkpoint (3 sources)**. If only some have names, the rest are counted, as in **(Cash + BPI + 1 more)**. The row lists up to three names and counts the rest, as in **(Cash + BPI + GCash + 2 more)**, so the title stays short.

### Changed
- **A checkpoint's note now appears under its row, not in brackets after "Balance checkpoint".** This matches how notes appear on other rows, and it keeps the brackets for the sources. In a projection's CSV export, the note is now only in the **Note** column, not also in **Name**.

### Fixed
- **A checkpoint's note no longer appears twice.** It used to show in brackets in the row's title and again underneath it.
- **When two checkpoints are on the same day, the one you added last now sets the balance.** Before, their notes decided which one counted, sorted alphabetically.

### Upgrading
- The database updates itself on first start (schema version 11). Your existing checkpoints keep their amounts and notes. They have no sources, so their rows read just **Balance checkpoint**.
- JSON backups are now export version 10, and they save each checkpoint's sources. Older backups still import. If you import a backup from 2.24.0 into an older version, the checkpoints keep their totals but lose their sources.

## [2.23.0] - 2026-12-18

### Security
- **Importing a JSON file or restoring a backup no longer changes Phone access.** Phone access lets other devices on your network open Ledgerity without a password, so a file should never be able to turn it on. Before, importing a file saved with Phone access on (for example, one someone else sent you) quietly switched it on for the next time Ledgerity started. Now Phone access stays the way you set it on this computer, whatever the file or backup says.

### Fixed
- **Scenario Comparison no longer draws a projection outside its own dates.** A projection that ended early used to carry on as a flat line at its last balance, and one that started later was drawn at its starting balance before it began. Each line now starts and stops with its projection.
- **An expense's Cumulative Paid & Future Dues chart now includes everything still owed.** Its dashed line left out late payments, anything due today, and extra charges on installment plans, so it ended below what you owe. Now it rises to that amount today and finishes at what you've paid plus what's still left to pay. The totals in the cards above the chart were already correct.
- **Chart tooltips on an expense's page show exact amounts.** Cost Breakdown and Paid vs. Remaining rounded each amount to the nearest peso before showing it, so ₱3,771.43 showed as ₱3,771.00.
- **The Cost Breakdown ring no longer runs into its legend** when the legend wraps onto several lines. The ring now resizes to fit the space it has.

### Changed
- **Small grey text is easier to read in both Light and Dark mode.** Hints, empty-list messages, "· Archived" labels, table headings, the shortcut keys in search, and Review's comparison figures were too faint, especially on a white background. They now use a darker grey in Light mode and a lighter one in Dark mode.
- **Chart legends are easier to read.** Each legend entry used to be written in its series colour, which made some labels hard to read (for example, the pale grey "Remaining"). The colour now stays on the line or square next to the label, and the label itself is plain text.

### Upgrading
- Nothing to do. If you import a file or restore a backup and want Phone access on, switch it on in **Settings → Phone access** and restart Ledgerity, as before.

## [2.22.0] - 2026-12-18

### Added
- **Review's Month tab now lists what happened each day.** Under the chart, a new **Every day** list shows each day that had activity, newest first, with every payment, income and savings deposit on it and its amount. Days with nothing on them are skipped. When you pick Earned, Spent or Set aside in the Breakdown, the other items fade out, the same way the chart's lines do.

### Fixed
- **Income or savings deposits with an amount of 0 no longer show up as items** in the day-by-day chart's tooltip or in the new Every day list. A day with only zero amounts on it now counts as a day with nothing on it.

## [2.21.0] - 2026-12-17

### Changed
- **Review's day-by-day chart now starts without last month's lines.** It opens with just this month's Earned, Spent and Set aside, so it's easier to read at a glance. The cards above the chart still compare each total with last month.
- The button above the chart now reads **Compare with last month**. Hover over it to see which month that is.

### Upgrading
- If you never used the compare button, the chart now opens without last month's lines. Select **Compare with last month** to show them; Ledgerity remembers your choice on this device. If you had already turned comparison on or off, your choice is kept.

## [2.20.3] - 2026-12-17

### Changed
- **The day-by-day chart in Review now draws smooth lines,** like the other charts in Ledgerity, instead of jagged steps. This applies to last month's faint dashed lines too. The totals on each day and in the tooltip are unchanged.

## [2.20.2] - 2026-12-16

### Fixed
- **Dots and the Today line no longer show up before the line does on other charts.** They now fade in one by one as the line reaches them, and stay on it when it moves. This covers the balance chart on a projection's page, an income source's chart, and the month chart in Review.
- **On the Dashboard chart, the dots and the Today line now fade in smoothly** when the chart first loads, instead of popping in as the line passes them.

## [2.20.1] - 2026-12-16

### Changed
- The Dashboard chart's line takes about half as long to move when you switch periods.

### Fixed
- **The Dashboard chart's dots and Today line now stay with the balance line.** When you switched between **1M**, **3M** and **All**, they jumped to their new places while the line was still moving, so they floated away from it for a moment. Now they fade in on the line as it settles. When the chart first loads, they appear as the line is drawn past them.

## [2.20.0] - 2026-12-16

### Added
- **A day-by-day chart for a month in Review.** It shows Earned, Spent and Set aside as running totals through the month, so paydays and big payments show as steps. For the current month the lines stop at a **Today** marker. Hovering a day shows the totals so far and what happened that day, largest first. If a day has more than five items, the rest show as "+N more", so the tooltip stays small.
- **Compare with last month.** The month chart shows last month's running totals as faint dashed lines, and the tooltip shows its numbers next to this month's. Turn it on or off with **Compare with …** above the chart; Ledgerity remembers your choice on this device.
- **Where the money went.** The new Breakdown card starts with a bar showing what share of what you earned was spent, set aside and left over. If more went out than came in, it says by how much.
- Each row in the Breakdown card shows its **share of the list's total** (for example 62%).

### Changed
- **Review's three lists are now one Breakdown card next to the chart,** for both months and years, so the cards no longer end at different heights. **All** summarizes what you earned, spent and set aside in one row each. Select a row, or the **Earned**, **Spent** or **Set aside** tab, to see that list in full. A long list scrolls inside the card, with a slim scrollbar; the All view fits without scrolling. On narrower screens the card sits below the chart.
- While a list is open, the chart highlights its line or bars and fades the other two.
- In a year's review, the table of every month now has its own card below the chart.

### Fixed
- **Review's lists now add up to the totals above them.** Before, the lists left some things out, so their totals didn't match the Spent and Set aside totals. For example, Spent showed ₱5,200.00 while the expenses list showed ₱4,000.00.
  - **Spent** now also lists costs you logged on an income source. Money paid straight from savings is still noted on the expense, but isn't added to the list, just as it isn't counted in Spent.
  - **Set aside** now also lists money put into or taken out of an income source, such as an investment, next to your savings goals.
  - **Earned** lists only the income sources that earned something in the period.

## [2.19.1] - 2026-12-16

### Changed
- **Settings → Upcoming Horizon now shows the date it reaches.** A line under the box says which day repeating items, like a monthly subscription or your salary, are counted through (for example, Dec 16, 2027 at 12 months), updating as you type. It also notes that the date moves forward daily and that one-time expenses and anything you've already logged aren't affected. The Upcoming Horizon card at the top of Settings shows the same date.

## [2.19.0] - 2026-12-16

### Changed
- **Cutoff paydays now default to the 15th and 30th**, the common standard, instead of the 10th and 25th. This applies to new workspaces and to the demo data, whose salary is now paid on the 15th and 30th too. In February, the 30th falls on the last day of the month.
- **New semi-monthly schedules start on the 15th and 30th.** When you switch a repeat to "Semi-monthly", the days are now pre-filled as 15 and 30. You can still change them.

### Upgrading
- Nothing changes for existing data. Your saved cutoff days, schedules and backups stay exactly as they are. If you want the new paydays, set **Settings → Cutoff Days** to `15, 30`. Choosing **Explore with demo data** again uses the new days.

## [2.18.0] - 2026-12-15

### Added
- **Calendar.** A new page with everything that has a date, in one month: dues from Expenses (paid, due or overdue), paydays, pay and costs from the Income page, savings deposits, and your main projection's own items. Turn each kind on or off, tap a day to see its list, and log a payment straight from it. Above the grid are the totals of what's shown for the month: money in, money out, and how many dues are still to pay. On phones it becomes a day-by-day list that opens at today.
- **Review.** A new page showing what actually happened in a month or a year: what you **earned**, **spent** (expense payments and income-source costs), **set aside** (savings and investments, minus what you took back out) and what was **left over**. Each total is compared with the period before. For a month or year that isn't over yet, it's compared with the same days of the one before, so December 1–15 is set against November 1–15. Below that, it breaks down by expense, income source and savings goal. A year adds a chart and a table of every month; select a month to open it. Only what already happened counts, and payments made from savings aren't counted twice.
- **Search everything with Ctrl+K** (⌘K on a Mac), or the search button in the sidebar or phone header. It finds expenses, parts, installment plans, income sources and their schedules, savings goals and automatic deposits, projections and their items, plus pages and actions: log a payment, add an income entry or savings deposit, start an expense, switch theme, or download a backup. It forgives small typos and remembers your recent picks.
- **Undo after delete.** Deleting a payment, entry, value update, charge, projection item, checkpoint, advance payment, part, plan, schedule, expense, income source, savings goal or projection now shows **Undo** on the message that confirms it. Everything that went with it comes back exactly as it was: deleting an expense, for example, also brings back its parts, plans and payments, and re-links the savings goal that was saving for it. A delete can be undone for 10 minutes; after that, what was deleted is cleared from the database for good (it isn't kept in backups either). If something it depended on has changed since, Ledgerity says so and changes nothing.
- **Choose the projection the Dashboard follows.** Use **Set as main** on the Projections list or on a projection's page; the main one shows a star. Until you choose one, the Dashboard follows the first projection that isn't a scenario, as before, and it falls back to that again if the main one is deleted.
- **Rolling projections.** A projection can now **keep rolling**: instead of an end date, it always shows the next few months from today (4 by default), so it never runs out. Choose this when you create a projection or in **Edit projection**. Earlier cutoff periods are folded away behind **Show earlier periods**, so a rolling projection opens near today. If you haven't set your actual balance in over 30 days, it reminds you to.
- **Extend a projection that has ended.** When a projection has ended, or ends within two weeks, its page shows a banner with **Extend by 1, 3 or 6 months** and **Make it rolling**. The Dashboard shows the same banner when it's the main projection. The Projections list marks projections that have ended, end soon or are rolling.
- **Income and Savings on the Dashboard.** An **Income** card shows what's expected in the next 30 days, your next pay and what you've earned this month. A **Savings** card shows what your goals hold, this month's change, and the goal closest to its target. The Dashboard's calendar also marks income and savings dates, and links to the full Calendar.
- **+ New on the Dashboard**, in place of **View Expenses**: log a payment (pick from overdue dues and dues in the next 30 days), add an income entry, add a savings deposit, or start a new expense.

### Changed
- **The Dashboard chart is easier to read.** Choose **1M**, **3M** or **All** to see the next month, the next three months or the whole projection. Paydays, big outflows and the lowest point in view are marked, and hovering a day shows its closing balance and what happened that day.
- **The phone layout has five roomier tabs:** Home, Expenses, Projections, Calendar and **More**. More opens a sheet with Income, Savings, Review and Settings. Labels and icons are bigger, and the current tab is highlighted. Search is in the phone header.
- **The sidebar is grouped** (Dashboard, Calendar and Review; then Expenses, Income, Savings and Projections; then Settings) and has a search box at the top.
- **Deleting a single payment, entry, value update, charge, projection item or balance checkpoint no longer asks first**, since you can now undo it. Larger deletes (expenses, income sources, savings goals, projections, parts, plans, schedules and advance payments) still ask, and now say you can undo them.
- When the Upcoming Dues card has more than six dues, it links to the Calendar to see them all.
- **Can I afford it?** now starts on the projection the Dashboard follows.
- The demo data has a rolling main projection, an older projection that has ended, and a little more history (a bonus, extra sales and money moved back to cash), so the new pages have something to show.

### Upgrading
- **The database updates itself on first start** (schema version 10). It adds the rolling setting to projections and a small table for undo. Nothing existing changes: all your projections keep their fixed dates.
- **JSON backups are now export version 9**, which saves which projection the Dashboard follows and whether each projection is rolling. Backups from earlier versions still import: their projections keep fixed dates, and the Dashboard follows the first projection that isn't a scenario.
- Undo is cleared when you restore a backup, import a JSON backup, reset the demo or erase your data.

## [2.17.0] - 2026-12-15

### Fixed
- **Monthly add-on interest is now charged per month, whatever the due frequency.** A plan with twice-a-month, every-2-weeks or weekly dues was charged the monthly rate once per due instead of once per month. For example, 24 twice-a-month dues at 1% a month were charged 24% interest instead of 12%. The plan form now also says how many months the dues cover.
- **Projections no longer count a payment twice or miss one.** If a due was paid partly before a projection started and partly during it, the whole amount was taken from the balance again, even though the earlier part is already in your starting balance. And if you paid part of a due during the projection, that part never left the balance; only what was still owed did. Now the balance drops by exactly what you paid during the projection, plus what is still owed.
- **A part financed only in part shows everything that's left.** When an installment plan covers only some of a part's price (the rest paid in cash), the uncovered amount was missing from what's left to pay, and a cash payment toward it was wrongly taken off what the plan still owes.
- **Old unpaid recurring fees now show on the Dashboard.** The Overdue Dues list only looked back 60 days, so a recurring fee unpaid for longer was counted on the expense but missing from the Dashboard.
- **The Dashboard shows the current cutoff as readable dates** (e.g. "Dec 10 – Dec 24, 2026") instead of raw dates like 2026-12-10, and no longer shows "Projected at cutoff end: ₱0.00" when you have no projection.
- **Settings → Upcoming Horizon can be typed into normally.** Clearing the box to type a new number used to save 12 straight away. It's now saved when you leave the box or press Enter.
- **Switching the interest type in the plan form starts fresh.** A fixed interest amount such as ₱5,000 used to carry over as a 5,000% monthly rate.
- Cutoff days that land on the same date after a weekend move (for example the 30th and the 1st) no longer create an empty cutoff period.
- Uploading a picture that was used before and then removed could have it cleaned up before the form was saved. It's now kept like a new upload.
- Exporting a projection whose name has no letters or numbers (e.g. only emoji) now gives the file a proper name.
- **A page that can't load now says so.** If the server couldn't be reached, the Dashboard kept showing its loading placeholder forever. The Expenses, Income, Savings and Projections lists showed "No expenses yet" (or similar), which looked as if your data was gone. Detail pages said the item was "not found". Now each page says it couldn't load, says your data hasn't changed, and offers **Try again**. "Not found" is shown only when the item really doesn't exist.
- **Notes on projection rows show amounts in your currency** (e.g. "Partially paid: ₱300.00" instead of "Partially paid: 300.00"), and their dates follow your date format. So does the date range in the "Can I afford it?" message about picking a date within the projection.

### Changed
- **Deleting a plan charge or a balance checkpoint now asks first.** Deleting a charge also deletes the payments logged toward it, and that used to happen in one click.
- **Edits that would hide payments are refused, with an explanation.** You can't switch a part between one-time and recurring once payments are logged for it, or make a part on an installment plan recurring, and you can't shorten a plan below an installment that already has a payment. Before, those payments stopped counting anywhere without a word.
- **Safety backups before an import, demo reset or erase now also cover data that only has savings goals.** If savings goals were the only thing you had, no safety backup was made.
- Long names of expenses, income sources, savings goals and projections now wrap on their page header and in dialog titles instead of running off the screen on phones.

### Security
- Dates that don't exist, such as February 31, are now refused. They used to be accepted and silently turned into a date in the next month.
- A language/region (locale) setting the app can't use is now refused, and one already saved, or found in an imported backup, falls back to the default. Before, a bad value could stop pages from loading.
- Logging a payment "from savings" with a savings goal that doesn't exist now gets a clear error instead of a server error.

### Upgrading
- **Check installment plans with a monthly add-on rate and non-monthly dues.** Their interest, dues and totals are recalculated with the corrected formula and will be lower than before. Plans with monthly dues, a fixed interest amount or a known installment amount don't change. Payments you logged are not touched.
- Projections may show slightly different balances where a due was paid partly before the projection started or partly during it (see Fixed).
- No database or export format changes. Backups and JSON exports from earlier versions import as before.

## [2.16.0] - 2026-12-14

### Changed
- **Having nothing overdue now feels like good news.** When you have no overdue dues, the **Overdue Dues** card on the Dashboard shows a green check and **You're all caught up** instead of a red warning icon and an almost empty card. Below it is your next due: what it is, how much, and how many days away. Tap it to open the expense. If nothing is due in the next 30 days, it says so.
- If you haven't added any expenses yet, the card suggests adding one.

## [2.15.1] - 2026-12-13

### Changed
- **Chart legends now show each line as it's drawn.** A dashed line, such as an expected or planned amount, shows dashes in the legend, and a solid line, what actually happened, shows a solid stroke. Before, both used the same mark, so lines like **Net** and **Net (expected)** looked the same in the legend. Bars show a small filled square. This applies to every chart with a legend: Dashboard, projections, scenario comparison, expenses, the affordability check, income and savings.

## [2.15.0] - 2026-12-11

### Added
- **Change a scheduled income date from a projection.** Rows from an income source's schedule now have **Edit this date** in their ••• menu. Move a pay day (for example, when salary comes early before a holiday), change the amount for that date, or mark it as missed, without leaving the projection.
- **The same for automatic savings deposits.** Savings schedule rows in a projection have **Edit this date** too.
- These edits change the date on the Income or Savings page itself, so that page, the Dashboard and every projection that includes it stay in step. The form says which source or goal you're changing. Undo it with **Reset to schedule** in the same form, from the projection or from the Income or Savings page.

## [2.14.0] - 2026-12-11

### Added
- **Pick every Saturday (or any weekday) in one tap.** In the **Custom** dates calendar, tap a weekday name above the days, like **Sa**, to pick every Saturday in the month shown. If they're all picked already, tapping it again clears them. Days outside the allowed range are skipped, and a weekday whose days are all picked shows in green.

## [2.13.0] - 2026-12-11

### Added
- **Drag to pick several dates at once.** In the **Custom** option of **How often**, press on a day and drag to another: every day between them is picked, even across weeks. Start on a day that's already picked to clear a run of days instead. Tapping a single day still picks or clears just that day. On touch screens, dragging on the calendar picks days instead of scrolling the page.

## [2.12.0] - 2026-12-11

### Added
- **Pay the next installments early, not just the last ones.** When you plan an advance payment in a projection, choose **Pay the next ones early** to move the upcoming installments to your date. For example, pay 2/6 on Dec 11 instead of Dec 25: Dec 25 is left clear, and 3/6 onward keep their usual dates. **Finish sooner** works as before, paying the last installments so the plan ends earlier. You can use both on the same plan, and no installment is ever paid twice.
- Choosing **Pay in advance…** from an installment's menu now starts on **Pay the next ones early**. Opening it from **Add item** still starts on **Finish sooner**.

### Changed
- **Record as paid** on an advance payment now refuses a date on or after the installment's own due date. A payment made then isn't early, so record it as a regular payment on the Expenses page instead.

### Upgrading
- The database updates itself on first start (schema version 9). Your existing advance payments keep paying the last installments.
- JSON backups are now export version 8, and they save which kind each advance payment is. Older backups still import, and their advance payments pay the last installments.

## [2.11.0] - 2026-12-11

### Changed
- **Repeating items in a projection's cutoff view now read in date order.** Before, every repeat of an item in a cutoff (like daily commutes) was folded into one row placed at its first date, so items dated in between came after it and the last balance you could see wasn't where the period ended. Now only repeats that sit next to each other are folded together. A repeat with something else in between starts a new row, so a run of commutes can appear as two or three rows.
- **Folded rows now show a balance**: the balance after their last date, so the Balance column always leads into the next cutoff's start balance. The note about skipped or excluded dates ("2 of 3 count") moved next to the item's name.

## [2.10.3] - 2026-12-11

### Changed
- **Set Actual Balance no longer fills in a note for you.** The Note field starts empty, with "e.g. Actual total on hand" shown as a hint, so a checkpoint only gets a note when you write one.

## [2.10.2] - 2026-12-11

### Fixed
- **A projection's Lowest Point now uses each day's closing balance.** Before, it could pick a balance from partway through a day: for example, after a bill but before the balance checkpoint that set where that day really ended. Since items on the same day have no set order, a dip within a day isn't a real low. The Lowest Point on the projection page and the Dashboard now matches the balance chart, which already used closing balances.

## [2.10.1] - 2026-12-11

### Fixed
- **Editing a projection series now updates every date in it.** Before, saving **Edit This Date** (for example, only to move a date) also stored the series' amount and note for that date, so later changes to the series never reached it. Now a date keeps only what you actually changed there: a new day, a new amount, a note, or skipping it. Everything else follows the series.
- **Dates already caught by this follow the series again** the next time you change the series' amount or note, as long as they still showed the old value. Dates you gave a different amount on purpose keep it.
- **Income and savings schedule dates follow the schedule's weekend rule again** after you edit them, unless you moved them to another day. Saving a date also no longer copies the schedule's note onto it.

### Upgrading
- If a projection date still shows an old amount after you changed its series (like a series edited before this update), open **Edit This Date** and set the amount to match the series, or choose **Reset to series**. Setting the same amount as the series turns that date's amount back into the series amount.

## [2.10.0] - 2026-12-10

### Added
- **A new icon picker for expenses, income sources and savings goals.** Choose from four kinds of icon:
  - **Icons**: over 200 line icons drawn in the item's accent colour, grouped into Money & work, Home, Tech, Transport, Food & shopping, Health & care, Learning, Travel & fun, People & pets, Bills & utilities and Other.
  - **Emoji**: a searchable list of common emoji, plus a box where you can paste or type any other emoji. On Windows, press Win + . to open the emoji keyboard.
  - **Initials**: up to 3 letters or numbers, such as "LFS" for "Loan from Sam". The picker suggests some from the item's name.
  - **Upload**: use your own picture, such as a brand logo or a photo of the thing you're buying. Choose a file or drop it in, then pick **Fill square** (crop to fill) or **Show all** (fit the whole picture). Pictures are resized to a small square, so they take up very little space.
- **Search icons by meaning.** Typing "rent" finds the house and key, "loan" finds the handshake, and "school" finds the graduation cap. Press Escape to clear the search; pressing it again closes the form as usual.
- **Quick picks.** Each form shows a row of icons that suit it, starting with the ones you've saved recently on this device. Choose **More** to see everything.
- **A live preview** shows the icon in your chosen accent colour while you pick.

### Changed
- **New items start with a line icon** instead of an emoji, so they look the same on every computer and phone. When you change an income source's kind, its icon still follows the kind until you pick one yourself.
- **The demo data uses line icons.**
- **Lists that let you pick an expense, an income source or an installment plan now show each one's icon.** This covers "Cost of an income source", "Saving for an expense", "Link an expense" on an income source, and choosing a plan for an advance payment. They're new dropdowns: use the arrow keys, Enter and Escape, or type a letter to jump to a name.
- Icons next to names on the Dashboard, the calendar, Savings and the detail pages are drawn as small tiles in the item's colour.

### Upgrading
- Your database is upgraded automatically the first time you start this version. It adds a place to keep uploaded pictures and changes nothing else.
- **Your existing emoji icons stay as they are.** To switch one to a line icon, edit the item. **Reset demo data** in Settings shows the new demo icons; like before, it replaces all your data.
- **Backups now include uploaded pictures** (backup format version 7). Backups from older versions still import as before.
- Backups made with this version may not import into older versions of Ledgerity if any item uses a line icon, initials or a picture.

## [2.9.1] - 2026-12-04

### Fixed
- **The browser tab icon no longer looks pushed to the left.** It's now centred by how it looks, not just by its outline, and it's a little larger so it reads better at tab size.

## [2.9.0] - 2026-12-04

### Added
- **Ledgerity has a logo.** It's an L made of emerald blocks, with smaller blocks stepping up and ahead, for "your money, today and ahead". It shows next to the name in the sidebar, in the mobile header and on the welcome screen.
- **Browser tab icon.** The logo now appears on Ledgerity's browser tab and in bookmarks, instead of the browser's blank page icon.

## [2.8.1] - 2026-12-04

### Changed
- **All charts now draw smooth lines.** The Savings goal chart, the small chart on ongoing savings, the **Can I afford it?** chart and the "Put in" line on investment income used to draw sharp steps, while the rest of the app used smooth curves. They now all match. The lines never go above or below the real amounts, so peaks, low points and the amounts shown when you hover are unchanged.

## [2.8.0] - 2026-12-04

### Changed
- **A finished goal's chart no longer drops when you pay for what you saved for.** The chart now ends on the day the goal finished, at what it held then (the same amount as the banner), with a marker showing how it ended (**Goal reached**, **Bought early**, **Bought on installment** or **Closed**). The payment made that day, leftover money and anything moved later are still listed in History and shown in the totals.
- Finished goals no longer show the "Today" line or the "Expected" legend on their chart, since there's nothing left to forecast.

## [2.7.0] - 2026-12-04

### Changed
- **Savings goals you bought before saving in full now get credit for what you saved.** Goals marked **Bought early** or **Bought on installment** no longer look the same as closed goals:
  - In **Finished**, their cards are shown at full brightness with the goal's own colour, a check mark on the icon, how much you saved toward it, and a progress bar showing how far you got.
  - Their badge uses the goal's colour instead of grey.
  - The goal's page opens with a progress ring and "Saved (amount) toward it", then the share of the target and how the rest was paid.
  - Gold and the trophy are still only for goals saved in full, and closed goals are still shown more quietly.
- **Finished goals saved in full stand out more.** Their cards now have a gold edge, a warmer gold background and a full gold progress bar, so they rank clearly above goals bought before the finish.
- **Closed goals** now have a grey edge, so every finished card has an edge showing how the goal ended: gold for saved in full, the goal's colour for bought, grey for closed.
- **Finished** now lists goals saved in full first, then goals bought before the finish, then closed goals, newest first in each group.
- The **Goals Reached** total still counts only goals saved in full, and its note now also mentions how many were bought before the finish.

## [2.6.0] - 2026-12-03

### Added
- **New Savings page** (between Income and Projections) for setting money aside.
  - **Goals with a target:** save up to a custom amount, or to the price of planned parts on an expense. A goal that follows parts updates its target when you change their prices. You can add a target date.
  - **Ongoing savings** with no end amount, like an emergency fund.
  - **Automatic deposits:** set aside a fixed amount every payday, every month, or on any other schedule. Dates that have passed count automatically. **Edit this date** changes the amount or day of a single deposit, or skips it. On a goal with a target, automatic deposits stop once the target is reached; if you take money out later, they start again until it's back to the target.
  - **Add money** for one-off deposits. **Use savings** either moves money back to cash or records something you paid for straight from savings (a car repair from your emergency fund, for example).
  - **Goals with a target** show a progress ring, milestones at 25%, 50%, 75% and 100%, and when you'll reach the target at your current pace. If you set a target date, they also show whether you're on track and how much to save each month to make it. A chart shows what you've saved, a dashed forecast and the target line.
  - **Ongoing savings** show the balance, this month's change, your average per month, and how the balance has grown over time.
  - **Mark as bought** on a goal that saves for an expense's planned parts. Pay **in full**: savings pays what it can and the rest is logged as paid in cash. Or buy **on installment**: the New installment plan form opens with your savings as the down payment, which is logged as already paid.
  - **Finished goals** move to their own section. A goal saved in full gets a gold trophy and a celebration. One that was **bought early**, **bought on installment** or **closed** is filed more quietly, with how far it got. Leftover money can be moved back to cash, and any finished goal can be reopened.
  - Totals across goals: saved now, this month's change, how much is set aside automatically per month, and how many goals you've reached.
- **Expense page:**
  - A **Saving for This** card shows each goal saving for the expense.
  - For planned parts, the Status column now shows how much has been saved (instead of repeating "Planned"), or a **Save for it** shortcut.
  - **Start savings goal** creates a goal for the expense's planned parts that aren't being saved for yet.
- **Projections can include savings.** A new **Include savings from Savings page** switch takes money you set aside out of the balance and adds money moved back to cash. Spending straight from savings doesn't change the balance. These rows are tagged **Savings** and can be excluded one date at a time. New projections include savings by default.
- Payments made from savings (through **Mark as bought**) aren't subtracted from a projection again, because the money already left when it was saved.
- The demo data includes an emergency fund, a goal for the planned monitor, and a finished trip.

### Changed
- **"Can I afford it?"** no longer appears on its own with the total of every planned part filled in. Open it with the new **Can I afford it?** button above the parts table, or the scale icon on a planned part.
  - Tick the parts you're thinking of buying. Each has its own date and amount, and **Use this date for all** puts several on the same day.
  - A **chart** compares the projection as it is with the projection after these purchases, marks the purchase dates and the zero line, and highlights where the balance first goes negative.
  - Parts that a savings goal is saving for are paid from what that goal will hold on the purchase date, and only the rest comes out of your balance. You can switch this off. The verdict shows how much comes from savings and how much from your balance, plus how the end balance changes.
  - **Add to projection** and **Create scenario** add one row per purchase, for the part paid from your balance.
- The app's subtitle (in the sidebar and the browser tab) is now "Your money, today and ahead".
- On phones, the bottom navigation now fits six pages, with slightly smaller labels.

### Upgrading
- Your database is updated automatically (schema version 7). This adds tables for savings, marks which payments were made from savings, and adds the savings switch to projections. Existing data doesn't change.
- **Existing projections keep their balances.** Savings are off for them until you switch on **Include savings from Savings page**. If you have a projection item for money you set aside (e.g. "Savings"), remove it when you switch this on, or it's counted twice.
- JSON backups now use export version 6 and include your savings goals. Older backups still import: they have no savings, and their projections start with savings off.

## [2.5.0] - 2026-12-02

### Changed
- **Accent colors now show up.** The color you pick for an expense was saved but never shown anywhere, and an income source's color only appeared as a faint tint on the Income page. Now:
  - The expense's or income source's icon sits on a tile tinted with its color everywhere it appears: the Expenses and Income pages, the top of each expense and income page, the dashboard's Expense Progress and Overdue/Upcoming Dues lists, and an income source's Linked Expenses.
  - Expense cards, income cards and the dashboard's Expense Progress rows have a thin stripe in that color down the left edge, so you can tell them apart at a glance.
  - In the **New/Edit Expense** and **Income Source** forms, the selected icon previews the color as you choose it.
- Screen readers now announce the color choices by name (e.g. "Sky", "Emerald") instead of a color code, and say which one is selected.

## [2.4.0] - 2026-12-01

### Changed
- **Amount fields:** commas are now added automatically as you type (e.g. `1500` becomes `1,500`, `1234567.89` becomes `1,234,567.89`), so large amounts are easier to read and check. This applies to every money field in the app. The cursor stays where you're typing, and pressing Backspace right after a comma deletes the digit before it. Pasting amounts that already have commas still works.

## [2.3.2] - 2026-12-01

### Fixed
- **Projection page:** the per-source amounts under Start Balance were rounded to whole pesos. They now show the exact amount with centavos, so they add up to the total.

## [2.3.1] - 2026-11-30

### Fixed
- **Projection page:** on the Start Balance card, **Edit sources** and the start note ran together on one line ("Edit sourcesAdd start note"). They're now on separate lines.
- **Phone layout:** with five pages, the bottom navigation bar wrapped **Settings** onto a second row. All pages now fit on one row.
- **"Can I afford it?"** could show *Comfortable* for a purchase dated outside the projection's dates, because the purchase was silently left out. It now asks you to pick a date within the projection. Switching projections also moves the date into the new projection's range.
- **"Can I afford it?"** kept showing the previous verdict when a check failed. It now clears it and shows what went wrong.
- **Income page on phones:** names in the history list are no longer cut off after a few letters, and the rows use the space better.
- **Dashboard:** the cashflow chart now fills its card instead of leaving an empty gap below it.
- Clicking the label of an amount or date field now focuses the field, and screen readers announce the label.

### Changed
- **Investments:** money put in and taken out now shows in blue instead of red, since moving money into an investment isn't a loss. The card that only showed payouts is now called **Paid Out to You**.
- The app subtitle and page title now mention Income ("Expenses, Income & Projections").

### Security
- Tightened the check on which addresses the app answers to. It used to accept any `*.local` network name; now it only accepts this computer's own name, `localhost` and IP addresses. This closes a way for another device on your network to reach the app through a look-alike name (DNS rebinding).

## [2.3.0] - 2026-11-30

### Changed
- The theme choice is now just **Light** or **Dark**; **System** has been removed. Ledgerity starts in **Dark** until you pick otherwise, and remembers your choice. This browser also keeps a copy of it, so the page opens straight in your theme without a flash of the other one.

### Fixed
- The version number shown in the app could stay on an older number while the development server kept running. The server now restarts itself when the version changes, so the number shown is always current.

### Upgrading
- If you had **System** selected, Ledgerity switches to **Dark**. Pick **Light** in **Settings** or at the bottom of the sidebar if you prefer it.
- JSON backups that use the **System** theme still import, in dark mode.

## [2.2.0] - 2026-11-30

### Added
- **New Income page** (between Expenses and Projections), the counterpart to Expenses. It shows how much you've earned from each job, business and investment, what it cost you, and what's coming next.
  - Add an **income source** and choose its kind: **Job**, **Business / venture**, **Investment** or **Other**.
  - **Scheduled** amounts come in or go out on set dates, using the same "How often" choices as elsewhere. Examples: a semi-monthly salary on the 10th and 25th, a monthly software subscription, a quarterly tax payment, or a monthly top-up into a fund. Dates that have passed count automatically, so there's nothing to tick off.
  - **Edit this date** on any scheduled date changes the amount received (overtime, a smaller pay), moves it to another day (paid late or early), or marks it as missed. **Reset to schedule** undoes it.
  - **Log entry** records one-off amounts: a bonus, a sale, a setup cost or a tax payment. Costs can be filed as *Setup / capital*, *Running cost*, *Tax* or *Other*. An entry with a future date counts once that day comes.
  - **History** and **Upcoming** lists show every amount, with tags for scheduled, logged, missed and edited entries.
- **Businesses and ventures** show whether they've paid for themselves. Each one shows earned, costs (broken down by category), net, and a badge with **In profit** or how much is left **to break even**. A message says when it broke even or, from what's scheduled, roughly when it should. A chart compares earnings, costs and net over time, with expected amounts dashed.
- **Investments** track their growth.
  - Record **money put in** (one-off or as a regular top-up) and **money taken out**.
  - Use **Update value** whenever you check your bank, broker or app.
  - The page shows the current value (your last update plus anything put in or taken out since), the gain or loss, and the return in %. A chart compares the value with the money put in over time. Dividends or interest paid out to you can be logged as income.
- **Link an expense to an income source**, for example equipment bought on installment for a side business. What you've paid on it counts as that source's cost. Link it from the income source page, or with the new **Cost of an income source** option when creating or editing an expense.
- The Income page header shows totals across all sources: earned, costs, net, and income expected in the next 30 days with the next payday.
- **Projections can include the Income page.** A new **Include income from Income page** toggle on each projection adds scheduled pay, costs, investment top-ups and logged entries in the projection's date range. These rows are tagged **Income** and have **Exclude from projection** and **Open income source** in their **⋯** menu. Dates marked as missed on the Income page show as missed. Pay from a *Job* counts as a payday on the chart.
- Demo data includes a day job, a content-creation venture and an index fund. The demo projections now get their salary from the Income page.

### Changed
- Projection CSV exports show `Income` in the **Source** column for rows from the Income page.

### Upgrading
- Your database is updated automatically (schema version 6). This adds new tables, a link from expenses to income sources, and a setting on projections. Existing data doesn't change.
- **Existing projections keep their balances.** Income from the Income page is off for them until you switch on **Include income from Income page**. If a projection has its own Salary item, remove it when you switch this on, or your pay is counted twice. New projections include the Income page by default.
- Costs you've paid through linked expenses already come into projections as Expenses dues, so linking an expense never counts it twice.
- Archived income sources still show their history on the Income page but are left out of projections.
- The JSON export format is now version 5 and includes the Income page. Older exports still import, with no income sources and with income off on their projections. Exports from 2.2.0 import into older versions, but their income data is dropped.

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
