// The renter's app. One screen: where your problem stands, one tap to say it works, and a bar to talk or type.
// Everything longer lives in a sheet you open on purpose.
import { $, el, api } from "./dom.js";
import { record, play, stopPlaying } from "./audio.js";

const r = new URLSearchParams(location.search).get("r") || "";
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).toLowerCase();
const initials = (n) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
let v = null, reply = null, busy = false, rec = null;

const toast = (text) => { const t = el("div", { class: "toast", text }); document.body.append(t); setTimeout(() => t.remove(), 2200); };
async function speak(text) { try { const res = await fetch("api/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }); if (!res.ok) throw 0; await play(await res.blob()); } catch { if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } }

function sheet(title, ...body) {
  const close = () => { veil.remove(); box.remove(); };
  const veil = el("div", { class: "veil", onclick: close }), box = el("section", { class: "sheet", role: "dialog", "aria-label": title }, el("div", { class: "grab" }), el("h3", { text: title }), ...body);
  document.body.append(veil, box);
}
const expandable = (text, cls) => { const p = el("div", { class: `${cls} clamp`, text }); if (text.length > 120) p.addEventListener("click", () => p.classList.toggle("clamp")); return p; };

function status(p) {
  const step = p.steps.find((s) => s.state === "waiting") || p.steps.find((s) => s.state === "open");
  const done = p.steps.filter((s) => s.state === "done").length;
  const tag = p.urgency === "urgent" ? ["urgent", "warn"] : p.urgency === "high" ? ["today", "wait"] : ["on it", "lime"];
  return el("article", { class: "card dark" },
    el("div", { class: "row" }, el("span", { class: `chip ${tag[1]}`, text: tag[0] }), el("span", { class: "grow" }), el("span", { class: "chip dark", text: `${done}/${p.steps.length}` })),
    el("div", { class: "t", text: p.title }),
    el("div", { class: "prog" }, p.steps.map((s) => el("i", { "data-s": s.state }))),
    step ? el("div", { class: "now" }, el("span", { class: "dot" }), el("span", { class: "clamp1", text: step.text })) : null,
    p.canConfirm ? el("div", { class: "btns" }, el("button", { class: "b ok", type: "button", text: "It works ✓", onclick: () => say("It works again now, thank you.") }), el("button", { class: "b no", type: "button", text: "Still broken", onclick: () => say("It is still not working.") })) : null);
}

function paint() {
  const open = v.problems.filter((p) => p.status !== "done"), p = open[0], settled = v.problems.filter((x) => x.status === "done");
  const tiles = [
    ["🔑", "Get in", () => sheet("Getting in", ...v.wayIn.map((s, i) => el("div", { class: "step" }, el("span", { class: "n", text: String(i + 1) }), el("div", null, el("b", { text: s.name }), expandable(s.how, "s")))))],
    ["💬", "Chat", () => sheet("Messages", ...v.thread.slice(-12).map((m) => el("div", { class: `msg${m.mine ? " out" : ""}` }, el("span", { class: "by", text: `${m.mine ? "you" : m.who} · ${m.time}` }), expandable(m.text, ""))))],
    p?.guide ? ["📍", "Guide", `guide.html?case=${encodeURIComponent(p.id)}`] : null,
    p ? ["🏠", "My flat", `api/cases/${encodeURIComponent(p.id)}/twin`] : null,
  ].filter(Boolean);
  $("view").replaceChildren(el("div", { class: "app" },
    el("h1", { class: "hi" }, "hey ", el("i", { class: "serif", text: v.first.toLowerCase() })),
    el("p", { class: "sub", text: `${v.flat} · ${v.state === "before" ? `from ${day(v.from)}, ${v.checkIn}` : v.state === "after" ? "checked out" : `until ${day(v.to)}`}` }),
    p ? status(p) : settled.length ? el("article", { class: "card lime" }, el("div", { class: "done-ok" }, el("span", { class: "ic", text: "✓" }), el("div", null, el("b", { text: "all good" }), el("div", { class: "s clamp1", text: `${settled[0].title} · settled` }))))
      : el("article", { class: "card" }, el("div", { class: "t", text: v.state === "before" ? "see you soon" : "all quiet" }), el("div", { class: "s", text: "Anything off? Just say it." })),
    open.slice(1).map((x) => el("article", { class: "card" }, el("div", { class: "row" }, el("span", { class: "chip wait", text: "also" }), el("b", { class: "clamp1", text: x.title })))),
    reply ? el("div", { class: "reply" }, el("span", { class: "by", text: "settled" }), expandable(reply, "")) : null,
    el("div", { class: "tiles" }, tiles.map(([ic, name, go]) => typeof go === "string"
      ? el("a", { class: "tile", href: go, ...(go.startsWith("api/") ? { target: "_blank", rel: "noopener" } : {}) }, el("span", { class: "ic", text: ic }), name)
      : el("button", { class: "tile", type: "button", onclick: go }, el("span", { class: "ic", text: ic }), name)))));
}

async function load() { v = await api(`api/me/guest?r=${encodeURIComponent(r)}`); $("me").textContent = initials(v.guest); paint(); }

async function send(call, aloud) {
  busy = true; $("say").placeholder = "one sec…";
  try { const res = await call(); reply = res.heard === false ? "Didn't catch that. Try again?" : (res.replies || []).at(-1) || "Got it. We're on it."; }
  catch (e) { reply = e.message; }
  busy = false; $("say").placeholder = "Tell us what's up"; await load(); scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  if (aloud) speak(reply);
}
const say = (text) => send(() => api("api/guest/message", { method: "POST", json: { reservation: r, text } }), false);

$("mic").addEventListener("click", async () => {
  if (busy) return;
  if (rec) { const one = rec; rec = null; $("mic").dataset.on = ""; const wav = await one.stop(); return send(() => api(`api/guest/voice?reservation=${encodeURIComponent(r)}`, { method: "POST", body: wav, type: "audio/wav" }), true); }
  stopPlaying();
  try { rec = await record(); $("mic").dataset.on = "1"; $("say").placeholder = "listening… tap to stop"; } catch { toast("No microphone here. Type instead."); }
});
$("bar").addEventListener("submit", (e) => { e.preventDefault(); const t = $("say").value.trim(); if (!t || busy) return; $("say").value = ""; say(t); });

try { await load(); setInterval(() => { if (!busy && !rec && document.visibilityState === "visible" && !document.querySelector(".sheet") && document.activeElement !== $("say")) load().catch(() => {}); }, 8000); }
catch (e) { $("view").replaceChildren(el("p", { class: "empty", text: e.message })); }
