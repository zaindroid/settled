// The way in. Two paths that never mix: someone renting a flat, and someone who owns one.
// In this build you pick who you are; a real deployment puts a login in front of each path.
import { $, el, api } from "./dom.js";

const initials = (name) => name.split(/\s+/).filter((w) => /^[A-ZÄÖÜ]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || name[0];
let people = null;

function landing() {
  const path = (href, cls, tag, title, line) => el("a", { class: `path ${cls}`, href }, el("span", { class: "tag", text: tag }),
    el("div", null, el("h2", null, ...title), el("p", { text: line })), el("span", { class: "go", "aria-hidden": "true", text: "→" }));
  $("view").replaceChildren(el("section", { class: "land" },
    el("h1", { class: "hero" }, "your home,", el("br"), el("i", { class: "serif", text: "handled." })),
    el("p", { class: "lede", text: "Something breaks, we fix it, and you see it happen." }),
    el("div", { class: "paths" },
      path("#/stay", "", "renting", ["I'm ", el("i", { class: "serif", text: "staying" })], "Help in your flat, in your language."),
      path("#/own", "dark", "owning", ["I ", el("i", { class: "serif", text: "own" }), " a home"], "Your flats, and only what needs you.")),
    el("div", { class: "cta" }, el("a", { class: "pill dark big", href: "list.html", text: "+ List a property" }), el("span", { text: "Scan it or upload the floor plan. Renters get a voice guide." })),
    el("div", { class: "foot" }, el("a", { href: "desk.html", text: "Team desk" }), el("a", { href: "#/site", text: "On site" }))));
}

function picker(kind) {
  const conf = {
    stay: { title: ["which ", el("i", { class: "serif", text: "stay" }), "?"], items: people.guests.map((g) => ({ name: g.name, line: g.flat, chip: g.when === "staying now" ? ["here now", "lime"] : [g.when.replace("arrives ", "from "), ""], href: `guest.html?r=${encodeURIComponent(g.id)}`, signin: { role: "guest", id: g.id } })) },
    own: { title: ["which ", el("i", { class: "serif", text: "owner" }), "?"], items: people.owners.map((o) => ({ name: o.name, line: `${o.flats.length} flat${o.flats.length > 1 ? "s" : ""}`, chip: null, href: `owner.html?name=${encodeURIComponent(o.name)}` })) },
    site: { title: ["who's ", el("i", { class: "serif", text: "on site" }), "?"], items: people.field.filter((f) => f.role !== "Technician").map((f) => ({ name: f.name, line: f.role === "Cleaner" ? f.about : f.role, chip: null, href: `field.html?name=${encodeURIComponent(f.name)}` })) },
  }[kind];
  const list = el("div", { class: "list" }), search = el("input", { class: "search", type: "search", placeholder: "Search a name or flat", autocomplete: "off", "aria-label": "Search" });
  const fill = () => { const q = search.value.trim().toLowerCase(), hits = conf.items.filter((i) => !q || `${i.name} ${i.line}`.toLowerCase().includes(q));
    list.replaceChildren(...(hits.length ? hits.map((i) => el("a", { class: "who", href: i.href, onclick: i.signin ? async (e) => { e.preventDefault(); try { const x = await api("api/signin", { method: "POST", json: i.signin }); if (/^[a-z]+\.html(\?[\w=&%.-]*)?$/.test(x.go)) location.href = x.go; } catch { location.href = i.href; } } : null }, el("span", { class: "av", text: initials(i.name) }), el("div", null, el("b", { text: i.name }), el("span", { text: i.line })), i.chip ? el("span", { class: `chip ${i.chip[1]}`, text: i.chip[0] }) : null)) : [el("p", { class: "empty", text: "Nobody by that name." })])); };
  search.addEventListener("input", fill);
  $("view").replaceChildren(el("section", { class: "pick" }, el("a", { class: "back", href: "#/", text: "← back" }), el("h1", null, ...conf.title), kind === "own" ? el("a", { class: "who new", href: "list.html" }, el("span", { class: "av", text: "+" }), el("div", null, el("b", { text: "List a new property" }), el("span", { text: "Scan or floor plan, then the voice guide" }))) : null, conf.items.length > 6 ? search : null, list));
  fill();
}

async function route() {
  const kind = location.hash.replace(/^#\//, "");
  if (!["stay", "own", "site"].includes(kind)) return landing();
  if (!people) { $("view").replaceChildren(el("section", { class: "pick" }, el("div", { class: "skel" }), el("div", { class: "skel" }))); people = await api("api/people"); }
  picker(kind); scrollTo(0, 0);
}
addEventListener("hashchange", route);
route().catch((e) => $("view").replaceChildren(el("p", { class: "empty", text: e.message })));
