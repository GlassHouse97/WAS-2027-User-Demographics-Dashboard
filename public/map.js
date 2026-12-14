// The map is bundled so visitors never send coordinates to a third party.
function createMap(onSelect) {
  const svg = document.getElementById("map");
  const terrain = document.getElementById("terrain");
  const markers = document.getElementById("markers");
  const tip = document.getElementById("tip");
  const full = document.getElementById("bigMap");
  const expand = document.getElementById("expand");
  const card = document.getElementById("mapCard");
  const home = document.getElementById("home");
  const zoomIn = document.getElementById("zoomIn");
  const zoomOut = document.getElementById("zoomOut");
  const width = 1080,
    height = 429;
  let scale = 1,
    x = 0,
    y = 0,
    drag,
    moved,
    locations = {},
    selected;
  const paths = {};
  const lines = document.createElementNS("http://www.w3.org/2000/svg", "g");
  markers.before(lines);
  const markerNodes = new Map();

  function element(parent, name, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    parent.append(node);
    return node;
  }
  for (const [code, { d }] of Object.entries(WORLD)) {
    if (d) paths[code] = element(terrain, "path", { d, "data-id": code, "fill-rule": "evenodd" });
  }

  function clearHover() {
    tip.hidden = true;
    for (const node of svg.querySelectorAll(".hot")) node.classList.remove("hot");
  }

  function hover(code, showTip = true) {
    clearHover();
    if (!locations[code]) return;
    const point = markerNodes.get(code);
    paths[code]?.classList.add("hot");
    point?.classList.add("hot");
    if (!showTip || !point) return;
    const { name, count } = locations[code];
    const title = document.createElement("strong");
    title.textContent = name;
    tip.replaceChildren(title, count + (count === 1 ? " registration" : " registrations"));
    tip.hidden = false;
    const box = point.getBoundingClientRect();
    const frame = tip.parentNode.getBoundingClientRect();
    const left = box.left + (box.width - tip.offsetWidth) / 2 - frame.left;
    tip.style.left = Math.min(frame.width - tip.offsetWidth, Math.max(0, left)) + "px";
    tip.style.top =
      (box.top - frame.top < tip.offsetHeight
        ? box.bottom - frame.top
        : box.top - frame.top - tip.offsetHeight) + "px";
  }

  function refreshView() {
    clearHover();
    x = Math.max(0, Math.min(width - width / scale, x));
    y = Math.max(0, Math.min(height - height / scale, y));
    svg.setAttribute("viewBox", [x, y, width / scale, height / scale].join(" "));
    svg.classList.toggle("zoomed", scale > 1);
    zoomOut.disabled = scale === 1;
    zoomIn.disabled = scale >= 12;
    const pixels = Math.min(svg.clientWidth / width, svg.clientHeight / height) || 1;
    const factor = Math.min(1.25, Math.max(0.67, pixels / 0.68)) / (pixels * scale);
    const occupied = [];
    lines.replaceChildren();
    for (const [code, point] of markerNodes) {
      const pos = WORLD[code];
      const radius = (+point.querySelector(".disc").getAttribute("r") + 2) * factor;
      let cx = pos.x,
        cy = pos.y;
      // In a dense cluster, offset labels just enough to keep counts legible.
      // Leave the country polygons in place and draw a line back to the anchor.
      for (let i = 0; i < 210; i++) {
        if (
          cx >= radius &&
          cy >= radius &&
          cx <= width - radius &&
          cy <= height - radius &&
          occupied.every((o) => Math.hypot(cx - o.cx, cy - o.cy) >= radius + o.radius)
        )
          break;
        const distance = radius * Math.sqrt(i + 1) * 0.35;
        cx = pos.x + Math.cos(i * 2.4) * distance;
        cy = pos.y + Math.sin(i * 2.4) * distance;
      }
      if (Math.hypot(cx - pos.x, cy - pos.y) > radius) {
        element(lines, "line", {
          x1: pos.x,
          y1: pos.y,
          x2: cx,
          y2: cy,
          stroke: "#3156bf",
          "stroke-width": 1.6 * factor,
        });
        element(lines, "circle", { cx: pos.x, cy: pos.y, r: 2.5 * factor, fill: "#3156bf" });
      }
      occupied.push({ cx, cy, radius });
      point.setAttribute("transform", "translate(" + cx + " " + cy + ") scale(" + factor + ")");
    }
  }

  function update(data, activeCodes) {
    locations = data;
    selected = activeCodes;
    const focused = document.activeElement?.dataset?.id;
    markerNodes.clear();
    markers.replaceChildren();
    for (const [code, path] of Object.entries(paths)) {
      path.setAttribute(
        "class",
        !locations[code] ? "" : selected && !selected.has(code) ? "covered faded" : "covered",
      );
    }
    const ordered = Object.keys(data).sort((a, b) => data[b].count - data[a].count);
    for (const code of ordered) {
      const { count, name } = data[code];
      if (!Number.isFinite(WORLD[code]?.x) || !Number.isFinite(WORLD[code]?.y)) continue;
      const dim = selected && !selected.has(code);
      const label = name + ", " + count + (count === 1 ? " registration" : " registrations");
      const point = element(markers, "g", {
        "data-id": code,
        role: "button",
        tabindex: 0,
        "aria-label": label,
        "aria-pressed": Boolean(selected && !dim),
        opacity: dim ? 0.39 : 1,
      });
      const r =
        ordered.length > 6
          ? Math.min(16, 10 + Math.sqrt(count) * 0.75)
          : Math.min(22, 12 + Math.sqrt(count) * 1.9);
      element(point, "circle", { r: r + 5, class: "halo" });
      element(point, "circle", { r, class: "disc" });
      const text = element(point, "text", { y: 0.5 });
      text.textContent = count.toLocaleString("en-US");
      text.style.fontSize =
        Math.min(ordered.length > 6 ? 12 : 15, (r * 3) / text.textContent.length) + "px";
      markerNodes.set(code, point);
    }
    refreshView();
    if (focused && document.hasFocus()) markerNodes.get(focused)?.focus({ preventScroll: true });
  }

  function zoom(next) {
    const centerX = x + width / scale / 2,
      centerY = y + height / scale / 2;
    scale = Math.max(1, Math.min(12, next));
    x = centerX - width / scale / 2;
    y = centerY - height / scale / 2;
    refreshView();
  }
  zoomIn.onclick = () => zoom(scale * 1.65);
  zoomOut.onclick = () => zoom(scale / 1.65);
  home.onclick = () => zoom(1);

  const id = (event) => event.target.closest("[data-id]")?.dataset.id;
  svg.addEventListener("pointerover", (e) => {
    if (!drag && e.pointerType !== "touch") hover(id(e));
  });
  svg.addEventListener("pointerout", clearHover);
  svg.addEventListener("focusin", (e) => hover(id(e)));
  svg.addEventListener("focusout", clearHover);
  svg.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (locations[id(e)]) onSelect(id(e));
    }
  });
  svg.addEventListener("click", (e) => {
    if (!moved && locations[id(e)]) onSelect(id(e));
    moved = false;
  });
  svg.addEventListener("pointerdown", (e) => {
    moved = false;
    if (scale <= 1 || e.button !== 0) return;
    drag = { x, y, startX: e.clientX, startY: e.clientY, pointer: e.pointerId };
  });
  svg.addEventListener("pointermove", (e) => {
    if (!drag || drag.pointer !== e.pointerId) return;
    const dx = e.clientX - drag.startX,
      dy = e.clientY - drag.startY;
    if (!moved && Math.hypot(dx, dy) < 4) return;
    svg.setPointerCapture(e.pointerId);
    svg.classList.add("dragging");
    moved = true;
    x = drag.x - dx / svg.getScreenCTM().a;
    y = drag.y - dy / svg.getScreenCTM().d;
    refreshView();
  });
  function finish() {
    drag = null;
    svg.classList.remove("dragging");
  }
  window.addEventListener("pointerup", finish);
  window.addEventListener("pointercancel", finish);

  function setExpanded(value) {
    expand.setAttribute("aria-label", (expand.title = value ? "Close expanded map" : "Expand map"));
    expand.querySelector("use").setAttribute("href", value ? "#i-close" : "#i-expand");
    refreshView();
    expand.focus({ preventScroll: true });
  }
  const parent = card.parentNode;
  expand.onclick = () => {
    if (full.open) return full.close();
    full.append(card);
    full.showModal();
    setExpanded(true);
  };
  full.onclose = () => {
    parent.prepend(card);
    setExpanded(false);
  };
  full.onclick = (e) => {
    if (e.target === full) full.close();
  };
  new ResizeObserver(refreshView).observe(svg);
  return { update, hover, clearHover, reset: () => zoom(1) };
}
