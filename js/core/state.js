// Datamodell, standardtilstand, migrering og validering av backup.
import { DEFAULT_CATEGORIES, KINDS, UNCATEGORIZED } from './categories.js';
import { isISODate } from './dates.js';

export const SCHEMA_VERSION = 2;
export const APP_ID = 'okonomi-kontroll';

export function defaultSettings() {
  return { payday: null, weekendRule: 'before', expectedIncome: null, savingsGoal: 0, goalsSince: null };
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
    budgets: [],
    goals: [],
    debts: [],
    subscriptions: {},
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
  const kind = a.kind === 'spare' ? 'spare' : 'bruk';
  return { number: str(a.number, 'kontonummer'), name: typeof a.name === 'string' ? a.name : '', kind, since: kind === 'spare' && isISODate(a.since) ? a.since : null };
}

function cleanBudget(b, i) {
  if (!b || typeof b !== 'object') fail(`Budsjett ${i + 1} er ugyldig`);
  if (!isInt(b.amount) || b.amount < 0) fail(`Budsjett ${i + 1} har ugyldig beløp`);
  return { categoryId: str(b.categoryId, 'kategori i budsjett'), amount: b.amount };
}

function cleanGoal(g, i) {
  if (!g || typeof g !== 'object') fail(`Sparemål ${i + 1} er ugyldig`);
  if (!isInt(g.target) || g.target <= 0) fail(`Sparemål ${i + 1} har ugyldig målbeløp`);
  if (g.start !== undefined && g.start !== null && (!isInt(g.start) || g.start < 0)) fail(`Sparemål ${i + 1} har ugyldig startbeløp`);
  if (g.deadline && !isISODate(g.deadline)) fail(`Sparemål ${i + 1} har ugyldig frist`);
  return { id: str(g.id, 'id på sparemål'), name: str(g.name, 'namn på sparemål'), icon: typeof g.icon === 'string' ? g.icon : '🎯', target: g.target, start: g.start || 0, deadline: g.deadline || null };
}

function cleanDebt(d, i) {
  if (!d || typeof d !== 'object') fail(`Gjeld ${i + 1} er ugyldig`);
  if (!isInt(d.balance) || d.balance < 0) fail(`Gjeld ${i + 1} har ugyldig saldo`);
  if (!isISODate(d.balanceDate)) fail(`Gjeld ${i + 1} har ugyldig saldodato`);
  if (!isInt(d.payment) || d.payment < 0) fail(`Gjeld ${i + 1} har ugyldig månadsbeløp`);
  const day = d.day === null || d.day === undefined ? null : Number(d.day);
  if (day !== null && (!isInt(day) || day < 1 || day > 31)) fail(`Gjeld ${i + 1} har ugyldig forfallsdag`);
  const rate = d.rate === null || d.rate === undefined || d.rate === '' ? null : Number(d.rate);
  if (rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100)) fail(`Gjeld ${i + 1} har ugyldig rente`);
  return { id: str(d.id, 'id på gjeld'), name: str(d.name, 'namn på gjeld'), balance: d.balance, balanceDate: d.balanceDate, payment: d.payment, day, rate, match: typeof d.match === 'string' ? d.match : '', autoDeduct: d.autoDeduct !== false };
}

function cleanSubscriptions(s) {
  const out = {};
  if (!s || typeof s !== 'object' || Array.isArray(s)) return out;
  for (const [key, v] of Object.entries(s)) {
    if (v && ['keep', 'cancel', 'cancelled'].includes(v.status)) out[key] = { status: v.status, date: isISODate(v.date) ? v.date : null };
  }
  return out;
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
    goalsSince: isISODate(s.goalsSince) ? s.goalsSince : null,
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
    budgets: arr(raw.budgets, 'Budsjett').map(cleanBudget).filter((b) => ids.has(b.categoryId)),
    goals: arr(raw.goals, 'Sparemål').map(cleanGoal),
    debts: arr(raw.debts, 'Gjeld').map(cleanDebt),
    subscriptions: cleanSubscriptions(raw.subscriptions),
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
