// Requests per address and group in a rolling minute. limiter(ip, group, max) -> 0 when the request may
// pass, otherwise the seconds to wait. Kept in memory: enough for one server.
export const LIMITS_PER_MINUTE = { write: 180, code: 8, webhook: 600, position: 900, upload: 120 };

export function createLimiter({ windowMs = 60000, now = () => Date.now() } = {}) {
  const seen = new Map(); // "ip|group" -> times of the requests in the window
  let swept = now();
  return (ip, group, max) => {
    const t = now(), key = `${ip}|${group}`, times = (seen.get(key) || []).filter((x) => t - x < windowMs);
    if (t - swept > windowMs) { swept = t; for (const [k, v] of seen) if (!v.some((x) => t - x < windowMs)) seen.delete(k); }
    if (times.length >= max) { seen.set(key, times); return Math.max(1, Math.ceil((windowMs - (t - times[0])) / 1000)); }
    times.push(t); seen.set(key, times);
    return 0;
  };
}

/** The group a request is counted in. */
export const groupOf = (method, path) =>
  path.startsWith("/webhooks/") ? "webhook"
    : /^\/api\/(verify\/(start|check)|signin)$/.test(path) ? "code"
      : /\/(position|see)$/.test(path) ? "position"
        : method === "PUT" || /\/(photo|voice|scan|plan|tag)$/.test(path) ? "upload" : "write";
