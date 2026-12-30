// All requests use local fixtures. No network or private workbook is required.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { fetchSummary } from "../src/sheets.js";

const id = "fictional_dashboard_id-12345";
const sheet = "https://docs.google.com/spreadsheets/d/" + id + "/edit?usp=sharing";
const labels = [
  "Amount",
  "Timestamp",
  "Company",
  "Title/Role",
  "Country",
  "Years of Experience in Analytics",
];
const types = ["number", "datetime", "string", "string", "string", "number"];
const row = [98765, "Date(2026,11,31,23,59,59)", "Fictional Studio", "Research Director", "U.S.A.", 0];
const toCells = (values) => ({ c: values.map((v) => (v === null ? null : { v })) });

function source(rows = [row]) {
  return [
    {
      cols: [{ id: "count-D", label: "count Customer Name", type: "number" }],
      rows: [toCells([rows.length])],
    },
    {
      cols: labels.map((label, i) => ({ id: "ABEFGH"[i], label, type: types[i] })),
      rows: rows.map(toCells),
    },
  ];
}

function mock(tables, log = []) {
  return async (url, options) => {
    log.push([new URL(url), options]);
    const table = tables.shift();
    return new Response(
      "/*O_o*/\ngoogle.visualization.Query.setResponse(" +
        JSON.stringify({ status: "ok", table }) +
        ");",
    );
  };
}

test("the read-only projection filters blank names in Google without receiving name cells", async () => {
  const log = [];
  const summary = await fetchSummary(sheet, { fetcher: mock(source(), log) });
  assert.equal(log.length, 2);
  for (const [i, [url, request]] of log.entries()) {
    assert.equal(request.method, "GET");
    assert.equal(request.redirect, "error");
    assert.equal(request.body, undefined);
    assert.deepEqual(request.headers, { Accept: "application/javascript" });
    assert.equal(url.origin, "https://docs.google.com");
    assert.equal(url.pathname, "/spreadsheets/d/" + id + "/gviz/tq");
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      sheet: "Ticket Sales",
      range: "A2:H",
      headers: "1",
      tqx: "out:json",
      tq:
        "select " +
        (i ? "A,B,E,F,G,H" : "count(D)") +
        " where D is not null and D matches '(?sU).*\\S.*'",
    });
  }
  assert.deepEqual(summary, {
    total: 1,
    organizations: 1,
    median: 0,
    countries: { US: { name: "United States", region: "North America", count: 1, flag: true } },
    roles: { Management: 1 },
    experience: { "0–2 years": 1, "3–5 years": 0, "6–9 years": 0, "10+ years": 0 },
    daily: { "2026-12-31": 1 },
  });
});

test("both modes use identical aggregates and only organizers receive category combinations", async () => {
  const rows = [
    row,
    [1, "Date(2027,0,1)", "  FICTIONAL  studio", "DATA Manager", "US", "1 yr"],
    [1, "Date(2027,0,1,0,0,0,0)", "Self-employed", "Student Analyst", "NA", "6 years"],
    [1, "Date(2027,0,1)", null, "Other title", "England", 10],
    [1, "Date(2027,0,1)", "Retired", null, "No such country", null],
  ];
  const publicView = await fetchSummary(id, { fetcher: mock(source(rows)) });
  const { groups, ...rest } = await fetchSummary(id, { organizer: true, fetcher: mock(source(rows)) });
  assert.deepEqual(publicView, rest);
  assert.equal(rest.organizations, 1);
  assert.equal(rest.median, 3.5);
  assert.deepEqual(rest.daily, { "2026-12-31": 1, "2027-01-01": 4 });
  assert.equal(rest.countries.NA.name, "Namibia");
  assert.equal(rest.countries.NA.flag, false);
  assert.deepEqual(groups, [
    ["GB", "Other roles", "10+ years", 1],
    ["NA", "Education & students", "6–9 years", 1],
    ["US", "Management", "0–2 years", 2],
    ["ZZ", "Not reported", "Not reported", 1],
  ]);
  assert.doesNotMatch(
    JSON.stringify([rest, groups]),
    /98765|fictional|Research Director|Other title|No such country|23,59,59/i,
  );
});

test("the Worker can reproduce the complete Python-generated fictional dashboard", async () => {
  const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8").trim();
  const expected = JSON.parse(
    read("public/sample.js")
      .replace(/^window\.SAMPLE = /, "")
      .slice(0, -1),
  );
  const titles = {
    "Education & students": "Student",
    "Engineering & IT": "Developer",
    "Analytics & data": "Analyst",
    Management: "Director",
    "Business & operations": "Operations",
  };
  // This generated fixture uses nine unquoted columns.
  const rows = read("demo/fictional-registrations.csv")
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const cols = line.split(",");
      assert.equal(cols.length, 9);
      const [, day, country, , , group, years, , org] = cols;
      const [y, m, d] = day.split("-").map(Number);
      return [1, "Date(" + [y, m - 1, d].join(",") + ")", org, titles[group], country, Number(years)];
    });
  assert.deepEqual(await fetchSummary(id, { fetcher: mock(source(rows)), organizer: true }), expected);
  const files = readdirSync(new URL("../public/assets/flags/", import.meta.url)).filter((f) =>
    f.endsWith(".svg"),
  );
  const everyFlag = files.map((name) => [1, row[1], null, null, name.slice(0, 2), null]);
  const { countries } = await fetchSummary(id, { fetcher: mock(source(everyFlag)) });
  assert.equal(Object.keys(countries).length, files.length);
  assert.ok(Object.values(countries).every((country) => country.flag));
});

test("unexpected hosts, redirects and invalid or partial data fail without disclosing details", async () => {
  const failure = /^Error: Ticket summary unavailable\.$/;
  const logged = [];
  for (const value of ["", "bad", sheet.replace("google.com", "google.com.invalid")]) {
    await assert.rejects(fetchSummary(value, { fetcher: mock(source(), logged) }), failure);
  }
  await assert.rejects(
    fetchSummary(id, { fetcher: mock(source(), logged), organizer: "false" }),
    failure,
  );
  assert.equal(logged.length, 0);
  for (const fetcher of [
    async () => {
      throw new Error("Private upstream link " + sheet);
    },
    async () => Response.redirect(sheet),
    async () => new Response("Sign in to the private sheet"),
    async () => new Response("", { headers: { "Content-Length": String(8 * 1024 * 1024 + 1) } }),
    mock(source([])),
    mock(source([[-1, ...row.slice(1)]])),
    mock(source([[1, "Date(2027,1,30)", ...row.slice(2)]])),
    mock(source([row, [1, "Date(2031,0,1)", ...row.slice(2)]])),
  ])
    await assert.rejects(fetchSummary(id, { fetcher }), failure);
  for (const change of [
    ([count]) => (count.cols[0].label = "count Some other field"),
    ([count]) => count.rows[0].c[0].v++,
    ([, table]) => (table.cols[3].label = "Wrong label"),
    ([, table]) => table.rows[0].c.pop(),
  ]) {
    const tables = source();
    change(tables);
    await assert.rejects(fetchSummary(id, { fetcher: mock(tables) }), failure);
  }
});
