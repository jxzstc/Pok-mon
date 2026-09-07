(function (root) {
    'use strict';

    const KEY = 'pokemon-trails-save-v1';
    const BACKUP_KEY = `${KEY}-backup`;
    const VERSION = 4;
    const MAX_FILE_LENGTH = 5 * 1024 * 1024;
    const MAX_BOX_SIZE = 2000;
    const blockedTiles = new Set(['T', 'W', 'R']);
    const directions = new Set(['up', 'down', 'left', 'right']);
    const owns = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
    const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

    function integer(value, fallback, min, max) {
        if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
        const numeric = Number(value);
        return Number.isFinite(numeric) ? Math.min(max, Math.max(min, Math.floor(numeric))) : fallback;
    }

    function normalize(raw, data = root.POKEMON_GAME_DATA) {
        if (!data?.species || !data?.moves || !data?.maps) throw new Error('游戏资料尚未加载。');
        if (!record(raw) || !Number.isInteger(raw.version) || raw.version < 1 || raw.version > VERSION) {
            throw new Error('存档版本不受支持。');
        }
        if (!Array.isArray(raw.party)) throw new Error('存档缺少队伍资料。');
        const { species, moves, maps } = data;
        const knownSpecies = value => {
            if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
            const id = Number(value);
            return Number.isInteger(id) && id > 0 && owns(species, id) ? id : null;
        };
        const usedUids = new Set();
        let nextUid = 0;
        function pokemon(entry) {
            if (!record(entry)) return null;
            const speciesId = knownSpecies(entry.speciesId);
            if (speciesId === null) return null;
            const target = species[speciesId];
            const level = integer(entry.level, 5, 1, 50);
            const maxHp = Math.round(target.base.hp * 0.48 + level * 4 + 18);
            let uid = typeof entry.uid === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(entry.uid) ? entry.uid : '';
            if (!uid || usedUids.has(uid)) {
                do { uid = `pkm-restored-${++nextUid}`; } while (usedUids.has(uid));
            }
            usedUids.add(uid);
            const validMoves = [...new Set((Array.isArray(entry.moves) ? entry.moves : [])
                .filter(id => typeof id === 'string' && owns(moves, id) && target.moves.includes(id)))].slice(0, 4);
            return {
                uid,
                speciesId,
                level,
                exp: integer(entry.exp, 0, 0, level * 25 - 1),
                currentHp: integer(entry.currentHp, maxHp, 0, maxHp),
                maxHp,
                attack: Math.round(target.base.attack * 0.35 + level * 2 + 6),
                defense: Math.round(target.base.defense * 0.35 + level * 2 + 6),
                speed: Math.round(target.base.speed * 0.35 + level * 2 + 6),
                moves: validMoves.length ? validMoves : target.moves.filter(id => owns(moves, id)).slice(0, 4)
            };
        }

        // Extra party entries are moved into the box instead of disappearing.
        const allParty = raw.party.slice(0, MAX_BOX_SIZE + 6).map(pokemon).filter(Boolean);
        const party = allParty.slice(0, 6);
        const box = [...allParty.slice(6), ...(Array.isArray(raw.box) ? raw.box.slice(0, MAX_BOX_SIZE).map(pokemon).filter(Boolean) : [])]
            .slice(0, MAX_BOX_SIZE);
        if (!party.length && box.length) party.push(box.shift());
        if (!party.length) throw new Error('存档中没有可用的宝可梦。');

        const rawPlayer = record(raw.player) ? raw.player : {};
        const fallbackZone = owns(maps, 'world') ? 'world' : Object.keys(maps)[0];
        const zone = typeof rawPlayer.zone === 'string' && owns(maps, rawPlayer.zone) ? rawPlayer.zone : fallbackZone;
        const map = maps[zone];
        if (!map || !Array.isArray(map.tiles) || !map.tiles.length) throw new Error('存档地图不可用。');
        const width = map.width;
        const height = map.tiles.length;
        let x = integer(rawPlayer.x, Math.min(30, width - 2), 0, width - 1);
        let y = integer(rawPlayer.y, Math.min(24, height - 2), 0, height - 1);
        const walkable = (tx, ty) => {
            const tile = map.tiles[ty]?.[tx];
            return typeof tile === 'string' && tile.length > 0 && !blockedTiles.has(tile);
        };
        if (!walkable(x, y)) {
            let closest = null;
            let distance = Infinity;
            for (let ty = 0; ty < height; ty += 1) {
                for (let tx = 0; tx < width; tx += 1) {
                    const candidateDistance = Math.abs(tx - x) + Math.abs(ty - y);
                    if (candidateDistance < distance && walkable(tx, ty)) {
                        closest = { x: tx, y: ty };
                        distance = candidateDistance;
                    }
                }
            }
            if (!closest) throw new Error('存档地图没有可以站立的位置。');
            ({ x, y } = closest);
        }

        const ids = list => new Set((Array.isArray(list) ? list : []).slice(0, 10000).map(knownSpecies).filter(id => id !== null));
        const caughtIds = ids(raw.caughtIds);
        [...party, ...box].forEach(entry => caughtIds.add(entry.speciesId));
        const seenIds = ids(raw.seenIds);
        caughtIds.forEach(id => seenIds.add(id));
        const claimedRewards = [...new Set((Array.isArray(raw.claimedRewards) ? raw.claimedRewards : [])
            .filter(id => ['collection-5', 'collection-10', 'collection-20'].includes(id) && caughtIds.size >= Number(id.slice(11))))];
        return {
            version: VERSION,
            savedAt: integer(raw.savedAt, Date.now(), 0, Number.MAX_SAFE_INTEGER),
            player: { zone, x, y, direction: directions.has(rawPlayer.direction) ? rawPlayer.direction : 'down', steps: integer(rawPlayer.steps, 0, 0, Number.MAX_SAFE_INTEGER) },
            party,
            box,
            inventory: { balls: integer(raw.inventory?.balls, 0, 0, 999999), potions: integer(raw.inventory?.potions, 0, 0, 999999) },
            coins: integer(raw.coins, 0, 0, 999999999),
            seenIds: [...seenIds],
            caughtIds: [...caughtIds],
            defeated: integer(raw.defeated, 0, 0, Number.MAX_SAFE_INTEGER),
            claimedRewards,
            gameLog: (Array.isArray(raw.gameLog) ? raw.gameLog : [])
                .filter(message => typeof message === 'string' && message.trim()).slice(0, 5).map(message => message.slice(0, 240))
        };
    }

    function parse(text, data = root.POKEMON_GAME_DATA) {
        if (typeof text !== 'string' || text.length > MAX_FILE_LENGTH) throw new Error('存档文件过大或内容无效。');
        let raw;
        try { raw = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { throw new Error('无法读取存档，请选择导出的 JSON 文件。'); }
        return normalize(raw, data);
    }

    function load(storage, data = root.POKEMON_GAME_DATA) {
        let error = null;
        for (const key of [KEY, BACKUP_KEY]) {
            try {
                const text = storage.getItem(key);
                if (text === null || text === undefined) continue;
                return { data: parse(text, data), recovered: key === BACKUP_KEY, error };
            } catch (failure) { if (!error) error = failure; }
        }
        return { data: null, recovered: false, error };
    }

    function save(storage, payload, data = root.POKEMON_GAME_DATA) {
        const normalized = normalize(payload, data);
        const nextText = JSON.stringify(normalized);
        // An unavailable backup must not prevent a successful primary write.
        // Never replace a good backup with a malformed primary save.
        try {
            const previousText = storage.getItem(KEY);
            if (previousText) storage.setItem(BACKUP_KEY, JSON.stringify(parse(previousText, data)));
        } catch { /* The primary write below still has a chance to succeed. */ }
        storage.setItem(KEY, nextText);
        return normalized;
    }

    function clear(storage) {
        let error = null;
        for (const key of [KEY, BACKUP_KEY]) {
            try { storage.removeItem(key); } catch (failure) { if (!error) error = failure; }
        }
        if (error) throw error;
    }

    const api = Object.freeze({ KEY, BACKUP_KEY, VERSION, MAX_FILE_LENGTH, normalize, parse, load, save, clear });
    root.PokemonSave = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
