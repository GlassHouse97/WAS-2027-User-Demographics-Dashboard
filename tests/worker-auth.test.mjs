import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, mock, test } from "node:test";
import worker from "../src/index.js";

const origin = "https://dashboard.example.test";
const template = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const snapshot = {
  total: 2,
  organizations: 1,
  median: 3,
  countries: { CA: { name: "Canada", region: "North America", count: 2, flag: true } },
  roles: { Management: 2 },
  experience: { "3–5 years": 2 },
  daily: { "2027-01-01": 2 },
};

before(() => mock.method(globalThis, "fetch", () => assert.fail("Unexpected external request")));
after(() => mock.restoreAll());

function fixture() {
  const env = {
    ADMIN_PASSWORD: randomUUID(),
    LOGIN_LIMITER: { limit: async () => ({ success: true }) },
    ASSETS: {
      async fetch(request) {
        const path = new URL(request.url ?? request).pathname;
        if (path === "/" || path === "/index.html")
          return new Response(template, { headers: { "Content-Type": "text/html" } });
        if (path === "/snapshot.js")
          return new Response(`window.SNAPSHOT = ${JSON.stringify(snapshot)};\n`, {
            headers: { "Content-Type": "text/javascript" },
          });
        return new Response(null, { status: 404 });
      },
    },
  };
  function send(path, { cookie, form, from = origin } = {}) {
    const headers = new Headers({ "CF-Connecting-IP": "192.0.2.1" });
    if (cookie) headers.set("Cookie", cookie);
    if (form && from) headers.set("Origin", from);
    const request = new Request(origin + path, {
      method: form ? "POST" : "GET",
      headers,
      body: form ? new URLSearchParams(form) : undefined,
    });
    return worker.fetch(request, env, { waitUntil() {} });
  }
  async function signIn() {
    const response = await send("/admin/login", { form: { password: env.ADMIN_PASSWORD } });
    assert.equal(response.status, 303);
    assert.equal(new URL(response.headers.get("location"), origin).href, origin + "/admin");
    const header = response.headers.get("set-cookie");
    for (const pattern of [/HttpOnly/i, /Secure/i, /SameSite=(Strict|Lax)/i, /Path=\/(;|$)/i])
      assert.match(header, pattern);
    assert.ok(!header.includes(env.ADMIN_PASSWORD));
    return header.split(";")[0];
  }
  return { env, send, signIn };
}

const endpoints = ["/api/admin/summary", "/api/admin/summary?refresh=1", "/admin/snapshot.js"];

function assertDashboardTools(html) {
  const tools = html.match(/<nav\b[^>]*>(.*?)<\/nav>/s)?.[1] ?? "";
  assert.doesNotMatch(tools, /id="about"|About the data/i);
  assert.match(tools, /<button\b[^>]*id="print"[^>]*>.*?Print summary\s*<\/button>/s);
}

test("the public dashboard and data endpoints cannot switch into organizer mode", async () => {
  const { send, signIn } = fixture();
  const page = await send("/");
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /id="total"/);
  assertDashboardTools(html);
  for (const cookie of [undefined, await signIn()]) {
    for (const path of ["/api/summary?organizer=1", "/snapshot.js?organizer=1"]) {
      const response = await send(path, { cookie });
      assert.equal(response.status, 200);
      const data = await response.text();
      assert.match(data, /"total"\s*:\s*2/);
      assert.doesNotMatch(data, /"groups"\s*:/);
    }
  }
});

test("anonymous requests see a login form and no private dashboard or data", async () => {
  const { send, env } = fixture();
  for (const path of ["/admin", "/admin/"]) {
    const response = await send(path);
    const html = await response.text();
    assert.match(html, /action="\/admin\/login"/);
    assert.match(html, /name="password"/);
    assert.doesNotMatch(html, /id="total"|window\.SNAPSHOT/);
    assert.ok(!html.includes(env.ADMIN_PASSWORD));
  }
  for (const path of endpoints) {
    const response = await send(path);
    assert.ok([401, 403].includes(response.status), path);
    assert.doesNotMatch(await response.text(), /"groups"|window\.SNAPSHOT/);
  }
});

test("incorrect or unconfigured passwords cannot create a session", async () => {
  const { send, env } = fixture();
  const wrong = await send("/admin/login", { form: { password: "incorrect" } });
  assert.equal(wrong.status, 401);
  assert.ok(!wrong.headers.has("set-cookie"));
  delete env.ADMIN_PASSWORD;
  const disabled = await send("/admin/login", { form: { password: "" } });
  assert.equal(disabled.status, 503);
  assert.ok(!disabled.headers.has("set-cookie"));
  for (const path of endpoints) assert.ok([401, 403, 503].includes((await send(path)).status));
});

test("throttled sign-ins cannot create sessions even with the right password", async () => {
  const { send, env } = fixture();
  env.LOGIN_LIMITER.limit = async () => ({ success: false });
  const response = await send("/admin/login", { form: { password: env.ADMIN_PASSWORD } });
  assert.equal(response.status, 429);
  assert.ok(!response.headers.has("set-cookie"));
});

test("login and logout require a matching origin", async () => {
  const { send, env, signIn } = fixture();
  const cookie = await signIn();
  for (const from of ["https://other.example.test", null]) {
    for (const path of ["/admin/login", "/admin/logout"]) {
      const response = await send(path, { from, cookie, form: { password: env.ADMIN_PASSWORD } });
      assert.equal(response.status, 403);
      assert.ok(!response.headers.has("set-cookie"));
    }
  }
});

test("an authenticated session opens the organizer page and logout clears the cookie", async () => {
  const { send, signIn } = fixture();
  const cookie = await signIn();
  const page = await send("/admin", { cookie });
  assert.equal(page.status, 200);
  assert.match(page.headers.get("cache-control"), /no-store/i);
  const html = await page.text();
  assert.match(html, /id="total"/);
  assertDashboardTools(html);
  assert.doesNotMatch(html, /action="\/admin\/login"/);
  const logout = await send("/admin/logout", { cookie, form: {} });
  assert.equal(logout.status, 303);
  const clear = logout.headers.get("set-cookie");
  assert.ok(clear.startsWith(cookie.split("=")[0] + "="));
  assert.match(clear, /Max-Age=0/i);
});

test("invalid, rotated and expired sessions cannot read organizer data", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { send, env, signIn } = fixture();
  const cookie = await signIn();
  async function denied(value) {
    for (const path of endpoints) {
      const response = await send(path, { cookie: value });
      assert.ok([401, 403].includes(response.status), path);
    }
  }
  await denied(cookie.split("=")[0] + "=bad-session");
  env.ADMIN_PASSWORD = randomUUID();
  await denied(cookie);
  const fresh = await signIn();
  t.mock.timers.tick(24 * 60 * 60 * 1000);
  await denied(fresh);
});

function queueSheetRead() {
  const row = [
    98765,
    "Date(2026,11,31,23,59,59)",
    "Fictional Studio",
    "Research Director",
    "U.S.A.",
    0,
  ];
  const labels = [
    "Amount",
    "Timestamp",
    "Company",
    "Title/Role",
    "Country",
    "Years of Experience in Analytics",
  ];
  const types = ["number", "datetime", "string", "string", "string", "number"];
  const tables = [
    {
      cols: [{ id: "count-D", label: "count Customer Name", type: "number" }],
      rows: [{ c: [{ v: 1 }] }],
    },
    {
      cols: labels.map((label, i) => ({ id: "ABEFGH"[i], type: types[i], label })),
      rows: [{ c: row.map((v) => ({ v })) }],
    },
  ];
  const stub = globalThis.fetch.mock;
  const start = stub.callCount();
  for (const [i, table] of tables.entries()) {
    const data = JSON.stringify({ status: "ok", table });
    stub.mockImplementationOnce(
      async () => new Response(`/*O_o*/\ngoogle.visualization.Query.setResponse(${data});`),
      start + i,
    );
  }
}

test("linked results require a session on every request, including after cache warmup", async () => {
  const { env, send, signIn } = fixture();
  env.WAS_TICKET_SHEET = "fictional_dashboard_id-12345";
  const cookie = await signIn();
  const privateValues = /98765|Fictional Studio|Research Director|23,59,59|fictional_dashboard_id/i;

  queueSheetRead();
  const admin = await send("/api/admin/summary", { cookie });
  assert.equal(admin.status, 200);
  assert.match(admin.headers.get("cache-control"), /no-store/i);
  const { summary } = await admin.json();
  assert.deepEqual(summary.groups, [["US", "Management", "0–2 years", 1]]);
  assert.doesNotMatch(JSON.stringify(summary), privateValues);
  const script = await send("/admin/snapshot.js", { cookie });
  assert.equal(script.status, 200);
  assert.match(script.headers.get("cache-control"), /no-store/i);
  const js = await script.text();
  assert.match(js, /"groups"\s*:/);
  assert.match(js, /"sessionMs"\s*:\s*\d+/);
  assert.doesNotMatch(js, privateValues);

  const calls = globalThis.fetch.mock.callCount();
  for (const path of endpoints) {
    const anonymous = await send(path);
    assert.ok([401, 403].includes(anonymous.status), path);
    assert.doesNotMatch(await anonymous.text(), /"groups"|window\.SNAPSHOT/);
  }
  assert.equal(globalThis.fetch.mock.callCount(), calls);

  queueSheetRead();
  for (const path of ["/api/summary", "/api/summary?organizer=1", "/snapshot.js?organizer=1"]) {
    const response = await send(path, { cookie });
    assert.equal(response.status, 200);
    const content = await response.text();
    assert.match(content, /"total"\s*:\s*1/);
    assert.doesNotMatch(content, /"groups"\s*:/);
    assert.doesNotMatch(content, privateValues);
  }
});

test("failed reads never substitute public data for private data or expose raw errors", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const { env, send, signIn } = fixture();
  const cookie = await signIn();
  assert.equal((await send("/api/admin/summary", { cookie })).status, 503);
  env.WAS_TICKET_SHEET = "fictional_dashboard_id-12345";
  const fail = () =>
    globalThis.fetch.mock.mockImplementationOnce(async () => {
      throw new Error(env.WAS_TICKET_SHEET);
    });
  fail();
  const error = await send("/api/summary");
  assert.equal(error.status, 503);
  assert.ok(!(await error.text()).includes(env.WAS_TICKET_SHEET));
  queueSheetRead();
  const initial = await (await send("/api/admin/summary", { cookie })).json();
  assert.equal(initial.summary.total, 1);
  assert.ok(initial.summary.groups);
  t.mock.timers.tick(16000);
  fail();
  const stale = await (await send("/api/admin/summary?refresh=1", { cookie })).json();
  assert.deepEqual(stale, { ...initial, stale: true });
  assert.equal((await send("/api/admin/summary")).status, 401);
});

test("only the intended routes serve data, even with an active session", async () => {
  const { send, signIn } = fixture();
  const cookie = await signIn();
  for (const path of [
    "/organizer/index.html",
    "/organizer/snapshot.js",
    "/admin/index.html",
    "/admin/api/summary",
    "/admin%2Fsnapshot.js",
    "/src/index.js",
    "/.dev.vars",
    "/public/snapshot.js",
  ]) {
    for (const value of [undefined, cookie])
      assert.equal((await send(path, { cookie: value })).status, 404);
  }
});
