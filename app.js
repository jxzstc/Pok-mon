const { createApp, ref, computed, watch, onMounted, onBeforeUnmount, nextTick } = Vue;

const {
    moves,
    species,
    maps,
    typeNames,
    typeColors,
    typeChart
} = window.POKEMON_GAME_DATA;

const SAVE_VERSION = 4;
const STARTER_IDS = [1, 4, 7];
const BLOCKED_TILES = new Set(['T', 'W', 'R']);
const SETTINGS_KEY = 'pokemon-trails-settings-v1';
const COLLECTION_QUESTS = [
    { id: 'collection-5', target: 5, title: '初识秘境', coins: 100, balls: 5, potions: 2 },
    { id: 'collection-10', target: 10, title: '生态调查员', coins: 200, balls: 8, potions: 3 },
    { id: 'collection-20', target: 20, title: '秘境收藏家', coins: 400, balls: 12, potions: 5 }
];
const DIRECTION_VECTORS = {
    up: [0, -1],
    down: [0, 1],
    left: [-1, 0],
    right: [1, 0]
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const randomInt = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const wait = duration => new Promise(resolve => window.setTimeout(resolve, duration));

const imageFallback = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
        <circle cx="120" cy="120" r="72" fill="#eff1f5" stroke="#aeb4c1" stroke-width="7"/>
        <path d="M49 116h142" stroke="#aeb4c1" stroke-width="9"/>
        <circle cx="120" cy="120" r="22" fill="#fff" stroke="#aeb4c1" stroke-width="7"/>
        <path d="M54 91a72 72 0 0 1 132 0" fill="#ef4d54"/>
    </svg>
`)}`;

const getSpecies = id => species[id];
const getMove = id => moves[id];
const pokemonImage = pokemonOrSpecies => {
    const targetSpecies = pokemonOrSpecies?.speciesId ? getSpecies(pokemonOrSpecies.speciesId) : pokemonOrSpecies;
    if (!targetSpecies) return imageFallback;
    return targetSpecies.customImage
        || `assets/pokemon/${targetSpecies.id}.png`;
};

const levelStats = (targetSpecies, level) => ({
    maxHp: Math.round(targetSpecies.base.hp * 0.48 + level * 4 + 18),
    attack: Math.round(targetSpecies.base.attack * 0.35 + level * 2 + 6),
    defense: Math.round(targetSpecies.base.defense * 0.35 + level * 2 + 6),
    speed: Math.round(targetSpecies.base.speed * 0.35 + level * 2 + 6)
});

let uidCounter = 0;
const makePokemon = (speciesId, level = 5) => {
    const targetSpecies = getSpecies(speciesId);
    const stats = levelStats(targetSpecies, level);
    uidCounter += 1;
    return {
        uid: `pkm-${Date.now()}-${uidCounter}`,
        speciesId,
        level,
        exp: 0,
        currentHp: stats.maxHp,
        maxHp: stats.maxHp,
        attack: stats.attack,
        defense: stats.defense,
        speed: stats.speed,
        moves: [...targetSpecies.moves]
    };
};

const weightedEncounter = encounters => {
    const totalWeight = encounters.reduce((sum, encounter) => sum + encounter.weight, 0);
    let roll = Math.random() * totalWeight;
    for (const encounter of encounters) {
        roll -= encounter.weight;
        if (roll <= 0) return encounter;
    }
    return encounters[encounters.length - 1];
};

const pokemonGameApp = createApp({
    setup() {
        const screen = ref('loading');
        const player = ref({ zone: 'world', x: 30, y: 24, direction: 'down', steps: 0 });
        const party = ref([]);
        const box = ref([]);
        const inventory = ref({ balls: 8, potions: 3 });
        const coins = ref(160);
        const seenIds = ref(new Set());
        const caughtIds = ref(new Set());
        const defeated = ref(0);
        const activeMenu = ref(null);
        const battle = ref(null);
        const wildSpawns = ref([]);
        const toast = ref('');
        const zoneBanner = ref(false);
        const isMoving = ref(false);
        const saveStatus = ref('自动保存');
        const gameLog = ref(['欢迎来到青叶镇。先去草丛里走走吧！']);
        const selectedDexId = ref(null);
        const confirmReset = ref(false);
        const mapCanvas = ref(null);
        const minimapCanvas = ref(null);
        const battleCanvas = ref(null);
        const renderingError = ref('');
        const threeReady = ref(false);
        const battle3DReady = ref(false);
        const cameraMode = ref('third');
        const canInstall = ref(false);
        const isOnline = ref(navigator.onLine);
        const dexSearch = ref('');
        const dexType = ref('all');
        const dexStatus = ref('all');
        const showBattleParty = ref(false);
        const claimedRewards = ref([]);
        const pendingImport = ref(null);
        const importInput = ref(null);
        const saveError = ref('');
        const updateAvailable = ref(false);
        const settings = ref({ quality: 'auto', reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches });
        try {
            const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null');
            if (['auto', 'low', 'high'].includes(savedSettings?.quality)) settings.value.quality = savedSettings.quality;
            if (typeof savedSettings?.reducedMotion === 'boolean') settings.value.reducedMotion = savedSettings.reducedMotion;
        } catch (_) { /* Defaults also work when browser storage is unavailable. */ }
        let saveTimer = null;
        let toastTimer = null;
        let zoneTimer = null;
        let safeSteps = 3;
        let world3D = null;
        let battle3D = null;
        let wildSpawnCounter = 0;
        const heldMovementKeys = new Set();
        let movementFrame = null;
        let lastHeldMovementAt = 0;
        let virtualMovementTimer = null;
        let deferredInstallPrompt = null;
        let minimapTerrain = null;
        let minimapTerrainMap = null;
        let menuReturnFocus = null;
        let importReturnFocus = null;
        let hadServiceWorker = Boolean(navigator.serviceWorker?.controller);

        const currentMap = computed(() => maps[player.value.zone] || maps.town);
        const mapTiles = computed(() => currentMap.value.tiles.flatMap((row, y) => [...row].map((code, x) => ({ code, x, y, key: `${x}-${y}` }))));
        const mapGridStyle = computed(() => ({
            gridTemplateColumns: `repeat(${currentMap.value.width}, 1fr)`,
            gridTemplateRows: `repeat(${currentMap.value.tiles.length}, 1fr)`
        }));
        const playerGridStyle = computed(() => ({
            gridColumn: player.value.x + 1,
            gridRow: player.value.y + 1
        }));
        const leadPokemon = computed(() => party.value[0] || null);
        const leadSpecies = computed(() => leadPokemon.value ? getSpecies(leadPokemon.value.speciesId) : null);
        const leadHpPercent = computed(() => leadPokemon.value ? hpPercent(leadPokemon.value) : 0);
        const caughtCount = computed(() => caughtIds.value.size);
        const ownedCount = computed(() => party.value.length + box.value.length);
        const aliveCount = computed(() => party.value.filter(pokemon => pokemon.currentHp > 0).length);
        const lakeUnlocked = computed(() => caughtCount.value >= 3);
        const starterChoices = computed(() => STARTER_IDS.map(getSpecies));
        const battlePokemon = computed(() => {
            if (!battle.value) return null;
            return party.value.find(pokemon => pokemon.uid === battle.value.playerUid) || null;
        });
        const battlePlayerSpecies = computed(() => battlePokemon.value ? getSpecies(battlePokemon.value.speciesId) : null);
        const battleWildSpecies = computed(() => battle.value ? getSpecies(battle.value.wild.speciesId) : null);
        const battleMessage = computed(() => battle.value?.logs.at(-1) || '请选择行动。');
        const dexEntries = computed(() => Object.values(species)
            .filter(entry => entry.id !== 999)
            .sort((a, b) => a.id - b.id));
        const filteredDexEntries = computed(() => {
            const query = dexSearch.value.trim().toLocaleLowerCase().replace(/^#/, '');
            return dexEntries.value.filter(entry => {
                const seen = seenIds.value.has(entry.id);
                if (dexStatus.value === 'caught' && !caughtIds.value.has(entry.id)) return false;
                if (dexStatus.value === 'seen' && (!seen || caughtIds.value.has(entry.id))) return false;
                if (dexStatus.value === 'unknown' && seen) return false;
                if (dexType.value !== 'all' && (!seen || !entry.types.includes(dexType.value))) return false;
                return !query || formatId(entry.id).includes(query) || (seen && `${entry.name} ${entry.english}`.toLocaleLowerCase().includes(query));
            });
        });
        const selectedDexSpecies = computed(() => selectedDexId.value ? getSpecies(selectedDexId.value) : null);
        const currentQuest = computed(() => COLLECTION_QUESTS.find(quest => !claimedRewards.value.includes(quest.id)) || null);
        const questProgress = computed(() => Math.min(currentQuest.value?.target || 20, caughtCount.value));
        const questComplete = computed(() => !currentQuest.value || caughtCount.value >= currentQuest.value.target);
        const availableBattleParty = computed(() => party.value.filter(pokemon => pokemon.currentHp > 0 && pokemon.uid !== battle.value?.playerUid));
        const captureChance = computed(() => {
            if (!battle.value || !battlePokemon.value) return 0;
            const wild = battle.value.wild;
            const missingHp = 1 - wild.currentHp / wild.maxHp;
            const levelPenalty = Math.max(0, wild.level - battlePokemon.value.level) * 0.012;
            return clamp(getSpecies(wild.speciesId).catchRate + missingHp * 0.58 - levelPenalty, 0.04, 0.92);
        });
        const currentTile = computed(() => currentMap.value.tiles[player.value.y]?.[player.value.x] || '.');
        const nearbyWild = computed(() => wildSpawns.value
            .filter(spawn => spawn.active)
            .map(spawn => ({ ...spawn, distance: Math.hypot(spawn.x - player.value.x, spawn.y - player.value.y) }))
            .filter(spawn => spawn.distance <= (spawn.habitat === 'water' ? 3 : 2.15))
            .sort((a, b) => a.distance - b.distance)[0] || null);

        function hpPercent(pokemon) {
            return pokemon ? clamp(Math.round((pokemon.currentHp / pokemon.maxHp) * 100), 0, 100) : 0;
        }

        function hpClass(pokemon) {
            const percent = hpPercent(pokemon);
            return percent <= 20 ? 'critical' : (percent <= 50 ? 'warning' : 'healthy');
        }

        function expNeeded(pokemon) {
            return pokemon.level * 25;
        }

        function expPercent(pokemon) {
            return clamp(Math.round((pokemon.exp / expNeeded(pokemon)) * 100), 0, 100);
        }

        function formatId(id) {
            return String(id).padStart(3, '0');
        }

        function tileClass(tile) {
            const names = {
                T: 'tile--tree', W: 'tile--water', R: 'tile--rock', G: 'tile--wild-grass',
                F: 'tile--flower', H: 'tile--center', P: 'tile--portal', S: 'tile--path', '.': 'tile--path'
            };
            return ['map-tile', names[tile.code] || 'tile--ground'];
        }

        function tileLabel(code) {
            return ({ T: '树林', W: '水面', R: '岩石', G: '高草丛', F: '花丛', H: '宝可梦中心', P: '区域入口' })[code] || '';
        }

        function showToast(message, duration = 2200) {
            toast.value = message;
            window.clearTimeout(toastTimer);
            toastTimer = window.setTimeout(() => { toast.value = ''; }, duration);
        }

        function pushLog(message) {
            gameLog.value = [message, ...gameLog.value].slice(0, 5);
        }

        function showZoneBanner() {
            zoneBanner.value = true;
            window.clearTimeout(zoneTimer);
            zoneTimer = window.setTimeout(() => { zoneBanner.value = false; }, 1600);
        }

        function initWorld3D() {
            if (!mapCanvas.value) return;
            try {
                world3D?.destroy();
                if (!window.PokemonWorld3D) throw new Error('Three.js 未能载入');
                world3D = new window.PokemonWorld3D(mapCanvas.value);
                applyRenderSettings();
                window.__POKEMON_WORLD_3D__ = world3D;
                world3D.loadMap(currentMap.value, player.value);
                world3D.setWildSpawns(wildSpawns.value, speciesId => pokemonImage(getSpecies(speciesId)));
                drawMinimap();
                threeReady.value = true;
                renderingError.value = '';
                cameraMode.value = 'third';
            } catch (error) {
                console.error('3D 地图初始化失败:', error);
                renderingError.value = '当前浏览器无法启动 WebGL 3D 场景。';
                threeReady.value = false;
            }
        }

        function initBattle3D() {
            if (!battleCanvas.value || !battle.value || !battlePlayerSpecies.value || !battleWildSpecies.value) return;
            try {
                battle3D?.destroy();
                battle3DReady.value = false;
                if (!window.PokemonBattle3D) return;
                battle3D = new window.PokemonBattle3D(battleCanvas.value, {
                    theme: currentMap.value.theme,
                    playerImage: pokemonImage(battlePlayerSpecies.value),
                    wildImage: pokemonImage(battleWildSpecies.value),
                    onReady: () => { battle3DReady.value = true; }
                });
                applyRenderSettings();
                window.__POKEMON_BATTLE_3D__ = battle3D;
            } catch (error) {
                console.warn('3D 战斗场景初始化失败，使用 2D 回退:', error);
                battle3DReady.value = false;
            }
        }

        function cycleCamera() {
            if (!world3D) return;
            cameraMode.value = world3D.cycleCamera();
            const labels = { first: '第一人称', third: '第三人称', overview: '全景' };
            showToast(`相机切换为${labels[cameraMode.value]}视角。`, 1400);
        }

        function resetCamera() {
            world3D?.resetCamera();
            showToast('相机视角已复位。', 1100);
        }

        function scheduleSave() {
            saveStatus.value = '保存中…';
            window.clearTimeout(saveTimer);
            saveTimer = window.setTimeout(saveGame, 280);
        }

        function saveGame() {
            if (!party.value.length) return;
            window.clearTimeout(saveTimer);
            try {
                window.PokemonSave.save(localStorage, savePayload());
                saveStatus.value = '已保存';
                saveError.value = '';
            } catch (error) {
                saveStatus.value = '保存失败';
                saveError.value = '浏览器未能写入存档，请导出备份以保留进度。';
                console.warn('存档失败:', error);
            }
        }

        function savePayload() {
            const payload = {
                version: SAVE_VERSION,
                savedAt: Date.now(),
                player: player.value,
                party: party.value,
                box: box.value,
                inventory: inventory.value,
                coins: coins.value,
                seenIds: [...seenIds.value],
                caughtIds: [...caughtIds.value],
                defeated: defeated.value,
                gameLog: gameLog.value,
                claimedRewards: claimedRewards.value
            };
            return payload;
        }

        function initializeWildSpawns() {
            const occupied = new Set();
            const nextSpawns = [];
            const areas = currentMap.value.spawnAreas || [];
            areas.forEach(area => {
                for (let index = 0; index < area.count; index += 1) {
                    const encounter = weightedEncounter(area.encounters);
                    const targetSpecies = getSpecies(encounter.id);
                    const habitat = targetSpecies.types.includes('water')
                        ? 'water'
                        : targetSpecies.types.includes('flying') ? 'air' : 'land';
                    let x = area.bounds[0];
                    let y = area.bounds[1];
                    let found = false;
                    for (let attempt = 0; attempt < 120; attempt += 1) {
                        x = randomInt(area.bounds[0], area.bounds[2]);
                        y = randomInt(area.bounds[1], area.bounds[3]);
                        const code = currentMap.value.tiles[y]?.[x];
                        const farFromStart = Math.hypot(x - player.value.x, y - player.value.y) > 3.2;
                        const matchesHabitat = habitat === 'water'
                            ? code === 'W' && hasReachableShore(x, y)
                            : code === 'G' || code === 'F';
                        if (matchesHabitat && farFromStart && !occupied.has(`${x},${y}`)) {
                            found = true;
                            break;
                        }
                    }
                    if (!found) continue;
                    occupied.add(`${x},${y}`);
                    const pokemon = makePokemon(encounter.id, randomInt(encounter.levels[0], encounter.levels[1]));
                    wildSpawnCounter += 1;
                    nextSpawns.push({
                        id: `wild-${Date.now()}-${wildSpawnCounter}`,
                        areaId: area.id,
                        areaName: area.name,
                        speciesId: encounter.id,
                        level: pokemon.level,
                        x,
                        y,
                        habitat,
                        pokemon,
                        active: true,
                        respawnAt: null
                    });
                }
            });
            wildSpawns.value = nextSpawns;
            world3D?.setWildSpawns(nextSpawns, speciesId => pokemonImage(getSpecies(speciesId)));
            nextTick(drawMinimap);
        }

        function hasReachableShore(waterX, waterY) {
            for (let offsetY = -2; offsetY <= 2; offsetY += 1) {
                for (let offsetX = -2; offsetX <= 2; offsetX += 1) {
                    const code = currentMap.value.tiles[waterY + offsetY]?.[waterX + offsetX];
                    if (code && !BLOCKED_TILES.has(code)) return true;
                }
            }
            return false;
        }

        function refreshWildSpawns() {
            let changed = false;
            wildSpawns.value.forEach(spawn => {
                if (!spawn.active && spawn.respawnAt && player.value.steps >= spawn.respawnAt) {
                    const nextPokemon = makePokemon(spawn.speciesId, spawn.level);
                    spawn.pokemon = nextPokemon;
                    spawn.active = true;
                    spawn.respawnAt = null;
                    changed = true;
                }
            });
            if (changed) {
                wildSpawns.value = [...wildSpawns.value];
                world3D?.setWildSpawns(wildSpawns.value, speciesId => pokemonImage(getSpecies(speciesId)));
                drawMinimap();
            }
        }

        function drawMinimap() {
            const canvas = minimapCanvas.value;
            if (!canvas || !currentMap.value) return;
            const width = 240;
            const height = 176;
            if (canvas.width !== width) canvas.width = width;
            if (canvas.height !== height) canvas.height = height;
            const context = canvas.getContext('2d');
            if (!context) return;
            const tileWidth = width / currentMap.value.width;
            const tileHeight = height / currentMap.value.tiles.length;
            const colors = { T: '#285e3b', W: '#4697be', R: '#7e837d', F: '#83b966', G: '#73ad61', '.': '#d6c48f', S: '#d6c48f', H: '#e44b51', P: '#e7bd65' };
            if (minimapTerrainMap !== currentMap.value) {
                minimapTerrain = document.createElement('canvas');
                minimapTerrain.width = width;
                minimapTerrain.height = height;
                const terrain = minimapTerrain.getContext('2d');
                currentMap.value.tiles.forEach((row, y) => [...row].forEach((code, x) => {
                    terrain.fillStyle = colors[code] || colors.G;
                    terrain.fillRect(x * tileWidth, y * tileHeight, Math.ceil(tileWidth + 0.4), Math.ceil(tileHeight + 0.4));
                }));
                minimapTerrainMap = currentMap.value;
            }
            context.drawImage(minimapTerrain, 0, 0);
            wildSpawns.value.filter(spawn => spawn.active).forEach(spawn => {
                context.beginPath();
                context.fillStyle = spawn.habitat === 'water' ? '#8ee8ff' : spawn.habitat === 'air' ? '#f8e46f' : '#ff817d';
                context.arc((spawn.x + 0.5) * tileWidth, (spawn.y + 0.5) * tileHeight, 2.2, 0, Math.PI * 2);
                context.fill();
            });
            const px = (player.value.x + 0.5) * tileWidth;
            const py = (player.value.y + 0.5) * tileHeight;
            context.beginPath();
            context.fillStyle = '#ffffff';
            context.strokeStyle = '#17241b';
            context.lineWidth = 2;
            context.arc(px, py, 4.5, 0, Math.PI * 2);
            context.fill();
            context.stroke();
        }

        function loadGame() {
            try {
                const result = window.PokemonSave.load(localStorage);
                if (!result.data) {
                    screen.value = 'starter';
                    if (result.error) showToast('未能读取存档。你可以导入之前导出的备份。', 4500);
                    return;
                }
                applySavedGame(result.data);
                if (result.recovered) showToast('主存档异常，已从上一次自动备份恢复冒险。', 4500);
            } catch (error) {
                console.warn('存档读取失败:', error);
                screen.value = 'starter';
            }
        }

        function applySavedGame(saved) {
            clearHeldMovement();
            party.value = saved.party;
            box.value = saved.box;
            inventory.value = saved.inventory;
            coins.value = saved.coins;
            seenIds.value = new Set(saved.seenIds);
            caughtIds.value = new Set(saved.caughtIds);
            defeated.value = saved.defeated;
            claimedRewards.value = saved.claimedRewards || [];
            gameLog.value = saved.gameLog;
            player.value = saved.player;
            isMoving.value = false;
            selectedDexId.value = null;
            initializeWildSpawns();
            screen.value = 'world';
            showZoneBanner();
            nextTick(() => {
                initWorld3D();
                if (!aliveCount.value) rescuePlayer();
            });
        }

        function exportSave() {
            if (!party.value.length) return;
            const blob = new Blob([JSON.stringify(window.PokemonSave.normalize(savePayload()), null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `pokemon-trails-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast('存档已导出，请妥善保留 JSON 文件。');
        }

        async function previewImport(event) {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file || battle.value) return;
            try {
                if (file.size > 2 * 1024 * 1024) throw new Error('存档文件不能超过 2 MB。');
                pendingImport.value = window.PokemonSave.parse(await file.text());
            } catch (error) {
                showToast(`无法导入：${error.message}`, 4500);
            }
        }

        function confirmImport() {
            if (!pendingImport.value || battle.value) return;
            try {
                const saved = window.PokemonSave.save(localStorage, pendingImport.value);
                window.clearTimeout(saveTimer);
                pendingImport.value = null;
                closeMenu();
                applySavedGame(saved);
                saveStatus.value = '已保存';
                showToast('存档导入成功，继续你的冒险吧！');
            } catch (error) {
                showToast('无法写入浏览器存储，当前冒险未被替换。', 4000);
            }
        }

        function applyRenderSettings() {
            for (const renderer of [world3D, battle3D]) {
                renderer?.setQuality(settings.value.quality);
                renderer?.setReducedMotion(settings.value.reducedMotion);
            }
            document.documentElement.classList.toggle('reduce-motion', settings.value.reducedMotion);
        }

        function claimQuestReward() {
            const quest = currentQuest.value;
            if (!quest || !questComplete.value || battle.value) return;
            claimedRewards.value = [...claimedRewards.value, quest.id];
            coins.value += quest.coins;
            inventory.value.balls += quest.balls;
            inventory.value.potions += quest.potions;
            pushLog(`完成「${quest.title}」，领取了训练家补给。`);
            showToast(`奖励已领取：${quest.coins} 金币、${quest.balls} 个精灵球、${quest.potions} 瓶伤药！`, 3500);
            saveGame();
        }

        function chooseStarter(speciesId) {
            const starter = makePokemon(speciesId, 5);
            party.value = [starter];
            box.value = [];
            inventory.value = { balls: 8, potions: 3 };
            coins.value = 160;
            seenIds.value = new Set([speciesId]);
            caughtIds.value = new Set([speciesId]);
            defeated.value = 0;
            claimedRewards.value = [];
            player.value = { zone: 'world', x: 30, y: 24, direction: 'down', steps: 0 };
            initializeWildSpawns();
            gameLog.value = [`${getSpecies(speciesId).name} 成为了你的第一个伙伴！`, '靠近地图上的宝可梦，按 E 挑战，按 F 观察。'];
            screen.value = 'world';
            safeSteps = 4;
            saveGame();
            nextTick(() => {
                showZoneBanner();
                initWorld3D();
            });
        }

        async function movePlayer(dx, dy, direction) {
            if (screen.value !== 'world' || battle.value || activeMenu.value || isMoving.value) return;
            player.value.direction = direction;
            world3D?.movePlayer(player.value);
            const nextX = player.value.x + dx;
            const nextY = player.value.y + dy;
            const tile = currentMap.value.tiles[nextY]?.[nextX];
            if (!tile || BLOCKED_TILES.has(tile)) {
                showToast(tile === 'W' ? '水面太深了，现在还不能过去。' : '这里没有路。', 1100);
                return;
            }

            isMoving.value = true;
            player.value.x = nextX;
            player.value.y = nextY;
            player.value.steps += 1;
            refreshWildSpawns();
            drawMinimap();
            world3D?.movePlayer(player.value);
            await nextTick();
            window.setTimeout(() => { isMoving.value = false; }, 105);
            await handleTile(tile, nextX, nextY);
            scheduleSave();
        }

        function moveRelative(forwardAmount, strafeAmount) {
            if (world3D) {
                const movement = world3D.getRelativeMove(forwardAmount, strafeAmount);
                movePlayer(movement.dx, movement.dy, movement.direction);
                return;
            }
            const [facingX, facingY] = DIRECTION_VECTORS[player.value.direction];
            const rightX = -facingY;
            const rightY = facingX;
            const dx = facingX * forwardAmount + rightX * strafeAmount;
            const dy = facingY * forwardAmount + rightY * strafeAmount;
            const direction = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down';
            movePlayer(dx, dy, direction);
        }

        async function handleTile(tile, x, y) {
            if (tile === 'H') {
                healParty();
                return;
            }

            if (tile === 'P') {
                const portal = currentMap.value.portals[`${x},${y}`];
                if (!portal) return;
                if (portal.requiresCaught && caughtCount.value < portal.requiresCaught) {
                    showToast(`入口被巡护员拦住了：至少收服 ${portal.requiresCaught} 种宝可梦才能通过。`, 3200);
                    pushLog(`月见湖畔将在收服 ${portal.requiresCaught} 种宝可梦后开放。`);
                    return;
                }

                await wait(180);
                player.value.zone = portal.zone;
                player.value.x = portal.x;
                player.value.y = portal.y;
                safeSteps = 2;
                world3D?.loadMap(currentMap.value, player.value);
                cameraMode.value = world3D?.cameraMode || cameraMode.value;
                showZoneBanner();
                pushLog(`来到了${maps[portal.zone].name}。`);
                return;
            }

        }

        function interact() {
            if (battle.value || activeMenu.value || screen.value !== 'world') return;
            if (nearbyWild.value) {
                startWildEncounter(nearbyWild.value);
                return;
            }
            if (currentTile.value === 'H') {
                healParty();
                return;
            }

            const [dx, dy] = DIRECTION_VECTORS[player.value.direction];
            const facingTile = currentMap.value.tiles[player.value.y + dy]?.[player.value.x + dx];
            if (facingTile === 'H') {
                healParty();
            } else if (facingTile === 'P') {
                showToast('走进光门即可前往下一个区域。');
            } else if (facingTile === 'W') {
                showToast('湖水中似乎有宝可梦的影子。');
            } else if (facingTile === 'T') {
                showToast('树叶沙沙作响。');
            } else {
                showToast('附近很安静。');
            }
        }

        function healParty() {
            let healed = false;
            party.value.forEach(pokemon => {
                if (pokemon.currentHp < pokemon.maxHp) healed = true;
                pokemon.currentHp = pokemon.maxHp;
            });
            if (inventory.value.balls < 3) inventory.value.balls = 3;
            showToast(healed ? '伙伴们恢复了全部体力！' : '伙伴们现在精神十足。');
            pushLog('在宝可梦中心休息了一会儿。');
            scheduleSave();
        }

        function startWildEncounter(spawn = nearbyWild.value) {
            if (battle.value || activeMenu.value || !leadPokemon.value || !spawn?.active) return;
            clearHeldMovement();
            document.exitPointerLock?.();
            showBattleParty.value = false;
            const wild = spawn.pokemon;
            const firstReady = party.value.find(pokemon => pokemon.currentHp > 0);
            if (!firstReady) {
                rescuePlayer();
                return;
            }

            seenIds.value = new Set([...seenIds.value, wild.speciesId]);
            battle.value = {
                wild,
                spawnId: spawn.id,
                playerUid: firstReady.uid,
                phase: 'intro',
                logs: [`野生的${getSpecies(wild.speciesId).name}出现了！`],
                playerEffect: '',
                wildEffect: '',
                captureState: '',
                captureDestination: '',
                rewardCoins: 0,
                rewardExp: 0,
                levelUps: []
            };
            pushLog(`在${spawn.areaName}挑战了${getSpecies(wild.speciesId).name}。`);
            scheduleSave();
            nextTick(initBattle3D);
            window.setTimeout(() => {
                if (battle.value?.phase === 'intro') battle.value.phase = 'choice';
            }, 750);
        }

        function addBattleLog(message) {
            if (!battle.value) return;
            battle.value.logs = [...battle.value.logs, message].slice(-4);
        }

        function effectiveness(moveType, targetTypes) {
            return targetTypes.reduce((value, targetType) => value * (typeChart[moveType]?.[targetType] ?? 1), 1);
        }

        function moveEffectiveness(moveId) {
            return battleWildSpecies.value ? effectiveness(getMove(moveId).type, battleWildSpecies.value.types) : 1;
        }

        function moveEffectLabel(moveId) {
            const multiplier = moveEffectiveness(moveId);
            return multiplier === 0 ? '无效 ×0' : multiplier > 1 ? `效果拔群 ×${multiplier}` : multiplier < 1 ? `效果较弱 ×${multiplier}` : '通常效果 ×1';
        }

        async function switchBattlePokemon(uid) {
            if (battle.value?.phase !== 'choice') return;
            const next = availableBattleParty.value.find(pokemon => pokemon.uid === uid);
            if (!next) return;
            const currentBattle = battle.value;
            currentBattle.phase = 'busy';
            showBattleParty.value = false;
            currentBattle.playerUid = next.uid;
            battle3D?.setPlayerImage(pokemonImage(getSpecies(next.speciesId)));
            addBattleLog(`就决定是你了，${getSpecies(next.speciesId).name}！`);
            await wait(450);
            if (battle.value === currentBattle) await enemyTurn();
        }

        function calculateDamage(attacker, defender, move) {
            const attackerSpecies = getSpecies(attacker.speciesId);
            const defenderSpecies = getSpecies(defender.speciesId);
            const typeEffect = effectiveness(move.type, defenderSpecies.types);
            const stab = attackerSpecies.types.includes(move.type) ? 1.2 : 1;
            const baseDamage = (((2 * attacker.level / 5 + 2) * move.power * attacker.attack / Math.max(1, defender.defense)) / 50) + 2;
            const damage = Math.max(typeEffect === 0 ? 0 : 1, Math.round(baseDamage * typeEffect * stab * (0.86 + Math.random() * 0.14)));
            return { damage, typeEffect };
        }

        async function runAttack(attacker, defender, moveId, isPlayer) {
            if (!battle.value || attacker.currentHp <= 0) return;
            const currentBattle = battle.value;
            const move = getMove(moveId);
            const attackerName = getSpecies(attacker.speciesId).name;
            addBattleLog(`${attackerName}使用了${move.name}！`);
            battle3D?.playAttack(isPlayer, move.type);
            if (isPlayer) battle.value.wildEffect = 'hit';
            else battle.value.playerEffect = 'hit';
            await wait(280);
            if (battle.value !== currentBattle) return;

            if (Math.random() > move.accuracy) {
                addBattleLog('但是没有命中！');
            } else {
                const result = calculateDamage(attacker, defender, move);
                defender.currentHp = Math.max(0, defender.currentHp - result.damage);
                battle3D?.showDamage(isPlayer, result.damage, result.typeEffect);
                if (result.typeEffect === 0) addBattleLog('完全没有效果…');
                else if (result.typeEffect > 1) addBattleLog('效果拔群！');
                else if (result.typeEffect < 1) addBattleLog('效果不太理想。');
            }

            await wait(300);
            if (battle.value !== currentBattle) return;
            battle.value.playerEffect = '';
            battle.value.wildEffect = '';
        }

        async function useMove(moveId) {
            if (!battle.value || battle.value.phase !== 'choice' || !battlePokemon.value?.moves.includes(moveId)) return;
            showBattleParty.value = false;
            const currentBattle = battle.value;
            currentBattle.phase = 'busy';
            const playerMove = getMove(moveId);
            const enemyMoveId = currentBattle.wild.moves[randomInt(0, currentBattle.wild.moves.length - 1)];
            const enemyMove = getMove(enemyMoveId);
            const playerFirst = (playerMove.priority || 0) > (enemyMove.priority || 0)
                || ((playerMove.priority || 0) === (enemyMove.priority || 0) && battlePokemon.value.speed >= currentBattle.wild.speed);

            const actions = playerFirst
                ? [{ player: true, moveId }, { player: false, moveId: enemyMoveId }]
                : [{ player: false, moveId: enemyMoveId }, { player: true, moveId }];

            for (const action of actions) {
                if (!battle.value || battle.value !== currentBattle) return;
                const playerActive = battlePokemon.value;
                if (!playerActive || currentBattle.wild.currentHp <= 0) break;
                if (action.player && playerActive.currentHp <= 0) continue;
                if (!action.player && currentBattle.wild.currentHp <= 0) continue;
                await runAttack(
                    action.player ? playerActive : currentBattle.wild,
                    action.player ? currentBattle.wild : playerActive,
                    action.moveId,
                    action.player
                );

                if (currentBattle.wild.currentHp <= 0) {
                    await resolveVictory();
                    return;
                }
                if (battlePokemon.value?.currentHp <= 0) {
                    const canContinue = await handlePlayerFaint();
                    if (!canContinue) return;
                    // A replacement did not choose the fainted partner's action this turn.
                    break;
                }
            }

            if (battle.value === currentBattle) currentBattle.phase = 'choice';
            scheduleSave();
        }

        async function enemyTurn() {
            if (!battle.value) return;
            const currentBattle = battle.value;
            const active = battlePokemon.value;
            if (!active) return;
            const enemyMoveId = currentBattle.wild.moves[randomInt(0, currentBattle.wild.moves.length - 1)];
            await runAttack(currentBattle.wild, active, enemyMoveId, false);
            if (!battle.value || battle.value !== currentBattle) return;
            if (active.currentHp <= 0) {
                const canContinue = await handlePlayerFaint();
                if (!canContinue) return;
            }
            currentBattle.phase = 'choice';
            scheduleSave();
        }

        async function handlePlayerFaint() {
            if (!battle.value || !battlePokemon.value) return false;
            const currentBattle = battle.value;
            addBattleLog(`${battlePlayerSpecies.value.name}倒下了！`);
            await wait(500);
            if (battle.value !== currentBattle) return false;
            const nextPokemon = party.value.find(pokemon => pokemon.currentHp > 0 && pokemon.uid !== battle.value.playerUid);
            if (nextPokemon) {
                battle.value.playerUid = nextPokemon.uid;
                battle3D?.setPlayerImage(pokemonImage(getSpecies(nextPokemon.speciesId)));
                addBattleLog(`就决定是你了，${getSpecies(nextPokemon.speciesId).name}！`);
                await wait(450);
                return true;
            }

            const loss = Math.min(coins.value, 30);
            coins.value -= loss;
            battle.value.phase = 'lost';
            battle.value.rewardCoins = -loss;
            addBattleLog(`伙伴们都倒下了…损失了 ${loss} 枚金币。`);
            scheduleSave();
            return false;
        }

        function addExperience(pokemon, amount) {
            pokemon.exp += amount;
            const leveled = [];
            while (pokemon.level < 50 && pokemon.exp >= expNeeded(pokemon)) {
                pokemon.exp -= expNeeded(pokemon);
                const oldMaxHp = pokemon.maxHp;
                pokemon.level += 1;
                const stats = levelStats(getSpecies(pokemon.speciesId), pokemon.level);
                pokemon.maxHp = stats.maxHp;
                pokemon.currentHp += stats.maxHp - oldMaxHp;
                pokemon.attack = stats.attack;
                pokemon.defense = stats.defense;
                pokemon.speed = stats.speed;
                leveled.push(pokemon.level);
            }
            return leveled;
        }

        async function resolveVictory() {
            if (!battle.value || !battlePokemon.value) return;
            const currentBattle = battle.value;
            const exp = currentBattle.wild.level * 18;
            const reward = currentBattle.wild.level * 4 + 12;
            const levels = addExperience(battlePokemon.value, exp);
            coins.value += reward;
            defeated.value += 1;
            currentBattle.rewardCoins = reward;
            currentBattle.rewardExp = exp;
            currentBattle.levelUps = levels;
            currentBattle.phase = 'victory';
            addBattleLog(`赢得了战斗！获得 ${exp} 经验和 ${reward} 金币。`);
            if (levels.length) addBattleLog(`${battlePlayerSpecies.value.name}升到了 Lv.${levels.at(-1)}！`);
            pushLog(`战胜了${battleWildSpecies.value.name}。`);
            scheduleSave();
        }

        async function throwBall() {
            if (!battle.value || battle.value.phase !== 'choice') return;
            if (inventory.value.balls <= 0) {
                addBattleLog('精灵球已经用完了！');
                return;
            }

            const currentBattle = battle.value;
            currentBattle.phase = 'busy';
            showBattleParty.value = false;
            const chance = captureChance.value;
            inventory.value.balls -= 1;
            currentBattle.captureState = 'throw';
            battle3D?.setWildVisible(false);
            addBattleLog('你投出了一枚精灵球！');
            await wait(420);
            if (battle.value !== currentBattle) return;
            const success = Math.random() < chance;
            const shakes = success ? 3 : randomInt(1, 3);

            for (let shake = 1; shake <= shakes; shake += 1) {
                if (!battle.value || battle.value !== currentBattle) return;
                currentBattle.captureState = `shake-${shake}`;
                await wait(420);
            }

            if (success) {
                captureWildPokemon();
                return;
            }

            currentBattle.captureState = 'break';
            battle3D?.setWildVisible(true);
            addBattleLog(`${battleWildSpecies.value.name}挣脱了精灵球！`);
            await wait(420);
            currentBattle.captureState = '';
            await enemyTurn();
        }

        function captureWildPokemon() {
            if (!battle.value) return;
            const captured = {
                ...battle.value.wild,
                uid: `pkm-${Date.now()}-${++uidCounter}`,
                currentHp: Math.max(1, battle.value.wild.currentHp)
            };
            const destination = party.value.length < 6 ? '队伍' : '收纳盒';
            if (party.value.length < 6) party.value.push(captured);
            else box.value.push(captured);
            caughtIds.value = new Set([...caughtIds.value, captured.speciesId]);
            battle.value.captureDestination = destination;
            const bonus = 20 + captured.level * 2;
            coins.value += bonus;
            addExperience(battlePokemon.value, captured.level * 8);
            battle.value.phase = 'caught';
            battle.value.captureState = 'caught';
            battle.value.rewardCoins = bonus;
            addBattleLog(`太棒了！收服了${battleWildSpecies.value.name}，已加入${destination}。`);
            pushLog(`成功收服了${battleWildSpecies.value.name}！`);
            scheduleSave();
        }

        async function useBattlePotion() {
            if (!battle.value || battle.value.phase !== 'choice' || !battlePokemon.value) return;
            if (inventory.value.potions <= 0) {
                addBattleLog('伤药已经用完了！');
                return;
            }
            if (battlePokemon.value.currentHp >= battlePokemon.value.maxHp) {
                addBattleLog(`${battlePlayerSpecies.value.name}的体力已经是满的。`);
                return;
            }

            battle.value.phase = 'busy';
            inventory.value.potions -= 1;
            const healed = Math.min(28, battlePokemon.value.maxHp - battlePokemon.value.currentHp);
            battlePokemon.value.currentHp += healed;
            battle.value.playerEffect = 'heal';
            battle3D?.healPlayer();
            addBattleLog(`使用伤药，恢复了 ${healed} 点体力！`);
            await wait(500);
            if (!battle.value) return;
            battle.value.playerEffect = '';
            await enemyTurn();
        }

        async function attemptFlee() {
            if (!battle.value || battle.value.phase !== 'choice' || !battlePokemon.value) return;
            battle.value.phase = 'busy';
            const chance = clamp(0.55 + (battlePokemon.value.speed - battle.value.wild.speed) / 180, 0.25, 0.95);
            if (Math.random() < chance) {
                battle.value.phase = 'fled';
                battle3D?.fleePlayer();
                addBattleLog('成功逃走了！');
                return;
            }
            addBattleLog('没能逃走！');
            await wait(350);
            await enemyTurn();
        }

        function finishBattle() {
            if (!battle.value || !['victory', 'caught', 'fled', 'lost'].includes(battle.value.phase)) return;
            const wasLost = battle.value.phase === 'lost';
            const removeWild = battle.value.phase === 'victory' || battle.value.phase === 'caught';
            const finishedSpawn = wildSpawns.value.find(spawn => spawn.id === battle.value.spawnId);
            if (finishedSpawn && removeWild) {
                finishedSpawn.active = false;
                finishedSpawn.respawnAt = player.value.steps + 45;
                wildSpawns.value = [...wildSpawns.value];
                drawMinimap();
            }
            if (removeWild && finishedSpawn) world3D?.removeWildSpawn(finishedSpawn.id);
            battle3D?.destroy();
            battle3D = null;
            window.__POKEMON_BATTLE_3D__ = null;
            battle3DReady.value = false;
            battle.value = null;
            safeSteps = 4;
            if (wasLost) rescuePlayer();
            scheduleSave();
        }

        function rescuePlayer() {
            party.value.forEach(pokemon => { pokemon.currentHp = pokemon.maxHp; });
            player.value.zone = 'world';
            player.value.x = 30;
            player.value.y = 20;
            player.value.direction = 'down';
            world3D?.loadMap(currentMap.value, player.value);
            world3D?.setWildSpawns(wildSpawns.value, speciesId => pokemonImage(getSpecies(speciesId)));
            drawMinimap();
            cameraMode.value = world3D?.cameraMode || cameraMode.value;
            showToast('中心的护士救助了你的伙伴。', 2800);
            pushLog('被送回了青叶镇的宝可梦中心。');
            showZoneBanner();
            scheduleSave();
        }

        function openMenu(menuName) {
            if (battle.value || screen.value !== 'world') return;
            menuReturnFocus = document.activeElement;
            clearHeldMovement();
            document.exitPointerLock?.();
            activeMenu.value = menuName;
            nextTick(() => document.querySelector('.menu-close')?.focus());
            if (menuName === 'dex' && !selectedDexId.value) {
                selectedDexId.value = [...seenIds.value][0] || null;
            }
        }

        function closeMenu() {
            activeMenu.value = null;
            confirmReset.value = false;
            pendingImport.value = null;
            menuReturnFocus?.focus?.();
        }

        function setLead(uid) {
            const index = party.value.findIndex(pokemon => pokemon.uid === uid);
            if (index <= 0) return;
            const nextParty = [...party.value];
            const [selected] = nextParty.splice(index, 1);
            nextParty.unshift(selected);
            party.value = nextParty;
            showToast(`${getSpecies(selected.speciesId).name}成为了领队。`);
            scheduleSave();
        }

        function sendToBox(uid) {
            if (party.value.length <= 1) {
                showToast('队伍中至少要保留一只宝可梦。');
                return;
            }
            const index = party.value.findIndex(pokemon => pokemon.uid === uid);
            if (index < 0) return;
            const nextParty = [...party.value];
            const [selected] = nextParty.splice(index, 1);
            party.value = nextParty;
            box.value.push(selected);
            showToast(`${getSpecies(selected.speciesId).name}已送入收纳盒。`);
            scheduleSave();
        }

        function addToParty(uid) {
            if (party.value.length >= 6) {
                showToast('队伍已经满员了。');
                return;
            }
            const index = box.value.findIndex(pokemon => pokemon.uid === uid);
            if (index < 0) return;
            const nextBox = [...box.value];
            const [selected] = nextBox.splice(index, 1);
            box.value = nextBox;
            party.value.push(selected);
            showToast(`${getSpecies(selected.speciesId).name}加入了队伍。`);
            scheduleSave();
        }

        function usePotionOutside(uid) {
            const pokemon = [...party.value, ...box.value].find(entry => entry.uid === uid);
            if (!pokemon || inventory.value.potions <= 0) {
                showToast('没有可以使用的伤药。');
                return;
            }
            if (pokemon.currentHp >= pokemon.maxHp) {
                showToast(`${getSpecies(pokemon.speciesId).name}不需要治疗。`);
                return;
            }
            inventory.value.potions -= 1;
            const healed = Math.min(28, pokemon.maxHp - pokemon.currentHp);
            pokemon.currentHp += healed;
            showToast(`恢复了 ${healed} 点体力。`);
            scheduleSave();
        }

        function buyItem(item) {
            const shop = {
                balls: { price: 35, amount: 3, name: '精灵球' },
                potions: { price: 50, amount: 1, name: '伤药' }
            }[item];
            if (!shop || coins.value < shop.price) {
                showToast('金币不够。');
                return;
            }
            coins.value -= shop.price;
            inventory.value[item] += shop.amount;
            showToast(`购买了${shop.name} × ${shop.amount}。`);
            scheduleSave();
        }

        function requestReset() {
            if (!confirmReset.value) {
                confirmReset.value = true;
                return;
            }
            window.clearTimeout(saveTimer);
            clearHeldMovement();
            try { window.PokemonSave.clear(localStorage); } catch (_) {
                showToast('浏览器未能清除存档，请检查存储权限。');
                return;
            }
            world3D?.destroy();
            battle3D?.destroy();
            world3D = null;
            battle3D = null;
            threeReady.value = false;
            battle3DReady.value = false;
            screen.value = 'starter';
            activeMenu.value = null;
            battle.value = null;
            party.value = [];
            box.value = [];
            seenIds.value = new Set();
            caughtIds.value = new Set();
            claimedRewards.value = [];
            confirmReset.value = false;
            showToast('旧存档已清除。');
        }

        function selectDex(id) {
            if (!seenIds.value.has(id)) return;
            selectedDexId.value = id;
        }

        function inspectWild(spawn = nearbyWild.value) {
            if (!spawn || battle.value) return;
            seenIds.value = new Set([...seenIds.value, spawn.speciesId]);
            selectedDexId.value = spawn.speciesId;
            dexSearch.value = '';
            dexStatus.value = 'all';
            dexType.value = 'all';
            openMenu('dex');
            pushLog(`观察并记录了${getSpecies(spawn.speciesId).name}。`);
            scheduleSave();
        }

        function handleImageError(event) {
            if (event.currentTarget.dataset.fallbackApplied) return;
            event.currentTarget.dataset.fallbackApplied = 'true';
            event.currentTarget.src = imageFallback;
        }

        const movementDirections = {
            arrowup: [1, 0], w: [1, 0],
            arrowdown: [-1, 0], s: [-1, 0],
            arrowleft: [0, -1], a: [0, -1],
            arrowright: [0, 1], d: [0, 1]
        };

        function executeMovementKey(key) {
            const direction = movementDirections[key];
            if (!direction) return;
            moveRelative(direction[0], direction[1]);
        }

        function processHeldMovement(timestamp) {
            movementFrame = null;
            if (heldMovementKeys.size && screen.value === 'world' && !battle.value && !activeMenu.value && timestamp - lastHeldMovementAt >= 135) {
                const activeKey = [...heldMovementKeys].at(-1);
                executeMovementKey(activeKey);
                lastHeldMovementAt = timestamp;
            }
            if (heldMovementKeys.size) movementFrame = requestAnimationFrame(processHeldMovement);
        }

        function handleKeydown(event) {
            const key = event.key.toLowerCase();
            if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
            if (pendingImport.value && key === 'escape') {
                pendingImport.value = null;
                return;
            }
            if (key === 'tab' && (pendingImport.value || activeMenu.value)) {
                const dialog = document.querySelector(pendingImport.value ? '.import-dialog' : '.game-menu');
                const focusable = [...dialog.querySelectorAll('button:not(:disabled), input:not([type="file"]), select')].filter(element => element.getClientRects().length);
                const first = focusable[0];
                const last = focusable.at(-1);
                if (!dialog.contains(document.activeElement)) { event.preventDefault(); first?.focus(); }
                else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
                return;
            }
            if (pendingImport.value) return;
            if (event.target?.matches('input, textarea, select, [contenteditable="true"]')) {
                if (key === 'escape') closeMenu();
                return;
            }

            if (battle.value) {
                if (event.repeat) return;
                if (['victory', 'caught', 'fled', 'lost'].includes(battle.value.phase) && (key === 'enter' || key === ' ')) {
                    event.preventDefault();
                    finishBattle();
                    return;
                }
                if (battle.value.phase !== 'choice') return;
                if (key === 'q') { showBattleParty.value = !showBattleParty.value; return; }
                if (key === 'escape') { showBattleParty.value = false; return; }
                if (showBattleParty.value) {
                    const selected = availableBattleParty.value[Number(key) - 1];
                    if (selected) switchBattlePokemon(selected.uid);
                    return;
                }
                if (key === '1' && battlePokemon.value?.moves[0]) useMove(battlePokemon.value.moves[0]);
                else if (key === '2' && battlePokemon.value?.moves[1]) useMove(battlePokemon.value.moves[1]);
                else if (key === 'b') throwBall();
                else if (key === 'p') useBattlePotion();
                else if (key === 'r') attemptFlee();
                return;
            }

            if (activeMenu.value) {
                if (key === 'escape') closeMenu();
                return;
            }

            if (movementDirections[key]) {
                event.preventDefault();
                if (!heldMovementKeys.has(key)) {
                    heldMovementKeys.add(key);
                    executeMovementKey(key);
                    lastHeldMovementAt = performance.now();
                    if (movementFrame === null) movementFrame = requestAnimationFrame(processHeldMovement);
                }
            } else if (event.repeat) return;
            else if (key === 'e' || key === ' ') {
                event.preventDefault();
                interact();
            } else if (key === 'f' && nearbyWild.value) inspectWild(nearbyWild.value);
            else if (key === 't') openMenu('team');
            else if (key === 'x') openMenu('dex');
            else if (key === 'b') openMenu('bag');
            else if (key === 'escape') openMenu('help');
        }

        function handleKeyup(event) {
            heldMovementKeys.delete(event.key.toLowerCase());
        }

        function clearHeldMovement() {
            heldMovementKeys.clear();
            cancelAnimationFrame(movementFrame);
            movementFrame = null;
            stopVirtualMove();
        }

        function flushOnLeave() {
            clearHeldMovement();
            if (party.value.length) saveGame();
        }

        function handleVisibilityChange() {
            if (document.hidden) flushOnLeave();
        }

        watch(settings, () => {
            applyRenderSettings();
            try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.value)); } catch (_) { /* Settings remain usable for this session. */ }
        }, { deep: true });

        watch(pendingImport, value => {
            if (value) {
                importReturnFocus = document.activeElement;
                nextTick(() => document.querySelector('.confirm-import')?.focus());
            } else {
                nextTick(() => importReturnFocus?.focus?.());
            }
        });

        watch([battle, activeMenu], () => {
            const overlayOpen = Boolean(battle.value || activeMenu.value);
            if (overlayOpen) clearHeldMovement();
            world3D?.setActive(!overlayOpen);
        });

        async function enterLandscape() {
            let fullscreenGranted = Boolean(document.fullscreenElement);
            try {
                if (!fullscreenGranted && document.documentElement.requestFullscreen) {
                    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
                    fullscreenGranted = true;
                }
            } catch (error) {
                console.info('浏览器未授予全屏权限:', error);
            }

            try {
                if (window.screen.orientation?.lock) {
                    await window.screen.orientation.lock('landscape');
                }
            } catch (error) {
                console.info('浏览器未授予横屏锁定权限:', error);
            }

            if (window.matchMedia('(orientation: portrait)').matches) {
                showToast(fullscreenGranted ? '请将手机旋转为横向。' : '请关闭竖屏锁定，并横向握持手机。', 3200);
            }
        }

        function handleInstallPrompt(event) {
            event.preventDefault();
            deferredInstallPrompt = event;
            canInstall.value = true;
        }

        async function installApp() {
            if (!deferredInstallPrompt) {
                showToast('可通过浏览器菜单将游戏添加到主屏幕。', 3200);
                return;
            }
            deferredInstallPrompt.prompt();
            const result = await deferredInstallPrompt.userChoice;
            deferredInstallPrompt = null;
            canInstall.value = false;
            if (result.outcome === 'accepted') showToast('安装完成后可从桌面横屏启动。', 3000);
        }

        function updateConnectionStatus() {
            isOnline.value = navigator.onLine;
            if (!isOnline.value) showToast('网络已断开，正在使用离线缓存。', 2600);
        }

        function registerServiceWorker() {
            if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
            navigator.serviceWorker.register('./service-worker.js').catch(error => {
                console.warn('离线服务注册失败:', error);
            });
        }

        function handleServiceWorkerUpdate() {
            if (hadServiceWorker) updateAvailable.value = true;
            hadServiceWorker = true;
        }

        function applyUpdate() {
            if (battle.value) return;
            saveGame();
            if (!saveError.value) location.reload();
        }

        function startVirtualMove(forwardAmount, strafeAmount) {
            stopVirtualMove();
            moveRelative(forwardAmount, strafeAmount);
            virtualMovementTimer = window.setInterval(() => moveRelative(forwardAmount, strafeAmount), 140);
        }

        function stopVirtualMove() {
            if (virtualMovementTimer) window.clearInterval(virtualMovementTimer);
            virtualMovementTimer = null;
        }

        onMounted(() => {
            window.addEventListener('keydown', handleKeydown);
            window.addEventListener('keyup', handleKeyup);
            window.addEventListener('blur', clearHeldMovement);
            window.addEventListener('online', updateConnectionStatus);
            window.addEventListener('offline', updateConnectionStatus);
            window.addEventListener('beforeinstallprompt', handleInstallPrompt);
            window.addEventListener('pagehide', flushOnLeave);
            document.addEventListener('visibilitychange', handleVisibilityChange);
            navigator.serviceWorker?.addEventListener('controllerchange', handleServiceWorkerUpdate);
            applyRenderSettings();
            registerServiceWorker();
            loadGame();
        });

        onBeforeUnmount(() => {
            window.removeEventListener('keydown', handleKeydown);
            window.removeEventListener('keyup', handleKeyup);
            window.removeEventListener('blur', clearHeldMovement);
            window.removeEventListener('online', updateConnectionStatus);
            window.removeEventListener('offline', updateConnectionStatus);
            window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
            window.removeEventListener('pagehide', flushOnLeave);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
            navigator.serviceWorker?.removeEventListener('controllerchange', handleServiceWorkerUpdate);
            cancelAnimationFrame(movementFrame);
            stopVirtualMove();
            window.clearTimeout(saveTimer);
            window.clearTimeout(toastTimer);
            window.clearTimeout(zoneTimer);
            world3D?.destroy();
            battle3D?.destroy();
        });

        return {
            dexSearch, dexType, dexStatus, filteredDexEntries,
            showBattleParty, availableBattleParty, switchBattlePokemon,
            moveEffectiveness, moveEffectLabel, captureChance,
            settings, pendingImport, importInput, saveError, exportSave, previewImport, confirmImport,
            updateAvailable, applyUpdate,
            currentQuest, claimQuestReward, claimedRewards,
            screen,
            player,
            party,
            box,
            inventory,
            coins,
            seenIds,
            caughtIds,
            defeated,
            activeMenu,
            battle,
            wildSpawns,
            toast,
            zoneBanner,
            isMoving,
            saveStatus,
            gameLog,
            selectedDexId,
            confirmReset,
            mapCanvas,
            minimapCanvas,
            battleCanvas,
            renderingError,
            threeReady,
            battle3DReady,
            cameraMode,
            canInstall,
            isOnline,
            currentMap,
            mapTiles,
            mapGridStyle,
            playerGridStyle,
            leadPokemon,
            leadSpecies,
            leadHpPercent,
            caughtCount,
            ownedCount,
            aliveCount,
            lakeUnlocked,
            starterChoices,
            battlePokemon,
            battlePlayerSpecies,
            battleWildSpecies,
            battleMessage,
            dexEntries,
            selectedDexSpecies,
            questProgress,
            questComplete,
            nearbyWild,
            moves,
            species,
            maps,
            typeNames,
            typeColors,
            imageFallback,
            getSpecies,
            getMove,
            pokemonImage,
            hpPercent,
            hpClass,
            expNeeded,
            expPercent,
            formatId,
            tileClass,
            tileLabel,
            chooseStarter,
            movePlayer,
            moveRelative,
            interact,
            startWildEncounter,
            startVirtualMove,
            stopVirtualMove,
            useMove,
            throwBall,
            useBattlePotion,
            attemptFlee,
            finishBattle,
            openMenu,
            closeMenu,
            setLead,
            sendToBox,
            addToParty,
            usePotionOutside,
            buyItem,
            requestReset,
            selectDex,
            inspectWild,
            handleImageError,
            cycleCamera,
            resetCamera,
            enterLandscape,
            installApp
        };
    }
});

window.__POKEMON_GAME__ = pokemonGameApp.mount('#app');
