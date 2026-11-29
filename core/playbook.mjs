// How a problem gets fixed, as data: for every kind of case the steps, who owns each, and what counts as proof.
// Taken from Arbio's HOW_WE_WORK.md, with the points it lists under "what often goes wrong" turned into steps.
//
// A step:  {id, text, team, kind, after?, ...}
//   reply   the system writes to the guest                         done when sent
//   check   the system looks something up in the data              done at once, leaves a fact
//   job     an entry in the cleaning and repair plan               done when created
//   ask     someone outside the chat is contacted                  waits until that party answers
//   person  a decision a person must take, prepared for one tap    waits for the person
//   hold    a replacement flat is searched and held                done when held, blocked when none is free
//   proof   the thing that makes the case really done              done only on evidence, never on someone's word
import { unit, reservation, guestName, guests, bookingsOf, arrives, leaves, freeFlats, day, inStay, knowledgeFor, act } from "./world.mjs";
import { canExtend } from "./findings.mjs";
import { contactFor } from "./home.mjs";

export const TEAMS = { gc: "Guest Communication", pm: "Property Management", ge: "Guest Experience", ops: "Central Ops", clean: "Cleaning partner", tech: "Technician", owner: "Owner", system: "Settled" };
export const SLA_MINUTES = { urgent: 5, high: 120, medium: 480, low: 1440 };

/** Who to contact for a role, from people.json. */
export function party(w, c, role) {
  const u = unit(w, c.unit), berlin = u.city === "Berlin";
  const mine = w.kitOf?.(c.unit) && contactFor(w.kitOf(c.unit), role, `${c.topic} ${c.title} ${c.quote || ""}`);   // the home's own contacts, set up by the owner
  if (mine) return mine.name;
  switch (role) {
    case "technician": return c.topic === "pest" ? "Schädlingsfrei Wien" : !berlin ? "Installateur Wagner" : /heating|hot water|boiler|shower|radiator|F\.?28|cold/i.test(`${c.topic} ${c.title} ${c.quote || ""}`) ? "Haustechnik Kowalczyk" : "ElektroBlitz Berlin";
    case "owner": return (w.people.find((p) => p.type === "Owner" && new RegExp(u.name.split(" ")[0], "i").test(p.description || "")) || {}).name || "the owner";
    case "cleaning": return berlin ? "CleanCrew Berlin" : "Sauber & Co Wien";
    case "on_call": return berlin ? "Sophie Wendt" : "Katharina Gruber";
    case "building": return "building management";
    case "ops": return "Felix Brandt";
    default: return role;
  }
}

const first = (c) => (c.guest || "there").split(" ")[0];
const g = (w, c) => reservation(w, c.reservation);
const flat = (w, c) => unit(w, c.unit).name;
const clock = (t, minutes) => { const [h, m] = String(t).split(":").map(Number), x = h * 60 + m + minutes; return `${String(Math.floor(x / 60) % 24).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };
const sentence = (text, re) => String(text).split(/\n|(?<=[.!?])\s+/).map((x) => x.replace(/^[-*\s]+|\*\*/g, "").trim()).find((x) => re.test(x)) || null;

/** The slot to take from a technician's answer with two offers: the first when it cannot wait, else the normal-rate one. */
export function pickVisit(answer, soonest) {
  const slots = [...String(answer || "").matchAll(/\b(today|tomorrow|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\s+at\s+(\d{1,2}:\d{2})/gi)].map((m) => `${m[1].toLowerCase() === "today" || m[1].toLowerCase() === "tomorrow" ? m[1].toLowerCase() : m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()} at ${m[2]}`);
  return slots.length ? (soonest ? slots[0] : slots[slots.length - 1]) : null;
}

// ---- checks: each returns {fact, vars?} ----
const CHECKS = {
  extend(w, c) {
    const r = g(w, c), until = c.vars.until || day(leaves(r) + 7 * 864e5), res = canExtend(w, r, until);
    if (res.ok) return { fact: `${flat(w, c)} is free until ${until}.`, vars: { canStay: true, until } };
    const others = freeFlats(w, c.unit, leaves(r), Date.parse(`${until}T10:00:00+01:00`), guests(r)).slice(0, 2).map((u) => u.name);
    return { fact: `${flat(w, c)} is taken from ${res.freeUntil} (${guestName(res.clash)}). Free here until ${res.freeUntil}.${others.length ? ` Free for the whole week: ${others.join(", ")}.` : " No other flat in the city is free for the whole week."}`, vars: { canStay: false, freeUntil: res.freeUntil, others, until } };
  },
  turnover(w, c) {
    const r = g(w, c), sameDayIn = bookingsOf(w, c.unit).find((x) => x.resourceId !== r.resourceId && x.arrivalDate === r.departureDate), prev = bookingsOf(w, c.unit).find((x) => x.resourceId !== r.resourceId && x.departureDate === r.arrivalDate);
    const clean = w.jobs.find((j) => j.unitResourceId === c.unit && j.department === "housekeeping" && j.scheduledTime && j.scheduledDate === (c.category === "late_checkout" ? r.departureDate : r.arrivalDate));
    const parts = [clean ? `Cleaning is planned ${clean.scheduledDate} at ${clean.scheduledTime} (${(clean.assignees || []).join(", ")}).` : "No cleaning is planned that day."];
    if (c.category === "late_checkout") parts.push(sameDayIn ? `${guestName(sameDayIn)} arrives the same day, so the afternoon is not possible.` : "Nobody arrives that day.");
    else parts.push(prev ? `${guestName(prev)} leaves the same day at ${prev.checkOutTime || "10:00"}, so the flat is not ready before the cleaning is done.` : "The flat is empty the night before.");
    return { fact: parts.join(" "), vars: { tight: !!(sameDayIn || prev), cleanAt: clean?.scheduledTime || null } };
  },
  building(w, c) {
    const b = unit(w, c.unit).building, here = w.units.filter((u) => u.building === b);
    const now = here.flatMap((u) => bookingsOf(w, u.resourceId).filter((r) => inStay(w, r)).map((r) => `${guestName(r)} in ${u.name}`));
    const coming = here.flatMap((u) => bookingsOf(w, u.resourceId).filter((r) => arrives(r) > w.now && arrives(r) < w.now + 48 * 3600e3).map((r) => `${guestName(r)} arrives in ${u.name} ${r.arrivalDate}`));
    return { fact: `In this building now: ${now.join(", ") || "nobody"}. ${coming.length ? "Arriving within two days: " + coming.join(", ") + ". They need to know before they arrive." : ""}`, vars: { affected: now.length + coming.length } };
  },
  pets(w, c) {
    const u = unit(w, c.unit), max = u.maxPetsAllowed, rule = JSON.stringify(u.houseRules || "").match(/[^.{}"]*\b(pet|dog|hund)[^.{}"]*/i);
    return { fact: `Pets allowed in ${u.name}: ${max ? "yes, up to " + max : "no"}.${rule ? " House rules: " + rule[0].trim() + "." : ""}`, vars: { petsOk: !!max } };
  },
  item(w, c) {
    const u = unit(w, c.unit), words = /cot|crib|high ?chair|baby/i;
    const have = (u.equipmentAndAmenities || []).filter((e) => words.test(e.name || "")).map((e) => `${e.name} (${e.status}${e.location ? ", " + e.location : ""})`);
    // not in this flat: is one kept somewhere in the same house?
    const near = w.units.filter((x) => x.property === u.property && x.resourceId !== u.resourceId).flatMap((x) => knowledgeFor(w, x).filter((k) => k.unit).map((k) => sentence(k.text, /cot/i)).filter(Boolean).map((s) => `${x.name}: ${s}`));
    return { fact: `${u.name} has: ${have.join(", ") || "no baby cot or high chair on its list"}.${!have.length && near.length ? ` In the same house, ${near[0]}` : ""}${!have.length && !near.length ? " None is recorded in the house either: the cleaning partner has to bring one." : ""}`, vars: { hasItem: have.length > 0, itemNear: near.length > 0 } };
  },
  parking(w, c) {
    const u = unit(w, c.unit), r = g(w, c), booked = (r?.pricing?.extras || []).find((e) => /garage|parking/i.test(e.name || ""));
    const note = knowledgeFor(w, u).find((k) => /garage|parking/i.test(k.title)), own = u.profile?.facilities?.parking || w.properties.find((p) => p.pmsId === u.property)?.accessInfo?.parking || null;
    const remote = note ? sentence(note.text, /remote/i) : null, entry = note ? sentence(note.text, /entry|entrance/i) : null, spare = note ? sentence(note.text, /spare/i) : null;
    if (!note && !own) return { fact: `${u.name} has no parking space and none is recorded for the house.`, vars: { hasParking: false } };
    return { fact: `${booked ? `The guest booked "${booked.name}" (${booked.amount} ${booked.currency}).` : "No parking is booked on this reservation."} ${[entry, remote, spare].filter(Boolean).join(" ")}`.trim(), vars: { hasParking: true, parkingBooked: !!booked, parkingFee: booked ? `${booked.amount} ${booked.currency}` : null, remoteInside: !!remote && /kitchen|drawer|flat|apartment/i.test(remote), parkingEntry: entry, parkingRemote: remote, parkingSpare: spare } };
  },
  history(w, c) {
    const r = g(w, c), jobs = w.jobs.filter((j) => j.unitResourceId === c.unit && j.department === "maintenance" && j.scheduledDate >= r.arrivalDate && j.scheduledDate <= r.departureDate);
    const garage = (r?.pricing?.extras || []).find((e) => /garage|parking/i.test(e.name || ""));
    return { fact: `Stay ${r.arrivalDate} to ${r.departureDate}, ${r.channelName}, paid ${r.totalPaid}. Repairs in that stay: ${jobs.map((j) => `${j.name} (${j.statusName}${j.notes ? ": " + j.notes : ""})`).join("; ") || "none recorded"}.`, vars: { nights: Math.round((leaves(r) - arrives(r)) / 864e5) || 1, parkingFee: garage ? `${garage.amount} ${garage.currency}` : null } };
  },
  repeat(w, c) {
    const u = unit(w, c.unit), since = day(w.now - 30 * 864e5), heat = /F\.?28|boiler|heating|heizung|therme|hot water/i;
    if (!heat.test(`${c.quote} ${c.title}`)) return { fact: "No earlier repair of the same thing in the last 30 days.", vars: { repeat: false } };
    const before = w.jobs.filter((j) => j.unitResourceId === c.unit && j.department === "maintenance" && j.scheduledDate >= since && j.scheduledDate < day(w.now) && /F\.?28|boiler|no heating|therme/i.test(j.name || "") && !String(j.jobId).startsWith("K-"));
    const street = String(w.properties.find((p) => p.pmsId === u.property)?.profile?.address?.street || "\0").slice(0, 8), back = /back building/i.test(u.profile?.locationInBuilding || "");
    const offer = w.emails.find((m) => /angebot|offer/i.test(m.subject) && /therme|boiler/i.test(m.subject + m.body) && m.subject.includes(street) && (back ? /\bHH\b|hinterhaus/i : /\bVH\b|vorderhaus/i).test(m.subject + m.body));
    const price = offer?.body.match(/([\d.]+,\d{2})\s*EUR/)?.[1];
    if (!before.length) return { fact: "No earlier repair of the same thing in the last 30 days.", vars: { repeat: false } };
    const last = before[before.length - 1];
    return { fact: `Not the first time: "${last.name}" on ${last.scheduledDate} (${last.statusName}: ${last.notes || "no note"})${offer ? ` An offer to replace the boiler came from ${offer.from?.name} on ${offer.receivedAt.slice(0, 10)}${price ? `, ${price} EUR` : ""}. It is not answered.` : ""}`, vars: { repeat: true, offerFrom: offer?.from?.name || null, offerPrice: price || null } };
  },
  backup(w, c) {
    const u = unit(w, c.unit), step = (u.accessInfo?.checkInSteps || []).find((s) => s.lock?.classification === "backup" || (s.accessMethods || []).some((m) => m.type === "key_box"));
    const how = step ? String((step.accessMethods || [])[0]?.instructions || step.name).replace(/^Only if[^:]*:\s*/i, "").replace(/\s*Ask us for the code\.?/i, "").trim() : null;
    const code = knowledgeFor(w, u).filter((k) => k.unit).map((k) => k.text.match(/key ?box[^.\n]*?code\s*(\d{3,6})/i)?.[1]).find(Boolean) || null;
    return { fact: how ? `Backup way in: ${how}${code ? ` Key box code: ${code}.` : " The code is not written down."}` : `No backup way in is written down for ${u.name}. If the lock fails, only a person with the spare key can open.`, vars: { hasBackup: !!how, backupHow: how, backupCode: code } };
  },
  which_stays(w, c) {
    if (c.reservations.length < 2) { const m = reservation(w, c.reservations[0]); return { fact: `${guestName(m)} (${m.channelName}, arrives ${m.arrivalDate}) cannot use the flat as it is and needs another one, or the flat must be ready by then.`, vars: { moveReservation: m.resourceId } }; }
    const [a, b] = c.reservations.map((id) => reservation(w, id)), keep = Date.parse(a.reservationCreatedAt) <= Date.parse(b.reservationCreatedAt) ? a : b, move = keep === a ? b : a;
    return { fact: `${guestName(keep)} booked first (${keep.reservationCreatedAt.slice(0, 10)}) and stays. ${guestName(move)} (${move.channelName}, arrives ${move.arrivalDate}) needs another flat.`, vars: { moveReservation: move.resourceId, keepReservation: keep.resourceId } };
  },
};

// ---- what the system writes to the guest (plain, short, always says what happens next and by when) ----
const soon = (c) => (c.urgency === "urgent" ? "30 minutes" : "two hours");
const DOING = {
  repair: (w, c) => `I am calling ${party(w, c, "technician")} now for the earliest possible visit`,
  cleaning: () => "I am calling the cleaning team now. Could you send me photos of what you found",
  internet: () => "I have reported it to our local team and am checking with the provider",
};
const wayIn = (c) => `${c.vars.backupHow}${c.vars.backupCode ? ` The code of the key box is ${c.vars.backupCode}.` : ""}`;
const SAY = {
  first: (w, c) => `Hi ${first(c)}, I am sorry about this. ${(DOING[c.topic] || DOING.repair)(w, c)}. I will write again as soon as I have a time, at the latest in ${soon(c)}.`,
  wifi: (w, c) => { const wd = unit(w, c.unit).profile?.wifiDetails || {}; return `Hi ${first(c)}, I am sorry about this.${wd.ssid ? ` The network is ${wd.ssid}${wd.password ? `, password ${wd.password}` : ""}.` : ""} ${DOING.internet()}. I will write again at the latest in ${soon(c)}.`; },
  building: (w, c) => { const m = c.notice; return m?.from_ ? `Hi ${first(c)}, I am sorry, and I should have told you before: the building is working on its central heating today, planned from ${m.from_} to about ${m.to_}. During that time there is no heating and no hot water in your part of the house. It is not your flat. I am checking with the building management that it ends on time and will write again at the latest in ${soon(c)}.` : `Hi ${first(c)}, I am sorry about this. It looks like the heating of the whole building, not your flat. I am calling the building management now and will write again at the latest in ${soon(c)}.`; },
  building_update: (w, c) => `Hi ${first(c)}, an honest update: ${/monday/i.test(c.lastAnswer || "") ? "the building management cannot be reached before Monday" : "there is no firm time from the building management yet"}. So that you are warm, we are bringing electric heaters to you today, and you get money back for the time without heating and hot water. I will write as soon as the heating runs again.`,
  time: (w, c) => (c.vars.visit ? `Hi ${first(c)}, an update: ${c.vars.visitBy || "the technician"} comes ${c.vars.visit}. I will check with you afterwards that it really works.` : `Hi ${first(c)}, an update: ${c.lastAnswer || "the visit is arranged"}. I will check with you afterwards that it really works.`),
  status: (w, c) => { const next = c.openSteps.find((s) => s.kind !== "proof" && s.kind !== "reply");
    const doing = !next ? "" : next.kind === "ask" && next.state === "waiting" ? `I have asked ${next.party} and am waiting for their answer. ` : next.kind === "person" ? "My colleagues are deciding the next step right now. " : `Still open on our side: ${next.text.charAt(0).toLowerCase() + next.text.slice(1)}. `;
    return `Hi ${first(c)}, thank you for your message. ${c.vars.visit ? `${c.vars.visitBy || "The technician"} comes ${c.vars.visit}. ` : c.lastAnswer ? `The latest: ${c.lastAnswer}. ` : ""}${doing}I will write again as soon as something changes.`; },
  extend: (w, c) => c.vars.canStay ? `Hi ${first(c)}, good news: ${flat(w, c)} is free until ${c.vars.until}. I am preparing the extension at your current rate for your company's approval and will send it today.`
    : `Hi ${first(c)}, I checked right away. ${flat(w, c)} is booked from ${c.vars.freeUntil}, so you can stay there until then. ${c.vars.others?.length ? `For the whole week I can offer ${c.vars.others[0]}, with a desk and stable internet.` : "For the rest of the week I am looking for the best alternative."} Tell me which you prefer and I will send the offer for your company today.`,
  turnover: (w, c) => { const t = c.vars.cleanAt;
    if (c.category === "late_checkout") return c.vars.tight ? `Hi ${first(c)}, I checked the cleaning plan. New guests arrive today, so the afternoon is not possible. ${t ? `You can stay until ${t}, when the cleaning starts.` : "You can stay until the cleaner arrives, I will tell you the time."}` : `Hi ${first(c)}, yes, that works. I have moved the cleaning so nobody disturbs you.`;
    return c.vars.tight ? `Hi ${first(c)}, I checked the cleaning plan. ${t ? `The flat is cleaned from ${t} and should be ready around ${clock(t, 120)}.` : "The flat is cleaned after the last guests leave."} I asked the cleaner to do your flat first and will write the minute it is ready.` : `Hi ${first(c)}, yes, that works. The flat is free the night before, you can come in earlier.`; },
  ready: (w, c) => `Hi ${first(c)}, your flat is ready now. You can come in. Welcome!`,
  pets: (w, c) => c.vars.petsOk ? `Hi ${first(c)}, yes, your dog is welcome. I have added it to your booking.` : `Hi ${first(c)}, thank you for asking first. Dogs are not allowed in this house, the building does not permit it. I am asking my colleagues right now whether you can cancel free of charge, and will answer today.`,
  item: (w, c) => `Hi ${first(c)}, yes, I am arranging that for your arrival. I will confirm once it is in the flat.`,
  parking: (w, c) => !c.vars.hasParking ? `Hi ${first(c)}, this flat has no parking space of its own. I am checking the nearest public garage for you and will send it today.`
    : c.vars.parkingBooked ? `Hi ${first(c)}, about the garage: ${c.vars.parkingEntry || ""} ${c.vars.remoteInside ? `The remote control is inside the flat (${String(c.vars.parkingRemote).replace(/\.$/, "")}), so for the first time please park on the street, bring the remote down and then drive in.` : c.vars.parkingRemote || ""} I am sorry that the check-in message did not say this.`.replace(/\s+/g, " ")
    : `Hi ${first(c)}, there is a garage in the house. I am checking whether the space is free for your dates and will send you the price today.`,
  move: (w, c) => c.vars.heldName ? `Hi ${first(c)}, I do not want you to stay like this. I am holding ${c.vars.heldName} for you${c.vars.heldSame ? " in the same building" : ""}, ready today. Would you like to move? I will send the new check-in details the moment you say yes.` : `Hi ${first(c)}, I looked for another flat for you and none of ours is free. I am now getting approval for the alternative (a hotel tonight or the unused nights back) and will write within the hour.`,
  rebook: (w, c) => c.vars.heldName ? `Hi ${first(c)}, I have to be honest with you: ${flat(w, c)} is not available for your dates, and that is our mistake. I am holding ${c.vars.heldName} for you${c.vars.heldSame ? " in the same building" : ""} for the same nights at no extra cost. Are you happy to move? I will send the new check-in details the moment you say yes.` : `Hi ${first(c)}, I have to be honest with you: ${flat(w, c)} is not available for your dates, and that is our mistake. None of our other flats is free for those nights, so you can cancel free of charge and get everything back. I am sorry.`,
  unfit: (w, c) => `Hi ${first(c)}, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.`,
  backup: (w, c) => `Hi ${first(c)}, a note before you arrive: we are changing the batteries of your door lock today. ${c.vars.hasBackup ? `If the keypad should not react when you arrive, there is a backup: ${wayIn(c)}` : "If the keypad should not react, call the night number and my colleague opens for you."} You will not stand outside.`,
  enter: (w, c) => c.vars.hasBackup ? `Hi ${first(c)}, I am sorry. Here is the backup way in: ${wayIn(c)} Take the key from the box and open the flat door with it. My colleague is informed too. Please write when you are inside.` : `Hi ${first(c)}, I am sorry. My colleague with the spare key is on the way to you now. I will stay with you here until you are inside.`,
  promise: (w, c) => c.flags?.promise ? `Hi ${first(c)}, you are right and I am sorry: you were promised an answer and did not get one. I have your stay in front of me now and will send you our offer today, before this evening.` : `Hi ${first(c)}, I understand, and I am sorry for the trouble. I have your stay in front of me now and will send you our offer today.`,
  offer: (w, c) => `Hi ${first(c)}, thank you for waiting. Our offer: ${c.vars.offer || "a refund for the time the problem lasted"}. If that is fine for you, I will arrange it today.`,
  arrival: (w, c) => `Hi ${first(c)}, thank you for telling us. That is fine: check-in works with your personal code at any time, also at night. The code and the steps are in your check-in message.${c.vars.hasBackup ? ` One more thing: the battery of your door lock is weak. If the keypad does not react, use the backup: ${wayIn(c)}` : ""}`,
  wrong_info: (w, c) => `Hi ${first(c)}, a correction before you arrive: ${c.findingTitle ? c.findingTitle.charAt(0).toLowerCase() + c.findingTitle.slice(1) : "something in the flat is not working"}. I am sorry for the wrong answer earlier. I am arranging an alternative for you and will confirm it today.`,
  noise: (w, c) => `Hi ${first(c)}, the neighbours complained about noise last night and the police were called. Please keep the terrace quiet after 22:00 tonight and no more guests than booked. I have to pass a statement to the building, so tell me your side.`,
  notice: (w, c) => { const m = c.mail || {};
    if (m.code) return `Hi ${first(c)}, a note for your stay: the code of the house door changes${m.date ? ` on ${m.date}` : ""}. The new code is ${m.code}. The old one stops working then.`;
    if (m.from_ && /heiz|heating/i.test(`${m.subject} ${m.body}`)) return `Hi ${first(c)}, a note for your stay: the building is working on its central heating on ${m.date || "this day"}, from ${m.from_} to about ${m.to_}. During that time there is no heating and no hot water in your part of the house. I will tell you at once if anything changes.`;
    return `Hi ${first(c)}, a notice from the building for your stay: "${m.subject || c.title}".${m.from_ ? ` It is planned for ${m.date || "today"}, ${m.from_} to about ${m.to_}.` : ""} I will tell you at once if anything changes.`; },
  solved: (w, c) => `Hi ${first(c)}, glad to hear it. I am closing this now. If anything comes back, just answer here.`,
};
export const say = (key, w, c) => (SAY[key] || SAY.status)(w, c);
export const check = (key, w, c) => CHECKS[key](w, c);

const reply = (id, text, key, after) => ({ id, text, team: "system", kind: "reply", say: key, after });
const proof = (text, how = "guest") => ({ id: "proof", text, team: "gc", kind: "proof", how });

/** What to offer when a guest asks for money, from what the case is about. */
function refund(w, c) {
  const q = `${c.quote || ""} ${c.title}`, n = c.vars.nights || 4, night = `one night back (${Math.round(100 / n)}%)`;
  if (/parking|garage/i.test(q) && c.vars.parkingFee) return { rec: `The guest paid ${c.vars.parkingFee} for the garage and could not use it: refund the garage fee in full.`, offer: `the full garage fee of ${c.vars.parkingFee} back` };
  if (/internet|wifi/i.test(q)) return { rec: `One working day without internet in a ${n}-night stay booked for work: offer ${night}.`, offer: `${night} for the day without internet` };
  if (/hotel/i.test(q)) return { rec: "The flat could not be used: pay the hotel night against the receipt and refund the unused night.", offer: "we pay your hotel night against the receipt and refund the night you did not use" };
  if (/heat|heiz|cold|kalt|boiler/i.test(q) || c.flags?.promise) return { rec: `One night without heating in a ${n}-night stay: offer ${night}. A threat of a bad review does not change the amount.`, offer: `${night} for the night without heating` };
  return { rec: "Decide the amount for the time the problem lasted, within the limits. A threat of a bad review does not change the amount.", offer: "money back for the time the problem lasted; I will send you the exact amount today" };
}

export const PLAYS = {
  broken: { topic: "repair", steps: [
    reply("first", "Tell the guest what happens next", "first"),
    { id: "job", text: "Repair job in the plan, with what was tried", team: "system", kind: "job", department: "maintenance" },
    { id: "tech", text: "Technician asked for the earliest visit", team: "pm", kind: "ask", role: "technician", after: ["job"] },
    { id: "history", text: "Earlier repairs of the same fault looked up", team: "system", kind: "check", check: "repeat" },
    { id: "owner", text: "Owner asked to decide on the replacement, the same fault came back", team: "pm", kind: "ask", role: "owner", after: ["history"], when: (w, c) => !!c.vars.repeat, about: (w, c) => `the repair in ${c.unitName} and ${c.vars.offerPrice ? `the open offer for a new boiler (${c.vars.offerPrice} EUR)` : "a replacement"}: the same fault came back` },
    { id: "approve", text: "Visit and cost approved", team: "pm", kind: "person", after: ["tech"],
      recommend: (w, c) => { const soonest = !!c.flags.risk || c.urgency === "urgent", v = pickVisit(c.lastAnswer, soonest); return soonest ? `Approve the earliest visit${v ? ` (${v})` : ""}, also with weekend surcharge: a child or health is involved.` : `Approve the next normal-rate visit${v ? ` (${v})` : ""}.`; },
      effect: (w, c) => { const v = pickVisit(c.lastAnswer, !!c.flags.risk || c.urgency === "urgent"), who = party(w, c, "technician"); if (v) { c.vars.visit = v; c.vars.visitBy = who; act(w, { kind: "booking", to: who, text: `${who} is booked and comes to ${c.unitName} ${v}`, caseId: c.id }); } } },
    reply("time", "Guest told when the technician comes", "time", ["approve"]),
    proof("Guest confirms it works again") ] },
  building: { topic: "heating", steps: [
    reply("first", "First message to the guest within 5 minutes", "building"),
    { id: "who", text: "Everyone in the building who is affected", team: "system", kind: "check", check: "building" },
    { id: "mgmt", text: "Building management called, call logged", team: "gc", kind: "ask", role: "building" },
    { id: "lead", text: "No plan from the building: Property Management decides on heaters, money or a move", team: "pm", kind: "person", after: ["mgmt"], recommend: () => "Bring electric heaters today and offer compensation for the night. Warn guests arriving in this building." },
    reply("time", "Guest updated with what is certain", "building_update", ["lead"]),
    proof("Heating and hot water work again, confirmed") ] },
  cannot_enter: { topic: "access", steps: [
    { id: "backup", text: "Backup way in looked up", team: "system", kind: "check", check: "backup" },
    reply("first", "Guest told how to get in now", "enter", ["backup"]),
    { id: "oncall", text: "Person with the spare key on the way", team: "pm", kind: "ask", role: "on_call", after: ["backup"] },
    { id: "job", text: "Lock repair in the plan, key return tracked", team: "system", kind: "job", department: "maintenance", name: "Repair door lock, track the backup key" },
    proof("Guest confirms they are inside") ] },
  weak_lock: { topic: "access", steps: [
    { id: "job", text: "Battery change in the plan for today", team: "system", kind: "job", department: "maintenance", name: "Change smart lock batteries" },
    { id: "oncall", text: "Field Ops confirms they change it before the arrival", team: "pm", kind: "ask", role: "on_call", after: ["job"] },
    { id: "backup", text: "Backup way in looked up", team: "system", kind: "check", check: "backup" },
    reply("first", "Guest told the backup before they travel", "backup", ["backup"]),
    proof("Lock reports a healthy battery", "lock") ] },
  health: { topic: "mould", unfit: true, steps: [
    reply("first", "Guest told they do not have to stay in that room", "unfit"),
    { id: "hold", text: "Replacement flat found and held", team: "system", kind: "hold" },
    { id: "approve", text: "Move, hotel or refund approved", team: "ge", kind: "person", after: ["hold"], recommend: (w, c) => (c.vars.heldName ? `Approve the move to ${c.vars.heldName}. A child's health is involved.` : "No flat is free. Approve a hotel for the remaining nights or a full refund of them.") },
    reply("offer", "Guest offered one clear option", "move", ["approve"]),
    { id: "job", text: "Inspection and treatment in the plan, flat blocked until done", team: "system", kind: "job", department: "maintenance", name: "Inspect and treat mould" },
    { id: "owner", text: "Owner informed in writing through Property Management", team: "pm", kind: "ask", role: "owner" },
    proof("Guest confirms where they sleep tonight") ] },
  pest: { topic: "pest", unfit: true, steps: [
    reply("first", "Guest told they do not have to stay", "unfit"),
    { id: "hold", text: "Replacement flat found and held", team: "system", kind: "hold" },
    { id: "approve", text: "Hotel cost or refund approved", team: "ge", kind: "person", after: ["hold"], recommend: (w, c) => (c.vars.heldName ? `Offer ${c.vars.heldName} for tonight, or pay the hotel the guest booked.` : "No flat is free. Pay the hotel night and refund the last night.") },
    reply("offer", "Guest offered one clear option", "move", ["approve"]),
    { id: "owner", text: "Owner informed before anyone enters", team: "pm", kind: "ask", role: "owner" },
    { id: "tech", text: "Pest control booked (two visits, 14 days apart)", team: "pm", kind: "ask", role: "technician" },
    { id: "job", text: "Flat blocked until the treatment is confirmed", team: "system", kind: "job", department: "maintenance", name: "Pest inspection and treatment, block flat" },
    proof("Treatment confirmed by pest control", "party") ] },
  not_clean: { topic: "cleaning", steps: [
    reply("first", "Apology and request for photos", "first"),
    { id: "partner", text: "Cleaning partner decides: quick clean, move, or neither", team: "clean", kind: "ask", role: "cleaning" },
    reply("time", "Guest told the time the flat is ready", "time", ["partner"]),
    { id: "job", text: "Extra cleaning in the plan with the missing items", team: "system", kind: "job", department: "housekeeping", name: "Extra cleaning and missing items", after: ["partner"] },
    proof("Guest confirms the flat is fine, with a photo from the cleaner", "guest") ] },
  wifi: { topic: "internet", steps: [
    reply("first", "Wifi name, password and the right router steps sent", "wifi"),
    { id: "job", text: "Repair job for the local team", team: "system", kind: "job", department: "maintenance", name: "Internet down" },
    { id: "tech", text: "Local repair team asked", team: "pm", kind: "ask", role: "technician", after: ["job"] },
    proof("Guest confirms the internet is back") ] },
  extend_stay: { topic: "extension", steps: [
    { id: "calendar", text: "Calendar checked for the same flat and alternatives", team: "system", kind: "check", check: "extend" },
    reply("answer", "Guest answered the same day with a real option", "extend", ["calendar"]),
    { id: "approve", text: "Price and invoice details confirmed", team: "gc", kind: "person", after: ["answer"], recommend: () => "Keep the current nightly rate. Invoice to the same company." },
    { id: "job", text: "Old departure cleaning removed, new one planned", team: "system", kind: "job", department: "housekeeping", name: "Move departure cleaning after extension", after: ["approve"] },
    proof("Booking is changed in the calendar", "booking") ] },
  late_checkout: { topic: "checkout", steps: [
    { id: "plan", text: "Cleaning plan and next arrival checked", team: "system", kind: "check", check: "turnover" },
    reply("answer", "Guest answered the same day, also if it is a no", "turnover", ["plan"]),
    { id: "job", text: "Cleaning time moved together with the check-out", team: "system", kind: "job", department: "housekeeping", name: "Move cleaning time", after: ["answer"] },
    proof("Cleaner confirms the new time", "party") ] },
  early_checkin: { topic: "checkin", steps: [
    { id: "plan", text: "Cleaning plan and previous departure checked", team: "system", kind: "check", check: "turnover" },
    reply("answer", "Guest answered the same day with a time", "turnover", ["plan"]),
    { id: "partner", text: "Cleaning partner asked to do this flat first", team: "clean", kind: "ask", role: "cleaning", after: ["plan"] },
    proof("Guest told the minute the flat is ready", "ready") ] },
  item_request: { topic: "item", steps: [
    { id: "have", text: "Checked what the flat and the building have", team: "system", kind: "check", check: "item" },
    { id: "job", text: "Job in the plan: bring the item before arrival", team: "system", kind: "job", department: "housekeeping", name: "Bring requested item before arrival", after: ["have"] },
    reply("answer", "Guest answered in their language", "item", ["have"]),
    proof("Cleaner confirms the item is in the flat", "party") ] },
  parking: { topic: "parking", steps: [
    { id: "have", text: "Parking calendar and garage access checked", team: "system", kind: "check", check: "parking" },
    reply("answer", "Guest told where to park and how to get in from outside", "parking", ["have"]),
    proof("Guest confirms they are parked", "guest") ] },
  pets: { topic: "pets", steps: [
    { id: "rules", text: "House rules and listing checked", team: "system", kind: "check", check: "pets" },
    reply("answer", "Guest answered clearly before they travel", "pets", ["rules"]),
    { id: "approve", text: "Free cancellation decided, because the listing said 'on request'", team: "ge", kind: "person", after: ["answer"], recommend: () => "Allow free cancellation: the listing text caused the confusion.", tell: (w, c) => `Hi ${first(c)}, good news on that: because our listing said "pets on request", you can cancel free of charge if you prefer. Just tell me what you decide.` },
    proof("Guest confirms what they will do", "guest") ] },
  compensation: { topic: "compensation", steps: [
    { id: "history", text: "Stay, repairs and the earlier promise looked up", team: "system", kind: "check", check: "history" },
    reply("first", "Guest told today that their request is being decided", "promise", ["history"]),
    { id: "approve", text: "Amount decided within the limits", team: "ge", kind: "person", after: ["history"], recommend: (w, c) => refund(w, c).rec, effect: (w, c) => { c.vars.offer = refund(w, c).offer; act(w, { kind: "offer", to: c.guest, text: `offers ${c.guest}: ${c.vars.offer}`, caseId: c.id }); } },
    reply("offer", "Offer sent before the review deadline", "offer", ["approve"]),
    proof("Guest accepts or the refund is sent", "guest") ] },
  noise: { topic: "noise", steps: [
    reply("first", "Guests warned today, before tonight", "noise"),
    { id: "mgmt", text: "Statement to the building management by Monday", team: "pm", kind: "person", recommend: () => "Send the statement: guests were warned in writing, occupancy limit repeated, next complaint ends the stay." },
    { id: "owner", text: "Owner answered", team: "pm", kind: "ask", role: "owner" },
    { id: "job", text: "Damage check added to the departure cleaning", team: "system", kind: "job", department: "housekeeping", name: "Check for damage after party" },
    proof("No further complaint until check-out", "quiet") ] },
  move: { topic: "double booking", steps: [
    { id: "which", text: "Decided which booking stays", team: "system", kind: "check", check: "which_stays" },
    { id: "hold", text: "Replacement held before anyone is told", team: "system", kind: "hold", after: ["which"] },
    { id: "approve", text: "Move approved by Guest Experience", team: "ge", kind: "person", after: ["hold"], recommend: (w, c) => (c.vars.heldName ? `Move to ${c.vars.heldName}. Say any downgrade clearly.` : "No flat is free: the guest may cancel free of charge. Decide before the 48 hour limit of the platform.") },
    reply("offer", "Guest offered one option, asked if they are happy to move", "rebook", ["approve"]),
    { id: "ops", text: "Cleanings of both flats corrected, new check-in details sent by hand", team: "ops", kind: "ask", role: "ops", after: ["approve"] },
    proof("Guest confirms the move. No answer is not a yes") ] },
  notice: { topic: "notice", steps: [
    { id: "who", text: "Everyone in the building who is affected", team: "system", kind: "check", check: "building" },
    { ...reply("tell", "Every affected guest told before it happens", "notice", ["who"]), all: true },
    proof("Every affected guest was told", "guest_told") ] },
  arrival: { topic: "arrival", steps: [ reply("answer", "Arrival question answered", "arrival"), proof("Guest has the answer", "guest_told") ] },
  wrong_info: { topic: "repair", steps: [
    reply("first", "Guest corrected before they find out", "wrong_info"),
    { id: "tech", text: "Repair chased: a date, not 'waiting for the part'", team: "pm", kind: "ask", role: "technician" },
    { id: "approve", text: "Alternative approved (laundry service or nearby laundrette paid)", team: "gc", kind: "person", recommend: () => "Pay a laundry service for the stay. Cheaper than the review." },
    proof("Guest has a working alternative", "guest") ] },
};
export const playFor = (category) => PLAYS[category] || null;
