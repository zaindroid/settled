// Cases: a guest problem with its steps, worked on until the proof is there.
//   openDay(w, decide)        the board at the snapshot: read every active chat, add what the data shows
//   work(w, c)                do every step that can be done now
//   happen(w, cases, event)   something new: a message, a call back, a lock event. Cases change with it.
//   replay(w, cases, until)   the rest of the day, event by event
import { at, unit, reservation, guestName, guests, conversationOf, lines, alive, arrives, leaves, freeFlats, act, hhmm, day, inStay, propertyName } from "./world.mjs";
import { readChat, readMessage, conditionHolds, PROBLEMS, urgencyFor, sameProblem } from "./triage.mjs";
import { scan, nextGuestAtRisk, sameBuildingLinks } from "./findings.mjs";
import { playFor, party, say, check, TEAMS, SLA_MINUTES } from "./playbook.mjs";
import { pool } from "./decide.mjs";
import { isLanguage, detectLanguage } from "./lang.mjs";

const H = 3600e3;
let counter = 0;
const RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const HEAT = /heat|heiz|radiator|hot water|warmwasser|shower|boiler|cold|kalt/i;

/** A short title a person can read at a glance, from the kind of case and the words of the message behind it. */
export function titleOf(category, quote = "", flags = {}) {
  const q = String(quote || "");
  const pick = (table, fallback) => (table.find(([re]) => re.test(q)) || [null, fallback])[1];
  switch (category) {
    case "cannot_enter": return "Cannot get into the flat";
    case "broken": return pick([[/smoke detector|rauchmelder/i, "Smoke detector keeps beeping"], [/F\.?28|boiler|no heating|heizung|therme/i, "No heating and no hot water"], [/very cold|radiator/i, "Flat is cold, no hot water"], [/hot water|shower|warmwasser|dusche/i, "No hot water"], [/washing machine|waschmaschine/i, "Washing machine does not work"], [/heat/i, "No heating"]], "Something in the flat is broken");
    case "building": return HEAT.test(q) ? "No heating or hot water in the building" : "Problem in the whole building";
    case "wifi": return "Internet is down";
    case "not_clean": return "Flat was not ready on arrival";
    case "health": return pick([[/mould|mold|schimmel/i, "Mould in the flat"]], "Health risk in the flat");
    case "pest": return pick([[/bed ?bug|bites|bugs|wanzen/i, "Bed bugs suspected"]], "Pests in the flat");
    case "noise": return "Noise complaint";
    case "extend_stay": return "Wants to stay longer";
    case "late_checkout": { const t = q.match(/(?:bis|until|till)\s+(\d{1,2})(?:[:.](\d\d))?\s*(?:uhr|h\b|o'clock)?/i); return t ? `Late check-out until ${t[1].padStart(2, "0")}:${t[2] || "00"}` : "Late check-out"; }
    case "early_checkin": return /(leave|drop|store|abstellen|lasciare)[^.?!]*(bags|luggage|gepäck|bagagli)/i.test(q) ? "Wants to drop bags before check-in" : "Early check-in";
    case "parking": return pick([[/remote|fernbedienung/i, "Cannot find the garage remote"]], "Parking question");
    case "item_request": return pick([[/high ?chair|seggiolone|hochstuhl/i, "Asks for a high chair"], [/cot|lettino|culla|kinderbett|babybett/i, "Asks for a baby cot"]], "Asks for an item");
    case "pets": return "Wants to bring a dog";
    case "compensation": return flags.promise ? "Promised compensation never came" : pick([[/parking|garage/i, "Wants the parking fee back"], [/hotel/i, "Wants the hotel paid"]], "Asks for money back");
    case "arrival": return /late|delay|ritardo|verspät|around \d|land/i.test(q) ? "Late arrival" : "Arrival question";
    default: return category;
  }
}

const situationOf = (w, reservationId, unitId) => w.situations.find((s) => (s.refs?.reservationResourceIds || []).includes(reservationId))?.id || (reservationId ? null : w.situations.find((s) => (s.refs?.unitResourceIds || []).includes(unitId) && !(s.refs?.reservationResourceIds || []).length)?.id) || null;
/** The language to write to a guest in: what they wrote in, else what the booking says. */
export const languageOf = (w, r) => w.languages?.[r?.resourceId] || (isLanguage(r?.guest?.preferredLanguage) ? r.guest.preferredLanguage : "en");

function newCase(w, { category, unitId, reservationId = null, reservations = null, urgency = "medium", title = null, quote = "", reading = null, finding = null, situation = null, parent = null }) {
  const play = playFor(category) || playFor("broken"), r = reservationId ? reservation(w, reservationId) : null, u = unit(w, unitId);
  const c = {
    id: `C${String(++counter).padStart(2, "0")}`, category, topic: play.topic, unfit: !!play.unfit, unit: unitId, unitName: u?.name || "", place: u ? `${propertyName(w, u)}, ${u.city}` : "", reservation: reservationId, reservations: reservations || (reservationId ? [reservationId] : []),
    guest: r ? guestName(r) : null, language: reading?.language && reading.language !== "other" ? reading.language : languageOf(w, r), urgency, flags: reading?.flags || {}, quote: String(quote || ""), title: title || titleOf(category, quote, reading?.flags || {}), situation, parent, status: "open", openedAt: w.now, dueAt: w.now + SLA_MINUTES[urgency] * 60000,
    proactive: !!finding && !reading, findingTitle: finding?.title || null, facts: [], evidence: [], vars: {}, links: [], timeline: [],
    steps: stepsOf(play),
  };
  if (reading?.evidence) for (const [k, e] of Object.entries(reading.evidence)) c.evidence.push({ about: k, ...e });
  if (finding) { c.facts.push({ text: finding.why, source: "data" }); c.evidence.push(...finding.evidence.map((e) => ({ about: "data", ...e }))); }
  note(w, c, "opened", finding && !reading ? "Found in the data, before anyone wrote" : "Opened from the guest's messages", "system");
  return c;
}
const stepsOf = (play) => play.steps.map((s) => ({ id: s.id, text: s.text, team: TEAMS[s.team] || s.team, kind: s.kind, state: "open", note: null, at: null, spec: s }));
function note(w, c, kind, text, by = "system") { c.timeline.push({ at: w.now, kind, by, text }); }
const step = (c, id) => c.steps.find((s) => s.id === id);
const done = (c, s, text) => { s.state = "done"; s.at = c._now; if (text) s.note = text; };
const ready = (c, s) => (s.spec.after || []).every((id) => !step(c, id) || step(c, id).state === "done");
const centralHeating = (w, unitId) => /central/i.test(unit(w, unitId)?.profile?.technical?.heating || "");

/** It is the building, not the flat: the case gets the building's play. Only before anything was done on it. */
function toBuilding(w, c) {
  if (c.category !== "broken" || c.steps.some((s) => s.state !== "open")) return;
  const play = playFor("building");
  c.category = "building"; c.topic = play.topic; c.steps = stepsOf(play); c.title = titleOf("building", c.quote || "heating");
}

function summarise(c) {
  c.openSteps = c.steps.filter((s) => s.state !== "done");
  const waitingPerson = c.steps.filter((s) => s.state === "waiting" && s.kind === "person");
  c.needsPerson = waitingPerson.map((s) => ({ step: s.id, text: s.text, team: s.team, recommend: s.note }));
  c.status = c.openSteps.length === 0 ? "done" : c.steps.every((s) => s.state === "done" || s.kind === "proof") ? "waiting for proof" : "open";
  c.verdict = c.status === "done" ? "Done, with proof." : `${c.openSteps.length} thing${c.openSteps.length === 1 ? "" : "s"} still open before this is fixed.`;
  c.next = c.openSteps.find((s) => s.kind !== "proof")?.text.toLowerCase() || "waiting for the confirmation";
  return c;
}

/** A prepared decision is taken, by a person or by autopilot. What follows from it is written into the log in plain words. */
export function approveStep(w, c, s, by = "autopilot") {
  const rec = s.state === "waiting" && s.note ? s.note : s.spec.recommend ? s.spec.recommend(w, c) : "";
  c._now = w.now;
  act(w, { kind: "decision", to: s.team, text: rec, caseId: c.id });
  s.spec.effect?.(w, c);
  done(c, s, `${by === "autopilot" ? "Approved" : "Approved by a person"}: ${rec}`);
  if (s.spec.tell) send(w, c, s.spec.tell(w, c));   // the guest hears the decision at once
}

/** Does every step that can be done now. Safe steps are done by the system; decisions wait for a person unless autopilot is on. */
export function work(w, c, { autopilot = false } = {}) {
  c._now = w.now;
  summarise(c);
  for (let changed = true; changed;) {
    changed = false;
    for (const s of c.steps) {
      if (s.state !== "open" || !ready(c, s)) continue;
      const spec = s.spec;
      if (spec.when && !spec.when(w, c)) { c.steps = c.steps.filter((x) => x !== s); changed = true; break; } // a step that only applies in some cases
      if (spec.kind === "check") {
        const res = check(spec.check, w, c);
        Object.assign(c.vars, res.vars || {}); c.facts.push({ text: res.fact, source: "data" }); done(c, s, res.fact); changed = true;
        // a double booking is talked through with the guest who has to move
        if (res.vars?.moveReservation) { const m = reservation(w, res.vars.moveReservation); c.reservation = m.resourceId; c.guest = guestName(m); c.language = languageOf(w, m); }
      } else if (spec.kind === "hold") {
        const r = reservation(w, c.vars.moveReservation || c.reservation), from = Math.max(w.now, arrives(r)), free = freeFlats(w, c.unit, from, leaves(r), guests(r))[0];
        if (free) { w.holds.push({ unit: free.resourceId, from, to: leaves(r), caseId: c.id }); c.vars.heldName = free.name; c.vars.heldSame = free.building === unit(w, c.unit).building; done(c, s, `Held ${free.name} until the guest answers.`); act(w, { kind: "hold", to: free.name, text: `${free.name} is held for ${guestName(r)} so they can move there`, caseId: c.id }); }
        else { done(c, s, "No flat of ours is free for those nights."); c.facts.push({ text: "No replacement flat is free for those nights.", source: "data" }); }
        changed = true;
      } else if (spec.kind === "job") {
        const name = spec.name || `${c.title}`.slice(0, 80);
        w.jobs.push({ jobId: `K-${c.id}-${s.id}`, unitResourceId: c.unit, reservationResourceId: c.reservation, name, department: spec.department, status: "not_started", statusName: "Not Started", scheduledDate: day(w.now), scheduledTime: null, assignees: [], notes: c.facts.map((f) => f.text).join(" ").slice(0, 300) });
        act(w, { kind: "job", to: spec.department, text: `job created: ${name} in ${c.unitName}`, caseId: c.id }); done(c, s, `Job "${name}" created.`); changed = true;
      } else if (spec.kind === "ask") {
        const to = party(w, c, spec.role);
        act(w, { kind: spec.role === "owner" ? "email" : "call", to, text: `${spec.role === "owner" ? "writes to the owner" : "calls"} ${to} about ${spec.about ? spec.about(w, c) : `"${c.title}" in ${c.unitName}`}`, caseId: c.id });
        s.state = "waiting"; s.at = w.now; s.note = `Asked ${to} at ${hhmm(w.now)}. Waiting for an answer.`; s.party = to; changed = true;
      } else if (spec.kind === "person") {
        if (autopilot) approveStep(w, c, s);
        else { s.state = "waiting"; s.at = w.now; s.note = spec.recommend ? spec.recommend(w, c) : ""; }
        changed = true;
      } else if (spec.kind === "reply") {
        summarise(c);
        if (spec.all) { // one message per affected guest, each in their own chat
          const told = [];
          for (const id of c.reservations) { const r = reservation(w, id), one = { ...c, reservation: id, guest: guestName(r), language: languageOf(w, r) }; send(w, one, say(spec.say, w, one)); told.push(guestName(r)); }
          done(c, s, `Told: ${told.join(", ")}.`); changed = true; continue;
        }
        const text = say(spec.say, w, c);
        done(c, s, text); send(w, c, text, s); changed = true;
      }
    }
  }
  // proof that needs no word from anyone
  const p = step(c, "proof");
  if (p && p.state !== "done") {
    if (p.spec.how === "lock") { const ids = new Set((unit(w, c.unit).accessInfo?.checkInSteps || []).map((x) => x.lock?.smartLockResourceId)); const lock = w.locks.find((l) => ids.has(l.resourceId) && l.batteryLevel != null); if (lock && lock.batteryLevel >= 40 && lock.status === "online") done(c, p, `${lock.name} reports ${lock.batteryLevel}% battery.`); }
    if (p.spec.how === "guest_told" && c.steps.filter((s) => s.kind === "reply").every((s) => s.state === "done") && c.steps.every((s) => s === p || s.state === "done")) done(c, p, "Guest was told.");
  }
  return summarise(c);
}

/** A message to a guest. It is written from the play's text first; `localise` then puts it into the guest's language. */
function send(w, c, text, s = null) {
  const entry = act(w, { kind: "message", to: c.guest || "guest", text, caseId: c.id });
  const conv = c.reservation && conversationOf(w, c.reservation);
  const message = conv ? { id: `k-${w.log.length}`, body: text, isIncoming: false, sentBy: "Settled", date: new Date(w.now).toISOString() } : null;
  if (message) conv.messages.push(message);
  const line = { at: w.now, kind: "message", by: "Settled", text };
  c.timeline.push(line);
  (w.outbox ||= []).push({ language: c.language || "en", template: text, entry, message, line, step: s });
}

/**
 * Every message that waits in the outbox is put into the guest's language. `write({text, language})` returns
 * {ok, text}; when its check fails the English text stays. The log keeps the source text, so "If" conditions
 * are always judged on the same words.
 */
export async function localise(w, write) {
  const batch = (w.outbox || []).splice(0);
  if (!write) return;
  await pool(batch.filter((m) => m.language && m.language !== "en").map((m) => async () => {
    let out; try { out = await write({ text: m.template, language: m.language, keep: w.units.map((u) => u.name) }); } catch { return; }
    if (!out?.ok) { m.line.checked = "kept the source text: " + (out?.missing?.length ? `"${out.missing.join('", "')}" did not survive` : "no rewrite"); return; }
    m.entry.sent = out.text; m.entry.language = m.language;
    if (m.message) m.message.body = out.text;
    m.line.text = out.text; m.line.source = m.template; m.line.language = m.language;
    if (m.step && m.step.note === m.template) { m.step.note = out.text; m.step.source = m.template; }
  }), 6);
}

/** The board at the snapshot. */
export async function openDay(w, decide, { autopilot = false, write = null } = {}) {
  counter = 0;
  w.languages = {}; w.outbox = [];
  const cases = [], findings = scan(w);
  // 1. every chat with a guest message in the last day and a half, read side by side
  const active = w.conversations.map((conv) => { const r = reservation(w, conv.reservationResourceId), chat = lines(conv, w.now), lastGuest = [...chat].reverse().find((l) => l.incoming); return r && alive(r) && lastGuest && w.now - lastGuest.at <= 36 * H ? { conv, r, lastGuest } : null; }).filter(Boolean);
  const readings = await pool(active.map(({ conv, r }) => () => {
    const u = unit(w, r.unitResourceId), context = `Flat: ${u.name}, ${u.city}. Guest: ${guestName(r)}, ${r.arrivalDate} to ${r.departureDate}, ${inStay(w, r) ? "staying now" : arrives(r) > w.now ? "not arrived yet" : "already left"}.`;
    return readChat({ conversation: conv, decide, upTo: w.now, context, inFlat: arrives(r) <= w.now && r.departureDate >= day(w.now) });
  }), 6);
  active.forEach(({ r, lastGuest }, i) => {
    const reading = readings[i];
    if (!reading) return;
    if (reading.language !== "other") w.languages[r.resourceId] = reading.language;
    const hoursToArrival = (arrives(r) - w.now) / H;
    for (const [slot, kind] of [["main", reading.main], ["also", reading.also]]) {
      if (!kind || kind === "none") continue;
      if (kind === "arrival" && !reading.flags.waiting) continue;
      let category = kind;
      const quote = reading.evidence[slot]?.text || lastGuest.text;
      // cold radiators and cold water in a house with central heating: the building, not this flat
      if (category === "broken" && (reading.open.building >= 0.7 || reading.main === "building") && centralHeating(w, r.unitResourceId) && HEAT.test(quote)) category = "building";
      const urgency = urgencyFor(category, slot === "main" ? reading.urgency : PROBLEMS.includes(category) ? "high" : "medium", { hoursToArrival });
      cases.push(newCase(w, { category, unitId: r.unitResourceId, reservationId: r.resourceId, urgency, quote, reading: slot === "main" ? reading : { ...reading, evidence: reading.evidence.also ? { main: reading.evidence.also } : {} }, situation: situationOf(w, r.resourceId, r.unitResourceId) }));
    }
  });
  // 2. what the data shows without anyone writing
  for (const f of findings) attach(w, cases, f);
  for (const c of cases) work(w, c, { autopilot });
  refresh(w, cases, autopilot);
  await localise(w, write);
  return cases;
}

function mailTitle(f) {
  const m = f.mail, text = `${m.subject} ${m.body}`;
  if (/l[aä]rm|noise|polizei/i.test(text)) return "Noise complaint from the building, police were called";
  if (m.code) return `New house door code from ${m.date || "next month"}, guests not told`;
  if (/heiz|heating/i.test(text)) return `Heating off in the building ${m.date === undefined || !m.from_ ? "" : `${m.from_} to ${m.to_}`}, guests not told`.replace(/\s+,/, ",");
  return `Unread mail: ${m.subject}`;
}

function attach(w, cases, f) {
  if (cases.some((c) => c.findingKeys?.includes(f.key))) return null;
  if (f.kind === "mail") {
    // the mail may explain a problem a guest already reported: say so on that case
    const text = f.mail.subject + f.mail.body, topic = /heiz|heating|warmwasser|hot water/i.test(text) ? HEAT : /l[aä]rm|noise|polizei/i.test(text) ? /noise|police/i : null;
    for (const c of cases) if (topic && f.units.includes(c.unit) && topic.test(`${c.title} ${c.quote}`) && ["broken", "building", "noise"].includes(c.category) && c.status !== "done") {
      c.facts.push({ text: `An unread mail explains this: "${f.mail.subject}" from ${f.mail.from}, received ${f.mail.receivedAt.slice(0, 16).replace("T", " ")}.${f.mail.from_ ? ` Planned ${f.mail.date || "today"} ${f.mail.from_} to ${f.mail.to_}.` : ""} Nobody told the guests.`, source: "emails" });
      c.evidence.push(...f.evidence.map((e) => ({ about: "mail", ...e }))); c.explainedBy = f.mail.subject; c.notice = f.mail;
      if (topic === HEAT) { toBuilding(w, c); c.building = true; }
    }
    const noise = /l[aä]rm|noise|polizei/i.test(text);
    const c = newCase(w, { category: noise ? "noise" : "notice", unitId: f.unit, reservationId: f.reservations[0], reservations: f.reservations, urgency: f.urgency, title: mailTitle(f), finding: f, situation: situationOf(w, f.reservations[0], f.unit) || w.situations.find((x) => (x.refs?.unitResourceIds || []).some((u) => f.units.includes(u)) && new RegExp(noise ? "noise|police" : "\\0", "i").test(x.title))?.id || null });
    c.mail = f.mail; c.findingKeys = [f.key]; cases.push(c);
    return c;
  }
  if (f.kind === "waiting") { const c = cases.find((x) => x.reservation === f.reservations[0]); if (c) { c.waitedMinutes = f.waitedMinutes; (c.findingKeys ||= []).push(f.key); } return null; }
  const category = f.kind === "weak_lock" ? "weak_lock" : f.kind === "broken_equipment" ? "wrong_info" : f.category, parent = f.parent ? cases.find((x) => x.id === f.parent) : null;
  const c = newCase(w, { category, unitId: f.unit, reservationId: f.reservations[f.reservations.length - 1], reservations: f.reservations, urgency: f.urgency, title: f.title, finding: f, situation: situationOf(w, f.reservations[0], f.unit) || situationOf(w, f.reservations[f.reservations.length - 1], f.unit) || parent?.situation || null, parent: f.parent || null });
  c.findingKeys = [f.key];
  cases.push(c);
  return c;
}
function refresh(w, cases, autopilot) {
  for (const f of [...scan(w), ...nextGuestAtRisk(w, cases)]) { const c = attach(w, cases, f); if (c) work(w, c, { autopilot }); }
  for (const c of cases) c.links = [];
  for (const l of sameBuildingLinks(w, cases)) { cases.find((c) => c.id === l.a).links.push({ id: l.b, why: `same building, same problem (${l.topic})` }); cases.find((c) => c.id === l.b).links.push({ id: l.a, why: `same building, same problem (${l.topic})` }); }
  for (const c of cases) { c.overdue = c.status !== "done" && w.now > c.dueAt && !c.timeline.some((t) => t.kind === "message"); summarise(c); }
}

const raise = (w, c) => {
  const top = PROBLEMS.includes(c.category) || c.unfit || c.category === "weak_lock" ? "urgent" : "high", next = { low: "medium", medium: "high", high: top, urgent: "urgent" }[c.urgency] || "high";
  if (RANK[next] < RANK[c.urgency]) { c.urgency = next; c.dueAt = w.now + SLA_MINUTES[next] * 60000; note(w, c, "raised", `This got more serious. Now ${next}.`); }
};
const hi = (c) => `Hi ${(c.guest || "there").split(" ")[0]}`;
const freeFor = (w, c) => { const r = reservation(w, c.reservation); return freeFlats(w, c.unit, w.now, leaves(r), guests(r))[0] || null; };
const extraStep = (w, c, move) => c.steps.splice(c.steps.length - 1, 0, { id: "approve_extra", text: move ? "Guest asks to move or for a hotel: decide and answer today" : "Guest asks for money back: decide within the limits and answer", team: TEAMS.ge, kind: "person", state: "open", note: null, at: null,
  spec: { kind: "person",
    recommend: (w2, c2) => { const free = move ? freeFor(w2, c2) : null; return move ? (free ? `Offer ${free.name}.` : "No flat is free. Offer a hotel tonight or the unused nights back. Fix first, compensate second.") : "Offer compensation for the time the problem lasted, within the limits. A refund alone does not close the case."; },
    tell: (w2, c2) => { const free = move ? freeFor(w2, c2) : null; return move ? (free ? `${hi(c2)}, yes: ${free.name} is free and I am holding it for you. Would you like to move today? I will send the check-in details the moment you say yes.` : `${hi(c2)}, none of our other flats is free tonight. We pay for a hotel tonight, please send me the receipt, or you get the unused nights back if you prefer to leave. Which do you prefer?`) : `${hi(c2)}, yes, you will get money back for the time this lasted. I will send you the exact amount today. First I make sure it gets fixed.`; } } });
const planB = (w, c) => c.steps.splice(c.steps.length - 1, 0, { id: "plan_b", text: "No fix today: decide where the guest sleeps warm tonight", team: TEAMS.pm, kind: "person", state: "open", note: null, at: null,
  spec: { kind: "person",
    recommend: (w2, c2) => { const f = freeFor(w2, c2); return f ? `Move the guest to ${f.name} today.` : "No flat is free. Bring more heaters now and offer a hotel tonight; compensate the cold nights."; },
    tell: (w2, c2) => { const f = freeFor(w2, c2); return f ? `${hi(c2)}, it cannot be fixed today. ${f.name} is free and warm, and I am holding it for you. Would you like to move today?` : `${hi(c2)}, I have to be honest: it cannot be fixed today. More heaters are on the way to you now. If you prefer a hotel tonight, we pay for it, and the cold nights are refunded in any case.`; } } });

/** A guest writes: one reading of the message against the guest's cases, then the cases change, then one answer. */
async function guestWrites(w, cases, event, text, decide, autopilot) {
  const who = event.by.match(/\(([^)]+)\)/)?.[1], r = (event.refs?.reservationResourceId && reservation(w, event.refs.reservationResourceId)) || w.reservations.find((x) => guestName(x) === who && alive(x));
  if (!r) return;
  let conv = conversationOf(w, r.resourceId);
  if (!conv) { conv = { reservationResourceId: r.resourceId, messages: [] }; w.conversations.push(conv); }
  conv.messages.push({ id: `e-${event.at}`, body: text, isIncoming: true, sentBy: null, date: event.at });
  const own = cases.filter((c) => c.category !== "notice" && (c.reservation === r.resourceId || c.reservations.includes(r.resourceId))).sort((a, b) => (a.status === "done") - (b.status === "done")).slice(0, 6);
  const u = await readMessage({ conversation: conv, decide, upTo: w.now, topics: own.map((c) => ({ id: c.id, title: c.title })) });
  if (!u) return;
  // the short list of the reading did not have it: the script, or one question over every language
  const spoken = u.language !== "other" ? u.language : await detectLanguage(text, decide);
  if (spoken) w.languages[r.resourceId] = spoken;
  for (const c of own) if (c.reservation === r.resourceId) c.language = languageOf(w, r);
  const open = own.filter((c) => c.status !== "done"), hits = u.cases.map((x) => ({ ...x, c: own.find((c) => c.id === x.id) })).filter((x) => x.about >= 0.5 || x.fixed || x.still);
  let primary = hits.filter((x) => x.c.status !== "done").sort((a, b) => b.about - a.about)[0]?.c || [...open].sort((a, b) => RANK[a.urgency] - RANK[b.urgency])[0] || null;
  const created = [], add = (category, extra = {}) => {
    let kind = category;
    if (kind === "broken" && HEAT.test(text) && centralHeating(w, r.unitResourceId) && cases.some((x) => x.category === "building" && x.status !== "done" && unit(w, x.unit).building === unit(w, r.unitResourceId).building)) kind = "building";
    const c = newCase(w, { category: kind, unitId: r.unitResourceId, reservationId: r.resourceId, urgency: urgencyFor(kind, PROBLEMS.includes(kind) ? "high" : "medium", { hoursToArrival: (arrives(r) - w.now) / H }), quote: text, reading: { language: languageOf(w, r), flags: {}, evidence: { main: u.line } }, situation: situationOf(w, r.resourceId, r.unitResourceId) || event.situation || null, parent: primary?.id || null, ...extra });
    cases.push(c); created.push(c); return c;
  };
  for (const x of hits.length ? hits : primary ? [{ c: primary }] : []) note(w, x.c, "guest", text, `${guestName(r)}${event.via ? ` (${event.via})` : ""}`);
  let closed = null;
  for (const x of hits) {
    const c = x.c, p = step(c, "proof"), claimed = c.status === "done" || c.steps.some((s) => s.kind === "ask" && s.state === "done" && /fixed|done|finished|repaired/i.test(s.note || ""));
    if (x.fixed && c.status !== "done" && p && p.spec.how === "guest") {
      c._now = w.now; done(c, p, `Guest, ${hhmm(w.now)}: "${text.slice(0, 120)}"`); c.evidence.push({ about: "proof", n: u.line.n, at: u.line.at, text: u.line.text }); note(w, c, "proof", "The guest confirmed it. Case can close.");
      for (const s of c.steps) if (s !== p && s.state !== "done" && s.kind !== "person") done(c, s, "No longer needed: the guest confirmed it works.");
      closed = c;
    } else if (x.still && claimed) { if (p) { p.state = "open"; p.note = null; } c.conflict = { said: "reported as fixed", but: text, at: w.now }; note(w, c, "conflict", `Reported as fixed, but the guest says: "${text.slice(0, 120)}". Reopened.`); }
  }
  // the guest writes from inside: that is the proof a door case waits for
  if (u.inside && !u.lockedOut) for (const c of open.filter((x) => x.category === "cannot_enter")) { const p = step(c, "proof"); c._now = w.now; if (p && p.state !== "done") { done(c, p, `Guest, ${hhmm(w.now)}, writes from inside the flat: "${text.slice(0, 100)}"`); note(w, c, "proof", "The guest is inside."); for (const s of c.steps) if (s.kind === "ask" && s.state !== "done") done(c, s, "No longer needed: the guest is inside."); closed ||= c; if (primary === c) primary = null; } }
  if ((u.lockedOut || u.newTopic === "cannot_enter") && !open.some((c) => c.category === "cannot_enter")) { const lock = open.find((c) => c.category === "weak_lock"); if (lock) raise(w, lock); primary = add("cannot_enter", { urgency: "urgent", parent: lock?.id || null }); }
  if (u.worse && primary && !created.includes(primary)) raise(w, primary);
  const target = primary && (PROBLEMS.includes(primary.category) || primary.category === "wrong_info") ? primary : null;
  if ((u.wantsMove || u.wantsMoney) && target && !step(target, "approve_extra")) extraStep(w, target, u.wantsMove);
  if (u.wantsMoney && !target && !["pets", "move"].includes(primary?.category) && !open.some((c) => c.category === "compensation")) add("compensation");
  let topic = ["compensation", "cannot_enter", "none"].includes(u.newTopic) ? null : u.newTopic;
  const moving = open.find((c) => c.category === "move" && c.reservation === r.resourceId);
  if (["arrival", "early_checkin", "parking"].includes(topic) && moving) { topic = null; primary = moving; }   // this guest is being moved: questions about the old flat get the offer again
  if (topic && !open.some((c) => sameProblem(c.category, topic)) && !created.some((c) => sameProblem(c.category, topic))) {
    const c = add(topic), lock = open.find((x) => x.category === "weak_lock" && x.vars.hasBackup);
    if (c.category === "arrival" && lock) Object.assign(c.vars, { hasBackup: true, backupHow: lock.vars.backupHow, backupCode: lock.vars.backupCode });
  }
  for (const c of created) work(w, c, { autopilot });
  // every guest message gets one answer that says where things stand
  if (created.length) return;
  if (closed) return send(w, closed, say("solved", w, closed));
  if (!primary) return;
  summarise(primary);
  send(w, primary, say(primary.category === "cannot_enter" ? "enter" : primary === moving ? "rebook" : "status", w, primary));
}

/** Does this event answer the party a step is waiting for? By name, by the company a person works for, or by role. */
function answers(w, event, text, s) {
  const by = String(event.by || ""), role = s.spec.role, p = w.people.find((x) => x.name === by);
  if (by.includes(s.party) || (s.party.length > 3 && s.party.includes(by) && by.length > 3)) return true;
  if (p && p.description === s.party) return true;                                  // a cleaner of the partner that was asked
  if (role === "building" && /building management/i.test(event.text || "")) return true;
  if (role === "owner" && p?.type === "Owner") return true;
  return false;
}

/** One event of the day arrives. */
export async function happen(w, cases, event, decide, { autopilot = false, write = null } = {}) {
  w.now = at(event.at);
  w.languages ||= {};
  const mine = cases.filter((c) => (event.refs?.reservationResourceId && c.reservations.includes(event.refs.reservationResourceId)) || (c.situation && c.situation === event.situation));
  const text = String(event.text || "").replace(/^If [^:]+:\s*/, "");
  if (event.kind === "guest_message") await guestWrites(w, cases, event, text, decide, autopilot);
  else if (event.kind === "device_event") {
    const m = text.match(/battery[^\d]*(\d+)\s*%/i), name = text.match(/(?:lock|Keypad)\s+([A-Za-zäöü]+ \d+)/)?.[1];
    const lock = name && w.locks.find((l) => l.name === name || l.name.endsWith(name));
    if (lock && m) lock.batteryLevel = Number(m[1]);
    if (lock && /not reachable/i.test(text)) lock.status = "offline";
    for (const c of mine) {
      note(w, c, "device", text, "System");
      // the battery got worse and nobody confirmed the change: chase, do not wait
      if (c.category === "weak_lock" && c.status !== "done" && lock && m && lock.batteryLevel <= 5) { raise(w, c); c.facts.push({ text: `${hhmm(w.now)}: ${text}`, source: "smart_locks" }); const s = step(c, "oncall"); if (s && s.state === "waiting") { act(w, { kind: "call", to: s.party, text: `calls ${s.party} again: the lock of ${c.unitName} is at ${lock.batteryLevel}%, change it before the guest arrives tonight`, caseId: c.id }); s.note = `Asked ${s.party} at ${hhmm(s.at)} and again at ${hhmm(w.now)} (battery ${lock.batteryLevel}%). No answer yet.`; } }
    }
  } else if (event.kind === "new_booking") {
    const u = w.units.find((x) => text.includes(x.name) || (x.name.split(" ").pop().length > 3 && text.includes(x.name.split(" ").pop()))), d = [...text.matchAll(/(\d{1,2}) (November|December)/g)].map((x) => `2026-${x[2] === "November" ? "11" : "12"}-${String(x[1]).padStart(2, "0")}`);
    if (u && d.length === 2) w.reservations.push({ resourceId: `rsv-new-${event.at}`, unitResourceId: u.resourceId, lifecycleState: "confirmed", paymentState: "paid", channelName: "airbnbOfficial", arrivalDate: d[0], departureDate: d[1], checkInTime: "15:00", checkOutTime: "10:00", reservationCreatedAt: event.at, guest: { fullName: "New guest", composition: { numberOfGuests: 2 } } });
    for (const c of mine) { note(w, c, "calendar", text, "System"); if (c.category === "extend_stay") { const s = step(c, "calendar"); if (s) { const res = check("extend", w, c); Object.assign(c.vars, res.vars); s.note = res.fact; c.facts.push({ text: `After the new booking: ${res.fact}`, source: "data" }); } } }
  } else {
    // a party answers, or something happens in a flat: it settles the step that waited for that party
    const moved = text.match(/only at (\d{1,2}:\d{2}) instead of (\d{1,2}:\d{2})/i), finished = /job to finished|sets the cleaning job to finished/i.test(text);
    for (const c of mine) {
      note(w, c, event.kind, text, event.by);
      const waiting = c.steps.find((s) => s.state === "waiting" && s.kind === "ask" && answers(w, event, text, s));
      if (waiting) { c._now = w.now; done(c, waiting, `${event.by}, ${hhmm(w.now)}: ${text}`); c.lastAnswer = text.replace(/\.$/, ""); }
      else if (["outside_world", "technician_note"].includes(event.kind)) c.lastAnswer = text.replace(/\.$/, "");
      c.facts.push({ text: `${event.by}, ${hhmm(w.now)}: ${text}`, source: event.kind });
      // the cleaner starts at another time: the plan and both guests of the changeover follow
      if (moved && ["late_checkout", "early_checkin"].includes(c.category) && c.vars.cleanAt === moved[2].padStart(5, "0") && c.status !== "done") {
        for (const j of w.jobs) if (j.unitResourceId === c.unit && j.department === "housekeeping" && j.scheduledDate === day(w.now) && j.scheduledTime === c.vars.cleanAt) j.scheduledTime = moved[1].padStart(5, "0");
        c.vars.cleanAt = moved[1].padStart(5, "0"); c.facts.push({ text: `Cleaning moved to ${c.vars.cleanAt}. The guest was told the new time.`, source: "data" }); send(w, c, say("turnover", w, c));
      }
      if (finished && c.category === "early_checkin" && c.status !== "done") { const p = step(c, "proof"); c._now = w.now; send(w, c, say("ready", w, c)); for (const s of c.steps) if (s.kind === "ask" && s.state !== "done") done(c, s, "Cleaning is finished."); done(c, p, `Told at ${hhmm(w.now)}: the flat is ready.`); }
      if (/no safe temporary fix|part arrives on monday|only work again on monday|call back on monday/i.test(text) && ["broken", "building"].includes(c.category) && c.reservation && inStay(w, reservation(w, c.reservation)) && !step(c, "plan_b")) planB(w, c);
      if (/finished|all items ticked|fixed|repaired/i.test(text)) { const p = step(c, "proof"); if (p && p.state !== "done") note(w, c, "claim", "Reported as done. Waiting for proof from the guest before closing."); }
    }
  }
  for (const c of cases) if (c.status !== "done") work(w, c, { autopilot });
  refresh(w, cases, autopilot);
  await localise(w, write);
  return cases;
}

/** Every event of the day in time order. "If …" events only happen when their condition is true for what was done. */
export function agenda(w) {
  return w.situations.flatMap((s) => (s.whatCanStillHappen || []).map((e) => ({ ...e, situation: s.id, kind: String(e.kind).replace(/ /g, "_"), conditional: /^If\b/.test(e.text || "") ? e.text.split(":")[0].replace(/^If\s+/, "") : null }))).sort((a, b) => at(a.at) - at(b.at));
}
export async function replay(w, cases, decide, { until = Infinity, autopilot = true, write = null, onStep = null } = {}) {
  const steps = [];
  for (const event of agenda(w)) {
    if (at(event.at) > until) break;
    let fired = true, judged = null;
    if (event.conditional) {
      w.now = at(event.at);
      const log = w.log.filter((x) => cases.some((c) => c.id === x.caseId && c.situation === event.situation));
      const happened = steps.filter((s) => s.fired && s.situation === event.situation).map((s) => ({ at: at(s.at), by: s.by, text: String(s.text).replace(/^If [^:]+:\s*/, "") }));
      fired = await conditionHolds({ condition: event.conditional, log, happened, background: w.situations.find((x) => x.id === event.situation)?.whatIsGoingOn || "", now: w.now, decide });
      judged = { condition: event.conditional, against: log.map((x) => `${x.kind}${x.to ? " to " + x.to : ""}: ${x.text || ""}`), answer: fired };
    }
    if (fired) await happen(w, cases, event, decide, { autopilot, write });
    const entry = { at: event.at, situation: event.situation, kind: event.kind, by: event.by, text: event.text, fired, judged, board: JSON.parse(JSON.stringify(board(w, cases))) }; // a copy: the board as it was at this moment
    steps.push(entry); onStep?.(entry);
  }
  return steps;
}

/** The board: what a person sees. */
export function board(w, cases) {
  const list = cases.map((c) => ({ id: c.id, situation: c.situation, title: c.title, quote: c.quote || null, unit: c.unitName, unitId: c.unit, place: c.place, guest: c.guest, category: c.category, urgency: c.urgency, status: c.status, verdict: c.verdict, proactive: c.proactive, overdue: !!c.overdue, waitedMinutes: c.waitedMinutes || null, language: c.language, flags: Object.keys(c.flags || {}).filter((k) => c.flags[k]), parent: c.parent, links: c.links, conflict: c.conflict || null, needsPerson: c.needsPerson, explainedBy: c.explainedBy || null,
    steps: c.steps.map((s) => ({ id: s.id, text: s.text, team: s.team, kind: s.kind, state: s.state, note: s.note, source: s.source || null, at: s.at })), facts: c.facts, evidence: c.evidence, timeline: c.timeline }))
    .sort((a, b) => (a.status === "done") - (b.status === "done") || RANK[a.urgency] - RANK[b.urgency]);
  const open = list.filter((c) => c.status !== "done");
  return { now: new Date(w.now).toISOString(), clock: `${day(w.now)} ${hhmm(w.now)}`, counts: { open: open.length, done: list.length - open.length, proactive: list.filter((c) => c.proactive).length, needsPerson: open.reduce((n, c) => n + c.needsPerson.length, 0), actions: w.log.length }, cases: list };
}
