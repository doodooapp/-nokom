// Faste utgifter: oversikt, forslag frå transaksjonane og status for perioden.
import { h, icon, openSheet, confirmDialog, toast, field, segmented, segmentedValue, categorySelect, notice } from './dom.js';
import { formatKr, parseAmount } from '../core/money.js';
import { MONTH_NAMES, formatDateShort, addMonths, monthKey } from '../core/dates.js';
import { newId } from '../core/text.js';
import { detectRecurring } from '../core/recurring.js';
import { fixedStatus, currentPeriod } from '../core/period.js';
import { subscriptionCard } from './subscriptions.js';

function monthlyCost(f) {
  return f.frequency === 'yearly' ? Math.round(f.amount / 12) : f.amount;
}

function scheduleText(f) {
  return f.frequency === 'yearly' ? `kvart år ${f.day}. ${MONTH_NAMES[(f.month || 1) - 1]}` : `kvar månad den ${f.day}.`;
}

export function openFixedSheet(ctx, existing = null, preset = null) {
  const { state } = ctx;
  const f = existing || {
    id: newId('f'), name: preset?.name || '', amount: preset?.amount || 0, day: preset?.day || 1, frequency: 'monthly', month: null,
    categoryId: preset?.categoryId || 'ukategorisert', match: preset?.key || '', active: true,
  };
  const name = h('input', { class: 'input', type: 'text', value: f.name, placeholder: 'T.d. Husleige', 'data-testid': 'fixed-name' });
  const amount = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: f.amount ? String(f.amount / 100).replace('.', ',') : '', placeholder: '0', 'data-testid': 'fixed-amount' });
  const day = h('select', { class: 'input' }, Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === f.day }, `${i + 1}.`)));
  const month = h('select', { class: 'input' }, MONTH_NAMES.map((m, i) => h('option', { value: String(i + 1), selected: i + 1 === (f.month || 1) }, m)));
  const freq = segmented('freq', [{ value: 'monthly', label: 'Kvar månad' }, { value: 'yearly', label: 'Kvart år' }], f.frequency);
  const monthField = field('Månad', month);
  monthField.hidden = f.frequency !== 'yearly';
  freq.addEventListener('change', () => { monthField.hidden = segmentedValue(freq, 'freq') !== 'yearly'; });
  const cat = categorySelect(state.categories.filter((c) => c.kind === 'expense'), f.categoryId);
  const match = h('input', { class: 'input', type: 'text', value: f.match, placeholder: 'T.d. NETFLIX' });
  const active = h('input', { type: 'checkbox', checked: f.active });

  const body = h('div', {},
    field('Namn', name),
    field('Beløp (kr)', amount),
    h('div', { class: 'field' }, freq),
    field('Dag', day),
    monthField,
    field('Kategori', cat),
    field('Kjenn att i banken som', match, 'Tekst som står i transaksjonen når trekket går. Brukt til å sjå om det er betalt.'),
    h('label', { class: 'check field' }, active, h('span', {}, 'Aktiv (ta med i utrekningane)')));

  const actions = [];
  if (existing) {
    actions.push({
      label: 'Slett',
      kind: 'danger',
      onClick: async () => {
        if (!(await confirmDialog(`Slette «${f.name}»?`, { okLabel: 'Slett', danger: true }))) return false;
        ctx.update((s) => { s.fixed = s.fixed.filter((x) => x.id !== f.id); });
        toast('Sletta.');
        return true;
      },
    });
  } else {
    actions.push({ label: 'Avbryt' });
  }
  actions.push({
    label: existing ? 'Lagre' : 'Legg til',
    kind: 'primary',
    onClick: ({ setError }) => {
      const a = parseAmount(amount.value);
      if (!name.value.trim()) { setError('Skriv eit namn.'); return false; }
      if (a === null || a <= 0) { setError('Skriv eit gyldig beløp.'); return false; }
      const frequency = segmentedValue(freq, 'freq');
      const next = {
        id: f.id, name: name.value.trim(), amount: Math.abs(a), day: Number(day.value), frequency,
        month: frequency === 'yearly' ? Number(month.value) : null, categoryId: cat.value,
        match: match.value.trim() || name.value.trim(), active: active.checked,
      };
      ctx.update((s) => {
        const i = s.fixed.findIndex((x) => x.id === f.id);
        if (i >= 0) s.fixed[i] = next; else s.fixed.push(next);
      });
      toast(existing ? 'Lagra.' : `«${next.name}» er lagt til.`);
      return true;
    },
  });
  openSheet({ title: existing ? f.name : 'Ny fast utgift', body, actions });
}

function statusChip(row, today) {
  if (!row.due.length) return h('span', { class: 'chip' }, 'Ikkje i denne perioden');
  if (row.paid) {
    const last = row.payments[row.payments.length - 1];
    return h('span', { class: 'chip good' }, `Betalt ${last ? formatDateShort(last.date) : ''}`.trim());
  }
  if (row.nextDue && row.nextDue < today) return h('span', { class: 'chip warn' }, `Ikkje funne – venta ${formatDateShort(row.nextDue)}`);
  return h('span', { class: 'chip info' }, `Kjem ${formatDateShort(row.nextDue)}`);
}

export function renderFixed(ctx) {
  const { state, today } = ctx;
  const active = state.fixed.filter((f) => f.active !== false);
  const perMonth = active.reduce((s, f) => s + monthlyCost(f), 0);
  const credit = active.filter((f) => f.categoryId === 'kreditt').reduce((s, f) => s + monthlyCost(f), 0);
  const subs = active.filter((f) => f.categoryId === 'abonnement').reduce((s, f) => s + monthlyCost(f), 0);

  // Periode: lønningsperiode viss lønningsdag er sett, elles kalendermånad
  let period;
  let periodLabel;
  if (state.settings.payday) {
    period = currentPeriod(today, state.settings, state.transactions, state.categories);
    periodLabel = 'denne lønningsperioden';
  } else {
    const key = monthKey(today);
    period = { start: `${key}-01`, next: `${addMonths(key, 1)}-01` };
    periodLabel = 'denne månaden';
  }
  const status = new Map(fixedStatus(state.fixed, period, today, state.transactions).map((r) => [r.fixed.id, r]));

  const root = h('div', { class: 'stack' });
  root.append(h('section', { class: 'card' },
    h('div', { class: 'hero-label' }, 'Faste utgifter per månad'),
    h('div', { class: 'hero-value num', 'data-testid': 'fixed-total' }, formatKr(perMonth)),
    h('div', { class: 'hero-sub' }, `${formatKr(perMonth * 12)} i året · ${active.length} ${active.length === 1 ? 'utgift' : 'utgifter'}`),
    credit || subs ? h('dl', { class: 'kv', style: { marginTop: '12px' } },
      credit ? [h('dt', {}, '💳 Klarna, Resurs, Walley & kreditt'), h('dd', { class: 'num' }, `${formatKr(credit)}/mnd`)] : null,
      subs ? [h('dt', {}, '📺 Abonnement & strøyming'), h('dd', { class: 'num' }, `${formatKr(subs)}/mnd`)] : null) : null));

  const sorted = [...state.fixed].sort((a, b) => (a.active === b.active ? a.day - b.day : a.active ? -1 : 1));
  const cats = new Map(state.categories.map((c) => [c.id, c]));
  root.append(h('section', { class: 'card' },
    h('div', { class: 'row between', style: { marginBottom: '6px' } },
      h('h2', { class: 'card-title', style: { margin: 0 } }, 'Dine faste utgifter'),
      h('button', { type: 'button', class: 'btn btn-sm btn-primary', 'data-testid': 'add-fixed', onClick: () => openFixedSheet(ctx) }, icon('plus'), 'Ny')),
    sorted.length
      ? [h('p', { class: 'tiny muted', style: { margin: '0 0 4px' } }, `Status gjeld ${periodLabel}.`),
        h('ul', { class: 'list', 'data-testid': 'fixed-list' }, sorted.map((f) => {
          const c = cats.get(f.categoryId) || { icon: '•' };
          const row = status.get(f.id);
          return h('li', {}, h('button', { type: 'button', class: 'list-row', onClick: () => openFixedSheet(ctx, f) },
            h('span', { class: 'list-icon', 'aria-hidden': 'true' }, c.icon),
            h('span', { class: 'list-main' },
              h('span', { class: 'list-title', style: { display: 'block' } }, f.name, f.active ? '' : ' (pausa)'),
              h('span', { class: 'list-sub', style: { display: 'block', marginBottom: '4px' } }, scheduleText(f)),
              row ? statusChip(row, today) : null),
            h('span', { class: 'list-amount num' }, formatKr(f.amount, { decimals: 'auto' }))));
        }))]
      : h('p', { class: 'muted', style: { margin: '6px 0 0' } }, 'Ingen faste utgifter enno. Legg dei til sjølv, eller bruk forslaga under når du har importert transaksjonar.')));

  const suggestions = detectRecurring(state.transactions, state.categories, { fixed: state.fixed, ignored: state.ignoredRecurring });
  if (suggestions.length) {
    root.append(h('section', { class: 'card', 'data-testid': 'suggestions' },
      h('h2', {}, 'Forslag frå transaksjonane dine'),
      h('p', { class: 'card-sub' }, 'Desse trekka kjem igjen kvar månad med omtrent same beløp.'),
      h('ul', { class: 'list' }, suggestions.map((sug) => {
        const c = cats.get(sug.categoryId) || { icon: '•' };
        return h('li', {}, h('div', { class: 'list-row', style: { cursor: 'default', flexWrap: 'wrap' } },
          h('span', { class: 'list-icon', 'aria-hidden': 'true' }, c.icon),
          h('span', { class: 'list-main' },
            h('span', { class: 'list-title', style: { display: 'block' } }, sug.name),
            h('span', { class: 'list-sub', style: { display: 'block' } }, `ca. ${formatKr(sug.amount)} rundt den ${sug.day}. · ${sug.months} månader`)),
          h('span', { class: 'row', style: { gap: '6px' } },
            h('button', { type: 'button', class: 'btn btn-sm', onClick: () => {
              ctx.update((s) => { s.ignoredRecurring.push(sug.key); });
              toast(`«${sug.name}» blir ikkje foreslått igjen.`);
            } }, 'Ikkje fast'),
            h('button', { type: 'button', class: 'btn btn-sm btn-primary', 'data-testid': 'accept-suggestion', onClick: () => {
              ctx.update((s) => {
                s.fixed.push({ id: newId('f'), name: sug.name, amount: sug.amount, day: sug.day, frequency: 'monthly', month: null, categoryId: sug.categoryId, match: sug.key, active: true });
              });
              toast(`«${sug.name}» er lagt til.`);
            } }, 'Legg til'))));
      }))));
  } else if (state.transactions.length && !state.fixed.length) {
    root.append(notice('info', 'Appen treng transaksjonar frå minst to månader for å finne faste trekk automatisk.'));
  }
  if (state.transactions.length || state.fixed.length) root.append(subscriptionCard(ctx));
  if (state.debts?.length) root.append(h('p', { class: 'tiny muted', style: { margin: '0 4px' } }, 'Månadlege betalingar på gjeld (under «Gjeld») blir òg rekna med i «Disponibelt til lønning».'));
  return root;
}

