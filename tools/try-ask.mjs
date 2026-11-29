// The voice agent's understanding on the real model: phrasings in English, German and Italian against the intent
// they should land on. Writes out/ask.json.   node --env-file=.env tools/try-ask.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import { loadWorld } from "../core/world.mjs";
import { createDecider, pool } from "../core/decide.mjs";
import { openDay } from "../core/cases.mjs";
import { guideFor, placeAt, ask } from "../core/guide.mjs";

export const PHRASES = [
  ["where", "Where am I right now?"], ["where", "Wo bin ich gerade?"], ["where", "Dove mi trovo adesso?"],
  ["far", "How far is it still?"], ["far", "Wie weit ist es noch?"], ["far", "Quanto manca ancora?"],
  ["repeat", "Sorry, can you say that again?"], ["repeat", "Was soll ich jetzt machen?"], ["repeat", "Puoi ripetere, per favore?"],
  ["there", "Ok, I'm standing in front of the boiler now."], ["there", "Ich bin da, ich sehe den Boiler."], ["there", "Ci sono, vedo la caldaia."],
  ["lost", "I'm lost, I can't find it anywhere."], ["lost", "Ich finde das nicht, ich sehe nichts."], ["lost", "Non lo trovo, mi sono perso."],
  ["room", "I'm in the kitchen now."], ["room", "Ich stehe jetzt im Schlafzimmer."], ["room", "Sono in bagno adesso."],
  ["other", "What time is check-out tomorrow?"], ["other", "Wie ist das WLAN-Passwort?"], ["other", "Grazie mille, buona serata!"],
];

if (process.argv[1]?.endsWith("try-ask.mjs")) {
  const { decide } = createDecider({ apiKey: process.env.GEMINI_API_KEY });
  const w = loadWorld("data/arbio"), cases = await openDay(w, decide), c = cases.find((x) => x.situation === "S01" && x.category === "broken");
  const guide = guideFor(w, c), position = placeAt(guide, { room: "hallway" });
  const got = await pool(PHRASES.map(([want, text]) => async () => ({ want, text, ...(await ask({ guide, position, text, decide })) })), 6);
  let right = 0;
  for (const g of got) { const ok = g.intent === g.want; right += ok; console.log(`${ok ? "ok " : "NO "} ${g.want.padEnd(7)} -> ${String(g.intent).padEnd(7)} ${g.text}${ok ? "" : `   | says: ${String(g.say).slice(0, 70)}`}`); }
  console.log(`\n${right} of ${got.length} landed on the right intent.`);
  mkdirSync("out", { recursive: true }); writeFileSync("out/ask.json", JSON.stringify(got.map(({ want, text, intent, say }) => ({ want, text, intent, say })), null, 2));
}
