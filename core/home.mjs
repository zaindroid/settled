// A home's kit: what the owner sets up once, so a renter can help themselves and the right person gets called.
//   spots     the places in the flat that matter, each with a short instruction: Wi-Fi, fuse box, water stop…
//   contacts  who to call for what: cleaner, plumber, electrician, locksmith, emergency
// It starts filled from the unit's own data and the team's partners in the same city; the owner edits it.
// Kept on disk next to the flat's plan and tagged spots.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { unit } from "./world.mjs";
import { pinsOf } from "./place.mjs";

export const ROLES = { cleaner: "Cleaner", plumber: "Plumber & heating", electrician: "Electrician", locksmith: "Locksmith", pest: "Pest control", emergency: "Emergency on call", owner: "Owner" };
/** Spots an owner is offered to add, with what to write. */
export const SUGGESTED = [["Wi-Fi", "Network and password"], ["Main switch", "Where the fuse box is, what to flip"], ["Water stop", "Where to turn the water off"], ["Heating", "How to turn it on or reset it"], ["Hot water", "Boiler or tank, what to press"], ["Bins", "Where the rubbish goes"], ["Keys", "Spare key or key box"]];

const id = () => `sp-${randomBytes(4).toString("hex")}`;
const clean = (s, n) => String(s ?? "").replace(/[<>\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const phoneOf = (p) => (p?.contacts || []).find((c) => c.type === "phone")?.value || "";

/** The kit a flat starts with: its own data and the partners the team already works with in that city. */
export function seedKit(w, unitId) {
  const u = unit(w, unitId), t = u.profile?.technical || {}, wifi = u.profile?.wifiDetails || {}, spots = [];
  const stable = (x) => `sp-${createHash("sha256").update(`${unitId}|${x}`).digest("hex").slice(0, 8)}`;   // the same id every time the kit is seeded
  const spot = (name, where, note) => spots.push({ id: stable(name), name, where: clean(where, 80), note: clean(note, 240), source: "data" });
  if (wifi.ssid) spot("Wi-Fi", wifi.routerLocation || "Hallway", `Network ${wifi.ssid}, password ${wifi.password || "on the router"}.`);
  if (t.electrical) spot("Main switch", t.electrical, `${t.electrical}. If the power is off, flip the switch that is down back up.`);
  if (t.heating) spot("Heating", /bath/i.test(t.heating) ? "Bathroom" : /kitchen/i.test(t.heating) ? "Kitchen" : "Hallway", t.heating);
  if (t.water) spot("Water stop", t.water, t.water);
  const city = u.city, inCity = (p) => (p.attributes?.city || "") === city || (city === "Wien" && /Wien|Vienna/.test(p.description || ""));
  const contacts = [];
  const add = (role, p, name = p.name) => contacts.push({ id: stable(`${role}|${name}`), role, name, phone: phoneOf(p), whatsapp: false, source: "data" });
  for (const p of w.people.filter((x) => x.type === "Technician" && inCity(x))) add(/pest/i.test(p.description) ? "pest" : /electric/i.test(p.description) ? "electrician" : "plumber", p);
  const cleaner = w.people.find((x) => x.type === "Cleaner" && inCity(x));
  if (cleaner) add("cleaner", cleaner, cleaner.description || cleaner.name);
  const field = w.people.find((x) => x.type === "Employee" && /Field Ops/.test(x.description || "") && (x.attributes?.city || "") === city);
  if (field) add("emergency", field);
  return { unit: unitId, spots, contacts, at: null };
}

export function createHomes(dir) {
  const file = (u) => join(dir, u, "home.json"), ok = (u) => /^[a-z0-9-]{4,40}$/.test(String(u));
  const read = (u) => (ok(u) && existsSync(file(u)) ? JSON.parse(readFileSync(file(u), "utf8")) : null);
  const write = (u, kit) => { mkdirSync(join(dir, u), { recursive: true }); kit.at = new Date().toISOString(); writeFileSync(file(u), JSON.stringify(kit, null, 1)); return kit; };
  return {
    /** The kit of a flat; the seeded one until the owner saves a change. */
    get: (w, u) => read(u) || seedKit(w, u),
    addSpot(w, u, s) {
      const kit = read(u) || seedKit(w, u), name = clean(s.name, 40);
      if (!name) throw Object.assign(new Error("Give the spot a name."), { status: 400 });
      const spot = { id: id(), name, where: clean(s.where, 80), note: clean(s.note, 240), source: "owner" };
      if (Number.isFinite(s.x) && Number.isFinite(s.y)) Object.assign(spot, { x: +(+s.x).toFixed(2), y: +(+s.y).toFixed(2) });
      kit.spots.push(spot); write(u, kit); return spot;
    },
    removeSpot(w, u, spotId) { const kit = read(u) || seedKit(w, u), n = kit.spots.length; kit.spots = kit.spots.filter((s) => s.id !== spotId); if (kit.spots.length === n) return false; write(u, kit); return true; },
    addContact(w, u, c) {
      const kit = read(u) || seedKit(w, u), role = ROLES[c.role] ? c.role : null, name = clean(c.name, 60), phone = clean(c.phone, 30).replace(/[^\d+ ]/g, "");
      if (!role || !name) throw Object.assign(new Error("A contact needs a role and a name."), { status: 400 });
      const contact = { id: id(), role, name, phone, whatsapp: !!c.whatsapp && phone.replace(/\D/g, "").length >= 8, source: "owner" };
      kit.contacts = [contact, ...kit.contacts.filter((x) => !(x.role === role && x.source === "data"))]; // the owner's own contact replaces the team's default for that role
      write(u, kit); return contact;
    },
    removeContact(w, u, contactId) { const kit = read(u) || seedKit(w, u), n = kit.contacts.length; kit.contacts = kit.contacts.filter((s) => s.id !== contactId); if (kit.contacts.length === n) return false; write(u, kit); return true; },
  };
}

/** The spots placed on the flat's plan, as marks for the guide: [{id, name, room, x, y, note}]. A spot outside the flat has no place. */
export function spotMarks(w, unitId, kit, figure = null) {
  const extra = kit.spots.filter((s) => !Number.isFinite(s.x)).map((s) => ({ id: s.id, name: s.name, where: s.where }));
  const placed = pinsOf(w, unitId, { extra, figure }).pins;
  return kit.spots.map((s) => {
    if (/courtyard|outside|garage|bike room|basement|street/i.test(s.where) && !Number.isFinite(s.x)) return null;
    const p = placed.find((x) => x.id === s.id);
    return Number.isFinite(s.x) ? { id: s.id, name: s.name, room: p?.room || null, x: s.x, y: s.y, note: s.note } : p ? { id: s.id, name: s.name, room: p.room, x: p.x, y: p.y, note: s.note } : null;
  }).filter(Boolean);
}

// what people mean, in the words they use for it (English and German)
const MEANS = [["wifi", /wi-?fi|wlan|internet|password|passwort|network|router/i], ["power", /fuse|power|electric|strom|sicherung|main switch|no light|lights? (are|is) out/i],
  ["water", /water.{0,25}\b(off|stop)|\b(off|stop).{0,25}water|leak|stopcock|valve|wasser.{0,20}(ab|zu)|haupthahn/i], ["heat", /heat|heizung|radiator|boiler|therme|cold in/i],
  ["hot", /hot water|shower|warmwasser|dusche/i], ["bins", /\bbins?\b|trash|rubbish|garbage|müll/i], ["keys", /\bkeys?\b|key ?box|schlüssel/i]];
const meant = (text) => new Set(MEANS.filter(([, re]) => re.test(text)).map(([k]) => k));
/** Which spots a renter's words are about: "where can I turn off the water?", "wifi password". */
export function spotsSaid(kit, text) {
  const asked = meant(text), words = new Set(String(text || "").toLowerCase().split(/[^a-zäöüß0-9]+/).filter((x) => x.length > 3));
  return kit.spots.filter((s) => { const is = meant(`${s.name} ${s.name === "Water stop" ? "water off" : ""}`); return [...is].some((k) => asked.has(k)) || s.name.toLowerCase().split(/\s+/).some((x) => x.length > 3 && words.has(x)); }).slice(0, 3);
}

/** The kit contact for a step that asks for help, by what the case is about. */
export function contactFor(kit, role, about = "") {
  const want = role === "cleaning" ? "cleaner" : role === "on_call" ? "emergency" : role === "owner" ? "owner"
    : role === "technician" ? (/pest|bug|mice/i.test(about) ? "pest" : /lock|door|key|access/i.test(about) ? "locksmith" : /heat|boiler|hot water|shower|radiator|water|leak|pipe|smoke/i.test(about) ? "plumber" : "electrician") : null;
  return want ? kit?.contacts.find((c) => c.role === want) || null : null;
}

/** A ticket for a contact: short enough for one WhatsApp message. */
export const ticketText = (c, contact) => `Settled · ticket ${c.id}\n${c.title} · ${c.unitName}${c.guest ? ` · guest ${c.guest}` : ""}\n${ROLES[contact.role]} needed. Please reply with your earliest time.`;
