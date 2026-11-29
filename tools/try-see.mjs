// Tries the live camera reading on photos from disk and logs every look to out/see.jsonl.
//   node --env-file=.env tools/try-see.mjs S01 bathroom=photos/bath.jpg bedroom=photos/bed.jpg …
// The word before "=" is the room the photo was taken in (a room id of the flat's plan, or "unclear").
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { loadWorld } from "../core/world.mjs";
import { createDecider } from "../core/decide.mjs";
import { openDay } from "../core/cases.mjs";
import { guideFor } from "../core/guide.mjs";
import { see } from "../core/see.mjs";

const [situation = "S01", ...photos] = process.argv.slice(2);
const { decide } = createDecider({ apiKey: process.env.GEMINI_API_KEY, cacheDir: process.env.SEE_CACHE === "0" ? null : ".cache/decisions" });
const w = loadWorld("data/arbio"), cases = await openDay(w, decide), c = cases.filter((x) => x.situation === situation).sort((a, b) => (b.category === "broken") - (a.category === "broken"))[0];
const guide = guideFor(w, c);
console.log(`${c.id} ${c.title} · ${guide.unit} · rooms: ${guide.outline.rooms.map((r) => r.id).join(", ")} · pins: ${guide.pins.map((p) => p.name).join(", ")}`);
mkdirSync("out", { recursive: true });
let right = 0, n = 0; const times = [];
for (const item of photos) {
  const [expected, file] = item.split("="), buf = readFileSync(file), t0 = Date.now();
  const look = await see({ buf, mime: "image/jpeg", guide, decide }), ms = Date.now() - t0;
  const got = look.position?.room || "unclear", ok = got === expected; n++; right += ok ? 1 : 0; times.push(ms);
  appendFileSync("out/see.jsonl", JSON.stringify({ at: new Date().toISOString(), source: "photo test", file: file.split(/[\/]/).pop(), expected, bytes: buf.length, ms, rooms: look.rooms, room: look.room, placed: got, sure: look.sure, visible: look.visible, match: look.match, refs: 0, moved: !!look.position, reason: look.position?.reason || null, right: ok }) + "\n");
  console.log(`${ok ? "ok " : "NO "} ${expected.padEnd(26)} -> ${got.padEnd(26)} ${String(look.sure).padEnd(5)} ${String(ms).padStart(5)} ms  sees: ${look.visible.map((v) => `${v.name} ${v.score}`).join(", ") || "-"}  [${file.split(/[\/]/).pop()}]`);
}
times.sort((a, b) => a - b);
console.log(`\nroom right in ${right} of ${n} looks, median ${times[Math.floor(times.length / 2)] || 0} ms`);
