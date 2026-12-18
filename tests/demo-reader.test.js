"use strict";

const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const { test } = require("node:test");
const vm = require("node:vm");

const file = (path) => join(__dirname, "..", path);
const source = (path) => readFileSync(file(path), "utf8");
const flags = readdirSync(file("public/assets/flags")).filter((name) => name.endsWith(".svg"));
const page = vm.createContext({
  TextDecoder,
  TextEncoder,
  DEMO_COUNTRIES: JSON.parse(source("dashboard/countries.json")),
  DEMO_FLAGS: Object.fromEntries(flags.map((name) => [name.slice(0, -4), name])),
});
vm.runInContext("window = globalThis", page);
const Bytes = vm.runInContext("Uint8Array", page);
for (const path of ["demo/vendor/xlsx.mini.min.js", "demo/reader.js"]) {
  vm.runInContext(source(path), page, { filename: path });
}

function read(data, isCSV) {
  return structuredClone(page.readDemo(new Bytes(data), isCSV));
}

// Compare every linked cell independent of the order of the source rows.
function sorted(summary) {
  const groups = summary.groups
    .slice()
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return { ...summary, groups };
}

const reference = { window: {} };
vm.runInNewContext(source("public/sample.js"), reference);
const sample = sorted(structuredClone(reference.window.SAMPLE));
for (const name of ["WAS-2027-demo.xlsx", "fictional-registrations.csv"]) {
  test(`${name} reproduces the full dashboard sample`, () => {
    const result = read(readFileSync(file("demo/" + name)), name.endsWith(".csv"));
    assert.deepEqual(sorted(result), sample);
  });
}

const header = "Registration ID,Registration Date,Country,Role Group,Years in Analytics,Organization ID";
const csv = (...rows) => read(Buffer.from([header, ...rows].join("\r\n")), true);

test("adding and deleting registrations recomputes totals, dates, roles and linked filters", () => {
  const original = 'A,2027-01-06,CA,"Design, data & café",0,Studio';
  const added = 'B,2027-01-03,UAE,"Design, data & café",10,Studio';
  const combined = csv(original, added);
  assert.equal(combined.total, 2);
  assert.equal(combined.organizations, 1);
  assert.equal(combined.median, 5);
  assert.deepEqual(combined.roles, { "Design, data & café": 2 });
  assert.deepEqual(combined.daily, { "2027-01-03": 1, "2027-01-06": 1 });
  assert.equal(combined.countries.CA.name, "Canada");
  assert.equal(combined.countries.AE.name, "United Arab Emirates");
  assert.equal(combined.countries.AE.region, "Asia");
  assert.deepEqual(sorted(combined).groups, [
    ["AE", "Design, data & café", "10+ years", 1],
    ["CA", "Design, data & café", "0–2 years", 1],
  ]);
  const remaining = csv(original);
  assert.equal(remaining.total, 1);
  assert.equal(remaining.median, 0);
  assert.deepEqual(remaining.daily, { "2027-01-06": 1 });
  assert.deepEqual(Object.keys(remaining.countries), ["CA"]);
});

test("edited countries and years override old derived CSV values", () => {
  const legacy = source("demo/fictional-registrations.csv").split(/\r?\n/)[0];
  const row = "C,2027-01-04,Japan,CA,North America,Design,6,0–2 years,Studio";
  const result = read(Buffer.from(legacy + "\n" + row), true);
  assert.deepEqual(result.groups, [["JP", "Design", "6–9 years", 1]]);
  assert.equal(result.countries.JP.region, "Asia");
});

test("missing experience stays separate from zero and does not change the median", () => {
  const result = csv(
    "A,2027-01-03,Canada,Design,0,Studio",
    "B,2027-01-03,Canada,Design,,Studio",
    "C,2027-01-03,Canada,Design,3,Studio",
  );
  assert.equal(result.total, 3);
  assert.equal(result.experience["Not reported"], 1);
  assert.equal(result.experience["0–2 years"], 1);
  assert.equal(result.experience["3–5 years"], 1);
  assert.equal(result.median, 1.5);
});

test("unrelated headers and empty registrations are rejected", () => {
  assert.throws(() => read(Buffer.from("Color,Count\nGreen,3"), true));
  assert.throws(() => csv(",,,,,", ",,,,,"));
});
