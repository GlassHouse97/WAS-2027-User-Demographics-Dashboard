"""Read the six approved columns of a link-readable Google Sheet, using GET only."""

import http.client
import json
import re
from datetime import date, datetime
from urllib.parse import urlencode

from .summary import summarize
from .tickets import HEADERS, NAME_HEADER, clean, parse_named_rows

_KEY = r"[a-zA-Z0-9_-]{20,120}"
_COLUMNS = ("A", "B", "E", "F", "G", "H")
# Filter at Google. Column D is never selected as a value. The count's label
# confirms that D is still Customer Name. (?sU) includes newlines and Unicode spaces.
_NAMED = r" where D is not null and D matches '(?sU).*\S.*'"
_COUNT = "select count(D)" + _NAMED
_REPORT = "select " + ",".join(_COLUMNS) + _NAMED
_LIMIT = 8 * 1024 * 1024
_WRAPPER = re.compile(
    r"\s*(?:/\*O_o\*/\s*)?google\.visualization\.Query\.setResponse\((\{.*\})\);\s*",
    re.DOTALL,
)


def sheet_id(value: str) -> str:
    """Extract only an ID. Never request an arbitrary URL, query string or editor route."""
    value = value.strip()
    if re.fullmatch(_KEY, value):
        return value
    match = re.fullmatch(
        rf"https://docs\.google\.com/spreadsheets/(?:u/\d+/)?d/({_KEY})(?:/edit|/)?(?:[?#].*)?",
        value,
    )
    if not match:
        raise ValueError("Expected a Google Sheets file link or spreadsheet ID.")
    return match[1]


def _day(value: object) -> date:
    # Google Visualization serializes dates with zero-based months. Never evaluate JS.
    if not isinstance(value, str) or not re.fullmatch(
        r"Date\(\d{4},\s*\d{1,2},\s*\d{1,2}(?:,\s*\d{1,2},\s*\d{1,2},\s*\d{1,2}(?:,\s*\d{1,3})?)?\)",
        value,
    ):
        raise ValueError("Invalid timestamp.")
    year, month, day, *clock = map(int, value[5:-1].split(","))
    if month > 11:
        raise ValueError("Invalid month.")
    return datetime(year, month + 1, day, *clock[:3]).date()


def _table(raw: bytes) -> dict:
    try:
        match = _WRAPPER.fullmatch(raw.decode("utf-8-sig"))
        if not match:
            raise ValueError
        result = json.loads(match[1])
        if result["status"] != "ok" or result.get("warnings"):
            raise ValueError
        return result["table"]
    except (ValueError, TypeError, AttributeError, KeyError, RecursionError):
        raise ValueError("Invalid Google Sheets response.") from None


def _named_count(raw: bytes) -> int:
    try:
        table = _table(raw)
        (column,) = table["cols"]
        if column["id"] != "count-D" or clean(column["label"]) != clean("count " + NAME_HEADER):
            raise ValueError
        (row,) = table["rows"]
        (cell,) = row["c"]
        n = cell["v"]
        if type(n) not in (int, float) or not n > 0 or int(n) != n:
            raise ValueError
        return int(n)
    except (ValueError, TypeError, KeyError, OverflowError):
        raise ValueError("Check the Customer Name column and named registration count.") from None


def parse_response(raw: bytes, *, organizer: bool = False) -> dict:
    """Summarize the projection of named rows. Linked groups require explicit opt-in."""
    try:
        table = _table(raw)
        columns = table["cols"]
        if tuple(c["id"] for c in columns) != _COLUMNS or [clean(c["label"]) for c in columns] != [
            clean(h) for h in HEADERS
        ]:
            raise ValueError
        if columns[0]["type"] != "number" or columns[1]["type"] not in ("date", "datetime"):
            raise ValueError

        def rows():
            for number, record in enumerate(table["rows"], 1):
                cells = record["c"]
                if len(cells) != len(HEADERS):
                    raise ValueError
                fields = [cell.get("v") if cell is not None else None for cell in cells]
                if any(isinstance(v, (dict, list)) for v in fields):
                    raise ValueError
                fields[1] = _day(fields[1])
                yield number, tuple(fields)

        summary = summarize(parse_named_rows(rows()), linked=organizer)
        if ("groups" in summary) != organizer:
            raise ValueError
        return summary
    except (
        ValueError,
        TypeError,
        AttributeError,
        KeyError,
        IndexError,
        RecursionError,
        OverflowError,
    ):
        # No Google response bodies, source data or input values in error messages.
        raise ValueError(
            "Cannot verify the ticket data. Check the headers, dates and payments."
        ) from None


def fetch_summary(key: str, *, organizer: bool = False) -> dict:
    """Read-only GETs for an independent count and the six reporting fields."""
    path = f"/spreadsheets/d/{sheet_id(key)}/gviz/tq?"
    connection = http.client.HTTPSConnection("docs.google.com", timeout=12)

    def read(query):
        params = urlencode(
            {
                "sheet": "Ticket Sales",
                "range": "A2:H",
                "headers": "1",
                "tq": query,
                "tqx": "out:json",
            }
        )
        connection.request("GET", path + params, headers={"Accept": "application/javascript"})
        response = connection.getresponse()
        if response.status != 200:
            raise ValueError("Google Sheets is unavailable or no longer allows this read.")
        raw = response.read(_LIMIT + 1)
        if len(raw) > _LIMIT:
            raise ValueError("Sheet response exceeds the preview size limit.")
        return raw

    try:
        count = _named_count(read(_COUNT))
        summary = parse_response(read(_REPORT), organizer=organizer)
        if summary["total"] != count:
            raise ValueError("Named registration count changed during refresh. Refresh again.")
        return summary
    except (OSError, http.client.HTTPException):
        raise ValueError("Could not reach Google Sheets.") from None
    finally:
        connection.close()
