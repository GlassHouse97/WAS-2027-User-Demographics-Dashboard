# Who’s coming to Winter Analytics Summit 2027?

**Here from the volunteer meeting? [Start with the team demo](demo/README.md).** Explore the 350 fictional registrations we used together. You can [view the rows](demo/fictional-registrations.csv), [download the CSV](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/fictional-registrations.csv) or [get the offline demo kit](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/WAS-2027-volunteer-demo.zip) without a GitHub account. Ideas and screenshots are welcome in the team chat.

The full project below includes a separate summary of real ticket sales. Use the **fictional CSV** for experiments and AI tools. Keep ticket exports, organizer files and credentials private. This repository and its history are public.

Explore where registrants are based, what they do and how many years they’ve worked in analytics. The dashboard also shows daily and cumulative registrations. **Open `public/index.html` in a browser** for an offline demo. No installation or network connection is needed to view it.

![Winter Analytics Summit dashboard with the sample data switch off](docs/preview.png)

## Choose a view

| Audience | What to open | What it shows |
| --- | --- | --- |
| Attendees and sponsors | `public/index.html` | Separate ticket summaries by location, role group, experience and day. Choose a country on the map, switch to regions, or select a category to see its share. |
| Seminar or platform demo | Turn on **Sample data** | 350 fictional registrations with combined filters. Try **Asia**, **Analytics & data** and **0–2 years** together. Turn it off to return to the ticket snapshot. |
| Organizers only | Build `organizer/index.html` below | Combined filters on real data. This folder is excluded from Git and the hosting configuration. Keep it private, including on synced drives. |

In the two views with linked filters, the count above the map matches every selection. Each chart applies the other filters so alternative choices stay visible. For instance, choosing a role updates the map and experience bars while all available roles remain visible. The four figures at the top and the timeline always describe the full event.

**Print summary** opens the browser print dialog. For a sponsor handout, open the public version with **Sample data** off. Confirm the last sale date, clear selections and choose Save as PDF.

## Refresh from a new ticket export

The third-party integration updates the Google Sheet. This dashboard uses a snapshot. It never logs in to Google or changes that integration. Download a fresh Excel export and keep it **outside the project**. Only the organizer doing a refresh needs Python 3.11 or later.

Run these commands in PowerShell from the repository root. The first three set up an isolated Python environment.

```powershell
python -m venv .venv
$python = ".\.venv\Scripts\python.exe"
& $python -m pip install -r requirements.txt
$tickets = Join-Path $HOME "Downloads\Ticket Sales.xlsx"
& $python -m dashboard $tickets
& $python -m dashboard $tickets --organizer
& $python -m unittest discover -s tests
Start-Process .\public\index.html
```

The first dashboard command updates only `public/snapshot.js`. The second is optional and creates or refreshes a separate organizer copy. Rerun it after changing the UI. On macOS or Linux use `.venv/bin/python` and the appropriate export path. To regenerate just the fictional dashboard sample and its matching [team CSV](demo/fictional-registrations.csv), use `python -m dashboard --sample`. The versioned demo kit stays fixed to the meeting demo.

1. Review the counts of missing values and unclassified titles printed by Python. Confirm the sheet contains only sales for this event. Reconcile the total and latest sale with the source.
2. Review `git diff -- public/snapshot.js`. Ensure the public file contains only overall numbers and separate breakdowns. Consider whether single-country or small category counts are appropriate for the intended audience.
3. Review all staged files. Commit just the approved snapshot for a data refresh. If the site is connected to a production branch, pushing that branch may publish immediately.

For ongoing automation, run the same importer on an authorized private machine or job after receiving a new export. Give the job read-only access to the specific source file. Keep the shared drive, credentials and unprocessed export outside the web host. Review the summary before publishing.

## How the numbers work

The [Python reader](dashboard/tickets.py) opens only the **Ticket Sales** tab for analysis. It looks for six headers in the first 20 rows, allowing import banners and reordered columns.

| Source field | Rule |
| --- | --- |
| Amount | Each populated row must have a positive numeric payment. Free tickets, refunds and invalid amounts stop the refresh for review. Check the extract for cancellations or non-ticket charges separately. |
| Timestamp | Use the recorded calendar day with no time-zone conversion. The date on the dashboard is the most recent sale. Days without sales inside the range count as zero. |
| Country | Match standard names, aliases and ISO codes. Group by continent. Unmatched entries stay in totals as Unmapped and do not increase the country count. |
| Title/Role | Apply the first matching keyword rule. Education comes first, then management, analytics, engineering and business operations. A manager with analytics in their title falls under Management. The groups are estimates. |
| Company | Count distinct responses after normalizing whitespace and case and excluding common placeholders such as “none.” Spelling variants can still count separately. |
| Years of Experience in Analytics | Include zero. Use numeric responses for the median. Cutoffs are 3, 6 and 10 years. Missing or invalid responses stay separate. |

One sale is a proxy for one registration. The source has no reliable attendee ID, quantity or check-in field to verify unique attendance. No deduplication by customer name is attempted. Rounded percentages may not sum to 100%.

The [summary builder](dashboard/summary.py) creates separate totals for the shared page. It omits names, company names, raw titles, amounts, Stripe fees, descriptions, exact times and linked combinations. Small counts are still visible. The organizer copy adds counts by country, role group and experience range, which can single people out. A named directory would need a separate opt-in.

## Hosting and further ideas

Deploy **only `public/`**. Python handles the workbook and statistics. The static HTML, CSS, SVG and JavaScript handle browser interaction, including offline use and hosting under a subdirectory. No Python server or database is needed on the host.

- [Cloudflare Workers and other static hosts](docs/hosting.md)
- [Test a read-only Google Sheets refresh with the team](docs/google-sheets.md)
- [A short voluntary survey and two future charts](docs/survey.md)
- [A Python exercise using fictional registrations](docs/seminar.md)
- [Map sources and rebuild instructions](docs/map.md)

Map data comes from [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/). Bundled [flag-icons 7.8.0](https://github.com/lipis/flag-icons) graphics use the [MIT license](public/assets/flags/LICENSE). Countries without a bundled flag display their ISO code. The local [Nunito](public/assets/fonts/OFL-Nunito.txt) and [Open Sans](public/assets/fonts/OFL-Open-Sans.txt) fonts use the SIL Open Font License.
