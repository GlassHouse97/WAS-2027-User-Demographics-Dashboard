"""Read-only Sheets import tests. All rows are fictional and HTTP is mocked."""

import json
import unittest
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from dashboard.sheets import fetch_summary, parse_response, sheet_id
from dashboard.tickets import HEADERS

KEY = "fictional_dashboard_id-12345"
ROW = (98765, "Date(2026,11,31,23,59,59)", "Fictional Studio", "Research Director", "Canada", 0)


def response(*rows, labels=HEADERS, status="ok"):
    types = ("number", "datetime", "string", "string", "string", "number")
    table = {
        "cols": [
            {"id": col, "label": label, "type": kind}
            for col, label, kind in zip("ABEFGH", labels, types, strict=True)
        ],
        "rows": [{"c": [None if v is None else {"v": v} for v in row]} for row in rows],
    }
    payload = json.dumps({"status": status, "table": table})
    return f"/*O_o*/\ngoogle.visualization.Query.setResponse({payload});".encode()


def count_response(n=1, column="Customer Name"):
    table = {
        "cols": [{"id": "count-D", "label": "count " + column, "type": "number"}],
        "rows": [{"c": [{"v": n}]}],
    }
    return (
        "/*O_o*/\ngoogle.visualization.Query.setResponse("
        + json.dumps({"status": "ok", "table": table})
        + ");"
    ).encode()


class SheetTests(unittest.TestCase):
    def test_extract_id_only_from_an_expected_source(self):
        self.assertEqual(sheet_id(KEY), KEY)
        link = f"https://docs.google.com/spreadsheets/d/{KEY}/edit?usp=sharing"
        self.assertEqual(sheet_id(link), KEY)
        for bad in ("too-short", KEY + "/extra", link.replace("google.com", "google.com.invalid")):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                sheet_id(bad)

    @patch("http.client.HTTPSConnection")
    def test_get_only_and_name_filter_never_downloads_names(self, connect):
        conn = connect.return_value
        reply = conn.getresponse.return_value
        reply.status = 200
        reply.read.side_effect = [count_response(), response(ROW)]
        self.assertEqual(fetch_summary(KEY)["total"], 1)
        self.assertEqual(connect.call_args.args[0], "docs.google.com")
        self.assertEqual(conn.request.call_count, 2)
        for (args, kwargs), projection in zip(
            conn.request.call_args_list, ("count(D)", "A,B,E,F,G,H"), strict=True
        ):
            self.assertEqual(args[0], "GET")
            self.assertIsNone(kwargs.get("body"))
            self.assertFalse(
                {"authorization", "cookie"} & {k.lower() for k in kwargs.get("headers", {})}
            )
            target = urlsplit(args[1])
            self.assertEqual(target.path, f"/spreadsheets/d/{KEY}/gviz/tq")
            query = parse_qs(target.query)
            self.assertEqual(query["sheet"], ["Ticket Sales"])
            self.assertEqual(query["range"], ["A2:H"])
            self.assertEqual(query["headers"], ["1"])
            self.assertEqual(
                query["tq"],
                [rf"select {projection} where D is not null and D matches '(?sU).*\S.*'"],
            )
        conn.close.assert_called_once()

    @patch("http.client.HTTPSConnection")
    def test_name_header_and_independent_count_must_match(self, connect):
        reply = connect.return_value.getresponse.return_value
        reply.status = 200
        for count in [count_response(0), count_response(1, "Other"), count_response(2)]:
            reply.read.side_effect = [count, response(ROW)]
            with self.assertRaises(ValueError):
                fetch_summary(KEY)

    def test_organizer_has_same_totals_and_only_adds_aggregate_groups(self):
        private = parse_response(response(ROW), organizer=True)
        self.assertEqual(private.pop("groups"), [["CA", "Management", "0–2 years", 1]])
        self.assertEqual(private, parse_response(response(ROW)))

    @patch("http.client.HTTPSConnection")
    def test_does_not_follow_redirects_or_return_an_error_page(self, connect):
        conn = connect.return_value
        conn.getresponse.return_value.status = 302
        with self.assertRaises(ValueError):
            fetch_summary(KEY)
        connect.assert_called_once()
        conn.request.assert_called_once()
        conn.close.assert_called_once()

    def test_only_aggregate_values_cross_the_year_boundary(self):
        new_year = (10, "Date(2027,0,1,0,0,0)", None, None, None, None)
        result = parse_response(response(ROW, new_year))
        self.assertEqual(result["daily"], {"2026-12-31": 1, "2027-01-01": 1})
        self.assertEqual(result["organizations"], 1)
        self.assertEqual(result["median"], 0)
        self.assertEqual(result["experience"]["0–2 years"], 1)
        self.assertEqual(result["experience"]["Not reported"], 1)
        self.assertEqual(result["roles"], {"Management": 1, "Not reported": 1})
        self.assertNotIn("groups", result)
        for private in ("98765", "Fictional Studio", "Research Director", "23,59,59"):
            self.assertNotIn(private.lower(), json.dumps(result).lower())

    def test_invalid_or_partial_data_cannot_replace_the_summary(self):
        cases = {
            "html": b"<html>Sign in</html>",
            "error": response(ROW, status="error"),
            "wrong header": response(ROW, labels=(*HEADERS[:-1], "Unrelated column")),
            "no rows": response(),
            "refund": response(ROW, (-3, *ROW[1:])),
            "invalid date": response((10, "Date(2027,1,30,0,0,0)", *ROW[2:])),
        }
        for reason, raw in cases.items():
            with self.subTest(reason=reason), self.assertRaises(ValueError):
                parse_response(raw)
