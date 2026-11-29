// Vonage beyond WhatsApp: a text message to someone who has no WhatsApp, and a code to a phone before the
// app shows anything sensitive (door codes, the way in, the owner's portal).
//   createSms     -> {ready, send(to, text)}
//   createVerify  -> {ready, start(phone) -> {id}, check(id, code) -> true|false}
//   createPasses  -> issue(subject) -> token, allowed(token, subject)
// Without Vonage keys the code check still works on one machine: the code is written to the server's own
// log and never sent to the page, so the gate is real even in a setup without the service.
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const digits = (s) => String(s || "").replace(/[^\d]/g, "").replace(/^00/, "");
const form = (o) => Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");

export function createSms({ apiKey, apiSecret, from = "Settled", fetchImpl = fetch } = {}) {
  const ready = !!(apiKey && apiSecret);
  async function send(to, text) {
    if (!ready) return { sent: false, reason: "Text messages are not set up." };
    if (digits(to).length < 8) return { sent: false, reason: "No phone number." };
    const res = await fetchImpl("https://rest.nexmo.com/sms/json", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ api_key: apiKey, api_secret: apiSecret, from, to: digits(to), text: String(text).slice(0, 600) }), signal: AbortSignal.timeout(20000) });
    const m = (await res.json().catch(() => ({}))).messages?.[0];
    return m?.status === "0" ? { sent: true, id: m["message-id"] || null } : { sent: false, reason: String(m?.["error-text"] || `Vonage ${res.status}`).slice(0, 160) };
  }
  return { ready, send };
}

export function createVerify({ apiKey, apiSecret, brand = "Settled", workflowId = 6, fetchImpl = fetch, log = console.log, now = () => Date.now() } = {}) {   // workflow 6: one text message, never a phone call
  const ready = !!(apiKey && apiSecret), local = new Map(); // id -> {code, until, tries}
  /** `local`: a number that must not get a text (from demo data): the code stays on this server. */
  async function start(phone, { local: keep = false } = {}) {
    if (digits(phone).length < 8) throw Object.assign(new Error("There is no phone number to send a code to."), { status: 400 });
    if (!ready || keep) { const id = `local-${randomBytes(8).toString("hex")}`, code = String(randomInt(0, 10000)).padStart(4, "0"); local.set(id, { code, until: now() + 5 * 60000, tries: 0 }); log(`Code for the phone ending in ${digits(phone).slice(-3)}: ${code}`); return { id, local: true }; }
    const res = await fetchImpl("https://api.nexmo.com/verify/json", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ api_key: apiKey, api_secret: apiSecret, number: digits(phone), brand, code_length: 4, workflow_id: workflowId }), signal: AbortSignal.timeout(20000) });
    const j = await res.json().catch(() => ({}));
    if (j.status !== "0") throw Object.assign(new Error(`The code could not be sent: ${String(j.error_text || res.status).slice(0, 120)}`), { status: 502 });
    return { id: j.request_id, local: false };
  }
  /** A code this server makes and keeps, for sending by another channel (WhatsApp). The caller delivers `code`. */
  function issue(phone) {
    if (digits(phone).length < 8) throw Object.assign(new Error("There is no phone number to send a code to."), { status: 400 });
    const id = `local-${randomBytes(8).toString("hex")}`, code = String(randomInt(0, 10000)).padStart(4, "0");
    local.set(id, { code, until: now() + 5 * 60000, tries: 0 });
    return { id, code };
  }
  async function check(id, code) {
    const given = String(code || "").replace(/\D/g, "");
    if (given.length < 4 || given.length > 6) return false;
    if (String(id).startsWith("local-")) { const e = local.get(id); if (!e || now() > e.until || ++e.tries > 5) { local.delete(id); return false; } const ok = e.code === given; if (ok) local.delete(id); return ok; }
    if (!ready || !/^[a-f0-9]{16,40}$/i.test(String(id))) return false;
    const res = await fetchImpl("https://api.nexmo.com/verify/check/json", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ api_key: apiKey, api_secret: apiSecret, request_id: id, code: given }), signal: AbortSignal.timeout(20000) });
    return (await res.json().catch(() => ({}))).status === "0";
  }
  return { ready, start, issue, check };
}

/** Who has proven they hold the phone: a random token per person, good for twelve hours. */
export function createPasses({ ttlMs = 12 * 3600e3, now = () => Date.now() } = {}) {
  const passes = new Map(), pending = new Map(); // token -> {subject, until};  verify id -> subject
  const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  return {
    expect(id, subject) { pending.set(id, subject); },
    subjectOf: (id) => pending.get(id) || null,
    issue(id) { const subject = pending.get(id); if (!subject) return null; pending.delete(id); const token = randomBytes(24).toString("hex"); passes.set(token, { subject, until: now() + ttlMs }); return token; },
    allowed(token, subject) { const t = String(token || ""); for (const [k, p] of passes) { if (now() > p.until) { passes.delete(k); continue; } if (same(k, t) && p.subject === subject) return true; } return false; },
  };
}
