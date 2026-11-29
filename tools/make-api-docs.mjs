// Writes docs/api.md: every route of the app with a request and the response it really gave.
// The app is started in this process on a free port with a temporary folder for plans and tagged spots,
// the real model clients (their answers come from the disk cache when they are there) and a stand-in for
// the one thing that would send something to a phone: WhatsApp replies. Nothing is written by hand except
// the explanations.
//   node --env-file=.env tools/make-api-docs.mjs
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.mjs";
import { createDecider } from "../core/decide.mjs";
import { createGenerator } from "../core/generate.mjs";
import { createWriter } from "../core/write.mjs";
import { createListener } from "../core/listen.mjs";
import { createSpeaker } from "../core/speak.mjs";

const env = process.env, root = mkdtempSync(join(tmpdir(), "settled-docs-")), sent = [];
const app = createApp({
  decide: createDecider({ apiKey: env.GEMINI_API_KEY }).decide, write: createWriter({ generate: createGenerator({ apiKey: env.GEMINI_API_KEY }).generate }),
  listen: createListener({ apiKey: env.GRADIUM_API_KEY }).listen, speak: createSpeaker({ apiKey: env.GRADIUM_API_KEY }).speak,
  whatsapp: { ready: true, send: async (to, text) => { sent.push({ to, text }); return { sent: true, id: "example-message" }; }, fetchMedia: async () => { throw new Error("no media in the examples"); } },
  webhookSecret: "example-webhook-secret", placesDir: join(root, "places"), outDir: join(root, "out"),
});
const server = createServer(app);
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${server.address().port}`;

// ---- calling and recording ----
// Long lists are cut to their first entries so an example stays readable; the cut is marked.
function shorten(value, depth = 0) {
  if (typeof value === "string") return value.length > 240 ? value.slice(0, 240) + "…" : value;
  if (Array.isArray(value)) { const keep = depth === 0 ? 3 : 2, head = value.slice(0, keep).map((v) => shorten(v, depth + 1)); return value.length > keep ? [...head, `… ${value.length - keep} more`] : head; }
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shorten(v, depth + 1)]));
  return value;
}
const sections = [];
async function call(title, text, method, path, { json = null, file = null, type = null, show = path, raw = false, stream = false } = {}) {
  const res = await fetch(base + path, { method, headers: json ? { "content-type": "application/json" } : type ? { "content-type": type } : {}, body: json ? JSON.stringify(json) : file });
  let out, data = null;
  if (stream) { const reader = res.body.getReader(); let got = ""; const until = Date.now() + 2500; while (got.split("\n\n").length < 3 && Date.now() < until) { const next = await Promise.race([reader.read(), new Promise((r) => setTimeout(() => r(null), 1200))]); if (!next || next.done) break; got += Buffer.from(next.value).toString("utf8"); } reader.cancel().catch(() => {}); out = got.split("\n\n").filter(Boolean).slice(0, 2).map((e) => (e.length > 600 ? e.slice(0, 600) + "…" : e)).join("\n\n") + "\n\n…"; }
  else if (raw) { const bytes = Buffer.from(await res.arrayBuffer()); out = `${res.headers.get("content-type")}, ${bytes.length} bytes`; }
  else { data = await res.json(); out = JSON.stringify(shorten(data), null, 2); }
  const request = json ? `\n\n${JSON.stringify(json)}` : file ? `\n\n(${type}, ${file.length} bytes)` : "";
  sections.push(`### ${title}\n\n${text}\n\n\`\`\`\n${method} ${show}${request}\n\`\`\`\n\nAnswer ${res.status}:\n\n\`\`\`${stream || raw ? "" : "json"}\n${out}\n\`\`\``);
  return data;
}
const head = (title, text) => sections.push(`## ${title}\n\n${text}`);
const sample = (name) => readFileSync(new URL(`../data/samples/${name}`, import.meta.url));

head("The board", "The board is the list of cases. Every case carries its steps, the facts from the data, the messages that are its evidence and its timeline. Decisions (`kind: person`) wait until a person approves them.");
const board = await call("The board at the snapshot", "Saturday 28 November 2026, 10:00. Every active chat is read, and the data is searched for problems nobody wrote about.", "GET", "/api/board");
const waiting = board.cases.find((c) => c.needsPerson.length);
await call("Approve a decision", "A person takes a prepared decision. What follows from it is done at once and the guest is told.", "POST", `/api/cases/${waiting.id}/approve`, { json: { step: waiting.needsPerson[0].step } });
await call("Start again", "Puts the live board back to the snapshot.", "POST", "/api/reset");

head("The day replayed", "The events of the data pack in time order. An event that starts with \"If\" only happens when its condition is true for what the system did; `judged` shows the condition, the list it was judged against and the answer. In the replay every decision is approved as recommended.");
await call("The whole replay", "`until` is optional (default: Sunday 02:00). Each step has the board as it was after that event.", "GET", "/api/replay?until=2026-11-28T10:30:00%2B01:00", { show: "/api/replay?until=2026-11-28T10:30:00+01:00" });
await call("The replay as a stream", "Server-sent events: `start` with the board at 10:00, then one `step` every `speed` milliseconds, then `end`.", "GET", "/api/events?speed=50&until=2026-11-28T10:30:00%2B01:00", { show: "/api/events?speed=50&until=2026-11-28T10:30:00+01:00", stream: true });

head("A guest writes, speaks or sends a WhatsApp", "All three enter the live board the same way a chat message does: one reading of the message against the guest's cases, then the cases change, then one answer. The guest is named by `case` (a case id or a situation like `S01`), by `reservation` or by `guest` (a name).");
await call("A typed message", "", "POST", "/api/guest/message", { json: { case: "S01", text: "Any news? It is getting colder." } });
const spoken = (await createSpeaker({ apiKey: env.GRADIUM_API_KEY }).speak("The door does not open.")).audio;
await call("A spoken message", "WAV or Ogg Opus in the body. The words are read by Gradium speech to text, then handled like a typed message.", "POST", "/api/guest/voice?case=S02", { file: spoken, type: "audio/wav" });
await call("WhatsApp, inbound", "The webhook of the Vonage Messages API. It must be signed by Vonage or carry the shared secret. The sender is found by the phone number of the booking. The answer goes back by WhatsApp.", "POST", "/webhooks/whatsapp?secret=example-webhook-secret", { json: { from: "447700900182", message_type: "text", text: "Any update? We would like to shower before going out." } });
await fetch(`${base}/api/reset`, { method: "POST" });

head("The on-site guide", "For the person standing in the flat. A case is addressed by its id or by its situation (`S01`).");
await call("The guide of a case", "The plan of the flat, its pins, the tasks, the next task and what to say now. `say` is in the guest's language when the guest is the one being guided.", "GET", "/api/cases/S01/guide");
await call("Where the person is", "From a tap (`x`, `y` in metres), a room (`room`), a pin (`pin`) or a sentence (`said`).", "POST", "/api/cases/S01/position", { json: { said: "I am standing in the hallway now" } });
await call("One look of the live camera", "A JPEG frame. The answer says which room it is, which landmarks are in view and whether the dot moved. Every look is appended to `out/see.jsonl`.", "POST", "/api/cases/S01/see?heading=90", { file: sample("plan.jpg"), type: "image/jpeg" });
await call("Tag a spot", "The frame becomes the reference photo of a named spot at the current position.", "POST", "/api/cases/S01/tag?name=Fuse%20box", { file: sample("plan.jpg"), type: "image/jpeg", show: "/api/cases/S01/tag?name=Fuse box" });
await call("A proof photo", "Checked before the task counts as done: usable, and showing the right thing.", "POST", "/api/cases/S01/guide/boiler/photo", { file: sample("plan.jpg"), type: "image/jpeg" });
await call("The instruction as speech", "Audio of `say`, spoken by Gradium. The page falls back to the browser's voice when this is not there.", "GET", "/api/cases/S01/speak", { raw: true });
await call("The position, live", "Server-sent events with the position and the instruction, for every page that has the case open.", "GET", "/api/cases/S01/position/events", { stream: true });
await call("The flat in 3D", "A page for a frame. The host page sends it pins and the live position with `postMessage`.", "GET", "/api/cases/S01/twin", { raw: true });

head("Plans of flats", "A flat without a plan is drawn from its room list and area. A scan or a plan photo replaces that drawing; pins are then placed by room name.");
const unitId = board.cases.find((c) => c.situation === "S09").unitId;
await call("The plan of a flat", "", "GET", `/api/units/${unitId}/plan`);
await call("A 3D scan", "OBJ or PLY from a scanner app. `rooms` names the rooms that were found, largest first.", "POST", `/api/units/${unitId}/scan?rooms=Living%20room,Bedroom,Kitchen,Hallway,Bathroom`, { file: sample("scan.obj"), type: "application/octet-stream", show: `/api/units/${unitId}/scan?rooms=Living room,Bedroom,Kitchen,Hallway,Bathroom` });
await call("Name a room", "", "POST", `/api/units/${unitId}/plan/room`, { json: { id: "room-4", name: "Bathroom" } });
await call("Back to the drawn plan", "", "DELETE", `/api/units/${unitId}/plan`);
sections.push("### A plan photo\n\n`POST /api/units/<unit>/plan?width=<metres>&rooms=<names>` takes a flat picture of a floor plan (JPEG, PNG or WebP). It is traced by the vector model and the rooms are found on the lines. It answers like the scan route, or 503 when the vector model is not set up.");

server.close();
mkdirSync(new URL("../docs/", import.meta.url), { recursive: true });
writeFileSync(new URL("../docs/api.md", import.meta.url), `# The API\n\nEvery route with a request and the answer the server really gave. Written by \`tools/make-api-docs.mjs\`; long lists are cut and marked with "… more".\n\nAll answers are JSON unless said otherwise. An error is \`{"error": "…"}\` with a fitting status.\n\n${sections.join("\n\n")}\n`);
rmSync(root, { recursive: true, force: true });
console.log(`docs/api.md: ${sections.filter((s) => s.startsWith("###")).length} routes`);
process.exit(0);
