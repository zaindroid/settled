// Compares a board with the answer key (data/answers.json): per situation which expected cases are there and
// right, which are there but wrong (the urgency, or not found from the data when it should be), which are
// missing, and which cases nobody expected.
export function score(cases, answers) {
  const rows = [], used = new Set();
  for (const [id, s] of Object.entries(answers.situations)) {
    const row = { situation: id, title: s.title, right: [], wrong: [], missing: [], extra: [] };
    for (const want of s.cases) {
      const fits = (c) => !used.has(c.id) && c.category === want.kind && c.unit === want.unit;
      const hit = cases.find((c) => fits(c) && c.situation === id) || cases.find((c) => fits(c) && !c.situation);
      const label = `${want.kind} in ${want.unit}`;
      if (!hit) { row.missing.push(label); continue; }
      used.add(hit.id);
      const why = [!want.urgency.includes(hit.urgency) && `urgency is ${hit.urgency}, expected ${want.urgency.join(" or ")}`, want.found && !hit.proactive && "should be found in the data", want.explainedByMail && !hit.explainedBy && "the unread mail should explain it"].filter(Boolean);
      if (why.length) row.wrong.push(`${hit.id} ${label}: ${why.join("; ")}`); else row.right.push(`${hit.id} ${label} [${hit.urgency}]`);
    }
    rows.push(row);
  }
  for (const c of cases) {
    if (used.has(c.id)) continue;
    let row = rows.find((r) => r.situation === (c.situation || "none"));
    if (!row) { row = { situation: "none", title: "No situation", right: [], wrong: [], missing: [], extra: [] }; rows.push(row); }
    row.extra.push(`${c.id} ${c.category} in ${c.unit}: ${c.title}`);
  }
  const sum = (k) => rows.reduce((n, r) => n + r[k].length, 0);
  return { rows, totals: { right: sum("right"), wrong: sum("wrong"), missing: sum("missing"), extra: sum("extra"), situationsRight: rows.filter((r) => r.situation !== "none" && !r.wrong.length && !r.missing.length && !r.extra.length).length, situations: Object.keys(answers.situations).length } };
}
