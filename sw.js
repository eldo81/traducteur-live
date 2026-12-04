/* Service worker — met en cache l'interface (fonctionne hors ligne pour l'ouverture).
 * Les appels à api.openai.com ne sont JAMAIS mis en cache.
 * Incrémenter VERSION à chaque déploiement pour forcer la mise à jour. */
const VERSION = 'tl-v1.9.1';
const SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './headset.js',
  './buttons.js',
  './casque.html',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Uniquement les GET de notre propre origine ; tout le reste passe en direct
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Réseau d'abord (contourne le cache HTTP de GitHub Pages, max-age 600 s),
  // avec 4 s de délai max ; cache en secours hors ligne ou réseau trop faible.
  const fromCache = () => caches.match(e.request, { ignoreSearch: true })
    .then((r) => r || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error()));
  const net = fetch(e.request, { cache: 'no-cache' }).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  });
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000));
  e.respondWith(
    Promise.race([net, timeout]).catch(() => fromCache().then((r) => (r && r.type !== 'error' ? r : net)))
  );
});
