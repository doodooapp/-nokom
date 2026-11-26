// Finn faste trekk (abonnement, husleige, straum …) i transaksjonane.
import { monthKey, fromISO, addMonths } from './dates.js';
import { merchantKey, prettifyName, compilePattern, normalizeText } from './text.js';
import { median, kindIndex } from './stats.js';

const NEVER_FIXED = new Set(['daglegvarer', 'kiosk', 'mat-ute', 'polet']);

/** Minste avstand mellom dagar i månaden, rekna rundt (30. og 2. ligg 3 dagar frå kvarandre). */
function daySpread(days) {
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  if (sorted.length <= 1) return 0;
  let maxGap = 0;
  for (let i = 1; i < sorted.length; i++) maxGap = Math.max(maxGap, sorted[i] - sorted[i - 1]);
  maxGap = Math.max(maxGap, sorted[0] + 31 - sorted[sorted.length - 1]);
  return 31 - maxGap;
}

/**
 * Foreslår faste utgifter.
 * options: { fixed: [{ match }], ignored: [key], monthsBack: 4 }
 * Returnerer [{ key, name, amount, day, categoryId, months, lastDate }], største beløp først.
 */
export function detectRecurring(transactions, categories, { fixed = [], ignored = [], monthsBack = 4 } = {}) {
  const kinds = kindIndex(categories);
  const outflows = transactions.filter((t) => t.amount < 0 && (kinds.get(t.categoryId) ?? 'expense') === 'expense'
    && !NEVER_FIXED.has(t.categoryId));
  if (!outflows.length) return [];
  const latestMonth = outflows.reduce((max, t) => (monthKey(t.date) > max ? monthKey(t.date) : max), '0000-00');
  const firstMonth = addMonths(latestMonth, -(monthsBack - 1));
  const fixedMatchers = fixed.map((f) => compilePattern(f.match)).filter(Boolean);
  const ignoredSet = new Set(ignored);

  const groups = new Map();
  for (const t of outflows) {
    if (monthKey(t.date) < firstMonth) continue;
    const key = merchantKey(t.description);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }

  const suggestions = [];
  for (const [key, list] of groups) {
    if (ignoredSet.has(key)) continue;
    const normKey = normalizeText(key);
    if (fixedMatchers.some((m) => m.test(normKey) || list.some((t) => m.test(normalizeText(t.description))))) continue;
    const perMonth = new Map();
    for (const t of list) perMonth.set(monthKey(t.date), (perMonth.get(monthKey(t.date)) || 0) + 1);
    if (perMonth.size < 2) continue;
    if (Math.max(...perMonth.values()) > 2) continue;
    if (list.length > perMonth.size * 1.5) continue;
    const amounts = list.map((t) => -t.amount);
    const med = median(amounts);
    const tolerance = Math.max(med * 0.2, 1000);
    if (amounts.some((a) => Math.abs(a - med) > tolerance)) continue;
    const days = list.map((t) => fromISO(t.date).d);
    if (daySpread(days) > 7) continue;
    const catCount = new Map();
    for (const t of list) catCount.set(t.categoryId, (catCount.get(t.categoryId) || 0) + 1);
    const categoryId = [...catCount.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const lastDate = list.reduce((m, t) => (t.date > m ? t.date : m), '0000-00-00');
    suggestions.push({
      key,
      name: prettifyName(key),
      amount: Math.round(med / 100) * 100,
      day: median(days),
      categoryId,
      months: perMonth.size,
      lastDate,
    });
  }
  return suggestions.sort((a, b) => b.amount - a.amount);
}
