// The case engine on Arbio's data pack, with the stand-in reader. No network.
import { tmpdir } from "node:os";
import { join as joinPath } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { loadWorld, reservation, at, freeFlats, leaves } from "../core/world.mjs";
import { scan, canExtend, doubleBookings, weakLocks, brokenEquipment } from "../core/findings.mjs";
import { openDay, replay, happen, board, agenda, work } from "../core/cases.mjs";
import { PLAYS } from "../core/playbook.mjs";
import { CATEGORIES } from "../core/triage.mjs";
import { fakeDecide } from "./fake.mjs";

const world = () => loadWorld("data/arbio");

test("the data already shows problems nobody has written about", () => {
  const w = world();
  const double = doubleBookings(w);
  assert.equal(double.length, 1);
  assert.match(double[0].why, /Robert Kline.*Mei Tanaka/);
  const lock = weakLocks(w)[0];
  assert.match(lock.title, /Lindenhof Studio 11 is at 9% battery/);
  assert.match(lock.why, /Daniel Okafor arrives 2026-11-28/);
  const washer = brokenEquipment(w)[0];
  assert.match(washer.title, /Washing machine in Kanalblick Loft/);
  assert.match(washer.why, /Carlos Medina/);          // the guest who was told there is one, not the one leaving today
  assert.ok(washer.evidence.some((e) => e.source === "conversations"), "the wrong promise is quoted");
  assert.equal(canExtend(w, reservation(w, "rsv-42e3c5922f83"), "2026-12-07").ok, false); // Arjun cannot stay: Laura arrives on the 2nd
});

test("every kind of case has a play that ends in proof", () => {
  for (const [name, play] of Object.entries(PLAYS)) {
    assert.equal(play.steps.at(-1).kind, "proof", `${name} ends in proof`);
    for (const s of play.steps) for (const dep of s.after || []) assert.ok(play.steps.some((x) => x.id === dep), `${name}.${s.id} waits for an existing step`);
  }
  for (const c of Object.keys(CATEGORIES)) if (c !== "none") assert.ok(PLAYS[c], `a play for ${c}`);
});

test("the board at 10:00: cases from chats and from data, nothing closed without proof", async () => {
  const w = world(), cases = await openDay(w, fakeDecide), b = board(w, cases);
  assert.ok(b.counts.open >= 12);
  assert.ok(b.counts.proactive >= 3, "found in the data before anyone wrote");
  assert.ok(b.cases.filter((c) => c.status === "done").every((c) => ["notice", "arrival"].includes(c.category)), "only notices and answered questions are done at once: telling the guest is their proof");
  const heating = b.cases.find((c) => c.situation === "S01" && c.category === "broken");
  assert.equal(heating.urgency, "urgent");
  assert.ok(heating.steps.find((s) => s.id === "tech").note.includes("Haustechnik Kowalczyk"));
  assert.equal(heating.steps.find((s) => s.id === "proof").state, "open");
  assert.ok(b.counts.needsPerson > 0, "decisions wait for a person and are not taken by the system");
  assert.ok(w.log.every((x) => x.kind !== "decision"));
  for (const c of b.cases) assert.ok(!JSON.stringify(c).includes("undefined"), c.id);
});

test("a decision waits for a person; with autopilot it is taken as recommended", async () => {
  const w = world(), cases = await openDay(w, fakeDecide);
  const c = cases.find((x) => x.category === "compensation");
  const s = c.steps.find((x) => x.id === "approve");
  assert.equal(s.state, "waiting");
  assert.match(s.note, /does not change the amount/);
  s.state = "open"; work(w, c, { autopilot: true });
  assert.equal(c.steps.find((x) => x.id === "approve").state, "done");
  assert.equal(c.steps.find((x) => x.id === "offer").state, "done");
});

test("the day replayed: 'If' events depend on what was done, guests confirm, cases close on proof only", async () => {
  const w = world(), cases = await openDay(w, fakeDecide, { autopilot: true });
  const all = agenda(w);
  assert.ok(all.length > 60 && all.some((e) => e.conditional));
  const steps = await replay(w, cases, fakeDecide, { until: at("2026-11-28T14:00:00+01:00") });
  const call = steps.find((s) => s.situation === "S01" && s.kind === "phone_call");
  assert.equal(call.fired, true, "the technician answers because he was called");
  const wifi = cases.find((c) => c.situation === "S09" && c.category === "wifi");
  assert.equal(wifi.status, "done");                               // 13:15 "It is back."
  assert.match(wifi.steps.find((s) => s.id === "proof").note, /It is back/);
  const heating = cases.find((c) => c.situation === "S01" && c.category === "broken");
  assert.notEqual(heating.status, "done");
  assert.ok(heating.steps.some((s) => /Monday at 08:00|16:00/.test(s.note || "")), "the technician's answer is on the case");
  assert.ok(heating.steps.some((s) => s.id === "approve_extra"), "13:30: the guest asks for a hotel, a decision is prepared");
  // every guest message was answered
  for (const s of steps.filter((x) => x.kind === "guest_message" && x.fired)) assert.ok(w.log.some((x) => x.kind === "message" && x.at === at(s.at)), `${s.at} got an answer`);
});

test("reported as fixed but the guest says it is not: the case reopens", async () => {
  const w = world(), cases = await openDay(w, fakeDecide, { autopilot: true });
  const c = cases.find((x) => x.situation === "S04");
  const tech = c.steps.find((s) => s.kind === "ask");
  tech.state = "done"; tech.note = "Technician: fixed, hot water runs.";
  await happen(w, cases, { at: "2026-11-28T12:00:00+01:00", kind: "guest_message", by: "guest (Sarah Whitfield)", text: "The shower is still cold.", situation: "S04", refs: { reservationResourceId: c.reservation } }, fakeDecide, { autopilot: true });
  assert.ok(c.conflict);
  assert.equal(c.steps.find((s) => s.id === "proof").state, "open");
  assert.notEqual(c.status, "done");
});

test("a move only offers flats that are really free", () => {
  const w = world(), r = reservation(w, "rsv-3eeb36b503f1");
  for (const u of freeFlats(w, r.unitResourceId, w.now, leaves(r), 3)) assert.ok(u.maxOccupancy >= 3 && u.city === "Berlin");
});

test("the on-site guide: a plan and pins from the unit's own data, directions from where you are, proof by photo", async () => {
  const { guideFor, direction, placeAt, roomSaid, checkPhoto } = await import("../core/guide.mjs");
  const { schematic, pinsOf } = await import("../core/place.mjs");
  const w = world(), cases = await openDay(w, fakeDecide);
  for (const u of w.units) { const f = schematic(u); assert.ok(f.parts.length >= 3 && f.parts.some((p) => p.id === "hallway"), u.name); }
  const router = pinsOf(w, "unt-467bd4d4d64f").pins.find((p) => p.name === "Router");
  assert.equal(router.roomName, "Hallway");                       // "hallway cupboard, top shelf"
  const c = cases.find((x) => x.situation === "S01" && x.category === "broken"), g = guideFor(w, c);
  assert.deepEqual(g.tasks.map((t) => [t.who, t.pinName, t.room]), [["guest", "Gas boiler", "Bathroom"], ["guest", "Electric heater", "Hallway"]]);
  assert.match(g.tasks[0].say, /reset/i);
  assert.match(direction(g, null), /^Go to the bathroom/);
  const hall = placeAt(g, { room: "hallway", heading_deg: 0 });
  assert.match(direction(g, hall), /Walk .* to the .*bathroom\.$/);
  const heard = await roomSaid({ guide: g, text: "ok I am standing in the bathroom now", decide: fakeDecide });
  assert.equal(heard.room, "bathroom");
  const there = placeAt(g, { pin: "boiler" });
  assert.equal(there.roomName, "Bathroom");
  assert.match(direction(g, there), /^You are there\. The gas boiler is right in front of you\. On the boiler/);
  assert.equal(placeAt(g, { x: NaN, y: 2 }), null);
  const check = await checkPhoto({ buf: Buffer.from([0xff, 0xd8, 0xff]), mime: "image/jpeg", task: g.tasks[0], decide: fakeDecide });
  assert.equal(check.done, true);
  const after = guideFor(w, c, { boiler: check });
  assert.equal(after.next.pinName, "Electric heater");
  // the lock case sends Field Ops to the door; the cleaning case asks for a photo per room
  const lock = guideFor(w, cases.find((x) => x.category === "weak_lock"));
  assert.deepEqual([lock.tasks[0].who, lock.tasks[0].pinName], ["field", "Apartment door"]);
  assert.ok(lock.wayIn.some((s) => s.backup && /key box/i.test(s.how)));
});

test("live camera: a frame places the person by tagged spot, landmark in view, or room; one odd frame does not move the dot", async () => {
  const { see, createSteadier, createLandmarks } = await import("../core/see.mjs");
  const { guideFor } = await import("../core/guide.mjs");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const w = world(), cases = await openDay(w, fakeDecide), c = cases.find((x) => x.situation === "S01" && x.category === "broken");
  const store = createLandmarks(mkdtempSync(join(tmpdir(), "places-")));
  const g0 = guideFor(w, c), jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0xff, 0xd9]);
  const bath = g0.outline.rooms.find((r) => r.id === "bathroom");
  const mark = store.add(c.unit, { name: "Water stop", room: "bathroom", x: bath.at[0], y: bath.at[1], buf: jpg });
  assert.equal(store.list(c.unit).length, 1);
  assert.ok(store.photo(c.unit, mark.photo));
  assert.equal(store.photo(c.unit, "../../etc/passwd"), null);
  const g = guideFor(w, c, {}, store.list(c.unit));
  assert.ok(g.pins.some((p) => p.kind === "tag" && p.name === "Water stop"));
  // a model that answers what the test tells it: which room, which pins, which reference matches
  const model = (room, seen = [], match = false) => async (input, questions) => {
    assert.equal(input.filter((b) => b.type === "image").length, 1 + (questions.r0 ? 1 : 0));
    const out = { room: { probabilities: Object.fromEntries(Object.keys(questions.room.criteria).map((k) => [k, k === room ? 0.9 : 0.01])) } };
    for (const [k, q] of Object.entries(questions)) if (k !== "room") out[k] = { noul: k.startsWith("r") ? (match ? 0.95 : 0.05) : seen.some((name) => q.instructions.toLowerCase().includes(name.toLowerCase())) ? 0.9 : 0.05 };
    return out;
  };
  const refs = [{ mark, name: mark.name, buf: jpg }];
  const byRoom = await see({ buf: jpg, mime: "image/jpeg", guide: g, decide: model("bedroom") });
  assert.deepEqual([byRoom.position.roomName, byRoom.position.source], ["Bedroom", "camera"]);
  const byPin = await see({ buf: jpg, mime: "image/jpeg", guide: g, decide: model("bathroom", ["Gas boiler"]) });
  assert.equal(byPin.visible[0].name, "Gas boiler");
  assert.match(byPin.position.reason, /sees Gas boiler/);
  const byTag = await see({ buf: jpg, mime: "image/jpeg", guide: g, refPhotos: refs, decide: model("unclear", [], true) });
  assert.equal(byTag.match.name, "Water stop");
  assert.equal(byTag.position.roomName, "Bathroom");
  assert.equal((await see({ buf: jpg, mime: "image/jpeg", guide: g, decide: model("unclear") })).position, null);
  const steady = createSteadier();
  assert.ok(steady("c", byRoom));                 // first fix is taken
  assert.equal(steady("c", byPin), null);         // one frame of another room: not yet
  assert.ok(steady("c", byPin));                  // second in a row: now it moves
  assert.ok(steady("c", byTag));                  // a tagged spot is believed at once
});

test("unread ops mail is tied to the flats and guests it concerns", async () => {
  const { unreadMails } = await import("../core/findings.mjs");
  const w = world(), mails = unreadMails(w);
  assert.equal(mails.length, 3);                                  // the commission invoice matches no flat and is left alone
  const heating = mails.find((m) => /Heizung/.test(m.title));
  assert.deepEqual(heating.units.map((id) => w.units.find((u) => u.resourceId === id).name).sort(), ["Lindenhof Balcony 21", "Lindenhof Studio 11"]); // the front building only
  assert.deepEqual([heating.mail.from_, heating.mail.to_], ["08:00", "16:00"]);
  const code = mails.find((m) => /Türcode/.test(m.title));
  assert.equal(code.mail.code, "8124#");
  assert.match(code.why, /Carlos Medina/);
  const noise = mails.find((m) => /Lärm/.test(m.title));
  assert.equal(w.units.find((u) => u.resourceId === noise.unit).name, "Hofgarten Penthouse");
  const cases = await openDay(w, fakeDecide);
  const shower = cases.find((c) => c.situation === "S04");
  assert.match(shower.explainedBy, /Wartungsarbeiten Heizung/);    // the cold shower is the announced maintenance nobody read
  const notice = cases.find((c) => c.category === "notice" && /Türcode/.test(c.mail.subject));
  assert.equal(notice.steps.find((s) => s.id === "tell").state, "done");
  assert.ok(w.log.filter((x) => x.kind === "message" && /8124#/.test(x.text)).length >= 2, "every guest in the house got the new code");
  assert.ok(cases.some((c) => c.category === "noise" && c.unitName === "Hofgarten Penthouse"));
});

test("a case gets a short title, a request is never 'at once', and the visit is picked from the technician's two offers", async () => {
  const { titleOf } = await import("../core/cases.mjs");
  const { urgencyFor, sameProblem } = await import("../core/triage.mjs");
  const { pickVisit } = await import("../core/playbook.mjs");
  assert.equal(titleOf("broken", "Der Rauchmelder im Kinderzimmer piept alle paar Sekunden"), "Smoke detector keeps beeping");
  assert.equal(titleOf("late_checkout", "Können wir bitte bis 13 Uhr bleiben?"), "Late check-out until 13:00");
  assert.equal(titleOf("compensation", "nobody contacted me", { promise: true }), "Promised compensation never came");
  assert.equal(urgencyFor("late_checkout", "urgent"), "high");
  assert.equal(urgencyFor("item_request", "medium", { hoursToArrival: 100 }), "low");
  assert.equal(urgencyFor("broken", "urgent", { hoursToArrival: 100 }), "urgent");
  assert.ok(sameProblem("broken", "building") && !sameProblem("broken", "late_checkout"));
  const answer = "they can come today at 16:00 with the weekend surcharge (180 EUR call out plus hours), or Monday at 08:00 at the normal rate";
  assert.equal(pickVisit(answer, true), "today at 16:00");
  assert.equal(pickVisit(answer, false), "Monday at 08:00");
  assert.equal(pickVisit("call back on Monday", true), null);
});

test("the same fault came back: the repair case looks up the earlier job and the open offer, and asks the owner", async () => {
  const w = world(), cases = await openDay(w, fakeDecide), c = cases.find((x) => x.situation === "S01" && x.category === "broken");
  assert.match(c.steps.find((s) => s.id === "history").note, /Not the first time.*F\.28.*4\.380,00 EUR/);
  assert.equal(c.steps.find((s) => s.id === "owner").state, "waiting");
  const smoke = cases.find((x) => x.situation === "S06" && x.category === "broken");
  if (smoke) assert.ok(!smoke.steps.some((s) => s.id === "owner"), "no owner step when it is the first time");
});

test("a reply is only sent in the guest's language when every number, time, date and flat name survived", async () => {
  const { createWriter, factsOf, missingFacts } = await import("../core/write.mjs");
  const source = "Hi Laura, Hofgarten Classic 3 is booked from 2026-12-02. The technician comes today at 16:00, the code is 8124#, you get 25% back.";
  assert.deepEqual(factsOf(source, ["Hofgarten Classic 3", "Kanalblick Loft"]), ["3", "2026-12-02", "16:00", "8124#", "25", "Hofgarten Classic 3"]);
  const good = "Ciao Laura, Hofgarten Classic 3 è prenotato dal 2026-12-02. Il tecnico viene oggi alle 16:00, il codice è 8124#, riceve il 25% indietro.";
  const bad = "Ciao Laura, Hofgarten Classic 3 è prenotato dal 2 dicembre. Il tecnico viene oggi alle 16, il codice è 8124#.";
  assert.deepEqual(missingFacts(source, good, ["Hofgarten Classic 3"]), []);
  const answers = { it: good, de: bad };
  const write = createWriter({ generate: async ({ system }) => ({ text: answers[/Italian/.test(system) ? "it" : "de"] }) });
  assert.deepEqual(await write({ text: source, language: "it", keep: ["Hofgarten Classic 3"] }), { ok: true, text: good });
  const kept = await write({ text: source, language: "de", keep: ["Hofgarten Classic 3"] });
  assert.equal(kept.ok, false);
  assert.equal(kept.text, source);                                  // the source text is sent instead
  assert.ok(kept.missing.includes("2026-12-02") && kept.missing.includes("16:00"));
  assert.equal((await write({ text: source, language: "en" })).ok, false);   // nothing to rewrite
  // on the board: the Italian guest is answered in Italian, the log keeps the source words
  const w = world(), italian = async ({ text, language }) => (language === "it" ? { ok: true, text: "IT: " + text } : { ok: false, text, missing: [] });
  const cases = await openDay(w, fakeDecide, { write: italian }), laura = cases.find((c) => c.guest === "Laura Bianchi");
  const line = laura.timeline.find((t) => t.kind === "message");
  assert.match(line.text, /^IT: Hi Laura/);
  assert.match(line.source, /^Hi Laura/);
  assert.ok(w.log.some((x) => x.kind === "message" && x.to === "Laura Bianchi" && /^Hi Laura/.test(x.text) && /^IT: /.test(x.sent)));
});

test("the score names what is right, wrong, missing and extra against the answer key", async () => {
  const { score } = await import("../core/score.mjs");
  const { readFileSync } = await import("node:fs");
  const key = { situations: { S01: { title: "Heating", cases: [{ kind: "broken", unit: "Loft", urgency: ["urgent"] }] }, S02: { title: "Lock", cases: [{ kind: "weak_lock", unit: "Studio", urgency: ["high"], found: true }, { kind: "notice", unit: "Studio", urgency: ["high"] }] } } };
  const cases = [{ id: "C01", situation: "S01", category: "broken", unit: "Loft", urgency: "urgent", title: "No heating" }, { id: "C02", situation: "S02", category: "weak_lock", unit: "Studio", urgency: "medium", proactive: false, title: "Lock" }, { id: "C03", situation: "S01", category: "parking", unit: "Loft", urgency: "low", title: "Old topic" }];
  const r = score(cases, key);
  assert.deepEqual(r.totals, { right: 1, wrong: 1, missing: 1, extra: 1, situationsRight: 0, situations: 2 });
  assert.match(r.rows[1].wrong[0], /urgency is medium, expected high; should be found in the data/);
  assert.match(r.rows[1].missing[0], /notice in Studio/);
  assert.match(r.rows[0].extra[0], /C03 parking/);
  // the answer key covers all 14 situations of the pack, each with a flat that exists
  const answers = JSON.parse(readFileSync("data/answers.json", "utf8")), w = world();
  assert.equal(Object.keys(answers.situations).length, 14);
  for (const s of Object.values(answers.situations)) for (const c of s.cases) { assert.ok(w.units.some((u) => u.name === c.unit), c.unit); assert.ok(PLAYS[c.kind], c.kind); }
});

test("the 3D view: walls round every room, a door between rooms that touch, the front door outside, furniture by room", async () => {
  const { walled, shared } = await import("../twin/walls.mjs");
  const { schematic } = await import("../core/place.mjs");
  const { buildTwin } = await import("../twin/build-twin.mjs");
  assert.deepEqual(shared([[0, 0], [4, 0]], [[3, 0.3], [1, 0.3]]), [1, 3]);          // a wall's thickness apart still counts as touching
  assert.equal(shared([[0, 0], [4, 0]], [[0, 2], [4, 2]]), null);
  const w = world(), u = w.units.find((x) => x.name === "Lindenhof Loft 31"), flat = schematic(u), f = walled(flat);
  assert.ok(!f.parts.some((p) => p.id === "base"), "no outline label over the rooms");
  for (const p of f.parts) assert.ok(p.solids.filter((s) => s.look === "wall").length >= 4, `${p.name} has walls`);
  const hall = f.parts.find((p) => p.name === "Hallway"), length = (s) => { const [a, b] = s.points; return Math.hypot(b[0] - a[0], b[1] - a[1]); };
  const hallWall = hall.solids.filter((s) => s.look === "wall").reduce((n, s) => n + length(s), 0), around = 2 * (flat.parts.find((p) => p.id === "hallway").solids[0].points[2][0] + 1.5);
  assert.ok(hallWall < around - 2, "the hallway has door gaps, the front door among them");
  assert.ok(f.parts.find((p) => p.name === "Bedroom").solids.some((s) => s.shape === "box" && s.h === 0.45), "a bed in the bedroom");
  for (const p of f.parts) for (const s of p.solids.filter((x) => x.shape === "box")) assert.ok(s.z + s.h <= f.defaults.wallHeight + 0.1, `${p.name}: furniture stays below the walls`);
  assert.deepEqual(flat.parts.find((p) => p.id === "bathroom").solids.length, 1, "the flat plan itself is not changed");
  await buildTwin(f);                                                                  // the kit accepts it
});

test("the home kit: filled from the listing, edited by the owner, found by the renter, and it decides who gets the ticket", async () => {
  const { seedKit, createHomes, spotMarks, spotsSaid, contactFor, ticketText } = await import("../core/home.mjs");
  const { party } = await import("../core/playbook.mjs");
  const { guideFor, direction, placeAt } = await import("../core/guide.mjs");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const w = world(), loft = "unt-a80ad179fd0b", seeded = seedKit(w, loft);
  assert.deepEqual(seeded.spots.map((s) => s.name), ["Wi-Fi", "Main switch", "Heating"]);
  assert.match(seeded.spots[0].note, /Lindenhof-31.*Dachboden-3376/);
  assert.deepEqual(seedKit(w, loft).spots.map((s) => s.id), seeded.spots.map((s) => s.id), "a seeded spot keeps its id");
  assert.equal(contactFor(seeded, "technician", "No heating, boiler F.28").name, "Haustechnik Kowalczyk");
  assert.equal(contactFor(seeded, "cleaning").role, "cleaner");
  assert.ok(seeded.contacts.every((c) => !c.whatsapp), "nobody from the data pack is messaged");
  // the owner adds a spot and their own plumber, who now gets the call
  const homes = createHomes(mkdtempSync(join(tmpdir(), "homes-")));
  const water = homes.addSpot(w, loft, { name: "Water stop", where: "Bathroom", note: "Under the sink, turn the red tap." });
  homes.addContact(w, loft, { role: "plumber", name: "Klempner Nord", phone: "+49 170 0000000", whatsapp: true });
  const kit = homes.get(w, loft);
  assert.equal(kit.contacts.filter((c) => c.role === "plumber").length, 1, "the owner's plumber replaces the default one");
  assert.equal(kit.contacts.find((c) => c.role === "plumber").whatsapp, true);
  assert.throws(() => homes.addContact(w, loft, { role: "wizard", name: "x" }));
  w.kitOf = (u) => homes.get(w, u);
  const cases = await openDay(w, fakeDecide), heating = cases.find((c) => c.situation === "S01" && c.category === "broken");
  assert.equal(party(w, heating, "technician"), "Klempner Nord");
  assert.match(heating.steps.find((s) => s.id === "tech").note, /Klempner Nord/);
  assert.match(ticketText(heating, kit.contacts[0]), /ticket C\d+\nNo heating.*Lindenhof Loft 31.*Plumber/s);
  // a renter's question finds the spot, and the guide leads there
  assert.deepEqual(spotsSaid(kit, "Where can I turn off the water?").map((s) => s.name), ["Water stop"]);
  assert.deepEqual(spotsSaid(kit, "Wie ist das WLAN Passwort?").map((s) => s.name), ["Wi-Fi"]);
  assert.deepEqual(spotsSaid(kit, "thank you"), []);
  const marks = spotMarks(w, loft, kit);
  assert.equal(marks.find((m) => m.id === water.id).room, "bathroom");
  const find = { id: "F01", category: "find", topic: "find", spotId: water.id, unit: loft, unitName: "Lindenhof Loft 31", reservation: null, reservations: [], title: "Find: Water stop", steps: [], timeline: [], facts: [], evidence: [], flags: {}, vars: {} };
  const g = guideFor(w, find, {}, marks);
  assert.equal(g.next.pinName, "Water stop");
  assert.match(direction(g, placeAt(g, { room: "hallway" })), /Walk .* to the .*bathroom\.$/);
  assert.ok(homes.removeSpot(w, loft, water.id));
  assert.ok(!homes.get(w, loft).spots.some((s) => s.id === water.id));
});

test("a home added in the app: its own city, owner and demo stay, and it can be removed again", async () => {
  const { createUnits } = await import("../core/units.mjs");
  const { ownerView, people } = await import("../core/views.mjs");
  const { schematic } = await import("../core/place.mjs");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const store = createUnits(join(mkdtempSync(join(tmpdir(), "units-")), "units.json"));
  const made = store.add({ owner: "Zain", name: "Test Loft 7", city: "Berlin", area: 64, rooms: "Living room, Bedroom, Kitchen, Bathroom", ssid: "TestNet", password: "Kastanie-9999", heating: "Radiators", demo: true }, at("2026-11-29T02:00:00+01:00"));
  assert.match(made.unit.resourceId, /^unt-[a-f0-9]{12}$/);
  assert.ok(made.reservation && made.conversation, "a demo guest stays in it");
  const w = loadWorld("data/arbio", store.all()), u = w.units.find((x) => x.resourceId === made.unit.resourceId);
  assert.equal(u.city, "Berlin");
  assert.equal(u.owner, "Zain");
  assert.ok(schematic(u).parts.some((p) => p.name === "Bedroom"), "its rooms become a plan");
  const cases = await openDay(w, fakeDecide), view = ownerView(w, cases, "Zain");
  assert.equal(view.flats.length, 1, "the new owner sees their one flat");
  assert.equal(view.flats[0].name, "Test Loft 7");
  assert.equal(view.flats[0].demo.guest, "Demo Guest");
  assert.ok(people(w).owners.some((o) => o.name === "Zain" && o.flats.includes("Test Loft 7")), "they appear at the sign-in door");
  assert.ok(people(w).guests.some((g) => g.flat === "Test Loft 7"), "the demo guest can open the renter app");
  assert.equal(store.remove(made.unit.resourceId).resourceId, made.unit.resourceId);
  assert.equal(loadWorld("data/arbio", store.all()).units.some((x) => x.resourceId === made.unit.resourceId), false, "removing it takes it out of the world");
});

test("fix it with me: the right fix for the words, its steps for this flat, one step at a time to the end", async () => {
  const { fixSaid, fixesFor, fixSteps, fixReport } = await import("../core/fixes.mjs");
  const { seedKit } = await import("../core/home.mjs");
  const { guideFor, direction, placeAt } = await import("../core/guide.mjs");
  assert.equal(fixSaid("The shower is ice cold"), "hot_water");
  assert.equal(fixSaid("Das WLAN geht nicht"), "router");
  assert.equal(fixSaid("water is leaking from the sink"), "leak");
  assert.equal(fixSaid("Can I bring my dog?"), null);
  const w = world(), loft = "unt-a80ad179fd0b", kit = seedKit(w, loft), fixes = fixesFor(kit);
  assert.deepEqual(fixes.map((f) => f.id), ["hot_water", "heating", "router", "power"]);      // no water stop set up: no leak guide
  const router = fixes.find((f) => f.id === "router"), steps = fixSteps(w, loft, "router", router.spot);
  assert.match(steps.at(-1), /Join Lindenhof-31\. The password is Dachboden-3376\./);
  const c = { id: "F09", category: "fix", fixId: "router", spotId: router.spot.id, fixSteps: steps, unit: loft, unitName: "Lindenhof Loft 31", reservation: null, reservations: [], title: "Fix: Restart the router", steps: [], timeline: [], facts: [], evidence: [], flags: {}, vars: {} };
  const marks = (await import("../core/home.mjs")).spotMarks(w, loft, kit), state = {};
  let g = guideFor(w, c, state, marks);
  assert.equal(g.tasks.length, steps.length);
  assert.match(direction(g, placeAt(g, { room: "hallway" })), /Walk .* to the gallery\.$/);   // the router is in the gallery
  for (const t of g.tasks) { assert.equal(guideFor(w, c, state, marks).next.id, t.id); state[t.id] = { done: true }; }
  g = guideFor(w, c, state, marks);
  assert.equal(g.next, null);
  assert.match(fixReport("router", steps), /^The internet does not work\. I tried the guide: Unplug.*It still does not work\.$/);
});

test("Vonage: a text carries the ticket, and a code to the phone opens what is sensitive", async () => {
  const { createSms, createVerify, createPasses } = await import("../core/vonage.mjs");
  const calls = [];
  const net = (answer) => async (url, o) => { calls.push([url, String(o.body)]); return { ok: true, status: 200, json: async () => answer }; };
  const sms = createSms({ apiKey: "k", apiSecret: "s", fetchImpl: net({ messages: [{ status: "0", "message-id": "m1" }] }) });
  assert.deepEqual(await sms.send("+49 170 1234567", "Ticket T001"), { sent: true, id: "m1" });
  assert.match(calls[0][1], /to=491701234567/);
  assert.equal((await createSms({}).send("+491701234567", "x")).sent, false);          // no key: nothing is sent, and it says so
  assert.equal((await sms.send("12", "x")).sent, false);
  // without the service the code goes to the server's log only
  const lines = [], local = createVerify({ log: (l) => lines.push(l) });
  const a = await local.start("+49 170 1234567");
  assert.equal(a.local, true);
  const code = lines[0].match(/: (\d{4})$/)[1];
  assert.equal(await local.check(a.id, "0000" === code ? "1111" : "0000"), false);
  assert.equal(await local.check(a.id, code), true);
  assert.equal(await local.check(a.id, code), false);                                  // a code works once
  await assert.rejects(() => local.start("12"));
  const real = createVerify({ apiKey: "k", apiSecret: "s", fetchImpl: net({ status: "0", request_id: "abcdef0123456789abcd" }) });
  assert.equal((await real.start("+491701234567")).id, "abcdef0123456789abcd");
  assert.equal(await real.check("abcdef0123456789abcd", "1234"), true);
  const passes = createPasses();
  passes.expect("id1", "guest:rsv-1");
  const token = passes.issue("id1");
  assert.equal(passes.allowed(token, "guest:rsv-1"), true);
  assert.equal(passes.allowed(token, "guest:rsv-2"), false);                           // a pass is for one person
  assert.equal(passes.allowed("nope", "guest:rsv-1"), false);
  assert.equal(passes.issue("id1"), null);
});

test("door instructions stay locked until the guest's phone is verified", async () => {
  const { createApp } = await import("../server.mjs"); const { createVerify } = await import("../core/vonage.mjs"); const http = await import("node:http");
  const lines = [], app = createApp({ decide: fakeDecide, verify: createVerify({ log: (l) => lines.push(l) }) });
  const server = http.createServer(app).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`, r = "rsv-3eeb36b503f1", j = async (path, o) => { const x = await fetch(base + path, o); return [x.status, await x.json()]; };
  try {
    const [, locked] = await j(`/api/me/guest?r=${r}`);
    assert.equal(locked.locked, true); assert.deepEqual(locked.wayIn, []);
    const [, started] = await j("/api/verify/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guest: r }) });
    assert.match(started.to, /^…\d{3}$/);
    assert.equal(JSON.stringify(started).includes(lines[0].slice(-4)), false, "the code never goes to the page");
    assert.equal((await j("/api/verify/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: started.id, code: "x" }) }))[0], 403);
    const [, ok] = await j("/api/verify/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: started.id, code: lines[0].slice(-4) }) });
    const [, open] = await j(`/api/me/guest?r=${r}`, { headers: { "x-settled-pass": ok.pass } });
    assert.ok(open.wayIn.length > 0); assert.notEqual(open.locked, true);
    assert.equal((await j(`/api/me/guest?r=rsv-198d6c3f0eda`, { headers: { "x-settled-pass": ok.pass } }))[1].locked, true, "another guest's doors stay locked");
  } finally { server.close(); }
});

test("the owner's portal opens only after a code to the owner's phone, and only for that owner", async () => {
  const { createApp } = await import("../server.mjs"); const { createVerify } = await import("../core/vonage.mjs"); const http = await import("node:http");
  const lines = [], app = createApp({ decide: fakeDecide, verify: createVerify({ log: (l) => lines.push(l) }) });
  const server = http.createServer(app).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`, post = (path, json, cookie = "") => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify(json) });
  try {
    assert.equal((await fetch(`${base}/api/me/owner?name=Sabine%20Reiter`)).status, 403, "no portal without signing in, whatever the address says");
    assert.equal((await post("/api/signin", { role: "owner", id: "Sabine Reiter" })).status, 400, "an owner cannot sign in without the code");
    const started = await (await post("/api/verify/start", { owner: "Sabine Reiter" })).json();
    assert.match(started.sentBy, /never texted/, "a demo-data number gets no text message");
    assert.equal(JSON.stringify(started).includes(lines.at(-1).slice(-4)), false, "the code never goes to the page");
    assert.equal((await post("/api/verify/check", { id: started.id, code: "0000" === lines.at(-1).slice(-4) ? "1111" : "0000" })).status, 403);
    const ok = await post("/api/verify/check", { id: started.id, code: lines.at(-1).slice(-4) }), cookie = ok.headers.get("set-cookie").split(";")[0];
    assert.equal(ok.status, 200);
    const portal = await (await fetch(`${base}/api/me/owner?name=Mehmet%20Aksoy`, { headers: { cookie } })).json();
    assert.equal(portal.owner, "Sabine Reiter", "the signed-in owner, never the one in the address");
    assert.ok(portal.flats.every((f) => /Hofgarten/.test(f.name)));
    assert.equal((await fetch(`${base}/api/units/unt-a80ad179fd0b/home`, { headers: { cookie } })).status, 403, "another owner's home is refused");
    assert.equal((await fetch(`${base}/api/me/owner`, { headers: { cookie: cookie.replace(/.$/, "x") } })).status, 403, "a changed cookie is worth nothing");
  } finally { server.close(); }
});

test("live navigation: a route through the doorways, the next move in words, and the voice agent's answers", async () => {
  const { doorways, routeTo, nextMove } = await import("../core/route.mjs");
  const { guideFor, navigation, direction, placeAt, ask } = await import("../core/guide.mjs");
  const w = world(), cases = await openDay(w, fakeDecide), c = cases.find((x) => x.situation === "S01" && x.category === "broken"), g = guideFor(w, c);
  const doors = doorways(g.figure);
  assert.ok(doors.length >= 3 && doors.every((d) => d.width >= 0.6));
  assert.ok(doors.some((d) => [d.a, d.b].includes("hallway")), "the hallway opens into rooms");
  const t = g.next, bed = g.outline.rooms.find((r) => r.id === "bedroom"), from = placeAt(g, { room: "bedroom", heading_deg: 0 });
  const route = routeTo(g.figure, [from.x, from.y], [t.x, t.y]);
  assert.equal(route.rooms[0], "Bedroom"); assert.equal(route.rooms.at(-1), t.room);
  assert.ok(route.points.length >= 3 && route.metres > 1, "it goes through at least one doorway");
  const nav = navigation(g, from);
  assert.match(nav.say, /^(Turn around\. )?Walk .* to the /);
  assert.equal(nav.arrived, false); assert.ok(nav.steps >= 2);
  assert.equal(direction(g, from), nav.say);
  // no heading: no left or right is claimed
  assert.doesNotMatch(navigation(g, { ...from, heading_deg: null }).say, /left|right|ahead|behind/);
  // standing at the target: arrived, and the task itself is said
  const there = placeAt(g, { pin: t.pin });
  assert.equal(navigation(g, there).arrived, true);
  assert.match(direction(g, there), /^You are there\. .*boiler/i);
  // in the same room but not there yet: distance and side
  const near = nextMove({ points: [[0, 0], [0, -3]], rooms: ["Bathroom"], metres: 3, doors: 0 }, { heading: 90, target: "The boiler" });
  assert.equal(near.say, "The boiler is 3 metres to your left.");
  // the voice agent answers from the route
  const said = async (text, pos = from) => ask({ guide: g, position: pos, text, decide: fakeDecide });
  assert.match((await said("how far is it?")).say, /^About \d+ metres, \d+ steps\.$/);
  assert.match((await said("where am I?")).say, /^You are in the bedroom\. /);
  assert.equal((await said("say that again")).say, nav.say);
  const arrived = await said("ok I am there");
  assert.equal(arrived.moveTo, t.pin); assert.match(arrived.say, /^Good\. /);
  const lost = await said("I am lost, I cannot find it");
  assert.equal(lost.look, true); assert.match(lost.say, /is in the bathroom/);
  assert.equal((await said("I am in the kitchen")).room, true);
});

test("a complaint becomes a ticket on the plumber's WhatsApp with Done and Reject; the guest confirms; it settles", async () => {
  const { createApp } = await import("../server.mjs"); const http = await import("node:http");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "settled-")), sent = [];
  const whatsapp = { ready: true, send: async (to, text) => (sent.push({ by: "wa", to, text }), { sent: true }), sendButtons: async (to, text, buttons) => (sent.push({ by: "wa", to, text, buttons: buttons.map((b) => b.id) }), { sent: true }), sendImage: async (to, url) => (sent.push({ by: "wa", to, image: url }), { sent: true }), fetchMedia: async () => Buffer.alloc(0) };
  const sms = { ready: true, send: async (to, text) => (sent.push({ by: "sms", to, text }), { sent: true }) };
  const app = createApp({ decide: fakeDecide, whatsapp, sms, webhookSecret: "s3", publicUrl: "https://demo.example/x", placesDir: join(dir, "places"), unitsFile: join(dir, "units.json") });
  const server = http.createServer(app).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`, post = async (path, json) => { const x = await fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(json) }); return [x.status, await x.json()]; };
  const OWNER = "+49 170 0000001", GUEST = "+49 170 0000002", PLUMBER = "+49 170 0000003", digits = (p) => p.replace(/\D/g, "");
  try {
    const [, home] = await post("/api/units", { name: "Ticket Test Flat", owner: "Tess Owner", ownerPhone: OWNER, guestName: "Gina Guest", guestPhone: GUEST, rooms: ["Living room", "Bathroom"], demo: true });
    await post(`/api/units/${home.unit}/home/contacts`, { role: "plumber", name: "Pete Plumber", phone: PLUMBER, whatsapp: true });
    const [, said] = await post("/api/guest/message", { reservation: home.guest, text: "It is very cold in here and the shower has no hot water." });
    assert.ok(said.cases.length > 0);
    const toPlumber = sent.find((m) => digits(m.to) === digits(PLUMBER) && m.buttons);
    assert.ok(toPlumber, "the plumber gets the ticket on WhatsApp");
    assert.match(toPlumber.text, /Plumber needed: Flat is cold, no hot water\nTicket Test Flat\nGuest: "It is very cold in here.*"\nDone or reject: https:\/\/demo\.example\/x\/ticket\.html\?t=[a-f0-9]{24}/);
    const token = toPlumber.buttons[0].split(":")[2];
    assert.deepEqual(toPlumber.buttons, [`settled:done:${token}`, `settled:reject:${token}`]);
    assert.ok(sent.some((m) => m.by === "sms" && digits(m.to) === digits(OWNER) && /has the ticket/.test(m.text)), "the owner is told by text");
    assert.ok(!sent.some((m) => /Haustechnik|Kowalczyk/.test(m.to)), "nobody from the demo data is messaged");
    // a wrong phone cannot press the plumber's button
    assert.equal((await post("/webhooks/whatsapp?secret=s3", { from: digits(GUEST), message_type: "reply", reply: { id: `done:${token}` } }))[1].ticket, undefined);
    const [, done] = await post("/webhooks/whatsapp?secret=s3", { from: digits(PLUMBER), message_type: "reply", reply: { id: `done:${token}`, title: "Done ✓" } });
    assert.equal(done.status, "claimed");
    assert.ok(sent.some((m) => digits(m.to) === digits(GUEST) && m.buttons?.[0] === `settled:works:${token}`), "the guest is asked on WhatsApp whether it works");
    const [, view] = await fetch(`${base}/api/me/guest?r=${home.guest}`).then(async (x) => [x.status, await x.json()]);
    assert.equal(view.problems[0].claim.by, "Pete Plumber", "and in the app");
    const [, page] = await fetch(`${base}/api/tickets/${token}`).then(async (x) => [x.status, await x.json()]);
    assert.equal(page.status, "claimed");
    const [, ok] = await post("/api/me/guest/confirm", { case: view.problems[0].id, works: true });
    assert.equal(ok.status, "settled");
    assert.ok(sent.some((m) => digits(m.to) === digits(PLUMBER) && /^Settled ✓/.test(m.text || "")), "the plumber hears it is settled");
    assert.ok(sent.some((m) => m.by === "sms" && digits(m.to) === digits(OWNER) && /settled ✓/.test(m.text)), "and the owner");
    assert.equal((await post(`/api/tickets/${token}/reject`, {}))[0], 409, "a settled ticket cannot be rejected");
  } finally { server.close(); }
});

test("codes never come by phone call: one text message, or WhatsApp for a renter on it", async () => {
  const { createVerify } = await import("../core/vonage.mjs");
  let asked = "";
  const v = createVerify({ apiKey: "k", apiSecret: "s", fetchImpl: async (url, o) => { asked = String(o.body); return { json: async () => ({ status: "0", request_id: "abcdef0123456789abcdef" }) }; } });
  await v.start("+49 170 0000009");
  assert.match(asked, /workflow_id=6/, "Vonage workflow 6: a text message only, no voice call");
  const { createApp } = await import("../server.mjs"); const http = await import("node:http");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "settled-")), sent = [];
  const whatsapp = { ready: true, send: async (to, text) => (sent.push({ to, text }), { sent: true }), sendButtons: async () => ({ sent: true }), sendImage: async () => ({ sent: true }) };
  const app = createApp({ decide: fakeDecide, whatsapp, verify: createVerify({ log: () => {} }), placesDir: join(dir, "p"), unitsFile: join(dir, "u.json") });
  const server = http.createServer(app).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`, post = async (p, j, h = {}) => { const x = await fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...h }, body: JSON.stringify(j) }); return [x.status, await x.json()]; };
  try {
    const [, home] = await post("/api/units", { name: "Code Flat", owner: "Cora Owner", guestName: "Rita Renter", guestPhone: "+49 170 0000008", rooms: ["Living room"], demo: true });
    const [, started] = await post("/api/verify/start", { guest: home.guest });
    assert.equal(started.sentBy, "WhatsApp");
    const code = sent.at(-1).text.match(/code: (\d{4})/)[1];
    assert.equal(JSON.stringify(started).includes(code), false, "the code is on the renter's phone, never on the page");
    const [status, ok] = await post("/api/verify/check", { id: started.id, code });
    assert.equal(status, 200);
    const open = await (await fetch(`${base}/api/me/guest?r=${home.guest}`, { headers: { "x-settled-pass": ok.pass } })).json();
    assert.notEqual(open.locked, true);
  } finally { server.close(); }
});

test("the live position stream carries the walking route, so the line moves without asking again", async () => {
  const { createApp } = await import("../server.mjs"); const http = await import("node:http");
  const { mkdtempSync } = await import("node:fs"); const { tmpdir } = await import("node:os"); const { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "settled-")), app = createApp({ decide: fakeDecide, placesDir: join(dir, "p"), unitsFile: join(dir, "u.json") });
  const server = http.createServer(app).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fetch(`${base}/api/cases/S01/position`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ room: "hallway" }) });
    const ctl = new AbortController(), res = await fetch(`${base}/api/cases/S01/position/events`, { signal: ctl.signal }), reader = res.body.getReader();
    let got = ""; while (!got.includes("\n\n")) got += Buffer.from((await reader.read()).value).toString();
    ctl.abort();
    const d = JSON.parse(got.split("\n\n")[0].replace(/^data: /, ""));
    assert.equal(d.position.roomName, "Hallway");
    assert.ok(d.route.points.length >= 2, "a line from the hallway to the boiler");
    assert.match(d.say, /bathroom/i);
  } finally { server.close(); }
});

test("the case log: every case line once, to ClickHouse when it is set, and the numbers for the desk", async () => {
  const { createCaseLog } = await import("../core/caselog.mjs");
  const sent = [], fetchImpl = async (url, o) => { const sql = new URL(url).searchParams.get("query"); sent.push({ sql, body: o.body, user: o.headers["x-clickhouse-user"], key: o.headers["x-clickhouse-key"] }); return { ok: true, json: async () => ({ data: [] }), text: async () => "" }; };
  const log = createCaseLog({ clickhouseUrl: "https://ch.example:8443/", user: "u", password: "p", fetchImpl, flushMs: 1 });
  const w = world(), cases = await openDay(w, fakeDecide), lines = cases.reduce((n, c) => n + c.timeline.length, 0), settled = cases.filter((c) => c.status === "done").length;
  assert.equal(log.sweep(cases), lines + settled, "every line, and one row for each case already settled");
  assert.equal(log.sweep(cases), 0, "nothing is logged twice");
  cases[0].timeline.push({ at: w.now + 60000, kind: "proof photo", by: "guest", text: "photo accepted" });
  assert.equal(log.sweep(cases), 1);
  log.call({ pass: "triage", model: "gemini-decision-1", ms: 800, tokens: 1200 });
  await log.flush();
  assert.equal(sent.filter((x) => /^CREATE TABLE IF NOT EXISTS settled_/.test(x.sql)).length, 2);
  const insert = sent.find((x) => x.sql === "INSERT INTO settled_events FORMAT JSONEachRow");
  assert.equal(insert.user, "u"); assert.equal(insert.key, "p");
  const row = JSON.parse(insert.body.split("\n")[0]);
  assert.deepEqual(Object.keys(row), ["at", "case_id", "unit", "flat", "category", "kind", "by", "text"]);
  assert.match(row.at, /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}$/);
  // without ClickHouse the same numbers come from memory
  const local = createCaseLog({ file: joinPath(tmpdir(), `caselog-${Date.now()}.jsonl`) });
  local.sweep(cases); const stats = await local.stats();
  assert.equal(stats.store, "file"); assert.equal(stats.cases, cases.length); assert.equal(stats.proven >= 1, true);
  assert.equal(Number.isFinite(stats.medianMinutesToProof), true); assert.ok(stats.byCategory.broken.cases >= 1);
  // a ClickHouse that is down never breaks the app
  const down = createCaseLog({ clickhouseUrl: "https://ch.example", file: joinPath(tmpdir(), `caselog-down-${Date.now()}.jsonl`), fetchImpl: async () => { throw new Error("no route"); }, flushMs: 1 });
  const quiet = console.error; console.error = () => {};
  try { down.sweep(cases); await down.flush(); assert.equal((await down.stats()).cases, cases.length); } finally { console.error = quiet; }
});

test("help from the web: the appliance a case names, one search with its brand, https links only, cached", async () => {
  const { createLookup, applianceOf, helpQuery } = await import("../core/lookup.mjs");
  const w = world(), cases = await openDay(w, fakeDecide), c = cases.find((x) => /Washing machine does not work/.test(x.title)), a = applianceOf(w, c);
  assert.equal(a.name, "Washing machine"); assert.ok(a.brand);
  assert.match(helpQuery(a, c), new RegExp(`^${a.brand} .*Washing machine does not start troubleshooting manual$`));
  assert.equal(applianceOf(w, cases.find((x) => x.category === "pets")), null, "a case about no appliance asks nothing");
  const calls = [], fetchImpl = async (url, o) => { calls.push({ url, auth: o.headers.authorization, body: JSON.parse(o.body) }); return { ok: true, json: async () => ({ results: [{ title: "Manual", url: "https://www.maker.example/manual", content: "Step  one\n two" }, { title: "Bad", url: "javascript:alert(1)" }, { title: "Plain", url: "http://old.example" }] }) }; };
  const dir = joinPath(tmpdir(), `lookup-${Date.now()}`), lookup = createLookup({ apiKey: "tvly-test", cacheDir: dir, fetchImpl });
  const out = await lookup.search(helpQuery(a, c));
  assert.equal(calls[0].url, "https://api.tavily.com/search"); assert.equal(calls[0].auth, "Bearer tvly-test"); assert.equal(calls[0].body.query, helpQuery(a, c));
  assert.deepEqual(out.results, [{ title: "Manual", url: "https://www.maker.example/manual", site: "maker.example", snippet: "Step one two" }]);
  assert.equal((await lookup.search(helpQuery(a, c))).cached, true); assert.equal(calls.length, 1);
  assert.deepEqual((await createLookup().search("x")).results, [], "without a key nothing is asked");
});

test("request limits: codes are tight, a full window says how long to wait, reading is never limited", async () => {
  const { createLimiter, groupOf } = await import("../core/limit.mjs");
  let t = 0; const limiter = createLimiter({ now: () => t });
  for (let i = 0; i < 8; i++) assert.equal(limiter("1.1.1.1", "code", 8), 0);
  assert.equal(limiter("1.1.1.1", "code", 8), 60); assert.equal(limiter("2.2.2.2", "code", 8), 0, "another address is not held back");
  t = 61000; assert.equal(limiter("1.1.1.1", "code", 8), 0);
  assert.equal(groupOf("POST", "/api/verify/check"), "code"); assert.equal(groupOf("POST", "/webhooks/whatsapp"), "webhook");
  assert.equal(groupOf("POST", "/api/cases/S01/position"), "position"); assert.equal(groupOf("PUT", "/api/units/unt-a80ad179fd0b/worldmap"), "upload"); assert.equal(groupOf("POST", "/api/cases/S01/ask"), "write");
  const { createApp } = await import("../server.mjs"); const http = await import("node:http");
  const server = http.createServer(createApp({ decide: fakeDecide, perMinute: { code: 2 } })).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`, start = () => fetch(`${base}/api/verify/start`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  try {
    await start(); await start(); const third = await start();
    assert.equal(third.status, 429); assert.ok(Number(third.headers.get("retry-after")) >= 1);
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
  } finally { server.close(); }
});

test("a guest from anywhere: the script names the language, the model names the rest, speech falls back to finding it", async () => {
  const { scriptLanguage, detectLanguage, hearingLanguage, isLanguage, LOCALE, LANGUAGES } = await import("../core/lang.mjs");
  const cases = { "没有热水": "zh", "お湯が出ません": "ja", "온수가 안 나와요": "ko", "لا يوجد ماء ساخن": "ar", "آب گرم نداریم": "fa", "Нет горячей воды": "ru", "Немає гарячої води": "uk", "Няма топла вода": "bg", "Δεν υπάρχει ζεστό νερό": "el", "אין מים חמים": "he", "गर्म पानी नहीं है": "hi", "น้ำอุ่นไม่ไหล": "th" };
  for (const [text, code] of Object.entries(cases)) assert.equal(scriptLanguage(text), code, text);
  assert.equal(scriptLanguage("Não tem água quente"), null, "Latin script needs the model");
  const asked = [];
  const decide = async (input, q) => { asked.push(Object.keys(q.language.criteria).length); return { language: { probabilities: { pt: 0.93, es: 0.05 } } }; };
  assert.equal(await detectLanguage("Não tem água quente", decide), "pt");
  assert.ok(asked[0] >= 40, "one question over every language");
  assert.equal(await detectLanguage("没有热水", async () => { throw new Error("not asked"); }), "zh");
  assert.equal(await detectLanguage("Sıcak su yok", async () => ({ language: { probabilities: { tr: 0.3, az: 0.3 } } })), null, "unsure is no answer");
  assert.equal(hearingLanguage("it"), "any"); assert.equal(hearingLanguage("pt"), "pt");
  for (const code of Object.keys(LANGUAGES)) { assert.ok(LOCALE[code], code); assert.ok(isLanguage(code)); }
});

test("the case log counts a case as proven when it is settled, like the desk does", async () => {
  const { createCaseLog } = await import("../core/caselog.mjs");
  const { mkdtempSync } = await import("node:fs");
  const log = createCaseLog({ file: joinPath(mkdtempSync(joinPath(tmpdir(), "log-")), "c.jsonl") });
  const t0 = Date.UTC(2026, 10, 28, 9), c = { id: "C01", unit: "u", category: "broken", status: "open", steps: [{ at: t0 + 60e3 }], timeline: [{ at: t0, kind: "opened", text: "x" }] };
  log.sweep([c]); assert.equal((await log.stats()).proven, 0);
  c.status = "done"; c.steps.push({ at: t0 + 12 * 60e3 });
  log.sweep([c]); log.sweep([c]);
  const s = await log.stats(); assert.equal(s.proven, 1); assert.equal(s.medianMinutesToProof, 12); assert.equal(s.byKind.settled, 1);
});
