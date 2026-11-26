// Budsjett: tak per kategori per lønningsperiode (eller månad).
import { h, notice, toast } from './dom.js';
import { formatKr, parseAmount } from '../core/money.js';
import { budgetStatus, suggestBudgets } from '../core/budget.js';
import { framesFor, progressBar, krValue } from './shared.js';

const STATUS_TEXT = { ok: 'Innanfor', near: 'Nær grensa', over: 'Over taket' };

export function renderBudget(ctx) {
  const { state, today } = ctx;
  const frames = framesFor(ctx);
  const unit = frames.mode === 'period' ? 'per lønningsperiode' : 'per månad';
  const current = frames.get(frames.current);
  const summary = frames.summary(frames.current);
  const cats = new Map(state.categories.map((c) => [c.id, c]));
  const root = h('div', { class: 'stack' });

  // Grunnlag for forslag: snitt av heile periodar, elles det som er brukt så langt i denne
  const { avg, keys } = frames.averages(frames.current, 3);
  let basis = avg;
  let basisLabel = keys.length === 1 ? (frames.mode === 'period' ? 'førre periode' : 'førre månad') : `snitt siste ${keys.length}`;
  if (!keys.length) {
    basis = new Map(summary.byCategory.map((c) => [c.categoryId, c.amount]));
    basisLabel = 'brukt hittil no';
  }
  basis.delete('ukategorisert');
  const suggestions = suggestBudgets(basis);

  // Status for gjeldande periode
  const active = state.budgets.filter((b) => b.amount > 0);
  if (active.length) {
    const st = budgetStatus(state.budgets, summary, current, today);
    root.append(h('section', { class: 'card', 'data-testid': 'budget-status' },
      h('div', { class: 'hero-label' }, current.label),
      h('div', { class: 'big-number num' }, `${formatKr(st.spent)} av ${formatKr(st.limit)}`),
      h('p', { class: 'small muted', style: { margin: '4px 0 12px' } },
        st.remaining >= 0 ? `${formatKr(st.remaining)} att innanfor budsjetta` : `${formatKr(-st.remaining)} over budsjetta`,
        st.daysLeft ? ` · ${st.daysLeft} ${st.daysLeft === 1 ? 'dag' : 'dagar'} att av perioden` : ''),
      st.rows.map((r) => {
        const c = cats.get(r.categoryId) || { icon: '•', name: r.categoryId };
        return h('div', { class: 'budget-row' },
          h('div', { class: 'row-head' }, h('span', { 'aria-hidden': 'true' }, c.icon), h('span', { class: 'name' }, c.name),
            h('span', { class: 'value num' }, `${formatKr(r.spent)} / ${formatKr(r.limit)}`)),
          progressBar(r.ratio, r.status, `${c.name}: ${Math.round(r.ratio * 100)} prosent`),
          h('div', { class: 'row-foot' },
            h('span', { class: `status ${r.status}` }, r.status === 'over' ? '▲ ' : r.status === 'near' ? '● ' : '', STATUS_TEXT[r.status]),
            h('span', { class: 'num' }, r.remaining >= 0 ? `${formatKr(r.remaining)} att${r.perDayLeft ? ` · ${formatKr(r.perDayLeft)}/dag` : ''}` : `${formatKr(-r.remaining)} over`)));
      })));
  } else {
    root.append(h('section', { class: 'card' },
      h('h2', {}, 'Set eit tak for kvar kategori'),
      h('p', { style: { margin: 0 } }, `Bestem kor mykje du vil bruke ${unit} på til dømes mat ute, Vipps og abonnement. Appen viser kor mykje som er att, og åtvarar når du nærmar deg taket. Forslaga under byggjer på det du faktisk brukar.`)));
  }

  // Redigering
  const budgetMap = new Map(state.budgets.map((b) => [b.categoryId, b.amount]));
  const expenseCats = state.categories.filter((c) => c.kind === 'expense' && c.id !== 'ukategorisert')
    .sort((a, b) => (basis.get(b.id) || 0) - (basis.get(a.id) || 0) || a.name.localeCompare(b.name, 'nn'));
  const inputs = new Map();
  const grid = h('div', { class: 'budget-edit' });
  for (const c of expenseCats) {
    const input = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', placeholder: suggestions.get(c.id) ? krValue(suggestions.get(c.id)) : '–', value: krValue(budgetMap.get(c.id) || 0), 'aria-label': `Tak for ${c.name} i kroner`, 'data-category': c.id });
    inputs.set(c.id, input);
    const b = basis.get(c.id);
    grid.append(
      h('div', { class: 'cat' }, h('span', { class: 'name' }, `${c.icon} ${c.name}`),
        h('span', { class: 'hint num' }, b ? `${basisLabel}: ${formatKr(b)}` : 'Ikkje brukt')),
      input);
  }
  const err = h('div', { class: 'form-error', role: 'alert', hidden: true });
  const fill = h('button', { type: 'button', class: 'btn', 'data-testid': 'fill-suggestions', onClick: () => {
    let n = 0;
    for (const [id, input] of inputs) if (!input.value.trim() && suggestions.get(id)) { input.value = krValue(suggestions.get(id)); n++; }
    toast(n ? `Fylte inn ${n} forslag. Juster gjerne ned for å spare meir, og trykk «Lagre».` : 'Ingen tomme felt med forslag.');
  } }, 'Fyll inn forslag');
  const save = h('button', { type: 'button', class: 'btn btn-primary', 'data-testid': 'save-budget', onClick: () => {
    const next = [];
    const bad = [];
    for (const [id, input] of inputs) {
      const v = input.value.trim();
      if (!v) continue;
      const a = parseAmount(v);
      if (a === null || a < 0) { bad.push(cats.get(id)?.name || id); continue; }
      if (a > 0) next.push({ categoryId: id, amount: a });
    }
    if (bad.length) { err.textContent = `Ugyldig beløp for: ${bad.join(', ')}`; err.hidden = false; return; }
    err.hidden = true;
    ctx.update((s) => { s.budgets = next; });
    toast(next.length ? `Budsjettet er lagra (${next.length} ${next.length === 1 ? 'kategori' : 'kategoriar'}).` : 'Budsjettet er tømt.');
  } }, 'Lagre budsjett');

  root.append(h('section', { class: 'card' },
    h('h2', {}, `Tak ${unit}`),
    h('p', { class: 'card-sub' }, 'La feltet stå tomt for kategoriar du ikkje vil ha tak på.'),
    keys.length ? null : notice('info', 'Forslaga byggjer på det du har brukt så langt i perioden. Dei blir betre når du har importert fleire heile periodar.'),
    h('div', { style: { height: '10px' } }),
    grid, err,
    h('div', { class: 'actions', style: { marginTop: '14px' } }, fill, save)));
  return root;
}
