// The on-site guide: for a case, what the person standing in the flat should do next, where, and what proves it.
// Tasks come from the case and the unit's data. Each has a pin on the plan, a short instruction to speak,
// and usually a photo that is checked before the task counts as done.
import { unit, reservation, conversationOf, lines } from "./world.mjs";
import { pinsOf } from "./place.mjs";
import { locate, outlineOf } from "./position.mjs";

const knowledgeFor = (w, re) => w.knowledge.find((k) => re.test(k.latestRevision?.title || ""))?.latestRevision || null;
const firstSteps = (md, n = 2) => String(md || "").replace(/\*\*|__|`/g, "").split(/\n+/).map((l) => l.replace(/^[-*#\d.\s]+/, "").trim()).filter((l) => l.length > 12).slice(0, n).join(" ");

/** The tasks of a case for someone on site: [{id, who, pin, say, photo, done}] plus the plan and all pins. */
export function guideFor(w, c, state = {}, marks = [], figure = null) {
  const u = unit(w, c.unit), chat = c.reservation ? lines(conversationOf(w, c.reservation), w.now) : [], said = chat.filter((l) => l.incoming).map((l) => l.text).join(" ") + " " + c.title;
  const extra = [], tasks = [];
  const find = (pins, re) => pins.find((p) => p.kind === "case" && re.test(p.name)) || pins.find((p) => re.test(p.name));
  // things the guest described that the unit data does not list
  const boilerRoom = said.match(/boiler in the (\w+)/i)?.[1];
  if (c.category !== "building" && /boiler|F\.?28|heating|hot water/i.test(said)) extra.push({ id: "boiler", name: "Gas boiler", where: boilerRoom || "bathroom", how: (String(knowledgeFor(w, /boiler|therme|ecoTEC/i)?.bodyMarkdown || "").replace(/\*\*/g, "").match(/press the reset button[^.]*\.(\s*wait[^.]*\.)?/i)?.[0] || "Press the round reset button with the flame symbol for 3 seconds and wait 2 minutes.") });
  if (/mould|mold/i.test(said)) for (const [id, where] of [["mould-bath", "bathroom"], ["mould-kids", "bedroom 2"]]) extra.push({ id, name: "Mould spot", where });
  if (/bugs|bites|mattress/i.test(said)) extra.push({ id: "mattress", name: "Mattress seam", where: "bedroom" });
  const place = pinsOf(w, c.unit, { extra, figure }), pins = place.pins;
  // spots that were tagged on a walk through the flat sit exactly where they were tagged
  for (const m of marks) { const room = place.figure.parts.find((p) => p.id === m.room); pins.push({ id: m.id, name: m.name, where: m.note || room?.name || "", room: m.room, roomName: room?.name || "", x: m.x, y: m.y, kind: "tag", how: m.note || null }); }
  const task = (id, who, pin, say, photo = null) => pin && tasks.push({ id, who, pin: pin.id, pinName: pin.name, room: pin.roomName, x: pin.x, y: pin.y, say, photo, done: !!state[id]?.done, check: state[id] || null });

  switch (c.category) {
    case "broken": case "building": {
      const boiler = find(pins, /boiler/i), heater = find(pins, /electric heater/i), smoke = /smoke|rauchmelder|piept/i.test(said) && find(pins, /smoke detector/i);
      if (smoke) task("smoke", "guest", smoke, `The smoke detector is on the ${smoke.where.toLowerCase()}. Do not take the battery out. Press its button once to silence it.`, { ask: "A photo of the smoke detector", shows: "a smoke detector on a ceiling or wall" });
      else {
        if (boiler && c.category === "broken") task("boiler", "guest", boiler, `Go to the ${boiler.roomName.toLowerCase()}. On the boiler: ${boiler.how}`, { ask: "A photo of the boiler display after the reset", shows: "the display or front of a gas boiler", read: "the error code or temperature on the display" });
        if (heater) task("heater", "guest", heater, `There is an electric heater in the ${heater.where.toLowerCase()}. Put it in the coldest room first.`);
      }
      break;
    }
    case "wifi": { const router = find(pins, /router|wifi|fritz|internet/i); task("router", "guest", router, `The router is ${router?.where ? "here: " + router.where.toLowerCase() : "in the flat"}. ${router?.how || "Unplug it for ten seconds, plug it in again and wait two minutes."}${router?.note ? " Note for the team: " + router.note : ""}`, { ask: "A photo of the router lights", shows: "an internet router with its lights" }); break; }
    case "cannot_enter": case "weak_lock": {
      const door = find(pins, /apartment door/i), backup = place.wayIn.find((s) => s.backup);
      if (c.category === "weak_lock") task("battery", "field", door, "At the apartment door: open the lock cover on the inside and change the four AA batteries. Then lock and unlock once with the code.", { ask: "A photo of the keypad after it turned", shows: "a door with a keypad or smart lock" });
      else task("door", "guest", door, backup ? `If the keypad does not react: ${backup.how}` : `${door?.how || "Type your code and press the check mark."} If it does not react, call the night number and my colleague opens for you.`);
      break;
    }
    case "not_clean": for (const p of place.figure.parts.filter((x) => x.id !== "base" && x.id !== "hallway")) task(`clean-${p.id}`, "cleaner", { id: p.id, name: p.name, roomName: p.name, x: p.labelAt.x, y: p.labelAt.y }, `${p.name}: beds made, towels for every guest, bin empty. Then one photo from the door.`, { ask: `A photo of the ${p.name.toLowerCase()} from the door`, shows: `a clean, tidy ${p.name.toLowerCase().replace(/\s*\d+.*/, "")}` }); break;
    case "health": for (const p of pins.filter((x) => /mould/i.test(x.name))) task(p.id, "field", p, `${p.roomName}: look at the ceiling and behind the furniture. One photo of every dark patch, with something for scale.`, { ask: "A photo of the patch", shows: "a wall or ceiling, with or without dark mould patches" }); break;
    case "pest": task("mattress", "field", find(pins, /mattress/i), "Lift the sheet at the head end and look along the seam of the mattress. One close photo of the seam. Do not move the mattress out of the room.", { ask: "A close photo of the mattress seam", shows: "the seam of a mattress" }); break;
    case "wrong_info": { const m = pins.find((p) => p.status && p.status !== "operational"); task("machine", "field", m, `${m?.name || "The machine"} is in: ${m?.where?.toLowerCase() || "the flat"}. Check whether the 'defekt' note is still on it and whether it starts.`, { ask: "A photo of the machine with its display", shows: "a washing machine or appliance" }); break; }
    case "fix": { // one spoken step at a time, all at the same spot; the guide walks them there first
      const spot = pins.find((p) => p.id === c.spotId) || pins.find((p) => p.kind === "door");
      (c.fixSteps || []).forEach((s, i) => task(`step-${i + 1}`, "guest", spot, s));
      break;
    }
    case "find": { const spot = pins.find((p) => p.id === c.spotId); if (spot) task("find", "guest", spot, `${spot.name}${spot.how ? `: ${spot.how}` : "."}`); break; }
    default: break;
  }
  return { case: c.id, category: c.category, unit: u.name, schematic: !!place.figure.schematic, outline: outlineOf(place.figure), pins, wayIn: place.wayIn, tasks, next: tasks.find((t) => !t.done) || null, figure: place.figure };
}

/** Where someone is, said in words relative to the next task: same room, or which room to go to. */
export function direction(guide, position) {
  const t = guide.next;
  if (!t) return guide.category === "fix" ? "Did it work? Say: it works, or: still not working." : guide.category === "find" ? "You found it." : "Everything here is done. Thank you.";
  if (!position) return /^go to/i.test(t.say) ? t.say : `Go to the ${t.room.toLowerCase()}. ${t.say}`;
  const d = Math.hypot(position.x - t.x, position.y - t.y);
  if (position.roomName && position.roomName !== t.room) return `You are in the ${position.roomName.toLowerCase()}. Go to the ${t.room.toLowerCase()}.`;
  let side = "";
  if (position.heading_deg != null && d > 0.8) { const bearing = (Math.atan2(t.x - position.x, -(t.y - position.y)) * 180 / Math.PI + 360) % 360, turn = ((bearing - position.heading_deg + 540) % 360) - 180; side = Math.abs(turn) < 30 ? " straight ahead" : Math.abs(turn) > 150 ? " behind you" : turn > 0 ? " to your right" : " to your left"; }
  return d > 0.8 ? `${t.pinName} is about ${Math.max(1, Math.round(d))} metre${Math.round(d) > 1 ? "s" : ""}${side}. ${t.say}` : t.say;
}

/** Puts a position on the plan from a tap, from a room that was said, or from the pin of a photo. */
export function placeAt(guide, { x, y, room, pin, heading_deg = null, source = "tap" }) {
  let px = Number.isFinite(x) ? x : null, py = Number.isFinite(y) ? y : null;
  if (pin) { const p = guide.pins.find((q) => q.id === pin) || guide.tasks.find((q) => q.pin === pin); if (p) { px = p.x; py = p.y; } }
  if (room && (px == null || py == null)) { const r = guide.outline.rooms.find((q) => q.id === room || q.name.toLowerCase() === String(room).toLowerCase()); if (r) { px = r.at[0]; py = r.at[1]; } }
  if (!Number.isFinite(px) || !Number.isFinite(py)) return null;
  return { ...locate(guide.figure, [], px, py), heading_deg: Number.isFinite(heading_deg) ? heading_deg : null, source };
}

/** Which room are they in, from what was just said? One closed question over the room names. */
export async function roomSaid({ guide, text, decide, min = 0.7 }) {
  const rooms = guide.outline.rooms, criteria = Object.fromEntries([...rooms.map((r) => [r.id, `They are in or at: ${r.name}.`]), ["unclear", "It does not say where they are."]]);
  const a = await decide([{ type: "text", text: `Someone in a flat says: "${String(text).slice(0, 400)}"` }], { room: { type: "choice", instructions: "Which room of the flat is the speaker in right now?", criteria } }, { pass: "where" });
  const [id, p] = Object.entries(a.room?.probabilities || {}).sort((x, y) => y[1] - x[1])[0] || [];
  return id && id !== "unclear" && p >= min ? { room: id, p: +p.toFixed(2) } : null;
}

/** Checks a proof photo with closed questions: usable, and does it show the right thing? */
export async function checkPhoto({ buf, mime, task, decide }) {
  const image = { type: "image", data: buf.toString("base64"), mime_type: mime, resolution: "medium" };
  const a = await decide([{ type: "text", text: `A photo taken as proof. It should show: ${task.photo.shows}.` }, image], {
    shows: { type: "noul", instructions: `Does the photo show ${task.photo.shows}?` }, dark: { type: "noul", instructions: "Is the photo too dark to see the subject?" },
    blurred: { type: "noul", instructions: "Is the photo too blurred to see the subject?" }, glare: { type: "noul", instructions: "Does glare or a reflection hide the important part?" } }, { pass: "proof-photo" });
  const yes = (k) => (a[k]?.noul ?? 0) >= 0.6, problems = [yes("dark") && "too dark", yes("blurred") && "blurred", yes("glare") && "glare hides it", !yes("shows") && `does not show ${task.photo.shows}`].filter(Boolean);
  return { done: problems.length === 0, problems, score: +(a.shows?.noul ?? 0).toFixed(2) };
}
