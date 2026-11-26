// Import av CSV frå nettbanken.
import { h, icon, notice, toast, field, segmented, segmentedValue, setChildren } from './dom.js';
import { formatKr } from '../core/money.js';
import { formatDateShort } from '../core/dates.js';
import { formatAccount, newId } from '../core/text.js';
import { readBankFile, rowsToTransactions, assignFingerprints, splitDuplicates, findManualMatches, isMappingComplete, FIELDS, FIELD_LABELS } from '../core/importer.js';
import { createCategorizer, recategorizeAll } from '../core/categories.js';
import { detectRecurring } from '../core/recurring.js';

function instructions() {
  return h('section', { class: 'card' },
    h('h2', {}, 'Hent transaksjonar frå SpareBank 1 SMN'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Logg inn i nettbanken på sparebank1.no (enklast på PC eller Mac).'),
      h('li', {}, 'Opne kontoen du brukar til daglegdags, og gå til transaksjonane.'),
      h('li', {}, 'Vel periode, t.d. dei siste tre månadene, og trykk «Eksporter». Vel CSV dersom du får spørsmål om format.'),
      h('li', {}, 'Vel fila nedanfor. Du kan trygt importere overlappande periodar – dubletter blir hoppa over.')),
    h('p', { class: 'tiny muted', style: { margin: '10px 0 0' } }, 'Fila blir lesen berre her på eininga di. Ingenting blir lasta opp eller sendt nokon stad.'));
}

/** Bygg førehandsvising og importknapp for ei innlesen fil. */
function previewCard(ctx, fileName, file, container) {
  const { state } = ctx;
  const mapping = { ...file.mapping };
  let headerIndex = file.headerIndex;
  const card = h('section', { class: 'card stack', 'data-testid': 'import-preview' });

  const mappingBox = h('div', { class: 'stack' });
  const resultBox = h('div', { class: 'stack' });

  function buildMappingUI() {
    const headers = file.rows[headerIndex] || [];
    const options = (sel) => [h('option', { value: '' }, '– ikkje bruk –'), headers.map((name, i) => h('option', { value: String(i), selected: sel === i }, name || `Kolonne ${i + 1}`))];
    const headerSel = h('select', { class: 'input' }, file.rows.slice(0, 15).map((r, i) => h('option', { value: String(i), selected: i === headerIndex }, `Rad ${i + 1}: ${r.join(' | ').slice(0, 60)}`)));
    headerSel.addEventListener('change', () => { headerIndex = Number(headerSel.value); for (const f of FIELDS) delete mapping[f]; buildMappingUI(); compute(); });
    const grid = h('div', { class: 'stack' }, FIELDS.map((f) => {
      const sel = h('select', { class: 'input', 'data-field': f }, options(mapping[f]));
      sel.addEventListener('change', () => {
        if (sel.value === '') delete mapping[f]; else mapping[f] = Number(sel.value);
        compute();
      });
      return field(FIELD_LABELS[f], sel);
    }));
    setChildren(mappingBox, 
      notice('warn', 'Appen kjende ikkje att kolonnane i fila. Vel kva kolonne som er kva. Du treng dato, tekst og anten «Beløp» eller «Inn»/«Ut».'),
      field('Overskriftsrad', headerSel),
      grid);
  }

  function compute() {
    if (!isMappingComplete(mapping)) {
      setChildren(resultBox, h('p', { class: 'muted small' }, 'Vel kolonnar for dato, tekst og beløp for å sjå førehandsvising.'));
      return;
    }
    let parsed;
    try {
      parsed = rowsToTransactions(file.rows, headerIndex, mapping);
    } catch (err) {
      setChildren(resultBox, notice('bad', err.message));
      return;
    }
    const accountKnown = parsed.account ? state.accounts.find((a) => a.number === parsed.account) : null;
    const accountName = h('input', { class: 'input', type: 'text', value: 'Brukskonto' });
    const accountKindWrap = segmented('acctkind', [{ value: 'bruk', label: 'Brukskonto' }, { value: 'spare', label: 'Sparekonto' }], 'bruk');
    accountKindWrap.addEventListener('change', () => { accountName.value = segmentedValue(accountKindWrap, 'acctkind') === 'spare' ? 'Sparekonto' : 'Brukskonto'; });

    const withFp = assignFingerprints(parsed.transactions);
    const { fresh, duplicates } = splitDuplicates(state.transactions, withFp);
    const manualMatches = findManualMatches(state.transactions, fresh);
    const replaceManual = h('input', { type: 'checkbox', checked: true });

    const dates = parsed.transactions.map((t) => t.date).sort();
    const range = dates.length ? `${formatDateShort(dates[0], true)} – ${formatDateShort(dates[dates.length - 1], true)}` : '–';
    const sumIn = fresh.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const sumOut = fresh.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);

    const errorsBox = parsed.errors.length
      ? h('details', { class: 'notice bad', style: { display: 'block' } },
        h('summary', { style: { cursor: 'pointer', fontWeight: 650 } }, `${parsed.errors.length} ${parsed.errors.length === 1 ? 'rad' : 'rader'} kunne ikkje lesast og blir ikkje importerte`),
        h('ul', { class: 'small', style: { margin: '8px 0 0', paddingLeft: '18px' } }, parsed.errors.slice(0, 50).map((e) => h('li', {}, `Linje ${e.line}: ${e.message}`))))
      : null;

    const categorize = (accounts) => createCategorizer({ categories: state.categories, userRules: state.rules, accounts });
    const previewCat = categorize(state.accounts);
    const cats = new Map(state.categories.map((c) => [c.id, c]));
    const sample = fresh.slice(0, 8);

    const importBtn = h('button', { type: 'button', class: 'btn btn-primary btn-block', disabled: fresh.length === 0, 'data-testid': 'do-import' },
      fresh.length ? `Importer ${fresh.length} ${fresh.length === 1 ? 'transaksjon' : 'transaksjonar'}` : 'Ingenting nytt å importere');

    importBtn.addEventListener('click', () => {
      importBtn.disabled = true;
      const now = new Date().toISOString();
      const removeManual = replaceManual.checked ? new Set(manualMatches.map((m) => m.manual.id)) : new Set();
      let result = null;
      ctx.update((s) => {
        if (parsed.account && !s.accounts.some((a) => a.number === parsed.account)) {
          s.accounts.push({ number: parsed.account, name: accountName.value.trim() || 'Konto', kind: segmentedValue(accountKindWrap, 'acctkind') || 'bruk' });
        }
        const cat = categorize(s.accounts);
        const added = fresh.map((t) => ({
          id: newId('t'), date: t.date, amount: t.amount, description: t.description,
          categoryId: cat(t), categorySource: 'auto', account: t.account ?? null, counterparty: t.counterparty ?? null,
          source: 'import', fp: t.fp, note: '', importedAt: now,
        }));
        s.transactions = s.transactions.filter((t) => !removeManual.has(t.id)).concat(added);
        recategorizeAll(s); // nye kontoar kan endre kategori på eldre overføringar
        s.meta.lastImportAt = now;
        const uncategorized = added.filter((t) => s.transactions.find((x) => x.id === t.id)?.categoryId === 'ukategorisert').length;
        const suggestions = detectRecurring(s.transactions, s.categories, { fixed: s.fixed, ignored: s.ignoredRecurring }).length;
        result = { added: added.length, removed: removeManual.size, uncategorized, suggestions };
      }, { rerender: false });
      try { navigator.storage?.persist?.(); } catch { /* valfritt */ }
      container.replaceChildren(successCard(result));
      toast(`${result.added} transaksjonar importerte.`, { type: 'info' });
    });

    setChildren(resultBox, 
      file.recognized
        ? notice('good', `Kjende att ${file.format ? `${file.format}-formatet` : 'kolonnane'} i «${fileName}».`)
        : null,
      h('dl', { class: 'kv', 'data-testid': 'import-stats' },
        h('dt', {}, 'Periode'), h('dd', {}, range),
        parsed.account ? [h('dt', {}, 'Konto'), h('dd', {}, formatAccount(parsed.account), accountKnown ? ` (${accountKnown.name})` : '')] : null,
        h('dt', {}, 'Rader i fila'), h('dd', { class: 'num' }, String(parsed.transactions.length)),
        h('dt', {}, 'Finst frå før'), h('dd', { class: 'num' }, String(duplicates.length)),
        h('dt', {}, 'Nye'), h('dd', { class: 'num', 'data-testid': 'new-count' }, String(fresh.length)),
        fresh.length ? [h('dt', {}, 'Nye inn / ut'), h('dd', { class: 'num' }, `${formatKr(sumIn)} / ${formatKr(sumOut)}`)] : null),
      parsed.skipped ? h('p', { class: 'tiny muted', style: { margin: 0 } }, `${parsed.skipped} rader med beløp 0 blir hoppa over.`) : null,
      errorsBox,
      parsed.account && !accountKnown && fresh.length
        ? h('div', { class: 'card', style: { boxShadow: 'none', background: 'var(--surface-2)' } },
          h('p', { style: { margin: '0 0 10px', fontWeight: 600 } }, `Ny konto: ${formatAccount(parsed.account)}`),
          h('div', { class: 'field' }, accountKindWrap),
          field('Namn', accountName, 'Overføringar til ein sparekonto blir rekna som sparing, ikkje forbruk.'))
        : null,
      manualMatches.length
        ? h('label', { class: 'check notice info' }, replaceManual,
          h('span', {}, `Erstatt ${manualMatches.length} manuelle ${manualMatches.length === 1 ? 'føring' : 'føringar'} som ser ut til å vere med i fila (same beløp, nær same dato): `,
            manualMatches.map((m) => `${m.manual.description} (${formatKr(m.manual.amount, { decimals: 'auto' })})`).join(', ')))
        : null,
      sample.length
        ? h('div', {},
          h('p', { class: 'small muted', style: { margin: '0 0 6px' } }, `Førehandsvising (${sample.length} av ${fresh.length}):`),
          h('ul', { class: 'list', style: { border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '0 10px' } }, sample.map((t) => {
            const c = cats.get(previewCat(t));
            return h('li', {}, h('div', { class: 'list-row', style: { cursor: 'default' } },
              h('span', { class: 'list-main' },
                h('span', { class: 'list-title', style: { display: 'block' } }, t.description),
                h('span', { class: 'list-sub', style: { display: 'block' } }, `${formatDateShort(t.date)} · ${c?.icon ?? ''} ${c?.name ?? ''}`)),
              h('span', { class: `list-amount num ${t.amount > 0 ? 'positive' : ''}` }, formatKr(t.amount, { decimals: 'auto', signed: true }))));
          })))
        : null,
      importBtn);
  }

  card.append(h('div', { class: 'row between' }, h('h2', { class: 'card-title', style: { margin: 0 } }, 'Førehandsvising'),
    h('button', { type: 'button', class: 'btn btn-ghost btn-sm', onClick: () => container.replaceChildren() }, 'Avbryt')));
  if (!file.recognized) { buildMappingUI(); card.append(mappingBox); }
  card.append(resultBox);
  compute();
  return card;
}

function successCard(r) {
  return h('section', { class: 'card stack', 'data-testid': 'import-done' },
    notice('good', h('strong', {}, `${r.added} ${r.added === 1 ? 'transaksjon er importert' : 'transaksjonar er importerte'}.`),
      r.removed ? ` ${r.removed} manuelle ${r.removed === 1 ? 'føring vart erstatta' : 'føringar vart erstatta'}.` : ''),
    r.uncategorized ? h('p', { style: { margin: 0 } }, `${r.uncategorized} av dei nye manglar kategori. Set kategori éin gong, så hugsar appen det til neste gong.`) : null,
    r.suggestions ? h('p', { style: { margin: 0 } }, `Appen fann ${r.suggestions} moglege faste trekk.`) : null,
    h('div', { class: 'actions' },
      r.uncategorized ? h('a', { class: 'btn btn-primary', href: '#/transaksjonar?c=ukategorisert' }, 'Sorter ukategoriserte') : null,
      r.suggestions ? h('a', { class: 'btn', href: '#/plan?vis=faste' }, 'Sjå faste utgifter') : null,
      h('a', { class: 'btn', href: '#/oversikt' }, 'Til oversikta')));
}

export function renderImport(ctx) {
  const container = h('div', { class: 'stack' });
  const input = h('input', { type: 'file', accept: '.csv,.txt,text/csv,text/plain', class: 'sr-only', id: 'csv-input', 'data-testid': 'file-input' });

  async function handleFile(file) {
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) { toast('Fila er for stor (over 20 MB).', { type: 'error' }); return; }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const parsed = readBankFile(bytes);
      container.replaceChildren(previewCard(ctx, file.name, parsed, container));
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
      console.error(err);
      container.replaceChildren(h('section', { class: 'card' }, notice('bad', `Klarte ikkje å lese «${file.name}»: ${err.message}`)));
    }
    input.value = '';
  }
  input.addEventListener('change', () => handleFile(input.files?.[0]));

  const zone = h('label', { class: 'dropzone', for: 'csv-input' },
    icon('file'),
    h('strong', {}, 'Vel CSV-fil frå nettbanken'),
    h('span', { class: 'small muted' }, 'eller dra fila hit'));
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('drag'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('drag'); handleFile(e.dataTransfer?.files?.[0]); });

  const last = ctx.state.meta.lastImportAt;
  return h('div', { class: 'stack' },
    instructions(),
    input,
    zone,
    last ? h('p', { class: 'tiny muted', style: { margin: '6px 4px 0' } }, `Sist importert: ${formatDateShort(last.slice(0, 10), true)}. Totalt ${ctx.state.transactions.length} transaksjonar lagra.`) : null,
    container);
}
