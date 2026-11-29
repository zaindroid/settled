// Replies in the guest's language. What is said stays decided by the texts in core/playbook.mjs: a model only
// rewrites that text into the guest's language, and code checks that every number, time, date, code and flat
// name of the source is still there. If one is missing, the source text is sent as it is.
import { LANGUAGES as ALL } from "./lang.mjs";
const LANGUAGES = Object.fromEntries(Object.entries(ALL).filter(([code]) => code !== "en"));   // every language but the source

/** The parts of a text that must survive a rewrite unchanged: numbers, times, dates, codes, and the flat names given. */
export function factsOf(text, names = []) {
  const numbers = [...String(text).matchAll(/\d+(?:[.:,-]\d+)*#?/g)].map((m) => m[0]);
  return [...new Set([...numbers, ...names.filter((n) => n && String(text).includes(n))])];
}

/** Which facts of `source` are missing in `result`. */
export const missingFacts = (source, result, names = []) => factsOf(source, names).filter((f) => !String(result).includes(f));

/**
 * createWriter({generate}) -> write({text, language, keep}) -> {ok, text, missing}
 * `generate` is the cached Gemini client of core/generate.mjs. `keep` is a list of names that must not change.
 */
export function createWriter({ generate, model = "gemini-4-neon" }) {
  return async function write({ text, language, keep = [] }) {
    const name = LANGUAGES[language];
    if (!name || !text) return { ok: false, text, missing: [] };
    const value = await generate({ model, info: { pass: "write" },
      system: `You translate a short message from a company that rents holiday flats to one of its guests into ${name}. Keep the meaning and the order of the sentences. "Steps" are walking paces, never stairs. Keep it as short, plain and friendly as the source. Add nothing and leave nothing out. Every number, time, date, price, code and every name of a person, a company or a flat stays exactly as written, in the same notation: "16:00" stays "16:00", "2026-12-02" stays "2026-12-02", "25%" stays "25%". Use the polite form of address where the language has one. Greet with the usual greeting of that language and the guest's first name.`,
      parts: [{ text }], schema: { type: "OBJECT", properties: { text: { type: "STRING" } }, required: ["text"] } });
    const out = String(value?.text || "").trim();
    const missing = out ? missingFacts(text, out, keep) : ["(empty)"];
    return missing.length ? { ok: false, text, missing } : { ok: true, text: out };
  };
}
