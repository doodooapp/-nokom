// Gjennomgang av abonnement: kva kostar det per år, og kva vil du seie opp?
import { h, notice } from './dom.js';
import { formatKr } from '../core/money.js';
import { formatDateShort } from '../core/dates.js';
import { subscriptionList } from '../core/subscriptions.js';

const STATUS = {
  keep: { label: 'Behald', chip: '' },
  cancel: { label: 'Sei opp', chip: 'warn' },
  cancelled: { label: 'Sagt opp', chip: 'good' },
};

export function subscriptionCard(ctx) {
  const { state, today } = ctx;
  const { items, days, potentialPerYear } = subscriptionList(state, today);
  const cats = new Map(state.categories.map((c) => [c.id, c]));
  if (!items.length) {
    return h('section', { class: 'card' }, h('h2', {}, 'Abonnement'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Fann ingen abonnement i transaksjonane enno.'));
  }
  const totalPerYear = items.filter((i) => i.status !== 'cancelled').reduce((s, i) => s + i.perYear, 0);
  const setStatus = (key, status) => {
    ctx.update((s) => {
      s.subscriptions = { ...s.subscriptions };
      if (s.subscriptions[key]?.status === status) delete s.subscriptions[key];
      else s.subscriptions[key] = { status, date: today };
    });
  };
  return h('section', { class: 'card', 'data-testid': 'subscriptions' },
    h('h2', {}, 'Abonnement – gjennomgang'),
    h('p', { class: 'card-sub' }, `Rekna ut frå dei siste ${days} dagane. Kostar ca. ${formatKr(totalPerYear)} i året (${formatKr(Math.round(totalPerYear / 12))}/mnd).`),
    potentialPerYear > 0 ? notice('good', h('span', { 'data-testid': 'subs-potential' }, `Seier du opp dei markerte, sparer du ca. ${formatKr(potentialPerYear)} i året (${formatKr(Math.round(potentialPerYear / 12))}/mnd).`)) : null,
    h('ul', { class: 'list', style: { marginTop: '8px' } }, items.map((i) => {
      const c = cats.get(i.categoryId) || { icon: '•' };
      const btn = (status) => h('button', {
        type: 'button',
        class: `btn btn-sm ${i.status === status ? (status === 'keep' ? 'btn-primary' : 'btn-primary') : ''}`,
        'aria-pressed': i.status === status ? 'true' : 'false',
        'data-testid': `sub-${status}`,
        onClick: () => setStatus(i.key, status),
      }, STATUS[status].label);
      return h('li', { style: { padding: '10px 0', borderBottom: '1px solid var(--border)' } },
        h('div', { class: 'row', style: { alignItems: 'flex-start' } },
          h('span', { class: 'list-icon', 'aria-hidden': 'true' }, c.icon),
          h('div', { class: 'list-main' },
            h('div', { class: 'list-title' }, i.label),
            h('div', { class: 'list-sub' }, i.count ? `${i.count} ${i.count === 1 ? 'trekk' : 'trekk'} · sist ${formatDateShort(i.lastDate)}` : 'Fast utgift'),
            i.status ? h('span', { class: `chip ${STATUS[i.status].chip}`, style: { marginTop: '4px' } }, `${STATUS[i.status].label}${i.statusDate ? ` ${formatDateShort(i.statusDate)}` : ''}`) : null),
          h('div', { class: 'list-amount num' }, `${formatKr(i.perYear)}/år`)),
        i.chargedAfterCancel.length ? notice('bad', `Trekt igjen ${i.chargedAfterCancel.map((d) => formatDateShort(d)).join(', ')} etter at du sa opp! Sjekk at oppseiinga gjekk gjennom.`) : null,
        h('div', { class: 'row', style: { gap: '6px', marginTop: '8px', paddingLeft: '50px', flexWrap: 'wrap' } }, btn('keep'), btn('cancel'), btn('cancelled')));
    })),
    h('p', { class: 'tiny muted', style: { margin: '10px 0 0' } }, '«Sei opp» = du vil seie det opp. «Sagt opp» = gjort – appen åtvarar om det blir trekt igjen etter det.'));
}

