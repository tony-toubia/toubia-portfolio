/**
 * Shared look: palette, noise textures, atmosphere, and material helpers.
 * Fog is replaced engine-wide with height fog that glows towards the sun.
 */
const LOOK = {
    sun: new THREE.Vector3(-0.62, 0.36, -0.7).normalize(),
    sunColor: new THREE.Color(1.0, 0.72, 0.44),
    fog: new THREE.Color(0.17, 0.27, 0.32),
    fogSun: new THREE.Color(1.05, 0.56, 0.27),
    zenith: new THREE.Color(0.045, 0.12, 0.23),
    horizon: new THREE.Color(0.30, 0.42, 0.46)
};
const glsl3 = v => `vec3(${v.r !== undefined ? [v.r, v.g, v.b].map(n => n.toFixed(4)) : [v.x, v.y, v.z].map(n => n.toFixed(4))})`;

THREE.ColorManagement.enabled = true;

const ATMOSPHERE = /* glsl */`
    vec3 atmosphere(vec3 dir) {
        float s = max(dot(dir, ${glsl3(LOOK.sun)}), 0.0);
        float h = max(dir.y, 0.0);
        vec3 c = mix(${glsl3(LOOK.horizon)}, ${glsl3(LOOK.zenith)}, pow(clamp(h * 1.5, 0.0, 1.0), 0.55));
        c = mix(c, ${glsl3(LOOK.fogSun)}, pow(s, 5.0) * 0.55 * (1.0 - h * 0.7));
        c += ${glsl3(LOOK.fogSun)} * pow(s, 24.0) * 0.35;
        return c;
    }`;

THREE.ShaderChunk.fog_pars_vertex = `#ifdef USE_FOG
    varying float vFogDepth; varying vec3 vFogRay;
#endif`;
THREE.ShaderChunk.fog_vertex = `#ifdef USE_FOG
    vFogDepth = -mvPosition.z;
    vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
    uniform vec3 fogColor; uniform float fogNear; uniform float fogFar;
    varying float vFogDepth; varying vec3 vFogRay;
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
    {
        float fd = length(vFogRay); vec3 fdir = vFogRay / max(fd, 0.001);
        float fy = cameraPosition.y + vFogRay.y;
        float base = 1.0 - exp(-pow(fd / fogFar, 1.35) * 2.3);
        float low = (1.0 - exp(-fd * 0.02)) * exp(-max(fy + 0.5, 0.0) * 0.3) * 0.5;
        float ff = clamp(base + low * (1.0 - base), 0.0, 1.0);
        float fs = pow(max(dot(fdir, ${glsl3(LOOK.sun)}), 0.0), 6.0);
        vec3 fc = mix(${glsl3(LOOK.fog)} * 1.25, ${glsl3(LOOK.fogSun)}, fs * 0.6);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, ff);
    }
#endif`;

/** Uniforms shared by every material that animates. */
const SHARED = {
    uTime: { value: 0 },
    uNoise: { value: null },
    uGrad: { value: null },
    uPlayer: { value: new THREE.Vector3() },
    uCamDist: { value: 8 }
};

/** Loads the shared noise and its slope map (used for surface relief). */
function loadNoise() {
    if (SHARED.uNoise.value) return;
    const size = 256, noise = makeNoiseTexture(size), src = noise.image.data, out = new Uint8Array(size * size * 4);
    const at = (x, y, c) => src[(((y + size) % size) * size + ((x + size) % size)) * 4 + c];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const o = (y * size + x) * 4, g = (c, k) => [(at(x + 1, y, c) - at(x - 1, y, c)) * k + 128, (at(x, y + 1, c) - at(x, y - 1, c)) * k + 128];
        const [a, b] = g(3, 0.9), [c, d] = g(1, 2.4);
        out[o] = Utils.clamp(a, 0, 255); out[o + 1] = Utils.clamp(b, 0, 255); out[o + 2] = Utils.clamp(c, 0, 255); out[o + 3] = Utils.clamp(d, 0, 255);
    }
    const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    SHARED.uNoise.value = noise; SHARED.uGrad.value = t;
}

/** Tileable 4-channel noise: rgb are fbm at rising frequency, a is cellular. */
function makeNoiseTexture(size = 256) {
    const data = new Uint8Array(size * size * 4), rng = new Random(7);
    const lattice = {};
    const tile = (x, y, f, ch) => {
        const key = f * 10 + ch, L = lattice[key] || (lattice[key] = Float32Array.from({ length: f * f }, () => rng.next()));
        const gx = x * f, gy = y * f, i = Math.floor(gx), j = Math.floor(gy);
        let u = gx - i, v = gy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
        const g = (a, b) => L[((b + f) % f) * f + ((a + f) % f)];
        return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
    };
    const cells = 14, pts = Array.from({ length: cells * cells }, () => [rng.next(), rng.next()]);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const u = x / size, v = y / size, o = (y * size + x) * 4;
        for (let ch = 0; ch < 3; ch++) {
            let s = 0, a = 0.5, f = [4, 8, 16][ch];
            for (let k = 0; k < 4; k++) { s += a * tile(u, v, f, ch); a *= 0.55; f *= 2; }
            data[o + ch] = Utils.clamp(s / 0.98, 0, 1) * 255;
        }
        const cx = Math.floor(u * cells), cy = Math.floor(v * cells);
        let d1 = 9, d2 = 9;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const p = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)];
            const d = Math.hypot(cx + i + p[0] - u * cells, cy + j + p[1] - v * cells);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
        data[o + 3] = Utils.clamp((d2 - d1) * 1.7, 0, 1) * 255;
    }
    const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
    return t;
}

const TRIPLANAR = /* glsl */`
    vec4 triplanar(sampler2D t, vec3 p, vec3 n) {
        vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
        return texture2D(t, p.zy) * w.x + texture2D(t, p.xz) * w.y + texture2D(t, p.xy) * w.z;
    }
    // Slope of the noise in 3D: xy weights are for cells and grain.
    vec3 triplanarSlope(sampler2D t, vec3 p, vec3 n, vec2 k) {
        vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
        vec4 a = texture2D(t, p.zy) - 0.5, b = texture2D(t, p.xz) - 0.5, c = texture2D(t, p.xy) - 0.5;
        vec2 ga = a.xy * k.x + a.zw * k.y, gb = b.xy * k.x + b.zw * k.y, gc = c.xy * k.x + c.zw * k.y;
        return vec3(0.0, ga.y, ga.x) * w.x + vec3(gb.x, 0.0, gb.y) * w.y + vec3(gc.x, gc.y, 0.0) * w.z;
    }`;

/** Insert code after a chunk; '!' replaces the chunk instead. */
function splice(source, edits) {
    for (const [chunk, code] of Object.entries(edits)) {
        const tag = `#include <${chunk}>`;
        source = source.replace(tag, () => (code[0] === '!' ? code.slice(1) : `${tag}\n${code}`));
    }
    return source;
}

/** Patch a built-in material: extra uniforms plus code spliced at three.js chunk markers. */
function patch(material, key, { uniforms = {}, vertexHead = '', fragmentHead = '', vertex = {}, fragment = {} }) {
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, SHARED, uniforms);
        shader.vertexShader = 'uniform float uTime; uniform sampler2D uNoise; uniform vec3 uPlayer;\n' + vertexHead + '\n' + shader.vertexShader;
        shader.fragmentShader = 'uniform float uTime; uniform sampler2D uNoise, uGrad; uniform vec3 uPlayer; uniform float uCamDist;\n' + fragmentHead + '\n' + shader.fragmentShader;
        shader.vertexShader = splice(shader.vertexShader, vertex);
        shader.fragmentShader = splice(shader.fragmentShader, fragment);
    };
    return material;
}

/** Merge indexed or plain geometries that share the same attributes. */
function mergeGeometries(list) {
    const names = Object.keys(list[0].attributes), out = new THREE.BufferGeometry(), index = [];
    let base = 0;
    for (const g of list) {
        const count = g.attributes.position.count;
        if (g.index) for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + base);
        else for (let i = 0; i < count; i++) index.push(i + base);
        base += count;
    }
    for (const n of names) {
        const size = list[0].attributes[n].itemSize, arr = new Float32Array(base * size);
        let o = 0;
        for (const g of list) { arr.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
        out.setAttribute(n, new THREE.BufferAttribute(arr, size));
    }
    out.setIndex(index);
    return out;
}
