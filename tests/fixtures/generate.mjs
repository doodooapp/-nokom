// Lagar testfiler med OPPDIKTA data i SpareBank 1-format. Køyr: node tests/fixtures/generate.mjs
// Ingen ekte kontonummer eller transaksjonar.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const OWN = '42021234567';
const SAVINGS = '42027654321';

function mulberry32(seed) {
  return function rand() {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(20261126);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => Math.round((a + rand() * (b - a)) * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');
const nok = (v) => v.toFixed(2).replace('.', ',');

function row(y, m, d, text, amount, counterparty = '') {
  const date = `${pad(d)}.${pad(m)}.${y}`;
  const inn = amount > 0 ? nok(amount) : '';
  const ut = amount < 0 ? nok(amount) : '';
  const to = amount < 0 ? counterparty : OWN;
  const from = amount < 0 ? OWN : counterparty;
  return { sort: `${y}${pad(m)}${pad(d)}`, line: [date, text, '', inn, ut, to, from, ''].map((v) => `"${v}"`).join(';') };
}

const rows = [];
const months = [[2026, 9], [2026, 10], [2026, 11]];
for (const [y, m] of months) {
  const lastDay = m === 11 ? 25 : new Date(Date.UTC(y, m, 0)).getUTCDate();
  const add = (d, text, amount, cp) => { if (d <= lastDay) rows.push(row(y, m, d, text, amount, cp)); };
  add(1, 'Husleie Utleiefirma AS', -9500, '15030012345');
  add(1, 'SATS NORWAY AS', -549);
  add(3, 'AtB AS Trondheim', -560);
  add(5, 'NETFLIX.COM', -179);
  add(10, 'KLARNA AB', -650);
  add(12, 'SPOTIFY P2A3B4C5D6', -129);
  add(15, 'NTE Marked AS', -between(780, 1150), '86011122233');
  add(18, 'Resurs Bank AB', -500);
  add(20, 'TELIA NORGE AS', -399);
  add(22, 'WALLEY', -300);
  add(m === 10 ? 23 : 25, 'Lønn ARBEIDSGIVER AS', 32000, '90001112223'); // 25.10.2026 er sundag → fredag 23.
  add(26, 'Overføring til sparekonto', -2000, SAVINGS);
  for (let d = 1; d <= lastDay; d++) {
    if (rand() < 0.45) add(d, pick(['REMA 1000 SOLSIDEN', 'KIWI 505 BYÅSEN', 'COOP EXTRA LADE', 'MENY TRONDHEIM TORG']), -between(89, 780));
    if (rand() < 0.12) add(d, pick(['PEPPES PIZZA SOLSIDEN', 'FOODORA AS', "McDonald's Trondheim"]), -between(129, 420));
    if (rand() < 0.15) add(d, pick(['NARVESEN SENTRUM', '7-ELEVEN TORGET']), -between(29, 95));
    if (rand() < 0.08) add(d, 'Vipps*OLA NORDMANN', -between(100, 400));
  }
  add(14, 'ESPRESSO HOUSE NORDRE', -52);
  add(14, 'ESPRESSO HOUSE NORDRE', -52);
  add(12, `*4321 12.${pad(m)} NOK 349.00 ZALANDO SE Kurs: 1.0000`, -349);
}
rows.sort((a, b) => b.sort.localeCompare(a.sort)); // nettbanken listar nyaste først
const header = 'Dato;Beskrivelse;Rentedato;Inn;Ut;Til konto;Fra konto;';
const body = [header, ...rows.map((r) => r.line)].join('\r\n') + '\r\n';
writeFileSync(join(here, 'sb1-demo.csv'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(body, 'utf8')]));

// Ei lita fil i det eldre formatet, lagra som windows-1252
const old = [
  'Dato;Forklaring;Rentedato;Ut fra konto;Inn på konto',
  '03.11.2026;Varekjøp KIWI 505 BYÅSEN dato 02.11;03.11.2026;245,90;',
  '02.11.2026;Lønn Arbeidsgiver;02.11.2026;;1 234,50',
  '01.11.2026;Straum Fjordkraft;01.11.2026;1.050,00;',
].join('\r\n');
const win1252 = Buffer.from([...old].map((ch) => ({ 'ø': 0xf8, 'å': 0xe5, 'Å': 0xc5, 'Ø': 0xd8, 'æ': 0xe6 }[ch] ?? ch.charCodeAt(0))));
writeFileSync(join(here, 'sb1-old-win1252.csv'), win1252);

writeFileSync(join(here, 'unknown.csv'), 'When,What,Value\n2026-11-01,Coffee,-45.50\n2026-11-02,Salary,30000\n');
console.log(`Skreiv ${rows.length} rader til sb1-demo.csv`);
