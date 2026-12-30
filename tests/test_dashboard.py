"""Regression tests using fictional rows only. No workbook or output files needed."""

import json
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

from dashboard.__main__ import build
from dashboard.summary import sample_tickets, summarize
from dashboard.tickets import (
    HEADERS,
    NAME_HEADER,
    UNKNOWN,
    band,
    country_code,
    parse_rows,
    read_tickets,
    years_of_experience,
)


class ImportTests(unittest.TestCase):
    def test_read_only_import_closes_on_error(self):
        with patch("dashboard.tickets.load_workbook") as load:
            book = load.return_value
            book.sheetnames = ["Event Costs"]
            with self.assertRaisesRegex(ValueError, "Ticket Sales"):
                read_tickets(Path("fake.xlsx"))
            load.assert_called_once_with(
                Path("fake.xlsx"), read_only=True, data_only=True, keep_links=False
            )
            book.__getitem__.assert_not_called()
            book.close.assert_called_once()

    def test_reordered_columns_blank_rows_and_trailing_missing_fields(self):
        rows = [
            ("Import status",),
            (),
            (
                "Country",
                " AMOUNT ",
                "Timestamp",
                "Customer  NAME ",
                "Title/Role",
                "Company",
                HEADERS[-1],
            ),
            (
                "U.S.A.",
                20,
                datetime(2026, 9, 2, 18),
                "A",
                "Analytics Manager",
                "West   Works",
                "0 yrs",
            ),
            ("", None),
            ("UK", 10, "2026-09-03", "B"),
        ]
        first, second = parse_rows(iter(rows))
        self.assertEqual(first.day, date(2026, 9, 2))
        self.assertEqual(
            (first.country, first.role, first.organization, first.years),
            ("US", "Management", "west works", 0),
        )
        self.assertEqual(
            (second.country, second.role, second.organization, second.years),
            ("GB", UNKNOWN, "", None),
        )

    def test_only_named_rows_reach_any_metric_and_names_are_not_deduplicated(self):
        header = HEADERS + (NAME_HEADER,)
        named = (15, "2026-10-10", "One", "Data analyst", "Canada", 0, "Example Person")
        automation = (20, "2026-11-17", "Two", "Manager", "US", 19)
        rows = [
            header,
            named,
            automation,
            *(automation + (name,) for name in (None, "", " \t\u00a0 ")),
            (None, "invalid", None, None, None, None, " "),
            named,
        ]
        tickets = parse_rows(rows)
        self.assertEqual(len(tickets), 2)
        self.assertNotIn("Example Person", repr(tickets))
        for linked in (False, True):
            self.assertEqual(
                summarize(tickets, linked=linked),
                summarize(parse_rows([header, named, named]), linked=linked),
            )
        for invalid in (
            [HEADERS, automation],
            [header, automation],
            [header + (NAME_HEADER,), named],
        ):
            with self.assertRaises(ValueError):
                parse_rows(invalid)

    def test_invalid_imports_fail_instead_of_counting_partial_data(self):
        header = (NAME_HEADER,) + HEADERS
        valid = ("Example", 20, "2026-10-10")
        for rows in (
            [header[:-1], valid],
            [header + ("Country",), valid],
            [header, ()],
            [()] * 20 + [header, valid],
        ):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                parse_rows(rows)
        bad_rows = [
            (v, "2026-10-10") for v in (False, True, -10, 0, None, "20", float("inf"), float("nan"))
        ]
        for bad in bad_rows + [(20, None), (20, "bad timestamp"), (20, "2026-02-30")]:
            with self.subTest(row=bad), self.assertRaisesRegex(ValueError, "row 3"):
                parse_rows([header, valid, ("Example", *bad)])

    def test_missing_country_and_experience(self):
        self.assertEqual(country_code("NA"), "NA")  # Namibia
        self.assertEqual(country_code("N/A"), "")
        for value in (None, "", "N/A", True, "invalid", -1, 101, "NaN", "Infinity"):
            with self.subTest(value=value):
                self.assertIsNone(years_of_experience(value))
        for value, expected in [
            (0, "0–2 years"),
            ("2.9 years", "0–2 years"),
            ("3 yr", "3–5 years"),
            (6, "6–9 years"),
            (9.9, "6–9 years"),
            (10, "10+ years"),
            (None, UNKNOWN),
        ]:
            with self.subTest(value=value):
                self.assertEqual(band(years_of_experience(value)), expected)


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.tickets = parse_rows(
            [
                HEADERS + ("Customer Name", "Description"),
                (
                    9876,
                    "2026-10-03T16:10:50",
                    "Fictional Org",
                    "Private Analyst",
                    "CA",
                    0,
                    "Secret",
                    "memo",
                ),
                (10, "2026-10-01", " FICTIONAL   org ", "Data Analyst", "Canada", 2, "B"),
                (10, "2026-10-01", "Self-employed", "Professor", "SG", 12, "C"),
                (10, "2026-10-02", "Example Co", "Student", "Singapore", 4, "D"),
                (10, "2026-10-02", None, "Unusual occupation", "Atlantis", None, "E"),
            ]
        )

    def test_public_totals_and_no_linked_or_raw_fields(self):
        result = summarize(self.tickets)
        self.assertEqual(
            set(result),
            {"total", "organizations", "median", "countries", "roles", "experience", "daily"},
        )
        self.assertEqual((result["total"], result["organizations"], result["median"]), (5, 2, 3))
        self.assertEqual(
            {k: v["count"] for k, v in result["countries"].items()}, {"CA": 2, "SG": 2, "ZZ": 1}
        )
        self.assertEqual(
            result["roles"], {"Analytics & data": 2, "Education & students": 2, "Other roles": 1}
        )
        self.assertEqual(
            result["experience"],
            {
                "0–2 years": 2,
                "3–5 years": 1,
                "6–9 years": 0,
                "10+ years": 1,
                UNKNOWN: 1,
            },
        )
        self.assertEqual(
            list(result["daily"].items()), [("2026-10-01", 2), ("2026-10-02", 2), ("2026-10-03", 1)]
        )
        for linked in (False, True):
            payload = json.dumps(summarize(self.tickets, linked=linked), allow_nan=False).lower()
            for private in (
                "secret",
                "memo",
                "9876",
                "fictional",
                "example co",
                "private analyst",
                "unusual occupation",
                "atlantis",
                "16:10",
            ):
                self.assertNotIn(private, payload)

    def test_organizer_groups_merge_same_combinations(self):
        result = summarize(self.tickets, linked=True)
        self.assertCountEqual(
            result.pop("groups"),
            [
                ["CA", "Analytics & data", "0–2 years", 2],
                ["SG", "Education & students", "10+ years", 1],
                ["SG", "Education & students", "3–5 years", 1],
                ["ZZ", "Other roles", UNKNOWN, 1],
            ],
        )
        self.assertEqual(result, summarize(self.tickets))

    def test_public_build_refuses_linked_output_before_writing(self):
        with (
            patch("dashboard.__main__.read_tickets", return_value=self.tickets),
            patch("dashboard.__main__.summarize", return_value={"groups": []}),
            patch("dashboard.__main__.write_data") as write,
        ):
            with self.assertRaisesRegex(ValueError, "linked"):
                build(Path("fake.xlsx"))
            write.assert_not_called()

    def test_missing_experience_and_excessive_date_span(self):
        tickets = parse_rows(
            [(NAME_HEADER, *HEADERS), ("A", 10, "2026-10-03"), ("B", 10, "2030-01-01")]
        )
        self.assertIsNone(summarize(tickets[:1])["median"])
        with self.assertRaisesRegex(ValueError, "two years"):
            summarize(tickets)

    def test_example_is_repeatable_and_reconciles(self):
        tickets = sample_tickets()
        self.assertEqual(tickets, sample_tickets())
        result = summarize(tickets, linked=True)
        self.assertEqual(result["total"], 350)
        self.assertNotIn("ZZ", result["countries"])
        self.assertEqual(
            sum(item["count"] for item in result["countries"].values()), result["total"]
        )
        self.assertEqual(sum(item[-1] for item in result["groups"]), result["total"])
        for key in ("roles", "experience", "daily"):
            self.assertEqual(sum(result[key].values()), result["total"])
