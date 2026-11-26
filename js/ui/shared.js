// Felles byggjeklossar for sidene i fase 2.
import { h } from './dom.js';
import { createFrames } from '../core/frames.js';
import { debtsAsFixed } from '../core/debt.js';
import { formatKr } from '../core/money.js';

/** Periodar (frå løn til løn) eller månader for gjeldande tilstand. */
export function framesFor(ctx) {
  return createFrames(ctx.state, ctx.today);
}

/** Faste utgifter + månadlege gjeldsbetalingar (utan dobbeltelling). */
export function allFixed(state, today) {
  return [...state.fixed, ...debtsAsFixed(state.debts || [], state.fixed, state.transactions, today)];
}

/** Framdriftslinje. status: ok | near | over | done */
export function progressBar(ratio, status = 'ok', label = '') {
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return h('div', { class: `progress ${status}`, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(pct)), 'aria-label': label || null },
    h('div', { class: 'progress-fill', style: { width: `${pct}%` } }));
}

/** Øre → tekst for eit inputfelt i kroner ("1234,5"). */
export function krValue(ore) {
  return ore ? String(ore / 100).replace('.', ',') : '';
}

export function kr(ore, opts) {
  return formatKr(ore, opts);
}

/** Lenke-parameter for transaksjonslista avhengig av modus. */
export function frameParam(key) {
  return `k=${encodeURIComponent(key)}`;
}
