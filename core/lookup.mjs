// The maker's own help for a broken appliance, found on the web with Tavily. The flat's data says which
// appliance it is (name, brand, model); the search finds the manual or the troubleshooting page, so the
// person who goes there has it on the ticket. What comes back is outside information: it is shown as links
// with their source, never mixed into what the guest is told.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const words = (s) => String(s || "").toLowerCase().match(/[a-zäöüß]{4,}/g) || [];

/** The appliance a case is about: the one in the flat whose name the case names. Only one with a brand helps a search. */
export function applianceOf(w, c) {
  const u = w.units.find((x) => x.resourceId === c.unit), said = new Set(words(`${c.title} ${c.findingTitle || ""} ${c.quote || ""}`));
  if (!u) return null;
  const hits = (u.equipmentAndAmenities || []).filter((e) => e.type === "equipment" && e.brand)
    .map((e) => ({ e, score: words(e.name).filter((x) => said.has(x)).length / Math.max(1, words(e.name).length) }))
    .filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score);
  const e = hits[0]?.e;
  return e ? { name: e.name, brand: e.brand, model: e.model || null, where: e.location || null } : null;
}

export const helpQuery = (appliance, c) => `${appliance.brand} ${appliance.model || ""} ${appliance.name} ${/not work|does not|kaputt|defekt|broken/i.test(c.title) ? "does not start" : c.title} troubleshooting manual`.replace(/\s+/g, " ").trim();

export function createLookup({ apiKey = "", cacheDir = ".cache/lookup", fetchImpl = fetch, max = 4, timeoutMs = 15000 } = {}) {
  const ready = !!apiKey;
  async function search(query) {
    if (!ready) return { ready: false, query, results: [] };
    const file = cacheDir ? join(cacheDir, `${createHash("sha256").update(query).digest("hex").slice(0, 24)}.json`) : null;
    if (file && existsSync(file)) return { ready: true, cached: true, ...JSON.parse(readFileSync(file, "utf8")) };
    const res = await fetchImpl("https://api.tavily.com/search", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ query, max_results: max, search_depth: "basic", include_answer: false }), signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`Tavily ${res.status}`);
    const json = await res.json();
    // only https links, and only the fields the page shows
    const results = (json.results || []).filter((r) => /^https:\/\//.test(r.url || "")).slice(0, max)
      .map((r) => ({ title: String(r.title || "").slice(0, 120), url: r.url, site: new URL(r.url).hostname.replace(/^www\./, ""), snippet: String(r.content || "").replace(/\s*\[\.\.\.\]\s*/g, " … ").replace(/\s+/g, " ").trim().slice(0, 220) }));
    const out = { query, results };
    if (file) { mkdirSync(cacheDir, { recursive: true }); writeFileSync(file, JSON.stringify(out)); }
    return { ready: true, cached: false, ...out };
  }
  return { ready, search };
}
