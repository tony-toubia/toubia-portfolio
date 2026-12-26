/**
 * Visual effects. Particles are launched from the CPU and simulated entirely in
 * the vertex shader; everything else is a small pool of reusable meshes.
 */
const SPRITE = { soft: 0, smoke: 1, spark: 2, ring: 3 };

class Particles {
    constructor(group, count, blending) {
        this.n = count; this.next = 0; this.dirty = false;
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
        this.a = {};
        for (const [k, s] of [['aPos', 4], ['aVel', 4], ['aCol', 4], ['aOpt', 4]]) { const at = new THREE.InstancedBufferAttribute(new Float32Array(count * s), s); at.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, at); this.a[k] = at; }
        this.a.aPos.array.fill(-99);
        g.instanceCount = count;
        this.additive = blending === THREE.AdditiveBlending;
        const m = glowMaterial({
            blending, uniforms: { uNow: { value: 0 } },
            // aPos: xyz + start, aVel: xyz + life, aCol: rgb + alpha, aOpt: size, growth, gravity, sprite
            vertex: `attribute vec4 aPos, aVel, aCol, aOpt; uniform float uNow; varying vec2 vU; varying vec4 vC; varying float vT, vS, vR;
                void main() {
                    float t = uNow - aPos.w, k = t / aVel.w; vU = position.xy; vT = k; vS = aOpt.w; vR = fract(aPos.w * 7.31 + aPos.x);
                    if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
                    float drag = 1.7; vec3 p = aPos.xyz + aVel.xyz * (1.0 - exp(-drag * t)) / drag; p.y -= 0.5 * aOpt.z * t * t;
                    float size = aOpt.x * (1.0 + aOpt.y * sqrt(k)) * (vS > 1.5 && vS < 2.5 ? 1.0 - k * 0.7 : 1.0);
                    vec4 mvPosition = viewMatrix * vec4(p, 1.0);
                    if (vS > 1.5 && vS < 2.5) {
                        vec3 v = aVel.xyz * exp(-drag * t); v.y -= aOpt.z * t; vec3 vv = mat3(viewMatrix) * v; vec2 d = normalize(vv.xy + 0.0001);
                        mvPosition.xy += d * position.y * size * (1.0 + length(vv.xy) * 0.09) + vec2(-d.y, d.x) * position.x * size * 0.22;
                    } else { float a = vR * 6.28 + (vS > 0.5 ? t * (vR - 0.5) * 1.6 : 0.0), c = cos(a), s = sin(a); mvPosition.xy += mat2(c, s, -s, c) * position.xy * size; }
                    gl_Position = projectionMatrix * mvPosition;
                    float fade = vS > 0.5 && vS < 1.5 ? smoothstep(0.0, 0.12, k) * (1.0 - k) * (1.0 - k * 0.3) : pow(1.0 - k, 1.4);
                    vC = vec4(aCol.rgb, aCol.a * fade * smoothstep(0.4, 1.6, -mvPosition.z));
                    #include <fog_vertex>
                }`,
            fragment: `varying vec2 vU; varying vec4 vC; varying float vT, vS, vR;
                void main() {
                    float r = length(vU), a; vec3 c = vC.rgb;
                    if (vS < 0.5) a = pow(max(0.0, 1.0 - r), 2.0);
                    else if (vS < 1.5) { vec4 n = texture2D(uNoise, vU * 0.21 + vR * 3.7 + vT * 0.06); a = smoothstep(1.0, 0.25, r + (n.g - 0.45) * 1.3) * (0.45 + n.r); c *= 0.6 + 0.8 * n.g + 0.35 * vU.y; }
                    else if (vS < 2.5) a = pow(max(0.0, 1.0 - abs(vU.x)), 2.0) * pow(max(0.0, 1.0 - abs(vU.y)), 0.8);
                    else a = smoothstep(0.12, 0.0, abs(r - 0.82));
                    a *= vC.a; if (a < 0.004) discard;
                    ${this.additive ? 'gl_FragColor = vec4(c * a, a);' : 'gl_FragColor = vec4(c, min(a, 1.0));\n#include <fog_fragment>'}
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`
        });
        this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = this.additive ? 8 : 7;
        group.add(this.mesh);
    }
    emit(x, y, z, vx, vy, vz, life, r, g, b, alpha, size, grow, gravity, sprite, delay = 0) {
        const i = this.next * 4, a = this.a; this.next = (this.next + 1) % this.n;
        const P = a.aPos.array, V = a.aVel.array, C = a.aCol.array, O = a.aOpt.array;
        P[i] = x; P[i + 1] = y; P[i + 2] = z; P[i + 3] = this.now + delay; V[i] = vx; V[i + 1] = vy; V[i + 2] = vz; V[i + 3] = life;
        C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = alpha; O[i] = size; O[i + 1] = grow; O[i + 2] = gravity; O[i + 3] = sprite;
        this.dirty = true;
    }
    update(now) {
        this.now = now; this.mesh.material.uniforms.uNow.value = now;
        if (this.dirty) { for (const k in this.a) this.a[k].needsUpdate = true; this.dirty = false; }
    }
}

class Effects {
    constructor(scene, map, quality) {
        this.map = map; this.q = quality; this.time = 0; this.live = [];
        this.group = new THREE.Group(); scene.add(this.group);
        this.glow = new Particles(this.group, quality.particles, THREE.AdditiveBlending);
        this.smoke = new Particles(this.group, quality.particles >> 1, THREE.NormalBlending);
        this.glow.now = this.smoke.now = 0;
        this.lights = Array.from({ length: quality.lights }, () => { const l = new THREE.PointLight(0xffffff, 0, 16, 1.7); this.group.add(l); return { l, t: 0, dur: 1, power: 0 }; });
        this.shake = 0; this.c = new THREE.Color();
        this.buildTracks(); this.buildDecalGeometry(); this.buildTracers();
        this.domeMesh = null; this.meshes = new Map();
    }

    // ---- primitives

    burst({ x, y, z, n, speed = 4, up = 0, life = 0.6, color = 0xffffff, power = 1, alpha = 1, size = 0.15, grow = 0, gravity = 0, sprite = 0, spread = 0.1, smoke = false, dir = null, cone = 0.4, delay = 0 }) {
        const c = this.c.set(color), sys = smoke ? this.smoke : this.glow, N = Math.max(1, Math.round(n * this.q.fx));
        for (let i = 0; i < N; i++) {
            let dx = Math.random() * 2 - 1, dy = Math.random() * 2 - 1, dz = Math.random() * 2 - 1; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
            if (dir) { dx = dir.x + dx * cone; dy = dir.y + dy * cone; dz = dir.z + dz * cone; }
            const s = speed * (0.35 + Math.random() * 0.85), v = 0.75 + Math.random() * 0.5;
            sys.emit(x + dx * spread, y + dy * spread, z + dz * spread, dx * s, dy * s + up, dz * s, life * (0.6 + Math.random() * 0.7), c.r * power * v, c.g * power * v, c.b * power * v, alpha, size * (0.7 + Math.random() * 0.7), grow, gravity, sprite, delay);
        }
    }

    light(x, y, z, color, power, dur) {
        let best = this.lights[0]; if (!best) return;
        for (const l of this.lights) if (l.power * (1 - l.t / l.dur) < best.power * (1 - best.t / best.dur)) best = l;
        best.l.position.set(x, y, z); best.l.color.set(color); best.t = 0; best.dur = dur; best.power = Math.min(26, power * 0.2);
    }

    addShake(amount, x, z) {
        const d = this.camera ? Math.hypot(this.camera.position.x - x, this.camera.position.z - z) : 0;
        this.shake = Math.min(1.2, this.shake + amount * Utils.clamp(1.25 - d / 38, 0, 1));
    }

    /** Ground-hugging disc whose look is chosen by a small shader snippet. */
    buildDecalGeometry() {
        const n = 12, P = [], I = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) P.push(i / n * 2 - 1, 0, j / n * 2 - 1);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i; I.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
        this.discGeo = new THREE.BufferGeometry(); this.discGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); this.discGeo.setIndex(I);
        this.styles = {
            ring: 'float w = 0.03 + 0.18 * (1.0 - k); a = smoothstep(w, 0.0, abs(r - mix(0.08, 0.95, 1.0 - pow(1.0 - k, 3.0)))) * (1.0 - k) * 2.0; a += (1.0 - smoothstep(0.0, 0.95, r)) * pow(1.0 - k, 4.0) * 0.8;',
            scorch: 'c = vec3(0.012, 0.010, 0.008); float n = texture2D(uNoise, vU * 0.3 + uSeed).g; a = smoothstep(0.95, 0.2, r + (n - 0.5) * 0.9) * 0.85 * (1.0 - smoothstep(0.7, 1.0, k)); e = uC * pow(1.0 - k, 14.0) * smoothstep(0.45, 0.6, n) * smoothstep(0.8, 0.2, r) * 5.0;',
            target: 'float pulse = 0.5 + 0.5 * sin(uTime * 9.0); float an = atan(vU.y, vU.x); a = smoothstep(0.045, 0.0, abs(r - 0.93)) * 1.5 + smoothstep(0.93, 0.2, r) * 0.0 + smoothstep(0.35, 0.95, r) * step(r, 0.95) * 0.28; a += smoothstep(0.03, 0.0, abs(r - 0.93 * k)) * 1.3; a += step(0.6, r) * step(r, 0.86) * step(0.86, abs(cos(an * 2.0 + uTime))) * 0.8 * pulse;',
            aim: 'float an = atan(vU.y, vU.x); a = smoothstep(0.05, 0.0, abs(r - 0.92)) * (0.55 + 0.45 * step(0.0, sin(an * 12.0 + uTime * 2.0))) * 1.4 + smoothstep(0.2, 0.92, r) * step(r, 0.92) * 0.16 + smoothstep(0.06, 0.03, r) * 1.4;',
            lava: 'vec4 n = texture2D(uNoise, vU * 0.33 + uSeed + uTime * vec2(0.010, 0.006)), m = texture2D(uNoise, vU * 0.8 + uSeed - uTime * 0.014); float edge = smoothstep(1.0, 0.72, r + (n.g - 0.5) * 0.7); float f = min(smoothstep(0.0, 0.05, k), smoothstep(1.0, 0.85, k)); float crust = smoothstep(0.05, 0.42, m.a); c = vec3(0.03, 0.012, 0.008); e = mix(vec3(6.0, 1.9, 0.35), vec3(0.5, 0.05, 0.01), crust) * edge * f; a = edge * f;',
            storm: 'float n = texture2D(uNoise, vU * 0.4 + uTime * 0.05).a; a = (1.0 - smoothstep(0.0, 0.08, n)) * smoothstep(1.0, 0.7, r) * (0.35 + 0.15 * sin(uTime * 40.0)) + smoothstep(0.03, 0.0, abs(r - 0.95)); a *= min(1.0, (1.0 - k) * 6.0);',
            nova: 'float n = texture2D(uNoise, vU * 0.35 + vec2(uTime * 0.05, -uTime * 0.04)).g; a = smoothstep(0.35, 1.0, r) * smoothstep(1.0, 0.94, r) * (0.25 + n * 0.4) + smoothstep(0.05, 0.0, abs(r - 0.95)) * 1.2; a *= min(1.0, min(k, 1.0 - k) * 10.0);',
            heal: 'a = smoothstep(0.12, 0.0, abs(r - k * 0.95)) * (1.0 - k) * 1.5 + smoothstep(1.0, 0.0, r) * (1.0 - k) * 0.3;',
            gloom: 'float n = texture2D(uNoise, vU * 0.4 + uTime * vec2(0.012, -0.009)).g; c = mix(vec3(0.008, 0.004, 0.014), vec3(0.05, 0.02, 0.09), n); a = smoothstep(1.0, 0.75, r + (n - 0.5) * 0.35) * 0.86 * min(1.0, min(k, 1.0 - k) * 9.0); e = uC * smoothstep(0.05, 0.0, abs(r - 0.93)) * 0.5;',
            shadow: 'c = vec3(0.0); a = smoothstep(1.0, 0.1, r) * 0.55;'
        };
        this.discMats = {};
    }

    disc(style, x, y, radius, color, dur, { power = 1.6, seed = Math.random() * 9 } = {}) {
        const dark = style === 'scorch' || style === 'lava' || style === 'gloom' || style === 'shadow';
        this.discMats[style] = this.discMats[style] || glowMaterial({
            blending: dark ? THREE.NormalBlending : THREE.AdditiveBlending, uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 }, uSeed: { value: 0 } },
            vertex: 'attribute float aH; varying vec2 vU; void main() { vU = position.xz; vec4 w = modelMatrix * vec4(position.x, 0.0, position.z, 1.0); w.y = aH; vec4 mvPosition = viewMatrix * w; mvPosition.z += 0.04; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }',
            fragment: `uniform vec3 uC; uniform float uK, uSeed; varying vec2 vU; void main() { float r = length(vU), k = uK, a = 0.0; vec3 c = uC, e = vec3(0.0); if (r > 1.0) discard; ${this.styles[style]}
                ${dark ? 'gl_FragColor = vec4(c + e, clamp(a, 0.0, 1.0));' : 'gl_FragColor = vec4(c * a, 1.0);'}\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }`
        });
        const g = new THREE.BufferGeometry(); g.setAttribute('position', this.discGeo.attributes.position); g.setIndex(this.discGeo.index);
        const n = this.discGeo.attributes.position.count, at = new THREE.BufferAttribute(new Float32Array(n), 1); g.setAttribute('aH', at);
        const mat = this.discMats[style].clone(); Object.assign(mat.uniforms, SHARED); mat.uniforms.uC.value = new THREE.Color(color).multiplyScalar(power); mat.uniforms.uSeed.value = seed;
        const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = dark ? 2 : 6;
        const d = { mesh: m, t: 0, dur, x: null, y: null, radius: 0, place: (px, py, r) => {
            if (d.x === px && d.y === py && d.radius === r) return;
            d.x = px; d.y = py; d.radius = r; m.position.set(px * S, 0, py * S); m.scale.set(r * S, 1, r * S);
            const P = this.discGeo.attributes.position;
            for (let i = 0; i < n; i++) at.array[i] = Math.max(this.map.height(px + P.getX(i) * r, py + P.getZ(i) * r), this.map.waterLevel) * S + 0.07;
            at.needsUpdate = true;
        }, update: () => { mat.uniforms.uK.value = Utils.clamp(d.t / d.dur, 0, 1); }, dispose: () => { g.deleteAttribute('position'); g.dispose(); mat.dispose(); } };
        d.place(x, y, radius); this.group.add(m); this.live.push(d);
        return d;
    }

    /** Camera-facing ribbon between two moving points; jag > 0 makes lightning. */
    ribbon(from, to, color, dur, { width = 0.08, jag = 0, power = 3, follow = true } = {}) {
        const N = jag ? 14 : 8, P = new Float32Array((N + 1) * 6), E = new Float32Array((N + 1) * 2), I = [];
        for (let i = 0; i <= N; i++) { E[i * 2] = -1; E[i * 2 + 1] = 1; if (i < N) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aE', new THREE.BufferAttribute(E, 1)); g.setIndex(I);
        const mat = glowMaterial({ uniforms: { uC: { value: new THREE.Color(color).multiplyScalar(power) }, uA: { value: 1 } }, vertex: 'attribute float aE; varying float vE; void main() { vE = aE; vec4 mvPosition = viewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }', fragment: 'uniform vec3 uC; uniform float uA; varying float vE; void main() { float a = pow(1.0 - abs(vE), 1.6); gl_FragColor = vec4((uC * a + vec3(1.5) * pow(a, 6.0)) * uA, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
        const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 9; this.group.add(m);
        const A = new THREE.Vector3(), B = new THREE.Vector3(), q = new THREE.Vector3(), side = new THREE.Vector3(), view = new THREE.Vector3(), off = Array.from({ length: N + 1 }, () => new THREE.Vector3());
        const pt = (e, out) => (e.isVector3 ? out.copy(e) : toWorld(e.x, e.y, e.z + (e.height || 0) * 0.6, out));
        const jitter = () => off.forEach((o, i) => o.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(jag * Math.sin((i / N) * Math.PI) * 2)); jitter();
        let first = true;
        this.live.push({ mesh: m, t: 0, dur, update: d => {
            if (first || follow) { pt(from, A); pt(to, B); }
            if (jag && !first && Math.random() < 0.5) jitter(); first = false;
            const dir = q.copy(B).sub(A).normalize().clone();
            for (let i = 0; i <= N; i++) { q.copy(A).lerp(B, i / N).add(off[i]); view.copy(this.camera.position).sub(q); side.copy(dir).cross(view).normalize().multiplyScalar(width * (jag ? 0.6 + Math.random() * 0.8 : 1)); P.set([q.x - side.x, q.y - side.y, q.z - side.z, q.x + side.x, q.y + side.y, q.z + side.z], i * 6); }
            g.attributes.position.needsUpdate = true; mat.uniforms.uA.value = Math.pow(1 - d.t / d.dur, 0.7);
        }, dispose: () => { g.dispose(); mat.dispose(); } });
    }

    // ---- footprints: a ring buffer of glowing ground marks

    buildTracks() {
        const N = 160, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
        this.trk = { i: 0, n: N, a: new THREE.InstancedBufferAttribute(new Float32Array(N * 4).fill(-999), 4), b: new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4) };
        g.setAttribute('aA', this.trk.a); g.setAttribute('aB', this.trk.b); g.instanceCount = N;
        const m = glowMaterial({ blending: THREE.NormalBlending, uniforms: { uNow: { value: 0 }, uShow: { value: 0 } },
            vertex: `attribute vec4 aA, aB; uniform float uNow; varying vec2 vU; varying float vK; void main() { vU = position.xz; vK = (uNow - aA.w) / 70.0; float c = cos(aB.x), s = sin(aB.x); vec2 q = vec2(position.x * 0.8, position.z) * aB.y; vec2 d = vec2(q.y * c - q.x * s, q.y * s + q.x * c);
                vec4 mvPosition = viewMatrix * vec4(aA.x + d.x, aA.y + dot(d, aB.zw) + 0.05, aA.z + d.y, 1.0); mvPosition.z += 0.03; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }`,
            fragment: `uniform float uShow; varying vec2 vU; varying float vK; void main() { if (vK > 1.0 || vK < 0.0) discard; float pad = smoothstep(0.62, 0.42, length(vU * vec2(1.0, 1.15) + vec2(0.0, 0.25))); for (int i = -1; i <= 1; i++) { vec2 q = vU - vec2(float(i) * 0.42, 0.52 - abs(float(i)) * 0.14); pad = max(pad, smoothstep(0.26, 0.14, length(q * vec2(1.25, 0.7)))); }
                float a = pad * (1.0 - vK); vec3 c = mix(vec3(0.01), vec3(1.5, 0.62, 0.16) * (1.0 - vK * 0.7), uShow); gl_FragColor = vec4(c, a * mix(0.65, 0.85, uShow));\n#include <fog_fragment>\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
        this.trk.mesh = new THREE.Mesh(g, m); this.trk.mesh.frustumCulled = false; this.trk.mesh.renderOrder = 2; this.group.add(this.trk.mesh);
    }
    track(t) {
        const T = this.trk, i = T.i * 4; T.i = (T.i + 1) % T.n; const h = this.map.height(t.x, t.y), e = 12;
        T.a.array.set([t.x * S, h * S, t.y * S, t.time], i); T.b.array.set([t.yaw, t.size * S * 0.55, (this.map.height(t.x + e, t.y) - h) / e, (this.map.height(t.x, t.y + e) - h) / e], i); T.a.needsUpdate = T.b.needsUpdate = true;
    }

    // ---- projectiles: instanced streaks for bullets, meshes for heavy ordnance

    buildTracers() {
        const N = 90, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
        this.tr = { n: N, a: new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), b: new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3), c: new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3) };
        g.setAttribute('aA', this.tr.a); g.setAttribute('aB', this.tr.b); g.setAttribute('aC', this.tr.c); g.instanceCount = 0;
        const m = glowMaterial({ vertex: 'attribute vec3 aA, aB, aC; varying vec2 vU; varying vec3 vC; void main() { vU = position.xy; vC = aC; vec3 a = (viewMatrix * vec4(aA, 1.0)).xyz, b = (viewMatrix * vec4(aB, 1.0)).xyz; vec3 d = normalize(b - a), s = normalize(cross(d, -a)); vec4 mvPosition = vec4(mix(a, b, position.y) + s * position.x * max(0.028, -a.z * 0.0022), 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }',
            fragment: 'varying vec2 vU; varying vec3 vC; void main() { float a = pow(1.0 - abs(vU.x), 1.5) * vU.y; gl_FragColor = vec4((vC * 5.0 + 3.0 * pow(vU.y, 8.0)) * a, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
        this.tr.mesh = new THREE.Mesh(g, m); this.tr.mesh.frustumCulled = false; this.tr.mesh.renderOrder = 9; this.group.add(this.tr.mesh);
        this.ord = {
            grenade: [new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshStandardMaterial({ color: 0x3a4030, emissive: 0xff5a10, emissiveIntensity: 1.2, roughness: 0.5 })],
            rocket: [new THREE.CylinderGeometry(0.03, 0.09, 0.6, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x80868c, roughness: 0.4 })],
            harpoon: [new THREE.CylinderGeometry(0.0, 0.05, 0.9, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xcfe8ee, emissive: 0x20a0b0, metalness: 0.7, roughness: 0.3 })],
            boulder: [null, null],
            lava: [new THREE.IcosahedronGeometry(0.8, 1), new THREE.MeshStandardMaterial({ color: 0x1c0d08, emissive: 0xff4a08, emissiveIntensity: 3, roughness: 0.9 })],
            orb: [new THREE.IcosahedronGeometry(0.36, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 6, 8) })],
            pylon: [mergeGeometries([new THREE.CylinderGeometry(0.05, 0.42, 3.4, 5).translate(0, 1.7, 0), new THREE.ConeGeometry(0.2, 1.7, 5).rotateZ(-0.5).translate(0.5, 0.7, 0), new THREE.ConeGeometry(0.18, 1.4, 5).rotateZ(0.55).translate(-0.42, 0.55, 0.2), new THREE.OctahedronGeometry(0.42, 0).translate(0, 3.7, 0)]), new THREE.MeshStandardMaterial({ color: 0x27485c, emissive: 0x2aa8d8, emissiveIntensity: 1.1, roughness: 0.3 })],
            trap: [mergeGeometries([new THREE.TorusGeometry(0.95, 0.06, 6, 26).rotateX(Math.PI / 2), ...Array.from({ length: 14 }, (_, i) => new THREE.ConeGeometry(0.07, 0.42, 5).translate(0, 0.2, 0).rotateZ(-0.35).translate(0.95, 0, 0).rotateY(i / 14 * 6.283))]), new THREE.MeshStandardMaterial({ color: 0x8a8f94, emissive: 0xffb020, emissiveIntensity: 0.35, metalness: 0.6, roughness: 0.35 })]
        };
    }

    sync(kind, list, seen, dt, each) {
        for (const p of list) {
            p.vid = p.vid || nextEntityId++; seen.add(p.vid);
            let m = this.meshes.get(p.vid);
            if (!m) { const [g, mat] = this.ord[kind(p)]; m = new THREE.Mesh(g, mat); m.castShadow = true; this.group.add(m); this.meshes.set(p.vid, m); }
            each(m, p, dt);
        }
    }

    updateProjectiles(game, dt) {
        const T = this.tr, seen = new Set(), heavy = []; let n = 0; const c = this.c;
        for (const p of game.projectiles) {
            if (p.kind !== 'bullet') { heavy.push(p); continue; }
            if (n >= T.n) continue;
            const l = Math.hypot(p.vx, p.vy, p.vz), len = Math.min(110, Math.hypot(p.x - p.sx, p.y - p.sy, p.z - p.sz)); if (len < 4) continue;
            c.set(p.color); T.a.array.set([(p.x - p.vx / l * len) * S, (p.z - p.vz / l * len) * S, (p.y - p.vy / l * len) * S], n * 3); T.b.array.set([p.x * S, p.z * S, p.y * S], n * 3); T.c.array.set([c.r, c.g, c.b], n * 3); n++;
        }
        T.mesh.geometry.instanceCount = n; T.a.needsUpdate = T.b.needsUpdate = T.c.needsUpdate = n > 0;
        this.sync(p => p.kind, heavy, seen, dt, (m, p) => {
            const x = p.x * S, y = p.z * S, z = p.y * S; m.position.set(x, y, z);
            if (p.kind === 'rocket' || p.kind === 'harpoon') m.lookAt(x + p.vx, y + p.vz, z + p.vy); else { m.rotation.x += dt * 5; m.rotation.y += dt * 3; }
            if (p.kind === 'boulder') m.scale.setScalar(1.05);
            if (p.kind === 'rocket') { this.burst({ x, y, z, n: 2, speed: 0.6, life: 0.3, color: 0xff8a30, power: 4, size: 0.2 }); this.burst({ x, y, z, n: 1, speed: 0.5, life: 0.9, color: 0x8a8580, alpha: 0.35, size: 0.25, grow: 2.2, sprite: 1, smoke: true }); }
            else if (p.kind === 'lava') this.burst({ x, y, z, n: 2, speed: 1, life: 0.6, color: 0xff5a10, power: 3, size: 0.25, gravity: 4 });
            else if (p.kind === 'orb') { this.burst({ x, y, z, n: 2, speed: 0.8, life: 0.3, color: 0x40c8ff, power: 2.5, size: 0.42 }); if (Math.random() < 0.3) this.burst({ x, y, z, n: 1, speed: 5, life: 0.25, color: 0xa0f0ff, power: 3, size: 0.12, sprite: 2 }); }
            else if (p.kind === 'boulder') this.burst({ x, y, z, n: 1, speed: 0.8, life: 0.7, color: 0x6a5c4c, alpha: 0.5, size: 0.3, grow: 1.6, sprite: 1, smoke: true });
            else if (p.kind === 'grenade' && Math.random() < 0.5) this.burst({ x, y, z, n: 1, speed: 0.2, life: 0.4, color: 0xffa040, power: 2, size: 0.1 });
        });
        this.sync(() => 'pylon', game.pylons, seen, dt, (m, p) => { m.position.set(p.x * S, p.z * S - 0.2, p.y * S); m.rotation.y += dt * 0.6; if (Math.random() < dt * 9) this.burst({ x: m.position.x, y: m.position.y + 3.7, z: m.position.z, n: 2, speed: 2.5, life: 0.3, color: 0x70e4ff, power: 3, size: 0.12, sprite: 2 }); });
        this.sync(() => 'trap', game.traps, seen, dt, (m, p) => { m.position.set(p.x * S, p.z * S + 0.05, p.y * S); const k = 1 - Math.max(0, p.arm) / 0.6; m.scale.set(k, k, k); });
        for (const [id, m] of this.meshes) if (!seen.has(id)) { this.group.remove(m); this.meshes.delete(id); }
    }

    // ---- composed effects

    muzzle(p, dir, color, big = 1) {
        const [x, y, z] = [p.x * S, p.z * S, p.y * S];
        this.burst({ x, y, z, n: 3, speed: 2.5 * big, life: 0.07, color, power: 6, size: 0.17 * big, dir, cone: 0.25 });
        this.burst({ x, y, z, n: 1, speed: 0.3, life: 0.05, color: 0xffffff, power: 5, size: 0.3 * big });
        if (big > 1) this.burst({ x, y, z, n: 4, speed: 2, life: 0.7, color: 0x9a9690, alpha: 0.3, size: 0.2, grow: 2, sprite: 1, smoke: true, dir, cone: 0.4 });
        this.light(x, y, z, color, 14 * big, 0.06);
    }

    explosion(e) {
        const [x, y, z] = [e.x * S, e.z * S, e.y * S], R = e.radius * S, col = e.color || 0xff8a30, k = e.kind;
        this.disc('ring', e.x, e.y, e.radius * 1.15, col, 0.55, { power: 2 });
        this.light(x, y + 1, z, col, 90 + R * 25, 0.45);
        this.addShake(0.12 + R * 0.05, x, z);
        const energy = k === 'spark' || k === 'pulse' || k === 'warp';
        this.burst({ x, y: y + 0.4, z, n: 1, speed: 0, life: 0.16, color: 0xffffff, power: 7, size: R * 0.55 });
        if (energy) {
            this.burst({ x, y: y + 0.5, z, n: 26, speed: R * 2.6, life: 0.45, color: col, power: 4, size: 0.2, sprite: 2 });
            this.burst({ x, y: y + 0.5, z, n: 14, speed: R * 1.1, life: 0.5, color: col, power: 1.6, size: R * 0.22, grow: 0.5 });
            for (let i = 0; i < (k === 'pulse' ? 9 : 4); i++) { const a = Math.random() * 6.28; this.ribbon(new THREE.Vector3(x, y + 0.8, z), new THREE.Vector3(x + Math.cos(a) * R, y + 0.1 + Math.random(), z + Math.sin(a) * R), col, 0.25, { width: 0.05, jag: 0.35, follow: false }); }
            return;
        }
        const dirt = k === 'slam' || k === 'boulder';
        if (!dirt) {
            this.burst({ x, y: y + 0.4, z, n: 22, speed: R * 1.5, up: 1.5, life: 0.5, color: 0xff7a20, power: 3.5, size: R * 0.24, grow: 0.7 });
            this.burst({ x, y: y + 0.4, z, n: 10, speed: R * 0.8, up: 2, life: 0.32, color: 0xffd070, power: 5, size: R * 0.28 });
            this.burst({ x, y: y + 0.3, z, n: 26, speed: R * 3.4, up: 3, life: 0.8, color: 0xffa040, power: 5, size: 0.13, gravity: 11, sprite: 2 });
        }
        this.burst({ x, y: y + 0.3, z, n: dirt ? 30 : 14, speed: R * (dirt ? 1.5 : 0.9), up: dirt ? 1.2 : 2, life: 1.6, color: dirt ? 0x76644e : 0x35302c, alpha: 0.62, size: R * 0.3, grow: 1.4, sprite: 1, smoke: true, spread: R * 0.3 });
        this.burst({ x, y: y + 0.2, z, n: dirt ? 26 : 10, speed: R * 2, up: 5, life: 1, color: 0x2a221a, alpha: 1, size: 0.11, gravity: 15, smoke: true });
        this.disc('scorch', e.x, e.y, e.radius * 0.95, dirt ? 0x000000 : 0xff5a10, 14);
    }

    handle(e, view) {
        const at = o => [o.x * S, o.z * S, o.y * S], mid = o => [o.x * S, (o.z + (o.height || 0) * 0.55) * S, o.y * S];
        switch (e.type) {
            case 'shoot': { const a = e.ent.aim || e, d = new THREE.Vector3(a.x - e.x, a.z - e.z, a.y - e.y).normalize(); if (e.ent.kind === 'hunter') this.muzzle(e, d, e.color, e.kind === 'bullet' ? 1 : 2.2); else this.burst({ x: e.x * S, y: e.z * S, z: e.y * S, n: 12, speed: 3, life: 0.3, color: e.color, power: 3, size: 0.3 }); break; }
            case 'impact': {
                const [x, y, z] = [e.x * S, e.z * S, e.y * S];
                if (e.wet) { this.burst({ x, y, z, n: 8, speed: 1.5, up: 3.5, life: 0.5, color: 0x9ac0c8, alpha: 0.7, size: 0.1, gravity: 12, smoke: true }); break; }
                if (e.kind === 'bullet' && !e.ent) { this.burst({ x, y, z, n: 3, speed: 4, up: 1, life: 0.25, color: 0xffc070, power: 3, size: 0.07, sprite: 2, gravity: 9 }); this.burst({ x, y, z, n: 2, speed: 0.7, up: 0.6, life: 0.6, color: 0x6a5f50, alpha: 0.4, size: 0.13, grow: 1.6, sprite: 1, smoke: true }); }
                if (e.kind === 'harpoon') this.burst({ x, y, z, n: 16, speed: 5, life: 0.4, color: 0x59f2ff, power: 3, size: 0.12, sprite: 2 });
                break;
            }
            case 'blast': this.explosion(e); break;
            case 'melee': this.slash(e); break;
            case 'slam': { const [x, y, z] = at(e); this.addShake(0.5, x, z); break; }
            case 'land': if (e.ent.kind === 'monster') { const [x, y, z] = at(e); this.addShake(0.28, x, z); this.dust(e, 14, e.ent.radius * S); } else this.dust(e, 4, 0.4); break;
            case 'jump': this.dust(e.ent, e.ent.kind === 'monster' ? 10 : 3, e.ent.radius * S); break;
            case 'dash': if (e.ent.kind === 'hunter') { const [x, y, z] = mid(e.ent); this.burst({ x, y, z, n: 16, speed: 5, life: 0.28, color: 0x60c8ff, power: 4, size: 0.2, dir: new THREE.Vector3(-e.dx, 0.05, -e.dy), cone: 0.25 }); this.light(x, y, z, 0x60c8ff, 25, 0.25); } else this.dust(e.ent, 16, e.ent.radius * S * 1.4); break;
            case 'track': this.track(e); break;
            case 'beam': this.ribbon(e.from, e.to, e.color, 0.45, { width: 0.07, jag: 0.05 }); { const [x, y, z] = mid(e.to); this.burst({ x, y, z, n: 12, speed: 1.5, up: 1, life: 0.6, color: e.color, power: 2.5, size: 0.12 }); } break;
            case 'arc': this.ribbon(e.from, e.to, e.color, e.dur, { width: 0.1, jag: 0.45, power: 2.6 }); break;
            case 'echoBack': { const [x, y, z] = mid(e.ent); this.ribbon(e.from, { x: e.ent.x, y: e.ent.y, z: e.ent.z, height: e.ent.height }, 0xc95cff, 0.5, { width: 0.5, jag: 0.15, power: 2.5 }); for (const p of [e.from, e.ent]) this.burst({ x: p.x * S, y: p.z * S + 1.5, z: p.y * S, n: 26, speed: 4, life: 0.6, color: 0xc95cff, power: 2.4, size: 0.3, spread: 1 }); this.light(x, y, z, 0xc95cff, 60, 0.4); break; }
            case 'updraft': { const [x, y, z] = at(e), R = e.radius * S; this.disc('ring', e.x, e.y, e.radius, 0x9fe8ff, 0.6); for (let i = 0; i < 6; i++) { const a = i * 1.05; this.burst({ x: x + Math.cos(a) * R * 0.6, y, z: z + Math.sin(a) * R * 0.6, n: 7, speed: 1.5, up: 13, life: 0.8, color: 0xa8ecff, power: 2.2, size: 0.16, sprite: 2, spread: R * 0.3 }); } this.dust(e, 26, R * 0.6); break; }
            case 'erupt': { const [x, y, z] = at(e); this.dust(e, 5, 1.1); this.burst({ x, y: y + 0.2, z, n: 7, speed: 3, up: 6, life: 0.8, color: 0x2a221a, alpha: 1, size: 0.13, gravity: 15, smoke: true }); this.burst({ x, y: y + 0.2, z, n: 4, speed: 2, up: 4, life: 0.5, color: 0xff8a30, power: 4, size: 0.12 }); this.addShake(0.12, x, z); break; }
            case 'heal': { const [x, y, z] = at(e.ent); this.burst({ x, y: y + 0.6, z, n: 6, speed: 0.6, up: 1.6, life: 0.8, color: 0x50ff90, power: 2, size: 0.1, spread: 0.5 }); break; }
            case 'healBurst': { const [x, y, z] = at(e.ent); this.disc('heal', e.ent.x, e.ent.y, e.radius, 0x40ff88, 0.8); this.burst({ x, y: y + 0.5, z, n: 34, speed: 5, up: 2, life: 0.9, color: 0x50ff90, power: 2.2, size: 0.14 }); this.light(x, y + 1, z, 0x50ff90, 50, 0.6); break; }
            case 'buff': case 'revived': { const [x, y, z] = at(e.ent), c = e.color || 0x50ff90; this.disc('heal', e.ent.x, e.ent.y, 90, c, 0.6); this.burst({ x, y: y + 0.3, z, n: 22, speed: 1, up: 3.2, life: 0.8, color: c, power: 3, size: 0.12, spread: 0.7, sprite: 2 }); this.light(x, y + 1, z, c, 35, 0.5); break; }
            case 'shield': break;
            case 'vanish': { const [x, y, z] = at(e); this.burst({ x, y: y + 1.5, z, n: 34, speed: 3, life: 0.8, color: e.color, power: 2.2, size: 0.4, spread: 1.2 }); this.burst({ x, y: y + 1.5, z, n: 14, speed: 1.5, life: 1.3, color: 0x2a1c38, alpha: 0.7, size: 0.7, grow: 1.4, sprite: 1, smoke: true, spread: 1 }); this.light(x, y + 2, z, e.color, 60, 0.4); break; }
            case 'zone': this.zone(e); break;
            case 'strike': { const [x, y, z] = at(e); for (let i = 0; i < 2; i++) this.ribbon(new THREE.Vector3(x + (Math.random() - 0.5) * 9, y + 34, z + (Math.random() - 0.5) * 9), new THREE.Vector3(x, y, z), 0x9fe8ff, 0.22 + i * 0.1, { width: 0.2 - i * 0.1, jag: 1.7, power: 4, follow: false }); this.light(x, y + 3, z, 0xa0e8ff, 260, 0.3); view.flash(0x203848); break; }
            case 'orbitalHit': { const [x, y, z] = at(e); this.pillar(x, y, z, e.radius * S * 0.75, 0xffc070, 0.9); view.flash(0x504030); this.addShake(0.9, x, z); break; }
            case 'trap': { const [x, y, z] = at(e); this.burst({ x, y, z, n: 10, speed: 2, life: 0.4, color: 0xffc040, power: 2, size: 0.1, sprite: 2 }); break; }
            case 'trapSnap': { const [x, y, z] = at(e); this.burst({ x, y: y + 0.4, z, n: 30, speed: 6, up: 2, life: 0.5, color: 0xffd060, power: 4, size: 0.12, sprite: 2, gravity: 9 }); this.light(x, y + 1, z, 0xffc040, 60, 0.4); break; }
            case 'dome': this.dome(e); break;
            case 'cocoon': { const [x, y, z] = at(e.ent); this.disc('nova', e.ent.x, e.ent.y, e.ent.radius * 3, e.ent.color, 5); this.light(x, y + 2, z, e.ent.color, 40, 5); break; }
            case 'evolved': { const [x, y, z] = at(e.ent), c = e.ent.color; this.disc('ring', e.ent.x, e.ent.y, 500, c, 1.1, { power: 3 }); this.pillar(x, y, z, 1.8, c, 1); this.burst({ x, y: y + 2, z, n: 60, speed: 11, up: 3, life: 1, color: c, power: 4, size: 0.2, sprite: 2, gravity: 6 }); this.dust(e.ent, 40, 4); this.light(x, y + 3, z, c, 300, 1); this.addShake(1, x, z); break; }
            case 'plateBreak': { const [x, y, z] = mid(e.ent); this.burst({ x, y, z, n: 34, speed: 7, up: 2, life: 0.8, color: 0x9fd0ff, power: 3, size: 0.14, sprite: 2, gravity: 10 }); this.disc('ring', e.ent.x, e.ent.y, 160, 0x9fd0ff, 0.5); break; }
            case 'down': { const [x, y, z] = at(e.ent); this.disc('ring', e.ent.x, e.ent.y, 120, 0xff3020, 0.8); this.dust(e.ent, 6, 0.5); break; }
            case 'death': { const [x, y, z] = mid(e.ent); this.burst({ x, y, z, n: e.ent.kind === 'monster' ? 90 : 14, speed: e.ent.kind === 'monster' ? 8 : 2, up: 1, life: 1, color: e.ent.kind === 'wildlife' ? 0x5a1812 : e.ent.color, power: e.ent.kind === 'wildlife' ? 1 : 3, size: 0.22, gravity: 5 }); this.dust(e.ent, 12, e.ent.radius * S); break; }
            case 'eaten': { const [x, y, z] = at(e); this.burst({ x, y: y + 0.4, z, n: 20, speed: 1, up: 2.4, life: 0.8, color: 0xffc060, power: 2.4, size: 0.13, spread: 0.6 }); break; }
            case 'relayHit': view.world.relayFlash = 0.8; if (Math.random() < 0.5) { const x = e.x * S, y = e.z * S + 2 + Math.random() * 4, z = e.y * S; this.burst({ x, y, z, n: 12, speed: 6, life: 0.5, color: 0xffa040, power: 4, size: 0.1, sprite: 2, gravity: 9, spread: 1.8 }); } break;
            case 'spotted': { const [x, y, z] = mid(e.ent); this.burst({ x, y: y + 1, z, n: 1, speed: 0, life: 0.6, color: 0xff5030, power: 2, size: 1.2, grow: 2, sprite: 3 }); break; }
            case 'smell': this.disc('ring', e.ent.x, e.ent.y, 1500, 0xffa030, 1.6, { power: 1.2 }); break;
            case 'scan': { const y = this.map.height(e.x, e.y); this.pillar(e.x * S, y * S, e.y * S, 3, 0x40c0ff, 1.6); break; }
            case 'startle': this.startle(e.ent); break;
            case 'drop': { const [x, y, z] = at(e.ent); this.light(x, y, z, 0x60c8ff, 60, 1.2); break; }
        }
    }

    dust(e, n, r) { const z = e.z !== undefined ? e.z : this.map.height(e.x, e.y); this.burst({ x: e.x * S, y: z * S + 0.15, z: e.y * S, n, speed: 1.4 + r, up: 0.5, life: 1.1, color: 0x7a6a54, alpha: 0.42, size: 0.25 + r * 0.16, grow: 1.7, sprite: 1, smoke: true, spread: r * 0.5 }); }

    /** Small birds burst out of the undergrowth when an animal bolts. */
    startle(w) { if (Math.random() < 0.6) return; const x = w.x * S, z = w.y * S, y = w.z * S + 1; for (let i = 0; i < 5; i++) this.burst({ x, y, z, n: 1, speed: 3, up: 5.5, life: 2.2, color: 0x101418, alpha: 0.95, size: 0.16, smoke: true, sprite: 2, gravity: -0.4, spread: 1 }); }

    slash(e) {
        const u = e.ent, R = e.range * S, h = (u.z + u.height * 0.5) * S, g = new THREE.BufferGeometry(), N = 18, P = [], A = [], I = [], dir = Math.random() < 0.5 ? 1 : -1, tilt = (Math.random() - 0.5) * 0.7;
        for (let i = 0; i <= N; i++) { const a = e.yaw + (i / N - 0.5) * 2.2 * dir; for (const r of [0.55, 1.05]) { P.push(Math.cos(a) * R * r, (i / N - 0.5) * tilt * R, Math.sin(a) * R * r); A.push(i / N, r > 1 ? 1 : 0); } if (i < N) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aU', new THREE.Float32BufferAttribute(A, 2)); g.setIndex(I);
        const m = glowMaterial({ uniforms: { uC: { value: new THREE.Color(e.color).multiplyScalar(2.6) }, uK: { value: 0 } }, vertex: 'attribute vec2 aU; varying vec2 vU; void main() { vU = aU; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }', fragment: 'uniform vec3 uC; uniform float uK; varying vec2 vU; void main() { float head = uK * 1.7; float a = smoothstep(head - 0.75, head, vU.x) * step(vU.x, head); float claws = 0.35 + 0.65 * pow(abs(sin(vU.y * 9.4)), 3.0); a *= pow(vU.y, 0.8) * claws * (1.0 - uK); gl_FragColor = vec4(uC * a + pow(a, 4.0), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
        const mesh = new THREE.Mesh(g, m); mesh.position.set(u.x * S, h, u.y * S); mesh.frustumCulled = false; mesh.renderOrder = 9; this.group.add(mesh);
        this.live.push({ mesh, t: 0, dur: 0.3, update: d => { m.uniforms.uK.value = d.t / d.dur; mesh.position.set(u.x * S, h, u.y * S); }, dispose: () => { g.dispose(); m.dispose(); } });
    }

    pillar(x, y, z, r, color, dur) {
        const g = new THREE.CylinderGeometry(r, r * 1.15, 60, 24, 1, true).translate(0, 30, 0), m = glowMaterial({ fog: false, uniforms: { uC: { value: new THREE.Color(color).multiplyScalar(3) }, uK: { value: 0 } }, vertex: 'varying vec2 vU; varying vec3 vN, vV; void main() { vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }', fragment: 'uniform vec3 uC; uniform float uK; varying vec2 vU; varying vec3 vN, vV; void main() { float e = pow(abs(dot(normalize(vN), normalize(vV))), 1.5); float n = texture2D(uNoise, vec2(vU.x * 2.0, vU.y * 2.0 - uTime * 1.5)).g; gl_FragColor = vec4(uC * e * (0.5 + n) * pow(1.0 - vU.y, 1.3) * (1.0 - uK) * smoothstep(0.0, 0.08, uK), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' });
        const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.renderOrder = 9; this.group.add(mesh);
        this.live.push({ mesh, t: 0, dur, update: d => { const k = d.t / d.dur; m.uniforms.uK.value = k; mesh.scale.set(1 - k * 0.6, 1, 1 - k * 0.6); }, dispose: () => { g.dispose(); m.dispose(); } });
    }

    zone(z) {
        const style = { orbital: 'target', storm: 'storm', eye: 'nova', lava: 'lava', fuse: 'target', echo: 'aim', gloom: 'gloom', bedrock: 'target' }[z.kind], color = { orbital: 0xff5a28, storm: 0x60d0ff, eye: 0x70d8ff, lava: 0xff5010, fuse: 0xff6a18, echo: 0xc95cff, gloom: 0x8a40d0, bedrock: 0xffa02e }[z.kind];
        const d = style && this.disc(style, z.x, z.y, z.radius, color, z.dur), base = d && d.update;
        const o = { t: 0, dur: z.dur, update: () => {
            const x = z.x * S, y = z.z * S, w = z.y * S, R = z.radius * S;
            // The zone can end early, for example when Backdraft sets a fire off.
            if (d && z.t >= z.dur) d.dur = Math.min(d.dur, d.t + 0.15);
            if (z.t >= z.dur) return;
            if (z.kind === 'eye') for (let i = 0; i < 3; i++) { const a = Math.random() * 6.28; this.burst({ x: x + Math.cos(a) * R, y: y + Math.random() * 3.5, z: w + Math.sin(a) * R, n: 1, speed: 9, life: 0.45, color: 0x9fe8ff, power: 2, size: 0.16, sprite: 2, dir: new THREE.Vector3(-Math.sin(a), 0.1, Math.cos(a)), cone: 0.12 }); }
            if (z.kind === 'fuse') this.burst({ x, y: y + 2.1, z: w, n: 2, speed: 2, up: 1.5, life: 0.35, color: 0xffb040, power: 5, size: 0.1, sprite: 2, gravity: 6 });
            if (z.kind === 'echo') this.burst({ x, y: y + Math.random() * 3.5, z: w, n: 1, speed: 0.4, up: 0.6, life: 0.7, color: 0xc95cff, power: 2.4, size: 0.3, spread: 0.7 });
            if (z.kind === 'gloom') { const a = Math.random() * 6.28, r = R * Math.sqrt(Math.random()); this.burst({ x: x + Math.cos(a) * r, y: y + 0.6, z: w + Math.sin(a) * r, n: 1, speed: 0.6, up: 0.5, life: 1.8, color: 0x120a1c, alpha: 0.55, size: 1.1, grow: 1, sprite: 1, smoke: true }); }
            if (z.kind === 'bedrock' && Math.random() < 0.5) this.dust(z, 1, 1.2);
            if (z.kind === 'lava' && Math.random() < 0.5) { const a = Math.random() * 6.28, r = R * Math.sqrt(Math.random()) * 0.8; this.burst({ x: x + Math.cos(a) * r, y: y + 0.1, z: w + Math.sin(a) * r, n: 1, speed: 0.4, up: 2, life: 0.9, color: 0xff6a18, power: 4, size: 0.1 }); if (Math.random() < 0.3) this.light(x, y + 1, w, 0xff5a10, 30, 0.4); }
            if (d && (z.follow || z.shrinks)) d.place(z.x, z.y, z.radius);
        } };
        this.live.push(o); if (base) d.update = base;
    }

    dome(D) {
        if (this.domeMesh) this.domeMesh.t = 99;
        const m = glowMaterial({ uniforms: { uK: { value: 0 }, uLeft: { value: 1 } }, vertex: 'varying vec3 vP, vN, vV; void main() { vP = position; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }',
            fragment: `uniform float uK, uLeft; varying vec3 vP, vN, vV;
                float hex(vec2 p) { p.x *= 1.1547; p.y += mod(floor(p.x), 2.0) * 0.5; p = abs(fract(p) - 0.5); return abs(max(p.x * 1.5 + p.y, p.y * 2.0) - 1.0); }
                void main() { vec3 n = normalize(vP); float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0); vec2 uv = vec2(atan(n.z, n.x) * 9.0, n.y * 13.0); float h = 1.0 - smoothstep(0.0, 0.09, hex(uv)); float sweep = smoothstep(0.12, 0.0, abs(fract(n.y * 1.2 - uTime * 0.25) - 0.5)); float grow = step(n.y, uK * 1.4);
                    vec3 c = mix(vec3(1.0, 0.35, 0.15), vec3(0.20, 0.75, 1.0), smoothstep(0.0, 0.3, uLeft)); float base = smoothstep(0.12, 0.0, n.y); gl_FragColor = vec4(c * (h * (0.16 + sweep * 0.7) + f * 0.38 + base * 1.0 + 0.02) * grow * (1.0 + 3.0 * smoothstep(0.1, 0.0, abs(n.y - uK * 1.4)) * step(uK, 0.9)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }` });
        const g = new THREE.SphereGeometry(1, 64, 28, 0, 6.2832, 0, 1.62), mesh = new THREE.Mesh(g, m); mesh.position.set(D.x * S, D.z * S - 0.5, D.y * S); mesh.scale.setScalar(D.radius * S); mesh.renderOrder = 10; this.group.add(mesh);
        this.light(D.x * S, D.z * S + 3, D.y * S, 0x40c0ff, 200, 0.8);
        this.domeMesh = { mesh, t: 0, dur: D.total, update: d => { m.uniforms.uK.value = Math.min(1, d.t / 0.7) * (d.dur - d.t < 0.4 ? Math.max(0, (d.dur - d.t) / 0.4) : 1); m.uniforms.uLeft.value = 1 - d.t / d.dur; }, dispose: () => { g.dispose(); m.dispose(); } };
        this.live.push(this.domeMesh);
    }

    update(dt, game) {
        this.time = game.time;
        this.glow.update(this.time); this.smoke.update(this.time);
        this.trk.mesh.material.uniforms.uNow.value = this.time;
        for (const l of this.lights) { l.t += dt; l.l.intensity = l.t < l.dur ? l.power * Math.pow(1 - l.t / l.dur, 1.5) : 0; }
        for (const d of this.live) { d.t += dt; if (d.t < d.dur) d.update(d); else { if (d.mesh) { this.group.remove(d.mesh); d.dispose(); } d.done = true; } }
        this.live = this.live.filter(d => !d.done);
        this.shake = Math.max(0, this.shake - dt * 1.9);
        this.updateProjectiles(game, dt);
    }

    dispose() {
        for (const d of this.live) if (d.mesh) d.dispose();
        this.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
        this.group.removeFromParent();
    }
}
