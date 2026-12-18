"""Which regions have the most newcomers by count and by share? Python 3, no packages."""

import csv
from collections import Counter
from pathlib import Path

# Try grouping by "role_group" or "country", or change the experience range.
GROUP_BY = "region"
EXPERIENCE = "0–2 years"

totals = Counter()
matches = Counter()
source = Path(__file__).with_name("fictional-registrations.csv")
with source.open(encoding="utf-8-sig", newline="") as file:
    for row in csv.DictReader(file):
        group = row[GROUP_BY]
        totals[group] += 1
        if row["experience_band"] == EXPERIENCE:
            matches[group] += 1

print(f"Fictional registrations with {EXPERIENCE} in analytics")
print(f"{GROUP_BY:<30} {'Matches':>7} {'Total':>7} {'Share':>8}")
for group in sorted(totals, key=lambda g: (-matches[g], g)):
    count = matches[group]
    print(f"{group:<30} {count:>7} {totals[group]:>7} {count / totals[group]:>8.1%}")
