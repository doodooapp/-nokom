// Innstillingar: løn, sparemål, kontoar, kategoriar, reglar og backup.
import { h, openSheet, confirmDialog, toast, field, segmented, segmentedValue, download, notice } from './dom.js';
import { parseAmount } from '../core/money.js';
import { formatDateShort, diffDays, todayISO } from '../core/dates.js';
import { formatAccount, newId } from '../core/text.js';
import { recategorizeAll, KIND_LABELS, KINDS, DEFAULT_CATEGORIES, UNCATEGORIZED } from '../core/categories.js';
import { serializeBackup, parseBackup, defaultState } from '../core/state.js';

const krValue = (ore) => (ore ? String(ore / 100).replace('.', ',') : '');

function payCard(ctx) {
  const s = ctx.state.settings;
  const payday = h('select', { class: 'input', 'data-testid': 'payday' },
    h('option', { value: '' }, 'Ikkje sett'),
    Array.from({ length: 31 }, (_, i) => h('option', { value: String(i + 1), selected: s.payday === i + 1 }, `${i + 1}. i månaden`)));
  const weekend = segmented('weekend', [{ value: 'before', label: 'Dagen før' }, { value: 'after', label: 'Dagen etter' }], s.weekendRule);
  const expected = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: krValue(s.expectedIncome), placeholder: 'Valfritt', 'data-testid': 'expected-income' });
  const goal = h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: krValue(s.savingsGoal), placeholder: '0', 'data-testid': 'savings-goal' });
  const err = h('div', { class: 'form-error', role: 'alert', hidden: true });
  const save = h('button', { type: 'button', class: 'btn btn-primary btn-block', 'data-testid': 'save-settings' }, 'Lagre');
  save.addEventListener('click', () => {
    const e = expected.value.trim() ? parseAmount(expected.value) : null;
    const g = goal.value.trim() ? parseAmount(goal.value) : 0;
    if (expected.value.trim() && (e === null || e < 0)) { err.textContent = 'Forventa løn er ikkje eit gyldig beløp.'; err.hidden = false; return; }
    if (goal.value.trim() && (g === null || g < 0)) { err.textContent = 'Sparemålet er ikkje eit gyldig beløp.'; err.hidden = false; return; }
    ctx.update((st) => {
      st.settings = { ...st.settings, payday: payday.value ? Number(payday.value) : null, weekendRule: segmentedValue(weekend, 'weekend') || 'before', expectedIncome: e || null, savingsGoal: g || 0 };
    });
    toast('Innstillingane er lagra.');
  });
  return h('section', { class: 'card' },
    h('h2', {}, 'Løn og sparing'),
    field('Lønningsdag', payday),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Når lønningsdagen er helg eller raud dag, kjem løna'), weekend),
    field('Forventa løn etter skatt (kr)', expected, 'Blir brukt i utrekninga til løna faktisk er importert.'),
    field('Sparing per lønning (kr)', goal, 'Betal deg sjølv først: beløpet blir trekt frå det disponible til du har overført det til sparekontoen. Sparemåla finn du under Plan → Sparing.'),
    err,
    h('div', { style: { marginTop: '14px' } }, save));
}

function accountsCard(ctx) {
  const { state } = ctx;
  const rows = state.accounts.map((a) => {
    const name = h('input', { class: 'input', type: 'text', value: a.name, 'aria-label': `Namn på ${formatAccount(a.number)}` });
    const kind = h('select', { class: 'input', 'aria-label': 'Type konto' },
      h('option', { value: 'bruk', selected: a.kind === 'bruk' }, 'Brukskonto'),
      h('option', { value: 'spare', selected: a.kind === 'spare' }, 'Sparekonto'));
    const commit = () => {
      let changed = 0;
      ctx.update((s) => {
        const acc = s.accounts.find((x) => x.number === a.number);
        acc.name = name.value.trim();
        if (acc.kind !== kind.value) acc.since = kind.value === 'spare' ? ctx.today : null;
        acc.kind = kind.value;
        changed = recategorizeAll(s);
      });
      toast(changed ? `Lagra. ${changed} transaksjonar fekk ny kategori.` : 'Lagra.');
    };
    name.addEventListener('change', commit);
    kind.addEventListener('change', commit);
    return h('li', { style: { padding: '10px 0', borderBottom: '1px solid var(--border)' } },
      h('div', { class: 'row between', style: { marginBottom: '6px' } },
        h('strong', { class: 'num' }, formatAccount(a.number), a.kind === 'spare' && a.since ? h('span', { class: 'tiny muted', style: { fontWeight: 400 } }, ` · sparing frå ${formatDateShort(a.since)}`) : null),
        h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: async () => {
          if (!(await confirmDialog(`Fjerne konto ${formatAccount(a.number)} frå lista? Transaksjonane blir ikkje sletta.`, { okLabel: 'Fjern', danger: true }))) return;
          ctx.update((s) => { s.accounts = s.accounts.filter((x) => x.number !== a.number); recategorizeAll(s); });
        } }, 'Fjern')),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' } }, name, kind));
  });
  const addBtn = h('button', { type: 'button', class: 'btn btn-sm', onClick: () => openAddAccount(ctx) }, 'Legg til sparekonto');
  return h('section', { class: 'card' },
    h('h2', {}, 'Kontoar'),
    h('p', { class: 'card-sub' }, 'Pengar flytta frå brukskonto til sparekonto blir rekna som sparing (frå datoen kontoen vart merkt som sparekonto). Flytting mellom andre eigne kontoar blir ikkje tald som forbruk.'),
    rows.length ? h('ul', { class: 'list' }, rows) : h('p', { class: 'muted small' }, 'Kontoar blir lagde til automatisk når du importerer ei fil.'),
    h('div', { style: { marginTop: '10px' } }, addBtn));
}

function openAddAccount(ctx) {
  const number = h('input', { class: 'input', type: 'text', inputmode: 'numeric', placeholder: '1234.56.78901' });
  const name = h('input', { class: 'input', type: 'text', value: 'Sparekonto' });
  const kind = segmented('kind', [{ value: 'spare', label: 'Sparekonto' }, { value: 'bruk', label: 'Brukskonto' }], 'spare');
  const body = h('div', {}, field('Kontonummer', number), field('Namn', name), h('div', { class: 'field' }, kind));
  openSheet({
    title: 'Legg til konto',
    body,
    actions: [{ label: 'Avbryt' }, {
      label: 'Legg til',
      kind: 'primary',
      onClick: ({ setError }) => {
        const digits = number.value.replace(/\D/g, '');
        if (digits.length < 4) { setError('Skriv eit gyldig kontonummer.'); return false; }
        if (ctx.state.accounts.some((a) => a.number === digits)) { setError('Kontoen finst alt.'); return false; }
        let changed = 0;
        const k = segmentedValue(body, 'kind');
        ctx.update((s) => { s.accounts.push({ number: digits, name: name.value.trim(), kind: k, since: k === 'spare' ? ctx.today : null }); changed = recategorizeAll(s); });
        toast(changed ? `Konto lagt til. ${changed} transaksjonar fekk ny kategori.` : 'Konto lagt til.');
        return true;
      },
    }],
  });
}

function openCategorySheet(ctx, existing = null) {
  const isDefault = existing && DEFAULT_CATEGORIES.some((c) => c.id === existing.id);
  const name = h('input', { class: 'input', type: 'text', value: existing?.name || '', 'data-testid': 'cat-name' });
  const iconInput = h('input', { class: 'input', type: 'text', value: existing?.icon || '📌', maxlength: '4', style: { width: '80px' } });
  const kind = h('select', { class: 'input', disabled: isDefault }, KINDS.map((k) => h('option', { value: k, selected: (existing?.kind || 'expense') === k }, KIND_LABELS[k])));
  const body = h('div', {}, field('Namn', name), field('Ikon (emoji)', iconInput), field('Type', kind, isDefault ? 'Typen til innebygde kategoriar kan ikkje endrast.' : null));
  const actions = [];
  if (existing && !isDefault) {
    actions.push({
      label: 'Slett',
      kind: 'danger',
      onClick: async () => {
        const count = ctx.state.transactions.filter((t) => t.categoryId === existing.id).length;
        if (!(await confirmDialog(`Slette «${existing.name}»? ${count} transaksjonar blir flytta til Ukategorisert, og reglar for kategorien blir fjerna.`, { okLabel: 'Slett', danger: true }))) return false;
        ctx.update((s) => {
          s.categories = s.categories.filter((c) => c.id !== existing.id);
          s.rules = s.rules.filter((r) => r.categoryId !== existing.id);
          s.budgets = s.budgets.filter((b) => b.categoryId !== existing.id);
          for (const t of s.transactions) if (t.categoryId === existing.id) { t.categoryId = UNCATEGORIZED; t.categorySource = 'auto'; }
          for (const f of s.fixed) if (f.categoryId === existing.id) f.categoryId = UNCATEGORIZED;
          recategorizeAll(s);
        });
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
      if (!name.value.trim()) { setError('Skriv eit namn.'); return false; }
      ctx.update((s) => {
        if (existing) {
          const c = s.categories.find((x) => x.id === existing.id);
          c.name = name.value.trim(); c.icon = iconInput.value.trim() || '•';
          if (!isDefault) c.kind = kind.value;
        } else {
          s.categories.push({ id: newId('c'), name: name.value.trim(), icon: iconInput.value.trim() || '•', kind: kind.value });
        }
      });
      toast('Lagra.');
      return true;
    },
  });
  openSheet({ title: existing ? existing.name : 'Ny kategori', body, actions });
}

function categoriesCard(ctx) {
  const { state } = ctx;
  const counts = new Map();
  for (const t of state.transactions) counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1);
  return h('section', { class: 'card' },
    h('div', { class: 'row between', style: { marginBottom: '6px' } },
      h('h2', { class: 'card-title', style: { margin: 0 } }, 'Kategoriar'),
      h('button', { type: 'button', class: 'btn btn-sm', onClick: () => openCategorySheet(ctx) }, 'Ny kategori')),
    h('details', {},
      h('summary', { class: 'small', style: { cursor: 'pointer', color: 'var(--accent-strong)', fontWeight: 600, padding: '4px 0' } }, `Vis alle ${state.categories.length}`),
      h('ul', { class: 'list' }, state.categories.map((c) => h('li', {}, h('button', { type: 'button', class: 'list-row', onClick: () => openCategorySheet(ctx, c) },
        h('span', { class: 'list-icon', 'aria-hidden': 'true' }, c.icon),
        h('span', { class: 'list-main' }, h('span', { class: 'list-title', style: { display: 'block' } }, c.name), h('span', { class: 'list-sub', style: { display: 'block' } }, KIND_LABELS[c.kind])),
        h('span', { class: 'faint small num' }, String(counts.get(c.id) || 0))))))));
}

function rulesCard(ctx) {
  const { state } = ctx;
  const cats = new Map(state.categories.map((c) => [c.id, c]));
  return h('section', { class: 'card' },
    h('h2', {}, 'Dine reglar'),
    h('p', { class: 'card-sub' }, 'Reglane blir laga når du endrar kategori på ei transaksjon og vel at appen skal hugse det.'),
    state.rules.length
      ? h('ul', { class: 'list', 'data-testid': 'rules' }, state.rules.map((r) => {
        const c = cats.get(r.categoryId);
        return h('li', {}, h('div', { class: 'list-row', style: { cursor: 'default' } },
          h('span', { class: 'list-main' },
            h('span', { class: 'list-title', style: { display: 'block' } }, r.field === 'account' ? `Konto ${formatAccount(r.pattern)}` : `«${r.pattern}»`),
            h('span', { class: 'list-sub', style: { display: 'block' } }, `→ ${c ? `${c.icon} ${c.name}` : r.categoryId}`)),
          h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => {
            let changed = 0;
            ctx.update((s) => { s.rules = s.rules.filter((x) => x.id !== r.id); changed = recategorizeAll(s); });
            toast(changed ? `Regelen er sletta. ${changed} transaksjonar fekk ny kategori.` : 'Regelen er sletta.');
          } }, 'Slett')));
      }))
      : h('p', { class: 'muted small', style: { margin: 0 } }, 'Ingen eigne reglar enno.'));
}

function dataCard(ctx) {
  const { state } = ctx;
  const size = new Blob([JSON.stringify(state)]).size;
  const last = state.meta.lastBackupAt;
  const daysSince = last ? diffDays(last.slice(0, 10), todayISO()) : null;
  const restoreInput = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', id: 'restore-input', 'data-testid': 'restore-input' });
  restoreInput.addEventListener('change', async () => {
    const file = restoreInput.files?.[0];
    restoreInput.value = '';
    if (!file) return;
    let next;
    try {
      next = parseBackup(await file.text());
    } catch (err) {
      toast(`Kunne ikkje lese backup: ${err.message}`, { type: 'error' });
      return;
    }
    const ok = await confirmDialog(`Backupen inneheld ${next.transactions.length} transaksjonar og ${next.fixed.length} faste utgifter. Alt som er lagra i appen no, blir erstatta.`, { title: 'Gjenopprette backup?', okLabel: 'Gjenopprett', danger: true });
    if (!ok) return;
    ctx.replaceState(next);
    toast('Backupen er gjenoppretta.');
  });
  const needsBackup = state.transactions.length > 0 && (daysSince === null || daysSince > 30);
  return h('section', { class: 'card stack' },
    h('h2', { style: { marginBottom: 0 } }, 'Data og backup'),
    h('p', { class: 'small', style: { margin: 0 } }, 'Alt er lagra berre i nettlesaren på denne eininga – ingenting blir sendt nokon stad. Slettar du nettlesardata, forsvinn òg dataa i appen. Ta difor backup jamleg.'),
    h('dl', { class: 'kv' },
      h('dt', {}, 'Transaksjonar'), h('dd', { class: 'num' }, String(state.transactions.length)),
      h('dt', {}, 'Storleik'), h('dd', { class: 'num' }, `${Math.ceil(size / 1024)} kB`),
      h('dt', {}, 'Siste backup'), h('dd', {}, last ? formatDateShort(last.slice(0, 10), true) : 'Aldri')),
    needsBackup ? notice('warn', last ? `Det er ${daysSince} dagar sidan siste backup.` : 'Du har aldri teke backup.') : null,
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn btn-primary', 'data-testid': 'backup', onClick: () => {
        const now = new Date().toISOString();
        ctx.update((s) => { s.meta.lastBackupAt = now; }, { rerender: false });
        download(`pengekontroll-backup-${now.slice(0, 10)}.json`, serializeBackup(state, now));
        toast('Backupen er lasta ned. Ta vare på fila – ho inneheld økonomien din.');
      } }, 'Last ned backup'),
      h('label', { class: 'btn', for: 'restore-input' }, 'Gjenopprett')),
    restoreInput,
    h('button', { type: 'button', class: 'btn btn-danger', onClick: async () => {
      const ok = await confirmDialog('Alle transaksjonar, faste utgifter, reglar og innstillingar blir sletta frå denne eininga. Dette kan ikkje angrast.', { title: 'Slette alle data?', okLabel: 'Slett alt', danger: true });
      if (!ok) return;
      ctx.replaceState(defaultState());
      toast('Alle data er sletta.');
    } }, 'Slett alle data'));
}

export function renderSettings(ctx) {
  return h('div', { class: 'stack' },
    payCard(ctx),
    accountsCard(ctx),
    categoriesCard(ctx),
    rulesCard(ctx),
    dataCard(ctx),
    h('p', { class: 'tiny faint', style: { textAlign: 'center', margin: '20px 0 0' } }, 'Pengekontroll · versjon 1.1.0 · Data blir aldri sendt frå eininga.'));
}

