// Utrekningar for månadsoversikta.
import { monthKey, addMonths } from './dates.js';
import { merchantKey, prettifyName } from './text.js';

function median(values) {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}
export { median };

export function kindIndex(categories) {
  return new Map(categories.map((c) => [c.id, c.kind]));
}

/**
 * Samandrag for datoane i [from, to) (ISO, to er eksklusiv).
 * Alle summar er i øre. expense og saved er positive tal.
 */
export function rangeSummary(transactions, categories, from, to) {
  const kinds = kindIndex(categories);
  let income = 0;
  let expense = 0;
  let saved = 0;
  let uncategorized = 0;
  let count = 0;
  const byCat = new Map();
  const byMerchant = new Map();
  for (const t of transactions) {
    if (t.date < from || t.date >= to) continue;
    count++;
    const kind = kinds.get(t.categoryId) ?? 'expense';
    if (t.categoryId === 'ukategorisert') uncategorized++;
    if (kind === 'income') income += t.amount;
    else if (kind === 'saving') saved -= t.amount;
    else if (kind === 'expense') {
      expense -= t.amount;
      const c = byCat.get(t.categoryId) || { categoryId: t.categoryId, amount: 0, count: 0 };
      c.amount -= t.amount; c.count++;
      byCat.set(t.categoryId, c);
      if (t.amount < 0) {
        const mk = merchantKey(t.description);
        const m = byMerchant.get(mk) || { key: mk, label: prettifyName(mk), amount: 0, count: 0 };
        m.amount -= t.amount; m.count++;
        byMerchant.set(mk, m);
      }
    }
  }
  const byCategory = [...byCat.values()].filter((c) => c.amount > 0).sort((a, b) => b.amount - a.amount);
  const totalPositive = byCategory.reduce((s, c) => s + c.amount, 0);
  for (const c of byCategory) c.share = totalPositive ? c.amount / totalPositive : 0;
  const topMerchants = [...byMerchant.values()].sort((a, b) => b.amount - a.amount);
  return { from, to, income, expense, saved, net: income - expense - saved, byCategory, topMerchants, uncategorized, count };
}

/** Samandrag for éin kalendermånad (key "ÅÅÅÅ-MM"). */
export function monthSummary(transactions, categories, key) {
  return { key, ...rangeSummary(transactions, categories, `${key}-01`, `${addMonths(key, 1)}-01`) };
}

/**
 * Gjennomsnittleg forbruk per kategori dei n føregåande månadene.
 * Berre heile månader blir tekne med: data må starte seinast den 3. i månaden,
 * elles blir snittet misvisande (t.d. ein oktober med berre 6 dagar data).
 */
export function categoryAverages(transactions, categories, key, n = 3) {
  const months = [];
  if (!transactions.length) return { months, avg: new Map() };
  const firstDate = transactions.reduce((m, t) => (t.date < m ? t.date : m), transactions[0].date);
  const present = new Set(transactions.map((t) => monthKey(t.date)));
  for (let i = 1; i <= n; i++) {
    const k = addMonths(key, -i);
    if (present.has(k) && firstDate <= `${k}-03`) months.push(k);
  }
  const totals = new Map();
  for (const k of months) {
    for (const c of monthSummary(transactions, categories, k).byCategory) {
      totals.set(c.categoryId, (totals.get(c.categoryId) || 0) + c.amount);
    }
  }
  const avg = new Map();
  for (const [id, total] of totals) avg.set(id, Math.round(total / months.length));
  return { months, avg };
}

/** Alle månader som har transaksjonar, sorterte nyaste først. */
export function monthsWithData(transactions) {
  return [...new Set(transactions.map((t) => monthKey(t.date)))].sort().reverse();
}
