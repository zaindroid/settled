// The flat as a place: a plan with rooms, and pins for the things a case can send someone to.
// Arbio's pack has no floor plans, so the plan is a schematic drawn from the unit's own data (its rooms and
// its area). It is good for "which room" and "where in the flat", not for centimetres. A plan photo or a
// scan can replace it later through twin/plan.mjs; pins and the guide work the same on either.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { unit } from "./world.mjs";

const LOOKS = ["blue", "green", "yellow", "red", "metal", "light"];

/**
 * Real plans of flats, kept on disk next to the tagged spots: a plan photo that was traced, or a 3D scan.
 * A flat that has one uses it in place of the schematic.
 */
export function createPlans(dir) {
  const file = (unitId) => join(dir, unitId, "plan.json"), ok = (unitId) => /^[a-z0-9-]{4,40}$/.test(String(unitId));
  return {
    get: (unitId) => (ok(unitId) && existsSync(file(unitId)) ? JSON.parse(readFileSync(file(unitId), "utf8")) : null),
    set(unitId, plan) { mkdirSync(join(dir, unitId), { recursive: true }); const full = { ...plan, at: new Date().toISOString() }; writeFileSync(file(unitId), JSON.stringify(full)); return full; },
    clear(unitId) { if (ok(unitId) && existsSync(file(unitId))) rmSync(file(unitId)); },
  };
}
/** The rooms of a figure as a short list. */
export const roomsOf = (figure) => figure.parts.filter((p) => p.id !== "base").map((p) => ({ id: p.id, name: p.name, size: p.role }));

const WEIGHT = [[/studio|living and sleeping/i, 4.2], [/living/i, 3], [/terrace|balcony/i, 2], [/bedroom|gallery/i, 2.2], [/kitchen/i, 1.4], [/bath|shower|wc/i, 1]];
const weightOf = (name) => (WEIGHT.find(([re]) => re.test(name)) || [null, 1.6])[1];
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const round = (n) => Math.round(n * 100) / 100;

/** A schematic plan of a unit: a hallway along the front, the rooms behind it in two rows. */
export function schematic(u) {
  const area = Number(u.profile?.area) || 50, names = (u.profile?.rooms || []).map((r) => r.name).filter(Boolean);
  const W = round(Math.sqrt(area * 1.45)), D = round(area / W), hall = Math.min(1.5, D * 0.2);
  const rooms = names.length ? names : ["Room"];
  // two rows with about the same weight: big rooms at the back, small ones next to the hallway
  const sorted = rooms.map((name) => ({ name, w: weightOf(name) })).sort((a, b) => b.w - a.w), rows = [[], []];
  for (const r of sorted) rows[rows[0].reduce((s, x) => s + x.w, 0) <= rows[1].reduce((s, x) => s + x.w, 0) ? 0 : 1].push(r);
  const used = rows.filter((r) => r.length), depthEach = (D - hall) / used.length, parts = [{ id: "base", name: u.name, role: "The outline of the flat.", ghost: true, solids: [{ shape: "box", x: 0, y: 0, z: 0, w: W, d: D, h: 0.1, look: "base" }] }];
  used.forEach((row, ri) => {
    const total = row.reduce((s, x) => s + x.w, 0); let x = 0;
    for (const r of row) {
      const w = (r.w / total) * W, y0 = ri * depthEach, pts = [[x, y0], [x + w, y0], [x + w, y0 + depthEach], [x, y0 + depthEach]].map(([a, b]) => [round(a), round(b)]);
      parts.push({ id: slug(r.name), name: r.name, role: `${Math.round(w * depthEach)} m²`, solids: [{ shape: "prism", points: pts, z: 0.1, h: 0.3, look: LOOKS[(parts.length - 1) % LOOKS.length] }], labelAt: { x: round(x + w / 2), y: round(y0 + depthEach / 2), z: 0.45 } });
      x += w;
    }
  });
  parts.push({ id: "hallway", name: "Hallway", role: `${Math.round(W * hall)} m²`, solids: [{ shape: "prism", points: [[0, round(D - hall)], [W, round(D - hall)], [W, D], [0, D]], z: 0.1, h: 0.3, look: "light" }], labelAt: { x: round(W / 2), y: round(D - hall / 2), z: 0.45 } });
  return { title: u.name, units: "m", schematic: true, parts };
}

const ROOM_WORDS = [[/hallway|corridor|entrance|cupboard in the hall|flur/i, /hallway/i], [/bath|shower|wc|toilet/i, /bath|shower/i], [/kitchen/i, /kitchen/i], [/kids|bedroom 2|children/i, /bedroom 2|kids/i], [/bedroom|bed\b/i, /bedroom|sleeping|studio/i], [/gallery/i, /gallery/i], [/terrace|balcony/i, /terrace|balcony/i], [/living|sofa|desk|tv/i, /living|studio/i]];
/** The room a location text means ("Cupboard in the hallway" -> Hallway). */
export function roomFor(figure, text) {
  const rooms = figure.parts.filter((p) => p.id !== "base");
  for (const [said, room] of ROOM_WORDS) if (said.test(text || "")) { const hit = rooms.find((r) => room.test(r.name)); if (hit) return hit; }
  return rooms.find((r) => new RegExp(String(text || "").split(/\s+/)[0] || "\0", "i").test(r.name)) || null;
}

/** Pins of a unit: every piece of equipment with a location, the door, and what a case adds (the boiler the guest described). */
export function pinsOf(w, unitId, { extra = [], figure: real = null } = {}) {
  const u = unit(w, unitId), figure = real || schematic(u), pins = [], count = {};
  const put = (id, name, where, more = {}) => {
    const room = roomFor(figure, where) || figure.parts.find((p) => p.id === "hallway") || figure.parts.find((p) => p.id !== "base"), n = (count[room.id] = (count[room.id] || 0) + 1), xs = room.solids[0].points.map((p) => p[0]), ys = room.solids[0].points.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), cols = Math.max(2, Math.ceil((x1 - x0) / 1.2));
    pins.push({ id, name, where: where || room.name, room: room.id, roomName: room.name, x: round(x0 + ((n - 0.5) % cols + 0.5) * ((x1 - x0) / (cols + 0.5))), y: round(y0 + (y1 - y0) * (0.72 - 0.3 * Math.floor((n - 1) / cols))), ...more });
  };
  for (const e of u.equipmentAndAmenities || []) if (e.location) put(e.resourceId, e.name, e.location, { kind: "equipment", status: e.status, how: (e.instructions || []).map((i) => (typeof i === "string" ? i : i.text || i.description || "")).filter(Boolean).join(" ") || null, note: e.notes || e.statusNote || null });
  const steps = [...(u.accessInfo?.checkInSteps || [])].sort((a, b) => a.order - b.order);
  const door = steps.find((s) => s.accessPoint === "apartment_door" && s.lock?.classification !== "backup");
  put("door", "Apartment door", "hallway", { kind: "door", how: door?.accessMethods?.[0]?.instructions || null });
  for (const x of extra) put(x.id, x.name, x.where, { kind: "case", how: x.how || null });
  return { figure, pins, wayIn: steps.map((s) => ({ name: s.name, how: s.accessMethods?.[0]?.instructions || "", backup: s.lock?.classification === "backup" })) };
}
