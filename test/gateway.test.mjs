// The WhatsApp gateway: one sandbox, several apps; every message goes to the app it belongs to.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRoutes } from "../gateway/route.mjs";
import { createGateway } from "../gateway/server.mjs";

const APPS = [{ name: "settled", inbound: "http://settled/in", status: "" }, { name: "kiebitz", inbound: "http://kiebitz/in", status: "http://kiebitz/status", default: true }];

test("routing: a button goes to the app that sent it, a number to the app it talks to, the rest to the default", () => {
  let t = 0; const r = createRoutes(APPS, { now: () => t });
  assert.equal(r.route({ from: "491700000001", message_type: "text", text: "hi" }).app.name, "kiebitz");
  assert.equal(r.route({ from: "491700000001", message_type: "reply", reply: { id: "settled:done:abc" } }).app.name, "settled");
  assert.equal(r.claim("settled", "+49 170 0000001", "uuid-1"), true);
  assert.equal(r.claim("nobody", "+49 170 0000001"), false);
  assert.deepEqual(r.route({ from: "491700000001", message_type: "text", text: "DONE" }).why, "conversation");
  assert.equal(r.route({ message_uuid: "uuid-1", status: "delivered" }).app.name, "settled");
  r.claim("kiebitz", "491700000001");                                   // the latest app talking to a number wins
  assert.equal(r.route({ from: "491700000001", message_type: "text", text: "hi" }).app.name, "kiebitz");
  t = 8 * 24 * 3600e3;                                                    // an old conversation is forgotten
  r.claim("settled", "491700000002");
  t += 8 * 24 * 3600e3;
  assert.equal(r.route({ from: "491700000002", message_type: "text" }).why, "default");
});

test("the gateway passes body and signature on unchanged, and only apps with the secret may announce a conversation", async () => {
  const seen = [];
  const fetchImpl = async (url, o) => { seen.push({ url, auth: o.headers.authorization, body: o.body.toString(), xff: o.headers["x-forwarded-for"] }); return { ok: true }; };
  const { handler } = createGateway({ apps: APPS, secret: "gw-secret", fetchImpl });
  const server = http.createServer(handler).listen(0); await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`, post = (p, body, headers = {}) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });
  try {
    const tap = JSON.stringify({ from: "491700000003", message_type: "reply", reply: { id: "settled:works:tok" } });
    assert.equal((await (await post("/inbound", tap, { authorization: "Bearer signed.by.vonage" })).json()).app, "settled");
    assert.deepEqual(seen.at(-1), { url: "http://settled/in", auth: "Bearer signed.by.vonage", body: tap, xff: undefined });
    await post("/inbound", tap, { "x-forwarded-for": "203.0.113.7" });
    assert.equal(seen.at(-1).xff, "203.0.113.7", "the sender's address from the tunnel reaches the app, so it limits per sender");
    assert.equal((await post("/claim", JSON.stringify({ app: "settled", phone: "491700000004" }), { "x-gateway-secret": "wrong" })).status, 401);
    assert.equal((await post("/claim", JSON.stringify({ app: "settled", phone: "491700000004" }), { "x-gateway-secret": "gw-secret" })).status, 200);
    await post("/inbound", JSON.stringify({ from: "491700000004", message_type: "text", text: "DONE" }));
    assert.equal(seen.at(-1).url, "http://settled/in");
    await post("/status", JSON.stringify({ message_uuid: "x", status: "read", from: "490000000000" }));
    assert.equal(seen.at(-1).url, "http://kiebitz/status");
  } finally { server.close(); }
});
