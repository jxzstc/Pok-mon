// Scope names prevent this game from deleting other GitHub Pages apps' caches.
const CACHE_PREFIX = `pokemon-trails:${self.registration.scope}:`;
const CACHE_VERSION = `${CACHE_PREFIX}v2.1.0`;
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
    './game-save.js',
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
            .then(cache => cache.addAll(CORE_ASSETS.map(url => new Request(url, { cache: 'reload' }))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(keys
                .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_VERSION)
                .map(key => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    const { request } = event;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;

    if (request.mode === 'navigate') {
        // Serve HTML and scripts from one installed release, even during an update.
        event.respondWith(
            caches.open(CACHE_VERSION).then(async cache => (await cache.match('./index.html')) || fetch(request))
        );
        return;
    }

    event.respondWith(
        caches.open(CACHE_VERSION).then(async cache => {
            const cached = await cache.match(request);
            if (cached) return cached;
            return fetch(request).then(response => {
                if (!response || response.status !== 200 || response.type === 'opaque') return response;
                const copy = response.clone();
                event.waitUntil(cache.put(request, copy));
                return response;
            });
        })
    );
});
