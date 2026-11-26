// Lønningsperiode og "Disponibelt til lønning".
import { toISO, fromISO, daysInMonth, isBankDay, addDays, diffDays, addMonths, monthKey } from './dates.js';
import { compilePattern, normalizeText } from './text.js';
import { kindIndex } from './stats.js';

export const SALARY_CATEGORY = 'lon';
const EARLY_SALARY_DAYS = 5;

/**
 * Lønningsdato i ein gitt månad. Fell dagen på helg eller raud dag, blir han flytta til
 * bankdagen før (weekendRule 'before', vanleg i Noreg) eller bankdagen etter ('after').
 */
export function payDateFor(year, month, payday, weekendRule = 'before') {
  const day = Math.min(payday, daysInMonth(year, month));
  let iso = toISO(year, month, day);
  const step = weekendRule === 'after' ? 1 : -1;
  for (let guard = 0; guard < 10 && !isBankDay(iso); guard++) iso = addDays(iso, step);
  return iso;
}

function payDateInMonthKey(key, settings) {
  const [y, m] = key.split('-').map(Number);
  return payDateFor(y, m, settings.payday, settings.weekendRule);
}

/** Siste lønningsdato ≤ today og neste lønningsdato > today (kalender). */
export function calendarPeriod(today, settings) {
  const key = monthKey(today);
  // Sjekk nokre månader rundt i tilfelle helgeflytting kryssar månadsskiftet
  const candidates = [-2, -1, 0, 1, 2].map((n) => payDateInMonthKey(addMonths(key, n), settings));
  const start = candidates.filter((d) => d <= today).pop();
  const next = candidates.find((d) => d > today);
  return { start, next };
}

/** Lønningsdatoen etter ein gitt lønningsdato. */
function payDateAfter(iso, settings) {
  const key = monthKey(iso);
  for (let n = 0; n <= 2; n++) {
    const d = payDateInMonthKey(addMonths(key, n), settings);
    if (d > iso) return d;
  }
  throw new Error('Fann ikkje neste lønningsdato');
}

/**
 * Den gjeldande perioden. Kjem løna nokre dagar før lønningsdagen (t.d. før jul),
 * startar den nye perioden den dagen løna kom.
 */
export function currentPeriod(today, settings, transactions, categories) {
  const kinds = kindIndex(categories);
  const cal = calendarPeriod(today, settings);
  const earlyFrom = addDays(cal.next, -EARLY_SALARY_DAYS);
  const early = transactions.filter((t) => t.categoryId === SALARY_CATEGORY && t.amount > 0
    && kinds.get(t.categoryId) === 'income' && t.date >= earlyFrom && t.date <= today && t.date < cal.next);
  if (early.length) {
    const start = early.reduce((m, t) => (t.date < m ? t.date : m), early[0].date);
    return { start, payDate: cal.next, next: payDateAfter(cal.next, settings), earlySalary: true };
  }
  return { start: cal.start, payDate: cal.start, next: cal.next, earlySalary: false };
}

/** Datoane ei fast utgift skal trekkjast i intervallet [from, to). */
export function occurrencesBetween(fixed, from, to) {
  const out = [];
  let key = addMonths(monthKey(from), -1);
  const endKey = monthKey(to);
  while (key <= endKey) {
    const [y, m] = key.split('-').map(Number);
    const isYearly = fixed.frequency === 'yearly';
    if (!isYearly || Number(fixed.month) === m) {
      const iso = toISO(y, m, Math.min(Number(fixed.day) || 1, daysInMonth(y, m)));
      if (iso >= from && iso < to) out.push(iso);
    }
    key = addMonths(key, 1);
  }
  return out;
}

/**
 * Status for kvar fast utgift i perioden: kor mange trekk som er venta, kor mange
 * som er betalte (treff på mønsteret), og kor mykje som står att.
 */
export function fixedStatus(fixedList, period, today, transactions) {
  return fixedList.filter((f) => f.active !== false).map((f) => {
    const due = occurrencesBetween(f, period.start, period.next);
    const matcher = compilePattern(f.match || f.name);
    const payments = matcher
      ? transactions.filter((t) => t.amount < 0 && t.date >= period.start && t.date <= today && t.date < period.next
        && matcher.test(normalizeText(t.description)))
      : [];
    const remainingCount = Math.max(0, due.length - payments.length);
    return {
      fixed: f,
      due,
      payments,
      paid: due.length > 0 && remainingCount === 0,
      remaining: remainingCount * f.amount,
      nextDue: due.slice(due.length - remainingCount)[0] || null,
    };
  });
}

/**
 * Reknar ut kor mykje som er disponibelt fram til neste løn.
 * settings: { payday, weekendRule, expectedIncome (øre|null), savingsGoal (øre) }
 * Alle beløp i øre. Returnerer null viss lønningsdag ikkje er sett.
 */
export function safeToSpend({ today, settings, transactions, categories, fixed }) {
  if (!settings || !Number.isInteger(settings.payday) || settings.payday < 1 || settings.payday > 31) return null;
  const kinds = kindIndex(categories);
  const period = currentPeriod(today, settings, transactions, categories);
  const inPeriod = (t) => t.date >= period.start && t.date <= today && t.date < period.next;
  const earlyWindowStart = addDays(period.payDate, -EARLY_SALARY_DAYS);

  let detectedIncome = 0;
  let spent = 0;
  let saved = 0;
  let salaryFound = false;
  for (const t of transactions) {
    const kind = kinds.get(t.categoryId) ?? 'expense';
    const isSalary = t.categoryId === SALARY_CATEGORY && kind === 'income';
    // Løn som kom nokre dagar før perioden starta høyrer til denne perioden
    const earlySalaryForThis = isSalary && t.amount > 0 && t.date >= earlyWindowStart && t.date < period.start;
    if (earlySalaryForThis) { detectedIncome += t.amount; salaryFound = true; continue; }
    if (!inPeriod(t)) continue;
    if (kind === 'income') { detectedIncome += t.amount; if (isSalary && t.amount > 0) salaryFound = true; }
    else if (kind === 'expense') spent -= t.amount;
    else if (kind === 'saving') saved -= t.amount;
  }

  const expected = Number.isInteger(settings.expectedIncome) && settings.expectedIncome > 0 ? settings.expectedIncome : 0;
  const usingExpected = !salaryFound && expected > 0;
  const income = detectedIncome + (usingExpected ? expected : 0);

  const fixedRows = fixedStatus(fixed || [], period, today, transactions);
  const fixedRemaining = fixedRows.reduce((s, r) => s + r.remaining, 0);
  const goal = Number.isInteger(settings.savingsGoal) && settings.savingsGoal > 0 ? settings.savingsGoal : 0;
  const savingsRemaining = Math.max(0, goal - saved);

  const available = income - spent - saved - fixedRemaining - savingsRemaining;
  const daysLeft = Math.max(1, diffDays(today, period.next));
  const perDay = available > 0 ? Math.floor(available / daysLeft) : 0;
  const lastTx = transactions.reduce((m, t) => (t.date > m ? t.date : m), '');

  return {
    period,
    income,
    detectedIncome,
    usingExpected,
    salaryFound,
    spent,
    saved,
    fixedRemaining,
    fixedRows,
    savingsGoal: goal,
    savingsRemaining,
    available,
    daysLeft,
    perDay,
    lastTransactionDate: lastTx || null,
    dataIsStale: !lastTx || diffDays(lastTx, today) > 3,
  };
}

export { fromISO };
