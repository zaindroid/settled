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
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { loadWorld, at, reservation, guestName, inStay } from "./core/world.mjs";
import { createDecider } from "./core/decide.mjs";
import { openDay, replay, happen, board, work, approveStep, localise, languageOf } from "./core/cases.mjs";
import { createListener } from "./core/listen.mjs";
import { createSpeaker } from "./core/speak.mjs";
import { createWhatsApp, signedByVonage, sameSecret, sameNumber } from "./core/whatsapp.mjs";
import { createGenerator } from "./core/generate.mjs";
import { createWriter } from "./core/write.mjs";
import { guideFor, direction, navigation, ask, placeAt, roomSaid, checkPhoto } from "./core/guide.mjs";
import { createPositions } from "./core/position.mjs";
import { createSms, createVerify, createPasses } from "./core/vonage.mjs";
import { people, guestView, ownerView, ownerAnswers, fieldView, ownerOf, staysOf } from "./core/views.mjs";
import { see, createLandmarks, createSteadier } from "./core/see.mjs";
import { createPlans, roomsOf, schematic } from "./core/place.mjs";
import { createHomes, spotMarks, spotsSaid, ticketText, ROLES, SUGGESTED } from "./core/home.mjs";
import { createUnits } from "./core/units.mjs";
import { createSessions, guestKey } from "./core/session.mjs";
import { newToken, forResponsible, forOwner, act as ticketAct, replyAction, STATUS } from "./core/tickets.mjs";
import { FIXES, fixesFor, fixSaid, fixSteps, fixReport } from "./core/fixes.mjs";
import { outlineOf } from "./core/position.mjs";
import { scanFigure, SCAN_MAX } from "./core/scan.mjs";
import { nodeVectoriser } from "./core/vector.mjs";
import { svgPolygons, findRooms, planFigure } from "./twin/plan.mjs";
import { buildTwin } from "./twin/build-twin.mjs";
import { walled } from "./twin/walls.mjs";
import { createLimiter, groupOf, LIMITS_PER_MINUTE } from "./core/limit.mjs";
import { LANGUAGES, LOCALE, isLanguage, nameOf, detectLanguage, hearingLanguage, HEARD as SPOKEN_BY_SERVER } from "./core/lang.mjs";
import { createCaseLog } from "./core/caselog.mjs";
import { createLookup, applianceOf, helpQuery } from "./core/lookup.mjs";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".ttf": "font/ttf", ".webmanifest": "application/manifest+json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const SECURITY = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY", "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'; media-src 'self' blob: data:; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'self'" };

export function createApp({ decide, write = null, listen = null, speak = null, whatsapp = null, sms = createSms(), verify = createVerify(), caselog = null, lookup = createLookup(), trustProxy = false, perMinute = {},  signatureSecret = "", webhookSecret = "", whatsappGuest = "", vectorise = null, publicUrl = "", sessionSecret = randomBytes(32).toString("hex"), dataDir = join(ROOT, "data", "arbio"), publicDir = join(ROOT, "public"), placesDir = join(ROOT, "data", "places"), outDir = join(ROOT, "out"), unitsFile = join(ROOT, "data", "units.json") }) {
  let live = null, replays = new Map(), guideState = {};
  const addedUnits = createUnits(unitsFile), worldNow = () => loadWorld(dataDir, addedUnits.all()), sessions = createSessions(sessionSecret);
  // Who may see what. An owner: only the homes they own (and the demo stay of such a home). A guest: only their
  // own stays. Nobody signed in is the team desk, as before.
  const ownsUnit = (me, w, u) => !me || (me.role === "owner" && ownerOf(w, u) === me.id);
  const ownStay = (me, w, r) => !me || (me.role === "guest" ? guestKey(r) === me.id : ownsUnit(me, w, w.units.find((u) => u.resourceId === r.unitResourceId)));
  const staysIn = (me, w, u) => !me || ownsUnit(me, w, u) || (me.role === "guest" && w.reservations.some((r) => r.unitResourceId === u.resourceId && guestKey(r) === me.id));
  const caseFor = (me, w, c) => !me || (me.role === "owner" ? ownsUnit(me, w, w.units.find((u) => u.resourceId === c.unit)) : (c.reservations || []).some((id) => { const r = reservation(w, id); return r && guestKey(r) === me.id; }));
  const deny = (res) => send(res, 403, { error: "That is not one of your homes or stays." });
  const positions = createPositions(), landmarks = createLandmarks(placesDir), steady = createSteadier(), plans = createPlans(placesDir), homes = createHomes(placesDir), finds = new Map();
  const raw = (req, limit) => new Promise((done, fail) => { const chunks = []; let size = 0; req.on("data", (c) => { size += c.length; if (size > limit) { fail(Object.assign(new Error("too large"), { status: 413 })); req.destroy(); } else chunks.push(c); }); req.on("end", () => done(Buffer.concat(chunks))); req.on("error", fail); });
  const sniff = (b) => (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 ? "image/jpeg" : b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? "image/png" : b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" ? "image/webp" : null);
  // the live board. Every flat calls the people its owner set up (w.kitOf), and each call becomes a ticket.
  const boot = async () => { const w = worldNow(); w.kitOf = (u) => homes.get(w, u); w.tickets = []; const cases = await openDay(w, decide, { autopilot: false, write }); await ticket(w, cases, 0); return { w, cases }; };
  // a start that failed (no connection to the model for a moment) is not kept: the next request tries again
  const start = () => { const p = boot(); p.catch(() => { if (live === p) live = null; }); return p; };
  /**
   * Tickets for every call or mail to a contact of a flat's kit since log entry `from`. A WhatsApp message goes
   * only to a contact the owner added and marked for WhatsApp: the numbers that come with the data pack are
   * never messaged.
   */
  const passes = createPasses();
  const phoneOf = (w, subject) => subject.startsWith("guest:") ? reservation(w, subject.slice(6))?.guest?.phone : (w.people.find((p) => p.name === subject.slice(6))?.contacts || []).find((c) => c.type === "phone")?.value;
  // A real text only goes to a number someone typed into the app. The numbers in the demo data belong to invented
  // people but could reach real ones: their code stays on this server and is shown as a demo code.
  const trusted = (w, subject) => subject.startsWith("guest:") ? !!reservation(w, subject.slice(6))?.added : !!w.people.find((p) => p.name === subject.slice(6))?.added;
  async function ticket(w, cases, from) {
    for (const x of w.log.slice(from)) {
      if (!["call", "email"].includes(x.kind) || !x.caseId) continue;
      const c = cases.find((k) => k.id === x.caseId), contact = c && homes.get(w, c.unit).contacts.find((k) => k.name === x.to);
      if (!contact || w.tickets.some((t) => t.caseId === c.id && t.to === contact.name)) continue;
      if (c.reservation && pendingPhotos.has(c.reservation)) { (c.photos ||= []).push(...pendingPhotos.get(c.reservation)); pendingPhotos.delete(c.reservation); }   // photos the guest sent before the case existed
      const t = { id: `T${String(w.tickets.length + 1).padStart(3, "0")}`, token: newToken(), status: "open", at: x.at, caseId: c.id, unit: c.unit, flat: c.unitName, title: c.title, quote: c.quote || "", reservation: c.reservation, to: contact.name, role: contact.role, phone: contact.phone, whatsapp: !!contact.whatsapp, trusted: contact.source === "owner", text: ticketText(c, contact), via: "app", sent: null };
      w.tickets.push(t);
      await deliver(w, cases, t);
      if (!w.tickets.some((o) => o !== t && o.caseId === c.id)) await tellOwner(w, t, "open");
    }
  }
  const after = async (w, cases, from) => { await ticket(w, cases, from); };
  const abs = (path) => (publicUrl ? `${publicUrl.replace(/\/$/, "")}/${path}` : path);
  const pendingPhotos = new Map();   // reservation -> photo files sent before there was a case
  const caseOfTicket = (cases, t) => cases.find((c) => c.id === t.caseId);
  const photosOf = (cases, t) => caseOfTicket(cases, t)?.photos || [];
  /**
   * The ticket to the responsible person: WhatsApp with Done / Reject buttons and the photos when they use
   * WhatsApp, else a text with a link to the ticket page. Only to a contact the owner added: the numbers in the
   * demo data are never messaged.
   */
  async function deliver(w, cases, t, { reopened = false } = {}) {
    if (!t.trusted || !t.phone) return;
    const photos = photosOf(cases, t), text = forResponsible({ ...t, photos: photos.length }, { link: abs(`ticket.html?t=${t.token}`), reopened });
    if (t.whatsapp && whatsapp?.ready) {
      try {
        t.sent = await whatsapp.sendButtons(t.phone, text, [{ id: `settled:done:${t.token}`, title: "Done ✓" }, { id: `settled:reject:${t.token}`, title: "Reject" }]);
      } catch (e) { try { t.sent = await whatsapp.send(t.phone, text); } catch (e2) { t.sent = { sent: false, reason: e2.message }; } }   // a number or sandbox without buttons still gets the ticket and its link
      if (t.sent?.sent) { t.via = "WhatsApp"; for (let i = 0; i < photos.length; i++) await whatsapp.sendImage(t.phone, abs(`api/tickets/${t.token}/photo/${i}`), i ? "" : `Photo from the guest · ${t.flat}`).catch(() => {}); return; }
    }
    if (sms.ready) { try { const r = await sms.send(t.phone, text); t.sent = r; if (r.sent) t.via = "SMS"; } catch (e) { t.sent = { sent: false, reason: e.message }; } }
  }
  /** The owner hears about each step, by text, when the owner's own number was typed into the app. */
  async function tellOwner(w, t, step) {
    const u = w.units.find((x) => x.resourceId === t.unit), owner = u && w.people.find((p) => p.type === "Owner" && p.name === ownerOf(w, u));
    const phone = owner?.added && (owner.contacts || []).find((c) => c.type === "phone")?.value;
    (t.ownerTold ||= []).push({ step, at: Date.now() });
    if (phone && sms.ready) { try { await sms.send(phone, forOwner(t, step, { link: abs("owner.html") })); } catch { /* the portal shows it anyway */ } }
  }
  /** The renter is asked on WhatsApp too, when their number was typed into the app and WhatsApp is set up. */
  async function tellGuest(w, t, text, buttons = null) {
    const r = t.reservation && reservation(w, t.reservation);
    if (!r?.added || !r.guest?.phone || !whatsapp?.ready) return;
    try { if (buttons) await whatsapp.sendButtons(r.guest.phone, text, buttons); else await whatsapp.send(r.guest.phone, text); }
    catch { try { await whatsapp.send(r.guest.phone, text); } catch { /* the app shows it anyway */ } }
  }
  /** Done, Reject, it works, still broken: the ticket moves, the case follows, everyone who should know is told. */
  async function ticketStep(w, cases, t, action, { note = "", via = "app" } = {}) {
    const tell = ticketAct(t, action, { note, at: Date.now() }), c = caseOfTicket(cases, t);
    if (!tell) return { ok: false, status: t.status };
    if (c) c.timeline.push({ at: w.now, kind: "ticket", by: action === "works" || action === "broken" ? c.guest || "guest" : t.to, text: `${t.id}: ${{ done: "says it is fixed", reject: `rejected${t.note ? `: ${t.note}` : ""}`, works: "the guest confirmed it works", broken: "the guest says it still does not work" }[action]} (${via})` });
    if (action === "done" && c) {
      const s = c.steps.find((x) => x.kind === "ask" && x.state === "waiting" && x.party === t.to);
      if (s) { s.state = "done"; s.at = w.now; s.note = `${t.to}, ${via}: fixed${t.note ? `. "${t.note}"` : ""}`; }
      c.lastAnswer = `${t.to} says it is fixed`;
      await tellGuest(w, t, `${t.to} says "${t.title}" is fixed. Does it work now?`, [{ id: `settled:works:${t.token}`, title: "It works ✓" }, { id: `settled:broken:${t.token}`, title: "Still broken" }]);
    }
    if ((action === "works" || action === "broken") && t.reservation) {
      const r = reservation(w, t.reservation);
      if (r) await guestSays(r, action === "works" ? "It works again now, thank you." : "It is still not working.", via === "app" ? "app" : via);
    }
    if (tell.responsible === "settled" && t.trusted && t.phone) { const text = `Settled ✓ ${t.id} · ${t.flat}: the guest confirmed it works. Thank you.`; if (t.whatsapp && whatsapp?.ready) await whatsapp.send(t.phone, text).catch(() => {}); else if (sms.ready) await sms.send(t.phone, text).catch(() => {}); }
    if (tell.responsible === "reopened") await deliver(w, cases, t, { reopened: true });
    if (tell.owner) await tellOwner(w, t, tell.owner);
    return { ok: true, status: t.status };
  }
  const ticketView = (cases, t) => ({ id: t.id, title: t.title, flat: t.flat, quote: t.quote, role: t.role, to: t.to, status: t.status, statusText: STATUS[t.status], photos: photosOf(cases, t).length, note: t.note || "", at: t.at });
  const send = (res, status, body, type = "application/json") => { res.writeHead(status, { ...SECURITY, "content-type": type, "cache-control": "no-store" }); res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  const body = (req, limit = 4096) => new Promise((done, fail) => { let s = ""; req.on("data", (c) => { s += c; if (s.length > limit) { fail(new Error("too large")); req.destroy(); } }); req.on("end", () => { try { done(s ? JSON.parse(s) : {}); } catch { fail(new Error("not JSON")); } }); req.on("error", fail); });

  // a case by its id, or by its situation ("S01": the guest's problem there), so a link stays the same across restarts
  const caseOf = (cases, key) => finds.get(key) || cases.find((x) => x.id === key) || cases.filter((x) => x.situation === key).sort((x, y) => (y.category === "broken") - (x.category === "broken") || x.proactive - y.proactive)[0] || null;
  const logLook = (entry) => { try { mkdirSync(outDir, { recursive: true }); appendFileSync(join(outDir, "see.jsonl"), JSON.stringify(entry) + "\n"); } catch { /* the log must never break a look */ } };

  const runReplay = (untilText) => {
    if (!replays.has(untilText)) { const run = (async () => { const w = worldNow(), cases = await openDay(w, decide, { autopilot: true, write }), first = board(w, cases); return { start: first, steps: await replay(w, cases, decide, { until: at(untilText), autopilot: true, write }) }; })(); run.catch(() => replays.delete(untilText)); replays.set(untilText, run); }
    return replays.get(untilText);
  };
  // "rooms=Bathroom,Bedroom,…": names for the rooms of a new plan, largest room first
  const nameRooms = (figure, list) => { const names = String(list || "").split(",").map((x) => x.replace(/[<>]/g, "").trim().slice(0, 40)).filter(Boolean), rooms = figure.parts.filter((x) => x.id !== "base").sort((a, b) => parseFloat(b.role) - parseFloat(a.role)); rooms.forEach((room, i) => { if (names[i]) room.name = names[i]; }); };
  const sniffAudio = (b) => (b.length > 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WAVE" ? "audio/wav" : b.length > 4 && b.subarray(0, 4).toString() === "OggS" ? "audio/ogg" : null);
  /** The reservation a message belongs to: named directly, by a case or situation, or by the guest's name. */
  const bookingOf = (w, cases, { reservation: id, case: key, guest } = {}) => (id && reservation(w, String(id))) || (key && caseOf(cases, String(key)) && reservation(w, caseOf(cases, String(key)).reservation))
    || (guest && w.reservations.filter((r) => guestName(r).toLowerCase().includes(String(guest).toLowerCase())).sort((a, b) => inStay(w, b) - inStay(w, a) || b.arrivalDate.localeCompare(a.arrivalDate))[0]) || null;
  /**
   * A guest message from outside the replay: typed, spoken or sent by WhatsApp. It enters the live board the
   * same way a chat message does, a minute after the last thing that happened there.
   */
  async function guestSays(r, text, via) {
    const { w, cases } = await live, before = w.log.length;
    await happen(w, cases, { at: new Date(w.now + 60000).toISOString(), kind: "guest_message", by: `guest (${guestName(r)})`, text: String(text).slice(0, 1000), via, situation: null, refs: { reservationResourceId: r.resourceId } }, decide, { autopilot: false, write });
    await after(w, cases, before);
    const mine = cases.filter((c) => c.reservations.includes(r.resourceId)), replies = w.log.slice(before).filter((x) => x.kind === "message" && x.to === guestName(r)).map((x) => x.sent || x.text);
    const fixId = fixSaid(text), fix = fixId && fixesFor(homes.get(w, r.unitResourceId)).find((f) => f.id === fixId);
    return { guest: guestName(r), via, text, replies, fix: fix ? { id: fix.id, title: fix.title, icon: fix.icon } : null, spots: spotsSaid(homes.get(w, r.unitResourceId), text).map(({ id, name, note }) => ({ id, name, note })), cases: mine.filter((c) => c.timeline.some((t) => t.at === w.now)).map((c) => ({ id: c.id, title: c.title, urgency: c.urgency, status: c.status })), board: board(w, cases) };
  }
  // the instruction on the guide in the guest's own language, when the guest is the one being guided
  const said = new Map();
  async function sayIn(w, c, guide, text) {
    const lang = c.language || "en";
    if (!write || lang === "en" || guide.next?.who !== "guest") return { say: text, sayLanguage: "en", sayLocale: LOCALE.en };
    const key = `${lang}\n${text}`;
    if (!said.has(key)) said.set(key, write({ text, language: lang, keep: w.units.map((u) => u.name) }).then((o) => (o.ok ? o.text : null)).catch(() => null));
    const out = await said.get(key);
    return out ? { say: out, sayLanguage: lang, sayLocale: LOCALE[lang] || LOCALE.en, saySource: text } : { say: text, sayLanguage: "en", sayLocale: LOCALE.en };
  }

  const limiter = createLimiter();
  // the address a request comes from. Behind a tunnel or proxy that is the first entry of X-Forwarded-For,
  // which is only believed when the server was told it sits behind one (TRUST_PROXY=1).
  const ipOf = (req) => (trustProxy && String(req.headers["x-forwarded-for"] || "").split(",")[0].trim()) || req.socket.remoteAddress || "unknown";
  // everything new on the live cases goes to the case log once the answer is out
  const logCases = () => { if (caselog && live) live.then(({ cases }) => caselog.sweep(cases)).catch(() => {}); };

  return async function app(req, res) {
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api/health") return send(res, 200, { ok: true });
      if (req.method !== "GET" && req.method !== "HEAD") {
        const group = groupOf(req.method, url.pathname), wait = limiter(ipOf(req), group, { ...LIMITS_PER_MINUTE, ...perMinute }[group]);
        if (wait) { req.resume(); res.writeHead(429, { ...SECURITY, "content-type": "application/json", "cache-control": "no-store", "retry-after": String(wait) }); return res.end(JSON.stringify({ error: "Too many requests. Please wait a moment and try again." })); }
        res.on("finish", logCases);
      }
      const me = sessions.read(req.headers.cookie);
      if (url.pathname === "/api/signin" && req.method === "POST") {
        live ||= start(); const { w } = await live, data = await body(req);
        let who = null;
        if (data.role === "owner") return send(res, 400, { error: "An owner signs in with a code to their phone: /api/verify/start {owner}." });
        if (data.role === "guest") { const r = reservation(w, String(data.id || "")); if (r) who = { role: "guest", id: guestKey(r) }; }
        if (!who) return send(res, 404, { error: "Nobody is known by that." });
        res.setHeader("set-cookie", sessions.cookie(who));
        return send(res, 200, { ...who, go: who.role === "owner" ? "owner.html" : `guest.html?r=${encodeURIComponent(data.id)}` });
      }
      if (url.pathname === "/api/signout" && req.method === "POST") { res.setHeader("set-cookie", sessions.clear()); return send(res, 200, { ok: true }); }
      if (url.pathname === "/api/session" && req.method === "GET") {
        if (!me) return send(res, 200, { role: null });
        live ||= start(); const { w } = await live;
        if (me.role === "owner") return send(res, 200, { role: "owner", id: me.id, name: me.id });
        const stays = staysOf(w, me.id);
        return send(res, 200, { role: "guest", id: me.id, name: stays[0] ? guestName(stays[0]) : "", stays: stays.map((r) => ({ id: r.resourceId, flat: w.units.find((u) => u.resourceId === r.unitResourceId)?.name || "", from: r.arrivalDate, to: r.departureDate, now: inStay(w, r) })) });
      }
      // the numbers of the case log: what happened on the cases and how long proof took
      if (url.pathname === "/api/languages" && req.method === "GET") return send(res, 200, { languages: Object.entries(LANGUAGES).map(([code, name]) => ({ code, name })) });
      if (url.pathname === "/api/stats" && req.method === "GET") {
        if (me) return deny(res);   // the desk's view, not an owner's or a guest's
        if (!caselog) return send(res, 200, { store: "none" });
        live ||= start(); const { cases } = await live; caselog.sweep(cases);
        return send(res, 200, await caselog.stats());
      }
      // the maker's help pages for the appliance a case is about, found on the web
      const hp = url.pathname.match(/^\/api\/cases\/(C\d{2,3}|S\d{2}|F\d{2,4})\/help$/);
      if (hp && req.method === "GET") {
        live ||= start(); const { w, cases } = await live, c = caseOf(cases, hp[1]);
        if (!c) return send(res, 404, { error: "Unknown case." });
        if (!caseFor(me, w, c)) return deny(res);
        const appliance = applianceOf(w, c);
        if (!appliance) return send(res, 200, { appliance: null, results: [] });
        if (!lookup.ready) return send(res, 200, { appliance, ready: false, results: [] });
        try { const found = await lookup.search(helpQuery(appliance, c)); return send(res, 200, { appliance, ready: true, query: found.query, results: found.results, source: "web search (Tavily), not from the flat's own notes" }); }
        catch (e) { console.error(e.message); return send(res, 200, { appliance, ready: true, results: [], error: "The web search did not answer." }); }
      }
      if (url.pathname === "/api/board" && req.method === "GET") { live ||= start(); const { w, cases } = await live; return send(res, 200, board(w, cases)); }
      if (url.pathname === "/api/reset" && req.method === "POST") { live = start(); guideState = {}; const { w, cases } = await live; return send(res, 200, board(w, cases)); }
      if (url.pathname === "/api/units" && req.method === "POST") { // a home someone adds in the app, with a demo stay if they want one
        const data = await body(req, 16384), probe = worldNow();
        if (me?.role === "guest") return send(res, 403, { error: "Sign in as an owner to list a property." });
        if (me?.role === "owner") data.owner = me.id;
        else if (!String(data.owner || "").trim()) return send(res, 400, { error: "Give your name as the owner." });
        let made;
        try { made = addedUnits.add(data, probe.now); } catch (e) { return send(res, e.status || 400, { error: e.message }); }
        live = start(); guideState = {}; replays = new Map();
        const setup = `setup.html?unit=${encodeURIComponent(made.unit.resourceId)}&owner=${encodeURIComponent(made.unit.owner)}${made.reservation ? `&guest=${encodeURIComponent(made.reservation.resourceId)}` : ""}`;
        return send(res, 201, { unit: made.unit.resourceId, owner: made.unit.owner, flat: made.unit.profile.name, setup, guest: made.reservation?.resourceId || null });
      }
      const drop = url.pathname.match(/^\/api\/units\/(unt-[a-f0-9]{6,20})$/);
      if (drop && req.method === "DELETE") { // only a home added here; nothing from the demo pack
        { live ||= start(); const { w } = await live, u = w.units.find((x) => x.resourceId === drop[1]); if (u && !ownsUnit(me, w, u)) return deny(res); }
        const removed = addedUnits.remove(drop[1]);
        if (!removed) return send(res, 404, { error: "Only a home added in the app can be removed here." });
        rmSync(join(placesDir, removed.resourceId), { recursive: true, force: true });
        for (const [key, c] of finds) if (c.unit === removed.resourceId) finds.delete(key);
        live = start(); guideState = {}; replays = new Map();
        return send(res, 200, { removed: removed.resourceId });
      }
      if (url.pathname === "/api/replay" && req.method === "GET") {
        const untilText = url.searchParams.get("until") || "2026-11-29T02:00:00+01:00", until = at(untilText);
        if (!Number.isFinite(until)) return send(res, 400, { error: "until must be a date and time." });
        return send(res, 200, await runReplay(untilText));
      }
      if (url.pathname === "/api/events" && req.method === "GET") { // the replay as a stream, one event every `speed` ms
        const speed = Math.min(10000, Math.max(0, Number(url.searchParams.get("speed")) || 800)), untilText = url.searchParams.get("until") || "2026-11-29T02:00:00+01:00";
        if (!Number.isFinite(at(untilText))) return send(res, 400, { error: "until must be a date and time." });
        const run = await runReplay(untilText);
        res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
        let i = -1, timer = null; const put = (name, data) => res.write(`event: ${name}\ndata: ${JSON.stringify(data)}\n\n`);
        const next = () => { i++; if (i >= run.steps.length) { put("end", { steps: run.steps.length }); return res.end(); } put("step", { index: i, of: run.steps.length, ...run.steps[i] }); timer = setTimeout(next, speed); };
        put("start", run.start); timer = setTimeout(next, speed); req.on("close", () => clearTimeout(timer)); return;
      }
      if (url.pathname === "/api/say" && req.method === "POST") { // any short text as speech, for the voice-first screens
        if (!speak) return send(res, 503, { error: "Text to speech is not set up on this server." });
        const data = await body(req), audio = await speak(String(data.text || "").slice(0, 600));
        res.writeHead(200, { ...SECURITY, "content-type": audio.mime, "cache-control": "no-store", "content-length": audio.audio.length }); return res.end(audio.audio);
      }
      // ---- what each kind of person sees ----
      // ---- a code to the phone before anything sensitive is shown (Vonage Verify) ----
      if (url.pathname === "/api/verify/start" && req.method === "POST") {
        live ||= start(); const { w } = await live, data = await body(req), subject = data.guest ? `guest:${String(data.guest).slice(0, 40)}` : data.owner ? `owner:${String(data.owner).slice(0, 80)}` : "";
        const phone = subject && phoneOf(w, subject);
        if (!phone) return send(res, 404, { error: "There is no phone number on file to send a code to." });
        const demo = !trusted(w, subject);
        // a renter on WhatsApp gets the code there; everyone else by one text message (never a call)
        const r = subject.startsWith("guest:") ? reservation(w, subject.slice(6)) : null, viaWhatsApp = !demo && r && whatsapp?.ready && data.channel !== "sms";
        if (viaWhatsApp) {
          const v = verify.issue(phone);
          try { const out = await whatsapp.send(phone, `Your Settled code: ${v.code}
It opens the way in to ${w.units.find((u) => u.resourceId === r.unitResourceId)?.name || "your flat"}. Valid for 5 minutes.`); if (!out.sent) throw new Error(out.reason); }
          catch { const t = await verify.start(phone); passes.expect(t.id, subject); return send(res, 200, { id: t.id, to: `…${String(phone).replace(/\D/g, "").slice(-3)}`, sentBy: "text message" }); }
          passes.expect(v.id, subject);
          return send(res, 200, { id: v.id, to: `…${String(phone).replace(/\D/g, "").slice(-3)}`, sentBy: "WhatsApp" });
        }
        const v = await verify.start(phone, { local: demo }); passes.expect(v.id, subject);
        return send(res, 200, { id: v.id, to: `…${String(phone).replace(/\D/g, "").slice(-3)}`, sentBy: v.local ? (demo ? "this server's log (a demo-data number is never texted)" : "this server's log (no text message service is set up)") : "text message" });
      }
      if (url.pathname === "/api/verify/check" && req.method === "POST") {
        const data = await body(req), subject = passes.subjectOf?.(String(data.id || "")), ok = await verify.check(String(data.id || ""), String(data.code || "")), pass = ok ? passes.issue(String(data.id)) : null;
        if (!pass) return send(res, 403, { error: "That code is not right. Try again or ask for a new one." });
        if (subject?.startsWith("owner:")) res.setHeader("set-cookie", sessions.cookie({ role: "owner", id: subject.slice(6) }));   // the owner's portal opens only after the code
        return send(res, 200, { pass, ...(subject?.startsWith("owner:") ? { owner: subject.slice(6) } : {}) });
      }
      const th = url.pathname.match(/^\/api\/tickets\/([a-f0-9]{24})\/help$/);   // the manual for the appliance, for the person who goes there
      if (th && req.method === "GET") {
        live ||= start(); const { w, cases } = await live, t = w.tickets.find((x) => x.token === th[1]), c = t && caseOfTicket(cases, t), appliance = c ? applianceOf(w, c) : null;
        if (!t) return send(res, 404, { error: "Unknown ticket." });
        if (!appliance || !lookup.ready) return send(res, 200, { appliance, results: [] });
        try { return send(res, 200, { appliance, results: (await lookup.search(helpQuery(appliance, c))).results }); } catch (e) { console.error(e.message); return send(res, 200, { appliance, results: [] }); }
      }
      const tk = url.pathname.match(/^\/api\/tickets\/([a-f0-9]{24})(?:\/(done|reject)|\/photo\/(\d{1,2}))?$/);
      if (tk) { // the ticket page of the responsible person: the token in the link is the key, nothing else is needed
        live ||= start(); const { w, cases } = await live, t = w.tickets.find((x) => x.token === tk[1]);
        if (!t) return send(res, 404, { error: "This ticket is not known (any more)." });
        if (tk[3] !== undefined && req.method === "GET") { const file = photosOf(cases, t)[Number(tk[3])], path = file && join(placesDir, t.unit, "photos", file); if (!path || !existsSync(path)) return send(res, 404, { error: "No such photo." }); return send(res, 200, readFileSync(path), TYPES[extname(path)] || "image/jpeg"); }
        if (tk[2] && req.method === "POST") { const data = await body(req), out = await ticketStep(w, cases, t, tk[2], { note: String(data.note || ""), via: "ticket page" }); return send(res, out.ok ? 200 : 409, out.ok ? ticketView(cases, t) : { error: `This ticket is already ${STATUS[t.status]}.`, ...ticketView(cases, t) }); }
        if (!tk[2] && req.method === "GET") return send(res, 200, ticketView(cases, t));
        return send(res, 405, { error: "This method is not supported here." });
      }
      if (url.pathname === "/api/guest/photo" && req.method === "POST") { // a photo of the problem, from the guest's app
        live ||= start(); const { w, cases } = await live, r = reservation(w, url.searchParams.get("reservation") || "");
        if (!r) return send(res, 404, { error: "No booking found for that guest." });
        if (!ownStay(me, w, r)) return deny(res);
        const buf = await raw(req, 8 * 1024 * 1024), mime = sniff(buf);
        if (!mime) return send(res, 415, { error: "Please send a JPEG, PNG or WebP photo." });
        const dir = join(placesDir, r.unitResourceId, "photos"), file = `${randomBytes(8).toString("hex")}.${mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg"}`;
        mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, file), buf);
        const c = cases.filter((x) => x.reservation === r.resourceId && x.status !== "done" && x.category !== "notice").sort((a, b) => b.openedAt - a.openedAt)[0];
        if (!c) { pendingPhotos.set(r.resourceId, [...(pendingPhotos.get(r.resourceId) || []), file]); return send(res, 201, { attached: null, kept: true }); }
        (c.photos ||= []).push(file); c.timeline.push({ at: w.now, kind: "photo", by: guestName(r), text: "Sent a photo of the problem." });
        for (const t of w.tickets.filter((x) => x.caseId === c.id && ["open", "claimed"].includes(x.status) && x.trusted && x.whatsapp)) if (whatsapp?.ready) await whatsapp.sendImage(t.phone, abs(`api/tickets/${t.token}/photo/${c.photos.length - 1}`), `New photo from the guest · ${t.flat}`).catch(() => {});
        return send(res, 201, { attached: c.id, photos: c.photos.length });
      }
      if (url.pathname === "/api/me/guest/confirm" && req.method === "POST") { // "it works" / "still broken" after someone said it is fixed
        live ||= start(); const { w, cases } = await live, data = await body(req), c = cases.find((x) => x.id === String(data.case || "")), r = c?.reservation && reservation(w, c.reservation);
        if (!c || !r) return send(res, 404, { error: "Unknown problem." });
        if (!ownStay(me, w, r)) return deny(res);
        const claimed = w.tickets.filter((t) => t.caseId === c.id && t.status === "claimed");
        if (!claimed.length) { await guestSays(r, data.works ? "It works again now, thank you." : "It is still not working.", "app"); return send(res, 200, { ok: true }); }
        for (const t of claimed) await ticketStep(w, cases, t, data.works ? "works" : "broken", { via: "app" });
        return send(res, 200, { ok: true, status: claimed[0].status });
      }
      if (url.pathname === "/api/people" && req.method === "GET") { live ||= start(); const { w } = await live; return send(res, 200, people(w)); }
      if (url.pathname.startsWith("/api/me/")) {
        live ||= start(); const { w, cases } = await live, q = url.searchParams, who = url.pathname.slice(8);
        const ownerName = me?.role === "owner" ? me.id : null;   // the portal needs an owner who typed the code
        if (who.startsWith("owner") && ownerName === null) return deny(res);
        if (who === "owner/answer" && req.method === "POST") { const data = await body(req), from = w.log.length; data.owner = ownerName || data.owner; const ok = ownerAnswers(w, cases, String(data.owner || ""), { case: String(data.case || ""), step: String(data.step || ""), yes: data.yes === true, note: String(data.note || "") }); await after(w, cases, from); return ok ? send(res, 200, ownerView(w, cases, String(data.owner))) : send(res, 404, { error: "Nothing is waiting for that answer." }); }
        if (req.method !== "GET") return send(res, 405, { error: "This method is not supported here." });
        if (who === "guest") {
          const mine = me?.role === "guest" ? staysOf(w, me.id) : [], rid = q.get("r") || mine[0]?.resourceId || "", r = reservation(w, rid);
          if (r && !ownStay(me, w, r)) return deny(res);
          const view = guestView(w, cases, rid);
          if (view) view.stays = mine.map((x) => ({ id: x.resourceId, flat: w.units.find((u) => u.resourceId === x.unitResourceId)?.name || "", now: inStay(w, x), from: x.arrivalDate, to: x.departureDate })); if (!view) return send(res, 404, { error: "Nobody is known by that." }); if (!passes.allowed(req.headers["x-settled-pass"], `guest:${view.reservation}`)) { view.locked = true; view.wayIn = []; } for (const p of view.problems) { p.notified = w.tickets.filter((t) => t.caseId === p.id).map(({ to, role, via, at }) => ({ to, role: ROLES[role], via, at })); const cl = w.tickets.find((t) => t.caseId === p.id && t.status === "claimed"); p.claim = cl ? { by: cl.to, at: cl.claimedAt } : null; p.photos = (cases.find((c) => c.id === p.id)?.photos || []).length; } return send(res, 200, view); }
        const view = who === "guest" ? null : who === "owner" ? ownerView(w, cases, ownerName) : who === "field" ? fieldView(w, cases, q.get("name") || "") : null;
        if (view && who === "owner") { const mine = new Set(view.flats.map((f) => f.id)); view.tickets = w.tickets.filter((t) => mine.has(t.unit)).sort((a, b) => b.at - a.at).map((t) => ticketView(cases, t)); }
        return view ? send(res, 200, view) : send(res, 404, { error: "Nobody is known by that." });
      }
      if (url.pathname === "/api/guest/message" && req.method === "POST") {
        live ||= start(); const { w, cases } = await live, data = await body(req), r = bookingOf(w, cases, data), text = String(data.text || "").trim();
        if (!r) return send(res, 404, { error: "No booking found for that guest." });
        if (!ownStay(me, w, r)) return deny(res);
        if (!text) return send(res, 400, { error: "The message is empty." });
        return send(res, 200, await guestSays(r, text, "typed"));
      }
      if (url.pathname === "/api/guest/voice" && req.method === "POST") { // a spoken message: WAV or Ogg Opus in the body
        live ||= start(); const { w, cases } = await live, r = bookingOf(w, cases, Object.fromEntries(url.searchParams));
        if (!r) return send(res, 404, { error: "No booking found for that guest." });
        if (!ownStay(me, w, r)) return deny(res);
        if (!listen) return send(res, 503, { error: "Speech to text is not set up on this server." });
        const buf = await raw(req, 6 * 1024 * 1024), mime = sniffAudio(buf);
        if (!mime) return send(res, 415, { error: "Please send the recording as WAV or Ogg Opus." });
        const heard = await listen(buf, mime, { language: hearingLanguage(languageOf(w, r)) });
        if (!heard.text) return send(res, 200, { guest: guestName(r), via: "voice", text: "", replies: [], heard: false });
        return send(res, 200, { ...(await guestSays(r, heard.text, "voice")), heard: true });
      }
      if (url.pathname === "/webhooks/whatsapp" && req.method === "POST") { // Vonage Messages API, inbound
        const rawBody = await raw(req, 256 * 1024);
        if (!signedByVonage(req.headers.authorization, rawBody, signatureSecret) && !sameSecret(url.searchParams.get("secret"), webhookSecret)) return send(res, 401, { error: "Not signed." });
        let m; try { m = JSON.parse(rawBody.toString("utf8")); } catch { return send(res, 400, { error: "not JSON" }); }
        live ||= start(); const { w, cases } = await live, from = String(m.from || "");
        {
          const said = m.message_type === "reply" ? String(m.reply?.id || "") : m.message_type === "button" ? String(m.button?.payload || "") : "";
          const tapped = said.match(/^(?:settled:)?(done|reject|works|broken):([a-f0-9]{24})$/), byText = !tapped && m.message_type === "text" ? replyAction(m.text) : null;
          let t = tapped && w.tickets.find((x) => x.token === tapped[2]);
          if (!t && byText) t = [...w.tickets].reverse().find((x) => ["open", "claimed", "rejected"].includes(x.status) && sameNumber(x.phone, from));
          const action = tapped ? tapped[1] : byText?.action;
          if (t && action) {
            const isHelper = sameNumber(t.phone, from), isGuest = sameNumber(reservation(w, t.reservation || "")?.guest?.phone, from);
            if ((["done", "reject"].includes(action) && isHelper) || (["works", "broken"].includes(action) && isGuest)) { const out = await ticketStep(w, cases, t, action, { note: byText?.note || "", via: "WhatsApp" }); return send(res, 200, { ok: true, ticket: t.id, ...out }); }
          }
        }
        const r = w.reservations.filter((x) => sameNumber(x.guest?.phone, from)).sort((a, b) => inStay(w, b) - inStay(w, a))[0] || bookingOf(w, cases, { reservation: whatsappGuest }) || bookingOf(w, cases, { case: "S01" });
        let text = m.message_type === "text" ? String(m.text || "") : "", via = "WhatsApp";
        if (m.message_type === "audio" && m.audio?.url && listen && whatsapp) { const voice = await whatsapp.fetchMedia(m.audio.url, 6 * 1024 * 1024), mime = sniffAudio(voice); if (mime) { text = (await listen(voice, mime, { language: hearingLanguage(languageOf(w, r)) })).text; via = "WhatsApp voice"; } }
        if (!r || !text.trim()) return send(res, 200, { ok: true, taken: false });
        const out = await guestSays(r, text, via);
        let sent = { sent: false, reason: "WhatsApp is not set up." };
        if (whatsapp?.ready && out.replies.length) { try { sent = await whatsapp.send(from, out.replies.join("\n\n")); } catch (e) { sent = { sent: false, reason: e.message }; } }
        return send(res, 200, { ok: true, taken: true, guest: out.guest, via, text, replies: out.replies, sent });
      }
      const hk = url.pathname.match(/^\/api\/units\/(unt-[a-f0-9]{6,20})\/(home|home\/spots|home\/contacts|home\/(?:spots|contacts)\/(sp-[a-f0-9]{8})|twin|find|fix|tickets)$/);
      if (hk) {
        live ||= start(); const { w, cases } = await live, u = w.units.find((x) => x.resourceId === hk[1]);
        if (!u) return send(res, 404, { error: "Unknown flat." });
        const guestSide = (hk[2] === "home" && req.method === "GET" && url.searchParams.get("for") === "guest") || ["twin", "fix", "find"].includes(hk[2]);
        if (!(guestSide ? staysIn(me, w, u) : ownsUnit(me, w, u))) return deny(res);
        const figure = () => plans.get(u.resourceId)?.figure || null, kit = () => homes.get(w, u.resourceId);
        const demo = w.reservations.find((r) => r.unitResourceId === u.resourceId && r.added);
        const home = () => ({ unit: u.resourceId, flat: u.name, city: u.city, added: !!u.added, owner: u.owner || null, demo: demo ? { id: demo.resourceId, guest: guestName(demo) } : null, plan: plans.get(u.resourceId)?.source || "schematic", outline: outlineOf(figure() || schematic(u)), kit: kit(), marks: [...landmarks.list(u.resourceId).map(({ id, name, room, x, y, note }) => ({ id, name, room, x, y, note, tagged: true })), ...spotMarks(w, u.resourceId, kit(), figure())], roles: ROLES, suggested: SUGGESTED, tickets: w.tickets.filter((t) => t.unit === u.resourceId) });
        if (hk[2] === "home" && req.method === "GET" && url.searchParams.get("for") === "guest") { // a renter sees the spots, never the contacts
          const placed = new Set(spotMarks(w, u.resourceId, kit(), figure()).map((m) => m.id));
          return send(res, 200, { flat: u.name, fixes: fixesFor(kit()).map(({ id, title, icon, spot }) => ({ id, title, icon, at: spot.name })), spots: [...kit().spots.map(({ id, name, where, note }) => ({ id, name, where, note, guide: placed.has(id) })), ...landmarks.list(u.resourceId).map(({ id, name, note }) => ({ id, name, where: "", note: note || "", guide: true }))] });
        }
        if (hk[2] === "home" && req.method === "GET") return send(res, 200, home());
        if (hk[2] === "home/spots" && req.method === "POST") { homes.addSpot(w, u.resourceId, await body(req)); return send(res, 201, home()); }
        if (hk[2] === "home/contacts" && req.method === "POST") { homes.addContact(w, u.resourceId, await body(req)); return send(res, 201, home()); }
        if (hk[3] && req.method === "DELETE") { const ok = hk[2].startsWith("home/spots") ? homes.removeSpot(w, u.resourceId, hk[3]) : homes.removeContact(w, u.resourceId, hk[3]); return ok ? send(res, 200, home()) : send(res, 404, { error: "Not found." }); }
        if (hk[2] === "tickets" && req.method === "GET") return send(res, 200, { tickets: w.tickets.filter((t) => t.unit === u.resourceId) });
        if (hk[2] === "twin" && req.method === "GET") {
          const { html, scripts } = await buildTwin(walled(figure() || schematic(u)), { labels: true });
          const allow = scripts.map((code) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`).join(" "), { "x-frame-options": _, ...headers } = SECURITY;
          res.writeHead(200, { ...headers, "content-type": TYPES[".html"], "cache-control": "no-store", "content-security-policy": `default-src 'none'; script-src ${allow}; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'` });
          return res.end(html);
        }
        if (hk[2] === "fix" && req.method === "POST") { // "fix it with me": walk to the spot, then one spoken step at a time
          const data = await body(req), f = FIXES[data.fix], have = f && fixesFor(kit()).find((x) => x.id === data.fix), r = data.reservation ? reservation(w, String(data.reservation)) : null;
          if (r && !ownStay(me, w, r)) return deny(res);
          if (!have) return send(res, 404, { error: "This flat has no spot set up for that." });
          const id = `F${String(finds.size + 1).padStart(2, "0")}`;
          finds.set(id, { id, category: "fix", topic: "fix", fixId: data.fix, spotId: have.spot.id, fixSteps: fixSteps(w, u.resourceId, data.fix, have.spot), unit: u.resourceId, unitName: u.name, reservation: r?.resourceId || null, reservations: r ? [r.resourceId] : [], guest: r ? guestName(r) : null, language: r ? (w.languages?.[r.resourceId] || r.guest?.preferredLanguage || "en") : "en", title: `Fix: ${f.title}`, quote: "", status: "open", steps: [], facts: [], evidence: [], timeline: [], flags: {}, vars: {} });
          return send(res, 201, { case: id, guide: `guide.html?case=${id}` });
        }
        if (hk[2] === "find" && req.method === "POST") { // a guide to one spot of the flat, or a walk through it to tag spots with the camera
          const data = await body(req), spot = data.spot ? kit().spots.find((x) => x.id === data.spot) || landmarks.list(u.resourceId).find((x) => x.id === data.spot) : null, r = data.reservation ? reservation(w, String(data.reservation)) : null;
          if (r && !ownStay(me, w, r)) return deny(res);
          if (data.spot && !spot) return send(res, 404, { error: "That spot is not in this flat." });
          const id = `F${String(finds.size + 1).padStart(2, "0")}`;
          finds.set(id, { id, category: "find", topic: "find", spotId: spot?.id || null, unit: u.resourceId, unitName: u.name, reservation: r?.resourceId || null, reservations: r ? [r.resourceId] : [], guest: r ? guestName(r) : null, language: r ? (w.languages?.[r.resourceId] || r.guest?.preferredLanguage || "en") : "en", title: spot ? `Find: ${spot.name}` : `Walk ${u.name}`, quote: "", status: "open", steps: [], facts: [], evidence: [], timeline: [], flags: {}, vars: {} });
          return send(res, 201, { case: id, guide: `guide.html?case=${id}` });
        }
        return send(res, 405, { error: "This method is not supported here." });
      }
      const wm = url.pathname.match(/^\/api\/units\/(unt-[a-f0-9]{6,20})\/worldmap$/); // the AR world map of a scanned flat, kept for the phones that are guided there
      if (wm) {
        const dir = join(placesDir, wm[1]), file = join(dir, "worldmap.bin");
        if (req.method === "PUT") { const buf = await raw(req, 60 * 1024 * 1024); if (buf.length < 16) return send(res, 400, { error: "The world map is empty." }); mkdirSync(dir, { recursive: true }); writeFileSync(file, buf); return send(res, 201, { bytes: buf.length }); }
        if (req.method === "GET") { if (!existsSync(file)) return send(res, 404, { error: "No world map was saved for this flat." }); const buf = readFileSync(file); res.writeHead(200, { ...SECURITY, "content-type": "application/octet-stream", "cache-control": "no-store", "content-length": buf.length }); return res.end(buf); }
        return send(res, 405, { error: "This method is not supported here." });
      }
      const pl = url.pathname.match(/^\/api\/units\/(unt-[a-f0-9]{6,20})\/(plan|scan|plan\/room)$/);
      if (pl) {
        live ||= start(); const { w } = await live, u = w.units.find((x) => x.resourceId === pl[1]);
        if (!u) return send(res, 404, { error: "Unknown flat." });
        if (!(req.method === "GET" ? staysIn(me, w, u) : ownsUnit(me, w, u))) return deny(res);
        const show = (plan, status = 200) => send(res, status, plan ? { has: true, unit: u.name, source: plan.source, info: plan.info || null, rooms: roomsOf(plan.figure), outline: outlineOf(plan.figure) } : { has: false, unit: u.name, source: "schematic" });
        if (pl[2] === "plan" && req.method === "GET") return show(plans.get(u.resourceId));
        if (pl[2] === "plan" && req.method === "DELETE") { plans.clear(u.resourceId); return show(null); }
        if (pl[2] === "scan" && req.method === "POST") { // a 3D scan of the flat (OBJ or PLY from a scanner app): the model is in real metres
          const up = url.searchParams.get("up"), { figure, info } = scanFigure(await raw(req, SCAN_MAX), { up: ["x", "y", "z"].includes(up) ? up : null, title: u.name });
          nameRooms(figure, url.searchParams.get("rooms"));
          return show(plans.set(u.resourceId, { figure, source: "scan", info }), 201);
        }
        if (pl[2] === "plan" && req.method === "POST") { // a flat picture of the floor plan: traced by the vector model, rooms found on the lines
          if (!vectorise) return send(res, 503, { error: "The vector model is not set up on this server." });
          const buf = await raw(req, 12 * 1024 * 1024), mime = sniff(buf);
          if (!mime) return send(res, 415, { error: "Please send the plan as a JPEG, PNG or WebP picture." });
          const traced = svgPolygons(await vectorise(`data:${mime};base64,${buf.toString("base64")}`, { unit: u.resourceId }));
          const figure = planFigure({ ...traced, rooms: findRooms(traced), widthMetres: Math.min(200, Math.max(1, Number(url.searchParams.get("width")) || 10)), title: u.name });
          nameRooms(figure, url.searchParams.get("rooms"));
          return show(plans.set(u.resourceId, { figure, source: "plan photo" }), 201);
        }
        if (pl[2] === "plan/room" && req.method === "POST") { // a scan has no room names, and pins are placed by them
          const plan = plans.get(u.resourceId), data = await body(req), name = String(data.name ?? "").replace(/[<>\u0000-\u001f]/g, "").trim().slice(0, 40), part = plan?.figure.parts.find((x) => x.id === data.id && x.id !== "base");
          if (!plan) return send(res, 404, { error: "This flat has no plan yet." });
          if (!part || !name) return send(res, 400, { error: "Give a room of this plan and a name for it." });
          part.name = name; return show(plans.set(u.resourceId, plan));
        }
        return send(res, 405, { error: "This method is not supported here." });
      }
      const approve = url.pathname.match(/^\/api\/cases\/(C\d{2,3})\/approve$/);
      if (approve && req.method === "POST") {
        live ||= start(); const { w, cases } = await live, c = cases.find((x) => x.id === approve[1]), data = await body(req);
        const s = c?.steps.find((x) => x.id === String(data.step || "") && x.kind === "person" && x.state === "waiting");
        if (!s) return send(res, 404, { error: "No decision is waiting there." });
        const from = w.log.length; approveStep(w, c, s, "person");
        work(w, c, { autopilot: false }); await localise(w, write); await after(w, cases, from);
        return send(res, 200, board(w, cases));
      }
      // ---- the on-site guide: where to go in the flat, what to do there, and the photo that proves it ----
      const g = url.pathname.match(/^\/api\/cases\/(C\d{2,3}|S\d{2}|F\d{2,4})\/(guide|ask|language|speak|twin|see|tag|position|position\/events|fix\/result|guide\/([a-z0-9-]{1,40})\/(photo|done))$/);
      if (g) {
        live ||= start(); const { w, cases } = await live, c = caseOf(cases, g[1]);
        if (!c) return send(res, 404, { error: "Unknown case." });
        if (!caseFor(me, w, c)) return deny(res);
        const state = (guideState[c.id] ||= {}), marks = () => [...landmarks.list(c.unit), ...spotMarks(w, c.unit, homes.get(w, c.unit), plans.get(c.unit)?.figure || null)], figureOf = () => plans.get(c.unit)?.figure || null, guide = guideFor(w, c, state, marks(), figureOf()), where = () => positions.get(c.id).last;
        const routeOf = (g, p) => { const n = navigation(g, p); return n ? { points: n.points, metres: n.metres, steps: n.steps, turn: n.turn, arrived: n.arrived, rooms: n.rooms } : null; };
        const view = () => { const { figure, ...rest } = guideFor(w, c, state, marks(), figureOf()); return { ...rest, plan: plans.get(c.unit)?.source || "schematic", unitId: c.unit, title: c.title, category: c.category, guest: c.guest, language: c.language, locale: LOCALE[c.language] || LOCALE.en, languageName: nameOf(c.language) || "English", position: where(), route: routeOf(guideFor(w, c, state, marks(), figureOf()), where()), say: direction(guideFor(w, c, state, marks(), figureOf()), where()) }; };
        const viewL = async () => { const v = view(); return { ...v, ...(await sayIn(w, c, guide, v.say)) }; };
        if (g[2] === "guide" && req.method === "GET") return send(res, 200, await viewL());
        if (g[2] === "twin" && req.method === "GET") { // the flat in 3D, as its own page for a frame; pins and the live position are sent to it by the host page
          const { html, scripts } = await buildTwin(walled(guide.figure), { labels: true });
          const allow = scripts.map((code) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`).join(" "), { "x-frame-options": _, ...headers } = SECURITY;
          res.writeHead(200, { ...headers, "content-type": TYPES[".html"], "cache-control": "no-store", "content-security-policy": `default-src 'none'; script-src ${allow}; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'` });
          return res.end(html);
        }
        if (g[2] === "speak" && req.method === "GET") { // the instruction as speech, in the guest's language
          if (!speak) return send(res, 503, { error: "Text to speech is not set up on this server." });
          const v = await viewL();
          // Gradium speaks five languages; for the others the phone reads it with its own voice for that language
          if (!SPOKEN_BY_SERVER.has(v.sayLanguage || "en")) return send(res, 409, { error: "Spoken by the phone in this language.", locale: v.sayLocale });
          const audio = await speak(v.say);
          res.writeHead(200, { ...SECURITY, "content-type": audio.mime, "cache-control": "no-store", "content-length": audio.audio.length }); return res.end(audio.audio);
        }
        if (g[2] === "position/events" && req.method === "GET") {
          res.writeHead(200, { ...SECURITY, "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
          const push = async (p) => { const now = guideFor(w, c, state, marks(), figureOf()), told = await sayIn(w, c, now, direction(now, p)); if (!res.writableEnded) res.write(`data: ${JSON.stringify({ position: p, route: routeOf(now, p), ...told })}\n\n`); };
          push(where()); const stop = positions.subscribe(c.id, push); req.on("close", stop); return;
        }
        if (g[2] === "language" && req.method === "POST") { // the guest picks the language to be guided in
          const data = await body(req), lang = String(data.language || "");
          if (!isLanguage(lang)) return send(res, 400, { error: "Unknown language." });
          c.language = lang; if (c.reservation) (w.languages ||= {})[c.reservation] = lang;
          return send(res, 200, await viewL());
        }
        if (g[2] === "ask" && req.method === "POST") { // the voice agent: something said while being guided
          const data = await body(req), text = String(data.text || "").trim().slice(0, 300);
          if (!text) return send(res, 400, { error: "Nothing was said." });
          const now = guideFor(w, c, state, marks(), figureOf()), [a, spoken] = await Promise.all([ask({ guide: now, position: where(), text, decide }), detectLanguage(text, decide)]);
          if (spoken && spoken !== c.language) { c.language = spoken; if (c.reservation) (w.languages ||= {})[c.reservation] = spoken; }   // the guest switched language: answer in that one
          if (a.moveTo) { const p = placeAt(now, { pin: a.moveTo, source: "tap" }); if (p) positions.set(c.id, { ...p, heading_deg: where()?.heading_deg ?? null, reason: `said: "${text.slice(0, 60)}"` }); }
          if (a.room) { const heard = await roomSaid({ guide: now, text, decide }); if (heard) { const p = placeAt(now, { room: heard.room, source: "tap" }); if (p) positions.set(c.id, { ...p, reason: `heard: "${text.slice(0, 60)}"` }); } const v = await viewL(); return send(res, 200, { ...v, intent: "room", heard: !!heard, answer: heard ? v.say : (await sayIn(w, c, now, "I could not tell the room from that. Which room are you in?")).say }); }
          const [told, v] = await Promise.all([sayIn(w, c, now, a.say), viewL()]);   // both translations at once
          return send(res, 200, { ...v, intent: a.intent, look: !!a.look, answer: told.say || a.say, ...(told.say ? { say: told.say, sayLanguage: told.sayLanguage } : {}) });
        }
        if (g[2] === "see" && req.method === "POST") { // one frame of the live camera
          const buf = await raw(req, 2 * 1024 * 1024), mime = sniff(buf);
          if (!mime) return send(res, 415, { error: "Please send a JPEG, PNG or WebP frame." });
          const refPhotos = landmarks.list(c.unit).slice(-5).map((mark) => ({ mark, name: mark.name, buf: landmarks.photo(c.unit, mark.photo) })).filter((r) => r.buf);
          const t0 = Date.now(), look = await see({ buf, mime, guide, refPhotos, decide, near: where()?.room || null }), p = steady(c.id, look), heading = Number(url.searchParams.get("heading"));
          if (p) positions.set(c.id, { ...p, heading_deg: Number.isFinite(heading) ? heading : null });
          logLook({ at: new Date().toISOString(), case: c.id, unit: guide.unit, bytes: buf.length, ms: Date.now() - t0, rooms: look.rooms, room: look.room, sure: look.sure, visible: look.visible, match: look.match, refs: refPhotos.length, moved: !!p, to: p ? p.roomName : null, reason: look.position?.reason || null });
          return send(res, 200, { ...(await viewL()), seen: { room: look.room, sure: look.sure, visible: look.visible, match: look.match, moved: !!p } });
        }
        if (g[2] === "tag" && req.method === "POST") { // "this spot is the fuse box": a name, the place, a reference photo
          const name = String(url.searchParams.get("name") || "").trim().slice(0, 60), at = where();
          if (!name) return send(res, 400, { error: "Give the spot a name." });
          if (!at) return send(res, 400, { error: "First show where you are on the plan, then tag the spot." });
          const buf = await raw(req, 2 * 1024 * 1024);
          if (sniff(buf) !== "image/jpeg") return send(res, 415, { error: "Please send a JPEG frame." });
          const mark = landmarks.add(c.unit, { name, room: at.room, x: at.x, y: at.y, note: url.searchParams.get("note"), buf });
          return send(res, 201, { ...(await viewL()), tagged: { id: mark.id, name: mark.name, room: at.roomName } });
        }
        if (g[2] === "position" && req.method === "POST") {
          const data = await body(req);
          let spot = { x: Number(data.x), y: Number(data.y), heading_deg: data.heading_deg == null ? null : Number(data.heading_deg), room: data.room ? String(data.room).slice(0, 60) : null, pin: data.pin ? String(data.pin).slice(0, 60) : null, source: ["tap", "sensors", "room", "photo", "xr", "camera"].includes(data.source) ? data.source : "tap" };
          let heard = null;
          if (data.said) { heard = await roomSaid({ guide, text: String(data.said).slice(0, 400), decide }); if (!heard) return send(res, 200, { ...(await viewL()), heard: null }); spot = { room: heard.room, source: "said" }; }
          const p = placeAt(guide, spot);
          if (!p) return send(res, 400, { error: "That place is not on the plan." });
          positions.set(c.id, { ...p, reason: data.said ? `heard: "${String(data.said).slice(0, 80)}"` : spot.source });
          return send(res, 200, { ...(await viewL()), heard });
        }
        if (g[4] === "done" && req.method === "POST") { // "done": the step is behind them, the next one is said
          const task = guide.tasks.find((t) => t.id === g[3]);
          if (!task) return send(res, 404, { error: "There is no such step." });
          state[task.id] = { done: true, at: new Date().toISOString() };
          if (!where() || where().room !== task.room) positions.set(c.id, { ...placeAt(guide, { pin: task.pin, source: "room" }), reason: "at the spot" });
          c.timeline.push({ at: w.now, kind: "step", by: c.guest || "guest", text: `Done: ${task.say}` });
          return send(res, 200, await viewL());
        }
        if (g[2] === "fix/result" && req.method === "POST") { // the end of a fix: it works, or the team takes over with what was tried
          const data = await body(req);
          if (c.category !== "fix") return send(res, 400, { error: "This is not a fix." });
          if (data.worked === true) { c.status = "done"; return send(res, 200, { worked: true, say: "Great, it works again. Enjoy your stay." }); }
          const r = c.reservation && reservation(w, c.reservation);
          if (!r) return send(res, 400, { error: "No stay is linked to this fix." });
          const out = await guestSays(r, fixReport(c.fixId, c.fixSteps), "fix guide"), ids = new Set((out.cases || []).map((x) => x.id));
          const notified = w.tickets.filter((t) => ids.has(t.caseId)).map(({ to, role, via }) => ({ to, role: ROLES[role], via }));
          return send(res, 200, { worked: false, replies: out.replies, cases: out.cases, notified, say: notified[0] ? `I have asked ${notified[0].to} to come. You will hear from us shortly.` : (out.replies[0] || "The team has it now. You will hear from us shortly.") });
        }
        if (g[3] && g[4] === "photo" && req.method === "POST") {
          const task = guide.tasks.find((t) => t.id === g[3]);
          if (!task?.photo) return send(res, 404, { error: "No photo is asked for there." });
          const buf = await raw(req, 12 * 1024 * 1024), mime = sniff(buf);
          if (!mime) return send(res, 415, { error: "Please send a JPEG, PNG or WebP photo." });
          const result = await checkPhoto({ buf, mime, task, decide });
          state[task.id] = { ...result, at: new Date().toISOString() };
          positions.set(c.id, { ...placeAt(guide, { pin: task.pin, source: "photo" }), reason: `photo: ${task.pinName}` });
          c.timeline.push({ at: w.now, kind: result.done ? "proof photo" : "photo rejected", by: task.who, text: result.done ? `${task.pinName}: photo accepted.` : `${task.pinName}: ${result.problems.join(", ")}.` });
          if (result.done) c.evidence.push({ about: "photo", text: `${task.photo.ask}: accepted (${result.score})` });
          return send(res, 200, { ...(await viewL()), result });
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
  const caselog = createCaseLog({ clickhouseUrl: fake ? "" : process.env.CLICKHOUSE_URL || "", user: process.env.CLICKHOUSE_USER || "default", password: process.env.CLICKHOUSE_PASSWORD || "" });
  const lookup = createLookup({ apiKey: fake ? "" : process.env.TAVILY_API_KEY || "" });
  const decide = fake ? (await import("./test/fake.mjs")).fakeDecide : createDecider({ apiKey: process.env.GEMINI_API_KEY, onCall: (row) => caselog.call(row) }).decide;
  const port = Number(process.env.PORT) || 8788, host = process.env.HOST || "127.0.0.1";
  process.on("unhandledRejection", (e) => console.error("Background job failed:", e?.message || e));
  const write = fake ? null : createWriter({ generate: createGenerator({ apiKey: process.env.GEMINI_API_KEY }).generate });
  const env = process.env, voice = env.GRADIUM_API_KEY && !fake ? { listen: createListener({ apiKey: env.GRADIUM_API_KEY }).listen, speak: createSpeaker({ apiKey: env.GRADIUM_API_KEY }).speak } : {};
  const whatsapp = createWhatsApp({ apiKey: env.VONAGE_API_KEY, apiSecret: env.VONAGE_API_SECRET, from: env.VONAGE_WHATSAPP_NUMBER });
  // with a WhatsApp gateway in front of a shared sandbox: every number Settled writes to is announced, so replies come back here
  if (env.GATEWAY_URL && env.GATEWAY_SECRET) for (const k of ["send", "sendButtons", "sendImage"]) {
    const plain = whatsapp[k];
    whatsapp[k] = async (to, ...rest) => { const out = await plain(to, ...rest); if (out?.sent) fetch(`${env.GATEWAY_URL.replace(/\/$/, "")}/claim`, { method: "POST", headers: { "content-type": "application/json", "x-gateway-secret": env.GATEWAY_SECRET }, body: JSON.stringify({ app: "settled", phone: to, id: out.id || null }), signal: AbortSignal.timeout(5000) }).catch(() => {}); return out; };
  }
  const sms = createSms({ apiKey: fake ? "" : env.VONAGE_API_KEY, apiSecret: env.VONAGE_API_SECRET, from: env.VONAGE_SMS_FROM || "Settled" }), verify = createVerify({ apiKey: fake ? "" : env.VONAGE_API_KEY, apiSecret: env.VONAGE_API_SECRET });
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { caselog.flush().finally(() => process.exit(0)); });
  createServer(createApp({ decide, write, ...voice, whatsapp, sms, verify, caselog, lookup, trustProxy: process.env.TRUST_PROXY === "1", publicUrl: env.PUBLIC_URL || "", vectorise: env.F13_BASE_URL && env.F13_API_KEY && !fake ? nodeVectoriser(env).vectorise : null, signatureSecret: env.VONAGE_SIGNATURE_SECRET || "", webhookSecret: env.WEBHOOK_SECRET || "", whatsappGuest: env.WHATSAPP_GUEST || "" })).listen(port, host, () => console.log(`Settled is on http://localhost:${port}${fake ? " (stand-in reader)" : ""}`));
}
