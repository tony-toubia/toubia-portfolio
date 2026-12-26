/**
 * Draws the hunting ground: terrain, sky, water, rocks, trees, undergrowth and
 * grass. Everything is generated; there are no asset files.
 */
const S = WORLD_SCALE;
const toWorld = (x, y, z = 0, out = new THREE.Vector3()) => out.set(x * S, z * S, y * S);

const UP_NORMAL = `!float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;`;
const DITHER = 'float dth = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));';

/** Unlit shader material with fog and correct output in both render paths. */
function glowMaterial({ uniforms = {}, vertex, fragment, blending = THREE.AdditiveBlending, side = THREE.DoubleSide, depthTest = true, fog = true }) {
    return new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...SHARED, ...uniforms },
        vertexShader: `uniform float uTime; uniform sampler2D uNoise; uniform vec3 uPlayer;\n${fog ? '#include <fog_pars_vertex>' : ''}\n${vertex}`,
        fragmentShader: `uniform float uTime; uniform sampler2D uNoise;\n${fog ? '#include <fog_pars_fragment>' : ''}\n${fragment}`,
        transparent: true, depthWrite: false, depthTest, blending, side, fog
    });
}

class World {
    constructor(scene, map, quality) {
        this.scene = scene; this.map = map; this.q = quality;
        this.group = new THREE.Group();
        scene.add(this.group);
        this.rng = new Random(map.seed ^ 0x77);
        this.noise = new Noise(map.seed + 5);
        this.buildFieldTextures();
        this.buildSky();
        this.buildTerrain();
        this.buildWater();
        this.buildRocks();
        this.buildTrees();
        this.buildUndergrowth();
        this.buildGrass();
        this.buildMotes();
        this.buildRelay();
        this.walls = new Map();
    }

    // ------------------------------------------------------------ shared data

    buildFieldTextures() {
        const m = this.map, n = m.cells + 1;
        const h = new Float32Array(n * n);
        for (let i = 0; i < h.length; i++) h[i] = m.heights[i] * S;
        this.heightTex = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType);
        this.heightTex.needsUpdate = true;
        // r: grass density, g: forest, b: grove, a: distance to water
        const N = 256, d = new Uint8Array(N * N * 4);
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const x = (i + 0.5) / N * m.size, y = (j + 0.5) / N * m.size, o = (j * N + i) * 4, z = m.height(x, y);
            const f = m.forest(x, y), slope = m.slope(x, y);
            let g = Utils.smoothstep(m.waterLevel + 6, m.waterLevel + 26, z) * (1 - Utils.smoothstep(0.45, 0.8, slope)) * (0.42 + 0.58 * Utils.smoothstep(-0.3, 0.15, this.noise.fbm(x / 170, y / 170, 3)));
            for (const c of m.clearings) g *= 0.25 + 0.75 * Utils.smoothstep(c.r * 0.35, c.r * 1.1, Utils.distance(c.x, c.y, x, y));
            d[o] = g * 255; d[o + 1] = f * 255; d[o + 2] = m.grove(x, y) * 255; d[o + 3] = Utils.clamp((z - m.waterLevel) * 2 + 60, 0, 255);
        }
        this.fieldTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
        this.fieldTex.magFilter = this.fieldTex.minFilter = THREE.LinearFilter; this.fieldTex.needsUpdate = true;
        this.fields = { uHeights: { value: this.heightTex }, uField: { value: this.fieldTex }, uMap: { value: new THREE.Vector4(m.origin * S, m.cell * S, m.size * S, m.waterLevel * S) } };
    }

    static get FIELD_GLSL() {
        return `uniform sampler2D uHeights, uField; uniform vec4 uMap;
            float groundAt(vec2 p) {
                vec2 f = (p - uMap.x) / uMap.y; ivec2 i = ivec2(floor(f)); f = fract(f);
                float a = texelFetch(uHeights, i, 0).r, b = texelFetch(uHeights, i + ivec2(1, 0), 0).r, c = texelFetch(uHeights, i + ivec2(0, 1), 0).r, d = texelFetch(uHeights, i + ivec2(1, 1), 0).r;
                return f.x + f.y <= 1.0 ? a + (b - a) * f.x + (c - a) * f.y : d + (c - d) * (1.0 - f.x) + (b - d) * (1.0 - f.y);
            }`;
    }

    // ------------------------------------------------------------ sky

    buildSky() {
        const mat = new THREE.ShaderMaterial({
            uniforms: { ...SHARED }, side: THREE.BackSide, depthWrite: false, fog: false,
            vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
            fragmentShader: `uniform float uTime; uniform sampler2D uNoise; varying vec3 vDir; ${ATMOSPHERE}
                float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
                void main() {
                    vec3 d = normalize(vDir), sun = ${glsl3(LOOK.sun)};
                    vec3 c = atmosphere(d);
                    float up = max(d.y, 0.0);
                    vec3 cell = floor(d * 190.0); float st = hash(cell);
                    c += vec3(0.8, 0.9, 1.0) * step(0.9965, st) * smoothstep(0.25, 0.8, up) * (0.4 + 0.6 * sin(uTime * 2.0 + st * 900.0)) * 0.7;
                    // Ringed giant low over the mountains, opposite the sun.
                    vec3 pc = normalize(vec3(0.72, 0.36, 0.42)), px = normalize(cross(vec3(0.25, 1.0, 0.0), pc)), py = cross(pc, px);
                    vec2 q = vec2(dot(d, px), dot(d, py)) / 0.19; float facing = step(0.0, dot(d, pc)), r = length(q);
                    if (r < 1.0) {
                        vec3 n = vec3(q, sqrt(1.0 - r * r)); vec3 sl = normalize(vec3(dot(sun, px), dot(sun, py), 0.35));
                        float l = smoothstep(-0.15, 0.7, dot(n, sl)); float band = texture2D(uNoise, vec2(q.y * 0.45 + 0.1, q.x * 0.05)).r;
                        vec3 pcol = mix(vec3(0.30, 0.42, 0.50), vec3(0.62, 0.50, 0.42), band);
                        c = mix(c, pcol * l * 0.9 + c * 0.72, facing * smoothstep(1.0, 0.97, r) * 0.85);
                    }
                    vec2 rq = vec2(q.x, q.y * 3.6 + q.x * 0.5); float rr = length(rq);
                    float ring = smoothstep(1.35, 1.42, rr) * smoothstep(2.25, 2.1, rr) * (0.45 + 0.55 * texture2D(uNoise, vec2(rr * 0.9, 0.3)).g);
                    if (!(r < 1.0 && rq.y > 0.0)) c += vec3(0.55, 0.52, 0.48) * ring * 0.33 * facing;
                    c += vec3(9.0, 5.6, 2.8) * smoothstep(0.9993, 0.9997, dot(d, sun));
                    // Two sliding cloud layers, lit from the sun side.
                    if (d.y > 0.01) {
                        vec2 uv = d.xz / (d.y + 0.14) * 0.055 + uTime * 0.0006;
                        float n = texture2D(uNoise, uv).r * 0.62 + texture2D(uNoise, uv * 2.7 - uTime * 0.0004).g * 0.38;
                        float n2 = texture2D(uNoise, uv + sun.xz * 0.012).r * 0.62 + texture2D(uNoise, uv * 2.7 + sun.xz * 0.03).g * 0.38;
                        float cov = smoothstep(0.47, 0.72, n) * smoothstep(0.01, 0.16, d.y);
                        float lit = clamp(0.5 + (n - n2) * 5.0, 0.0, 1.0), s = pow(max(dot(d, sun), 0.0), 4.0);
                        vec3 cc = mix(vec3(0.13, 0.19, 0.25), vec3(0.95, 0.60, 0.40) * (0.45 + s * 1.3), lit * (0.35 + 0.65 * s) + 0.08);
                        c = mix(c, cc, cov * 0.82);
                    }
                    c = mix(c, mix(${glsl3(LOOK.fog)} * 1.25, ${glsl3(LOOK.fogSun)}, pow(max(dot(d, sun), 0.0), 6.0) * 0.6), smoothstep(0.10, -0.02, d.y));
                    gl_FragColor = vec4(c, 1.0);
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`
        });
        this.sky = new THREE.Mesh(new THREE.IcosahedronGeometry(10, 4), mat);
        this.sky.frustumCulled = false; this.sky.renderOrder = -10;
        this.group.add(this.sky);
    }

    // ------------------------------------------------------------ ground

    buildTerrain() {
        const m = this.map, n = m.cells + 1, P = new Float32Array(n * n * 3), N = new Float32Array(n * n * 3), A = new Float32Array(n * n * 3);
        const H = (i, j) => m.heights[Utils.clamp(j, 0, n - 1) * n + Utils.clamp(i, 0, n - 1)];
        const v = new THREE.Vector3();
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
            const o = (j * n + i) * 3, x = m.origin + i * m.cell, y = m.origin + j * m.cell;
            P[o] = x * S; P[o + 1] = H(i, j) * S; P[o + 2] = y * S;
            v.set(H(i - 1, j) - H(i + 1, j), 2 * m.cell, H(i, j - 1) - H(i, j + 1)).normalize();
            N[o] = v.x; N[o + 1] = v.y; N[o + 2] = v.z;
            let clear = 0;
            for (const c of m.clearings) clear = Math.max(clear, 1 - Utils.smoothstep(c.r * 0.4, c.r * 1.2, Utils.distance(c.x, c.y, x, y)));
            A[o] = m.forest(x, y); A[o + 1] = m.grove(x, y); A[o + 2] = clear;
        }
        const pos = new THREE.BufferAttribute(P, 3), nor = new THREE.BufferAttribute(N, 3), bio = new THREE.BufferAttribute(A, 3);
        const mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.95 }), 'terrain', {
            uniforms: { uWater: { value: m.waterLevel * S } },
            vertexHead: 'attribute vec3 aBio; varying vec3 vBio, vW, vWN;',
            vertex: { begin_vertex: 'vBio = aBio; vW = position; vWN = normal;' },
            fragmentHead: `varying vec3 vBio, vW, vWN; uniform float uWater; ${TRIPLANAR}`,
            fragment: {
                color_fragment: `
                    vec3 wn = normalize(vWN);
                    vec4 n0 = texture2D(uNoise, vW.xz * 0.011), n1 = texture2D(uNoise, vW.xz * 0.057 + 0.3), n2 = texture2D(uNoise, vW.xz * 0.31);
                    vec4 rk = triplanar(uNoise, vW * vec3(0.16, 0.34, 0.16), wn);
                    float slope = 1.0 - wn.y;
                    float dirt = smoothstep(0.50, 0.66, n1.r * 0.55 + n0.g * 0.35 + n2.g * 0.18 + vBio.z * 0.22);
                    float rock = smoothstep(0.17, 0.32, slope + (n1.g - 0.5) * 0.18 + max(vW.y - 14.0, 0.0) * 0.02);
                    float shore = 1.0 - smoothstep(0.1, 1.5, vW.y - uWater + (n1.g - 0.5) * 1.1);
                    vec3 moss = mix(vec3(0.075, 0.115, 0.040), vec3(0.200, 0.215, 0.065), n1.g * 0.7 + n0.r * 0.4);
                    moss = mix(moss, vec3(0.060, 0.105, 0.055), vBio.x * 0.6);
                    moss = mix(moss, vec3(0.040, 0.095, 0.105), vBio.y * 0.75);
                    moss *= 0.72 + 0.56 * n2.g;
                    vec3 earth = mix(vec3(0.105, 0.070, 0.045), vec3(0.200, 0.145, 0.095), n2.r) * (0.75 + 0.5 * n1.b);
                    vec3 cliff = mix(vec3(0.110, 0.115, 0.120), vec3(0.360, 0.325, 0.280), rk.r * 0.75 + rk.g * 0.25) * (0.55 + 0.6 * rk.a);
                    cliff = mix(cliff, moss, smoothstep(0.5, 0.75, wn.y + rk.g * 0.25 - 0.15) * 0.55);
                    vec3 g = mix(moss, earth, dirt);
                    g = mix(g, vec3(0.165, 0.130, 0.090) * (0.7 + 0.5 * n2.g), shore * 0.85);
                    g = mix(g, cliff, rock);
                    float wet = (1.0 - smoothstep(-0.1, 0.55, vW.y - uWater)) + dirt * vBio.x * 0.35 * (1.0 - rock);
                    g *= 1.0 - 0.45 * min(wet, 1.0);
                    diffuseColor.rgb = g * 1.15;
                    float vein = (1.0 - smoothstep(0.0, 0.10, texture2D(uNoise, vW.xz * 0.045).a)) * smoothstep(0.35, 0.8, vBio.y) * smoothstep(0.35, 0.65, n0.g) * (1.0 - rock);`,
                roughnessmap_fragment: 'roughnessFactor = mix(roughnessFactor, 0.32, min(wet, 1.0) * 0.8);',
                normal_fragment_maps: `
                    float dc = 1.0 / (1.0 + length(vViewPosition) * 0.035);
                    vec3 sl = triplanarSlope(uGrad, vW * 0.42, wn, vec2(0.55 * rock + 0.15 * dirt, 0.9)) * dc + triplanarSlope(uGrad, vW * 0.09, wn, vec2(0.9 * rock, 0.7)) * 0.8;
                    normal = normalize(normal - (viewMatrix * vec4(sl, 0.0)).xyz * mix(0.9, 1.9, rock));`,
                emissivemap_fragment: 'totalEmissiveRadiance += vec3(0.05, 0.75, 0.70) * vein * (0.30 + 0.22 * sin(uTime * 1.3 + vW.x * 0.4 + vW.z * 0.3));'
            }
        });
        // Chunked index buffers over one shared vertex buffer, for culling.
        const K = 32;
        for (let cj = 0; cj < m.cells; cj += K) for (let ci = 0; ci < m.cells; ci += K) {
            const idx = new Uint32Array(K * K * 6); let q = 0, lo = 1e9, hi = -1e9;
            for (let j = cj; j < cj + K; j++) for (let i = ci; i < ci + K; i++) {
                const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
                idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d;
                lo = Math.min(lo, P[a * 3 + 1], P[d * 3 + 1]); hi = Math.max(hi, P[a * 3 + 1], P[d * 3 + 1]);
            }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', pos); g.setAttribute('normal', nor); g.setAttribute('aBio', bio); g.setIndex(new THREE.BufferAttribute(idx, 1));
            const c0 = (cj * n + ci) * 3, half = K * m.cell * S / 2;
            g.boundingSphere = new THREE.Sphere(new THREE.Vector3(P[c0] + half, (lo + hi) / 2, P[c0 + 2] + half), Math.hypot(half, half, (hi - lo) / 2 + 1));
            const mesh = new THREE.Mesh(g, mat);
            mesh.receiveShadow = true;
            this.group.add(mesh);
        }
    }

    buildWater() {
        const m = this.map, size = m.size * S, y = m.waterLevel * S;
        const mat = glowMaterial({
            blending: THREE.NormalBlending, side: THREE.FrontSide, uniforms: this.fields,
            vertex: 'varying vec3 vW; void main() { vW = (modelMatrix * vec4(position, 1.0)).xyz; vec4 mvPosition = viewMatrix * vec4(vW, 1.0); gl_Position = projectionMatrix * mvPosition; #include <fog_vertex>\n }'.replace('; #include', ';\n#include'),
            fragment: `varying vec3 vW; ${World.FIELD_GLSL} ${ATMOSPHERE}
                void main() {
                    float depth = vW.y - groundAt(vW.xz);
                    if (depth < 0.0) discard;
                    vec2 p = vW.xz; float t = uTime;
                    vec2 a = texture2D(uNoise, p * 0.045 + vec2(t * 0.010, t * 0.006)).rg, b = texture2D(uNoise, p * 0.11 - vec2(t * 0.013, -t * 0.009)).gb, c = texture2D(uNoise, p * 0.33 + vec2(-t * 0.03, t * 0.022)).rg;
                    vec3 n = normalize(vec3((a.x + b.x + c.x * 0.7 - 1.35) * 0.32, 1.0, (a.y + b.y + c.y * 0.7 - 1.35) * 0.32));
                    vec3 v = normalize(cameraPosition - vW), r = reflect(-v, n); r.y = abs(r.y);
                    float f = 0.03 + 0.97 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
                    vec3 deep = mix(vec3(0.030, 0.150, 0.150), vec3(0.008, 0.045, 0.070), smoothstep(0.2, 3.0, depth));
                    vec3 col = mix(deep, atmosphere(r), f);
                    col += vec3(1.0, 0.68, 0.40) * pow(max(dot(r, ${glsl3(LOOK.sun)}), 0.0), 240.0) * 9.0;
                    float edge = 1.0 - smoothstep(0.0, 0.55, depth);
                    float foam = smoothstep(0.52, 0.72, texture2D(uNoise, p * 0.22 + vec2(t * 0.02, sin(t * 0.6) * 0.02)).g * 0.6 + edge * 0.5 + 0.10 * sin(depth * 16.0 - t * 2.0) * edge);
                    col = mix(col, vec3(0.42, 0.52, 0.52), foam * edge * 0.75);
                    gl_FragColor = vec4(col, clamp(0.55 + depth * 0.5 + f, 0.0, 0.97) * smoothstep(0.0, 0.10, depth));
                    #include <fog_fragment>
                    #include <tonemapping_fragment>
                    #include <colorspace_fragment>
                }`
        });
        const w = new THREE.Mesh(new THREE.PlaneGeometry(size, size).rotateX(-Math.PI / 2), mat);
        w.position.set(size / 2, y, size / 2); w.renderOrder = 1;
        this.group.add(w);
    }

    // ------------------------------------------------------------ instancing

    /** One InstancedMesh per map chunk so off-screen forest is skipped. */
    scatter(list, geometry, material, matrixOf, { shadow = true, colorOf = null, chunks = 6 } = {}) {
        const cell = this.map.size / chunks, groups = {};
        for (const o of list) (groups[`${Math.floor(o.x / cell)},${Math.floor(o.y / cell)}`] ||= []).push(o);
        const M = new THREE.Matrix4();
        for (const g of Object.values(groups)) {
            const mesh = new THREE.InstancedMesh(geometry, material, g.length);
            g.forEach((o, i) => { matrixOf(o, M); mesh.setMatrixAt(i, M); if (colorOf) mesh.setColorAt(i, colorOf(o)); });
            mesh.castShadow = shadow; mesh.receiveShadow = true;
            mesh.computeBoundingSphere();
            this.group.add(mesh);
        }
    }

    rockGeometry(v) {
        const g = new THREE.IcosahedronGeometry(1, this.q.detail ? 4 : 3), p = g.attributes.position, rng = new Random(40 + v), nz = new Noise(v + 3), d = new THREE.Vector3();
        const cuts = Array.from({ length: 11 }, () => ({ n: new THREE.Vector3(rng.range(-1, 1), rng.range(-0.5, 1), rng.range(-1, 1)).normalize(), d: rng.range(0.66, 0.95) }));
        for (let i = 0; i < p.count; i++) {
            d.fromBufferAttribute(p, i).normalize();
            let r = 1.06;
            for (const c of cuts) { const k = d.dot(c.n); if (k > 0.05) r = Math.min(r, c.d / k); }
            r *= 1 + nz.get3(d.x * 2.4 + 9, d.y * 2.4 + 9, d.z * 2.4 + 9) * 0.09 + nz.get3(d.x * 7 + 9, d.y * 7 + 9, d.z * 7 + 9) * 0.03;
            p.setXYZ(i, d.x * r, d.y * r, d.z * r);
        }
        return smoothNormals(g);
    }

    get rockMaterial() {
        return this._rock || (this._rock = patch(new THREE.MeshStandardMaterial({ roughness: 0.9 }), 'rock', {
            vertexHead: 'varying vec3 vW, vWN;',
            vertex: { worldpos_vertex: `
                #ifdef USE_INSTANCING
                    mat4 rm = modelMatrix * instanceMatrix;
                #else
                    mat4 rm = modelMatrix;
                #endif
                vW = (rm * vec4(transformed, 1.0)).xyz; vWN = normalize(transpose(inverse(mat3(rm))) * objectNormal);` },
            fragmentHead: `varying vec3 vW, vWN; ${TRIPLANAR}`,
            fragment: {
                color_fragment: `
                    vec3 wn = normalize(vWN); vec4 a = triplanar(uNoise, vW * vec3(0.13, 0.21, 0.13), wn), b = triplanar(uNoise, vW * 0.55, wn);
                    vec3 c = mix(vec3(0.120, 0.125, 0.130), vec3(0.400, 0.360, 0.310), a.r * 0.7 + b.g * 0.3) * (0.72 + 0.35 * a.a);
                    float moss = smoothstep(0.45, 0.8, wn.y + (a.g - 0.5) * 0.9);
                    c = mix(c, mix(vec3(0.050, 0.085, 0.030), vec3(0.130, 0.160, 0.045), b.r), moss * 0.9);
                    diffuseColor.rgb = c * 1.15;`,
                normal_fragment_maps: `
                    vec3 sl = triplanarSlope(uGrad, vW * 0.17, wn, vec2(0.35, 1.5)) * 2.6 + triplanarSlope(uGrad, vW * 0.95, wn, vec2(0.1, 0.9));
                    normal = normalize(normal - (viewMatrix * vec4(sl, 0.0)).xyz);`
            }
        }));
    }

    buildRocks() {
        const m = this.map, q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
        this.rockGeo = [0, 1, 2, 3].map(v => this.rockGeometry(v));
        const place = (o, M) => { const r = o.r * S * 1.06, h = o.h * S; M.compose(toWorld(o.x, o.y, o.z, p).setY(o.z * S + h * 0.18), q.setFromEuler(e.set(0, o.rot, 0)), s.set(r, h * 0.86, r)); };
        for (let v = 0; v < 4; v++) this.scatter(m.obstacles.filter(o => o.type === 'rock' && o.v === v), this.rockGeo[v], this.rockMaterial, place);
        // Loose stones, purely decorative.
        const small = [];
        for (let i = 0; i < 420 * this.q.plants; i++) { const x = this.rng.range(80, m.size - 80), y = this.rng.range(80, m.size - 80); small.push({ x, y, z: m.height(x, y), r: this.rng.range(4, 15), h: this.rng.range(5, 15), rot: this.rng.range(0, 6.28) }); }
        this.scatter(small, this.rockGeometry(9), this.rockMaterial, place, { shadow: false, chunks: 5 });

        const cg = mergeGeometries(Array.from({ length: 7 }, (_, i) => {
            const rng = new Random(i + 60), h = i ? rng.range(0.9, 2.1) : 2.9, r = i ? rng.range(0.16, 0.3) : 0.4, a = (i / 6) * 6.28, t = i ? rng.range(0.25, 0.6) : 0.06;
            const g = mergeGeometries([new THREE.CylinderGeometry(r * 0.8, r, h, 6).translate(0, h / 2, 0), new THREE.CylinderGeometry(0, r * 0.8, r * 1.8, 6).translate(0, h + r * 0.9, 0)]);
            return g.rotateZ(-t).rotateY(-a).translate(Math.cos(a) * 0.4 * !!i, -0.2, Math.sin(a) * 0.4 * !!i);
        }));
        const flat = cg.toNonIndexed(); flat.computeVertexNormals();
        const cm = patch(new THREE.MeshStandardMaterial({ roughness: 0.12, metalness: 0.1 }), 'crystal', {
            vertexHead: 'varying float vH; varying vec3 vC;', vertex: { begin_vertex: 'vH = position.y / 3.4; vC = instanceColor;' }, fragmentHead: 'varying float vH; varying vec3 vC;',
            fragment: { color_fragment: 'diffuseColor.rgb = vC * 0.35;', emissivemap_fragment: 'float fr = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0); totalEmissiveRadiance += vC * (0.25 + vH * 1.5 + fr * 1.4) * (0.85 + 0.15 * sin(uTime * 1.7 + vC.r * 20.0));' }
        });
        this.scatter(m.obstacles.filter(o => o.type === 'crystal'), flat, cm, (o, M) => { const k = o.r * S; M.compose(toWorld(o.x, o.y, o.z, p), q.setFromEuler(e.set(0, o.rot, 0)), s.set(k, k * 1.05, k)); },
            { colorOf: o => new THREE.Color(o.v ? 0x28d8e8 : 0xa860ff) });
    }

    // ------------------------------------------------------------ vegetation

    foliageTexture() {
        if (World.foliage) return World.foliage;
        const N = 256, c = document.createElement('canvas'); c.width = N * 2; c.height = N;
        const g = c.getContext('2d'), rng = new Random(12);
        const leaf = (x, y, a, l, w, shade) => {
            g.save(); g.translate(x, y); g.rotate(a);
            g.fillStyle = `rgb(${shade},${shade},${shade})`; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(l * 0.35, -w, l, 0); g.quadraticCurveTo(l * 0.35, w, 0, 0); g.fill();
            g.strokeStyle = `rgba(255,255,255,0.28)`; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.9, 0); g.stroke(); g.restore();
        };
        // Left half: leaf cluster. Right half: fern frond, root at the bottom.
        for (let i = 0; i < 64; i++) { const a = rng.range(0, 6.28), d = Math.sqrt(rng.next()) * 74; leaf(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, a + rng.range(-0.8, 0.8), rng.range(34, 54), rng.range(9, 15), 110 + (i / 64) * 145 | 0); }
        for (let i = 0; i < 15; i++) { const t = i / 15, l = 104 * Math.sin((1 - t) * 2.2 + 0.35) * (1 - t * 0.45) + 8, y = N - 8 - t * (N - 26); for (const s of [-1, 1]) leaf(N * 1.5, y, s > 0 ? -0.42 : Math.PI + 0.42, l, 9.5, 150 + t * 90 | 0); }
        const t = new THREE.CanvasTexture(c);
        // Bleed leaf brightness into the transparent texels so mipmaps have no dark halo.
        const im = g.getImageData(0, 0, N * 2, N);
        for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3] < 8) im.data[i] = im.data[i + 1] = im.data[i + 2] = 170;
        const d = new THREE.DataTexture(new Uint8Array(im.data.buffer), N * 2, N, THREE.RGBAFormat);
        d.flipY = true; d.magFilter = THREE.LinearFilter; d.minFilter = THREE.LinearMipmapLinearFilter; d.generateMipmaps = true; d.anisotropy = 4; d.needsUpdate = true;
        // DataTexture ignores flipY on some drivers, so flip the rows by hand.
        const src = d.image.data.slice(), row = N * 2 * 4; for (let y = 0; y < N; y++) d.image.data.set(src.subarray((N - 1 - y) * row, (N - y) * row), y * row); d.flipY = false;
        t.dispose();
        return (World.foliage = d);
    }

    foliageMaterial(key, base, tip, { fade = false, sway = 0.06 } = {}) {
        const m = new THREE.MeshLambertMaterial({ map: this.foliageTexture(), alphaTest: 0.42, side: THREE.DoubleSide });
        return patch(m, 'foliage' + key, {
            uniforms: { uBase: { value: new THREE.Color(base) }, uTip: { value: new THREE.Color(tip) } },
            vertexHead: 'attribute float aShade; varying float vShade; varying vec3 vW;',
            vertex: {
                begin_vertex: `vShade = aShade;
                    { vec3 ip = instanceMatrix[3].xyz; float w = uTime * 1.1 + ip.x * 0.35 + ip.z * 0.27;
                      float gust = texture2D(uNoise, ip.xz * 0.008 + uTime * 0.012).r;
                      transformed.xz += (vec2(sin(w + position.y * 0.5), cos(w * 0.8 + position.x)) * 0.6 + vec2(sin(uTime * 4.0 + position.x * 5.0 + position.z * 3.0)) * 0.25) * position.y * ${sway.toFixed(3)} * (0.3 + gust); }`,
                worldpos_vertex: 'vW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;'
            },
            fragmentHead: 'uniform vec3 uBase, uTip; varying float vShade; varying vec3 vW;',
            fragment: {
                map_fragment: `vec4 tx = texture2D(map, vMapUv); diffuseColor.a = tx.a;
                    float tint = texture2D(uNoise, vW.xz * 0.02).r;
                    diffuseColor.rgb = mix(uBase, uTip, clamp(tx.r * 0.75 + vShade * 0.55 - 0.35, 0.0, 1.0)) * (0.35 + 0.9 * vShade) * (0.75 + 0.5 * tint);
                    ${fade ? `{ ${DITHER} float cd = distance(vW, cameraPosition); vec3 cp = uPlayer - cameraPosition; float L = length(cp); vec3 dir = cp / L; float along = dot(vW - cameraPosition, dir); float off = length(vW - cameraPosition - dir * along);
                        float hide = max(1.0 - smoothstep(2.5, 6.0, cd), step(0.0, along) * step(along, L) * (1.0 - smoothstep(1.5, 3.5, off))); if (dth < hide) discard; }` : ''}`,
                normal_fragment_begin: UP_NORMAL,
                emissivemap_fragment: `{ vec3 V = normalize(vW - cameraPosition); float back = pow(max(dot(V, ${glsl3(LOOK.sun)}), 0.0), 3.0);
                    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.85, 0.45) * back * (0.4 + vShade) * 1.5; }`
            }
        });
    }

    /** A leaf card with the normal pointing away from the crown centre. */
    card(out, c, dir, size, shade, half = 0, roll = 0) {
        const x = new THREE.Vector3(0, 1, 0).cross(dir); if (x.lengthSq() < 0.01) x.set(1, 0, 0); x.normalize();
        const y = dir.clone().cross(x).normalize(), ca = Math.cos(roll), sa = Math.sin(roll), X = x.clone().multiplyScalar(ca).addScaledVector(y, sa), Y = y.multiplyScalar(ca).addScaledVector(x, -sa), b = out.p.length / 3;
        for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
            const q = c.clone().addScaledVector(X, (u - 0.5) * size).addScaledVector(Y, (v - 0.5) * size);
            out.p.push(q.x, q.y, q.z); out.n.push(dir.x, dir.y, dir.z); out.u.push((u + half) / 2, v); out.s.push(shade);
        }
        out.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    cardsGeometry(o) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(o.s, 1)); g.setIndex(o.i);
        return g;
    }

    barkMaterial() {
        return patch(new THREE.MeshStandardMaterial({ roughness: 0.92 }), 'bark', {
            vertexHead: 'varying vec3 vL, vLN; varying vec3 vWp;', vertex: { begin_vertex: 'vL = position; vLN = normal;', worldpos_vertex: 'vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;' }, fragmentHead: `varying vec3 vL, vLN, vWp; ${TRIPLANAR}`,
            fragment: {
                color_fragment: `vec3 ln = normalize(vLN); vec4 a = triplanar(uNoise, vL * vec3(0.55, 0.11, 0.55), ln), b = triplanar(uNoise, vL * 0.9, ln);
                    vec3 c = mix(vec3(0.045, 0.034, 0.028), vec3(0.200, 0.150, 0.110), a.g * 0.8 + b.r * 0.2) * (0.5 + 0.7 * a.a);
                    c = mix(c, vec3(0.065, 0.110, 0.035), smoothstep(0.42, 0.62, b.g + (1.0 - smoothstep(0.0, 5.0, vL.y)) * 0.22) * 0.75);
                    diffuseColor.rgb = c * (0.45 + 0.55 * smoothstep(-0.2, 1.2, vL.y));
                    { ${DITHER} if (dth < 1.0 - smoothstep(1.2, 2.6, distance(vWp, cameraPosition))) discard; }`,
                normal_fragment_maps: 'vec3 sl = triplanarSlope(uGrad, vL * vec3(0.55, 0.13, 0.55), ln, vec2(1.0, 0.8)) * 1.7; normal = normalize(normal - (viewMatrix * vec4(sl, 0.0)).xyz);'
            }
        });
    }

    trunk(rng, h, r, branches, lean) {
        const tip = [lean * rng.range(-1, 1), h, lean * rng.range(-1, 1)], mid = [tip[0] * 0.3 + rng.range(-0.4, 0.4), h * 0.5, tip[2] * 0.3 + rng.range(-0.4, 0.4)];
        const parts = [Shape.horn([[0, -0.6, 0], [0, h * 0.12, 0], mid, tip], r, r * 0.35, 9, 12)], ends = [tip];
        for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28 + rng.range(-0.3, 0.3), l = r * rng.range(2.2, 3.4); parts.push(Shape.horn([[Math.cos(a) * r * 0.45, h * 0.14, Math.sin(a) * r * 0.45], [Math.cos(a) * r * 1.2, 0.35, Math.sin(a) * r * 1.2], [Math.cos(a) * l, -0.5, Math.sin(a) * l]], r * 0.42, r * 0.12, 5, 5)); }
        for (let i = 0; i < branches; i++) {
            const a = (i / branches) * 6.28 + rng.range(-0.4, 0.4), t = rng.range(0.55, 0.9), l = h * rng.range(0.24, 0.36), y = h * t, bx = mid[0] + (tip[0] - mid[0]) * (t - 0.5) * 2, bz = mid[2] + (tip[2] - mid[2]) * (t - 0.5) * 2;
            const e = [bx + Math.cos(a) * l, y + l * rng.range(0.35, 0.75), bz + Math.sin(a) * l];
            parts.push(Shape.horn([[bx, y - 0.4, bz], [bx + Math.cos(a) * l * 0.5, y + l * 0.12, bz + Math.sin(a) * l * 0.5], e], r * 0.34, r * 0.1, 6, 6)); ends.push(e);
        }
        return { geo: mergeGeometries(parts), ends };
    }

    buildTrees() {
        const m = this.map, q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), of = (t, v) => m.obstacles.filter(o => o.type === t && o.v === v);
        const place = (o, M) => { const k = o.scale; M.compose(toWorld(o.x, o.y, o.z, p), q.setFromEuler(e.set(0, o.rot, 0)), s.set(k, k, k)); };
        const bark = this.barkMaterial(), leaves = this.foliageMaterial('A', 0x0e2a16, 0x5f8f2e, { fade: true, sway: 0.012 }), needles = this.foliageMaterial('B', 0x0b2a2a, 0x3f8f70, { fade: true, sway: 0.010 });
        for (let v = 0; v < 2; v++) {
            // Broad canopy tree
            const rng = new Random(100 + v), t = this.trunk(rng, 11.5, 0.78, 5, 1.6), o = { p: [], n: [], u: [], s: [], i: [] }, c = new THREE.Vector3(), d = new THREE.Vector3();
            for (const end of t.ends) {
                const R = rng.range(2.5, 3.4), n = Math.round(30 * this.q.leaves);
                for (let i = 0; i < n; i++) {
                    const y = 1 - (i + 0.5) / n * 1.75, a = i * 2.399, r = Math.sqrt(Math.max(0, 1 - y * y)); d.set(Math.cos(a) * r, y, Math.sin(a) * r);
                    c.set(end[0] + d.x * R * 1.15, end[1] + 0.5 + d.y * R * 0.62, end[2] + d.z * R * 1.15);
                    const nd = d.clone().add(new THREE.Vector3(rng.range(-0.5, 0.5), 0.35, rng.range(-0.5, 0.5))).normalize();
                    this.card(o, c, nd, rng.range(2.5, 3.5), 0.42 + 0.58 * Utils.smoothstep(-0.7, 0.9, d.y), 0, rng.range(0, 6.28));
                }
            }
            this.scatter(of('canopy', v), t.geo, bark, place); this.scatter(of('canopy', v), this.cardsGeometry(o), leaves, place);
            // Tall layered spire
            const r2 = new Random(200 + v), t2 = this.trunk(r2, 16, 0.5, 0, 0.8), o2 = { p: [], n: [], u: [], s: [], i: [] };
            for (let k = 0; k < 9; k++) { const h = 4.2 + k * 1.42, L = 3.9 * (1 - k / 10.5), n = Math.round((9 - k * 0.45) * Math.min(1, this.q.leaves + 0.2)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + k * 0.7; d.set(Math.cos(a), 0, Math.sin(a)); this.frond(o2, new THREE.Vector3(d.x * 0.2, h, d.z * 0.2), d, L, L * 0.62, -0.42 - k * 0.02, 0.45 + 0.55 * (k / 9)); } }
            this.scatter(of('spire', v), t2.geo, bark, place); this.scatter(of('spire', v), this.cardsGeometry(o2), needles, place);
        }
        // Giant luminous mushrooms
        const cap = new THREE.LatheGeometry([[0.01, 7.6], [1.2, 7.5], [2.4, 7.0], [3.3, 6.2], [3.6, 5.4], [3.45, 5.25], [2.6, 5.7], [1.3, 6.0], [0.4, 6.05]].map(a => new THREE.Vector2(...a)), 28), stem = Shape.horn([[0, -0.5, 0], [0.25, 2, 0.1], [-0.12, 4.4, 0], [0, 6.3, 0]], 0.62, 0.42, 12, 14);
        for (const g of [cap, stem]) g.deleteAttribute('uv');
        const sm = patch(new THREE.MeshStandardMaterial({ roughness: 0.55, side: THREE.DoubleSide }), 'shroom', {
            vertexHead: 'varying vec3 vL, vI;', vertex: { begin_vertex: 'vL = position; vI = instanceMatrix[3].xyz;' }, fragmentHead: 'varying vec3 vL, vI;',
            fragment: {
                color_fragment: `float r = length(vL.xz), an = atan(vL.z, vL.x), capm = step(5.1, vL.y) * step(0.5, r); float under = capm * step(vL.y, mix(6.2, 5.34, clamp(r / 3.5, 0.0, 1.0)));
                    float sp = smoothstep(0.62, 0.72, texture2D(uNoise, vL.xz * 0.12).g); vec3 tint = mix(vec3(0.10, 0.75, 0.85), vec3(0.62, 0.25, 0.95), step(0.5, fract(vI.x * 0.37)));
                    diffuseColor.rgb = mix(vec3(0.22, 0.20, 0.19) * (0.6 + 0.5 * texture2D(uNoise, vec2(an * 0.5, vL.y * 0.05)).g), mix(vec3(0.05, 0.10, 0.16), vec3(0.16, 0.09, 0.20), sp), capm);`,
                emissivemap_fragment: `float gill = pow(abs(sin(an * 34.0)), 3.0); totalEmissiveRadiance += tint * (under * (0.35 + 0.65 * gill) * 1.0 + capm * (1.0 - under) * sp * 0.75 + (1.0 - capm) * smoothstep(3.5, 6.3, vL.y) * 0.25) * (0.85 + 0.15 * sin(uTime * 0.9 + vI.x));`
            }
        });
        this.scatter([...of('shroom', 0), ...of('shroom', 1)], mergeGeometries([cap, stem]), sm, place);
    }

    /** Fern-textured card, folded once so it droops. */
    frond(o, base, dir, len, width, droop, shade) {
        const side = new THREE.Vector3(-dir.z, 0, dir.x), b = o.p.length / 3, seg = 2;
        for (let i = 0; i <= seg; i++) {
            const t = i / seg, y = Math.sin(t * 1.6) * len * 0.22 + droop * len * t * t, q = base.clone().addScaledVector(dir, len * t); q.y += y;
            for (const k of [-0.5, 0.5]) { const a = q.clone().addScaledVector(side, k * width); o.p.push(a.x, a.y - Math.abs(k) * width * 0.12, a.z); o.n.push(dir.x * 0.45, 0.85, dir.z * 0.45); o.u.push(0.5 + (k + 0.5) / 2, t * 0.98 + 0.01); o.s.push(shade * (0.55 + 0.45 * t)); }
            if (i < seg) o.i.push(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2, b + i * 2 + 3, b + i * 2 + 2);
        }
    }

    buildUndergrowth() {
        const m = this.map, rng = this.rng, q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), d = new THREE.Vector3();
        const place = (o, M) => M.compose(toWorld(o.x, o.y, o.z, p), q.setFromEuler(e.set(0, o.rot, 0)), s.setScalar(o.k));
        const spots = (n, ok, lo, hi) => { const out = []; for (let i = 0; i < n * 12 && out.length < n; i++) { const x = rng.range(80, m.size - 80), y = rng.range(80, m.size - 80), z = m.height(x, y); if (z > m.waterLevel + 8 && ok(x, y) && !m.obstacleAt(x, y, 5)) out.push({ x, y, z, rot: rng.range(0, 6.28), k: rng.range(lo, hi) }); } return out; };
        const fern = { p: [], n: [], u: [], s: [], i: [] };
        for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28 + (i % 2) * 0.2; this.frond(fern, new THREE.Vector3(0, 0.05, 0), d.set(Math.cos(a), 0, Math.sin(a)).clone(), 1.25 - (i % 3) * 0.16, 0.62, i % 2 ? 0.05 : -0.2, 0.9); }
        const wood = (x, y) => rng.chance(m.forest(x, y) * 0.9 + 0.08) && m.clearings.every(c => Utils.distance(c.x, c.y, x, y) > c.r * 0.7);
        this.scatter(spots(1500 * this.q.plants, wood, 0.7, 1.7), this.cardsGeometry(fern), this.foliageMaterial('F', 0x12301a, 0x74a03c, { sway: 0.10 }), place, { shadow: false });
        // Bushes
        const bush = { p: [], n: [], u: [], s: [], i: [] }, br = new Random(8);
        for (let i = 0; i < 16; i++) { const y = 1 - (i + 0.5) / 16 * 1.1, a = i * 2.399, r = Math.sqrt(1 - y * y); d.set(Math.cos(a) * r, y, Math.sin(a) * r); this.card(bush, new THREE.Vector3(d.x * 0.75, 0.15 + d.y * 0.7, d.z * 0.75), d.clone(), br.range(0.95, 1.3), 0.45 + 0.5 * y, 0, br.range(0, 6)); }
        this.scatter(spots(520 * this.q.plants, wood, 0.7, 1.6), this.cardsGeometry(bush), this.foliageMaterial('U', 0x16321a, 0x7f8f35, { sway: 0.05 }), place, { shadow: this.q.detail });
        // Glowing pods in the groves
        const pod = [];
        for (let i = 0; i < 5; i++) { const a = i * 1.26, h = 0.5 + (i % 3) * 0.28; pod.push(Shape.horn([[0, 0, 0], [Math.cos(a) * 0.1, h * 0.6, Math.sin(a) * 0.1], [Math.cos(a) * 0.32, h, Math.sin(a) * 0.32]], 0.03, 0.015, 5, 5), Shape.ball(0.1, [Math.cos(a) * 0.32, h + 0.05, Math.sin(a) * 0.32], [1, 1.25, 1], 8)); }
        for (const g of pod) g.deleteAttribute('uv');
        const pm = patch(new THREE.MeshStandardMaterial({ roughness: 0.5 }), 'pod', { vertexHead: 'varying vec3 vL, vI;', vertex: { begin_vertex: 'vL = position; vI = instanceMatrix[3].xyz; transformed.xz += sin(uTime * 1.4 + vI.x) * 0.05 * position.y;' }, fragmentHead: 'varying vec3 vL, vI;',
            fragment: { color_fragment: 'float bulb = smoothstep(0.24, 0.30, length(vL.xz)) * step(0.45, vL.y); diffuseColor.rgb = mix(vec3(0.05, 0.12, 0.08), vec3(0.1), bulb);', emissivemap_fragment: 'totalEmissiveRadiance += mix(vec3(0.15, 1.0, 0.85), vec3(1.0, 0.35, 0.75), step(0.6, fract(vI.z * 0.71))) * bulb * (1.5 + 0.8 * sin(uTime * 1.6 + vI.x * 2.0));' } });
        this.scatter(spots(420 * this.q.plants, (x, y) => rng.chance(m.grove(x, y) * 0.95 + 0.01), 0.7, 1.7), mergeGeometries(pod), pm, place, { shadow: false });
    }

    /** Grass follows the camera: every tuft wraps around the view in the vertex shader. */
    buildGrass() {
        const n = this.q.grass; if (!n) return;
        const R = this.q.grassRange, g = new THREE.InstancedBufferGeometry(), P = [], U = [], I = [], rng = new Random(4);
        for (let b = 0; b < 4; b++) {
            const a = rng.range(0, 6.28), ox = rng.range(-0.16, 0.16), oz = rng.range(-0.16, 0.16), h = rng.range(0.6, 1), w = 0.019, base = P.length / 3, lx = Math.cos(a), lz = Math.sin(a);
            for (const [k, y] of [[-1, 0], [1, 0], [-0.75, 0.5], [0.75, 0.5], [0, 1]]) { P.push(ox - lz * w * k + lx * y * y * 0.24, y * h, oz + lx * w * k + lz * y * y * 0.24); U.push(y); }
            I.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
        }
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aY', new THREE.Float32BufferAttribute(U, 1)); g.setIndex(I);
        const off = new Float32Array(n * 4); for (let i = 0; i < n; i++) { off[i * 4] = rng.next() * R * 2; off[i * 4 + 1] = rng.next() * R * 2; off[i * 4 + 2] = rng.next(); off[i * 4 + 3] = rng.range(0.6, 1.3); }
        g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = n;
        const mat = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), 'grass', {
            uniforms: { ...this.fields, uGrassR: { value: R } },
            vertexHead: `attribute float aY; attribute vec4 aOff; varying float vY, vR; varying vec3 vW, vF; uniform float uGrassR; ${World.FIELD_GLSL}`,
            vertex: {
                beginnormal_vertex: '!vec3 objectNormal = vec3(0.0, 1.0, 0.0);',
                begin_vertex: `!vec3 transformed;
                {
                    vec2 c = uPlayer.xz, p = mod(aOff.xy - c, uGrassR * 2.0) - uGrassR + c;
                    vec4 f = texture2D(uField, p / uMap.z); float d = distance(p, c) / uGrassR;
                    float keep = step(aOff.z, f.r * 1.05) * (1.0 - smoothstep(0.65, 1.0, d)) * step(0.0, p.x) * step(0.0, p.y) * step(p.x, uMap.z) * step(p.y, uMap.z);
                    float a = aOff.z * 40.0, ca = cos(a), sa = sin(a); vec3 q = position; q.xz = mat2(ca, sa, -sa, ca) * q.xz;
                    float hgt = aOff.w * mix(0.42, 0.72, texture2D(uNoise, p * 0.02).r) * (0.8 + 0.5 * f.g) * keep;
                    q *= vec3(1.0 + 0.6 * hgt, hgt, 1.0 + 0.6 * hgt) * max(keep, 0.0001);
                    float gust = texture2D(uNoise, p * 0.011 + uTime * vec2(0.025, 0.017)).r;
                    vec2 wind = vec2(0.8, 0.55) * (gust - 0.32) * 1.0 + 0.05 * vec2(sin(uTime * 3.0 + p.x * 2.0), cos(uTime * 2.6 + p.y * 2.0));
                    vec2 away = p - uPlayer.xz; float t = 1.0 - smoothstep(0.3, 1.3, length(away)); wind += normalize(away + 0.001) * t * 0.9; q.y *= 1.0 - 0.55 * t * aY;
                    q.xz += wind * aY * aY * hgt * 1.1;
                    transformed = vec3(p.x + q.x, groundAt(p) + q.y - 0.02, p.y + q.z);
                    vY = aY; vR = aOff.z; vW = transformed; vF = f.gba;
                }`
            },
            fragmentHead: 'varying float vY, vR; varying vec3 vW, vF;',
            fragment: {
                color_fragment: `vec3 tipc = mix(vec3(0.27, 0.31, 0.075), vec3(0.36, 0.28, 0.10), fract(vR * 17.0) * 0.6); tipc = mix(tipc, vec3(0.13, 0.27, 0.09), vF.r * 0.7); tipc = mix(tipc, vec3(0.08, 0.30, 0.30), vF.g * 0.8);
                    diffuseColor.rgb = mix(vec3(0.050, 0.078, 0.028), tipc * 1.15, vY * vY * 0.85 + vY * 0.15) * (0.7 + 0.5 * texture2D(uNoise, vW.xz * 0.02).g);`,
                normal_fragment_begin: UP_NORMAL,
                emissivemap_fragment: `{ vec3 V = normalize(vW - cameraPosition); totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.8, 0.42) * pow(max(dot(V, ${glsl3(LOOK.sun)}), 0.0), 3.0) * vY * 1.7; totalEmissiveRadiance += vec3(0.05, 0.8, 0.75) * vF.g * step(0.93, fract(vR * 91.0)) * smoothstep(0.7, 1.0, vY) * 1.4; }`
            }
        });
        const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true;
        this.group.add(mesh);
    }

    /** Floating spores and fireflies around the camera. */
    buildMotes() {
        const n = this.q.motes, P = new Float32Array(n * 3), A = new Float32Array(n), rng = new Random(77);
        for (let i = 0; i < n; i++) { P[i * 3] = rng.range(0, 40); P[i * 3 + 1] = rng.range(0, 9); P[i * 3 + 2] = rng.range(0, 40); A[i] = rng.next(); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aR', new THREE.BufferAttribute(A, 1));
        const mat = glowMaterial({
            uniforms: { ...this.fields, uPx: { value: 1 } },
            vertex: `attribute float aR; varying float vA; varying vec3 vC; uniform float uPx; ${World.FIELD_GLSL}
                void main() {
                    vec3 p = position + vec3(sin(uTime * 0.3 + aR * 40.0), sin(uTime * 0.5 + aR * 70.0) * 0.6, cos(uTime * 0.27 + aR * 55.0)) * 1.2; p.x += uTime * 0.35;
                    p.xz = mod(p.xz - cameraPosition.xz, 40.0) - 20.0 + cameraPosition.xz;
                    vec4 f = texture2D(uField, p.xz / uMap.z); p.y += max(groundAt(p.xz), uMap.w) + 0.3;
                    vec4 mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
                    float fly = step(0.72, aR); vC = mix(vec3(1.0, 0.78, 0.5) * 0.5, mix(vec3(0.75, 1.0, 0.3), vec3(0.25, 1.0, 0.95), step(0.4, f.b)) * 2.2, fly);
                    vA = (1.0 - smoothstep(12.0, 20.0, -mvPosition.z)) * smoothstep(0.8, 2.5, -mvPosition.z) * mix(0.35, smoothstep(0.1, 0.9, sin(uTime * 1.7 + aR * 200.0)), fly);
                    gl_PointSize = uPx * mix(26.0, 60.0, fly) / -mvPosition.z;
                    #include <fog_vertex>
                }`,
            fragment: 'varying float vA; varying vec3 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(0.0, 1.0 - d), 2.5) * vA; gl_FragColor = vec4(vC * a, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }'
        });
        this.motes = new THREE.Points(g, mat); this.motes.frustumCulled = false; this.motes.renderOrder = 5;
        this.group.add(this.motes);
    }

    // ------------------------------------------------------------ power relay

    buildRelay() {
        const R = this.map.relay, y = this.map.height(R.x, R.y) * S, root = new THREE.Group(), P = [], B = Shape.box;
        const add = (geo, color, glow = 0, mat = 1) => { const n = geo.attributes.position.count, c = new THREE.Color(color), g = new THREE.BufferGeometry(); g.setAttribute('position', geo.attributes.position); g.setAttribute('normal', geo.attributes.normal); const C = new Float32Array(n * 3); for (let i = 0; i < n; i++) C.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1)); g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n).fill(mat), 1)); if (geo.index) g.setIndex(geo.index); P.push(g); };
        const steel = 0x59636b, dark = 0x23282d, warn = 0x9a6a22;
        add(Shape.cyl(3.4, 3.9, 0.7, [0, 0.1, 0], [0, 0, 0], 8), dark); add(Shape.cyl(2.8, 3.1, 0.5, [0, 0.65, 0], [0, 0, 0], 8), steel);
        for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785, c = Math.cos(a), s = Math.sin(a); add(B(0.55, 7.2, 0.8, [c * 1.95, 4.0, s * 1.95], [s * 0.13, -a, -c * 0.13], 0.2), steel); add(B(0.7, 1.4, 1.0, [c * 2.35, 1.3, s * 2.35], [0, -a, 0], 0.2), warn); add(B(0.12, 5.4, 0.2, [c * 2.28, 4.2, s * 2.28], [s * 0.13, -a, -c * 0.13], 0.3), 0xffffff, 1, 0); add(B(1.5, 0.55, 1.2, [c * 3.6, 0.35, s * 3.6], [0, -a, 0], 0.2), dark); }
        add(Shape.cyl(1.5, 1.9, 0.6, [0, 7.4, 0], [0, 0, 0], 16), dark); add(Shape.cyl(0.35, 0.5, 5.5, [0, 10, 0]), steel); for (const h of [8.6, 10, 11.4]) add(new THREE.TorusGeometry(1.05 - (h - 8.6) * 0.2, 0.11, 8, 26).rotateX(Math.PI / 2).translate(0, h, 0), 0xffffff, 1, 0);
        for (let i = 0; i < 3; i++) { const a = i * 2.1; add(B(0.1, 2.6, 0.1, [Math.cos(a) * 0.5, 13.4, Math.sin(a) * 0.5], [0, 0, 0], 0.2), steel); }
        const mat = creatureMaterial({ glow: 0x3fb8ff, skinned: false, rough: 0.55, metal: 0.4, bump: 0.02, detail: 0.5, scales: 0.1 });
        const body = new THREE.Mesh(mergeGeometries(P), mat); body.castShadow = body.receiveShadow = true;
        this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.05, 3), glowMaterial({
            uniforms: { uC: { value: new THREE.Color(0x3fb8ff) } }, vertex: 'varying vec3 vN, vV, vP; void main() { vP = position; vec4 mvPosition = modelViewMatrix * vec4(position * (1.0 + 0.06 * sin(uTime * 4.0 + position.y * 6.0)), 1.0); vN = normalMatrix * normal; vV = -mvPosition.xyz; gl_Position = projectionMatrix * mvPosition;\n#include <fog_vertex>\n }',
            fragment: 'uniform vec3 uC; varying vec3 vN, vV, vP; void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5); float n = texture2D(uNoise, vP.xy * 0.3 + uTime * 0.1).a; gl_FragColor = vec4(uC * (0.6 + f * 2.0 + (1.0 - n) * 1.2), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' }));
        this.core.position.y = 4.6;
        this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.9, 150, 14, 1, true).translate(0, 75, 0), glowMaterial({
            fog: false, uniforms: { uC: this.core.material.uniforms.uC, uA: { value: 0.35 } }, vertex: 'varying vec2 vU; varying vec3 vN, vV; void main() { vU = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -p.xyz; gl_Position = projectionMatrix * p; }',
            fragment: 'uniform vec3 uC; uniform float uA; varying vec2 vU; varying vec3 vN, vV; void main() { float e = pow(abs(dot(normalize(vN), normalize(vV))), 2.0); gl_FragColor = vec4(uC * e * uA * pow(1.0 - vU.y, 1.6) * (0.75 + 0.25 * sin(vU.y * 90.0 - uTime * 7.0)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }' }));
        this.beam.position.y = 14;
        this.relayLight = new THREE.PointLight(0x3fb8ff, 60, 22, 1.8); this.relayLight.position.y = 5;
        root.add(body, this.core, this.beam, this.relayLight); root.position.set(R.x * S, y, R.y * S);
        this.relayMat = mat; this.relayFlash = 0;
        this.group.add(root);
    }

    // ------------------------------------------------------------ per frame

    update(dt, camera, game, px) {
        this.motes.material.uniforms.uPx.value = px;
        if (!game) return;
        const R = game.relay, hot = R.active ? 1 : 0, c = this.core.material.uniforms.uC.value;
        c.lerp(new THREE.Color(hot ? (R.health < R.maxHealth * 0.4 ? 0xff3018 : 0xff9a2a) : 0x3fb8ff), 0.05);
        this.relayMat.userData.u.uGlow.value.copy(c); this.relayLight.color.copy(c);
        this.relayFlash = Math.max(0, this.relayFlash - dt * 4); this.relayMat.userData.u.uFlash.value = this.relayFlash;
        this.beam.material.uniforms.uA.value = hot ? 0.8 : 0.35;
        this.core.rotation.y += dt * 0.7;
        // Temporary rock walls rise from the ground and sink back.
        const live = new Set();
        for (const o of this.map.temporary) {
            live.add(o.id);
            let w = this.walls.get(o.id);
            if (!w) { w = new THREE.Mesh(this.rockGeo[o.id % 4], this.rockMaterial); w.castShadow = w.receiveShadow = true; w.rotation.y = o.rot; this.group.add(w); this.walls.set(o.id, w); }
            const up = Utils.smoothstep(0, 0.35, game.time - o.born) * Utils.smoothstep(0, 0.5, o.until - game.time), h = o.h * S;
            w.scale.set(o.r * S * 1.15, h * 0.8, o.r * S * 1.15); w.position.set(o.x * S, o.z * S - h * (1 - up) * 1.1 + h * 0.2, o.y * S);
        }
        for (const [id, w] of this.walls) if (!live.has(id)) { this.group.remove(w); this.walls.delete(id); }
    }

    dispose() {
        this.scene.remove(this.group);
        const keep = new Set([World.foliage]);
        this.group.traverse(o => {
            if (o.geometry) o.geometry.dispose();
            if (o.material) o.material.dispose();
            if (o.isInstancedMesh) o.dispose();
        });
        for (const t of [this.heightTex, this.fieldTex]) if (!keep.has(t)) t.dispose();
    }
}

/** Average normals of coincident vertices, for smooth shading on split meshes. */
function smoothNormals(g) {
    g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, m = new Map(), key = i => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
    for (let i = 0; i < p.count; i++) { const k = key(i), a = m.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); m.set(k, a); }
    for (let i = 0; i < p.count; i++) { const a = m.get(key(i)), l = Math.hypot(...a) || 1; n.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
    return g;
}
