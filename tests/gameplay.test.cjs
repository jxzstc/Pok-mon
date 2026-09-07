const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the actual setup functions without a GPU or browser. Computed refs
// are evaluated on access; presentation hooks are intentionally left unmounted.
function game() {
    const entries = new Map();
    const storage = {
        getItem: key => entries.get(key) ?? null,
        setItem: (key, value) => entries.set(key, value),
        removeItem: key => entries.delete(key)
    };
    const math = Object.create(Math);
    math.random = () => 0.5;
    let timer = 0;
    const document = { activeElement: null, exitPointerLock() {}, querySelector() { return null; }, documentElement: { classList: { toggle() {} } } };
    const window = {
        matchMedia: () => ({ matches: false }),
        setTimeout(callback) {
            // Autosave is debounced in real time; battle animation awaits can
            // settle immediately without introducing slow tests.
            if (callback.name !== 'saveGame') queueMicrotask(callback);
            return ++timer;
        },
        clearTimeout() {},
        clearInterval() {}
    };
    const context = vm.createContext({
        window, document, localStorage: storage, navigator: { onLine: true }, Math: math,
        console: { warn() {} }, cancelAnimationFrame() {},
        Vue: {
            ref: value => ({ value }),
            computed: getter => ({ get value() { return getter(); } }),
            watch() {}, onMounted() {}, onBeforeUnmount() {}, nextTick: () => Promise.resolve(),
            createApp: config => ({ mount: () => config.setup() })
        }
    });
    for (const filename of ['game-data.js', 'game-save.js', 'app.js']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '..', filename), 'utf8'), context, { filename });
    }
    const app = window.__POKEMON_GAME__;
    const pokemon = (id, level = 5) => vm.runInContext(`makePokemon(${id}, ${level})`, context);
    const lead = pokemon(1);
    const reserve = pokemon(7);
    const wild = pokemon(19);
    app.party.value = [lead, reserve];
    app.screen.value = 'world';
    app.battle.value = {
        wild, playerUid: lead.uid, phase: 'choice', logs: [],
        playerEffect: '', wildEffect: '', captureState: '', rewardCoins: 0
    };
    return { app, lead, reserve, wild, math, storage, save: window.PokemonSave, pokemon };
}

test('a fainted partner is replaced without executing its already selected move', async () => {
    const { app, lead, reserve, wild } = game();
    lead.currentHp = 1;
    lead.speed = 1;
    wild.speed = 999;
    wild.attack = 999;
    wild.moves = ['tackle'];
    const wildHp = wild.currentHp;
    await app.useMove('vineWhip');
    assert.equal(lead.currentHp, 0);
    assert.equal(app.battle.value.playerUid, reserve.uid);
    assert.equal(reserve.currentHp, reserve.maxHp);
    assert.equal(wild.currentHp, wildHp, 'replacement must not inherit the old attack');
    assert.equal(app.battle.value.phase, 'choice');
});

test('voluntary switching spends one turn and repeated clicks cannot add attacks', async () => {
    const { app, lead, reserve, wild } = game();
    wild.moves = ['tackle'];
    const oldLeadHp = lead.currentHp;
    const wildHp = wild.currentHp;
    const first = app.switchBattlePokemon(reserve.uid);
    await app.switchBattlePokemon(lead.uid);
    await first;
    assert.equal(app.battle.value.playerUid, reserve.uid);
    assert.equal(lead.currentHp, oldLeadHp);
    assert.ok(reserve.currentHp < reserve.maxHp);
    assert.equal(wild.currentHp, wildHp);
    assert.equal(app.battle.value.logs.filter(message => message.includes('使用了')).length, 1);
    assert.equal(app.battle.value.phase, 'choice');
});

test('capture uses the displayed probability at both sides of its success boundary', async () => {
    for (const success of [true, false]) {
        const { app, wild, math } = game();
        wild.currentHp = Math.floor(wild.maxHp / 2);
        wild.moves = ['tackle'];
        const displayedChance = app.captureChance.value;
        math.random = () => displayedChance + (success ? -0.000001 : 0);
        const balls = app.inventory.value.balls;
        await app.throwBall();
        assert.equal(app.inventory.value.balls, balls - 1);
        assert.equal(app.battle.value.phase, success ? 'caught' : 'choice');
        assert.equal(app.party.value.length, success ? 3 : 2);
    }
});

test('collection rewards are granted once and their claimed state is persisted', () => {
    const { app, storage, save } = game();
    app.battle.value = null;
    app.caughtIds.value = new Set([1, 4, 7, 10, 13]);
    const coins = app.coins.value;
    const balls = app.inventory.value.balls;
    app.claimQuestReward();
    app.claimQuestReward();
    assert.equal(app.coins.value, coins + 100);
    assert.equal(app.inventory.value.balls, balls + 5);
    assert.deepEqual(Array.from(app.claimedRewards.value), ['collection-5']);
    assert.deepEqual(Array.from(save.load(storage).data.claimedRewards), ['collection-5']);
    assert.equal(app.currentQuest.value.id, 'collection-10');
});

test('quest rewards cannot be claimed during battle or before the collection threshold', () => {
    const { app } = game();
    app.caughtIds.value = new Set([1, 4, 7, 10, 13]);
    app.claimQuestReward();
    assert.equal(app.claimedRewards.value.length, 0);
    app.battle.value = null;
    app.caughtIds.value = new Set([1]);
    app.claimQuestReward();
    assert.equal(app.claimedRewards.value.length, 0);
    assert.equal(app.coins.value, 160);
});

test('an import that cannot be written preserves the current adventure and preview', () => {
    const { app, storage, save, pokemon } = game();
    app.battle.value = null;
    const originalParty = app.party.value;
    app.pendingImport.value = save.normalize({ version: 4, party: [pokemon(25)], coins: 999 });
    storage.setItem = () => { throw new Error('quota exceeded'); };
    app.confirmImport();
    assert.equal(app.party.value, originalParty);
    assert.equal(app.coins.value, 160);
    assert.equal(app.pendingImport.value.party[0].speciesId, 25);
    assert.match(app.toast.value, /未被替换/);
});

test('busy battle state rejects menus, extra moves, captures and switching', async () => {
    const { app, reserve } = game();
    app.battle.value.phase = 'busy';
    const balls = app.inventory.value.balls;
    const uid = app.battle.value.playerUid;
    app.openMenu('bag');
    await app.useMove('tackle');
    await app.throwBall();
    await app.switchBattlePokemon(reserve.uid);
    assert.equal(app.activeMenu.value, null);
    assert.equal(app.inventory.value.balls, balls);
    assert.equal(app.battle.value.playerUid, uid);
    assert.equal(app.battle.value.logs.length, 0);
});
