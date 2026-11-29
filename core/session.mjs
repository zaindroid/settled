// Who is signed in: an owner or a guest, in a signed cookie. Each person only ever sees their own homes or stays.
// The cookie holds {role, id} and an HMAC of it; a cookie that was changed is ignored.
import { createHmac, timingSafeEqual } from "node:crypto";

const NAME = "settled_me";
const b64 = (s) => Buffer.from(s).toString("base64url");

export function createSessions(secret) {
  const mac = (data) => createHmac("sha256", secret).update(data).digest("base64url");
  return {
    /** The Set-Cookie header value for someone signing in. */
    cookie(who, { secure = false, maxAge = 7 * 86400 } = {}) {
      const data = b64(JSON.stringify({ role: who.role, id: who.id }));
      return `${NAME}=${data}.${mac(data)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
    },
    clear: () => `${NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    /** {role, id} from a request's Cookie header, or null. */
    read(header) {
      const raw = String(header || "").split(/;\s*/).find((c) => c.startsWith(`${NAME}=`))?.slice(NAME.length + 1);
      if (!raw || !raw.includes(".")) return null;
      const [data, sig] = raw.split("."), want = mac(data);
      if (!sig || sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
      try { const who = JSON.parse(Buffer.from(data, "base64url").toString("utf8")); return ["owner", "guest"].includes(who.role) && typeof who.id === "string" ? who : null; } catch { return null; }
    },
  };
}

/** A guest is the same person across stays: by email, else by full name. */
export const guestKey = (r) => String(r?.guest?.email || r?.guest?.fullName || "").toLowerCase();
