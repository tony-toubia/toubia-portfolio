// 3D WebGL Studio Viewer for StudForge: orbit/pan camera, exploded view, build steps.
//
// Canonical modes are performance and photoreal. The high/lite aliases remain valid
// in old links and local preferences. Lighting moods and part photos use this same rig.
// Other modules read `keyLight`, `fillLight`, `rimLight`, `hemiLight`, `pedestal`, `grid`,
// `brickBuilder.materialsCache` and `renderer`; keep those names.
// The model viewport and individual part photos share one lighting and material recipe.
class StudForgeStudio {
    // Leave headroom for reflections on light gray and white plastic.
    static get exposure() { return 1.02; }

    static createRenderer(alpha=false) {
        const renderer = new THREE.WebGLRenderer({ antialias:true, alpha, powerPreference: 'high-performance' });
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = StudForgeStudio.exposure;
        return renderer;
    }

    /**
     * Approximate the Blender studio's area lights with reflection cards. Leave dark
     * gaps between cards so the curves of black parts are readable as the camera moves.
     */
    initEnvironment() {
        const env = new THREE.Scene();
        const sky = new THREE.SphereGeometry(40, 24, 12);
        const colors = [], p = sky.attributes.position;
        // The environment stores linear colors. Preserve dark areas between
        // softboxes so moving highlights define the contours of glossy parts.
        const linear = hex => new THREE.Color(hex);
        const bottom = linear(0x364054), horizon = linear(0x171c27), top = linear(0x99a8c0);
        for (let i = 0; i < p.count; i++) {
            const t = p.getY(i) / 40;   // -1..1
            const c = t < 0 ? bottom.clone().lerp(horizon, t + 1) : horizon.clone().lerp(top, t);
            colors.push(c.r, c.g, c.b);
        }
        sky.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        env.add(new THREE.Mesh(sky, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
        // Softboxes: emissive planes brighter than white, aimed at the origin.
        const box = (w, h, x, y, z, brightness, tint = 0xffffff) => {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(brightness), side: THREE.DoubleSide }));
            m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
        };
        box(15, 10, -3, 18, 18, 3.5, 0xffedda);     // warm silk
        box(21, 1.65, -15, 15, -7, 9, 0xbfdcff);    // cool rear strip
        box(8, 14, 19, 8, -8, 3.2, 0xd8e6ff);       // side window
        box(4, 14, -21, 6, 5, 4, 0xffcda4);         // warm edge
        box(13, 10, 2, 23, 0, 1.4);                 // ceiling bounce
        box(1.65, 17, 17, 4, 13, 6.5, 0xe8f4ff);    // narrow reflection on curved edges
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        pmrem.compileCubemapShader();
        this.environmentTarget?.dispose();
        this.environmentTarget = pmrem.fromScene(env, 0.012);
        this.environment = this.environmentTarget.texture;
        pmrem.dispose();
        this.scene.environment = this.environment;
        env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }

    // The viewport and detached assembly guide share the same part transform.
    createPlacement(b, layer) {
        const baked=BrickBuilder.isBaked(b.partId,b.baked);
        const lying=!baked && (b.rotX || b.rotZ);
        const lift=lying ? window.LEGO_PARTS[b.partId].width * .5 * .96 : 0;
        const pos = new THREE.Vector3(b.x || 0, (b.y || 0)+lift, b.z || 0);
        const m = baked && Array.isArray(b.matrix) && b.matrix.length === 9 ? b.matrix : null;
        const mesh = this.brickBuilder.createBrickMesh(b.partId, b.color, { layer, position: pos, matrix: m, fp: b.fp, baked, swivel:b.swivel, rotX:b.rotX,rotZ:b.rotZ,geometryId: b.geometryId, baseplate: BrickBuilder.isBaseplate(b) });
        mesh.userData.geometryId = b.geometryId;
        mesh.userData.segment = !!b.segment;
        if (m) {
            const m4 = new THREE.Matrix4().set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
            m4.decompose(new THREE.Vector3(), mesh.quaternion, mesh.scale);
        } else {
            mesh.rotation.set(b.rotX || 0, b.rotY || 0, b.rotZ || 0);
        }
        // One stud = 8 mm. Preserve the source geometry and the joint origin.
        // Procedural footprints already have a .024 gap. LDraw faces meet exactly.
        if (baked) {
            const {width=1,length=1,height=1}=mesh.userData;
            const inset=d=>1-Math.min(.012,.019/Math.max(.1,d));
            mesh.scale.multiply(new THREE.Vector3(inset(width),inset(height),inset(length)));
        } else mesh.scale.multiplyScalar(.999);
        mesh.position.copy(pos);
        mesh.updateMatrix();
        return mesh;
    }

    // Match the trial's dark ABS and satin rubber without changing palette data, exports
    // or the shared geometry builder. Material twins and reloaded kits share this cache.
    finishMaterials() {
        for (const m of this.brickBuilder.materialsCache.values()) {
            const u = m.userData;
            if (u.studioFinish) continue;
            u.studioFinish = true;
            if (u.finish === 'rubber') {
                m.color.multiplyScalar(0.9);
                m.roughness = 0.72;
                u.envBase = 0.38;
            } else if (!m.transparent && !m.metalness) {
                const c = m.color;
                if (Math.max(c.r, c.g, c.b) < 0.055) {
                    c.multiplyScalar(0.68);
                    c.setRGB(Math.max(0.008, c.r), Math.max(0.008, c.g), Math.max(0.008, c.b));
                }
            }
        }
        this.setEnvIntensity(this.envIntensity ?? 1);
    }

    /** Scale the environment's contribution on every brick material (lighting moods dim it at night). */
    setEnvIntensity(k) {
        this.envIntensity = k;
        for (const m of this.brickBuilder.materialsCache.values()) m.envMapIntensity = (m.userData.envBase != null ? m.userData.envBase : 1) * k;
        if (this.pedestal) this.pedestal.material.envMapIntensity = 0.6 * k;
    }

    initLighting() {
        // Hemisphere ambient: a cool sky over a warm floor bounce (studio.js treats it as "the ambient").
        const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x837364, 0.08);
        hemi.position.set(0, 30, 0);
        this.scene.add(hemi);
        this.hemiLight = hemi;

        const key = new THREE.DirectionalLight(0xffefda, 1.0);
        key.castShadow = true;
        key.shadow.mapSize.width = key.shadow.mapSize.height = this.quality === 'performance' ? 1024 : 2048;
        key.shadow.camera.near = 5; key.shadow.camera.far = 120;
        key.shadow.bias = -0.00015;
        key.shadow.normalBias = .014;   // lifts the sample off the surface: no acne on the studs, no peter-panning
        this.scene.add(key, key.target);
        this.keyLight = key;
        this.fitShadow(14);

        const fill = new THREE.DirectionalLight(0xd6e4ff, 0.19); fill.position.set(19, 7, -2); this.scene.add(fill);
        this.fillLight = fill;
        const rim = new THREE.DirectionalLight(0xc0dbff, 0.56); rim.position.set(-15, 15, -7); this.scene.add(rim);
        this.rimLight = rim;
    }

    /** The shadow camera covers the model, so big builds keep crisp shadows. */
    fitShadow(r, direction = [-1.15, 1.55, 1.05]) {
        const c = this.keyLight.shadow.camera;
        c.left = -r; c.right = r; c.top = r; c.bottom = -r;
        c.far = Math.max(120, r * 3.5);   // the light sits ~2.5 r away: a big real set must not fall past the far plane
        c.updateProjectionMatrix();
        this.keyLight.target.position.set(0, this.partsTray ? 0 : this.height / 2, 0);
        this.keyLight.position.fromArray(direction).multiplyScalar(r).add(this.keyLight.target.position);
        this.shadowDirection=direction;
        this.renderer.shadowMap.needsUpdate = true;
    }

    // Fit the caster group in light space, including the floor under overhangs.
    fitCasterBounds() {
        if (!this.modelGroup || this.partsTray || !this.brickMeshes.length) return;
        const bounds=new THREE.Box3(), local=new THREE.Box3();
        this.modelGroup.updateWorldMatrix(true,false);
        for(const m of this.brickMeshes) {
            if(!m.visible) continue;
            if(!m.geometry.boundingBox) m.geometry.computeBoundingBox();
            m.updateWorldMatrix(false,false);
            bounds.union(local.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld));
        }
        if(bounds.isEmpty()) return;
        bounds.min.y=Math.min(bounds.min.y,0);
        const light=this.keyLight, c=light.shadow.camera;
        bounds.getCenter(light.target.position);
        const radius=Math.max(3,bounds.getSize(new THREE.Vector3()).length()*.5);
        light.position.fromArray(this.shadowDirection).normalize().multiplyScalar(radius*2.5).add(light.target.position);
        c.position.copy(light.position); c.lookAt(light.target.position); c.updateMatrixWorld();
        bounds.applyMatrix4(c.matrixWorldInverse);
        const pad=Math.max(.5,radius*.04);
        c.left=bounds.min.x-pad; c.right=bounds.max.x+pad;
        c.bottom=bounds.min.y-pad; c.top=bounds.max.y+pad;
        c.near=Math.max(.1,-bounds.max.z-pad); c.far=-bounds.min.z+pad;
        c.updateProjectionMatrix();
    }

    initWorkbenchFloor() {
        const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(14, 14.5, 0.4, 64), new THREE.MeshStandardMaterial({ color: new THREE.Color(0x161b26), roughness: 0.75, metalness: 0.15, envMapIntensity: 0.6 }));
        pedestal.position.y = -0.21;
        pedestal.receiveShadow = true;
        this.scene.add(pedestal);
        this.pedestal = pedestal;
        const grid = new THREE.GridHelper(18, 18, 0x447296, 0x303d52);
        grid.position.y = 0.005;
        grid.material.transparent = true; grid.material.opacity = 0.32;
        this.scene.add(grid);
        this.grid = grid;
        this.initStudioFloor();
    }

    initStudioFloor() {
        // A shadow catcher against the seamless Studio backdrop. Other moods use the workbench.
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ color: 0x0b111e, opacity: .34, depthWrite:false }));
        // The one shadow-casting light is orthographic. Fade distant casters (e.g.
        // tree branches) and feather their projection without softening brick detail.
        floor.material.onBeforeCompile = shader => {
            shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmask_pars_fragment>', `
                float getShadowMask() {
                #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
                    vec3 coord = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
                    if (any(lessThan(coord, vec3(0.))) || any(greaterThan(coord, vec3(1.)))) return 1.;
                    float shade = 0.;
                    vec2 offset = vec2(0., .001);
                    for (int i = 0; i < 12; i++) {
                        vec2 uv = coord.xy + offset;
                        #if __VERSION__ >= 300
                            float delta = coord.z - unpackRGBAToDepth(textureLod(directionalShadowMap[0], uv, 0.));
                        #else
                            float delta = coord.z - unpackRGBAToDepth(texture2D(directionalShadowMap[0], uv));
                        #endif
                        shade += smoothstep(.0003, .004, delta) * (1. - smoothstep(.015, .23, delta));
                        offset = mat2(-.73737, .67549, -.67549, -.73737) * offset * 1.25;
                    }
                    return 1. - shade / 12.;
                #else
                    return 1.;
                #endif
                }`);
        };
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = -0.012;
        floor.receiveShadow = true;
        floor.visible = false;
        floor.renderOrder = -2;
        this.scene.add(floor);
        this.studioFloor = floor;
        this.initContactShadow();
    }

    /** A soft radial darkening under the model (ambient occlusion on the cheap); sized to the model in loadModel. */
    initContactShadow() {
        const c = document.createElement('canvas'); c.width = c.height = 128;
        const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        grad.addColorStop(0, 'rgba(0,0,0,0.55)'); grad.addColorStop(0.55, 'rgba(0,0,0,0.3)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
        const tex = new THREE.CanvasTexture(c);
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.y = 0.003;
        mesh.renderOrder = -1;
        this.scene.add(mesh);
        this.contactShadow = mesh;
    }

}

class StudForgeViewer extends StudForgeStudio {
    constructor(containerId) {
        super();
        this.container = document.getElementById(containerId);
        this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        this.quality = StudForgeViewer.detectQuality();
        this.brickBuilder = new BrickBuilder({ quality: this.quality });
        this.activeModel = null;
        this.brickMeshes = [];
        this.modelGroup = new THREE.Group();

        this.explodeProgress = 0;   // 0..1
        this.maxLayer = 0;          // the last build step index
        this.currentStep = 0;
        this.isStepMode = false;
        this.extent = 10;           // the model's size, for the camera and the explode distances
        this.height = 4;

        this.isDragging = false;
        this.isPanning = false;
        this.previousMousePosition = { x: 0, y: 0 };
        this.spherical = { radius: 18, theta: Math.PI / 4, phi: Math.PI / 3 };
        this.home = { radius: 18, theta: Math.PI / 4, phi: Math.PI / 3 };
        this.target = new THREE.Vector3(0, 2.5, 0);
        this.homeTarget = this.target.clone();

        this.initThree();
        this.initEnvironment();
        this.initLighting();
        this.initWorkbenchFloor();
        this.initInputListeners();

        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);
    }

    static mode(value) {
        if(value==='high' || value==='photoreal') return 'photoreal';
        if(value==='lite' || value==='performance') return 'performance';
        return null;
    }
    static detectQuality() {
        let forced = null;
        try { forced = new URLSearchParams(location.search).get('quality') || localStorage.getItem('studforge.quality'); } catch (e) { /* no storage */ }
        if (this.mode(forced)) return this.mode(forced);
        const cores = navigator.hardwareConcurrency || 8;
        const small = Math.min(window.innerWidth, window.innerHeight) < 700;
        return (cores <= 4 || small) ? 'performance' : 'photoreal';
    }

    initThree() {
        const w = this.container.clientWidth || window.innerWidth;
        const h = this.container.clientHeight || window.innerHeight;
        this.small = Math.min(window.innerWidth, window.innerHeight) < 700;

        this.scene = new THREE.Scene();
        this.scene.background = new THREE.Color(0x0e121a);   // the clear colour is written as-is, so no conversion
        this.scene.fog = new THREE.Fog(new THREE.Color(0x0e121a), 60, 140);

        this.camera = new THREE.PerspectiveCamera(35, w / h, 0.1, 500);
        this.updateCameraPosition();

        this.renderer = StudForgeStudio.createRenderer();
        this.renderer.setSize(w, h);
        this.updateResolution(w,h);
        this.contactPass = window.StudForgeContactPass?.create(this.renderer, this.quality);
        this.container.appendChild(this.renderer.domElement);
        this.renderer.domElement.addEventListener('webglcontextrestored', () => {
            this.renderer.shadowMap.needsUpdate = true;
            this.initEnvironment();
        });
        this.scene.add(this.modelGroup);
    }

    updateResolution(w,h) {
        const budget=this.quality==='performance'?1150000:2100000;
        const ratio=Math.min(window.devicePixelRatio||1,this.small?1.5:2,Math.sqrt(budget/Math.max(1,w*h)));
        if (this.renderer.getPixelRatio()!==ratio) this.renderer.setPixelRatio(ratio);
    }

    loadModel(modelData) {
        const wasArt = this.artwork || this.figure;
        this.figure = modelData.kind==='mechanism';
        this.artwork = modelData.blueprint?.ops?.[0]?.op==='art' || modelData.kind==='mosaic';
        if (this.artwork || wasArt) {
            this.spherical.theta = this.home.theta = this.artwork ? 0 : Math.PI/4;
            this.spherical.phi = this.home.phi = this.artwork ? .05 : Math.PI/3;
        }
        if (this.figure) {
            this.spherical.theta = this.home.theta = modelData.id==='gridiron' ? (modelData.player?.viewAngle ?? -.19) : -.39;
            this.spherical.phi = this.home.phi = modelData.id==='gridiron' ? 1.455 : 1.39;
        }
        this.brickBuilder.fitDetail(modelData.bricks);
        this.brickBuilder.heavyLeft = window.BrickBuilder.HEAVY_BUDGET;   // each model gets the lite tier's full heavy-part budget
        this.explosionBase = null;
        this.figureSpread = null;
        this.explodeProgress = 0;
        this.activeModel = modelData;
        this.clearModel();

        // Build steps are the distinct plate heights, bottom to top.
        const layers = [...new Set(modelData.bricks.map((b) => b.layer || 0))].sort((a, b) => a - b);
        const stepOf = new Map(layers.map((l, i) => [l, i]));
        this.maxLayer = layers.length - 1;

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        const bakedBox = new THREE.Box3(), partBox = new THREE.Box3();
        for (const b of modelData.bricks) {
            if (BrickBuilder.isBaked(b.partId, b.baked)) {
                // A real-set part: positioned at its LDraw origin, rotated by its 3×3 matrix, measured from its geometry.
                const mesh = this.addBakedBrick(b, stepOf.get(b.layer || 0));
                if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
                bakedBox.union(partBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrix));
                continue;
            }
            const part = window.LEGO_PARTS[b.partId] || window.LEGO_PARTS['3001'];
            const lying = !!(b.rotX || b.rotZ);
            const mesh = this.createPlacement(b,stepOf.get(b.layer || 0));
            const pos = mesh.position;
            this.modelGroup.add(mesh);
            this.brickMeshes.push(mesh);
            const hw = Math.max(part.width, part.length) / 2;
            minX = Math.min(minX, pos.x - hw); maxX = Math.max(maxX, pos.x + hw);
            minZ = Math.min(minZ, pos.z - hw); maxZ = Math.max(maxZ, pos.z + hw);
            minY = Math.min(minY, b.y || 0); maxY = Math.max(maxY, (b.y || 0) + (lying ? part.width : part.height));
        }
        if (!bakedBox.isEmpty()) {
            minX = Math.min(minX, bakedBox.min.x); maxX = Math.max(maxX, bakedBox.max.x);
            minY = Math.min(minY, bakedBox.min.y); maxY = Math.max(maxY, bakedBox.max.y);
            minZ = Math.min(minZ, bakedBox.min.z); maxZ = Math.max(maxZ, bakedBox.max.z);
        }
        if (!this.brickMeshes.length) { minX = maxX = minY = maxY = minZ = maxZ = 0; }
        this.finishMaterials();
        this.batches=new StudForgeBatches(this.modelGroup,this.brickMeshes,this.renderer);

        // Centre the model on the pedestal; each brick remembers its offset from the centre for the explode.
        const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, cy = (minY + maxY) / 2;
        // A real set whose lowest part dips below the floor (a tyre under the bottom plate) is lifted onto it.
        const lift = !bakedBox.isEmpty() && minY < -0.01 ? -minY : 0;
        this.modelGroup.position.set(-cx, lift, -cz);
        this.centre = { x: cx, z: cz };
        this.height = maxY - minY;
        this.extent = this.artwork ? Math.max(modelData.dims.w,modelData.dims.d) : Math.max(maxX - minX, maxZ - minZ, (maxY - minY) * 1.1, 8);
        this.target.set(0, this.figure ? cy + lift : Math.min(cy + lift, this.height * 0.42), 0);
        this.homeTarget.copy(this.target);
        this.fitShadow(Math.max(14, this.extent * 0.9));
        const s = Math.max(1, this.extent / 22);
        this.pedestal.scale.set(s, 1, s); this.grid.scale.set(s, 1, s);
        this.studioFloor.scale.setScalar(this.extent * 5);
        if (this.contactShadow) this.contactShadow.scale.set((maxX - minX) + 3, (maxZ - minZ) + 3, 1);

        this.hasBakedModel = !bakedBox.isEmpty();
        this.home.radius = this.framingRadius();
        this.spherical.radius = this.home.radius;
        this.camera.far = Math.max(500, this.home.radius * 4);
        this.camera.updateProjectionMatrix();
        // The studio fog starts at 60; a big real set (a 77-stud ship) is viewed from further than that, so its fog
        // moves out with the camera, including for tall procedural models.
        const fogNear = Math.max(60, this.home.radius * 1.3);
        this.scene.fog.near = fogNear; this.scene.fog.far = fogNear + 80;
        this.updateCameraPosition();

        this.currentStep = this.maxLayer;
        this.isStepMode = false;
        this.setExplode(0);
        window.studForgeAudio.playBlueprintChime();
    }

    /**
     * One real-set brick: the mesh pivots at the part's LDraw origin, so the brick's `matrix`
     * (row-major 3×3, StudForge axes) is its rotation and (x, y, z) its position. decompose()
     * keeps a mirrored part (determinant −1) as a negative scale instead of a broken rotation.
     */
    addBakedBrick(b, layer) {
        const mesh = this.createPlacement(b, layer);
        this.modelGroup.add(mesh);
        this.brickMeshes.push(mesh);
        return mesh;
    }

    // Replace only the drawing resources. Picking, poses, camera, active step and
    // explosion are all references held by other subsystems and must survive.
    setQuality(value) {
        const q=StudForgeViewer.mode(value);
        if (!q || q===this.quality) return;
        this.batches?.dispose();
        this.contactPass?.dispose();
        this.quality=q;
        this.updateResolution(this.container.clientWidth,this.container.clientHeight);
        this.contactPass=window.StudForgeContactPass?.create(this.renderer,q);
        const old=this.brickBuilder;
        this.brickBuilder=new BrickBuilder({quality:q});
        this.brickBuilder.fitDetail(this.activeModel?.bricks || []);
        this.brickBuilder.heavyLeft=BrickBuilder.HEAVY_BUDGET;
        this.brickMeshes.forEach((mesh,i)=>{
            const next=this.createPlacement(this.activeModel.bricks[i],mesh.userData.layer);
            mesh.geometry=next.geometry;
            mesh.material=next.material;
            for(const child of [...mesh.children]) if(child.userData.detail) mesh.remove(child);
            for(const child of [...next.children]) mesh.add(child);
        });
        this.finishMaterials();
        this.batches=new StudForgeBatches(this.modelGroup,this.brickMeshes,this.renderer);
        for (const m of old.materialsCache.values()) m.dispose();
        for (const g of old.geometryCache.values()) g.dispose();
        const sh=this.keyLight.shadow;
        sh.mapSize.setScalar(q==='performance'?1024:2048);
        if (sh.map) { sh.map.dispose(); sh.map=null; }
        this.renderer.shadowMap.needsUpdate=true;
        try { localStorage.setItem('studforge.quality',q); } catch { /* private mode */ }
    }

    clearModel() {
        this.batches?.dispose(); this.batches=null;
        this.renderer.shadowMap.needsUpdate = true;
        while (this.modelGroup.children.length > 0) this.modelGroup.remove(this.modelGroup.children[0]);
        this.brickMeshes = [];
    }

    // Explode articulated figures by physical coordinates. Assembly steps may
    // jump between limbs and are unrelated to a part's height. Build one set
    // of targets per session, so orbiting never rearranges the pieces.
    figureLayout() {
        const axis = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1,
            Math.max(.05,Math.min(Math.PI/2.05,this.spherical.phi)),this.spherical.theta));
        const right = new THREE.Vector3(axis.z,0,-axis.x).normalize();
        const up = new THREE.Vector3().crossVectors(axis,right);
        const center = this.homeTarget.clone().sub(this.modelGroup.position);
        const aspect = Math.max(.68,Math.min(1.8,this.camera.aspect));
        const rows = this.brickMeshes.map((mesh,i)=>{
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            mesh.updateMatrix();
            const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix);
            const mid=bounds.getCenter(new THREE.Vector3());
            const size=bounds.getSize(new THREE.Vector3()).multiplyScalar(.5);
            const project=v=>Math.abs(v.x)*size.x+Math.abs(v.y)*size.y+Math.abs(v.z)*size.z;
            const p=mid.clone().sub(center);
            const x=p.dot(right)*4.8*Math.sqrt(aspect), y=p.dot(up)*2.25/Math.sqrt(aspect);
            return {i, mid, size, x, y, z:p.dot(axis)*1.25, w:project(right)+.5, h:project(up)+.5};
        });
        // Place large panels first. A spatial hash limits each search to nearby pieces.
        const cells=new Map(), cell=6;
        const key=(x,y)=>x*65536+y;
        function visit(x,y,row,insert) {
            const l=Math.floor((x-row.w)/cell),r=Math.floor((x+row.w)/cell);
            const b=Math.floor((y-row.h)/cell),t=Math.floor((y+row.h)/cell);
            for(let j=b;j<=t;j++)for(let k=l;k<=r;k++){
                const id=key(k,j),bucket=cells.get(id);
                if(insert) {
                    if(bucket)bucket.push(row);else cells.set(id,[row]);
                } else if(bucket) for(const other of bucket) {
                    if(Math.abs(x-other.x)<row.w+other.w && Math.abs(y-other.y)<row.h+other.h)return other;
                }
            }
        }
        const offsets=[], bounds=new THREE.Box3();
        let edge=-Infinity;
        rows.sort((a,b)=>b.w*b.h-a.w*a.h || a.i-b.i);
        for(const row of rows) {
            const startX=row.x,startY=row.y;
            // Sample expanding rings in the view plane. Preserve the original
            // front/back depth so the user can still look around the model.
            if(visit(row.x,row.y,row)){
                // Keep even pathological input bounded. The fallback is beyond all occupied cells.
                row.x=edge+row.w+1;
                search: for(let ring=1;ring<=96;ring++){
                    const count=ring*7;
                    for(let j=0;j<count;j++){
                        const angle=j*2*Math.PI/count+row.i*2.4;
                        const x=startX+Math.cos(angle)*ring*.72, y=startY+Math.sin(angle)*ring*.72;
                        if(!visit(x,y,row)){row.x=x;row.y=y;break search;}
                    }
                }
            }
            edge=Math.max(edge,row.x+row.w);
            visit(row.x,row.y,row,true);
            const to=center.clone().addScaledVector(right,row.x).addScaledVector(up,row.y).addScaledVector(axis,row.z);
            bounds.expandByPoint(to.clone().sub(row.size));
            bounds.expandByPoint(to.clone().add(row.size));
            offsets[row.i]=to.sub(row.mid);
        }
        const raise=Math.max(0,-bounds.min.y-this.modelGroup.position.y);
        for(const v of offsets)v.y+=raise;
        bounds.translate(this.modelGroup.position);
        bounds.min.y+=raise;
        bounds.max.y+=raise;
        return {offsets,bounds,center:bounds.getCenter(new THREE.Vector3())};
    }

    /**
     * For conventional kits each brick rises with its build step AND moves outward
     * from the model's centre, so you can see how layers sit side by side as
     * well as on top of each other. Far-off pieces spread more than central ones.
     */
    setExplode(value) {
        this.settle();
        this.renderer.shadowMap.needsUpdate = true;
        if (value > 0 && this.homeTarget && !this.explosionBase) {
            this.explosionBase = {target:this.target.clone(), zoom:this.spherical.radius/this.home.radius};
        }
        this.explodeProgress = Math.max(0, Math.min(1, value));
        const p = this.explodeProgress, steps = Math.max(1, this.maxLayer);
        const lift = (this.height * 1.4 + 6) * p, spread = 0.75 * p;
        if (this.figure && p) {
            this.figureSpread ??= this.figureLayout();
            const {offsets}=this.figureSpread;
            this.brickMeshes.forEach((mesh,i)=>{
                mesh.position.copy(mesh.userData.originalPosition).addScaledVector(offsets[i],p);
            });
        } else for (const mesh of this.brickMeshes) {
            const o = mesh.userData.originalPosition, t = (mesh.userData.layer || 0) / steps;
            const dx = o.x - this.centre.x, dz = o.z - this.centre.z;
            mesh.position.set(o.x + dx * spread, o.y + t * lift, o.z + dz * spread);
        }
        if (p && this.explosionBase) this.fitExplosion();
        else if (this.explosionBase) {
            this.target.copy(this.explosionBase.target);
            this.spherical.radius = this.home.radius * this.explosionBase.zoom;
            this.explosionBase = null;
            this.figureSpread = null;
            this.scene.fog.near = Math.max(60,this.home.radius*1.3);
            this.scene.fog.far = this.scene.fog.near+80;
            this.camera.far = Math.max(500,this.home.radius*4);
            this.camera.updateProjectionMatrix();
            this.updateCameraPosition();
        }
    }

    // Solve the perspective frustum for each brick sphere along the user's
    // chosen orbit. Leave room for both the mobile dock and the desktop tools.
    fitExplosion() {
        if (!this.explodeProgress || this.partsTray || !this.brickMeshes.length) return;
        const h = this.container.clientHeight;
        if (!h) return;
        const {theta,phi} = this.spherical;
        const rotation = new THREE.Spherical(1,Math.max(.05,Math.min(Math.PI/2.05,phi)),theta);
        const back = new THREE.Vector3().setFromSpherical(rotation);
        const right = new THREE.Vector3(back.z,0,-back.x).normalize();
        const up = new THREE.Vector3().crossVectors(back,right);
        const tangent = Math.tan(this.camera.fov*Math.PI/360);
        const tx = tangent*this.camera.aspect*.93;
        const cover=this.bottomPad||72;
        const padding=this.figureSpread ? (this.viewShift ? cover+62 : 2*Math.max(cover,64)) : cover+(this.viewShift?8:56);
        const ty = tangent*Math.max(.2,1-padding/h)*.93;
        const point = new THREE.Vector3();
        this.target.copy(this.homeTarget);
        if(this.figureSpread)this.target.lerp(this.figureSpread.center,this.explodeProgress);
        else this.target.y += (this.height*.7+3)*this.explodeProgress;
        let distance = this.home.radius;
        for (const mesh of this.brickMeshes) {
            if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
            const sphere = mesh.geometry.boundingSphere;
            point.copy(sphere.center).multiply(mesh.scale).applyQuaternion(mesh.quaternion)
                .add(mesh.position).add(this.modelGroup.position).sub(this.target);
            const radius = sphere.radius*Math.max(Math.abs(mesh.scale.x),Math.abs(mesh.scale.y),Math.abs(mesh.scale.z));
            distance = Math.max(distance,point.dot(back)+radius+Math.max(
                (Math.abs(point.dot(right))+radius)/tx,(Math.abs(point.dot(up))+radius)/ty));
        }
        if (this.figureSpread) this.figureSpread.radius=distance;
        this.spherical.radius = distance;
        this.camera.far = Math.max(500,distance*4);
        this.camera.updateProjectionMatrix();
        this.scene.fog.near = Math.max(60,distance*1.35);
        this.scene.fog.far = this.scene.fog.near+80;
        this.updateCameraPosition();
    }

    setStep(stepIndex) {
        this.renderer.shadowMap.needsUpdate = true;
        const before = this.currentStep;
        this.currentStep = Math.max(0, Math.min(this.maxLayer, stepIndex));
        this.isStepMode = true;
        for (const mesh of this.brickMeshes) mesh.visible = (mesh.userData.layer || 0) <= this.currentStep;
        this.settle();
        const next = this.currentStep === before + 1 || (this.currentStep === 0 && before === this.maxLayer);
        if (next && !this.explodeProgress && !this.poseActive && !this.partsTray && !this.figure && !this.reducedMotion?.matches) {
            this.falling = {start:performance.now(), sounded:false,
                meshes:this.brickMeshes.filter((mesh) => (mesh.userData.layer || 0) === this.currentStep)};
        } else window.studForgeAudio.playBrickSnap();
    }

    /** New pieces drop the last stud's height, press in slightly too far and settle. One click per step. */
    fall(now) {
        const {start,meshes,sounded} = this.falling;
        const t = Math.max(0, now - start) / 1000, landed = .085;
        let lift;
        if (t < landed) lift = .8 * (1 - (t / landed) ** 2);
        else {
            if (!sounded) { this.falling.sounded = true; window.studForgeAudio.playBrickSnap(); }
            // Spring: stiffness 520, damping 28.
            const w = Math.sqrt(520 - 14 * 14);
            lift = -.03 * Math.exp(-14 * (t - landed)) * Math.sin(w * (t - landed));
        }
        if (t > .4) { this.settle(); return; }
        for (const mesh of meshes) mesh.position.y = mesh.userData.originalPosition.y + lift;
        this.renderer.shadowMap.needsUpdate = true;
    }
    settle() {
        if (!this.falling) return;
        for (const mesh of this.falling.meshes) mesh.position.copy(mesh.userData.originalPosition);
        this.falling = null;
        this.renderer.shadowMap.needsUpdate = true;
    }

    /** Edge lines for the bricks still missing. Shape, not just color, marks them. */
    missingOutlines() {
        if (this.outlined?.mask === this.missingMask) return this.outlined.group;
        this.clearOutlines();
        const group = new THREE.Group(), material = new THREE.LineBasicMaterial({color:0xffd144,transparent:true,opacity:.9,depthTest:false});
        const edges = new Map();
        this.brickMeshes.forEach((mesh,index) => {
            if (!this.missingMask.has(index)) return;
            if (!edges.has(mesh.geometry)) {
                mesh.geometry.computeBoundingBox();
                const {min,max} = mesh.geometry.boundingBox, size = new THREE.Vector3().subVectors(max,min);
                const box = new THREE.BoxGeometry(size.x,size.y,size.z);
                box.translate((min.x+max.x)/2,(min.y+max.y)/2,(min.z+max.z)/2);
                edges.set(mesh.geometry,new THREE.EdgesGeometry(box));
                box.dispose();
            }
            const line = new THREE.LineSegments(edges.get(mesh.geometry),material);
            line.matrixAutoUpdate = false;
            line.userData.mesh = mesh;
            line.renderOrder = 3;
            group.add(line);
        });
        this.outlined = {mask:this.missingMask,group,material,edges};
        return group;
    }
    clearOutlines() {
        if (!this.outlined) return;
        for (const g of this.outlined.edges.values()) g.dispose();
        this.outlined.material.dispose();
        this.outlined = null;
    }

    /** How many bricks the current step adds, for the HUD. */
    stepCount(step) { let n = 0; for (const m of this.brickMeshes) if (!m.userData.segment && (m.userData.layer || 0) === step) n++; return n; }

    resetView() {
        this.sharedPose = false;
        if (this.partsTray && window.studForge?.studio?.fitTray) { window.studForge.studio.fitTray(); return; }
        this.spherical.theta = this.home.theta; this.spherical.phi = this.home.phi; this.spherical.radius = this.home.radius;
        this.target.copy(this.homeTarget);
        if (this.explodeProgress && !this.partsTray) { this.explosionBase = {target:this.homeTarget.clone(),zoom:1}; this.fitExplosion(); }
        else this.updateCameraPosition();
    }

    setPresetView(view) {
        if (view === 'top') { this.spherical.theta = 0; this.spherical.phi = 0.05; }
        else if (view === 'front') { this.spherical.theta = 0; this.spherical.phi = Math.PI / 2.2; }
        else if (view === 'side') { this.spherical.theta = Math.PI / 2; this.spherical.phi = Math.PI / 2.2; }
        else { this.spherical.theta = Math.PI / 4; this.spherical.phi = Math.PI / 3; }
        if(this.figureSpread && !this.partsTray) this.fitExplosion();
        else this.updateCameraPosition();
    }

    updateCameraPosition() {
        const phi = Math.max(0.05, Math.min(Math.PI / 2.05, this.spherical.phi));
        const theta = this.spherical.theta, r = this.spherical.radius;
        this.camera.position.x = this.target.x + r * Math.sin(phi) * Math.sin(theta);
        this.camera.position.y = this.target.y + r * Math.cos(phi);
        this.camera.position.z = this.target.z + r * Math.sin(phi) * Math.cos(theta);
        this.camera.lookAt(this.target);
    }

    zoomBy(k) { this.spherical.radius = Math.max(this.partsTray ? 2 : 6, Math.min((this.partsRadius || this.figureSpread?.radius || this.home.radius) * 3, this.spherical.radius * k)); this.updateCameraPosition(); }

    /**
     * Pan: move the focal point by a screen-space delta (pixels) along the camera's right and up
     * vectors, scaled so a pixel moves the same fraction of the view at any zoom. The target is
     * clamped to the model's bounds plus a margin so nobody loses the model.
     */
    panBy(dxPx, dyPx) {
        const h = this.container.clientHeight || this.renderer.domElement.clientHeight || 1;
        const perPx = 2 * Math.tan((this.camera.fov * Math.PI / 180) / 2) * this.spherical.radius / h;
        const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
        const floorY = this.target.y;
        this.target.addScaledVector(right, -dxPx * perPx).addScaledVector(up, dyPx * perPx);
        if (this.figureSpread && !this.partsTray) {
            this.target.clamp(this.figureSpread.bounds.min, this.figureSpread.bounds.max);
            this.updateCameraPosition();
            return;
        }
        const lim = Math.max(4, (this.partsExtent || this.extent) * 0.75);
        this.target.x = Math.max(-lim, Math.min(lim, this.target.x));
        this.target.z = Math.max(-lim, Math.min(lim, this.target.z));
        this.target.y = this.partsTray ? floorY : Math.max(0, Math.min(Math.max(this.height, 1), this.target.y));
        this.updateCameraPosition();
    }

    resize() {
        const w = this.container.clientWidth || window.innerWidth, h = this.container.clientHeight || window.innerHeight;
        if (!w || !h) return;
        this.camera.aspect = w / h;
        if (this.activeModel) {
            const tools=this.partsTray?this.container.parentElement?.querySelector('.sfs-tray-tools'):null;
            const padding=this.partsTray?{height:h,top:tools?.offsetHeight?tools.offsetTop+tools.offsetHeight+12:this.partsViewPadding.top,bottom:this.bottomPad||72}:null;
            const radius = this.partsTray ? window.StudForgePartsTray.fitRadius(this.partsWidth,this.partsDepth,this.camera,this.partsHeight || 0,padding) : this.framingRadius();
            this.spherical.radius *= radius / (this.partsTray ? this.partsRadius : this.home.radius);
            if (this.partsTray) {
                const offset=window.StudForgePartsTray.offsetZ(radius,this.camera,padding);
                this.target.z+=offset-(this.partsOffsetZ||0);
                this.partsOffsetZ=offset;this.partsViewPadding=padding;this.partsRadius=radius;
            } else this.home.radius = radius;
            this.scene.fog.near = Math.max(60, radius * (this.partsTray?2:1.3));
            this.scene.fog.far = this.scene.fog.near + 80;
            this.updateCameraPosition();
        }
        this.camera.far = Math.max(500, (this.partsRadius || this.home.radius) * 4);
        if (this.appliedShift) this.camera.setViewOffset(w, h, 0, this.appliedShift, w, h);   // the dock shift, at the new size
        this.camera.updateProjectionMatrix();
        this.updateResolution(w,h);
        this.renderer.setSize(w, h);
        if (this.explodeProgress) this.fitExplosion();
    }

    framingRadius() {
        // Narrow screens have a smaller horizontal field of view. Preserve the user's zoom ratio on resize.
        const aspect = this.camera.aspect;
        const fit = Math.max(14, this.extent * 1.55) * Math.tan(21*Math.PI/180)/Math.tan(this.camera.fov*Math.PI/360);
        // Leave vertical clearance for the dock under tall builds on short displays.
        const h = this.container.clientHeight || 1;
        const usable = Math.max(0.55, 1 - ((this.bottomPad || 72) + (this.viewShift ? 0 : 48)) / h);
        if (this.figure) {
            const margin = this.activeModel?.motion?.openingPose === 'Throw' ? 1.07 : 1;
            const width = this.extent * (this.activeModel?.id === 'gridiron' ? .71 : .64);
            const height = this.height * 1.14 / Math.max(.45, usable - (this.viewShift ? 44/h : 0));
            return margin * Math.max(height, width/aspect) / (2*Math.tan(this.camera.fov*Math.PI/360));
        }
        if (this.artwork) return this.extent*1.04/(2*Math.tan(this.camera.fov*Math.PI/360)*Math.min(usable,aspect)) + this.height;
        const vertical = (this.height + this.extent * 0.30) / (2 * Math.tan(this.camera.fov * Math.PI / 360) * usable);
        return Math.max(fit, fit / aspect, vertical);
    }

    initInputListeners() {
        const dom = this.renderer.domElement;
        // Left drag orbits; right, middle or shift+left drag pans.
        dom.addEventListener('mousedown', (e) => {
            if (this.motionDragging) return;
            if (e.button === 0 || e.button === 1 || e.button === 2) {
                this.isDragging = true;
                this.isPanning = this.partsTray || e.button !== 0 || e.shiftKey;
                this.previousMousePosition = { x: e.clientX, y: e.clientY };
                if (e.button === 1) e.preventDefault();   // no autoscroll cursor
            }
        });
        dom.addEventListener('contextmenu', (e) => e.preventDefault());
        window.addEventListener('mousemove', (e) => {
            if (!this.isDragging) return;
            const dx = e.clientX - this.previousMousePosition.x, dy = e.clientY - this.previousMousePosition.y;
            if (this.isPanning) this.panBy(dx, dy);
            else { this.spherical.theta -= dx * 0.008; this.spherical.phi -= dy * 0.008; this.updateCameraPosition(); }
            this.previousMousePosition = { x: e.clientX, y: e.clientY };
        });
        window.addEventListener('mouseup', () => { this.isDragging = false; this.isPanning = false; });
        dom.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(1 + e.deltaY * 0.0012); }, { passive: false });

        // Touch: one finger orbits; two fingers pan with their midpoint and zoom with their spread.
        let pinch = null;   // { dist, radius, mid }
        const two = (t) => ({ dist: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY), mid: { x: (t[0].clientX + t[1].clientX) / 2, y: (t[0].clientY + t[1].clientY) / 2 } });
        dom.addEventListener('touchstart', (e) => {
            if (this.motionDragging) return;
            if (e.touches.length === 1) { this.isDragging = true; this.isPanning = !!this.partsTray; this.previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
            else if (e.touches.length === 2) { this.isDragging = true; this.isPanning = true; const t = two(e.touches); pinch = { dist: t.dist, radius: this.spherical.radius, mid: t.mid }; }
        }, { passive: true });
        dom.addEventListener('touchmove', (e) => {
            if (this.motionDragging) { if (e.cancelable) e.preventDefault(); return; }
            if (e.touches.length === 1 && this.isDragging) {
                if (e.cancelable) e.preventDefault();
                const dx=e.touches[0].clientX-this.previousMousePosition.x,dy=e.touches[0].clientY-this.previousMousePosition.y;
                if (this.isPanning) this.panBy(dx,dy);
                else { this.spherical.theta -= dx*.008;this.spherical.phi -= dy*.008;this.updateCameraPosition(); }
                this.previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            } else if (e.touches.length === 2 && pinch) {
                if (e.cancelable) e.preventDefault();
                const t = two(e.touches);
                // Fingers moving together pan (the midpoint moves); fingers moving apart or together zoom (the spread changes).
                this.panBy(t.mid.x - pinch.mid.x, t.mid.y - pinch.mid.y);
                this.spherical.radius = Math.max(this.partsTray?2:6, Math.min((this.partsRadius||this.figureSpread?.radius||this.home.radius) * 3, pinch.radius * (pinch.dist / Math.max(t.dist, 1))));
                this.updateCameraPosition();
                pinch.mid = t.mid;
            }
        }, { passive: false });
        window.addEventListener('touchend', (e) => {
            if (e.touches && e.touches.length === 1) { this.isPanning = !!this.partsTray; pinch = null; this.previousMousePosition = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }
            else if (!e.touches || e.touches.length === 0) { this.isDragging = false; this.isPanning = false; pinch = null; }
        });

        // The viewport lives inside a resizable window on the portfolio desktop, so watch the container, not just the window.
        window.addEventListener('resize', () => this.resize());
        if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(this.container);
    }

    renderFrame() {
        // Orbiting the camera never changes light-space geometry. Reuse the shadow
        // map until something moves. Independent instruction renders keep auto-update.
        const shadow = this.renderer.shadowMap;
        const auto = shadow.autoUpdate;
        shadow.autoUpdate = false;
        try {
            if(shadow.needsUpdate) this.fitCasterBounds();
            this.batches?.begin();
            if (this.contactPass && !this.partsTray && this.activeModel) {
                const macro=!this.isDragging && !this.isStepMode && !this.poseActive && !this.explodeProgress &&
                    !this.artwork && this.spherical?.radius < (this.home?.radius||0)*.55;
                if(this.contactPass.render(this.renderer,this.scene,this.camera,macro?this.spherical.radius:0)) return;
            }
            this.renderer.render(this.scene, this.camera);
        } finally {
            this.batches?.end();
            shadow.autoUpdate = auto;
        }
    }

    animate() {
        requestAnimationFrame(this.animate);
        if (this.paused || this.inspectingPiece) return;   // covered by the library or piece inspector
        // `viewShift` (px, set by the shell on phones): the control dock covers the bottom of the canvas, so the
        // picture is drawn that much higher to centre the model in what stays visible. Not while the parts tray
        // is out: it frames itself between its own overlays.
        const shift = this.partsTray ? 0 : (this.viewShift || 0) - (this.figure && this.viewShift ? 22 : 0);
        if (shift !== (this.appliedShift || 0)) {
            this.appliedShift = shift;
            const w = this.container.clientWidth || 1, h = this.container.clientHeight || 1;
            if (shift) this.camera.setViewOffset(w, h, 0, shift, w, h); else this.camera.clearViewOffset();
        }
        if (!this.figure && !this.artwork && !this.partsTray && !this.poseActive && !this.motionHover && !this.isDragging &&
            this.explodeProgress === 0 && !this.isStepMode && !this.missingMask && !this.sharedPose && !this.reducedMotion?.matches) {
            this.spherical.theta += .0018;
            this.updateCameraPosition();
        }
        if (this.falling) this.fall(performance.now());
        if (!this.missingMask && this.outlined) this.clearOutlines();
        if (!this.missingMask || this.partsTray) return this.renderFrame();
        // What you own stays solid. What is missing turns to glass with a bright outline.
        // Swap materials only for this render. Hover, articulation, screenshots
        // and subsequent builds must retain their own materials.
        this.ghost ||= new THREE.MeshBasicMaterial({color:0xffd144,transparent:true,opacity:.16,depthWrite:false});
        const originals = [], outlines = this.missingOutlines(), {background,fog} = this.scene;
        try {
            this.scene.background = this.night ||= new THREE.Color(0x0c1424);
            this.scene.fog = null;
            this.brickMeshes.forEach((mesh,index) => {
                if (!this.missingMask.has(index)) return;
                originals.push([mesh,mesh.material]);
                mesh.material = this.ghost;
            });
            this.scene.updateMatrixWorld();
            for (const line of outlines.children) {
                line.visible = line.userData.mesh.visible;
                line.matrix.copy(line.userData.mesh.matrixWorld);
            }
            this.scene.add(outlines);
            this.renderer.render(this.scene,this.camera);
        } finally {
            this.scene.remove(outlines);
            this.scene.background = background; this.scene.fog = fog;
            for (const [mesh,material] of originals) mesh.material = material;
        }
    }
}

window.StudForgeStudio = StudForgeStudio;
window.StudForgeViewer = StudForgeViewer;
