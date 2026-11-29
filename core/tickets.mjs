// A ticket: the complaint on a responsible person's phone, with the guest's photo, until the guest says it works.
//
//   open      sent to the responsible person (WhatsApp with Done / Reject buttons, or a text with a link)
//   claimed   they pressed Done; the guest is asked in the app whether it really works
//   settled   the guest said it works; owner and responsible person are told
//   rejected  they pressed Reject; the owner and the team see it, the problem stays open
//   (reopen)  the guest said it still does not work: back to open, the responsible person is asked again
//
// Only the texts and the state changes live here; sending is the server's job.
import { randomBytes } from "node:crypto";

export const STATUS = { open: "sent", claimed: "says it's fixed", settled: "settled", rejected: "rejected" };
export const ROLE_NAME = { cleaner: "Cleaner", plumber: "Plumber", electrician: "Electrician", locksmith: "Locksmith", pest: "Pest control", emergency: "On call", owner: "Owner" };

export const newToken = () => randomBytes(12).toString("hex");
const short = (s, n) => { const t = String(s || "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** What the responsible person reads. `link` opens the ticket page with Done / Reject. */
export const forResponsible = (t, { link = "", reopened = false } = {}) =>
  `Settled · ticket ${t.id}${reopened ? " · NOT FIXED YET" : ""}\n${ROLE_NAME[t.role] || "Help"} needed: ${t.title}\n${t.flat}${t.where ? `, ${t.where}` : ""}${t.quote ? `\nGuest: "${short(t.quote, 140)}"` : ""}${t.photos ? `\n${t.photos} photo${t.photos > 1 ? "s" : ""} attached` : ""}${link ? `\nDone or reject: ${link}` : "\nReply DONE or REJECT."}`;

/** What the owner reads, at each step. */
export function forOwner(t, step, { link = "" } = {}) {
  const head = `Settled · ${t.flat}`, follow = link ? `\nFollow it: ${link}` : "";
  if (step === "open") return `${head}: ${t.title}. ${t.to} (${(ROLE_NAME[t.role] || "help").toLowerCase()}) has the ticket.${follow}`;
  if (step === "claimed") return `${head}: ${t.to} says "${t.title}" is fixed. Waiting for the guest to confirm.${follow}`;
  if (step === "settled") return `${head}: settled ✓ ${t.title}. The guest confirmed it works.`;
  if (step === "rejected") return `${head}: ${t.to} rejected the ticket "${t.title}"${t.note ? `: ${short(t.note, 120)}` : ""}. It is still open.${follow}`;
  if (step === "reopened") return `${head}: the guest says "${t.title}" still does not work. ${t.to} was asked again.${follow}`;
  return `${head}: ${t.title}`;
}

/** The state changes. Each returns what has to be told to whom, or null when the step is not allowed now. */
export function act(t, action, { note = "", at = Date.now() } = {}) {
  const tell = (owner, responsible, guest) => ({ owner, responsible, guest });
  if (action === "done" && ["open", "rejected"].includes(t.status)) { t.status = "claimed"; t.claimedAt = at; t.note = short(note, 300); return tell("claimed", null, "confirm"); }
  if (action === "reject" && ["open", "claimed"].includes(t.status)) { t.status = "rejected"; t.rejectedAt = at; t.note = short(note, 300); return tell("rejected", null, null); }
  if (action === "works" && t.status !== "settled") { t.status = "settled"; t.settledAt = at; return tell("settled", "settled", null); }
  if (action === "broken" && t.status === "claimed") { t.status = "open"; t.reopened = (t.reopened || 0) + 1; return tell("reopened", "reopened", null); }
  return null;
}

/** "DONE", "erledigt", "reject: no part" from a text reply or a button. */
export function replyAction(text) {
  const s = String(text || "").trim().toLowerCase();
  if (/^(done|fixed|erledigt|fertig|ok|✓)/.test(s)) return { action: "done", note: s.replace(/^\S+[:\s]*/, "") };
  if (/^(reject|no|nein|can'?t|cannot|abgelehnt)/.test(s)) return { action: "reject", note: s.replace(/^\S+[:\s]*/, "") };
  return null;
}
