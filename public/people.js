// The apps of the three people outside the team desk: the guest, the owner, and whoever is on site.
// Each page asks the server for its own cut of the cases and refreshes while it is open.
import { $, el, api } from "./dom.js";
import { record, play, stopPlaying } from "./audio.js";

const role = document.body.dataset.role, q = new URLSearchParams(location.search);
const nice = (date) => new Date(`${date}T12:00:00Z`).toUTCString().slice(0, 11).replace(",", "");
const stateWord = { done: "Done", waiting: "In progress", open: "Next" };
let busy = false;

// ---------- voice: one way to speak and one way to listen, used by every screen ----------
let saidLast = "";
async function speakOut(text) {
  if (!text) return;
  saidLast = text; stopPlaying();
  try { const r = await fetch("api/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }); if (!r.ok) throw new Error("no voice"); await play(await r.blob()); }
  catch { if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(text); speechSynthesis.cancel(); speechSynthesis.speak(u); } }
}

// ---------- guest: voice first. One button to talk, one sentence back, three things it can show. ----------
let orb = "idle", caption = "", recording = null, sheet = false;
async function guest(fresh = null) {
  const r = q.get("r") || "", v = await api(`api/me/guest?r=${encodeURIComponent(r)}`);
  $("role").textContent = "Guest"; $("app").classList.add("voice");
  const open = v.problems.filter((p) => p.status !== "done"), p = open[0] || null, settled = v.problems.find((x) => x.status === "done");
  const lastFromUs = [...v.thread].reverse().find((m) => !m.mine);
  if (!caption) caption = p ? `${p.title}. ${p.steps.find((s) => s.state === "waiting")?.text || "We are on it"}.` : v.state === "before" ? `Welcome, ${v.first}. Your flat is ready from ${v.checkIn}. Ask me anything.` : `Hi ${v.first}. Is everything all right in the flat?`;
  const heard = async (send) => {
    busy = true; orb = "thinking"; paint();
    try { const res = await send(); if (res.heard === false) caption = "I did not catch that. Tap and say it once more."; else { caption = (res.replies || []).at(-1) || lastFromUs?.text || "Thank you. I am on it."; } }
    catch (e) { caption = e.message; }
    busy = false; orb = "speaking"; await guest(true); await speakOut(caption); orb = "idle"; await guest(true); // the newest state, not the one from before the answer
  };
  const say = (text) => heard(() => api("api/guest/message", { method: "POST", json: { reservation: r, text } }));
  const talk = async () => {
    if (orb === "thinking") return;
    if (orb === "listening" && recording) { const rec = recording; recording = null; const wav = await rec.stop(); return heard(() => api(`api/guest/voice?reservation=${encodeURIComponent(r)}`, { method: "POST", body: wav, type: "audio/wav" })); }
    stopPlaying();
    try { recording = await record(); orb = "listening"; paint(); } catch { caption = "The microphone is not available here. Type below instead."; sheet = true; paint(); }
  };
  function paint() {
    const label = { idle: "Tap and tell me", listening: "Listening. Tap when you are done", thinking: "One moment", speaking: "" }[orb];
    $("app").replaceChildren(...[
      el("div", { class: "vtop" }, el("div", { class: "vname", text: `Hi ${v.first}` }), el("div", { class: "vflat", text: `${v.flat} · until ${nice(v.to)}` })),
      el("button", { class: "orb", type: "button", "data-state": orb, "aria-label": label || "Speaking", onclick: talk }, el("span", { class: "ring" }), el("span", { class: "core" })),
      el("div", { class: "vlabel", text: label }),
      el("p", { class: "vcaption", "aria-live": "polite", text: caption }),
      p ? el("section", { class: "vcase" }, el("div", { class: "vct" }, el("span", { class: "vdots" }, p.steps.map((s) => el("i", { "data-s": s.state }))), p.title),
        el("div", { class: "vcs", text: p.steps.find((s) => s.state === "waiting")?.text || p.steps.find((s) => s.state === "open")?.text || "" }),
        p.canConfirm ? el("div", { class: "vbtns" }, el("button", { class: "vyes", type: "button", text: "It works now", onclick: () => say("It works again now, thank you.") }), el("button", { class: "vno", type: "button", text: "Still not working", onclick: () => say("It is still not working.") })) : null) : null,
      !p && settled ? el("section", { class: "vcase ok" }, el("div", { class: "vct", text: `Settled: ${settled.title}` }), el("div", { class: "vcs", text: "Closed because you confirmed it." })) : null,
      el("div", { class: "vtiles" },
        p?.guide ? el("a", { class: "vtile", href: `guide.html?case=${encodeURIComponent(p.id)}` }, el("b", { text: "Show me" }), el("span", { text: `Camera guide to the ${p.guide.ask.toLowerCase()}` })) : null,
        p ? el("a", { class: "vtile", href: `api/cases/${encodeURIComponent(p.id)}/twin`, target: "_blank", rel: "noopener" }, el("b", { text: "My flat" }), el("span", { text: "The flat in 3D" })) : null,
        el("button", { class: "vtile", type: "button", onclick: () => { caption = v.wayIn.map((s) => `${s.name}: ${s.how}`).join(" ") || v.where; paint(); speakOut(caption); } }, el("b", { text: "Getting in" }), el("span", { text: "Hear how the doors open" })),
        el("button", { class: "vtile", type: "button", onclick: () => { sheet = !sheet; paint(); } }, el("b", { text: sheet ? "Hide messages" : "Messages" }), el("span", { text: "Read or type" }))),
      sheet ? el("section", { class: "vsheet" }, v.thread.slice(-8).map((m) => el("div", { class: `msg${m.mine ? " out" : ""}` }, el("span", { class: "by", text: `${m.who} · ${m.time}` }), m.text)),
        el("form", { class: "composer", onsubmit: (e) => { e.preventDefault(); const i = e.currentTarget.querySelector("input"), t = i.value.trim(); i.value = ""; if (t) say(t); } }, el("input", { type: "text", placeholder: "Type instead", maxlength: "600", "aria-label": "Your message" }), el("button", { class: "btn", type: "submit", text: "Send" }))) : null,
    ].flat(Infinity).filter(Boolean));
  }
  paint();
}

// ---------- owner ----------
async function owner(view) {
  const name = q.get("name") || "", v = view || await api(`api/me/owner?name=${encodeURIComponent(name)}`);
  $("role").textContent = "Owner"; $("app").classList.add("wide");
  const answer = async (a, yes) => owner(await api("api/me/owner/answer", { method: "POST", json: { owner: name, case: a.case, step: a.step, yes } }));
  $("app").replaceChildren(...[
    v.asks.length ? el("button", { class: "readme", type: "button", text: "Read it to me", onclick: () => speakOut(v.asks.map((a) => `${a.flat}. ${a.title}. ${a.question}`).join(" ")) }) : null,
    el("h1", { class: "hello" }, v.owner, el("small", { text: `${v.flats.length} flat${v.flats.length > 1 ? "s" : ""} with Arbio${v.asks.length ? ` · ${v.asks.length} thing${v.asks.length > 1 ? "s" : ""} waiting for your answer` : " · nothing needs you right now"}` })),
    v.asks.length ? el("section", { class: "card dark" }, el("h2", { text: "Needs your answer" }), v.asks.map((a) => el("div", { class: "ask" }, el("div", { class: "pstate", text: `${a.flat} · ${a.title} · asked at ${a.since}` }), el("div", { class: "q", text: a.question }), a.why.map((w) => el("div", { class: "w", text: w })),
      el("div", { class: "acts" }, el("button", { class: "btn", type: "button", text: "I agree", onclick: () => answer(a, true) }), el("button", { class: "btn soft", type: "button", text: "I do not agree", onclick: () => answer(a, false) }))))) : null,
    el("section", { class: "card" }, el("h2", { text: "Your flats" }), v.flats.map((f) => el("div", { class: "flatc" }, el("span", { class: "n", text: f.name }), el("span", { class: `s${f.state === "all fine" ? "" : f.state === "not fit to let" ? " bad" : " warn"}`, text: f.state }),
      el("span", { class: "d", text: `${f.guest ? "Guest: " + f.guest : "Empty now"}${f.next ? " · next: " + f.next : ""}` }), f.open.map((c) => el("span", { class: "d", text: `Open: ${c.title}. ${c.verdict}` })), f.repairs[0] ? el("span", { class: "d", text: `Last repair: ${f.repairs[0].name} (${f.repairs[0].status}${f.repairs[0].date ? ", " + f.repairs[0].date : ""})` }) : null,
))),
    v.log.length ? el("section", { class: "card" }, el("h2", { text: "What happened" }), v.log.map((l) => el("div", { class: "logl" }, el("b", { text: l.time }), `${l.flat}: ${l.text}`))) : null,
  ].flat(Infinity).filter(Boolean));
}

// ---------- on site ----------
async function field() {
  const name = q.get("name") || "", v = await api(`api/me/field?name=${encodeURIComponent(name)}`);
  $("role").textContent = v.role;
  $("app").replaceChildren(...[
    v.tasks.length ? el("button", { class: "readme", type: "button", text: "Read my next task", onclick: () => speakOut(`${v.tasks[0].flat}. ${v.tasks[0].say}`) }) : null,
    el("h1", { class: "hello" }, v.name, el("small", { text: v.about })),
    el("section", { class: "card" }, el("h2", { text: v.tasks.length ? "To do on site" : "Nothing to do on site right now" }), v.tasks.map((t) => el("div", { class: "task" }, el("div", { class: "n" }, el("span", { class: `dot ${t.urgency}` }), ` ${t.flat} · ${t.at}, ${t.room}`), el("div", { class: "d", text: t.say }), t.photo ? el("div", { class: "quiet", text: `Proof: ${t.photo.toLowerCase()}` }) : null, el("a", { class: "btn", href: `guide.html?case=${encodeURIComponent(t.case)}`, text: "Take me there" })))),
    v.jobs.length ? el("section", { class: "card" }, el("h2", { text: "Your plan" }), v.jobs.map((j) => el("div", { class: "logl" }, el("b", { text: `${nice(j.date)} ${j.time || ""}` }), `${j.flat}: ${j.name}`))) : null,
  ].flat(Infinity).filter(Boolean));
}

const run = { guest, owner, field }[role];
try { await run(); setInterval(() => { if (!busy && orb === "idle" && document.visibilityState === "visible" && !document.activeElement?.matches("input")) run().catch(() => {}); }, 6000); }
catch (e) { $("app").replaceChildren(el("p", { class: "quiet", text: e.message })); }
