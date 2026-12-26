/**
 * The hunting ground: a seeded heightfield plus everything solid that stands on it.
 *
 * Units: the simulation uses "game units"; 1 unit = 0.05 m (see WORLD_SCALE).
 * x/y are the ground plane and z is height.
 */
const WORLD_SCALE = 0.05;
const GRAVITY = 620;

class GameMap {
    constructor(seed = 1) {
        this.seed = seed;
        this.size = 4800;
        this.waterLevel = -34;
        this.rng = new Random(seed);
        this.noise = new Noise(seed);

        // Heightfield covers the playfield plus the surrounding mountains.
        this.cells = 256;
        this.extent = 7680;
        this.cell = this.extent / this.cells;
        this.origin = (this.size - this.extent) / 2;
        this.heights = new Float32Array((this.cells + 1) ** 2);

        this.obstacles = [];
        this.temporary = [];
        this.bucket = 200;
        this.buckets = new Map();

        this.relay = { x: this.size / 2, y: this.size / 2 };
        this.placeSpawns();
        this.placeLakes();
        this.buildHeights();
        this.placeObstacles();
        this.wildlifeSpawns = this.pickWildlifeSpawns(34);
    }

    placeSpawns() {
        const r = this.rng, m = 620, s = this.size;
        const corners = [[m, m], [s - m, s - m], [m, s - m], [s - m, m]];
        const i = r.int(0, 3), pair = [1, 0, 3, 2][i];
        const hc = corners[i], mc = corners[pair];
        this.hunterSpawn = { x: hc[0], y: hc[1] };
        this.monsterSpawn = { x: mc[0], y: mc[1] };
        this.clearings = [
            { ...this.hunterSpawn, r: 330 }, { ...this.monsterSpawn, r: 300 }, { ...this.relay, r: 420 }
        ];
    }

    placeLakes() {
        this.lakes = [];
        for (let tries = 0; tries < 200 && this.lakes.length < 4; tries++) {
            const r = this.rng.range(300, 520);
            const x = this.rng.range(700, this.size - 700), y = this.rng.range(700, this.size - 700);
            const ok = this.clearings.every(c => Utils.distance(c.x, c.y, x, y) > c.r + r + 80) &&
                this.lakes.every(l => Utils.distance(l.x, l.y, x, y) > l.r + r + 260);
            if (ok) this.lakes.push({ x, y, r });
        }
    }

    rawHeight(x, y) {
        const n = this.noise, S = Utils.smoothstep;
        let h = n.fbm(x / 1150, y / 1150, 4) * 210 + 26;
        const ridge = 1 - Math.abs(n.get2(x / 820 + 40, y / 820 - 12));
        h += Math.pow(Math.max(0, ridge), 6) * 74;
        h += n.get2(x / 130, y / 130) * 7;
        h = Math.max(h, -14 + n.get2(x / 200, y / 200) * 8);
        for (const l of this.lakes) {
            const wobble = 1 + n.get2(x / 260 + l.x, y / 260) * 0.28;
            const d = Utils.distance(x, y, l.x, l.y) / (l.r * wobble);
            if (d < 1.35) h = Utils.lerp(-88, h, S(0.45, 1.35, d));
        }
        for (const c of this.clearings) {
            const d = Utils.distance(x, y, c.x, c.y);
            if (d < c.r * 1.9) h = Utils.lerp(16, h, S(c.r * 0.7, c.r * 1.9, d));
        }
        // Mountains wall in the playfield.
        const edge = Math.max(-x, -y, x - this.size, y - this.size);
        if (edge > -260) {
            const k = S(-260, 1000, edge);
            h += k * 900 * (0.62 + 0.6 * Math.abs(n.fbm(x / 520, y / 520, 4)) * 2) + Math.max(0, edge) * 0.12;
        }
        return h;
    }

    buildHeights() {
        const n = this.cells + 1;
        for (let j = 0; j < n; j++) {
            for (let i = 0; i < n; i++) {
                this.heights[j * n + i] = this.rawHeight(this.origin + i * this.cell, this.origin + j * this.cell);
            }
        }
    }

    /** Terrain height at a point, in game units. */
    height(x, y) {
        const n = this.cells + 1;
        const fx = Utils.clamp((x - this.origin) / this.cell, 0, this.cells - 0.001);
        const fy = Utils.clamp((y - this.origin) / this.cell, 0, this.cells - 0.001);
        const i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, h = this.heights;
        const a = h[j * n + i], b = h[j * n + i + 1], c = h[(j + 1) * n + i], d = h[(j + 1) * n + i + 1];
        // Same diagonal the mesh is split along, so feet touch the drawn ground.
        return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    }

    slope(x, y) {
        const e = 30;
        return Math.hypot(this.height(x + e, y) - this.height(x - e, y), this.height(x, y + e) - this.height(x, y - e)) / (2 * e);
    }

    isWater(x, y, depth = 12) { return this.height(x, y) < this.waterLevel - depth; }

    /** 0..1 forest density, shared by tree placement, grass and the minimap. */
    forest(x, y) {
        return Utils.smoothstep(-0.12, 0.3, this.noise.fbm(x / 760 + 91, y / 760 - 33, 3));
    }

    /** 0..1 strength of the bioluminescent grove biome. */
    grove(x, y) {
        return Utils.smoothstep(0.12, 0.34, this.noise.fbm(x / 900 - 51, y / 900 + 73, 2));
    }

    addObstacle(o) {
        o.z = this.height(o.x, o.y);
        this.obstacles.push(o);
        const b = this.bucket, R = o.r + 24; // margin covers small query radii
        for (let i = Math.floor((o.x - R) / b); i <= Math.floor((o.x + R) / b); i++) {
            for (let j = Math.floor((o.y - R) / b); j <= Math.floor((o.y + R) / b); j++) {
                const k = i * 1000 + j;
                if (!this.buckets.has(k)) this.buckets.set(k, []);
                this.buckets.get(k).push(o);
            }
        }
    }

    isFree(x, y, r, gap = 20) {
        if (this.height(x, y) < this.waterLevel + 6) return false;
        for (const c of this.clearings) if (Utils.distance(c.x, c.y, x, y) < c.r + r) return false;
        return !this.obstacleAt(x, y, r + gap);
    }

    placeObstacles() {
        const r = this.rng, s = this.size;
        // Large rock formations, usually as small clusters.
        for (let i = 0; i < 46; i++) {
            const cx = r.range(120, s - 120), cy = r.range(120, s - 120), count = r.int(1, 4);
            for (let k = 0; k < count; k++) {
                const rad = k === 0 ? r.range(60, 125) : r.range(26, 62);
                const x = cx + (k ? r.range(-170, 170) : 0), y = cy + (k ? r.range(-170, 170) : 0);
                if (this.isFree(x, y, rad, 4)) {
                    this.addObstacle({ type: 'rock', x, y, r: rad, h: rad * r.range(1.0, 2.2), rot: r.range(0, 6.28), v: r.int(0, 3) });
                }
            }
        }
        // Trees follow the forest density field.
        for (let i = 0; i < 2600 && this.obstacles.length < 760; i++) {
            const x = r.range(60, s - 60), y = r.range(60, s - 60);
            const f = this.forest(x, y), g = this.grove(x, y);
            if (!r.chance(f * 0.85 + 0.05) || this.slope(x, y) > 0.75) continue;
            const kind = g > 0.5 ? (r.chance(0.6) ? 'shroom' : 'spire') : (r.chance(0.72) ? 'canopy' : 'spire');
            const scale = r.range(0.75, 1.35);
            const rad = { canopy: 17, spire: 12, shroom: 15 }[kind] * scale;
            if (this.isFree(x, y, rad, 62)) {
                this.addObstacle({ type: kind, x, y, r: rad, h: 260 * scale, scale, rot: r.range(0, 6.28), v: r.int(0, 1) });
            }
        }
        // Glowing crystals mark the groves.
        for (let i = 0; i < 260; i++) {
            const x = r.range(100, s - 100), y = r.range(100, s - 100);
            if (this.grove(x, y) < 0.55 || !r.chance(0.3)) continue;
            const rad = r.range(16, 34);
            if (this.isFree(x, y, rad, 30)) this.addObstacle({ type: 'crystal', x, y, r: rad, h: rad * 3, rot: r.range(0, 6.28), v: r.int(0, 1) });
        }
    }

    pickWildlifeSpawns(count) {
        const out = [];
        for (let i = 0; i < 1500 && out.length < count; i++) {
            const p = this.randomOpenPoint(this.rng, 50);
            if (p && out.every(o => Utils.dist(o, p) > 260)) out.push(p);
        }
        return out;
    }

    randomOpenPoint(rng, r = 40) {
        for (let i = 0; i < 30; i++) {
            const x = rng.range(200, this.size - 200), y = rng.range(200, this.size - 200);
            if (this.height(x, y) > this.waterLevel + 6 && !this.obstacleAt(x, y, r) &&
                Utils.distance(x, y, this.relay.x, this.relay.y) > 200) return { x, y };
        }
        return null;
    }

    /** First obstacle overlapping a circle. z lets things pass overhead. */
    obstacleAt(x, y, r, z = -Infinity) {
        const list = this.buckets.get(Math.floor(x / this.bucket) * 1000 + Math.floor(y / this.bucket));
        if (list) {
            for (const o of list) {
                const d = o.r + r, dx = x - o.x, dy = y - o.y;
                if (dx * dx + dy * dy < d * d && z < o.z + o.h) return o;
            }
        }
        // Buckets are looked up by centre point, so wide queries check neighbours too.
        if (r > 24) {
            const b = this.bucket, ci = Math.floor(x / b), cj = Math.floor(y / b);
            for (let i = Math.floor((x - r) / b); i <= Math.floor((x + r) / b); i++) {
                for (let j = Math.floor((y - r) / b); j <= Math.floor((y + r) / b); j++) {
                    if (i === ci && j === cj) continue;
                    for (const o of this.buckets.get(i * 1000 + j) || []) {
                        const d = o.r + r, dx = x - o.x, dy = y - o.y;
                        if (dx * dx + dy * dy < d * d && z < o.z + o.h) return o;
                    }
                }
            }
        }
        for (const o of this.temporary) {
            const d = o.r + r, dx = x - o.x, dy = y - o.y;
            if (dx * dx + dy * dy < d * d && z < o.z + o.h) return o;
        }
        return null;
    }

    /** True when terrain or rocks block the straight line between two points. */
    blocksSight(a, b, az, bz) {
        const d = Utils.dist(a, b), steps = Math.ceil(d / 60);
        for (let i = 1; i < steps; i++) {
            const t = i / steps, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = az + (bz - az) * t;
            if (this.height(x, y) > z) return true;
            const o = this.obstacleAt(x, y, 0, z);
            if (o && o.type === 'rock') return true;
        }
        return false;
    }
}
