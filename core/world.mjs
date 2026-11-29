// The world Arbio's team works in: flats, bookings, chats, locks, the cleaning and repair plan, people.
// Loaded from the data pack, indexed, and changed by the events of the day as they are replayed.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (dir, name) => JSON.parse(readFileSync(join(dir, name), "utf8"));
export const at = (iso) => new Date(iso).getTime();
/** A date and a clock time in Berlin winter time as a timestamp: ("2026-11-28", "15:00"). */
export const local = (date, time = "00:00") => at(`${date}T${time}:00+01:00`);
export const hhmm = (ms) => new Date(ms + 3600e3).toISOString().slice(11, 16);
export const day = (ms) => new Date(ms + 3600e3).toISOString().slice(0, 10);
const DEAD = new Set(["cancelled", "expired", "no_show"]);
/** Text that may contain ( [ . * and the like, made safe to put inside a regular expression. */
export const escapeRe = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Does this text name the flat's building ("Owner of Lindenhof.")? By the first word of the flat's name. */
export const namesFlat = (text, u) => new RegExp(escapeRe(u.name.split(" ")[0]), "i").test(text || "");

export function loadWorld(dir, extra = null) {
  const raw = {};
  for (const name of ["units", "properties", "reservations", "conversations", "knowledge", "people", "cleaning_and_repairs", "smart_locks", "emails", "situations", "_meta"]) raw[name] = read(dir, `${name}.json`);
  // homes someone added in the app, on top of the demo pack; the pack itself is never changed
  if (extra) {
    if (extra.units?.length) raw.units = raw.units.concat(extra.units);
    if (extra.reservations?.length) raw.reservations = raw.reservations.concat(extra.reservations);
    if (extra.conversations?.length) raw.conversations = raw.conversations.concat(extra.conversations);
  }
  return makeWorld(raw);
}

export function makeWorld(raw) {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const w = {
    now: at(raw._meta.snapshotAt), snapshotAt: at(raw._meta.snapshotAt),
    units: clone(raw.units), properties: clone(raw.properties), reservations: clone(raw.reservations), conversations: clone(raw.conversations),
    knowledge: clone(raw.knowledge), people: clone(raw.people), jobs: clone(raw.cleaning_and_repairs), locks: clone(raw.smart_locks.devices),
    codes: clone(raw.smart_locks.accessCodes), emails: clone(raw.emails), situations: clone(raw.situations),
    log: [],      // what the system did: {at, kind, to, text, caseId}
    holds: [],    // flats held for a move: {unit, from, to, caseId}
  };
  for (const u of w.units) {
    u.name = u.profile?.name || u.idReference; u.building = u.building || u.parent;
    u.property = String(u.building).split(".").slice(0, 2).join(".");
    u.city = u.city || (String(u.parent).split(".")[0] === "7001" ? "Berlin" : "Wien");
  }
  // an owner who only exists because they added a home in the app still has to appear at the door
  for (const u of w.units) if (u.added && u.owner && !w.people.some((p) => p.type === "Owner" && p.name === u.owner))
    w.people.push({ type: "Owner", name: u.owner, description: `Owner of ${u.name}.`, attributes: { languages: ["en"] }, contacts: u.ownerPhone ? [{ type: "phone", value: u.ownerPhone }] : [], status: "active", added: true });
  return w;
}

export const unit = (w, id) => w.units.find((u) => u.resourceId === id) || null;
export const reservation = (w, id) => w.reservations.find((r) => r.resourceId === id) || null;
export const alive = (r) => !DEAD.has(r.lifecycleState);
export const guestName = (r) => r?.guest?.fullName || "the guest";
/** How many people the booking is for. */
export const guests = (r) => r?.guest?.composition?.numberOfGuests || r?.guest?.numberOfGuests || 1;
/** Knowledge entries that belong to a flat: linked to it, to its property or to its city. */
export function knowledgeFor(w, u) {
  const ids = new Set([u.resourceId, ...w.properties.filter((p) => p.pmsId === u.property || p.pmsId === String(u.parent).split(".")[0]).map((p) => p.resourceId)]);
  return w.knowledge.filter((k) => (k.links || []).some((l) => ids.has(l.resourceId))).map((k) => ({ title: k.latestRevision?.title || "", text: String(k.latestRevision?.bodyMarkdown || ""), unit: (k.links || []).some((l) => l.resourceId === u.resourceId) }));
}
/** The property a flat belongs to, by name: "Lindenhof". */
export const propertyName = (w, u) => u.propertyName || w.properties.find((p) => p.pmsId === u.property)?.profile?.name || u.name.split(" ")[0];
export const arrives = (r) => local(r.arrivalDate, r.checkInTime || "15:00");
export const leaves = (r) => local(r.departureDate, r.checkOutTime || "10:00");
export const inStay = (w, r) => alive(r) && arrives(r) <= w.now && w.now < leaves(r);
export const bookingsOf = (w, unitId) => w.reservations.filter((r) => r.unitResourceId === unitId && alive(r)).sort((a, b) => arrives(a) - arrives(b));
/** The next guest of a flat after a given moment (or after a given reservation). */
export const nextArrival = (w, unitId, after = w.now, notId = null) => bookingsOf(w, unitId).find((r) => arrives(r) >= after && r.resourceId !== notId) || null;
export const conversationOf = (w, reservationId) => w.conversations.find((c) => c.reservationResourceId === reservationId) || null;
export const sameBuilding = (w, a, b) => unit(w, a)?.building === unit(w, b)?.building;
export const person = (w, name) => w.people.find((p) => p.name === name) || null;

/** A chat as numbered lines, so every answer can point at the exact message. */
export function lines(conversation, upTo = Infinity) {
  return (conversation?.messages || []).filter((m) => at(m.date) <= upTo).sort((a, b) => at(a.date) - at(b.date))
    .map((m, i) => ({ n: i + 1, at: at(m.date), who: m.isIncoming ? "Guest" : m.sentBy || "Arbio", incoming: !!m.isIncoming, auto: !m.isIncoming && /auto|automatic/i.test(m.sentBy || ""), text: String(m.body || "").replace(/\s+/g, " ").trim() }));
}
export const lineText = (l) => `[${l.n}] ${day(l.at).slice(5)} ${hhmm(l.at)} ${l.who}: ${l.text}`;

/** Free flats for a move: same guests fit, nobody booked or held in that time. Same building first, then same city. */
export function freeFlats(w, fromUnitId, from, to, guests = 1) {
  const home = unit(w, fromUnitId);
  const busy = (u) => bookingsOf(w, u.resourceId).some((r) => arrives(r) < to && from < leaves(r)) || w.holds.some((h) => h.unit === u.resourceId && h.from < to && from < h.to);
  const blocked = (u) => (u.equipmentAndAmenities || []).some((e) => /heating|boiler/i.test(e.name || "") && e.status !== "operational");
  return w.units.filter((u) => u.resourceId !== fromUnitId && u.city === home.city && (u.maxOccupancy || 2) >= guests && !busy(u) && !blocked(u))
    .sort((a, b) => (b.building === home.building) - (a.building === home.building) || (b.property === home.property) - (a.property === home.property));
}

/** What the system did, kept so later events ("If someone calls the technician…") can depend on it. */
export function act(w, action) { const entry = { at: w.now, ...action }; w.log.push(entry); return entry; }
