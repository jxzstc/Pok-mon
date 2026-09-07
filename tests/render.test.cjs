const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const THREE = require('../vendor/three.min.js');

// Uses the shipped Three.js geometry, materials and scene graph. WebGLRenderer,
// image loading, DOM observers and RAF are controlled doubles: no GPU, shader
// compilation or visual correctness is tested here. Browser smoke tests cover
// actual rendering; these tests cover lifecycle and resource ownership.
function harness() {
    let now = 0;
    let nextFrame = 1;
    const frames = new Map();
    const events = new Map();
    const loads = [];
    class Renderer {
        constructor({ canvas }) {
            this.canvas = canvas;
            this.shadowMap = { enabled: false };
            this.ratio = 1;
            this.draws = 0;
        }
        setPixelRatio(ratio) { this.ratio = ratio; }
        getPixelRatio() { return this.ratio; }
        setSize(width, height) {
            this.canvas.width = Math.floor(width * this.ratio);
            this.canvas.height = Math.floor(height * this.ratio);
        }
        render() { this.draws += 1; }
        dispose() { this.disposed = true; }
    }
    class TextureLoader {
        setCrossOrigin() {}
        load(url, callback) { loads.push({ url, callback }); }
    }
    class Observer {
        constructor(callback) { this.callback = callback; }
        observe() {}
        disconnect() { this.disconnected = true; }
    }
    const canvas = () => ({
        clientWidth: 960, clientHeight: 600, width: 0, height: 0,
        classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {}, removeEventListener() {},
        getContext: () => ({ fillRect() {}, strokeText() {}, fillText() {} })
    });
    const document = {
        hidden: false,
        addEventListener(type, listener) {
            if (!events.has(type)) events.set(type, new Set());
            events.get(type).add(listener);
        },
        removeEventListener(type, listener) { events.get(type)?.delete(listener); },
        createElement: canvas
    };
    const window = {
        THREE: { ...THREE, WebGLRenderer: Renderer, TextureLoader },
        devicePixelRatio: 2,
        matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
        IntersectionObserver: Observer
    };
    const context = vm.createContext({
        window, document, console,
        navigator: { hardwareConcurrency: 8, deviceMemory: 8 },
        ResizeObserver: Observer, IntersectionObserver: Observer,
        performance: { now: () => now },
        requestAnimationFrame(callback) {
            const id = nextFrame++;
            frames.set(id, callback);
            return id;
        },
        cancelAnimationFrame: id => frames.delete(id)
    });
    for (const file of ['game-3d.js', 'game-data.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
    }
    return {
        window, document, frames, events, loads, canvas,
        map: Object.values(window.POKEMON_GAME_DATA.maps)[0],
        tick(milliseconds = 17) {
            now += milliseconds;
            const pending = [...frames.values()];
            frames.clear();
            pending.forEach(callback => callback(now));
        },
        hide(hidden) {
            document.hidden = hidden;
            events.get('visibilitychange')?.forEach(listener => listener());
        },
        takeLoad(url) {
            const index = loads.findIndex(load => load.url === url);
            assert.notEqual(index, -1, `pending image request: ${url}`);
            return loads.splice(index, 1)[0];
        },
        resolve(request) {
            const texture = new THREE.Texture({ width: 128, height: 128 });
            let disposals = 0;
            texture.addEventListener('dispose', () => { disposals += 1; });
            request.callback(texture);
            return { texture, disposals: () => disposals };
        }
    };
}

test('reloading the real map keeps vegetation stable and disposes shared resources once', t => {
    const h = harness();
    const world = new h.window.PokemonWorld3D(h.canvas());
    t.after(() => world.destroy());
    const player = { x: 5, y: 5, direction: 'down' };
    const counts = () => [world.treeInstanceData.length, world.grassInstanceData.length, world.flowerInstanceData.length];
    world.loadMap(h.map, player);
    const original = counts();
    assert(original.every(count => count > 0));
    const pathTiles = h.map.tiles.reduce((total, row) => total + [...row].filter(code => '.SHP'.includes(code)).length, 0);
    const pathMeshes = world.root.children.filter(mesh => mesh.isInstancedMesh && mesh.material.map === world.pathTexture);
    assert.equal(pathMeshes.length, 1);
    assert.equal(pathMeshes[0].count, pathTiles);
    let textureDisposals = 0;
    let instanceDisposals = 0;
    world.pathTexture.addEventListener('dispose', () => { textureDisposals += 1; });
    pathMeshes[0].addEventListener('dispose', () => { instanceDisposals += 1; });
    world.movePlayer({ ...player, x: 6 });
    world.loadMap(h.map, player);
    assert.deepEqual(counts(), original);
    assert.equal(world.playerMovement, null);
    assert.equal(textureDisposals, 1);
    assert.equal(instanceDisposals, 1);
    for (const mode of ['first', 'third', 'overview']) {
        world.cameraMode = mode;
        h.tick();
        assert(world.camera.position.toArray().every(Number.isFinite));
    }
});

test('quality changes preserve pause state and restore shadow material updates', t => {
    const h = harness();
    const world = new h.window.PokemonWorld3D(h.canvas());
    t.after(() => world.destroy());
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
    world.root.add(mesh);
    h.tick();
    const draws = world.renderer.draws;
    world.setActive(false);
    assert.equal(world.frame, null);
    const materialVersion = mesh.material.version;
    world.setQuality('low');
    assert.equal(world.renderer.getPixelRatio(), 1);
    assert.equal(world.renderer.shadowMap.enabled, false);
    world.setQuality('high');
    assert.equal(world.renderer.shadowMap.enabled, true);
    assert(mesh.material.version >= materialVersion + 2, 'shadow toggles request material recompilation');
    assert.equal(world.frame, null, 'settings must not resume a paused world');
    h.tick();
    assert.equal(world.renderer.draws, draws);
    world.setActive(true);
    h.tick();
    assert(world.renderer.draws > draws);
    h.hide(true);
    assert.equal(world.frame, null);
    world.setQuality('low');
    world.setQuality('high');
    assert.equal(world.frame, null, 'quality changes must not render a hidden document');
    h.hide(false);
    h.tick();
    assert.notEqual(world.frame, null);
    world.intersectionObserver.callback([{ isIntersecting: false }]);
    assert.equal(world.frame, null);
    world.intersectionObserver.callback([{ isIntersecting: true }]);
    h.tick();
    assert.notEqual(world.frame, null);
    world.destroy();
    world.destroy();
    assert.equal(h.frames.size, 0);
    assert.equal(h.events.get('visibilitychange').size, 0);
    assert.equal(world.intersectionObserver.disconnected, true);
});

test('unchanged wild sprites are reused and removed sprites reject late textures', t => {
    const h = harness();
    const world = new h.window.PokemonWorld3D(h.canvas());
    t.after(() => world.destroy());
    world.map = h.map;
    const spawn = { id: 'wild-1', speciesId: 1, x: 5, y: 5, active: true };
    world.setWildSpawns([spawn], () => 'wild-image');
    const group = world.wildObjects.get(spawn.id);
    const request = h.takeLoad('wild-image');
    world.setWildSpawns([spawn], () => 'wild-image');
    assert.equal(world.wildObjects.get(spawn.id), group);
    assert.equal(h.loads.length, 0);
    world.removeWildSpawn(spawn.id);
    const resolved = h.resolve(request);
    assert.equal(resolved.disposals(), 1);
    assert.equal(group.children.length, 1, 'late texture must not append a sprite');
});

test('battle image races preserve readiness and capture visibility', t => {
    const h = harness();
    let ready = 0;
    const battle = new h.window.PokemonBattle3D(h.canvas(), {
        playerImage: 'old-player', wildImage: 'wild', onReady() { ready += 1; }
    });
    t.after(() => battle.destroy());
    battle.setPlayerImage('new-player');
    assert.equal(h.resolve(h.takeLoad('old-player')).disposals(), 1);
    battle.setWildVisible(false);
    h.resolve(h.takeLoad('wild'));
    assert.equal(battle.wildSprite.visible, false);
    h.resolve(h.takeLoad('new-player'));
    assert.equal(ready, 1);
    const current = battle.playerSprite;
    battle.setPlayerImage('replacement');
    assert.equal(battle.playerSprite, current, 'retain current artwork until replacement is ready');
    h.resolve(h.takeLoad('replacement'));
    assert.notEqual(battle.playerSprite, current);
    assert.equal(current.userData.disposed, true);
    assert.equal(ready, 1);
    battle.setPlayerImage('late-after-destroy');
    battle.destroy();
    assert.equal(h.resolve(h.takeLoad('late-after-destroy')).disposals(), 1);
    assert.equal(h.frames.size, 0);
});

test('reduced motion keeps battle feedback without camera shake or moving damage labels', t => {
    const h = harness();
    const battle = new h.window.PokemonBattle3D(h.canvas(), { playerImage: 'player', wildImage: 'wild' });
    t.after(() => battle.destroy());
    h.resolve(h.takeLoad('player'));
    h.resolve(h.takeLoad('wild'));
    battle.setReducedMotion(true);
    battle.playAttack(true, 'fire');
    battle.showDamage(true, 42, 2);
    h.tick(150);
    assert.equal(battle.moveEffects[0].kind, 'impact');
    assert.deepEqual(battle.camera.position.toArray(), battle.baseCameraPosition.toArray());
    assert.equal(battle.damageLabels[0].sprite.position.y, battle.damageLabels[0].baseY);
    battle.setReducedMotion(false);
    battle.playAttack(true, 'electric');
    assert(battle.moveEffects.some(effect => effect.kind === 'projectile'));
    h.tick(1000);
    assert.equal(battle.damageLabels.length, 0);
});
