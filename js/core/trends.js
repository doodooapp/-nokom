// Utvikling over tid: forbruk per periode/månad.
import { addMonths } from './dates.js';

/**
 * Dei n siste periodane/månadene som endar med `endKey`.
 * Returnerer [{ key, label, shortLabel, income, expense, saved, byCategory: Map, isCurrent, hasData }] eldste først.
 */
export function trendSeries(frames, endKey, n = 6) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const key = addMonths(endKey, -i);
    const f = frames.get(key);
    const s = frames.summary(key);
    out.push({
      key, label: f.label, shortLabel: f.shortLabel, income: s.income, expense: s.expense, saved: s.saved,
      byCategory: new Map(s.byCategory.map((c) => [c.categoryId, c.amount])),
      isCurrent: f.isCurrent, hasData: s.count > 0, covered: frames.isCovered(key),
    });
  }
  return out;
}
