// The board: every open guest problem, what is still missing before it is settled, and the day replayed.
// "Play the day" runs Arbio's events in order. Decisions are approved as recommended during the replay;
// on the live board (before pressing play) a person approves them with a tap.
import { $, el, api } from "./dom.js";
import { record } from "./audio.js";

const hhmm = (iso) => new Date(new Date(iso).getTime() + 3600e3).toISOString().slice(11, 16);
const dayOf = (iso) => new Date(new Date(iso).getTime() + 3600e3).toUTCString().slice(0, 11).replace(",", "");
const RANK = { urgent: 0, high: 1, medium: 2, low: 3 }, LANGUAGE = { de: "German", it: "Italian", fr: "French", es: "Spanish", pl: "Polish" };
let boardNow = null, replay = null, at = -1, timer = 0, playing = false, openId = null, before = new Map();

function count(cls, n, text) { return el("div", { class: `count ${cls}` }, el("b", { text: String(n) }), el("span", { text })); }

function card(c, changedIds) {
  return el("button", { class: `case-card${changedIds.has(c.id) ? " changed" : ""}`, type: "button", "data-urgency": c.urgency, "data-status": c.status, "data-on": c.id === openId ? "1" : "", onclick: () => { openId = c.id; render(boardNow); } },
    el("div", { class: "meta" }, c.status === "done" ? el("span", { class: "pill ok", text: "settled" }) : el("span", { class: `pill ${c.urgency}`, text: c.urgency }), c.proactive ? el("span", { class: "pill found", text: "found in the data" }) : null, c.explainedBy ? el("span", { class: "pill mail", title: c.explainedBy, text: "an unread mail explains this" }) : null, c.needsPerson.length ? el("span", { class: "pill you", text: "needs you" }) : null, c.conflict ? el("span", { class: "pill clash", text: "said fixed, is not" }) : null, c.links.length ? el("span", { class: "pill", text: "same building" }) : null),
    el("div", { class: "t", text: c.title }), el("div", { class: "who", text: [c.unit, c.guest].filter(Boolean).join(" · ") }),
    el("div", { class: "dots" }, c.steps.map((s) => el("i", { "data-s": s.state, "data-k": s.kind, title: s.text }))), el("div", { class: "v", text: c.verdict }));
}

function render(b, changedIds = new Set()) {
  boardNow = b;
  $("time").textContent = b.clock.slice(11); $("day").textContent = dayOf(b.now);
  $("counts").replaceChildren(count("", b.counts.open, "open cases"), count("good", b.counts.done, "settled, with proof"), count("found", b.counts.proactive, "found in the data before anyone wrote"), playing || at >= 0 ? count("you", b.counts.actions, "things done without a person: messages, jobs, calls, holds") : count("you", b.counts.needsPerson, "decisions waiting for a person"));
  // one group per building, the building with the most pressing open case first
  const groups = new Map();
  for (const c of b.cases) { const key = c.place || "Other"; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(c); }
  const worst = (list) => Math.min(...list.map((c) => (c.status === "done" ? 9 : RANK[c.urgency])));
  $("cases").replaceChildren(...[...groups].sort((x, y) => worst(x[1]) - worst(y[1]) || x[0].localeCompare(y[0])).map(([place, list]) => {
    const open = list.filter((c) => c.status !== "done").length;
    return el("section", { class: "group" }, el("h2", { class: "place" }, el("b", { text: place }), el("span", { text: `${open} open${list.length - open ? `, ${list.length - open} settled` : ""}` })), el("div", { class: "cards" }, list.map((c) => card(c, changedIds))));
  }));
  const c = b.cases.find((x) => x.id === openId);
  $("detail").hidden = !c; document.querySelector(".grid").classList.toggle("open", !!c);
  if (c) detail(c); else flat(null);
}

function detail(c) {
  const live = at < 0 && !playing;
  $("detailHead").replaceChildren(...[
    el("button", { class: "x", type: "button", "aria-label": "Close", text: "×", onclick: () => { openId = null; render(boardNow); } }),
    el("h2", { text: `${c.id}${c.situation ? " · " + c.situation : ""} · ${c.category.replace(/_/g, " ")}` }), el("h3", { text: c.title }), el("div", { class: "sub", text: `${[c.unit, c.guest].filter(Boolean).join(" · ")} · ${c.verdict}` }),
    c.quote ? el("div", { class: "quote", text: `"${c.quote}"` }) : null,
    c.explainedBy ? el("div", { class: "fact mail", text: `An unread mail explains this: "${c.explainedBy}". Nobody had told the guests.` }) : null,
    c.conflict ? el("div", { class: "fact clash", text: `Reported as fixed. The guest says: "${c.conflict.but}"` }) : null].filter(Boolean));
  // the field a person types into is kept while the panel is redrawn
  const typing = document.activeElement?.closest?.("#guestBox") ? $("guestBox") : null;
  $("detailBody").replaceChildren(...[
    c.steps.map((s) => el("div", { class: "st", "data-s": s.state }, el("i"), el("div", null, el("span", { class: "n", text: s.text }), " ", el("span", { class: "team", text: s.team }), s.note ? el("span", { class: "note", text: s.note }) : null, s.source ? el("span", { class: "note src", text: `Written from: ${s.source}` }) : null,
      live && s.kind === "person" && s.state === "waiting" ? el("button", { class: "btn", type: "button", text: "Approve", onclick: async () => { render(await api(`api/cases/${c.id}/approve`, { method: "POST", json: { step: s.id } }), new Set([c.id])); } }) : null))),
    live && c.guest ? typing || guestBox(c) : null,
    c.evidence.length ? el("div", { class: "sec" }, el("h2", { text: "Evidence" }), c.evidence.slice(0, 6).map((e) => el("div", { class: "quote" }, e.n ? el("b", { text: `Message ${e.n}: ` }) : e.source ? el("b", { text: `${e.source}: ` }) : null, e.text))) : null,
    c.facts.length ? el("div", { class: "sec" }, el("h2", { text: "What the data says" }), c.facts.slice(-6).map((f) => el("div", { class: "fact", text: f.text }))) : null,
    el("div", { class: "sec" }, el("h2", { text: "Timeline" }), c.timeline.slice(-10).map((t) => el("div", { class: "tl" }, el("b", { text: hhmm(new Date(t.at).toISOString()) }), `${t.by}${t.language && LANGUAGE[t.language] ? ` (in ${LANGUAGE[t.language]})` : ""}: ${String(t.text).slice(0, 260)}`))),
    el("a", { class: "btn", href: `guide.html?case=${encodeURIComponent(c.id)}`, text: "Open the on-site guide" })].flat(Infinity).filter(Boolean));
  flat(c);
}

// ---- a message from the guest, typed or spoken: it goes the same way as a chat message ----
let recording = null;
function guestBox(c) {
  const input = el("input", { type: "text", placeholder: `What ${c.guest.split(" ")[0]} writes now…`, maxlength: "400", autocomplete: "off" }), out = el("div", { class: "note" });
  const done = (r) => { if (r.board) render(r.board, new Set((r.cases || []).map((x) => x.id))); const box = $("guestBox")?.querySelector(".note"); if (box) box.textContent = r.text ? `${r.via === "voice" ? "Heard" : "Read"}: "${r.text}". ${r.replies.length ? "Answered: " + r.replies[0].slice(0, 200) : "No answer was needed."}` : "I could not hear any words in that."; };
  const mic = el("button", { class: "btn quiet", type: "button", text: "Speak", onclick: async () => {
    try {
      if (!recording) { recording = await record(); mic.textContent = "Stop"; mic.dataset.on = "1"; out.textContent = "Listening…"; return; }
      const wav = await recording.stop(); recording = null; mic.textContent = "Speak"; mic.dataset.on = ""; out.textContent = "Reading what was said…";
      done(await api(`api/guest/voice?case=${encodeURIComponent(c.id)}`, { method: "POST", body: wav, type: "audio/wav" }));
    } catch (e) { recording = null; mic.textContent = "Speak"; mic.dataset.on = ""; out.textContent = e.message || "The microphone was not allowed."; }
  } });
  const form = el("form", { class: "field", onsubmit: async (e) => { e.preventDefault(); const text = input.value.trim(); if (!text) return; input.value = ""; input.blur(); out.textContent = "Reading the message…"; try { done(await api("api/guest/message", { method: "POST", json: { case: c.id, text } })); } catch (err) { out.textContent = err.message; } } }, input, el("button", { class: "btn quiet", type: "submit", text: "Send" }), navigator.mediaDevices?.getUserMedia && window.MediaRecorder ? mic : null);
  return el("div", { class: "sec", id: "guestBox" }, el("h2", { text: "The guest writes or speaks" }), form, out);
}

// ---- the flat in 3D next to the case: its pins, and the person on site as a dot that moves ----
// The model is its own document in a frame. It stays in place while the rest of the panel is redrawn.
let twin = { id: null, events: null, listener: null };
function flat(c) {
  const box = $("detailFlat");
  if ((c?.id || null) === twin.id) return;
  twin.events?.close(); if (twin.listener) removeEventListener("message", twin.listener);
  twin = { id: c?.id || null, events: null, listener: null };
  box.replaceChildren(); box.hidden = true;
  if (!c) return;
  const id = c.id;
  api(`api/cases/${encodeURIComponent(id)}/guide`).then((g) => {
    if (twin.id !== id) return;
    const frame = el("iframe", { class: "twin-frame", title: `3D model of ${g.unit}`, src: `api/cases/${encodeURIComponent(id)}/twin` }), where = el("div", { class: "note", "aria-live": "polite" });
    const call = (name, args) => frame.contentWindow?.postMessage({ type: "figure.call", name, args }, location.origin);
    const pins = () => call("set_pins", { pins: g.pins.map((p) => ({ id: p.id, x: p.x, y: p.y, z: 0.5, label: p.name, kind: g.next && p.id === g.next.pin ? "open" : g.tasks.some((t) => t.pin === p.id && t.done) ? "done" : "hazard" })) });
    const mark = (p) => { if (p) call("set_marker", { x: p.x, y: p.y, z: 0.4, ...(p.heading_deg != null ? { heading_deg: p.heading_deg } : {}), label: "On site" }); else call("clear_marker", {}); where.textContent = p?.roomName ? `Someone is on site: ${p.roomName}${p.reason ? ` (${p.reason})` : ""}.` : "Nobody is on site yet. Open the guide on a phone and the dot appears here."; };
    frame.addEventListener("load", () => { pins(); mark(g.position); });
    twin.listener = (event) => { if (event.origin !== location.origin || event.source !== frame.contentWindow) return; if (event.data?.type === "figure.pin") { const p = g.pins.find((x) => x.id === event.data.id); if (p) where.textContent = `${p.name}: ${p.where || p.roomName}.`; } };
    addEventListener("message", twin.listener);
    twin.events = new EventSource(`api/cases/${encodeURIComponent(id)}/position/events`);
    twin.events.onmessage = (m) => { try { mark(JSON.parse(m.data).position); } catch { /* keeps the last dot */ } };
    box.replaceChildren(el("h2", { text: g.plan === "schematic" ? "The flat (drawn from its room list)" : `The flat (from a ${g.plan})` }), frame, where,
      el("div", { class: "pins" }, g.pins.slice(0, 8).map((p) => el("span", { class: `pill${g.next && p.id === g.next.pin ? " you" : ""}`, text: `${p.name} · ${p.roomName}` }))));
    box.hidden = false;
  }).catch(() => { /* a case that only exists in the replay has no guide: the panel shows without the model */ });
}

// the pack names the sender of a guest message only as "guest": the name comes from the case that took it
const guestOf = (step) => step.board.cases.find((c) => c.situation === step.situation && c.guest && c.timeline.some((t) => t.kind === "guest" && new Date(t.at).getTime() === new Date(step.at).getTime()))?.guest || "guest";
function feed(step) {
  const row = el("div", { class: `ev${step.fired ? "" : " skip"}` }, el("span", { class: "when", text: hhmm(step.at) }), el("span", { class: "who", text: step.by === "guest" ? guestOf(step) : step.by.replace(/^guest \((.+)\)$/, "$1") }), el("span", { class: "kind", text: step.kind.replace(/_/g, " ") }), el("span", { class: "text", text: String(step.text).replace(/^If [^:]+:\s*/, "") }));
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
  if (!replay) { $("play").textContent = "Getting the day ready…"; try { replay = await api("api/replay"); } catch (e) { $("play").textContent = "Play the day"; $("feed").replaceChildren(el("p", { class: "note", text: e.message })); return; } }
  if (at >= replay.steps.length - 1) { at = -1; before = new Map(); changed(replay.start); render(replay.start); }
  if (at < 0) { before = new Map(); changed(replay.start); render(replay.start); }
  playing = true; $("play").dataset.on = "1"; $("play").textContent = "Pause"; tick();
});
$("restart").addEventListener("click", async () => { stop(); at = -1; before = new Map(); $("bar").style.width = "0"; $("play").textContent = "Play the day"; $("feed").replaceChildren(el("p", { class: "note", text: 'Saturday, 10:00. Press "Play the day".' })); render(await api("api/board")); });

try { render(await api("api/board")); } catch (e) { $("cases").replaceChildren(el("p", { class: "note", text: e.message })); }
// the day is read in the background, so "Play the day" starts at once
api("api/replay").then((r) => { replay ||= r; }).catch(() => { /* the button asks again */ });
