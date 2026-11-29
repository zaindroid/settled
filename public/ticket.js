// The ticket on the responsible person's phone: what is wrong, where, the guest's photos, and two buttons.
// The link itself is the key; there is no sign-in for a plumber at a door.
import { $, el, api } from "./dom.js";

const token = new URLSearchParams(location.search).get("t") || "";
const ROLE = { cleaner: "Cleaner", plumber: "Plumber", electrician: "Electrician", locksmith: "Locksmith", pest: "Pest control", emergency: "On call" };
let t = null;

async function step(action) {
  const note = $("note")?.value || "";
  try { t = await api(`api/tickets/${token}/${action}`, { method: "POST", json: { note } }); } catch (e) { $("msg").textContent = e.message; return; }
  paint();
}

function paint() {
  $("tid").textContent = t.id;
  const open = t.status === "open" || t.status === "rejected";
  $("view").replaceChildren(el("div", { class: "app" },
    el("p", { class: "label first", text: `${ROLE[t.role] || "Help"} needed` }),
    el("h1", { class: "hi tight", text: t.title }),
    el("p", { class: "sub", text: t.flat }),
    t.quote ? el("div", { class: "reply" }, el("span", { class: "by", text: "the guest says" }), t.quote) : null,
    t.photos ? el("div", { class: "photos" }, Array.from({ length: t.photos }, (_, i) => el("a", { href: `api/tickets/${token}/photo/${i}`, target: "_blank", rel: "noopener" }, el("img", { src: `api/tickets/${token}/photo/${i}`, alt: `Photo ${i + 1} from the guest` })))) : null,
    el("article", { class: `card ${open ? "dark" : t.status === "settled" ? "lime" : ""}` },
      el("div", { class: "row" }, el("span", { class: `chip ${t.status === "settled" ? "ok" : t.status === "claimed" ? "wait" : t.status === "rejected" ? "warn" : "lime"}`, text: { open: "open", claimed: "waiting for the guest", settled: "settled ✓", rejected: "rejected" }[t.status] })),
      el("div", { class: "t", text: { open: "Is it fixed?", claimed: "Thanks. The guest is asked to confirm.", settled: "The guest confirmed it works. Thank you.", rejected: "You rejected this ticket. Changed your mind?" }[t.status] }),
      open ? [el("input", { class: "in", id: "note", placeholder: "A note, optional", maxlength: "200" }),
        el("div", { class: "btns" }, el("button", { class: "b ok", type: "button", text: "Done ✓", onclick: () => step("done") }), t.status === "open" ? el("button", { class: "b no", type: "button", text: "Reject", onclick: () => step("reject") }) : null)] : null),
    el("p", { class: "s", id: "msg" })));
}

// the maker's help pages for the appliance, found on the web: links only, each with its site
async function manual() {
  try {
    const h = await api(`api/tickets/${token}/help`);
    if (!h.results?.length) return;
    $("view").firstElementChild?.append(el("p", { class: "label", text: `${h.appliance.brand} ${h.appliance.model || ""} · help from the web`.replace(/\s+/g, " ") }),
      el("div", { class: "list" }, h.results.map((r) => el("a", { class: "who", href: r.url, target: "_blank", rel: "noopener noreferrer" }, el("span", { class: "t", text: r.title }), el("span", { class: "s", text: r.site })))));
  } catch { /* the ticket works without it */ }
}

try { t = await api(`api/tickets/${token}`); paint(); manual(); }
catch (e) { $("view").replaceChildren(el("p", { class: "empty", text: e.message })); }
