// "Ramme" for oversikta: lønningsperiodar når lønningsdag er sett, elles kalendermånader.
import { monthKey, addMonths, monthLabel, addDays, MONTH_SHORT, fromISO } from './dates.js';
import { salaryDates, periodByKeyWithSalaries, periodKeyForWithSalaries, periodLabel } from './period.js';
import { rangeSummary } from './stats.js';

/**
 * Lagar eit rammeverk for perioden/månaden.
 * Returnerer { mode, current, get(key), prev(key), next(key), keyFor(date), keysWithData(), averages(key, n) }.
 * get(key) → { key, from, to (eksklusiv), label, shortLabel, isCurrent, isFuture }
 */
export function createFrames(state, today) {
  const { settings, transactions, categories } = state;
  const usePeriods = Number.isInteger(settings.payday) && settings.payday >= 1 && settings.payday <= 31;
  const firstDate = transactions.reduce((m, t) => (!m || t.date < m ? t.date : m), null);
  const cache = new Map();
  let get;
  let keyFor;
  if (usePeriods) {
    const salaries = salaryDates(transactions, categories);
    get = (key) => {
      if (!cache.has(key)) {
        const p = periodByKeyWithSalaries(key, settings, salaries);
        const { d, m } = fromISO(p.start);
        cache.set(key, { key, from: p.start, to: p.next, payDate: p.payDate, label: periodLabel(p.start, p.next), shortLabel: `${d}. ${MONTH_SHORT[m - 1]}` });
      }
      return cache.get(key);
    };
    keyFor = (date) => periodKeyForWithSalaries(date, settings, salaries);
  } else {
    get = (key) => {
      if (!cache.has(key)) {
        const [, m] = key.split('-').map(Number);
        cache.set(key, { key, from: `${key}-01`, to: `${addMonths(key, 1)}-01`, label: monthLabel(key), shortLabel: MONTH_SHORT[m - 1] });
      }
      return cache.get(key);
    };
    keyFor = (date) => monthKey(date);
  }
  const current = keyFor(today);
  const decorate = (key) => {
    const f = get(key);
    return { ...f, isCurrent: key === current, isFuture: key > current, isPartial: f.from <= today && today < addDays(f.to, -1) };
  };
  /** Er perioden dekt av data frå starten (data byrjar seinast 2 dagar etter start)? */
  const isCovered = (key) => Boolean(firstDate) && firstDate <= addDays(get(key).from, 2);
  return {
    mode: usePeriods ? 'period' : 'month',
    current,
    get: decorate,
    prev: (key) => addMonths(key, -1),
    next: (key) => addMonths(key, 1),
    keyFor,
    isCovered,
    keysWithData() {
      const keys = new Set();
      for (const t of transactions) keys.add(keyFor(t.date));
      return [...keys].sort().reverse();
    },
    summary(key) {
      const f = get(key);
      return rangeSummary(transactions, categories, f.from, f.to);
    },
    /** Snitt per kategori for dei n førre heile periodane/månadene som har data. */
    averages(key, n = 3) {
      const keys = [];
      for (let i = 1; i <= n; i++) {
        const k = addMonths(key, -i);
        const f = get(k);
        if (isCovered(k) && transactions.some((t) => t.date >= f.from && t.date < f.to)) keys.push(k);
      }
      const totals = new Map();
      let expense = 0;
      for (const k of keys) {
        const f = get(k);
        const s = rangeSummary(transactions, categories, f.from, f.to);
        expense += s.expense;
        for (const c of s.byCategory) totals.set(c.categoryId, (totals.get(c.categoryId) || 0) + c.amount);
      }
      const avg = new Map();
      for (const [id, total] of totals) avg.set(id, Math.round(total / keys.length));
      return { keys, avg, expense: keys.length ? Math.round(expense / keys.length) : 0 };
    },
  };
}
