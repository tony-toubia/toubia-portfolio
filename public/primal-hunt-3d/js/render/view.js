/**
 * The view: owns the renderer, camera and lights, mirrors the simulation into
 * meshes, and follows the player. Also renders the menu backdrop and the
 * character showcase.
 */
const QUALITY = {
    low:    { post: false, samples: 0, scale: 0.85, shadow: 1024, shadowRange: 26, grass: 9000, grassRange: 18, leaves: 0.55, plants: 0.4, motes: 70, particles: 500, fx: 0.5, lights: 1, far: 105, shafts: false, detail: false },
    medium: { post: true, samples: 2, scale: 1, shadow: 1536, shadowRange: 34, grass: 26000, grassRange: 26, leaves: 0.8, plants: 0.75, motes: 160, particles: 1000, fx: 0.8, lights: 3, far: 130, shafts: true, detail: false },
    high:   { post: true, samples: 4, scale: 1.35, shadow: 2048, shadowRange: 44, grass: 60000, grassRange: 36, leaves: 1, plants: 1, motes: 280, particles: 1800, fx: 1, lights: 5, far: 150, shafts: true, detail: true }
};

function pickQuality() {
    if (GameSettings.quality !== 'auto') return GameSettings.quality;
    const phone = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4;
    return phone ? (cores >= 6 ? 'medium' : 'low') : cores >= 6 ? 'high' : 'medium';
}

class View {
    constructor(canvas) {
        this.canvas = canvas;
        this.setQuality(pickQuality());
        loadNoise();
        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.Fog(LOOK.fog, 1, 130);
        this.camera = new THREE.PerspectiveCamera(58, 1, 0.15, 900);
        this.sun = new THREE.DirectionalLight(LOOK.sunColor, 6.2);
        this.sun.castShadow = true;
        this.scene.add(this.sun, this.sun.target, new THREE.HemisphereLight(0xa9cbdc, 0x55503a, 2.5));
        // Soft light from behind the camera keeps whoever you are looking at readable.
        this.fill = new THREE.DirectionalLight(0xa8c8dc, 1.15); this.scene.add(this.fill, this.fill.target);
        this.rigs = new Map(); this.time = 0; this.frameTimes = []; this.dynamicScale = 1;
        this.yaw = 0; this.pitch = 0.12; this.dist = 6; this.look = new THREE.Vector3(); this.roll = 0; this.fov = 58; this.mode = 'menu';
        this.flashC = new THREE.Color(0, 0, 0); this.hurt = 0;
        this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3();
        addEventListener('resize', () => this.resize());
    }

    setQuality(name) {
        if (this.qualityName === name) return;
        this.qualityName = name; this.q = QUALITY[name]; Models.small = name === 'low';
        if (this.renderer) { this.renderer.dispose(); const c = this.canvas.cloneNode(); this.canvas.replaceWith(c); this.canvas = c; }
        const r = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !this.q.post, powerPreference: 'high-performance' });
        r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
        r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.35;
        if (this.post) this.post.dispose();
        this.post = new PostProcess(r, this.q);
        if (this.sun) { const s = this.sun.shadow; if (s.map) { s.map.dispose(); s.map = null; } }
        this.resize();
    }

    resize() {
        const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
        // Phones have dense screens; full resolution there is wasted work.
        const pr = Math.max(0.5, Math.min(dpr, this.q.scale) * (this.dynamicScale || 1));
        this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
        if (this.camera) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
        this.post.resize(Math.round(w * pr), Math.round(h * pr)); this.pr = pr;
    }

    /** Lower or raise internal resolution to hold a smooth frame rate. */
    adapt(ms) {
        if (GameSettings.quality !== 'auto' || document.hidden || ms > 400) return;
        const f = this.frameTimes; f.push(ms);
        if (f.length < 90) return;
        const avg = f.sort((a, b) => a - b).slice(10, 80).reduce((a, b) => a + b, 0) / 70; f.length = 0;
        const next = avg > 24 ? this.dynamicScale * 0.85 : avg < 14 ? this.dynamicScale * 1.06 : this.dynamicScale, k = Utils.clamp(next, 0.55, 1);
        if (Math.abs(k - this.dynamicScale) > 0.03) { this.dynamicScale = k; this.resize(); }
    }

    // ------------------------------------------------------------ match

    async load(game, progress) {
        this.unload();
        this.game = game; this.map = game.map;
        // Another load or an unload replaces this.game. The older load must then stop, not finish on the new match.
        const stale = () => this.game !== game;
        const tick = (p, text) => { progress(p, text); return new Promise(r => setTimeout(r, 16)); };
        await tick(0.05, 'Surveying the terrain'); if (stale()) return;
        this.scene.fog.far = this.q.far;
        this.world = new World(this.scene, game.map, this.q);
        const ids = [...new Set([...game.entities.map(e => e.typeId)])];
        ids.forEach(id => Models.load(id));                // start every download at once, then wait for each below
        for (let i = 0; i < ids.length; i++) { await tick(0.35 + 0.4 * (i / ids.length), i < 4 ? 'Suiting up the hunters' : 'Tracking wildlife'); if (stale()) return; await Models.load(ids[i]); if (stale()) return; }
        await tick(0.78, 'Waking the monster'); if (stale()) return;
        this.fx = new Effects(this.scene, game.map, this.q); this.fx.camera = this.camera; this.fx.group.children.length;
        this.fx.ord.boulder = [this.world.rockGeo[1], this.world.rockMaterial];
        for (const e of game.entities) this.rigFor(e);
        const s = this.sun.shadow; s.mapSize.set(this.q.shadow, this.q.shadow); if (s.map) { s.map.dispose(); s.map = null; }
        const R = this.q.shadowRange; Object.assign(s.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 190 }); s.camera.updateProjectionMatrix(); s.bias = -0.0004; s.normalBias = 0.05;
        const p = game.player; this.yaw = p.yaw; this.pitch = 0.1; this.dist = this.baseDist(p) * 2.6; this.look.copy(toWorld(p.x, p.y, p.z + p.height)); this.eye = p;
        this.mode = 'game'; this.hurt = 0;
        game.on('fx', e => { this.fx.handle(e, this); this.react(e); });
        game.on('damage', e => { const r = this.rigs.get(e.target.id); if (r && !e.dot) r.u.uFlash.value = Math.max(r.u.uFlash.value, e.target.kind === 'monster' ? 0.22 : 0.5); if (e.target === game.player && !e.dot) this.hurt = Math.min(1, this.hurt + e.amount / 45); if (!e.dot) this.bleed(e); });
        await tick(0.88, 'Compiling shaders'); if (stale()) return;
        this.updateScene(0.016); this.renderer.compile(this.scene, this.camera); this.render(0);
        await tick(1, 'Good hunting');
    }

    unload() {
        for (const r of this.rigs.values()) { this.scene.remove(r.root); r.dispose(); }
        this.rigs.clear();
        if (this.world) this.world.dispose(); if (this.fx) this.fx.dispose();
        this.world = this.fx = this.game = null;
    }

    rigFor(e) {
        let r = this.rigs.get(e.id);
        if (!r) {
            r = createRig(e.typeId); this.rigs.set(e.id, r); this.scene.add(r.root);
            r.root.rotation.y = Math.PI / 2 - e.yaw; r.scale = this.modelScale(e);
            const heavy = e.kind === 'monster';
            r.onStep = (side, mv) => {
                if (!this.fx || e.asleep || !e.grounded || e.flies) return;
                const d = this.camera.position.distanceTo(r.root.position);
                if (heavy) { this.fx.addShake(0.07 * e.size, r.root.position.x, r.root.position.z); if (d < 60) this.fx.dust(e, 2, e.radius * S * 0.5); }
                else if (d < 18 && mv > 0.6 && Math.random() < 0.5) this.fx.dust(e, 1, 0.12);
                if (d < 45) this.game.emit('step', { ent: e, d });
            };
        }
        return r;
    }

    /** Sculpts are authored at a fixed size; scale them to the simulated height. */
    modelScale(e) {
        const H = { cindermaw: 4.3, stormveil: 4.7, duskreaver: 4.1, cragback: 4.0, small: 0.6, medium: 1.75, large: 1.95, ridgefang: 3.0, tuskhulk: 3.4, fernclaw: 2.6 }[e.typeId];
        return e.kind === 'hunter' ? 1 : (e.height * S) / H;
    }
    baseDist(e) { return e.kind === 'hunter' ? 4.3 : e.height * S * 1.55 + 2.2; }

    react(e) {
        const p = this.game.player;
        if (e.type === 'melee' || e.type === 'ability') { const r = this.rigs.get(e.ent.id); if (r && e.type === 'melee') r.swing++; }
        if (e.type === 'shoot') { const r = this.rigs.get(e.ent.id); if (r) r.recoil = 1; if (e.ent === p && p.kind === 'hunter') this.kick = (this.kick || 0) + (e.kind === 'bullet' ? 0.006 : 0.03); }
        if (e.type === 'dash' && e.ent === p) this.fovKick = 9;
        if (e.type === 'rush' && e.ent === p) this.fovKick = 14;
    }

    bleed(e) {
        const t = e.target, h = e.at ? e.at.z : t.z + t.height * 0.55, a = e.source ? Math.atan2(t.y - e.source.y, t.x - e.source.x) : 0, k = Math.random() - 0.5;
        const x = e.at ? e.at.x : t.x - Math.cos(a) * t.radius * 0.7 + Math.sin(a) * k * t.radius, y = e.at ? e.at.y : t.y - Math.sin(a) * t.radius * 0.7;
        const c = e.blocked ? 0x8fc8ff : t.kind === 'monster' ? t.color : 0xb02014, dir = new THREE.Vector3(-Math.cos(a), 0.4, -Math.sin(a));
        this.fx.burst({ x: x * S, y: h * S, z: y * S, n: 5, speed: 4.5, life: 0.35, color: c, power: e.blocked ? 4 : 2.4, size: 0.1, sprite: 2, gravity: 9, dir, cone: 0.6 });
        if (!e.blocked && t.kind !== 'hunter') this.fx.burst({ x: x * S, y: h * S, z: y * S, n: 2, speed: 1, life: 0.5, color: t.kind === 'monster' ? 0x3a1410 : 0x4a100c, alpha: 0.6, size: 0.2, grow: 1.4, sprite: 1, smoke: true });
    }

    flash(color) { this.flashC.add(new THREE.Color(color)); }

    updateEntity(e, r, dt) {
        const g = this.game, t = r.root, far = this.camera.position.distanceToSquared(t.position) > 130 * 130;
        toWorld(e.x, e.y, e.z, t.position);
        let hover = 0;
        if (e.flies && e.isAlive) hover = 0.25;
        t.position.y += hover;
        const visible = !far && !(e.decoyLife === undefined && e.invisible && e.team !== g.player.team && r.u.uCloak.value > 0.97);
        r.mesh.visible = visible;
        if (!visible) { this.cloak(e, r, dt, g); return; }
        const want = Math.PI / 2 - e.yaw; r.root.rotation.y += Utils.angleDiff(r.root.rotation.y, want) * Utils.damp(20, dt);
        r.scale += (this.modelScale(e) - r.scale) * Utils.damp(3, dt);
        t.scale.setScalar(r.scale);
        const speed = Math.hypot(e.vx, e.vy) * S, rel = Math.atan2(e.vy, e.vx) - e.yaw, k = Math.min(1, speed / 2);
        r.recoil = Math.max(0, (r.recoil || 0) - dt * 9);
        const aimPitch = e.aim ? Utils.clamp(-Math.atan2(e.aim.z - e.z - e.height * 0.7, Utils.distance(e.x, e.y, e.aim.x, e.aim.y) || 1), -0.8, 0.7) : 0;
        const a = e.action;
        Animate.run(r, {
            speed: speed / Math.max(1, r.plan === 'biped' || r.plan === 'floater' ? Math.sqrt(e.size || 1) : 1), fwd: Math.cos(rel) * k, side: Math.sin(rel) * k * -1, aimPitch: g.time - e.lastAttack < 1.5 || e === g.player ? aimPitch : 0,
            action: a && a.type, t: a ? a.t / a.dur : 0, grounded: e.grounded || e.flies, vz: e.vz, down: e.isDowned, dead: !e.isAlive, evolving: e.evolving > 0, sneak: e.sneaking, feeding: !!e.feeding, alert: !!e.threat,
            time: this.time, recoil: r.recoil
        }, dt);
        // Curl into a ball for the cragback's roll.
        r.spin = a && a.type === 'roll' ? (r.spin || 0) + dt * 9 : 0;
        r.mesh.rotation.x = r.spin; const mid = r.spin ? 2.2 : 0; r.mesh.position.set(0, mid - Math.cos(r.spin) * mid, -Math.sin(r.spin) * mid);
        const u = r.u; u.uFlash.value *= Math.exp(-9 * dt);
        u.uNear.value = e === this.eye ? 0.9 : Math.min(this.dist + 0.5, 1.2 + e.height * S * 0.9);
        this.cloak(e, r, dt, g);
        if (e.kind === 'monster') { const rage = e.stage ? 0.55 + e.stage * 0.32 : 1; u.uGlowPower.value += ((e.evolving > 0 ? 3 : e.sneaking ? 0.2 : rage + (a ? 0.8 : 0)) - u.uGlowPower.value) * Utils.damp(5, dt); u.uRim.value = 0.55 + (e.plate > 0 ? 0.35 : 0); }
        if (e.kind === 'wildlife' && !e.isAlive) u.uDissolve.value = e.eaten * 0.9 + (e.corpseTime < 2 ? 1 - e.corpseTime / 2 : 0);
        if (e.kind === 'hunter' && !e.isAlive) u.uDissolve.value = Math.min(1.15, u.uDissolve.value + dt * 0.5); else if (e.kind === 'hunter') u.uDissolve.value = 0;
        r.mesh.visible = u.uDissolve.value < 1.1;
        this.extras(e, r, dt);
    }

    cloak(e, r, dt, g) {
        const want = e.invisible ? (e.team === g.player.team ? 0.62 : 1) : e.sneaking ? (e === g.player ? 0.32 : 0.45) : 0;
        r.u.uCloak.value += (want - r.u.uCloak.value) * Utils.damp(7, dt);
        r.mesh.castShadow = r.u.uCloak.value < 0.5;
    }

    /** Jets, shields, status particles and the cocoon. */
    extras(e, r, dt) {
        const f = this.fx, p = r.root.position;
        if (e.kind === 'hunter' && ((e.jet && e.fuel > 0) || (e.z > this.map.height(e.x, e.y) + 120))) {
            const b = r.bones.chest.getWorldPosition(this.v1);
            f.burst({ x: b.x - Math.cos(e.yaw) * 0.22, y: b.y - 0.28, z: b.z - Math.sin(e.yaw) * 0.22, n: 4, speed: 5, life: 0.16, color: 0x70c8ff, power: 5, size: 0.13, dir: new THREE.Vector3(0, -1, 0), cone: 0.12 });
            if (Math.random() < 0.2) f.burst({ x: b.x, y: b.y - 0.5, z: b.z, n: 1, speed: 1, up: -1, life: 0.7, color: 0x909898, alpha: 0.25, size: 0.2, grow: 2, sprite: 1, smoke: true });
        }
        const shield = e.buffs.find(b => b.shield > 0);
        if (shield && !r.bubble) { r.bubble = new THREE.Mesh(View.bubbleGeo || (View.bubbleGeo = new THREE.IcosahedronGeometry(1.15, 3)), View.bubbleMat || (View.bubbleMat = glowMaterial({ side: THREE.FrontSide, vertex: 'varying vec3 vN, vV, vP; void main() { vP = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }', fragment: 'varying vec3 vN, vV, vP; void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2); float n = 1.0 - smoothstep(0.0, 0.12, texture2D(uNoise, vP.xy * 0.22 + vP.z * 0.1 + uTime * 0.03).a); gl_FragColor = vec4(vec3(0.25, 0.7, 1.0) * (f * 1.6 + n * 0.35), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' }))); r.bubble.position.y = 1; r.root.add(r.bubble); }
        else if (!shield && r.bubble) { r.root.remove(r.bubble); r.bubble = null; }
        const h = e.height * S;
        const every = n => Math.random() < dt * n;
        if (e.buffs.some(b => b.burn) && every(22)) f.burst({ x: p.x, y: p.y + h * Math.random(), z: p.z, n: 1, speed: 0.5, up: 1.6, life: 0.5, color: 0xff7a20, power: 3.5, size: 0.24, spread: 0.3 });
        const status = e.buffs.find(b => b.color && !b.invisible && !b.burn && !b.shield);
        if (status && every(12)) f.burst({ x: p.x, y: p.y + h * Math.random() * 0.8, z: p.z, n: 1, speed: 0.3, up: 1.2, life: 0.8, color: status.color, power: 2.4, size: 0.11, spread: e.radius * S });
        if (e.evolving > 0) { const a = Math.random() * 6.28, q = h * 0.9; f.burst({ x: p.x + Math.cos(a) * q, y: p.y + Math.random() * h, z: p.z + Math.sin(a) * q, n: 3, speed: q * 2, life: 0.5, color: e.color, power: 3, size: 0.13, sprite: 2, dir: new THREE.Vector3(-Math.cos(a), 0.1, -Math.sin(a)), cone: 0.1 }); }
        if (e.kind === 'monster' && e.stage === 3 && !e.sneaking && !e.invisible && every(9)) f.burst({ x: p.x, y: p.y + h * (0.3 + Math.random() * 0.6), z: p.z, n: 1, speed: 0.5, up: 1.4, life: 1.1, color: e.color, power: 3, size: 0.09, spread: e.radius * S * 1.2 });
        if (e.rush && e.rush.kind && every(50)) f.dust(e, 2, e.radius * S);
        if (e.isAlive && !e.flies && e.z < this.map.waterLevel - 2 && Math.hypot(e.vx, e.vy) > 40 && every(14)) f.burst({ x: p.x, y: this.map.waterLevel * S, z: p.z, n: 3, speed: 1.6, up: 2, life: 0.5, color: 0x9fc4c8, alpha: 0.55, size: 0.12 + e.radius * S * 0.08, gravity: 9, smoke: true });
    }

    // ------------------------------------------------------------ camera

    /** Mouse or thumb movement, in radians. */
    turn(dx, dy) { this.yaw += dx; this.pitch = Utils.clamp(this.pitch + dy, -0.62, 1.05); }

    /** Where the crosshair points, with optional aim assist for the player. */
    aimPoint(player) {
        const o = this.camera.position, d = this.camera.getWorldDirection(this.v1), g = this.game, max = 95;
        let best = max, hit = null;
        const ox = o.x / S, oy = o.z / S, oz = o.y / S, start = this.dist * 0.8;
        for (const e of g.entities) {
            if (!e.isAlive || e.isDowned || e.team === player.team || (e.invisible && e.decoyLife === undefined)) continue;
            // Closest approach of the view ray to a vertical capsule, approximated by its middle and top.
            for (const k of [0.3, 0.6, 0.85]) {
                const cx = e.x * S - o.x, cy = (e.z + e.height * k) * S - o.y, cz = e.y * S - o.z, t = cx * d.x + cy * d.y + cz * d.z;
                if (t < start || t > best) continue;
                const off = Math.hypot(cx - d.x * t, cy - d.y * t, cz - d.z * t), grace = GameSettings.aimAssist ? 0.12 + t * (this.touch ? 0.035 : 0.012) : 0;
                if (off < e.radius * S + grace) { best = t; hit = { ent: e, k }; }
            }
        }
        if (hit) { const e = hit.ent, sp = player.kind === 'hunter' ? 2600 : 1150, lead = GameSettings.aimAssist && player.abilities.primary.id !== 'rend' ? Math.min(0.4, Utils.dist(e, player) / sp) : 0; this.focus = e; return { x: e.x + e.vx * lead, y: e.y + e.vy * lead, z: e.z + e.height * hit.k, ent: e }; }
        this.focus = null;
        for (let t = start; t < max; t += t < 25 ? 0.5 : 1.5) {
            const x = ox + d.x * t / S, y = oy + d.z * t / S, z = oz + d.y * t / S;
            if (z < Math.max(this.map.height(x, y), this.map.waterLevel)) return { x, y, z };
            if (player.kind === 'hunter' && g.pylons.some(p => Math.hypot(p.x - x, p.y - y) < 26 && z < p.z + p.height)) return { x, y, z };
            const b = this.map.obstacleAt(x, y, 0, z); if (b && t > start + 1) return { x, y, z };
        }
        return { x: ox + d.x * max / S, y: oy + d.z * max / S, z: oz + d.y * max / S };
    }

    updateCamera(dt) {
        const g = this.game, me = g.player;
        // Spectate a living teammate while waiting for the dropship.
        const e = !me.isAlive && me.kind === 'hunter' ? g.aliveHunters[0] || me : me;
        if (this.eye !== e) this.eye = e;
        const hunter = e.kind === 'hunter', h = e.height * S, aiming = hunter && g.time - e.lastAttack < 1.2;
        let want = this.baseDist(e) * (e.evolving > 0 ? 1.35 : e.isDowned ? 1.15 : aiming ? 0.84 : 1) * (this.camera.aspect < 1 ? 1.25 : 1);
        this.kick = (this.kick || 0) * Math.exp(-12 * dt); this.pitch = Utils.clamp(this.pitch - this.kick * dt * 6, -0.62, 1.05);
        if (e.evolving > 0) this.yaw += dt * 0.35;
        const cp = Math.cos(this.pitch), dir = this.v1.set(Math.cos(this.yaw) * cp, -Math.sin(this.pitch), Math.sin(this.yaw) * cp);
        const side = hunter ? 0.62 : h * 0.16, focus = this.v2.copy(this.rigs.get(e.id) ? this.rigs.get(e.id).root.position : toWorld(e.x, e.y, e.z));
        focus.y += hunter ? (e.isDowned ? 1.0 : 1.72) : h * 0.92; focus.x += -Math.sin(this.yaw) * side; focus.z += Math.cos(this.yaw) * side;
        const f = Utils.damp(22, dt); this.look.lerp(focus, this.look.distanceTo(focus) > 12 ? 1 : f);
        // Pull in when terrain or rock would block the view.
        let free = want;
        for (let t = 0.8; t <= want; t += 0.35) {
            const x = (this.look.x - dir.x * t) / S, y = (this.look.z - dir.z * t) / S, z = (this.look.y - dir.y * t) / S;
            const o = this.map.obstacleAt(x, y, 6, z);
            if (z < Math.max(this.map.height(x, y), this.map.waterLevel) + 9 || (o && o.type === 'rock') || (z < g.relay.z + 190 && Math.hypot(x - g.relay.x, y - g.relay.y) < 84)) { free = Math.max(0.9, t - 0.35); break; }
        }
        this.dist += (free - this.dist) * Utils.damp(free < this.dist ? 18 : 4, dt);
        const c = this.camera; c.position.copy(this.look).addScaledVector(dir, -this.dist);
        c.position.y = Math.max(c.position.y, Math.max(this.map.height(c.position.x / S, c.position.z / S), this.map.waterLevel) * S + 0.35);
        const s = this.fx.shake * this.fx.shake, T = this.time * 38;
        c.position.x += Math.sin(T * 1.1) * s * 0.22; c.position.y += Math.sin(T * 1.7 + 2) * s * 0.22;
        c.lookAt(this.v2.copy(c.position).add(dir)); c.rotateZ(Math.sin(T * 0.9) * s * 0.02);
        this.fovKick = (this.fovKick || 0) * Math.exp(-5 * dt);
        const base = (c.aspect < 1 ? 70 : 60) + (hunter ? (aiming ? -4 : 0) : 5), fov = base + this.fovKick + Math.min(6, Math.hypot(e.vx, e.vy) * 0.008);
        this.fov += (fov - this.fov) * Utils.damp(8, dt); c.fov = this.fov; c.updateProjectionMatrix();
        SHARED.uPlayer.value.copy(this.rigs.get(e.id) ? this.rigs.get(e.id).root.position : this.look);
    }

    /** Slow fly-over behind the menus. */
    orbitCamera(dt) {
        const m = this.map, a = Math.sin(this.time * 0.03) * 0.9 + 0.85, r = 23, R = m.relay, x = R.x * S + Math.cos(a) * r, z = R.y * S + Math.sin(a) * r;
        const y = Math.max(m.height(x / S, z / S), m.waterLevel) * S + 5.5 + Math.sin(this.time * 0.1) * 1.5;
        this.camera.position.set(x, y, z); this.camera.lookAt(R.x * S - Math.sin(a) * 7, 7 + m.height(R.x, R.y) * S * 0.5, R.y * S + Math.cos(a) * 7);
        if (this.camera.fov !== 55) { this.camera.fov = 55; this.camera.updateProjectionMatrix(); }
        SHARED.uPlayer.value.copy(this.camera.position);
    }

    // ------------------------------------------------------------ frame

    updateScene(dt) {
        const g = this.game;
        this.time += dt; SHARED.uTime.value = this.time;
        if (!g) return;
        const seen = new Set();
        for (const e of g.entities) { seen.add(e.id); this.updateEntity(e, this.rigFor(e), dt); }
        for (const [id, r] of this.rigs) if (!seen.has(id)) { this.scene.remove(r.root); r.dispose(); this.rigs.delete(id); }
        this.fx.update(dt, g);
        this.world.update(dt, this.camera, g, innerHeight * this.pr / 600);
        this.fx.trk.mesh.material.uniforms.uShow.value = g.player.team === 'hunters' ? 1 : 0;
        if (this.mode === 'game') this.updateCamera(dt); else this.orbitCamera(dt);

        // Shadow frustum follows the view, snapped to texels to avoid shimmer.
        const c = this.camera, d = c.getWorldDirection(this.v1), R = this.q.shadowRange, t = this.sun.target.position, step = (2 * R) / this.q.shadow * 4;
        t.set(Math.round((c.position.x + d.x * R * 0.6) / step) * step, 0, Math.round((c.position.z + d.z * R * 0.6) / step) * step); t.y = this.map.height(t.x / S, t.z / S) * S;
        this.sun.position.copy(t).addScaledVector(LOOK.sun, 90);
        this.fill.target.position.copy(c.position).add(d); this.fill.position.copy(c.position); this.fill.position.y += 0.55;

        const P = this.post.state, p = g.player, playing = this.mode === 'game';
        this.hurt = Math.max(0, this.hurt - dt * 1.6); P.hurt = playing ? this.hurt : 0;
        const low = playing && p.isAlive && !p.isDowned ? Utils.smoothstep(0.35, 0.1, p.health / p.maxHealth) : 0;
        P.low += (low - P.low) * Utils.damp(3, dt); P.down += ((playing && (p.isDowned || !p.isAlive) && p.kind === 'hunter' ? 1 : 0) - P.down) * Utils.damp(3, dt);
        P.stealth += ((playing && (p.sneaking || p.invisible) ? 1 : 0) - P.stealth) * Utils.damp(5, dt); P.sense += ((playing && p.smell > 0 ? 1 : 0) - P.sense) * Utils.damp(6, dt);
        this.flashC.multiplyScalar(Math.exp(-7 * dt)); P.flash.copy(this.flashC);
        const s = this.v2.copy(c.position).addScaledVector(LOOK.sun, 100), facing = d.dot(LOOK.sun); s.project(c); P.sun.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, facing > 0 ? Utils.smoothstep(0.1, 0.6, facing) : 0);
    }

    render() { this.post.render(this.scene, this.camera, this.time); }

    /** World position to screen pixels; behind is true when off the back. */
    project(x, y, z) {
        const v = this.v1.set(x * S, z * S, y * S).project(this.camera);
        return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, behind: v.z > 1 };
    }
}

/** Turntable used on the character screens, drawn on its own small canvas. */
class Showcase {
    constructor(canvas) {
        this.canvas = canvas; loadNoise();
        const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
        r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15; r.shadowMap.enabled = true;
        this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60); this.time = 0; this.spin = 0.5;
        const key = new THREE.DirectionalLight(0xffc896, 5); key.position.set(-4, 7, 7); key.castShadow = true; Object.assign(key.shadow.camera, { left: -4, right: 4, top: 6, bottom: -2 }); key.shadow.mapSize.set(1024, 1024); key.shadow.normalBias = 0.03;
        this.rim = new THREE.DirectionalLight(0x66b8ff, 5); this.rim.position.set(5, 5, -7);
        this.scene.add(key, this.rim, new THREE.HemisphereLight(0x7aa6c0, 0x2a2420, 1.3));
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 0.1, 64), new THREE.MeshStandardMaterial({ color: 0x1b242a, roughness: 0.45, metalness: 0.4 })); disc.position.y = -0.05; disc.receiveShadow = true; this.disc = disc; this.scene.add(disc);
        this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.012, 8, 96).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff })); this.scene.add(this.ring);
    }
    async show(id) {
        if (this.want === id) return;
        this.want = id;
        await Models.load(id);
        if (this.want !== id) return;                 // another character was picked meanwhile
        if (this.rig) { this.scene.remove(this.rig.root); this.rig.dispose(); }
        this.id = id; const rig = (this.rig = createRig(id)), hunter = id in HunterClasses, data = HunterClasses[id] || MonsterTypes[id];
        this.scene.add(rig.root); this.size = hunter ? 2 : id === 'cragback' ? 4.9 : 4.7; this.t = 0;
        const R = hunter ? 0.8 : 2.7; this.disc.scale.set(R, 1, R); this.ring.scale.set(R, 1, R); this.ring.material.color.set(data.color); this.rim.color.set(data.color).lerp(new THREE.Color(0xffffff), 0.35);
    }
    render(dt) {
        if (!this.rig) return;
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return;
        const pr = Math.min(devicePixelRatio || 1, 2); if (this.w !== w || this.h !== h) { this.w = w; this.h = h; this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; }
        this.time += dt; this.t += dt; SHARED.uTime.value = this.time; if (!this.drag) this.spin += dt * 0.35;
        const cyc = this.t % 7, roar = cyc < 1.6 && !(this.id in HunterClasses);
        Animate.run(this.rig, { speed: 0, fwd: 0, side: 0, aimPitch: 0, grounded: true, vz: 0, time: this.time, action: roar ? 'roar' : null, t: cyc / 1.6, recoil: 0 }, dt);
        this.rig.root.rotation.y = this.spin;
        const s = this.size, wide = this.id in HunterClasses ? 1.5 : 6.4, d = Math.max(s * 1.18 / (2 * Math.tan(0.2269)), wide / (2 * Math.tan(0.2269) * this.camera.aspect));
        this.camera.position.set(0, s * 0.62, d); this.camera.lookAt(0, s * 0.46, 0); this.camera.updateProjectionMatrix();
        this.renderer.render(this.scene, this.camera);
    }
    dispose() { this.want = null; if (this.rig) this.rig.dispose(); this.renderer.dispose(); this.renderer.forceContextLoss(); }
}
