// The app's server: the board, the day replayed step by step, and a person's decisions. No packages.
//   node --env-file=.env server.mjs            http://localhost:8788
//   GET  /api/board                 the board at the snapshot (decisions wait for a person)
//   GET  /api/replay?until=ISO      every event of the day with the board after it (decisions approved as recommended)
//   POST /api/cases/<id>/approve    {step}  a person approves a prepared decision on the live board
//   POST /api/reset                 start the live board again from the snapshot
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorld, at, act } from "./core/world.mjs";
import { createDecider } from "./core/decide.mjs";
import { openDay, replay, board, work } from "./core/cases.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ttf": "font/ttf" };
const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'self'" };

export function createApp({ decide, dataDir = join(ROOT, "data", "arbio"), publicDir = join(ROOT, "public") }) {
  let live = null, replays = new Map();
  const start = async () => { const w = loadWorld(dataDir); return { w, cases: await openDay(w, decide, { autopilot: false }) }; };
  const send = (res, status, body, type = "application/json") => { res.writeHead(status, { ...SECURITY, "content-type": type, "cache-control": "no-store" }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  const body = (req, limit = 4096) => new Promise((done, fail) => { let s = ""; req.on("data", (c) => { s += c; if (s.length > limit) { fail(new Error("too large")); req.destroy(); } }); req.on("end", () => { try { done(s ? JSON.parse(s) : {}); } catch { fail(new Error("not JSON")); } }); req.on("error", fail); });

  return async function app(req, res) {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/health") return send(res, 200, { ok: true });
      if (url.pathname === "/api/board" && req.method === "GET") { live ||= start(); const { w, cases } = await live; return send(res, 200, board(w, cases)); }
      if (url.pathname === "/api/reset" && req.method === "POST") { live = start(); const { w, cases } = await live; return send(res, 200, board(w, cases)); }
      if (url.pathname === "/api/replay" && req.method === "GET") {
        const untilText = url.searchParams.get("until") || "2026-11-29T02:00:00+01:00", until = at(untilText);
        if (!Number.isFinite(until)) return send(res, 400, { error: "until must be a date and time." });
        if (!replays.has(untilText)) { const run = (async () => { const w = loadWorld(dataDir), cases = await openDay(w, decide, { autopilot: true }), first = board(w, cases); return { start: first, steps: await replay(w, cases, decide, { until, autopilot: true }) }; })(); run.catch(() => replays.delete(untilText)); replays.set(untilText, run); }
        return send(res, 200, await replays.get(untilText));
      }
      const approve = url.pathname.match(/^\/api\/cases\/(C\d{2,3})\/approve$/);
      if (approve && req.method === "POST") {
        live ||= start(); const { w, cases } = await live, c = cases.find((x) => x.id === approve[1]), data = await body(req);
        const s = c?.steps.find((x) => x.id === String(data.step || "") && x.kind === "person" && x.state === "waiting");
        if (!s) return send(res, 404, { error: "No decision is waiting there." });
        act(w, { kind: "decision", to: s.team, text: s.note || "", caseId: c.id }); s.state = "done"; s.at = w.now; s.note = `Approved by a person: ${s.note || ""}`;
        work(w, c, { autopilot: false });
        return send(res, 200, board(w, cases));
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
  createServer(createApp({ decide })).listen(port, host, () => console.log(`Kümmerer is on http://localhost:${port}${fake ? " (stand-in reader)" : ""}`));
}
