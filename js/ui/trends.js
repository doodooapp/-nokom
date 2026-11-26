// Utvikling over tid: kort på oversikta og eiga side.
import { h } from './dom.js';
import { formatKr } from '../core/money.js';
import { trendSeries } from '../core/trends.js';
import { framesFor } from './shared.js';

function compactKr(ore) {
  const kr = Math.round(ore / 100);
  if (Math.abs(kr) >= 10000) return `${Math.round(kr / 1000)}k`;
  if (Math.abs(kr) >= 1000) return `${(kr / 1000).toFixed(1).replace('.', ',')}k`;
  return String(kr);
}

/**
 * Stolpediagram: éin stolpe per periode (forbruk), med strek for inntekt.
 * series: frå trendSeries. getValue(s) gir stolpeverdien. showIncome teiknar inntektsstrek.
 */
export function columnChart(series, { getValue = (s) => s.expense, showIncome = true, hrefFor = null, unit = 'Brukt' } = {}) {
  const max = Math.max(1, ...series.map((s) => Math.max(getValue(s), showIncome ? s.income : 0)));
  const cols = h('div', { class: 'cols', style: { '--n': String(series.length) }, role: 'img', 'aria-label': `${unit} per periode: ${series.map((s) => `${s.label} ${formatKr(getValue(s))}`).join(', ')}` });
  for (const s of series) {
    const v = Math.max(0, getValue(s));
    const tip = `${s.label}${s.isCurrent ? ' (så langt)' : s.hasData && !s.covered ? ' (delvis data)' : ''}\n${unit}: ${formatKr(v)}${showIncome ? `\nInntekt: ${formatKr(s.income)}` : ''}`;
    const col = h(hrefFor ? 'a' : 'div', { class: `col ${s.isCurrent ? 'current' : ''} ${s.hasData && !s.covered && !s.isCurrent ? 'partial' : ''}`, href: hrefFor ? hrefFor(s) : null, title: tip, 'aria-label': tip.replace(/\n/g, ', ') },
      h('div', { class: 'col-bar', style: { height: `${(v / max) * 100}%` } }),
      showIncome && s.income > 0 ? h('div', { class: 'col-income', style: { bottom: `${(s.income / max) * 100}%` } }) : null);
    cols.append(col);
  }
  const labels = h('div', { class: 'col-labels', style: { '--n': String(series.length) }, 'aria-hidden': 'true' },
    series.map((s) => h('span', { class: 'v num' }, s.hasData ? compactKr(getValue(s)) : '–')),
    series.map((s) => h('span', {}, s.shortLabel)));
  return h('div', {}, cols, labels);
}

function legend(showIncome, series) {
  const hasCurrent = series.some((s) => s.isCurrent);
  const hasPartial = series.some((s) => s.hasData && !s.covered && !s.isCurrent);
  return h('div', { class: 'legend' },
    h('span', {}, h('i'), 'Brukt'),
    showIncome ? h('span', {}, h('i', { class: 'line' }), 'Inntekt') : null,
    hasCurrent ? h('span', {}, h('i', { class: 'striped' }), 'Så langt i perioden') : null,
    hasPartial ? h('span', {}, h('i', { class: 'faded' }), 'Delvis data (før første import)') : null);
}

export function trendCard(ctx, frames, key) {
  const series = trendSeries(frames, key, 6);
  if (series.filter((s) => s.hasData).length < 2) return h('div');
  return h('section', { class: 'card', 'data-testid': 'trend-card' },
    h('div', { class: 'row between', style: { marginBottom: '4px' } },
      h('h2', { class: 'card-title', style: { margin: 0 } }, 'Utvikling'),
      h('a', { class: 'btn btn-ghost btn-sm', href: '#/utvikling' }, 'Detaljar')),
    columnChart(series, { hrefFor: (s) => `#/oversikt?k=${s.key}` }),
    legend(true, series));
}

export function renderTrends(ctx) {
  const { state, params } = ctx;
  const frames = framesFor(ctx);
  const n = 6;
  const series = trendSeries(frames, frames.current, n);
  const cats = new Map(state.categories.map((c) => [c.id, c]));
  const catId = params.get('c') || '';
  const catSel = h('select', { class: 'input', 'aria-label': 'Kategori', 'data-testid': 'trend-category' },
    h('option', { value: '' }, 'Alt forbruk'),
    state.categories.filter((c) => c.kind === 'expense').map((c) => h('option', { value: c.id, selected: c.id === catId }, `${c.icon} ${c.name}`)));
  catSel.addEventListener('change', () => ctx.navigate('utvikling', { c: catSel.value }));
  const getValue = catId ? (s) => s.byCategory.get(catId) || 0 : (s) => s.expense;
  const covered = series.filter((s) => s.hasData && !s.isCurrent && s.covered);
  const avg = covered.length ? Math.round(covered.reduce((a, s) => a + getValue(s), 0) / covered.length) : null;

  // Tabell: kategoriar × periodar
  const totals = new Map();
  for (const s of series) for (const [id, v] of s.byCategory) totals.set(id, (totals.get(id) || 0) + v);
  const rows = [...totals.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const table = h('table', { class: 'trend-table num', 'data-testid': 'trend-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Kategori'), series.map((s) => h('th', { title: s.label }, s.shortLabel + (s.isCurrent ? '*' : ''))))),
    h('tbody', {},
      rows.map(([id]) => {
        const c = cats.get(id) || { icon: '•', name: id };
        return h('tr', {}, h('td', {}, h('a', { href: `#/utvikling?c=${encodeURIComponent(id)}` }, `${c.icon} ${c.name}`)),
          series.map((s) => h('td', {}, s.byCategory.get(id) ? compactKr(s.byCategory.get(id)) : '–')));
      }),
      h('tr', { class: 'total' }, h('td', {}, 'Totalt brukt'), series.map((s) => h('td', {}, s.hasData ? compactKr(s.expense) : '–'))),
      h('tr', {}, h('td', {}, 'Inntekt'), series.map((s) => h('td', {}, s.hasData ? compactKr(s.income) : '–'))),
      h('tr', {}, h('td', {}, 'Spart'), series.map((s) => h('td', {}, s.hasData ? compactKr(s.saved) : '–')))));

  return h('div', { class: 'stack' },
    h('a', { href: '#/oversikt', class: 'small' }, '‹ Tilbake til oversikta'),
    h('section', { class: 'card' },
      h('h2', {}, frames.mode === 'period' ? 'Siste 6 lønningsperiodar' : 'Siste 6 månader'),
      h('div', { class: 'field' }, catSel),
      avg !== null ? h('p', { class: 'small muted', style: { margin: '10px 0 0' } }, `Snitt for heile periodar: ${formatKr(avg)}`) : null,
      columnChart(series, { getValue, showIncome: !catId, unit: catId ? (cats.get(catId)?.name || 'Brukt') : 'Brukt', hrefFor: (s) => `#/transaksjonar?k=${s.key}${catId ? `&c=${encodeURIComponent(catId)}` : ''}` }),
      legend(!catId, series),
      frames.mode === 'month' ? h('p', { class: 'tiny muted', style: { margin: '10px 0 0' } }, 'Tips: Set lønningsdag under Meir, så blir tala viste frå løn til løn.') : null),
    h('section', { class: 'card' },
      h('h2', {}, 'Per kategori'),
      h('p', { class: 'card-sub' }, 'Beløp i kroner (k = tusen). * = så langt i perioden.'),
      h('div', { class: 'table-scroll' }, table)));
}
