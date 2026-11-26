// Beløp blir lagra som heiltal i øre (1 kr = 100 øre) for å unngå avrundingsfeil.

/**
 * Tolkar eit beløp skrive på norsk eller engelsk vis.
 * "1 234,56", "-149,00", "1.234,56", "1,234.56", "(50,00)", "12.500" → øre (heiltal).
 * Returnerer null når teksten ikkje er eit gyldig beløp.
 */
export function parseAmount(input) {
  if (input === null || input === undefined) return null;
  let s = String(input).trim();
  if (s === '') return null;
  s = s.replace(/\b(kr|nok)\b\.?/gi, '').replace(/[\s   ']/g, '').replace(/−/g, '-');
  if (s === '') return null;

  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { negative = !negative; s = s.slice(1); }
  else if (s.startsWith('+')) { s = s.slice(1); }
  if (s.endsWith('-')) { negative = !negative; s = s.slice(0, -1); }
  if (!/^[\d.,]+$/.test(s) || !/\d/.test(s)) return null;

  const commas = (s.match(/,/g) || []).length;
  const dots = (s.match(/\./g) || []).length;
  let decimalSep = null;
  if (commas && dots) decimalSep = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
  else if (commas) decimalSep = commas === 1 ? ',' : null;
  else if (dots) decimalSep = dots === 1 && !/\.\d{3}$/.test(s) ? '.' : null;

  let intPart = s;
  let frac = '';
  if (decimalSep) {
    const i = s.lastIndexOf(decimalSep);
    intPart = s.slice(0, i);
    frac = s.slice(i + 1);
  }
  intPart = intPart.replace(/[.,]/g, '');
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(frac)) return null;
  if (intPart === '' && frac === '') return null;

  let ore = Number(intPart || '0') * 100;
  if (frac) {
    let cents = Number(frac.slice(0, 2).padEnd(2, '0'));
    if (frac.length > 2 && Number(frac[2]) >= 5) cents += 1;
    ore += cents;
  }
  if (!Number.isSafeInteger(ore)) return null;
  return negative && ore !== 0 ? -ore : ore;
}

function groupThousands(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/**
 * Formaterer øre som kroner: 123456 → "1 235 kr", med decimals: 2 → "1 234,56 kr".
 * decimals: 0 | 2 | 'auto' (viser øre berre når dei ikkje er 0).
 * signed: true viser "+" føre positive beløp.
 */
export function formatKr(ore, { decimals = 0, signed = false } = {}) {
  if (!Number.isFinite(ore)) return '– kr';
  const abs = Math.abs(Math.round(ore));
  const useDecimals = decimals === 2 || (decimals === 'auto' && abs % 100 !== 0);
  let body;
  let isZero;
  if (useDecimals) {
    body = `${groupThousands(Math.floor(abs / 100))},${String(abs % 100).padStart(2, '0')}`;
    isZero = abs === 0;
  } else {
    const kr = Math.round(abs / 100);
    body = groupThousands(kr);
    isZero = kr === 0;
  }
  let sign = '';
  if (!isZero && ore < 0) sign = '−';
  else if (!isZero && signed && ore > 0) sign = '+';
  return `${sign}${body} kr`;
}

/** Kroner (tal) → øre (heiltal). */
export function krToOre(kr) {
  return Math.round(Number(kr) * 100);
}
