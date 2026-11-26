// Transaksjonsliste med filter, redigering, kategorisering og manuell føring.
import { h, icon, openSheet, confirmDialog, toast, field, segmented, segmentedValue, categorySelect } from './dom.js';
import { formatKr, parseAmount } from '../core/money.js';
import { formatDateShort, WEEKDAY_NAMES, weekday, isISODate } from '../core/dates.js';
import { normalizeText, merchantKey, formatAccount, newId } from '../core/text.js';
import { framesFor } from './shared.js';
import { recategorizeAll, createCategorizer } from '../core/categories.js';

const PAGE = 200;

function dateHeading(iso) {
  const day = WEEKDAY_NAMES[weekday(iso)];
  return `${day[0].toUpperCase()}${day.slice(1)} ${formatDateShort(iso, true)}`;
}

/** Filtrer på periode ({ from, to }), kategori og tekst. */
export function filterTransactions(transactions, { range, c, q }) {
  const nq = q ? normalizeText(q) : '';
  return transactions
    .filter((t) => (!range || (t.date >= range.from && t.date < range.to)) && (!c || t.categoryId === c) && (!nq || normalizeText(`${t.description} ${t.note || ''}`).includes(nq)))
    .sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
}

/** Ark for å endre ei transaksjon (kategori, notat, og alt for manuelle). */
export function openTransactionSheet(ctx, tx) {
  const { state } = ctx;
  const isManual = tx.source === 'manual';
  const catSel = categorySelect(state.categories, tx.categoryId, { 'data-testid': 'tx-category' });
  const note = h('input', { class: 'input', type: 'text', value: tx.note || '', placeholder: 'Valfritt' });
  const suggested = merchantKey(tx.description);
  const patternInput = h('input', { class: 'input', type: 'text', value: suggested, 'data-testid': 'rule-pattern' });
  const ruleChoice = h('div', { class: 'radio-list', hidden: true },
    h('label', {}, h('input', { type: 'radio', name: 'rulemode', value: 'text', checked: true }), h('span', {}, 'Alle transaksjonar som inneheld teksten under')),
    patternInput,
    tx.counterparty ? h('label', {}, h('input', { type: 'radio', name: 'rulemode', value: 'account' }), h('span', {}, `Alle betalingar til/frå konto ${formatAccount(tx.counterparty)}`)) : null,
    h('label', {}, h('input', { type: 'radio', name: 'rulemode', value: 'none' }), h('span', {}, 'Berre denne transaksjonen')),
    h('p', { class: 'tiny muted', style: { margin: '4px 0 0' } }, 'Appen hugsar valet og brukar det på framtidige importar òg.'));
  catSel.addEventListener('change', () => { ruleChoice.hidden = catSel.value === tx.categoryId; });

  const desc = h('input', { class: 'input', type: 'text', value: tx.description });
  const date = h('input', { class: 'input', type: 'date', value: tx.date });
  const amount = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: String(Math.abs(tx.amount) / 100).replace('.', ',') });
  const dirWrap = segmented('dir', [{ value: 'out', label: 'Utgift' }, { value: 'in', label: 'Inntekt' }], tx.amount < 0 ? 'out' : 'in');

  const body = h('div', {},
    isManual
      ? h('div', {}, field('Tekst', desc), h('div', { class: 'field' }, dirWrap), field('Beløp (kr)', amount), field('Dato', date))
      : h('dl', { class: 'kv', style: { marginTop: 0 } },
        h('dt', {}, 'Dato'), h('dd', {}, formatDateShort(tx.date, true)),
        h('dt', {}, 'Beløp'), h('dd', { class: 'num' }, formatKr(tx.amount, { decimals: 'auto', signed: true })),
        tx.account ? [h('dt', {}, 'Konto'), h('dd', {}, formatAccount(tx.account))] : null,
        tx.counterparty ? [h('dt', {}, tx.amount < 0 ? 'Til konto' : 'Frå konto'), h('dd', {}, formatAccount(tx.counterparty))] : null,
        h('dt', {}, 'Kjelde'), h('dd', {}, 'Importert frå bankfil')),
    h('div', { style: { height: '12px' } }),
    field('Kategori', catSel),
    h('div', { class: 'field' }, ruleChoice),
    field('Notat', note));

  const sheet = openSheet({
    title: tx.description,
    body,
    actions: [
      {
        label: 'Slett',
        kind: 'danger',
        onClick: async () => {
          const ok = await confirmDialog(isManual ? 'Slette denne føringa?' : 'Slette denne transaksjonen? Importerer du same fil på nytt, kjem han tilbake.', { okLabel: 'Slett', danger: true });
          if (!ok) return false;
          ctx.update((s) => { s.transactions = s.transactions.filter((t) => t.id !== tx.id); });
          toast('Sletta.');
          return true;
        },
      },
      {
        label: 'Lagre',
        kind: 'primary',
        onClick: ({ setError }) => {
          const newCat = catSel.value;
          let patch = { categoryId: newCat, note: note.value.trim() };
          if (isManual) {
            const a = parseAmount(amount.value);
            if (a === null || a === 0) { setError('Skriv eit gyldig beløp.'); return false; }
            if (!isISODate(date.value)) { setError('Vel ein gyldig dato.'); return false; }
            if (!desc.value.trim()) { setError('Skriv ein tekst.'); return false; }
            const out = segmentedValue(body, 'dir') === 'out';
            patch = { ...patch, description: desc.value.trim(), amount: out ? -Math.abs(a) : Math.abs(a), date: date.value };
          }
          const catChanged = newCat !== tx.categoryId;
          const mode = segmentedValue(ruleChoice, 'rulemode');
          if (catChanged && mode === 'text' && !normalizeText(patternInput.value)) { setError('Skriv kva teksten skal innehalde, eller vel «Berre denne transaksjonen».'); return false; }
          let otherChanged = 0;
          ctx.update((s) => {
            const t = s.transactions.find((x) => x.id === tx.id);
            Object.assign(t, patch);
            if (catChanged) t.categorySource = 'user';
            if (catChanged && mode === 'text') {
              s.rules = s.rules.filter((r) => !(r.field === 'text' && normalizeText(r.pattern) === normalizeText(patternInput.value)));
              s.rules.push({ id: newId('r'), field: 'text', pattern: patternInput.value.trim(), categoryId: newCat });
            } else if (catChanged && mode === 'account' && tx.counterparty) {
              s.rules = s.rules.filter((r) => !(r.field === 'account' && r.pattern === tx.counterparty));
              s.rules.push({ id: newId('r'), field: 'account', pattern: tx.counterparty, categoryId: newCat });
            }
            if (catChanged && mode !== 'none') otherChanged = recategorizeAll(s);
          });
          toast(otherChanged ? `Lagra. ${otherChanged} andre transaksjonar fekk same kategori.` : 'Lagra.');
          return true;
        },
      },
    ],
  });
  return sheet;
}

/** Ark for ny manuell føring (t.d. kontantar eller kjøp som ikkje er importerte enno). */
export function openNewTransactionSheet(ctx) {
  const { state, today } = ctx;
  const desc = h('input', { class: 'input', type: 'text', placeholder: 'T.d. Kaffi, kontant', 'data-testid': 'new-desc' });
  const amount = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '0,00', 'data-testid': 'new-amount' });
  const date = h('input', { class: 'input', type: 'date', value: today });
  const catSel = categorySelect(state.categories, 'ukategorisert', { 'data-testid': 'new-category' });
  let catTouched = false;
  catSel.addEventListener('change', () => { catTouched = true; });
  const categorize = createCategorizer({ categories: state.categories, userRules: state.rules, accounts: state.accounts });
  const body = h('div', {},
    h('div', { class: 'field' }, segmented('dir', [{ value: 'out', label: 'Utgift' }, { value: 'in', label: 'Inntekt' }], 'out')),
    field('Tekst', desc),
    field('Beløp (kr)', amount),
    field('Dato', date),
    field('Kategori', catSel, 'Når du importerer bankfila seinare, blir manuelle føringar med same beløp erstatta automatisk.'));
  const guess = () => {
    if (catTouched || !desc.value.trim()) return;
    const out = segmentedValue(body, 'dir') === 'out';
    catSel.value = categorize({ description: desc.value, amount: out ? -1 : 1 });
  };
  desc.addEventListener('input', guess);
  body.addEventListener('change', (e) => { if (e.target.name === 'dir') guess(); });
  openSheet({
    title: 'Ny føring',
    body,
    actions: [
      { label: 'Avbryt' },
      {
        label: 'Legg til',
        kind: 'primary',
        onClick: ({ setError }) => {
          const a = parseAmount(amount.value);
          if (!desc.value.trim()) { setError('Skriv ein tekst.'); return false; }
          if (a === null || a === 0) { setError('Skriv eit gyldig beløp.'); return false; }
          if (!isISODate(date.value)) { setError('Vel ein gyldig dato.'); return false; }
          const out = segmentedValue(body, 'dir') === 'out';
          ctx.update((s) => {
            s.transactions.push({
              id: newId('t'), date: date.value, amount: out ? -Math.abs(a) : Math.abs(a), description: desc.value.trim(),
              categoryId: catSel.value, categorySource: catTouched ? 'user' : 'auto', account: null, counterparty: null,
              source: 'manual', fp: null, note: '', importedAt: null,
            });
          });
          toast('Føringa er lagt til.');
          return true;
        },
      },
    ],
  });
  setTimeout(() => desc.focus(), 50);
}

export function renderTransactions(ctx) {
  const { state, params } = ctx;
  const frames = framesFor(ctx);
  const legacyMonth = params.get('m');
  const filters = { k: params.get('k') || (legacyMonth && frames.mode === 'month' ? legacyMonth : ''), c: params.get('c') || '', q: params.get('q') || '' };
  if (legacyMonth && frames.mode === 'period' && !filters.k) filters.k = frames.keyFor(`${legacyMonth}-15`);
  const cats = new Map(state.categories.map((c) => [c.id, c]));
  const keys = frames.keysWithData();
  let limit = PAGE;

  const search = h('input', { class: 'input', type: 'search', placeholder: 'Søk i tekst', value: filters.q, 'aria-label': 'Søk', 'data-testid': 'search' });
  const monthSel = h('select', { class: 'input', 'aria-label': frames.mode === 'period' ? 'Periode' : 'Månad', 'data-testid': 'filter-month' },
    h('option', { value: '' }, frames.mode === 'period' ? 'Alle periodar' : 'Alle månader'),
    keys.map((k) => h('option', { value: k, selected: k === filters.k }, frames.get(k).label)));
  if (filters.k && !keys.includes(filters.k)) monthSel.append(h('option', { value: filters.k, selected: true }, frames.get(filters.k).label));
  const catFilter = h('select', { class: 'input', 'aria-label': 'Kategori', 'data-testid': 'filter-category' },
    h('option', { value: '' }, 'Alle kategoriar'),
    state.categories.map((c) => h('option', { value: c.id, selected: c.id === filters.c }, `${c.icon} ${c.name}`)));

  const summary = h('p', { class: 'small muted', style: { margin: '0 4px' }, 'data-testid': 'tx-summary' });
  const listWrap = h('div', { class: 'card', style: { padding: '4px 12px' } });

  function drawList() {
    const rows = filterTransactions(state.transactions, { range: filters.k ? frames.get(filters.k) : null, c: filters.c, q: filters.q });
    const total = rows.reduce((s, t) => s + t.amount, 0);
    summary.textContent = `${rows.length} ${rows.length === 1 ? 'transaksjon' : 'transaksjonar'} · sum ${formatKr(total, { decimals: 'auto', signed: true })}`;
    if (!rows.length) {
      listWrap.replaceChildren(h('div', { class: 'empty' }, h('p', { class: 'muted', style: { margin: 0 } },
        state.transactions.length ? 'Ingen transaksjonar passar filteret.' : 'Ingen transaksjonar enno. Importer ei fil eller legg til ei føring med +.')));
      return;
    }
    const ul = h('ul', { class: 'list', 'data-testid': 'tx-list' });
    let lastDate = null;
    for (const t of rows.slice(0, limit)) {
      if (t.date !== lastDate) { ul.append(h('li', { class: 'date-head' }, dateHeading(t.date))); lastDate = t.date; }
      const cat = cats.get(t.categoryId) || { icon: '•', name: t.categoryId };
      ul.append(h('li', {}, h('button', { type: 'button', class: 'list-row', onClick: () => openTransactionSheet(ctx, t) },
        h('span', { class: 'list-icon', 'aria-hidden': 'true' }, cat.icon),
        h('span', { class: 'list-main' },
          h('span', { class: 'list-title', style: { display: 'block' } }, t.description),
          h('span', { class: 'list-sub', style: { display: 'block' } }, cat.name, t.source === 'manual' ? ' · manuell' : '', t.note ? ` · ${t.note}` : '')),
        h('span', { class: `list-amount num ${t.amount > 0 ? 'positive' : ''}` }, formatKr(t.amount, { decimals: 'auto', signed: true })))));
    }
    listWrap.replaceChildren(ul);
    if (rows.length > limit) {
      listWrap.append(h('div', { style: { padding: '8px 0 12px' } }, h('button', {
        type: 'button', class: 'btn btn-block', onClick: () => { limit += PAGE; drawList(); },
      }, `Vis fleire (${rows.length - limit} att)`)));
    }
  }

  const sync = () => {
    filters.q = search.value.trim();
    filters.k = monthSel.value;
    filters.c = catFilter.value;
    limit = PAGE;
    ctx.replaceParams('transaksjonar', filters);
    drawList();
  };
  let timer = null;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(sync, 150); });
  monthSel.addEventListener('change', sync);
  catFilter.addEventListener('change', sync);
  drawList();

  const fab = h('button', { type: 'button', class: 'fab', 'aria-label': 'Ny føring', 'data-testid': 'add-tx', onClick: () => openNewTransactionSheet(ctx) }, icon('plus'));
  document.body.append(fab);

  return h('div', { class: 'stack' },
    h('div', { class: 'filters' }, h('div', { class: 'search' }, search), monthSel, catFilter),
    summary,
    listWrap);
}
