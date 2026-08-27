const CACHE_VERSION = 'pokemon-trails-v2.0.1';
const POKEMON_ASSETS = [
    1, 4, 7, 10, 13, 16, 19, 25, 29, 32, 35, 41, 43, 46, 48, 54,
    60, 63, 66, 74, 79, 92, 123, 129, 131, 133, 147, 152, 155, 158, 175
].map(id => `./assets/pokemon/${id}.png`);
const CORE_ASSETS = [
    './',
    './index.html',
    './styles.css',
    './vendor/three.min.js',
    './vendor/vue.global.prod.js',
    './game-data.js',
    './game-3d.js',
    './app.js',
    './manifest.webmanifest',
    './assets/app-icon.svg',
    './xiaoli.jpg',
    ...POKEMON_ASSETS
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_VERSION)
            .then(cache => cache.addAll(CORE_ASSETS))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys
                .filter(key => key !== CACHE_VERSION)
                .map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;

    if (request.mode === 'navigate') {
        event.respondWith(
            fetch(request)
                .then(response => {
                    const copy = response.clone();
                    caches.open(CACHE_VERSION).then(cache => cache.put('./index.html', copy));
                    return response;
                })
                .catch(() => caches.match('./index.html'))
        );
        return;
    }

    event.respondWith(
        caches.match(request).then(cached => {
            if (cached) return cached;
            return fetch(request).then(response => {
                if (!response || (response.status !== 200 && response.type !== 'opaque')) return response;
                const copy = response.clone();
                caches.open(CACHE_VERSION).then(cache => cache.put(request, copy));
                return response;
            });
        })
    );
});
