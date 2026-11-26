// Normalisering av transaksjonstekstar, mønstermatching og butikknamn.

/**
 * Gjer teksten om til store bokstavar, byter alt som ikkje er bokstav/tal med mellomrom
 * og skil bokstavar frå tal ("REMA1000" → "REMA 1000", "7-Eleven" → "7 ELEVEN").
 */
export function normalizeText(input) {
  return String(input ?? '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/(\p{L})(\p{N})/gu, '$1 $2')
    .replace(/(\p{N})(\p{L})/gu, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Lagar ein matchar for eit mønster. Mønsteret må finnast som heile ord i teksten.
 * Avsluttar mønsteret med "*", held det at siste ordet byrjar slik ("LØNN*" treff "LØNNSOPPGJØR").
 * Returnerer null for tomme mønster.
 */
export function compilePattern(pattern) {
  const raw = String(pattern ?? '').trim();
  const prefix = raw.endsWith('*');
  const norm = normalizeText(prefix ? raw.slice(0, -1) : raw);
  if (!norm) return null;
  const needle = prefix ? ` ${norm}` : ` ${norm} `;
  return {
    pattern: raw,
    norm,
    prefix,
    length: norm.length,
    test(normalizedText) {
      return ` ${normalizedText} `.includes(needle);
    },
  };
}

const NOISE_PATTERNS = [
  /\*\d{4}\b/g, // maskert kortnummer
  /\b\d{1,2}\.\d{1,2}(\.\d{2,4})?\b/g, // datoar
  /\b(NOK|SEK|DKK|EUR|USD|GBP)\s*[\d.,]+/gi, // valutabeløp
  /\bKURS:?\s*[\d.,]+/gi,
  /\b\d{5,}\b/g, // referansar, KID og kontonummer
];

const NOISE_WORDS = new Set([
  'VAREKJØP', 'VAREKJOP', 'VARE', 'KORTKJØP', 'KORTKJOP', 'VISA', 'BANKAXEPT', 'MASTERCARD', 'DEBIT',
  'BETALING', 'BETAL', 'AVTALEGIRO', 'EFAKTURA', 'E', 'FAKTURA', 'NETTGIRO', 'GIRO', 'REF', 'RESERVERT',
  'COM', 'WWW', 'NO', 'AS', 'ASA', 'AB', 'LTD', 'INC', 'GMBH', 'BV', 'OY', 'APS', 'KID', 'TIL', 'FRA',
]);

/**
 * Lagar ein stabil nøkkel for butikken/mottakaren i ei transaksjon,
 * t.d. "*1234 25.11 NOK 149,00 NETFLIX.COM Kurs: 1.0000" → "NETFLIX".
 */
function transitions(token) {
  let n = 0;
  for (let i = 1; i < token.length; i++) {
    const a = /\p{N}/u.test(token[i - 1]);
    const b = /\p{N}/u.test(token[i]);
    if (a !== b) n++;
  }
  return n;
}

export function merchantKey(description) {
  let s = String(description ?? '');
  for (const re of NOISE_PATTERNS) s = s.replace(re, ' ');
  // Referansekodar som "P2A3B4C5D6" (mange skifte mellom bokstav og tal) – men behald "REMA1000"
  s = s.split(/\s+/).filter((tok) => transitions(tok.replace(/[^\p{L}\p{N}]/gu, '')) < 3).join(' ');
  let tokens = normalizeText(s).split(' ').filter(Boolean);
  // "VIPPS*REMA 1000" → "REMA 1000", men berre når noko står att etter VIPPS
  if (tokens[0] === 'VIPPS' && tokens.length > 1) tokens = tokens.slice(1);
  const cleaned = tokens.filter((t) => !NOISE_WORDS.has(t));
  const result = (cleaned.length ? cleaned : tokens).slice(0, 3).join(' ');
  return result || normalizeText(description) || '–';
}

const ACRONYMS = new Set(['NTE', 'SAS', 'NAV', 'BSU', 'XXL', 'IKEA', 'KFC', 'HBO', 'TV', 'VG', 'DNB', 'SMN', 'OBS', 'ICA', 'YX', 'ST', 'VY',
  'KLP', 'PSN', 'ODA', 'SE', 'NO', 'AB', 'AS', 'ASA', 'USA', 'UK', 'EU', 'BR', 'XL', 'TGI', 'MAX', 'OBOS', 'TOBB', 'USBL', 'EVO', 'SATS']);

/** "NETFLIX" → "Netflix", "REMA 1000 SOLSIDEN" → "Rema 1000 Solsiden", "NTE MARKED" → "NTE Marked". */
export function prettifyName(key) {
  return String(key ?? '')
    .split(' ')
    .filter(Boolean)
    .map((t) => {
      if (t === 'ATB') return 'AtB';
      if (ACRONYMS.has(t) || t.length === 1 || /\d/.test(t)) return t;
      return t[0] + t.slice(1).toLowerCase();
    })
    .join(' ');
}

/** Kontonummer: berre siffer, eller null. */
export function cleanAccount(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits : null;
}

/** "12345678901" → "1234.56.78901" */
export function formatAccount(number) {
  if (!number) return '';
  if (/^\d{11}$/.test(number)) return `${number.slice(0, 4)}.${number.slice(4, 6)}.${number.slice(6)}`;
  return number;
}

/** Eit enkelt, unikt id. */
export function newId(prefix = 'id') {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}
