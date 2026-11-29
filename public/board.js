// Settled, the desk. Two views and one optional mode:
//   Today   what needs a person, what the system found by itself, what is in motion, what is settled
//   Case    the guest's words, the path to settled with its proof, and the flat
//   Replay  only after "Replay Saturday": Arbio's day runs event by event and both views follow it
// All addresses are relative, so the app also works under a path prefix.
import { $, el, api } from "./dom.js";
await fetch("api/signout", { method: "POST" }).catch(() => {});   // the desk is the team, not an owner or a guest

const RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const clock = (ms) => new Date(ms + 3600e3).toISOString().slice(11, 16);
const weekday = (iso) => new Date(new Date(iso).getTime() + 3600e3).toUTCString().slice(0, 3);
let board = null, live = null, replay = null, at = -1, playing = false, timer = 0, flashed = new Set(), signatures = new Map(), twin = { id: null, events: null };
const inReplay = () => replay && at >= -1 && !$("player").hidden;

// ---------- small pieces ----------
const waitingOn = (c) => {
  const w = c.steps.find((s) => s.state === "waiting");
  if (c.status === "done") return el("span", { text: c.steps.at(-1).note || "Settled, with proof." });
  if (w?.kind === "person") return el("span", null, el("em", { text: "Needs you: " }), w.text.toLowerCase());
  if (w) return el("span", null, el("em", { text: "Waiting: " }), (w.note || w.text).replace(/^Asked /, "").replace(/ Waiting for an answer\.$/, ""));
  const next = c.steps.find((s) => s.state !== "done");
  return el("span", { text: next ? (next.kind === "proof" ? `Waiting for proof: ${next.text.toLowerCase()}` : next.text) : "" });
};
const tags = (c) => [c.proactive ? el("span", { class: "tagline found", text: "found in the data" }) : null, c.conflict ? el("span", { class: "tagline clash", text: "said fixed, is not" }) : null, c.explainedBy ? el("span", { class: "tagline mail", text: "an unread mail explains it" }) : null];
const open = (id) => { location.hash = `#/case/${id}`; };
const row = (c, cls = "") => el("button", { class: `rowc ${cls}${flashed.has(c.id) ? " flash" : ""}`, type: "button", onclick: () => open(c.id) },
  el("span", { class: `dot ${c.status === "done" ? "done" : c.urgency}` }), el("span", null, el("div", { class: "t" }, c.title, tags(c)), el("div", { class: "g", text: [c.guest, c.unit].filter(Boolean).join(" · ") })),
  el("span", { class: "steps" }, c.steps.map((s) => el("i", { "data-s": s.state }))), el("span", { class: "next" }, waitingOn(c)), el("span", { class: "go", text: "›" }));

// ---------- Today ----------
function today(b) {
  const openCases = b.cases.filter((c) => c.status !== "done"), mine = openCases.filter((c) => c.needsPerson.length), found = openCases.filter((c) => c.proactive && !c.needsPerson.length);
  const moving = openCases.filter((c) => !mine.includes(c) && !found.includes(c)), done = b.cases.filter((c) => c.status === "done");
  const stat = (n, label, cls) => el("div", { class: `stat ${cls}` }, el("b", { text: String(n) }), el("span", { text: label }));
  const head = el("div", { class: "stats" }, stat(mine.length, inReplay() ? "decided as recommended" : "yours to decide", "you"), stat(b.cases.filter((c) => c.proactive).length, "found before anyone wrote", "found"), stat(moving.length + found.length, "in motion", ""), stat(done.length, "settled, with proof", "ok"));
  const groups = new Map();
  for (const c of moving) { const k = c.place || "Other"; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(c); }
  const worst = (list) => Math.min(...list.map((c) => RANK[c.urgency]));
  $("view").replaceChildren(...[
    el("section", { class: "brief" }, head, el("p", { class: "sub", text: inReplay() ? `Replay: ${b.counts.actions} messages, jobs, calls and holds done without a person so far. Decisions are taken as recommended.` : "Settled has answered the guests, created the jobs and called the technicians. What needs a person is first." })),
    mine.length ? el("section", { class: "section" }, el("h2", null, "Yours to decide", el("span", { text: "prepared, one tap each" })), el("div", { class: "decisions" }, mine.sort((a, b2) => RANK[a.urgency] - RANK[b2.urgency]).map((c) => { const d = c.needsPerson[0]; return el("article", { class: "decision" },
      el("div", { class: "who" }, el("span", { class: `dot ${c.urgency}` }), [c.guest, c.unit].filter(Boolean).join(" · ")), el("div", { class: "ask", text: d.text }), el("div", { class: "rec" }, el("b", { text: "Recommended" }), d.recommend || "No recommendation."),
      el("div", { class: "row" }, el("button", { class: "btn", type: "button", text: "Approve", onclick: async () => { flashed = new Set([c.id]); live = await api(`api/cases/${c.id}/approve`, { method: "POST", json: { step: d.step } }); show(); } }), el("button", { class: "btn soft", type: "button", text: c.title, onclick: () => open(c.id) }))); }))) : null,
    found.length ? el("section", { class: "section" }, el("h2", null, "Found before anyone wrote", el("span", { text: "from bookings, locks, equipment and unread mail" })), found.map((c) => el("button", { class: `found-row${flashed.has(c.id) ? " flash" : ""}`, type: "button", onclick: () => open(c.id) }, el("span", { class: "t", text: c.title }), el("span", { class: "go", text: "›" }), el("span", { class: "why", text: (c.facts[0]?.text || "").slice(0, 240) })))) : null,
    moving.length ? el("section", { class: "section" }, el("h2", null, "In motion", el("span", { text: "Settled is chasing these" })), [...groups].sort((x, y) => worst(x[1]) - worst(y[1])).map(([place, list]) => [el("div", { class: "place" }, place, el("span", { text: `${list.length} open` })), list.sort((a, b2) => RANK[a.urgency] - RANK[b2.urgency]).map((c) => row(c))])) : null,
    done.length ? el("section", { class: "section" }, el("h2", null, "Settled", el("span", { text: "closed on proof, not on someone's word" })), done.map((c) => row(c, "settled-row"))) : null,
  ].flat(Infinity).filter(Boolean));
  closeTwin();
}

// ---------- Case ----------
function caseView(b, id) {
  const c = b.cases.find((x) => x.id === id);
  if (!c) { $("view").replaceChildren(el("a", { class: "back", href: "#/", text: "‹ Today" }), el("p", { class: "quiet", text: "This case is not on the board at this moment of the day." })); return; }
  const d = !inReplay() && c.needsPerson[0], proofLine = c.evidence.find((e) => e.about === "proof");
  const thread = [c.quote ? el("div", { class: "msg" }, el("span", { class: "by", text: c.guest || "Guest" }), c.quote) : null,
    ...c.timeline.filter((t) => t.kind !== "opened").map((t) => t.kind === "guest" ? el("div", { class: `msg${proofLine && t.text === proofLine.text ? " mark" : ""}` }, el("span", { class: "by", text: `${t.by} · ${clock(t.at)}` }), t.text)
      : t.kind === "message" ? el("div", { class: "msg out" }, el("span", { class: "by", text: `Settled · ${clock(t.at)}` }), t.text)
      : el("div", { class: "sys" }, el("b", { text: `${clock(t.at)} ${t.by}` }), ` ${String(t.text).slice(0, 260)}`))];
  const facts = c.facts.slice(-7).map((f) => el("div", { class: "fact" }, el("b", { text: f.source === "data" ? "From the data" : f.source === "emails" ? "From the mailbox" : String(f.source).replace(/_/g, " ") }), f.text));
  $("view").replaceChildren(...[
    el("a", { class: "back", href: "#/", text: "‹ Today" }),
    el("div", { class: "chead" }, el("div", { class: "meta" }, el("span", { class: `dot ${c.status === "done" ? "done" : c.urgency}` }), [c.status === "done" ? "settled" : c.urgency, c.guest, c.unit, c.situation].filter(Boolean).join(" · "), tags(c)),
      el("h1", { text: c.title }), el("p", { class: `verdict serif${c.status === "done" ? " done" : ""}`, text: c.verdict })),
    c.conflict ? el("div", { class: "banner clash", text: `It was reported as fixed. The guest says: "${c.conflict.but}" The case is open again.` }) : null,
    c.explainedBy ? el("div", { class: "banner mail", text: `An unread mail explains this: "${c.explainedBy}". Nobody had told the guests.` }) : null,
    d ? el("div", { class: "ask-box" }, el("div", null, el("div", { class: "q", text: d.text }), el("div", { class: "r", text: d.recommend || "" })), el("button", { class: "btn", type: "button", text: "Approve", onclick: async () => { live = await api(`api/cases/${c.id}/approve`, { method: "POST", json: { step: d.step } }); show(); } })) : null,
    el("div", { class: "cols" },
      el("section", { class: "col" }, el("h2", { text: "The guest" }), thread),
      el("section", { class: "col" }, el("h2", { text: "The path to settled" }), el("div", { class: "path" }, c.steps.map((s) => s.kind === "proof"
        ? el("div", { class: "stp proof", "data-s": s.state }, el("span", { class: "k", text: s.state === "done" ? "Proof" : "Proof still missing" }), el("span", { class: "n", text: s.text }), s.note ? el("div", { class: "d", text: s.note }) : null)
        : el("div", { class: "stp", "data-s": s.state }, el("span", { class: "n", text: s.text }), el("span", { class: "o", text: s.team }), s.note ? el("div", { class: "d", text: s.note }) : null)))),
      el("section", { class: "col" }, el("h2", { text: "The flat" }), el("iframe", { class: "twin", id: "twin", title: `3D model of ${c.unit}`, src: `api/cases/${encodeURIComponent(c.id)}/twin`, onload: (e) => dressTwin(e.currentTarget, c.id) }), el("p", { class: "quiet", id: "where", text: "" }),
        el("a", { class: "btn", href: `guide.html?case=${encodeURIComponent(c.id)}`, text: "Open the on-site guide" }), facts)),
  ].flat(Infinity).filter(Boolean));
  if (twin.id !== c.id) { closeTwin(); twin.id = c.id; twin.events = new EventSource(`api/cases/${encodeURIComponent(c.id)}/position/events`);
    twin.events.onmessage = (m) => { try { const p = JSON.parse(m.data).position; if (!p) return; $("where").textContent = p.roomName ? `Someone is on site, in the ${p.roomName.toLowerCase()}${p.reason ? ` (${p.reason})` : ""}.` : ""; $("twin")?.contentWindow?.postMessage({ type: "figure.call", name: "set_marker", args: { x: p.x, y: p.y, heading_deg: p.heading_deg ?? undefined, label: "On site" } }, location.origin); } catch { /* keeps the last dot */ } }; }
}
function closeTwin() { twin.events?.close(); twin = { id: null, events: null }; }
// the model only draws the flat: the pins of the case and where someone is come from the guide, once it has loaded
async function dressTwin(frame, id) {
  try {
    const g = await api(`api/cases/${encodeURIComponent(id)}/guide`), call = (name, args) => frame.contentWindow?.postMessage({ type: "figure.call", name, args }, location.origin);
    call("set_pins", { pins: g.pins.map((p) => ({ id: p.id, x: p.x, y: p.y, z: 0.4, label: p.name, kind: g.next && p.id === g.next.pin ? "open" : g.tasks.some((t) => t.pin === p.id && t.done) ? "done" : "hazard" })) });
    if (g.position) call("set_marker", { x: g.position.x, y: g.position.y, z: 0.4, ...(g.position.heading_deg != null ? { heading_deg: g.position.heading_deg } : {}), label: "On site" });
  } catch { /* a case with no guide shows the flat without pins */ }
}

// ---------- which board, which view ----------
function show() {
  board = inReplay() ? (at < 0 ? replay.start : replay.steps[at].board) : live;
  if (!board) return;
  $("now").textContent = `${weekday(board.now)} ${board.clock.slice(8, 10)} Nov · ${board.clock.slice(11)}`;
  const m = location.hash.match(/^#\/case\/([A-Z]\d{2,3})$/);
  const y = scrollY;
  if (m) caseView(board, m[1]); else today(board);
  scrollTo(0, y); flashed = new Set();
}
addEventListener("hashchange", () => { closeTwin(); show(); scrollTo(0, 0); });

// ---------- Replay: only on request ----------
function differences(b) {
  const ids = new Set();
  for (const c of b.cases) { const sig = `${c.status}|${c.urgency}|${c.steps.map((s) => s.state[0]).join("")}|${c.conflict ? 1 : 0}`; if (signatures.size && signatures.get(c.id) !== sig) ids.add(c.id); signatures.set(c.id, sig); }
  return ids;
}
function step() {
  if (!playing) return;
  if (at >= replay.steps.length - 1) { pause(); $("pwho").textContent = "End of the replay"; return; }
  at++;
  const s = replay.steps[at];
  flashed = differences(s.board);
  $("ptime").textContent = clock(new Date(s.at).getTime()); $("pday").textContent = weekday(s.at);
  $("pwho").textContent = `${s.by.replace(/^guest \((.+)\)$/, "$1")} · ${s.kind.replace(/_/g, " ")}`;
  $("pwhat").textContent = String(s.text).replace(/^If [^:]+:\s*/, "") + (s.fired ? "" : "  (did not happen: nobody did that)");
  document.querySelector(".pevent").classList.toggle("skip", !s.fired);
  $("pbar").style.width = `${((at + 1) / replay.steps.length) * 100}%`;
  show();
  timer = setTimeout(step, Number($("pspeed").value));
}
function pause() { playing = false; clearTimeout(timer); $("pp").dataset.paused = "1"; $("pp").setAttribute("aria-label", "Play"); }
function play() { if (at >= replay.steps.length - 1) { at = -1; signatures = new Map(); differences(replay.start); } playing = true; $("pp").dataset.paused = ""; $("pp").setAttribute("aria-label", "Pause"); timer = setTimeout(step, 500); }
$("demo").addEventListener("click", async () => {
  $("demo").disabled = true; $("demo").textContent = "Getting Saturday ready…";
  try { replay ||= await api("api/replay"); } catch (e) { $("demo").textContent = e.message; $("demo").disabled = false; return; }
  at = -1; signatures = new Map(); differences(replay.start);
  $("player").hidden = false; $("demo").hidden = true; $("pbar").style.width = "0"; $("ptime").textContent = "10:00"; $("pwho").textContent = ""; $("pwhat").textContent = "The rest of Saturday, event by event.";
  show(); play();
});
$("pp").addEventListener("click", () => (playing ? pause() : play()));
$("pexit").addEventListener("click", async () => { pause(); $("player").hidden = true; $("demo").hidden = false; $("demo").disabled = false; $("demo").textContent = "Replay Saturday"; at = -1; live = await api("api/board"); show(); });

// the case log, in one line: how many cases, how many closed on proof, how long that took
async function stats() {
  try { const s = await api("api/stats"); $("stats").textContent = s.cases ? `${s.cases} cases · ${s.proven} proven${s.medianMinutesToProof != null ? ` · ${s.medianMinutesToProof} min to proof` : ""}` : ""; $("stats").title = `From the case log (${s.store})`; }
  catch { $("stats").textContent = ""; }
}
stats(); setInterval(stats, 30000);
try { live = await api("api/board"); show(); } catch (e) { $("view").replaceChildren(el("p", { class: "quiet", text: e.message })); }
