// Live navigation inside a flat: a walking route from where the person is to where they need to be, and
// the one sentence to say right now. Plain geometry over the plan, so it works the same on a plan drawn
// from a room list, a plan photo or a LiDAR scan, and it is recomputed on every position.
//
//   doorways(figure)             rooms that touch, and the point where one walks from one into the other
//   routeTo(figure, from, to)    {points: [[x, y]…], rooms: [name…], metres}
//   nextMove(route, heading)     {say, metres, turn, arrived}
import { inside } from "../twin/plan.mjs";

const rooms = (figure) => figure.parts.filter((p) => p.id !== "base");
const edges = (pts) => pts.map((p, i) => [p, pts[(i + 1) % pts.length]]);
const centre = (r) => [r.labelAt.x, r.labelAt.y];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const roomAt = (figure, [x, y]) => rooms(figure).find((r) => inside([x, y], r.solids[0].points)) || rooms(figure).slice().sort((a, b) => dist(centre(a), [x, y]) - dist(centre(b), [x, y]))[0] || null;

/** Where two rooms share a stretch of wall at least `minWidth` metres long: the middle of that stretch is taken as the way through. */
export function doorways(figure, { gap = 0.35, minWidth = 0.6 } = {}) {
  const list = rooms(figure), out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    let best = null;
    for (const [a1, a2] of edges(list[i].solids[0].points)) for (const [b1, b2] of edges(list[j].solids[0].points)) {
      const ax = a2[0] - a1[0], ay = a2[1] - a1[1], len = Math.hypot(ax, ay);
      if (len < minWidth) continue;
      const ux = ax / len, uy = ay / len, off = (p) => Math.abs((p[0] - a1[0]) * -uy + (p[1] - a1[1]) * ux), along = (p) => (p[0] - a1[0]) * ux + (p[1] - a1[1]) * uy;
      if (off(b1) > gap || off(b2) > gap) continue;                       // the two walls are not the same line
      const lo = Math.max(0, Math.min(along(b1), along(b2))), hi = Math.min(len, Math.max(along(b1), along(b2)));
      if (hi - lo >= minWidth && (!best || hi - lo > best.width)) { const m = (lo + hi) / 2; best = { width: hi - lo, at: [+(a1[0] + ux * m).toFixed(2), +(a1[1] + uy * m).toFixed(2)] }; }
    }
    if (best) out.push({ a: list[i].id, b: list[j].id, at: best.at, width: +best.width.toFixed(2) });
  }
  // a room that touches nothing (a scan with a gap) is joined to the nearest room, so there is always a way
  for (const r of list) if (list.length > 1 && !out.some((d) => d.a === r.id || d.b === r.id)) {
    const near = list.filter((x) => x !== r).sort((x, y) => dist(centre(x), centre(r)) - dist(centre(y), centre(r)))[0], c1 = centre(r), c2 = centre(near);
    out.push({ a: r.id, b: near.id, at: [+((c1[0] + c2[0]) / 2).toFixed(2), +((c1[1] + c2[1]) / 2).toFixed(2)], width: 0, guessed: true });
  }
  return out;
}

/** The walking route from one point to another, through the doorways between the rooms on the way. */
export function routeTo(figure, from, to) {
  const start = roomAt(figure, from), end = roomAt(figure, to);
  if (!start || !end) return null;
  const doors = doorways(figure), byId = new Map(rooms(figure).map((r) => [r.id, r]));
  // fewest rooms first (breadth first), which in a flat is also the way a person would walk
  const prev = new Map([[start.id, null]]), queue = [start.id];
  while (queue.length && !prev.has(end.id)) { const id = queue.shift(); for (const d of doors) { const next = d.a === id ? d.b : d.b === id ? d.a : null; if (next && !prev.has(next)) { prev.set(next, { from: id, at: d.at }); queue.push(next); } } }
  const through = [], names = [end.name];
  for (let id = end.id; prev.get(id); id = prev.get(id).from) { through.unshift(prev.get(id).at); names.unshift(byId.get(prev.get(id).from).name); }
  const points = [from, ...(prev.has(end.id) ? through : []), to].map(([x, y]) => [+x.toFixed(2), +y.toFixed(2)]);
  return { points, rooms: names, metres: +points.slice(1).reduce((s, p, i) => s + dist(points[i], p), 0).toFixed(1), doors: through.length };
}

const side = (deg) => (deg > 0 ? "right" : "left");
const metresWord = (m) => (m < 1.5 ? "one step" : `${Math.round(m)} metres`);
// "Turn left, then walk 3 metres": the turn first, because that is what a person does first
const lead = (turn) => (turn == null ? "" : Math.abs(turn) > 155 ? "Turn around. " : Math.abs(turn) >= 25 ? `Turn ${Math.abs(turn) < 65 ? "slightly " : ""}${side(turn)}. ` : "");
const where = (turn) => (turn == null ? "away" : Math.abs(turn) < 25 ? "straight ahead" : Math.abs(turn) > 155 ? "behind you" : `to your ${side(turn)}`);

/** The sentence for this moment. `heading` is where the phone points, in degrees, 0 = the back of the plan; without it no left or right is said. */
export function nextMove(route, { heading = null, target = "it", arriveAt = 0.9 } = {}) {
  if (!route) return null;
  // standing in a doorway: that waypoint is done, the next one counts
  if (route.points.length > 2 && dist(route.points[0], route.points[1]) < 0.7) route = { ...route, points: [route.points[0], ...route.points.slice(2)], rooms: route.rooms.slice(1), doors: route.doors - 1 };
  const [here, next] = route.points, last = route.points.length === 2, leg = dist(here, next);
  if (last && leg <= arriveAt) return { say: `You are there. ${target} is right in front of you.`, metres: +leg.toFixed(1), turn: null, arrived: true };
  const bearing = (Math.atan2(next[0] - here[0], -(next[1] - here[1])) * 180 / Math.PI + 360) % 360;
  const turn = heading == null ? null : ((bearing - heading + 540) % 360) - 180;
  const say = last
    ? `${target} is ${metresWord(leg)} ${where(turn)}.`
    : `${lead(turn)}Walk ${metresWord(leg)}${turn != null && Math.abs(turn) < 25 ? " straight ahead" : ""} to the ${route.rooms[1].toLowerCase()}${route.doors > 1 ? `, then on to the ${route.rooms.at(-1).toLowerCase()}` : ""}.`;
  return { say, metres: route.metres, turn: turn == null ? null : Math.round(turn), arrived: false, bearing: Math.round(bearing) };
}
