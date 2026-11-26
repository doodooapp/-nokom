// Oversikt: disponibelt til lønning, og kvar pengane gjekk i perioden (løn til løn) eller månaden.
import { h, icon, notice } from './dom.js';
import { formatKr } from '../core/money.js';
import { formatDateShort, addDays, WEEKDAY_NAMES, weekday } from '../core/dates.js';
import { safeToSpend } from '../core/period.js';
import { budgetStatus } from '../core/budget.js';
import { framesFor, allFixed, progressBar, frameParam } from './shared.js';
import { trendCard } from './trends.js';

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
      h('p', { style: { margin: '6px 0 12px' } }, 'Vel lønningsdagen din, så reknar appen ut kor mykje du kan bruke kvar dag fram til neste løn – og oversikta følgjer perioden frå løn til løn.'),
      h('a', { class: 'btn btn-primary', href: '#/meir' }, 'Set opp lønningsdag'));
  }
  const r = safeToSpend({ today, settings: state.settings, transactions: state.transactions, categories: state.categories, fixed: allFixed(state, today) });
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
    ['Faste utgifter og gjeld som står att', -r.fixedRemaining, ''],
    ['Sparing som står att', -r.savingsRemaining, ''],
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
        '· Overføringar mellom eigne kontoar er ikkje med. ',
        r.fixedRows.length ? '' : h('a', { href: '#/plan?vis=faste' }, 'Legg inn faste utgifter'),
        r.fixedRows.length ? '' : ' for eit meir presist tal.')));
}

function frameNav(ctx, frames, key) {
  const f = frames.get(key);
  const go = (k) => ctx.navigate('oversikt', { k: k === frames.current ? '' : k });
  return h('div', { class: 'month-nav' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': frames.mode === 'period' ? 'Førre periode' : 'Førre månad', onClick: () => go(frames.prev(key)) }, icon('left')),
    h('div', { style: { flex: 1, textAlign: 'center' } },
      h('h2', { 'data-testid': 'month-label' }, f.label),
      h('div', { class: 'tiny muted' }, frames.mode === 'period' ? (f.isCurrent ? 'Lønningsperiode · no' : 'Lønningsperiode') : (f.isCurrent ? 'Denne månaden' : 'Kalendermånad'))),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': frames.mode === 'period' ? 'Neste periode' : 'Neste månad', disabled: key >= frames.current, onClick: () => go(frames.next(key)) }, icon('right')));
}

function tiles(s) {
  const tile = (label, value, testid) => h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, label), h('div', { class: 'tile-value num', 'data-testid': testid }, formatKr(value)));
  return h('div', { class: 'tiles' }, tile('Inn', s.income, 'income'), tile('Brukt', s.expense, 'expense'), tile('Spart', s.saved, 'saved'));
}

function usageLine(s, mode) {
  if (s.income <= 0) return null;
  const pct = Math.round((s.expense / s.income) * 100);
  const left = s.income - s.expense - s.saved;
  return h('p', { class: 'small muted', style: { margin: '10px 2px 0' } },
    `Du brukte ${pct} % av inntekta ${mode === 'period' ? 'i perioden' : 'i månaden'}. `,
    left >= 0 ? `Att etter forbruk og sparing: ${formatKr(left)}.` : `Du brukte ${formatKr(-left)} meir enn du tente.`);
}

function budgetCard(ctx, frames, key, s) {
  const { state, today } = ctx;
  if (!state.budgets.some((b) => b.amount > 0)) return null;
  const st = budgetStatus(state.budgets, s, frames.get(key), today);
  const cats = catById(state);
  const statusText = { ok: 'Innanfor', near: 'Nær grensa', over: 'Over' };
  return h('section', { class: 'card', 'data-testid': 'budget-card' },
    h('div', { class: 'row between', style: { marginBottom: '8px' } },
      h('h2', { class: 'card-title', style: { margin: 0 } }, 'Budsjett'),
      h('a', { class: 'btn btn-ghost btn-sm', href: '#/plan?vis=budsjett' }, 'Endre')),
    h('p', { class: 'card-sub', style: { margin: '-4px 0 10px' } },
      `${formatKr(st.spent)} av ${formatKr(st.limit)} brukt`, st.over ? ` · ${st.over} ${st.over === 1 ? 'kategori' : 'kategoriar'} over taket` : ''),
    st.rows.slice(0, 6).map((r) => {
      const c = cats.get(r.categoryId) || { icon: '•', name: r.categoryId };
      return h('div', { class: 'budget-row' },
        h('div', { class: 'row-head' }, h('span', { 'aria-hidden': 'true' }, c.icon), h('span', { class: 'name' }, c.name),
          h('span', { class: 'value num' }, `${formatKr(r.spent)} / ${formatKr(r.limit)}`)),
        progressBar(r.ratio, r.status, `${c.name}: ${Math.round(r.ratio * 100)} prosent av budsjettet`),
        h('div', { class: 'row-foot' },
          h('span', { class: `status ${r.status}` }, r.status === 'over' ? '▲ ' : r.status === 'near' ? '● ' : '', statusText[r.status]),
          h('span', { class: 'num' }, r.remaining >= 0 ? `${formatKr(r.remaining)} att${r.perDayLeft ? ` · ${formatKr(r.perDayLeft)}/dag` : ''}` : `${formatKr(-r.remaining)} over`)));
    }),
    st.rows.length > 6 ? h('a', { class: 'small', href: '#/plan?vis=budsjett' }, `Sjå alle ${st.rows.length}`) : null);
}

function categoryCard(ctx, frames, key, s) {
  const cats = catById(ctx.state);
  const { avg, keys } = frames.averages(key);
  const max = s.byCategory[0]?.amount || 1;
  const unit = frames.mode === 'period' ? (keys.length === 1 ? 'førre periode' : `dei ${keys.length} førre periodane`) : (keys.length === 1 ? 'førre månad' : `dei ${keys.length} førre månadene`);
  return h('section', { class: 'card' },
    h('h2', {}, 'Kvar gjekk pengane?'),
    keys.length ? h('p', { class: 'card-sub' }, `Samanlikna med snittet for ${unit}.`) : null,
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
        href: `#/transaksjonar?${frameParam(key)}&c=${encodeURIComponent(c.categoryId)}`,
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
      h('a', { class: 'list-row', href: `#/transaksjonar?${frameParam(key)}&q=${encodeURIComponent(m.key)}`, style: { textDecoration: 'none' } },
        h('div', { class: 'list-main' },
          h('div', { class: 'list-title' }, m.label),
          h('div', { class: 'list-sub' }, `${m.count} kjøp`)),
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
  const { state, params } = ctx;
  const root = h('div', { class: 'stack' });
  root.append(heroCard(ctx));
  if (!state.transactions.length) {
    root.append(welcome());
    return root;
  }
  const frames = framesFor(ctx);
  const requested = params.get('k') || params.get('m');
  const key = requested && /^\d{4}-\d{2}$/.test(requested) && requested <= frames.current ? requested : frames.current;
  const s = frames.summary(key);
  root.append(frameNav(ctx, frames, key));
  if (s.uncategorized) {
    root.append(notice('warn', `${s.uncategorized} ${s.uncategorized === 1 ? 'transaksjon manglar' : 'transaksjonar manglar'} kategori. `,
      h('a', { href: `#/transaksjonar?${frameParam(key)}&c=ukategorisert` }, 'Sorter dei no')));
  }
  if (!s.count) {
    root.append(h('section', { class: 'card empty' }, h('p', { class: 'muted', style: { margin: 0 } }, `Ingen transaksjonar i ${frames.mode === 'period' ? 'denne perioden' : 'denne månaden'}.`)));
    root.append(trendCard(ctx, frames, key));
    return root;
  }
  root.append(h('div', {}, tiles(s), usageLine(s, frames.mode)));
  const bc = budgetCard(ctx, frames, key, s);
  if (bc) root.append(bc);
  if (s.byCategory.length) root.append(categoryCard(ctx, frames, key, s));
  root.append(trendCard(ctx, frames, key));
  const mc = merchantCard(s, key);
  if (mc) root.append(mc);
  return root;
}
