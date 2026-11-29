// A flat plan -> a flat you can read in 3D, the way figure-kit draws rooms: a floor, walls cut low so the
// inside shows, a door between rooms that touch, the front door in the hallway, and a few pieces of
// furniture that say what each room is. Works on any plan this app has: the one drawn from the room list,
// a traced plan photo and a scan, because it only needs each room's outline.
//
// The flat plan stays what the 2D map, the pins and the position use. This is only how it is shown.

const r2 = (v) => Math.round(v * 100) / 100;
const WALL = 0.1, FLOOR = 0.06, DOOR = 0.85, FRONT = 1.0;
const TINT = [[/bath|shower|wc|toilet|bad/i, "#cfe3ee"], [/kitchen|küche/i, "#f1e6c8"], [/kids|bedroom|sleep|schlaf|gallery/i, "#dfe8d4"], [/living|studio|wohn|lounge/i, "#eedfcf"], [/hall|corridor|flur|entrance|entry/i, "#e3e3df"], [/terrace|balcony|garden/i, "#d9e7cf"]];
const tintOf = (name) => (TINT.find(([re]) => re.test(name)) || [null, "#ece8e0"])[1];
const isHall = (name) => /hall|corridor|flur|entrance|entry/i.test(name);

const edges = (pts) => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);
const len = ([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const signedArea = (pts) => pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/**
 * Where edge e of one room lies along an edge of another room: [from, to] in metres along e, or null.
 * Two edges touch when they are parallel, on the same line (within `tol`) and overlap.
 */
export function shared(e, f, tol = 0.6) {   // 0.6 m: a scan leaves the wall's own thickness between two rooms
  const [a, b] = e, L = len(e);
  if (L < 0.01 || len(f) < 0.01) return null;
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, n = [-uy, ux];
  const off = (p) => (p[0] - a[0]) * n[0] + (p[1] - a[1]) * n[1], along = (p) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
  if (Math.abs(off(f[0])) > tol || Math.abs(off(f[1])) > tol) return null;
  const lo = Math.max(0, Math.min(along(f[0]), along(f[1]))), hi = Math.min(L, Math.max(along(f[0]), along(f[1])));
  return hi - lo > 0.05 ? [lo, hi] : null;
}

/** Thin upright slabs along an edge, set inside the room, leaving out the given gaps ([from, to] along the edge). */
function wallPieces([a, b], inward, gaps, { t, h, z }) {
  const L = len([a, b]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, nx = inward[0] * t, ny = inward[1] * t;
  const keep = [];
  let at = 0;
  for (const [g0, g1] of [...gaps].sort((x, y) => x[0] - y[0])) { if (g0 > at + 0.05) keep.push([at, g0]); at = Math.max(at, g1); }
  if (L - at > 0.05) keep.push([at, L]);
  return keep.map(([s, e]) => {
    const p = [a[0] + ux * s, a[1] + uy * s], q = [a[0] + ux * e, a[1] + uy * e];
    return { shape: "prism", points: [p, q, [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]].map(([x, y]) => [r2(x), r2(y)]), z, h, look: "wall" };
  });
}

/** Simple furniture for a rectangular room, by what the room is called. Kept clear of the walls. */
function furniture(name, [x0, y0, x1, y1], z, wallH = 1.2) {
  const w = x1 - x0, d = y1 - y0, m = 0.2, out = [], box = (x, y, bw, bd, h, look = "light", zz = z) => out.push({ shape: "box", x: r2(x), y: r2(y), z: r2(zz), w: r2(bw), d: r2(bd), h: r2(h), look });
  if (w < 1.6 || d < 1.6) return out;
  const long = w >= d;
  if (/bath|shower|wc|toilet|bad/i.test(name)) {
    box(x0 + m, y0 + m, Math.min(0.9, w / 2.5), Math.min(0.9, d / 2.5), 0.12, "white");                        // shower tray
    out.push({ shape: "cylinder", x: r2(x1 - m - 0.25), y: r2(y0 + m + 0.3), z: r2(z), r: 0.2, h: 0.42, look: "white" }); // toilet
    box(x1 - m - 0.55, y1 - m - 0.45, 0.55, 0.45, 0.85, "white");                                              // basin
  } else if (/kitchen|küche/i.test(name) && !/living/i.test(name)) {
    if (long) box(x0 + m, y0 + m, Math.min(w - 2 * m, 2.6), 0.6, 0.9, "grey"); else box(x0 + m, y0 + m, 0.6, Math.min(d - 2 * m, 2.6), 0.9, "grey");
    if (w > 2.2 && d > 2.2) out.push({ shape: "cylinder", x: r2((x0 + x1) / 2), y: r2((y0 + y1) / 2 + 0.3), z: r2(z), r: 0.45, h: 0.74, look: "body" });
  } else if (/kids|bedroom|sleep|schlaf|gallery/i.test(name)) {
    const bw = Math.min(1.6, w - 2 * m), bd = Math.min(2.0, d - 2 * m);
    box((x0 + x1) / 2 - bw / 2, y0 + m, bw, bd, 0.45, "body");                                                // bed against the back wall
    box((x0 + x1) / 2 - bw / 2, y0 + m, bw, 0.12, 0.9, "grey");                                               // headboard
    if (w > bw + 1.2) box(x1 - m - 0.6, y1 - m - 0.6, 0.6, 0.6, Math.min(1.9, wallH - 0.05), "light");      // wardrobe, no higher than the walls
  } else if (/living|studio|wohn|lounge/i.test(name)) {
    const sw = Math.min(2.2, w - 2 * m);
    box(x0 + (w - sw) / 2, y0 + m, sw, 0.85, 0.42, "grey");                                                   // sofa
    box(x0 + (w - sw) / 2, y0 + m, sw, 0.2, 0.8, "grey");                                                     // its back
    if (d > 2.4) box((x0 + x1) / 2 - 0.5, y0 + m + 1.3, 1.0, 0.55, 0.42, "light");                          // low table
    if (/kitchen/i.test(name)) box(x1 - m - 0.6, y1 - m - Math.min(2.4, d - 2 * m), 0.6, Math.min(2.4, d - 2 * m), 0.9, "grey"); // kitchen run
    if (/studio/i.test(name) && w > 3.4) { const bw = 1.4; box(x1 - m - bw, y0 + m, bw, 2.0, 0.45, "body"); }
  } else if (/desk|office|work/i.test(name)) {
    box(x0 + m, y0 + m, Math.min(1.4, w - 2 * m), 0.7, 0.74, "light");
  }
  return out;
}

/**
 * The figure of a flat plan -> the same rooms built up in 3D. Parts keep their ids and names, so pins, labels
 * and highlights still find them. Options: `wallHeight` (default: low, so the inside shows), `furnish`.
 */
export function walled(figure, { wallHeight = null, furnish = true } = {}) {
  const rooms = figure.parts.filter((p) => p.id !== "base" && p.solids?.[0]?.points?.length >= 3);
  if (!rooms.length) return figure;
  const all = rooms.flatMap((p) => p.solids[0].points), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const h = wallHeight ?? r2(Math.min(1.3, Math.max(0.9, span * 0.11)));
  // each room's outline, counter-clockwise, so "inside" is always to the left of an edge
  const outline = new Map(rooms.map((p) => { const pts = p.solids[0].points.map(([x, y]) => [x, y]); return [p.id, signedArea(pts) < 0 ? pts.reverse() : pts]; }));
  const touching = (a, b) => { let best = null; for (const e of edges(outline.get(a.id))) for (const f of edges(outline.get(b.id))) { const s = shared(e, f); if (s && (!best || s[1] - s[0] > best.len)) best = { len: s[1] - s[0] }; } return best; };
  // doors: every room opens to the hallway when it touches it; any other room opens to its widest neighbour
  const hall = rooms.find((p) => isHall(p.name)), pairs = new Set(), key = (a, b) => [a, b].sort().join("|");
  for (const p of rooms) {
    if (p === hall) continue;
    const toHall = hall && touching(p, hall);
    if (toHall && toHall.len >= DOOR + 0.2) { pairs.add(key(p.id, hall.id)); continue; }
    const next = rooms.filter((q) => q !== p).map((q) => ({ q, t: touching(p, q) })).filter((x) => x.t && x.t.len >= DOOR + 0.2).sort((x, y) => (isHall(y.q.name) - isHall(x.q.name)) || (!!(hall && touching(y.q, hall)) - !!(hall && touching(x.q, hall))) || y.t.len - x.t.len)[0];
    if (next) pairs.add(key(p.id, next.q.id));
  }
  const parts = [];
  for (const p of rooms) {
    const pts = outline.get(p.id), solids = [{ shape: "prism", points: pts.map(([x, y]) => [r2(x), r2(y)]), z: 0, h: FLOOR, color: tintOf(p.name) }], z = FLOOR;
    let outer = null;
    for (const e of edges(pts)) {
      const L = len(e), inward = [-(e[1][1] - e[0][1]) / L, (e[1][0] - e[0][0]) / L], gaps = [];
      let onOther = false;
      for (const q of rooms) {
        if (q === p) continue;
        for (const f of edges(outline.get(q.id))) {
          const s = shared(e, f);
          if (!s) continue;
          onOther = true;
          // the same gap is cut on both sides of the wall: the middle of the shared part
          if (pairs.has(key(p.id, q.id)) && s[1] - s[0] >= DOOR + 0.2) { const c = (s[0] + s[1]) / 2; gaps.push([c - DOOR / 2, c + DOOR / 2]); }
        }
      }
      // the front door goes in a wall on the outside of the flat
      const on = (k, v) => Math.abs(e[0][k] - v) < 0.6 && Math.abs(e[1][k] - v) < 0.6, outside = on(0, minX) || on(0, maxX) || on(1, minY) || on(1, maxY);
      if (!onOther && p === hall && L >= FRONT + 0.4 && (!outer || (outside && !outer.outside) || (outside === outer.outside && L > outer.L))) outer = { e, L, outside };
      solids.push({ e, inward, gaps });
    }
    // the front door: the longest outside wall of the hallway
    for (const s of solids) if (s.e && outer && s.e === outer.e) s.gaps.push([outer.L / 2 - FRONT / 2, outer.L / 2 + FRONT / 2]);
    const walls = solids.filter((s) => s.e).flatMap((s) => wallPieces(s.e, s.inward, s.gaps, { t: WALL / 2 + 0.01, h, z }));
    const bx = pts.map((q) => q[0]), by = pts.map((q) => q[1]), rect = pts.length === 4 && pts.every((q, i) => { const n = pts[(i + 1) % 4]; return Math.abs(q[0] - n[0]) < 0.01 || Math.abs(q[1] - n[1]) < 0.01; });
    const inner = [Math.min(...bx) + WALL, Math.min(...by) + WALL, Math.max(...bx) - WALL, Math.max(...by) - WALL];
    const more = furnish && rect ? furniture(p.name, inner, z, h) : [];
    parts.push({ id: p.id, name: p.name, role: p.role || p.size || "", ...(p.size ? { size: p.size } : {}), solids: [solids[0], ...walls, ...more], labelAt: { x: r2(p.labelAt?.x ?? (inner[0] + inner[2]) / 2), y: r2(p.labelAt?.y ?? (inner[1] + inner[3]) / 2), z: r2(h + 0.35) } });
  }
  return { ...figure, units: figure.units || "m", defaults: { wall: WALL, wallHeight: h, floor: FLOOR }, parts };
}
