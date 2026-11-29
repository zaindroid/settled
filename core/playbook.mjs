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
import { unit, reservation, guestName, bookingsOf, arrives, leaves, freeFlats, nextArrival, hhmm, day, inStay } from "./world.mjs";
import { canExtend } from "./findings.mjs";

export const TEAMS = { gc: "Guest Communication", pm: "Property Management", ge: "Guest Experience", ops: "Central Ops", clean: "Cleaning partner", tech: "Technician", owner: "Owner", system: "Kümmerer" };
export const SLA_MINUTES = { urgent: 5, high: 120, medium: 480, low: 1440 };

/** Who to contact for a role, from people.json. */
export function party(w, c, role) {
  const u = unit(w, c.unit), berlin = u.city === "Berlin";
  switch (role) {
    case "technician": return c.topic === "pest" ? "Schädlingsfrei Wien" : !berlin ? "Installateur Wagner" : /heating|hot water|boiler|shower|radiator|F\.?28|cold/i.test(`${c.topic} ${c.title}`) ? "Haustechnik Kowalczyk" : "ElektroBlitz Berlin";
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

// ---- checks: each returns {fact, vars?} ----
const CHECKS = {
  extend(w, c) {
    const r = g(w, c), until = c.vars.until || day(leaves(r) + 7 * 864e5), res = canExtend(w, r, until);
    if (res.ok) return { fact: `${flat(w, c)} is free until ${until}.`, vars: { canStay: true, until } };
    const others = freeFlats(w, c.unit, leaves(r), Date.parse(`${until}T10:00:00+01:00`), r.guest?.numberOfGuests || 1).slice(0, 2).map((u) => u.name);
    return { fact: `${flat(w, c)} is taken from ${res.freeUntil} (${guestName(res.clash)}). Free here until ${res.freeUntil}.${others.length ? ` Free for the whole week: ${others.join(", ")}.` : " No other flat in the city is free for the whole week."}`, vars: { canStay: false, freeUntil: res.freeUntil, others, until } };
  },
  turnover(w, c) {
    const r = g(w, c), sameDayIn = bookingsOf(w, c.unit).find((x) => x.resourceId !== r.resourceId && x.arrivalDate === r.departureDate), prev = bookingsOf(w, c.unit).find((x) => x.resourceId !== r.resourceId && x.departureDate === r.arrivalDate);
    const clean = w.jobs.find((j) => j.unitResourceId === c.unit && j.department === "housekeeping" && j.scheduledDate === (c.category === "late_checkout" ? r.departureDate : r.arrivalDate));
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
    const u = unit(w, c.unit), have = (u.equipmentAndAmenities || []).filter((e) => /cot|crib|high ?chair|parking|garage/i.test(e.name || "")).map((e) => `${e.name} (${e.status}${e.isOnDemand ? ", on request" : ""})`);
    const notes = w.knowledge.filter((k) => (k.links || []).some((l) => [u.resourceId].includes(l.resourceId)) || /cot|parking|garage/i.test(k.latestRevision?.title || "")).map((k) => k.latestRevision.title).slice(0, 3);
    return { fact: `${u.name} has: ${have.join(", ") || "nothing of that listed"}.${notes.length ? " Knowledge: " + notes.join("; ") + "." : ""}`, vars: { hasItem: have.length > 0 } };
  },
  history(w, c) {
    const r = g(w, c), jobs = w.jobs.filter((j) => j.unitResourceId === c.unit && j.department === "maintenance" && j.scheduledDate >= r.arrivalDate && j.scheduledDate <= r.departureDate);
    return { fact: `Stay ${r.arrivalDate} to ${r.departureDate}, ${r.channelName}, paid ${r.totalPaid}. Repairs in that stay: ${jobs.map((j) => `${j.name} (${j.statusName}${j.notes ? ": " + j.notes : ""})`).join("; ") || "none recorded"}.`, vars: { nights: Math.round((leaves(r) - arrives(r)) / 864e5) || 1 } };
  },
  backup(w, c) {
    const u = unit(w, c.unit), steps = (u.accessInfo?.checkInSteps || []), key = JSON.stringify(steps).match(/[^".]*\b(key ?box|backup|spare key|Schlüsselbox)[^".]*/i);
    return { fact: key ? `Backup way in: ${key[0].trim()}.` : `No backup way in is written down for ${u.name}. If the lock fails, only a person with the spare key can open.`, vars: { hasBackup: !!key } };
  },
  which_stays(w, c) {
    if (c.reservations.length < 2) { const m = reservation(w, c.reservations[0]); return { fact: `${guestName(m)} (${m.channelName}, arrives ${m.arrivalDate}) cannot use the flat as it is and needs another one, or the flat must be ready by then.`, vars: { moveReservation: m.resourceId } }; }
    const [a, b] = c.reservations.map((id) => reservation(w, id)), keep = Date.parse(a.reservationCreatedAt) <= Date.parse(b.reservationCreatedAt) ? a : b, move = keep === a ? b : a;
    return { fact: `${guestName(keep)} booked first (${keep.reservationCreatedAt.slice(0, 10)}) and stays. ${guestName(move)} (${move.channelName}, arrives ${move.arrivalDate}) needs another flat.`, vars: { moveReservation: move.resourceId, keepReservation: keep.resourceId } };
  },
};

// ---- what the system writes to the guest (plain, short, always says what happens next and by when) ----
const SAY = {
  first: (w, c) => `Hi ${first(c)}, I am sorry about this. I have opened a case and I am on it now: ${c.next || "I am arranging the fix"}. I will write again as soon as I have a time, at the latest in ${c.urgency === "urgent" ? "30 minutes" : "two hours"}.`,
  time: (w, c) => `Hi ${first(c)}, an update: ${c.lastAnswer || "the visit is arranged"}. I will check with you afterwards that it really works.`,
  status: (w, c) => `Hi ${first(c)}, thank you for the message. Where we are: ${c.openSteps.slice(0, 2).map((s) => s.text.toLowerCase()).join("; ") || "everything is arranged"}. ${c.lastAnswer ? "Latest: " + c.lastAnswer + "." : ""} I will write again as soon as something changes.`,
  extend: (w, c) => c.vars.canStay ? `Hi ${first(c)}, good news: ${flat(w, c)} is free until ${c.vars.until}. I am preparing the extension at your current rate for your company's approval and will send it today.`
    : `Hi ${first(c)}, I checked right away. ${flat(w, c)} is booked from ${c.vars.freeUntil}, so you can stay there until then. ${c.vars.others?.length ? `For the whole week I can offer ${c.vars.others[0]}, with a desk and stable internet.` : "For the rest of the week I am looking for the best alternative."} Tell me which you prefer and I will send the offer for your company today.`,
  turnover: (w, c) => c.vars.tight ? `Hi ${first(c)}, I checked the cleaning plan. ${c.category === "late_checkout" ? "New guests arrive today, so I can offer you until 11:30, and you are welcome to leave your bags with us after that." : `The flat is being cleaned at ${c.vars.cleanAt || "midday"}. I will write the minute it is ready, and you can drop your bags from 11:00.`}`
    : `Hi ${first(c)}, yes, that works. I have moved the cleaning so nobody disturbs you.`,
  pets: (w, c) => c.vars.petsOk ? `Hi ${first(c)}, yes, your dog is welcome. I have added it to your booking.` : `Hi ${first(c)}, thank you for asking first. Dogs are not allowed in this house, the building does not permit it. I am asking my colleagues right now whether you can cancel free of charge, and will answer today.`,
  item: (w, c) => `Hi ${first(c)}, yes, I am arranging that for your arrival. I will confirm once it is in the flat.`,
  move: (w, c) => c.vars.heldName ? `Hi ${first(c)}, I do not want you to stay like this. I am holding ${c.vars.heldName} for you${c.vars.heldSame ? " in the same building" : ""}, ready today. Would you like to move? I will send the new check-in details the moment you say yes.` : `Hi ${first(c)}, I looked for another flat for you and none of ours is free. I am now getting approval for the alternative (a hotel tonight or the unused nights back) and will write within the hour.`,
  unfit: (w, c) => `Hi ${first(c)}, thank you for the photos. I am very sorry. Please do not feel you have to stay in that room. I am checking right now where you can sleep tonight and will write within 30 minutes.`,
  backup: (w, c) => `Hi ${first(c)}, a note before you arrive: we are changing the batteries of your door lock today. ${c.vars.hasBackup ? "If the keypad should not react, here is the backup way in" : "If the keypad should not react, call the night number and my colleague opens for you"}. You will not stand outside.`,
  promise: (w, c) => `Hi ${first(c)}, you are right and I am sorry: you were promised an answer and did not get one. I have your stay in front of me now and will send you our offer today, before this evening.`,
  wrong_info: (w, c) => `Hi ${first(c)}, a correction before you arrive: ${c.findingTitle || "something in the flat is not working"}. I am sorry for the wrong answer earlier. I am arranging an alternative for you and will confirm it today.`,
  noise: (w, c) => `Hi ${first(c)}, the neighbours complained about noise last night and the police were called. Please keep the terrace quiet after 22:00 tonight and no more guests than booked. I have to pass a statement to the building, so tell me your side.`,
  notice: (w, c) => { const m = c.mail || {}; return `Hi ${first(c)}, a notice from the building for your stay: "${m.subject || c.title}".${m.code ? ` The new door code is ${m.code}${m.date ? `, valid from ${m.date}` : ""}. The old one stops working then.` : ""}${m.from_ ? ` It is planned for ${m.date || "today"}, ${m.from_} to about ${m.to_}.` : ""} I will tell you at once if anything changes.`; },
  solved: (w, c) => `Hi ${first(c)}, glad to hear it. I am closing this now. If anything comes back, just answer here.`,
};
export const say = (key, w, c) => (SAY[key] || SAY.status)(w, c);
export const check = (key, w, c) => CHECKS[key](w, c);

const reply = (id, text, key, after) => ({ id, text, team: "system", kind: "reply", say: key, after });
const proof = (text, how = "guest") => ({ id: "proof", text, team: "gc", kind: "proof", how });

export const PLAYS = {
  broken: { topic: "repair", steps: [
    reply("first", "Tell the guest what happens next", "first"),
    { id: "job", text: "Repair job in the plan, with what was tried", team: "system", kind: "job", department: "maintenance" },
    { id: "tech", text: "Technician asked for the earliest visit", team: "pm", kind: "ask", role: "technician", after: ["job"] },
    { id: "approve", text: "Visit and cost approved", team: "pm", kind: "person", after: ["tech"], recommend: (w, c) => (c.flags.risk ? "Approve the earliest visit, also with weekend surcharge: a child or health is involved." : "Approve the next normal-rate visit.") },
    reply("time", "Guest told when the technician comes", "time", ["approve"]),
    proof("Guest confirms it works again") ] },
  building: { topic: "heating", steps: [
    reply("first", "First message to the guest within 5 minutes", "first"),
    { id: "who", text: "Everyone in the building who is affected", team: "system", kind: "check", check: "building" },
    { id: "mgmt", text: "Building management called, call logged", team: "gc", kind: "ask", role: "building" },
    { id: "lead", text: "No plan from the building: Property Management decides on heaters, money or a move", team: "pm", kind: "person", after: ["mgmt"], recommend: () => "Bring electric heaters today and offer compensation for the night. Warn guests arriving in this building." },
    reply("time", "Guest updated with what is certain", "time", ["lead"]),
    proof("Heating and hot water work again, confirmed") ] },
  cannot_enter: { topic: "access", steps: [
    { id: "backup", text: "Backup way in looked up", team: "system", kind: "check", check: "backup" },
    reply("first", "Guest told how to get in now", "first", ["backup"]),
    { id: "oncall", text: "Person with the spare key on the way", team: "pm", kind: "ask", role: "on_call", after: ["backup"] },
    { id: "job", text: "Lock repair in the plan, key return tracked", team: "system", kind: "job", department: "maintenance" },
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
    { id: "tech", text: "Pest control booked (two visits, 14 days apart)", team: "pm", kind: "ask", role: "technician" },
    { id: "job", text: "Flat blocked until the treatment is confirmed", team: "system", kind: "job", department: "maintenance", name: "Pest inspection and treatment, block flat" },
    { id: "owner", text: "Owner informed before anyone enters", team: "pm", kind: "ask", role: "owner" },
    proof("Treatment confirmed by pest control", "party") ] },
  not_clean: { topic: "cleaning", steps: [
    reply("first", "Apology and request for photos", "first"),
    { id: "partner", text: "Cleaning partner decides: quick clean, move, or neither", team: "clean", kind: "ask", role: "cleaning" },
    reply("time", "Guest told the time the flat is ready", "time", ["partner"]),
    { id: "job", text: "Extra cleaning in the plan with the missing items", team: "system", kind: "job", department: "housekeeping", name: "Extra cleaning and missing items", after: ["partner"] },
    proof("Guest confirms the flat is fine, with a photo from the cleaner", "guest") ] },
  wifi: { topic: "internet", steps: [
    reply("first", "Wifi name, password and the right router steps sent", "first"),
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
    proof("Guest told the minute the flat is ready", "guest_told") ] },
  item_request: { topic: "item", steps: [
    { id: "have", text: "Checked what the flat and the building have", team: "system", kind: "check", check: "item" },
    { id: "job", text: "Job in the plan: bring the item before arrival", team: "system", kind: "job", department: "housekeeping", name: "Bring requested item before arrival", after: ["have"] },
    reply("answer", "Guest answered in their language", "item", ["have"]),
    proof("Cleaner confirms the item is in the flat", "party") ] },
  parking: { topic: "parking", steps: [
    { id: "have", text: "Parking calendar and garage access checked", team: "system", kind: "check", check: "item" },
    reply("answer", "Guest told where to park and how to get in from outside", "item", ["have"]),
    proof("Guest confirms they are parked", "guest") ] },
  pets: { topic: "pets", steps: [
    { id: "rules", text: "House rules and listing checked", team: "system", kind: "check", check: "pets" },
    reply("answer", "Guest answered clearly before they travel", "pets", ["rules"]),
    { id: "approve", text: "Free cancellation decided, because the listing said 'on request'", team: "ge", kind: "person", after: ["answer"], recommend: () => "Allow free cancellation: the listing text caused the confusion." },
    proof("Guest confirms what they will do", "guest") ] },
  compensation: { topic: "compensation", steps: [
    { id: "history", text: "Stay, repairs and the earlier promise looked up", team: "system", kind: "check", check: "history" },
    reply("first", "Guest told today that they were right to chase", "promise", ["history"]),
    { id: "approve", text: "Amount decided within the limits", team: "ge", kind: "person", after: ["history"], recommend: (w, c) => `One night without heating in a ${c.vars.nights || 4}-night stay: offer one night back (${Math.round(100 / (c.vars.nights || 4))}%). A threat of a bad review does not change the amount.` },
    reply("offer", "Offer sent before the review deadline", "time", ["approve"]),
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
    reply("offer", "Guest offered one option, asked if they are happy to move", "move", ["approve"]),
    { id: "ops", text: "Cleanings of both flats corrected, new check-in details sent by hand", team: "ops", kind: "ask", role: "ops", after: ["approve"] },
    proof("Guest confirms the move. No answer is not a yes") ] },
  notice: { topic: "notice", steps: [
    { id: "who", text: "Everyone in the building who is affected", team: "system", kind: "check", check: "building" },
    { ...reply("tell", "Every affected guest told before it happens", "notice", ["who"]), all: true },
    proof("Every affected guest was told", "guest_told") ] },
  arrival: { topic: "arrival", steps: [ reply("answer", "Arrival question answered", "status"), proof("Guest is inside", "arrived") ] },
  wrong_info: { topic: "repair", steps: [
    reply("first", "Guest corrected before they find out", "wrong_info"),
    { id: "tech", text: "Repair chased: a date, not 'waiting for the part'", team: "pm", kind: "ask", role: "technician" },
    { id: "approve", text: "Alternative approved (laundry service or nearby laundrette paid)", team: "gc", kind: "person", recommend: () => "Pay a laundry service for the stay. Cheaper than the review." },
    proof("Guest has a working alternative", "guest") ] },
};
export const playFor = (category) => PLAYS[category] || null;
