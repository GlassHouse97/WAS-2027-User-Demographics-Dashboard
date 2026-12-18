// Local, fictional demo only. Derive all chart dimensions from the editable columns.
(() => {
  "use strict";
  const clean = (value) =>
    String(value ?? "")
      .trim()
      .replace(/\s+/g, " ");
  const key = (s) =>
    clean(s)
      .normalize("NFKD")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, "");
  const lookup = new Map();
  for (const [code, place] of Object.entries(DEMO_COUNTRIES)) {
    for (const name of [place.name, ...place.aliases]) lookup.set(key(name), code);
  }
  for (const code of Object.keys(DEMO_COUNTRIES)) lookup.set(key(code), code);
  for (const [alias, code] of Object.entries({
    uk: "GB",
    usa: "US",
    uae: "AE",
    england: "GB",
    scotland: "GB",
    wales: "GB",
  }))
    lookup.set(alias, code);

  const bands = ["0–2 years", "3–5 years", "6–9 years", "10+ years"];
  const fields = [
    "Registration ID",
    "Registration Date",
    "Country",
    "Role Group",
    "Years in Analytics",
    "Organization ID",
  ];
  function calendarDay(raw, date1904, row) {
    let y, m, d;
    if (typeof raw === "number") {
      const date = XLSX.SSF.parse_date_code(raw, { date1904 });
      if (date) ({ y, m, d } = date);
    } else {
      const s = clean(raw);
      const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
      const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
      if (iso) [, y, m, d] = iso.map(Number);
      else if (us) [, m, d, y] = us.map(Number);
    }
    const date = new Date(Date.UTC(y, m - 1, d));
    if (
      !(y >= 1900 && y <= 9999) ||
      date.getUTCFullYear() !== y ||
      date.getUTCMonth() !== m - 1 ||
      date.getUTCDate() !== d
    )
      throw new Error("Row " + row + " needs a valid registration date, such as 2027-01-15.");
    return date.toISOString().slice(0, 10);
  }

  window.readDemo = (bytes, csv) => {
    let book;
    if (bytes.byteLength > 5 * 1024 * 1024) throw new Error("Choose a demo workbook under 5 MB.");
    if (!csv && (bytes[0] !== 80 || bytes[1] !== 75))
      throw new Error("Choose an unencrypted .xlsx file or a CSV copy of the demo.");
    try {
      book = XLSX.read(csv ? new TextDecoder().decode(bytes) : bytes, {
        type: csv ? "string" : "array",
        raw: true,
        cellHTML: false,
        cellFormula: false,
        cellText: false,
        sheetRows: 20002,
        sheets: csv ? 0 : "Registrations",
      });
    } catch {
      throw new Error("This file couldn't be read. Save a fresh .xlsx copy and open it again.");
    }
    const sheet = book.Sheets[csv ? book.SheetNames[0] : "Registrations"];
    if (!sheet || !sheet["!ref"])
      throw new Error("Choose a copy of the demo with a Registrations sheet.");
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    if (range.e.r > 20000 || range.e.c > 63)
      throw new Error("This demo supports up to 20,000 registrations and 64 columns.");
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", blankrows: true, raw: true });
    const header = rows[0].map(key);
    const cols = fields.map((name) => {
      const col = header.indexOf(key(name));
      if (col < 0 || col !== header.lastIndexOf(key(name)))
        throw new Error(
          "The header row needs one “" + name + "” column. Use the demo workbook as a starting point.",
        );
      return col;
    });
    const countries = {},
      roles = new Map(),
      groups = new Map(),
      daily = new Map();
    const experience = Object.fromEntries(bands.map((label) => [label, 0]));
    const organizations = new Set(),
      years = [];
    let total = 0;
    for (let i = 1; i < rows.length; ++i) {
      const number = range.s.r + i + 1;
      const values = cols.map((col) => rows[i][col]);
      if (!values.some((v) => clean(v))) continue;
      const [, date, location, group, experienceValue, org] = values;
      const day = calendarDay(date, !!book.Workbook?.WBProps?.date1904, number);
      const code = clean(location) ? lookup.get(key(location)) : "ZZ";
      if (!code)
        throw new Error(
          "Row " + number + " has an unfamiliar country. Use a country name or two-letter code.",
        );
      const { name, region } = DEMO_COUNTRIES[code] || { name: "Unmapped", region: "Unmapped" };
      const role = clean(group) || "Not reported";
      const rawYears = clean(experienceValue);
      let band = "Not reported";
      if (rawYears) {
        const n = Number(rawYears);
        if (!Number.isFinite(n) || n < 0 || n > 100 || typeof experienceValue === "boolean")
          throw new Error(
            "Years in Analytics on row " + number + " needs a number from 0 to 100 or a blank.",
          );
        years.push(n);
        band = bands[n < 3 ? 0 : n < 6 ? 1 : n < 10 ? 2 : 3];
      }
      if (clean(org)) organizations.add(clean(org).toLowerCase());
      const place = (countries[code] ??= {
        name,
        region,
        flag: !!DEMO_FLAGS[code.toLowerCase()],
        count: 0,
      });
      place.count++;
      roles.set(role, (roles.get(role) || 0) + 1);
      experience[band] = (experience[band] || 0) + 1;
      daily.set(day, (daily.get(day) || 0) + 1);
      const id = JSON.stringify([code, role, band]);
      if (!groups.has(id)) groups.set(id, [code, role, band, 0]);
      groups.get(id)[3]++;
      ++total;
    }
    if (!total)
      throw new Error("The workbook has no registrations yet. Add a row and save it to see the charts.");
    if (roles.size > 100) throw new Error("This demo supports up to 100 distinct role groups.");
    const dates = [...daily.keys()].sort();
    if (Date.parse(dates.at(-1)) - Date.parse(dates[0]) > 3660 * 86400000)
      throw new Error("The dates span more than ten years. Check the years in Registration Date.");
    years.sort((a, b) => a - b);
    const mid = Math.floor(years.length / 2);
    const median = years.length ? (years[mid] + years[Math.floor((years.length - 1) / 2)]) / 2 : null;
    return {
      total,
      countries,
      organizations: organizations.size,
      median,
      experience,
      roles: Object.fromEntries([...roles].sort(([a, n], [b, m]) => m - n || a.localeCompare(b))),
      groups: [...groups.values()],
      daily: Object.fromEntries(dates.map((day) => [day, daily.get(day)])),
    };
  };
})();
