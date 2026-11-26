// Gjeld (Klarna, Resurs, Walley …): estimert saldo, nedbetalingstid og snøballmetoden.
import { compilePattern, normalizeText } from './text.js';
import { addMonths, monthKey } from './dates.js';

const MAX_MONTHS = 600;

/**
 * Estimert saldo i dag: oppgitt saldo minus betalingar etter saldodatoen (når autoDeduct er på).
 * Returnerer { balance, payments: [transaksjonar] }.
 */
export function estimatedBalance(debt, transactions, today) {
  if (debt.autoDeduct === false) return { balance: debt.balance, payments: [] };
  const matcher = compilePattern(debt.match || debt.name);
  if (!matcher) return { balance: debt.balance, payments: [] };
  const payments = transactions.filter((t) => t.amount < 0 && t.date > debt.balanceDate && t.date <= today && matcher.test(normalizeText(t.description)));
  const paid = payments.reduce((s, t) => s - t.amount, 0);
  return { balance: Math.max(0, debt.balance - paid), payments };
}

/**
 * Nedbetaling med fast månadsbeløp og månadleg rente (årsrente / 12).
 * Returnerer { months, totalInterest, neverPaysOff }.
 */
export function payoff(balance, payment, ratePct = 0) {
  if (balance <= 0) return { months: 0, totalInterest: 0, neverPaysOff: false };
  if (!payment || payment <= 0) return { months: Infinity, totalInterest: Infinity, neverPaysOff: true };
  const r = Math.max(0, Number(ratePct) || 0) / 100 / 12;
  let b = balance;
  let interest = 0;
  for (let m = 1; m <= MAX_MONTHS; m++) {
    const i = Math.round(b * r);
    if (i >= payment) return { months: Infinity, totalInterest: Infinity, neverPaysOff: true };
    interest += i;
    b = b + i - payment;
    if (b <= 0) return { months: m, totalInterest: interest, neverPaysOff: false };
  }
  return { months: Infinity, totalInterest: Infinity, neverPaysOff: true };
}

/**
 * Snøballmetoden: betal minstebeløpet på alt, og når ei gjeld er nedbetalt,
 * går beløpet hennar (+ ekstra) til den minste gjelda som står att.
 * debts: [{ id, balance, payment, rate }] (balance = noverande saldo)
 * Returnerer { months, totalInterest, order: [{ id, month }], neverPaysOff }.
 */
export function snowball(debts, extra = 0) {
  const list = debts.filter((d) => d.balance > 0).map((d) => ({ ...d, b: d.balance, r: Math.max(0, Number(d.rate) || 0) / 100 / 12, doneAt: null }));
  if (!list.length) return { months: 0, totalInterest: 0, order: [], neverPaysOff: false };
  const budget = list.reduce((s, d) => s + (d.payment || 0), 0) + Math.max(0, extra);
  let totalInterest = 0;
  for (let m = 1; m <= MAX_MONTHS; m++) {
    for (const d of list) if (d.b > 0) { const i = Math.round(d.b * d.r); d.b += i; totalInterest += i; }
    let money = budget;
    // Minstebeløp først
    for (const d of list) if (d.b > 0) { const pay = Math.min(d.payment || 0, d.b, money); d.b -= pay; money -= pay; }
    // Resten til minste saldo
    for (const d of [...list].filter((x) => x.b > 0).sort((a, b) => a.b - b.b)) {
      if (money <= 0) break;
      const pay = Math.min(d.b, money); d.b -= pay; money -= pay;
    }
    for (const d of list) if (d.b <= 0 && d.doneAt === null) d.doneAt = m;
    if (list.every((d) => d.b <= 0)) {
      return { months: m, totalInterest, neverPaysOff: false, order: list.map((d) => ({ id: d.id, month: d.doneAt })).sort((a, b) => a.month - b.month) };
    }
  }
  return { months: Infinity, totalInterest: Infinity, neverPaysOff: true, order: list.map((d) => ({ id: d.id, month: d.doneAt ?? Infinity })) };
}

/** Månaden ("ÅÅÅÅ-MM") som er `months` månader etter today. */
export function monthAfter(today, months) {
  return addMonths(monthKey(today), months);
}

/**
 * Gjer gjeld om til faste trekk for "Disponibelt til lønning",
 * men ikkje når det alt finst ei fast utgift med same mønster.
 */
export function debtsAsFixed(debts, fixed, transactions, today) {
  const existing = new Set(fixed.map((f) => normalizeText(f.match || f.name)));
  return debts
    .filter((d) => d.payment > 0 && d.day && !existing.has(normalizeText(d.match || d.name)))
    .map((d) => {
      const { balance } = estimatedBalance(d, transactions, today);
      return { id: `debt:${d.id}`, name: d.name, amount: Math.min(d.payment, balance), day: d.day, frequency: 'monthly', month: null, categoryId: 'kreditt', match: d.match || d.name, active: balance > 0 };
    })
    .filter((f) => f.amount > 0);
}
