"""Summarize tickets. Only approved categories and aggregate numbers cross this boundary."""

from collections import Counter
from datetime import date, timedelta
from pathlib import Path
from random import Random
from statistics import median

from .tickets import BANDS, COUNTRIES, ROLE_RULES, UNKNOWN, Ticket, band

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "public"


def summarize(tickets: list[Ticket], *, linked: bool = False) -> dict:
    countries = Counter(t.country for t in tickets)
    roles = Counter(t.role for t in tickets)
    experience = Counter(band(t.years) for t in tickets)
    years = [t.years for t in tickets if t.years is not None]
    daily = Counter(t.day.isoformat() for t in tickets)
    if (max(t.day for t in tickets) - min(t.day for t in tickets)).days > 730:
        raise ValueError("Sale dates span over two years. Check the event and timestamps.")
    places = {}
    for code, count in sorted(countries.items()):
        geo = COUNTRIES.get(code, {"name": "Unmapped", "region": "Unmapped"})
        places[code or "ZZ"] = {
            "name": geo["name"],
            "region": geo["region"],
            "count": count,
            "flag": (PUBLIC / "assets" / "flags" / f"{code.lower()}.svg").is_file(),
        }
    result = {
        "total": len(tickets),
        "organizations": len({t.organization for t in tickets if t.organization}),
        "median": median(years) if years else None,
        "countries": places,
        "roles": dict(sorted(roles.items(), key=lambda pair: (-pair[1], pair[0]))),
        "experience": {key: experience[key] for key in BANDS},
        "daily": dict(sorted(daily.items())),
    }
    if experience[UNKNOWN]:
        result["experience"][UNKNOWN] = experience[UNKNOWN]
    # This entire field must be absent on the public ticket snapshot.
    if linked:
        cells = Counter((t.country or "ZZ", t.role, band(t.years)) for t in tickets)
        result["groups"] = [list(key) + [count] for key, count in sorted(cells.items())]
    return result


def sample_tickets() -> list[Ticket]:
    """An independent fictional audience for a hands-on cross-filter demo."""
    rng = Random(2027)
    codes = [
        "US",
        "CA",
        "LK",
        "SG",
        "IN",
        "GB",
        "BR",
        "MX",
        "DE",
        "FR",
        "AU",
        "NG",
        "JP",
        "KE",
        "ID",
        "ZA",
        "IT",
        "PH",
        "PK",
        "ES",
        "NZ",
    ]
    weights = [70, 32, 6, 13, 35, 22, 13, 12, 16, 13, 18, 10, 7, 6, 12, 7, 6, 7, 10, 9, 6]
    roles = [label for label, _ in ROLE_RULES]
    demo = []
    for _ in range(350):
        role = rng.choices(roles, [22, 15, 38, 12, 13])[0]
        years = rng.choice(
            range(4) if role == roles[0] else range(2, 20) if role == roles[1] else range(13)
        )
        demo.append(
            Ticket(
                date(2026, 10, 1) + timedelta(days=rng.randrange(60)),
                rng.choices(codes, weights)[0],
                role,
                years,
                f"sample-{rng.randrange(160)}",
            )
        )
    return demo
