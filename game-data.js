(function () {
    const moves = {
        tackle: { id: 'tackle', name: '撞击', type: 'normal', power: 40, accuracy: 1, description: '用身体撞向对手。' },
        quickAttack: { id: 'quickAttack', name: '电光一闪', type: 'normal', power: 45, accuracy: 1, priority: 1, description: '以迅雷不及掩耳之势攻击。' },
        scratch: { id: 'scratch', name: '抓', type: 'normal', power: 40, accuracy: 1, description: '用利爪攻击对手。' },
        vineWhip: { id: 'vineWhip', name: '藤鞭', type: 'grass', power: 45, accuracy: 1, description: '挥动藤蔓抽打对手。' },
        razorLeaf: { id: 'razorLeaf', name: '飞叶快刀', type: 'grass', power: 55, accuracy: 0.95, description: '发射锋利的叶片。' },
        ember: { id: 'ember', name: '火花', type: 'fire', power: 40, accuracy: 1, description: '向对手发射小型火焰。' },
        flameWheel: { id: 'flameWheel', name: '蓄能焰袭', type: 'fire', power: 55, accuracy: 0.95, description: '披着火焰冲向对手。' },
        waterGun: { id: 'waterGun', name: '水枪', type: 'water', power: 40, accuracy: 1, description: '猛烈喷射水流。' },
        aquaJet: { id: 'aquaJet', name: '水流喷射', type: 'water', power: 50, accuracy: 1, priority: 1, description: '覆盖水流高速突进。' },
        thunderShock: { id: 'thunderShock', name: '电击', type: 'electric', power: 40, accuracy: 1, description: '放出电流攻击对手。' },
        bugBite: { id: 'bugBite', name: '虫咬', type: 'bug', power: 45, accuracy: 1, description: '用锋利的牙齿啃咬。' },
        poisonSting: { id: 'poisonSting', name: '毒针', type: 'poison', power: 38, accuracy: 1, description: '射出带毒的尖针。' },
        gust: { id: 'gust', name: '起风', type: 'flying', power: 40, accuracy: 1, description: '卷起强风攻击。' },
        confusion: { id: 'confusion', name: '念力', type: 'psychic', power: 50, accuracy: 0.95, description: '用微弱念力攻击对手。' },
        lowKick: { id: 'lowKick', name: '踢倒', type: 'fighting', power: 50, accuracy: 0.95, description: '瞄准对手下盘攻击。' },
        rockThrow: { id: 'rockThrow', name: '落石', type: 'rock', power: 50, accuracy: 0.9, description: '投掷石块攻击对手。' },
        mudSlap: { id: 'mudSlap', name: '掷泥', type: 'ground', power: 40, accuracy: 1, description: '将泥块投向对手。' },
        bite: { id: 'bite', name: '咬住', type: 'dark', power: 50, accuracy: 1, description: '用尖锐牙齿咬住对手。' },
        lick: { id: 'lick', name: '舌舔', type: 'ghost', power: 40, accuracy: 1, description: '用长舌攻击对手。' },
        iceShard: { id: 'iceShard', name: '冰砾', type: 'ice', power: 45, accuracy: 1, priority: 1, description: '瞬间制造冰块攻击。' },
        dragonBreath: { id: 'dragonBreath', name: '龙息', type: 'dragon', power: 60, accuracy: 0.92, description: '吹出强烈的龙之气息。' },
        fairyWind: { id: 'fairyWind', name: '妖精之风', type: 'fairy', power: 45, accuracy: 1, description: '刮起蕴含妖精力量的风。' },
        metalClaw: { id: 'metalClaw', name: '金属爪', type: 'steel', power: 50, accuracy: 0.95, description: '用钢铁般的爪子攻击。' },
        splash: { id: 'splash', name: '水溅跃', type: 'water', power: 15, accuracy: 1, description: '努力地蹦跳，偶尔也有点用。' }
    };

    const species = {
        1: { id: 1, name: '妙蛙种子', english: 'Bulbasaur', types: ['grass', 'poison'], base: { hp: 45, attack: 49, defense: 49, speed: 45 }, moves: ['tackle', 'vineWhip'], catchRate: 0.3, habitat: '青叶镇' },
        4: { id: 4, name: '小火龙', english: 'Charmander', types: ['fire'], base: { hp: 39, attack: 52, defense: 43, speed: 65 }, moves: ['scratch', 'ember'], catchRate: 0.3, habitat: '青叶镇' },
        7: { id: 7, name: '杰尼龟', english: 'Squirtle', types: ['water'], base: { hp: 44, attack: 48, defense: 65, speed: 43 }, moves: ['tackle', 'waterGun'], catchRate: 0.3, habitat: '青叶镇' },
        10: { id: 10, name: '绿毛虫', english: 'Caterpie', types: ['bug'], base: { hp: 45, attack: 30, defense: 35, speed: 45 }, moves: ['tackle', 'bugBite'], catchRate: 0.62, habitat: '常青森林' },
        13: { id: 13, name: '独角虫', english: 'Weedle', types: ['bug', 'poison'], base: { hp: 40, attack: 35, defense: 30, speed: 50 }, moves: ['bugBite', 'poisonSting'], catchRate: 0.62, habitat: '常青森林' },
        16: { id: 16, name: '波波', english: 'Pidgey', types: ['normal', 'flying'], base: { hp: 40, attack: 45, defense: 40, speed: 56 }, moves: ['tackle', 'gust'], catchRate: 0.55, habitat: '青叶镇' },
        19: { id: 19, name: '小拉达', english: 'Rattata', types: ['normal'], base: { hp: 30, attack: 56, defense: 35, speed: 72 }, moves: ['tackle', 'quickAttack'], catchRate: 0.58, habitat: '青叶镇' },
        25: { id: 25, name: '皮卡丘', english: 'Pikachu', types: ['electric'], base: { hp: 35, attack: 55, defense: 40, speed: 90 }, moves: ['quickAttack', 'thunderShock'], catchRate: 0.27, habitat: '常青森林' },
        29: { id: 29, name: '尼多兰', english: 'Nidoran-f', types: ['poison'], base: { hp: 55, attack: 47, defense: 52, speed: 41 }, moves: ['scratch', 'poisonSting'], catchRate: 0.48, habitat: '青叶镇' },
        32: { id: 32, name: '尼多朗', english: 'Nidoran-m', types: ['poison'], base: { hp: 46, attack: 57, defense: 40, speed: 50 }, moves: ['tackle', 'poisonSting'], catchRate: 0.48, habitat: '青叶镇' },
        35: { id: 35, name: '皮皮', english: 'Clefairy', types: ['fairy'], base: { hp: 70, attack: 45, defense: 48, speed: 35 }, moves: ['tackle', 'fairyWind'], catchRate: 0.3, habitat: '月见湖畔' },
        41: { id: 41, name: '超音蝠', english: 'Zubat', types: ['poison', 'flying'], base: { hp: 40, attack: 45, defense: 35, speed: 55 }, moves: ['gust', 'poisonSting'], catchRate: 0.55, habitat: '月见湖畔' },
        43: { id: 43, name: '走路草', english: 'Oddish', types: ['grass', 'poison'], base: { hp: 45, attack: 50, defense: 55, speed: 30 }, moves: ['tackle', 'vineWhip'], catchRate: 0.5, habitat: '常青森林' },
        46: { id: 46, name: '派拉斯', english: 'Paras', types: ['bug', 'grass'], base: { hp: 35, attack: 70, defense: 55, speed: 25 }, moves: ['bugBite', 'vineWhip'], catchRate: 0.48, habitat: '常青森林' },
        48: { id: 48, name: '毛球', english: 'Venonat', types: ['bug', 'poison'], base: { hp: 60, attack: 55, defense: 50, speed: 45 }, moves: ['bugBite', 'poisonSting'], catchRate: 0.44, habitat: '常青森林' },
        54: { id: 54, name: '可达鸭', english: 'Psyduck', types: ['water'], base: { hp: 50, attack: 52, defense: 48, speed: 55 }, moves: ['scratch', 'waterGun'], catchRate: 0.42, habitat: '月见湖畔' },
        60: { id: 60, name: '蚊香蝌蚪', english: 'Poliwag', types: ['water'], base: { hp: 40, attack: 50, defense: 40, speed: 90 }, moves: ['tackle', 'waterGun'], catchRate: 0.5, habitat: '月见湖畔' },
        63: { id: 63, name: '凯西', english: 'Abra', types: ['psychic'], base: { hp: 25, attack: 20, defense: 15, speed: 90 }, moves: ['tackle', 'confusion'], catchRate: 0.24, habitat: '常青森林' },
        66: { id: 66, name: '腕力', english: 'Machop', types: ['fighting'], base: { hp: 70, attack: 80, defense: 50, speed: 35 }, moves: ['tackle', 'lowKick'], catchRate: 0.38, habitat: '月见湖畔' },
        74: { id: 74, name: '小拳石', english: 'Geodude', types: ['rock', 'ground'], base: { hp: 40, attack: 80, defense: 100, speed: 20 }, moves: ['rockThrow', 'mudSlap'], catchRate: 0.4, habitat: '月见湖畔' },
        79: { id: 79, name: '呆呆兽', english: 'Slowpoke', types: ['water', 'psychic'], base: { hp: 90, attack: 65, defense: 65, speed: 15 }, moves: ['waterGun', 'confusion'], catchRate: 0.35, habitat: '月见湖畔' },
        92: { id: 92, name: '鬼斯', english: 'Gastly', types: ['ghost', 'poison'], base: { hp: 30, attack: 35, defense: 30, speed: 80 }, moves: ['lick', 'poisonSting'], catchRate: 0.28, habitat: '常青森林' },
        123: { id: 123, name: '飞天螳螂', english: 'Scyther', types: ['bug', 'flying'], base: { hp: 70, attack: 110, defense: 80, speed: 105 }, moves: ['bugBite', 'gust'], catchRate: 0.12, habitat: '常青森林' },
        129: { id: 129, name: '鲤鱼王', english: 'Magikarp', types: ['water'], base: { hp: 20, attack: 10, defense: 55, speed: 80 }, moves: ['splash', 'tackle'], catchRate: 0.65, habitat: '月见湖畔' },
        131: { id: 131, name: '拉普拉斯', english: 'Lapras', types: ['water', 'ice'], base: { hp: 130, attack: 85, defense: 80, speed: 60 }, moves: ['waterGun', 'iceShard'], catchRate: 0.1, habitat: '月见湖畔' },
        133: { id: 133, name: '伊布', english: 'Eevee', types: ['normal'], base: { hp: 55, attack: 55, defense: 50, speed: 55 }, moves: ['tackle', 'quickAttack'], catchRate: 0.22, habitat: '青叶镇' },
        147: { id: 147, name: '迷你龙', english: 'Dratini', types: ['dragon'], base: { hp: 41, attack: 64, defense: 45, speed: 50 }, moves: ['tackle', 'dragonBreath'], catchRate: 0.1, habitat: '月见湖畔' },
        152: { id: 152, name: '菊草叶', english: 'Chikorita', types: ['grass'], base: { hp: 45, attack: 49, defense: 65, speed: 45 }, moves: ['tackle', 'razorLeaf'], catchRate: 0.2, habitat: '常青森林' },
        155: { id: 155, name: '火球鼠', english: 'Cyndaquil', types: ['fire'], base: { hp: 39, attack: 52, defense: 43, speed: 65 }, moves: ['tackle', 'flameWheel'], catchRate: 0.18, habitat: '常青森林' },
        158: { id: 158, name: '小锯鳄', english: 'Totodile', types: ['water'], base: { hp: 50, attack: 65, defense: 64, speed: 43 }, moves: ['scratch', 'aquaJet'], catchRate: 0.18, habitat: '月见湖畔' },
        175: { id: 175, name: '波克比', english: 'Togepi', types: ['fairy'], base: { hp: 35, attack: 20, defense: 65, speed: 20 }, moves: ['tackle', 'fairyWind'], catchRate: 0.2, habitat: '青叶镇' },
        999: { id: 999, name: '小李', english: 'Xiao Li', types: ['normal', 'fighting'], base: { hp: 100, attack: 120, defense: 80, speed: 110 }, moves: ['quickAttack', 'lowKick'], catchRate: 0.03, habitat: '未知区域', customImage: 'xiaoli.jpg' }
    };

    const createOpenWorldMap = encounterGroups => {
        const width = 60;
        const height = 44;
        const grid = Array.from({ length: height }, () => Array(width).fill('G'));

        for (let x = 0; x < width; x += 1) {
            grid[0][x] = 'T';
            grid[height - 1][x] = 'T';
        }
        for (let y = 0; y < height; y += 1) {
            grid[y][0] = 'T';
            grid[y][width - 1] = 'T';
        }

        // Western forest, with several natural passages kept open.
        for (let y = 1; y <= 21; y += 1) {
            for (let x = 1; x <= 23; x += 1) {
                if ((x * 7 + y * 5) % 11 < 3 && x !== 11 && y !== 12) grid[y][x] = 'T';
            }
        }

        // Eastern lake and its flower-covered shoreline.
        for (let y = 1; y <= 23; y += 1) {
            for (let x = 41; x <= 58; x += 1) {
                const lakeDistance = ((x - 51) ** 2) / 75 + ((y - 12) ** 2) / 50
                    + Math.sin(x * 1.17 + y * 0.73) * 0.045;
                if (lakeDistance <= 1) grid[y][x] = 'W';
                else if (lakeDistance <= 1.42) grid[y][x] = 'F';
            }
        }

        // Main roads and the central settlement.
        for (let y = 1; y < height - 1; y += 1) {
            const roadCenterX = 29 + Math.round(Math.sin(y * 0.31) * 1.8);
            for (let offset = -1; offset <= 1; offset += 1) grid[y][roadCenterX + offset] = '.';
        }
        for (let x = 1; x < width - 1; x += 1) {
            const roadCenterY = 22 + Math.round(Math.sin(x * 0.22) * 1.8);
            for (let offset = -1; offset <= 1; offset += 1) grid[roadCenterY + offset][x] = '.';
        }
        for (let y = 16; y <= 29; y += 1) {
            for (let x = 23; x <= 36; x += 1) grid[y][x] = '.';
        }
        grid[19][29] = 'H';
        grid[24][30] = 'S';

        // Scattered flowers make the southern meadow easier to recognize.
        for (let y = 29; y < height - 1; y += 1) {
            for (let x = 2; x < width - 2; x += 1) {
                if (grid[y][x] === 'G' && (x * 3 + y * 7) % 17 === 0) grid[y][x] = 'F';
            }
        }

        return {
            id: 'world',
            name: '翡翠原野',
            subtitle: '城镇、森林与湖泊相连的开放世界',
            theme: 'meadow',
            width,
            tiles: grid.map(row => row.join('')),
            portals: {},
            encounters: [...encounterGroups.meadow, ...encounterGroups.forest, ...encounterGroups.lake],
            spawnAreas: [
                { id: 'forest', name: '古木林地', bounds: [1, 1, 23, 21], count: 16, encounters: encounterGroups.forest },
                { id: 'lake', name: '镜月湖岸', bounds: [41, 1, 58, 23], count: 14, encounters: encounterGroups.lake },
                { id: 'meadow', name: '风语草甸', bounds: [2, 29, 57, 42], count: 20, encounters: encounterGroups.meadow }
            ]
        };
    };

    const legacyMaps = {
        town: {
            id: 'town', name: '青叶镇', subtitle: '微风吹拂的起点', theme: 'meadow', width: 14,
            tiles: [
                'TTTTTTTTTTTTTT',
                'TGGGGG..GGGGPT',
                'TGGFGG..GGGGGT',
                'TGGGGG..GGGGGT',
                'T......H.....T',
                'T......S.....T',
                'TGGGGG..GGGGGT',
                'TGGFGG..GGFGGT',
                'TPGGGG..GGGGGT',
                'TTTTTTTTTTTTTT'
            ],
            portals: {
                '12,1': { zone: 'forest', x: 2, y: 1, label: '前往常青森林' },
                '1,8': { zone: 'lake', x: 2, y: 8, label: '前往月见湖畔', requiresCaught: 3 }
            },
            encounters: [
                { id: 16, weight: 24, levels: [2, 4] }, { id: 19, weight: 23, levels: [2, 4] },
                { id: 10, weight: 18, levels: [2, 3] }, { id: 43, weight: 14, levels: [3, 4] },
                { id: 29, weight: 8, levels: [3, 5] }, { id: 32, weight: 8, levels: [3, 5] },
                { id: 133, weight: 3, levels: [4, 6] }, { id: 175, weight: 2, levels: [4, 6] }
            ]
        },
        forest: {
            id: 'forest', name: '常青森林', subtitle: '虫鸣与树影的迷宫', theme: 'forest', width: 14,
            tiles: [
                'TTTTTTTTTTTTTT',
                'TPGGGGTTGGGGGT',
                'TGGGTGTTGFGGGT',
                'TGTGGGGGGGGTGT',
                'TGGGTTGGTTGGGT',
                'TGGGGGGGGGGGGT',
                'TGTTGGFFGGTTGT',
                'TGGGGGGGGGGGGT',
                'TGGGGGTTGGGGPT',
                'TTTTTTTTTTTTTT'
            ],
            portals: {
                '1,1': { zone: 'town', x: 11, y: 1, label: '返回青叶镇' },
                '12,8': { zone: 'lake', x: 11, y: 1, label: '前往月见湖畔', requiresCaught: 3 }
            },
            encounters: [
                { id: 10, weight: 22, levels: [3, 6] }, { id: 13, weight: 20, levels: [3, 6] },
                { id: 43, weight: 16, levels: [4, 7] }, { id: 46, weight: 12, levels: [4, 7] },
                { id: 48, weight: 10, levels: [5, 8] }, { id: 41, weight: 8, levels: [4, 7] },
                { id: 25, weight: 6, levels: [5, 8] }, { id: 63, weight: 3, levels: [6, 9] },
                { id: 92, weight: 2, levels: [7, 10] }, { id: 123, weight: 1, levels: [9, 12] },
                { id: 999, weight: 0.15, levels: [15, 15] }
            ]
        },
        lake: {
            id: 'lake', name: '月见湖畔', subtitle: '月光停驻的水岸', theme: 'lake', width: 14,
            tiles: [
                'TTTTTTTTTTTTTT',
                'TGGGGG..GGGGPT',
                'TGWWWG..GWWWGT',
                'TGWWWG..GWWWGT',
                'TGGGGG..GGGGGT',
                'T......H.....T',
                'TGGGGG..GGGGGT',
                'TGGWWW..WWWGGT',
                'TPGGGG..GGGGGT',
                'TTTTTTTTTTTTTT'
            ],
            portals: {
                '12,1': { zone: 'forest', x: 11, y: 8, label: '返回常青森林' },
                '1,8': { zone: 'town', x: 2, y: 8, label: '返回青叶镇' }
            },
            encounters: [
                { id: 129, weight: 22, levels: [4, 7] }, { id: 54, weight: 18, levels: [5, 8] },
                { id: 60, weight: 17, levels: [5, 8] }, { id: 41, weight: 12, levels: [5, 8] },
                { id: 79, weight: 10, levels: [6, 9] }, { id: 74, weight: 9, levels: [6, 9] },
                { id: 35, weight: 5, levels: [7, 10] }, { id: 66, weight: 3, levels: [7, 10] },
                { id: 158, weight: 2, levels: [8, 11] }, { id: 147, weight: 1, levels: [10, 13] },
                { id: 131, weight: 1, levels: [11, 14] }
            ]
        }
    };

    const maps = {
        world: createOpenWorldMap({
            meadow: legacyMaps.town.encounters,
            forest: legacyMaps.forest.encounters,
            lake: legacyMaps.lake.encounters
        })
    };

    const typeNames = {
        normal: '普通', fire: '火', water: '水', electric: '电', grass: '草', ice: '冰',
        fighting: '格斗', poison: '毒', ground: '地面', flying: '飞行', psychic: '超能力',
        bug: '虫', rock: '岩石', ghost: '幽灵', dragon: '龙', dark: '恶', steel: '钢', fairy: '妖精'
    };

    const typeColors = {
        normal: '#87907a', fire: '#ef6946', water: '#4f8ee8', electric: '#e9b72d', grass: '#57a667',
        ice: '#64bac3', fighting: '#c24b4c', poison: '#9a5cab', ground: '#c99855', flying: '#7d97d5',
        psychic: '#e05c88', bug: '#8aa33b', rock: '#a48c52', ghost: '#6e639a', dragon: '#6653c7',
        dark: '#625a59', steel: '#81909d', fairy: '#d97d9d'
    };

    const typeChart = {
        normal: { rock: 0.5, ghost: 0, steel: 0.5 },
        fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
        water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
        electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
        grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
        ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
        fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
        poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
        ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
        flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
        psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
        bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
        rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
        ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
        dragon: { dragon: 2, steel: 0.5, fairy: 0 },
        dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
        steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
        fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 }
    };

    window.POKEMON_GAME_DATA = Object.freeze({ moves, species, maps, typeNames, typeColors, typeChart });
})();
