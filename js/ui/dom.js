// Små hjelpefunksjonar for DOM. All tekst frå brukar/bankfil går gjennom textContent – aldri innerHTML.

const PROPS = new Set(['value', 'checked', 'selected', 'disabled', 'hidden', 'open', 'multiple', 'required', 'readOnly', 'indeterminate']);

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [prop, val] of Object.entries(v)) {
        if (prop.startsWith('--')) el.style.setProperty(prop, val); else el.style[prop] = val;
      }
    }
    else if (k === 'svg') el.innerHTML = v; // berre for statiske ikon definerte i koden
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

/** Byter ut alle barn. Hoppar over null/false (DOM-ens replaceChildren skriv "null" som tekst). */
export function setChildren(el, ...children) {
  el.replaceChildren();
  return append(el, children);
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false || c === true) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function icon(name, cls = '') {
  const span = h('span', { class: `ico ${cls}`.trim(), 'aria-hidden': 'true' });
  span.innerHTML = ICONS[name] || '';
  return span.firstElementChild || span;
}

const svg = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
export const ICONS = {
  home: svg('<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>'),
  list: svg('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>'),
  repeat: svg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>'),
  upload: svg('<path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
  settings: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  target: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  left: svg('<path d="M15 18l-6-6 6-6"/>'),
  right: svg('<path d="M9 18l6-6-6-6"/>'),
  info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.5h.01"/>'),
  warn: svg('<path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4"/><path d="M12 17h.01"/>'),
  check: svg('<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>'),
  file: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h6"/>'),
};

/** Meldingsboks. type: info | warn | bad | good */
export function notice(type, ...children) {
  const name = type === 'good' ? 'check' : type === 'info' ? 'info' : 'warn';
  return h('div', { class: `notice ${type}`, role: type === 'bad' ? 'alert' : null }, icon(name), h('div', {}, ...children));
}

let toastTimer = null;
export function toast(message, { type = 'info', action = null, duration = 3800 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  root.replaceChildren();
  const el = h('div', { class: `toast ${type === 'error' ? 'error' : ''}`, role: type === 'error' ? 'alert' : 'status' },
    h('span', {}, message),
    action ? h('button', { type: 'button', onClick: () => { action.run(); el.remove(); } }, action.label) : null);
  root.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), type === 'error' ? Math.max(duration, 7000) : duration);
}

/**
 * Opnar eit ark (modal dialog).
 * actions: [{ label, kind: 'primary'|'danger'|'', onClick: () => boolean|void|Promise }]
 * Returnerer onClick false, blir arket ståande ope.
 */
export function openSheet({ title, body, actions = [], onClose = null }) {
  const errorBox = h('div', { class: 'form-error', role: 'alert', hidden: true });
  const dlg = h('dialog', { class: 'sheet', 'aria-label': title });
  const close = () => { if (dlg.open) dlg.close(); };
  const setError = (msg) => { errorBox.textContent = msg || ''; errorBox.hidden = !msg; };
  const buttons = actions.map((a) => h('button', {
    type: 'button',
    class: `btn ${a.kind === 'primary' ? 'btn-primary' : ''} ${a.kind === 'danger' ? 'btn-danger' : ''}`,
    onClick: async () => {
      setError('');
      try {
        const res = await a.onClick?.({ close, setError });
        if (res !== false) close();
      } catch (err) {
        setError(err?.message || String(err));
      }
    },
  }, a.label));
  const inner = h('div', { class: 'sheet-inner' },
    h('div', { class: 'sheet-head' },
      h('h2', {}, title),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Lukk', onClick: close }, icon('close'))),
    h('div', { class: 'sheet-body' }, body, errorBox),
    buttons.length ? h('div', { class: 'sheet-actions' }, buttons) : null);
  dlg.append(inner);
  dlg.addEventListener('close', () => { dlg.remove(); onClose?.(); });
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  dlg.showModal();
  return { close, setError, el: dlg };
}

export function confirmDialog(message, { title = 'Er du sikker?', okLabel = 'OK', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    openSheet({
      title,
      body: h('p', { style: { margin: '0' } }, message),
      actions: [
        { label: 'Avbryt', onClick: () => { answered = true; resolve(false); } },
        { label: okLabel, kind: danger ? 'danger' : 'primary', onClick: () => { answered = true; resolve(true); } },
      ],
      onClose: () => { if (!answered) resolve(false); },
    });
  });
}

export function field(label, control, help = null) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, help ? h('span', { class: 'field-help' }, help) : null);
}

export function segmented(name, options, selected) {
  return h('div', { class: 'segmented', role: 'radiogroup' },
    options.map((o) => h('label', {}, h('input', { type: 'radio', name, value: o.value, checked: o.value === selected }), h('span', {}, o.label))));
}

export function segmentedValue(root, name) {
  return root.querySelector(`input[name="${name}"]:checked`)?.value ?? null;
}

const KIND_GROUPS = [['expense', 'Utgifter'], ['income', 'Inntekter'], ['saving', 'Sparing'], ['transfer', 'Overføring']];
export function categorySelect(categories, selectedId, attrs = {}) {
  return h('select', { class: 'input', ...attrs },
    KIND_GROUPS.map(([kind, label]) => {
      const list = categories.filter((c) => c.kind === kind);
      if (!list.length) return null;
      return h('optgroup', { label }, list.map((c) => h('option', { value: c.id, selected: c.id === selectedId }, `${c.icon} ${c.name}`)));
    }));
}

export function download(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, style: { display: 'none' } });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/** Les beløp skrive i eit inputfelt (kroner) → øre, eller null. */
export function readKrInput(input, parseAmount) {
  const v = input.value.trim();
  if (!v) return null;
  return parseAmount(v);
}
