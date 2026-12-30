// The Worker and the local Python preview share the same refresh controls.
(() => {
  "use strict";
  if (!window.SNAPSHOT || !window.SYNC) return;
  const organizer = Object.hasOwn(window.SNAPSHOT, "groups");
  const endpoint = organizer ? "/api/admin/summary" : "/api/summary";
  if (organizer) {
    const hide = () => {
      document.documentElement.hidden = true;
    };
    const signIn = () => {
      hide();
      location.replace("/admin");
    };
    // Do not restore a logged-out dashboard via browser history.
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) signIn();
    });
    // The server measures the remaining lifetime, independent of the device clock.
    setTimeout(signIn, Math.max(1000, window.SYNC.sessionMs));
    if ("BroadcastChannel" in window) {
      const channel = new BroadcastChannel("was-organizer");
      channel.onmessage = () => location.replace("/");
      document
        .getElementById("logout")
        .form.addEventListener("submit", () => channel.postMessage("logout"));
    }
  }
  const sample = document.getElementById("demo");
  const button = document.createElement("button");
  button.id = "refreshData";
  button.type = "button";
  button.setAttribute("aria-label", "Refresh data");
  button.setAttribute("aria-describedby", "syncStatus");
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 4v6h6M21 20v-6h-6M3 10a9 9 0 0 1 17-2M21 14a9 9 0 0 1-17 2"/>
  </svg>`;
  document.getElementById("print").before(button);

  const status = document.createElement("span");
  status.id = "syncStatus";
  status.setAttribute("role", "status");
  document.getElementById("overview").after(status);
  const clock = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  let busy = false;

  function updateStatus() {
    const { syncedAt, stale } = window.SYNC;
    button.disabled = busy || sample.checked;
    button.title = sample.checked ? "Sample data is fictional" : "Refresh data";
    button.setAttribute("aria-busy", String(busy && !sample.checked));
    status.hidden = sample.checked;
    if (sample.checked) return;
    const synced = new Date(syncedAt);
    status.title = "Last successful sync " + synced.toLocaleString() + ". Checks every 15 minutes.";
    status.classList.toggle("stale", stale);
    status.textContent = busy
      ? "Checking for updates…"
      : (stale ? "Refresh failed · " : "") + "Last synced " + clock.format(synced);
  }

  function reloadView() {
    const previous = { ...state };
    load();
    for (const key of ["region", "role", "band"]) {
      const options = document.getElementById(key).options;
      if ([...options].some((option) => option.value === previous[key])) state[key] = previous[key];
    }
    if (Object.hasOwn(data.countries, previous.country)) state.country = previous.country;
    state.regional = previous.regional;
    state.daily = previous.daily;
    render();
    drawTimeline();
  }

  async function refresh(manual) {
    if (busy) return;
    busy = true;
    updateStatus();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(manual ? endpoint + "?refresh=1" : endpoint, {
        cache: "no-store",
        mode: "same-origin",
        redirect: "error",
        signal: controller.signal,
      });
      if (organizer && [401, 403].includes(response.status)) {
        document.documentElement.hidden = true;
        location.replace("/admin");
        return;
      }
      if (!response.ok) throw new Error();
      const { summary, syncedAt, stale } = await response.json();
      if (
        stale !== false ||
        !Number.isFinite(Date.parse(syncedAt)) ||
        !summary?.total ||
        !summary.countries ||
        !summary.roles ||
        !summary.experience ||
        !Object.keys(summary.daily).length ||
        Object.hasOwn(summary, "groups") !== organizer ||
        (organizer && (!Array.isArray(summary.groups) || !summary.groups.length))
      )
        throw new Error();
      window.SNAPSHOT = summary;
      window.SYNC = { ...window.SYNC, syncedAt, stale: false };
      if (!sample.checked) reloadView();
    } catch {
      // Keep the last confirmed figures and sync time on screen.
      window.SYNC.stale = true;
    } finally {
      clearTimeout(timeout);
      busy = false;
      updateStatus();
    }
  }

  document.getElementById("about").addEventListener("click", () => {
    document.querySelector("#content p:last-child").textContent =
      "The dashboard reads ticket summaries from Google Sheets. It checks for updates every 15 minutes. " +
      "The sample is fictional. Map data comes from Natural Earth.";
  });
  button.addEventListener("click", () => refresh(true));
  sample.addEventListener("change", updateStatus);
  updateStatus();
  setInterval(() => refresh(false), 15 * 60 * 1000);
})();
