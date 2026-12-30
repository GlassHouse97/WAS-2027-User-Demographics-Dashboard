"""Public preview tests. No Google access or real registrations."""

import json
import unittest
from contextlib import redirect_stderr
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from io import StringIO
from threading import Thread
from unittest.mock import patch

from dashboard import __main__, live
from dashboard.live import INTERVAL, SummaryCache, make_handler


class LiveTests(unittest.TestCase):
    @patch.dict("os.environ", WAS_TICKET_SHEET="")
    def test_local_commands_reject_legacy_organizer_flag(self):
        for command in (__main__, live):
            with (
                self.subTest(command=command.__name__),
                patch("sys.argv", [command.__name__, "--organizer"]),
                patch("dashboard.live.getpass", side_effect=AssertionError("Unexpected prompt")),
                redirect_stderr(StringIO()) as error,
            ):
                with self.assertRaises(SystemExit) as exit_info:
                    command.main()
                self.assertEqual(exit_info.exception.code, 2)
                self.assertIn("--organizer", error.getvalue())

    @patch("dashboard.live.fetch_summary")
    def test_preview_rejects_linked_data_on_first_load_and_refresh(self, read):
        linked = {"total": 1, "groups": [["CA", "Management", "0–2 years", 1]]}
        read.side_effect = [linked, {"total": 1}, linked]
        cache = SummaryCache("fixture")
        with self.assertRaisesRegex(ValueError, "linked"):
            cache.snapshot()
        read.assert_called_once_with("fixture")
        public = cache.snapshot()
        self.assertEqual(public["summary"], {"total": 1})
        self.assertEqual(cache.snapshot(manual=True), {**public, "stale": True})

    @patch("dashboard.live.fetch_summary")
    @patch("dashboard.live.monotonic")
    def test_cache_interval_manual_refresh_and_failure_recovery(self, clock, read):
        clock.return_value = 100
        read.side_effect = [{"total": 2}, ValueError("upstream"), {"total": 3}, {"total": 4}]
        cache = SummaryCache("fixture")
        initial = cache.snapshot()
        clock.return_value += INTERVAL - 1
        self.assertEqual(cache.snapshot(), initial)
        self.assertEqual(read.call_count, 1)
        clock.return_value += 1
        self.assertEqual(cache.snapshot(), {**initial, "stale": True})
        self.assertFalse(initial["stale"])
        self.assertEqual(cache.snapshot(manual=True)["summary"], {"total": 3})
        self.assertFalse(cache.snapshot()["stale"])
        self.assertEqual(cache.snapshot(manual=True)["summary"], {"total": 4})

    @patch("dashboard.live.fetch_summary", side_effect=ValueError("No access"))
    def test_first_read_cannot_fall_back_to_an_old_public_snapshot(self, read):
        with self.assertRaises(ValueError):
            SummaryCache("fixture").snapshot()

    @patch("dashboard.live.fetch_summary", return_value={"total": 123})
    def test_preview_serves_only_expected_local_routes(self, read):
        server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(SummaryCache("private-key")))
        self.addCleanup(server.server_close)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        self.addCleanup(server.shutdown)

        def request(path, headers=None):
            client = HTTPConnection(*server.server_address, timeout=3)
            try:
                client.request("GET", path, headers=headers or {})
                response = client.getresponse()
                body = response.read()
                self.assertNotIn(b"private-key", body)
                if response.status == 200:
                    self.assertEqual(response.getheader("Cache-Control"), "no-store")
                return response.status, body
            finally:
                client.close()

        self.assertIn(b"live.js", request("/")[1])
        self.assertEqual(request("/live.js")[0], 200)
        self.assertEqual(request("/live.css")[0], 200)
        self.assertIn(b'window.SNAPSHOT = {"total": 123}', request("/snapshot.js")[1])
        self.assertEqual(json.loads(request("/api/summary")[1])["summary"], {"total": 123})
        self.assertEqual(read.call_count, 1)
        self.assertEqual(request("/api/summary?refresh=1")[0], 200)
        self.assertEqual(read.call_count, 2)
        self.assertNotIn("groups", json.loads(request("/api/summary?organizer=1")[1])["summary"])
        self.assertEqual(request("/api/summary", {"Host": "unrelated.invalid"})[0], 403)
        self.assertEqual(request("/snapshot.js", {"Sec-Fetch-Site": "cross-site"})[0], 403)
        for path in (
            "/organizer/",
            "/organizer/api/summary",
            "/organizer/snapshot.js",
            "/../.env",
            "/public/snapshot.js",
            "/dashboard/sheets.py",
        ):
            self.assertEqual(request(path)[0], 404)
