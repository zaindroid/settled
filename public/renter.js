// The renter's app. One screen: where your problem stands, one tap to say it works, and a bar to talk or type.
// Everything longer lives in a sheet you open on purpose.
import { $, el, api } from "./dom.js";
import { record, stopPlaying } from "./audio.js";

let r = new URLSearchParams(location.search).get("r") || "";   // empty: the signed-in guest's current stay
const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).toLowerCase();
const initials = (n) => n.split(/\s+/).slice(0, 2).map((w) => w[0]).join("");
let v = null, reply = null, replySpots = [], replyFix = null, kit = null, busy = false, rec = null;
// "Fix it with me": the voice guide walks the renter to the spot and through the steps
const FIX_OF = [[/hot water|shower|warmwasser/i, "hot_water"], [/heat|heizung|cold/i, "heating"], [/internet|wi-?fi|router/i, "router"], [/power|strom|electric/i, "power"], [/leak|wasser läuft/i, "leak"]];
const fixFor = (title) => { const id = (FIX_OF.find(([re]) => re.test(title)) || [])[1]; return id && (kit?.fixes || []).find((f) => f.id === id); };
const here = () => encodeURIComponent(location.pathname.split("/").pop() + location.search);
async function fixGo(f) { const r2 = await api(`api/units/${encodeURIComponent(v.unit)}/fix`, { method: "POST", json: { fix: f.id, reservation: v.reservation } }); location.href = `${r2.guide}&back=${here()}`; }
const fixButtons = (list, cls = "pill") => list.map((f) => el("button", { class: cls, type: "button", onclick: () => fixGo(f) }, `${f.icon} ${f.title}`));

const toast = (text) => { const t = el("div", { class: "toast", text }); document.body.append(t); setTimeout(() => t.remove(), 2200); };
// Every answer is spoken. Phones only play sound after a tap, so the first tap unlocks one player for all later answers.
const player = new Audio(); player.setAttribute("playsinline", "");
let unlocked = false;
document.addEventListener("pointerdown", () => { if (unlocked) return; unlocked = true; try { player.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="; player.play().catch(() => {}); if ("speechSynthesis" in window) { const u = new SpeechSynthesisUtterance(" "); u.volume = 0; speechSynthesis.speak(u); } } catch { /* no sound here */ } }, { capture: true });
async function speak(text) {
  stopPlaying(); player.pause();
  try { const res = await fetch("api/say", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }); if (!res.ok) throw 0; const url = URL.createObjectURL(await res.blob()); player.src = url; player.onended = () => URL.revokeObjectURL(url); await player.play(); }
  catch { if ("speechSynthesis" in window) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } }
}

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
    p.notified?.length ? el("div", { class: "notified" }, "🔔", el("span", { class: "clamp1" }, el("b", { text: p.notified[0].to }), ` notified${p.notified[0].via === "WhatsApp" ? " on WhatsApp" : ""}`)) : null,
    p.claim ? el("div", { class: "claim" }, el("b", { text: `${p.claim.by} says it's fixed.` }), " Does it work now?", el("div", { class: "btns" }, el("button", { class: "b ok", type: "button", text: "It works ✓", onclick: () => confirmFix(p, true) }), el("button", { class: "b no", type: "button", text: "Still broken", onclick: () => confirmFix(p, false) }))) : null,
    !p.claim && fixFor(p.title) ? el("button", { class: "b ok fixit", type: "button", text: `🛠 Fix it with me`, onclick: () => fixGo(fixFor(p.title)) }) : null,
    !p.claim && p.canConfirm ? el("div", { class: "btns" }, el("button", { class: "b ok", type: "button", text: "It works ✓", onclick: () => say("It works again now, thank you.") }), el("button", { class: "b no", type: "button", text: "Still broken", onclick: () => say("It is still not working.") })) : null);
}

function paint() {
  const open = v.problems.filter((p) => p.status !== "done"), p = open[0], settled = v.problems.filter((x) => x.status === "done");
  const tiles = [
    ["🔎", "Find", () => findSheet()],
    v.locked || v.wayIn.length ? ["🔑", "Get in", () => v.locked ? unlockSheet() : sheet("Getting in", ...v.wayIn.map((s, i) => el("div", { class: "step" }, el("span", { class: "n", text: String(i + 1) }), el("div", null, el("b", { text: s.name }), expandable(s.how, "s")))))] : null,
    ["💬", "Chat", () => sheet("Messages", ...v.thread.slice(-12).map((m) => el("div", { class: `msg${m.mine ? " out" : ""}` }, el("span", { class: "by", text: `${m.mine ? "you" : m.who} · ${m.time}` }), expandable(m.text, ""))))],
    p?.guide ? ["📍", "Guide", `guide.html?case=${encodeURIComponent(p.id)}`] : null,
    ["🏠", "My flat", `api/units/${encodeURIComponent(v.unit)}/twin`],
  ].filter(Boolean);
  $("view").replaceChildren(el("div", { class: "renter" }, el("div", { class: "app" },
    el("h1", { class: "hi" }, "hey ", el("i", { class: "serif", text: v.first.toLowerCase() })),
    v.stays?.length > 1 ? el("div", { class: "spotchips" }, v.stays.map((x) => el("a", { class: `pill${x.id === v.reservation ? " dark" : ""}`, href: `guest.html?r=${encodeURIComponent(x.id)}`, text: `${x.flat}${x.now ? " · now" : ""}` }))) : null,
    el("p", { class: "sub", text: `${v.flat} · ${v.state === "before" ? `from ${day(v.from)}, ${v.checkIn}` : v.state === "after" ? "checked out" : `until ${day(v.to)}`}` }),
    p ? status(p) : settled.length ? el("article", { class: "card lime" }, el("div", { class: "done-ok" }, el("span", { class: "ic", text: "✓" }), el("div", null, el("b", { text: "all good" }), el("div", { class: "s clamp1", text: `${settled[0].title} · settled` }))))
      : el("article", { class: "card" }, el("div", { class: "t", text: v.state === "before" ? "see you soon" : "all quiet" }), el("div", { class: "s", text: "Anything off? Just say it." })),
    open.slice(1).map((x) => el("article", { class: "card" }, el("div", { class: "row" }, el("span", { class: "chip wait", text: "also" }), el("b", { class: "clamp1", text: x.title })))),
    reply ? el("div", { class: "reply" }, el("span", { class: "by", text: "settled" }), expandable(reply, ""), replyFix ? el("div", { class: "spotchips" }, el("button", { class: "pill dark", type: "button", text: `🛠 Fix it with me: ${replyFix.title}`, onclick: () => fixGo(replyFix) })) : null, replySpots.length ? el("div", { class: "spotchips" }, replySpots.map((s) => el("button", { class: "pill lime", type: "button", text: `📍 ${s.name}`, onclick: () => findSheet(s.id) }))) : null) : null,
    el("div", { class: "tiles" }, tiles.map(([ic, name, go]) => typeof go === "string"
      ? el("a", { class: "tile", "data-k": name, href: go, ...(go.startsWith("api/") ? { target: "_blank", rel: "noopener" } : {}) }, el("span", { class: "ic", text: ic }), name)
      : el("button", { class: "tile", "data-k": name, type: "button", onclick: go }, el("span", { class: "ic", text: ic }), name)))),
    side()));
}

// the side panel on a wide screen: what you can find, and the conversation, without opening a sheet
function side() {
  const spots = kit?.spots || [];
  return el("aside", { class: "side" },
    kit?.fixes?.length ? el("section", { class: "panel" }, el("h3", { text: "Fix it with me" }), el("div", { class: "spotchips" }, fixButtons(kit.fixes))) : null,
    el("section", { class: "panel" }, el("h3", { text: "Find" }), spots.length ? spots.map((s) => el("div", { class: "srow" }, el("div", null, el("b", { text: s.name }), s.note ? el("div", { class: "s clamp", text: s.note }) : null), s.guide ? el("button", { class: "pill lime", type: "button", text: "Guide me", onclick: () => findGo(s) }) : null)) : el("p", { class: "s", text: "Nothing set up yet. Just ask." })),
    el("section", { class: "panel" }, el("h3", { text: "Messages" }), el("div", { class: "thread" }, v.thread.slice(-10).map((m) => el("div", { class: `msg${m.mine ? " out" : ""}` }, el("span", { class: "by", text: `${m.mine ? "you" : m.who} · ${m.time}` }), expandable(m.text, ""))))));
}
const findGo = async (s) => { const r2 = await api(`api/units/${encodeURIComponent(v.unit)}/find`, { method: "POST", json: { spot: s.id, reservation: v.reservation } }); location.href = `${r2.guide}&back=${encodeURIComponent(location.pathname.split("/").pop() + location.search)}`; };

// "where is the water stop?": the owner's spots, each with its one line, and a guide there by camera and voice
async function findSheet(open = null) {
  kit ||= await api(`api/units/${encodeURIComponent(v.unit)}/home?for=guest`).catch(() => ({ spots: [] }));
  if (!kit.spots.length) return sheet("Find", el("p", { class: "empty", text: "Nothing set up for this flat yet. Just ask below." }));
  const go = async (s) => { const r2 = await api(`api/units/${encodeURIComponent(v.unit)}/find`, { method: "POST", json: { spot: s.id, reservation: v.reservation } }); location.href = `${r2.guide}&back=${encodeURIComponent(location.pathname.split("/").pop() + location.search)}`; };
  const secret = (text) => { const m = String(text).match(/password\s+(\S+?)\.?$/i); return m ? [text.slice(0, m.index + 9), el("span", { class: "secret", text: m[1] })] : [text]; };
  sheet("Find", kit.fixes?.length ? [el("p", { class: "label first", text: "fix it with me" }), el("div", { class: "spotchips" }, fixButtons(kit.fixes, "pill dark"))] : null, el("p", { class: "label", text: "find" }), el("p", { class: "sub", text: "Tap one. Your phone guides you there." }), ...kit.spots.map((s) => el("article", { class: "card fspot" },
    el("div", { class: "row" }, el("b", { text: s.name }), el("span", { class: "grow" }), s.where ? el("span", { class: "chip", text: s.where.split(",")[0].slice(0, 28) }) : null),
    s.note && (open === s.id || kit.spots.length <= 4) ? el("div", { class: "note" }, ...secret(s.note)) : s.note ? el("button", { class: "more", type: "button", text: "show how ↓", onclick: (e) => e.currentTarget.replaceWith(el("div", { class: "note" }, ...secret(s.note))) }) : null,
    s.guide ? el("button", { class: "b ok", type: "button", text: "Guide me there", onclick: () => go(s) }) : null)));
}

// Door instructions are only shown after a code sent to the guest's own phone was typed in.
let pass = ""; try { pass = sessionStorage.getItem(`pass:${r}`) || ""; } catch { /* private mode: ask each time */ }
function unlockSheet() {
  let id = null; const note = el("p", { class: "s", text: "We send a code to the phone on your booking: WhatsApp or a text." }), code = el("input", { class: "in", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", placeholder: "Code" });
  const sendCode = el("button", { class: "b ok wide", type: "button", text: "Send me a code", onclick: async () => { try { const x = await api("api/verify/start", { method: "POST", json: { guest: r } }); id = x.id; note.textContent = `Sent by ${x.sentBy === "WhatsApp" ? "WhatsApp" : "text"} to the number ending ${x.to}.`; form.hidden = false; sendCode.textContent = "Send again"; code.focus(); } catch (e) { note.textContent = e.message; } } });
  const form = el("form", { class: "row", hidden: true, onsubmit: async (e) => { e.preventDefault(); try { pass = (await api("api/verify/check", { method: "POST", json: { id, code: code.value } })).pass; try { sessionStorage.setItem(`pass:${r}`, pass); } catch { /* fine */ } document.querySelectorAll(".veil,.sheet").forEach((n) => n.remove()); await load(); toast("Unlocked"); } catch (err) { note.textContent = err.message; } } }, code, el("button", { class: "b ok", type: "submit", text: "Unlock" }));
  sheet("Check it is you", note, sendCode, form);
}
async function load() { v = await (async () => { const res = await fetch(`api/me/guest?r=${encodeURIComponent(r)}`, { headers: pass ? { "x-settled-pass": pass } : {} }); const d = await res.json(); if (!res.ok) throw new Error(d.error || "That did not work."); return d; })(); kit ||= await api(`api/units/${encodeURIComponent(v.unit)}/home?for=guest`).catch(() => ({ spots: [] })); $("me").textContent = initials(v.guest); r ||= v.reservation; paint(); }

async function confirmFix(p, works) {
  busy = true;
  try { await api("api/me/guest/confirm", { method: "POST", json: { case: p.id, works } }); toast(works ? "Settled ✓ Thank you." : "Sorry. We sent them back."); } catch (e) { toast(e.message); }
  busy = false; await load();
}
// a photo of the problem goes with the complaint to whoever fixes it
async function sendPhoto(file) {
  if (!file) return;
  toast("Sending the photo…");
  try { const res = await fetch(`api/guest/photo?reservation=${encodeURIComponent(r)}`, { method: "POST", body: file }); const d = await res.json(); if (!res.ok) throw new Error(d.error); toast(d.attached ? "Photo added to your problem" : "Photo kept. Now tell us what's wrong."); } catch (e) { toast(e.message || "The photo did not go through."); }
  await load();
}
$("photo").addEventListener("change", (e) => { sendPhoto(e.target.files[0]); e.target.value = ""; });

async function send(call, aloud) {
  busy = true; $("say").placeholder = "one sec…";
  try { const res = await call(); replySpots = res.spots || []; replyFix = res.fix || null; reply = res.heard === false ? "Didn't catch that. Try again?" : (res.replies || []).at(-1) || "Got it. We're on it."; }
  catch (e) { reply = e.message; }
  busy = false; $("say").placeholder = "Tell us what's up"; await load(); scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
  speak(reply);
}
const say = (text) => send(() => api("api/guest/message", { method: "POST", json: { reservation: r, text } }), false);

$("mic").addEventListener("click", async () => {
  if (busy) return;
  if (rec) { const one = rec; rec = null; $("mic").dataset.on = ""; const wav = await one.stop(); return send(() => api(`api/guest/voice?reservation=${encodeURIComponent(r)}`, { method: "POST", body: wav, type: "audio/wav" }), true); }
  stopPlaying();
  try { rec = await record(); $("mic").dataset.on = "1"; $("say").placeholder = "listening… tap to stop"; } catch { toast("No microphone here. Type instead."); }
});
$("bar").addEventListener("submit", (e) => { e.preventDefault(); const t = $("say").value.trim(); if (!t || busy) return; $("say").value = ""; say(t); });

$("signout").addEventListener("click", async () => { await api("api/signout", { method: "POST" }).catch(() => {}); location.href = "./"; });
try { await load(); setInterval(() => { if (!busy && !rec && document.visibilityState === "visible" && !document.querySelector(".sheet") && document.activeElement !== $("say")) load().catch(() => {}); }, 8000); }
catch (e) { $("view").replaceChildren(el("p", { class: "empty", text: e.message })); }
