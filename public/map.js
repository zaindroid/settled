// The plan of the house as a flat map on a canvas: rooms, pins, and where the person is.
// Drawn like a white architectural plan on warm paper: hairline walls, soft shadows, one lime mark for
// "you". No room is filled with a colour, so a traced plan or a scan reads the same as the schematic.
// Tapping the map gives the place that was tapped, in metres on the plan.
import { el } from "./dom.js";

const PAPER = "#F4F2EA", INK = "#0B0B0D", LABEL = "#3F3D38", ACCENT = "#C6F200";
const PIN = { open: { fill: "#17171A", ring: ACCENT }, done: { fill: "#0B7A4B", ring: "#FFFFFF" }, hazard: { fill: "#6B675D", ring: "#FFFFFF" } };
const FONT = "system-ui, -apple-system, Segoe UI, sans-serif";

export function mountMap(box, outline, { onTap = null, height = 300 } = {}) {
  const canvas = el("canvas", { class: "map", role: "img", "aria-label": "Map of the house with the rooms and where you are" });
  box.replaceChildren(canvas);
  const pen = canvas.getContext("2d");
  let pins = [], position = null, route = null, trail = [], scale = 1, ox = 0, oy = 0;

  function fit() {
    const wide = Math.max(200, box.clientWidth || 320), ratio = window.devicePixelRatio || 1;
    const high = Math.min(height, Math.max(140, wide * outline.depth / outline.width));
    canvas.width = Math.round(wide * ratio); canvas.height = Math.round(high * ratio);
    canvas.style.width = `${wide}px`; canvas.style.height = `${high}px`;
    const pad = 18;
    scale = Math.min((wide - pad * 2) / outline.width, (high - pad * 2) / outline.depth);
    ox = (wide - outline.width * scale) / 2; oy = (high - outline.depth * scale) / 2;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    return [wide, high];
  }
  const X = (x) => ox + x * scale, Y = (y) => oy + y * scale;
  const pathOf = (points) => { pen.beginPath(); points.forEach(([x, y], k) => (k ? pen.lineTo(X(x), Y(y)) : pen.moveTo(X(x), Y(y)))); pen.closePath(); };

  function dots(wide, high) {
    pen.fillStyle = "rgba(23,23,26,.05)";
    for (let x = 13; x < wide; x += 23) for (let y = 13; y < high; y += 23) { pen.beginPath(); pen.arc(x, y, 0.7, 0, Math.PI * 2); pen.fill(); }
  }

  function label(room) {
    const xs = room.points.map((p) => p[0]), ys = room.points.map((p) => p[1]), roomW = (Math.max(...xs) - Math.min(...xs)) * scale;
    let size = Math.min(17, Math.max(11, Math.round(scale * 0.24))), text = room.name.toUpperCase();
    do { pen.font = `700 ${size}px ${FONT}`; } while (pen.measureText(text).width > roomW - 14 && --size >= 8);
    const active = position && position.room === room.id;
    pen.textAlign = "center"; pen.textBaseline = "middle";
    pen.fillStyle = active ? INK : LABEL;
    pen.fillText(text, X(room.at[0]), Y(room.at[1]) - (room.size ? size * 0.45 : 0));
    if (room.size && roomW > 54) { pen.font = `600 ${Math.max(10, size - 3)}px ${FONT}`; pen.fillStyle = active ? "rgba(11,11,13,.7)" : "rgba(63,61,56,.85)"; pen.fillText(room.size, X(room.at[0]), Y(room.at[1]) + size - 2); }
  }

  function pin(p) {
    const px = X(p.x), py = Y(p.y), look = PIN[p.kind] || PIN.hazard, important = p.kind === "open";
    pen.save(); pen.shadowColor = "rgba(23,23,26,.22)"; pen.shadowBlur = 5; pen.shadowOffsetY = 1.5;
    pen.beginPath(); pen.arc(px, py, important ? 6.5 : 5.5, 0, Math.PI * 2); pen.fillStyle = look.fill; pen.fill(); pen.restore();
    pen.beginPath(); pen.arc(px, py, important ? 6.5 : 5.5, 0, Math.PI * 2); pen.strokeStyle = look.ring; pen.lineWidth = important ? 2.5 : 2; pen.stroke();
    if (important) { pen.beginPath(); pen.arc(px, py, 12.5, 0, Math.PI * 2); pen.strokeStyle = "#0B0B0D"; pen.lineWidth = 1.5; pen.stroke(); }
    if (important && p.name) {
      const ly = Math.max(11, py - 17);
      pen.font = `700 13px ${FONT}`; pen.textAlign = "center"; pen.textBaseline = "middle";
      pen.lineWidth = 3.5; pen.strokeStyle = "rgba(251,250,246,.92)"; pen.strokeText(p.name, px, ly);
      pen.fillStyle = INK; pen.fillText(p.name, px, ly);
    }
  }

  function me(p) {
    const px = X(p.x), py = Y(p.y);
    const glow = pen.createRadialGradient(px, py, 0, px, py, 27);
    glow.addColorStop(0, "rgba(212,255,58,.32)"); glow.addColorStop(1, "rgba(212,255,58,0)");
    pen.beginPath(); pen.arc(px, py, 27, 0, Math.PI * 2); pen.fillStyle = glow; pen.fill();
    if (p.heading_deg != null) { // north is the back of the plan, the top of the map
      const h = p.heading_deg * Math.PI / 180;
      pen.beginPath(); pen.moveTo(px, py); pen.arc(px, py, 34, h - Math.PI / 2 - 0.42, h - Math.PI / 2 + 0.42); pen.closePath();
      pen.fillStyle = "rgba(23,23,26,.10)"; pen.fill();
    }
    pen.save(); pen.shadowColor = "rgba(23,23,26,.25)"; pen.shadowBlur = 7; pen.shadowOffsetY = 1.5;
    pen.beginPath(); pen.arc(px, py, 7.5, 0, Math.PI * 2); pen.fillStyle = ACCENT; pen.fill(); pen.restore();
    pen.beginPath(); pen.arc(px, py, 7.5, 0, Math.PI * 2); pen.strokeStyle = INK; pen.lineWidth = 2.5; pen.stroke();
  }

  function draw() {
    const [wide, high] = fit();
    pen.clearRect(0, 0, wide, high);
    pen.fillStyle = PAPER; pen.fillRect(0, 0, wide, high);
    dots(wide, high);
    const x0 = X(0), y0 = Y(0), w = outline.width * scale, d = outline.depth * scale;
    // the flat itself: white paper with a soft lift off the page
    pen.save(); pen.shadowColor = "rgba(23,23,26,.16)"; pen.shadowBlur = 24; pen.shadowOffsetY = 8;
    pen.beginPath(); pen.rect(x0, y0, w, d); pen.fillStyle = "#FFFFFF"; pen.fill(); pen.restore();
    pen.beginPath(); pen.rect(x0, y0, w, d); pen.strokeStyle = "#2B2A26"; pen.lineWidth = 3; pen.stroke();
    // rooms: hairline walls, a light band under them, no colour
    pen.lineJoin = "round";
    outline.rooms.forEach((room) => {
      const active = position && position.room === room.id;
      pathOf(room.points); pen.fillStyle = active ? "#ECF8C4" : "#FFFFFF"; pen.fill();
      pathOf(room.points); pen.strokeStyle = "#D9D5C9"; pen.lineWidth = 5; pen.stroke();
      pathOf(room.points); pen.strokeStyle = active ? "#0B0B0D" : "#5C5950"; pen.lineWidth = active ? 2 : 1.5; pen.stroke();
      label(room);
    });
    if (trail.length > 1) {
      pen.beginPath(); trail.forEach(([x, y], k) => (k ? pen.lineTo(X(x), Y(y)) : pen.moveTo(X(x), Y(y))));
      pen.setLineDash([2, 6]); pen.lineCap = "round"; pen.strokeStyle = "rgba(11,11,13,.45)"; pen.lineWidth = 2.5; pen.stroke(); pen.setLineDash([]);
    }
    for (const p of pins) pin(p);
    if (route) { // the way to walk: a dashed line through the doorways, with an arrow head at the end
      pen.beginPath(); route.forEach(([x, y], k) => (k ? pen.lineTo(X(x), Y(y)) : pen.moveTo(X(x), Y(y))));
      pen.setLineDash([8, 6]); pen.strokeStyle = "#16181D"; pen.lineWidth = 3; pen.lineJoin = "round"; pen.stroke(); pen.setLineDash([]);
      const [ax, ay] = route.at(-2), [bx, by] = route.at(-1), ang = Math.atan2(Y(by) - Y(ay), X(bx) - X(ax));
      pen.beginPath(); pen.moveTo(X(bx), Y(by)); pen.lineTo(X(bx) - 12 * Math.cos(ang - 0.45), Y(by) - 12 * Math.sin(ang - 0.45)); pen.lineTo(X(bx) - 12 * Math.cos(ang + 0.45), Y(by) - 12 * Math.sin(ang + 0.45)); pen.closePath(); pen.fillStyle = "#16181D"; pen.fill();
    }
    if (position) me(position);
  }

  /** The place on the plan under a pointer event, in metres, or null when it is outside the plan. */
  const placeOf = (event) => {
    const r = canvas.getBoundingClientRect(), x = (event.clientX - r.left - ox) / scale, y = (event.clientY - r.top - oy) / scale;
    return x >= 0 && y >= 0 && x <= outline.width && y <= outline.depth ? { x: +x.toFixed(2), y: +y.toFixed(2) } : null;
  };
  canvas.addEventListener("click", (event) => { const place = placeOf(event); if (place && onTap) onTap(place); });
  const watch = new ResizeObserver(() => draw());
  watch.observe(box);
  draw();
  return {
    setPins(list) { pins = list || []; draw(); },
    setRoute(points) { const next = points && points.length > 1 ? points : null; if (JSON.stringify(next) === JSON.stringify(route)) return; route = next; draw(); },
    setPosition(next, nextTrail) { position = next && !next.cleared ? next : null; if (nextTrail) trail = nextTrail; else if (position) { const last = trail.at(-1); if (!last || Math.hypot(last[0] - position.x, last[1] - position.y) >= 0.15) trail = [...trail.slice(-239), [position.x, position.y]]; } else trail = []; draw(); },
    placeOf, redraw: draw, stop: () => watch.disconnect(),
  };
}

/** One line saying where the person is and what is near them. */
export function whereText(position) {
  if (!position || position.cleared) return "";
  const room = position.roomName ? `In: ${position.roomName}.` : "Outside the rooms on the plan.";
  return position.near?.length ? `${room} Close by: ${position.near.map((n) => n.text).join("; ")}.` : room;
}
