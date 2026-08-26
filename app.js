const { createApp, ref, computed, onMounted, onBeforeUnmount, nextTick } = Vue;

const POKEMON_LIMIT = 251;
const CACHE_KEY = 'pokedex-data-v3';
const CACHE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const FAVORITES_KEY = 'pokedex-favorites';
const THEME_KEY = 'pokedex-theme';

const chineseNames = Object.freeze({
    1: '妙蛙种子', 2: '妙蛙草', 3: '妙蛙花', 4: '小火龙', 5: '火恐龙', 6: '喷火龙', 7: '杰尼龟', 8: '卡咪龟', 9: '水箭龟', 10: '绿毛虫',
    11: '铁甲蛹', 12: '巴大蝶', 13: '独角虫', 14: '铁壳蛹', 15: '大针蜂', 16: '波波', 17: '比比鸟', 18: '大比鸟', 19: '小拉达', 20: '拉达',
    21: '烈雀', 22: '大嘴雀', 23: '阿柏蛇', 24: '阿柏怪', 25: '皮卡丘', 26: '雷丘', 27: '穿山鼠', 28: '穿山王', 29: '尼多兰', 30: '尼多娜',
    31: '尼多后', 32: '尼多朗', 33: '尼多力诺', 34: '尼多王', 35: '皮皮', 36: '皮可西', 37: '六尾', 38: '九尾', 39: '胖丁', 40: '胖可丁',
    41: '超音蝠', 42: '大嘴蝠', 43: '走路草', 44: '臭臭花', 45: '霸王花', 46: '派拉斯', 47: '派拉斯特', 48: '毛球', 49: '摩鲁蛾', 50: '地鼠',
    51: '三地鼠', 52: '喵喵', 53: '猫老大', 54: '可达鸭', 55: '哥达鸭', 56: '猴怪', 57: '火暴猴', 58: '卡蒂狗', 59: '风速狗', 60: '蚊香蝌蚪',
    61: '蚊香君', 62: '蚊香泳士', 63: '凯西', 64: '勇基拉', 65: '胡地', 66: '腕力', 67: '豪力', 68: '怪力', 69: '喇叭芽', 70: '口呆花',
    71: '大食花', 72: '玛瑙水母', 73: '毒刺水母', 74: '小拳石', 75: '隆隆石', 76: '隆隆岩', 77: '小火马', 78: '烈焰马', 79: '呆呆兽', 80: '呆壳兽',
    81: '小磁怪', 82: '三合一磁怪', 83: '大葱鸭', 84: '嘟嘟', 85: '嘟嘟利', 86: '小海狮', 87: '白海狮', 88: '臭泥', 89: '臭臭泥', 90: '大舌贝',
    91: '刺甲贝', 92: '鬼斯', 93: '鬼斯通', 94: '耿鬼', 95: '大岩蛇', 96: '催眠貘', 97: '引梦貘人', 98: '大钳蟹', 99: '巨钳蟹', 100: '雷电球',
    101: '顽皮雷弹', 102: '蛋蛋', 103: '椰蛋树', 104: '卡拉卡拉', 105: '嘎拉嘎拉', 106: '飞腿郎', 107: '快拳郎', 108: '大舌头', 109: '瓦斯弹', 110: '双弹瓦斯',
    111: '独角犀牛', 112: '钻角犀兽', 113: '吉利蛋', 114: '蔓藤怪', 115: '袋兽', 116: '墨海马', 117: '海刺龙', 118: '角金鱼', 119: '金鱼王', 120: '海星星',
    121: '宝石海星', 122: '魔墙人偶', 123: '飞天螳螂', 124: '迷唇姐', 125: '电击兽', 126: '鸭嘴火兽', 127: '凯罗斯', 128: '肯泰罗', 129: '鲤鱼王', 130: '暴鲤龙',
    131: '拉普拉斯', 132: '百变怪', 133: '伊布', 134: '水伊布', 135: '雷伊布', 136: '火伊布', 137: '多边兽', 138: '菊石兽', 139: '多刺菊石兽', 140: '化石盔',
    141: '镰刀盔', 142: '化石翼龙', 143: '卡比兽', 144: '急冻鸟', 145: '闪电鸟', 146: '火焰鸟', 147: '迷你龙', 148: '哈克龙', 149: '快龙', 150: '超梦', 151: '梦幻',
    152: '菊草叶', 153: '月桂叶', 154: '大竺葵', 155: '火球鼠', 156: '火岩鼠', 157: '火暴兽', 158: '小锯鳄', 159: '蓝鳄', 160: '大力鳄', 161: '尾立',
    162: '大尾立', 163: '咕咕', 164: '猫头夜鹰', 165: '芭瓢虫', 166: '安瓢虫', 167: '圆丝蛛', 168: '阿利多斯', 169: '叉字蝠', 170: '灯笼鱼', 171: '电灯怪',
    172: '皮丘', 173: '皮宝宝', 174: '宝宝丁', 175: '波克比', 176: '波克基古', 177: '天然雀', 178: '天然鸟', 179: '咩利羊', 180: '茸茸羊', 181: '电龙',
    182: '美丽花', 183: '玛力露', 184: '玛力露丽', 185: '胡说树', 186: '蚊香蛙皇', 187: '毽子草', 188: '毽子花', 189: '毽子棉', 190: '长尾怪手', 191: '向日种子',
    192: '向日花怪', 193: '蜻蜻蜓', 194: '乌波', 195: '沼王', 196: '太阳伊布', 197: '月亮伊布', 198: '黑暗鸦', 199: '呆呆王', 200: '梦妖', 201: '未知图腾',
    202: '果然翁', 203: '麒麟奇', 204: '榛果球', 205: '佛烈托斯', 206: '土龙弟弟', 207: '天蝎', 208: '大钢蛇', 209: '布鲁', 210: '布鲁皇', 211: '千针鱼',
    212: '巨钳螳螂', 213: '壶壶', 214: '赫拉克罗斯', 215: '狃拉', 216: '熊宝宝', 217: '圈圈熊', 218: '熔岩虫', 219: '熔岩蜗牛', 220: '小山猪', 221: '长毛猪',
    222: '太阳珊瑚', 223: '铁炮鱼', 224: '章鱼桶', 225: '信使鸟', 226: '巨翅飞鱼', 227: '盔甲鸟', 228: '戴鲁比', 229: '黑鲁加', 230: '刺龙王', 231: '小小象',
    232: '顿甲', 233: '多边兽Ⅱ', 234: '惊角鹿', 235: '图图犬', 236: '巴尔郎', 237: '柯波朗', 238: '迷唇娃', 239: '电击怪', 240: '小鸭嘴龙', 241: '大奶罐',
    242: '幸福蛋', 243: '雷公', 244: '炎帝', 245: '水君', 246: '幼基拉斯', 247: '沙基拉斯', 248: '班基拉斯', 249: '洛奇亚', 250: '凤王', 251: '雪拉比'
});

const typeTranslations = Object.freeze({
    normal: '普通', fire: '火', water: '水', grass: '草', electric: '电', ice: '冰',
    fighting: '格斗', poison: '毒', ground: '地面', flying: '飞行', psychic: '超能力',
    bug: '虫', rock: '岩石', ghost: '幽灵', dragon: '龙', dark: '恶', steel: '钢', fairy: '妖精'
});

const typeColors = Object.freeze({
    normal: '#8f987a', fire: '#ed6b43', water: '#4f8edc', grass: '#64a96b', electric: '#e9ba32',
    ice: '#66b9c2', fighting: '#c04b4b', poison: '#9b62ad', ground: '#c99955', flying: '#8299d4',
    psychic: '#df5d87', bug: '#8da33d', rock: '#a58f58', ghost: '#71669a', dragon: '#6656c7',
    dark: '#625b5a', steel: '#82909e', fairy: '#d77f9d'
});

const statTranslations = Object.freeze({
    hp: '生命值', attack: '攻击', defense: '防御',
    'special-attack': '特攻', 'special-defense': '特防', speed: '速度'
});

const customPokemon = Object.freeze({
    id: 999,
    name: 'Xiao Li',
    chineseName: '小李',
    image: 'xiaoli.jpg',
    types: ['normal', 'fighting'],
    height: 17.5,
    weight: 700,
    stats: [
        { name: 'hp', value: 100 },
        { name: 'attack', value: 120 },
        { name: 'defense', value: 80 },
        { name: 'special-attack', value: 60 },
        { name: 'special-defense', value: 80 },
        { name: 'speed', value: 110 }
    ]
});

const imageFallback = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240">
        <circle cx="120" cy="120" r="72" fill="#f2f3f6" stroke="#c9cdd6" stroke-width="7"/>
        <path d="M48 116h144" stroke="#c9cdd6" stroke-width="9"/>
        <circle cx="120" cy="120" r="22" fill="#fff" stroke="#c9cdd6" stroke-width="7"/>
        <path d="M53 92a72 72 0 0 1 134 0" fill="#ea555b"/>
    </svg>
`)}`;

const readFavorites = () => {
    try {
        const stored = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]');
        return new Set(Array.isArray(stored) ? stored.filter(Number.isFinite) : []);
    } catch (_) {
        return new Set();
    }
};

const readCache = () => {
    try {
        const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
        const isFresh = cached && Date.now() - cached.timestamp < CACHE_MAX_AGE;
        const isComplete = Array.isArray(cached?.pokemon) && cached.pokemon.length === POKEMON_LIMIT;
        return isFresh && isComplete ? cached.pokemon : null;
    } catch (_) {
        return null;
    }
};

const fetchJson = async (url, attempts = 2) => {
    let lastError;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 15000);

        try {
            const response = await fetch(url, { signal: controller.signal });
            if (!response.ok) throw new Error(`请求失败（HTTP ${response.status}）`);
            return await response.json();
        } catch (error) {
            lastError = error;
            if (attempt + 1 < attempts) {
                await new Promise(resolve => window.setTimeout(resolve, 350 * (attempt + 1)));
            }
        } finally {
            window.clearTimeout(timeout);
        }
    }

    throw lastError;
};

createApp({
    setup() {
        const pokemonList = ref([customPokemon]);
        const loading = ref(true);
        const loadError = ref('');
        const failedCount = ref(0);
        const searchQuery = ref('');
        const selectedType = ref('all');
        const selectedGeneration = ref('all');
        const sortBy = ref('id-asc');
        const showFavoritesOnly = ref(false);
        const favorites = ref(readFavorites());
        const selectedPokemon = ref(null);
        const theme = ref(document.documentElement.dataset.theme || 'light');
        const showBackToTop = ref(false);
        const searchInput = ref(null);
        const dialogPanel = ref(null);
        let activeLoadId = 0;
        let lastFocusedElement = null;

        const generations = Object.freeze([
            { value: 'all', label: '全部世代' },
            { value: '1', label: '第一世代' },
            { value: '2', label: '第二世代' },
            { value: 'custom', label: '特别收录' }
        ]);

        const pokemonTypes = Object.entries(typeTranslations).map(([name, displayName]) => ({
            name,
            displayName,
            color: typeColors[name]
        }));

        const officialCount = computed(() => pokemonList.value.filter(pokemon => pokemon.id <= POKEMON_LIMIT).length);
        const loadProgress = computed(() => Math.round((officialCount.value / POKEMON_LIMIT) * 100));

        const statTotal = pokemon => pokemon.stats.reduce((sum, stat) => sum + Number(stat.value || 0), 0);
        const statValue = (pokemon, name) => pokemon.stats.find(stat => stat.name === name)?.value || 0;

        const matchesGeneration = pokemon => {
            if (selectedGeneration.value === 'all') return true;
            if (selectedGeneration.value === 'custom') return pokemon.id > POKEMON_LIMIT;
            if (selectedGeneration.value === '1') return pokemon.id >= 1 && pokemon.id <= 151;
            return pokemon.id >= 152 && pokemon.id <= POKEMON_LIMIT;
        };

        const filteredPokemon = computed(() => {
            const rawQuery = searchQuery.value.trim();
            const normalizedQuery = rawQuery.toLocaleLowerCase().replace(/^#/, '');
            const isNumberQuery = /^\d+$/.test(normalizedQuery);

            const result = pokemonList.value.filter(pokemon => {
                const matchesSearch = !normalizedQuery || (isNumberQuery
                    ? String(pokemon.id) === String(Number(normalizedQuery))
                    : pokemon.name.toLocaleLowerCase().includes(normalizedQuery)
                        || pokemon.chineseName.includes(rawQuery));
                const matchesType = selectedType.value === 'all' || pokemon.types.includes(selectedType.value);
                const matchesFavorite = !showFavoritesOnly.value || favorites.value.has(pokemon.id);
                return matchesSearch && matchesType && matchesGeneration(pokemon) && matchesFavorite;
            });

            const compareById = (a, b) => a.id - b.id;
            const comparators = {
                'id-asc': compareById,
                'id-desc': (a, b) => b.id - a.id,
                name: (a, b) => a.chineseName.localeCompare(b.chineseName, 'zh-CN') || compareById(a, b),
                'total-desc': (a, b) => statTotal(b) - statTotal(a) || compareById(a, b),
                'attack-desc': (a, b) => statValue(b, 'attack') - statValue(a, 'attack') || compareById(a, b),
                'speed-desc': (a, b) => statValue(b, 'speed') - statValue(a, 'speed') || compareById(a, b)
            };

            return result.sort(comparators[sortBy.value] || compareById);
        });

        const hasActiveFilters = computed(() => Boolean(
            searchQuery.value
            || selectedType.value !== 'all'
            || selectedGeneration.value !== 'all'
            || showFavoritesOnly.value
            || sortBy.value !== 'id-asc'
        ));

        const toPokemon = details => ({
            id: details.id,
            name: details.name,
            chineseName: chineseNames[details.id] || details.name,
            image: details.sprites?.other?.['official-artwork']?.front_default || details.sprites?.front_default || imageFallback,
            types: details.types.map(item => item.type.name),
            height: details.height,
            weight: details.weight,
            stats: details.stats.map(item => ({ name: item.stat.name, value: item.base_stat }))
        });

        const fetchPokemon = async (forceRefresh = false) => {
            const loadId = ++activeLoadId;
            loading.value = true;
            loadError.value = '';
            failedCount.value = 0;

            try {
                if (!forceRefresh) {
                    const cachedPokemon = readCache();
                    if (cachedPokemon) {
                        pokemonList.value = [customPokemon, ...cachedPokemon];
                        return;
                    }
                }

                pokemonList.value = [customPokemon];
                const listData = await fetchJson(`https://pokeapi.co/api/v2/pokemon?limit=${POKEMON_LIMIT}`);
                if (loadId !== activeLoadId) return;

                let cursor = 0;
                const loadedPokemon = [];
                const workers = Array.from({ length: 10 }, async () => {
                    while (cursor < listData.results.length) {
                        const itemIndex = cursor;
                        cursor += 1;
                        const item = listData.results[itemIndex];

                        try {
                            const details = await fetchJson(item.url);
                            if (loadId !== activeLoadId) return;
                            const pokemon = toPokemon(details);
                            loadedPokemon.push(pokemon);
                            pokemonList.value = [...pokemonList.value, pokemon];
                        } catch (error) {
                            if (loadId === activeLoadId) failedCount.value += 1;
                            console.warn(`无法载入 ${item.name}:`, error);
                        }
                    }
                });

                await Promise.all(workers);
                if (loadId !== activeLoadId) return;

                loadedPokemon.sort((a, b) => a.id - b.id);
                if (loadedPokemon.length === POKEMON_LIMIT) {
                    try {
                        localStorage.setItem(CACHE_KEY, JSON.stringify({ timestamp: Date.now(), pokemon: loadedPokemon }));
                    } catch (error) {
                        console.warn('图鉴缓存写入失败:', error);
                    }
                } else {
                    loadError.value = `有 ${failedCount.value} 只宝可梦的资料加载失败，可点击重新加载继续尝试。`;
                }
            } catch (error) {
                if (loadId === activeLoadId) {
                    const reason = error?.name === 'AbortError' ? '连接超时' : (error?.message || '未知错误');
                    loadError.value = `无法连接 PokéAPI：${reason}。请检查网络后重试。`;
                }
                console.error('图鉴载入失败:', error);
            } finally {
                if (loadId === activeLoadId) loading.value = false;
            }
        };

        const refreshData = () => {
            try {
                localStorage.removeItem(CACHE_KEY);
            } catch (_) {}
            fetchPokemon(true);
        };

        const isFavorite = id => favorites.value.has(id);

        const toggleFavorite = id => {
            const updated = new Set(favorites.value);
            if (updated.has(id)) updated.delete(id);
            else updated.add(id);
            favorites.value = updated;

            try {
                localStorage.setItem(FAVORITES_KEY, JSON.stringify([...updated]));
            } catch (error) {
                console.warn('收藏记录保存失败:', error);
            }
        };

        const resetFilters = () => {
            searchQuery.value = '';
            selectedType.value = 'all';
            selectedGeneration.value = 'all';
            sortBy.value = 'id-asc';
            showFavoritesOnly.value = false;
        };

        const showDetail = async pokemon => {
            lastFocusedElement = document.activeElement;
            selectedPokemon.value = pokemon;
            document.body.style.overflow = 'hidden';
            await nextTick();
            dialogPanel.value?.focus();
        };

        const closeDetail = async () => {
            selectedPokemon.value = null;
            document.body.style.overflow = '';
            await nextTick();
            lastFocusedElement?.focus?.();
        };

        const navigateDetail = direction => {
            if (!selectedPokemon.value || filteredPokemon.value.length < 2) return;
            const currentIndex = filteredPokemon.value.findIndex(pokemon => pokemon.id === selectedPokemon.value.id);
            const safeIndex = currentIndex < 0 ? 0 : currentIndex;
            const nextIndex = (safeIndex + direction + filteredPokemon.value.length) % filteredPokemon.value.length;
            selectedPokemon.value = filteredPokemon.value[nextIndex];
        };

        const showRandomPokemon = () => {
            const candidates = filteredPokemon.value.length ? filteredPokemon.value : pokemonList.value;
            if (!candidates.length) return;
            showDetail(candidates[Math.floor(Math.random() * candidates.length)]);
        };

        const focusSearch = () => {
            searchInput.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            window.setTimeout(() => searchInput.value?.focus(), 350);
        };

        const toggleTheme = () => {
            theme.value = theme.value === 'dark' ? 'light' : 'dark';
            document.documentElement.dataset.theme = theme.value;
            try {
                localStorage.setItem(THEME_KEY, theme.value);
            } catch (_) {}
        };

        const handleKeydown = event => {
            const target = event.target;
            const isEditing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;

            if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
                event.preventDefault();
                focusSearch();
                return;
            }

            if (event.key === '/' && !isEditing && !selectedPokemon.value) {
                event.preventDefault();
                focusSearch();
                return;
            }

            if (!selectedPokemon.value) return;
            if (event.key === 'Escape') closeDetail();
            if (event.key === 'ArrowLeft') navigateDetail(-1);
            if (event.key === 'ArrowRight') navigateDetail(1);
        };

        const handleScroll = () => {
            showBackToTop.value = window.scrollY > 700;
        };

        const handleImageError = event => {
            if (event.currentTarget.src !== imageFallback) event.currentTarget.src = imageFallback;
        };

        const formatId = id => String(id).padStart(3, '0');
        const generationName = id => id > POKEMON_LIMIT ? '特别收录' : (id <= 151 ? '第一世代' : '第二世代');
        const shortGeneration = id => id > POKEMON_LIMIT ? 'EX' : (id <= 151 ? 'GEN I' : 'GEN II');
        const formatMeasurement = value => new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(value);
        const formatHeight = height => `${formatMeasurement(Number(height) / 10)} m`;
        const formatWeight = weight => `${formatMeasurement(Number(weight) / 10)} kg`;
        const statPercent = value => Math.min(100, Math.max(3, (Number(value) / 180) * 100));
        const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' });

        onMounted(() => {
            window.addEventListener('keydown', handleKeydown);
            window.addEventListener('scroll', handleScroll, { passive: true });
            fetchPokemon();
        });

        onBeforeUnmount(() => {
            activeLoadId += 1;
            window.removeEventListener('keydown', handleKeydown);
            window.removeEventListener('scroll', handleScroll);
            document.body.style.overflow = '';
        });

        return {
            pokemonList,
            loading,
            loadError,
            searchQuery,
            selectedType,
            selectedGeneration,
            sortBy,
            showFavoritesOnly,
            favorites,
            selectedPokemon,
            theme,
            showBackToTop,
            searchInput,
            dialogPanel,
            generations,
            pokemonTypes,
            typeTranslations,
            typeColors,
            statTranslations,
            imageFallback,
            officialCount,
            loadProgress,
            filteredPokemon,
            hasActiveFilters,
            statTotal,
            refreshData,
            isFavorite,
            toggleFavorite,
            resetFilters,
            showDetail,
            closeDetail,
            navigateDetail,
            showRandomPokemon,
            focusSearch,
            toggleTheme,
            handleImageError,
            formatId,
            generationName,
            shortGeneration,
            formatHeight,
            formatWeight,
            statPercent,
            scrollToTop
        };
    }
}).mount('#app');
