// Sparemål med framdrift.
import { diffDays } from './dates.js';
import { kindIndex } from './stats.js';

/**
 * Framdrift for sparemåla.
 * goals: [{ id, name, target, start, deadline }] i prioritert rekkjefølgje.
 * Pengar overførte til sparing (kategori av typen "saving") frå og med `since`
 * blir fordelte på måla i rekkjefølgje: det første målet blir fylt opp først.
 * start = beløp som alt var spart på målet då det vart oppretta.
 */
export function goalProgress(goals, transactions, categories, since, today) {
  const kinds = kindIndex(categories);
  let pool = 0;
  if (since) {
    for (const t of transactions) {
      if (t.date >= since && t.date <= today && kinds.get(t.categoryId) === 'saving') pool -= t.amount;
    }
  }
  let rest = Math.max(0, pool);
  const rows = goals.map((g) => {
    const startAmount = Math.max(0, g.start || 0);
    const need = Math.max(0, g.target - startAmount);
    const fromPool = Math.min(need, rest);
    rest -= fromPool;
    const saved = startAmount + fromPool;
    const remaining = Math.max(0, g.target - saved);
    let monthsLeft = null;
    let perMonth = null;
    let overdue = false;
    if (g.deadline && remaining > 0) {
      const days = diffDays(today, g.deadline);
      overdue = days < 0;
      monthsLeft = Math.max(1, Math.ceil(days / 30.44));
      perMonth = Math.ceil(remaining / monthsLeft / 10000) * 10000; // runda opp til heile hundrelappar
    }
    return { goal: g, saved, remaining, ratio: g.target > 0 ? Math.min(1, saved / g.target) : 0, done: remaining === 0, monthsLeft, perMonth, overdue };
  });
  const perMonthTotal = rows.reduce((s, r) => s + (r.perMonth || 0), 0);
  return { rows, pool, unallocated: rest, perMonthTotal };
}
