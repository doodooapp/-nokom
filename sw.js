// Service worker: gjer at appen fungerer utan nett. Auk VERSION ved kvar endring av filene.
const VERSION = '1.1.0';
const CACHE = `pengekontroll-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/icon.svg',
  './js/core/budget.js',
  './js/core/categories.js',
  './js/core/csv.js',
  './js/core/dates.js',
  './js/core/debt.js',
  './js/core/frames.js',
  './js/core/goals.js',
  './js/core/importer.js',
  './js/core/money.js',
  './js/core/period.js',
  './js/core/recurring.js',
  './js/core/state.js',
  './js/core/stats.js',
  './js/core/subscriptions.js',
  './js/core/text.js',
  './js/core/trends.js',
  './js/main.js',
  './js/ui/budget.js',
  './js/ui/debts.js',
  './js/ui/dom.js',
  './js/ui/fixed.js',
  './js/ui/goals.js',
  './js/ui/import.js',
  './js/ui/overview.js',
  './js/ui/plan.js',
  './js/ui/settings.js',
  './js/ui/shared.js',
  './js/ui/subscriptions.js',
  './js/ui/transactions.js',
  './js/ui/trends.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('pengekontroll-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    event.respondWith(caches.match('./index.html').then((cached) => cached || fetch(req)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((cached) => cached || fetch(req)));
});
