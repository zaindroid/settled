// Reads a guest chat or an email with closed questions. The decision model answers every question with
// probabilities; a second request finds the exact message behind each answer. Nothing is written freely here.
import { lines, lineText, day, hhmm } from "./world.mjs";

export const CATEGORIES = {
  cannot_enter: "The guest cannot get into the flat or building, or a door, lock, key or code fails.",
  broken: "Something in this flat is broken or not working: heating, hot water, boiler, an appliance, a smoke detector.",
  building: "A problem of the whole building: central heating, water, power, lift or house door, also for neighbours.",
  wifi: "The internet or wifi does not work.",
  not_clean: "The flat is dirty or was not prepared: rubbish, unmade beds, missing towels.",
  health: "Mould, damp or anything in the flat that harms someone's health.",
  pest: "Bed bugs, insects, mice or other pests.",
  noise: "A noise complaint, a party, neighbours or the police.",
  extend_stay: "The guest wants to stay longer.",
  late_checkout: "The guest asks to check out later than normal.",
  early_checkin: "The guest asks to come in earlier than normal or to leave bags before check-in.",
  parking: "The guest asks about parking or a garage.",
  item_request: "The guest asks for an item: baby cot, high chair, towels and similar.",
  pets: "The guest asks whether a pet is allowed.",
  compensation: "The guest asks for money back, a refund or compensation, or reminds of a promise about it.",
  arrival: "The guest tells or asks about arrival time or how check-in works, with no problem.",
  none: "None of these, or nothing is asked.",
};
const NOUL = {
  risk: "A child, a baby, an illness, cold or any danger to health or safety is mentioned.",
  waiting: "The guest is still waiting for an answer or for something to happen.",
  promise: "Someone from the team promised something that has not happened yet.",
  solved: "The guest says the problem is solved or that everything is fine now.",
  wants_move: "The guest asks to move to another flat or to a hotel.",
  wants_money: "The guest asks for money back or for someone to pay for something.",
  leaving: "The guest says they will leave or not stay another night.",
  angry: "The guest is clearly upset or threatens a bad review or a complaint.",
};
const LANGUAGES = { en: "English", de: "German", it: "Italian", fr: "French", es: "Spanish", pl: "Polish", other: "another language" };

// Kinds that are two names for one problem: only the stronger one becomes a case.
const SAME = [["broken", "building", "wifi"], ["health", "pest", "not_clean"], ["extend_stay", "late_checkout"], ["early_checkin", "arrival"]];
/** Something wrong in the flat, as opposed to a request. */
export const PROBLEMS = ["cannot_enter", "broken", "building", "wifi", "not_clean", "health", "pest", "noise"];
export const sameProblem = (a, b) => a === b || SAME.some((g) => g.includes(a) && g.includes(b));
const ORDER = ["urgent", "high", "medium", "low"];

/**
 * How fast, from what the model read and from the dates. A request is never "at once", and a question about
 * a stay that starts in more than two days can wait a day.
 */
export function urgencyFor(category, read, { hoursToArrival = 0 } = {}) {
  let u = ORDER.includes(read) ? read : "medium";
  if (!PROBLEMS.includes(category)) {
    if (u === "urgent") u = "high";
    if (hoursToArrival > 48) u = "low";
    else if (hoursToArrival <= 0 && u === "low") u = "medium";
  }
  return u;
}

export function questions() {
  const q = {
    main: { type: "choice", instructions: "What is the guest's main problem or request that is still open at the end of this conversation?", criteria: CATEGORIES },
    urgency: { type: "choice", instructions: "How fast must the team act?", criteria: {
      urgent: "At once: someone is locked out, in danger, without heating in the cold, or a child or sick person is affected.",
      high: "Within two hours: the stay is badly affected today.", medium: "The same day: a request or a problem that can wait some hours.", low: "Within a day: a question about a later date." } },
    language: { type: "choice", instructions: "In which language does the guest write?", criteria: LANGUAGES },
  };
  for (const [key, text] of Object.entries(NOUL)) q[key] = { type: "noul", instructions: text };
  // one yes or no per kind, so a chat with two open things gives two cases
  for (const [key, text] of Object.entries(CATEGORIES)) if (key !== "none") q[`open_${key}`] = { type: "noul", instructions: `At the end of this conversation, is the following still open for this guest, meaning the guest raised it and it is neither solved nor fully answered? ${text}` };
  return q;
}

const top = (answer) => Object.entries(answer?.probabilities || {}).sort((a, b) => b[1] - a[1])[0] || [null, 0];

/**
 * Reads one conversation up to `upTo`.
 * Returns {main, also, urgency, language, flags:{risk…}, open:{kind: probability}, confidence, evidence:{main:{n,text,score}, risk:…}} or null when there is nothing to read.
 * `inFlat` false (the guest has left or not arrived): a second case is only opened for a request, not for something in the flat.
 */
export async function readChat({ conversation, decide, upTo = Infinity, context = "", lineMin = 0.7, alsoMin = 0.65, windowHours = 72, inFlat = true }) {
  const all = lines(conversation, upTo), lastGuest = [...all].reverse().find((l) => l.incoming);
  if (!lastGuest) return null;
  // only the recent part is read: what was settled weeks ago is not an open problem today
  const chat = all.filter((l) => l.at >= lastGuest.at - windowHours * 3600e3);
  const text = `${context ? context + "\n\n" : ""}Conversation between a guest and Arbio, a company that rents furnished flats:\n\n${chat.map(lineText).join("\n")}`;
  const a = await decide([{ type: "text", text }], questions(), { pass: "triage" });
  const [main, mainP] = top(a.main), [urgency] = top(a.urgency), [language] = top(a.language);
  const flags = Object.fromEntries(Object.keys(NOUL).map((k) => [k, (a[k]?.noul ?? 0) >= 0.6]));
  const open = Object.fromEntries(Object.keys(CATEGORIES).filter((k) => k !== "none").map((k) => [k, +(a[`open_${k}`]?.noul ?? 0).toFixed(2)]));
  const mainKind = main || "none";
  const also = Object.entries(open).filter(([k, p]) => p >= alsoMin && mainKind !== "none" && !sameProblem(k, mainKind) && k !== "compensation" && k !== "arrival" && (inFlat || !PROBLEMS.includes(k))).sort((x, y) => y[1] - x[1])[0]?.[0] || null;
  const out = { main: mainKind, also, urgency: urgency || "medium", language: language || "en", flags, open, confidence: +mainP.toFixed(2), evidence: {} };
  // which message says it? Asked for the main problem, the second one and the risk, over the guest's messages only.
  const wanted = [["main", CATEGORIES[out.main]], ...(out.also ? [["also", CATEGORIES[out.also]]] : []), ...(flags.risk ? [["risk", NOUL.risk]] : []), ...(flags.promise ? [["promise", NOUL.promise]] : [])].filter(([k]) => k !== "main" || out.main !== "none");
  const candidates = chat.filter((l) => l.incoming || wanted.some(([k]) => k === "promise")).slice(-16);
  if (wanted.length && candidates.length) {
    const qs = {}, keys = [];
    for (const [k, meaning] of wanted) for (const l of candidates) { if (k === "promise" ? l.incoming : !l.incoming) continue; keys.push([k, l]); qs[`e${keys.length - 1}`] = { type: "noul", instructions: `Does message [${l.n}] itself say this? ${meaning}` }; }
    if (keys.length) {
      const e = await decide([{ type: "text", text }], qs, { pass: "line" });
      keys.forEach(([k, l], i) => { const score = e[`e${i}`]?.noul ?? 0; if (score >= lineMin && (!out.evidence[k] || score > out.evidence[k].score)) out.evidence[k] = { n: l.n, at: l.at, who: l.who, text: l.text, score: +score.toFixed(2) }; });
    }
  }
  return out;
}

/**
 * What the guest's newest message changes. One request for the whole message: which of the guest's cases it is
 * about, whether it says fixed or still broken, and whether it brings something new.
 * `topics` is [{id, title}], the cases this guest already has.
 */
export async function readMessage({ conversation, decide, upTo, topics = [] }) {
  const chat = lines(conversation, upTo), last = chat[chat.length - 1];
  if (!last?.incoming) return null;
  const list = topics.map((t, i) => `${i + 1}. ${t.title}`).join("\n");
  const text = `Conversation between a guest and Arbio, a company that rents furnished flats.${topics.length ? `\nWhat the team already works on for this guest:\n${list}` : ""}\n\n${chat.slice(-12).map(lineText).join("\n")}`;
  const m = `message [${last.n}]`, qs = {
    worse: { type: "noul", instructions: `Does ${m} make the situation more serious for the guest's health or safety: someone is ill, a child suffers, the guest is locked out, or the guest says they will leave?` },
    wants_move: { type: "noul", instructions: `In ${m}, does the guest ask to move to another flat or a hotel?` },
    wants_money: { type: "noul", instructions: `In ${m}, does the guest ask for money back or for a cost to be paid?` },
    locked_out: { type: "noul", instructions: `In ${m}, does the guest say that right now they cannot get into the flat or the building?` },
    inside: { type: "noul", instructions: `Does ${m} show that the guest is inside the flat now?` },
    new_topic: { type: "choice", instructions: `Does ${m} raise a problem or request that is ${topics.length ? "not in the list of what the team already works on" : "new"}? If it does not, answer none.`, criteria: CATEGORIES },
    language: { type: "choice", instructions: "In which language does the guest write?", criteria: LANGUAGES },
  };
  topics.forEach((t, i) => {
    qs[`about_${i}`] = { type: "noul", instructions: `Is ${m} about number ${i + 1} of the list: "${t.title}"?` };
    qs[`fixed_${i}`] = { type: "noul", instructions: `In ${m}, does the guest say that number ${i + 1} of the list ("${t.title}") is solved or works again?` };
    qs[`still_${i}`] = { type: "noul", instructions: `In ${m}, does the guest say that number ${i + 1} of the list ("${t.title}") is still there or came back?` };
  });
  const a = await decide([{ type: "text", text }], qs, { pass: "update" });
  const p = (k) => a[k]?.noul ?? 0, yes = (k) => p(k) >= 0.65, [topicNew, pNew] = top(a.new_topic), [language] = top(a.language);
  return { line: { n: last.n, at: last.at, text: last.text }, worse: yes("worse"), wantsMove: yes("wants_move"), wantsMoney: yes("wants_money"), lockedOut: yes("locked_out"), inside: yes("inside"), language: language || "en",
    newTopic: topicNew && topicNew !== "none" && pNew >= 0.6 ? topicNew : null,
    cases: topics.map((t, i) => ({ id: t.id, about: +p(`about_${i}`).toFixed(2), fixed: yes(`fixed_${i}`), still: yes(`still_${i}`) })) };
}

/**
 * Is the condition of an "If …" event true? One closed question, judged against what happened in this
 * situation so far and what the team did, both as plain lists, and the time now.
 */
export async function conditionHolds({ condition, log, happened = [], background = "", now = null, decide }) {
  const stamp = (t) => `${day(t).slice(5)} ${hhmm(t)}`;
  const done = log.length ? log.map((x, i) => `${i + 1}. ${stamp(x.at)} ${x.kind}${x.to ? " to " + x.to : ""}: ${x.text || ""}`).join("\n") : "Nothing was done.";
  const seen = happened.length ? `What happened since, in order:\n${happened.map((x) => `- ${stamp(x.at)} ${x.by}: ${x.text}`).join("\n")}\n\n` : "";
  const text = `${background ? `Background, Saturday 28 November 10:00: ${background}\n\n` : ""}${seen}What the team did so far, in order:\n${done}${now ? `\n\nIt is now ${stamp(now)}.` : ""}`;
  const a = await decide([{ type: "text", text }], { holds: { type: "noul", instructions: `Judge from the lists whether this condition is met by now: "${condition}". Something the team did earlier counts. Where the lists do not say it directly, answer what most likely follows from what the team did.` } }, { pass: "condition" });
  return (a.holds?.noul ?? 0) >= 0.5;
}
