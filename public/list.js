// Listing a property, in four short steps: the home, where things are, the 3D model, done.
// The model comes from a LiDAR scan (OBJ or PLY from a scanner app) or a photo of the floor plan, or it is
// drawn from the rooms. Every spot set here can be found by a renter with the voice guide.
import { $, el, api } from "./dom.js";

const q = new URLSearchParams(location.search);
const ROOMS = ["Living room", "Bedroom", "Bedroom 2", "Kitchen", "Bathroom", "Living and sleeping", "Balcony", "Office"];
const FACTS = [
  ["hot", "Hot water", "🚿", "Boiler or tank: what to press when it's cold", "Bathroom"],
  ["heat", "Heating", "🔥", "How to turn it on, or reset it", "Bathroom"],
  ["power", "Main switch", "⚡", "Where the fuse box is", "Hallway"],
  ["water", "Water stop", "🚰", "Where to turn the water off", "Bathroom"],
];
const d = { name: "", owner: q.get("owner") || "", ownerPhone: "", guestName: "Demo Guest", guestPhone: "", city: "Berlin", area: 55, floor: 1, location: "", rooms: ["Living room", "Bedroom", "Kitchen", "Bathroom"], demo: true, ssid: "", password: "", router: "Hallway", facts: {} };
let step = 1, made = null, plan = null, busy = false;
let signedIn = false;
try { const me = await api("api/session"); if (me.role === "owner") { signedIn = true; d.owner = me.id; } } catch { /* not signed in: the owner types their name */ }
if (q.get("owner")) $("leave").href = `owner.html?name=${encodeURIComponent(q.get("owner"))}`;

const toast = (text) => { const t = el("div", { class: "toast", text }); document.body.append(t); setTimeout(() => t.remove(), 2600); };
const field = (label, input) => el("label", { class: "fld" }, el("span", { text: label }), input);
const input = (key, attrs = {}) => { const i = el("input", { class: "in", value: d[key] ?? "", ...attrs }); i.addEventListener("input", () => { d[key] = attrs.type === "number" ? Number(i.value) : i.value; }); return i; };
const roomSelect = (value, onchange) => { const s = el("select", { class: "in" }, [...d.rooms, "Hallway"].map((r) => el("option", { value: r, text: r, ...(r === value ? { selected: true } : {}) }))); s.addEventListener("change", () => onchange(s.value)); return s; };

function steps() {
  return el("div", { class: "steps" }, ["Home", "Where things are", "3D model", "Ready"].map((t, i) => el("span", { class: i + 1 === step ? "on" : i + 1 < step ? "done" : "" }, el("b", { text: String(i + 1) }), t)));
}

function one() {
  const custom = el("input", { class: "in", placeholder: "Another room", maxlength: "30" });
  const add = () => { const v = custom.value.trim(); if (v && !d.rooms.includes(v)) d.rooms.push(v); custom.value = ""; paint(); };
  custom.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } });
  return [
    el("h1", { class: "hi" }, "list a ", el("i", { class: "serif", text: "home" })),
    el("p", { class: "sub", text: "Just enough to draw it. Everything can change later." }),
    el("div", { class: "card form wide" },
      field("Name", input("name", { placeholder: "e.g. Kreuzberg Loft 4", maxlength: "60", required: true })),
      signedIn ? el("p", { class: "sub", text: `Listing as ${d.owner}` }) : el("div", { class: "two" }, field("Owner", input("owner", { placeholder: "Your name", maxlength: "60" })), field("Your mobile, for sign-in codes", input("ownerPhone", { type: "tel", placeholder: "+49 170 1234567", maxlength: "24" }))),
      el("div", { class: "two" }, field("City", input("city", { maxlength: "40" }))),
      el("div", { class: "two" }, field("Size, m²", input("area", { type: "number", min: "8", max: "500" })), field("Floor", input("floor", { type: "number", min: "0", max: "60" }))),
      field("Where in the building", input("location", { placeholder: "e.g. 2nd floor, left", maxlength: "80" })),
      el("span", { class: "fl", text: "Rooms" }),
      el("div", { class: "spotchips" }, ROOMS.concat(d.rooms.filter((r) => !ROOMS.includes(r))).map((r) => el("button", { type: "button", class: `pill${d.rooms.includes(r) ? " dark" : ""}`, text: r, onclick: () => { d.rooms = d.rooms.includes(r) ? d.rooms.filter((x) => x !== r) : [...d.rooms, r]; paint(); } }))),
      el("div", { class: "row" }, custom, el("button", { class: "pill", type: "button", text: "+ Add", onclick: add })),
      d.demo ? el("div", { class: "two" }, field("Demo guest", input("guestName", { maxlength: "60" })), field("Guest's mobile, for the door code", input("guestPhone", { type: "tel", placeholder: "optional", maxlength: "24" }))) : null,
      el("label", { class: "check" }, Object.assign(el("input", { type: "checkbox", ...(d.demo ? { checked: true } : {}) }), { onchange: (e) => { d.demo = e.target.checked; paint(); } }), el("span", { text: "Add a demo guest, staying now, to show the renter app" }))),
    el("div", { class: "foot2" }, el("button", { class: "b ok big", type: "button", text: "Next →", onclick: () => { if (!d.name.trim()) return toast("Give the home a name."); if (!d.owner.trim()) return toast("Give your name as the owner."); if (!d.rooms.length) return toast("Pick at least one room."); step = 2; paint(); } })),
  ];
}

function two() {
  return [
    el("h1", { class: "hi" }, "where ", el("i", { class: "serif", text: "things are" })),
    el("p", { class: "sub", text: "Renters find these with the voice guide. Skip any you don't know." }),
    el("div", { class: "card form wide" },
      el("div", { class: "row" }, el("span", { class: "ic2", text: "📶" }), el("b", { text: "Wi-Fi" })),
      el("div", { class: "two" }, field("Network", input("ssid", { placeholder: "Network name", maxlength: "40" })), field("Password", input("password", { maxlength: "40" }))),
      field("Router is in", roomSelect(d.router, (v) => { d.router = v; }))),
    FACTS.map(([key, name, icon, hint, room]) => { const f = (d.facts[key] ||= { room, note: "" }); const note = el("input", { class: "in", placeholder: hint, maxlength: "200", value: f.note }); note.addEventListener("input", () => { f.note = note.value; });
      return el("div", { class: "card form wide" }, el("div", { class: "row" }, el("span", { class: "ic2", text: icon }), el("b", { text: name })), el("div", { class: "two" }, field("Room", roomSelect(f.room, (v) => { f.room = v; })), field("What to do there", note))); }),
    el("div", { class: "foot2" }, el("button", { class: "b ghost big", type: "button", text: "← Back", onclick: () => { step = 1; paint(); } }), el("button", { class: "b ok big", type: "button", text: busy ? "Saving…" : "Save and continue →", onclick: save })),
  ];
}

async function save() {
  if (busy) return; busy = true; paint();
  try {
    if (!made) {
      made = await api("api/units", { method: "POST", json: { name: d.name, owner: d.owner, ownerPhone: d.ownerPhone, guestName: d.guestName, guestPhone: d.guestPhone, city: d.city, area: d.area, floor: d.floor, location: d.location, rooms: d.rooms, ssid: d.ssid, password: d.password, router: d.router, demo: d.demo } });
      for (const [key, name] of FACTS) { const f = d.facts[key]; if (f?.note.trim()) await api(`api/units/${made.unit}/home/spots`, { method: "POST", json: { name, where: f.room, note: f.note } }); }
    }
    step = 3;
  } catch (e) { toast(e.message); }
  busy = false; paint();
}

async function upload(kind, file) {
  if (!file) return;
  busy = true; paint();
  const width = Math.round(Math.sqrt(d.area * 1.45) * 10) / 10, rooms = encodeURIComponent(d.rooms.join(","));
  try {
    const res = await fetch(`api/units/${made.unit}/${kind === "scan" ? "scan" : `plan?width=${width}&`}${kind === "scan" ? "?" : ""}rooms=${rooms}`, { method: "POST", body: file });
    const out = await res.json(); if (!res.ok) throw new Error(out.error || "That did not work.");
    plan = out; toast(`${out.rooms.length} rooms found`);
  } catch (e) { toast(e.message); }
  busy = false; paint();
}

function three() {
  const scan = el("input", { type: "file", accept: ".obj,.ply", hidden: true, onchange: () => upload("scan", scan.files[0]) });
  const photo = el("input", { type: "file", accept: "image/*", hidden: true, onchange: () => upload("plan", photo.files[0]) });
  return [
    el("h1", { class: "hi" }, "the ", el("i", { class: "serif", text: "3D model" })),
    el("p", { class: "sub", text: "Pick one. You can change it any time." }),
    el("div", { class: "options" },
      el("label", { class: "option dark" }, scan, el("span", { class: "oi", text: "◎" }), el("b", { text: "Scan with LiDAR" }), el("span", { text: "iPhone Pro: scan the flat with a scanner app, export OBJ or PLY, upload it here." }), el("span", { class: "pill lime", text: "Upload scan" })),
      el("label", { class: "option" }, photo, el("span", { class: "oi", text: "▦" }), el("b", { text: "Floor plan" }), el("span", { text: "A photo or image of the floor plan. The rooms are traced from it." }), el("span", { class: "pill dark", text: "Upload plan" }))),
    busy ? el("div", { class: "card" }, el("div", { class: "now" }, el("span", { class: "dot" }), "Building the model…")) : null,
    el("div", { class: "card model" },
      el("div", { class: "row" }, el("span", { class: "chip dark", text: plan ? `from a ${plan.source}` : "drawn from the rooms" }), el("span", { class: "chip", text: `${plan ? plan.rooms.length : d.rooms.length + 1} rooms` })),
      el("iframe", { class: "twin3d", title: `3D model of ${d.name}`, src: `api/units/${made.unit}/twin?v=${Date.now()}` }),
      plan ? el("div", { class: "rename" }, el("span", { class: "fl", text: "Name the rooms" }), plan.rooms.map((r) => { const i = el("input", { class: "in", value: r.name, maxlength: "40" }); i.addEventListener("change", async () => { try { await api(`api/units/${made.unit}/plan/room`, { method: "POST", json: { id: r.id, name: i.value } }); r.name = i.value; toast("Renamed"); } catch (e) { toast(e.message); } }); return field(r.size, i); })) : null),
    el("div", { class: "foot2" }, el("button", { class: "b ok big", type: "button", text: plan ? "Use this model →" : "Use the drawn plan →", onclick: () => { step = 4; paint(); } })),
  ];
}

function four() {
  const owner = encodeURIComponent(made.owner);
  return [
    el("h1", { class: "hi" }, el("i", { class: "serif", text: "ready." })),
    el("p", { class: "sub", text: `${d.name} is listed. Renters can find things and fix common problems with the voice guide.` }),
    el("div", { class: "options" },
      made.guest ? el("a", { class: "option dark", href: `guest.html?r=${encodeURIComponent(made.guest)}` }, el("span", { class: "oi", text: "◉" }), el("b", { text: "Open as the renter" }), el("span", { text: "The demo guest's app: ask, find, fix it with the voice guide." }), el("span", { class: "pill lime", text: "Live demo →" })) : null,
      el("a", { class: "option", href: made.setup }, el("span", { class: "oi", text: "✎" }), el("b", { text: "Finish the setup" }), el("span", { text: "More spots, tag them with the camera, who to call." }), el("span", { class: "pill dark", text: "Set up →" }))),
    el("div", { class: "foot2" }, el("a", { class: "b ghost big", href: `owner.html?name=${owner}`, text: signedIn ? "Your flats" : "Sign in to your flats" })),
  ];
}

function paint() {
  $("view").replaceChildren(el("div", { class: "app listing" }, steps(), ...[one, two, three, four][step - 1]().flat(Infinity).filter(Boolean)));
  scrollTo(0, 0);
}
paint();
