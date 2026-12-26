/**
 * Creature sculpting. A model is described as bones plus soft shapes (tapered
 * capsules and ellipsoids). The shapes are blended into one smooth surface,
 * meshed with surface nets and skinned to the bones, so bodies read as muscle
 * and hide instead of stacked primitives. Hard parts (horns, plates, guns) are
 * separate meshes parented to bones.
 */
class Sculpt {
    /**
     * bones:  {name: [parent, x, y, z]}  rest position in model space, metres, facing +Z
     * shapes: [{bone, a, b, ra, rb, color, k, glow, sub}]
     */
    constructor(bones, shapes, { cell = 0.06, blend = 0.12, noise = 0.012, noiseScale = 5, paint = null } = {}) {
        this.boneNames = Object.keys(bones);
        this.rest = bones;
        this.shapes = shapes.map(s => ({ k: blend, ...s, b: s.b || s.a, rb: s.rb === undefined ? s.ra : s.rb, bi: this.boneNames.indexOf(s.bone), color: new THREE.Color(s.color) }));
        for (const s of this.shapes) if (s.bi < 0) throw new Error(`Unknown bone ${s.bone}`);
        this.noise = new Noise(11);
        this.opt = { cell, noise, noiseScale, paint };
        this.geometry = this.build();
    }

    shapeDistance(s, x, y, z) {
        const ax = s.a[0], ay = s.a[1], az = s.a[2];
        const bx = s.b[0] - ax, by = s.b[1] - ay, bz = s.b[2] - az, px = x - ax, py = y - ay, pz = z - az;
        const bb = bx * bx + by * by + bz * bz;
        let t = bb > 0 ? (px * bx + py * by + pz * bz) / bb : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
        const q = s.squash;
        const d = q ? Math.hypot(dx / q[0], dy / q[1], dz / q[2]) : Math.sqrt(dx * dx + dy * dy + dz * dz);
        const r = s.ra + (s.rb - s.ra) * t;
        return q ? (d - r) * Math.min(q[0], q[1], q[2]) : d - r;
    }

    distance(x, y, z) {
        let d = 1e3;
        for (const s of this.shapes) {
            const e = this.shapeDistance(s, x, y, z);
            if (s.sub) { const h = Math.max(s.k - Math.abs(-e - d), 0) / s.k; d = Math.max(d, -e) + h * h * s.k * 0.25; } else if (e < d + s.k) { const h = Math.max(s.k - Math.abs(e - d), 0) / s.k; d = Math.min(d, e) - h * h * s.k * 0.25; }
        }
        return d;
    }

    field(x, y, z) {
        const d = this.distance(x, y, z), o = this.opt;
        return Math.abs(d) < 0.3 ? d + this.noise.get3(x * o.noiseScale + 50, y * o.noiseScale + 50, z * o.noiseScale + 50) * o.noise : d;
    }

    build() {
        const c = this.opt.cell, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
        for (const s of this.shapes) if (!s.sub) for (const [p, r] of [[s.a, s.ra], [s.b, s.rb]]) for (let i = 0; i < 3; i++) {
            const m = r * (s.squash ? s.squash[i] : 1) + c * 3;
            lo[i] = Math.min(lo[i], p[i] - m); hi[i] = Math.max(hi[i], p[i] + m);
        }
        // Grid size is a multiple of the block size used for skipping empty space.
        const B = 4, n = [0, 1, 2].map(i => Math.ceil((hi[i] - lo[i]) / c / B) * B + 1);
        const [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(1), at = (i, j, k) => i + nx * (j + ny * k);
        const diag = c * B * 0.87 + 0.03;
        for (let k = 0; k < nz - 1; k += B) for (let j = 0; j < ny - 1; j += B) for (let i = 0; i < nx - 1; i += B) {
            const h = B / 2, d = this.distance(lo[0] + (i + h) * c, lo[1] + (j + h) * c, lo[2] + (k + h) * c);
            const skip = Math.abs(d) > diag * 1.35;
            for (let kk = 0; kk <= B; kk++) for (let jj = 0; jj <= B; jj++) for (let ii = 0; ii <= B; ii++) {
                const q = at(i + ii, j + jj, k + kk);
                if (skip) { if (F[q] === 1) F[q] = d; } else F[q] = this.field(lo[0] + (i + ii) * c, lo[1] + (j + jj) * c, lo[2] + (k + kk) * c);
            }
        }
        // Surface nets: one vertex per crossed cell, one quad per crossed edge.
        const id = new Int32Array(nx * ny * nz).fill(-1), P = [], I = [];
        const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
        const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
        const v = new Float32Array(8);
        for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
            let mask = 0;
            for (let q = 0; q < 8; q++) { const o = corners[q]; v[q] = F[at(i + o[0], j + o[1], k + o[2])]; if (v[q] < 0) mask |= 1 << q; }
            if (mask === 0 || mask === 255) continue;
            let x = 0, y = 0, z = 0, m = 0;
            for (const [a, b] of edges) {
                if ((v[a] < 0) === (v[b] < 0)) continue;
                const t = v[a] / (v[a] - v[b]), A = corners[a], D = corners[b];
                x += A[0] + (D[0] - A[0]) * t; y += A[1] + (D[1] - A[1]) * t; z += A[2] + (D[2] - A[2]) * t; m++;
            }
            id[at(i, j, k)] = P.length / 3;
            P.push(lo[0] + (i + x / m) * c, lo[1] + (j + y / m) * c, lo[2] + (k + z / m) * c);
        }
        const quad = (a, b, d, e, flip) => { if (a < 0 || b < 0 || d < 0 || e < 0) return; flip ? I.push(a, d, b, a, e, d) : I.push(a, b, d, a, d, e); };
        for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
            const s = F[at(i, j, k)] < 0;
            if (s !== F[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
            if (s !== F[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
            if (s !== F[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
        }
        return this.finish(P, I);
    }

    related(a, b) {
        const A = this.boneNames[a], B = this.boneNames[b];
        return a === b || this.rest[A][0] === B || this.rest[B][0] === A;
    }

    /** Normals, colour, glow, ambient occlusion and bone weights per vertex. */
    finish(P, I) {
        const n = P.length / 3, N = new Float32Array(n * 3), C = new Float32Array(n * 3), G = new Float32Array(n);
        const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4), e = this.opt.cell * 0.6, col = new THREE.Color(), tmp = new THREE.Color();
        for (let i = 0; i < n; i++) {
            const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
            let a = this.field(x + e, y, z) - this.field(x - e, y, z), b = this.field(x, y + e, z) - this.field(x, y - e, z), c = this.field(x, y, z + e) - this.field(x, y, z - e);
            const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
            N[i * 3] = a; N[i * 3 + 1] = b; N[i * 3 + 2] = c;
            const w = {}; let sum = 0, glow = 0, cs = 0; col.setRGB(0, 0, 0);
            // Only the nearest bone and its direct relatives may pull on a vertex,
            // otherwise a hand resting near a thigh drags skin along with it.
            let own = 0, near = 1e9;
            for (const s of this.shapes) if (!s.sub) { const d = this.shapeDistance(s, x, y, z); if (d < near) { near = d; own = s.bi; } }
            for (const s of this.shapes) {
                if (s.sub) continue;
                const d = Math.max(0, this.shapeDistance(s, x, y, z)), k = Math.exp(-d * 22 / Math.max(0.25, s.ra * 1.6)), kc = Math.exp(-d * 60);
                if (this.related(own, s.bi)) w[s.bi] = Math.max(w[s.bi] || 0, k * k);
                cs += kc;
                col.r += s.color.r * kc; col.g += s.color.g * kc; col.b += s.color.b * kc; glow += (s.glow || 0) * kc;
            }
            if (cs > 0) { col.multiplyScalar(1 / cs); glow /= cs; }
            const top = Object.entries(w).sort((p, q) => q[1] - p[1]).slice(0, 4);
            top.forEach(t => (sum += t[1]));
            top.forEach((t, q) => { SI[i * 4 + q] = +t[0]; SW[i * 4 + q] = t[1] / sum; });
            const r = 0.16, ao = Utils.clamp(0.45 + 0.55 * (this.distance(x + a * r, y + b * r, z + c * r) / r), 0.25, 1);
            if (this.opt.paint) glow = this.opt.paint({ x, y, z, nx: a, ny: b, nz: c, color: col, tmp, noise: this.noise, glow }) ?? glow;
            C[i * 3] = col.r * ao; C[i * 3 + 1] = col.g * ao; C[i * 3 + 2] = col.b * ao; G[i] = glow;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('aMat', new THREE.BufferAttribute(new Float32Array(n), 1));
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
        g.setAttribute('color', new THREE.BufferAttribute(C, 3));
        g.setAttribute('aGlow', new THREE.BufferAttribute(G, 1));
        g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4));
        g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
        g.setIndex(I);
        g.computeBoundingSphere();
        return g;
    }

    /**
     * Bake hard-surface parts (rest-space geometries) into the same mesh, each
     * fully weighted to one bone, so a whole creature stays a single draw call.
     */
    addHard(parts) {
        const list = [this.geometry];
        for (const { geo, bone, color = 0x888888, glow = 0, mat = 1 } of parts) {
            const g = new THREE.BufferGeometry(), n = geo.attributes.position.count, c = new THREE.Color(color).multiplyScalar(glow >= 0.7 ? 0.25 : 1), bi = this.boneNames.indexOf(bone);
            if (bi < 0) throw new Error(`Unknown bone ${bone}`);
            const fill = (size, fn) => { const a = new Float32Array(n * size); for (let i = 0; i < n; i++) fn(a, i * size); return new THREE.BufferAttribute(a, size); };
            g.setAttribute('aMat', fill(1, (a, i) => { a[i] = mat; }));
            g.setAttribute('position', geo.attributes.position);
            g.setAttribute('normal', geo.attributes.normal);
            g.setAttribute('color', fill(3, (a, i) => { a[i] = c.r; a[i + 1] = c.g; a[i + 2] = c.b; }));
            g.setAttribute('aGlow', fill(1, (a, i) => { a[i] = glow; }));
            g.setAttribute('skinIndex', fill(4, (a, i) => { a[i] = bi; }));
            g.setAttribute('skinWeight', fill(4, (a, i) => { a[i] = 1; }));
            if (geo.index) g.setIndex(geo.index);
            list.push(g);
        }
        const m = mergeGeometries(list);
        m.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(m.attributes.skinIndex.array), 4));
        m.computeBoundingSphere();
        this.geometry = m;
        return this;
    }

    /** New skeleton instance; the geometry is shared. */
    instance(material) {
        const bones = {}, list = [], root = new THREE.Group();
        for (const name of this.boneNames) {
            const [parent, x, y, z] = this.rest[name], b = new THREE.Bone();
            const p = parent ? this.rest[parent] : null;
            b.position.set(x - (p ? p[1] : 0), y - (p ? p[2] : 0), z - (p ? p[3] : 0));
            b.name = name;
            b.userData.rest = b.position.clone();
            (parent ? bones[parent] : root).add(b);
            bones[name] = b; list.push(b);
        }
        const mesh = new THREE.SkinnedMesh(this.geometry, material);
        root.updateMatrixWorld(true);
        mesh.add(root);
        mesh.bind(new THREE.Skeleton(list));
        mesh.castShadow = true; mesh.receiveShadow = true;
        mesh.frustumCulled = false;
        return { mesh, bones };
    }
}

/** Shared by the generated and the textured creature materials. */
const CREATURE_FADE = `
                float ds = dt2.b;
                if (uDissolve > 0.0 && ds < uDissolve * 0.9) discard;
                // Dissolve whatever stands right in front of the lens.
                float veil = max(uCloak, 1.0 - smoothstep(uNear * 0.55, uNear, length(vViewPosition)));
                if (veil > 0.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) < veil) discard;`;
const CREATURE_GLOW = `
                float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
                totalEmissiveRadiance += uGlow * gl * uGlowPower * (2.2 + 0.7 * sin(uTime * 2.2 + vRest.y * 3.0));
                totalEmissiveRadiance += (vec3(0.16, 0.24, 0.30) + uGlow * 0.10) * rim * uRim;
                totalEmissiveRadiance += uFlashColor * uFlash * (0.25 + rim);
                totalEmissiveRadiance += uGlow * uCloak * rim * 0.8;
                if (uDissolve > 0.0) totalEmissiveRadiance += uGlow * 5.0 * (1.0 - smoothstep(uDissolve * 0.9, uDissolve * 0.9 + 0.07, ds));`;

/**
 * Hide / armour material. Per-entity uniforms: glow colour and strength, hit
 * flash, cloak amount, and a dissolve used for deaths and the cocoon.
 */
function creatureMaterial({ glow = 0xff5522, rough = 0.62, metal = 0.05, bump = 0.05, detail = 1.4, skinned = true, scales = 0.5, maps = null } = {}) {
    const u = {
        uGlow: { value: new THREE.Color(glow) }, uGlowPower: { value: 1 }, uFlash: { value: 0 }, uFlashColor: { value: new THREE.Color(1, 1, 1) },
        uCloak: { value: 0 }, uDissolve: { value: 0 }, uRim: { value: 0.5 }, uBump: { value: bump }, uDetail: { value: detail }, uScales: { value: scales }, uNear: { value: 0 }
    };
    const m = new THREE.MeshStandardMaterial({ vertexColors: !maps, roughness: rough, metalness: metal });
    m.userData.u = u;
    if (maps) return texturedCreature(m, u, maps, metal);
    return patch(m, 'creature' + skinned, {
        uniforms: u,
        vertexHead: 'attribute float aGlow, aMat; varying float vGlow, vMat; varying vec3 vRest, vRestN, vAxX, vAxZ;',
        vertex: {
            // Rest-space axes after skinning, so surface relief follows the limbs.
            skinnormal_vertex: `
                #ifdef USE_SKINNING
                    vAxX = normalMatrix * (skinMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz; vAxZ = normalMatrix * (skinMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
                #else
                    vAxX = normalMatrix * vec3(1.0, 0.0, 0.0); vAxZ = normalMatrix * vec3(0.0, 0.0, 1.0);
                #endif`,
            begin_vertex: 'vGlow = aGlow; vMat = aMat; vRest = position; vRestN = normal;' },
        fragmentHead: `varying float vGlow, vMat; varying vec3 vRest, vRestN, vAxX, vAxZ;
            uniform vec3 uGlow; uniform float uGlowPower, uFlash, uCloak, uDissolve, uRim, uBump, uDetail, uScales, uNear; uniform vec3 uFlashColor;
            ${TRIPLANAR}`,
        fragment: {
            color_fragment: `
                vec4 dt = triplanar(uNoise, vRest * uDetail, vRestN);
                vec4 dt2 = triplanar(uNoise, vRest * uDetail * 0.31 + 0.37, vRestN);
                float soft = 1.0 - 0.85 * vMat, sc = uScales * soft;
                diffuseColor.rgb *= 0.62 + 0.55 * dt2.r + 0.35 * (dt.g - 0.5);
                diffuseColor.rgb *= mix(1.0, 0.62 + 0.45 * dt.a, sc);
                diffuseColor.rgb += 0.10 * vMat * smoothstep(0.62, 0.8, dt.b * 0.6 + dt2.g * 0.4);
                float gl = vGlow * (1.0 - smoothstep(0.06, 0.34, dt.a + (dt2.g - 0.5) * 0.4));
                gl = mix(gl, vGlow, smoothstep(0.75, 1.0, vGlow));
                ${CREATURE_FADE}`,
            roughnessmap_fragment: 'roughnessFactor = clamp(mix(roughnessFactor, 0.38, vMat) + (dt.g - 0.5) * 0.4, 0.12, 1.0);',
            metalnessmap_fragment: 'metalnessFactor = mix(metalnessFactor, 0.45, vMat);',
            normal_fragment_maps: `
                if (dot(normal, vViewPosition) < 0.0) normal = -normal;
                vec3 slope = triplanarSlope(uGrad, vRest * uDetail, vRestN, vec2(uScales, 0.8) * soft);
                normal = normalize(normal - (vAxX * slope.x + cross(vAxZ, vAxX) * slope.y + vAxZ * slope.z) * uBump * 22.0);`,
            emissivemap_fragment: `
                ${CREATURE_GLOW}`
        }
    });
}

/**
 * The same creature look for models with baked textures (see baked.js):
 * colour and normals come from maps; orm packs occlusion, roughness and glow.
 */
function texturedCreature(m, u, maps, metal) {
    m.map = maps.map; m.normalMap = maps.normal; m.metalness = 0.04;
    u.uMetal = { value: metal };
    u.uOrm = { value: maps.orm };
    return patch(m, 'creatureTextured', {
        uniforms: u,
        vertexHead: 'varying vec3 vRest, vRestN;',
        vertex: { begin_vertex: 'vRest = position; vRestN = normal;' },
        fragmentHead: `varying vec3 vRest, vRestN; uniform sampler2D uOrm; uniform float uMetal;
            uniform vec3 uGlow; uniform float uGlowPower, uFlash, uCloak, uDissolve, uRim, uNear; uniform vec3 uFlashColor;
            ${TRIPLANAR}`,
        fragment: {
            color_fragment: `
                vec4 dt2 = triplanar(uNoise, vRest * 0.3 + 0.37, vRestN);
                vec3 orm = texture2D(uOrm, vMapUv).rgb;
                float gl = max(0.0, orm.b - 0.1) / 0.9;           // image compression leaves faint noise in the mask
                ${CREATURE_FADE}`,
            roughnessmap_fragment: 'roughnessFactor = clamp(orm.g, 0.12, 1.0);',
            metalnessmap_fragment: 'metalnessFactor += uMetal * (1.0 - smoothstep(0.34, 0.5, orm.g)) * (1.0 - orm.b);',     // on armour, smooth means bare metal
            normal_fragment_maps: 'if (dot(normal, vViewPosition) < -0.2) normal = -normal;',
            aomap_fragment: 'reflectedLight.indirectDiffuse *= orm.r; reflectedLight.indirectSpecular *= orm.r;',
            emissivemap_fragment: `
                ${CREATURE_GLOW}`
        }
    });
}
