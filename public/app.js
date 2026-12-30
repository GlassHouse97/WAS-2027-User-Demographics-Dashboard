"use strict";
const $ = (id) => document.getElementById(id);
const text = (id, value) => {
  $(id).textContent = value;
};
const num = (n) => n.toLocaleString("en-US");
const pct = (n, total) => (total ? Math.round((n / total) * 100) + "%" : "–");
const registrations = (n) => num(n) + (n === 1 ? " registration" : " registrations");
const dayLabel = (day, long = false) =>
  new Date(day + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: long ? "long" : "short",
    day: "numeric",
    year: long ? "numeric" : undefined,
  });
const colors = ["#4868e5", "#12b5ab", "#9970e6", "#f3a450", "#4c9dd8", "#cd6499", "#73859c"];
const state = { region: "", country: "", role: "", band: "", regional: false, daily: false };
const map = createMap(selectCountry);
const modal = $("modal");
// The downloadable edition provides its own local workbook controls and data.
const demoKit = window.demoKit;
let data, days, trendIndex, drawCursor;

// Workbook labels are always text, never markup.
function node(tag, cls, label) {
  const el = document.createElement(tag);
  el.className = cls;
  if (label !== undefined) el.textContent = label;
  return el;
}
function progress(n, total) {
  const track = node("span", "track");
  const fill = node("span", "");
  fill.style.width = (total ? (n / total) * 100 : 0) + "%";
  track.append(fill);
  return track;
}
function pressed(id, value) {
  $(id).setAttribute("aria-pressed", !!value);
}
function choose(id, items, placeholder) {
  $(id).replaceChildren(new Option(placeholder, ""), ...items.map((item) => new Option(item, item)));
  $(id).onchange = () => {
    if (id === "region") state.country = "";
    state[id] = $(id).value;
    render();
  };
}
function selectCountry(code) {
  state.country = state.country === code ? "" : code;
  state.region = "";
  render();
}
function reset() {
  Object.assign(state, { region: "", country: "", role: "", band: "" });
  map.reset();
  render();
}
function load() {
  const sample = $("demo")?.checked;
  data = demoKit?.summary ?? (sample ? SAMPLE : SNAPSHOT);
  const end = Object.keys(data.daily).at(-1);
  text(
    "asOf",
    demoKit?.caption ??
      (sample ? "Sample audience · Fictional registrations" : "Ticket sales through " + dayLabel(end, true)),
  );
  text("total", num(data.total));
  text("countries", num(Object.keys(data.countries).filter((c) => c !== "ZZ").length));
  text("organizations", num(data.organizations));
  $("median").replaceChildren(data.median === null ? "–" : num(data.median));
  if (data.median !== null) $("median").append(node("small", "", " yrs"));
  $("filters").hidden = !data.groups;
  $("overview").hidden = !!data.groups;
  $("status").hidden = !data.groups;
  choose(
    "region",
    [...new Set(Object.values(data.countries).map((c) => c.region))].sort(),
    "All regions",
  );
  choose("role", Object.keys(data.roles), "All roles");
  choose(
    "band",
    Object.keys(data.experience).filter((b) => data.experience[b]),
    "All experience levels",
  );
  state.regional = false;
  state.daily = false;
  reset();
  buildDays();
}

// Each linked chart keeps the other two filters. This makes the next choice visible.
// The shared ticket snapshot has only independent totals and cannot be joined here.
function facets() {
  if (!data.groups)
    return { places: data.countries, roles: data.roles, bands: data.experience, total: data.total };
  const places = {},
    roles = Object.create(null),
    bands = Object.fromEntries(Object.keys(data.experience).map((b) => [b, 0]));
  let total = 0;
  for (const [code, role, band, n] of data.groups) {
    const place = data.countries[code];
    const here =
      (!state.country || state.country === code) && (!state.region || state.region === place.region);
    const job = !state.role || state.role === role;
    const level = !state.band || state.band === band;
    if (job && level) {
      places[code] ??= { ...place, count: 0 };
      places[code].count += n;
    }
    if (here && level) roles[role] = (roles[role] || 0) + n;
    if (here && job) bands[band] += n;
    if (here && job && level) total += n;
  }
  return { places, roles, bands, total };
}
function render() {
  const returnFocus = document.activeElement?.dataset.focus;
  const { places, roles, bands, total } = facets();
  if (data.groups) {
    const active = [data.countries[state.country]?.name || state.region, state.role, state.band].filter(
      Boolean,
    );
    for (const key of ["region", "role", "band"]) {
      $(key).value = state[key];
      $(key).classList.toggle("active", !!state[key]);
    }
    $("reset").disabled = !active.length;
    $("status").replaceChildren(
      node("b", "", demoKit?.label ?? ($("demo").checked ? "Fictional sample" : "Organizer view")),
      num(total) +
        " of " +
        registrations(data.total) +
        (active.length ? " · " + active.join(" · ") : "") +
        (total === 0
          ? ". No matches. Clear a filter to try again."
          : ". The totals above and timeline cover the full event."),
    );
    if (demoKit && !active.length) demoKit.showStatus();
  }
  drawLocations(places);
  drawRoles(roles);
  drawExperience(bands);
  if (returnFocus) {
    const target = [...document.querySelectorAll("main [data-focus]")].find(
      (b) => b.dataset.focus === returnFocus,
    );
    target?.focus({ preventScroll: true });
  }
}

function drawLocations(places) {
  const selected = state.country || state.region;
  const activeCodes = selected
    ? new Set(
        Object.keys(places).filter((k) => k === state.country || places[k].region === state.region),
      )
    : null;
  map.update(places, activeCodes);
  const total = Object.values(places).reduce((n, p) => n + p.count, 0);
  const highlighted = [...(activeCodes || [])].reduce((n, k) => n + places[k].count, 0);
  const unmapped = Object.keys(places).reduce(
    (n, k) => n + (Number.isFinite(WORLD[k]?.x) ? 0 : places[k].count),
    0,
  );
  pressed("byCountry", !state.regional);
  pressed("byRegion", state.regional);
  document.querySelector(".clearPlace").hidden = !selected;
  text(
    "mapNote",
    !total
      ? "No locations match these filters."
      : selected
        ? (data.countries[state.country]?.name || state.region) +
          " · " +
          registrations(highlighted) +
          " (" +
          pct(highlighted, total) +
          ")"
        : unmapped
          ? registrations(unmapped) + " without a map location."
          : "Select a country to see its share of registrations.",
  );
  const grouped = new Map();
  for (const [code, p] of Object.entries(places)) {
    const key = state.regional ? p.region : code;
    grouped.set(key, (grouped.get(key) || 0) + p.count);
  }
  const name = (key) => (state.regional ? key : places[key].name);
  const entries = [...grouped].sort(([a, n], [b, m]) => m - n || name(a).localeCompare(name(b)));
  function row([key, count]) {
    const selected = (state.regional ? state.region : state.country) === key;
    const btn = node("button", "place" + (selected ? " chosen" : ""));
    btn.dataset.focus = "location-" + key;
    btn.setAttribute("aria-pressed", selected);
    const line = node("span", "place-line");
    if (!state.regional) {
      if (places[key].flag) {
        const flag = node("img", "flag");
        flag.alt = "";
        flag.src = demoKit
          ? DEMO_FLAGS[key.toLowerCase()]
          : "assets/flags/" + key.toLowerCase() + ".svg";
        line.append(flag);
      } else line.append(node("span", "code", key === "ZZ" ? "–" : key));
      btn.onpointerenter = () => map.hover(key, false);
      btn.onpointerleave = map.clearHover;
    }
    line.append(
      node("span", "name", name(key)),
      node("b", "", num(count)),
      node("span", "share", pct(count, total)),
    );
    btn.append(line, progress(count, total));
    btn.onclick = () => {
      if (modal.open) modal.close();
      if (!state.regional) return selectCountry(key);
      state.region = selected ? "" : key;
      state.country = "";
      render();
    };
    return btn;
  }
  const limit = entries.length === 5 ? 5 : 4;
  $("places").replaceChildren(...entries.slice(0, limit).map(row));
  if (!entries.length) $("places").append(node("p", "note", "No matching locations."));
  const more = entries.length > limit;
  $("allPlaces").hidden = !more;
  $("allPlaces").onclick = () =>
    showDialog(state.regional ? "All regions" : "All countries", entries.map(row));
  const unit = grouped.has(state.regional ? "Unmapped" : "ZZ")
    ? "location"
    : state.regional
      ? "region"
      : "country";
  const plural = unit === "country" ? "countries" : unit + "s";
  text(
    "locationTotal",
    more
      ? "Top " + limit + " of " + entries.length + " " + plural
      : registrations(total) + " · " + entries.length + " " + (entries.length === 1 ? unit : plural),
  );
}
function toggle(key, label) {
  state[key] = state[key] === label ? "" : label;
  render();
}
function detail(label, n, total) {
  return label + " · " + num(n) + " of " + registrations(total) + " (" + pct(n, total) + ")";
}
function drawRoles(counts) {
  const labels = Object.keys(data.roles).filter((r) => counts[r] || state.role === r);
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const selected = state.role;
  $("clearRole").hidden = !selected;
  $("donut").replaceChildren();
  $("roles").replaceChildren();
  let offset = 0;
  function center(label) {
    $("donutCenter").replaceChildren(
      node("b", "", label ? pct(counts[label] || 0, total) : num(total)),
      label ? "of group" : total === 1 ? "registration" : "registrations",
    );
  }
  center(selected);
  for (const label of labels) {
    const n = counts[label] || 0;
    const color = colors[Object.keys(data.roles).indexOf(label) % colors.length];
    const active = label === selected;
    const span = total ? (n / total) * 100 : 0;
    const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    const gap = labels.length > 1 ? Math.min(0.7, span * 0.12) : 0;
    for (const [key, value] of Object.entries({
      cx: 60,
      cy: 60,
      r: 48,
      fill: "none",
      pathLength: 100,
      stroke: color,
      "stroke-width": 20,
      "stroke-dasharray": span - gap + " 100",
      "stroke-dashoffset": -offset,
      opacity: selected && !active ? 0.32 : 1,
    }))
      circle.setAttribute(key, value);
    offset += span;
    $("donut").append(circle);
    const btn = node("button", "role-row" + (active ? " chosen" : ""));
    btn.dataset.focus = "role-" + label;
    btn.setAttribute("aria-pressed", active);
    const dot = node("span", "dot");
    dot.style.background = color;
    btn.append(
      dot,
      node("span", "", label),
      node("b", "", num(n)),
      node("span", "share", pct(n, total)),
    );
    for (const target of [btn, circle]) {
      target.onclick = () => toggle("role", label);
      target.onpointerenter = () => center(label);
      target.onpointerleave = () => center(selected);
    }
    $("roles").append(btn);
  }
  text(
    "roleNote",
    selected
      ? detail(selected, counts[selected] || 0, total)
      : total
        ? demoKit
          ? "One role group per registration."
          : "Each job title is counted in one group using keywords."
        : "No roles match these filters.",
  );
}
function drawExperience(counts) {
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const selected = state.band;
  $("clearBand").hidden = !selected;
  $("experience").replaceChildren();
  for (const [label, n] of Object.entries(counts)) {
    const btn = node("button", "bar-row" + (selected === label ? " chosen" : ""));
    btn.dataset.focus = "band-" + label;
    btn.append(
      node("span", "", label),
      progress(n, total),
      node("b", "", num(n)),
      node("span", "share", pct(n, total)),
    );
    btn.setAttribute("aria-pressed", selected === label);
    btn.onclick = () => toggle("band", label);
    btn.disabled = !n && selected !== label;
    $("experience").append(btn);
  }
  const known = total - (counts["Not reported"] || 0);
  text(
    "bandNote",
    selected
      ? detail(selected, counts[selected], total)
      : known
        ? num(counts["0–2 years"]) + " of " + num(known) + " reported fewer than 3 years of experience."
        : "No reported experience matches these filters.",
  );
}

function buildDays() {
  days = [];
  let running = 0;
  const dates = Object.keys(data.daily);
  const end = Date.parse(dates.at(-1));
  for (let stamp = Date.parse(dates[0]); stamp <= end; stamp += 86400000) {
    const day = new Date(stamp).toISOString().slice(0, 10);
    const n = data.daily[day] || 0;
    running += n;
    days.push({ day, n, running });
  }
  drawTimeline();
}
function drawTimeline() {
  if (!days) return;
  pressed("daily", state.daily);
  pressed("cumulative", !state.daily);
  const svg = $("plot");
  const w = svg.clientWidth,
    h = svg.clientHeight;
  if (!w) return;
  const values = days.map((d) => (state.daily ? d.n : d.running));
  const max = Math.max(...values, 1);
  const base = 10 ** Math.floor(Math.log10(Math.max(1, max / 4)));
  const step = base * [1, 2, 2.5, 5, 10].find((n) => Number.isInteger(n * base) && n * base >= max / 4);
  const top = step * Math.ceil(max / step);
  const left = 40,
    right = w - 28,
    bottom = h - 28,
    span = right - left;
  const unit = span / Math.max(1, days.length - 1 + (state.daily ? 1 : 0));
  const x = (i) =>
    days.length === 1 ? (left + right) / 2 : left + unit * (i + (state.daily ? 0.5 : 0));
  const y = (n) => bottom - ((bottom - 12) * n) / top;
  const points = values.map((n, i) => [x(i), y(n)]);
  const chunks = [
    '<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#4972ec" stop-opacity=".2"/><stop offset="1" stop-color="#4972ec" stop-opacity=".01"/></linearGradient></defs>',
  ];
  for (let n = 0; n <= top; n += step) {
    chunks.push(
      '<path stroke="#e5ebf4" stroke-dasharray="4 4" d="M' +
        left +
        " " +
        y(n) +
        "H" +
        right +
        '"/><text x="' +
        (left - 10) +
        '" y="' +
        (y(n) + 4) +
        '" text-anchor="end">' +
        num(n) +
        "</text>",
    );
  }
  const spacing = Math.ceil((days.length - 1) / Math.max(1, Math.floor(span / 78))) || 1;
  days.forEach(({ day }, i) => {
    if (i === days.length - 1 || (!(i % spacing) && i <= days.length - 1 - spacing))
      chunks.push(
        '<text x="' + x(i) + '" y="' + (h - 4) + '" text-anchor="middle">' + dayLabel(day) + "</text>",
      );
  });
  if (!state.daily) {
    const d = "M" + points.join("L");
    chunks.push(
      '<path d="' +
        d +
        "V" +
        bottom +
        "H" +
        x(0) +
        'Z" fill="url(#fill)"/><path d="' +
        d +
        '" fill="none" stroke="#4367df" stroke-linejoin="round" stroke-width="3"/>',
    );
    if (days.length <= 35)
      for (const [px, py] of points)
        chunks.push(
          '<circle cx="' +
            px +
            '" cy="' +
            py +
            '" r="4.5" fill="#4367df" stroke="white" stroke-width="2"/>',
        );
  } else {
    const size = Math.min(42, unit * 0.64);
    for (const [px, py] of points)
      chunks.push(
        '<rect x="' +
          (px - size / 2) +
          '" y="' +
          py +
          '" width="' +
          size +
          '" height="' +
          (bottom - py) +
          '" fill="#4e70e7" rx="3"/>',
      );
  }
  svg.innerHTML =
    chunks.join("") +
    '<g id="cursor" visibility="hidden"><path stroke="#6988f5" stroke-dasharray="3 3" d="M0 0V' +
    bottom +
    '"/><circle r="5" fill="#244ed4" stroke="white" stroke-width="2"/></g>';
  trendIndex = days.length - 1;
  const box = $("timeline"),
    tip = $("timeTip");
  tip.hidden = true;
  drawCursor = (i) => {
    trendIndex = i;
    const { day, n, running } = days[i];
    const [px, py] = points[i];
    $("cursor").setAttribute("transform", "translate(" + px + " 0)");
    $("cursor").setAttribute("visibility", "visible");
    $("cursor").lastChild.setAttribute("cy", py);
    tip.replaceChildren(
      node("strong", "", dayLabel(day, true)),
      num(n) + " that day · " + num(running) + " total",
    );
    tip.hidden = false;
    tip.style.left = Math.max(0, Math.min(px - tip.offsetWidth / 2, w - tip.offsetWidth)) + "px";
    tip.style.top = (py < 64 ? py + 12 : py - tip.offsetHeight - 10) + "px";
  };
  box.onpointermove = box.onclick = (e) =>
    drawCursor(
      Math.max(
        0,
        Math.min(
          days.length - 1,
          Math.round((e.clientX - svg.getBoundingClientRect().left - x(0)) / unit),
        ),
      ),
    );
  box.onfocus = () => drawCursor(trendIndex);
  box.onblur = box.onpointerleave = () => {
    tip.hidden = true;
    $("cursor").setAttribute("visibility", "hidden");
  };
  box.onkeydown = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      drawCursor(Math.min(days.length - 1, Math.max(0, trendIndex + (e.key === "ArrowLeft" ? -1 : 1))));
    }
  };
  const peak = days.reduce((a, b) => (a.n >= b.n ? a : b));
  const tie = days.filter((d) => d.n === peak.n).length;
  text(
    "trendNote",
    days.length === 1
      ? registrations(peak.n) + " on " + dayLabel(peak.day, true) + "."
      : "The busiest " +
          (tie === 1
            ? "day was " + dayLabel(peak.day, true) + ", with " + registrations(peak.n)
            : tie + " days each had " + registrations(peak.n)) +
          ". The timeline includes all registrations.",
  );
}
function showDialog(title, children) {
  text("modalTitle", title);
  $("content").replaceChildren(...children);
  modal.showModal();
  modal.scrollTop = 0;
}
$("about").onclick = () => {
  const sections = demoKit?.about ?? [
    [
      "What counts as a registration?",
      "Each positive ticket sale with a customer name counts once. Blank names are skipped. Repeat purchases count separately, so registrations may differ from unique attendees. The date is the latest qualifying sale.",
    ],
    [
      "How are the groups defined?",
      "Countries reflect the country entered at checkout. Regions group them by continent. Organizations count distinct company entries after removing blanks and common placeholders. Variations in spelling may count separately.",
    ],
    [
      "Roles and experience",
      "Keyword rules group each job title once, so some classifications may be imperfect. Experience is measured in years of analytics work. Zero counts as a response. The median uses reported numeric values only.",
    ],
    [
      "How to explore",
      data.groups
        ? "Use the filters together or select marks on the charts. The count above the map shows all matches. Each chart keeps the other two filters so you can compare alternatives. The four headline figures and timeline are always event totals."
        : "Choose a country, region, role or experience band to see its share. Each breakdown is separate to avoid revealing how an individual answered other questions. Switch on sample data to try combined filters.",
    ],
    [
      "Data sources",
      "The summit team refreshes the ticket snapshot from an Excel export. The sample is entirely fictional. No purchaser names, employers, payment amounts or original job titles are displayed. Map data comes from Natural Earth.",
    ],
  ];
  showDialog(
    "About the data",
    sections.flatMap(([title, copy]) => [node("h3", "", title), node("p", "", copy)]),
  );
};
if (!demoKit) $("demo").onchange = load;
$("reset").onclick = reset;
$("byCountry").onclick = () => {
  state.regional = false;
  render();
};
$("byRegion").onclick = () => {
  state.regional = true;
  render();
};
$("clearRole").onclick = () => toggle("role", "");
$("clearBand").onclick = () => toggle("band", "");
document.querySelector(".clearPlace").onclick = () => {
  state.country = state.region = "";
  render();
};
$("daily").onclick = () => {
  state.daily = true;
  drawTimeline();
};
$("cumulative").onclick = () => {
  state.daily = false;
  drawTimeline();
};
$("closeModal").onclick = () => modal.close();
modal.onclick = (e) => {
  if (e.target === modal) modal.close();
};
$("print").onclick = () => window.print();
window.addEventListener("beforeprint", drawTimeline);
window.addEventListener("afterprint", drawTimeline);
new ResizeObserver(drawTimeline).observe($("plot"));
if (demoKit || window.SNAPSHOT) {
  load();
} else {
  $("about").hidden = $("print").hidden = true;
  text("asOf", "Registration data is unavailable");
  const panel = node("section", "card unavailable");
  const retry = node("a", "", "Try again");
  retry.href = location.pathname;
  panel.append(node("p", "", "We couldn’t load the ticket summary."), retry);
  document.querySelector("main").replaceChildren(panel);
}
