// What each kind of person sees. The same cases, cut for who is looking:
//   a guest    their stay, their conversation, where their problem stands in plain words, and a way to say "it works"
//   an owner   their flats, what happened in them, and the answers only they can give (a repair over budget)
//   on site    the tasks of today for a cleaner, a technician or Field Ops, each with its place and its proof
// Pure functions over the world and the cases. Nothing here decides anything.
import { unit, reservation, guestName, bookingsOf, inStay, arrives, leaves, conversationOf, lines, alive, hhmm, day, act, namesFlat } from "./world.mjs";
import { party } from "./playbook.mjs";
import { guestKey } from "./session.mjs";

/** Every stay of one guest, newest first: the only stays that guest ever sees. */
export const staysOf = (w, key) => w.reservations.filter((r) => alive(r) && guestKey(r) === key).sort((a, b) => inStay(w, b) - inStay(w, a) || arrives(a) - arrives(b));
import { guideFor } from "./guide.mjs";
import { work } from "./cases.mjs";

export const ownerOf = (w, u) => u.owner || (w.people.find((p) => p.type === "Owner" && namesFlat(p.description, u)) || {}).name || null;
const short = (c) => ({ id: c.id, title: c.title, urgency: c.urgency, status: c.status, verdict: c.verdict, unit: c.unitName });

/** Everyone who can open the app, for the sign-in screen. */
export function people(w) {
  const seen = new Set(), guests = w.reservations.filter((r) => alive(r) && leaves(r) > w.now - 36 * 3600e3 && arrives(r) < w.now + 6 * 864e5 && conversationOf(w, r.resourceId))
    .sort((a, b) => inStay(w, b) - inStay(w, a) || arrives(a) - arrives(b)).filter((r) => { const k = guestKey(r); if (seen.has(k)) return false; seen.add(k); return true; })
    .map((r) => ({ id: r.resourceId, name: guestName(r), flat: unit(w, r.unitResourceId).name, when: inStay(w, r) ? "staying now" : arrives(r) > w.now ? `arrives ${r.arrivalDate}` : "left" }));
  const owners = w.people.filter((p) => p.type === "Owner").map((p) => ({ name: p.name, flats: w.units.filter((u) => ownerOf(w, u) === p.name).map((u) => u.name) }));
  const field = w.people.filter((p) => ["Cleaner", "Technician"].includes(p.type) || /Field Ops/.test(p.description || "")).map((p) => ({ name: p.name, role: p.type === "Employee" ? "Field Ops" : p.type, about: p.description }));
  return { guests, owners, field };
}

// a step in words a guest understands, or null when it is none of their business
function forGuest(s) {
  if (["reply", "check"].includes(s.kind)) return null;
  const text = s.kind === "job" ? "The repair is booked in our plan" : s.kind === "ask" ? (s.spec?.role === "owner" ? "We are clearing it with the owner" : s.spec?.role === "technician" ? "A technician is being arranged" : s.spec?.role === "cleaning" ? "Our cleaning team is on it" : "We are getting help on site")
    : s.kind === "hold" ? "We are checking another flat for you" : s.kind === "person" ? "A colleague is deciding the next step" : s.kind === "proof" ? "You tell us it is fine again" : s.text;
  return { text, state: s.state, note: s.kind === "ask" && s.state === "done" ? String(s.note || "").replace(/^[^:]+:\s*/, "").slice(0, 160) : null, proof: s.kind === "proof" };
}

/** A guest's app: the stay, the way in, the conversation, and each open problem with where it stands. */
export function guestView(w, cases, reservationId) {
  const r = reservation(w, reservationId);
  if (!r) return null;
  const u = unit(w, r.unitResourceId), mine = cases.filter((c) => c.reservations.includes(r.resourceId) && c.category !== "notice");
  const steps = [...(u.accessInfo?.checkInSteps || [])].sort((a, b) => a.order - b.order);
  return {
    guest: guestName(r), first: guestName(r).split(" ")[0], reservation: r.resourceId, unit: u.resourceId, flat: u.name, city: u.city, where: u.profile?.locationInBuilding || "", from: r.arrivalDate, to: r.departureDate, checkIn: r.checkInTime || "15:00", checkOut: r.checkOutTime || "10:00",
    state: inStay(w, r) ? "staying" : arrives(r) > w.now ? "before" : "after",
    wayIn: steps.filter((s) => s.lock?.classification !== "backup").map((s) => ({ name: s.name, how: s.accessMethods?.[0]?.instructions || "" })),
    thread: lines(conversationOf(w, r.resourceId), w.now).slice(-30).map((l) => ({ at: l.at, time: hhmm(l.at), day: day(l.at), mine: l.incoming, who: l.incoming ? "You" : l.auto ? "Arbio" : l.who, text: l.text })),
    problems: mine.map((c) => { const guide = guideFor(w, c), task = guide.tasks.find((t) => t.who === "guest" && !t.done) || null; return { ...short(c), steps: c.steps.map(forGuest).filter(Boolean), guide: task ? { ask: task.pinName, room: task.room, say: task.say } : null, canConfirm: c.status !== "done" && c.steps.some((s) => s.kind === "proof" && ["guest", "arrived"].includes(s.spec?.how)) }; }),
  };
}

/** An owner's app: their flats, what is open in them, and what only they can answer. */
export function ownerView(w, cases, name) {
  const flats = w.units.filter((u) => ownerOf(w, u) === name);
  if (!flats.length) return null;
  const ids = new Set(flats.map((u) => u.resourceId)), mine = cases.filter((c) => ids.has(c.unit));
  const asks = mine.flatMap((c) => c.steps.filter((s) => s.kind === "ask" && s.spec?.role === "owner" && s.state === "waiting").map((s) => ({ case: c.id, step: s.id, flat: c.unitName, title: c.title, question: /replac/i.test(s.text) ? "Same fault again. Replace it as offered?" : c.unfit ? "Move the guest out and send in a specialist?" : "OK for us to go in and fix it?", why: c.facts.filter((f) => /offer|EUR|not the first|budget|owner/i.test(f.text)).map((f) => f.text).slice(-2), since: hhmm(s.at || w.now) })));
  return { owner: name, contact: w.people.find((p) => p.name === name)?.description || "",
    flats: flats.map((u) => { const now = bookingsOf(w, u.resourceId).find((r) => inStay(w, r)), next = bookingsOf(w, u.resourceId).find((r) => arrives(r) > w.now), open = mine.filter((c) => c.unit === u.resourceId && c.status !== "done"), demo = w.reservations.find((r) => r.unitResourceId === u.resourceId && r.added && alive(r));
      return { id: u.resourceId, name: u.name, added: !!u.added, where: u.profile?.locationInBuilding || "", guest: now ? `${guestName(now)}, until ${now.departureDate}` : null, next: next ? `${guestName(next)}, ${next.arrivalDate}` : null, demo: demo ? { id: demo.resourceId, guest: guestName(demo) } : null, state: open.some((c) => c.unfit) ? "not fit to let" : open.length ? "something is open" : "all fine", open: open.map(short),
        repairs: w.jobs.filter((j) => j.unitResourceId === u.resourceId && j.department === "maintenance").sort((a, b) => String(b.scheduledDate).localeCompare(String(a.scheduledDate))).slice(0, 4).map((j) => ({ name: j.name, status: j.statusName, date: j.scheduledDate, note: j.notes || "" })) }; }),
    asks, settled: mine.filter((c) => c.status === "done").map(short),
    log: mine.flatMap((c) => c.timeline.filter((t) => ["phone_call", "email", "technician_note", "decision", "proof", "conflict", "opened"].includes(t.kind)).map((t) => ({ at: t.at, time: hhmm(t.at), flat: c.unitName, text: `${t.kind === "opened" ? c.title : String(t.text).slice(0, 200)}` }))).sort((a, b) => b.at - a.at).slice(0, 14) };
}

/** The owner answers in the app: the step that waited for them is settled and the case moves on. */
export function ownerAnswers(w, cases, name, { case: id, step, yes, note = "" }) {
  const c = cases.find((x) => x.id === id), s = c?.steps.find((x) => x.id === step && x.kind === "ask" && x.spec?.role === "owner" && x.state === "waiting");
  if (!s || party(w, c, "owner") !== name) return false;
  const text = `${name}, in the app at ${hhmm(w.now)}: ${yes ? "agreed" : "does not agree"}${note ? `. "${String(note).slice(0, 200)}"` : ""}.`;
  s.state = "done"; s.at = w.now; s.note = text; c.lastAnswer = text;
  c.facts.push({ text, source: "owner" }); c.timeline.push({ at: w.now, kind: "email", by: name, text });
  act(w, { kind: "owner answer", to: name, text, caseId: c.id });
  work(w, c, { autopilot: false });
  return true;
}

/** Someone on site: every open task that is theirs, with the flat, the place in it and the proof it needs. */
export function fieldView(w, cases, name) {
  const p = w.people.find((x) => x.name === name);
  if (!p) return null;
  const kind = p.type === "Cleaner" ? "cleaner" : "field", berlin = (p.attributes?.city || "Berlin") === "Berlin";
  const tasks = cases.filter((c) => c.status !== "done" && (unit(w, c.unit).city === "Berlin") === berlin).flatMap((c) => guideFor(w, c).tasks.filter((t) => t.who === kind && !t.done).map((t) => ({ case: c.id, flat: c.unitName, title: c.title, urgency: c.urgency, task: t.id, at: t.pinName, room: t.room, say: t.say, photo: t.photo?.ask || null })));
  const jobs = w.jobs.filter((j) => (j.assignees || []).includes(name) && j.status !== "finished" && j.scheduledDate >= day(w.now) && j.scheduledDate <= day(w.now + 864e5)).map((j) => ({ name: j.name, date: j.scheduledDate, time: j.scheduledTime, flat: unit(w, j.unitResourceId)?.name || "" }));
  return { name, role: p.type === "Employee" ? "Field Ops" : p.type, about: p.attributes?.availability || p.description || "", tasks: tasks.sort((a, b) => ({ urgent: 0, high: 1, medium: 2, low: 3 })[a.urgency] - ({ urgent: 0, high: 1, medium: 2, low: 3 })[b.urgency]), jobs };
}
