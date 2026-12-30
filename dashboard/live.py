"""Local, read-only preview of the public dashboard. Run with python -m dashboard.live."""

import argparse
import json
import os
import sys
from datetime import UTC, datetime
from getpass import getpass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from .sheets import fetch_summary, sheet_id
from .summary import PUBLIC

INTERVAL = 15 * 60
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml",
    ".woff2": "font/woff2",
}


class SummaryCache:
    """Share one successful aggregate per process. Keep the last success on errors."""

    def __init__(self, key):
        self.key = key
        self.lock = Lock()
        self.next_check = 0
        self.last = None

    def snapshot(self, manual=False):
        with self.lock:
            if not manual and monotonic() < self.next_check:
                return self.last
            try:
                summary = fetch_summary(self.key)
                if "groups" in summary:
                    raise ValueError("Refusing to serve linked groups.")
            except ValueError:
                if self.last is None:
                    raise
                self.last = {**self.last, "stale": True}
                self.next_check = monotonic() + 60
            else:
                self.last = {
                    "summary": summary,
                    "syncedAt": datetime.now(UTC).isoformat(timespec="seconds"),
                    "stale": False,
                }
                self.next_check = monotonic() + INTERVAL
            return self.last


def static_files():
    """Explicit file list. Never serve the repo, local files or the older snapshot."""
    names = ("style.css", "map.js", "app.js", "sample.js", "live.js", "live.css")
    files = {"/" + name: PUBLIC / name for name in names}
    for item in (PUBLIC / "assets").rglob("*"):
        if item.is_file() and item.suffix in TYPES:
            files["/" + item.relative_to(PUBLIC).as_posix()] = item
    assets = {path: (TYPES[file.suffix], file.read_bytes()) for path, file in files.items()}
    html = (
        (PUBLIC / "index.html")
        .read_text("utf-8")
        .replace(
            "</head>",
            '<link rel="stylesheet" href="live.css" />\n    <script src="live.js" defer></script>\n  </head>',
        )
    )
    assets["/"] = assets["/index.html"] = (TYPES[".html"], html.encode("utf-8"))
    return assets


def make_handler(cache):
    assets = static_files()

    class PreviewHandler(BaseHTTPRequestHandler):
        def log_message(self, format, *args):
            # Never record request targets, headers, external URLs or user data.
            pass

        def send(self, mime, body):
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'self'; style-src 'self' 'unsafe-inline'; "
                "object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
            )
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            port = self.server.server_port
            if self.headers.get("Host") not in (f"127.0.0.1:{port}", f"localhost:{port}"):
                return self.send_error(403)
            if self.headers.get("Sec-Fetch-Site") == "cross-site":
                return self.send_error(403)
            request = urlsplit(self.path)
            if request.path in assets:
                return self.send(*assets[request.path])
            if request.path not in ("/api/summary", "/snapshot.js"):
                return self.send_error(404)
            try:
                result = cache.snapshot(manual=self.path == "/api/summary?refresh=1")
            except ValueError:
                return self.send_error(503)
            if request.path == "/api/summary":
                return self.send("application/json", json.dumps(result, allow_nan=False).encode())
            payload = json.dumps(result["summary"], allow_nan=False).replace("<", "\\u003c")
            sync = json.dumps({k: result[k] for k in ("syncedAt", "stale")})
            self.send(
                TYPES[".js"], f"window.SNAPSHOT = {payload};\nwindow.SYNC = {sync};\n".encode()
            )

    return PreviewHandler


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--port", type=int, default=8727, help="Default 8727")
    args = cli.parse_args()
    try:
        source = os.environ.pop("WAS_TICKET_SHEET", "") or getpass("Google Sheets link (hidden): ")
        cache = SummaryCache(sheet_id(source))
        del source
        with ThreadingHTTPServer(("127.0.0.1", args.port), make_handler(cache)) as server:
            cache.snapshot()
            print(f"Read-only preview at http://127.0.0.1:{server.server_port}/", flush=True)
            server.serve_forever()
    except (ValueError, OSError) as exc:
        sys.exit(f"Preview unavailable. {exc}")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
