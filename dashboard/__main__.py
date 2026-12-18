"""Run with python -m dashboard --help."""

import argparse
import json
import shutil
from pathlib import Path
from tempfile import NamedTemporaryFile
from zipfile import BadZipFile

from openpyxl.utils.exceptions import InvalidFileException

from .demo import DEMO_CSV, demo_files
from .summary import PUBLIC, ROOT, summarize
from .tickets import UNKNOWN, read_tickets


def write_data(path: Path, name: str, data: dict) -> None:
    # Classic scripts also work when index.html is opened offline over file://.
    payload = json.dumps(data, ensure_ascii=True, indent=2, allow_nan=False).replace("<", "\\u003c")
    with NamedTemporaryFile(
        mode="w", dir=path.parent, encoding="utf-8", newline="\n", delete=False
    ) as temp:
        temp.write(f"window.{name} = {payload};\n")
    Path(temp.name).replace(path)


def build(path: Path, organizer: bool = False) -> None:
    tickets = read_tickets(path)
    snapshot = summarize(tickets, linked=organizer)
    if organizer:
        dest = ROOT / "organizer"
        shutil.copytree(
            PUBLIC, dest, dirs_exist_ok=True, ignore=shutil.ignore_patterns("snapshot.js")
        )
    else:
        dest = PUBLIC
        if "groups" in snapshot:
            raise ValueError("Refusing to publish linked groups.")
    write_data(dest / "snapshot.js", "SNAPSHOT", snapshot)
    print(
        f"{dest.name}/index.html - {len(tickets)} registrations through {max(t.day for t in tickets)}"
    )
    print(
        "Review before publishing:",
        sum(not t.country for t in tickets),
        "unmapped countries,",
        sum(t.role in (UNKNOWN, "Other roles") for t in tickets),
        "uncategorized roles,",
        sum(t.years is None for t in tickets),
        "missing or invalid experience values.",
    )
    if organizer:
        print("Private preview only. Do not deploy or share organizer/.")


def main() -> None:
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("workbook", type=Path, nargs="?", help="Private downloaded .xlsx export")
    cli.add_argument(
        "--organizer", action="store_true", help="Create a local-only preview with linked filters"
    )
    cli.add_argument(
        "--sample", action="store_true", help="Regenerate the fictional dashboard data and team CSV"
    )
    args = cli.parse_args()
    if args.sample:
        if args.workbook or args.organizer:
            cli.error("Use --sample on its own.")
        summary, csv_data = demo_files()
        DEMO_CSV.parent.mkdir(exist_ok=True)
        DEMO_CSV.write_bytes(csv_data)
        write_data(PUBLIC / "sample.js", "SAMPLE", summary)
    elif args.workbook:
        try:
            build(args.workbook, args.organizer)
        except (OSError, ValueError, BadZipFile, InvalidFileException) as exc:
            cli.error(str(exc))
    else:
        cli.error("Specify an Excel export or --sample.")


if __name__ == "__main__":
    main()
