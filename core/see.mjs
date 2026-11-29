// Where is the phone, from what its camera sees right now?
// A frame from the live camera goes to the decision model with closed questions: which room is this, which
// of the flat's landmarks are in view, and does the view match one of the reference photos that were tagged
// when the flat was walked through once. The answers put the person on the plan. No app, no markers.
//
// It finds the room and the nearest landmark, a few times a second at best. It does not measure centimetres:
// between two looks the page moves the dot with the phone's steps and compass.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { locate } from "./position.mjs";

const MAX_PINS = 12, MAX_REFS = 5;

/** Tagged spots of a flat: a name, a place on the plan and a reference photo, kept on disk. */
export function createLandmarks(dir) {
  const file = (unitId) => join(dir, unitId, "landmarks.json");
  const list = (unitId) => (existsSync(file(unitId)) ? JSON.parse(readFileSync(file(unitId), "utf8")) : []);
  return {
    list,
    photo: (unitId, name) => (/^[a-f0-9]{16}\.jpg$/.test(name) && existsSync(join(dir, unitId, name)) ? readFileSync(join(dir, unitId, name)) : null),
    add(unitId, { name, room, x, y, note = null, buf }) {
      mkdirSync(join(dir, unitId), { recursive: true });
      const photo = `${randomBytes(8).toString("hex")}.jpg`, all = list(unitId);
      writeFileSync(join(dir, unitId, photo), buf);
      const mark = { id: `tag-${randomBytes(4).toString("hex")}`, name: String(name).slice(0, 60), room, x, y, note: note ? String(note).slice(0, 200) : null, photo, at: new Date().toISOString() };
      all.push(mark); writeFileSync(file(unitId), JSON.stringify(all, null, 1));
      return mark;
    },
  };
}

/** One look: {room, sure, visible:[{id, name, score}], match, position} — position is null when the view says nothing certain. */
export async function see({ buf, mime, guide, marks = [], refPhotos = [], decide, roomMin = 0.5, seenMin = 0.7, pinWins = 0.85, roomSure = 0.85, near = null }) {
  const rooms = guide.outline.rooms, pins = [...guide.pins.filter((p) => p.kind !== "door" || true)].slice(0, MAX_PINS);
  const image = (data, type) => ({ type: "image", data: data.toString("base64"), mime_type: type, resolution: "low" });
  const refs = refPhotos.slice(0, MAX_REFS);
  const input = [{ type: "text", text: `The first image is the live view of a phone camera inside a flat (${guide.unit}). Rooms of this flat: ${rooms.map((r) => r.name).join(", ")}.${refs.length ? ` The next ${refs.length} image${refs.length > 1 ? "s are" : " is a"} reference photo${refs.length > 1 ? "s" : ""} of tagged spots in this flat, in this order: ${refs.map((r, i) => `${i + 1}. ${r.name}`).join("; ")}.` : ""}` },
    image(buf, mime), ...refs.map((r) => image(r.buf, "image/jpeg"))];
  const questions = { room: { type: "choice", instructions: "Which room of the flat does the live view show?", criteria: Object.fromEntries([...rooms.map((r) => [r.id, `The view is in: ${r.name}.`]), ["unclear", "It cannot be told from this view (too close, too dark, a wall, a floor)."]]) } };
  pins.forEach((p, i) => { questions[`p${i}`] = { type: "noul", instructions: `Is ${/^[aeiou]/i.test(p.name) ? "an" : "a"} ${p.name.toLowerCase()} clearly visible in the live view?` }; });
  refs.forEach((r, i) => { questions[`r${i}`] = { type: "noul", instructions: `Does the live view show the same spot as reference photo ${i + 1} (${r.name})?` }; });
  const a = await decide(input, questions, { pass: "see" });
  const [roomId, roomP] = Object.entries(a.room?.probabilities || {}).sort((x, y) => y[1] - x[1])[0] || [null, 0];
  const visible = pins.map((p, i) => ({ id: p.id, name: p.name, room: p.room, x: p.x, y: p.y, score: +(a[`p${i}`]?.noul ?? 0).toFixed(2) })).filter((p) => p.score >= seenMin).sort((x, y) => y.score - x.score);
  const matches = refs.map((r, i) => ({ ...r.mark, score: +(a[`r${i}`]?.noul ?? 0).toFixed(2) })).filter((m) => m.score >= seenMin).sort((x, y) => y.score - x.score);
  const room = roomId && roomId !== "unclear" && roomP >= roomMin ? rooms.find((r) => r.id === roomId) : null;
  // the strongest clue wins: a tagged spot that matches, then a landmark in view, then the room alone.
  // A landmark of another room only beats the room when the room itself is not sure: a towel rail looks like a heater.
  let spot = null, by = null;
  if (matches[0]) { spot = { x: matches[0].x, y: matches[0].y }; by = `matches the tagged spot "${matches[0].name}"`; }
  else if (visible[0] && (!room || visible[0].room === room.id || (visible[0].score >= pinWins && roomP < roomSure))) { const r = rooms.find((q) => q.id === visible[0].room), k = 0.35; spot = { x: visible[0].x + (r.at[0] - visible[0].x) * k, y: visible[0].y + (r.at[1] - visible[0].y) * k }; by = `sees ${visible[0].name}`; }
  else if (room) { spot = { x: room.at[0], y: room.at[1] }; by = `looks like the ${room.name.toLowerCase()}`; }
  return { room: room?.id || null, sure: +roomP.toFixed(2), rooms: Object.fromEntries(Object.entries(a.room?.probabilities || {}).map(([k, v]) => [k, +v.toFixed(2)])), visible: visible.map(({ id, name, score }) => ({ id, name, score })), match: matches[0] ? { id: matches[0].id, name: matches[0].name, score: matches[0].score } : null,
    position: spot ? { ...locate(guide.figure, [], spot.x, spot.y), source: "camera", reason: by } : null };
}

/** A room change is only believed when two looks in a row agree, so one odd frame does not make the dot jump. */
export function createSteadier() {
  const last = new Map(); // case id -> {room, pending, count}
  return (id, look) => {
    if (!look.position) return null;
    const s = last.get(id) || { room: null, pending: null, count: 0 }, room = look.position.room;
    if (room === s.room || look.match) { last.set(id, { room, pending: null, count: 0 }); return look.position; }
    const count = s.pending === room ? s.count + 1 : 1;
    if (count >= 2 || s.room == null) { last.set(id, { room, pending: null, count: 0 }); return look.position; }
    last.set(id, { ...s, pending: room, count });
    return null;
  };
}
