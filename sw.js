/* Service worker de Balance (PWA)
   - Con internet: siempre pide la versión más nueva a GitHub Pages y la guarda.
   - Sin internet: usa la copia guardada.
   Así cada cambio que subes a GitHub llega solo al celular, sin reinstalar. */
const CACHE = 'balance-v2.1';
const APP_FILES = [
    './', './index.html', './css/style.css', './js/app.js', './manifest.json',
    './assets/logo.png', './assets/icon-192.png', './assets/icon-512.png',
    './assets/home.png', './assets/cycle.png', './assets/tasks.png', './assets/B-IA.png',
    './assets/angry.png', './assets/sad.png', './assets/serious.png', './assets/happy.png',
    './assets/low_battery.png', './assets/medium_battery.png', './assets/full_battery.png'
];

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_FILES)));
    self.skipWaiting();
});

self.addEventListener('activate', event => {
    // Borra copias de versiones anteriores del service worker
    event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
    self.clients.claim();
});

self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.method !== 'GET' || url.origin !== location.origin) return; // fuentes de Google, etc.: normal
    event.respondWith(
        fetch(event.request)
            .then(response => {
                const copy = response.clone();
                caches.open(CACHE).then(cache => cache.put(event.request, copy));
                return response;
            })
            .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
});
