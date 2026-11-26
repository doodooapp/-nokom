// Gjer om CSV-rader til transaksjonar, finn duplikat og eigne kontoar.
import { decodeBytes, detectDelimiter, parseCSV } from './csv.js';
import { parseAmount } from './money.js';
import { parseDate, diffDays } from './dates.js';
import { normalizeText, cleanAccount } from './text.js';

export const FIELDS = ['date', 'description', 'amount', 'inflow', 'outflow', 'toAccount', 'fromAccount'];

export const FIELD_LABELS = {
  date: 'Dato',
  description: 'Tekst / beskriving',
  amount: 'Beløp (+ inn / − ut)',
  inflow: 'Inn på konto',
  outflow: 'Ut frå konto',
  toAccount: 'Til konto',
  fromAccount: 'Frå konto',
};

const ALIASES = {
  date: ['dato', 'bokføringsdato', 'bokført dato', 'bokført', 'transaksjonsdato', 'utført dato', 'date', 'booking date'],
  description: ['beskrivelse', 'beskriving', 'forklaring', 'tekst', 'transaksjonstekst', 'melding', 'description', 'text'],
  amount: ['beløp', 'beløp nok', 'beløp i nok', 'amount', 'sum'],
  inflow: ['inn', 'inn på konto', 'innskudd', 'kredit', 'credit'],
  outflow: ['ut', 'ut fra konto', 'ut frå konto', 'ut av konto', 'uttak', 'debet', 'debit'],
  toAccount: ['til konto', 'tilkonto', 'mottakerkonto', 'til kontonummer'],
  fromAccount: ['fra konto', 'frå konto', 'frakonto', 'avsenderkonto', 'fra kontonummer'],
};

function headerKey(h) {
  return String(h ?? '')
    .replace(/^﻿/, '')
    .trim()
    .toLowerCase()
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ALIAS_LOOKUP = new Map();
for (const [field, list] of Object.entries(ALIASES)) {
  for (const a of list) ALIAS_LOOKUP.set(headerKey(a), field);
}

/** Kjenner att kolonnane ut frå overskriftene. */
export function detectMapping(headers) {
  const mapping = {};
  headers.forEach((h, i) => {
    const field = ALIAS_LOOKUP.get(headerKey(h));
    if (field && mapping[field] === undefined) mapping[field] = i;
  });
  return mapping;
}

export function isMappingComplete(m) {
  return Number.isInteger(m.date) && Number.isInteger(m.description)
    && (Number.isInteger(m.amount) || Number.isInteger(m.inflow) || Number.isInteger(m.outflow));
}

export function describeFormat(headers) {
  const keys = headers.map(headerKey);
  if (keys.includes('rentedato') && (keys.includes('til konto') || keys.includes('ut fra konto'))) return 'SpareBank 1';
  return null;
}

/**
 * Les ei fil (bytes) og finn overskriftsrad og kolonnar.
 * Returnerer { rows, headerIndex, headers, mapping, recognized, format, encoding, delimiter }.
 */
export function readBankFile(bytes) {
  const { text, encoding } = decodeBytes(bytes);
  if (!text.trim()) throw new Error('Fila er tom.');
  const delimiter = detectDelimiter(text);
  const rows = parseCSV(text, delimiter);
  if (!rows.length) throw new Error('Fann ingen rader i fila.');
  let headerIndex = -1;
  let mapping = {};
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const m = detectMapping(rows[i]);
    if (isMappingComplete(m)) { headerIndex = i; mapping = m; break; }
  }
  const recognized = headerIndex >= 0;
  if (!recognized) { headerIndex = 0; mapping = detectMapping(rows[0]); }
  const headers = rows[headerIndex];
  return { rows, headerIndex, headers, mapping, recognized, format: describeFormat(headers), encoding, delimiter };
}

function cell(row, idx) {
  return Number.isInteger(idx) ? (row[idx] ?? '').trim() : '';
}

/**
 * Gjer datarader om til transaksjonar.
 * Returnerer { transactions, errors: [{ line, message, raw }], skipped, account }.
 * line er linjenummeret i fila (1 = første rad).
 */
export function rowsToTransactions(rows, headerIndex, mapping) {
  if (!isMappingComplete(mapping)) throw new Error('Kolonnane for dato, tekst og beløp må veljast.');
  const parsed = [];
  const errors = [];
  let skipped = 0;
  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    const line = r + 1;
    const rawDate = cell(row, mapping.date);
    const description = cell(row, mapping.description).replace(/\s+/g, ' ');
    const date = parseDate(rawDate);
    if (!date) {
      errors.push({ line, message: `Ugyldig dato «${rawDate}»`, raw: row.join(' ; ') });
      continue;
    }
    let amount;
    if (Number.isInteger(mapping.amount)) {
      amount = parseAmount(cell(row, mapping.amount));
      if (amount === null) {
        errors.push({ line, message: `Ugyldig beløp «${cell(row, mapping.amount)}»`, raw: row.join(' ; ') });
        continue;
      }
    } else {
      const inRaw = cell(row, mapping.inflow);
      const outRaw = cell(row, mapping.outflow);
      const inn = inRaw ? parseAmount(inRaw) : 0;
      const ut = outRaw ? parseAmount(outRaw) : 0;
      if (inn === null || ut === null) {
        errors.push({ line, message: `Ugyldig beløp «${inn === null ? inRaw : outRaw}»`, raw: row.join(' ; ') });
        continue;
      }
      if (!inRaw && !outRaw) {
        errors.push({ line, message: 'Manglar beløp', raw: row.join(' ; ') });
        continue;
      }
      amount = Math.abs(inn) - Math.abs(ut);
    }
    if (amount === 0) { skipped++; continue; }
    parsed.push({
      date,
      amount,
      description: description || '(utan tekst)',
      to: cleanAccount(cell(row, mapping.toAccount)),
      from: cleanAccount(cell(row, mapping.fromAccount)),
    });
  }

  // Eigen konto = kontoen som går att som "frå" på utbetalingar og "til" på innbetalingar
  const counts = new Map();
  for (const t of parsed) {
    const own = t.amount < 0 ? t.from : t.to;
    if (own) counts.set(own, (counts.get(own) || 0) + 1);
  }
  let account = null;
  let best = 0;
  for (const [acct, n] of counts) if (n > best) { best = n; account = acct; }

  const transactions = parsed.map((t) => {
    const other = t.amount < 0 ? t.to : t.from;
    return {
      date: t.date,
      amount: t.amount,
      description: t.description,
      account,
      counterparty: other && other !== account ? other : null,
    };
  });
  return { transactions, errors, skipped, account };
}

/**
 * Gir kvar transaksjon eit fingeravtrykk. Like transaksjonar same dag (t.d. to kaffi à 45 kr)
 * får løpenummer, slik at begge blir tekne vare på, men same fil to gonger gir ingen duplikat.
 */
export function assignFingerprints(transactions) {
  const seen = new Map();
  return transactions.map((t) => {
    const base = `${t.date}|${t.amount}|${normalizeText(t.description)}|${t.account || ''}`;
    const n = seen.get(base) || 0;
    seen.set(base, n + 1);
    return { ...t, fp: `${base}#${n}` };
  });
}

/** Skil nye transaksjonar frå dei som alt finst. */
export function splitDuplicates(existing, incoming) {
  const known = new Set(existing.map((t) => t.fp).filter(Boolean));
  const fresh = [];
  const duplicates = [];
  for (const t of incoming) (known.has(t.fp) ? duplicates : fresh).push(t);
  return { fresh, duplicates };
}

/**
 * Finn manuelle føringar som truleg no kjem inn via import (same beløp, dato ±3 dagar).
 * Kvar importert transaksjon kan berre erstatte éi manuell føring.
 */
export function findManualMatches(existing, incoming, toleranceDays = 3) {
  const manual = existing.filter((t) => t.source === 'manual');
  const used = new Set();
  const matches = [];
  for (const m of manual) {
    const hit = incoming.findIndex((t, i) => !used.has(i) && t.amount === m.amount
      && Math.abs(diffDays(m.date, t.date)) <= toleranceDays);
    if (hit >= 0) { used.add(hit); matches.push({ manual: m, imported: incoming[hit] }); }
  }
  return matches;
}
