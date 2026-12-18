# Explore the WAS 2027 dashboard

**[View all 350 rows on GitHub](fictional-registrations.csv) · [Download the CSV](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/fictional-registrations.csv) · [Get the offline dashboard and data](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/WAS-2027-volunteer-demo.zip)**

These are the **fictional registrations** from our team demo. Use them to explore what the dashboard could do. They tell us nothing about who actually bought a ticket.

## What would you like to try?

| Start here | Try this |
| --- | --- |
| I have five minutes | Unzip the [demo kit](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/WAS-2027-volunteer-demo.zip), open **dashboard.html** in a browser and turn on **Linked filters**. Which question took the most clicks to answer? |
| I like spreadsheets | Open the [CSV](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/download/volunteer-demo-v1/fictional-registrations.csv) in Excel or import it into a blank Google Sheet. In a pivot table, put `region` in rows and `experience_band` in columns. Count `registration_id` in values. Compare the counts with the percentage of each row. |
| I want to design a chart | Pick an attendee or a sponsor. What would they like to know? Sketch one chart that answers their question. Any tool is fine. |
| I want to try Python | Open a terminal in the extracted folder and run `python explore.py` with Python 3. No extra packages are needed. Change `GROUP_BY` to `"role_group"` and run it again. |

**A question to start with**
Which region has the most people with 0–2 years in analytics? Is it also the region where they make up the largest share? Which measure would you show someone planning a beginner session?

**A quick check**
In the demo, choose **Asia**, **Analytics & data** and **0–2 years** together. You should see **5 of 350** above the map. Filter the same three columns in the CSV to check. The headline numbers and timeline always cover the full sample.

## Send the team one thing

Drop an idea, a screenshot or a sketch in our team chat. A useful starting point is **“I was trying to find ___. I noticed ___. I’d change ___ because ___.”** No GitHub account or code required. Please use only the fictional demo for examples.

AI is optional. For example, give it just the fictional CSV and ask **“Show me how to compare counts with percentages within each region in a pivot table. What should I check before comparing small regions?”** Check the result yourself and explain what you would change. Keep ticket exports, private sheets and credentials out of prompts and public posts.

## What each column means

| Column | Meaning |
| --- | --- |
| `registration_id` | Unique fictional registration. Count these to count rows. |
| `registration_date` | Simulated calendar date in YYYY-MM-DD format. |
| `country`, `country_code`, `region` | Country name, two-letter code and continent used by the map. |
| `role_group` | One fictional role category per registration. |
| `years_in_analytics`, `experience_band` | Years of experience and the corresponding dashboard range. Zero counts. |
| `organization_id` | Invented organization code. Count distinct IDs for the organization total. |

## Want to edit the dashboard?

1. [Download the full code](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/archive/refs/heads/main.zip) and extract it, or [fork the project](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/fork) and clone your fork. The full project includes aggregate ticket summaries. The demo kit above contains only fictional data.
2. Open `public/index.html` and turn on **Sample data**. Try changing a label in [index.html](../public/index.html), a style in [style.css](../public/style.css) or a chart in [app.js](../public/app.js). Save and refresh. The separate offline HTML in the kit is a fixed copy of the meeting demo.
3. Send a screenshot in chat. To propose code, use a branch in your fork and [open a pull request](https://docs.github.com/en/get-started/exploring-projects-on-github/contributing-to-a-project) against `main`. Include the question your change answers and how you checked it. All public posts and commits are visible to everyone.

For a bigger project, [test a Google Sheets refresh](../docs/google-sheets.md) with a copy of the fictional CSV. The [Python sample generator](../dashboard/summary.py) creates the data. Editing a local CSV or Google Sheet will not change the shared dashboard.
