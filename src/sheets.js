// Read-only Worker equivalent of dashboard/sheets.py, tickets.py and summary.py.
import geography from "../dashboard/countries.json" with { type: "json" };

const limit = 8 * 1024 * 1024;
const fields = [
  "Amount",
  "Timestamp",
  "Company",
  "Title/Role",
  "Country",
  "Years of Experience in Analytics",
];
const ids = "ABEFGH";
// Customer Name (D) is checked by Google. Never return its contents, even to the Worker.
const named = String.raw` where D is not null and D matches '(?sU).*\S.*'`;
const bands = ["0–2 years", "3–5 years", "6–9 years", "10+ years"];
const unknown = "Not reported";
const missing = new Set([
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
]);
const noCompany = new Set([
  ...missing,
  "student",
  "unemployed",
  "retired",
  "self",
  "individual",
  "self employed",
  "self-employed",
  "independent",
  "freelance",
]);
const roles = [
  ["Education & students", "student|professor|teacher|lecturer|instructor|faculty|graduate assistant"],
  ["Management", "manager|director|head|chief|vp|ceo|cto|president|founder|supervisor"],
  ["Analytics & data", "analytics|analyst|data|bi|ai|scientist|statistician|ml|machine learning"],
  ["Engineering & IT", "engineer|developer|software|it|architect|programmer"],
  [
    "Business & operations",
    "planner|operations?|inventory|business|finance|sales|marketing|supply chain|consultant|accountant",
  ],
].map(([name, words]) => [
  name,
  new RegExp("(?<![\\p{L}\\p{N}_])(" + words + ")(?![\\p{L}\\p{N}_])", "u"),
]);
const flags = new Set("AU BR CA DE ES FR GB ID IN IT JP KE LK MX NG NZ PH PK SG US ZA".split(" "));

const clean = (v) =>
  String(v ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ς/g, "σ");
const countryKey = (s) =>
  clean(s)
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}]/gu, "");
const countries = new Map();
for (const [code, place] of Object.entries(geography)) {
  for (const alias of [place.name, ...place.aliases]) countries.set(countryKey(alias), code);
}
for (const code of Object.keys(geography)) countries.set(clean(code), code);
for (const [key, code] of Object.entries({
  usa: "US",
  uk: "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  northernireland: "GB",
}))
  countries.set(key, code);

function check(condition) {
  if (!condition) throw new Error("Invalid sheet response.");
}

function experience(value) {
  const s = clean(value).replace(/\s*(years?|yrs?)$/, "");
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/.test(s)) return null;
  const years = Number(s);
  return years >= 0 && years <= 100 ? years : null;
}

// Google Visualization months start at zero. Validate before reducing to a calendar day.
function isoDay(value) {
  check(
    typeof value === "string" &&
      /^Date\(\d{4},\s*\d{1,2},\s*\d{1,2}(?:,\s*\d{1,2},\s*\d{1,2},\s*\d{1,2}(?:,\s*\d{1,3})?)?\)$/.test(
        value,
      ),
  );
  const [y, m, d, h = 0, min = 0, s = 0] = value.slice(5, -1).split(",").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(y, m, d);
  check(y > 0 && date.getUTCFullYear() === y && date.getUTCMonth() === m && date.getUTCDate() === d);
  check(h < 24 && min < 60 && s < 60);
  return date.toISOString().slice(0, 10);
}

function namedCount({ cols, rows }) {
  check(
    cols.length === 1 && cols[0].id === "count-D" && clean(cols[0].label) === "count customer name",
  );
  check(rows.length === 1 && rows[0].c.length === 1);
  const n = rows[0].c[0].v;
  check(Number.isSafeInteger(n) && n > 0);
  return n;
}

function summary({ cols, rows }, total, organizer) {
  check(rows.length === total && cols.length === fields.length);
  check(cols.every((col, i) => col.id === ids[i] && clean(col.label) === clean(fields[i])));
  check(cols[0].type === "number" && ["date", "datetime"].includes(cols[1].type));

  const places = {},
    counts = {},
    daily = {};
  const organizations = new Set(),
    reported = [],
    groups = new Map();
  const distribution = Object.fromEntries(bands.map((b) => [b, 0]));
  for (const { c } of rows) {
    check(Array.isArray(c) && c.length === fields.length);
    const [amount, timestamp, employer, role, location, rawYears] = c.map((cell) => {
      check(cell == null || (typeof cell === "object" && !Array.isArray(cell)));
      const value = cell?.v ?? null;
      check(value === null || typeof value !== "object");
      return value;
    });
    check(Number.isFinite(amount) && amount > 0);
    const day = isoDay(timestamp);
    const org = clean(employer),
      title = clean(role),
      country = clean(location);
    if (!noCompany.has(org)) organizations.add(org);
    const label = missing.has(title)
      ? unknown
      : (roles.find(([, re]) => re.test(title))?.[0] ?? "Other roles");
    const code =
      country !== "na" && missing.has(country) ? "ZZ" : (countries.get(countryKey(country)) ?? "ZZ");
    const { name, region } = geography[code] ?? { name: "Unmapped", region: "Unmapped" };
    const n = experience(rawYears);
    const band = n === null ? unknown : bands[n < 3 ? 0 : n < 6 ? 1 : n < 10 ? 2 : 3];
    if (n !== null) reported.push(n);

    places[code] ??= { name, region, count: 0, flag: flags.has(code) };
    places[code].count++;
    counts[label] = (counts[label] ?? 0) + 1;
    distribution[band] = (distribution[band] ?? 0) + 1;
    daily[day] = (daily[day] ?? 0) + 1;
    if (organizer) {
      // Only fixed category labels enter the group key.
      const key = [code, label, band].join("\t");
      groups.set(key, (groups.get(key) ?? 0) + 1);
    }
  }

  const dates = Object.keys(daily).sort();
  check(Date.parse(dates.at(-1)) - Date.parse(dates[0]) <= 730 * 86400000);
  reported.sort((a, b) => a - b);
  const size = reported.length;
  const median = size
    ? (reported[Math.floor(size / 2)] + reported[Math.floor((size - 1) / 2)]) / 2
    : null;
  // Match Python's lexical tie ordering independently of runtime locale.
  const sorted = (obj) =>
    Object.fromEntries(
      Object.keys(obj)
        .sort()
        .map((k) => [k, obj[k]]),
    );
  const result = {
    total,
    organizations: organizations.size,
    median,
    countries: sorted(places),
    roles: Object.fromEntries(Object.entries(sorted(counts)).sort((a, b) => b[1] - a[1])),
    experience: distribution,
    daily: sorted(daily),
  };
  if (organizer)
    result.groups = [...groups.keys()].sort().map((key) => [...key.split("\t"), groups.get(key)]);
  return result;
}

async function read(fetcher, id, projection) {
  const params = new URLSearchParams({
    sheet: "Ticket Sales",
    range: "A2:H",
    headers: "1",
    tq: "select " + projection + named,
    tqx: "out:json",
  });
  const response = await fetcher(
    "https://docs.google.com/spreadsheets/d/" + id + "/gviz/tq?" + params,
    {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "application/javascript" },
      signal: AbortSignal.timeout(12000),
    },
  );
  check(response.status === 200 && Number(response.headers.get("Content-Length")) <= limit);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let raw = "",
    bytes = 0;
  for await (const chunk of response.body) {
    bytes += chunk.byteLength;
    check(bytes <= limit);
    raw += decoder.decode(chunk, { stream: true });
  }
  raw += decoder.decode();
  // Treat the callback as untrusted text. Never run JavaScript from Google.
  const match =
    /^\s*(?:\/\*O_o\*\/\s*)?google\.visualization\.Query\.setResponse\((\{.*\})\);\s*$/s.exec(raw);
  check(match);
  const { status, warnings, table } = JSON.parse(match[1]);
  check(status === "ok" && (!warnings || (Array.isArray(warnings) && !warnings.length)));
  check(Array.isArray(table.cols) && Array.isArray(table.rows));
  return table;
}

export async function fetchSummary(sheetKey, { organizer = false, fetcher = fetch } = {}) {
  try {
    check(typeof sheetKey === "string" && typeof organizer === "boolean");
    const key = sheetKey.trim();
    const id = /^[\w-]{20,120}$/.test(key)
      ? key
      : /^https:\/\/docs\.google\.com\/spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,120})(?:\/edit|\/)?(?:[?#].*)?$/.exec(
          key,
        )?.[1];
    check(id);
    const count = namedCount(await read(fetcher, id, "count(D)"));
    return summary(await read(fetcher, id, "A,B,E,F,G,H"), count, organizer);
  } catch {
    // Upstream errors can contain the private URL, row data or query string.
    throw new Error("Ticket summary unavailable.");
  }
}
