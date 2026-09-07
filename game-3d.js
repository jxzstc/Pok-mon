(function () {
    if (!window.THREE) {
        window.PokemonWorld3D = null;
        window.PokemonBattle3D = null;
        return;
    }

    const T = window.THREE;
    const THEME = {
        meadow: {
            sky: 0xcce7c3, fog: 0xcce7c3, ground: 0x86bd68, groundAlt: 0x99cb76,
            path: 0xd9c48a, water: 0x55a6c9, tree: 0x2f7745, treeLight: 0x4b9860
        },
        forest: {
            sky: 0x8fbd83, fog: 0x769e70, ground: 0x5d9953, groundAlt: 0x70aa62,
            path: 0xbba873, water: 0x468eac, tree: 0x195a35, treeLight: 0x347b48
        },
        lake: {
            sky: 0xb9dddd, fog: 0xa4d0ce, ground: 0x7daf69, groundAlt: 0x91c17a,
            path: 0xd1c08d, water: 0x438fb9, tree: 0x286d47, treeLight: 0x478b5c
        }
    };

    const MOVE_EFFECT_COLORS = {
        normal: 0xf4f1df, fire: 0xff5a24, water: 0x3aaeff, electric: 0xffe13a,
        grass: 0x50d66b, ice: 0x8de9ff, fighting: 0xff8448, poison: 0xb45be0,
        ground: 0xc98a43, flying: 0xb6e4ff, psychic: 0xff63b6, bug: 0xa8d94b,
        rock: 0xc6ad6c, ghost: 0x8f6de2, dragon: 0x7657ff, dark: 0x665b73,
        steel: 0xc8d8e0, fairy: 0xff8ac8
    };

    const disposeObject = (root, extraMaterials = [], extraTextures = []) => {
        const geometries = new Set();
        const materials = new Set(extraMaterials.filter(Boolean));
        const textures = new Set(extraTextures.filter(Boolean));
        root.traverse(object => {
            object.userData.disposed = true;
            if (object.geometry && !object.isSprite) geometries.add(object.geometry);
            if (object.material) {
                const entries = Array.isArray(object.material) ? object.material : [object.material];
                entries.forEach(material => materials.add(material));
            }
            // InstancedMesh owns GPU buffers in addition to its geometry.
            if (object.isInstancedMesh) object.dispose();
            if (object.shadow) object.shadow.dispose();
        });
        materials.forEach(material => {
            Object.values(material).forEach(value => {
                if (value?.isTexture) textures.add(value);
            });
            material.dispose();
        });
        geometries.forEach(geometry => geometry.dispose());
        textures.forEach(texture => texture.dispose());
    };

    class PokemonSceneRenderer {
        constructor(canvas) {
            if (!canvas) throw new Error('3D canvas is missing');
            this.canvas = canvas;
            this.destroyed = false;
            this.active = true;
            this.inViewport = true;
            this.frame = null;
            this.lastRenderAt = null;
            this.animationTime = 0;
            this.deltaSeconds = 1 / 60;
            this.reducedMotionOverride = null;
        }

        startRendering() {
            this.animate = this.animate.bind(this);
            this.renderingStarted = true;
            this.motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
            this.onMotionPreferenceChange = () => {
                if (this.reducedMotionOverride === null) this.reducedMotion = !!this.motionPreference?.matches;
            };
            this.onMotionPreferenceChange();
            this.motionPreference?.addEventListener?.('change', this.onMotionPreferenceChange);
            this.onVisibilityChange = () => this.syncRendering();
            document.addEventListener('visibilitychange', this.onVisibilityChange);
            if (window.IntersectionObserver) {
                this.intersectionObserver = new IntersectionObserver(entries => {
                    this.inViewport = entries.some(entry => entry.isIntersecting);
                    this.syncRendering();
                });
                this.intersectionObserver.observe(this.canvas);
            }
            this.setQuality('auto');
            this.syncRendering();
        }

        canRender() {
            return !this.destroyed && this.active && !document.hidden && this.inViewport
                && this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0;
        }

        syncRendering() {
            if (this.canRender()) {
                if (this.frame === null) {
                    this.lastRenderAt = null;
                    this.lastAnimationAt = null;
                    this.frame = requestAnimationFrame(this.animate);
                }
            } else {
                if (this.frame !== null) cancelAnimationFrame(this.frame);
                this.frame = null;
                this.lastRenderAt = null;
                this.lastAnimationAt = null;
            }
        }

        setActive(active) {
            this.active = !!active;
            if (!this.active && document.pointerLockElement === this.canvas) document.exitPointerLock?.();
            this.syncRendering();
        }

        setQuality(quality = 'auto') {
            this.quality = ['auto', 'low', 'high'].includes(quality) ? quality : 'auto';
            const constrained = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4)
                || (navigator.deviceMemory && navigator.deviceMemory <= 4)
                || window.matchMedia?.('(pointer: coarse)').matches;
            this.effectiveQuality = this.quality === 'auto' ? (constrained ? 'low' : 'high') : this.quality;
            const low = this.effectiveQuality === 'low';
            this.frameInterval = 1000 / (low ? 30 : 60);
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.65));
            if (this.renderer.shadowMap.enabled !== !low) {
                this.renderer.shadowMap.enabled = !low;
                this.scene.traverse(object => {
                    const materials = Array.isArray(object.material) ? object.material : [object.material];
                    materials.forEach(material => { if (material) material.needsUpdate = true; });
                });
            }
            this.resize();
            return this.effectiveQuality;
        }

        setReducedMotion(enabled) {
            this.reducedMotionOverride = enabled == null ? null : !!enabled;
            this.reducedMotion = this.reducedMotionOverride ?? !!this.motionPreference?.matches;
        }

        beginFrame(now = performance.now()) {
            this.frame = null;
            if (!this.canRender()) return false;
            this.frame = requestAnimationFrame(this.animate);
            const elapsed = this.lastRenderAt === null ? this.frameInterval : now - this.lastRenderAt;
            if (elapsed < this.frameInterval - 0.5) return false;
            this.deltaSeconds = Math.min(0.1, this.lastAnimationAt == null ? this.frameInterval / 1000 : (now - this.lastAnimationAt) / 1000);
            this.animationTime += this.deltaSeconds;
            this.lastRenderAt = elapsed < this.frameInterval ? now : now - (elapsed % this.frameInterval);
            this.lastAnimationAt = now;
            return true;
        }

        smoothing(amount) {
            return 1 - Math.pow(1 - amount, this.deltaSeconds * 60);
        }

        stopRendering() {
            this.destroyed = true;
            if (this.frame !== null) cancelAnimationFrame(this.frame);
            this.frame = null;
            this.resizeObserver?.disconnect();
            this.intersectionObserver?.disconnect();
            document.removeEventListener('visibilitychange', this.onVisibilityChange);
            this.motionPreference?.removeEventListener?.('change', this.onMotionPreferenceChange);
        }
    }

    const roundedBox = (width, height, depth, color, roughness = 0.82) => {
        const mesh = new T.Mesh(
            new T.BoxGeometry(width, height, depth),
            new T.MeshStandardMaterial({ color, roughness })
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return mesh;
    };

    class PokemonWorld3D extends PokemonSceneRenderer {
        constructor(canvas) {
            super(canvas);
            this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = T.PCFSoftShadowMap;
            this.renderer.outputColorSpace = T.SRGBColorSpace;
            this.renderer.toneMapping = T.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 0.96;

            this.scene = new T.Scene();
            this.camera = new T.PerspectiveCamera(38, 1, 0.1, 200);
            this.root = new T.Group();
            this.scene.add(this.root);
            this.map = null;
            this.player = null;
            this.playerTarget = new T.Vector3();
            this.playerMovement = null;
            this.cameraTarget = new T.Vector3();
            this.cameraScratch = Array.from({ length: 6 }, () => new T.Vector3());
            this.sunOffset = new T.Vector3(-9, 15, 8);
            this.attackDirection = new T.Vector3();
            this.theta = Math.PI + 0.55;
            this.phi = 0.46;
            this.lookPitch = 0;
            this.zoomOffset = 0;
            this.cameraMode = 'third';
            this.lastDirection = 'down';
            this.animatedObjects = [];
            this.clouds = [];
            this.waterMaterial = null;
            this.pathTexture = null;
            this.treeInstanceData = [];
            this.grassInstanceData = [];
            this.flowerInstanceData = [];
            this.wildObjects = new Map();
            this.battleState = null;
            this.fieldAttack = null;
            this.pointer = null;
            this.destroyed = false;

            this.addLights();
            this.bindControls();
            this.resizeObserver = new ResizeObserver(() => this.resize());
            this.resizeObserver.observe(canvas);
            this.resize();
            this.startRendering();
        }

        addLights() {
            const hemisphere = new T.HemisphereLight(0xeaf8e2, 0x2b4932, 1.5);
            this.scene.add(hemisphere);
            const sun = new T.DirectionalLight(0xffe9b8, 2.65);
            sun.position.set(-8, 14, 7);
            sun.castShadow = true;
            sun.shadow.mapSize.set(1536, 1536);
            sun.shadow.camera.left = -14;
            sun.shadow.camera.right = 14;
            sun.shadow.camera.top = 14;
            sun.shadow.camera.bottom = -14;
            sun.shadow.camera.near = 1;
            sun.shadow.camera.far = 36;
            sun.shadow.bias = -0.0005;
            this.sun = sun;
            this.sunTarget = new T.Object3D();
            this.scene.add(this.sunTarget);
            sun.target = this.sunTarget;
            this.scene.add(sun);
            const fill = new T.DirectionalLight(0x9fcfe8, 0.38);
            fill.position.set(8, 5, -9);
            this.scene.add(fill);
        }

        bindControls() {
            this.rotateView = (dx, dy, sensitivity = 1) => {
                this.theta -= dx * 0.005 * sensitivity;
                if (this.cameraMode === 'first') {
                    this.lookPitch = T.MathUtils.clamp(this.lookPitch - dy * 0.004 * sensitivity, -0.68, 0.68);
                } else if (this.cameraMode === 'third') {
                    this.phi = T.MathUtils.clamp(this.phi + dy * 0.004 * sensitivity, 0.14, 0.78);
                } else {
                    this.phi = T.MathUtils.clamp(this.phi + dy * 0.005 * sensitivity, 0.38, 1.1);
                }
            };
            this.onPointerDown = event => {
                if (event.pointerType === 'mouse' && this.cameraMode !== 'overview' && document.pointerLockElement !== this.canvas) {
                    this.canvas.requestPointerLock?.();
                    return;
                }
                this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
                this.canvas.setPointerCapture?.(event.pointerId);
                this.canvas.classList.add('is-rotating');
            };
            this.onPointerMove = event => {
                if (!this.pointer || this.pointer.id !== event.pointerId) return;
                const dx = event.clientX - this.pointer.x;
                const dy = event.clientY - this.pointer.y;
                this.rotateView(dx, dy, event.pointerType === 'touch' ? 1.2 : 1);
                this.pointer.x = event.clientX;
                this.pointer.y = event.clientY;
            };
            this.onPointerUp = event => {
                if (this.pointer?.id === event.pointerId) this.pointer = null;
                this.canvas.classList.remove('is-rotating');
            };
            this.onWheel = event => {
                event.preventDefault();
                if (this.cameraMode === 'first') return;
                const limits = this.cameraMode === 'third' ? [-1.8, 3.8] : [-4, 7];
                this.zoomOffset = T.MathUtils.clamp(this.zoomOffset + event.deltaY * 0.008, limits[0], limits[1]);
            };
            this.onLockedMouseMove = event => {
                if (document.pointerLockElement === this.canvas) this.rotateView(event.movementX, event.movementY, 0.55);
            };
            this.onPointerLockChange = () => {
                this.canvas.classList.toggle('pointer-locked', document.pointerLockElement === this.canvas);
            };
            this.canvas.addEventListener('pointerdown', this.onPointerDown);
            this.canvas.addEventListener('pointermove', this.onPointerMove);
            this.canvas.addEventListener('pointerup', this.onPointerUp);
            this.canvas.addEventListener('pointercancel', this.onPointerUp);
            this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
            document.addEventListener('mousemove', this.onLockedMouseMove);
            document.addEventListener('pointerlockchange', this.onPointerLockChange);
        }

        resize() {
            const width = Math.max(1, this.canvas.clientWidth);
            const height = Math.max(1, this.canvas.clientHeight);
            if (this.canvas.width !== Math.round(width * this.renderer.getPixelRatio()) || this.canvas.height !== Math.round(height * this.renderer.getPixelRatio())) {
                this.renderer.setSize(width, height, false);
            }
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
            if (this.renderingStarted) this.syncRendering();
        }

        worldPosition(x, y) {
            const worldX = x - this.map.width / 2 + 0.5;
            const worldZ = y - this.map.tiles.length / 2 + 0.5;
            return new T.Vector3(worldX, this.terrainHeightAt(worldX, worldZ), worldZ);
        }

        terrainHeightAt(worldX, worldZ) {
            if (!this.map) return 0;
            const tileX = Math.floor(worldX + this.map.width / 2);
            const tileY = Math.floor(worldZ + this.map.tiles.length / 2);
            const code = this.map.tiles[tileY]?.[tileX];
            if (!code || ['.', 'S', 'H', 'P', 'W'].includes(code)) return 0;
            const broadNoise = Math.sin(worldX * 0.37) * Math.cos(worldZ * 0.31) * 0.09;
            const detailNoise = Math.sin((worldX + worldZ) * 0.83) * 0.035 + Math.cos(worldX * 1.17 - worldZ * 0.54) * 0.025;
            const edgeLift = Math.max(0, (Math.abs(worldX) - this.map.width * 0.31) * 0.016)
                + Math.max(0, (Math.abs(worldZ) - this.map.tiles.length * 0.31) * 0.012);
            return T.MathUtils.clamp(broadNoise + detailNoise + edgeLift, -0.08, 0.28);
        }

        loadMap(map, player) {
            if (!map) return;
            disposeObject(this.root, [this.waterMaterial], [this.pathTexture]);
            this.scene.remove(this.root);
            this.root = new T.Group();
            this.scene.add(this.root);
            this.animatedObjects = [];
            this.clouds = [];
            this.wildObjects = new Map();
            this.battleState = null;
            this.fieldAttack = null;
            this.playerMovement = null;
            this.treeInstanceData = [];
            this.grassInstanceData = [];
            this.flowerInstanceData = [];
            this.pathInstanceData = [];
            this.map = map;
            const palette = THEME[map.theme] || THEME.meadow;
            this.waterMaterial = this.createWaterMaterial(palette);
            this.pathTexture = this.createTerrainTexture(palette.path, 0x8f7749);
            this.scene.background = new T.Color(palette.sky);
            const fogDensity = map.width >= 60 ? 0.0085 : map.theme === 'forest' ? 0.038 : 0.027;
            this.scene.fog = new T.FogExp2(palette.fog, fogDensity);

            this.buildEnvironment(palette);
            this.buildMapBase(palette);
            map.tiles.forEach((row, y) => [...row].forEach((code, x) => this.buildTile(code, x, y, palette)));
            this.commitPathInstances(palette);
            this.commitVegetationInstances(palette);
            this.createPlayer(player);
            this.resetCamera();
            if (this.player) {
                this.cameraTarget.copy(this.player.position).setY(this.player.position.y + 0.67);
                const distance = 4.1;
                const horizontal = Math.cos(this.phi) * distance;
                this.camera.position.set(
                    this.cameraTarget.x + Math.sin(this.theta) * horizontal,
                    this.cameraTarget.y + Math.sin(this.phi) * distance,
                    this.cameraTarget.z + Math.cos(this.theta) * horizontal
                );
            }
        }

        buildMapBase(palette) {
            const width = this.map.width + 3;
            const depth = this.map.tiles.length + 3;
            const base = roundedBox(width, 0.48, depth, 0x244a31);
            base.position.y = -0.36;
            base.receiveShadow = true;
            this.root.add(base);

            const skirt = roundedBox(width + 0.5, 0.22, depth + 0.5, 0x183523);
            skirt.position.y = -0.62;
            this.root.add(skirt);

            const groundGeometry = new T.PlaneGeometry(
                this.map.width,
                this.map.tiles.length,
                this.map.width * 2,
                this.map.tiles.length * 2
            );
            const groundPositions = groundGeometry.attributes.position;
            for (let index = 0; index < groundPositions.count; index += 1) {
                const worldX = groundPositions.getX(index);
                const worldZ = -groundPositions.getY(index);
                groundPositions.setZ(index, this.terrainHeightAt(worldX, worldZ));
            }
            groundGeometry.computeVertexNormals();
            const groundMaterial = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
            const ground = new T.Mesh(groundGeometry, groundMaterial);
            ground.rotation.x = -Math.PI / 2;
            ground.receiveShadow = true;
            ground.material.map = this.createTerrainTexture(palette.ground, palette.groundAlt);
            ground.material.map.repeat.set(Math.max(4, this.map.width / 2), Math.max(4, this.map.tiles.length / 2));
            ground.material.needsUpdate = true;
            this.root.add(ground);

            const horizonSize = Math.max(this.map.width, this.map.tiles.length) * 3;
            const geometry = new T.PlaneGeometry(horizonSize, horizonSize);
            const material = new T.MeshStandardMaterial({ color: palette.ground, roughness: 1 });
            const horizon = new T.Mesh(geometry, material);
            horizon.rotation.x = -Math.PI / 2;
            horizon.position.y = -0.76;
            horizon.receiveShadow = true;
            this.root.add(horizon);
            this.createLake(palette);
        }

        createLake(palette) {
            const waterTiles = [];
            this.map.tiles.forEach((row, y) => [...row].forEach((code, x) => {
                if (code === 'W') waterTiles.push({ x, y });
            }));
            if (!waterTiles.length) return;
            const minX = Math.min(...waterTiles.map(tile => tile.x));
            const maxX = Math.max(...waterTiles.map(tile => tile.x));
            const minY = Math.min(...waterTiles.map(tile => tile.y));
            const maxY = Math.max(...waterTiles.map(tile => tile.y));
            const centerX = (minX + maxX) / 2 - this.map.width / 2 + 0.5;
            const centerZ = (minY + maxY) / 2 - this.map.tiles.length / 2 + 0.5;
            const radiusX = (maxX - minX + 1) * 0.53;
            const radiusZ = (maxY - minY + 1) * 0.53;

            const shore = new T.Mesh(
                new T.RingGeometry(1, 1.12, 96),
                new T.MeshStandardMaterial({ color: 0xc7ba82, roughness: 0.98, side: T.DoubleSide })
            );
            shore.rotation.x = -Math.PI / 2;
            shore.scale.set(radiusX, radiusZ, 1);
            shore.position.set(centerX, 0.045, centerZ);
            shore.receiveShadow = true;
            this.root.add(shore);

            const lake = new T.Mesh(new T.CircleGeometry(1, 128), this.waterMaterial);
            lake.rotation.x = -Math.PI / 2;
            lake.scale.set(radiusX, radiusZ, 1);
            lake.position.set(centerX, 0.085, centerZ);
            lake.renderOrder = 2;
            this.root.add(lake);
        }

        createTerrainTexture(baseColor, accentColor) {
            const canvas = document.createElement('canvas');
            canvas.width = 128;
            canvas.height = 128;
            const context = canvas.getContext('2d');
            context.fillStyle = `#${new T.Color(baseColor).getHexString()}`;
            context.fillRect(0, 0, 128, 128);
            const accent = new T.Color(accentColor);
            for (let index = 0; index < 520; index += 1) {
                const alpha = 0.025 + Math.random() * 0.055;
                context.fillStyle = `rgba(${Math.round(accent.r * 255)},${Math.round(accent.g * 255)},${Math.round(accent.b * 255)},${alpha})`;
                const size = 1 + Math.random() * 3;
                context.fillRect(Math.random() * 128, Math.random() * 128, size, size);
            }
            const texture = new T.CanvasTexture(canvas);
            texture.wrapS = T.RepeatWrapping;
            texture.wrapT = T.RepeatWrapping;
            texture.colorSpace = T.SRGBColorSpace;
            return texture;
        }

        createWaterMaterial(palette) {
            return new T.ShaderMaterial({
                transparent: true,
                side: T.DoubleSide,
                depthWrite: false,
                uniforms: {
                    uTime: { value: 0 },
                    uDeepColor: { value: new T.Color(palette.water).multiplyScalar(0.72) },
                    uShallowColor: { value: new T.Color(palette.water).lerp(new T.Color(0xa6e5e9), 0.48) }
                },
                vertexShader: `
                    uniform float uTime;
                    varying vec3 vWorldPosition;
                    varying float vWave;
                    void main() {
                        vec4 world = modelMatrix * vec4(position, 1.0);
                        float wave = sin(world.x * 1.7 + uTime * 1.5) * 0.035
                                   + cos(world.z * 2.1 - uTime * 1.15) * 0.025;
                        world.y += wave;
                        vWave = wave;
                        vWorldPosition = world.xyz;
                        gl_Position = projectionMatrix * viewMatrix * world;
                    }
                `,
                fragmentShader: `
                    uniform float uTime;
                    uniform vec3 uDeepColor;
                    uniform vec3 uShallowColor;
                    varying vec3 vWorldPosition;
                    varying float vWave;
                    void main() {
                        float ripple = sin((vWorldPosition.x + vWorldPosition.z) * 3.2 + uTime * 2.0) * 0.5 + 0.5;
                        float glint = smoothstep(0.78, 1.0, ripple + vWave * 5.0);
                        vec3 color = mix(uDeepColor, uShallowColor, 0.48 + vWave * 3.0);
                        color += vec3(0.24, 0.34, 0.3) * glint;
                        gl_FragColor = vec4(color, 0.86);
                    }
                `
            });
        }

        buildEnvironment(palette) {
            const sky = new T.Mesh(
                new T.SphereGeometry(Math.max(this.map.width, this.map.tiles.length) * 1.8, 36, 20),
                new T.ShaderMaterial({
                    side: T.BackSide,
                    depthWrite: false,
                    uniforms: {
                        uTop: { value: new T.Color(palette.sky).lerp(new T.Color(0x86b8e7), 0.42) },
                        uBottom: { value: new T.Color(0xf1f4d9) }
                    },
                    vertexShader: 'varying float vHeight; void main(){ vec4 world = modelMatrix * vec4(position,1.0); vHeight = normalize(world.xyz).y; gl_Position = projectionMatrix * viewMatrix * world; }',
                    fragmentShader: 'uniform vec3 uTop; uniform vec3 uBottom; varying float vHeight; void main(){ float h = smoothstep(-0.2,0.72,vHeight); gl_FragColor = vec4(mix(uBottom,uTop,h),1.0); }'
                })
            );
            this.root.add(sky);

            const sun = new T.Mesh(
                new T.SphereGeometry(2.2, 18, 12),
                new T.MeshBasicMaterial({ color: 0xffe4a3, transparent: true, opacity: 0.72 })
            );
            sun.position.set(-19, 21, -26);
            this.root.add(sun);

            const mountainMaterial = new T.MeshStandardMaterial({ color: 0x668d69, roughness: 1, flatShading: true });
            const environmentRadius = Math.max(this.map.width, this.map.tiles.length) * 0.76;
            for (let index = 0; index < 22; index += 1) {
                const angle = index / 22 * Math.PI * 2;
                const distance = environmentRadius + (index % 4) * 3.2;
                const height = 6.2 + (index % 5) * 1.55;
                const mountain = new T.Mesh(new T.ConeGeometry(3.4 + (index % 3), height, 7), mountainMaterial.clone());
                mountain.material.color.offsetHSL(0, 0, (index % 3 - 1) * 0.035);
                mountain.position.set(Math.cos(angle) * distance, height / 2 - 0.6, Math.sin(angle) * distance);
                this.root.add(mountain);
            }

            const cloudMaterial = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.48, depthWrite: false });
            for (let cloudIndex = 0; cloudIndex < 6; cloudIndex += 1) {
                const cloud = new T.Group();
                const parts = [[0,0,0,0.75], [0.65,0.08,0,0.54], [-0.62,0.02,0,0.48], [0.15,0.32,0,0.58]];
                parts.forEach(([x, y, z, radius]) => {
                    const puff = new T.Mesh(new T.SphereGeometry(radius, 10, 7), cloudMaterial.clone());
                    puff.scale.y = 0.58;
                    puff.position.set(x, y, z);
                    cloud.add(puff);
                });
                const cloudSpan = this.map.width * 1.25;
                cloud.position.set(-cloudSpan / 2 + cloudIndex * cloudSpan / 5, 11 + (cloudIndex % 3) * 1.8, -16 + (cloudIndex % 2) * 11);
                cloud.userData.speed = 0.16 + (cloudIndex % 3) * 0.035;
                cloud.userData.startX = cloud.position.x;
                cloud.userData.span = cloudSpan;
                this.clouds.push(cloud);
                this.root.add(cloud);
            }
        }

        buildTile(code, x, y, palette) {
            const position = this.worldPosition(x, y);
            if (code === '.' || code === 'S' || code === 'H' || code === 'P') {
                this.pathInstanceData.push(position.clone());
            }

            if (code === 'T') this.createTree(position, palette, (x * 17 + y * 11) % 9);
            else if (code === 'G') this.createGrass(position, palette, x, y);
            else if (code === 'F') this.createFlowers(position, x, y);
            else if (code === 'H') this.createCenter(position);
            else if (code === 'P') this.createPortal(position, palette, x + y);
            if (code === 'W' && this.isShoreWater(x, y) && (x * 3 + y * 5) % 5 === 0) this.createShoreRock(position, x + y);
            if (code === 'G' && (x * 11 + y * 7) % 41 === 0) this.createBush(position, palette, x + y);
        }

        isShoreWater(x, y) {
            return [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) => this.map.tiles[y + dy]?.[x + dx] !== 'W');
        }

        createShoreRock(position, seed) {
            const group = new T.Group();
            group.position.copy(position);
            const material = new T.MeshStandardMaterial({ color: seed % 2 ? 0x78877c : 0x89958a, roughness: 1, flatShading: true });
            for (let index = 0; index < 2; index += 1) {
                const rock = new T.Mesh(new T.DodecahedronGeometry(0.12 + index * 0.05, 0), material.clone());
                rock.scale.y = 0.55 + index * 0.15;
                rock.position.set(-0.28 + index * 0.38, 0.16, 0.3 - index * 0.12);
                rock.rotation.set(index * 0.3, seed * 0.17, index * 0.2);
                rock.castShadow = true;
                group.add(rock);
            }
            this.root.add(group);
        }

        createBush(position, palette, seed) {
            const group = new T.Group();
            group.position.copy(position);
            const material = new T.MeshStandardMaterial({ color: seed % 2 ? palette.treeLight : palette.tree, roughness: 0.95, flatShading: true });
            [[-0.13, 0.18, 0, 0.2], [0.12, 0.17, 0.04, 0.23], [0, 0.28, -0.03, 0.22]].forEach(([x, y, z, radius]) => {
                const leaf = new T.Mesh(new T.IcosahedronGeometry(radius, 0), material.clone());
                leaf.position.set(x, y, z);
                leaf.castShadow = true;
                group.add(leaf);
            });
            this.root.add(group);
        }

        createTree(position, palette, variant) {
            this.treeInstanceData.push({ position: position.clone(), variant });
        }

        createGrass(position, palette, x, y) {
            this.grassInstanceData.push({ position: position.clone(), rotation: (x * 0.37 + y * 0.53) % Math.PI, variant: (x + y) % 4 });
        }

        createFlowers(position, seed) {
            this.flowerInstanceData.push({ position: position.clone(), seed });
        }

        createGrassPatchGeometry() {
            const offsets = [[-0.24,-0.19], [0.02,-0.27], [0.25,-0.08]];
            const vertices = [];
            const indices = [];
            offsets.forEach(([ox, oz], index) => {
                const height = 0.26 + index * 0.045;
                const yaw = index * 1.07;
                const halfWidth = 0.036;
                const widthX = Math.cos(yaw) * halfWidth;
                const widthZ = Math.sin(yaw) * halfWidth;
                const bendX = Math.sin(yaw) * 0.028;
                const bendZ = -Math.cos(yaw) * 0.028;
                const offset = vertices.length / 3;
                vertices.push(
                    ox - widthX, 0.06, oz - widthZ,
                    ox + widthX, 0.06, oz + widthZ,
                    ox + bendX, 0.06 + height * 0.67, oz + bendZ,
                    ox + bendX * 1.4, 0.06 + height, oz + bendZ * 1.4
                );
                indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
            });
            const geometry = new T.BufferGeometry();
            geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
            geometry.setIndex(indices);
            geometry.computeVertexNormals();
            return geometry;
        }

        commitPathInstances(palette) {
            if (!this.pathInstanceData.length) return;
            const mesh = new T.InstancedMesh(
                new T.BoxGeometry(1.01, 0.16, 1.01),
                new T.MeshStandardMaterial({ color: palette.path, roughness: 0.96, map: this.pathTexture }),
                this.pathInstanceData.length
            );
            const dummy = new T.Object3D();
            this.pathInstanceData.forEach((position, index) => {
                dummy.position.copy(position);
                dummy.position.y += 0.04;
                dummy.updateMatrix();
                mesh.setMatrixAt(index, dummy.matrix);
            });
            mesh.instanceMatrix.needsUpdate = true;
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.computeBoundingSphere();
            this.root.add(mesh);
        }

        commitVegetationInstances(palette) {
            const dummy = new T.Object3D();
            if (this.treeInstanceData.length) {
                const count = this.treeInstanceData.length;
                const trunkMesh = new T.InstancedMesh(
                    new T.CylinderGeometry(0.1, 0.15, 0.74, 9),
                    new T.MeshStandardMaterial({ color: 0x75523a, roughness: 1 }),
                    count
                );
                const canopyMesh = new T.InstancedMesh(
                    new T.SphereGeometry(0.46, 10, 8),
                    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }),
                    count
                );
                const sideCanopyMesh = new T.InstancedMesh(
                    new T.SphereGeometry(0.34, 9, 7),
                    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94 }),
                    count * 2
                );
                this.treeInstanceData.forEach((entry, index) => {
                    const scale = 0.9 + (entry.variant % 4) * 0.035;
                    dummy.position.copy(entry.position).add(new T.Vector3(0, 0.46 * scale, 0));
                    dummy.rotation.set(0, entry.variant * 0.21, 0);
                    dummy.scale.set(scale, scale, scale);
                    dummy.updateMatrix();
                    trunkMesh.setMatrixAt(index, dummy.matrix);

                    dummy.position.copy(entry.position).add(new T.Vector3(0, 0.92 * scale, 0));
                    dummy.scale.set(scale * 1.06, scale * 0.9, scale);
                    dummy.updateMatrix();
                    canopyMesh.setMatrixAt(index, dummy.matrix);
                    canopyMesh.setColorAt(index, new T.Color(entry.variant % 2 ? palette.treeLight : palette.tree).offsetHSL(0, 0, (entry.variant % 3 - 1) * 0.025));

                    [-1, 1].forEach((side, sideIndex) => {
                        dummy.position.copy(entry.position).add(new T.Vector3(side * 0.24 * scale, 0.8 * scale, sideIndex ? -0.05 : 0.06));
                        dummy.scale.set(scale, scale * 0.86, scale);
                        dummy.updateMatrix();
                        sideCanopyMesh.setMatrixAt(index * 2 + sideIndex, dummy.matrix);
                        sideCanopyMesh.setColorAt(index * 2 + sideIndex, new T.Color(palette.treeLight).offsetHSL(0, 0, sideIndex ? -0.025 : 0.02));
                    });
                });
                [trunkMesh, canopyMesh, sideCanopyMesh].forEach(mesh => {
                    mesh.instanceMatrix.needsUpdate = true;
                    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
                    mesh.castShadow = true;
                    mesh.receiveShadow = true;
                    mesh.frustumCulled = false;
                    this.root.add(mesh);
                });
            }

            if (this.grassInstanceData.length) {
                const grassMesh = new T.InstancedMesh(
                    this.createGrassPatchGeometry(),
                    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, side: T.DoubleSide }),
                    this.grassInstanceData.length
                );
                this.grassInstanceData.forEach((entry, index) => {
                    dummy.position.copy(entry.position);
                    dummy.rotation.set(0, entry.rotation, 0);
                    const scale = 0.88 + entry.variant * 0.065;
                    dummy.scale.set(scale, scale, scale);
                    dummy.updateMatrix();
                    grassMesh.setMatrixAt(index, dummy.matrix);
                    grassMesh.setColorAt(index, new T.Color(palette.treeLight).offsetHSL((entry.variant - 1) * 0.008, 0, (entry.variant % 2) * 0.025));
                });
                grassMesh.instanceMatrix.needsUpdate = true;
                if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
                grassMesh.receiveShadow = true;
                grassMesh.frustumCulled = false;
                this.root.add(grassMesh);
            }

            if (this.flowerInstanceData.length) {
                const flowerCount = this.flowerInstanceData.length * 3;
                const stemMesh = new T.InstancedMesh(
                    new T.CylinderGeometry(0.012, 0.016, 0.22, 5),
                    new T.MeshStandardMaterial({ color: 0x3d8a4c, roughness: 1 }),
                    flowerCount
                );
                const blossomMesh = new T.InstancedMesh(
                    new T.SphereGeometry(0.058, 7, 5),
                    new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 }),
                    flowerCount
                );
                const colors = [0xffe06b, 0xef7189, 0xc285df, 0xffffff];
                const offsets = [[-0.24,-0.2], [0.08,-0.24], [0.24,0.12]];
                this.flowerInstanceData.forEach((entry, patchIndex) => offsets.forEach(([ox, oz], flowerIndex) => {
                    const index = patchIndex * 3 + flowerIndex;
                    dummy.position.copy(entry.position).add(new T.Vector3(ox, 0.17, oz));
                    dummy.rotation.set(0, 0, 0);
                    dummy.scale.set(1, 1, 1);
                    dummy.updateMatrix();
                    stemMesh.setMatrixAt(index, dummy.matrix);
                    dummy.position.copy(entry.position).add(new T.Vector3(ox, 0.31, oz));
                    dummy.scale.set(1.25, 0.52, 1);
                    dummy.updateMatrix();
                    blossomMesh.setMatrixAt(index, dummy.matrix);
                    blossomMesh.setColorAt(index, new T.Color(colors[(entry.seed + flowerIndex) % colors.length]));
                }));
                [stemMesh, blossomMesh].forEach(mesh => {
                    mesh.instanceMatrix.needsUpdate = true;
                    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
                    mesh.frustumCulled = false;
                    this.root.add(mesh);
                });
            }
        }

        createCenter(position) {
            const group = new T.Group();
            group.position.copy(position);
            const building = roundedBox(0.9, 0.72, 0.82, 0xf4f1e9, 0.86);
            building.position.y = 0.43;
            group.add(building);
            const roof = roundedBox(1.05, 0.18, 0.96, 0xe5454b, 0.62);
            roof.position.y = 0.87;
            group.add(roof);
            const door = roundedBox(0.28, 0.42, 0.035, 0x6ba3b7, 0.36);
            door.position.set(0, 0.3, 0.43);
            group.add(door);
            const sign = new T.Mesh(
                new T.CircleGeometry(0.14, 20),
                new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffdede, emissiveIntensity: 0.25 })
            );
            sign.position.set(0, 0.86, 0.5);
            group.add(sign);
            const crossVertical = roundedBox(0.045, 0.18, 0.025, 0xe64149);
            const crossHorizontal = roundedBox(0.18, 0.045, 0.025, 0xe64149);
            crossVertical.position.set(0, 0.86, 0.52);
            crossHorizontal.position.set(0, 0.86, 0.52);
            group.add(crossVertical, crossHorizontal);
            this.root.add(group);
        }

        createPortal(position, palette, phase) {
            const group = new T.Group();
            group.position.copy(position);
            const wood = new T.MeshStandardMaterial({ color: 0x805c35, roughness: 0.92 });
            const postGeometry = new T.BoxGeometry(0.13, 0.95, 0.13);
            [-0.36, 0.36].forEach(px => {
                const post = new T.Mesh(postGeometry, wood);
                post.position.set(px, 0.54, 0);
                post.castShadow = true;
                group.add(post);
            });
            const header = new T.Mesh(new T.BoxGeometry(0.9, 0.15, 0.16), wood);
            header.position.y = 1.01;
            header.castShadow = true;
            group.add(header);
            const glowMaterial = new T.MeshBasicMaterial({ color: 0xffda76, transparent: true, opacity: 0.58, side: T.DoubleSide, blending: T.AdditiveBlending });
            const glow = new T.Mesh(new T.PlaneGeometry(0.58, 0.78), glowMaterial);
            glow.position.y = 0.49;
            group.add(glow);
            const light = new T.PointLight(0xffc75c, 1.7, 3.2);
            light.position.set(0, 0.58, 0.2);
            group.add(light);
            this.root.add(group);
            this.animatedObjects.push({ kind: 'portal', object: glow, light, phase });
        }

        createPlayer(player) {
            const group = new T.Group();
            const skin = new T.MeshStandardMaterial({ color: 0xf0bd8e, roughness: 0.84 });
            const blue = new T.MeshStandardMaterial({ color: 0x397bac, roughness: 0.8 });
            const dark = new T.MeshStandardMaterial({ color: 0x3c4b55, roughness: 0.9 });
            const red = new T.MeshStandardMaterial({ color: 0xe6474e, roughness: 0.74 });
            const white = new T.MeshStandardMaterial({ color: 0xf5f1e8, roughness: 0.85 });

            const body = new T.Mesh(new T.CapsuleGeometry(0.2, 0.34, 5, 9), blue);
            body.position.y = 0.62;
            body.castShadow = true;
            group.add(body);
            const head = new T.Mesh(new T.SphereGeometry(0.23, 16, 12), skin);
            head.position.y = 1.04;
            head.castShadow = true;
            group.add(head);
            const hat = new T.Mesh(new T.SphereGeometry(0.245, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), red);
            hat.position.y = 1.11;
            hat.castShadow = true;
            group.add(hat);
            const brim = new T.Mesh(new T.BoxGeometry(0.34, 0.05, 0.22), white);
            brim.position.set(0, 1.09, 0.16);
            group.add(brim);
            [-0.1, 0.1].forEach(px => {
                const leg = roundedBox(0.11, 0.34, 0.13, 0x45535c);
                leg.position.set(px, 0.25, 0);
                group.add(leg);
            });
            const backpack = roundedBox(0.34, 0.42, 0.16, 0xc43f49);
            backpack.position.set(0, 0.65, -0.18);
            group.add(backpack);
            const emblem = new T.Mesh(new T.CircleGeometry(0.06, 12), white);
            emblem.position.set(0, 0.67, 0.215);
            group.add(emblem);

            group.scale.setScalar(0.68);
            const position = this.worldPosition(player.x, player.y);
            group.position.copy(position);
            group.position.y += 0.13;
            group.rotation.y = this.directionRotation(player.direction);
            this.lastDirection = player.direction;
            this.player = group;
            this.playerTarget.copy(group.position);
            this.root.add(group);
        }

        directionRotation(direction) {
            return ({ down: 0, up: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 })[direction] || 0;
        }

        movePlayer(player) {
            if (!this.map || !this.player) return;
            const nextTarget = this.worldPosition(player.x, player.y);
            nextTarget.y += 0.13;
            this.playerMovement = {
                from: this.player.position.clone(),
                to: nextTarget.clone(),
                startedAt: performance.now(),
                duration: 185
            };
            this.playerTarget.copy(nextTarget);
            this.player.rotation.y = this.directionRotation(player.direction);
            this.lastDirection = player.direction;
        }

        createPokemonBillboard(url, scale = 1.35) {
            const group = new T.Group();
            const shadow = new T.Mesh(
                new T.CircleGeometry(0.42 * scale, 24),
                new T.MeshBasicMaterial({ color: 0x24452f, transparent: true, opacity: 0.24, depthWrite: false })
            );
            shadow.rotation.x = -Math.PI / 2;
            shadow.position.y = 0.04;
            group.add(shadow);

            const loader = new T.TextureLoader();
            loader.setCrossOrigin('anonymous');
            loader.load(url, texture => {
                if (this.destroyed || group.userData.disposed) {
                    texture.dispose();
                    return;
                }
                texture.colorSpace = T.SRGBColorSpace;
                const aspect = texture.image.width / texture.image.height;
                const material = new T.SpriteMaterial({ map: texture, transparent: true, alphaTest: 0.02, depthWrite: false });
                const sprite = new T.Sprite(material);
                sprite.scale.set(scale * aspect, scale, 1);
                sprite.position.y = scale * 0.55 + 0.12;
                sprite.renderOrder = 4;
                group.add(sprite);
                group.userData.sprite = sprite;
            });
            return group;
        }

        setWildSpawns(spawns, imageResolver) {
            const activeSpawns = spawns.filter(spawn => spawn.active);
            const activeIds = new Set(activeSpawns.map(spawn => spawn.id));
            this.wildObjects.forEach((group, id) => {
                if (!activeIds.has(id)) this.removeWildSpawn(id);
            });
            activeSpawns.forEach(spawn => {
                const imageUrl = imageResolver(spawn.speciesId);
                let group = this.wildObjects.get(spawn.id);
                if (group && group.userData.imageUrl !== imageUrl) {
                    this.removeWildSpawn(spawn.id);
                    group = null;
                }
                if (!group) {
                    group = this.createPokemonBillboard(imageUrl, 1.18);
                    group.userData.imageUrl = imageUrl;
                    this.wildObjects.set(spawn.id, group);
                    this.root.add(group);
                }
                const position = this.worldPosition(spawn.x, spawn.y);
                const habitatHeight = spawn.habitat === 'air' ? 1.1 : spawn.habitat === 'water' ? 0.2 : 0.12;
                group.position.set(position.x, position.y + habitatHeight, position.z);
                group.userData.basePosition = group.position.clone();
                group.userData.phase = (spawn.x * 0.7 + spawn.y * 0.4) % Math.PI;
                group.userData.spawnId = spawn.id;
                group.userData.habitat = spawn.habitat || 'land';
                if (group.children[0]?.material) {
                    group.children[0].material.opacity = spawn.habitat === 'air' ? 0.12 : spawn.habitat === 'water' ? 0.16 : 0.24;
                }
            });
        }

        removeWildSpawn(spawnId) {
            const group = this.wildObjects.get(spawnId);
            if (!group) return;
            this.root.remove(group);
            disposeObject(group);
            this.wildObjects.delete(spawnId);
        }

        setWildSpawnVisible(spawnId, visible) {
            const group = this.wildObjects.get(spawnId);
            if (group) group.visible = visible;
        }

        enterFieldBattle(spawnId, playerImage) {
            const wildGroup = this.wildObjects.get(spawnId);
            if (!wildGroup || !this.player) return;
            if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
            this.cameraMode = 'battle';
            this.player.visible = true;
            const playerPokemon = this.createPokemonBillboard(playerImage, 1.55);
            const playerPosition = this.player.position.clone();
            const wildOrigin = wildGroup.position.clone();
            const towardWild = wildOrigin.clone().sub(playerPosition).setY(0).normalize();
            if (towardWild.lengthSq() === 0) towardWild.set(0, 0, 1);
            this.wildObjects.forEach((group, id) => { group.visible = id === spawnId; });
            wildGroup.position.copy(playerPosition).add(towardWild.clone().multiplyScalar(2.45));
            wildGroup.position.y = 0.12;
            playerPokemon.position.copy(playerPosition).add(towardWild.multiplyScalar(0.85));
            playerPokemon.position.y = 0.12;
            playerPokemon.userData.basePosition = playerPokemon.position.clone();
            this.root.add(playerPokemon);
            this.battleState = {
                spawnId,
                wildGroup,
                playerPokemon,
                playerOrigin: playerPokemon.position.clone(),
                wildOrigin,
                wildBattleOrigin: wildGroup.position.clone()
            };
        }

        playFieldAttack(isPlayer) {
            if (!this.battleState) return;
            const attacker = isPlayer ? this.battleState.playerPokemon : this.battleState.wildGroup;
            const target = isPlayer ? this.battleState.wildGroup : this.battleState.playerPokemon;
            this.fieldAttack = {
                attacker,
                target,
                origin: attacker.position.clone(),
                start: performance.now(),
                duration: 520
            };
        }

        healFieldPlayer() {
            if (this.battleState?.playerPokemon) this.battleState.playerPokemon.userData.healUntil = performance.now() + 700;
        }

        setFieldPlayerImage(url) {
            if (!this.battleState) return;
            const oldPokemon = this.battleState.playerPokemon;
            const position = oldPokemon.position.clone();
            this.root.remove(oldPokemon);
            disposeObject(oldPokemon);
            const nextPokemon = this.createPokemonBillboard(url, 1.55);
            nextPokemon.position.copy(position);
            nextPokemon.userData.basePosition = position.clone();
            this.root.add(nextPokemon);
            this.battleState.playerPokemon = nextPokemon;
            this.battleState.playerOrigin = position.clone();
        }

        fleeFieldPlayer() {
            if (this.battleState?.playerPokemon) this.battleState.playerPokemon.userData.fleeAt = performance.now();
        }

        exitFieldBattle(removeWild = false) {
            if (!this.battleState) return;
            const { playerPokemon, wildGroup, wildOrigin, spawnId } = this.battleState;
            this.root.remove(playerPokemon);
            disposeObject(playerPokemon);
            if (removeWild) this.removeWildSpawn(spawnId);
            else {
                wildGroup.visible = true;
                wildGroup.position.copy(wildOrigin);
            }
            this.wildObjects.forEach(group => { group.visible = true; });
            this.battleState = null;
            this.fieldAttack = null;
            this.cameraMode = 'third';
            this.resetCamera();
        }

        cycleCamera() {
            if (this.cameraMode === 'battle') return this.cameraMode;
            const modes = ['third', 'first', 'overview'];
            this.cameraMode = modes[(modes.indexOf(this.cameraMode) + 1) % modes.length];
            this.zoomOffset = 0;
            this.lookPitch = 0;
            if (this.cameraMode === 'overview' && document.pointerLockElement === this.canvas) document.exitPointerLock?.();
            this.canvas.classList.toggle('first-person', this.cameraMode === 'first');
            return this.cameraMode;
        }

        resetCamera() {
            const behindAngle = ({ down: Math.PI, up: 0, left: Math.PI / 2, right: -Math.PI / 2 })[this.lastDirection] ?? Math.PI;
            this.theta = behindAngle + 0.55;
            this.phi = this.cameraMode === 'overview' ? 0.68 : 0.46;
            this.lookPitch = 0;
            this.zoomOffset = 0;
        }

        getRelativeMove(forwardAmount, strafeAmount) {
            const forwardX = -Math.sin(this.theta);
            const forwardZ = -Math.cos(this.theta);
            const rightX = -forwardZ;
            const rightZ = forwardX;
            const moveX = forwardX * forwardAmount + rightX * strafeAmount;
            const moveZ = forwardZ * forwardAmount + rightZ * strafeAmount;
            let dx = 0;
            let dy = 0;
            if (Math.abs(moveX) > Math.abs(moveZ)) dx = Math.sign(moveX);
            else dy = Math.sign(moveZ);
            const direction = dx < 0 ? 'left' : dx > 0 ? 'right' : dy < 0 ? 'up' : 'down';
            return { dx, dy, direction };
        }

        updateCamera() {
            if (!this.map) return;
            const [overviewTarget, playerPosition, forwardDirection, target, desired, direction] = this.cameraScratch;
            overviewTarget.set(0, 0.2, 0);
            playerPosition.copy(this.player ? this.player.position : overviewTarget);
            forwardDirection.set(-Math.sin(this.theta), 0, -Math.cos(this.theta));
            const desiredFov = this.cameraMode === 'first' ? 68 : this.cameraMode === 'third' ? 54 : 38;
            if (this.cameraMode === 'battle' && this.battleState) {
                const playerPosition = this.battleState.playerPokemon.position;
                const wildPosition = this.battleState.wildGroup.position;
                const midpoint = target.copy(playerPosition).add(wildPosition).multiplyScalar(0.5);
                midpoint.y = 0.72;
                const line = direction.copy(wildPosition).sub(playerPosition).setY(0).normalize();
                const side = forwardDirection.set(-line.z, 0, line.x);
                const compactBattleView = this.camera.aspect < 0.82;
                desired.copy(midpoint).addScaledVector(side, compactBattleView ? 10 : 4.7);
                desired.y = compactBattleView ? 4.35 : 3.15;
                this.camera.position.lerp(desired, this.smoothing(0.18));
                this.cameraTarget.lerp(midpoint, this.smoothing(0.22));
                this.camera.lookAt(this.cameraTarget);
                if (this.player) this.player.visible = true;
                const battleFov = compactBattleView ? 52 : 46;
                if (Math.abs(this.camera.fov - battleFov) > 0.1) {
                    this.camera.fov = battleFov;
                    this.camera.updateProjectionMatrix();
                }
                return;
            }
            if (Math.abs(this.camera.fov - desiredFov) > 0.1) {
                this.camera.fov = desiredFov;
                this.camera.updateProjectionMatrix();
            }

            if (this.cameraMode === 'first') {
                if (this.player) this.player.visible = false;
                const eye = target.copy(playerPosition);
                eye.y += 0.88;
                const horizontal = Math.cos(this.lookPitch);
                const lookDirection = direction.set(
                    forwardDirection.x * horizontal,
                    Math.sin(this.lookPitch),
                    forwardDirection.z * horizontal
                );
                this.camera.position.lerp(eye, this.smoothing(0.48));
                this.camera.lookAt(desired.copy(eye).addScaledVector(lookDirection, 4));
                return;
            }

            if (this.player) this.player.visible = true;
            if (this.cameraMode === 'third') {
                const followTarget = target.copy(playerPosition);
                followTarget.y += 0.67;
                this.cameraTarget.lerp(followTarget, this.smoothing(0.24));
                const distance = T.MathUtils.clamp(4.1 + this.zoomOffset, 2.7, 7.8);
                const horizontal = Math.cos(this.phi) * distance;
                desired.set(
                    this.cameraTarget.x + Math.sin(this.theta) * horizontal,
                    this.cameraTarget.y + Math.sin(this.phi) * distance,
                    this.cameraTarget.z + Math.cos(this.theta) * horizontal
                );
                this.camera.position.lerp(desired, this.smoothing(0.2));
                const lookTarget = target.copy(this.cameraTarget).addScaledVector(forwardDirection, 0.85);
                lookTarget.y += 0.05;
                this.camera.lookAt(lookTarget);
                return;
            }

            this.cameraTarget.lerp(overviewTarget, this.smoothing(0.08));
            const mapSize = Math.max(this.map.width, this.map.tiles.length);
            const baseDistance = mapSize * 1.13;
            const distance = T.MathUtils.clamp(baseDistance + this.zoomOffset, 5.2, Math.max(23, mapSize * 1.35));
            const horizontal = Math.cos(this.phi) * distance;
            desired.set(
                this.cameraTarget.x + Math.sin(this.theta) * horizontal,
                this.cameraTarget.y + Math.sin(this.phi) * distance,
                this.cameraTarget.z + Math.cos(this.theta) * horizontal
            );
            this.camera.position.lerp(desired, this.smoothing(0.09));
            this.camera.lookAt(this.cameraTarget);
        }

        animate(now) {
            if (!this.beginFrame(now)) return;
            const elapsed = this.reducedMotion ? 0 : this.animationTime;
            if (this.waterMaterial?.uniforms?.uTime) this.waterMaterial.uniforms.uTime.value = elapsed;
            this.clouds.forEach((cloud, index) => {
                cloud.position.x = cloud.userData.startX + ((elapsed * cloud.userData.speed + index * 2) % cloud.userData.span);
                if (cloud.position.x > cloud.userData.span / 2) cloud.position.x -= cloud.userData.span;
            });
            if (this.player && this.sun && this.sunTarget) {
                this.sun.position.copy(this.player.position).add(this.sunOffset);
                this.sunTarget.position.copy(this.player.position);
                this.sunTarget.updateMatrixWorld();
            }
            if (this.player) {
                if (this.playerMovement) {
                    const progress = Math.min(1, (performance.now() - this.playerMovement.startedAt) / this.playerMovement.duration);
                    const eased = progress * progress * (3 - 2 * progress);
                    this.player.position.lerpVectors(this.playerMovement.from, this.playerMovement.to, eased);
                    if (!this.reducedMotion) this.player.position.y += Math.sin(progress * Math.PI) * 0.07;
                    if (progress >= 1) this.playerMovement = null;
                } else {
                    this.player.position.y = this.playerTarget.y + Math.sin(elapsed * 2.6) * 0.015;
                }
            }
            this.animatedObjects.forEach(entry => {
                if (entry.kind === 'water') entry.object.position.y = entry.baseY + Math.sin(elapsed * 1.6 + entry.phase) * 0.018;
                else if (entry.kind === 'grass') entry.object.rotation.z = Math.sin(elapsed * 1.8 + entry.phase) * 0.025;
                else if (entry.kind === 'portal') {
                    entry.object.material.opacity = 0.5 + Math.sin(elapsed * 2.5 + entry.phase) * 0.13;
                    entry.light.intensity = 1.6 + Math.sin(elapsed * 2.5 + entry.phase) * 0.45;
                }
            });
            this.wildObjects.forEach(group => {
                if (this.battleState?.wildGroup === group) return;
                const base = group.userData.basePosition;
                if (base) {
                    const floatAmount = group.userData.habitat === 'air' ? 0.16 : group.userData.habitat === 'water' ? 0.08 : 0.055;
                    const speed = group.userData.habitat === 'air' ? 1.35 : 2;
                    group.position.y = base.y + Math.sin(elapsed * speed + group.userData.phase) * floatAmount;
                }
            });
            if (this.battleState) {
                const battleGroups = [this.battleState.playerPokemon, this.battleState.wildGroup];
                battleGroups.forEach((group, index) => {
                    if (this.fieldAttack?.attacker === group) return;
                    const base = index === 0 ? this.battleState.playerOrigin : this.battleState.wildBattleOrigin;
                    group.position.y = base.y + Math.sin(elapsed * 2.2 + index) * 0.04;
                    if (group.userData.healUntil > performance.now()) {
                        const pulse = 1 + Math.sin(elapsed * 18) * 0.05;
                        group.scale.setScalar(pulse);
                    } else group.scale.setScalar(1);
                    if (group.userData.fleeAt) {
                        const progress = Math.min(1, (performance.now() - group.userData.fleeAt) / 650);
                        group.position.x = base.x - progress * 5;
                        group.visible = progress < 1;
                    }
                });
            }
            if (this.fieldAttack) {
                const animation = this.fieldAttack;
                const progress = Math.min(1, (performance.now() - animation.start) / animation.duration);
                const lunge = this.reducedMotion ? 0 : Math.sin(progress * Math.PI) * 0.68;
                const direction = this.attackDirection.copy(animation.target.position).sub(animation.origin).setY(0).normalize();
                animation.attacker.position.copy(animation.origin).add(direction.multiplyScalar(lunge));
                if (progress >= 1) {
                    animation.attacker.position.copy(animation.origin);
                    this.fieldAttack = null;
                }
            }
            this.updateCamera();
            this.renderer.render(this.scene, this.camera);
        }

        destroy() {
            if (this.destroyed) return;
            this.stopRendering();
            this.canvas.removeEventListener('pointerdown', this.onPointerDown);
            this.canvas.removeEventListener('pointermove', this.onPointerMove);
            this.canvas.removeEventListener('pointerup', this.onPointerUp);
            this.canvas.removeEventListener('pointercancel', this.onPointerUp);
            this.canvas.removeEventListener('wheel', this.onWheel);
            document.removeEventListener('mousemove', this.onLockedMouseMove);
            document.removeEventListener('pointerlockchange', this.onPointerLockChange);
            if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
            disposeObject(this.scene, [this.waterMaterial], [this.pathTexture]);
            this.renderer.dispose();
        }
    }

    class PokemonBattle3D extends PokemonSceneRenderer {
        constructor(canvas, options = {}) {
            super(canvas);
            this.options = options;
            this.renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.55));
            this.renderer.shadowMap.enabled = true;
            this.renderer.outputColorSpace = T.SRGBColorSpace;
            this.renderer.toneMapping = T.ACESFilmicToneMapping;
            this.renderer.toneMappingExposure = 1.06;
            this.scene = new T.Scene();
            this.camera = new T.PerspectiveCamera(38, 1, 0.1, 60);
            this.camera.position.set(0, 4.3, 10.5);
            this.camera.lookAt(0, 1.35, 0);
            this.attackDirection = new T.Vector3();
            this.textureRequests = { player: 0, wild: 0 };
            this.wildVisible = true;
            this.playerSprite = null;
            this.wildSprite = null;
            this.attackAnimation = null;
            this.moveEffects = [];
            this.damageLabels = [];
            this.shakeUntil = 0;
            this.cameraPulseStarted = 0;
            this.cameraPulseUntil = 0;
            this.baseCameraPosition = this.camera.position.clone();
            this.destroyed = false;
            this.readyCount = 0;
            this.buildArena(options.theme || 'meadow');
            this.loadPokemon('player', options.playerImage);
            this.loadPokemon('wild', options.wildImage);
            this.resizeObserver = new ResizeObserver(() => this.resize());
            this.resizeObserver.observe(canvas);
            this.resize();
            this.startRendering();
        }

        buildArena(themeName) {
            const palette = THEME[themeName] || THEME.meadow;
            this.scene.fog = new T.Fog(palette.sky, 13, 28);
            const floor = new T.Mesh(
                new T.CircleGeometry(16, 64),
                new T.MeshStandardMaterial({ color: palette.ground, roughness: 0.94 })
            );
            floor.rotation.x = -Math.PI / 2;
            floor.receiveShadow = true;
            this.scene.add(floor);

            const backPlane = new T.Mesh(
                new T.PlaneGeometry(45, 22),
                new T.MeshBasicMaterial({ color: palette.sky })
            );
            backPlane.position.set(0, 5, -12);
            this.scene.add(backPlane);

            const hemisphere = new T.HemisphereLight(0xf4ffed, 0x365d3b, 2.4);
            this.scene.add(hemisphere);
            const sun = new T.DirectionalLight(0xfff0c6, 3.5);
            sun.position.set(-6, 11, 7);
            sun.castShadow = true;
            sun.shadow.mapSize.set(1024, 1024);
            this.scene.add(sun);

            const ringMaterial = new T.MeshStandardMaterial({ color: 0x4f8b54, transparent: true, opacity: 0.55, roughness: 1 });
            [[-2.7, 1.3, 2.5], [2.6, -0.5, 2.15]].forEach(([x, z, radius]) => {
                const ring = new T.Mesh(new T.CircleGeometry(radius, 48), ringMaterial.clone());
                ring.rotation.x = -Math.PI / 2;
                ring.position.set(x, 0.025, z);
                ring.receiveShadow = true;
                this.scene.add(ring);
            });

            for (let index = 0; index < 12; index += 1) {
                const angle = (index / 12) * Math.PI * 2;
                const distance = 9 + (index % 3) * 1.3;
                const height = 1.6 + (index % 4) * 0.45;
                const hill = new T.Mesh(
                    new T.ConeGeometry(1.1 + (index % 2) * 0.45, height, 7),
                    new T.MeshStandardMaterial({ color: index % 2 ? palette.tree : palette.treeLight, roughness: 1, flatShading: true })
                );
                hill.position.set(Math.cos(angle) * distance, height / 2 - 0.1, Math.sin(angle) * distance - 2);
                hill.castShadow = true;
                this.scene.add(hill);
            }
        }

        loadPokemon(kind, url) {
            const requestId = ++this.textureRequests[kind];
            const loader = new T.TextureLoader();
            loader.setCrossOrigin('anonymous');
            loader.load(url, texture => {
                if (this.destroyed || requestId !== this.textureRequests[kind]) {
                    texture.dispose();
                    return;
                }
                texture.colorSpace = T.SRGBColorSpace;
                const aspect = texture.image.width / texture.image.height;
                const height = kind === 'player' ? 3.8 : 3.35;
                const material = new T.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.025, side: T.DoubleSide, depthWrite: false });
                const plane = new T.Mesh(new T.PlaneGeometry(height * aspect, height), material);
                const previous = kind === 'player' ? this.playerSprite : this.wildSprite;
                if (previous) {
                    if (this.attackAnimation?.sprite === previous) this.attackAnimation = null;
                    this.scene.remove(previous);
                    disposeObject(previous);
                }
                if (kind === 'player') {
                    plane.position.set(-2.75, 1.85, 1.35);
                    plane.scale.x = -1;
                    this.playerSprite = plane;
                } else {
                    plane.position.set(2.55, 1.75, -0.5);
                    plane.visible = this.wildVisible;
                    this.wildSprite = plane;
                }
                plane.userData.basePosition = plane.position.clone();
                this.scene.add(plane);
                if (!this.readyCount && this.playerSprite && this.wildSprite) {
                    this.readyCount = 2;
                    this.options.onReady?.();
                }
            }, undefined, () => {
                // Keep the HTML artwork fallback visible if a texture cannot be loaded.
            });
        }

        resize() {
            const width = Math.max(1, this.canvas.clientWidth);
            const height = Math.max(1, this.canvas.clientHeight);
            if (this.canvas.width !== Math.round(width * this.renderer.getPixelRatio()) || this.canvas.height !== Math.round(height * this.renderer.getPixelRatio())) {
                this.renderer.setSize(width, height, false);
            }
            this.camera.aspect = width / height;
            const compactView = this.camera.aspect < 1.15;
            this.camera.fov = compactView ? 45 : 38;
            this.camera.position.set(0, compactView ? 4.65 : 4.3, compactView ? 13.2 : 10.5);
            this.baseCameraPosition.copy(this.camera.position);
            this.camera.lookAt(0, 1.35, 0);
            this.camera.updateProjectionMatrix();
            if (this.renderingStarted) this.syncRendering();
        }

        playAttack(isPlayer, moveType = 'normal') {
            const sprite = isPlayer ? this.playerSprite : this.wildSprite;
            const target = isPlayer ? this.wildSprite : this.playerSprite;
            if (!sprite || !target) return;
            this.attackAnimation = {
                sprite,
                target,
                start: performance.now(),
                duration: 520,
                origin: sprite.userData.basePosition.clone()
            };
            this.cameraPulseStarted = performance.now();
            this.cameraPulseUntil = this.cameraPulseStarted + 520;
            this.createMoveEffect(sprite, target, moveType);
        }

        showDamage(targetIsWild, damage, typeEffect) {
            const target = targetIsWild ? this.wildSprite : this.playerSprite;
            if (!target) return;
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 150;
            const context = canvas.getContext('2d');
            context.textAlign = 'center';
            context.lineJoin = 'round';
            context.strokeStyle = 'rgba(22,31,25,0.72)';
            context.lineWidth = 10;
            context.font = '900 72px Arial, sans-serif';
            context.strokeText(`-${damage}`, 160, 78);
            context.fillStyle = typeEffect > 1 ? '#ffe56c' : typeEffect < 1 ? '#c7d0cb' : '#ffffff';
            context.fillText(`-${damage}`, 160, 78);
            if (typeEffect !== 1) {
                context.font = '800 26px "Microsoft YaHei", sans-serif';
                context.lineWidth = 5;
                const label = typeEffect > 1 ? '效果拔群！' : typeEffect === 0 ? '没有效果' : '效果不佳';
                context.strokeText(label, 160, 122);
                context.fillStyle = typeEffect > 1 ? '#ffdb55' : '#e1e6e2';
                context.fillText(label, 160, 122);
            }
            const texture = new T.CanvasTexture(canvas);
            texture.colorSpace = T.SRGBColorSpace;
            const material = new T.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, depthTest: false });
            const sprite = new T.Sprite(material);
            sprite.position.copy(target.position);
            sprite.position.y += 1.55;
            sprite.scale.set(2.3, 1.08, 1);
            sprite.renderOrder = 20;
            this.scene.add(sprite);
            this.damageLabels.push({ sprite, start: performance.now(), duration: 900, baseY: sprite.position.y });
        }

        createMoveEffect(sprite, target, moveType) {
            const color = MOVE_EFFECT_COLORS[moveType] || MOVE_EFFECT_COLORS.normal;
            if (this.reducedMotion) {
                target.userData.hitUntil = performance.now() + 260;
                this.moveEffects.push(this.createImpactEffect(target.position, color, moveType));
                return;
            }
            const group = new T.Group();
            const particleCount = this.effectiveQuality === 'low' ? 8 : moveType === 'electric' ? 18 : 14;
            const geometries = [];
            const material = new T.MeshBasicMaterial({
                color, transparent: true, opacity: 0.86,
                blending: moveType === 'rock' || moveType === 'ground' || moveType === 'grass' ? T.NormalBlending : T.AdditiveBlending,
                depthWrite: false
            });
            for (let index = 0; index < particleCount; index += 1) {
                const variant = ['grass', 'bug', 'electric', 'rock', 'ground'].includes(moveType) ? 0 : index % 3;
                let geometry = geometries[variant];
                if (!geometry) {
                    if (moveType === 'grass' || moveType === 'bug') geometry = new T.ConeGeometry(0.055, 0.22, 3);
                    else if (moveType === 'electric') geometry = new T.BoxGeometry(0.055, 0.2, 0.055);
                    else if (moveType === 'rock' || moveType === 'ground') geometry = new T.DodecahedronGeometry(0.08, 0);
                    else geometry = new T.SphereGeometry(0.07 + variant * 0.018, 7, 5);
                    geometries[variant] = geometry;
                }
                const particle = new T.Mesh(geometry, material);
                const angle = (index / particleCount) * Math.PI * 2;
                const radius = 0.08 + (index % 5) * 0.035;
                particle.position.set(Math.cos(angle) * radius, Math.sin(angle * 1.7) * radius, Math.sin(angle) * radius);
                particle.userData.spin = 0.04 + (index % 4) * 0.025;
                group.add(particle);
            }
            const light = new T.PointLight(color, moveType === 'normal' ? 1.2 : 3.2, 4.5);
            group.add(light);
            const start = sprite.position.clone();
            const end = target.position.clone();
            start.y += 0.3;
            end.y += 0.25;
            group.position.copy(start);
            this.scene.add(group);
            this.moveEffects.push({
                kind: 'projectile', group, start, end, target, color,
                startedAt: performance.now(), duration: 470,
                moveType, hit: false
            });
        }

        createImpactEffect(position, color, moveType) {
            const group = new T.Group();
            group.position.copy(position);
            const ring = new T.Mesh(
                new T.TorusGeometry(0.26, 0.045, 6, 28),
                new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false })
            );
            ring.lookAt(this.camera.position);
            group.add(ring);
            const sparkCount = this.reducedMotion ? 0 : this.effectiveQuality === 'low' ? 6 : 12;
            const sparkGeometry = sparkCount ? new T.SphereGeometry(0.045, 6, 4) : null;
            const sparkMaterial = sparkCount ? new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }) : null;
            for (let index = 0; index < sparkCount; index += 1) {
                const spark = new T.Mesh(
                    sparkGeometry,
                    sparkMaterial
                );
                const angle = (index / sparkCount) * Math.PI * 2;
                spark.position.set(Math.cos(angle) * 0.16, Math.sin(angle) * 0.16, (index % 3 - 1) * 0.06);
                spark.userData.direction = new T.Vector3(Math.cos(angle), Math.sin(angle), (index % 3 - 1) * 0.25).normalize();
                group.add(spark);
            }
            const light = new T.PointLight(color, 4.5, 5.5);
            group.add(light);
            this.scene.add(group);
            return { kind: 'impact', group, startedAt: performance.now(), duration: moveType === 'electric' ? 420 : 330 };
        }

        removeMoveEffect(effect) {
            this.scene.remove(effect.group);
            disposeObject(effect.group);
        }

        healPlayer() {
            if (!this.playerSprite) return;
            this.playerSprite.userData.healUntil = performance.now() + 650;
        }

        setWildVisible(visible) {
            this.wildVisible = !!visible;
            if (this.wildSprite) this.wildSprite.visible = visible;
        }

        setPlayerImage(url) {
            this.loadPokemon('player', url);
        }

        fleePlayer() {
            if (this.playerSprite) this.playerSprite.userData.fleeAt = performance.now();
        }

        animate(now) {
            if (!this.beginFrame(now)) return;
            const elapsed = this.reducedMotion ? 0 : this.animationTime;
            const frameScale = this.deltaSeconds * 60;
            [this.playerSprite, this.wildSprite].forEach((sprite, index) => {
                if (!sprite) return;
                sprite.lookAt(this.camera.position);
                if (index === 0) sprite.scale.x = -Math.abs(sprite.scale.x);
                const base = sprite.userData.basePosition;
                if (!this.attackAnimation || this.attackAnimation.sprite !== sprite) {
                    sprite.position.y = base.y + Math.sin(elapsed * 2.2 + index) * 0.045;
                }
                if (sprite.userData.healUntil > performance.now()) {
                    const pulse = 1 + Math.sin(elapsed * 18) * 0.04;
                    sprite.scale.y = pulse;
                    sprite.material.color.setHex(0xb8ffd0);
                } else if (sprite.userData.hitUntil > performance.now()) {
                    sprite.scale.y = 0.96;
                    sprite.material.color.setHex(0xff8c8c);
                } else {
                    sprite.scale.y = 1;
                    sprite.material.color.setHex(0xffffff);
                }
                if (sprite.userData.fleeAt) {
                    const progress = Math.min(1, (performance.now() - sprite.userData.fleeAt) / 700);
                    sprite.position.x = base.x - progress * 7;
                    sprite.material.opacity = 1 - progress;
                }
            });

            if (this.attackAnimation) {
                const animation = this.attackAnimation;
                const progress = Math.min(1, (performance.now() - animation.start) / animation.duration);
                const lunge = this.reducedMotion ? 0 : Math.sin(progress * Math.PI) * 0.74;
                const direction = this.attackDirection.copy(animation.target.position).sub(animation.origin).normalize();
                animation.sprite.position.copy(animation.origin).add(direction.multiplyScalar(lunge));
                if (progress >= 1) {
                    animation.sprite.position.copy(animation.origin);
                    this.attackAnimation = null;
                }
            }

            for (let index = this.moveEffects.length - 1; index >= 0; index -= 1) {
                const effect = this.moveEffects[index];
                const progress = Math.min(1, (performance.now() - effect.startedAt) / effect.duration);
                if (effect.kind === 'projectile') {
                    const eased = 1 - (1 - progress) ** 2;
                    effect.group.position.lerpVectors(effect.start, effect.end, eased);
                    effect.group.position.y += Math.sin(progress * Math.PI) * 0.65;
                    effect.group.rotation.x += 0.08 * frameScale;
                    effect.group.rotation.y += 0.11 * frameScale;
                    effect.group.children.forEach(child => {
                        if (child.isMesh) {
                            child.rotation.z += (child.userData.spin || 0.04) * frameScale;
                            child.material.opacity = Math.max(0, 0.9 - progress * 0.35);
                        }
                    });
                    if (!effect.hit && progress >= 0.72) {
                        effect.hit = true;
                        effect.target.userData.hitUntil = performance.now() + 260;
                        this.shakeUntil = performance.now() + 260;
                        this.moveEffects.push(this.createImpactEffect(effect.end, effect.color, effect.moveType));
                    }
                } else {
                    const scale = this.reducedMotion ? 1.5 : 0.7 + progress * 2.8;
                    effect.group.scale.setScalar(scale);
                    effect.group.children.forEach(child => {
                        if (child.isMesh) {
                            if (child.userData.direction && !this.reducedMotion) child.position.addScaledVector(child.userData.direction, 0.028 * frameScale);
                            child.material.opacity = Math.max(0, 1 - progress);
                        }
                    });
                }
                if (progress >= 1) {
                    this.removeMoveEffect(effect);
                    this.moveEffects.splice(index, 1);
                }
            }

            this.camera.position.copy(this.baseCameraPosition);
            if (!this.reducedMotion && this.cameraPulseUntil > performance.now()) {
                const progress = (performance.now() - this.cameraPulseStarted) / (this.cameraPulseUntil - this.cameraPulseStarted);
                this.camera.position.z -= Math.sin(progress * Math.PI) * 0.38;
            }
            if (!this.reducedMotion && this.shakeUntil > performance.now()) {
                this.camera.position.x += (Math.random() - 0.5) * 0.13;
                this.camera.position.y += (Math.random() - 0.5) * 0.1;
            }
            this.camera.lookAt(0, 1.35, 0);

            for (let index = this.damageLabels.length - 1; index >= 0; index -= 1) {
                const label = this.damageLabels[index];
                const progress = Math.min(1, (performance.now() - label.start) / label.duration);
                label.sprite.position.y = label.baseY + (this.reducedMotion ? 0 : progress * 0.75);
                label.sprite.material.opacity = 1 - Math.max(0, (progress - 0.48) / 0.52);
                if (!this.reducedMotion) label.sprite.scale.multiplyScalar(Math.pow(1 + (1 - progress) * 0.003, frameScale));
                if (progress >= 1) {
                    this.scene.remove(label.sprite);
                    disposeObject(label.sprite);
                    this.damageLabels.splice(index, 1);
                }
            }

            this.renderer.render(this.scene, this.camera);
        }

        destroy() {
            if (this.destroyed) return;
            this.stopRendering();
            disposeObject(this.scene);
            this.renderer.dispose();
        }
    }

    window.PokemonWorld3D = PokemonWorld3D;
    window.PokemonBattle3D = PokemonBattle3D;
})();
