"""Check the volunteers' fictional CSV against the exact data behind the demo."""

import csv
import io
import json
import unittest
from datetime import date
from unittest.mock import patch

from dashboard.demo import DEMO_CSV, demo_files
from dashboard.summary import PUBLIC, summarize
from dashboard.tickets import COUNTRIES, Ticket, band


class VolunteerDemoTests(unittest.TestCase):
    def test_fictional_files_are_current_and_do_not_need_a_workbook(self):
        with patch("dashboard.tickets.load_workbook", side_effect=AssertionError):
            summary, data = demo_files()
        self.assertEqual(DEMO_CSV.read_bytes(), data)
        script = (PUBLIC / "sample.js").read_text(encoding="utf-8")
        self.assertEqual(json.loads(script.removeprefix("window.SAMPLE = ").rstrip(";\n")), summary)

    def test_csv_recreates_every_sample_count_and_filter(self):
        summary, data = demo_files()
        rows = list(csv.DictReader(io.StringIO(data.decode("utf-8-sig"))))
        self.assertEqual(len(rows), 350)
        self.assertEqual(len({r["registration_id"] for r in rows}), len(rows))
        tickets = []
        for row in rows:
            self.assertRegex(row["registration_id"], r"^DEMO-\d{3}$")
            self.assertRegex(row["organization_id"], r"^sample-\d+$")
            self.assertFalse(any(v.startswith(("=", "+", "-", "@")) for v in row.values()))
            code = row["country_code"]
            self.assertEqual(COUNTRIES[code]["name"], row["country"])
            self.assertEqual(COUNTRIES[code]["region"], row["region"])
            years = int(row["years_in_analytics"])
            self.assertEqual(band(years), row["experience_band"])
            tickets.append(
                Ticket(
                    date.fromisoformat(row["registration_date"]),
                    code,
                    row["role_group"],
                    years,
                    row["organization_id"],
                )
            )
        self.assertEqual(summarize(tickets, linked=True), summary)
        self.assertEqual(summary["roles"]["Analytics & data"], 144)
        self.assertEqual(
            sum(
                r["region"] == "Asia"
                and r["role_group"] == "Analytics & data"
                and r["experience_band"] == "0–2 years"
                for r in rows
            ),
            5,
        )
