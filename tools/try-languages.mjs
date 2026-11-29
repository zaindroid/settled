// A renter can come from anywhere. For each language, on the real models: is the language found, does the voice
// agent understand the intent, and does the instruction come back in that language with every number kept.
//   node --env-file=.env tools/try-languages.mjs
import { loadWorld } from "../core/world.mjs";
import { createDecider, pool } from "../core/decide.mjs";
import { createGenerator } from "../core/generate.mjs";
import { createWriter } from "../core/write.mjs";
import { openDay } from "../core/cases.mjs";
import { guideFor, placeAt, ask } from "../core/guide.mjs";
import { detectLanguage } from "../core/lang.mjs";

export const SAID = [
  ["pt", "far", "Ainda falta muito?"], ["pt", "lost", "Não encontro, estou perdido."],
  ["nl", "where", "Waar ben ik nu?"], ["nl", "there", "Oké, ik sta nu voor de ketel."],
  ["pl", "repeat", "Możesz powtórzyć?"], ["pl", "room", "Jestem teraz w kuchni."],
  ["tr", "far", "Daha ne kadar var?"], ["tr", "lost", "Bulamıyorum, kayboldum."],
  ["sv", "repeat", "Vad ska jag göra nu?"], ["cs", "there", "Jsem tam, vidím kotel."],
  ["ro", "where", "Unde sunt acum?"], ["hu", "far", "Messze van még?"],
  ["ru", "lost", "Я не могу найти, я заблудился."], ["uk", "room", "Я зараз у ванній."],
  ["ar", "far", "كم تبقى من المسافة؟"], ["he", "repeat", "אפשר לחזור על זה?"],
  ["zh", "there", "好的，我现在在锅炉前面。"], ["ja", "lost", "見つかりません、迷いました。"],
  ["ko", "where", "지금 제가 어디에 있나요?"], ["hi", "far", "अभी कितनी दूर है?"],
  ["vi", "room", "Tôi đang ở trong bếp."], ["id", "other", "Jam berapa check-out besok?"],
  ["el", "repeat", "Μπορείτε να το επαναλάβετε;"], ["es", "other", "¡Muchas gracias, buenas noches!"],
];
const SAY = "Walk 2 metres to the gallery, then on to the bathroom. On the boiler: press the reset button for 3 seconds. Wait 2 minutes.";

const { decide } = createDecider({ apiKey: process.env.GEMINI_API_KEY });
const write = createWriter({ generate: createGenerator({ apiKey: process.env.GEMINI_API_KEY }).generate });
const w = loadWorld("data/arbio"), cases = await openDay(w, decide), c = cases.find((x) => x.situation === "S01" && x.category === "broken");
const guide = guideFor(w, c), position = placeAt(guide, { room: "hallway" });
const got = await pool(SAID.map(([lang, want, text]) => async () => {
  const [found, a] = await Promise.all([detectLanguage(text, decide), ask({ guide, position, text, decide })]);
  return { lang, want, text, found, intent: a.intent };
}), 6);
const langs = [...new Set(SAID.map((s) => s[0]))];
const told = await pool(langs.map((lang) => async () => ({ lang, ...(await write({ text: SAY, language: lang, keep: [] })) })), 6);
let l = 0, i = 0;
for (const g of got) { l += g.found === g.lang; i += g.intent === g.want; console.log(`${g.found === g.lang ? "ok" : "NO"} ${g.lang}->${String(g.found).padEnd(4)} ${g.intent === g.want ? "ok" : "NO"} ${g.want.padEnd(6)}->${String(g.intent).padEnd(6)} ${g.text}`); }
console.log(`\nlanguage found ${l}/${got.length}, intent right ${i}/${got.length}\n`);
for (const t of told) console.log(`${t.ok ? "ok" : "NO"} ${t.lang}: ${t.text}${t.ok ? "" : `   (missing ${t.missing?.join(", ")})`}`);
console.log(`\ninstruction in the guest's language with every number kept: ${told.filter((t) => t.ok).length}/${told.length}`);
