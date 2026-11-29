// The apps of the three people outside the team desk: the guest, the owner, and whoever is on site.
// Each page asks the server for its own cut of the cases and refreshes while it is open.
import { $, el, api } from "./dom.js";

const role = document.body.dataset.role, q = new URLSearchParams(location.search);
const nice = (date) => new Date(`${date}T12:00:00Z`).toUTCString().slice(0, 11).replace(",", "");
const stateWord = { done: "Done", waiting: "In progress", open: "Next" };
let busy = false;

// ---------- guest ----------
async function guest() {
  const r = q.get("r") || "", v = await api(`api/me/guest?r=${encodeURIComponent(r)}`);
  $("role").textContent = "Guest";
  const say = async (text) => { if (busy || !text.trim()) return; busy = true; try { await api("api/guest/message", { method: "POST", json: { reservation: r, text } }); } finally { busy = false; } await guest(); scrollTo(0, document.body.scrollHeight); };
  const open = v.problems.filter((p) => p.status !== "done"), settled = v.problems.filter((p) => p.status === "done");
  let lastDay = "";
  $("app").replaceChildren(...[
    el("h1", { class: "hello" }, `Hi ${v.first}`, el("small", { text: `${v.flat} · ${nice(v.from)} to ${nice(v.to)} · ${v.state === "staying" ? `check-out ${v.checkOut}` : v.state === "before" ? `check-in from ${v.checkIn}` : "your stay has ended"}` })),
    open.map((p) => el("section", { class: "card dark" }, el("h2", { text: "We are on it" }), el("div", { class: "ptitle", text: p.title }), el("div", { class: "pstate", text: p.steps.some((s) => s.state === "waiting") ? "Here is where it stands. You do not need to ask again." : "We have what we need and are working on it." }),
      p.steps.map((s) => el("div", { class: "gs", "data-s": s.state }, el("i"), el("span", null, s.text, s.note ? el("small", { text: s.note }) : s.state === "waiting" ? el("small", { text: "Waiting for their answer" }) : null))),
      el("div", { class: "acts" }, p.guide ? el("a", { class: "btn", href: `guide.html?case=${encodeURIComponent(p.id)}`, text: `Show me: ${p.guide.ask.toLowerCase()}` }) : null,
        p.canConfirm ? el("button", { class: "btn", type: "button", text: "It works now", onclick: () => say("It works again now, thank you.") }) : null, p.canConfirm ? el("button", { class: "btn soft", type: "button", text: "Still not working", onclick: () => say("It is still not working.") }) : null))),
    settled.map((p) => el("section", { class: "card ok" }, el("h2", { text: "Settled" }), el("div", { class: "ptitle", text: p.title }), el("div", { class: "quiet", text: "Closed because you confirmed it. Write to us if it comes back." }))),
    v.state !== "after" && v.wayIn.length ? el("section", { class: "card" }, el("h2", { text: v.state === "before" ? "Getting in" : "Your flat" }), el("div", { class: "quiet", text: v.where }), v.wayIn.map((s) => el("div", { class: "step-in" }, el("b", { text: `${s.name}. ` }), s.how))) : null,
    el("section", { class: "card" }, el("h2", { text: "Messages" }), el("div", { class: "chat" }, v.thread.map((m) => { const sep = m.day !== lastDay ? el("div", { class: "daysep", text: nice(m.day) }) : null; lastDay = m.day; return [sep, el("div", { class: `msg${m.mine ? " out" : ""}` }, el("span", { class: "by", text: `${m.who} · ${m.time}` }), m.text)]; }))),
    !open.length ? el("div", { class: "chips" }, ["The heating is not working", "I cannot get in", "The wifi does not work", "Can I check out later?"].map((t) => el("button", { class: "chip", type: "button", text: t, onclick: () => say(t) }))) : null,
    el("form", { class: "composer", onsubmit: (e) => { e.preventDefault(); const i = e.currentTarget.querySelector("input"), t = i.value; i.value = ""; say(t); } }, el("input", { type: "text", placeholder: "Write to us, in any language", maxlength: "600", "aria-label": "Your message" }), el("button", { class: "btn", type: "submit", text: "Send" })),
  ].flat(Infinity).filter(Boolean));
}

// ---------- owner ----------
async function owner(view) {
  const name = q.get("name") || "", v = view || await api(`api/me/owner?name=${encodeURIComponent(name)}`);
  $("role").textContent = "Owner"; $("app").classList.add("wide");
  const answer = async (a, yes) => owner(await api("api/me/owner/answer", { method: "POST", json: { owner: name, case: a.case, step: a.step, yes } }));
  $("app").replaceChildren(...[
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
    el("h1", { class: "hello" }, v.name, el("small", { text: v.about })),
    el("section", { class: "card" }, el("h2", { text: v.tasks.length ? "To do on site" : "Nothing to do on site right now" }), v.tasks.map((t) => el("div", { class: "task" }, el("div", { class: "n" }, el("span", { class: `dot ${t.urgency}` }), ` ${t.flat} · ${t.at}, ${t.room}`), el("div", { class: "d", text: t.say }), t.photo ? el("div", { class: "quiet", text: `Proof: ${t.photo.toLowerCase()}` }) : null, el("a", { class: "btn", href: `guide.html?case=${encodeURIComponent(t.case)}`, text: "Take me there" })))),
    v.jobs.length ? el("section", { class: "card" }, el("h2", { text: "Your plan" }), v.jobs.map((j) => el("div", { class: "logl" }, el("b", { text: `${nice(j.date)} ${j.time || ""}` }), `${j.flat}: ${j.name}`))) : null,
  ].flat(Infinity).filter(Boolean));
}

const run = { guest, owner, field }[role];
try { await run(); setInterval(() => { if (!busy && document.visibilityState === "visible" && !document.activeElement?.matches("input")) run().catch(() => {}); }, 6000); }
catch (e) { $("app").replaceChildren(el("p", { class: "quiet", text: e.message })); }
