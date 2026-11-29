// Cases: a guest problem with its steps, worked on until the proof is there.
//   openDay(w, decide)        the board at the snapshot: read every active chat, add what the data shows
//   work(w, c)                do every step that can be done now
//   happen(w, cases, event)   something new: a message, a call back, a lock event. Cases change with it.
//   replay(w, cases, until)   the rest of the day, event by event
import { at, unit, reservation, guestName, conversationOf, lines, alive, arrives, leaves, freeFlats, act, hhmm, day, inStay } from "./world.mjs";
import { readChat, readUpdate, conditionHolds, CATEGORIES } from "./triage.mjs";
import { scan, nextGuestAtRisk, sameBuildingLinks } from "./findings.mjs";
import { playFor, party, say, check, TEAMS, SLA_MINUTES } from "./playbook.mjs";

const H = 3600e3;
let counter = 0;

function newCase(w, { category, unitId, reservationId = null, reservations = null, urgency = "medium", title, reading = null, finding = null, situation = null, parent = null }) {
  const play = playFor(category) || playFor("broken"), r = reservationId ? reservation(w, reservationId) : null;
  const c = {
    id: `C${String(++counter).padStart(2, "0")}`, category, topic: play.topic, unfit: !!play.unfit, unit: unitId, unitName: unit(w, unitId)?.name || "", reservation: reservationId, reservations: reservations || (reservationId ? [reservationId] : []),
    guest: r ? guestName(r) : null, language: reading?.language || "en", urgency, flags: reading?.flags || {}, title, situation, parent, status: "open", openedAt: w.now, dueAt: w.now + SLA_MINUTES[urgency] * 60000,
    proactive: !!finding && !reading, findingTitle: finding?.title || null, facts: [], evidence: [], vars: {}, links: [], timeline: [],
    steps: play.steps.map((s) => ({ id: s.id, text: s.text, team: TEAMS[s.team] || s.team, kind: s.kind, state: "open", note: null, at: null, spec: s })),
  };
  if (reading?.evidence) for (const [k, e] of Object.entries(reading.evidence)) c.evidence.push({ about: k, ...e });
  if (finding) { c.facts.push({ text: finding.why, source: "data" }); c.evidence.push(...finding.evidence.map((e) => ({ about: "data", ...e }))); }
  note(w, c, "opened", finding && !reading ? "Found in the data, before anyone wrote" : "Opened from the guest's messages", "system");
  return c;
}
function note(w, c, kind, text, by = "system") { c.timeline.push({ at: w.now, kind, by, text }); }
const step = (c, id) => c.steps.find((s) => s.id === id);
const done = (c, s, text) => { s.state = "done"; s.at = c._now; if (text) s.note = text; };
const ready = (c, s) => (s.spec.after || []).every((id) => !step(c, id) || step(c, id).state === "done");

function summarise(c) {
  c.openSteps = c.steps.filter((s) => s.state !== "done");
  const waitingPerson = c.steps.filter((s) => s.state === "waiting" && s.kind === "person");
  c.needsPerson = waitingPerson.map((s) => ({ step: s.id, text: s.text, team: s.team, recommend: s.note }));
  c.status = c.openSteps.length === 0 ? "done" : c.steps.every((s) => s.state === "done" || s.kind === "proof") ? "waiting for proof" : "open";
  c.verdict = c.status === "done" ? "Done, with proof." : `${c.openSteps.length} thing${c.openSteps.length === 1 ? "" : "s"} still open before this is fixed.`;
  c.next = c.openSteps.find((s) => s.kind !== "proof")?.text.toLowerCase() || "waiting for the confirmation";
  return c;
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
      if (spec.kind === "check") {
        const res = check(spec.check, w, c);
        Object.assign(c.vars, res.vars || {}); c.facts.push({ text: res.fact, source: "data" }); done(c, s, res.fact); changed = true;
      } else if (spec.kind === "hold") {
        const r = reservation(w, c.vars.moveReservation || c.reservation), from = Math.max(w.now, arrives(r)), free = freeFlats(w, c.unit, from, leaves(r), r.guest?.numberOfGuests || 1)[0];
        if (free) { w.holds.push({ unit: free.resourceId, from, to: leaves(r), caseId: c.id }); c.vars.heldName = free.name; c.vars.heldSame = free.building === unit(w, c.unit).building; done(c, s, `Held ${free.name} until the guest answers.`); act(w, { kind: "hold", to: free.name, text: `held for ${guestName(r)}`, caseId: c.id }); }
        else { done(c, s, "No flat of ours is free for those nights."); c.facts.push({ text: "No replacement flat is free for those nights.", source: "data" }); }
        changed = true;
      } else if (spec.kind === "job") {
        const name = spec.name || `${c.title}`.slice(0, 80);
        w.jobs.push({ jobId: `K-${c.id}-${s.id}`, unitResourceId: c.unit, reservationResourceId: c.reservation, name, department: spec.department, status: "not_started", statusName: "Not Started", scheduledDate: day(w.now), scheduledTime: null, assignees: [], notes: c.facts.map((f) => f.text).join(" ").slice(0, 300) });
        act(w, { kind: "job", to: spec.department, text: name, caseId: c.id }); done(c, s, `Job "${name}" created.`); changed = true;
      } else if (spec.kind === "ask") {
        const to = party(w, c, spec.role);
        act(w, { kind: spec.role === "owner" ? "email" : "call", to, text: `${spec.role === "owner" ? "writes to the owner" : "calls"} ${to} about ${c.title} in ${c.unitName}`, caseId: c.id });
        s.state = "waiting"; s.at = w.now; s.note = `Asked ${to} at ${hhmm(w.now)}. Waiting for an answer.`; s.party = to; changed = true;
      } else if (spec.kind === "person") {
        const rec = spec.recommend ? spec.recommend(w, c) : "";
        if (autopilot) { act(w, { kind: "decision", to: s.team, text: rec, caseId: c.id }); done(c, s, `Approved: ${rec}`); }
        else { s.state = "waiting"; s.at = w.now; s.note = rec; }
        changed = true;
      } else if (spec.kind === "reply") {
        summarise(c);
        if (spec.all) { // one message per affected guest, each in their own chat
          const told = [];
          for (const id of c.reservations) { const r = reservation(w, id), one = { ...c, reservation: id, guest: guestName(r) }; send(w, one, say(spec.say, w, one)); c.timeline.push(...one.timeline.slice(c.timeline.length)); told.push(guestName(r)); }
          done(c, s, `Told: ${told.join(", ")}.`); changed = true; continue;
        }
        const text = say(spec.say, w, c);
        send(w, c, text); done(c, s, text); changed = true;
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
function send(w, c, text) {
  act(w, { kind: "message", to: c.guest || "guest", text, caseId: c.id });
  const conv = c.reservation && conversationOf(w, c.reservation);
  if (conv) conv.messages.push({ id: `k-${w.log.length}`, body: text, isIncoming: false, sentBy: "Settled", date: new Date(w.now).toISOString() });
  note(w, c, "message", text, "Settled");
}

/** The board at the snapshot. */
export async function openDay(w, decide, { autopilot = false } = {}) {
  counter = 0;
  const cases = [], findings = scan(w);
  const situationOf = (reservationId, unitId) => w.situations.find((s) => (s.refs?.reservationResourceIds || []).includes(reservationId))?.id || (reservationId ? null : w.situations.find((s) => (s.refs?.unitResourceIds || []).includes(unitId) && !(s.refs?.reservationResourceIds || []).length)?.id) || null;
  // 1. every chat with a guest message in the last day and a half
  for (const conv of w.conversations) {
    const r = reservation(w, conv.reservationResourceId), chat = lines(conv, w.now), lastGuest = [...chat].reverse().find((l) => l.incoming);
    if (!r || !alive(r) || !lastGuest || w.now - lastGuest.at > 36 * H) continue;
    const u = unit(w, r.unitResourceId), context = `Flat: ${u.name}, ${u.city}. Guest: ${guestName(r)}, ${r.arrivalDate} to ${r.departureDate}, ${inStay(w, r) ? "staying now" : arrives(r) > w.now ? "not arrived yet" : "already left"}.`;
    const reading = await readChat({ conversation: conv, decide, upTo: w.now, context });
    if (!reading) continue;
    for (const [slot, category] of [["main", reading.main], ["also", reading.also]]) {
      if (!category || category === "none") continue;
      if (category === "arrival" && !reading.flags.waiting) continue;
      const quote = reading.evidence[slot]?.text || lastGuest.text;
      cases.push(newCase(w, { category, unitId: r.unitResourceId, reservationId: r.resourceId, urgency: slot === "main" ? reading.urgency : "medium", title: titleOf(category, quote), reading: slot === "main" ? reading : { ...reading, evidence: reading.evidence.also ? { main: reading.evidence.also } : {} }, situation: situationOf(r.resourceId, r.unitResourceId) }));
    }
  }
  // 2. what the data shows without anyone writing
  for (const f of findings) attach(w, cases, f, situationOf);
  for (const c of cases) work(w, c, { autopilot });
  refresh(w, cases, situationOf, autopilot);
  return cases;
}
const titleOf = (category, quote) => `${({ cannot_enter: "Cannot get in", broken: "Broken in the flat", building: "Building problem", wifi: "Internet down", not_clean: "Flat not clean", health: "Health risk in the flat", pest: "Pests", noise: "Noise complaint", extend_stay: "Wants to stay longer", late_checkout: "Late check-out", early_checkin: "Early check-in", parking: "Parking", item_request: "Item requested", pets: "Pet question", compensation: "Compensation promised", arrival: "Arrival question", move: "Double booking", wrong_info: "Guest was told something wrong", weak_lock: "Lock battery" })[category] || category}: ${String(quote || "").slice(0, 90)}`;

function attach(w, cases, f, situationOf) {
  if (cases.some((c) => c.findingKeys?.includes(f.key))) return null;
  if (f.kind === "mail") {
    // the mail may explain a problem a guest already reported: say so on that case
    const topic = /heiz|heating|warmwasser|hot water/i.test(f.mail.subject + f.mail.body) ? /heating|hot water|shower|cold|radiator|boiler/i : /l[aä]rm|noise|polizei/i.test(f.mail.subject + f.mail.body) ? /noise|police/i : null;
    for (const c of cases) if (topic && f.units.includes(c.unit) && topic.test(c.title) && c.status !== "done") { c.facts.push({ text: `An unread mail explains this: "${f.mail.subject}" from ${f.mail.from}, received ${f.mail.receivedAt.slice(0, 16).replace("T", " ")}.${f.mail.from_ ? ` Planned ${f.mail.date || "today"} ${f.mail.from_} to ${f.mail.to_}.` : ""} Nobody told the guests.`, source: "emails" }); c.evidence.push(...f.evidence.map((e) => ({ about: "mail", ...e }))); c.explainedBy = f.mail.subject; if (c.category === "broken") c.building = true; }
    const noise = /l[aä]rm|noise|polizei/i.test(f.mail.subject + f.mail.body);
    const c = newCase(w, { category: noise ? "noise" : "notice", unitId: f.unit, reservationId: f.reservations[0], reservations: f.reservations, urgency: f.urgency, title: f.title, finding: f, situation: situationOf(f.reservations[0], f.unit) || w.situations.find((x) => (x.refs?.unitResourceIds || []).some((u) => f.units.includes(u)) && new RegExp(noise ? "noise|police" : "\\0", "i").test(x.title))?.id || null });
    c.mail = f.mail; c.findingKeys = [f.key]; cases.push(c);
    return c;
  }
  if (f.kind === "waiting") { const c = cases.find((x) => x.reservation === f.reservations[0]); if (c) { c.waitedMinutes = f.waitedMinutes; (c.findingKeys ||= []).push(f.key); } return null; }
  const category = f.kind === "weak_lock" ? "weak_lock" : f.kind === "broken_equipment" ? "wrong_info" : f.category;
  const c = newCase(w, { category, unitId: f.unit, reservationId: f.reservations[f.reservations.length - 1], reservations: f.reservations, urgency: f.urgency, title: f.title, finding: f, situation: situationOf(f.reservations[0], f.unit) || situationOf(f.reservations[f.reservations.length - 1], f.unit), parent: f.parent || null });
  c.findingKeys = [f.key];
  cases.push(c);
  return c;
}
function refresh(w, cases, situationOf, autopilot) {
  for (const f of [...scan(w), ...nextGuestAtRisk(w, cases)]) { const c = attach(w, cases, f, situationOf); if (c) work(w, c, { autopilot }); }
  for (const c of cases) c.links = [];
  for (const l of sameBuildingLinks(w, cases)) { cases.find((c) => c.id === l.a).links.push({ id: l.b, why: `same building, same problem (${l.topic})` }); cases.find((c) => c.id === l.b).links.push({ id: l.a, why: `same building, same problem (${l.topic})` }); }
  for (const c of cases) { c.overdue = c.status !== "done" && w.now > c.dueAt && !c.timeline.some((t) => t.kind === "message"); summarise(c); }
}

/** One event of the day arrives. */
export async function happen(w, cases, event, decide, { autopilot = false } = {}) {
  w.now = at(event.at);
  const situationOf = (reservationId, unitId) => event.situation || null;
  const mine = cases.filter((c) => (event.refs?.reservationResourceId && c.reservations.includes(event.refs.reservationResourceId)) || (c.situation && c.situation === event.situation));
  const text = String(event.text || "").replace(/^If [^:]+:\s*/, "");
  if (event.kind === "guest_message") {
    const who = event.by.match(/\(([^)]+)\)/)?.[1], r = (event.refs?.reservationResourceId && reservation(w, event.refs.reservationResourceId)) || w.reservations.find((x) => guestName(x) === who && alive(x));
    const conv = r && conversationOf(w, r.resourceId);
    if (conv) conv.messages.push({ id: `e-${event.at}`, body: text, isIncoming: true, sentBy: null, date: event.at });
    const own = cases.filter((c) => r && c.reservations.includes(r.resourceId) && c.status !== "done");
    if (!own.length && conv) { // a guest we had no case for
      const reading = await readChat({ conversation: conv, decide, upTo: w.now });
      if (reading && reading.main !== "none") { const c = newCase(w, { category: reading.main, unitId: r.unitResourceId, reservationId: r.resourceId, urgency: reading.urgency, title: titleOf(reading.main, text), reading, situation: event.situation }); cases.push(c); work(w, c, { autopilot }); }
    }
    for (const c of own) {
      note(w, c, "guest", text, c.guest);
      const u = conv ? await readUpdate({ conversation: conv, decide, upTo: w.now, topic: c.title }) : null;
      if (!u) continue;
      const p = step(c, "proof"), claimed = c.steps.some((s) => s.kind === "ask" && s.state === "done" && /fixed|done|finished|repaired/i.test(s.note || "")) || c.status === "done";
      if (u.fixed && p && ["guest", "arrived"].includes(p.spec.how)) { c._now = w.now; done(c, p, `Guest, ${hhmm(w.now)}: "${text.slice(0, 120)}"`); c.evidence.push({ about: "proof", n: u.line.n, at: u.line.at, text: u.line.text }); note(w, c, "proof", "The guest confirmed it. Case can close.");
        for (const x of c.steps) if (x !== p && x.state !== "done" && x.kind !== "person") done(c, x, "No longer needed: the guest confirmed it works."); }
      if (u.still && claimed) { if (p) { p.state = "open"; p.note = null; } c.conflict = { said: "reported as fixed", but: text, at: w.now }; note(w, c, "conflict", `Reported as fixed, but the guest says: "${text.slice(0, 120)}". Reopened.`); }
      if (u.worse) { if (c.urgency !== "urgent") { c.urgency = "urgent"; c.dueAt = w.now + 5 * 60000; } note(w, c, "raised", "This got more serious. Now urgent."); }
      if ((u.wantsMove || u.wantsMoney) && !step(c, "approve_extra")) { c.steps.splice(c.steps.length - 1, 0, { id: "approve_extra", text: u.wantsMove ? "Guest asks to move or for a hotel: decide and answer today" : "Guest asks for money back: decide within the limits and answer", team: TEAMS.ge, kind: "person", state: "open", note: null, at: null, spec: { kind: "person", recommend: (w2, c2) => (u.wantsMove ? (freeFlats(w2, c2.unit, w2.now, leaves(reservation(w2, c2.reservation)), 1)[0] ? `Offer ${freeFlats(w2, c2.unit, w2.now, leaves(reservation(w2, c2.reservation)), 1)[0].name}.` : "No flat is free. Offer a hotel tonight or the unused nights back. Fix first, compensate second.") : "Offer compensation for the time the problem lasted, within the limits. A refund alone does not close the case.") } }); }
      if (u.newTopic && u.newTopic !== c.category && !cases.some((x) => x.reservation === c.reservation && x.category === u.newTopic && x.status !== "done")) { const n = newCase(w, { category: u.newTopic, unitId: c.unit, reservationId: c.reservation, urgency: "medium", title: titleOf(u.newTopic, text), reading: { language: c.language, flags: {}, evidence: { main: u.line } }, situation: c.situation, parent: c.id }); cases.push(n); work(w, n, { autopilot }); }
      // every guest message gets an answer that says where things stand
      if (!u.fixed) { summarise(c); send(w, c, say("status", w, c)); } else send(w, c, say("solved", w, c));
    }
  } else if (event.kind === "device_event") {
    const m = text.match(/battery[^\d]*(\d+)\s*%/i), name = text.match(/(?:lock|Keypad)\s+([A-Za-zäöü]+ \d+)/)?.[1];
    const lock = name && w.locks.find((l) => l.name === name || l.name.endsWith(name));
    if (lock && m) lock.batteryLevel = Number(m[1]);
    if (lock && /not reachable/i.test(text)) lock.status = "offline";
    for (const c of mine) note(w, c, "device", text, "System");
  } else if (event.kind === "new_booking") {
    const u = w.units.find((x) => text.includes(x.name) || (x.name.split(" ").pop().length > 3 && text.includes(x.name.split(" ").pop()))), d = [...text.matchAll(/(\d{1,2}) (November|December)/g)].map((x) => `2026-${x[2] === "November" ? "11" : "12"}-${String(x[1]).padStart(2, "0")}`);
    if (u && d.length === 2) w.reservations.push({ resourceId: `rsv-new-${event.at}`, unitResourceId: u.resourceId, lifecycleState: "confirmed", paymentState: "paid", channelName: "airbnbOfficial", arrivalDate: d[0], departureDate: d[1], checkInTime: "15:00", checkOutTime: "10:00", reservationCreatedAt: event.at, guest: { fullName: "New guest", numberOfGuests: 2 } });
    for (const c of mine) { note(w, c, "calendar", text, "System"); if (c.category === "extend_stay") { const s = step(c, "calendar"); if (s) { const res = check("extend", w, c); Object.assign(c.vars, res.vars); s.note = res.fact; c.facts.push({ text: `After the new booking: ${res.fact}`, source: "data" }); } } }
  } else {
    // a party answers, or something happens in a flat: it settles the step that waited for that party
    for (const c of mine) {
      note(w, c, event.kind, text, event.by);
      const waiting = c.steps.find((s) => s.state === "waiting" && s.kind === "ask" && (event.by.includes(s.party) || s.party.includes(event.by) || (/owner|Grundbesitz|Reiter|Lechner|Aksoy/i.test(event.by) && s.spec.role === "owner") || (/building management|System/i.test(event.by) && s.spec.role === "building") || (["technician_note", "partner_update", "cleaning"].includes(event.kind.replace(" ", "_")) && ["technician", "cleaning", "on_call"].includes(s.spec.role))));
      if (waiting) { c._now = w.now; done(c, waiting, `${event.by}, ${hhmm(w.now)}: ${text}`); c.lastAnswer = text; }
      c.facts.push({ text: `${event.by}, ${hhmm(w.now)}: ${text}`, source: event.kind });
      if (/no safe temporary fix|arrives on monday|only work again on monday|call back on monday|out of office/i.test(text) && ["broken", "building", "health", "pest", "wifi"].includes(c.category) && c.reservation && inStay(w, reservation(w, c.reservation)) && !step(c, "plan_b")) c.steps.splice(c.steps.length - 1, 0, { id: "plan_b", text: "No fix today: decide where the guest sleeps warm tonight", team: TEAMS.pm, kind: "person", state: "open", note: null, at: null, spec: { kind: "person", recommend: (w2, c2) => { const f = freeFlats(w2, c2.unit, w2.now, leaves(reservation(w2, c2.reservation)), 1)[0]; return f ? `Move the guest to ${f.name} today.` : "No flat is free. Bring more heaters now and offer a hotel tonight; compensate the cold nights."; } } });
      if (/finished|all items ticked|fixed|repaired/i.test(text)) { const p = step(c, "proof"); if (p && p.state !== "done") note(w, c, "claim", "Reported as done. Waiting for proof from the guest before closing."); }
    }
  }
  for (const c of cases) if (c.status !== "done") work(w, c, { autopilot });
  refresh(w, cases, () => event.situation || null, autopilot);
  return cases;
}

/** Every event of the day in time order. "If …" events only happen when their condition is true for what was done. */
export function agenda(w) {
  return w.situations.flatMap((s) => (s.whatCanStillHappen || []).map((e) => ({ ...e, situation: s.id, kind: String(e.kind).replace(/ /g, "_"), conditional: /^If\b/.test(e.text || "") ? e.text.split(":")[0].replace(/^If\s+/, "") : null }))).sort((a, b) => at(a.at) - at(b.at));
}
export async function replay(w, cases, decide, { until = Infinity, autopilot = true, onStep = null } = {}) {
  const steps = [];
  for (const event of agenda(w)) {
    if (at(event.at) > until) break;
    let fired = true;
    if (event.conditional) { w.now = at(event.at); const log = w.log.filter((x) => cases.some((c) => c.id === x.caseId && (c.situation === event.situation))); fired = await conditionHolds({ condition: event.conditional, log, decide }); }
    if (fired) await happen(w, cases, event, decide, { autopilot });
    const entry = { at: event.at, situation: event.situation, kind: event.kind, by: event.by, text: event.text, fired, board: JSON.parse(JSON.stringify(board(w, cases))) }; // a copy: the board as it was at this moment
    steps.push(entry); onStep?.(entry);
  }
  return steps;
}

/** The board: what a person sees. */
export function board(w, cases) {
  const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
  const list = cases.map((c) => ({ id: c.id, situation: c.situation, title: c.title, unit: c.unitName, guest: c.guest, category: c.category, urgency: c.urgency, status: c.status, verdict: c.verdict, proactive: c.proactive, overdue: !!c.overdue, waitedMinutes: c.waitedMinutes || null, language: c.language, flags: Object.keys(c.flags || {}).filter((k) => c.flags[k]), parent: c.parent, links: c.links, conflict: c.conflict || null, needsPerson: c.needsPerson,
    steps: c.steps.map((s) => ({ id: s.id, text: s.text, team: s.team, kind: s.kind, state: s.state, note: s.note, at: s.at })), facts: c.facts, evidence: c.evidence, timeline: c.timeline }))
    .sort((a, b) => (a.status === "done") - (b.status === "done") || rank[a.urgency] - rank[b.urgency]);
  const open = list.filter((c) => c.status !== "done");
  return { now: new Date(w.now).toISOString(), clock: `${day(w.now)} ${hhmm(w.now)}`, counts: { open: open.length, done: list.length - open.length, proactive: list.filter((c) => c.proactive).length, needsPerson: open.reduce((n, c) => n + c.needsPerson.length, 0), actions: w.log.length }, cases: list };
}
