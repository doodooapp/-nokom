// Plan: budsjett, sparemål, gjeld og faste utgifter/abonnement.
import { h } from './dom.js';
import { renderBudget } from './budget.js';
import { renderGoals } from './goals.js';
import { renderDebts } from './debts.js';
import { renderFixed } from './fixed.js';

const VIEWS = {
  budsjett: { label: 'Budsjett', render: renderBudget },
  sparing: { label: 'Sparing', render: renderGoals },
  gjeld: { label: 'Gjeld', render: renderDebts },
  faste: { label: 'Faste', render: renderFixed },
};

export function renderPlan(ctx) {
  const vis = VIEWS[ctx.params.get('vis')] ? ctx.params.get('vis') : 'budsjett';
  return h('div', { class: 'stack' },
    h('nav', { class: 'subnav', 'aria-label': 'Plan' }, Object.entries(VIEWS).map(([key, v]) => h('a', {
      href: `#/plan?vis=${key}`, 'aria-current': key === vis ? 'page' : null, 'data-testid': `plan-${key}`,
    }, v.label))),
    VIEWS[vis].render(ctx));
}
