// A plain list of the cases, to get to each case's on-site guide. The real board is a separate piece of work.
import { $, el, api } from "./dom.js";
const b = await api("/api/board");
$("clock").textContent = `${b.clock} · ${b.counts.open} open · ${b.counts.proactive} found in the data · ${b.counts.needsPerson} decisions waiting`;
$("list").replaceChildren(...b.cases.map((c) => el("a", { class: "card case", href: `guide.html?case=${encodeURIComponent(c.id)}` },
  el("div", null, el("span", { class: `badge ${c.urgency}`, text: c.urgency }), c.proactive ? el("span", { class: "badge found", text: "found in the data" }) : null, el("span", { class: "badge", text: c.unit })),
  el("div", { class: "t", text: c.title }), el("div", { class: "note", text: `${c.guest || "No guest yet"} · ${c.verdict}` }))));
