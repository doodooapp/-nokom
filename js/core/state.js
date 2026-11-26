// Datamodell, standardtilstand, migrering og validering av backup.
import { DEFAULT_CATEGORIES, KINDS, UNCATEGORIZED } from './categories.js';
import { isISODate } from './dates.js';

export const SCHEMA_VERSION = 1;
export const APP_ID = 'okonomi-kontroll';

export function defaultSettings() {
  return { payday: null, weekendRule: 'before', expectedIncome: null, savingsGoal: 0 };
}

export function defaultState(nowIso = new Date().toISOString()) {
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    transactions: [],
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    rules: [],
    fixed: [],
    accounts: [],
    ignoredRecurring: [],
    settings: defaultSettings(),
    meta: { createdAt: nowIso, lastImportAt: null, lastBackupAt: null },
  };
}

class ValidationError extends Error {}

function fail(msg) { throw new ValidationError(msg); }

function isInt(v) { return Number.isInteger(v); }

function str(v, field, { optional = false } = {}) {
  if (v === undefined || v === null) {
    if (optional) return null;
    fail(`Manglar ${field}`);
  }
  if (typeof v !== 'string') fail(`${field} må vere tekst`);
  return v;
}

function cleanTransaction(t, i) {
  if (!t || typeof t !== 'object') fail(`Transaksjon ${i + 1} er ugyldig`);
  if (!isISODate(t.date)) fail(`Transaksjon ${i + 1} har ugyldig dato`);
  if (!isInt(t.amount)) fail(`Transaksjon ${i + 1} har ugyldig beløp`);
  return {
    id: str(t.id, `id på transaksjon ${i + 1}`),
    date: t.date,
    amount: t.amount,
    description: str(t.description, `tekst på transaksjon ${i + 1}`),
    categoryId: typeof t.categoryId === 'string' ? t.categoryId : UNCATEGORIZED,
    categorySource: t.categorySource === 'user' ? 'user' : 'auto',
    account: str(t.account, 'konto', { optional: true }),
    counterparty: str(t.counterparty, 'motkonto', { optional: true }),
    source: t.source === 'manual' ? 'manual' : 'import',
    fp: str(t.fp, 'fingeravtrykk', { optional: true }),
    note: typeof t.note === 'string' ? t.note : '',
    importedAt: str(t.importedAt, 'importdato', { optional: true }),
  };
}

function cleanCategory(c, i) {
  if (!c || typeof c !== 'object') fail(`Kategori ${i + 1} er ugyldig`);
  if (!KINDS.includes(c.kind)) fail(`Kategori ${i + 1} har ukjend type`);
  return { id: str(c.id, 'kategori-id'), name: str(c.name, 'kategorinamn'), icon: typeof c.icon === 'string' ? c.icon : '•', kind: c.kind };
}

function cleanRule(r, i) {
  if (!r || typeof r !== 'object') fail(`Regel ${i + 1} er ugyldig`);
  return {
    id: str(r.id, 'regel-id'),
    field: r.field === 'account' ? 'account' : 'text',
    pattern: str(r.pattern, 'regelmønster'),
    categoryId: str(r.categoryId, 'kategori i regel'),
  };
}

function cleanFixed(f, i) {
  if (!f || typeof f !== 'object') fail(`Fast utgift ${i + 1} er ugyldig`);
  if (!isInt(f.amount) || f.amount < 0) fail(`Fast utgift ${i + 1} har ugyldig beløp`);
  const day = Number(f.day);
  if (!isInt(day) || day < 1 || day > 31) fail(`Fast utgift ${i + 1} har ugyldig dag`);
  const frequency = f.frequency === 'yearly' ? 'yearly' : 'monthly';
  const month = frequency === 'yearly' ? Number(f.month) : null;
  if (frequency === 'yearly' && (!isInt(month) || month < 1 || month > 12)) fail(`Fast utgift ${i + 1} manglar månad`);
  return {
    id: str(f.id, 'id på fast utgift'),
    name: str(f.name, 'namn på fast utgift'),
    amount: f.amount,
    day,
    frequency,
    month,
    categoryId: typeof f.categoryId === 'string' ? f.categoryId : UNCATEGORIZED,
    match: typeof f.match === 'string' ? f.match : '',
    active: f.active !== false,
  };
}

function cleanAccountEntry(a, i) {
  if (!a || typeof a !== 'object') fail(`Konto ${i + 1} er ugyldig`);
  return { number: str(a.number, 'kontonummer'), name: typeof a.name === 'string' ? a.name : '', kind: a.kind === 'spare' ? 'spare' : 'bruk' };
}

function cleanSettings(s) {
  const d = defaultSettings();
  if (!s || typeof s !== 'object') return d;
  const payday = isInt(s.payday) && s.payday >= 1 && s.payday <= 31 ? s.payday : null;
  return {
    payday,
    weekendRule: s.weekendRule === 'after' ? 'after' : 'before',
    expectedIncome: isInt(s.expectedIncome) && s.expectedIncome > 0 ? s.expectedIncome : null,
    savingsGoal: isInt(s.savingsGoal) && s.savingsGoal > 0 ? s.savingsGoal : 0,
  };
}

/**
 * Kontrollerer og ryddar lagra data (frå nettlesaren eller ei backupfil).
 * Kastar ein feil med forklaring viss data ikkje kan brukast – data blir aldri stille forkasta.
 */
export function migrate(raw) {
  if (!raw || typeof raw !== 'object') fail('Data manglar eller er ikkje eit objekt');
  if (raw.app !== undefined && raw.app !== APP_ID) fail('Fila er ikkje ein backup frå denne appen');
  const version = raw.version ?? 1;
  if (!isInt(version) || version < 1) fail('Ukjend dataversjon');
  if (version > SCHEMA_VERSION) fail(`Data er frå ein nyare versjon av appen (v${version}). Oppdater appen først.`);
  const arr = (v, name) => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) fail(`${name} må vere ei liste`);
    return v;
  };
  const categories = arr(raw.categories, 'Kategoriar').map(cleanCategory);
  // Legg til nye standardkategoriar som manglar (t.d. etter ei oppdatering)
  for (const c of DEFAULT_CATEGORIES) if (!categories.some((x) => x.id === c.id)) categories.push({ ...c });
  const ids = new Set();
  for (const c of categories) {
    if (ids.has(c.id)) fail(`Kategorien «${c.id}» finst to gonger`);
    ids.add(c.id);
  }
  const transactions = arr(raw.transactions, 'Transaksjonar').map(cleanTransaction);
  for (const t of transactions) if (!ids.has(t.categoryId)) t.categoryId = UNCATEGORIZED;
  const meta = raw.meta && typeof raw.meta === 'object' ? raw.meta : {};
  return {
    app: APP_ID,
    version: SCHEMA_VERSION,
    transactions,
    categories,
    rules: arr(raw.rules, 'Reglar').map(cleanRule),
    fixed: arr(raw.fixed, 'Faste utgifter').map(cleanFixed),
    accounts: arr(raw.accounts, 'Kontoar').map(cleanAccountEntry),
    ignoredRecurring: arr(raw.ignoredRecurring, 'Ignorerte forslag').filter((k) => typeof k === 'string'),
    settings: cleanSettings(raw.settings),
    meta: {
      createdAt: typeof meta.createdAt === 'string' ? meta.createdAt : new Date().toISOString(),
      lastImportAt: typeof meta.lastImportAt === 'string' ? meta.lastImportAt : null,
      lastBackupAt: typeof meta.lastBackupAt === 'string' ? meta.lastBackupAt : null,
    },
  };
}

export { ValidationError };

/** Tekst for backupfil. */
export function serializeBackup(state, exportedAt = new Date().toISOString()) {
  return JSON.stringify({ ...state, exportedAt }, null, 2);
}

/** Les ei backupfil (tekst). Kastar forklarande feil. */
export function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new ValidationError('Fila er ikkje gyldig JSON'); }
  if (raw?.app !== APP_ID) throw new ValidationError('Fila er ikkje ein backup frå denne appen');
  return migrate(raw);
}
