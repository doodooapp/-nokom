// Datoar blir handterte som ISO-strengar "ÅÅÅÅ-MM-DD". All rekning skjer i UTC
// slik at sommartid aldri kan flytte ein dato.

export const MONTH_NAMES = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export const MONTH_SHORT = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];
export const WEEKDAY_NAMES = ['sundag', 'måndag', 'tysdag', 'onsdag', 'torsdag', 'fredag', 'laurdag'];

function pad(n) { return String(n).padStart(2, '0'); }

export function toISO(y, m, d) {
  return `${String(y).padStart(4, '0')}-${pad(m)}-${pad(d)}`;
}

export function isValidYMD(y, m, d) {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function isISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return isValidYMD(y, m, d);
}

export function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function toUTC(iso) {
  const { y, m, d } = fromISO(iso);
  return Date.UTC(y, m - 1, d);
}

function fromUTC(ms) {
  const dt = new Date(ms);
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(iso, n) {
  return fromUTC(toUTC(iso) + n * 86400000);
}

/** Tal på dagar frå a til b (b − a). */
export function diffDays(a, b) {
  return Math.round((toUTC(b) - toUTC(a)) / 86400000);
}

/** 0 = sundag … 6 = laurdag */
export function weekday(iso) {
  return new Date(toUTC(iso)).getUTCDay();
}

export function monthKey(iso) {
  return iso.slice(0, 7);
}

export function addMonths(key, n) {
  const [y, m] = key.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Dagens dato i lokal tid. */
export function todayISO(now = new Date()) {
  return toISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * Tolkar datoar frå bankfiler: 25.11.2026, 5.1.2026, 25.11.26, 2026-11-25, 25/11/2026.
 * Returnerer ISO-streng eller null.
 */
export function parseDate(input) {
  if (input === null || input === undefined) return null;
  const s = String(input).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (m) {
    const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
    return isValidYMD(y, mo, d) ? toISO(y, mo, d) : null;
  }
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2}|\d{4})(?:\s.*)?$/);
  if (m) {
    const d = Number(m[1]); const mo = Number(m[2]);
    let y = Number(m[3]);
    if (m[3].length === 2) y += y >= 70 ? 1900 : 2000;
    return isValidYMD(y, mo, d) ? toISO(y, mo, d) : null;
  }
  return null;
}

/** Påskedag (1. påskedag) etter den gregorianske algoritmen. */
export function easterSunday(y) {
  const a = y % 19;
  const b = Math.floor(y / 100);
  const c = y % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const hh = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - hh - k) % 7;
  const m = Math.floor((a + 11 * hh + 22 * l) / 451);
  const month = Math.floor((hh + l - 7 * m + 114) / 31);
  const day = ((hh + l - 7 * m + 114) % 31) + 1;
  return toISO(y, month, day);
}

const holidayCache = new Map();
/** Dagar bankane i Noreg er stengde (heilagdagar + julaftan og nyttårsaftan). */
export function bankHolidays(y) {
  if (!holidayCache.has(y)) {
    const easter = easterSunday(y);
    holidayCache.set(y, new Set([
      toISO(y, 1, 1), addDays(easter, -3), addDays(easter, -2), addDays(easter, 1), toISO(y, 5, 1), toISO(y, 5, 17),
      addDays(easter, 39), addDays(easter, 50), toISO(y, 12, 24), toISO(y, 12, 25), toISO(y, 12, 26), toISO(y, 12, 31),
    ]));
  }
  return holidayCache.get(y);
}

/** Vanleg bankdag: ikkje helg og ikkje heilagdag. */
export function isBankDay(iso) {
  const wd = weekday(iso);
  return wd !== 0 && wd !== 6 && !bankHolidays(fromISO(iso).y).has(iso);
}

/** "25. nov." eller med år: "25. nov. 2026" */
export function formatDateShort(iso, withYear = false) {
  const { y, m, d } = fromISO(iso);
  return `${d}. ${MONTH_SHORT[m - 1]}${withYear ? ` ${y}` : ''}`;
}

/** "25.11.2026" */
export function formatDateNumeric(iso) {
  const { y, m, d } = fromISO(iso);
  return `${pad(d)}.${pad(m)}.${y}`;
}

/** "November 2026" */
export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  const name = MONTH_NAMES[m - 1];
  return `${name[0].toUpperCase()}${name.slice(1)} ${y}`;
}
