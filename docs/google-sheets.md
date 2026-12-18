# Proposed Google Sheets connection

The dashboard currently reads a snapshot built from an Excel export. This is a plan for testing a read-only refresh. No Google account is connected to the dashboard.

The [Excel demo](../demo/README.md) runs independently. Any future integration can use a private test sheet of invented ticket rows before accessing real data.

## Before connecting real registrations

**Organizers** approve the source, who runs the job, what counts as a registration and which breakdowns can be shared. Keep the ticket integration unchanged. Prepare a separate restricted spreadsheet containing only the [six input fields](../README.md#how-the-numbers-work). Exclude customer names, payment descriptions, fees and unrelated tabs.

Give a dedicated account Viewer access only to that file. Use the [read-only Sheets scope](https://developers.google.com/workspace/sheets/api/scopes). It covers every spreadsheet the account can read. Choosing a range does not restrict access to other tabs. Keep credentials and source rows out of the browser, Git, logs, volunteer files and AI tools.

**The maintainer** runs Python privately. Use the [spreadsheet ID from the file URL](https://developers.google.com/workspace/sheets/api/guides/concepts) and [read the approved range](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get) including headers. Request unformatted values so amounts stay numeric. Convert [Sheets date serials](https://developers.google.com/workspace/sheets/api/reference/rest/v4/DateTimeRenderOption) to calendar dates before passing rows to `parse_rows()`. The demo CSV already has grouped roles and lacks payments, so test this step separately with invented ticket rows.

## Review each release

- Run manually first. Compare the proposed summary with an Excel export from the same cutoff. Check totals, latest sale, missing values, refunds and cancellations. One sale may not mean one unique attendee.
- Build a private preview with `summarize(tickets, linked=False)`. Reject any output with linked `groups` or raw fields. Check whether small categories, daily changes or subtraction from totals could reveal a person. Combine categories or withhold the breakdown before release.
- If access fails, the sheet is empty, headers change unexpectedly or checks fail, keep the previous snapshot and alert the maintainer. After organizer review, publish only the approved summary to `public/snapshot.js`. Keep `organizer/` private. Schedule refreshes only once the manual runs agree.
