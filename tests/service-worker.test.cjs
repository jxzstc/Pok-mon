const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function worker() {
    const scope = 'https://example.test/Pok-mon/';
    const handlers = new Map();
    const stores = new Map();
    const deleted = [];
    const networkCalls = [];
    const precached = [];
    let skipped = 0;
    let claimed = 0;
    let network = async () => { throw new Error('offline'); };
    const resolve = request => new URL(typeof request === 'string' ? request : request.url, scope).href;
    const caches = {
        async open(name) {
            if (!stores.has(name)) stores.set(name, new Map());
            const entries = stores.get(name);
            return {
                async addAll(requests) {
                    precached.push(...requests);
                    for (const request of requests) entries.set(resolve(request), { status: 200, body: request.url });
                },
                async match(request) { return entries.get(resolve(request)); },
                async put(request, response) { entries.set(resolve(request), response); }
            };
        },
        async keys() { return [...stores.keys()]; },
        async delete(name) { deleted.push(name); return stores.delete(name); }
    };
    const self = {
        registration: { scope }, location: { origin: new URL(scope).origin },
        addEventListener: (event, callback) => handlers.set(event, callback),
        async skipWaiting() { skipped += 1; },
        clients: { async claim() { claimed += 1; } }
    };
    const context = vm.createContext({
        self, caches, URL,
        Request: class Request {
            constructor(url, options = {}) { this.url = resolve(url); this.cache = options.cache; }
        },
        fetch: request => { networkCalls.push(request); return network(request); }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../service-worker.js'), 'utf8'), context);
    const version = vm.runInContext('CACHE_VERSION', context);
    const prefix = vm.runInContext('CACHE_PREFIX', context);
    async function dispatch(type, request) {
        const lifetimes = [];
        let response;
        handlers.get(type)({
            request,
            waitUntil: promise => lifetimes.push(promise),
            respondWith: promise => { response = promise; }
        });
        const result = await response;
        await Promise.all(lifetimes);
        return result;
    }
    return {
        scope, stores, caches, deleted, networkCalls, precached, version, prefix, dispatch,
        setNetwork: callback => { network = callback; },
        get skipped() { return skipped; }, get claimed() { return claimed; }
    };
}

test('installation precaches every existing core asset and bypasses stale HTTP cache', async () => {
    const sw = worker();
    await sw.dispatch('install');
    assert.ok(sw.precached.length > 30);
    const names = sw.precached.map(request => new URL(request.url).pathname.replace('/Pok-mon/', ''));
    for (const request of sw.precached) {
        assert.equal(request.cache, 'reload');
        const relative = new URL(request.url).pathname.replace('/Pok-mon/', '');
        const target = path.join(__dirname, '..', relative || 'index.html');
        assert.ok(fs.statSync(target).isFile(), `${relative} must exist before install can succeed`);
    }
    for (const required of ['index.html', 'app.js', 'game-save.js', 'game-data.js', 'game-3d.js', 'styles.css', 'vendor/vue.global.prod.js', 'vendor/three.min.js']) {
        assert.ok(names.includes(required), `${required} must be available offline`);
    }
    assert.equal(sw.skipped, 1);
});

test('activation deletes only obsolete versions in this exact application scope', async () => {
    const sw = worker();
    const stale = `${sw.prefix}v1`;
    const anotherScope = 'pokemon-trails:https://example.test/another-game/:v1';
    const unrelated = 'notes-app-assets-v1';
    for (const name of [sw.version, stale, anotherScope, unrelated]) await sw.caches.open(name);
    await sw.dispatch('activate');
    assert.deepEqual(sw.deleted, [stale]);
    assert.ok(sw.stores.has(sw.version));
    assert.ok(sw.stores.has(anotherScope));
    assert.ok(sw.stores.has(unrelated));
    assert.equal(sw.claimed, 1);
});

test('offline navigation serves this installed release even when another cache has older HTML', async () => {
    const sw = worker();
    const currentHtml = { body: 'current release' };
    await (await sw.caches.open('unrelated-old-cache')).put('./index.html', { body: 'wrong release' });
    await (await sw.caches.open(sw.version)).put('./index.html', currentHtml);
    const response = await sw.dispatch('fetch', { url: `${sw.scope}?launch=pwa`, method: 'GET', mode: 'navigate' });
    assert.equal(response, currentHtml);
    assert.equal(sw.networkCalls.length, 0);
});

test('cached scripts come from the same release and outside scopes are not intercepted', async () => {
    const sw = worker();
    const currentScript = { body: 'current JS' };
    await (await sw.caches.open(sw.version)).put('./app.js', currentScript);
    const response = await sw.dispatch('fetch', { url: `${sw.scope}app.js`, method: 'GET', mode: 'cors' });
    assert.equal(response, currentScript);
    for (const request of [
        { url: 'https://example.test/another-game/app.js', method: 'GET', mode: 'cors' },
        { url: 'https://cdn.example.test/app.js', method: 'GET', mode: 'cors' },
        { url: `${sw.scope}save`, method: 'POST', mode: 'cors' }
    ]) assert.equal(await sw.dispatch('fetch', request), undefined);
    assert.equal(sw.networkCalls.length, 0);
});

test('uncached successful assets are retained, error responses cannot poison the cache', async () => {
    const sw = worker();
    const good = { status: 200, type: 'basic', body: 'new asset', clone() { return { ...this }; } };
    sw.setNetwork(async () => good);
    const request = { url: `${sw.scope}extra.png`, method: 'GET', mode: 'cors' };
    assert.equal(await sw.dispatch('fetch', request), good);
    assert.equal((await (await sw.caches.open(sw.version)).match(request)).body, 'new asset');
    const missing = { status: 404, type: 'basic' };
    sw.setNetwork(async () => missing);
    const absent = { ...request, url: `${sw.scope}missing.png` };
    assert.equal(await sw.dispatch('fetch', absent), missing);
    assert.equal(await (await sw.caches.open(sw.version)).match(absent), undefined);
});
