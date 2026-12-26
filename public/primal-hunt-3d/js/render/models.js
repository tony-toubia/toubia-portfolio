/**
 * Model library: hunters, monsters and wildlife, plus their procedural animation.
 * Everything faces +Z with +Y up, in metres. Meshes are sculpted once and cached.
 */
const V = (x, y, z) => new THREE.Vector3(x, y, z);

const Shape = {
    /** Box with rounded edges, placed in model space. */
    box(w, h, d, [x, y, z], [rx, ry, rz] = [0, 0, 0], r = 0.2, seg = 3) {
        const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal, R = Math.min(w, h, d) * r;
        const q = V(), i = V();
        for (let k = 0; k < p.count; k++) {
            q.fromBufferAttribute(p, k);
            i.set(Utils.clamp(q.x, -w / 2 + R, w / 2 - R), Utils.clamp(q.y, -h / 2 + R, h / 2 - R), Utils.clamp(q.z, -d / 2 + R, d / 2 - R));
            q.sub(i);
            if (q.lengthSq() < 1e-9) continue;
            q.normalize();
            p.setXYZ(k, i.x + q.x * R, i.y + q.y * R, i.z + q.z * R); n.setXYZ(k, q.x, q.y, q.z);
        }
        return Shape.place(g, [x, y, z], [rx, ry, rz]);
    },
    place(g, [x, y, z], [rx, ry, rz] = [0, 0, 0]) {
        return g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)));
    },
    cyl(r0, r1, h, pos, rot, seg = 12) { return Shape.place(new THREE.CylinderGeometry(r0, r1, h, seg), pos, rot); },
    ball(r, pos, sq = [1, 1, 1], seg = 12) {
        const g = new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7));
        g.scale(...sq); g.computeVertexNormals();
        return Shape.place(g, pos);
    },
    /** Tapered tube through points: horns, spikes, tusks, claws. */
    horn(points, r0, r1 = 0.005, sides = 7, seg = 8) {
        const curve = new THREE.CatmullRomCurve3(points.map(p => V(...p))), P = [], I = [];
        const frames = curve.computeFrenetFrames(seg, false);
        for (let i = 0; i <= seg; i++) {
            const t = i / seg, c = curve.getPointAt(t), r = r0 + (r1 - r0) * Math.pow(t, 0.8);
            for (let j = 0; j < sides; j++) {
                const a = (j / sides) * Math.PI * 2, o = frames.normals[i].clone().multiplyScalar(Math.cos(a) * r).addScaledVector(frames.binormals[i], Math.sin(a) * r);
                P.push(c.x + o.x, c.y + o.y, c.z + o.z);
                if (i < seg) { const a0 = i * sides + j, a1 = i * sides + ((j + 1) % sides); I.push(a0, a1, a0 + sides, a1, a1 + sides, a0 + sides); }
            }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
        return g;
    },
    /** Thin curved sheet: wings and membranes. outline is a fan from the first point. */
    membrane(points, bulge = 0.1) {
        const P = [], I = [], c = points[0], n = points.length;
        const rows = 5;
        for (let i = 1; i < n; i++) for (let r = 0; r <= rows; r++) {
            const t = r / rows, p = points[i];
            P.push(c[0] + (p[0] - c[0]) * t, c[1] + (p[1] - c[1]) * t, c[2] + (p[2] - c[2]) * t - Math.sin(t * Math.PI) * bulge * (i % 2 ? 1 : 0.3));
            if (i < n - 1 && r < rows) { const a = (i - 1) * (rows + 1) + r, b = a + rows + 1; I.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 1, a + 1, b, b + 1); }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
        g.setIndex(I.filter((_, i) => Math.floor(i / 6) % 2 === 0)); g.computeVertexNormals(); g.setIndex(I);
        return g;
    }
};

const both = fn => [fn(1, 'L'), fn(-1, 'R')].flat();

const Models = {
    cache: {},
    get(id) { return this.cache[id] || (this.cache[id] = this.defs[id]()); },

    defs: {
        // ------------------------------------------------------------ monsters
        cindermaw() {
            const hide = 0x5a3a30, dark = 0x2b1b1a, belly = 0x8a5a44, bone = 0xc9b18c;
            const s = new Sculpt({
                hips: [null, 0, 1.95, -0.05], spine: ['hips', 0, 2.45, 0.02], chest: ['spine', 0, 3.05, 0.22], neck: ['chest', 0, 3.62, 0.72], head: ['neck', 0, 3.72, 1.08], jaw: ['head', 0, 3.58, 1.12],
                tail1: ['hips', 0, 1.8, -0.55], tail2: ['tail1', 0, 1.45, -1.25], tail3: ['tail2', 0, 1.2, -1.95],
                armL: ['chest', 1.02, 3.38, 0.3], foreL: ['armL', 1.56, 2.4, 0.25], handL: ['foreL', 1.56, 1.25, 0.66],
                armR: ['chest', -1.02, 3.38, 0.3], foreR: ['armR', -1.56, 2.4, 0.25], handR: ['foreR', -1.56, 1.25, 0.66],
                legL: ['hips', 0.52, 1.85, 0], shinL: ['legL', 0.66, 1.08, 0.3], footL: ['shinL', 0.66, 0.32, -0.08],
                legR: ['hips', -0.52, 1.85, 0], shinR: ['legR', -0.66, 1.08, 0.3], footR: ['shinR', -0.66, 0.32, -0.08]
            }, [
                { bone: 'hips', a: [0, 1.95, -0.05], ra: 0.62, color: hide, squash: [1.05, 0.85, 0.9] },
                { bone: 'spine', a: [0, 2.05, 0.05], b: [0, 2.75, 0.2], ra: 0.5, rb: 0.72, color: belly },
                { bone: 'chest', a: [-0.42, 3.05, 0.25], b: [0.42, 3.05, 0.25], ra: 0.78, color: hide },
                { bone: 'chest', a: [0, 3.45, -0.12], ra: 0.72, color: dark, squash: [1.25, 0.8, 0.9] },
                { bone: 'chest', a: [0.36, 3.0, 0.72], ra: 0.4, color: belly }, { bone: 'chest', a: [-0.36, 3.0, 0.72], ra: 0.4, color: belly },
                { bone: 'neck', a: [0, 3.45, 0.4], b: [0, 3.68, 0.95], ra: 0.5, rb: 0.36, color: hide },
                { bone: 'head', a: [0, 3.78, 1.02], b: [0, 3.68, 1.5], ra: 0.36, rb: 0.23, color: hide, k: 0.08 },
                { bone: 'head', a: [0.16, 3.92, 1.28], b: [0.3, 3.97, 1.05], ra: 0.11, color: dark, k: 0.06 }, { bone: 'head', a: [-0.16, 3.92, 1.28], b: [-0.3, 3.97, 1.05], ra: 0.11, color: dark, k: 0.06 },
                { bone: 'jaw', a: [0, 3.5, 1.08], b: [0, 3.42, 1.52], ra: 0.25, rb: 0.17, color: dark, k: 0.05 },
                { bone: 'tail1', a: [0, 1.85, -0.4], b: [0, 1.45, -1.25], ra: 0.42, rb: 0.28, color: hide }, { bone: 'tail2', a: [0, 1.45, -1.25], b: [0, 1.2, -1.95], ra: 0.28, rb: 0.17, color: hide }, { bone: 'tail3', a: [0, 1.2, -1.95], b: [0, 1.25, -2.65], ra: 0.17, rb: 0.05, color: dark },
                ...both((x, n) => [
                    { bone: 'arm' + n, a: [0.98 * x, 3.4, 0.28], ra: 0.5, color: hide },
                    { bone: 'arm' + n, a: [1.05 * x, 3.2, 0.28], b: [1.52 * x, 2.5, 0.24], ra: 0.4, rb: 0.3, color: hide },
                    { bone: 'fore' + n, a: [1.57 * x, 2.35, 0.26], b: [1.58 * x, 1.5, 0.58], ra: 0.36, rb: 0.42, color: dark, glow: 0.35 },
                    { bone: 'hand' + n, a: [1.57 * x, 1.2, 0.68], ra: 0.36, color: dark, glow: 0.25, squash: [0.9, 0.85, 1] },
                    ...[-0.2, 0, 0.2].map(o => ({ bone: 'hand' + n, a: [(1.55 + o) * x, 1.05, 0.86], b: [(1.52 + o) * x, 0.75, 0.98], ra: 0.13, rb: 0.09, color: dark, k: 0.06 })),
                    { bone: 'leg' + n, a: [0.5 * x, 1.85, 0], b: [0.66 * x, 1.12, 0.28], ra: 0.48, rb: 0.32, color: hide },
                    { bone: 'shin' + n, a: [0.66 * x, 1.1, 0.26], b: [0.66 * x, 0.4, -0.06], ra: 0.31, rb: 0.22, color: hide },
                    { bone: 'foot' + n, a: [0.66 * x, 0.2, -0.05], b: [0.68 * x, 0.15, 0.42], ra: 0.23, rb: 0.17, color: dark }
                ])
            ], { cell: 0.075, blend: 0.17, noise: 0.05, noiseScale: 3.4, paint: v => {
                // Molten cracks run through the dark back and forearms.
                const c = v.noise.fbm(v.x * 1.6 + 9, v.y * 1.6 + v.z, 3), back = Utils.smoothstep(0.2, -0.7, v.nz) * Utils.smoothstep(1.6, 2.8, v.y);
                v.color.lerp(v.tmp.set(0x1c1214), Utils.clamp(back * 0.7 + c * 0.3, 0, 0.8));
                return Math.max(v.glow, back * 0.55 * Utils.smoothstep(-0.25, 0.25, c), Math.exp(-((v.x * v.x + (v.y - 2.95) ** 2) * 5)) * Math.max(0, v.nz) * 0.6);
            } });
            const spikes = [];
            for (let i = 0; i < 7; i++) { const t = i / 6, y = 3.95 - t * 1.75, z = -0.35 - Math.sin(t * 2.4) * 0.45, l = 0.75 - Math.abs(t - 0.3) * 0.7;
                for (const x of [-1, 1]) spikes.push({ bone: t < 0.55 ? 'chest' : t < 0.8 ? 'spine' : 'hips', color: bone, mat: 0.5, geo: Shape.horn([[0.24 * x * (1 + t * 0.2), y, z], [0.34 * x, y + l * 0.4, z - l * 0.5], [0.36 * x, y + l * 0.95, z - l * 0.75]], 0.13 * (1.1 - t * 0.4)) }); }
            return s.addHard([
                ...spikes,
                ...both((x, n) => [
                    { bone: 'head', color: bone, mat: 0.5, geo: Shape.horn([[0.24 * x, 3.98, 1.02], [0.55 * x, 4.18, 0.95], [0.66 * x, 4.3, 1.35], [0.5 * x, 4.32, 1.68]], 0.12, 0.012, 8, 12) },
                    { bone: 'head', color: 0xffb060, glow: 1, mat: 0, geo: Shape.ball(0.05, [0.17 * x, 3.83, 1.41]) },
                    { bone: 'jaw', color: bone, mat: 0.5, geo: Shape.horn([[0.14 * x, 3.5, 1.52], [0.19 * x, 3.62, 1.62], [0.17 * x, 3.8, 1.62]], 0.045) },
                    { bone: 'arm' + n, color: bone, mat: 0.5, geo: Shape.horn([[1.18 * x, 3.72, 0.2], [1.5 * x, 3.98, 0.1], [1.62 * x, 4.3, 0.12]], 0.16) },
                    { bone: 'arm' + n, color: bone, mat: 0.5, geo: Shape.horn([[1.36 * x, 3.5, 0.15], [1.72 * x, 3.6, 0.02], [1.94 * x, 3.82, 0.0]], 0.12) },
                    { bone: 'fore' + n, color: bone, mat: 0.5, geo: Shape.horn([[1.78 * x, 2.0, 0.12], [2.05 * x, 2.15, -0.16], [2.14 * x, 2.42, -0.4]], 0.11) },
                    ...[-0.2, 0, 0.2].map(o => ({ bone: 'hand' + n, color: bone, mat: 0.6, geo: Shape.horn([[(1.52 + o) * x, 0.78, 0.96], [(1.5 + o) * x, 0.58, 1.08], [(1.48 + o) * x, 0.4, 1.06]], 0.07) })),
                    ...[-0.12, 0.02, 0.16].map(o => ({ bone: 'foot' + n, color: bone, mat: 0.6, geo: Shape.horn([[(0.66 + o) * x, 0.14, 0.52], [(0.66 + o) * x, 0.12, 0.68], [(0.66 + o) * x, 0.02, 0.78]], 0.055) }))
                ]),
                ...[-0.12, -0.04, 0.04, 0.12].map(x => ({ bone: 'head', color: bone, mat: 0.5, geo: Shape.horn([[x, 3.62, 1.66], [x, 3.55, 1.7], [x, 3.47, 1.68]], 0.03) }))
            ]);
        },

        stormveil() {
            const skin = 0x23405e, dark = 0x101f33, pale = 0x6d9db0;
            const bones = { hips: [null, 0, 2.3, 0], spine: ['hips', 0, 2.8, 0], chest: ['spine', 0, 3.3, 0.12], neck: ['chest', 0, 3.75, 0.35], head: ['neck', 0, 4.0, 0.6], jaw: ['head', 0, 3.85, 0.7] };
            const shapes = [
                { bone: 'hips', a: [0, 2.3, 0], ra: 0.4, color: skin }, { bone: 'spine', a: [0, 2.4, 0], b: [0, 3.0, 0.05], ra: 0.34, rb: 0.44, color: pale },
                { bone: 'chest', a: [-0.22, 3.3, 0.1], b: [0.22, 3.3, 0.1], ra: 0.5, color: skin }, { bone: 'chest', a: [0, 3.5, -0.25], ra: 0.4, color: dark, glow: 0.3 },
                { bone: 'neck', a: [0, 3.55, 0.2], b: [0, 3.95, 0.5], ra: 0.3, rb: 0.24, color: skin },
                { bone: 'head', a: [0, 4.12, 0.3], b: [0, 3.98, 0.95], ra: 0.34, rb: 0.2, color: skin }, { bone: 'head', a: [0, 4.35, 0.0], b: [0, 4.6, -0.55], ra: 0.3, rb: 0.08, color: dark, glow: 0.3 },
                { bone: 'jaw', a: [0, 3.8, 0.62], b: [0, 3.68, 0.95], ra: 0.15, rb: 0.08, color: pale, k: 0.05 }
            ];
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * 6.283 + 0.52, cx = Math.cos(a), cz = Math.sin(a), n = 't' + i;
                bones[n + 'a'] = ['hips', cx * 0.28, 2.1, cz * 0.28]; bones[n + 'b'] = [n + 'a', cx * 0.5, 1.45, cz * 0.5]; bones[n + 'c'] = [n + 'b', cx * 0.62, 0.8, cz * 0.62];
                shapes.push({ bone: n + 'a', a: [cx * 0.24, 2.2, cz * 0.24], b: [cx * 0.5, 1.45, cz * 0.5], ra: 0.22, rb: 0.16, color: skin }, { bone: n + 'b', a: [cx * 0.5, 1.45, cz * 0.5], b: [cx * 0.62, 0.8, cz * 0.62], ra: 0.16, rb: 0.1, color: skin, glow: 0.2 }, { bone: n + 'c', a: [cx * 0.62, 0.8, cz * 0.62], b: [cx * 0.85, 0.25, cz * 0.85], ra: 0.1, rb: 0.035, color: pale, glow: 0.7 });
            }
            for (let i = 0; i < 4; i++) for (const x of [-1, 1]) shapes.push({ bone: 'jaw', a: [(0.05 + i * 0.045) * x, 3.75, 0.9 - i * 0.07], b: [(0.1 + i * 0.08) * x, 3.28 + i * 0.06, 0.95 - i * 0.09], ra: 0.055, rb: 0.018, color: pale, k: 0.03, glow: 0.4 });
            both((x, n) => {
                bones['wing' + n] = ['chest', 0.4 * x, 3.55, -0.15]; bones['tip' + n] = ['wing' + n, 1.5 * x, 4.1, -0.45]; bones['arm' + n] = ['chest', 0.6 * x, 3.35, 0.2]; bones['fore' + n] = ['arm' + n, 0.95 * x, 2.8, 0.35];
                shapes.push({ bone: 'wing' + n, a: [0.35 * x, 3.5, -0.12], b: [1.5 * x, 4.1, -0.45], ra: 0.2, rb: 0.09, color: dark }, { bone: 'tip' + n, a: [1.5 * x, 4.1, -0.45], b: [2.7 * x, 3.75, -0.7], ra: 0.09, rb: 0.03, color: dark, glow: 0.4 },
                    { bone: 'arm' + n, a: [0.55 * x, 3.4, 0.18], b: [0.95 * x, 2.8, 0.35], ra: 0.2, rb: 0.12, color: skin }, { bone: 'fore' + n, a: [0.95 * x, 2.8, 0.35], b: [0.85 * x, 2.35, 0.9], ra: 0.13, rb: 0.08, color: skin, glow: 0.5 });
                return [];
            });
            const s = new Sculpt(bones, shapes, { cell: 0.058, blend: 0.13, noise: 0.018, noiseScale: 5, paint: v => {
                const stripe = Utils.smoothstep(0.55, 0.95, Math.sin(v.y * 9 + Math.abs(v.x) * 4 + v.noise.get2(v.x * 3, v.y * 3) * 2)) * 0.6;
                return Math.max(v.glow, stripe * Utils.smoothstep(0.2, -0.4, v.nz));
            } });
            const parts = both((x, n) => [
                { bone: 'wing' + n, color: 0x1b3f5c, glow: 0.16, mat: 0, geo: Shape.membrane([[0.35 * x, 3.4, -0.2], [1.5 * x, 4.1, -0.45], [1.75 * x, 3.0, -0.7], [1.25 * x, 2.45, -0.7], [0.7 * x, 2.35, -0.55], [0.25 * x, 2.4, -0.35]], 0.18) },
                { bone: 'tip' + n, color: 0x1b3f5c, glow: 0.2, mat: 0, geo: Shape.membrane([[1.5 * x, 4.1, -0.45], [2.7 * x, 3.75, -0.7], [2.45 * x, 3.1, -0.85], [2.0 * x, 2.85, -0.8], [1.75 * x, 3.0, -0.7]], 0.12) },
                { bone: 'head', color: 0xb8f4ff, glow: 1, mat: 0, geo: Shape.ball(0.05, [0.17 * x, 4.08, 0.88]) }, { bone: 'head', color: 0xb8f4ff, glow: 1, mat: 0, geo: Shape.ball(0.033, [0.22 * x, 4.17, 0.72]) },
                { bone: 'head', color: 0x8fb5c0, mat: 0.4, geo: Shape.horn([[0.2 * x, 4.35, 0.2], [0.42 * x, 4.65, -0.1], [0.45 * x, 4.95, -0.6]], 0.08) },
                ...[0, 0.08, 0.16].map(o => ({ bone: 'fore' + n, color: 0xcfe9ee, mat: 0.6, geo: Shape.horn([[(0.78 + o) * x, 2.33, 0.92], [(0.74 + o) * x, 2.2, 1.08], [(0.72 + o) * x, 2.02, 1.12]], 0.035) }))
            ]);
            return s.addHard(parts);
        },

        duskreaver() {
            const skin = 0x4a3a5c, dark = 0x1d1428, pale = 0x9c86a8, blade = 0xd9c8e8;
            const s = new Sculpt({
                hips: [null, 0, 2.0, -0.1], spine: ['hips', 0, 2.5, -0.05], chest: ['spine', 0, 3.0, 0.08], neck: ['chest', 0, 3.4, 0.3], head: ['neck', 0, 3.62, 0.52], jaw: ['head', 0, 3.5, 0.55],
                tail1: ['hips', 0, 1.7, -0.2], tail2: ['tail1', 0, 1.15, -0.45], tail3: ['tail2', 0, 0.7, -0.85],
                armL: ['chest', 0.55, 3.22, 0.05], foreL: ['armL', 1.05, 2.7, 0.1], handL: ['foreL', 1.1, 2.1, 0.6], armR: ['chest', -0.55, 3.22, 0.05], foreR: ['armR', -1.05, 2.7, 0.1], handR: ['foreR', -1.1, 2.1, 0.6],
                subL: ['chest', 0.35, 2.85, 0.25], subR: ['chest', -0.35, 2.85, 0.25]
            }, [
                { bone: 'hips', a: [0, 2.0, -0.1], ra: 0.26, color: skin }, { bone: 'spine', a: [0, 2.0, -0.08], b: [0, 2.6, -0.02], ra: 0.22, rb: 0.3, color: pale, glow: 0.25 },
                { bone: 'chest', a: [-0.24, 3.05, 0.06], b: [0.24, 3.05, 0.06], ra: 0.34, color: skin }, { bone: 'chest', a: [0, 3.3, -0.16], ra: 0.34, color: dark, squash: [1.3, 0.9, 0.9] },
                { bone: 'neck', a: [0, 3.25, 0.12], b: [0, 3.55, 0.4], ra: 0.2, rb: 0.17, color: skin },
                { bone: 'head', a: [0, 3.72, 0.36], b: [0, 3.55, 0.78], ra: 0.26, rb: 0.12, color: pale, k: 0.07 }, { bone: 'head', a: [0, 3.86, 0.18], b: [0, 4.0, -0.5], ra: 0.25, rb: 0.05, color: dark },
                { bone: 'jaw', a: [0, 3.47, 0.5], b: [0, 3.36, 0.74], ra: 0.11, rb: 0.05, color: dark, k: 0.04 },
                { bone: 'tail1', a: [0, 1.95, -0.12], b: [0, 1.15, -0.45], ra: 0.25, rb: 0.17, color: skin }, { bone: 'tail2', a: [0, 1.15, -0.45], b: [0, 0.7, -0.85], ra: 0.17, rb: 0.1, color: skin, glow: 0.3 }, { bone: 'tail3', a: [0, 0.7, -0.85], b: [0, 0.6, -1.6], ra: 0.1, rb: 0.02, color: dark, glow: 0.8 },
                ...both((x, n) => [
                    { bone: 'arm' + n, a: [0.5 * x, 3.22, 0.05], b: [1.05 * x, 2.7, 0.1], ra: 0.2, rb: 0.11, color: skin }, { bone: 'fore' + n, a: [1.05 * x, 2.7, 0.1], b: [1.1 * x, 2.1, 0.6], ra: 0.12, rb: 0.13, color: dark, glow: 0.4 },
                    { bone: 'hand' + n, a: [1.1 * x, 2.1, 0.6], ra: 0.14, color: dark },
                    { bone: 'sub' + n, a: [0.3 * x, 2.8, 0.22], b: [0.42 * x, 2.4, 0.55], ra: 0.08, rb: 0.05, color: pale, k: 0.05 }, { bone: 'sub' + n, a: [0.42 * x, 2.4, 0.55], b: [0.2 * x, 2.35, 0.85], ra: 0.05, rb: 0.03, color: pale, k: 0.03 }
                ])
            ], { cell: 0.05, blend: 0.1, noise: 0.02, noiseScale: 6, paint: v => {
                const rib = v.y > 2.2 && v.y < 3.0 && v.nz > 0.1 ? Utils.smoothstep(0.4, 0.9, Math.sin(v.y * 34)) * 0.5 : 0;
                return Math.max(v.glow, rib, v.y < 1.6 ? 0.35 : 0);
            } });
            const cloth = both((x, n) => [
                { bone: 'chest', color: 0x3a2350, glow: 0.14, mat: 0, geo: Shape.membrane([[0.3 * x, 3.45, -0.25], [0.85 * x, 3.0, -0.45], [0.95 * x, 2.1, -0.85], [0.6 * x, 1.5, -1.05], [0.15 * x, 1.75, -0.95], [0, 2.4, -0.55]], 0.15) }
            ]);
            return s.addHard([...cloth, ...both((x, n) => [
                { bone: 'hand' + n, color: blade, mat: 0.8, glow: 0.12, geo: (() => { const g = Shape.horn([[1.1 * x, 2.15, 0.55], [1.22 * x, 1.6, 0.85], [1.1 * x, 0.95, 1.35], [0.8 * x, 0.55, 2.0]], 0.13, 0.008, 4, 14); return g; })() },
                { bone: 'hand' + n, color: blade, mat: 0.8, geo: Shape.horn([[1.12 * x, 2.2, 0.5], [1.3 * x, 2.6, 0.3], [1.35 * x, 3.0, 0.2]], 0.06, 0.006, 4) },
                { bone: 'head', color: 0xf0b8ff, glow: 1, mat: 0, geo: Shape.ball(0.045, [0.12 * x, 3.68, 0.66], [1, 0.6, 1]) }, { bone: 'head', color: 0xf0b8ff, glow: 1, mat: 0, geo: Shape.ball(0.028, [0.17 * x, 3.77, 0.55]) },
                { bone: 'head', color: blade, mat: 0.5, geo: Shape.horn([[0.18 * x, 3.85, 0.2], [0.42 * x, 4.08, -0.15], [0.4 * x, 4.2, -0.65]], 0.06) },
                { bone: 'arm' + n, color: blade, mat: 0.5, geo: Shape.horn([[0.6 * x, 3.38, -0.02], [0.85 * x, 3.7, -0.2], [0.95 * x, 4.05, -0.25]], 0.08) }
            ])]);
        },

        cragback() {
            const hide = 0x5c5046, rock = 0x6f655a, belly = 0x8c6a4c, dark = 0x322a26;
            const bones = { hips: [null, 0, 2.1, -0.9], spine: ['hips', 0, 2.5, -0.1], chest: ['spine', 0, 2.4, 0.8], neck: ['chest', 0, 2.1, 1.6], head: ['neck', 0, 1.95, 2.1], jaw: ['head', 0, 1.7, 2.1], tail1: ['hips', 0, 1.9, -1.9], tail2: ['tail1', 0, 1.6, -2.6] };
            const legs = [];
            both((x, n) => {
                Object.assign(bones, { ['arm' + n]: ['chest', 1.15 * x, 2.1, 1.0], ['fore' + n]: ['arm' + n, 1.4 * x, 1.2, 1.15], ['hand' + n]: ['fore' + n, 1.4 * x, 0.4, 1.25], ['leg' + n]: ['hips', 0.95 * x, 1.7, -1.0], ['shin' + n]: ['leg' + n, 1.1 * x, 0.95, -0.8], ['foot' + n]: ['shin' + n, 1.1 * x, 0.3, -1.0] });
                legs.push({ bone: 'arm' + n, a: [1.05 * x, 2.25, 0.95], b: [1.4 * x, 1.25, 1.12], ra: 0.62, rb: 0.42, color: hide }, { bone: 'fore' + n, a: [1.4 * x, 1.25, 1.12], b: [1.4 * x, 0.4, 1.25], ra: 0.42, rb: 0.46, color: dark, glow: 0.3 }, { bone: 'hand' + n, a: [1.4 * x, 0.3, 1.35], ra: 0.42, color: dark, squash: [1.1, 0.7, 1.2] },
                    { bone: 'leg' + n, a: [0.9 * x, 1.8, -1.0], b: [1.1 * x, 0.95, -0.8], ra: 0.6, rb: 0.4, color: hide }, { bone: 'shin' + n, a: [1.1 * x, 0.95, -0.8], b: [1.1 * x, 0.35, -1.0], ra: 0.38, rb: 0.32, color: dark }, { bone: 'foot' + n, a: [1.1 * x, 0.24, -0.85], ra: 0.36, color: dark, squash: [1.05, 0.65, 1.3] });
                return [];
            });
            const s = new Sculpt(bones, [
                { bone: 'hips', a: [0, 2.15, -0.9], ra: 1.15, color: hide }, { bone: 'spine', a: [0, 2.45, -0.4], b: [0, 2.5, 0.5], ra: 1.45, rb: 1.38, color: hide }, { bone: 'spine', a: [0, 1.7, 0.0], ra: 1.15, color: belly, squash: [1, 0.8, 1.2] },
                { bone: 'chest', a: [0, 2.4, 0.9], ra: 1.2, color: hide }, { bone: 'neck', a: [0, 2.2, 1.4], b: [0, 2.0, 2.0], ra: 0.75, rb: 0.6, color: hide },
                { bone: 'head', a: [0, 2.05, 2.05], b: [0, 1.92, 2.5], ra: 0.55, rb: 0.4, color: rock }, { bone: 'jaw', a: [0, 1.62, 2.0], b: [0, 1.55, 2.5], ra: 0.42, rb: 0.33, color: belly, k: 0.05 },
                { bone: 'tail1', a: [0, 1.95, -1.7], b: [0, 1.6, -2.6], ra: 0.5, rb: 0.28, color: hide }, { bone: 'tail2', a: [0, 1.6, -2.6], b: [0, 1.4, -3.2], ra: 0.28, rb: 0.3, color: rock }, ...legs
            ], { cell: 0.09, blend: 0.22, noise: 0.07, noiseScale: 2.6, paint: v => {
                const c = v.noise.fbm(v.x * 1.1 + 4, v.y * 1.1 + v.z * 1.3, 3), up = Utils.smoothstep(-0.1, 0.7, v.ny);
                v.color.lerp(v.tmp.set(0x4d5a3a), up * Utils.smoothstep(0.0, 0.3, c) * 0.6);
                return Math.max(v.glow, Utils.smoothstep(0.1, -0.35, c) * 0.55 * Utils.smoothstep(0.9, 0.1, Math.abs(v.ny)));
            } });
            const parts = [], rng = new Random(5);
            const boulder = (x, y, z, r, bone) => { const g = new THREE.IcosahedronGeometry(r, 1), p = g.attributes.position; const seen = {};
                for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map(q => q.toFixed(2)).join(); const f = seen[k] || (seen[k] = rng.range(0.78, 1.18)); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.8, p.getZ(i) * f); }
                g.computeVertexNormals(); parts.push({ bone, color: rng.pick([0x6f655a, 0x7d7264, 0x5b5349]), mat: 0.25, geo: Shape.place(g, [x, y, z], [rng.range(0, 3), rng.range(0, 3), 0]) }); };
            for (let i = 0; i < 26; i++) { const a = rng.range(-1.25, 1.25), z = rng.range(-1.6, 1.3), r = 1.42 - Math.abs(z - 0) * 0.16; boulder(Math.sin(a) * r, 2.45 + Math.cos(a) * r, z, rng.range(0.22, 0.52), z < -0.7 ? 'hips' : z > 0.6 ? 'chest' : 'spine'); }
            both((x, n) => { boulder(1.55 * x, 2.45, 1.0, 0.5, 'arm' + n); boulder(1.75 * x, 2.0, 1.05, 0.36, 'arm' + n); boulder(1.68 * x, 0.95, 1.15, 0.36, 'fore' + n); boulder(1.4 * x, 1.85, -1.1, 0.42, 'leg' + n); return []; });
            boulder(0, 1.45, -3.2, 0.48, 'tail2'); boulder(0, 2.5, 2.05, 0.4, 'head');
            for (const x of [-1, 1]) {
                parts.push({ bone: 'head', color: 0xffd080, glow: 1, mat: 0, geo: Shape.ball(0.075, [0.3 * x, 2.16, 2.48]) }, { bone: 'jaw', color: 0xcbb794, mat: 0.5, geo: Shape.horn([[0.3 * x, 1.6, 2.45], [0.42 * x, 1.75, 2.7], [0.4 * x, 2.1, 2.8]], 0.1) });
                for (const o of [-0.28, 0, 0.28]) parts.push({ bone: 'hand' + (x > 0 ? 'L' : 'R'), color: 0xcbb794, mat: 0.6, geo: Shape.horn([[(1.4 + o) * x, 0.25, 1.75], [(1.4 + o) * x, 0.22, 1.98], [(1.4 + o) * x, 0.03, 2.12]], 0.1) });
            }
            return s.addHard(parts);
        },

        // ------------------------------------------------------------ hunters
        assault() { return makeHunter({ main: 0xb4472a, bulk: 1.12, gun: 'rifle', pack: 'jets', helm: 'visor' }); },
        trapper() { return makeHunter({ main: 0x58803a, bulk: 0.95, gun: 'smg', pack: 'spool', helm: 'hood' }); },
        medic() { return makeHunter({ main: 0xcfd8dc, trim: 0x2f8fc4, bulk: 0.93, gun: 'pistol', pack: 'tanks', helm: 'dome' }); },
        support() { return makeHunter({ main: 0x5b4a8c, bulk: 1.05, gun: 'shotgun', pack: 'dish', helm: 'mono' }); },

        // ------------------------------------------------------------ wildlife
        small() { return makeQuadruped({ h: 0.42, len: 0.7, body: 0.17, leg: 0.05, neck: 0.1, head: 0.13, tail: 0.6, main: 0x6d5a3c, dark: 0x3a3022, glow: 0.35, cell: 0.026, ears: true }); },
        medium() { return makeQuadruped({ h: 1.05, len: 1.2, body: 0.27, leg: 0.075, neck: 0.55, head: 0.16, tail: 0.35, main: 0x7a5538, dark: 0x33241c, belly: 0xb09270, cell: 0.04, horns: 'long' }); },
        large() { return makeQuadruped({ h: 1.15, len: 2.0, body: 0.62, leg: 0.2, neck: 0.1, head: 0.32, tail: 0.5, main: 0x56604a, dark: 0x2f352b, belly: 0x7a7258, cell: 0.07, shell: true }); },
        tuskhulk() { return makeQuadruped({ h: 2.1, len: 2.7, body: 0.95, leg: 0.32, neck: 0.45, head: 0.55, tail: 0.7, main: 0x59506e, dark: 0x2c2838, belly: 0x7d7490, cell: 0.1, horns: 'tusks', hump: 0.75, glow: 0.35 }); },
        fernclaw() { return makeQuadruped({ h: 1.55, len: 1.7, body: 0.75, leg: 0.24, neck: 0.25, head: 0.36, tail: 0.3, main: 0x4d6b48, dark: 0x28382a, belly: 0x8b8a62, cell: 0.08, horns: 'claws', hump: 0.6, glow: 0.4 }); },
        ridgefang() {
            const main = 0x7a3427, dark = 0x31181a, belly = 0xb08060;
            const s = new Sculpt({
                hips: [null, 0, 1.75, -0.2], chest: ['hips', 0, 1.95, 0.6], neck: ['chest', 0, 2.2, 1.0], head: ['neck', 0, 2.5, 1.35], jaw: ['head', 0, 2.3, 1.4], tail1: ['hips', 0, 1.75, -0.9], tail2: ['tail1', 0, 1.7, -1.8], tail3: ['tail2', 0, 1.75, -2.5],
                armL: ['chest', 0.35, 1.75, 0.85], armR: ['chest', -0.35, 1.75, 0.85], legL: ['hips', 0.4, 1.65, -0.15], shinL: ['legL', 0.48, 0.95, 0.2], footL: ['shinL', 0.48, 0.3, -0.25], legR: ['hips', -0.4, 1.65, -0.15], shinR: ['legR', -0.48, 0.95, 0.2], footR: ['shinR', -0.48, 0.3, -0.25]
            }, [
                { bone: 'hips', a: [0, 1.75, -0.35], b: [0, 1.9, 0.5], ra: 0.52, rb: 0.5, color: main }, { bone: 'chest', a: [0, 1.7, 0.4], ra: 0.42, color: belly }, { bone: 'neck', a: [0, 2.0, 0.75], b: [0, 2.48, 1.25], ra: 0.42, rb: 0.32, color: main },
                { bone: 'head', a: [0, 2.58, 1.25], b: [0, 2.46, 2.05], ra: 0.34, rb: 0.17, color: main, k: 0.08 }, { bone: 'jaw', a: [0, 2.24, 1.4], b: [0, 2.18, 2.0], ra: 0.2, rb: 0.11, color: belly, k: 0.05 },
                { bone: 'tail1', a: [0, 1.75, -0.6], b: [0, 1.7, -1.8], ra: 0.42, rb: 0.22, color: main }, { bone: 'tail2', a: [0, 1.7, -1.8], b: [0, 1.75, -2.5], ra: 0.22, rb: 0.11, color: main }, { bone: 'tail3', a: [0, 1.75, -2.5], b: [0, 1.9, -3.2], ra: 0.11, rb: 0.02, color: dark },
                ...both((x, n) => [{ bone: 'arm' + n, a: [0.35 * x, 1.75, 0.85], b: [0.42 * x, 1.45, 1.15], ra: 0.1, rb: 0.05, color: main }, { bone: 'leg' + n, a: [0.36 * x, 1.7, -0.15], b: [0.48 * x, 1.0, 0.18], ra: 0.4, rb: 0.22, color: main }, { bone: 'shin' + n, a: [0.48 * x, 0.98, 0.18], b: [0.48 * x, 0.35, -0.25], ra: 0.2, rb: 0.12, color: dark }, { bone: 'foot' + n, a: [0.48 * x, 0.22, -0.2], b: [0.5 * x, 0.1, 0.3], ra: 0.14, rb: 0.1, color: dark }])
            ], { cell: 0.065, blend: 0.13, noise: 0.03, noiseScale: 4, paint: v => { const st = Math.sin(v.z * 7 + v.noise.get2(v.x * 2, v.y * 2) * 2); if (v.ny > 0) v.color.lerp(v.tmp.set(dark), Utils.smoothstep(0.1, 0.7, st) * v.ny * 0.8); return Utils.smoothstep(0.7, 1, st) * Math.max(0, v.ny) * 0.4; } });
            const parts = [];
            for (let i = 0; i < 9; i++) { const z = 1.1 - i * 0.36, y = 2.62 - Utils.smoothstep(0, 4, i) * 0.42 - i * 0.03; parts.push({ bone: i < 2 ? 'neck' : i < 5 ? 'hips' : 'tail1', color: 0x2a1616, mat: 0.4, geo: Shape.horn([[0, y - 0.1, z], [0, y + 0.18, z - 0.12], [0, y + 0.32, z - 0.3]], 0.08) }); }
            for (const x of [-1, 1]) { parts.push({ bone: 'head', color: 0xffc040, glow: 1, mat: 0, geo: Shape.ball(0.05, [0.24 * x, 2.68, 1.58]) }, { bone: 'head', color: 0xd9c8a8, mat: 0.5, geo: Shape.horn([[0.2 * x, 2.8, 1.35], [0.32 * x, 3.0, 1.25], [0.34 * x, 3.2, 1.05]], 0.07) }); for (let i = 0; i < 5; i++) parts.push({ bone: 'head', color: 0xe8dcc0, mat: 0.4, geo: Shape.horn([[(0.21 - i * 0.018) * x, 2.42, 1.5 + i * 0.12], [(0.21 - i * 0.018) * x, 2.33, 1.51 + i * 0.12], [(0.2 - i * 0.018) * x, 2.26, 1.5 + i * 0.12]], 0.028, 0.004, 5, 3) }); }
            return s.addHard(parts);
        }
    }
};

/** Armoured hunter; the arms are sculpted already holding the weapon. */
function makeHunter({ main, trim, bulk = 1, gun, pack, helm }) {
    const suit = 0x23272c, steel = 0x4b535b, dark = 0x1a1d21, T = trim || main, w = bulk;
    const s = new Sculpt({
        hips: [null, 0, 0.98, 0], spine: ['hips', 0, 1.14, 0], chest: ['spine', 0, 1.34, 0.01], head: ['chest', 0, 1.62, 0.02],
        armL: ['chest', 0.23, 1.48, 0], foreL: ['armL', 0.29, 1.23, 0.18], armR: ['chest', -0.23, 1.48, 0], foreR: ['armR', -0.33, 1.2, 0.06], gun: ['chest', -0.13, 1.33, 0.3],
        legL: ['hips', 0.115, 0.94, 0], shinL: ['legL', 0.14, 0.52, 0.04], footL: ['shinL', 0.14, 0.1, -0.03], legR: ['hips', -0.115, 0.94, 0], shinR: ['legR', -0.14, 0.52, 0.04], footR: ['shinR', -0.14, 0.1, -0.03]
    }, [
        { bone: 'hips', a: [-0.06, 0.96, 0], b: [0.06, 0.96, 0], ra: 0.135, color: suit }, { bone: 'spine', a: [0, 1.02, 0], b: [0, 1.22, 0], ra: 0.125 * w, rb: 0.145 * w, color: suit },
        { bone: 'chest', a: [-0.08, 1.36, 0], b: [0.08, 1.36, 0], ra: 0.165 * w, color: suit }, { bone: 'chest', a: [0, 1.5, 0], b: [0, 1.6, 0.02], ra: 0.08, rb: 0.065, color: suit }, { bone: 'head', a: [0, 1.7, 0.02], ra: 0.115, color: suit, squash: [0.92, 1.1, 1.05] },
        { bone: 'armL', a: [0.22 * w, 1.47, 0], b: [0.29, 1.23, 0.18], ra: 0.082 * w, rb: 0.06, color: suit }, { bone: 'foreL', a: [0.29, 1.23, 0.18], b: [0.0, 1.29, 0.52], ra: 0.062, rb: 0.045, color: suit }, { bone: 'foreL', a: [-0.03, 1.285, 0.55], ra: 0.055, color: dark },
        { bone: 'armR', a: [-0.22 * w, 1.47, 0], b: [-0.33, 1.2, 0.06], ra: 0.082 * w, rb: 0.06, color: suit }, { bone: 'foreR', a: [-0.33, 1.2, 0.06], b: [-0.15, 1.24, 0.26], ra: 0.062, rb: 0.045, color: suit }, { bone: 'foreR', a: [-0.13, 1.25, 0.28], ra: 0.055, color: dark },
        ...both((x, n) => [{ bone: 'leg' + n, a: [0.11 * x, 0.93, 0], b: [0.14 * x, 0.52, 0.04], ra: 0.115 * w, rb: 0.075, color: suit }, { bone: 'shin' + n, a: [0.14 * x, 0.52, 0.03], b: [0.14 * x, 0.13, -0.03], ra: 0.075, rb: 0.055, color: suit }, { bone: 'foot' + n, a: [0.14 * x, 0.07, -0.03], b: [0.145 * x, 0.055, 0.14], ra: 0.07, rb: 0.055, color: dark }])
    ], { cell: 0.03, blend: 0.045, noise: 0.004, noiseScale: 12 });

    const B = Shape.box, P = [];
    const add = (bone, geo, color, glow = 0, mat = 1) => P.push({ bone, geo, color, glow, mat });
    // Torso
    add('chest', B(0.36 * w, 0.24, 0.17, [0, 1.41, 0.1], [-0.12, 0, 0], 0.32), main); add('chest', B(0.2, 0.12, 0.06, [0, 1.42, 0.2], [-0.12, 0, 0], 0.35), steel);
    add('chest', B(0.05, 0.05, 0.02, [0.0, 1.43, 0.235], [0, 0, 0.785], 0.3), 0xffffff, 1, 0);
    add('spine', B(0.25 * w, 0.13, 0.12, [0, 1.2, 0.085], [0.05, 0, 0], 0.35), steel); add('hips', B(0.31 * w, 0.075, 0.25, [0, 1.03, 0], [0, 0, 0], 0.4), dark); add('hips', B(0.08, 0.16, 0.05, [0, 0.93, 0.13], [0.1, 0, 0], 0.4), main);
    add('chest', B(0.3 * w, 0.32, 0.12, [0, 1.39, -0.13], [0.05, 0, 0], 0.3), steel); add('chest', B(0.17, 0.08, 0.17, [0, 1.56, 0.0], [0, 0, 0], 0.4), steel);
    both((x, n) => {
        add('arm' + n, B(0.19 * w, 0.12, 0.23, [0.265 * w * x, 1.515, 0], [0, 0, -0.42 * x], 0.42), main); add('arm' + n, B(0.15 * w, 0.05, 0.19, [0.3 * w * x, 1.42, 0.02], [0.1, 0, -0.6 * x], 0.45), steel);
        add('arm' + n, B(0.02, 0.025, 0.14, [0.335 * w * x, 1.51, 0.02], [0, 0, -0.42 * x], 0.4), T, 0.85, 0);
        add('leg' + n, B(0.14 * w, 0.27, 0.12, [0.135 * x, 0.76, 0.055], [-0.1, 0, 0.05 * x], 0.35), main); add('shin' + n, B(0.12, 0.11, 0.09, [0.14 * x, 0.54, 0.085], [-0.1, 0, 0], 0.42), steel);
        add('shin' + n, B(0.115, 0.27, 0.1, [0.14 * x, 0.32, 0.045], [0.14, 0, 0], 0.35), main); add('foot' + n, B(0.13, 0.09, 0.27, [0.143 * x, 0.052, 0.045], [0, 0, 0], 0.35), dark);
        add('leg' + n, B(0.12 * w, 0.24, 0.07, [0.13 * x, 0.77, -0.07], [0.06, 0, 0.05 * x], 0.35), dark); add('shin' + n, B(0.1, 0.24, 0.08, [0.14 * x, 0.32, -0.055], [0.1, 0, 0], 0.4), steel); add('hips', B(0.13 * w, 0.14, 0.07, [0.075 * x, 0.94, -0.105], [0.1, 0, 0], 0.4), steel);
        add('hips', B(0.07, 0.11, 0.09, [0.19 * w * x, 0.98, x > 0 ? 0.06 : -0.04], [0, 0, 0.08 * x], 0.25), dark);
        return [];
    });
    add('foreL', B(0.09, 0.09, 0.2, [0.17, 1.255, 0.33], [0, -0.72, 0.1], 0.35), main); add('foreR', B(0.09, 0.09, 0.15, [-0.26, 1.21, 0.14], [0, 0.75, 0], 0.35), main);

    // Helmets
    add('head', Shape.ball(0.14, [0, 1.735, 0.005], [0.95, 1.02, 1.08], 18), helm === 'hood' ? main : steel);
    if (helm === 'visor') { add('head', B(0.2, 0.052, 0.09, [0, 1.735, 0.112], [0, 0, 0], 0.4), T, 1, 0); add('head', B(0.13, 0.075, 0.09, [0, 1.655, 0.11], [-0.2, 0, 0], 0.4), dark); add('head', B(0.05, 0.05, 0.25, [0, 1.875, 0], [0, 0, 0], 0.4), main); add('head', B(0.24, 0.045, 0.2, [0, 1.79, 0.055], [0.12, 0, 0], 0.4), main); }
    if (helm === 'hood') { for (const x of [-1, 1]) add('head', Shape.cyl(0.034, 0.038, 0.06, [0.05 * x, 1.735, 0.145], [1.57, 0, 0]), T, 1, 0); add('head', B(0.13, 0.08, 0.08, [0, 1.65, 0.11], [0, 0, 0], 0.4), dark); add('head', Shape.cyl(0.03, 0.03, 0.05, [0.075, 1.645, 0.13], [1.3, 0.5, 0]), steel); add('head', B(0.29, 0.03, 0.3, [0, 1.8, 0.0], [0.1, 0, 0], 0.45), main); }
    if (helm === 'dome') { add('head', Shape.ball(0.118, [0, 1.735, 0.05], [0.95, 0.85, 0.95], 18), T, 0.97, 0); for (const x of [-1, 1]) add('head', Shape.cyl(0.045, 0.045, 0.05, [0.135 * x, 1.73, 0], [0, 0, 1.57]), main); add('head', B(0.13, 0.05, 0.08, [0, 1.63, 0.1], [0, 0, 0], 0.4), main); }
    if (helm === 'mono') { add('head', B(0.2, 0.17, 0.09, [0, 1.71, 0.1], [-0.1, 0, 0], 0.4), main); add('head', Shape.cyl(0.036, 0.036, 0.05, [0.03, 1.745, 0.148], [1.5, 0, 0]), T, 1, 0); add('head', B(0.012, 0.2, 0.012, [-0.13, 1.88, -0.03], [0.1, 0, 0.05], 0.3), steel); }

    // Packs, each with twin jet nozzles
    for (const x of [-1, 1]) { add('chest', Shape.cyl(0.05, 0.065, 0.13, [0.11 * x, 1.17, -0.2], [0.12, 0, 0]), dark); add('chest', Shape.cyl(0.04, 0.04, 0.02, [0.11 * x, 1.1, -0.21], [0.12, 0, 0]), T, 0.9, 0); }
    if (pack === 'jets') for (const x of [-1, 1]) { add('chest', Shape.cyl(0.07, 0.075, 0.34, [0.11 * x, 1.41, -0.23], [0.05, 0, 0]), main); add('chest', Shape.ball(0.07, [0.11 * x, 1.58, -0.225]), steel); add('chest', B(0.17, 0.025, 0.11, [0.24 * x, 1.42, -0.23], [0, 0, 0.35 * x], 0.4), steel); }
    if (pack === 'spool') { add('chest', Shape.cyl(0.13, 0.13, 0.12, [0, 1.42, -0.24], [0, 0, 1.57], 18), main); add('chest', Shape.cyl(0.06, 0.06, 0.2, [0, 1.42, -0.24], [0, 0, 1.57]), T, 0.7, 0); add('chest', B(0.05, 0.42, 0.05, [0.15, 1.52, -0.22], [0, 0, 0.25], 0.3), steel); }
    if (pack === 'tanks') { for (const x of [-1, 0, 1]) add('chest', Shape.cyl(0.05, 0.05, 0.3, [0.1 * x, 1.4, -0.23 - (x ? 0 : 0.03)], [0, 0, 0]), x ? main : T, x ? 0 : 0.85, x ? 1 : 0); add('chest', B(0.3, 0.05, 0.13, [0, 1.56, -0.22], [0, 0, 0], 0.4), steel); }
    if (pack === 'dish') { add('chest', B(0.27, 0.3, 0.13, [0, 1.4, -0.23], [0, 0, 0], 0.25), main); add('chest', Shape.cyl(0.12, 0.03, 0.06, [0.12, 1.7, -0.25], [-0.7, 0, -0.3], 18), steel); add('chest', Shape.ball(0.025, [0.13, 1.74, -0.225]), T, 1, 0); add('chest', B(0.02, 0.1, 0.02, [0.12, 1.62, -0.24], [0, 0, 0], 0.3), dark); }

    // Weapons, resting on the 'gun' bone (muzzle towards +Z)
    const gx = -0.1, gy = 1.33;
    const G = (geo, c, gl, m) => add('gun', geo, c, gl, m);
    if (gun === 'rifle') { G(B(0.06, 0.11, 0.42, [gx, gy, 0.36], [0, 0, 0], 0.22), dark); G(B(0.05, 0.05, 0.36, [gx, gy + 0.015, 0.72], [0, 0, 0], 0.3), steel); G(Shape.cyl(0.026, 0.026, 0.12, [gx, gy + 0.015, 0.93], [1.57, 0, 0]), dark); G(B(0.045, 0.16, 0.07, [gx, gy - 0.11, 0.42], [0.2, 0, 0], 0.25), steel); G(B(0.04, 0.045, 0.14, [gx, gy + 0.09, 0.36], [0, 0, 0], 0.3), main); G(B(0.066, 0.015, 0.2, [gx, gy + 0.01, 0.38], [0, 0, 0], 0.3), T, 0.9, 0); G(B(0.05, 0.1, 0.18, [gx, gy - 0.02, 0.1], [0, 0, 0], 0.3), dark); }
    if (gun === 'smg') { G(B(0.06, 0.09, 0.32, [gx, gy, 0.36], [0, 0, 0], 0.22), dark); G(Shape.cyl(0.028, 0.028, 0.2, [gx, gy + 0.01, 0.6], [1.57, 0, 0]), steel); G(B(0.04, 0.2, 0.05, [gx, gy - 0.12, 0.38], [0.1, 0, 0], 0.25), steel); G(Shape.cyl(0.016, 0.03, 0.34, [gx + 0.06, gy, 0.55], [1.57, 0, 0]), T, 0.6, 0); G(B(0.05, 0.06, 0.12, [gx, gy + 0.07, 0.32], [0, 0, 0], 0.3), main); }
    if (gun === 'pistol') { G(B(0.055, 0.09, 0.34, [gx, gy, 0.42], [0, 0, 0], 0.25), main); G(Shape.cyl(0.02, 0.02, 0.3, [gx, gy + 0.02, 0.72], [1.57, 0, 0]), steel); G(B(0.06, 0.02, 0.24, [gx, gy + 0.02, 0.44], [0, 0, 0], 0.3), T, 1, 0); G(Shape.cyl(0.03, 0.03, 0.14, [gx, gy + 0.085, 0.4], [1.57, 0, 0]), dark); G(B(0.04, 0.12, 0.05, [gx, gy - 0.09, 0.31], [0.25, 0, 0], 0.3), dark); }
    if (gun === 'shotgun') { G(B(0.075, 0.12, 0.34, [gx, gy, 0.34], [0, 0, 0], 0.22), dark); for (const x of [-1, 1]) G(Shape.cyl(0.03, 0.03, 0.42, [gx + 0.032 * x, gy + 0.02, 0.7], [1.57, 0, 0]), steel); G(B(0.09, 0.07, 0.16, [gx, gy - 0.03, 0.66], [0, 0, 0], 0.3), main); G(B(0.08, 0.02, 0.2, [gx, gy + 0.065, 0.34], [0, 0, 0], 0.3), T, 0.9, 0); G(B(0.05, 0.11, 0.18, [gx, gy - 0.04, 0.08], [-0.15, 0, 0], 0.3), dark); }
    return s.addHard(P);
}

function makeQuadruped(o) {
    const { h, len, body, leg, neck, head, tail, main, dark } = o, belly = o.belly || main, hump = o.hump || 0, z0 = -len / 2, z1 = len / 2;
    const ny = h + body * 0.3 + neck * 0.8, nz = z1 + body * 0.35 + neck * 0.6;
    const bones = { hips: [null, 0, h, z0 * 0.8], chest: ['hips', 0, h, z1 * 0.8], neck: ['chest', 0, h + body * 0.3, z1 + body * 0.3], head: ['neck', 0, ny, nz], tail1: ['hips', 0, h + body * 0.2, z0 - body * 0.6], tail2: ['tail1', 0, h, z0 - body * 0.6 - tail * 0.5] };
    const shapes = [
        { bone: 'hips', a: [0, h, z0 * 0.8], ra: body * 0.92, color: main }, { bone: 'chest', a: [0, h + body * 0.05, z1 * 0.8], ra: body, color: main }, { bone: 'hips', a: [0, h - body * 0.15, z0 * 0.6], b: [0, h - body * 0.15, 0], ra: body * 0.85, color: main }, { bone: 'chest', a: [0, h - body * 0.15, 0], b: [0, h - body * 0.1, z1 * 0.7], ra: body * 0.88, color: main },
        { bone: 'neck', a: [0, h + body * 0.25, z1 + body * 0.2], b: [0, ny, nz], ra: body * 0.6, rb: head * 0.85, color: main }, { bone: 'head', a: [0, ny + head * 0.1, nz], b: [0, ny - head * 0.35, nz + head * 1.7], ra: head, rb: head * 0.55, color: main, k: head * 0.4 },
        { bone: 'tail1', a: [0, h + body * 0.2, z0 - body * 0.4], b: [0, h, z0 - body * 0.6 - tail * 0.5], ra: body * 0.3, rb: body * 0.16, color: main }, { bone: 'tail2', a: [0, h, z0 - body * 0.6 - tail * 0.5], b: [0, h + tail * 0.1, z0 - body * 0.6 - tail], ra: body * 0.16, rb: body * 0.04, color: dark }
    ];
    if (hump) shapes.push({ bone: 'chest', a: [0, h + body * 0.75, z1 * 0.45], ra: body * hump, color: dark });
    both((x, n) => {
        const w = body * 0.62;
        for (const [p, q, z, bone] of [['arm', 'fore', z1 * 0.85, 'chest'], ['leg', 'shin', z0 * 0.9, 'hips']]) {
            const bend = p === 'leg' ? h * 0.12 : -h * 0.05;
            bones[p + n] = [bone, w * x, h * 0.95, z]; bones[q + n] = [p + n, w * 1.1 * x, h * 0.48, z + bend];
            shapes.push({ bone: p + n, a: [w * x, h * 0.92, z], b: [w * 1.1 * x, h * 0.48, z + bend], ra: leg * 1.9, rb: leg * 1.15, color: main }, { bone: q + n, a: [w * 1.1 * x, h * 0.48, z + bend], b: [w * 1.1 * x, leg * 0.9, z - bend * 0.3], ra: leg * 1.1, rb: leg, color: dark });
        }
        return [];
    });
    const s = new Sculpt(bones, shapes, { cell: o.cell, blend: body * 0.4, noise: body * 0.05, noiseScale: 2.4 / body, paint: v => {
        const t = v.noise.fbm(v.x * 2 / body, v.z * 1.4 / body + v.y, 3);
        v.color.lerp(v.tmp.set(belly), Utils.smoothstep(0.0, -0.75, v.ny + (v.y - h) / body * 0.25) * 0.85);
        if (v.ny > -0.2) v.color.lerp(v.tmp.set(dark), Utils.smoothstep(0.0, 0.35, t) * 0.7);
        return o.glow ? Utils.smoothstep(0.12, 0.35, t) * o.glow * Math.max(0, v.ny + 0.3) : 0;
    } });
    const parts = [], bone = 0xcdbb98;
    for (const x of [-1, 1]) {
        parts.push({ bone: 'head', color: 0xffe0a0, glow: o.glow ? 1 : 0.5, mat: 0, geo: Shape.ball(head * 0.14, [head * 0.66 * x, ny + head * 0.32, nz + head * 0.75], [1, 1, 1], 8) });
        if (o.ears) parts.push({ bone: 'head', color: main, mat: 0, geo: Shape.horn([[head * 0.6 * x, ny + head * 0.7, nz], [head * 1.3 * x, ny + head * 1.8, nz - head * 0.6], [head * 1.5 * x, ny + head * 2.6, nz - head * 1.8]], head * 0.36, 0.004, 5, 5) });
        if (o.horns === 'long') parts.push({ bone: 'head', color: bone, mat: 0.5, geo: Shape.horn([[head * 0.5 * x, ny + head * 0.8, nz], [head * 1.6 * x, ny + head * 2.6, nz - head * 0.6], [head * 1.5 * x, ny + head * 4.4, nz - head * 2.2], [head * 2.1 * x, ny + head * 5.6, nz - head * 1.8]], head * 0.26, 0.006, 7, 12) });
        if (o.horns === 'tusks') for (const [a, b] of [[1, 1], [0.6, 0.7]]) parts.push({ bone: 'head', color: bone, mat: 0.5, geo: Shape.horn([[head * 0.6 * x, ny - head * 0.4 * a, nz + head], [head * 1.5 * x, ny - head * 1.3 * a, nz + head * 2 * b], [head * 1.6 * x, ny - head * 1.0 * a, nz + head * 3.4 * b], [head * 0.9 * x, ny, nz + head * 4.2 * b]], head * 0.24 * b, 0.02, 8, 12) });
        if (o.horns === 'claws') for (const q of [-1, 0, 1]) parts.push({ bone: 'fore' + (x > 0 ? 'L' : 'R'), color: bone, mat: 0.5, geo: Shape.horn([[body * 0.68 * x + q * leg * 0.6, leg * 1.2, z1 * 0.85 + leg], [body * 0.68 * x + q * leg * 0.7, leg * 1.1, z1 * 0.85 + leg * 2.4], [body * 0.68 * x + q * leg * 0.6, 0.02, z1 * 0.85 + leg * 3.2]], leg * 0.3) });
    }
    if (o.shell) { const rng = new Random(3); for (let i = 0; i < 16; i++) { const a = rng.range(-1.1, 1.1), z = rng.range(z0, z1 * 0.9), r = body * 0.98; parts.push({ bone: z < 0 ? 'hips' : 'chest', color: rng.pick([0x5d6b45, 0x6d6a52, 0x4c5a3c]), mat: 0.1, geo: Shape.ball(rng.range(0.14, 0.32), [Math.sin(a) * r, h + Math.cos(a) * r, z], [1.1, 0.6, 1.2], 7) }); if (i % 3 === 0) parts.push({ bone: z < 0 ? 'hips' : 'chest', color: 0xffc860, glow: 0.8, mat: 0, geo: Shape.ball(0.06, [Math.sin(a) * r * 1.1, h + Math.cos(a) * r * 1.2, z], [1, 1.6, 1], 7) }); } }
    return s.addHard(parts);
}

/**
 * Animation. st: { speed (m/s), fwd, side (-1..1 local move direction), aimPitch,
 * action, t (0..1), grounded, vz, down, dead, evolving, feeding, time }
 */
const Animate = {
    set(rig, name, x, y = 0, z = 0) {
        const b = rig.bones[name];
        if (!b) return;
        const k = rig.k;
        b.rotation.x += (x - b.rotation.x) * k; b.rotation.y += (y - b.rotation.y) * k; b.rotation.z += (z - b.rotation.z) * k;
    },
    lift(rig, y, x = 0, z = 0) {
        const b = rig.bones.hips, r = b.userData.rest, k = rig.k;
        b.position.x += (r.x + x - b.position.x) * k; b.position.y += (r.y + y - b.position.y) * k; b.position.z += (r.z + z - b.position.z) * k;
    },
    run(rig, st, dt) {
        rig.k = Utils.damp(st.action ? 22 : 14, dt);
        this[rig.plan](rig, st, dt);
    },

    hunter(rig, st, dt) {
        const S = this.set.bind(this, rig), mv = Utils.clamp(st.speed / 7, 0, 1.4), dir = st.fwd < -0.3 ? -1 : 1;
        rig.phase = (rig.phase || 0) + dt * (2.5 + st.speed * 1.25) * (mv > 0.05 ? 1 : 0) * dir;
        const p = rig.phase, s = Math.sin(p), c = Math.cos(p), breathe = Math.sin(st.time * 2 + rig.seed) * 0.015;
        if (st.down) {
            this.lift(rig, -0.62, 0, -0.1); S('hips', -0.5, 0, 0.35); S('spine', 0.35, 0, 0.2); S('chest', 0.25 + breathe * 3, 0, 0.15); S('head', 0.45, 0.3, 0);
            S('legL', -1.1, 0, 0.3); S('shinL', 1.5); S('legR', -0.9, 0, -0.25); S('shinR', 0.5); return;
        }
        if (st.dead) { this.lift(rig, -0.82); S('hips', -1.45); S('legL', 0.1, 0, 0.3); S('legR', 0, 0, -0.2); S('shinL', 0.2); S('shinR', 0.5); S('head', 0, 0.6, 0); return; }
        const side = Utils.clamp(st.side, -1, 1);
        S('head', st.aimPitch * 0.35, 0, 0); S('chest', st.aimPitch * 0.45 + breathe, -s * 0.06 * mv, 0); S('spine', st.aimPitch * 0.3 + 0.1 * mv * dir, s * 0.05 * mv, 0);
        if (!st.grounded) { this.lift(rig, 0.02); S('hips', 0.12 + 0.15 * st.fwd, 0, -side * 0.2); S('legL', -0.75, 0, 0.08); S('shinL', 1.15); S('legR', 0.15, 0, -0.08); S('shinR', 0.8); S('footL', 0.4); S('footR', 0.5); return; }
        this.lift(rig, (Math.abs(c) - 0.6) * 0.055 * mv - 0.025 - (st.sneak ? 0.2 : 0));
        const A = 0.85 * mv * (0.35 + 0.65 * Math.abs(st.fwd) + 0.35 * Math.abs(side));
        S('hips', 0.05 * mv, side * -0.45 * mv, -side * 0.05);
        S('legL', -s * A - 0.1 * mv, 0, 0.04); S('shinL', Math.max(0, c) * 1.35 * mv + 0.12); S('footL', -s * 0.25 * mv); S('legR', s * A - 0.1 * mv, 0, -0.04); S('shinR', Math.max(0, -c) * 1.35 * mv + 0.12); S('footR', s * 0.25 * mv);
        S('gun', st.recoil * -0.12, 0, 0);
        rig.stepEvent(s, mv);
    },

    biped(rig, st, dt) {
        const S = this.set.bind(this, rig), big = rig.size, mv = Utils.clamp(st.speed / 7.5, 0, 1.3);
        rig.phase = (rig.phase || 0) + dt * (1.2 + st.speed * 0.62 / Math.sqrt(big)) * (mv > 0.04 ? 1 : 0);
        const p = rig.phase, s = Math.sin(p), c = Math.cos(p), b = Math.sin(st.time * 1.5 + rig.seed);
        if (st.dead) { this.lift(rig, -1.25); S('hips', 0.25, 0, 1.25); S('chest', 0.2); S('head', 0.3, 0.4); S('jaw', 0.5); S('legL', -0.9); S('shinL', 1.1); S('legR', -0.3); S('shinR', 0.8); S('armL', -0.7, 0, -0.5); S('armR', -1.2, 0, 0.3); S('tail1', 0, 0.4); return; }
        if (st.evolving) { this.lift(rig, -0.75); S('hips', 0.35); S('spine', 0.4); S('chest', 0.45 + b * 0.03); S('neck', 0.4); S('head', 0.4); for (const [n, x] of [['L', 1], ['R', -1]]) { S('leg' + n, -1.4, 0, 0.2 * x); S('shin' + n, 1.7); S('arm' + n, -0.7, 0, -0.5 * x); S('fore' + n, -1.3, 0.5 * x); } return; }
        const crouch = st.sneak ? 0.38 : 0;
        this.lift(rig, (Math.abs(c) - 0.6) * 0.16 * mv + b * 0.02 - crouch * 1.2 - (st.feeding ? 0.5 : 0));
        S('tail1', 0.05, Math.sin(p - 0.6) * 0.22 * mv + b * 0.12); S('tail2', 0.05, Math.sin(p - 1.3) * 0.28 * mv + b * 0.16); S('tail3', 0.1, Math.sin(p - 2) * 0.32 * mv + b * 0.2);
        S('jaw', 0.1 + b * 0.04);
        // Knuckle-gallop: arms and legs swing in opposition, body rolls with the stride.
        const A = 0.62 * mv;
        S('hips', 0.18 * mv + crouch * 0.5, s * 0.1 * mv, c * 0.05 * mv); S('spine', 0.06 + 0.12 * mv, -s * 0.08 * mv); S('chest', 0.05 + b * 0.025 + 0.1 * mv, -s * 0.12 * mv, -c * 0.04 * mv);
        S('neck', -0.15 * mv - crouch * 0.4); S('head', st.aimPitch * 0.6 - 0.12 * mv - crouch * 0.3, 0);
        S('legL', -s * A - 0.1 - crouch); S('shinL', Math.max(0, c) * 0.95 * mv + 0.12 + crouch * 1.5); S('footL', -crouch * 0.6); S('legR', s * A - 0.1 - crouch); S('shinR', Math.max(0, -c) * 0.95 * mv + 0.12 + crouch * 1.5); S('footR', -crouch * 0.6);
        S('armL', s * A * 0.95 - 0.12 * mv, 0, 0.05 + b * 0.02); S('foreL', -0.2 - Math.max(0, -s) * 0.5 * mv); S('armR', -s * A * 0.95 - 0.12 * mv, 0, -0.05 - b * 0.02); S('foreR', -0.2 - Math.max(0, s) * 0.5 * mv);
        if (!st.grounded) { S('legL', -0.5); S('legR', -0.2); S('shinL', 0.9); S('shinR', 0.9); S('armL', -1.5, 0, 0.5); S('armR', -1.5, 0, -0.5); S('hips', st.vz > 0 ? -0.1 : 0.3); }
        if (st.feeding) { S('hips', 0.55); S('spine', 0.35); S('neck', 0.4 + Math.sin(st.time * 9) * 0.15); S('jaw', 0.3 + Math.sin(st.time * 18) * 0.25); S('armL', -0.9); S('armR', -0.9); S('legL', -0.9); S('legR', -0.9); S('shinL', 1); S('shinR', 1); }
        this.attacks(rig, st, S);
        rig.stepEvent(s, mv);
    },

    attacks(rig, st, S) {
        const t = st.t;
        if (st.action === 'attack') {
            const L = rig.swing % 2, w = Utils.smoothstep(0, 0.3, t) * (1 - Utils.smoothstep(0.3, 0.55, t)), h = Utils.smoothstep(0.3, 0.5, t) * (1 - Utils.smoothstep(0.7, 1, t)), x = L ? 1 : -1, n = L ? 'L' : 'R';
            S('arm' + n, -1.2 * w - 1.5 * h, x * (0.9 * w - 1.3 * h), x * 0.9 * w); S('fore' + n, -1.2 * w - 0.25 * h); S('hand' + n, -0.4 * w); S('chest', 0.1 + h * 0.3, x * (0.6 * w - 0.75 * h)); S('jaw', 0.5);
        } else if (st.action === 'cast') { const k = Math.sin(Math.min(1, t) * Math.PI); S('chest', -0.35 * k + 0.1); S('armL', -1.9 * k, 0, 0.3 * k); S('armR', -1.9 * k, 0, -0.3 * k); S('foreL', -0.4); S('foreR', -0.4); S('jaw', 0.6 * k); }
        else if (st.action === 'roar') { const k = Utils.smoothstep(0, 0.2, t) * (1 - Utils.smoothstep(0.8, 1, t)); S('spine', -0.3 * k); S('chest', -0.45 * k); S('neck', -0.35 * k); S('head', -0.3 * k); S('jaw', 0.85 * k); S('armL', 0.25 * k, 0, 1.1 * k); S('armR', 0.25 * k, 0, -1.1 * k); S('foreL', -0.9 * k); S('foreR', -0.9 * k); }
        else if (st.action === 'leap') { const k = 1 - t; S('armL', -2.4, 0, 0.5); S('armR', -2.4, 0, -0.5); S('chest', -0.4 * k + 0.4 * t); S('legL', -0.9 * t); S('legR', -0.9 * t); }
    },

    floater(rig, st, dt) {
        const S = this.set.bind(this, rig), b = Math.sin(st.time * 1.6 + rig.seed), mv = Utils.clamp(st.speed / 8, 0, 1.3), T = st.time;
        if (st.dead) { this.lift(rig, -1.7); S('hips', -0.2, 0, 1.3); S('chest', 0.4); S('head', 0.6); S('wingL', 0, 0, -0.7); S('wingR', 0, 0, 0.7); S('armL', 0.5); S('armR', -0.6); for (let i = 0; i < 6; i++) S(`t${i}a`, 0.6 * Math.cos(i), 0, 0.6 * Math.sin(i)); S('tail1', 0.8); return; }
        if (st.evolving) { this.lift(rig, -0.9 + b * 0.05); S('hips', 0.3); S('spine', 0.5); S('chest', 0.6); S('neck', 0.5); S('head', 0.6); S('wingL', 0.6, 1.2, -0.5); S('wingR', 0.6, -1.2, 0.5); S('tipL', 0, 1.3); S('tipR', 0, -1.3); S('armL', -1, 0, -0.6); S('armR', -1, 0, 0.6); S('foreL', -1.4); S('foreR', -1.4); S('tail1', -0.9); S('tail2', -0.9); return; }
        this.lift(rig, b * 0.14 - (st.sneak ? 0.9 : 0) - (st.feeding ? 0.9 : 0));
        const lean = 0.42 * mv * st.fwd + (st.feeding ? 0.7 : 0) + (st.sneak ? 0.3 : 0);
        S('hips', lean, 0, -st.side * 0.3 * mv); S('spine', 0.05 + b * 0.03); S('chest', -lean * 0.25 + b * 0.04); S('neck', -lean * 0.3); S('head', -lean * 0.35 + st.aimPitch * 0.6, Math.sin(T * 0.7) * 0.08); S('jaw', 0.12 + b * 0.06 + (st.feeding ? 0.35 : 0));
        const flap = Math.sin(T * (2.4 + mv * 1.6)); S('wingL', 0, 0.25 * mv, flap * 0.28 + 0.05); S('wingR', 0, -0.25 * mv, -flap * 0.28 - 0.05); S('tipL', 0, 0.2, Math.sin(T * (2.4 + mv * 1.6) - 0.9) * 0.4); S('tipR', 0, -0.2, -Math.sin(T * (2.4 + mv * 1.6) - 0.9) * 0.4);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283 + 0.52, w = T * 1.5 + i * 1.7, d = 0.55 * mv; S(`t${i}a`, d + Math.sin(w) * 0.14 * Math.sin(a), 0, Math.sin(w) * 0.14); S(`t${i}b`, d * 0.5 + Math.sin(w - 0.9) * 0.24, 0, Math.cos(w - 0.9) * 0.2); S(`t${i}c`, d * 0.4 + Math.sin(w - 1.8) * 0.4, 0, Math.cos(w - 1.8) * 0.35); }
        S('tail1', 0.35 * mv + Math.sin(T * 2) * 0.1, Math.sin(T * 1.7) * 0.12); S('tail2', 0.3 * mv + Math.sin(T * 2 - 0.8) * 0.16, Math.sin(T * 1.7 - 0.8) * 0.2); S('tail3', 0.2 + Math.sin(T * 2 - 1.6) * 0.25, Math.sin(T * 1.7 - 1.6) * 0.3);
        S('armL', 0.1 * b + 0.3 * mv, 0, 0.12); S('armR', 0.1 * b + 0.3 * mv, 0, -0.12); S('foreL', -0.15); S('foreR', -0.15); S('handL', 0); S('handR', 0); S('subL', Math.sin(T * 5) * 0.12); S('subR', Math.sin(T * 5 + 2) * 0.12);
        this.attacks(rig, st, S);
    },

    quad(rig, st, dt) {
        const S = this.set.bind(this, rig), mv = Utils.clamp(st.speed / (4.5 * Math.sqrt(rig.stride)), 0, 1.3);
        rig.phase = (rig.phase || 0) + dt * (2 + (st.speed / Math.sqrt(rig.stride)) * 1.35) * (mv > 0.04 ? 1 : 0);
        const p = rig.phase, b = Math.sin(st.time * 1.7 + rig.seed), H = rig.bones.hips.userData.rest.y;
        if (st.dead) { this.lift(rig, -H * 0.52); S('hips', 0, 0, 1.45); S('neck', 0.3); S('head', 0.2, 0.3); for (const n of ['armL', 'legL']) S(n, -0.3, 0, -0.3); for (const n of ['armR', 'legR']) S(n, 0.35, 0, -0.1); return; }
        if (st.evolving) { this.lift(rig, -H * 0.4); S('hips', 0.1); S('neck', 0.8); S('head', 0.8); S('chest', 0.3); return; }
        if (st.action === 'roll') { this.lift(rig, -0.35); S('hips', 0.5); S('spine', 0.5); S('chest', 0.6); S('neck', 0.9); S('head', 0.9); for (const n of ['L', 'R']) { S('arm' + n, -1.3); S('fore' + n, -1.6); S('leg' + n, -1.2); S('shin' + n, 1.8); } S('tail1', -1.1); S('tail2', -0.9); return; }
        const A = 0.62 * mv, g = rig.heavy ? 0 : Utils.smoothstep(0.6, 1, mv) * 0.7;           // walk blends to a bounding gait
        const L = (n, k, ph) => { const s = Math.sin(p + ph), c = Math.cos(p + ph); S(n[0], -s * A * k); S(n[1], (n[1].startsWith('shin') ? 1 : -1) * Math.max(0, c) * 0.8 * mv); };
        L(['armL', 'foreL'], 1, 0); L(['armR', 'foreR'], 1, Math.PI * (1 - g)); L(['legL', 'shinL'], 1, Math.PI); L(['legR', 'shinR'], 1, Math.PI * g);
        this.lift(rig, Math.abs(Math.sin(p)) * H * 0.07 * mv - (st.sneak ? H * 0.12 : 0));
        S('hips', Math.sin(p) * 0.07 * mv * (1 + g), 0, Math.sin(p) * 0.03 * mv); S('spine', b * 0.012); S('chest', -Math.sin(p) * 0.09 * mv * (1 + g) + b * 0.015);
        const graze = rig.wild && mv < 0.05 && !st.alert ? Utils.smoothstep(-0.2, 0.3, Math.sin(st.time * 0.35 + rig.seed)) * (rig.id === 'tuskhulk' ? 0.35 : 1) : 0;     // long tusks keep the head up
        S('neck', graze * 0.75 - 0.15 * mv + (st.feeding ? 0.5 : 0), Math.sin(st.time * 0.6 + rig.seed) * 0.12); S('head', graze * 0.45 + b * 0.05 + (st.feeding ? 0.3 + Math.sin(st.time * 9) * 0.15 : 0)); S('jaw', 0.08 + (st.feeding ? 0.3 + Math.sin(st.time * 16) * 0.2 : 0));
        S('tail1', 0, Math.sin(st.time * 2.2 + rig.seed) * 0.25); S('tail2', 0, Math.sin(st.time * 2.2 + rig.seed - 0.8) * 0.4);
        if (st.action === 'attack') { const w = Utils.smoothstep(0, 0.35, st.t) * (1 - Utils.smoothstep(0.35, 0.6, st.t)), h = Utils.smoothstep(0.35, 0.55, st.t) * (1 - Utils.smoothstep(0.75, 1, st.t)); const n = rig.swing % 2 ? 'L' : 'R', x = n === 'L' ? 1 : -1; if (rig.heavy) { S('hips', -0.42 * w + 0.15 * h); S('arm' + n, -2.0 * w - 0.9 * h, -x * 0.6 * h, x * 0.5 * w); S('fore' + n, -0.9 * w); S('chest', -0.1 * w + 0.2 * h, -x * 0.35 * h); S('jaw', 0.5); } else { S('neck', -0.5 * w + 0.5 * h); S('head', -0.3 * w + 0.4 * h); S('hips', -0.15 * w); } }
        else if (st.action === 'cast' || st.action === 'roar') { const k = Math.sin(Math.min(1, st.t) * Math.PI); S('hips', -0.42 * k); S('neck', -0.45 * k); S('head', -0.3 * k); S('jaw', 0.8 * k); S('armL', -0.7 * k); S('armR', -0.7 * k); S('legL', 0.4 * k); S('legR', 0.4 * k); }
        rig.stepEvent(Math.sin(p), mv);
    },

    lizard(rig, st, dt) {
        this.biped(rig, { ...st, dead: false }, dt);
        const S = this.set.bind(this, rig);
        if (st.dead) { this.lift(rig, -1.1); S('hips', 0, 0, 1.35); S('neck', 0.4); S('head', 0.2); S('jaw', 0.4); return; }
        S('hips', 0.04, 0, 0); S('chest', 0); S('armL', -0.3); S('armR', -0.3); S('jaw', st.alert ? 0.45 : 0.1);
        if (st.action === 'attack') { const w = Math.sin(Math.min(1, st.t / 0.4) * 1.57) * (1 - Utils.smoothstep(0.4, 0.6, st.t)), h = Utils.smoothstep(0.4, 0.6, st.t) * (1 - st.t); S('neck', -0.5 * w + 1.2 * h); S('head', -0.2 * w); S('jaw', 0.9 * w); }
    }
};

const PLANS = { cindermaw: 'biped', stormveil: 'floater', duskreaver: 'floater', cragback: 'quad', ridgefang: 'lizard' };
const MATERIALS = {
    cindermaw: { glow: 0xff4a12, rough: 0.7, bump: 0.1, detail: 0.75, scales: 0.75 }, stormveil: { glow: 0x35c8ff, rough: 0.34, bump: 0.05, detail: 0.9, scales: 0.35 },
    duskreaver: { glow: 0xb040ff, rough: 0.45, bump: 0.05, detail: 1.1, scales: 0.3 }, cragback: { glow: 0xff7a18, rough: 0.85, bump: 0.12, detail: 0.6, scales: 0.6 },
    small: { glow: 0xffa840, detail: 2.4, bump: 0.02, scales: 0.5 }, medium: { glow: 0xffd080, detail: 1.6, bump: 0.02, scales: 0.15 }, large: { glow: 0xffc050, detail: 1.0, bump: 0.06, scales: 0.6 },
    ridgefang: { glow: 0xff4020, detail: 1.1, bump: 0.05, scales: 0.7 }, tuskhulk: { glow: 0x7a78ff, detail: 0.8, bump: 0.07, scales: 0.3 }, fernclaw: { glow: 0x40e080, detail: 0.9, bump: 0.06, scales: 0.4 }
};

/** A posed, animated copy of a model. */
function createRig(id, hunterColor) {
    const hunter = id in HunterClasses, model = Models.get(id);
    const mat = creatureMaterial(model.maps ? { glow: hunter ? hunterColor || HunterClasses[id].color : MATERIALS[id].glow, metal: hunter ? 0.55 : 0, maps: model.maps } : hunter ? { glow: hunterColor || HunterClasses[id].color, rough: 0.72, metal: 0.1, bump: 0.012, detail: 3.2, scales: 0.12 } : MATERIALS[id]);
    const { mesh, bones } = model.instance(mat), root = new THREE.Group();
    root.add(mesh);
    const rig = {
        id, root, mesh, bones, mat, u: mat.userData.u, plan: hunter ? 'hunter' : PLANS[id] || 'quad', seed: Math.random() * 10, size: 1, swing: 0, phase: Math.random() * 6,
        stride: id === 'cragback' ? 2.4 : { small: 0.35, medium: 1, large: 1, tuskhulk: 2, fernclaw: 1.4 }[id] || 1, heavy: id === 'cragback', wild: id in WildlifeTypes, onStep: null, lastS: 0,
        stepEvent(s, mv) { if (mv > 0.15 && this.onStep && (s > 0) !== (this.lastS > 0)) this.onStep(s > 0 ? 1 : -1, mv); this.lastS = s; },
        dispose() { mat.dispose(); mesh.skeleton.dispose(); }
    };
    if (hunter) rig.u.uRim.value = model.maps ? 0.55 : 0.9;
    return rig;
}
