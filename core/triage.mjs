// Reads a guest chat or an email with closed questions. The decision model answers every question with
// probabilities; a second request finds the exact message behind each answer. Nothing is written freely here.
import { lines, lineText } from "./world.mjs";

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
const LANGUAGES = { en: "English", de: "German", it: "Italian", fr: "French", es: "Spanish", other: "another language" };

export function questions() {
  const q = {
    main: { type: "choice", instructions: "What is the guest's main problem or request that is still open at the end of this conversation?", criteria: CATEGORIES },
    also: { type: "choice", instructions: "Is there a second, different problem or request in this conversation that is still open? If there is no second one, answer none.", criteria: CATEGORIES },
    urgency: { type: "choice", instructions: "How fast must the team act?", criteria: {
      urgent: "At once: someone is locked out, in danger, without heating in the cold, or a child or sick person is affected.",
      high: "Within two hours: the stay is badly affected today.", medium: "The same day: a request or a problem that can wait some hours.", low: "Within a day: a question about a later date." } },
    language: { type: "choice", instructions: "In which language does the guest write?", criteria: LANGUAGES },
  };
  for (const [key, text] of Object.entries(NOUL)) q[key] = { type: "noul", instructions: text };
  return q;
}

const top = (answer) => Object.entries(answer?.probabilities || {}).sort((a, b) => b[1] - a[1])[0] || [null, 0];

/**
 * Reads one conversation up to `upTo`.
 * Returns {main, also, urgency, language, flags:{risk…}, confidence, evidence:{main:{n,text,score}, risk:…}} or null when there is nothing to read.
 */
export async function readChat({ conversation, decide, upTo = Infinity, context = "", lineMin = 0.7 }) {
  const all = lines(conversation, upTo), lastGuest = [...all].reverse().find((l) => l.incoming);
  if (!lastGuest) return null;
  // only the recent part is read: what was settled weeks ago is not an open problem today
  const chat = all.filter((l) => l.at >= lastGuest.at - 72 * 3600e3);
  const text = `${context ? context + "\n\n" : ""}Conversation between a guest and Arbio, a company that rents furnished flats:\n\n${chat.map(lineText).join("\n")}`;
  const a = await decide([{ type: "text", text }], questions(), { pass: "triage" });
  const [main, mainP] = top(a.main), [also, alsoP] = top(a.also), [urgency] = top(a.urgency), [language] = top(a.language);
  const flags = Object.fromEntries(Object.keys(NOUL).map((k) => [k, (a[k]?.noul ?? 0) >= 0.6]));
  const out = { main: main || "none", also: also && also !== "none" && also !== main && alsoP >= 0.6 ? also : null, urgency: urgency || "medium", language: language || "en", flags, confidence: +mainP.toFixed(2), evidence: {} };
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

/** What a new message changes in a running case. */
export async function readUpdate({ conversation, decide, upTo, topic }) {
  const chat = lines(conversation, upTo), last = chat[chat.length - 1];
  if (!last?.incoming) return null;
  const text = `Conversation between a guest and Arbio. The open problem: ${topic}.\n\n${chat.slice(-12).map(lineText).join("\n")}`;
  const a = await decide([{ type: "text", text }], {
    fixed: { type: "noul", instructions: `In message [${last.n}], does the guest say that this problem is solved or works again?` },
    still: { type: "noul", instructions: `In message [${last.n}], does the guest say that this problem is still there or came back?` },
    worse: { type: "noul", instructions: `Does message [${last.n}] make the situation more serious (health, a child, leaving, a deadline, a threat)?` },
    wants_move: { type: "noul", instructions: `In message [${last.n}], does the guest ask to move to another flat or a hotel?` },
    wants_money: { type: "noul", instructions: `In message [${last.n}], does the guest ask for money back or for a cost to be paid?` },
    new_topic: { type: "choice", instructions: `Does message [${last.n}] raise a new, different problem or request than "${topic}"? If not, answer none.`, criteria: CATEGORIES },
  }, { pass: "update" });
  const yes = (k) => (a[k]?.noul ?? 0) >= 0.65, [topicNew, p] = top(a.new_topic);
  return { line: { n: last.n, at: last.at, text: last.text }, fixed: yes("fixed"), still: yes("still"), worse: yes("worse"), wantsMove: yes("wants_move"), wantsMoney: yes("wants_money"), newTopic: topicNew && topicNew !== "none" && p >= 0.6 ? topicNew : null };
}

/** Is the condition of an "If …" event true, given what the team did? One closed question. */
export async function conditionHolds({ condition, log, decide }) {
  const done = log.length ? log.map((x, i) => `${i + 1}. ${x.kind}${x.to ? " to " + x.to : ""}: ${x.text || ""}`).join("\n") : "Nothing was done.";
  const a = await decide([{ type: "text", text: `What the team did so far, in order:\n${done}` }], { holds: { type: "noul", instructions: `Given only this list, is this true: "${condition}"?` } }, { pass: "condition" });
  return (a.holds?.noul ?? 0) >= 0.5;
}
