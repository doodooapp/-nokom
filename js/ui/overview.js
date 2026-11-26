// Oversikt: disponibelt til lønning og kvar pengane gjekk denne månaden.
import { h, icon, notice } from './dom.js';
import { formatKr } from '../core/money.js';
import { monthKey, addMonths, monthLabel, formatDateShort, addDays, WEEKDAY_NAMES, weekday } from '../core/dates.js';
import { monthSummary, categoryAverages } from '../core/stats.js';
import { safeToSpend } from '../core/period.js';

function catById(state) {
  return new Map(state.categories.map((c) => [c.id, c]));
}

function shortWeekday(iso) {
  return WEEKDAY_NAMES[weekday(iso)].slice(0, 3);
}

function heroCard(ctx) {
  const { state, today } = ctx;
  if (!state.settings.payday) {
    return h('section', { class: 'card hero' },
      h('div', { class: 'hero-label' }, 'Disponibelt til lønning'),
      h('p', { style: { margin: '6px 0 12px' } }, 'Vel lønningsdagen din, så reknar appen ut kor mykje du kan bruke kvar dag fram til neste løn.'),
      h('a', { class: 'btn btn-primary', href: '#/meir' }, 'Set opp lønningsdag'));
  }
  const r = safeToSpend({ today, settings: state.settings, transactions: state.transactions, categories: state.categories, fixed: state.fixed });
  const nextLabel = `${shortWeekday(r.period.next)}. ${formatDateShort(r.period.next)}`;
  const negative = r.available < 0;
  const notices = [];
  if (r.usingExpected) {
    notices.push(notice('info', `Løna for denne perioden er ikkje importert enno. Appen reknar med forventa løn på ${formatKr(state.settings.expectedIncome)}.`));
  } else if (!r.salaryFound) {
    notices.push(notice('warn', 'Fann inga løn i denne perioden. Importer ei ny fil, eller ',
      h('a', { href: '#/meir' }, 'legg inn forventa løn'), '.'));
  }
  if (r.dataIsStale && state.transactions.length) {
    notices.push(notice('warn', r.lastTransactionDate
      ? `Siste transaksjon er frå ${formatDateShort(r.lastTransactionDate, true)}. Kjøp etter det er ikkje med. `
      : 'Ingen transaksjonar er importerte. ', h('a', { href: '#/importer' }, 'Importer ny fil')));
  }
  const calcRows = [
    ['Inntekt i perioden', r.income, r.usingExpected ? ' (forventa)' : ''],
    ['Brukt hittil', -r.spent, ''],
    ['Sett av til sparing', -r.saved, ''],
    ['Faste utgifter som står att', -r.fixedRemaining, ''],
    ['Sparemål som står att', -r.savingsRemaining, ''],
  ];
  return h('section', { class: 'card hero', 'aria-labelledby': 'hero-label' },
    h('div', { class: 'hero-label', id: 'hero-label' }, 'Disponibelt til lønning'),
    h('div', { class: `hero-value num ${negative ? 'negative' : ''}`, 'data-testid': 'available' }, formatKr(r.available)),
    h('div', { class: 'hero-sub' },
      negative
        ? 'Du har brukt meir enn det som er att etter faste utgifter og sparing.'
        : [h('strong', { class: 'num', 'data-testid': 'per-day' }, `≈ ${formatKr(r.perDay)} per dag`), ` · ${r.daysLeft} ${r.daysLeft === 1 ? 'dag' : 'dagar'} til løn (${nextLabel})`]),
    notices,
    h('details', { class: 'calc' },
      h('summary', {}, 'Vis utrekninga'),
      h('table', { class: 'calc-table num' },
        h('tbody', {},
          calcRows.map(([label, value, extra]) => h('tr', {}, h('td', {}, label + extra), h('td', {}, formatKr(value, { signed: value > 0 })))),
          h('tr', { class: 'total' }, h('td', {}, 'Disponibelt'), h('td', {}, formatKr(r.available))))),
      h('p', { class: 'tiny muted', style: { margin: '8px 0 0' } },
        `Periode: ${formatDateShort(r.period.start)} – ${formatDateShort(addDays(r.period.next, -1))} `,
        r.period.earlySalary ? '(løna kom tidleg) ' : '',
        '· ',
        'Overføringar mellom eigne kontoar er ikkje med. ',
        r.fixedRows.length ? '' : h('a', { href: '#/faste' }, 'Legg inn faste utgifter'),
        r.fixedRows.length ? '' : ' for eit meir presist tal.')));
}

function monthNav(ctx, key) {
  const current = monthKey(ctx.today);
  const go = (k) => ctx.navigate('oversikt', { m: k === current ? '' : k });
  return h('div', { class: 'month-nav' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Førre månad', onClick: () => go(addMonths(key, -1)) }, icon('left')),
    h('h2', { 'data-testid': 'month-label' }, monthLabel(key)),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Neste månad', disabled: key >= current, onClick: () => go(addMonths(key, 1)) }, icon('right')));
}

function tiles(s) {
  const tile = (label, value, testid) => h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value num', 'data-testid': testid }, formatKr(value)));
  return h('div', { class: 'tiles' }, tile('Inn', s.income, 'income'), tile('Brukt', s.expense, 'expense'), tile('Spart', s.saved, 'saved'));
}

function usageLine(s) {
  if (s.income <= 0) return null;
  const pct = Math.round((s.expense / s.income) * 100);
  const left = s.income - s.expense - s.saved;
  return h('p', { class: 'small muted', style: { margin: '10px 2px 0' } },
    `Du brukte ${pct} % av inntekta. `,
    left >= 0 ? `Att etter forbruk og sparing: ${formatKr(left)}.` : `Du brukte ${formatKr(-left)} meir enn du tente.`);
}

function categoryCard(ctx, s, key) {
  const cats = catById(ctx.state);
  const { avg, months } = categoryAverages(ctx.state.transactions, ctx.state.categories, key);
  const max = s.byCategory[0]?.amount || 1;
  return h('section', { class: 'card' },
    h('h2', {}, 'Kvar gjekk pengane?'),
    months.length ? h('p', { class: 'card-sub' }, `Samanlikna med snittet for ${months.length === 1 ? 'førre månad' : `dei ${months.length} førre månadene`}.`) : null,
    h('ul', { class: 'bars', 'data-testid': 'category-bars' }, s.byCategory.map((c) => {
      const cat = cats.get(c.categoryId) || { name: c.categoryId, icon: '•' };
      const a = avg.get(c.categoryId);
      let note = null;
      if (a && a >= 10000) {
        const delta = (c.amount - a) / a;
        if (Math.abs(delta) >= 0.1) {
          note = h('div', { class: `bar-note ${delta > 0 ? 'up' : 'down'}` },
            `${delta > 0 ? '▲' : '▼'} ${Math.round(Math.abs(delta) * 100)} % ${delta > 0 ? 'over' : 'under'} snittet (${formatKr(a)})`);
        }
      }
      return h('li', {}, h('a', {
        class: 'bar-row',
        href: `#/transaksjonar?m=${key}&c=${encodeURIComponent(c.categoryId)}`,
        'aria-label': `${cat.name}: ${formatKr(c.amount)}, ${Math.round(c.share * 100)} prosent`,
      },
      h('div', { class: 'bar-head' },
        h('span', { 'aria-hidden': 'true' }, cat.icon),
        h('span', { class: 'bar-name' }, cat.name),
        h('span', { class: 'bar-amount num' }, formatKr(c.amount)),
        h('span', { class: 'bar-share num' }, `${Math.round(c.share * 100)} %`)),
      h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: { width: `${Math.max(1, (c.amount / max) * 100)}%` } })),
      note));
    })));
}

function merchantCard(s, key) {
  const top = s.topMerchants.slice(0, 8);
  if (!top.length) return null;
  return h('section', { class: 'card' },
    h('h2', {}, 'Mest brukt hos'),
    h('ul', { class: 'list' }, top.map((m) => h('li', {},
      h('a', { class: 'list-row', href: `#/transaksjonar?m=${key}&q=${encodeURIComponent(m.key)}`, style: { textDecoration: 'none' } },
        h('div', { class: 'list-main' },
          h('div', { class: 'list-title' }, m.label),
          h('div', { class: 'list-sub' }, `${m.count} ${m.count === 1 ? 'kjøp' : 'kjøp'}`)),
        h('div', { class: 'list-amount num' }, formatKr(m.amount)))))));
}

function welcome() {
  return h('section', { class: 'card empty' },
    h('div', { class: 'big', 'aria-hidden': 'true' }, '👋'),
    h('h2', {}, 'Velkomen til Pengekontroll'),
    h('p', { class: 'muted' }, 'Start med å hente transaksjonane dine frå nettbanken. Då ser du med ein gong kvar pengane går.'),
    h('ol', { class: 'steps', style: { textAlign: 'left', maxWidth: '420px', margin: '14px auto' } },
      h('li', {}, 'Last ned ei CSV-fil frå SpareBank 1-nettbanken.'),
      h('li', {}, 'Importer fila her i appen.'),
      h('li', {}, 'Vel lønningsdag og sparemål under «Meir».')),
    h('a', { class: 'btn btn-primary', href: '#/importer' }, icon('upload'), 'Importer fil'),
    h('p', { class: 'tiny faint', style: { marginTop: '14px' } }, 'Alt blir lagra berre på denne eininga. Ingenting blir sendt nokon stad.'));
}

export function renderOverview(ctx) {
  const { state, params, today } = ctx;
  const requested = params.get('m');
  const key = requested && /^\d{4}-\d{2}$/.test(requested) ? requested : monthKey(today);
  const root = h('div', { class: 'stack' });
  root.append(heroCard(ctx));
  if (!state.transactions.length) {
    root.append(welcome());
    return root;
  }
  const s = monthSummary(state.transactions, state.categories, key);
  root.append(monthNav(ctx, key));
  if (s.uncategorized) {
    root.append(notice('warn', `${s.uncategorized} ${s.uncategorized === 1 ? 'transaksjon manglar' : 'transaksjonar manglar'} kategori. `,
      h('a', { href: `#/transaksjonar?m=${key}&c=ukategorisert` }, 'Sorter dei no')));
  }
  if (!s.count) {
    root.append(h('section', { class: 'card empty' }, h('p', { class: 'muted', style: { margin: 0 } }, `Ingen transaksjonar i ${monthLabel(key).toLowerCase()}.`)));
    return root;
  }
  root.append(h('div', {}, tiles(s), usageLine(s)));
  if (s.byCategory.length) root.append(categoryCard(ctx, s, key));
  const mc = merchantCard(s, key);
  if (mc) root.append(mc);
  return root;
}
