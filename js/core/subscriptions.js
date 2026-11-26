// Gjennomgang av abonnement og andre faste trekk.
import { addDays, diffDays } from './dates.js';
import { merchantKey, prettifyName, compilePattern, normalizeText } from './text.js';
import { detectRecurring } from './recurring.js';

const ALWAYS = new Set(['abonnement', 'mobil']);
const NEVER = new Set(['bustad', 'straum', 'kreditt', 'forsikring', 'gebyr', 'daglegvarer', 'kiosk', 'mat-ute', 'polet']);

/**
 * Lister abonnement frå dei siste 90 dagane med data, med estimert pris per år.
 * review: { [key]: { status: 'keep'|'cancel'|'cancelled', date } }
 */
export function subscriptionList(state, today) {
  const { transactions, categories, fixed } = state;
  const review = state.subscriptions || {};
  const latest = transactions.reduce((m, t) => (t.date > m && t.date <= today ? t.date : m), '');
  if (!latest) return { items: [], days: 0, potentialPerYear: 0 };
  const first = transactions.reduce((m, t) => (t.date < m ? t.date : m), latest);
  const from = addDays(latest, -89);
  const windowStart = first > from ? first : from;
  const days = diffDays(windowStart, latest) + 1;
  const recurringKeys = new Set(detectRecurring(transactions, categories, {}).map((r) => r.key));
  const groups = new Map();
  for (const t of transactions) {
    if (t.amount >= 0 || t.date < windowStart || t.date > latest) continue;
    const key = merchantKey(t.description);
    const include = ALWAYS.has(t.categoryId) || (recurringKeys.has(key) && !NEVER.has(t.categoryId));
    if (!include) continue;
    const g = groups.get(key) || { key, label: prettifyName(key), count: 0, total: 0, lastDate: '', categoryId: t.categoryId, dates: [] };
    g.count++; g.total -= t.amount; g.dates.push(t.date);
    if (t.date > g.lastDate) g.lastDate = t.date;
    groups.set(key, g);
  }
  const items = [...groups.values()].map((g) => {
    const perYear = Math.round((g.total / days) * 365);
    const r = review[g.key] || null;
    const chargedAfterCancel = r?.status === 'cancelled' ? g.dates.filter((d) => d > r.date) : [];
    return { key: g.key, label: g.label, count: g.count, total: g.total, perYear, lastDate: g.lastDate, categoryId: g.categoryId, status: r?.status || null, statusDate: r?.date || null, chargedAfterCancel };
  });
  // Faste utgifter i abonnement-kategorien som ikkje har trekk i perioden
  for (const f of fixed) {
    if (f.active === false || !ALWAYS.has(f.categoryId)) continue;
    const m = compilePattern(f.match || f.name);
    if (m && items.some((i) => m.test(normalizeText(i.key)))) continue;
    const key = `fast:${f.id}`;
    const r = review[key] || null;
    items.push({ key, label: f.name, count: 0, total: 0, perYear: f.frequency === 'yearly' ? f.amount : f.amount * 12, lastDate: null, categoryId: f.categoryId, status: r?.status || null, statusDate: r?.date || null, chargedAfterCancel: [] });
  }
  items.sort((a, b) => b.perYear - a.perYear);
  const potentialPerYear = items.filter((i) => i.status === 'cancel' || i.status === 'cancelled').reduce((s, i) => s + i.perYear, 0);
  return { items, days, potentialPerYear };
}
