"""Build the offline team demo from an explicit list of project assets."""

import base64
import hashlib
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / "demo"
PUBLIC = ROOT / "public"
OUTPUT = ROOT / "dist"
BOOK = DEMO / "WAS-2027-demo.xlsx"
GUIDE = DEMO / "README - Start Here.txt"
# The kit must only ever contain the reviewed fictional workbook.
BOOK_SHA = "de6e2fc8ef13abb47a040466204ed0f19d4ee1b9f5faa580df92bdc0d99ea77a"
XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def read(path):
    return path.read_text(encoding="utf-8")


def url(content, mime):
    return "data:" + mime + ";base64," + base64.b64encode(content).decode("ascii")


def html(workbook):
    if hashlib.sha256(workbook).hexdigest() != BOOK_SHA:
        raise ValueError("The demo workbook changed. Verify fictional rows before packaging.")
    page = read(PUBLIC / "index.html")
    page = re.sub(r"<title>.*?</title>", "<title>WAS 2027 · Dashboard demo</title>", page)
    page = re.sub(
        r'content="Explore the countries,.*?"',
        'content="Explore a fictional Winter Analytics Summit audience."',
        page,
    )
    page = re.sub(r'    <script src="[^"]+" defer></script>\n', "", page)
    page = page.replace(
        '<meta charset="utf-8" />',
        """<meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">""",
    )
    controls = read(DEMO / "controls.html").replace("WORKBOOK_URL", url(workbook, XLSX_MIME))
    page, count = re.subn(
        r'<label class="switch".*?</label\s*>', lambda _: controls, page, flags=re.DOTALL
    )
    if count != 1:
        raise ValueError("Cannot locate dashboard controls.")
    page = page.replace(
        '<div id="status" role="status" hidden></div>',
        """<div id="dropHint" hidden>Drop your workbook here</div>
      <div id="fileError" role="alert" hidden>
        <span id="errorText"></span>
        <button id="dismissError" aria-label="Dismiss"><svg><use href="#i-close" /></svg></button>
      </div>
      <div id="status" role="status" hidden></div>""",
    )
    css = read(PUBLIC / "style.css") + "\n" + read(DEMO / "kit.css")
    page = page.replace('<link rel="stylesheet" href="style.css" />', f"<style>{css}</style>")
    for asset in ["mark.svg", "summit.svg", "fonts/open-sans.woff2", "fonts/nunito.woff2"]:
        name = "assets/" + asset
        mime = "font/woff2" if name.endswith(".woff2") else "image/svg+xml"
        page = page.replace(name, url((PUBLIC / name).read_bytes(), mime))

    flags = PUBLIC / "assets" / "flags"
    countries = json.loads(read(ROOT / "dashboard" / "countries.json"))
    icons = {
        path.stem: url(path.read_bytes(), "image/svg+xml")
        for code in countries
        if (path := flags / f"{code.lower()}.svg").is_file()
    }
    scripts = [
        read(DEMO / "vendor" / "xlsx.mini.min.js"),
        read(PUBLIC / "sample.js"),
        "window.DEMO_COUNTRIES = " + json.dumps(countries) + ";",
        "window.DEMO_FLAGS = " + json.dumps(icons) + ";",
        read(PUBLIC / "assets" / "world.js"),
        read(PUBLIC / "map.js"),
        read(DEMO / "reader.js"),
        read(DEMO / "kit.js"),
        read(PUBLIC / "app.js"),
    ]
    licenses = "\n\n".join(
        read(path)
        for path in (
            flags / "LICENSE",
            PUBLIC / "assets" / "fonts" / "OFL-Open-Sans.txt",
            PUBLIC / "assets" / "fonts" / "OFL-Nunito.txt",
            DEMO / "vendor" / "SheetJS-LICENSE.txt",
        )
    )
    if any("</script" in src.lower() for src in [*scripts, licenses]):
        raise ValueError("A script cannot be safely inlined.")
    bundle = f'<script type="text/plain" id="licenses">{licenses}</script>\n'
    bundle += "\n".join(f"<script>\n{source}\n</script>" for source in scripts)
    page = page.replace("</body>", bundle + "\n</body>")
    if "<script src=" in page or "snapshot.js" in page or "window.SNAPSHOT =" in page:
        raise ValueError("Unexpected external script or ticket data in the demo.")
    return page.encode("utf-8")


if __name__ == "__main__":
    book = BOOK.read_bytes()
    content = html(book)
    OUTPUT.mkdir(exist_ok=True)
    (OUTPUT / "dashboard.html").write_bytes(content)
    with ZipFile(OUTPUT / "WAS-2027-volunteer-demo.zip", "w", compression=ZIP_DEFLATED) as kit:
        kit.writestr(GUIDE.name, read(GUIDE).replace("\n", "\r\n"))
        kit.writestr("dashboard.html", content)
        kit.writestr(BOOK.name, book)
    print("Built dist/dashboard.html and dist/WAS-2027-volunteer-demo.zip")
