// A stand-in for the decision model: keyword rules, same answer shape, no network. For tests and for
// working on the app without a key. It is deliberately simple; real reading is done by the model.
const WORDS = {
  cannot_enter: /door (of the apartment )?does not open|keypad|locked out|code (for .* )?does not work|standing (outside|in the staircase)|which code/i,
  health: /mould|mold|asthma|inhaler/i,
  pest: /bites|bugs|bed ?bug/i,
  building: /notice in the staircase|central heating|whole building/i,
  broken: /boiler|F\.28|heating|radiator|shower is (ice )?cold|hot water|washing machine|rauchmelder|smoke detector|piept|defekt|getting colder|heater/i,
  wifi: /internet|wifi|fritz|router/i,
  not_clean: /trash bag|not made|towels|dirty/i,
  noise: /noise|police|loud music|lärm|polizei/i,
  compensation: /compensation|refund|money back|% of my stay|get something back|pay for it/i,
  extend_stay: /stay one more|stay longer|extend|one more week/i,
  late_checkout: /bis 13 uhr|late check-?out|bleiben/i,
  early_checkin: /um 9|come in at|early check|leave (our|my) (bags|luggage)|früher/i,
  parking: /parcheggio|parking|garage/i,
  item_request: /lettino|travel cot|seggiolone|high chair/i,
  pets: /hund|dog|pets on request/i,
  arrival: /arrive late|flight|self check-in|arriveremo|how do we get the keys/i,
};
const ORDER = ["cannot_enter", "health", "pest", "building", "compensation", ...Object.keys(WORDS).filter((k) => !["cannot_enter", "health", "pest", "building", "compensation"].includes(k))];
const NOUL = {
  risk: /child|son|daughter|baby|bambina|kids|asthma|runny nose|years? old|tochter|15 degrees|very cold/i, waiting: /any news|\?|no answer|hello\?\?/i, promise: /told me someone would|will update you|organising a technician/i,
  solved: /it is back|works again|all good|thank you, it works|we are inside/i, wants_move: /move to another|book us a hotel|another apartment/i, wants_money: /money back|refund|pay for it|get something back|% of my stay/i,
  leaving: /will not stay|not sleep there|leaving the keys/i, angry: /!!|review|not ok|\?\?/i,
};
const guestText = (text) => text.split("\n").filter((l) => /\] \S+ \S+ Guest:/.test(l)).join("\n");
const lineN = (text, n) => text.split("\n").find((l) => l.startsWith(`[${n}] `)) || "";
const choice = (pick, keys, p = 0.9) => ({ type: "choice", choice: pick, probabilities: Object.fromEntries(keys.map((k) => [k, k === pick ? p : (1 - p) / (keys.length - 1)])), confidence: p });
const noul = (yes) => ({ type: "noul", noul: yes ? 0.92 : 0.05, confidence: 0.9 });

export async function fakeDecide(input, questions) {
  const text = input.map((b) => b.text || "").join("\n"), guest = guestText(text) || text, out = {};
  const hits = ORDER.filter((k) => WORDS[k].test(guest));
  for (const [key, q] of Object.entries(questions)) {
    const ins = q.instructions || "", n = ins.match(/message \[(\d+)\]/)?.[1], line = n ? lineN(text, n) : "";
    const i = key.match(/^(about|fixed|still)_(\d+)$/), title = i ? (ins.match(/"([^"]+)"/)?.[1] || "") : "", inLine = ORDER.filter((k) => WORDS[k].test(line)), about = i ? (inLine.some((k) => WORDS[k].test(title)) || (!inLine.length && i[2] === "0")) : false;
    if (key === "main") out[key] = choice(hits[0] || "none", Object.keys(q.criteria));
    else if (key.startsWith("open_")) out[key] = noul(hits[1] === key.slice(5));
    else if (i) out[key] = noul(i[1] === "about" ? about : i[1] === "fixed" ? about && NOUL.solved.test(line) : (about || i[2] === "0") && /still|again|not ok|came back|immer noch/i.test(line));
    else if (key === "locked_out") out[key] = noul(/does not open|standing (outside|in the staircase)|code (for .* )?does not work/i.test(line));
    else if (key === "inside") out[key] = noul(/in here|in the apartment|we are inside/i.test(line));
    else if (key === "urgency") out[key] = choice(/standing|child|son|daughter|asthma|15 degrees|bites|baby/i.test(guest) && hits.some((h) => ["cannot_enter", "broken", "health", "pest", "building"].includes(h)) ? "urgent" : hits.some((h) => ["broken", "wifi", "not_clean", "building"].includes(h)) ? "high" : /2 dicembre|3 december|dec 3/i.test(guest) ? "low" : "medium", Object.keys(q.criteria));
    else if (key === "language") out[key] = choice(/\b(buongiorno|grazie|sarebbe)\b/i.test(guest) ? "it" : /\b(können|guten|wir|möchte|falls)\b/i.test(guest) ? "de" : "en", Object.keys(q.criteria));
    else if (key === "new_topic") { const now = ORDER.filter((k) => WORDS[k].test(line)), topic = (text.match(/already works on for this guest:\n([\s\S]*?)\n\n/)?.[1] || "").toLowerCase(); const fresh = now.find((k) => !WORDS[k].test(topic) && !["compensation", "arrival"].includes(k)); out[key] = choice(fresh && /washing machine|trash|towels|cold in here|parking money|remote/i.test(line) ? fresh : "none", Object.keys(q.criteria)); }
    else if (key === "fixed") out[key] = noul(NOUL.solved.test(line));
    else if (key === "still") out[key] = noul(/still|again|not ok|came back|immer noch/i.test(line));
    else if (key === "worse") out[key] = noul(/runny nose|inhaler|will not stay|battery|review tonight|not stay another night|police/i.test(line));
    else if (key === "wants_move" && n) out[key] = noul(NOUL.wants_move.test(line));
    else if (key === "wants_money" && n) out[key] = noul(NOUL.wants_money.test(line));
    else if (key === "holds") out[key] = noul(holds(ins.match(/met by now: "(.+?)"\. /)?.[1] || "", text));
    else if (/^e\d+$/.test(key)) { const meaning = ins.split("? ").slice(1).join("? "), cat = ORDER.find((k) => meaning.startsWith(CATEGORY_TEXT[k] || "\0")); out[key] = noul(cat ? WORDS[cat].test(line) : NOUL.risk.test(line) || NOUL.promise.test(line)); }
    else if (key === "want") { const said = (text.match(/They say: "(.*)"/s)?.[1] || "").toLowerCase(); out[key] = choice(/where am i/.test(said) ? "where" : /how far|how long/.test(said) ? "far" : /again|repeat|what now|next/.test(said) ? "repeat" : /i am there|i'm there|found it|i see it/.test(said) ? "there" : /lost|cannot find|can't find|don't see/.test(said) ? "lost" : /\b(in|at) the \w+/.test(said) ? "room" : "other", Object.keys(q.criteria)); }
    else if (key === "room") { const said = (text.match(/says: "(.*)"/s)?.[1] || "").toLowerCase(); const hit = Object.entries(q.criteria).find(([k, d]) => k !== "unclear" && d.toLowerCase().replace(/^they are in or at: |\.$/g, "").split(/\s+/).some((word) => word.length > 3 && !["room", "with"].includes(word) && new RegExp(`\\b${word}\\b`).test(said))); out[key] = choice(hit ? hit[0] : "unclear", Object.keys(q.criteria)); }
    else if (key === "shows") out[key] = noul(true);
    else if (["dark", "blurred", "glare"].includes(key)) out[key] = noul(false);
    else if (NOUL[key]) out[key] = noul(NOUL[key].test(key === "promise" ? text : guest));
    else out[key] = q.type === "choice" ? choice(Object.keys(q.criteria)[0], Object.keys(q.criteria), 0.4) : noul(false);
  }
  return out;
}
import { CATEGORIES as CATEGORY_TEXT } from "../core/triage.mjs";

// "If someone calls X", "If nobody told them", …: true or not, from the list of what was done
function holds(condition, log) {
  const c = condition.toLowerCase(), did = (re) => re.test(log);
  if (/nobody|nothing/.test(c)) return /nothing was done\./i.test(log) || !did(/message to/i);
  if (/calls haustechnik|technician came/.test(c)) return did(/Haustechnik Kowalczyk/i);
  if (/writes to the owner|owner (hears|was asked)/.test(c)) return did(/email to|owner/i);
  if (/building management/.test(c)) return did(/building management/i);
  if (/goes to the flat|cleaner is in the flat/.test(c)) return did(/call to (Sophie|CleanCrew|Sauber)|job to/i);
  if (/key box|got in/.test(c)) return did(/key box/i);
  if (/technician came/.test(c)) return did(/is booked and comes/i);
  if (/pest control/.test(c)) return did(/Schädlingsfrei/i);
  if (/still in the flat/.test(c)) return !did(/hold to/i);
  if (/offered less|another apartment|came with the dog/.test(c)) return did(/message to/i);
  return false;
}
