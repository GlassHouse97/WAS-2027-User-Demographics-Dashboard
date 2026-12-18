"""Generate the team CSV from the fictional audience, never from a ticket export."""

import csv
import io

from .summary import ROOT, sample_tickets, summarize
from .tickets import COUNTRIES, band

DEMO_CSV = ROOT / "demo" / "fictional-registrations.csv"


def demo_files() -> tuple[dict, bytes]:
    tickets = sample_tickets()
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(
        (
            "registration_id",
            "registration_date",
            "country",
            "country_code",
            "region",
            "role_group",
            "years_in_analytics",
            "experience_band",
            "organization_id",
        )
    )
    for number, ticket in enumerate(tickets, 1):
        place = COUNTRIES[ticket.country]
        writer.writerow(
            (
                f"DEMO-{number:03d}",
                ticket.day.isoformat(),
                place["name"],
                ticket.country,
                place["region"],
                ticket.role,
                ticket.years,
                band(ticket.years),
                ticket.organization,
            )
        )
    # Excel detects the UTF-8 marker and displays the dashes in experience bands.
    return summarize(tickets, linked=True), output.getvalue().encode("utf-8-sig")
