// Testar for kjernelogikken. Køyr: npm test  (eller: node --test tests/)
// Testane importerer DEI SAME modulane som appen brukar i nettlesaren.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parseAmount, formatKr } from '../js/core/money.js';
import { parseDate, addDays, diffDays, weekday, addMonths, monthLabel, daysInMonth, easterSunday, isBankDay } from '../js/core/dates.js';
import { normalizeText, compilePattern, merchantKey, prettifyName } from '../js/core/text.js';
import { decodeBytes, detectDelimiter, parseCSV } from '../js/core/csv.js';
import { readBankFile, rowsToTransactions, assignFingerprints, splitDuplicates, findManualMatches, isMappingComplete } from '../js/core/importer.js';
import { DEFAULT_CATEGORIES, createCategorizer, recategorizeAll } from '../js/core/categories.js';
import { monthSummary, categoryAverages } from '../js/core/stats.js';
import { detectRecurring } from '../js/core/recurring.js';
import { payDateFor, calendarPeriod, currentPeriod, occurrencesBetween, safeToSpend } from '../js/core/period.js';
import { defaultState, migrate, serializeBackup, parseBackup } from '../js/core/state.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(join(here, 'fixtures', name));
const NBSP = ' ';
const cats = DEFAULT_CATEGORIES;

function importFixture(name, accounts = []) {
  const file = readBankFile(fixture(name));
  const res = rowsToTransactions(file.rows, file.headerIndex, file.mapping);
  const categorize = createCategorizer({ categories: cats, userRules: [], accounts });
  const txs = assignFingerprints(res.transactions).map((t, i) => ({ ...t, id: `t${i}`, categoryId: categorize(t), categorySource: 'auto', source: 'import' }));
  return { file, res, txs };
}

describe('money', () => {
  test('tolkar norske og engelske beløp til øre', () => {
    assert.equal(parseAmount('-149,00'), -14900);
    assert.equal(parseAmount('1 234,56'), 123456);
    assert.equal(parseAmount(`1${NBSP}234,56`), 123456);
    assert.equal(parseAmount('1.234,56'), 123456);
    assert.equal(parseAmount('1,234.56'), 123456);
    assert.equal(parseAmount('12.500'), 1250000);
    assert.equal(parseAmount('12.50'), 1250);
    assert.equal(parseAmount('0,5'), 50);
    assert.equal(parseAmount('(50,00)'), -5000);
    assert.equal(parseAmount('50,00-'), -5000);
    assert.equal(parseAmount('− 45,50 kr'), -4550);
    assert.equal(parseAmount('32000'), 3200000);
    assert.equal(parseAmount('1,005'), 101);
  });
  test('avviser ugyldige beløp', () => {
    for (const bad of ['', '   ', 'abc', '12a', '-', ',', null, undefined]) assert.equal(parseAmount(bad), null, String(bad));
  });
  test('formaterer kroner på norsk', () => {
    assert.equal(formatKr(123456), `1${NBSP}235${NBSP}kr`);
    assert.equal(formatKr(-123456, { decimals: 2 }), `−1${NBSP}234,56${NBSP}kr`);
    assert.equal(formatKr(5000, { decimals: 'auto' }), `50${NBSP}kr`);
    assert.equal(formatKr(5050, { decimals: 'auto', signed: true }), `+50,50${NBSP}kr`);
    assert.equal(formatKr(-40), `0${NBSP}kr`);
    assert.equal(formatKr(0, { signed: true }), `0${NBSP}kr`);
  });
});

describe('datoar', () => {
  test('tolkar bankdatoar', () => {
    assert.equal(parseDate('25.11.2026'), '2026-11-25');
    assert.equal(parseDate('5.1.2026'), '2026-01-05');
    assert.equal(parseDate('25.11.26'), '2026-11-25');
    assert.equal(parseDate('2026-11-25'), '2026-11-25');
    assert.equal(parseDate('25/11/2026'), '2026-11-25');
    assert.equal(parseDate('31.02.2026'), null);
    assert.equal(parseDate('29.02.2028'), '2028-02-29');
    assert.equal(parseDate('i går'), null);
  });
  test('rekning med datoar', () => {
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(addDays('2026-03-29', 1), '2026-03-30'); // sommartid
    assert.equal(diffDays('2026-11-26', '2026-12-25'), 29);
    assert.equal(weekday('2026-11-26'), 4); // torsdag
    assert.equal(addMonths('2026-11', 2), '2027-01');
    assert.equal(addMonths('2026-01', -1), '2025-12');
    assert.equal(monthLabel('2026-11'), 'November 2026');
    assert.equal(daysInMonth(2026, 2), 28);
  });
  test('påske og bankfridagar', () => {
    assert.equal(easterSunday(2026), '2026-04-05');
    assert.equal(easterSunday(2027), '2027-03-28');
    assert.equal(easterSunday(2024), '2024-03-31');
    assert.equal(isBankDay('2026-04-03'), false); // langfredag
    assert.equal(isBankDay('2026-05-14'), false); // Kristi himmelfart
    assert.equal(isBankDay('2026-05-25'), false); // 2. pinsedag
    assert.equal(isBankDay('2026-12-24'), false); // julaftan
    assert.equal(isBankDay('2026-12-23'), true);
    assert.equal(isBankDay('2026-11-28'), false); // laurdag
  });
});

describe('tekst og mønster', () => {
  test('normaliserer', () => {
    assert.equal(normalizeText('REMA1000 Solsiden'), 'REMA 1000 SOLSIDEN');
    assert.equal(normalizeText('7-Eleven'), '7 ELEVEN');
    assert.equal(normalizeText('Lønn – Byåsen'), 'LØNN BYÅSEN');
  });
  test('mønster treff heile ord', () => {
    const ice = compilePattern('ICE');
    assert.ok(ice.test(normalizeText('ICE COMMUNICATION NORGE')));
    assert.ok(!ice.test(normalizeText('SERVICE AS')));
    const lonn = compilePattern('LØNN*');
    assert.ok(lonn.test(normalizeText('LØNNSOPPGJØR MARS')));
    assert.equal(compilePattern('  '), null);
  });
  test('butikknøkkel fjernar støy', () => {
    assert.equal(merchantKey('*4321 12.11 NOK 349.00 ZALANDO SE Kurs: 1.0000'), 'ZALANDO SE');
    assert.equal(merchantKey('NETFLIX.COM'), 'NETFLIX');
    assert.equal(merchantKey('Vipps*REMA 1000 SOLSIDEN'), 'REMA 1000 SOLSIDEN');
    assert.equal(merchantKey('SPOTIFY P2A3B4C5D6'), 'SPOTIFY');
    assert.equal(merchantKey('REMA1000 SOLSIDEN'), 'REMA 1000 SOLSIDEN');
    assert.equal(prettifyName('NTE MARKED'), 'NTE Marked');
    assert.equal(prettifyName('OLA NORDMANN'), 'Ola Nordmann');
    assert.equal(prettifyName('ATB TRONDHEIM'), 'AtB Trondheim');
    assert.equal(prettifyName('H M'), 'H M');
  });
});

describe('CSV', () => {
  test('dekodar UTF-8 med BOM og windows-1252', () => {
    const utf = decodeBytes(fixture('sb1-demo.csv'));
    assert.equal(utf.encoding, 'utf-8');
    assert.ok(utf.text.startsWith('Dato;'));
    const old = decodeBytes(fixture('sb1-old-win1252.csv'));
    assert.equal(old.encoding, 'windows-1252');
    assert.ok(old.text.includes('Inn på konto'));
    assert.ok(old.text.includes('BYÅSEN'));
  });
  test('finn skiljeteikn og handterer hermeteikn', () => {
    assert.equal(detectDelimiter('a;b;c\n1;2;3'), ';');
    assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
    assert.equal(detectDelimiter('"x,y";b\n"1,5";2'), ';');
    const rows = parseCSV('"a";"b ""c""";"line\nbreak"\r\n1;2;3\r\n\r\n', ';');
    assert.deepEqual(rows, [['a', 'b "c"', 'line\nbreak'], ['1', '2', '3']]);
  });
});

describe('import frå SpareBank 1', () => {
  test('kjenner att nytt SpareBank 1-format', () => {
    const { file, res } = importFixture('sb1-demo.csv');
    assert.equal(file.recognized, true);
    assert.equal(file.format, 'SpareBank 1');
    assert.equal(file.delimiter, ';');
    assert.equal(res.errors.length, 0);
    assert.equal(res.transactions.length, 117);
    assert.equal(res.account, '42021234567');
    const salary = res.transactions.find((t) => t.description.startsWith('Lønn'));
    assert.equal(salary.amount, 3200000);
    assert.equal(salary.counterparty, '90001112223');
    const netflix = res.transactions.find((t) => t.description === 'NETFLIX.COM');
    assert.equal(netflix.amount, -17900);
    assert.equal(netflix.account, '42021234567');
  });
  test('kjenner att eldre format med positive ut-beløp', () => {
    const { file, res } = importFixture('sb1-old-win1252.csv');
    assert.equal(file.recognized, true);
    assert.equal(file.format, 'SpareBank 1');
    assert.deepEqual(res.transactions.map((t) => t.amount), [-24590, 123450, -105000]);
    assert.equal(res.account, null);
  });
  test('ukjent format krev manuell kopling, og koplinga fungerer', () => {
    const file = readBankFile(fixture('unknown.csv'));
    assert.equal(file.recognized, false);
    assert.equal(isMappingComplete(file.mapping), false);
    const res = rowsToTransactions(file.rows, 0, { date: 0, description: 1, amount: 2 });
    assert.deepEqual(res.transactions.map((t) => [t.date, t.amount]), [['2026-11-01', -4550], ['2026-11-02', 3000000]]);
  });
  test('dårlege rader blir rapporterte, ikkje gøymde', () => {
    const bytes = new TextEncoder().encode('Dato;Beskrivelse;Inn;Ut\n01.11.2026;OK;;-10,00\n99.99.2026;Feil dato;;-5\n02.11.2026;Feil beløp;;abc\n03.11.2026;Null;;0,00\n');
    const file = readBankFile(bytes);
    const res = rowsToTransactions(file.rows, file.headerIndex, file.mapping);
    assert.equal(res.transactions.length, 1);
    assert.equal(res.errors.length, 2);
    assert.deepEqual(res.errors.map((e) => e.line), [3, 4]);
    assert.equal(res.skipped, 1);
  });
  test('ingen duplikat når same fil blir importert to gonger, men like kjøp same dag blir behaldne', () => {
    const { txs } = importFixture('sb1-demo.csv');
    const coffees = txs.filter((t) => t.description === 'ESPRESSO HOUSE NORDRE' && t.date === '2026-11-14');
    assert.equal(coffees.length, 2);
    assert.notEqual(coffees[0].fp, coffees[1].fp);
    const again = importFixture('sb1-demo.csv').txs;
    const { fresh, duplicates } = splitDuplicates(txs, again);
    assert.equal(fresh.length, 0);
    assert.equal(duplicates.length, 117);
    // Overlappande fil: berre dei nye kjem inn
    const firstHalf = txs.filter((t) => t.date < '2026-10-15');
    const { fresh: fresh2 } = splitDuplicates(firstHalf, again);
    assert.equal(fresh2.length, txs.length - firstHalf.length);
  });
  test('manuelle føringar blir kopla mot importerte', () => {
    const existing = [{ id: 'm1', source: 'manual', date: '2026-11-13', amount: -5200, description: 'kaffi' }];
    const { txs } = importFixture('sb1-demo.csv');
    const matches = findManualMatches(existing, txs);
    assert.equal(matches.length, 1);
    assert.equal(matches[0].imported.amount, -5200);
  });
});

describe('kategorisering', () => {
  const categorize = createCategorizer({ categories: cats, userRules: [], accounts: [] });
  const cat = (description, amount = -10000, extra = {}) => categorize({ description, amount, ...extra });
  test('kjende butikkar og tenester', () => {
    assert.equal(cat('REMA 1000 SOLSIDEN'), 'daglegvarer');
    assert.equal(cat('KIWI 505 BYÅSEN'), 'daglegvarer');
    assert.equal(cat('NETFLIX.COM'), 'abonnement');
    assert.equal(cat('AtB AS Trondheim'), 'transport');
    assert.equal(cat('KLARNA AB'), 'kreditt');
    assert.equal(cat('Resurs Bank AB'), 'kreditt');
    assert.equal(cat('WALLEY'), 'kreditt');
    assert.equal(cat('NTE Marked AS'), 'straum');
    assert.equal(cat("McDonald's Trondheim"), 'mat-ute');
    assert.equal(cat('7-ELEVEN TORGET'), 'kiosk');
    assert.equal(cat('Kaffi kontant'), 'kiosk');
    assert.equal(cat('*4321 12.11 NOK 349.00 ZALANDO SE Kurs: 1.0000'), 'klede');
    assert.equal(cat('Vipps*REMA 1000'), 'daglegvarer');
    assert.equal(cat('OBS BYGG LADE'), 'heim');
    assert.equal(cat('BANK NORWEGIAN'), 'kreditt');
    assert.equal(cat('Overføring til sparekonto'), 'sparing');
    assert.equal(cat('Vipps*OLA NORDMANN'), 'ukategorisert');
  });
  test('retning avgjer: løn frå Komplett er inntekt, renter kan vere begge delar', () => {
    assert.equal(cat('Lønn KOMPLETT AS', 3200000), 'lon');
    assert.equal(cat('KOMPLETT.NO', -99900), 'heim');
    assert.equal(cat('Renter', 1200), 'anna-inn');
    assert.equal(cat('Renter', -1200), 'gebyr');
    assert.equal(cat('Ukjend innbetaling', 5000), 'anna-inn');
    assert.equal(cat('LÅNEKASSEN', -150000), 'kreditt');
    assert.equal(cat('LÅNEKASSEN', 150000), 'stonad');
  });
  test('brukarreglar vinn, og eigne kontoar gir sparing/overføring', () => {
    const accounts = [{ number: '111', kind: 'bruk' }, { number: '222', kind: 'spare' }, { number: '333', kind: 'bruk' }];
    const c = createCategorizer({ categories: cats, accounts, userRules: [
      { id: 'r1', field: 'text', pattern: 'OLA NORDMANN', categoryId: 'mat-ute' },
      { id: 'r2', field: 'account', pattern: '1503.00.12345', categoryId: 'bustad' },
    ] });
    assert.equal(c({ description: 'Vipps*OLA NORDMANN', amount: -100 }), 'mat-ute');
    assert.equal(c({ description: 'Betaling', amount: -950000, counterparty: '15030012345' }), 'bustad');
    assert.equal(c({ description: 'Nettbank', amount: -200000, account: '111', counterparty: '222' }), 'sparing');
    assert.equal(c({ description: 'Nettbank', amount: 50000, account: '111', counterparty: '222' }), 'sparing');
    assert.equal(c({ description: 'Nettbank', amount: 200000, account: '222', counterparty: '111' }), 'overforing');
    assert.equal(c({ description: 'Nettbank', amount: -1000, account: '111', counterparty: '333' }), 'overforing');
  });
  test('rekategorisering rører ikkje val brukaren har gjort', () => {
    const state = defaultState();
    state.transactions = [
      { id: 'a', description: 'Vipps*OLA NORDMANN', amount: -100, categoryId: 'ukategorisert', categorySource: 'auto' },
      { id: 'b', description: 'REMA 1000', amount: -100, categoryId: 'anna', categorySource: 'user' },
    ];
    state.rules = [{ id: 'r', field: 'text', pattern: 'OLA NORDMANN', categoryId: 'gebyr' }];
    assert.equal(recategorizeAll(state), 1);
    assert.equal(state.transactions[0].categoryId, 'gebyr');
    assert.equal(state.transactions[1].categoryId, 'anna');
  });
});

describe('månadsoversikt', () => {
  test('summar stemmer med fila', () => {
    const { txs } = importFixture('sb1-demo.csv');
    const s = monthSummary(txs, cats, '2026-11');
    const nov = txs.filter((t) => t.date.startsWith('2026-11'));
    const manualIncome = nov.filter((t) => t.categoryId === 'lon').reduce((a, t) => a + t.amount, 0);
    assert.equal(s.income, manualIncome);
    assert.equal(s.income, 3200000);
    assert.equal(s.saved, 0); // overføringa til sparekonto skjer 26., etter siste dato i fila
    const sumCats = s.byCategory.reduce((a, c) => a + c.amount, 0);
    assert.equal(sumCats, s.expense);
    assert.ok(s.byCategory[0].categoryId === 'bustad');
    assert.ok(Math.abs(s.byCategory.reduce((a, c) => a + c.share, 0) - 1) < 1e-9);
    assert.equal(s.net, s.income - s.expense - s.saved);
    const oct = monthSummary(txs, cats, '2026-10');
    assert.equal(oct.saved, 200000);
    assert.ok(oct.uncategorized > 0);
  });
  test('refusjon reduserer forbruket i kategorien', () => {
    const txs = [
      { date: '2026-11-02', amount: -100000, description: 'ZALANDO', categoryId: 'klede' },
      { date: '2026-11-09', amount: 40000, description: 'ZALANDO retur', categoryId: 'klede' },
    ];
    const s = monthSummary(txs, cats, '2026-11');
    assert.equal(s.expense, 60000);
    assert.equal(s.byCategory[0].amount, 60000);
  });
  test('snitt dei førre månadene', () => {
    const { txs } = importFixture('sb1-demo.csv');
    const { months, avg } = categoryAverages(txs, cats, '2026-11');
    assert.deepEqual(months, ['2026-10', '2026-09']);
    assert.equal(avg.get('bustad'), 950000);
  });
  test('snittet hoppar over månader med delvis data', () => {
    const txs = [
      { date: '2026-10-26', amount: -10000, description: 'REMA', categoryId: 'daglegvarer' },
      { date: '2026-11-10', amount: -50000, description: 'REMA', categoryId: 'daglegvarer' },
    ];
    const { months, avg } = categoryAverages(txs, cats, '2026-11');
    assert.deepEqual(months, []);
    assert.equal(avg.size, 0);
    const full = [{ date: '2026-10-02', amount: -20000, description: 'REMA', categoryId: 'daglegvarer' }, ...txs];
    assert.deepEqual(categoryAverages(full, cats, '2026-11').months, ['2026-10']);
  });
});

describe('faste utgifter', () => {
  test('finn faste trekk i demofila', () => {
    const { txs } = importFixture('sb1-demo.csv');
    const s = detectRecurring(txs, cats);
    const names = s.map((x) => x.key);
    for (const k of ['HUSLEIE UTLEIEFIRMA', 'NETFLIX', 'KLARNA', 'RESURS BANK', 'WALLEY', 'TELIA NORGE', 'SATS NORWAY', 'ATB TRONDHEIM']) {
      assert.ok(names.includes(k), `manglar ${k} i ${names.join(', ')}`);
    }
    for (const k of names) assert.ok(!/REMA|KIWI|MENY|COOP|NARVESEN|ESPRESSO/.test(k), `daglegvarer/kiosk skal ikkje bli faste: ${k}`);
    const netflix = s.find((x) => x.key === 'NETFLIX');
    assert.equal(netflix.amount, 17900);
    assert.equal(netflix.day, 5);
    assert.equal(netflix.categoryId, 'abonnement');
  });
  test('ignorerte og alt lagde forslag blir ikkje viste att', () => {
    const { txs } = importFixture('sb1-demo.csv');
    const s = detectRecurring(txs, cats, { fixed: [{ match: 'NETFLIX' }], ignored: ['KLARNA'] });
    assert.ok(!s.some((x) => x.key === 'NETFLIX' || x.key === 'KLARNA'));
  });
  test('trekkdatoar i ein periode', () => {
    assert.deepEqual(occurrencesBetween({ day: 5, frequency: 'monthly' }, '2026-11-25', '2026-12-24'), ['2026-12-05']);
    assert.deepEqual(occurrencesBetween({ day: 24, frequency: 'monthly' }, '2026-11-24', '2026-12-25'), ['2026-11-24', '2026-12-24']);
    assert.deepEqual(occurrencesBetween({ day: 31, frequency: 'monthly' }, '2027-02-01', '2027-03-01'), ['2027-02-28']);
    assert.deepEqual(occurrencesBetween({ day: 10, frequency: 'yearly', month: 1 }, '2026-12-25', '2027-01-25'), ['2027-01-10']);
    assert.deepEqual(occurrencesBetween({ day: 10, frequency: 'yearly', month: 6 }, '2026-12-25', '2027-01-25'), []);
  });
});

describe('lønningsperiode og disponibelt', () => {
  const settings = { payday: 25, weekendRule: 'before', expectedIncome: null, savingsGoal: 0 };
  test('lønningsdag i helg blir flytta', () => {
    assert.equal(payDateFor(2026, 10, 25, 'before'), '2026-10-23'); // sundag → fredag
    assert.equal(payDateFor(2026, 10, 25, 'after'), '2026-10-26'); // sundag → måndag
    assert.equal(payDateFor(2026, 4, 25, 'before'), '2026-04-24'); // laurdag → fredag
    assert.equal(payDateFor(2026, 11, 25, 'before'), '2026-11-25'); // onsdag
    assert.equal(payDateFor(2027, 2, 31, 'before'), '2027-02-26'); // 28. feb er sundag
    assert.equal(payDateFor(2026, 12, 25, 'before'), '2026-12-23'); // 1. juledag og julaftan
    assert.equal(payDateFor(2026, 12, 25, 'after'), '2026-12-28'); // 26.–27. er raud dag/helg
    assert.equal(payDateFor(2027, 5, 17, 'before'), '2027-05-14'); // 17. mai
  });
  test('kalenderperiode', () => {
    assert.deepEqual(calendarPeriod('2026-11-26', settings), { start: '2026-11-25', next: '2026-12-23' });
    assert.deepEqual(calendarPeriod('2026-11-24', settings), { start: '2026-10-23', next: '2026-11-25' });
    assert.deepEqual(calendarPeriod('2026-11-25', settings), { start: '2026-11-25', next: '2026-12-23' });
    assert.deepEqual(calendarPeriod('2026-12-23', settings), { start: '2026-12-23', next: '2027-01-25' });
  });
  test('tidleg løn startar ny periode', () => {
    const txs = [{ date: '2026-12-21', amount: 3000000, categoryId: 'lon', description: 'Lønn' }];
    const p = currentPeriod('2026-12-22', settings, txs, cats);
    assert.equal(p.start, '2026-12-21');
    assert.equal(p.next, '2027-01-25');
    assert.equal(p.earlySalary, true);
    const r = safeToSpend({ today: '2026-12-22', settings, transactions: txs, categories: cats, fixed: [] });
    assert.equal(r.income, 3000000);
    // Dagen etter den ordinære lønningsdagen høyrer den tidlege løna framleis til perioden
    const r2 = safeToSpend({ today: '2026-12-28', settings, transactions: txs, categories: cats, fixed: [] });
    assert.equal(r2.period.start, '2026-12-23');
    assert.equal(r2.income, 3000000);
  });
  test('disponibelt: inntekt − forbruk − sparing − faste som står att − sparemål', () => {
    const today = '2026-12-01';
    const txs = [
      { date: '2026-11-25', amount: 3000000, categoryId: 'lon', description: 'Lønn' },
      { date: '2026-11-26', amount: -950000, categoryId: 'bustad', description: 'Husleie' },
      { date: '2026-11-27', amount: -200000, categoryId: 'sparing', description: 'Til sparekonto' },
      { date: '2026-11-28', amount: -50000, categoryId: 'daglegvarer', description: 'REMA 1000' },
      { date: '2026-11-29', amount: -100000, categoryId: 'overforing', description: 'Eigen konto' },
      { date: '2026-11-20', amount: -77700, categoryId: 'daglegvarer', description: 'Før perioden' },
    ];
    const fixed = [
      { id: 'f1', name: 'Husleie', amount: 950000, day: 26, frequency: 'monthly', match: 'HUSLEIE', active: true },
      { id: 'f2', name: 'Netflix', amount: 17900, day: 5, frequency: 'monthly', match: 'NETFLIX', active: true },
      { id: 'f3', name: 'Inaktiv', amount: 99900, day: 10, frequency: 'monthly', match: 'X', active: false },
    ];
    const r = safeToSpend({ today, settings: { ...settings, savingsGoal: 300000 }, transactions: txs, categories: cats, fixed });
    assert.equal(r.period.start, '2026-11-25');
    assert.equal(r.period.next, '2026-12-23');
    assert.equal(r.income, 3000000);
    assert.equal(r.spent, 1000000);
    assert.equal(r.saved, 200000);
    assert.equal(r.fixedRemaining, 17900);
    assert.equal(r.savingsRemaining, 100000);
    assert.equal(r.available, 3000000 - 1000000 - 200000 - 17900 - 100000);
    assert.equal(r.daysLeft, 22);
    assert.equal(r.perDay, Math.floor(r.available / 22));
    const husleie = r.fixedRows.find((x) => x.fixed.id === 'f1');
    assert.equal(husleie.paid, true);
    assert.equal(r.fixedRows.length, 2);
  });
  test('forventa løn blir brukt (og merkt) når løna ikkje er importert', () => {
    const r = safeToSpend({ today: '2026-11-26', settings: { ...settings, expectedIncome: 3100000 }, transactions: [], categories: cats, fixed: [] });
    assert.equal(r.usingExpected, true);
    assert.equal(r.income, 3100000);
    assert.equal(r.dataIsStale, true);
  });
  test('utan lønningsdag blir det ikkje rekna', () => {
    assert.equal(safeToSpend({ today: '2026-11-26', settings: { payday: null }, transactions: [], categories: cats, fixed: [] }), null);
  });
  test('negativt disponibelt gir 0 per dag', () => {
    const txs = [{ date: '2026-11-26', amount: -500000, categoryId: 'anna', description: 'Stort kjøp' }];
    const r = safeToSpend({ today: '2026-11-26', settings, transactions: txs, categories: cats, fixed: [] });
    assert.equal(r.available, -500000);
    assert.equal(r.perDay, 0);
  });
});

describe('lagring og backup', () => {
  test('backup tur-retur gir same data', () => {
    const { txs } = importFixture('sb1-demo.csv');
    const state = defaultState('2026-11-26T10:00:00.000Z');
    state.transactions = txs.map((t) => ({ ...t, note: '', counterparty: t.counterparty ?? null, account: t.account ?? null, importedAt: null }));
    state.fixed = [{ id: 'f', name: 'Netflix', amount: 17900, day: 5, frequency: 'monthly', month: null, categoryId: 'abonnement', match: 'NETFLIX', active: true }];
    state.settings = { payday: 25, weekendRule: 'before', expectedIncome: 3200000, savingsGoal: 200000 };
    state.accounts = [{ number: '42021234567', name: 'Brukskonto', kind: 'bruk' }];
    const back = parseBackup(serializeBackup(state));
    assert.deepEqual(back, state);
  });
  test('ugyldige filer gir forklarande feil', () => {
    assert.throws(() => parseBackup('ikkje json'), /gyldig JSON/);
    assert.throws(() => parseBackup('{"app":"noko-anna"}'), /ikkje ein backup/);
    assert.throws(() => parseBackup(JSON.stringify({ app: 'okonomi-kontroll', version: 99 })), /nyare versjon/);
    assert.throws(() => migrate({ app: 'okonomi-kontroll', transactions: [{ id: 'x', date: '2026-13-01', amount: 1, description: 'a' }] }), /ugyldig dato/);
    assert.throws(() => migrate({ app: 'okonomi-kontroll', transactions: [{ id: 'x', date: '2026-11-01', amount: 1.5, description: 'a' }] }), /ugyldig beløp/);
  });
  test('manglande standardkategoriar blir lagde til, ukjende kategoriar blir ukategorisert', () => {
    const m = migrate({ app: 'okonomi-kontroll', version: 1, categories: [], transactions: [{ id: 'x', date: '2026-11-01', amount: -100, description: 'a', categoryId: 'finst-ikkje' }] });
    assert.equal(m.categories.length, DEFAULT_CATEGORIES.length);
    assert.equal(m.transactions[0].categoryId, 'ukategorisert');
  });
});
