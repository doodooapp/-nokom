// Lønningsperiodar og "Disponibelt til lønning".
import { toISO, daysInMonth, isBankDay, addDays, diffDays, addMonths, monthKey, formatDateShort, fromISO } from './dates.js';
import { compilePattern, normalizeText } from './text.js';
import { kindIndex } from './stats.js';

export const SALARY_CATEGORY = 'lon';
// Løn som kjem inntil 10 dagar før lønningsdagen (t.d. før jul) startar den nye perioden
const EARLY_SALARY_DAYS = 10;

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

function payDateForKey(key, settings) {
  const [y, m] = key.split('-').map(Number);
  return payDateFor(y, m, settings.payday, settings.weekendRule);
}

/** Datoane for innbetalt løn, sorterte. */
export function salaryDates(transactions, categories) {
  const kinds = kindIndex(categories);
  return transactions
    .filter((t) => t.categoryId === SALARY_CATEGORY && t.amount > 0 && kinds.get(t.categoryId) === 'income')
    .map((t) => t.date)
    .sort();
}

/**
 * Starten på perioden som høyrer til lønningsdagen i månaden `key` ("ÅÅÅÅ-MM").
 * Kjem løna inntil 10 dagar før lønningsdagen, startar perioden den dagen løna kom.
 */
function periodStart(key, settings, salaries) {
  const payDate = payDateForKey(key, settings);
  const from = addDays(payDate, -EARLY_SALARY_DAYS);
  let start = payDate;
  for (const d of salaries) if (d >= from && d < start) { start = d; break; }
  return { start, payDate };
}

/** Perioden for lønningsdagen i månaden `key`: { key, start, payDate, next, earlySalary }. next er eksklusiv. */
export function periodByKeyWithSalaries(key, settings, salaries) {
  const a = periodStart(key, settings, salaries);
  const b = periodStart(addMonths(key, 1), settings, salaries);
  return { key, start: a.start, payDate: a.payDate, next: b.start, earlySalary: a.start < a.payDate };
}

/** Nøkkelen til perioden som inneheld datoen. */
export function periodKeyForWithSalaries(date, settings, salaries) {
  const key = monthKey(date);
  for (const k of [addMonths(key, 1), key, addMonths(key, -1), addMonths(key, -2)]) {
    const p = periodByKeyWithSalaries(k, settings, salaries);
    if (p.start <= date && date < p.next) return k;
  }
  throw new Error(`Fann ingen lønningsperiode for ${date}`);
}

export function periodByKey(key, settings, transactions, categories) {
  return periodByKeyWithSalaries(key, settings, salaryDates(transactions, categories));
}

export function periodKeyFor(date, settings, transactions, categories) {
  return periodKeyForWithSalaries(date, settings, salaryDates(transactions, categories));
}

/** Kalenderbasert: siste lønningsdato ≤ today og neste > today (utan omsyn til tidleg løn). */
export function calendarPeriod(today, settings) {
  const key = monthKey(today);
  const candidates = [-2, -1, 0, 1, 2].map((n) => payDateForKey(addMonths(key, n), settings));
  return { start: candidates.filter((d) => d <= today).pop(), next: candidates.find((d) => d > today) };
}

/** Den gjeldande lønningsperioden. */
export function currentPeriod(today, settings, transactions, categories) {
  const salaries = salaryDates(transactions, categories);
  return periodByKeyWithSalaries(periodKeyForWithSalaries(today, settings, salaries), settings, salaries);
}

/** "29. okt. – 26. nov. 2026" (siste dag er dagen før neste periode). */
export function periodLabel(start, next) {
  const end = addDays(next, -1);
  const sy = fromISO(start).y;
  const ey = fromISO(end).y;
  return sy === ey ? `${formatDateShort(start)} – ${formatDateShort(end)} ${ey}` : `${formatDateShort(start, true)} – ${formatDateShort(end, true)}`;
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
 * fixed: faste utgifter (inkl. gjeldsbetalingar). Alle beløp i øre. Null viss lønningsdag manglar.
 */
export function safeToSpend({ today, settings, transactions, categories, fixed }) {
  if (!settings || !Number.isInteger(settings.payday) || settings.payday < 1 || settings.payday > 31) return null;
  const kinds = kindIndex(categories);
  const period = currentPeriod(today, settings, transactions, categories);
  let detectedIncome = 0;
  let spent = 0;
  let saved = 0;
  let salaryFound = false;
  for (const t of transactions) {
    if (t.date < period.start || t.date > today || t.date >= period.next) continue;
    const kind = kinds.get(t.categoryId) ?? 'expense';
    if (kind === 'income') {
      detectedIncome += t.amount;
      if (t.categoryId === SALARY_CATEGORY && t.amount > 0) salaryFound = true;
    } else if (kind === 'expense') spent -= t.amount;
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
    period, income, detectedIncome, usingExpected, salaryFound, spent, saved, fixedRemaining, fixedRows,
    savingsGoal: goal, savingsRemaining, available, daysLeft, perDay,
    lastTransactionDate: lastTx || null,
    dataIsStale: !lastTx || diffDays(lastTx, today) > 3,
  };
}
