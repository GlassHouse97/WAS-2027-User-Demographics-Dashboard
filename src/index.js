import { checkPassword, configured, sessionCookie, sessionExpiry } from "./auth.js";
import { loginPage } from "./login.js";
import { fetchSummary } from "./sheets.js";

const publicFiles = new Set([
  "/style.css",
  "/login.css",
  "/live.css",
  "/live.js",
  "/map.js",
  "/sample.js",
  "/app.js",
]);
const protectedData = new Set(["/admin/snapshot.js", "/api/admin/summary"]);
const summaries = new WeakMap();

function reply(body, status = 200, type = "text/plain", headers = {}) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": type + "; charset=utf-8",
      "Cache-Control": "private, no-store",
      Vary: "Cookie",
      "Referrer-Policy": "same-origin",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy":
        "default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      ...headers,
    },
  });
}

const login = (state, status) => reply(loginPage(state), status, "text/html");
const asset = (env, url, path) => env.ASSETS.fetch(new Request(new URL(path, url)));

async function handleForm(request, env, url) {
  if (request.headers.get("Origin") !== url.origin) return reply("Forbidden", 403);
  const logout = url.pathname === "/admin/logout";
  if (!logout) {
    if (!configured(env)) return login("unavailable", 503);
    const result = await checkPassword(request, env);
    if (result !== "ready") return login(result, result === "limited" ? 429 : 401);
  }
  return reply(null, 303, "text/plain", {
    Location: "/admin",
    "Set-Cookie": sessionCookie(env, url, logout),
  });
}

async function dashboard(env, url, organizer) {
  const page = await asset(env, url, "/index.html");
  if (!page.ok) throw new Error("Missing template");
  let html = (await page.text()).replace(
    "</head>",
    '<link rel="stylesheet" href="/live.css" /><script src="/live.js" defer></script></head>',
  );
  if (organizer) {
    html = html
      .replace('src="snapshot.js"', 'src="/admin/snapshot.js"')
      .replace("<title>", '<meta name="robots" content="noindex,nofollow" /><title>Organizer · ')
      .replace(
        "</nav>",
        '<form method="post" action="/admin/logout"><button id="logout" title="Sign out">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></svg>Sign out</button></form></nav>',
      )
      .replace("</footer>", '<a href="/">Public dashboard</a></footer>');
  } else {
    html = html.replace("</footer>", '<a href="/admin">Organizer sign-in</a></footer>');
  }
  return reply(html, 200, "text/html");
}

// Keep only successful aggregates in a warm Worker. Never put linked data in a shared HTTP cache.
async function live(env, organizer, refresh) {
  if (!summaries.has(env)) summaries.set(env, new Map());
  const cache = summaries.get(env);
  const saved = cache.get(organizer);
  if (saved && Date.now() < (refresh ? saved.manualAfter : saved.checkAfter)) return saved.data;
  try {
    const summary = await fetchSummary(env.WAS_TICKET_SHEET, { organizer });
    if (Object.hasOwn(summary, "groups") !== organizer) throw new Error("Unexpected summary");
    const data = { summary, syncedAt: new Date().toISOString(), stale: false };
    cache.set(organizer, { data, manualAfter: Date.now() + 5000, checkAfter: Date.now() + 900000 });
    return data;
  } catch {
    if (!saved) throw new Error("Refresh unavailable");
    const data = { ...saved.data, stale: true };
    cache.set(organizer, { data, manualAfter: Date.now() + 5000, checkAfter: Date.now() + 60000 });
    return data;
  }
}

async function loadData(env, url, organizer, expires) {
  let result;
  if (env.WAS_TICKET_SHEET) {
    result = await live(env, organizer, url.searchParams.get("refresh") === "1");
  } else {
    if (organizer) return reply("Live ticket source unavailable.", 503);
    // The bundled offline snapshot is public-only. Never evaluate it as code.
    const file = await asset(env, url, "/snapshot.js");
    const match = /^window\.SNAPSHOT = (\{.*\});\s*$/s.exec(await file.text());
    const summary = JSON.parse(match[1]);
    if (Object.hasOwn(summary, "groups")) throw new Error("Unexpected summary");
    result = { summary };
  }
  if (organizer && expires <= Date.now()) return reply("Organizer sign-in required", 401);
  if (!url.pathname.endsWith(".js")) return reply(JSON.stringify(result), 200, "application/json");
  const { summary, ...sync } = result;
  if (organizer) sync.sessionMs = expires - Date.now();
  const script =
    "window.SNAPSHOT = " +
    JSON.stringify(summary).replaceAll("<", "\\u003c") +
    ";\n" +
    (sync.syncedAt ? "window.SYNC = " + JSON.stringify(sync) + ";\n" : "");
  return reply(script, 200, "text/javascript");
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    if (request.method !== "GET") return reply("HTTPS required", 403);
    url.protocol = "https:";
    return Response.redirect(url, 301);
  }
  if (request.method === "POST" && ["/admin/login", "/admin/logout"].includes(path))
    return handleForm(request, env, url);
  if (request.method !== "GET") return reply("Method not allowed", 405);

  if (path === "/admin" || path === "/admin/" || protectedData.has(path)) {
    const expires = sessionExpiry(request, env, url);
    if (protectedData.has(path)) {
      if (!expires) return reply("Organizer sign-in required", 401);
      return loadData(env, url, true, expires);
    }
    if (!configured(env)) return login("unavailable", 503);
    if (!expires) return login("ready", 200);
    // The shared HTML uses relative assets. Keep its canonical URL one level below the root.
    if (path === "/admin/") return reply(null, 303, "text/plain", { Location: "/admin" });
    return dashboard(env, url, true);
  }

  if (path === "/" || path === "/index.html") return dashboard(env, url, false);
  if (path === "/snapshot.js" || path === "/api/summary") return loadData(env, url, false);
  if (publicFiles.has(path) || /^\/assets\/(?:[\w-]+\/)*[\w.-]+\.(?:woff2|js|svg)$/.test(path))
    return env.ASSETS.fetch(request);
  return reply("Not found", 404);
}

export default {
  async fetch(request, env) {
    try {
      return await route(request, env);
    } catch {
      // Never reflect source URLs, credentials or upstream errors in the response.
      return reply("Dashboard unavailable. Please try again later.", 503);
    }
  },
};
