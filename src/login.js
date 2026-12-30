// Only static copy is rendered here. Neither credentials nor submitted values enter the page.
export function loginPage(state = "ready") {
  const unavailable = state === "unavailable";
  const message = unavailable
    ? "Organizer sign-in is unavailable. Please contact the summit team."
    : state === "limited"
      ? "Too many sign-in attempts. Please wait a minute and try again."
      : state === "invalid"
        ? "Incorrect password. Please try again."
        : "";
  const feedback = message ? `<p id="login-error" role="alert">${message}</p>` : "";
  const form = `<form method="post" action="/admin/login">
          <label for="password">Organizer password</label>
          <input id="password" name="password" type="password" autocomplete="current-password"
            required autofocus${message ? ' aria-describedby="login-error"' : ""}${state === "invalid" ? ' aria-invalid="true"' : ""} />
          ${feedback}
          <button type="submit">
            Sign in
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7" /></svg>
          </button>
        </form>`;

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <meta name="robots" content="noindex,nofollow" />
    <meta name="referrer" content="same-origin" />
    <title>Organizer sign-in | Winter Analytics Summit 2027</title>
    <link rel="icon" href="/assets/mark.svg" />
    <link rel="stylesheet" href="/style.css" />
    <link rel="stylesheet" href="/login.css" />
  </head>
  <body>
    <header class="login-scene">
      <div class="frame brand">
        <img src="/assets/mark.svg" alt="" width="36" height="36" />
        <span>Winter Analytics Summit <b>2027</b></span>
      </div>
    </header>
    <main class="login">
      <section class="card" aria-labelledby="login-title">
        <div class="login-lock blue">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="4" y="10" width="16" height="11" rx="2.5" />
            <path d="M7.5 10V7a4.5 4.5 0 0 1 9 0v3M12 14.5v2.5" />
          </svg>
        </div>
        <h1 id="login-title">Organizer sign-in</h1>
        ${unavailable ? feedback : form}
      </section>
      <a href="/">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7" /></svg>
        Back to dashboard
      </a>
    </main>
  </body>
</html>`;
}
