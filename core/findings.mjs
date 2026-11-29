// Problems that are already in the data before any guest writes about them.
// Plain code over the bookings, locks, equipment and the cleaning plan: no model, so every finding is exact
// and names the records it rests on.
import { unit, alive, arrives, leaves, inStay, bookingsOf, nextArrival, conversationOf, lines, guestName, day, hhmm, sameBuilding } from "./world.mjs";

const H = 3600e3;
const soon = (w, r, hours) => arrives(r) >= w.now - 2 * H && arrives(r) <= w.now + hours * H;

/** Two paid bookings for the same flat at the same time. */
export function doubleBookings(w) {
  const out = [];
  for (const u of w.units) {
    const rs = bookingsOf(w, u.resourceId).filter((r) => leaves(r) > w.now);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const a = rs[i], b = rs[j];
      if (!(arrives(a) < leaves(b) && arrives(b) < leaves(a))) continue;
      out.push({ key: `double:${a.resourceId}:${b.resourceId}`, kind: "double_booking", category: "move", unit: u.resourceId, reservations: [a.resourceId, b.resourceId],
        urgency: arrives(b) - w.now < 72 * H ? "high" : "medium",
        title: `${u.name} is booked twice from ${b.arrivalDate}`,
        why: `${guestName(a)} (${a.channelName}, ${a.arrivalDate} to ${a.departureDate}, ${a.paymentState}) and ${guestName(b)} (${b.channelName}, ${b.arrivalDate} to ${b.departureDate}, ${b.paymentState}) overlap.`,
        evidence: [a, b].map((r) => ({ source: "reservations", id: r.resourceId, text: `${guestName(r)}: ${r.arrivalDate} to ${r.departureDate}, ${r.lifecycleState}, ${r.paymentState}` })) });
    }
  }
  return out;
}

/** A door lock that will run out of battery around an arrival. Self check-in with nobody on site: the guest stands outside. */
export function weakLocks(w, { battery = 15, hours = 48 } = {}) {
  const out = [];
  for (const u of w.units) {
    const ids = new Set((u.accessInfo?.checkInSteps || []).map((s) => s.lock?.smartLockResourceId).filter(Boolean));
    for (const lock of w.locks.filter((l) => ids.has(l.resourceId))) {
      const low = lock.batteryLevel != null && lock.batteryLevel <= battery, off = lock.status && lock.status !== "online";
      if (!low && !off) continue;
      const guest = bookingsOf(w, u.resourceId).find((r) => soon(w, r, hours) || inStay(w, r));
      if (!guest) continue;
      const night = (() => { const t = hhmm(arrives(guest)); return t >= "22:00" || t < "07:00"; })();
      out.push({ key: `lock:${lock.resourceId}`, kind: "weak_lock", category: "cannot_enter", unit: u.resourceId, reservations: [guest.resourceId],
        urgency: off || lock.batteryLevel <= 5 ? "urgent" : "high",
        title: `Door lock of ${u.name} ${off ? "is not reachable" : `is at ${lock.batteryLevel}% battery`}`,
        why: `${guestName(guest)} ${inStay(w, guest) ? "is staying there" : `arrives ${guest.arrivalDate}`} with self check-in. ${off ? "The lock does not answer." : "The lock may stop before then."} Change the batteries now, or have a backup way in ready.`,
        evidence: [{ source: "smart_locks", id: lock.resourceId, text: `${lock.name}: battery ${lock.batteryLevel ?? "?"}%, ${lock.status}, last seen ${day(Date.parse(lock.lastSeenAt)).slice(5)} ${hhmm(Date.parse(lock.lastSeenAt))}` },
          { source: "reservations", id: guest.resourceId, text: `${guestName(guest)}: arrives ${guest.arrivalDate}` }], night });
    }
  }
  return out;
}

/** Something in the flat is out of order and a guest is there or about to arrive. Worse when a reply already promised it works. */
export function brokenEquipment(w, { hours = 72 } = {}) {
  const out = [];
  for (const u of w.units) for (const e of u.equipmentAndAmenities || []) {
    if (!e.status || e.status === "operational" || e.status === "not_available") continue;
    const word = String(e.name || "").toLowerCase();
    const promised = (r) => lines(conversationOf(w, r.resourceId), w.now).find((l) => !l.incoming && word && l.text.toLowerCase().includes(word) && !/not work|out of order|broken|defekt/i.test(l.text));
    const guests = bookingsOf(w, u.resourceId).filter((r) => leaves(r) > w.now + 6 * H && (inStay(w, r) || soon(w, r, hours)));
    const guest = guests.find(promised) || guests[0];
    if (!guest) continue;
    const promise = promised(guest);
    const job = w.jobs.find((j) => j.unitResourceId === u.resourceId && j.department === "maintenance" && j.status !== "finished" && new RegExp(word.split(" ")[0], "i").test(j.name || ""));
    out.push({ key: `equipment:${e.resourceId}`, kind: "broken_equipment", category: "broken", unit: u.resourceId, reservations: [guest.resourceId], urgency: promise ? "high" : "medium",
      title: `${e.name} in ${u.name} is ${e.status.replace(/_/g, " ")}`,
      why: `${guestName(guest)} ${inStay(w, guest) ? "is staying there" : `arrives ${guest.arrivalDate}`}.${promise ? ` A reply already told the guest there is one: "${promise.text.slice(0, 120)}"` : ""}${job ? ` Repair job: ${job.statusName}, ${job.notes || "no note"}.` : " There is no repair job."} Tell the guest before they find out.`,
      evidence: [{ source: "units", id: e.resourceId, text: `${e.name}: ${e.status}` }, ...(promise ? [{ source: "conversations", id: guest.resourceId, text: promise.text.slice(0, 200), line: promise.n }] : []), ...(job ? [{ source: "cleaning_and_repairs", id: String(job.jobId), text: `${job.name}: ${job.statusName}. ${job.notes || ""}` }] : [])] });
  }
  return out;
}

/** A guest wrote and has no answer from a person yet. */
export function waitingGuests(w, { minutes = 45 } = {}) {
  const out = [];
  for (const c of w.conversations) {
    const chat = lines(c, w.now), last = chat[chat.length - 1];
    if (!last) continue;
    const lastGuest = [...chat].reverse().find((l) => l.incoming);
    if (!lastGuest || w.now - lastGuest.at > 36 * H) continue;
    const answered = chat.some((l) => !l.incoming && !l.auto && l.at > lastGuest.at);
    const waited = Math.round((w.now - lastGuest.at) / 60000);
    if (answered || waited < minutes) continue;
    const r = w.reservations.find((x) => x.resourceId === c.reservationResourceId);
    if (!r || !alive(r)) continue;
    out.push({ key: `waiting:${c.reservationResourceId}`, kind: "waiting", unit: r.unitResourceId, reservations: [r.resourceId], urgency: "medium", waitedMinutes: waited,
      title: `${guestName(r)} has waited ${waited >= 120 ? Math.round(waited / 60) + " hours" : waited + " minutes"} for a person`,
      why: `Last message at ${hhmm(lastGuest.at)}: "${lastGuest.text.slice(0, 140)}"`, evidence: [{ source: "conversations", id: r.resourceId, text: lastGuest.text.slice(0, 200), line: lastGuest.n }] });
  }
  return out;
}

/** Can this guest stay longer in the same flat? Returns {ok, until, clash}. */
export function canExtend(w, r, untilDate) {
  const until = Date.parse(`${untilDate}T${r.checkOutTime || "10:00"}:00+01:00`);
  const clash = bookingsOf(w, r.unitResourceId).find((x) => x.resourceId !== r.resourceId && arrives(x) < until && leaves(r) <= arrives(x) + 1);
  return clash ? { ok: false, clash, freeUntil: clash.arrivalDate } : { ok: true };
}

/** A flat with an open problem that makes it unfit, and the next guest arrives before it can be fixed. */
export function nextGuestAtRisk(w, cases, { hours = 96 } = {}) {
  const out = [];
  for (const c of cases) {
    if (c.status === "done" || !c.unfit) continue;
    const res = w.reservations.find((r) => r.resourceId === c.reservation);
    const next = nextArrival(w, c.unit, res ? leaves(res) - 12 * H : w.now, c.reservation);
    if (!next || arrives(next) > w.now + hours * H) continue;
    out.push({ key: `next:${c.id}:${next.resourceId}`, kind: "next_guest", category: "move", unit: c.unit, reservations: [next.resourceId], urgency: arrives(next) - w.now < 30 * H ? "high" : "medium", parent: c.id,
      title: `${guestName(next)} arrives in ${unit(w, c.unit).name} on ${next.arrivalDate}, before it is fixed`,
      why: `Open there: ${c.title}. Block the flat or move the next guest now, not on arrival day.`,
      evidence: [{ source: "reservations", id: next.resourceId, text: `${guestName(next)}: arrives ${next.arrivalDate}` }] });
  }
  return out;
}

/** Cases of the same kind in one building belong together: it is the building, not the flat. */
export function sameBuildingLinks(w, cases) {
  const links = [];
  const open = cases.filter((c) => c.status !== "done" && c.topic);
  for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) {
    const a = open[i], b = open[j];
    if (a.topic === b.topic && a.unit !== b.unit && sameBuilding(w, a.unit, b.unit)) links.push({ a: a.id, b: b.id, topic: a.topic });
  }
  return links;
}

/**
 * Unread mail in the ops mailbox that is about a building or flat with guests in it or about to arrive.
 * Mails name places in plain text, so the flat is found by its number, its part of the building and the
 * names in the property notes. Mails that match no flat (an invoice) are left alone.
 */
export function unreadMails(w, { days = 4 } = {}) {
  const out = [];
  for (const m of w.emails.filter((e) => !e.read)) {
    const text = `${m.from?.name || ""} ${m.subject} ${m.body}`, lower = text.toLowerCase();
    const props = w.properties.filter((p) => p.layer === "property").filter((p) => {
      const units = w.units.filter((u) => u.property === p.pmsId), notes = String(p.operationalInfo?.notes || "").toLowerCase();
      const names = [...new Set(units.map((u) => u.name.split(" ")[0].toLowerCase()))];
      const sender = String(m.from?.name || "").toLowerCase().split(/[\s(]/).filter((x) => x.length > 4 && !/hausverwaltung|gmbh/.test(x));
      return names.some((n) => lower.includes(n.slice(0, 6))) || sender.some((x) => notes.includes(x));
    });
    if (props.length !== 1) continue;
    let units = w.units.filter((u) => u.property === props[0].pmsId);
    const byNumber = units.filter((u) => new RegExp(`\\b${String(u.profile?.unitNumber || "\0").replace(/[.]/g, "\\.")}\\b`, "i").test(m.subject + " " + m.body.slice(0, 400)) && /top|\./i.test(String(u.profile?.unitNumber)));
    if (byNumber.length) units = byNumber;
    else if (/vorderhaus|front building/i.test(text)) units = units.filter((u) => /front building/i.test(u.profile?.locationInBuilding || ""));
    else if (/hinterhaus|back building/i.test(text)) units = units.filter((u) => /back building/i.test(u.profile?.locationInBuilding || ""));
    const code = m.body.match(/code:?\s*([0-9]{3,8}[#*]?)/i)?.[1] || null, dates = [...m.body.matchAll(/(\d{2})\.(\d{2})\.(\d{4})/g)].map((d) => `${d[3]}-${d[2]}-${d[1]}`), times = m.body.match(/(\d{2}:\d{2})\s*(?:Uhr)?\s*bis\s*(?:ca\.\s*)?(\d{2}:\d{2})/i);
    const due = dates.find((d) => d >= day(w.now)) || null, when = due ? Date.parse(`${due}T00:00:00+01:00`) : w.now;
    // only guests who are there when it happens: someone leaving today does not need next week's door code
    const guests = units.flatMap((u) => bookingsOf(w, u.resourceId).filter((r) => leaves(r) > when && (inStay(w, r) || (arrives(r) > w.now && arrives(r) < Math.max(w.now, when) + days * 24 * H))));
    if (!guests.length) continue;
    out.push({ key: `mail:${m.id}`, kind: "mail", unit: (units.find((u) => bookingsOf(w, u.resourceId).some((r) => inStay(w, r))) || units[0]).resourceId, units: units.map((u) => u.resourceId), reservations: guests.map((r) => r.resourceId),
      urgency: due && Date.parse(due) - w.now < 30 * H ? "high" : "medium", mail: { id: m.id, from: m.from?.name, subject: m.subject, body: m.body, receivedAt: m.receivedAt, code, date: due, from_: times?.[1] || null, to_: times?.[2] || null },
      title: `Unread mail: ${m.subject}`,
      why: `From ${m.from?.name}, received ${day(Date.parse(m.receivedAt)).slice(5)} ${hhmm(Date.parse(m.receivedAt))}, not read. It concerns ${units.map((u) => u.name).join(", ")}. Guests there: ${guests.map((r) => `${guestName(r)} (${inStay(w, r) ? "staying" : "arrives " + r.arrivalDate})`).join(", ")}.`,
      evidence: [{ source: "emails", id: m.id, text: `${m.subject}: ${m.body.replace(/\s+/g, " ").slice(0, 220)}` }] });
  }
  return out;
}

export const scan = (w) => [...doubleBookings(w), ...weakLocks(w), ...brokenEquipment(w), ...unreadMails(w), ...waitingGuests(w)];
