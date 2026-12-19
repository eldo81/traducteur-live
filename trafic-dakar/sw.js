// Service worker minimal : réseau d'abord (les données trafic doivent être fraîches), cache en secours pour l'interface.
const C = 'trafic-dakar-v1';
const FICHIERS = ['./', './index.html', './app.js', './core.js', './config.js', './icon.svg', './manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { const copie = r.clone(); caches.open(C).then((c) => c.put(e.request, copie)); return r; })
    .catch(() => caches.match(e.request)));
});
