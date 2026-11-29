// Sign in. In this build you pick who you are; a real deployment puts a login in front of each door.
import { $, el, api } from "./dom.js";
const p = await api("api/people");
const pick = (href, name, sub, cls = "") => el("a", { class: `pick ${cls}`, href }, el("b", { text: name }), el("span", { text: sub }));
$("doors").replaceChildren(
  el("section", { class: "who" }, el("h2", { text: "Arbio team" }), el("p", { text: "Guest Communication, Property Management, Guest Experience." }), pick("desk.html", "Open the desk", "Decisions, cases, the flats", "main")),
  el("section", { class: "who" }, el("h2", { text: "Guest" }), el("p", { text: "The stay, the way in, help, and where a problem stands." }), p.guests.slice(0, 9).map((g) => pick(`guest.html?r=${encodeURIComponent(g.id)}`, g.name, `${g.flat} · ${g.when}`))),
  el("section", { class: "who" }, el("h2", { text: "Owner" }), el("p", { text: "Their flats, what happened, and the answers only they can give." }), p.owners.map((o) => pick(`owner.html?name=${encodeURIComponent(o.name)}`, o.name, o.flats.join(", ")))),
  el("section", { class: "who" }, el("h2", { text: "On site" }), el("p", { text: "Field Ops, cleaners and technicians: today's tasks with place and proof." }), p.field.filter((f) => f.role !== "Technician").map((f) => pick(`field.html?name=${encodeURIComponent(f.name)}`, f.name, f.role === "Cleaner" ? f.about : f.role))));
