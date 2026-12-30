import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const lifetime = 8 * 60 * 60;

export function configured(env) {
  return typeof env.ADMIN_PASSWORD === "string" && env.ADMIN_PASSWORD.trim().length > 0;
}

export async function checkPassword(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!(await env.LOGIN_LIMITER.limit({ key: ip })).success) return "limited";

  const type = request.headers.get("Content-Type")?.split(";")[0].trim();
  if (
    type !== "application/x-www-form-urlencoded" ||
    Number(request.headers.get("Content-Length")) > 4096
  )
    return "invalid";
  const fields = new URLSearchParams(await request.text());
  const hash = (value) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(fields.get("password") ?? ""), hash(env.ADMIN_PASSWORD))
    ? "ready"
    : "invalid";
}

// A different cookie name permits loopback HTTP previews without weakening the hosted cookie.
function cookieName(url) {
  return url.protocol === "https:" ? "__Host-was_dashboard" : "was_dashboard_dev";
}

function signature(env, url, value) {
  return createHmac("sha256", env.ADMIN_PASSWORD)
    .update("was-dashboard-v1\n" + url.origin + "\n" + value)
    .digest("hex");
}

export function sessionCookie(env, url, logout = false) {
  let token = "";
  if (!logout) {
    const value = Math.floor(Date.now() / 1000 + lifetime) + "." + randomUUID();
    token = value + "." + signature(env, url, value);
  }
  const flags = "; Path=/; HttpOnly; SameSite=Strict" + (url.protocol === "https:" ? "; Secure" : "");
  return cookieName(url) + "=" + token + flags + "; Max-Age=" + (logout ? 0 : lifetime);
}

// Verify on every protected request before touching the template, data source or summary cache.
export function sessionExpiry(request, env, url) {
  if (!configured(env)) return 0;
  const prefix = cookieName(url) + "=";
  const cookie = request.headers
    .get("Cookie")
    ?.split(/;\s*/)
    .find((part) => part.startsWith(prefix));
  const token = cookie?.slice(prefix.length);
  if (!token || !/^\d{10}\.[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(token)) return 0;
  const [seconds, uuid, mac] = token.split(".");
  const expires = Number(seconds) * 1000;
  if (expires <= Date.now()) return 0;
  const expected = signature(env, url, seconds + "." + uuid);
  const bytes = new TextEncoder();
  return timingSafeEqual(bytes.encode(expected), bytes.encode(mac)) ? expires : 0;
}
