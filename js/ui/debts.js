// Gjeld: Klarna, Resurs, Walley og anna kreditt.
import { h, notice, toast, openSheet, confirmDialog, field } from './dom.js';
import { formatKr, parseAmount } from '../core/money.js';
import { formatDateShort, isISODate, monthLabel, addDays } from '../core/dates.js';
import { newId, compilePattern, normalizeText } from '../core/text.js';
import { estimatedBalance, payoff, snowball, monthAfter } from '../core/debt.js';
import { krValue } from './shared.js';

const TEMPLATES = [
  { name: 'Klarna', match: 'KLARNA' },
  { name: 'Resurs Bank', match: 'RESURS' },
  { name: 'Walley', match: 'WALLEY' },
  { name: '', match: '' },
];

function whenText(today, months) {
  if (months === Infinity) return 'aldri med dagens betaling';
  if (months === 0) return 'betalt';
  return `${monthLabel(monthAfter(today, months)).toLowerCase()} (${months} ${months === 1 ? 'månad' : 'månader'})`;
}

/** Sum betalt dei siste 30 dagane til eit mønster – hjelp til å fylle inn månadsbeløp. */
function paidLast30(match, transactions, today) {
  const m = compilePattern(match);
  if (!m) return 0;
  const from = addDays(today, -30);
  return transactions.filter((t) => t.amount < 0 && t.date > from && t.date <= today && m.test(normalizeText(t.description))).reduce((s, t) => s - t.amount, 0);
}

function openDebtSheet(ctx, existing = null, template = null) {
  const { today, state } = ctx;
  const d = existing || { id: newId('d'), name: template?.name || '', balance: 0, balanceDate: today, payment: 0, day: null, rate: null, match: template?.match || '', autoDeduct: true };
  const name = h('input', { class: 'input', type: 'text', value: d.name, placeholder: 'T.d. Resurs Bank', 'data-testid': 'debt-name' });
  const balance = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: krValue(d.balance), placeholder: 'Det som står att', 'data-testid': 'debt-balance' });
  const balanceDate = h('input', { class: 'input', type: 'date', value: existing ? today : d.balanceDate });
  const payment = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: krValue(d.payment), placeholder: '0', 'data-testid': 'debt-payment' });
  const day = h('select', { class: 'input' }, h('option', { value: '' }, 'Ukjent'), Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1), selected: d.day === i + 1 }, `${i + 1}.`)));
  const rate = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: d.rate === null ? '' : String(d.rate).replace('.', ','), placeholder: 'T.d. 22,9' });
  const match = h('input', { class: 'input', type: 'text', value: d.match, placeholder: 'T.d. RESURS' });
  const auto = h('input', { type: 'checkbox', checked: d.autoDeduct !== false });
  const paidHint = h('span', {});
  const updateHint = () => {
    const p = paidLast30(match.value || name.value, state.transactions, today);
    paidHint.textContent = p ? `Siste 30 dagar betalte du ${formatKr(p, { decimals: 'auto' })} hit.` : '';
  };
  match.addEventListener('input', updateHint);
  name.addEventListener('input', updateHint);
  updateHint();
  const body = h('div', {},
    field('Namn', name),
    field('Saldo – det som står att (kr)', balance, 'Sjå i appen eller på nettsida til Klarna/Resurs/Walley.'),
    field('Saldoen gjeld per', balanceDate),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'Betaling per månad (kr)'), payment, h('span', { class: 'field-help' }, paidHint)),
    field('Forfallsdag', day, 'Med forfallsdag blir betalinga rekna med i «Disponibelt til lønning».'),
    field('Rente per år (%) – valfritt', rate, 'Står på fakturaen eller i avtalen. Gir meir presis nedbetalingstid.'),
    field('Kjenn att betalingar i banken som', match),
    h('label', { class: 'check field' }, auto, h('span', {}, 'Trekk frå betalingar automatisk etter saldodatoen')));
  const actions = [];
  if (existing) {
    actions.push({ label: 'Slett', kind: 'danger', onClick: async () => {
      if (!(await confirmDialog(`Slette «${d.name}» frå oversikta?`, { okLabel: 'Slett', danger: true }))) return false;
      ctx.update((s) => { s.debts = s.debts.filter((x) => x.id !== d.id); });
      return true;
    } });
  } else actions.push({ label: 'Avbryt' });
  actions.push({ label: existing ? 'Lagre' : 'Legg til', kind: 'primary', onClick: ({ setError }) => {
    const b = parseAmount(balance.value);
    const p = payment.value.trim() ? parseAmount(payment.value) : 0;
    const r = rate.value.trim() ? Number(rate.value.replace(',', '.').replace('%', '').trim()) : null;
    if (!name.value.trim()) { setError('Skriv eit namn.'); return false; }
    if (b === null || b < 0) { setError('Skriv ein gyldig saldo.'); return false; }
    if (p === null || p < 0) { setError('Skriv eit gyldig månadsbeløp.'); return false; }
    if (r !== null && (!Number.isFinite(r) || r < 0 || r > 100)) { setError('Renta må vere mellom 0 og 100 %.'); return false; }
    if (!isISODate(balanceDate.value)) { setError('Vel ein gyldig dato for saldoen.'); return false; }
    const next = { id: d.id, name: name.value.trim(), balance: b, balanceDate: balanceDate.value, payment: p, day: day.value ? Number(day.value) : null, rate: r, match: match.value.trim() || name.value.trim().toUpperCase(), autoDeduct: auto.checked };
    ctx.update((s) => {
      const i = s.debts.findIndex((x) => x.id === d.id);
      if (i >= 0) s.debts[i] = next; else s.debts.push(next);
    });
    toast(existing ? 'Lagra.' : `«${next.name}» er lagt til.`);
    return true;
  } });
  openSheet({ title: existing ? `${d.name} – oppdater` : 'Ny gjeld', body, actions });
}

export function renderDebts(ctx) {
  const { state, today } = ctx;
  const root = h('div', { class: 'stack' });
  const rows = state.debts.map((d) => {
    const est = estimatedBalance(d, state.transactions, today);
    return { debt: d, ...est, plan: payoff(est.balance, d.payment, d.rate) };
  });
  const total = rows.reduce((s, r) => s + r.balance, 0);
  const monthly = rows.filter((r) => r.balance > 0).reduce((s, r) => s + r.debt.payment, 0);
  const sb = snowball(rows.map((r) => ({ id: r.debt.id, balance: r.balance, payment: r.debt.payment, rate: r.debt.rate })));

  if (rows.length) {
    const extraInput = h('input', { class: 'input num', type: 'text', inputmode: 'decimal', placeholder: '0', style: { maxWidth: '140px' }, 'data-testid': 'debt-extra' });
    const extraOut = h('p', { class: 'small', style: { margin: '8px 0 0' }, 'data-testid': 'debt-extra-result' });
    const updateExtra = () => {
      const e = extraInput.value.trim() ? parseAmount(extraInput.value) : 0;
      if (e === null || e < 0) { extraOut.textContent = 'Skriv eit gyldig beløp.'; return; }
      if (!e) { extraOut.textContent = ''; return; }
      const alt = snowball(rows.map((r) => ({ id: r.debt.id, balance: r.balance, payment: r.debt.payment, rate: r.debt.rate })), e);
      if (alt.neverPaysOff) { extraOut.textContent = 'Framleis ikkje nok til å dekkje rentene.'; return; }
      const saved = sb.neverPaysOff ? null : sb.months - alt.months;
      extraOut.textContent = `Med ${formatKr(e)} ekstra per månad er du gjeldfri i ${whenText(today, alt.months)}`
        + (saved ? ` – ${saved} ${saved === 1 ? 'månad' : 'månader'} tidlegare` : '')
        + (Number.isFinite(sb.totalInterest) && Number.isFinite(alt.totalInterest) && sb.totalInterest - alt.totalInterest > 0 ? `, og sparer ca. ${formatKr(sb.totalInterest - alt.totalInterest)} i renter.` : '.');
    };
    extraInput.addEventListener('input', updateExtra);
    const names = new Map(rows.map((r) => [r.debt.id, r.debt.name]));
    root.append(h('section', { class: 'card', 'data-testid': 'debt-summary' },
      h('div', { class: 'hero-label' }, 'Gjeld totalt (estimert)'),
      h('div', { class: 'big-number num', 'data-testid': 'debt-total' }, formatKr(total)),
      h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, `Du betaler ${formatKr(monthly)} i månaden.`),
      sb.neverPaysOff
        ? notice('bad', 'Med dagens betalingar blir ikkje all gjelda nedbetalt – rentene et opp betalinga. Auk månadsbeløpet.')
        : total > 0 ? h('p', { style: { margin: '10px 0 0' }, 'data-testid': 'debt-free' }, h('strong', {}, `Gjeldfri i ${whenText(today, sb.months)}`),
          rows.some((r) => r.debt.rate) && sb.totalInterest > 0 ? ` · renter ca. ${formatKr(sb.totalInterest)}` : '') : h('p', { style: { margin: '10px 0 0' } }, h('strong', {}, 'Alt er nedbetalt! 🎉')),
      sb.order.length > 1 && !sb.neverPaysOff ? h('div', { style: { marginTop: '12px' } },
        h('div', { class: 'small', style: { fontWeight: 650 } }, 'Rekkjefølgje (snøballmetoden):'),
        h('ol', { class: 'small', style: { margin: '4px 0 0', paddingLeft: '20px' } }, sb.order.map((o) => h('li', {}, `${names.get(o.id)} – ferdig ${whenText(today, o.month)}`))),
        h('p', { class: 'tiny muted', style: { margin: '6px 0 0' } }, 'Betal minstebeløpet på alt. Når den minste er nedbetalt, legg du beløpet hennar på den neste.')) : null,
      total > 0 ? h('div', { style: { marginTop: '14px' } },
        h('label', { class: 'field-label' }, 'Kva om du betaler meir?'),
        h('div', { class: 'input-group' }, extraInput, h('span', { class: 'input-suffix' }, 'kr ekstra / mnd')),
        extraOut) : null));
  }

  root.append(h('section', { class: 'card', 'data-testid': 'debt-list' },
    h('h2', {}, 'Avbetaling og kreditt'),
    rows.length
      ? rows.map((r) => {
        const d = r.debt;
        const paidSince = d.balance - r.balance;
        return h('div', { class: 'debt-row' },
          h('button', { type: 'button', class: 'row-head', style: { width: '100%', background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }, onClick: () => openDebtSheet(ctx, d) },
            h('span', { 'aria-hidden': 'true' }, '💳'), h('span', { class: 'name' }, d.name), h('span', { class: 'value num' }, formatKr(r.balance))),
          h('div', { class: 'row-foot' },
            h('span', {}, `${formatKr(d.payment)}/mnd${d.day ? ` den ${d.day}.` : ''}${d.rate !== null ? ` · ${String(d.rate).replace('.', ',')} % rente` : ''}`),
            h('span', { class: `status ${r.plan.neverPaysOff ? 'over' : r.balance === 0 ? 'done' : 'ok'}` }, r.balance === 0 ? '✓ Nedbetalt' : r.plan.neverPaysOff ? '▲ Dekkjer ikkje renta' : `Ferdig ${whenText(today, r.plan.months)}`)),
          h('div', { class: 'tiny muted', style: { marginTop: '3px' } },
            `Saldo ${formatKr(d.balance)} per ${formatDateShort(d.balanceDate)}`, paidSince > 0 ? ` · betalt ${formatKr(paidSince, { decimals: 'auto' })} sidan (${r.payments.length} ${r.payments.length === 1 ? 'betaling' : 'betalingar'})` : ''));
      })
      : h('p', { class: 'muted', style: { margin: 0 } }, 'Legg inn det som står att på Klarna, Resurs og Walley. Då ser du samla gjeld, når du blir ferdig, og kor mykje som blir frigjort kvar månad etterpå.'),
    h('div', { class: 'row wrap', style: { gap: '8px', marginTop: '12px' } },
      TEMPLATES.map((t) => h('button', { type: 'button', class: 'btn btn-sm', 'data-testid': t.name ? `debt-template-${t.match}` : 'debt-template-other', onClick: () => openDebtSheet(ctx, null, t) }, t.name ? `+ ${t.name}` : '+ Anna')))));
  if (rows.length) root.append(h('p', { class: 'tiny muted', style: { margin: '0 4px' } }, 'Saldoen er eit estimat: oppgitt saldo minus betalingar appen finn i transaksjonane etterpå (renter og nye kjøp er ikkje med). Oppdater saldoen av og til ved å trykkje på gjelda.'));
  return root;
}
