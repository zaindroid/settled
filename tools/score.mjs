// The board at 10:00 against the answer key.
//   node --env-file=.env tools/score.mjs            with the real model
//   node tools/score.mjs --fake                     with the stand-in reader
// Prints per situation: right, wrong, missing, extra. Writes out/score.json.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadWorld } from "../core/world.mjs";
import { createDecider } from "../core/decide.mjs";
import { openDay, board } from "../core/cases.mjs";
import { score } from "../core/score.mjs";

const fake = process.argv.includes("--fake");
const decide = fake ? (await import("../test/fake.mjs")).fakeDecide : createDecider({ apiKey: process.env.GEMINI_API_KEY }).decide;
const w = loadWorld("data/arbio"), cases = await openDay(w, decide), result = score(board(w, cases).cases, JSON.parse(readFileSync("data/answers.json", "utf8")));
const cell = (list) => String(list.length).padStart(5);
console.log(`\n${"".padEnd(5)}${"situation".padEnd(42)}right wrong  miss extra`);
for (const r of result.rows) {
  console.log(`${r.situation.padEnd(5)}${r.title.slice(0, 40).padEnd(42)}${cell(r.right)} ${cell(r.wrong)} ${cell(r.missing)} ${cell(r.extra)}`);
  for (const k of ["wrong", "missing", "extra"]) for (const line of r[k]) console.log(`       ${k}: ${line}`);
}
const t = result.totals;
console.log(`\n${t.situationsRight} of ${t.situations} situations fully right. Cases: ${t.right} right, ${t.wrong} wrong, ${t.missing} missing, ${t.extra} extra.${fake ? " (stand-in reader)" : ""}`);
mkdirSync("out", { recursive: true });
writeFileSync("out/score.json", JSON.stringify({ at: new Date().toISOString(), reader: fake ? "stand-in" : "gemini-decision-1", ...result }, null, 2));
