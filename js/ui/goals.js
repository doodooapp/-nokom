// Sparemål med framdrift og sparekonto.
import { h, notice, toast, openSheet, confirmDialog, field } from './dom.js';
import { formatKr, parseAmount } from '../core/money.js';
import { formatDateShort, MONTH_NAMES, isISODate, fromISO } from '../core/dates.js';
import { formatAccount, newId } from '../core/text.js';
import { goalProgress } from '../core/goals.js';
import { recategorizeAll } from '../core/categories.js';
import { framesFor, progressBar, krValue } from './shared.js';

const TEMPLATES = [
  { icon: '🛟', name: 'Buffer', target: 1000000 },
  { icon: '✈️', name: 'Ferie', target: 1500000 },
  { icon: '🚗', name: 'Bil', target: 5000000 },
  { icon: '🎯', name: '', target: 0 },
];

function deadlineText(iso) {
  const { y, m } = fromISO(iso);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

function openGoalSheet(ctx, existing = null, template = null) {
  const g = existing || { id: newId('g'), name: template?.name || '', icon: template?.icon || '🎯', target: template?.target || 0, start: 0, deadline: null };
  const name = h('input', { class: 'input', type: 'text', value: g.name, placeholder: 'T.d. Buffer', 'data-testid': 'goal-name' });
  const iconInput = h('input', { class: 'input', type: 'text', value: g.icon, maxlength: '4', style: { width: '80px' } });
  const target = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: krValue(g.target), placeholder: '10 000', 'data-testid': 'goal-target' });
  const start = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: krValue(g.start), placeholder: '0' });
  const deadline = h('input', { class: 'input', type: 'date', value: g.deadline || '' });
  const body = h('div', {},
    field('Namn', name), field('Ikon', iconInput), field('Mål (kr)', target),
    field('Alt spart (kr)', start, 'Det du har spart til dette målet før i dag.'),
    field('Frist (valfritt)', deadline, 'Med frist reknar appen ut kor mykje du må setje av per lønning.'));
  const actions = [];
  if (existing) {
    actions.push({ label: 'Slett', kind: 'danger', onClick: async () => {
      if (!(await confirmDialog(`Slette målet «${g.name}»? Pengane du har spart blir ikkje rørte.`, { okLabel: 'Slett', danger: true }))) return false;
      ctx.update((s) => { s.goals = s.goals.filter((x) => x.id !== g.id); });
      return true;
    } });
  } else actions.push({ label: 'Avbryt' });
  actions.push({ label: existing ? 'Lagre' : 'Legg til', kind: 'primary', onClick: ({ setError }) => {
    const t = parseAmount(target.value);
    const st = start.value.trim() ? parseAmount(start.value) : 0;
    if (!name.value.trim()) { setError('Skriv eit namn.'); return false; }
    if (t === null || t <= 0) { setError('Skriv eit gyldig målbeløp.'); return false; }
    if (st === null || st < 0) { setError('«Alt spart» er ikkje eit gyldig beløp.'); return false; }
    if (deadline.value && !isISODate(deadline.value)) { setError('Ugyldig frist.'); return false; }
    const next = { id: g.id, name: name.value.trim(), icon: iconInput.value.trim() || '🎯', target: t, start: st, deadline: deadline.value || null };
    ctx.update((s) => {
      const i = s.goals.findIndex((x) => x.id === g.id);
      if (i >= 0) s.goals[i] = next; else s.goals.push(next);
      if (!s.settings.goalsSince) s.settings.goalsSince = ctx.today;
    });
    toast(existing ? 'Lagra.' : `Målet «${next.name}» er lagt til.`);
    return true;
  } });
  openSheet({ title: existing ? g.name : 'Nytt sparemål', body, actions });
}

function savingsAccountCard(ctx) {
  const { state } = ctx;
  const spare = state.accounts.filter((a) => a.kind === 'spare');
  if (spare.length) {
    return h('p', { class: 'small muted', style: { margin: '0 4px' } },
      `Sparekonto: ${spare.map((a) => `${a.name || 'Konto'} (${formatAccount(a.number)})${a.since ? `, sparing frå ${formatDateShort(a.since, true)}` : ''}`).join(' og ')} · `,
      h('a', { href: '#/meir' }, 'Endre'));
  }
  const candidates = state.accounts.filter((a) => a.kind !== 'spare');
  const sel = h('select', { class: 'input', 'data-testid': 'savings-account' },
    h('option', { value: '' }, '– vel konto –'),
    candidates.map((a) => h('option', { value: a.number }, `${a.name || 'Konto'} · ${formatAccount(a.number)}`)),
    h('option', { value: 'new' }, 'Ein annan konto …'));
  const numberInput = h('input', { class: 'input', type: 'text', inputmode: 'numeric', placeholder: 'Kontonummer, t.d. 4212.34.56789', hidden: true });
  sel.addEventListener('change', () => { numberInput.hidden = sel.value !== 'new'; });
  const btn = h('button', { type: 'button', class: 'btn btn-primary', 'data-testid': 'set-savings-account', onClick: () => {
    let number = sel.value;
    if (number === 'new') number = numberInput.value.replace(/\D/g, '');
    if (!number || number.length < 4) { toast('Vel ein konto eller skriv eit gyldig kontonummer.', { type: 'error' }); return; }
    let changed = 0;
    ctx.update((s) => {
      const acc = s.accounts.find((a) => a.number === number);
      if (acc) { acc.kind = 'spare'; acc.since = ctx.today; } else s.accounts.push({ number, name: 'Sparekonto', kind: 'spare', since: ctx.today });
      if (!s.settings.goalsSince) s.settings.goalsSince = ctx.today;
      changed = recategorizeAll(s);
    });
    toast(`Sparekontoen er lagra. Overføringar dit frå i dag blir rekna som sparing${changed ? ` (${changed} endra)` : ''}.`);
  } }, 'Bruk som sparekonto');
  return h('section', { class: 'card' },
    h('h2', {}, 'Kva konto sparer du på?'),
    h('p', { class: 'card-sub' }, 'Når appen veit kva som er sparekontoen, blir alt du overfører dit rekna som sparing og fordelt på måla – automatisk ved kvar import. Eldre overføringar blir ikkje rekna med.'),
    h('div', { class: 'stack' }, sel, numberInput, btn));
}

export function renderGoals(ctx) {
  const { state, today } = ctx;
  const frames = framesFor(ctx);
  const root = h('div', { class: 'stack' });
  const prog = goalProgress(state.goals, state.transactions, state.categories, state.settings.goalsSince, today);
  const per = frames.mode === 'period' ? 'per lønning' : 'per månad';

  // Sparing per lønning (betal deg sjølv først)
  const current = state.settings.savingsGoal || 0;
  const rec = prog.perMonthTotal;
  root.append(h('section', { class: 'card', 'data-testid': 'savings-plan' },
    h('div', { class: 'hero-label' }, `Sparing ${per}`),
    h('div', { class: 'big-number num' }, formatKr(current)),
    h('p', { class: 'small muted', style: { margin: '4px 0 0' } }, current
      ? 'Blir trekt frå «Disponibelt til lønning» til du har overført det til sparing.'
      : 'Ikkje sett. Set eit beløp, så held appen det av frå det disponible kvar periode.'),
    rec > 0 && rec !== current
      ? h('div', { class: 'notice info', style: { marginTop: '12px' } }, h('div', {},
        `For å nå måla innan fristane treng du ca. ${formatKr(rec)} ${per}. `,
        h('button', { type: 'button', class: 'btn btn-sm btn-primary', style: { marginTop: '8px' }, 'data-testid': 'use-recommended', onClick: () => {
          ctx.update((s) => { s.settings.savingsGoal = rec; });
          toast(`Sparing ${per} er sett til ${formatKr(rec)}.`);
        } }, `Bruk ${formatKr(rec)}`)))
      : null,
    h('a', { class: 'small', href: '#/meir', style: { display: 'inline-block', marginTop: '10px' } }, 'Endre beløpet sjølv')));

  if (state.goals.length) root.append(savingsAccountCard(ctx));

  // Måla
  const avgExpense = frames.averages(frames.current, 3).expense || frames.summary(frames.current).expense;
  root.append(h('section', { class: 'card', 'data-testid': 'goals' },
    h('div', { class: 'row between', style: { marginBottom: '6px' } }, h('h2', { class: 'card-title', style: { margin: 0 } }, 'Sparemål')),
    state.goals.length
      ? [h('p', { class: 'card-sub', style: { margin: '0 0 6px' } }, 'Det du overfører til sparing blir fordelt ovanfrå og ned – det øvste målet blir fylt først.'),
        prog.rows.map((r, i) => {
          const g = r.goal;
          const status = r.done ? 'done' : r.overdue ? 'over' : 'ok';
          return h('div', { class: 'goal-row' },
            h('button', { type: 'button', class: 'row-head', style: { width: '100%', background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }, onClick: () => openGoalSheet(ctx, g) },
              h('span', { 'aria-hidden': 'true' }, g.icon), h('span', { class: 'name' }, g.name),
              h('span', { class: 'value num' }, `${formatKr(r.saved)} / ${formatKr(g.target)}`)),
            progressBar(r.ratio, status, `${g.name}: ${Math.round(r.ratio * 100)} prosent`),
            h('div', { class: 'row-foot' },
              h('span', { class: `status ${status}` }, r.done ? '✓ Nådd!' : r.overdue ? `▲ Fristen (${deadlineText(g.deadline)}) er passert` : g.deadline ? `${formatKr(r.perMonth)} ${per} for å nå det innan ${deadlineText(g.deadline)}` : `${formatKr(r.remaining)} att`),
              state.goals.length < 2 ? null : h('span', { class: 'row', style: { gap: '4px' } },
                h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': `Flytt ${g.name} opp`, disabled: i === 0, onClick: () => ctx.update((s) => { const [x] = s.goals.splice(i, 1); s.goals.splice(i - 1, 0, x); }) }, '↑'),
                h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': `Flytt ${g.name} ned`, disabled: i === state.goals.length - 1, onClick: () => ctx.update((s) => { const [x] = s.goals.splice(i, 1); s.goals.splice(i + 1, 0, x); }) }, '↓'))));
        }),
        h('p', { class: 'tiny muted', style: { margin: '10px 0 0' } },
          state.settings.goalsSince ? `Overført til sparing sidan ${formatDateShort(state.settings.goalsSince, true)}: ${formatKr(prog.pool)}.` : '',
          prog.unallocated > 0 ? ` ${formatKr(prog.unallocated)} er ikkje fordelt – legg til eit nytt mål.` : '')]
      : h('p', { class: 'muted', style: { margin: '0 0 6px' } }, 'Start med ein buffer: pengar til uventa utgifter, så du slepp Klarna og kreditt når noko skjer.',
        avgExpense ? ` Ein vanleg tommelfingerregel er éin månads utgifter – for deg rundt ${formatKr(Math.ceil(avgExpense / 100000) * 100000)}. Start gjerne med 10 000 kr.` : ''),
    h('div', { class: 'row wrap', style: { gap: '8px', marginTop: '12px' } },
      TEMPLATES.map((t) => h('button', { type: 'button', class: 'btn btn-sm', 'data-testid': t.name ? `goal-template-${t.name}` : 'goal-template-other', onClick: () => openGoalSheet(ctx, null, t) }, `${t.icon} ${t.name || 'Anna mål'}`)))));
  return root;
}
