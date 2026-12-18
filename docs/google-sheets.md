# A first Google Sheets test for the team

The dashboard currently reads a snapshot built from an Excel export. This is a plan for testing a read-only refresh. No Google account is connected to the dashboard.

## Try this with the fictional registrations

1. **One volunteer** imports the [fictional CSV](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/fictional-registrations.csv) into a new, blank Google spreadsheet. Make a pivot table with `role_group` as rows and a count of `registration_id` as values. Expect **350** registrations overall and **144** in **Analytics & data**.
2. **A second volunteer** checks the demo with linked filters enabled. Select **Asia**, **Analytics & data** and **0–2 years**. The selection above the map should show **5**. Apply the same filters to the spreadsheet and compare.
3. **A volunteer who wants to code** can build a Python reader for that test sheet. Map each row to a [Ticket](../dashboard/tickets.py) using the registration date, country code, existing role group, numeric years and fictional organization ID. Compare [summarize(tickets)](../dashboard/summary.py) with `summarize(sample_tickets())`. They should match exactly.

In a copy of the test sheet, clear one experience value. The total should stay at 350 and one registration should appear under **Not reported**. Share the steps and any mismatch with the team. These checks test the dashboard, and the fictional numbers tell us nothing about actual attendees.

## Before connecting real registrations

**Organizers** approve the source, who runs the job, what counts as a registration and which breakdowns can be shared. Keep the ticket integration unchanged. Prepare a separate restricted spreadsheet containing only the [six input fields](../README.md#how-the-numbers-work). Exclude customer names, payment descriptions, fees and unrelated tabs.

Give a dedicated account Viewer access only to that file. Use the [read-only Sheets scope](https://developers.google.com/workspace/sheets/api/scopes). It covers every spreadsheet the account can read. Choosing a range does not restrict access to other tabs. Keep credentials and source rows out of the browser, Git, logs, volunteer files and AI tools.

**The maintainer** runs Python privately. Use the [spreadsheet ID from the file URL](https://developers.google.com/workspace/sheets/api/guides/concepts) and [read the approved range](https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/get) including headers. Request unformatted values so amounts stay numeric. Convert [Sheets date serials](https://developers.google.com/workspace/sheets/api/reference/rest/v4/DateTimeRenderOption) to calendar dates before passing rows to `parse_rows()`. The demo CSV already has grouped roles and lacks payments, so test this step separately with invented ticket rows.

## Review each release

- Run manually first. Compare the proposed summary with an Excel export from the same cutoff. Check totals, latest sale, missing values, refunds and cancellations. One sale may not mean one unique attendee.
- Build a private preview with `summarize(tickets, linked=False)`. Reject any output with linked `groups` or raw fields. Check whether small categories, daily changes or subtraction from totals could reveal a person. Combine categories or withhold the breakdown before release.
- If access fails, the sheet is empty, headers change unexpectedly or checks fail, keep the previous snapshot and alert the maintainer. After organizer review, publish only the approved summary to `public/snapshot.js`. Keep `organizer/` private. Schedule refreshes only once the manual runs agree.
