// Oppstart: lastar data, ruting mellom sider og lagring.
import { h, icon, toast, download } from './ui/dom.js';
import { defaultState, migrate } from './core/state.js';
import { todayISO } from './core/dates.js';
import { renderOverview } from './ui/overview.js';
import { renderTransactions } from './ui/transactions.js';
import { renderImport } from './ui/import.js';
import { renderPlan } from './ui/plan.js';
import { renderTrends } from './ui/trends.js';
import { renderSettings } from './ui/settings.js';

export const APP_VERSION = '1.1.0';
const STORAGE_KEY = 'pengekontroll.state';

const ROUTES = {
  oversikt: { title: 'Oversikt', render: renderOverview, icon: 'home', tab: 'Oversikt' },
  transaksjonar: { title: 'Transaksjonar', render: renderTransactions, icon: 'list', tab: 'Liste' },
  plan: { title: 'Plan', render: renderPlan, icon: 'target', tab: 'Plan' },
  importer: { title: 'Importer', render: renderImport, icon: 'upload', tab: 'Importer' },
  meir: { title: 'Innstillingar', render: renderSettings, icon: 'settings', tab: 'Meir' },
  utvikling: { title: 'Utvikling', render: renderTrends, hidden: true },
};
// Gamle adresser
const ALIASES = { faste: ['plan', 'vis=faste'] };

let state = null;

function loadState() {
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch (err) {
    throw new Error(`Nettlesaren tillèt ikkje lagring (${err.message}). Prøv utan privat modus.`);
  }
  if (raw === null) return { state: defaultState(), raw: null };
  let parsed;
  try { parsed = JSON.parse(raw); } catch { const e = new Error('Lagra data er skadde (ikkje gyldig JSON).'); e.raw = raw; throw e; }
  try { return { state: migrate(parsed), raw }; } catch (err) { err.raw = raw; throw err; }
}

/** Lagrar heile tilstanden. Returnerer false (og viser feil) viss lagring feilar. */
function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch (err) {
    toast(`Klarte ikkje å lagre: ${err.message}. Last ned ein backup no.`, { type: 'error' });
    return false;
  }
}

function parseRoute() {
  const hash = location.hash.replace(/^#\/?/, '');
  let [path, query = ''] = hash.split('?');
  if (ALIASES[path]) [path, query] = [ALIASES[path][0], [ALIASES[path][1], query].filter(Boolean).join('&')];
  const name = ROUTES[path] ? path : 'oversikt';
  return { name, params: new URLSearchParams(query) };
}

export function navigate(name, params = {}) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  const next = `#/${name}${q ? `?${q}` : ''}`;
  if (location.hash === next) render(); else location.hash = next;
}

/** Oppdaterer adressa utan å teikne sida på nytt (t.d. medan brukaren skriv i søkefeltet). */
export function replaceParams(name, params) {
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  history.replaceState(null, '', `#/${name}${q ? `?${q}` : ''}`);
}

function ctx() {
  const route = parseRoute();
  return {
    state,
    params: route.params,
    today: todayISO(),
    navigate,
    replaceParams,
    /** Endrar tilstanden, lagrar og teiknar sida på nytt. */
    update(fn, { rerender = true } = {}) {
      const result = fn(state);
      saveState();
      if (rerender) render();
      return result;
    },
    replaceState(next) {
      state = next;
      saveState();
      render();
    },
  };
}

function render() {
  const route = parseRoute();
  const def = ROUTES[route.name];
  document.getElementById('title').textContent = def.title;
  document.title = `${def.title} · Pengekontroll`;
  const activeTab = def.hidden ? 'oversikt' : route.name;
  for (const a of document.querySelectorAll('.tabbar a')) {
    if (a.dataset.route === activeTab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const view = document.getElementById('view');
  document.querySelectorAll('.fab').forEach((el) => el.remove());
  let node;
  try {
    node = def.render(ctx());
  } catch (err) {
    console.error(err);
    node = h('div', { class: 'card' }, h('h2', {}, 'Noko gjekk gale'), h('p', {}, String(err?.message || err)));
  }
  view.replaceChildren(node);
}

function buildTabbar() {
  const nav = document.querySelector('.tabbar-inner');
  nav.replaceChildren(...Object.entries(ROUTES).filter(([, def]) => !def.hidden).map(([name, def]) => h('a', { href: `#/${name}`, 'data-route': name },
    icon(def.icon), h('span', {}, def.tab))));
}

function renderFatal(err) {
  const view = document.getElementById('view');
  document.getElementById('title').textContent = 'Pengekontroll';
  view.replaceChildren(h('div', { class: 'card stack' },
    h('h2', {}, 'Klarte ikkje å opne dataa dine'),
    h('p', {}, String(err.message || err)),
    h('p', { class: 'muted small' }, 'Ingenting er sletta. Last ned rådataa som ein sikkerheitskopi før du gjer noko anna.'),
    err.raw ? h('button', { class: 'btn btn-block', type: 'button', onClick: () => download('pengekontroll-raadata.json', err.raw) }, 'Last ned rådata') : null,
    h('button', {
      class: 'btn btn-danger btn-block',
      type: 'button',
      onClick: () => {
        if (!confirm('Dette slettar alle lagra data i appen. Har du lasta ned rådataa?')) return;
        localStorage.removeItem(STORAGE_KEY);
        location.reload();
      },
    }, 'Start på nytt (slettar data)')));
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
  const hadController = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker feila:', err));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('Ny versjon av appen er klar.', { action: { label: 'Last inn på nytt', run: () => location.reload() }, duration: 15000 });
  });
}

function start() {
  buildTabbar();
  try {
    state = loadState().state;
  } catch (err) {
    console.error(err);
    renderFatal(err);
    return;
  }
  window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
  render();
  registerServiceWorker();
}

start();
