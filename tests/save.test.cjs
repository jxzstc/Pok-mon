const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Save = require('../game-save.js');

const context = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../game-data.js'), 'utf8'), context);
const data = JSON.parse(JSON.stringify(context.window.POKEMON_GAME_DATA));
const fresh = () => ({
    version: 4,
    savedAt: 1700000000000,
    player: { zone: 'world', x: 30, y: 24, direction: 'down', steps: 17 },
    party: [{ uid: 'partner-1', speciesId: 1, level: 5, exp: 32, currentHp: 38, moves: ['tackle', 'vineWhip'] }],
    box: [],
    inventory: { balls: 8, potions: 3 },
    coins: 160,
    seenIds: [1, 25],
    caughtIds: [1],
    defeated: 2,
    gameLog: ['开始冒险。']
});
const memoryStorage = () => {
    const entries = new Map();
    return { entries, getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) };
};

test('existing saves keep progress and derive combat stats from species and level', () => {
    const raw = fresh();
    const saved = Save.normalize(raw, data);
    assert.equal(saved.party[0].maxHp, 60);
    assert.equal(saved.party[0].attack, 33);
    assert.equal(saved.party[0].currentHp, 38);
    assert.equal(saved.party[0].exp, 32);
    assert.deepEqual(saved.player, raw.player);
    assert.deepEqual(saved.claimedRewards, []);
    assert.deepEqual(Save.normalize(saved, data), saved);
    assert.deepEqual(raw, fresh(), 'normalizing must not mutate a live game payload');
});

test('corrupt numeric fields, foreign moves and prototype keys cannot enter the game', () => {
    const raw = fresh();
    Object.assign(raw.party[0], { level: Infinity, currentHp: 100000, maxHp: 999999, attack: Infinity, defense: -99, speed: 'NaN', exp: Infinity, moves: ['__proto__', 'thunderShock', 'bogus'] });
    raw.inventory = { balls: 'Infinity', potions: -8.5 };
    raw.coins = Infinity;
    raw.defeated = {};
    raw.player = { zone: '__proto__', x: 999, y: 'NaN', direction: '__proto__', steps: '1e999' };
    raw.seenIds = [null, '__proto__', 'constructor', 25, '25', -10];
    raw.gameLog = [{ html: '<script>' }, 9, 'ok'];
    const saved = Save.normalize(raw, data);
    assert.equal(saved.party[0].level, 5);
    assert.equal(saved.party[0].maxHp, 60);
    assert.equal(saved.party[0].currentHp, 60);
    assert.equal(saved.party[0].attack, 33);
    assert.deepEqual(saved.party[0].moves, ['tackle', 'vineWhip']);
    assert.deepEqual(saved.inventory, { balls: 0, potions: 0 });
    assert.equal(saved.coins, 0);
    assert.equal(saved.defeated, 0);
    assert.equal(saved.player.zone, 'world');
    assert.equal(saved.player.direction, 'down');
    assert.equal(saved.player.steps, 0);
    assert.deepEqual(saved.seenIds, [25, 1]);
    assert.deepEqual(saved.gameLog, ['ok']);
    assert.ok(!/[NTWR]/.test(data.maps.world.tiles[saved.player.y][saved.player.x]));
});

test('water, tree and out of range positions recover to an integer walkable tile', () => {
    for (const [x, y] of [[0, 0], [43, 10], [-100, 200], [10.6, 2.2]]) {
        const raw = fresh();
        raw.player.x = x;
        raw.player.y = y;
        const saved = Save.normalize(raw, data);
        assert.ok(Number.isInteger(saved.player.x));
        assert.ok(Number.isInteger(saved.player.y));
        assert.ok(!['T', 'W', 'R'].includes(data.maps.world.tiles[saved.player.y][saved.player.x]));
    }
});

test('party overflow is preserved in the box, duplicate IDs are repaired, and owned species enter the dex', () => {
    const raw = fresh();
    raw.party = Array.from({ length: 8 }, () => ({ ...raw.party[0] }));
    raw.party.splice(1, 0, null, { speciesId: '__proto__' });
    raw.box = [{ ...raw.party[0], speciesId: 25 }];
    raw.caughtIds = [];
    raw.seenIds = [];
    const saved = Save.normalize(raw, data);
    assert.equal(saved.party.length, 6);
    assert.equal(saved.box.length, 3);
    assert.equal(new Set([...saved.party, ...saved.box].map(entry => entry.uid)).size, 9);
    assert.deepEqual(saved.caughtIds, [1, 25]);
    assert.deepEqual(saved.seenIds, [1, 25]);
    assert.deepEqual(Save.normalize(saved, data), saved);
});

test('a valid box companion rescues a broken party; an entirely empty save is rejected', () => {
    const raw = fresh();
    raw.box = raw.party;
    raw.party = [{ speciesId: 123456 }];
    assert.equal(Save.normalize(raw, data).party[0].speciesId, 1);
    raw.box = [];
    assert.throws(() => Save.normalize(raw, data), /没有可用/);
});

test('invalid species IDs are rejected instead of being rounded or clamped into a starter', () => {
    for (const speciesId of [-20, 0, 1.9, true, null, '__proto__', 'Infinity']) {
        const raw = fresh();
        raw.party[0].speciesId = speciesId;
        assert.throws(() => Save.normalize(raw, data), /没有可用/);
    }
    const raw = fresh();
    raw.party[0].speciesId = '25';
    assert.equal(Save.normalize(raw, data).party[0].speciesId, 25);
});

test('known old versions migrate, unknown future versions and invalid files are rejected', () => {
    const raw = fresh();
    raw.version = 1;
    raw.player.zone = 'town';
    assert.equal(Save.normalize(raw, data).version, 4);
    assert.equal(Save.normalize(raw, data).player.zone, 'world');
    assert.deepEqual(Save.parse('\uFEFF' + JSON.stringify(fresh()), data), Save.normalize(fresh(), data));
    assert.throws(() => Save.normalize({ ...raw, version: 5 }, data), /版本/);
    assert.throws(() => Save.parse('{broken', data), /JSON/);
    assert.throws(() => Save.parse('x'.repeat(Save.MAX_FILE_LENGTH + 1), data), /过大/);
});

test('claimed rewards are unique, known and supported by collection progress', () => {
    const raw = fresh();
    raw.caughtIds = [1, 4, 7, 10, 13];
    raw.claimedRewards = ['collection-5', 'collection-5', 'collection-10', 'collection-20', 'bogus'];
    assert.deepEqual(Save.normalize(raw, data).claimedRewards, ['collection-5']);
});

test('a broken primary save recovers the last valid generation without destroying it', () => {
    const storage = memoryStorage();
    const first = Save.save(storage, fresh(), data);
    Save.save(storage, { ...fresh(), coins: 250 }, data);
    storage.setItem(Save.KEY, '{broken');
    const loaded = Save.load(storage, data);
    assert.equal(loaded.recovered, true);
    assert.ok(loaded.error);
    assert.deepEqual(loaded.data, first);
    Save.save(storage, { ...fresh(), coins: 300 }, data);
    assert.deepEqual(Save.parse(storage.getItem(Save.BACKUP_KEY), data), first);
    assert.equal(Save.load(storage, data).data.coins, 300);
});

test('backup write failures do not prevent primary saves; primary failures preserve previous data', () => {
    const storage = memoryStorage();
    Save.save(storage, fresh(), data);
    const write = storage.setItem;
    storage.setItem = (key, value) => {
        if (key === Save.BACKUP_KEY) throw new Error('backup quota');
        write(key, value);
    };
    Save.save(storage, { ...fresh(), coins: 200 }, data);
    assert.equal(Save.load(storage, data).data.coins, 200);
    storage.setItem = (key, value) => {
        if (key === Save.KEY) throw new Error('primary quota');
        write(key, value);
    };
    assert.throws(() => Save.save(storage, { ...fresh(), coins: 300 }, data), /primary quota/);
    assert.equal(Save.load(storage, data).data.coins, 200);
    assert.equal(Save.parse(storage.getItem(Save.BACKUP_KEY), data).coins, 200);
});

test('missing primary recovers a backup, inaccessible storage reports an error, clear removes both generations', () => {
    const storage = memoryStorage();
    assert.deepEqual(Save.load(storage, data), { data: null, recovered: false, error: null });
    storage.setItem(Save.BACKUP_KEY, JSON.stringify(fresh()));
    assert.equal(Save.load(storage, data).recovered, true);
    Save.clear(storage);
    assert.equal(storage.entries.size, 0);
    const failure = new Error('storage blocked');
    assert.equal(Save.load({ getItem() { throw failure; } }, data).error, failure);
});
