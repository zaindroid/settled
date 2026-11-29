// Which app a message from the shared WhatsApp sandbox belongs to. Pure functions, so they are tested.
//
//   1. a button tap: its id starts with the app's name ("settled:done:…")      -> that app
//   2. the number is in a conversation with an app (the app said so on sending) -> that app
//   3. a delivery status for a message an app sent                              -> that app
//   4. anything else                                                            -> the default app

const digits = (s) => String(s || "").replace(/\D/g, "").replace(/^00/, "");

/** The routing table: apps by name, which one is the default, and the conversations apps announced. */
export function createRoutes(apps, { now = () => Date.now(), ttlMs = 7 * 24 * 3600e3 } = {}) {
  const byName = new Map(apps.map((a) => [a.name, a])), fallback = apps.find((a) => a.default) || apps[0];
  const talking = new Map(), sentBy = new Map();   // phone -> {app, until};  message uuid -> app
  const fresh = (entry) => entry && entry.until > now();
  return {
    apps: byName,
    /** An app is in a conversation with this number (it just sent something there). The latest app wins. */
    claim(app, phone, messageId = null) {
      if (!byName.has(app) || digits(phone).length < 8) return false;
      talking.set(digits(phone), { app, until: now() + ttlMs });
      if (messageId) sentBy.set(String(messageId), app);
      if (sentBy.size > 5000) sentBy.delete(sentBy.keys().next().value);
      return true;
    },
    /** The app an inbound message or a status belongs to, and why. */
    route(m) {
      const tap = String(m?.reply?.id || m?.button?.payload || m?.interactive?.button_reply?.id || "");
      const prefixed = tap.match(/^([a-z0-9-]{2,32}):/);
      if (prefixed && byName.has(prefixed[1])) return { app: byName.get(prefixed[1]), why: "button" };
      if (m?.message_uuid && m?.status && sentBy.has(String(m.message_uuid))) return { app: byName.get(sentBy.get(String(m.message_uuid))), why: "status of its message" };
      const t = talking.get(digits(m?.from));
      if (fresh(t) && byName.has(t.app)) return { app: byName.get(t.app), why: "conversation" };
      return { app: fallback, why: "default" };
    },
  };
}
