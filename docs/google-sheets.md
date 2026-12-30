# Read-only ticket connection

**Ticket Sales must always be treated as read-only.** Never change cells, formulas, formatting, sharing, scripts, triggers or the ticket integration. Use fictional fixtures for tests.

The [Cloudflare Worker](hosting.md) serves separate public breakdowns at `/` and combined country, role and experience filters at `/admin`. Only signed-in organizers can load the linked results. The password protects access through the dashboard. It cannot change who has access to the original spreadsheet. If someone has the sheet link, Google enforces the file's own sharing settings.

The [Worker reader](../src/sheets.js) and the [Python reader](../dashboard/sheets.py) send HTTPS GET requests to Google's [spreadsheet query endpoint](https://developers.google.com/chart/interactive/docs/spreadsheets). Both require a source already readable by link. They refuse redirects and send no Google login, cookies or API key. Never loosen a private file's sharing settings to connect it.

On the Ticket Sales tab, Google filters out missing and whitespace-only names in column D. The first query checks the Customer Name header and counts named rows. The second requests columns A, B and E through H for those rows. Names never appear in the results. The counts must match before the dashboard updates. Both readers discard the original fields after aggregation.

While a live page is open it checks for updates every 15 minutes. The circular arrow beside **Print summary** requests a fresh read. **Last synced** shows the last successful read, while the date in the header shows the latest qualifying sale. If a read fails, an open page keeps its previous figures with a warning. Each Worker instance can reuse its own recent summary. A new instance with a configured but unreachable sheet shows an error instead of switching to the older snapshot.

## Optional public preview with Python

From the repository root with [Python and the project dependencies](../README.md#refresh-from-a-new-ticket-export) installed, run `python -m dashboard.live`. Paste the spreadsheet link into the hidden terminal prompt. Open [the local dashboard](http://127.0.0.1:8727/) and leave the process running. Ctrl+C stops it. The source can also be supplied by a private process environment variable named `WAS_TICKET_SHEET`. Keep the link out of command arguments, screenshots, browser code and Git.

This local preview serves public summaries only. No refresh changes the published snapshot, the [Excel demo](../demo/README.md) or the source. Use the Worker for organizer access.

## Moving to a restricted source

For a future hosted deployment, organizers should agree on the source, who runs the job and which breakdowns can be shared. A separate restricted reporting spreadsheet could include only the [six reporting fields](../README.md#how-the-numbers-work) after the source has excluded rows lacking a customer name. Exclude customer names, payment descriptions, fees and unrelated tabs.

Give a dedicated account Viewer access only to that file. Use the [read-only Sheets scope](https://developers.google.com/workspace/sheets/api/scopes). It covers every spreadsheet the account can read. Choosing a range does not restrict access to other tabs. Keep credentials and source rows out of the browser, Git, logs, volunteer files and AI tools.

**The maintainer** runs Python privately. Use the [spreadsheet ID from the file URL](https://developers.google.com/workspace/sheets/api/guides/concepts) and [read the approved range](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get) including headers. Request unformatted values so amounts stay numeric. Convert [Sheets date serials](https://developers.google.com/workspace/sheets/api/reference/rest/v4/DateTimeRenderOption) to calendar dates. Validate the reporting headers and the name filter before sending the six fields to `parse_named_rows()`. The demo CSV already has grouped roles and lacks payments, so test this step separately with invented ticket rows.

## Review each release

- Run manually first. Compare the proposed summary with an Excel export from the same cutoff. Check totals, latest sale, missing values, refunds and cancellations. One sale may not mean one unique attendee.
- Build a private preview with `summarize(tickets, linked=False)`. Reject any output with linked `groups` or raw fields. Check whether small categories, daily changes or subtraction from totals could reveal a person. Combine categories or withhold the breakdown before release.
- If access fails, the sheet is empty, headers change unexpectedly or checks fail, keep the previous snapshot and alert the maintainer. For static hosting, publish only the reviewed public summary to `public/snapshot.js`. With live reads enabled, validated changes appear automatically without a separate review for each refresh.
