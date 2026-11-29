// An owner sets up a home once: the flat in 3D, the spots a renter may look for (with one line on what to do
// there), and who gets the ticket when something breaks. Renters then find things themselves, guided by the
// phone, and the right person is called.
import { $, el, api } from "./dom.js";

const q = new URLSearchParams(location.search), unit = q.get("unit") || "", owner = q.get("owner") || "";
const ICON = { "Wi-Fi": "📶", "Main switch": "⚡", "Water stop": "🚰", Heating: "🔥", "Hot water": "🚿", Bins: "🗑️", Keys: "🔑" };
let h = null, tab = "spots", draft = null, busy = false;
if (owner) $("backOwner").href = `owner.html?name=${encodeURIComponent(owner)}`;

const toast = (text) => { const t = el("div", { class: "toast", text }); document.body.append(t); setTimeout(() => t.remove(), 2200); };
const call = async (fn, done) => { if (busy) return; busy = true; try { h = await fn(); if (done) toast(done); } catch (e) { toast(e.message); } busy = false; paint(); };

function model() {
  const frame = el("iframe", { class: "twin3d", title: `3D model of ${h.flat}`, src: `api/units/${encodeURIComponent(unit)}/twin`, onload: () => frame.contentWindow?.postMessage({ type: "figure.call", name: "set_pins", args: { pins: h.marks.map((m) => ({ id: m.id, x: m.x, y: m.y, z: 0.4, label: m.name, kind: "open" })) } }, location.origin) });
  const file = el("input", { type: "file", accept: ".obj,.ply", hidden: true, onchange: async () => { const f = file.files[0]; if (!f) return; toast("Reading the scan…"); try { const res = await fetch(`api/units/${encodeURIComponent(unit)}/scan?rooms=${encodeURIComponent(h.outline.rooms.map((r) => r.name).join(","))}`, { method: "POST", body: f }); const d = await res.json(); if (!res.ok) throw new Error(d.error); toast(`Scan read: ${d.rooms.length} rooms`); } catch (e) { toast(e.message || "That scan could not be read."); } await load(); } });
  return [
    el("div", { class: "row" }, el("span", { class: "chip dark", text: h.plan === "schematic" ? "drawn from the room list" : `from a ${h.plan}` }), el("span", { class: "chip", text: `${h.outline.rooms.length} rooms` }), el("span", { class: "chip lime", text: `${h.marks.length} spots` })),
    frame,
    el("div", { class: "acts2" },
      el("button", { class: "b ok", type: "button", text: "Walk & tag with camera", onclick: async () => { const r = await api(`api/units/${encodeURIComponent(unit)}/find`, { method: "POST", json: {} }); location.href = `${r.guide}&back=${encodeURIComponent(location.pathname.split("/").pop() + location.search)}`; } }),
      el("label", { class: "b ghost", text: "Upload a 3D scan" }, file),
      h.plan !== "schematic" ? el("button", { class: "b ghost", type: "button", text: "Use the drawn plan", onclick: () => call(() => api(`api/units/${encodeURIComponent(unit)}/plan`, { method: "DELETE" }).then(load0)) }) : null),
    el("p", { class: "hint", text: "Scan with any LiDAR scanner app and export OBJ or PLY. Or walk the flat with the camera and tag spots as you go." }),
  ];
}

function spotForm() {
  const name = el("input", { class: "in", placeholder: "Name, e.g. Water stop", maxlength: "40", value: draft?.name || "" });
  const where = el("select", { class: "in" }, h.outline.rooms.map((r) => el("option", { value: r.name, text: r.name })), el("option", { value: "outside the flat", text: "Outside the flat" }));
  const note = el("textarea", { class: "in", rows: "2", maxlength: "240", placeholder: draft?.hint || "What to do there, in one line" });
  return el("form", { class: "card form", onsubmit: (e) => { e.preventDefault(); if (!name.value.trim()) return name.focus(); call(() => api(`api/units/${encodeURIComponent(unit)}/home/spots`, { method: "POST", json: { name: name.value, where: where.value, note: note.value } }), "Spot added"); draft = null; } },
    el("div", { class: "row" }, el("b", { text: "New spot" }), el("span", { class: "grow" }), el("button", { class: "x", type: "button", "aria-label": "Close", text: "×", onclick: () => { draft = null; paint(); } })),
    name, where, note, el("button", { class: "b ok", type: "submit", text: "Save spot" }));
}

function spots() {
  const have = new Set(h.kit.spots.map((s) => s.name)), placed = new Set(h.marks.map((m) => m.id));
  return [
    el("div", { class: "row sugg" }, h.suggested.filter(([n]) => !have.has(n)).map(([n, hint]) => el("button", { class: "pill", type: "button", text: `+ ${n}`, onclick: () => { draft = { name: n, hint }; paint(); } })), el("button", { class: "pill dark", type: "button", text: "+ Other", onclick: () => { draft = { name: "", hint: "" }; paint(); } })),
    draft ? spotForm() : null,
    el("div", { class: "grid2" }, h.kit.spots.map((s) => el("article", { class: "card spot" },
      el("div", { class: "row" }, el("span", { class: "ic", text: ICON[s.name] || "📍" }), el("b", { text: s.name }), el("span", { class: "grow" }), el("button", { class: "x", type: "button", "aria-label": `Remove ${s.name}`, text: "×", onclick: () => call(() => api(`api/units/${encodeURIComponent(unit)}/home/spots/${s.id}`, { method: "DELETE" }), "Removed") })),
      el("div", { class: "row" }, el("span", { class: `chip ${placed.has(s.id) ? "" : "wait"}`, text: placed.has(s.id) ? (h.marks.find((m) => m.id === s.id)?.room || "").replace(/-/g, " ") || s.where : "not on the map" }), s.source === "data" ? el("span", { class: "chip", text: "from listing" }) : null),
      s.note ? el("div", { class: "s clamp", text: s.note }) : el("div", { class: "s muted", text: "No instruction yet" }))),
      h.marks.filter((m) => m.tagged).map((m) => el("article", { class: "card spot" }, el("div", { class: "row" }, el("span", { class: "ic", text: "📷" }), el("b", { text: m.name })), el("div", { class: "row" }, el("span", { class: "chip lime", text: "tagged with camera" })), m.note ? el("div", { class: "s clamp", text: m.note }) : null))),
  ];
}

function contacts() {
  const role = el("select", { class: "in" }, Object.entries(h.roles).map(([k, v]) => el("option", { value: k, text: v })));
  const name = el("input", { class: "in", placeholder: "Name or company", maxlength: "60" }), phone = el("input", { class: "in", type: "tel", placeholder: "Phone, e.g. +49 170 1234567", maxlength: "30" });
  const wa = el("input", { type: "checkbox", id: "wa" });
  return [
    el("div", { class: "grid2" }, h.kit.contacts.map((c) => el("article", { class: "card spot" },
      el("div", { class: "row" }, el("span", { class: "chip dark", text: h.roles[c.role] }), el("span", { class: "grow" }), el("button", { class: "x", type: "button", "aria-label": `Remove ${c.name}`, text: "×", onclick: () => call(() => api(`api/units/${encodeURIComponent(unit)}/home/contacts/${c.id}`, { method: "DELETE" }), "Removed") })),
      el("b", { class: "big", text: c.name }),
      el("div", { class: "row" }, c.phone ? el("span", { class: "s", text: c.phone }) : el("span", { class: "s muted", text: "no phone" }), el("span", { class: "grow" }), c.whatsapp ? el("span", { class: "chip ok", text: "WhatsApp" }) : c.source === "data" ? el("span", { class: "chip", text: "team default" }) : el("span", { class: "chip", text: "in app" }))))),
    el("form", { class: "card form", onsubmit: (e) => { e.preventDefault(); call(() => api(`api/units/${encodeURIComponent(unit)}/home/contacts`, { method: "POST", json: { role: role.value, name: name.value, phone: phone.value, whatsapp: wa.checked } }), "Contact saved"); } },
      el("b", { text: "Add someone" }), role, name, phone, el("label", { class: "check", for: "wa" }, wa, el("span", { text: "Send tickets to them on WhatsApp" })), el("button", { class: "b ok", type: "submit", text: "Save contact" })),
    h.tickets.length ? [el("p", { class: "label", text: "tickets" }), el("div", { class: "feed" }, h.tickets.slice(-8).reverse().map((t) => el("div", null, el("time", { text: t.id }), el("span", { class: "clamp1", text: `${t.to} · ${t.title}` }), el("span", { class: `chip ${t.sent?.sent ? "ok" : ""}`, text: t.sent?.sent ? "WhatsApp ✓" : t.via === "WhatsApp" ? "WhatsApp" : "in app" }))))] : null,
  ];
}

async function removeHome() {
  if (!confirm(`Remove ${h.flat}? Its spots, plan and demo stay go too.`)) return;
  busy = true;
  try { await api(`api/units/${encodeURIComponent(unit)}`, { method: "DELETE" }); location.href = owner ? `owner.html?name=${encodeURIComponent(owner)}` : "./"; }
  catch (e) { toast(e.message); busy = false; }
}

function paint() {
  const tabs = [["model", "3D model"], ["spots", `Spots ${h.kit.spots.length}`], ["contacts", `Contacts ${h.kit.contacts.length}`]];
  $("view").replaceChildren(el("div", { class: "app wide" },
    el("h1", { class: "hi" }, "set up ", el("i", { class: "serif", text: h.flat.toLowerCase() })),
    el("p", { class: "sub", text: "Once. Then renters find things themselves, and the right person gets the ticket." }),
    h.added || h.demo ? el("div", { class: "demo" },
      h.added ? el("span", { class: "chip lime", text: "added in the app" }) : null,
      h.owner ? el("span", { class: "chip", text: h.owner }) : null,
      h.demo ? el("a", { class: "b ok", href: `guest.html?r=${encodeURIComponent(h.demo.id)}`, text: `Live demo as ${h.demo.guest} →` }) : null,
      h.added ? el("button", { class: "b ghost", type: "button", text: "Remove this home", onclick: removeHome }) : null) : null,
    el("div", { class: "seg", role: "tablist" }, tabs.map(([k, label]) => el("button", { type: "button", role: "tab", "aria-selected": String(tab === k), class: tab === k ? "on" : "", text: label, onclick: () => { tab = k; paint(); } }))),
    ...({ model, spots, contacts }[tab]()).flat(Infinity).filter(Boolean)));
}
const load0 = () => api(`api/units/${encodeURIComponent(unit)}/home`);
async function load() { h = await load0(); paint(); }
try { await load(); } catch (e) { $("view").replaceChildren(el("p", { class: "empty", text: e.message })); }
