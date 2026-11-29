// The board: every open guest problem, what is still missing before it is settled, and the day replayed.
// "Play the day" runs Arbio's events in order. Decisions are approved as recommended during the replay;
// on the live board (before pressing play) a person approves them with a tap.
import { $, el, api } from "./dom.js";

const hhmm = (iso) => new Date(new Date(iso).getTime() + 3600e3).toISOString().slice(11, 16);
const dayOf = (iso) => new Date(new Date(iso).getTime() + 3600e3).toUTCString().slice(0, 11).replace(",", "");
let boardNow = null, replay = null, at = -1, timer = 0, playing = false, openId = null, before = new Map();

function count(cls, n, text) { return el("div", { class: `count ${cls}` }, el("b", { text: String(n) }), el("span", { text })); }

function render(b, changedIds = new Set()) {
  boardNow = b;
  $("time").textContent = b.clock.slice(11); $("day").textContent = dayOf(b.now);
  $("counts").replaceChildren(count("", b.counts.open, "open cases"), count("good", b.counts.done, "settled, with proof"), count("found", b.counts.proactive, "found in the data before anyone wrote"), playing || at >= 0 ? count("you", b.counts.actions, "things done without a person: messages, jobs, calls, holds") : count("you", b.counts.needsPerson, "decisions waiting for a person"));
  $("cases").replaceChildren(...b.cases.map((c) => {
    const card = el("button", { class: `case-card${changedIds.has(c.id) ? " changed" : ""}`, type: "button", "data-urgency": c.urgency, "data-status": c.status, "data-on": c.id === openId ? "1" : "", onclick: () => { openId = c.id; render(boardNow); } },
      el("div", { class: "meta" }, c.status === "done" ? el("span", { class: "pill ok", text: "settled" }) : el("span", { class: `pill ${c.urgency}`, text: c.urgency }), c.proactive ? el("span", { class: "pill found", text: "found in the data" }) : null, c.needsPerson.length ? el("span", { class: "pill you", text: "needs you" }) : null, c.conflict ? el("span", { class: "pill clash", text: "said fixed, is not" }) : null, c.links.length ? el("span", { class: "pill", text: "same building" }) : null),
      el("div", { class: "t", text: c.title }), el("div", { class: "who", text: [c.unit, c.guest].filter(Boolean).join(" · ") }),
      el("div", { class: "dots" }, c.steps.map((s) => el("i", { "data-s": s.state, "data-k": s.kind, title: s.text }))), el("div", { class: "v", text: c.verdict }));
    return card;
  }));
  const c = b.cases.find((x) => x.id === openId);
  $("detail").hidden = !c; document.querySelector(".grid").classList.toggle("open", !!c);
  if (c) detail(c);
}

function detail(c) {
  const live = at < 0 && !playing;
  $("detail").replaceChildren(...[
    el("button", { class: "x", type: "button", "aria-label": "Close", text: "×", onclick: () => { openId = null; render(boardNow); } }),
    el("h2", { text: `${c.id}${c.situation ? " · " + c.situation : ""} · ${c.category.replace(/_/g, " ")}` }), el("h3", { text: c.title }), el("div", { class: "sub", text: `${[c.unit, c.guest].filter(Boolean).join(" · ")} · ${c.verdict}` }),
    c.conflict ? el("div", { class: "fact clash", text: `Reported as fixed. The guest says: "${c.conflict.but}"` }) : null,
    c.steps.map((s) => el("div", { class: "st", "data-s": s.state }, el("i"), el("div", null, el("span", { class: "n", text: s.text }), " ", el("span", { class: "team", text: s.team }), s.note ? el("span", { class: "note", text: s.note }) : null,
      live && s.kind === "person" && s.state === "waiting" ? el("button", { class: "btn", type: "button", text: "Approve", onclick: async () => { render(await api(`/api/cases/${c.id}/approve`, { method: "POST", json: { step: s.id } }), new Set([c.id])); } }) : null))),
    c.evidence.length ? el("div", { class: "sec" }, el("h2", { text: "Evidence" }), c.evidence.slice(0, 6).map((e) => el("div", { class: "quote" }, e.n ? el("b", { text: `Message ${e.n}: ` }) : e.source ? el("b", { text: `${e.source}: ` }) : null, e.text))) : null,
    c.facts.length ? el("div", { class: "sec" }, el("h2", { text: "What the data says" }), c.facts.slice(-6).map((f) => el("div", { class: "fact", text: f.text }))) : null,
    el("div", { class: "sec" }, el("h2", { text: "Timeline" }), c.timeline.slice(-10).map((t) => el("div", { class: "tl" }, el("b", { text: hhmm(new Date(t.at).toISOString()) }), `${t.by}: ${String(t.text).slice(0, 220)}`))),
    el("a", { class: "btn", href: `guide.html?case=${encodeURIComponent(c.id)}`, text: "Open the on-site guide" })].flat(Infinity).filter(Boolean));
}

function feed(step) {
  const row = el("div", { class: `ev${step.fired ? "" : " skip"}` }, el("span", { class: "when", text: hhmm(step.at) }), el("span", { class: "who", text: step.by.replace(/^guest \((.+)\)$/, "$1") }), el("span", { class: "kind", text: step.kind.replace(/_/g, " ") }), el("span", { class: "text", text: String(step.text).replace(/^If [^:]+:\s*/, "") }));
  if (at === 0) $("feed").replaceChildren(row); else $("feed").prepend(row);
}
function changed(b) {
  const ids = new Set();
  for (const c of b.cases) { const sig = `${c.status}|${c.urgency}|${c.steps.map((s) => s.state[0]).join("")}|${c.conflict ? 1 : 0}`; if (before.has(c.id) && before.get(c.id) !== sig) ids.add(c.id); if (!before.has(c.id) && before.size) ids.add(c.id); before.set(c.id, sig); }
  return ids;
}
function tick() {
  if (!playing) return;
  at++;
  if (at >= replay.steps.length) { stop(); return; }
  const step = replay.steps[at];
  feed(step); render(step.board, changed(step.board));
  $("bar").style.width = `${((at + 1) / replay.steps.length) * 100}%`;
  timer = setTimeout(tick, Number($("speed").value));
}
function stop() { playing = false; clearTimeout(timer); $("play").dataset.on = ""; $("play").textContent = at >= (replay?.steps.length || 0) - 1 ? "Play again" : "Continue"; }
$("play").addEventListener("click", async () => {
  if (playing) return stop();
  if (!replay) { $("play").textContent = "Getting the day ready…"; replay = await api("/api/replay"); }
  if (at >= replay.steps.length - 1) { at = -1; before = new Map(); changed(replay.start); render(replay.start); }
  if (at < 0) { before = new Map(); changed(replay.start); render(replay.start); }
  playing = true; $("play").dataset.on = "1"; $("play").textContent = "Pause"; tick();
});
$("restart").addEventListener("click", async () => { stop(); at = -1; before = new Map(); $("bar").style.width = "0"; $("play").textContent = "Play the day"; $("feed").replaceChildren(el("p", { class: "note", text: 'Saturday, 10:00. Press "Play the day".' })); render(await api("/api/board")); });

try { render(await api("/api/board")); } catch (e) { $("cases").replaceChildren(el("p", { class: "note", text: e.message })); }
