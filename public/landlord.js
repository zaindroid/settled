// The owner's app. Three numbers, the few answers only the owner can give, the flats at a glance.
// Details open in a sheet; nothing on the main screen is longer than two lines.
import { $, el, api } from "./dom.js";

const asked = new URLSearchParams(location.search).get("name") || "";
let name = "";   // the signed-in owner, from the session; never from the address
const initials = (n) => n.split(/\s+/).filter((w) => /^[A-ZÄÖÜ]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || n[0];
const callName = (n) => (/gmbh|ag\b|ltd|kg\b/i.test(n) ? n.replace(/\s*(GmbH|AG|Ltd|KG).*$/i, "") : n.split(" ")[0]);
const STATE = { "all fine": ["all good", "ok"], "something is open": ["on it", "wait"], "not fit to let": ["can't let", "warn"] };
let v = null, busy = false;

const toast = (text) => { const t = el("div", { class: "toast", text }); document.body.append(t); setTimeout(() => t.remove(), 2200); };
function sheet(title, ...body) {
  const close = () => { veil.remove(); box.remove(); };
  const veil = el("div", { class: "veil", onclick: close }), box = el("section", { class: "sheet", role: "dialog", "aria-label": title }, el("div", { class: "grab" }), el("h3", { text: title }), ...body);
  document.body.append(veil, box);
}
const short = (t, n = 90) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s; };

async function answer(a, yes) {
  busy = true;
  try { v = await api("api/me/owner/answer", { method: "POST", json: { case: a.case, step: a.step, yes } }); toast(yes ? "Approved. The team takes it from here." : "Noted. The team will call you."); }
  catch (e) { toast(e.message); }
  busy = false; paint();
}

function flatSheet(f) {
  sheet(shortFlat(f.name),
    el("a", { class: "b ok setup", href: `setup.html?unit=${encodeURIComponent(f.id)}&owner=${encodeURIComponent(name)}`, text: "Set up this home →" }),
    f.demo ? el("a", { class: "b ghost setup", href: `guest.html?r=${encodeURIComponent(f.demo.id)}`, text: `Live demo as ${f.demo.guest} →` }) : null,
    el("div", { class: "row" }, el("span", { class: `chip ${STATE[f.state][1]}`, text: STATE[f.state][0] }), f.added ? el("span", { class: "chip lime", text: "added in the app" }) : null, f.where ? el("span", { class: "chip", text: f.where }) : null),
    el("div", { class: "card" }, el("div", { class: "kv first" }, "Now", el("b", { text: f.guest ? f.guest.split(",")[0] : "empty" })), el("div", { class: "kv" }, "Next", el("b", { text: f.next ? f.next.replace(", ", " · ") : "—" }))),
    f.open.length ? el("p", { class: "label", text: "open" }) : null,
    f.open.map((c) => el("div", { class: "card" }, el("b", { text: c.title }), el("div", { class: "s", text: c.verdict }))),
    f.repairs.length ? el("p", { class: "label", text: "repairs" }) : null,
    f.repairs.length ? el("div", { class: "feed" }, f.repairs.slice(0, 4).map((j) => el("div", null, el("time", { text: (j.date || "").slice(5).split("-").reverse().join(".") }), el("span", { class: "clamp1", text: `${j.name} · ${j.status.toLowerCase()}` })))) : null);
}

// A home that is not in the demo pack: the few things a plan needs, and, if wanted, a guest staying now
// so the renter app and the live guide can be demonstrated on it straight away.
function addHomeSheet() {
  const owner = el("input", { class: "in", value: name, maxlength: "60", placeholder: "Owner" });
  const home = el("input", { class: "in", placeholder: "Name, e.g. Kanalblick 4.1", maxlength: "60" });
  const city = el("select", { class: "in" }, el("option", { value: "Berlin", text: "Berlin" }), el("option", { value: "Wien", text: "Wien" }));
  const area = el("input", { class: "in", type: "number", min: "8", max: "500", value: "45", placeholder: "Area in m²" });
  const rooms = el("input", { class: "in", value: "Living and sleeping, Kitchen, Bathroom", placeholder: "Rooms, separated by commas" });
  const floor = el("input", { class: "in", type: "number", min: "0", max: "60", value: "0", placeholder: "Floor" });
  const where = el("input", { class: "in", placeholder: "Where in the building, e.g. 2nd floor, door on the left", maxlength: "80" });
  const ssid = el("input", { class: "in", placeholder: "Wi-Fi network (optional)", maxlength: "40" });
  const password = el("input", { class: "in", placeholder: "Wi-Fi password (optional)", maxlength: "40" });
  const heating = el("input", { class: "in", placeholder: "Heating, e.g. radiators in every room (optional)", maxlength: "120" });
  const demo = el("input", { type: "checkbox", checked: true });
  const go = el("button", { class: "b ok", type: "submit", text: "Add this home" });
  const field = (label, input) => el("label", { class: "fl" }, el("span", { text: label }), input);
  const pair = (...kids) => el("div", { class: "pair" }, ...kids);
  const form = el("form", { class: "card form", onsubmit: async (e) => {
    e.preventDefault();
    if (!home.value.trim()) return home.focus();
    go.disabled = true; go.textContent = "Adding…";
    try {
      const r = await api("api/units", { method: "POST", json: { owner: owner.value, name: home.value, city: city.value, area: area.value, rooms: rooms.value, floor: floor.value, location: where.value, ssid: ssid.value, password: password.value, heating: heating.value, demo: demo.checked } });
      location.href = r.setup;
    } catch (err) { toast(err.message); go.disabled = false; go.textContent = "Add this home"; }
  } },
    pair(field("Home", home), field("Owner", owner)),
    pair(field("City", city), field("Area, m²", area)),
    field("Rooms", rooms),
    pair(field("Floor", floor), field("Where in the building", where)),
    pair(field("Wi-Fi network", ssid), field("Wi-Fi password", password)),
    field("Heating", heating),
    el("label", { class: "check" }, demo, el("span", { text: "Add a demo guest, staying now, to show the renter app" })),
    go);
  sheet("Add a home", el("p", { class: "sub", text: "Just enough for a plan. You add the spots and the people to call next." }), form);
}

// "Lindenhof Loft 31" is just "Loft 31" when every flat of this owner is in Lindenhof
const shortFlat = (n) => { const first = (x) => x.split(" ")[0]; return v.flats.length > 1 && v.flats.every((f) => first(f.name) === first(n)) && n.split(" ").length > 1 ? n.split(" ").slice(1).join(" ") : n; };

function paint() {
  const open = v.flats.reduce((n, f) => n + f.open.length, 0);
  $("view").replaceChildren(el("div", { class: "app wide" },
    el("h1", { class: "hi" }, "hi, ", el("i", { class: "serif", text: callName(v.owner) })),
    el("div", { class: "row hirow" }, el("p", { class: "sub", text: `${v.flats.length} flat${v.flats.length > 1 ? "s" : ""} with Arbio` }), el("span", { class: "grow" }), el("a", { class: "pill lime", href: `list.html?owner=${encodeURIComponent(name)}`, text: "+ List a property" })),
    el("div", { class: "stats" },
      el("div", { class: `stat${v.asks.length ? " lime" : ""}` }, el("b", { text: String(v.asks.length) }), el("span", { text: "need you" })),
      el("div", { class: "stat" }, el("b", { text: String(open) }), el("span", { text: "in progress" })),
      el("div", { class: "stat" }, el("b", { text: String(v.settled.length) }), el("span", { text: "settled" }))),
    v.asks.length ? [el("p", { class: "label", text: "needs you" }), el("div", { class: "asks" }, v.asks.map((a) => el("article", { class: "card dark" },
      el("div", { class: "row" }, el("span", { class: "chip lime", text: shortFlat(a.flat) }), el("span", { class: "grow" }), el("span", { class: "sub", text: a.since })),
      el("div", { class: "t", text: a.title }),
      el("div", { class: "s clamp", text: a.question }),
      a.why.length ? el("details", { class: "why" }, el("summary", { text: "why ↓" }), a.why.map((w) => el("p", { text: short(w, 220) }))) : null,
      el("div", { class: "btns" }, el("button", { class: "b ok", type: "button", text: "Approve", onclick: () => answer(a, true) }), el("button", { class: "b no", type: "button", text: "Not yet", onclick: () => answer(a, false) })))))] : null,
    el("p", { class: "label", text: "your flats" }),
    el("div", { class: "flats" }, v.flats.map((f) => el("article", { class: "flat", tabindex: "0", onclick: () => flatSheet(f), onkeydown: (e) => { if (e.key === "Enter") flatSheet(f); } },
      el("div", { class: "row" }, el("h4", { text: shortFlat(f.name) }), el("span", { class: "grow" }), el("span", { class: `chip ${STATE[f.state][1]}`, text: STATE[f.state][0] })),
      el("div", { class: "who-now" }, el("span", { class: "av", text: f.guest ? initials(f.guest) : "–" }), el("span", { class: "clamp1", text: f.guest ? `${f.guest.split(",")[0]} · ${f.guest.split("until ")[1] ? "until " + f.guest.split("until ")[1].slice(5).split("-").reverse().join(".") : ""}` : f.next ? `empty · next ${f.next.split(", ")[1].slice(5).split("-").reverse().join(".")}` : "empty" })),
      el("a", { class: "setuplink", href: `setup.html?unit=${encodeURIComponent(f.id)}&owner=${encodeURIComponent(name)}`, text: "3D, spots & contacts →", onclick: (e) => e.stopPropagation() }),
      f.open.length ? el("ul", { class: "opens" }, f.open.slice(0, 3).map((c) => el("li", { class: "clamp1", text: c.title.replace(` of ${f.name}`, "").replace(` in ${f.name}`, "") })), f.open.length > 3 ? el("li", { text: `+${f.open.length - 3} more` }) : null) : el("p", { class: "calm", text: "nothing open" }))), el("a", { class: "flat add", href: `list.html?owner=${encodeURIComponent(name)}` }, el("span", { class: "plus", text: "+" }), el("b", { text: "Add a home" }), el("span", { class: "s muted", text: "Set it up once, then show the renter app live." }))),
    v.tickets?.length ? [el("p", { class: "label", text: "tickets" }), el("div", { class: "feed tickets" }, v.tickets.slice(0, 10).map((t) => el("div", null, el("time", { text: t.id }), el("span", { class: "clamp1" }, el("b", { text: shortFlat(t.flat) }), ` · ${t.title} · ${t.to}`), el("span", { class: `chip ${t.status === "settled" ? "ok" : t.status === "rejected" ? "warn" : t.status === "claimed" ? "wait" : "lime"}`, text: { open: "open", claimed: "fixed? asking guest", settled: "settled ✓", rejected: "rejected" }[t.status] }))))] : null,
    v.log.length ? [el("p", { class: "label", text: "lately" }), el("div", { class: "feed" }, v.log.slice(0, 6).map((l) => el("div", null, el("time", { text: l.time }), el("span", { class: "clamp1", text: `${l.flat.replace(/^\S+\s/, "")} · ${short(l.text, 80)}` }))))] : null));
}

async function load() { v = await api("api/me/owner"); name = v.owner; $("me").textContent = initials(v.owner); paint(); }

// Signing in: the owner gets a code on their phone, types it, and only then sees their homes.
function lockScreen(who) {
  const note = el("p", { class: "sub", text: "We text a code to the phone on your account." }), code = el("input", { class: "in big", inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", placeholder: "Code" });
  let id = null;
  const form = el("form", { class: "card form", hidden: true, onsubmit: async (e) => { e.preventDefault(); try { await api("api/verify/check", { method: "POST", json: { id, code: code.value } }); await start(); } catch (err) { note.textContent = err.message; code.select(); } } }, code, el("button", { class: "b ok big", type: "submit", text: "Open my homes" }));
  const ask = el("button", { class: "b ok big", type: "button", text: "Text me a code", onclick: async () => { try { const x = await api("api/verify/start", { method: "POST", json: { owner: who } }); id = x.id; note.textContent = x.sentBy === "text message" ? `Sent to the number ending ${x.to}.` : `Code written to ${x.sentBy}.`; form.hidden = false; ask.textContent = "Send again"; code.focus(); } catch (err) { note.textContent = err.message; } } });
  $("me").textContent = "";
  $("view").replaceChildren(el("div", { class: "app lock" }, el("h1", { class: "hi" }, "sign ", el("i", { class: "serif", text: "in" })), el("p", { class: "sub", text: who }), el("div", { class: "card form" }, note, ask), form));
}
async function start() {
  const me = await api("api/session").catch(() => ({}));
  if (me.role === "owner" && (!asked || asked === me.id)) return load();
  if (!asked) { location.href = "./#/own"; return; }
  lockScreen(asked);
}
$("signout").addEventListener("click", async () => { await api("api/signout", { method: "POST" }).catch(() => {}); location.href = "./"; });
try { await start(); setInterval(() => { if (v && !busy && document.visibilityState === "visible" && !document.querySelector(".sheet")) load().catch(() => {}); }, 8000); }
catch (e) { $("view").replaceChildren(el("p", { class: "empty", text: e.message })); }
