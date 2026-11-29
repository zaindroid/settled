// The case log: one row for everything that happens on a case (opened, a message, a ticket, a proof photo,
// closed) and one per model call. With CLICKHOUSE_URL set the rows go to ClickHouse over its HTTP interface
// and the numbers on the desk are asked from it; without it they are appended to out/caselog.jsonl and
// counted in memory. Logging never holds a request up or fails it.
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const EVENTS = "settled_events", CALLS = "settled_calls";
const TABLES = [
  `CREATE TABLE IF NOT EXISTS ${EVENTS} (at DateTime64(3), case_id String, unit String, flat String, category String, kind String, by String, text String) ENGINE = MergeTree ORDER BY (case_id, at)`,
  `CREATE TABLE IF NOT EXISTS ${CALLS} (at DateTime64(3), pass String, model String, ms UInt32, tokens UInt32, cached UInt8) ENGINE = MergeTree ORDER BY at`,
];
const stamp = (ms) => new Date(ms).toISOString().replace("T", " ").replace("Z", "");
const PROOF = new Set(["proof photo", "proof", "closed", "settled"]);

export function createCaseLog({ clickhouseUrl = "", user = "default", password = "", file = "out/caselog.jsonl", fetchImpl = fetch, now = () => Date.now(), flushMs = 1500 } = {}) {
  const clickhouse = clickhouseUrl ? clickhouseUrl.replace(/\/$/, "") : "";
  const headers = { "x-clickhouse-user": user, ...(password ? { "x-clickhouse-key": password } : {}) };
  const query = async (sql, body) => {
    const res = await fetchImpl(`${clickhouse}/?query=${encodeURIComponent(sql)}`, { method: "POST", headers, body: body ?? "", signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`ClickHouse ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res;
  };
  const memory = { events: [], calls: { requests: 0, cached: 0, ms: 0, tokens: 0 } };
  const seen = new Map(); // case id -> timeline lines already logged
  const closed = new Set(); // cases already logged as settled
  const waiting = { [EVENTS]: [], [CALLS]: [] };
  let ready = null, timer = null, warned = false;
  const warn = (error) => { if (!warned) { warned = true; console.error(`Case log: ${error.message}. Rows are kept in ${file} instead.`); } };
  const toFile = (row) => { try { mkdirSync(dirname(file), { recursive: true }); appendFileSync(file, JSON.stringify(row) + "\n"); } catch { /* a log that cannot be written must not stop the app */ } };
  async function flush() {
    timer = null;
    for (const table of [EVENTS, CALLS]) {
      const rows = waiting[table].splice(0);
      if (!rows.length) continue;
      try {
        ready ||= (async () => { for (const sql of TABLES) await query(sql); })();
        await ready;
        await query(`INSERT INTO ${table} FORMAT JSONEachRow`, rows.map((row) => JSON.stringify(row)).join("\n"));
      } catch (error) { ready = null; warn(error); rows.forEach(toFile); }
    }
  }
  const write = (table, row) => {
    if (!clickhouse) return toFile({ table, ...row });
    waiting[table].push(row);
    timer ||= setTimeout(flush, flushMs);
    timer.unref?.();
  };
  const summary = (rows) => {
    const byKind = {}, byCategory = {}, first = {}, proof = {};
    for (const e of rows) {
      byKind[e.kind] = (byKind[e.kind] || 0) + 1;
      const c = (byCategory[e.category] ||= { cases: new Set(), events: 0 }); c.cases.add(e.case_id); c.events++;
      const t = new Date(e.at.replace(" ", "T") + "Z").getTime();
      first[e.case_id] = Math.min(first[e.case_id] ?? t, t);
      if (PROOF.has(e.kind)) proof[e.case_id] = Math.max(proof[e.case_id] ?? t, t);
    }
    const minutes = Object.keys(proof).map((id) => (proof[id] - first[id]) / 60000).sort((a, b) => a - b);
    return {
      events: rows.length, cases: Object.keys(first).length, proven: minutes.length,
      medianMinutesToProof: minutes.length ? Math.round(minutes[Math.floor(minutes.length / 2)]) : null,
      byKind, byCategory: Object.fromEntries(Object.entries(byCategory).map(([k, v]) => [k, { cases: v.cases.size, events: v.events }])),
    };
  };

  return {
    store: clickhouse ? "clickhouse" : "file",
    /** One model call. `info` is what the model clients hand to onCall. */
    call({ pass = "", model = "", ms = 0, tokens = 0, cached = false }) {
      const m = memory.calls; if (cached) m.cached++; else { m.requests++; m.ms += ms || 0; m.tokens += tokens || 0; }
      write(CALLS, { at: stamp(now()), pass: String(pass), model: String(model), ms: Math.round(ms) || 0, tokens: Math.round(tokens) || 0, cached: cached ? 1 : 0 });
    },
    /** Log what is new on the cases since the last look: every timeline line once. */
    sweep(cases) {
      let added = 0;
      for (const c of cases || []) {
        const from = seen.get(c.id) || 0, lines = c.timeline || [];
        for (const line of lines.slice(from)) {
          const at = Number.isFinite(line.at) ? line.at : new Date(line.at).getTime();
          const row = { at: stamp(Number.isFinite(at) ? at : now()), case_id: c.id, unit: c.unit || "", flat: c.unitName || "", category: c.category || "", kind: String(line.kind || ""), by: String(line.by || "").slice(0, 80), text: String(line.text || "").slice(0, 500) };
          memory.events.push(row); write(EVENTS, row); added++;
        }
        seen.set(c.id, lines.length);
        // a case is settled when its last step is done: one row for that moment, so the desk and the log agree
        if (c.status === "done" && !closed.has(c.id)) {
          closed.add(c.id);
          const last = Math.max(...(c.steps || []).map((x) => (Number.isFinite(x.at) ? x.at : new Date(x.at).getTime())).filter(Number.isFinite), -Infinity);
          const row = { at: stamp(Number.isFinite(last) ? last : now()), case_id: c.id, unit: c.unit || "", flat: c.unitName || "", category: c.category || "", kind: "settled", by: "", text: String(c.verdict || "Done, with proof.").slice(0, 500) };
          memory.events.push(row); write(EVENTS, row); added++;
        }
      }
      if (memory.events.length > 20000) memory.events.splice(0, memory.events.length - 20000);
      return added;
    },
    flush,
    /** The numbers for the desk: from ClickHouse when it answers, else from memory. */
    async stats() {
      if (clickhouse) {
        try {
          await flush();
          const rows = await (await query(`SELECT toString(at) AS at, case_id, category, kind FROM ${EVENTS} ORDER BY at FORMAT JSON`)).json();
          const calls = await (await query(`SELECT countIf(cached = 0) AS requests, countIf(cached = 1) AS cached, sumIf(ms, cached = 0) AS ms, sumIf(tokens, cached = 0) AS tokens FROM ${CALLS} FORMAT JSON`)).json();
          const c = calls.data?.[0] || {};
          return { store: "clickhouse", ...summary(rows.data || []), calls: { requests: +c.requests || 0, cached: +c.cached || 0, seconds: +((+c.ms || 0) / 1000).toFixed(1), tokens: +c.tokens || 0 } };
        } catch (error) { warn(error); }
      }
      const m = memory.calls;
      return { store: clickhouse ? "memory" : "file", ...summary(memory.events), calls: { requests: m.requests, cached: m.cached, seconds: +(m.ms / 1000).toFixed(1), tokens: m.tokens } };
    },
  };
}
