// Budsjett med tak per kategori.
import { diffDays } from './dates.js';

export const NEAR_LIMIT = 0.8;

/**
 * Status for budsjetta i ein periode.
 * budgets: [{ categoryId, amount }]  summary: frå rangeSummary
 * frame: { from, to }  today: ISO (for "per dag att" i gjeldande periode)
 */
export function budgetStatus(budgets, summary, frame, today) {
  const spentBy = new Map(summary.byCategory.map((c) => [c.categoryId, c.amount]));
  const isCurrent = frame.from <= today && today < frame.to;
  const daysLeft = isCurrent ? Math.max(1, diffDays(today, frame.to)) : 0;
  const rows = budgets.filter((b) => b.amount > 0).map((b) => {
    const spent = Math.max(0, spentBy.get(b.categoryId) || 0);
    const ratio = spent / b.amount;
    const remaining = b.amount - spent;
    const status = ratio > 1 ? 'over' : ratio >= NEAR_LIMIT ? 'near' : 'ok';
    return { categoryId: b.categoryId, limit: b.amount, spent, remaining, ratio, status, perDayLeft: isCurrent && remaining > 0 ? Math.floor(remaining / daysLeft) : 0 };
  }).sort((a, b) => b.ratio - a.ratio);
  const limit = rows.reduce((s, r) => s + r.limit, 0);
  const spent = rows.reduce((s, r) => s + r.spent, 0);
  return { rows, limit, spent, remaining: limit - spent, over: rows.filter((r) => r.status === 'over').length, daysLeft };
}

/** Foreslår tak: snittet dei siste heile periodane, runda opp til næraste 100 kr. */
export function suggestBudgets(avg) {
  const out = new Map();
  for (const [categoryId, amount] of avg) if (amount > 0) out.set(categoryId, Math.ceil(amount / 10000) * 10000);
  return out;
}
