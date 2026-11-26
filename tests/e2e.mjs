// Ende-til-ende-test i ekte Chromium (Playwright). Køyr: node tests/e2e.mjs [mappe-for-skjermbilete]
// Talverdiar i grensesnittet blir samanlikna med DEI SAME kjernemodulane som appen brukar.
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { startServer } from '../scripts/serve.mjs';
import { safeToSpend } from '../js/core/period.js';
import { monthSummary } from '../js/core/stats.js';
import { formatKr } from '../js/core/money.js';
import { parseBackup } from '../js/core/state.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = fileURLToPath(new URL('..', import.meta.url));
const fixtures = join(root, 'tests', 'fixtures');
const shots = process.argv[2] || null;
if (shots) mkdirSync(shots, { recursive: true });

let pass = 0; let fail = 0;
function check(desc, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${desc}`); } else { fail++; console.error(`  ✗ ${desc} ${extra}`); }
}
const text = (s) => s.replace(/\s+/g, ' ').trim();
const norm = (s) => s.replace(/[  ]/g, ' ');

const port = 8000 + Math.floor(Math.random() * 900);
const server = await startServer(port);
const base = `http://127.0.0.1:${port}/`;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: shots ? 2 : 1, timezoneId: 'Europe/Oslo', locale: 'nb-NO', acceptDownloads: true });
const page = await context.newPage();
await page.clock.setFixedTime(new Date('2026-11-26T12:00:00+01:00'));
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
const shot = async (name) => { if (shots) await page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }); };
const getState = () => page.evaluate(() => JSON.parse(localStorage.getItem('pengekontroll.state')));
const noHScroll = async (label) => {
  const r = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
    clipped: [...document.querySelectorAll('.tile-value, .hero-value, .bar-amount, .list-amount')].filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
    nullText: /(^|\s)(null|undefined|NaN)(\s|$)|nullnull/.test(document.body.innerText),
  }));
  check(`ingen horisontal scrolling på ${label} (${r.sw} ≤ ${r.cw})`, r.sw <= r.cw);
  check(`ingen avkutta tal på ${label}`, r.clipped.length === 0, r.clipped.join(', '));
  check(`ingen «null/undefined/NaN» i teksten på ${label}`, !r.nullText);
};

try {
  console.log('\n■ Første opning');
  await page.goto(`${base}#/oversikt`);
  await page.waitForSelector('text=Velkomen til Pengekontroll');
  check('velkomstkort blir vist utan data', true);
  check('oppsett av lønningsdag blir foreslått', await page.isVisible('text=Set opp lønningsdag'));
  await noHScroll('oversikt (tom)');

  console.log('\n■ Import av SpareBank 1-fil');
  await page.click('.tabbar a[data-route="importer"]');
  await page.setInputFiles('[data-testid="file-input"]', join(fixtures, 'sb1-demo.csv'));
  await page.waitForSelector('[data-testid="import-preview"]');
  check('formatet blir kjent att', await page.isVisible('text=Kjende att SpareBank 1-formatet'));
  check('117 nye transaksjonar', (await page.textContent('[data-testid="new-count"]')) === '117');
  check('ny konto blir vist', await page.isVisible('text=Ny konto: 4202.12.34567'));
  await noHScroll('importførehandsvising');
  await shot('03-import-forhandsvisning');
  await page.click('[data-testid="do-import"]');
  await page.waitForSelector('[data-testid="import-done"]');
  let st = await getState();
  check('117 transaksjonar lagra', st.transactions.length === 117);
  check('kontoen er registrert som brukskonto', st.accounts.length === 1 && st.accounts[0].kind === 'bruk' && st.accounts[0].number === '42021234567');

  console.log('\n■ Same fil ein gong til');
  await page.click('.tabbar a[data-route="importer"]');
  await page.setInputFiles('[data-testid="file-input"]', join(fixtures, 'sb1-demo.csv'));
  await page.waitForSelector('[data-testid="import-preview"]');
  check('0 nye ved reimport', (await page.textContent('[data-testid="new-count"]')) === '0');
  check('importknappen er deaktivert', await page.isDisabled('[data-testid="do-import"]'));

  console.log('\n■ Ukjent format krev kopling av kolonnar');
  await page.setInputFiles('[data-testid="file-input"]', join(fixtures, 'unknown.csv'));
  await page.waitForSelector('text=Appen kjende ikkje att kolonnane');
  await page.selectOption('select[data-field="date"]', '0');
  await page.selectOption('select[data-field="description"]', '1');
  await page.selectOption('select[data-field="amount"]', '2');
  await page.waitForSelector('[data-testid="new-count"]');
  check('2 nye etter manuell kopling', (await page.textContent('[data-testid="new-count"]')) === '2');
  await page.click('text=Avbryt');

  console.log('\n■ Oversikt');
  await page.click('.tabbar a[data-route="oversikt"]');
  await page.waitForSelector('[data-testid="category-bars"]');
  st = await getState();
  const s = monthSummary(st.transactions, st.categories, '2026-11');
  check('månad er november 2026', (await page.textContent('[data-testid="month-label"]')) === 'November 2026');
  check(`inn = ${norm(formatKr(s.income))}`, norm(await page.textContent('[data-testid="income"]')) === norm(formatKr(s.income)));
  check(`brukt = ${norm(formatKr(s.expense))}`, norm(await page.textContent('[data-testid="expense"]')) === norm(formatKr(s.expense)));
  const barCount = await page.locator('[data-testid="category-bars"] li').count();
  check(`talet på kategoristolpar (${barCount}) = ${s.byCategory.length}`, barCount === s.byCategory.length);
  check('største kategori er Bustad', text(await page.locator('[data-testid="category-bars"] li .bar-name').first().textContent()) === 'Bustad & husleige');
  check('åtvaring om ukategoriserte', await page.isVisible('text=manglar kategori'));
  await noHScroll('oversikt');

  console.log('\n■ Innstillingar: lønningsdag og sparemål');
  await page.click('.tabbar a[data-route="meir"]');
  await page.selectOption('[data-testid="payday"]', '25');
  await page.fill('[data-testid="savings-goal"]', '2000');
  await page.click('[data-testid="save-settings"]');
  st = await getState();
  check('lønningsdag 25 lagra', st.settings.payday === 25);
  check('sparemål 2000 kr lagra', st.settings.savingsGoal === 200000);
  await noHScroll('innstillingar');
  await shot('05-innstillingar');

  console.log('\n■ Faste utgifter');
  await page.click('.tabbar a[data-route="faste"]');
  await page.waitForSelector('[data-testid="suggestions"]');
  const sugCount = await page.locator('[data-testid="accept-suggestion"]').count();
  check(`forslag blir viste (${sugCount})`, sugCount >= 8);
  await page.click('[data-testid="accept-suggestion"] >> nth=0');
  await page.waitForSelector('[data-testid="fixed-list"]');
  await page.click('[data-testid="accept-suggestion"] >> nth=0');
  st = await getState();
  check('to faste utgifter lagra', st.fixed.length === 2);
  check('husleige er lagt til', st.fixed.some((f) => f.name === 'Husleie Utleiefirma' && f.amount === 950000 && f.day === 1));
  check('summen per månad stemmer', norm(await page.textContent('[data-testid="fixed-total"]')) === norm(formatKr(st.fixed.reduce((a, f) => a + f.amount, 0))));
  await noHScroll('faste utgifter');
  await shot('04-faste-utgifter');

  console.log('\n■ Disponibelt til lønning');
  await page.click('.tabbar a[data-route="oversikt"]');
  await page.waitForSelector('[data-testid="available"]');
  st = await getState();
  const r = safeToSpend({ today: '2026-11-26', settings: st.settings, transactions: st.transactions, categories: st.categories, fixed: st.fixed });
  check(`disponibelt = ${norm(formatKr(r.available))}`, norm(await page.textContent('[data-testid="available"]')) === norm(formatKr(r.available)));
  check(`per dag = ${norm(formatKr(r.perDay))}`, norm(await page.textContent('[data-testid="per-day"]')).includes(norm(formatKr(r.perDay))));
  check('perioden går 25. nov – 23. des (25. des er 1. juledag)', r.period.start === '2026-11-25' && r.period.next === '2026-12-23');
  check('neste løn blir vist som ons. 23. des.', norm(await page.textContent('.hero-sub')).includes('(ons. 23. des.)'));
  await page.click('text=Vis utrekninga');
  await shot('01-oversikt');

  console.log('\n■ Kategorisering med regel');
  await page.click('text=Sorter dei no');
  await page.waitForSelector('[data-testid="tx-list"]');
  await shot('02-transaksjonar');
  await page.click('[data-testid="tx-list"] .list-row >> nth=0');
  await page.waitForSelector('dialog.sheet');
  const title = await page.textContent('dialog.sheet h2');
  check(`ukategorisert transaksjon opna (${title})`, /OLA NORDMANN/.test(title));
  await page.selectOption('[data-testid="tx-category"]', 'mat-ute');
  check('regel-val blir vist', await page.isVisible('[data-testid="rule-pattern"]'));
  check('foreslått mønster er OLA NORDMANN', (await page.inputValue('[data-testid="rule-pattern"]')) === 'OLA NORDMANN');
  await page.click('dialog.sheet >> text=Lagre');
  await page.waitForSelector('dialog.sheet', { state: 'detached' });
  st = await getState();
  const ola = st.transactions.filter((t) => t.description.includes('OLA NORDMANN'));
  check(`alle ${ola.length} OLA NORDMANN-transaksjonar er mat ute`, ola.length > 1 && ola.every((t) => t.categoryId === 'mat-ute'));
  check('regel lagra', st.rules.length === 1 && st.rules[0].pattern === 'OLA NORDMANN');

  console.log('\n■ Manuell føring');
  await page.click('[data-testid="add-tx"]');
  await page.fill('[data-testid="new-desc"]', 'Kaffi kontant');
  await page.fill('[data-testid="new-amount"]', '45,50');
  await page.click('dialog.sheet >> text=Legg til');
  await page.waitForSelector('dialog.sheet', { state: 'detached' });
  st = await getState();
  const manual = st.transactions.find((t) => t.description === 'Kaffi kontant');
  check('manuell føring lagra som −45,50 kr', manual && manual.amount === -4550 && manual.source === 'manual' && manual.date === '2026-11-26');
  check('kategori gjetta til kaffi & kiosk', manual?.categoryId === 'kiosk');

  console.log('\n■ Søk');
  await page.goto(`${base}#/transaksjonar`);
  await page.fill('[data-testid="search"]', 'netflix');
  await page.waitForTimeout(300);
  check('søk på netflix gir 3 treff', (await page.textContent('[data-testid="tx-summary"]')).startsWith('3 transaksjonar'));
  check('søkefeltet held fokus', await page.evaluate(() => document.activeElement?.dataset?.testid === 'search'));

  console.log('\n■ Lagring overlever omlasting');
  await page.reload();
  await page.waitForSelector('[data-testid="tx-summary"]');
  st = await getState();
  check('118 transaksjonar etter omlasting', st.transactions.length === 118);

  console.log('\n■ Backup');
  await page.click('.tabbar a[data-route="meir"]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('[data-testid="backup"]')]);
  const backupText = readFileSync(await download.path(), 'utf8');
  const restored = parseBackup(backupText);
  check(`backup kan lesast inn att (${restored.transactions.length} transaksjonar)`, restored.transactions.length === 118 && restored.fixed.length === 2 && restored.rules.length === 1);
  check('filnamn på backup', /^pengekontroll-backup-\d{4}-\d{2}-\d{2}\.json$/.test(download.suggestedFilename()));
  // Gjenoppretting: slett alt, last inn backupen att
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.click('.tabbar a[data-route="meir"]');
  await page.setInputFiles('[data-testid="restore-input"]', await download.path());
  await page.waitForSelector('dialog.sheet');
  await page.click('dialog.sheet .sheet-actions button:has-text("Gjenopprett")');
  await page.waitForSelector('text=Backupen er gjenoppretta');
  st = await getState();
  check('gjenoppretting gir same data att', st.transactions.length === 118 && st.fixed.length === 2 && st.rules.length === 1 && st.settings.payday === 25);

  console.log('\n■ Mørk modus og offline');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${base}#/oversikt`);
  await page.waitForSelector('[data-testid="available"]');
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  check(`mørk bakgrunn i mørk modus (${bg})`, bg === 'rgb(14, 15, 18)');
  await shot('06-oversikt-mork');
  await page.emulateMedia({ colorScheme: 'light' });
  const swOk = await page.evaluate(async () => { const reg = await navigator.serviceWorker.ready; return Boolean(reg.active); });
  check('service worker er aktiv', swOk);
  await page.reload();
  await page.waitForSelector('[data-testid="available"]');
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('[data-testid="available"]', { timeout: 5000 });
  check('appen opnar utan nett', true);
  await context.setOffline(false);

  check('ingen JavaScript-feil i nettlesaren', errors.length === 0, errors.join('\n'));
} catch (err) {
  fail++;
  console.error('✗ Testen stoppa:', err);
  if (shots) await page.screenshot({ path: join(shots, 'feil.png'), fullPage: true }).catch(() => {});
  if (errors.length) console.error(errors.join('\n'));
} finally {
  await browser.close();
  server.close();
}
console.log(`\n${pass}/${pass + fail} sjekkar bestod`);
process.exitCode = fail ? 1 : 0;
