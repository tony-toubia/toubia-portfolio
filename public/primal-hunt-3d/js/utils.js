/**
 * Shared helpers. No DOM access at load time, so the simulation can run in Node.
 */
const Utils = {
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    lerp: (a, b, t) => a + (b - a) * t,
    /** Frame-rate independent smoothing factor. */
    damp: (rate, dt) => 1 - Math.exp(-rate * dt),
    smoothstep(a, b, v) {
        const t = Utils.clamp((v - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
    },
    distance: (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1),
    dist: (a, b) => Math.hypot(b.x - a.x, b.y - a.y),
    angle: (x1, y1, x2, y2) => Math.atan2(y2 - y1, x2 - x1),
    /** Signed shortest difference between two angles. */
    angleDiff(a, b) {
        let d = (b - a) % (Math.PI * 2);
        if (d > Math.PI) d -= Math.PI * 2;
        if (d < -Math.PI) d += Math.PI * 2;
        return d;
    },
    formatTime(seconds) {
        const s = Math.max(0, Math.ceil(seconds));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    },
    vibrate(pattern) {
        if (GameSettings.vibration && typeof navigator !== 'undefined' && navigator.vibrate) {
            try { navigator.vibrate(pattern); } catch (e) { /* blocked by the browser */ }
        }
    }
};

/** Small seeded random generator, so a map can be rebuilt from its seed. */
class Random {
    constructor(seed = 1) { this.s = seed >>> 0; }
    next() {
        this.s = (this.s + 0x6d2b79f5) >>> 0;
        let t = this.s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    range(a, b) { return a + (b - a) * this.next(); }
    int(a, b) { return Math.floor(this.range(a, b + 1)); }
    pick(list) { return list[Math.floor(this.next() * list.length)]; }
    chance(p) { return this.next() < p; }
    shuffle(list) {
        for (let i = list.length - 1; i > 0; i--) {
            const j = Math.floor(this.next() * (i + 1));
            [list[i], list[j]] = [list[j], list[i]];
        }
        return list;
    }
}

/** Seeded value noise. */
class Noise {
    constructor(seed = 1) {
        const rng = new Random(seed);
        this.p = new Uint8Array(512);
        const base = rng.shuffle([...Array(256).keys()]);
        for (let i = 0; i < 512; i++) this.p[i] = base[i & 255];
        this.v = new Float32Array(256);
        for (let i = 0; i < 256; i++) this.v[i] = rng.next() * 2 - 1;
    }
    get2(x, y) {
        const xi = Math.floor(x), yi = Math.floor(y);
        const xf = x - xi, yf = y - yi;
        const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf);
        const p = this.p, v = this.v, X = xi & 255, Y = yi & 255;
        const a = v[p[p[X] + Y]], b = v[p[p[X + 1] + Y]];
        const c = v[p[p[X] + Y + 1]], d = v[p[p[X + 1] + Y + 1]];
        return a + (b - a) * u + (c - a + (a - b - c + d) * u) * w;
    }
    get3(x, y, z) {
        const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
        const xf = x - xi, yf = y - yi, zf = z - zi;
        const u = xf * xf * (3 - 2 * xf), w = yf * yf * (3 - 2 * yf), t = zf * zf * (3 - 2 * zf);
        const p = this.p, v = this.v, X = xi & 255, Y = yi & 255, Z = zi & 255;
        const A = p[X] + Y, B = p[X + 1] + Y;
        const h = (i, k) => v[p[p[i & 511] + k & 511]];
        const l = (a, b, f) => a + (b - a) * f;
        return l(
            l(l(h(A, Z), h(B, Z), u), l(h(A + 1, Z), h(B + 1, Z), u), w),
            l(l(h(A, Z + 1), h(B, Z + 1), u), l(h(A + 1, Z + 1), h(B + 1, Z + 1), u), w), t);
    }
    fbm(x, y, octaves = 4) {
        let sum = 0, amp = 0.5;
        for (let i = 0; i < octaves; i++) {
            sum += amp * this.get2(x, y);
            x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; amp *= 0.5;
        }
        return sum;
    }
}

const GameSettings = {
    sfxVolume: 0.8,
    musicVolume: 0.5,
    vibration: true,
    showFPS: false,
    difficulty: 'normal',
    quality: 'auto',
    sensitivity: 1,
    aimAssist: true,
    invertY: false,
    KEYS: ['sfxVolume', 'musicVolume', 'vibration', 'showFPS', 'difficulty', 'quality', 'sensitivity', 'aimAssist', 'invertY'],
    load() {
        const saved = Store.get('primalHuntSettings');
        if (saved) for (const k of this.KEYS) if (typeof saved[k] === typeof this[k]) this[k] = saved[k];
    },
    save() {
        const out = {};
        for (const k of this.KEYS) out[k] = this[k];
        Store.set('primalHuntSettings', out);
    }
};

/** localStorage that never throws (private windows, embedded pages). */
const Store = {
    get(key) {
        try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; }
    },
    set(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage unavailable */ }
    }
};

class EventEmitter {
    constructor() { this.events = {}; }
    on(event, fn) { (this.events[event] = this.events[event] || []).push(fn); }
    emit(event, data) {
        const list = this.events[event];
        if (list) for (const fn of list) fn(data);
    }
}
