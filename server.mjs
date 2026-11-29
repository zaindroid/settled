// The app's server: the board, the day replayed step by step, and a person's decisions. No packages.
//   node --env-file=.env server.mjs            http://localhost:8788
//   GET  /api/board                 the board at the snapshot (decisions wait for a person)
//   GET  /api/replay?until=ISO      every event of the day with the board after it (decisions approved as recommended)
//   POST /api/cases/<id>/approve    {step}  a person approves a prepared decision on the live board
//   POST /api/reset                 start the live board again from the snapshot
//   GET  /api/cases/<id>/guide                  the flat's plan, pins, the on-site tasks and what to say now
//   POST /api/cases/<id>/position               {x,y,heading_deg} | {room} | {pin} | {said:"we are in the bathroom"}
//   GET  /api/cases/<id>/position/events        the position and the spoken direction, live
//   POST /api/cases/<id>/guide/<task>/photo     a proof photo; it is checked before the task counts as done
//   POST /api/cases/<id>/see?heading=           one frame of the live camera: where is the phone on the plan?
//   POST /api/cases/<id>/tag?name=&note=        tag the spot you are at with a name and a reference frame
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorld, at, act } from "./core/world.mjs";
import { createDecider } from "./core/decide.mjs";
import { openDay, replay, board, work, approveStep, localise } from "./core/cases.mjs";
import { createGenerator } from "./core/generate.mjs";
import { createWriter } from "./core/write.mjs";
import { guideFor, direction, placeAt, roomSaid, checkPhoto } from "./core/guide.mjs";
import { createPositions } from "./core/position.mjs";
import { see, createLandmarks, createSteadier } from "./core/see.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ttf": "font/ttf" };
const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'self'" };

export function createApp({ decide, write = null, dataDir = join(ROOT, "data", "arbio"), publicDir = join(ROOT, "public"), placesDir = join(ROOT, "data", "places") }) {
  let live = null, replays = new Map(), guideState = {};
  const positions = createPositions(), landmarks = createLandmarks(placesDir), steady = createSteadier();
  const raw = (req, limit) => new Promise((done, fail) => { const chunks = []; let size = 0; req.on("data", (c) => { size += c.length; if (size > limit) { fail(Object.assign(new Error("too large"), { status: 413 })); req.destroy(); } else chunks.push(c); }); req.on("end", () => done(Buffer.concat(chunks))); req.on("error", fail); });
  const sniff = (b) => (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png" : b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "image/webp" : null);
  const start = async () => { const w = loadWorld(dataDir); return { w, cases: await openDay(w, decide, { autopilot: false, write }) }; };
  const send = (res, status, body, type = "application/json") => { res.writeHead(status, { ...SECURITY, "content-type": type, "cache-control": "no-store" }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  const body = (req, limit = 4096) => new Promise((done, fail) => { let s = ""; req.on("data", (c) => { s += c; if (s.length > limit) { fail(new Error("too large")); req.destroy(); } }); req.on("end", () => { try { done(s ? JSON.parse(s) : {}); } catch { fail(new Error("not JSON")); } }); req.on("error", fail); });

  return async function app(req, res) {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/health") return send(res, 200, { ok: true });
      if (url.pathname === "/api/board" && req.method === "GET") { live ||= start(); const { w, cases } = await live; return send(res, 200, board(w, cases)); }
      if (url.pathname === "/api/reset" && req.method === "POST") { live = start(); guideState = {}; const { w, cases } = await live; return send(res, 200, board(w, cases)); }
      if (url.pathname === "/api/replay" && req.method === "GET") {
        const untilText = url.searchParams.get("until") || "2026-11-29T02:00:00+01:00", until = at(untilText);
        if (!Number.isFinite(until)) return send(res, 400, { error: "until must be a date and time." });
        if (!replays.has(untilText)) { const run = (async () => { const w = loadWorld(dataDir), cases = await openDay(w, decide, { autopilot: true, write }), first = board(w, cases); return { start: first, steps: await replay(w, cases, decide, { until, autopilot: true, write }) }; })(); run.catch(() => replays.delete(untilText)); replays.set(untilText, run); }
        return send(res, 200, await replays.get(untilText));
      }
      const approve = url.pathname.match(/^\/api\/cases\/(C\d{2,3})\/approve$/);
      if (approve && req.method === "POST") {
        live ||= start(); const { w, cases } = await live, c = cases.find((x) => x.id === approve[1]), data = await body(req);
        const s = c?.steps.find((x) => x.id === String(data.step || "") && x.kind === "person" && x.state === "waiting");
        if (!s) return send(res, 404, { error: "No decision is waiting there." });
        approveStep(w, c, s, "person");
        work(w, c, { autopilot: false }); await localise(w, write);
        return send(res, 200, board(w, cases));
      }
      // ---- the on-site guide: where to go in the flat, what to do there, and the photo that proves it ----
      const g = url.pathname.match(/^\/api\/cases\/(C\d{2,3})\/(guide|see|tag|position|position\/events|guide\/([a-z0-9-]{1,40})\/photo)$/);
      if (g) {
        live ||= start(); const { w, cases } = await live, c = cases.find((x) => x.id === g[1]);
        if (!c) return send(res, 404, { error: "Unknown case." });
        const state = (guideState[c.id] ||= {}), marks = () => landmarks.list(c.unit), guide = guideFor(w, c, state, marks()), where = () => positions.get(c.id).last;
        const view = () => { const { figure, ...rest } = guideFor(w, c, state, marks()); return { ...rest, title: c.title, guest: c.guest, language: c.language, position: where(), say: direction(guideFor(w, c, state, marks()), where()) }; };
        if (g[2] === "guide" && req.method === "GET") return send(res, 200, view());
        if (g[2] === "position/events" && req.method === "GET") {
          res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
          const push = (p) => res.write(`data: ${JSON.stringify({ position: p, say: direction(guideFor(w, c, state), p) })}\n\n`);
          push(where()); const stop = positions.subscribe(c.id, push); req.on("close", stop); return;
        }
        if (g[2] === "see" && req.method === "POST") { // one frame of the live camera
          const buf = await raw(req, 2 * 1024 * 1024), mime = sniff(buf);
          if (!mime) return send(res, 415, { error: "Please send a JPEG, PNG or WebP frame." });
          const refPhotos = marks().slice(-5).map((mark) => ({ mark, name: mark.name, buf: landmarks.photo(c.unit, mark.photo) })).filter((r) => r.buf);
          const look = await see({ buf, mime, guide, refPhotos, decide }), p = steady(c.id, look), heading = Number(url.searchParams.get("heading"));
          if (p) positions.set(c.id, { ...p, heading_deg: Number.isFinite(heading) ? heading : null });
          return send(res, 200, { ...view(), seen: { room: look.room, sure: look.sure, visible: look.visible, match: look.match, moved: !!p } });
        }
        if (g[2] === "tag" && req.method === "POST") { // "this spot is the fuse box": a name, the place, a reference photo
          const name = String(url.searchParams.get("name") || "").trim().slice(0, 60), at = where();
          if (!name) return send(res, 400, { error: "Give the spot a name." });
          if (!at) return send(res, 400, { error: "First show where you are on the plan, then tag the spot." });
          const buf = await raw(req, 2 * 1024 * 1024);
          if (sniff(buf) !== "image/jpeg") return send(res, 415, { error: "Please send a JPEG frame." });
          const mark = landmarks.add(c.unit, { name, room: at.room, x: at.x, y: at.y, note: url.searchParams.get("note"), buf });
          return send(res, 201, { ...view(), tagged: { id: mark.id, name: mark.name, room: at.roomName } });
        }
        if (g[2] === "position" && req.method === "POST") {
          const data = await body(req);
          let spot = { x: Number(data.x), y: Number(data.y), heading_deg: data.heading_deg == null ? null : Number(data.heading_deg), room: data.room ? String(data.room).slice(0, 60) : null, pin: data.pin ? String(data.pin).slice(0, 60) : null, source: ["tap", "sensors", "room", "photo"].includes(data.source) ? data.source : "tap" };
          let heard = null;
          if (data.said) { heard = await roomSaid({ guide, text: String(data.said).slice(0, 400), decide }); if (!heard) return send(res, 200, { ...view(), heard: null }); spot = { room: heard.room, source: "said" }; }
          const p = placeAt(guide, spot);
          if (!p) return send(res, 400, { error: "That place is not on the plan." });
          positions.set(c.id, { ...p, reason: data.said ? `heard: "${String(data.said).slice(0, 80)}"` : spot.source });
          return send(res, 200, { ...view(), heard });
        }
        if (g[3] && req.method === "POST") {
          const task = guide.tasks.find((t) => t.id === g[3]);
          if (!task?.photo) return send(res, 404, { error: "No photo is asked for there." });
          const buf = await raw(req, 12 * 1024 * 1024), mime = sniff(buf);
          if (!mime) return send(res, 415, { error: "Please send a JPEG, PNG or WebP photo." });
          const result = await checkPhoto({ buf, mime, task, decide });
          state[task.id] = { ...result, at: new Date().toISOString() };
          positions.set(c.id, { ...placeAt(guide, { pin: task.pin, source: "photo" }), reason: `photo: ${task.pinName}` });
          c.timeline.push({ at: w.now, kind: result.done ? "proof photo" : "photo rejected", by: task.who, text: result.done ? `${task.pinName}: photo accepted.` : `${task.pinName}: ${result.problems.join(", ")}.` });
          if (result.done) c.evidence.push({ about: "photo", text: `${task.photo.ask}: accepted (${result.score})` });
          return send(res, 200, { ...view(), result });
        }
        return send(res, 405, { error: "This method is not supported here." });
      }
      if (url.pathname.startsWith("/api/")) return send(res, 404, { error: "Not found." });
      if (req.method !== "GET") return send(res, 405, { error: "This method is not supported here." });
      let rel; try { rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1)); } catch { return send(res, 400, "Bad request", "text/plain; charset=utf-8"); }
      const base = resolve(publicDir), file = resolve(base, rel);
      if (!file.startsWith(base + sep) || !existsSync(file) || !statSync(file).isFile()) return send(res, 404, "Not found", "text/plain; charset=utf-8");
      return send(res, 200, readFileSync(file), TYPES[extname(file)] || "application/octet-stream");
    } catch (error) { console.error(error.message); send(res, 500, { error: "Something went wrong while working on this request." }); }
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const fake = process.argv.includes("--fake");
  const decide = fake ? (await import("./test/fake.mjs")).fakeDecide : createDecider({ apiKey: process.env.GEMINI_API_KEY }).decide;
  const port = Number(process.env.PORT) || 8788, host = process.env.HOST || "127.0.0.1";
  process.on("unhandledRejection", (e) => console.error("Background job failed:", e?.message || e));
  const write = fake ? null : createWriter({ generate: createGenerator({ apiKey: process.env.GEMINI_API_KEY }).generate });
  createServer(createApp({ decide, write })).listen(port, host, () => console.log(`Settled is on http://localhost:${port}${fake ? " (stand-in reader)" : ""}`));
}
