// Command line.
//   node --env-file=.env settled.mjs board  [data/arbio]                 the board at the snapshot
//   node --env-file=.env settled.mjs replay [data/arbio] [--until 2026-11-28T18:00] [--manual]
//   add --fake to run with the stand-in reader (no key, no network)
import { mkdirSync, writeFileSync } from "node:fs";
import { loadWorld, hhmm, day, at } from "./core/world.mjs";
import { createDecider } from "./core/decide.mjs";
import { openDay, replay, board } from "./core/cases.mjs";
import { createGenerator } from "./core/generate.mjs";
import { createWriter } from "./core/write.mjs";

const args = process.argv.slice(2), has = (f) => args.includes(f), opt = (f) => (args.includes(f) ? args[args.indexOf(f) + 1] : null);
const command = args[0] || "board", dir = args[1] && !args[1].startsWith("--") ? args[1] : "data/arbio";
const { decide, stats } = has("--fake") ? { decide: (await import("./test/fake.mjs")).fakeDecide, stats: { requests: 0, cached: 0 } } : createDecider({ apiKey: process.env.GEMINI_API_KEY });
const w = loadWorld(dir), autopilot = !has("--manual");
const write = has("--fake") || has("--english") ? null : createWriter({ generate: createGenerator({ apiKey: process.env.GEMINI_API_KEY }).generate });
const mark = { done: "x", waiting: "…", open: " " };
const print = (b) => {
  console.log(`\n${b.clock}   ${b.counts.open} open, ${b.counts.done} done, ${b.counts.proactive} found in the data before anyone wrote, ${b.counts.needsPerson} decisions waiting for a person`);
  for (const c of b.cases) {
    console.log(`\n${c.id} ${c.situation || "   "} [${c.urgency}] ${c.title}${c.proactive ? "   (found in the data)" : ""}\n    ${c.unit}${c.guest ? ", " + c.guest : ""}. ${c.verdict}${c.conflict ? "  CONFLICT: " + c.conflict.but.slice(0, 80) : ""}${c.links.length ? "  linked: " + c.links.map((l) => l.id).join(", ") : ""}`);
    for (const s of c.steps) console.log(`    [${mark[s.state]}] ${s.text} (${s.team})${has("--notes") && s.note ? "\n          " + s.note.slice(0, 200) : ""}`);
  }
};
const cases = await openDay(w, decide, { autopilot: command === "replay" && autopilot, write });
if (command === "board") print(board(w, cases));
else {
  const until = opt("--until") ? at(opt("--until") + (opt("--until").length <= 16 ? ":00+01:00" : "")) : Infinity;
  print(board(w, cases));
  const steps = await replay(w, cases, decide, { until, autopilot, write, onStep: (s) => console.log(`\n--- ${day(at(s.at)).slice(5)} ${hhmm(at(s.at))} ${s.situation} ${s.kind} · ${s.by}${s.fired ? "" : "   (did not happen)"}\n    ${String(s.text).slice(0, 170)}\n    board: ${s.board.counts.open} open, ${s.board.counts.done} done, ${s.board.counts.needsPerson} waiting for a person`) });
  print(board(w, cases));
  mkdirSync("out", { recursive: true }); writeFileSync("out/replay.json", JSON.stringify(steps.map(({ board: b, ...rest }) => ({ ...rest, counts: b.counts })), null, 2));
}
console.log(`\n${stats.requests} model requests, ${stats.cached} from cache.`);
