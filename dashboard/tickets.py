"""Read one ticket worksheet and convert free text to controlled categories."""

import json
import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime
from math import isfinite
from pathlib import Path

from openpyxl import load_workbook

COUNTRIES = json.loads(Path(__file__).with_name("countries.json").read_text("utf-8"))
UNKNOWN = "Not reported"
BANDS = ("0–2 years", "3–5 years", "6–9 years", "10+ years")
# Rules are applied in this order. A title counts in exactly one group.
ROLE_RULES = (
    (
        "Education & students",
        r"\b(student|professor|teacher|lecturer|instructor|faculty|graduate assistant)\b",
    ),
    ("Management", r"\b(manager|director|head|chief|vp|ceo|cto|president|founder|supervisor)\b"),
    (
        "Analytics & data",
        r"\b(analytics|analyst|data|bi|ai|scientist|statistician|ml|machine learning)\b",
    ),
    ("Engineering & IT", r"\b(engineer|developer|software|it|architect|programmer)\b"),
    (
        "Business & operations",
        r"\b(planner|operations?|inventory|business|finance|sales|marketing|supply chain|consultant|accountant)\b",
    ),
)
# Names are only used to decide which rows count. They never enter a Ticket.
NAME_HEADER = "Customer Name"
HEADERS = (
    "Amount",
    "Timestamp",
    "Company",
    "Title/Role",
    "Country",
    "Years of Experience in Analytics",
)
MISSING = {
    "",
    "none",
    "nil",
    "n/a",
    "n.a.",
    "na",
    "-",
    "--",
    "not applicable",
    "not provided",
    "unknown",
    "prefer not to say",
    "not reported",
}
NO_ORGANIZATION = MISSING | {
    "student",
    "unemployed",
    "retired",
    "self",
    "individual",
    "self employed",
    "self-employed",
    "independent",
    "freelance",
}


def clean(value: object) -> str:
    return " ".join(str(value).split()).casefold() if value is not None else ""


def country_key(value: object) -> str:
    value = unicodedata.normalize("NFKD", clean(value))
    return "".join(c for c in value if c.isalnum())


LOOKUP = {
    country_key(s): code
    for code, item in COUNTRIES.items()
    for s in [*item["aliases"], item["name"]]
    if s
}
LOOKUP.update({code.lower(): code for code in COUNTRIES})
LOOKUP.update(usa="US", uk="GB", england="GB", scotland="GB", wales="GB", northernireland="GB")


def country_code(value: object) -> str:
    # NA is the ISO code for Namibia.
    if clean(value) in MISSING - {"na"}:
        return ""
    return LOOKUP.get(country_key(value), "")


def role_group(value: object) -> str:
    title = clean(value)
    if title in MISSING:
        return UNKNOWN
    return next(
        (label for label, pattern in ROLE_RULES if re.search(pattern, title)), "Other roles"
    )


def years_of_experience(value: object) -> float | None:
    if clean(value) in MISSING or isinstance(value, bool):
        return None
    try:
        years = float(re.sub(r"\s*(years?|yrs?)$", "", clean(value)))
    except ValueError:
        return None
    return years if isfinite(years) and 0 <= years <= 100 else None


def band(years: float | None) -> str:
    if years is None:
        return UNKNOWN
    return BANDS[sum(years >= cutoff for cutoff in (3, 6, 10))]


@dataclass(frozen=True)
class Ticket:
    day: date
    country: str
    role: str
    years: float | None
    organization: str  # Only used in memory to count distinct company responses.


def parse_day(value: object) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        return datetime.fromisoformat(value.strip()).date()
    raise ValueError("Expected a date")


def parse_rows(rows: Iterable[tuple]) -> list[Ticket]:
    """Read an export, excluding automation rows before validating ticket fields."""
    iterator = enumerate(rows, 1)
    required = list(map(clean, (*HEADERS, NAME_HEADER)))
    for number, row in iterator:
        names = list(map(clean, row))
        if all(names.count(h) == 1 for h in required):
            *indexes, name_index = [names.index(h) for h in required]
            break
        if number == 20:
            raise ValueError("Expected a unique set of ticket headers in the first 20 rows.")
    else:
        raise ValueError("Missing ticket headers. See the required fields in README.md.")

    return parse_named_rows(
        (number, tuple(row[i] if i < len(row) else None for i in indexes))
        for number, row in iterator
        if name_index < len(row) and clean(row[name_index])
    )


def parse_named_rows(rows: Iterable[tuple[int, tuple]]) -> list[Ticket]:
    """Validate six reporting fields after the source has checked Customer Name."""
    tickets = []
    for number, fields in rows:
        amount, timestamp, company, title, country, years = fields
        if (
            isinstance(amount, bool)
            or not isinstance(amount, (int, float))
            or not isfinite(amount)
            or amount <= 0
        ):
            raise ValueError(
                f"Check row {number} for a missing amount, refund or free ticket before rebuilding."
            )
        try:
            day = parse_day(timestamp)
        except ValueError:
            raise ValueError(f"Missing or invalid timestamp on row {number}.") from None

        organization = clean(company)
        tickets.append(
            Ticket(
                day,
                country_code(country),
                role_group(title),
                years_of_experience(years),
                "" if organization in NO_ORGANIZATION else organization,
            )
        )
    if not tickets:
        raise ValueError("No named registrations found. Keeping the previous snapshot.")
    return tickets


def read_tickets(path: Path) -> list[Ticket]:
    book = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    try:
        if "Ticket Sales" not in book.sheetnames:
            raise ValueError("Missing the Ticket Sales worksheet.")
        sheet = book["Ticket Sales"]
        sheet.reset_dimensions()  # Google exports can omit or misstate the used range.
        return parse_rows(sheet.values)
    finally:
        book.close()
