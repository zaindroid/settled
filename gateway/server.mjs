// The WhatsApp gateway: one place for the shared Vonage sandbox to call, which passes each message on to the
// app it belongs to. No packages. Run it next to the apps:
//
//   node --env-file=gateway/.env gateway/server.mjs
//
//   GATEWAY_PORT    port to listen on (default 8790)
//   GATEWAY_SECRET  apps send it as "x-gateway-secret" when they announce a conversation
//   GATEWAY_APPS    JSON: [{"name":"settled","inbound":"http://127.0.0.1:8788/webhooks/whatsapp?secret=…","status":""},
//                          {"name":"kiebitz","inbound":"http://127.0.0.1:8787/webhooks/inbound","status":"http://127.0.0.1:8787/webhooks/status","default":true}]
//
// Routes:
//   POST /inbound   Vonage inbound webhook   -> the app's inbound address
//   POST /status    Vonage status webhook    -> the app's status address
//   POST /claim     {app, phone, id?}        an app says: this number is talking to me (needs the secret)
//   GET  /health
// The body and the Authorization header (Vonage's signature) are passed on unchanged, so each app still checks
// that the message came from Vonage.
import { createServer } from "node:http";
import { timingSafeEqual, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createRoutes } from "./route.mjs";

const same = (a, b) => { const x = createHash("sha256").update(String(a)).digest(), y = createHash("sha256").update(String(b)).digest(); return !!b && timingSafeEqual(x, y); };
const readBody = (req, limit = 512 * 1024) => new Promise((done, fail) => { const parts = []; let size = 0; req.on("data", (c) => { size += c.length; if (size > limit) { fail(new Error("too large")); req.destroy(); } else parts.push(c); }); req.on("end", () => done(Buffer.concat(parts))); req.on("error", fail); });

export function createGateway({ apps, secret = "", fetchImpl = fetch, log = () => {} }) {
  const routes = createRoutes(apps);
  const reply = (res, status, body) => { res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
  async function pass(res, req, raw, kind) {
    let m = {}; try { m = JSON.parse(raw.toString("utf8") || "{}"); } catch { return reply(res, 400, { error: "not JSON" }); }
    const { app, why } = routes.route(m), target = kind === "status" ? app.status : app.inbound;
    log({ at: new Date().toISOString(), kind, app: app.name, why, from: m.from ? `…${String(m.from).slice(-3)}` : null, type: m.message_type || m.status || null });
    if (!target) return reply(res, 200, { ok: true, app: app.name, passed: false });
    try {
      const out = await fetchImpl(target, { method: "POST", headers: { "content-type": req.headers["content-type"] || "application/json", ...(req.headers.authorization ? { authorization: req.headers.authorization } : {}), ...(req.headers["x-forwarded-for"] ? { "x-forwarded-for": String(req.headers["x-forwarded-for"]) } : {}) }, body: raw, signal: AbortSignal.timeout(15000) });
      return reply(res, out.ok ? 200 : 502, { ok: out.ok, app: app.name, why });   // not ok: Vonage tries again later
    } catch { return reply(res, 502, { ok: false, app: app.name, why, error: "the app did not answer" }); }
  }
  const handler = async (req, res) => {
    try {
      const path = new URL(req.url, "http://localhost").pathname.replace(/\/+$/, "").split("/").pop();
      if (path === "health" && req.method === "GET") return reply(res, 200, { ok: true, apps: apps.map((a) => a.name) });
      if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
      const raw = await readBody(req);
      if (path === "inbound") return pass(res, req, raw, "inbound");
      if (path === "status") return pass(res, req, raw, "status");
      if (path === "claim") {
        if (!same(req.headers["x-gateway-secret"], secret)) return reply(res, 401, { error: "wrong secret" });
        let d = {}; try { d = JSON.parse(raw.toString("utf8")); } catch { return reply(res, 400, { error: "not JSON" }); }
        return routes.claim(String(d.app || ""), String(d.phone || ""), d.id || null) ? reply(res, 200, { ok: true }) : reply(res, 400, { error: "unknown app or number" });
      }
      return reply(res, 404, { error: "not found" });
    } catch (e) { return reply(res, 500, { error: "gateway error" }); }
  };
  return { handler, routes };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const apps = JSON.parse(process.env.GATEWAY_APPS || "[]"), port = Number(process.env.GATEWAY_PORT) || 8790;
  if (!apps.length) { console.error("Set GATEWAY_APPS (see the top of gateway/server.mjs)."); process.exit(1); }
  const { handler } = createGateway({ apps, secret: process.env.GATEWAY_SECRET || "", log: (e) => console.log(JSON.stringify(e)) });
  createServer(handler).listen(port, "127.0.0.1", () => console.log(`WhatsApp gateway on http://127.0.0.1:${port} for ${apps.map((a) => a.name + (a.default ? " (default)" : "")).join(", ")}`));
}
